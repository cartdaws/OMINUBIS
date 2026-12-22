import { dread } from './disasters'
import { company, mouths } from './biology'
import { leaning } from './doctrine'
import { fields, housing } from './eras'
import { remember } from './life'
import { laws, type Market } from './markets'
import {
  YEAR,
  clamp,
  hash,
  log,
  tile,
  worldDistance,
  type Person,
  type Village,
  type World,
} from './model'
import { civics, relation, unsettle } from './politics'
import { localTemperature } from './sim'
import { customs, intelligible, keep, keeps, society, workday, type Custom } from './society'
import { adaptations } from './species'

// Societies are not told what works. Residents feel their own needs, people who
// share a complaint form a faction, and the faction in a position to decide puts
// one institution on trial for a year. The same residents then judge it by how
// their lives changed. Towns remember results and borrow from neighbors they can
// understand. Change the premises of the world and different habits survive.
export const needs = [
  'Food',
  'Health',
  'Rest',
  'Shelter',
  'Safety',
  'Belonging',
  'Means',
  'Purpose',
] as const
export type Need = (typeof needs)[number]
export type Reading = Record<Need, number>
export type Faction = { need: Need; share: number; met: number; speaker: number }
type Option = `${'+' | '-'}${string}`
type Trial = { option: Option; need: Need; day: number; before: Record<number, number>; felt: number }
export type Adaptation = {
  trial?: Trial
  rested: number
  factions: Faction[]
  /** How well each need is met on average, as neighbors hear it. */
  climate?: Reading
  /** Average change residents felt, by need and option. */
  memory: Partial<Record<Need, Record<Option, { effect: number; trials: number }>>>
  record: { day: number; option: Option; kept: boolean; yes: number; no: number }[]
}

export const titles: Record<Need, string> = {
  Food: 'The hungry',
  Health: 'The ailing',
  Rest: 'The weary',
  Shelter: 'The unhoused',
  Safety: 'The fearful',
  Belonging: 'The lonely',
  Means: 'The poor',
  Purpose: 'The restless',
}

// ——— What a resident lacks ———
export type Setting = {
  beds: number
  safety: number
  coins: number
  toil: number
  /** Coins that would feed one ordinary body through a season. */
  living: number
  /** Residents relative to the space they share. */
  crowd: number
}
export function setting(w: World, v: Village, people: Person[]): Setting {
  const n = people.length || 1
  return {
    beds: clamp(housing(v, w.buildings) / n),
    safety: clamp(v.stability / 70) * (v.society?.wars.length ? 0.5 : 1) * (1 - dread(w, v)),
    // Parents hold their children's coins, so only adults compare purses.
    coins:
      people.reduce((sum, p) => sum + (p.coins ?? 0), 0) /
      (people.filter((p) => p.age >= 18 * YEAR).length || 1),
    // Standing watch costs sleep.
    // So does turning and guarding stored grain.
    toil: workday(v) * (keeps(v, 'watch') ? 1.08 : 1) * (keeps(v, 'granary') ? 1.05 : 1),
    living: v.market?.freeMeals ? 0 : 0.05 * v.price * 30,
    crowd:
      (people.length / (keeps(v, 'apart') ? 240 : 90)) *
      (keeps(v, 'halls') ? 1.3 : 1) *
      (keeps(v, 'feasts') ? 1.15 : 1),
  }
}
/** Satisfaction from 0 to 1, read from the body and circumstances of one person. */
export function feel(w: World, p: Person, s: Setting): Reading {
  const life = p.life
  const heat = localTemperature(w, tile(w, p)?.h, p.z, p.x) - adaptations(w, p).comfort
  // A roof matters more where the open air is harsh for this body.
  const mild = clamp(1 - Math.abs(heat - 20) / 30)
  // Long days weigh more on older bodies. The sleepless never tire.
  const strain =
    w.noSleep || p.noSleep
      ? 0
      : s.toil * adaptations(w, p).energy * (1 + Math.max(0, p.age / YEAR - 45) / 60)
  const friends = life?.bonds.filter((b) => b.affinity >= 25).length ?? 2
  const social = company(w, p)
  // A purse is judged against the neighbors' purses and against what this body must buy.
  const upkeep = s.living * mouths(w, [p])
  const relative = s.coins > 0.01 ? clamp(0.3 + (0.7 * (p.coins ?? 0)) / s.coins) : 1
  const afford = upkeep > 0 ? clamp((p.coins ?? 0) / upkeep) : 1
  return {
    Food: clamp(1 - p.hunger / 70),
    Health: clamp(p.health / 100),
    Rest: clamp(p.energy / 40) * clamp(1.6 - 0.75 * strain),
    Shelter: s.beds + (1 - s.beds) * 0.7 * mild,
    Safety: s.safety,
    Belonging: clamp(
      (social ? (friends / 3 + (p.partner ? 0.3 : 0)) / social : 1.35 - s.crowd) -
        (life?.grief ?? 0) / 40
    ),
    Means: (relative + afford) / 2,
    Purpose: !life || p.job === life.preference ? 1 : 0.35 + 0.65 * (life.skills[p.job] ?? 0),
  }
}
/** Slow average of recent weeks, so nobody votes on one meal or one night of sleep. */
export function experience(w: World, p: Person, s: Setting): Reading {
  const now = feel(w, p, s)
  if (!p.felt) return (p.felt = now)
  for (const k of needs) p.felt[k] += 0.15 * (now[k] - p.felt[k])
  return p.felt
}
/** The need a person lacks most colors how they see everything else. */
export const wellbeing = (r: Reading) =>
  needs.reduce((sum, k) => sum + r[k], 0) / needs.length / 2 + Math.min(...needs.map((k) => r[k])) / 2
