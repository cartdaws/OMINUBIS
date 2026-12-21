import { wellbeing, type Need } from './adaptation'
import { range, together } from './biology'
import { rift } from './doctrine'
import { remember } from './life'
import { YEAR, clamp, hash, worldDistance, type Person, type Village, type World } from './model'

// Nobody is told when to fight. Each adult weighs what they lack and the other
// town has, what it did to them, what they believe, whom they know there, what
// they stand to lose and how the last war went for them. A town goes to war
// when enough of its people, or a ruler with some support, want one.

/** What brought a person round to war. Shown in the chronicle. */
export type Motive = 'food' | 'wealth' | 'land' | 'old wrongs' | 'faith'
export type Council = {
  /** Share of adults in favor. */
  support: number
  yes: number
  adults: number
  willing: boolean
  motive: Motive
}

const per = (total: number, people: number) => total / Math.max(1, people)
/** How much more of something the other town visibly holds, from 0 to 1. */
const surplus = (theirs: number, ours: number) => clamp((theirs - ours) / (theirs + ours + 0.01))

export function might(w: World, v: Village, troops: Person[]) {
  const able = troops.reduce((sum, p) => sum + p.genes.strength * clamp(p.health / 100), 0)
  return (
    Math.sqrt(able) *
    (v.politics?.militia ? 1.4 : 1) *
    (v.tech.includes('Metallurgy') ? 1.25 : 1) *
    (w.buildings.some((b) => b.village === v.id && b.kind === 'Tower' && b.progress === 1) ? 1.3 : 1)
  )
}
/** Towns can only fight those they can reach. Wings and gills carry an army farther. */
export const reachable = (w: World, v: Village, u: Village, troops: Person[]) =>
  !!v.society?.rivals.includes(u.id) ||
  worldDistance(w, v, u) < 70 * range(together(w, troops)) ||
  !!w.routes?.some((r) => (r.a === v.id && r.b === u.id) || (r.a === u.id && r.b === v.id))

/** Every adult decides for themselves. Rulers without a council need fewer of them. */
export function council(
  w: World,
  v: Village,
  u: Village,
  troops: Person[],
  foes: Person[],
  grudge: number,
  fighting = false
): Council {
  const x = might(w, v, troops),
    y = might(w, u, foes)
  const danger = y / (x + y || 1)
  const richer = {
    food: surplus(per(u.food, foes.length), per(v.food, troops.length)),
    wealth: surplus(per(u.wealth, foes.length), per(v.wealth, troops.length)),
    land: v.society?.rivals.includes(u.id) ? 0.6 : 0,
  }
  const strangers = rift(w, v, u)
  const there = new Set(foes.map((p) => p.id))
  // What fighting did to this town the last time, learned as people lived it.
  const lesson = v.politics?.lesson ?? 0
  const causes: Record<Motive, number> = { food: 0, wealth: 0, land: 0, 'old wrongs': 0, faith: 0 }
  let yes = 0,
    ruler = false
  for (const p of troops) {
    const lack = (need: Need) => (p.felt ? 1 - p.felt[need] : 0)
    const [mercy = 0, , , , , , peace = 0] = p.creed ?? []
    const want: Record<Motive, number> = {
      food: 1.1 * lack('Food') * richer.food,
      wealth: 0.55 * lack('Means') * richer.wealth,
      land: 0.5 * (lack('Food') + lack('Shelter')) * richer.land,
      'old wrongs': 0.65 * (grudge / 100) * (1.2 - 0.6 * (p.life?.empathy ?? 0.5)),
      faith: v.politics?.pluralism ? 0 : 0.22 * strangers * clamp((p.faith - 40) / 60),
    }
    const kin = [p.partner, ...p.parents, ...(p.life?.children ?? [])]
    const ties =
      (kin.some((id) => id !== undefined && there.has(id)) ? 0.5 : 0) +
      Math.min(0.4, 0.2 * (p.life?.bonds.filter((b) => b.affinity > 20 && there.has(b.id)).length ?? 0))
    const fear =
      (p.immortal || w.immortal ? 0.15 : 0.75) * danger +
      (p.life?.children?.length ? 0.06 : 0) +
      (p.health < 60 ? 0.12 : 0)
    let sum = lesson - fear - ties - 0.25 * peace - 0.12 * mercy
    for (const k in want) sum += want[k as Motive]
    // Someone already at war weighs the fight itself, not the prospect of one.
    if (fighting) sum += 0.15
    if (sum <= 0) continue
    yes++
    if (p.id === v.leader) ruler = true
    const cause = (Object.keys(want) as Motive[]).reduce((a, b) => (want[b] > want[a] ? b : a))
    causes[cause]++
  }
  const support = per(yes, troops.length)
  const shared =
    v.politics?.assembly || ['Council', 'Republic', 'Kin group'].includes(v.government) || !v.leader
  return {
    support,
    yes,
    adults: troops.length,
    willing: shared ? support > 0.5 : ruler && support > 0.25,
    motive: (Object.keys(causes) as Motive[]).reduce((a, b) => (causes[b] > causes[a] ? b : a)),
  }
}

/** Residents remember a war by how it changed their own lives. */
export function begin(w: World, v: Village, u: Village, troops: Person[]) {
  if (!v.politics) return
  v.politics.before = mean(troops)
  for (const p of troops) if (p.id === v.leader) remember(w, p, `Led ${v.name} to war with ${u.name}.`)
}
export function learn(v: Village, troops: Person[]) {
  const s = v.politics
  if (s?.before === undefined) return
  const change = mean(troops) - s.before
  // Every death touches a household. Survivors weigh them against what was gained.
  const loss = (s.fallen ?? 0) / Math.max(1, troops.length)
  s.lesson = clamp(0.5 * (s.lesson ?? 0) + 1.5 * change - 4 * loss, -0.7, 0.4)
  delete s.before
  delete s.fallen
}
const mean = (people: Person[]) =>
  people.reduce((sum, p) => sum + (p.felt ? wellbeing(p.felt) : 0.7), 0) / Math.max(1, people.length)

/** Who falls in ten days of fighting, and how badly. Immortals only bleed. */
export function wounds(w: World, v: Village, people: Person[], danger: number) {
  const risk = (v.politics?.militia ? 0.04 : 0.08) * (0.4 + 1.2 * danger)
  return people
    .filter((p) => p.age >= 18 * YEAR && p.age < 60 * YEAR)
    .map((p) => ({ p, roll: hash(`${w.config.seed}/${p.id}/${w.day}/war`) / 4294967296 }))
    .filter(({ roll }) => roll < risk)
    .map(({ p, roll }) => ({ p, harm: 15 + 95 * (1 - roll / risk) ** 2 }))
}
