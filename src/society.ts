import { mouths } from './biology'
import { townPower, vacant, type Power } from './edict'
import {
  architecture,
  era,
  fields,
  invent,
  inventions,
  missing,
  outputRate,
  ready,
  type Field,
} from './eras'
import { gridDistance } from './civ'
import { acquaint, affinity, remember } from './life'
import {
  YEAR,
  clamp,
  hash,
  log,
  worldDistance,
  type Building,
  type Person,
  type Village,
  type World,
} from './model'
import { relation } from './politics'

// Speech, art, households, firms and coinage. Coins only move between purses,
// firms and the treasury here. Nothing in this module mints or destroys them.
type Firm = {
  id: number
  name: string
  kind: string
  owner: number
  capital: number
  seed: number
  staff: number[]
  revenue: number
}
type Work = { title: string; form: string; by: string; day: number }
export type Tongue = { name: string; sounds: number[]; origin: number[] }
/** Shared ways of living. Each has a material effect and a cost. None is good for every body. */
export const customs = {
  calling: 'let everyone follow their own calling',
  assigned: 'assign work where it pays most',
  commons: 'hold all savings in common',
  feasts: 'gather for monthly feasts',
  apart: 'live spread out from one another',
  halls: 'share great halls',
  watch: 'keep a night watch',
  baths: 'keep public baths',
  noon: 'rest in the noon sun',
  granary: 'store grain for lean seasons',
} as const
export type Custom = keyof typeof customs
export const keeps = (v: Village, k: Custom) => !!v.society?.customs?.includes(k)
const rivals: Partial<Record<Custom, Custom>> = {
  calling: 'assigned',
  assigned: 'calling',
  apart: 'halls',
  halls: 'apart',
}
export function keep(w: World, v: Village, k: Custom, on: boolean) {
  const s = society(w, v)
  const rest = (s.customs ?? []).filter((c) => c !== k && !(on && c === rivals[k]))
  if (on) rest.push(k)
  if (rest.length) s.customs = rest
  else delete s.customs
}
/** Part of the day people spend working, after customs take their share. */
export const workday = (v: Village) => (v.society?.toil ?? 1) * (keeps(v, 'noon') ? 0.92 : 1)
/** Damp air and drinking water in reach of every resident. */
export const water = (v: Village, well: boolean) =>
  (well ? 0.1 : 0) + (v.tech.includes('Irrigation') ? 0.05 : 0) + (keeps(v, 'baths') && well ? 0.2 : 0)

export type Society = {
  tongue: Tongue
  firms: Firm[]
  works: Work[]
  /** Tools per adult raise what each worker brings home. They wear out. */
  tools: number
  /** Observed fortunes by occupation. */
  returns?: Record<string, number>
  /** Length of the working day relative to custom. */
  toil?: number
  /** Fewest days of food in store over the past year or so. Memory fades as better times last. */
  lean?: number
  customs?: Custom[]
  focus?: Field
  decreed?: boolean
  currency?: { name: string; value: number }
  fueled?: boolean
  territory: number
  rivals: number[]
  wars: number[]
}

const draw = (w: World, v: Village, what: string) =>
  hash([w.config.seed, v.id, w.day, what].join('/')) / 4294967296
const adult = (p: Person) => p.age >= 18 * YEAR
const present = (w: World, v: Village) =>
  w.people.filter((p) => p.village === v.id && !p.frozen && p.health > 0)