/** Average satisfaction of each need across a town. */
export function climate(readings: Reading[]): Reading {
  const mean = {} as Reading
  for (const k of needs) mean[k] = readings.reduce((sum, r) => sum + r[k], 0) / (readings.length || 1)
  return mean
}

// ——— What a society can try ———
type Practice = {
  key: string
  /** Shown as a phrase after "began to" and after "stopped trying to". */
  name: string
  active: (w: World, v: Village) => boolean
  set: (w: World, v: Village, on: boolean) => void
  possible?: (w: World, v: Village) => boolean
}
const lower = (s: string) => s[0].toLowerCase() + s.slice(1)
const flag = (key: keyof typeof laws): Practice => ({
  key,
  name: lower(laws[key][0]),
  active: (_w, v) => !!v.market?.[key],
  possible: (_w, v) => !!v.market,
  set(_w, v, on) {
    const m = v.market as Market
    if (!on) delete m[key]
    else {
      m[key] = true
      if (key === 'cap') delete m.floor
      if (key === 'floor') delete m.cap
    }
  },
})
const civic = (
  key: 'assembly' | 'suffrage' | 'limits' | 'pluralism' | 'militia',
  name: string
): Practice => ({
  key,
  name,
  active: (_w, v) => !!v.politics?.[key],
  set(_w, v, on) {
    const s = civics(v)
    if (on) s[key] = true
    else delete s[key]
    if (key === 'militia' && on) delete s.pacifist
  },
})
const hours = (key: string, name: string, toil: number): Practice => ({
  key,
  name,
  active: (_w, v) => v.society?.toil === toil,
  set(w, v, on) {
    if (on) society(w, v).toil = toil
    else delete society(w, v).toil
  },
})
// Built on first use, since the law tables may still be loading with this module.
let catalog: Practice[] | undefined
export const practices = () => (catalog ??= compile())
const compile = (): Practice[] => [
  ...(Object.keys(laws) as (keyof typeof laws)[]).map(flag),
  civic('assembly', 'meet in a public assembly'),
  civic('suffrage', 'give every adult a vote'),
  civic('limits', 'limit terms of office'),
  civic('pluralism', 'tolerate every belief'),
  civic('militia', 'pay a standing militia'),
  hours('shorter', 'work shorter days', 0.75),
  hours('longer', 'work longer days', 1.25),
  ...(Object.keys(customs) as Custom[]).map((key): Practice => ({
    key,
    name: customs[key],
    active: (_w, v) => keeps(v, key),
    set: (w, v, on) => keep(w, v, key, on),
  })),
  {
    key: 'school',
    name: 'keep a school',
    active: (_w, v) => !!v.culture?.school,
    possible: (_w, v) => !!v.culture,
    set: (_w, v, on) => {
      v.culture!.school = on
    },
  },
  ...fields.map((field): Practice => ({
    key: 'study' + field,
    name: 'devote scholars to ' + field.toLowerCase(),
    active: (_w, v) => v.society?.focus === field,
    possible: (_w, v) => !v.society?.decreed,
    set(w, v, on) {
      if (on) society(w, v).focus = field
      else delete society(w, v).focus
    },
  })),
]
const find = (option: Option) => practices().find((p) => p.key === option.slice(1))!
export const describe = (option: Option) =>
  option[0] === '+' ? find(option).name : 'no longer ' + find(option).name
