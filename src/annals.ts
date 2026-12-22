import { YEAR, type EventKind, type World } from './model'

// A yearly record of the world that is never trimmed. It only observes: nothing in
// the simulation reads it. Historical investigations start from it, and the chronicle
// shown to the player keeps only the latest 300 events.

export type Tally = { causes: Record<string, number>; kinds: Partial<Record<EventKind, number>> }
export type Annal = {
  year: number
  day: number
  population: number
  /** Totals since the world began. Subtract the previous year's for one year. */
  births: number
  deaths: number
  food: number
  faith: number
  towns: number
  buildings: number
  knowledge: number
  souls: number
  /** What people died of, and what kinds of events happened, during the year. */
  causes: Record<string, number>
  kinds: Partial<Record<EventKind, number>>
}

export const tally = (w: World): Tally => (w.tally ??= { causes: {}, kinds: {} })

export function note(w: World, kind: EventKind) {
  const t = tally(w).kinds
  t[kind] = (t[kind] ?? 0) + 1
}
export function mourn(w: World, cause: string) {
  const t = tally(w).causes
  t[cause] = (t[cause] ?? 0) + 1
}

export function annal(w: World) {
  const t = tally(w)
  const lived = new Set(w.people.map((p) => p.village))
  const known = new Set(w.villages.flatMap((v) => (lived.has(v.id) ? v.tech : [])))
  const entry: Annal = {
    year: Math.floor(w.day / YEAR),
    day: w.day,
    population: w.people.length,
    births: w.births,
    deaths: w.deaths,
    food: Math.round(w.villages.reduce((s, v) => s + v.food, 0)),
    faith: Math.round((w.people.reduce((s, p) => s + p.faith, 0) / (w.people.length || 1)) * 10) / 10,
    towns: lived.size,
    buildings: w.buildings.filter((b) => !b.ruin && b.progress >= 1).length,
    knowledge: known.size,
    souls: w.souls.length,
    causes: t.causes,
    kinds: t.kinds,
  }
  ;(w.annals ??= []).push(entry)
  w.tally = { causes: {}, kinds: {} }
}

/** One year's births and deaths from the running totals. */
export function yearly(annals: Annal[], i: number) {
  const a = annals[i],
    b = annals[i - 1]
  return { births: a.births - (b?.births ?? 0), deaths: a.deaths - (b?.deaths ?? 0) }
}