// ——— Speech ———
const syllables = [
  ['ka', 'ta', 'sa', 'ra', 'ga', 'va', 'ha', 'na'],
  ['lu', 'mo', 'ro', 'du', 'shu', 'no', 'yo', 'bu'],
  ['en', 'il', 'ar', 'is', 'um', 'eth', 'an', 'or'],
  ['ri', 'li', 'ti', 'mi', 'ni', 'vi', 'ki', 'zi'],
  ['wen', 'dal', 'mar', 'fel', 'gor', 'san', 'tir', 'bel'],
  ['a', 'e', 'o', 'ia', 'u', 'ei', 'ae', 'i'],
]
/** Related tongues share sounds, so their words for one idea are recognizably alike. */
export function word(t: Tongue, idea: string) {
  const h = hash(idea)
  const parts = [h % 6, (h >>> 4) % 6, (h >>> 9) % 6].slice(0, 2 + (h % 2))
  const text = parts.map((i) => syllables[i][t.sounds[i]]).join('')
  return text[0].toUpperCase() + text.slice(1)
}
/** Shared sounds between two towns, from 0 to 1. Gates teaching, borrowing and trust. */
export function intelligible(v: Village, u: Village) {
  const a = v.society?.tongue.sounds,
    b = u.society?.tongue.sounds
  return a && b ? a.filter((s, i) => s === b[i]).length / a.length : 1
}
function speech(w: World, v: Village): Tongue {
  // A colony keeps the speech of the closest older town. Isolated peoples have their own.
  const parent = w.villages
    .filter((u) => u.id < v.id && u.society && worldDistance(w, u, v) < 72)
    .sort((a, b) => worldDistance(w, a, v) - worldDistance(w, b, v))[0]
  if (parent) return structuredClone(parent.society!.tongue)
  const sounds = syllables.map((_, i) => hash(`${w.config.seed}/speech/${v.id}/${i}`) % 8)
  const t: Tongue = { name: '', sounds, origin: [...sounds] }
  t.name = word(t, 'people')
  return t
}
function drift(w: World, v: Village, partners: Village[]) {
  const t = v.society!.tongue
  const i = hash(`${v.id}/${w.day}/sound`) % t.sounds.length
  const partner = partners[hash(`${v.id}/${w.day}/partner`) % (partners.length || 1)]
  if (partner?.society && draw(w, v, 'borrow') < 0.35) t.sounds[i] = partner.society.tongue.sounds[i]
  else if (draw(w, v, 'drift') < 0.12) t.sounds[i] = (t.sounds[i] + 1 + (hash(v.name + w.day) % 7)) % 8
  if (t.sounds.filter((s, k) => s === t.origin[k]).length > 2) return
  const old = t.name
  t.origin = [...t.sounds]
  t.name = word(t, 'people')
  if (t.name !== old) log(w, 'society', `The speech of ${v.name} became its own language, ${t.name}.`, v)
}

/** The town's record, created on first use. */
export function society(w: World, v: Village): Society {
  return (v.society ??= {
    tongue: speech(w, v),
    firms: [],
    works: [],
    tools: 0,
    territory: 0,
    rivals: [],
    wars: [],
  })
}

// ——— Households ———
/** Couples and their minor children under one roof. */
export function households(people: Person[]) {
  const ids = new Map(people.map((p) => [p.id, p]))
  const homes = new Map<number, Person[]>()
  const head = (p: Person) =>
    p.partner !== undefined && ids.has(p.partner) ? Math.min(p.id, p.partner) : p.id
  for (const p of people) {
    const parent = adult(p) ? undefined : p.parents.map((id) => ids.get(id)).find((q) => q && adult(q))
    const home = head(parent ?? p)
    const members = homes.get(home)
    if (members) members.push(p)
    else homes.set(home, [p])
  }
  return [...homes.values()]
}
export const savings = (group: Person[]) => group.reduce((sum, p) => sum + (p.coins ?? 0), 0)
/** Parents manage children's coins, and partners close half the gap between their purses. */
function pool(home: Person[]) {
  const adults = home.filter(adult)
  if (home.length < 2 || !adults.length) return
  for (const child of home)
    if (!adult(child) && child.coins) {
      adults[0].coins = (adults[0].coins ?? 0) + child.coins
      child.coins = 0
    }
  const mean = savings(adults) / adults.length
  for (const p of adults) p.coins = (p.coins ?? 0) + (mean - (p.coins ?? 0)) / 2
}