/** Institutions currently in force. */
export const habits = (w: World, v: Village) =>
  practices()
    .filter((p) => p.active(w, v))
    .map((p) => p.name)

// ——— Who decides, and how they judge ———
const draw = (w: World, v: Village, what: string) =>
  hash([w.config.seed, v.id, w.day, what].join('/')) / 4294967296

function gather(adults: Person[], readings: Map<number, Reading>): Faction[] {
  const groups = new Map<Need, Person[]>()
  for (const p of adults) {
    const r = readings.get(p.id)!
    const worst = needs.reduce((a, b) => (r[b] < r[a] ? b : a))
    if (r[worst] < 0.7) groups.set(worst, [...(groups.get(worst) ?? []), p])
  }
  return [...groups]
    .filter(([, group]) => group.length > 1)
    .map(([need, group]) => ({
      need,
      share: group.length / adults.length,
      met: group.reduce((sum, p) => sum + readings.get(p.id)![need], 0) / group.length,
      speaker: group.reduce((a, b) => ((b.life?.sociability ?? 0) > (a.life?.sociability ?? 0) ? b : a))
        .id,
    }))
    .sort((a, b) => b.share - a.share)
}

/** Councils answer the largest faction. Other rulers act on what they feel themselves. */
function agenda(v: Village, factions: Faction[], readings: Map<number, Reading>) {
  const open =
    v.government === 'Council' ||
    v.government === 'Republic' ||
    v.government === 'Kin group' ||
    v.politics?.assembly
  const ruler = v.leader === undefined ? undefined : readings.get(v.leader)
  if (open || !ruler) return factions[0]
  const worst = needs.reduce((a, b) => (ruler[b] < ruler[a] ? b : a))
  return factions.find((f) => f.need === worst) ?? factions[0]
}

function propose(w: World, v: Village, a: Adaptation, faction: Faction, group: Person[]) {
  const contacts = w.villages.filter(
    (u) =>
      u !== v &&
      u.adaptation &&
      relation(v, u) !== 'War' &&
      (worldDistance(w, u, v) < 72 ||
        w.routes?.some((r) => (r.a === v.id && r.b === u.id) || (r.a === u.id && r.b === v.id)))
  )
  const curiosity = group.reduce((sum, p) => sum + (p.life?.curiosity ?? 0), 0) / group.length
  let best = -Infinity,
    choice: { option: Option; from?: Village } | undefined
  for (const p of practices()) {
    if (p.possible && !p.possible(w, v)) continue
    const option: Option = `${p.active(w, v) ? '-' : '+'}${p.key}`
    const own = a.memory[faction.need]?.[option]
    let score = own?.effect ?? 0,
      from: Village | undefined
    if (!own)
      for (const u of contacts) {
        const heard = u.adaptation!.memory[faction.need]?.[option]
        const trust = 0.3 + 0.6 * intelligible(u, v)
        if (heard && Math.abs(heard.effect * trust) > Math.abs(score)) {
          score = heard.effect * trust
          from = u
        }
      }
    // Convictions make some ideas easier to voice. Experience still outweighs them.
    const believes =
      group.reduce((sum, q) => sum + leaning(q, p.name, option[0] === '+'), 0) / group.length
    score += 0.03 * believes
    // Curious groups wander further from what is already known.
    score += draw(w, v, option) * (0.02 + 0.06 * curiosity) * (own ? 1 : 1.5)
    if (score > best) {
      best = score
      choice = { option, from: score > 0 ? from : undefined }
    }
  }
  return choice
}

function judge(w: World, v: Village, a: Adaptation, readings: Map<number, Reading>) {
  const { option, need, before, felt } = a.trial!
  let yes = 0,
    no = 0,
    total = 0,
    count = 0,
    after = 0
  const { name } = find(option)
  const people = new Map(w.people.filter((p) => p.village === v.id).map((p) => [p.id, p]))
  for (const [id, r] of readings) {
    after += r[need]
    if (before[id] === undefined) continue
    const lived = wellbeing(r) - before[id]
    total += lived
    count++
    // Belief can tip a close call. It cannot turn a clear loss into a gain.
    const voter = people.get(id)
    const change = lived + (voter ? 0.015 * leaning(voter, name, option[0] === '+') : 0)
    if (change > 0.03) yes++
    if (change < -0.03) no++
  }
  delete a.trial
  a.rested = w.day
  if (!count) return
  const effect = (total / count + (after / readings.size - felt)) / 2
  const results = (a.memory[need] ??= {})
  const known = results[option]
  results[option] = known
    ? { effect: known.effect * 0.6 + effect * 0.4, trials: known.trials + 1 }
    : { effect, trials: 1 }
  const practice = find(option),
    on = option[0] === '+'
  // A new institution must show a clear benefit. Dropping one is undone only after clear harm.
  const margin = 0.35 * count
  const kept = on ? yes - no > margin && effect > 0 : no - yes <= margin
  if (!kept && practice.active(w, v) === on) practice.set(w, v, !on)
  a.record.unshift({ day: w.day, option, kept, yes, no })
  if (a.record.length > 12) a.record.pop()
  log(
    w,
    'society',
    `${v.name} ${kept ? 'chose' : 'decided not'} to ${describe(option)}, ${yes} better off and ${no} worse.`,
    v
  )
}

export function adaptationDay(w: World) {
  if (!w.config.planet || w.day % 10) return
  const towns = new Map<number, Person[]>()
  for (const p of w.people)
    if (!p.frozen && p.health > 0) {
      const group = towns.get(p.village)
      if (group) group.push(p)
      else towns.set(p.village, [p])
    }
  for (const v of w.villages) {
    const people = towns.get(v.id)
    if (v.frozen || !people) continue
    const s = setting(w, v, people)
    const adults = people.filter((p) => p.age >= 18 * YEAR && p.action !== 'Migrating')
    const readings = new Map(adults.map((p) => [p.id, experience(w, p, s)]))
    const a = (v.adaptation ??= { rested: w.day, factions: [], memory: {}, record: [] })
    observe(w, v, adults, readings)
    a.climate = climate([...readings.values()])
    a.factions = adults.length < 6 ? [] : gather(adults, readings)
    for (const f of a.factions) if (f.met < 0.6) unsettle(v, f.share * (0.6 - f.met) * 4)
    if (a.trial) {
      if (w.day - a.trial.day >= YEAR) judge(w, v, a, readings)
      continue
    }
    if (!a.factions.length || w.day - a.rested < 40 || draw(w, v, 'council') > 0.35) continue
    const faction = agenda(v, a.factions, readings)
    const idea = propose(w, v, a, faction, adults)
    if (!idea) continue
    const practice = find(idea.option)
    practice.set(w, v, idea.option[0] === '+')
    const before: Record<number, number> = {}
    let felt = 0
    for (const [id, r] of readings) {
      before[id] = wellbeing(r)
      felt += r[faction.need] / readings.size
    }
    a.trial = { option: idea.option, need: faction.need, day: w.day, before, felt }
    const speaker = adults.find((p) => p.id === faction.speaker)!
    remember(w, speaker, `Asked ${v.name} to ${describe(idea.option)}.`)
    log(
      w,
      'society',
      `${speaker.name} spoke for ${lower(titles[faction.need])} of ${v.name}, who will ${describe(idea.option)} for a year${idea.from ? ', as ' + idea.from.name + ' does' : ''}.`,
      speaker,
      speaker.id
    )
  }
}