// ——— Firms ———
export const firmCapital = (v: Village) => v.society?.firms.reduce((sum, f) => sum + f.capital, 0) ?? 0
const premises = { Market: 'Trading house', Workshop: 'Workshop', Windmill: 'Mill' } as const
const runs = (v: Village, kind: string) =>
  v.society?.firms.some(
    (f) => f.staff.length && (f.kind === kind || (kind === 'Workshop' && f.kind === 'Factory'))
  )
/** Working mills waste less grain, and trading houses shorten every deal. */
export const millRate = (v: Village) => (runs(v, 'Mill') ? 1.08 : 1)
export const dealRate = (v: Village) => (runs(v, 'Trading house') ? 0.8 : 1)
/** Extra yield from tools in the hands of each worker. */
export const toolRate = (v: Village) => 1 + 0.25 * clamp(v.society?.tools ?? 0)

function close(w: World, v: Village, f: Firm, reason: string) {
  v.wealth += f.capital
  v.society!.firms = v.society!.firms.filter((x) => x !== f)
  log(w, 'society', `The ${f.name} of ${v.name} closed ${reason}.`, v)
}
function charter(w: World, v: Village, p: Person, trade: string) {
  const seed = (p.coins ?? 0) / 2
  p.coins = seed
  const kind = trade === 'Workshop' && v.tech.includes('Steam power') ? 'Factory' : trade
  const name = `${p.name.split(' ').at(-1)} ${kind}`
  society(w, v).firms.push({
    id: w.nextId++,
    name,
    kind,
    owner: p.id,
    capital: seed,
    seed,
    staff: [],
    revenue: 0,
  })
  remember(w, p, `Opened the ${name}.`)
  log(w, 'society', `${p.name} opened the ${name} in ${v.name}.`, p, p.id)
}
/** Trades with a completed building and no proprietor. */
function vacancies(v: Village, sites: Building[]) {
  return Object.entries(premises).flatMap(([building, kind]) => {
    const taken =
      v.society?.firms.filter((f) => f.kind === kind || (kind === 'Workshop' && f.kind === 'Factory'))
        .length ?? 0
    return sites.filter((b) => b.kind === building).length > taken ? [kind as string] : []
  })
}
const founder = (v: Village, people: Person[], stake: number) =>
  // Nobody can risk savings that belong to everyone.
  (keeps(v, 'commons') ? [] : people)
    .filter(
      (p) => adult(p) && (p.coins ?? 0) >= stake && !v.society?.firms.some((f) => f.owner === p.id)
    )
    .sort((a, b) => (b.coins ?? 0) - (a.coins ?? 0) || a.id - b.id)[0]