/** People notice which occupations go well for their neighbors. See chooseRole in life.ts. */
function observe(w: World, v: Village, adults: Person[], readings: Map<number, Reading>) {
  const returns = (society(w, v).returns ??= {})
  const sums = new Map<string, [number, number]>()
  for (const p of adults) {
    const r = readings.get(p.id)!
    const [total, n] = sums.get(p.job) ?? [0, 0]
    sums.set(p.job, [total + (r.Food + r.Health + r.Rest + r.Means) / 4, n + 1])
  }
  for (const [job, [total, n]] of sums)
    returns[job] = 0.85 * (returns[job] ?? total / n) + (0.15 * total) / n
}

export function reportAdaptation(w: World, v: Village): string {
  const a = v.adaptation
  if (!a) return ''
  const safe = (t: unknown) =>
    String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const row = (label: string, value: unknown) =>
    `<div class="row"><span>${safe(label)}</span><b>${safe(value)}</b></div>`
  const people = w.people.filter((p) => p.village === v.id && !p.frozen)
  const s = setting(w, v, people)
  const mean = climate(people.filter((p) => p.age >= 18 * YEAR).map((p) => p.felt ?? feel(w, p, s)))
  const kept = habits(w, v)
  const lessons = needs
    .flatMap((need) =>
      Object.entries(a.memory[need] ?? {}).map(([option, r]) => ({
        need,
        option: option as Option,
        ...r,
      }))
    )
    .sort((x, y) => Math.abs(y.effect) - Math.abs(x.effect))
    .slice(0, 6)
  const signed = (n: number) => (n > 0 ? '+' : '') + (100 * n).toFixed(1)
  return (
    '<h3>How people are doing</h3>' +
    needs
      .map(
        (k) =>
          `<div class="bar"><span>${k}</span><div><i style="width:${Math.round(100 * mean[k])}%"></i></div><b>${Math.round(100 * mean[k])}</b></div>`
      )
      .join('') +
    (a.factions.length
      ? '<h3>Factions</h3>' +
        a.factions.map((f) => row(titles[f.need], Math.round(f.share * 100) + '% of adults')).join('')
      : '') +
    '<h3>On trial</h3>' +
    (a.trial
      ? `<p>${safe(v.name)} will ${safe(describe(a.trial.option))} for ${YEAR - (w.day - a.trial.day)} more days.</p>`
      : '<p>Nothing new is being tried.</p>') +
    (kept.length ? '<h3>Institutions</h3><p>' + safe(kept.join(' · ')) + '</p>' : '') +
    (lessons.length
      ? '<h3>What they learned</h3>' +
        lessons.map((l) => row(`${l.need} · ${describe(l.option)}`, signed(l.effect))).join('')
      : '') +
    (a.record.length
      ? '<h3>Past decisions</h3>' +
        a.record
          .slice(0, 6)
          .map((r) => row(describe(r.option), `${r.kept ? 'Kept' : 'Dropped'} ${r.yes}–${r.no}`))
          .join('')
      : '')
  )
}