function succession(w: World, v: Village, f: Firm, people: Person[]) {
  if (people.some((p) => p.id === f.owner)) return true
  // A frozen or traveling owner keeps the title. Otherwise kin, then staff, inherit.
  if (w.people.find((p) => p.id === f.owner)?.village === v.id) return true
  const heir =
    people.find((p) => adult(p) && (p.partner === f.owner || p.parents.includes(f.owner))) ??
    people.find((p) => adult(p) && f.staff.includes(p.id))
  if (!heir) return false
  f.owner = heir.id
  remember(w, heir, `Took over the ${f.name}.`)
  return true
}
function business(w: World, v: Village, people: Person[], sites: Building[]) {
  const s = v.society!
  const ids = new Map(people.map((p) => [p.id, p]))
  const adults = people.filter(adult).length || 1
  s.tools *= 0.94
  for (const f of [...s.firms]) {
    if (!succession(w, v, f, people)) {
      close(w, v, f, 'without an heir')
      continue
    }
    f.staff = f.staff.filter(
      (id) => ids.has(id) && id !== f.owner && ids.get(id)!.action !== 'Migrating'
    )
    const engaged = new Set(s.firms.flatMap((x) => [x.owner, ...x.staff]))
    // Applicants with a gift for crafts come first. A leader has other duties.
    const hires = people
      .filter(
        (p) => adult(p) && !engaged.has(p.id) && p.age < 65 * YEAR && p.id !== v.leader && p.health > 40
      )
      .sort((a, b) => (b.life?.skills.Artisan ?? 0) - (a.life?.skills.Artisan ?? 0))
    while (f.staff.length < 2 + 2 * architecture(v) && hires.length) f.staff.push(hires.shift()!.id)
    if (f.kind === 'Workshop' || f.kind === 'Factory') {
      const timber = Math.min(v.wood, 0.3 * f.staff.length)
      v.wood -= timber
      s.tools = Math.min(1.5, s.tools + (0.9 * timber * outputRate(v)) / adults)
    }
    // Residents with something to spare buy goods. Communal meals are never for sale here.
    const reach = Math.min(1, (1 + f.staff.length) / 5) * outputRate(v)
    f.revenue = 0
    for (const p of people) {
      if (p.id === f.owner || (p.coins ?? 0) < 0.3) continue
      const spent = Math.min(0.03 * p.coins! * reach, 0.25)
      p.coins! -= spent
      f.revenue += spent
    }
    const upkeep = Math.min(f.capital, 0.03)
    const tax = v.market?.taxFree ? 0 : 0.15 * f.revenue
    const wages = f.staff.length ? 0.5 * f.revenue : 0
    for (const id of f.staff) ids.get(id)!.coins = (ids.get(id)!.coins ?? 0) + wages / f.staff.length
    v.wealth += upkeep + tax
    f.capital += f.revenue - upkeep - tax - wages
    const owner = ids.get(f.owner)
    if (owner && f.capital > 1.5 * f.seed) {
      const dividend = (f.capital - 1.5 * f.seed) / 2
      f.capital -= dividend
      owner.coins = (owner.coins ?? 0) + dividend
    }
    if (f.capital < 0.05) close(w, v, f, 'after running out of money')
  }
  if (v.stability < 45 || draw(w, v, 'venture') > 0.15) return
  const [kind] = vacancies(v, sites)
  const p = kind && founder(v, people, 1.5)
  if (p) charter(w, v, p, kind)
}

// ——— Coinage ———
function coinage(w: World, v: Village, people: Person[], sites: Building[]) {
  const s = v.society!
  if (!s.currency) {
    const literate = v.tech.includes('Metallurgy') || v.tech.includes('Writing')
    if (!literate || v.wealth < people.length * 0.5 || !sites.some((b) => b.kind === 'Market')) return
    s.currency = { name: word(s.tongue, 'coin'), value: 1 }
    log(w, 'society', `${v.name} struck its own coin, the ${s.currency.name}.`, v)
  }
  // Confidence rests on order. More coins per person than there are goods dilute it.
  const money = (v.wealth + savings(people) + firmCapital(v)) / people.length
  const target = clamp((0.5 + v.stability / 125) / Math.max(1, money / (6 + 4 * s.tools)), 0.2, 1.8)
  s.currency.value += 0.1 * (target - s.currency.value)
}
/** Extra cost of settling a bill between two coinages. Barter towns pay no exchange fee. */
export function exchangeFee(v: Village, u: Village) {
  const a = v.society?.currency,
    b = u.society?.currency
  if (!a || !b) return 1
  if (a.name === b.name) return 0.95
  return 1.05 + 0.15 * Math.min(1, Math.abs(Math.log(a.value / b.value)))
}
function unify(w: World, v: Village, u: Village) {
  const a = v.society?.currency,
    b = u.society?.currency
  if (!a || !b || a.name === b.name) return
  const [strong, weak] = a.value >= b.value ? [v, u] : [u, v]
  weak.society!.currency = { ...strong.society!.currency! }
  log(
    w,
    'society',
    `${weak.name} adopted the ${strong.society!.currency!.name} of ${strong.name}.`,
    weak
  )
}

// ——— Customs ———
function observances(w: World, v: Village, people: Person[]) {
  if (keeps(v, 'commons')) {
    const adults = people.filter(adult)
    const share = savings(adults) / (adults.length || 1)
    for (const p of adults) p.coins = share
  }
  if (keeps(v, 'watch')) v.stability = clamp(v.stability + 1.2, 0, 100)
  // Baths burn timber for warm water and close when it runs out.
  if (keeps(v, 'baths')) {
    const fuel = 0.1 * people.length
    if (v.wood < fuel) keep(w, v, 'baths', false)
    else v.wood -= fuel
  }
  if (keeps(v, 'feasts') && w.day % 30 === 0) {
    const eaters = mouths(w, people)
    if (v.food < 4 * eaters) return
    v.food -= 0.5 * eaters
    if (v.flow?.day === w.day) v.flow.meals += 0.5 * eaters
    const guests = people.filter((p) => p.life && p.age >= 6 * YEAR && p.action !== 'Migrating')
    for (const p of guests) {
      p.hunger = Math.max(0, p.hunger - 10)
      const q = guests[hash(`${p.id}/${w.day}/feast`) % guests.length]
      if (q !== p) acquaint(w, p, q, 6)
    }
  }
}

// ——— Art ———
/** Works are performed for the people nearby, who grow closer and grieve less. */
function compose(w: World, v: Village, makers: Person[]) {
  const s = society(w, v)
  const talent = (p: Person) =>
    p.life!.curiosity + (p.life!.skills.Artisan ?? 0) + (hash(`${p.id}/${w.day}`) % 100) / 200
  const by = makers.reduce((a, b) => (talent(b) > talent(a) ? b : a))
  const [form, subject] = s.wars.length
    ? ['Lament', 'war']
    : by.life!.grief
      ? ['Elegy', 'loss']
      : by.faith > 45
        ? ['Hymn', 'sky']
        : v.tech.includes('Printing')
          ? ['Novel', 'city']
          : v.tech.includes('Writing')
            ? ['Epic', 'journey']
            : by.job === 'Artisan' || by.job === 'Builder'
              ? ['Carving', 'river']
              : ['Song', 'harvest']
  const title = `${word(s.tongue, subject)} ${word(s.tongue, by.name + w.day)}`
  s.works.unshift({ title, form, by: by.name, day: w.day })
  if (s.works.length > 8) s.works.pop()
  const reach = v.tech.includes('Printing') ? 16 : 7
  for (const p of present(w, v)) {
    if (p === by || !p.life || gridDistance(w, p, by) > reach) continue
    const change = 4 + 8 * p.life.empathy
    const bond = p.life.bonds.find((b) => b.id === by.id)
    if (bond) bond.affinity = clamp(bond.affinity + change, -100, 100)
    else if (p.life.bonds.length < 12) p.life.bonds.push({ id: by.id, affinity: change })
    if (p.life.grief) p.life.grief = Math.max(0, p.life.grief - 4)
    if (affinity(p, by.id) > 40) remember(w, p, `“${title}” by ${by.name} moved me.`)
  }
  by.life!.skills.Artisan = clamp((by.life!.skills.Artisan ?? 0) + 0.04)
  remember(w, by, `Finished “${title}”.`)
  log(w, 'society', `${by.name} of ${v.name} finished “${title}”, a ${form.toLowerCase()}.`, by, by.id)
}
const artists = (people: Person[]) => people.filter((p) => p.life && p.age >= 14 * YEAR && p.health > 30)
function art(w: World, v: Village, people: Person[]) {
  // Anyone fed, rested and off the food line may have time to make something.
  const free = artists(people).filter(
    (p) => p.hunger < 45 && p.action !== 'Gathering' && p.action !== 'Farming'
  )
  const curiosity = free.reduce((sum, p) => sum + p.life!.curiosity, 0)
  if (free.length && draw(w, v, 'art') < Math.min(0.5, 0.03 * curiosity)) compose(w, v, free)
}

export function societyDay(w: World) {
  if (!w.config.planet || w.day % 10) return
  const towns: Village[] = []
  for (const v of w.villages) {
    if (v.frozen) continue
    const people = present(w, v)
    if (!people.length) continue
    const s = society(w, v)
    const sites = w.buildings.filter((b) => b.village === v.id && b.progress >= 1)
    if (v.tech.includes('Steam power')) {
      const fuel = 0.05 * people.length
      s.fueled = v.wood >= fuel
      if (s.fueled) v.wood -= fuel
    }
    if (v.tech.includes('Medicine'))
      for (const p of people) if (p.hunger < 40) p.health = clamp(p.health + 4, 0, 100)
    for (const home of households(people)) pool(home)
    observances(w, v, people)
    business(w, v, people, sites)
    coinage(w, v, people, sites)
    invent(
      w,
      v,
      people,
      mouths(w, people),
      sites.some((b) => b.kind === 'Workshop')
    )
    if (w.day % (YEAR / 4) === 0) art(w, v, people)
    towns.push(v)
  }
  if (w.day % YEAR) return
  for (const v of towns) {
    const partners = towns.filter(
      (u) =>
        u !== v &&
        (relation(v, u) === 'Alliance' ||
          w.routes?.some((r) => (r.a === v.id && r.b === u.id) || (r.a === u.id && r.b === v.id)))
    )
    drift(w, v, partners)
    for (const u of partners)
      if (v.id < u.id && relation(v, u) === 'Alliance' && draw(w, v, 'union' + u.id) < 0.1)
        unify(w, v, u)
  }
}

// ——— Divine commands ———

export const societyPowers: Power[] = [
  ...inventions.map(({ name }) =>
    townPower(
      `Reveal ${name.toLowerCase()}`,
      name === 'Engineering' || name === 'Medicine' ? 2 : 3,
      [`Teach ${name.toLowerCase()}`],
      (w, v, people) => {
        if (!people.length) return vacant
        if (v.tech.includes(name)) return `${v.name} already knows ${name.toLowerCase()}.`
        if (!ready(v, name)) return `${v.name} must first learn ${missing(v, name).join(', ')}.`
        return () => {
          v.tech.push(name)
          log(w, 'discovery', `${v.name} learned ${name.toLowerCase()} by divine instruction.`, v)
        }
      }
    )
  ),
  ...fields.map((field) =>
    townPower(
      `Devote scholars to ${field.toLowerCase()}`,
      1,
      [`Prioritize ${field.toLowerCase()}`],
      (w, v, people) =>
        !people.length
          ? vacant
          : v.society?.focus === field && v.society.decreed
            ? 'Scholars already follow this decree.'
            : () => Object.assign(society(w, v), { focus: field, decreed: true })
    )
  ),
  townPower('Let scholars choose their path', 1, ['Free the scholars'], (_w, v) =>
    !v.society?.decreed
      ? 'Scholars already choose for themselves.'
      : () => {
          delete v.society!.decreed
          delete v.society!.focus
        }
  ),
  townPower('Inspire a masterpiece', 1, ['Inspire an artist', 'Create art'], (w, v, people) => {
    const makers = artists(people)
    return makers.length ? () => compose(w, v, makers) : 'No resident here can create art.'
  }),
  townPower('Charter a business', 1, ['Open a business', 'Found a company'], (w, v, people) => {
    const [kind] = vacancies(
      v,
      w.buildings.filter((b) => b.village === v.id && b.progress >= 1)
    )
    if (!kind) return 'This needs a completed market, workshop or mill without a proprietor.'
    const p = founder(v, people, 0.2)
    return p ? () => charter(w, v, p, kind) : 'No resident has the savings to open a business.'
  }),
  townPower('Dissolve the businesses', 2, ['Nationalize the businesses'], (w, v) =>
    !v.society?.firms.length
      ? 'No businesses operate here.'
      : () => {
          for (const f of [...v.society!.firms]) close(w, v, f, 'by divine decree')
        }
  ),
  townPower('Unite the currencies', 2, ['Create a common currency', 'Form a monetary union'], (w, v) => {
    const own = v.society?.currency
    if (!own) return `${v.name} has not struck a coin yet.`
    const others = w.villages.filter(
      (u) => !u.frozen && u.society?.currency && u.society.currency.name !== own.name
    )
    if (!others.length) return 'No other settlement uses a different coin.'
    return () => {
      for (const u of others) u.society!.currency = { ...own }
      log(w, 'society', `Every mint now strikes the ${own.name} of ${v.name}.`, v)
    }
  }),
  townPower('Unite the languages', 3, ['Grant a common tongue', 'Undo Babel'], (w, v) => {
    const t = v.society?.tongue
    if (!t) return 'This settlement has no recorded language yet.'
    const others = w.villages.filter((u) => u !== v && !u.frozen && u.society && intelligible(v, u) < 1)
    if (!others.length) return 'Everyone already understands this language.'
    return () => {
      for (const u of others) u.society!.tongue = structuredClone(t)
      log(w, 'society', `All peoples began to speak ${t.name}.`, v)
    }
  }),
  townPower('Confuse their speech', 3, ['Confuse their language'], (w, v, people) =>
    !people.length
      ? vacant
      : () => {
          const t = society(w, v).tongue
          t.sounds = t.sounds.map((s, i) => (s + 1 + (hash(`${w.day}/${v.id}/${i}`) % 7)) % 8)
          t.origin = [...t.sounds]
          t.name = word(t, 'people')
          log(w, 'society', `${v.name} woke speaking ${t.name}, a language no one else knows.`, v)
        }
  ),
]

export function reportSociety(w: World, v: Village): string {
  const s = v.society
  if (!w.config.planet || !s) return ''
  const safe = (t: unknown) =>
    String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const row = (label: string, value: unknown) =>
    `<div class="row"><span>${safe(label)}</span><b>${safe(value)}</b></div>`
  const homes = households(present(w, v))
    .map(savings)
    .sort((a, b) => b - a)
  const total = homes.reduce((a, b) => a + b, 0)
  const top = homes.slice(0, Math.max(1, Math.ceil(homes.length / 10))).reduce((a, b) => a + b, 0)
  return (
    '<h3>Era & language</h3>' +
    row('Era', era(v)) +
    row('Scholars pursue', (s.focus ?? 'Their own interests') + (s.decreed ? ' · decreed' : '')) +
    (v.tech.includes('Steam power') ? row('Engines', s.fueled ? 'Running' : 'Out of timber') : '') +
    row('Language', s.tongue.name) +
    row('Tools per adult', s.tools.toFixed(2)) +
    (s.toil ? row('Working day', s.toil > 1 ? 'Longer' : 'Shorter') : '') +
    (s.customs?.length ? '<p>' + safe(s.customs.map((k) => customs[k]).join(' · ')) + '</p>' : '') +
    '<h3>Households & business</h3>' +
    row('Households', homes.length) +
    (total > 0 ? row('Held by richest tenth', Math.round((100 * top) / total) + '%') : '') +
    row('Currency', s.currency ? `${s.currency.name} · ${s.currency.value.toFixed(2)}` : 'Barter') +
    s.firms.map((f) => row(f.name, `${1 + f.staff.length} people · ${f.capital.toFixed(1)}`)).join('') +
    (s.works.length
      ? '<h3>Art</h3>' + s.works.map((a) => row(a.title, `${a.form} · ${a.by}`)).join('')
      : '')
  )
}
