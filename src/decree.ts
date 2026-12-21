import { amend, nature, natural, type Nature } from './biology'
import { laws } from './markets'
import { log, worldDistance, type Point, type World } from './model'

// Where, for whom and for how long a divine act holds. Commands state a scope in
// words, this module resolves it, and expired acts undo only what they changed.

// ——— Regions ———
export type Area = { label: string } & (
  | { kind: 'band'; from: number; to: number; both?: boolean }
  | { kind: 'biome'; biomes: string[] }
  | { kind: 'near'; x: number; z: number; radius: number }
)
export type Zone = {
  id: number
  key: 'rain' | 'temperature' | 'oxygen'
  value: number
  area: Area
  end?: number
}

const bands: [RegExp, Omit<Extract<Area, { kind: 'band' }>, 'kind'>][] = [
  [/^(?:tropics|tropical lands|equator)$/, { label: 'the tropics', from: -23.5, to: 23.5 }],
  [
    /^temperate (?:lands|zones?|regions?)$/,
    { label: 'the temperate lands', from: 23.5, to: 55, both: true },
  ],
  [/^(?:poles|polar (?:lands|regions?))$/, { label: 'the polar lands', from: 60, to: 90, both: true }],
  [/^(?:north|northern hemisphere)$/, { label: 'the northern hemisphere', from: 0, to: 90 }],
  [/^(?:south|southern hemisphere)$/, { label: 'the southern hemisphere', from: -90, to: 0 }],
  [/^(?:north pole|arctic)$/, { label: 'the north pole', from: 60, to: 90 }],
  [/^(?:south pole|antarctic)$/, { label: 'the south pole', from: -90, to: -60 }],
]
const biomes: [RegExp, string, string[]][] = [
  [/^deserts?$/, 'the deserts', ['desert']],
  [/^(?:forests|woodlands)$/, 'the forests', ['forest']],
  [/^(?:jungles?|rainforests?)$/, 'the jungles', ['tropic']],
  [/^(?:grasslands?|plains|meadows)$/, 'the grasslands', ['grass']],
  [/^(?:steppes?|savannas?)$/, 'the steppes', ['steppe']],
  [/^(?:tundras?|ice|ice caps|frozen lands)$/, 'the frozen lands', ['tundra', 'ice']],
]
/** Read a region from words such as “the tropics”, “Eldenwood” or “within 20 tiles of Eldenwood”. */
export function readArea(w: World, text: string, here?: Point): Area | undefined {
  const s = text
    .toLowerCase()
    .trim()
    .replace(/^(?:all )?the /, '')
  for (const [pattern, band] of bands) if (pattern.test(s)) return { kind: 'band', ...band }
  for (const [pattern, label, list] of biomes)
    if (pattern.test(s)) return { kind: 'biome', label, biomes: list }
  const near = s.match(/^(?:within )?(\d+) tiles (?:of|from|around) (.+)$/)
  const name = near ? near[2] : s
  const towns = w.villages.filter((v) => v.name.toLowerCase() === name)
  const at = towns.length === 1 ? towns[0] : name === 'here' ? here : undefined
  const radius = near ? +near[1] : 18
  if (!at || radius < 1 || radius > 200) return
  const place = towns.length ? towns[0].name : 'here'
  return {
    kind: 'near',
    x: at.x,
    z: at.z,
    radius,
    label: near
      ? `within ${radius} tiles of ${place}`
      : towns.length
        ? 'around ' + place
        : 'around here',
  }
}
export const latitude = (w: World, z: number) => 90 - ((z + 0.5) * 360) / w.config.size
export function within(w: World, area: Area, p: Point) {
  if (area.kind === 'near') return worldDistance(w, area, p) <= area.radius
  if (area.kind === 'band') {
    const lat = latitude(w, p.z)
    const at = area.both ? Math.abs(lat) : lat
    return at >= area.from && at <= area.to
  }
  const n = w.config.size
  const x = ((Math.round(p.x) % n) + n) % n
  const t = w.tiles[Math.round(p.z) * n + x]
  return !!t && t.h > 0 && area.biomes.includes(t.biome ?? '')
}

// Derived lookup for the climate model. Rebuilt whenever a zone changes.
type Field = { key: string; rain: Float32Array; heat: Float32Array; air: Float32Array }
const fields = new WeakMap<World, Field>()
function field(w: World) {
  const key = JSON.stringify(w.zones)
  const known = fields.get(w)
  if (known?.key === key) return known
  const made: Field = {
    key,
    rain: new Float32Array(w.tiles.length).fill(NaN),
    heat: new Float32Array(w.tiles.length).fill(NaN),
    air: new Float32Array(w.tiles.length).fill(NaN),
  }
  // Later decrees override earlier ones where they overlap.
  for (const zone of w.zones!) {
    const target = { rain: made.rain, temperature: made.heat, oxygen: made.air }[zone.key]
    for (let i = 0; i < w.tiles.length; i++) if (within(w, zone.area, w.tiles[i])) target[i] = zone.value
  }
  fields.set(w, made)
  return made
}
/** Rain multiplier on one tile. */
export function rainAt(w: World, i: number) {
  if (!w.zones?.length) return w.rain
  const local = field(w).rain[i]
  return Number.isNaN(local) ? w.rain : local
}
/** Degrees added to one tile by a regional decree. */
export function heatAt(w: World, i: number) {
  if (!w.zones?.length) return 0
  const local = field(w).heat[i]
  return Number.isNaN(local) ? 0 : local - w.temperature
}
/** Percent of oxygen in the air over one place. */
export function airAt(w: World, p: Point) {
  if (!w.zones?.length) return w.oxygen
  const n = w.config.size
  const local = field(w).air[Math.round(p.z) * n + (((Math.round(p.x) % n) + n) % n)]
  return local === undefined || Number.isNaN(local) ? w.oxygen : local
}
export function zone(w: World, key: Zone['key'], value: number, area: Area, days: number) {
  const same = JSON.stringify(area)
  w.zones = (w.zones ?? []).filter((z) => z.key !== key || JSON.stringify(z.area) !== same)
  w.zones.push({ id: w.nextId++, key, value, area, ...(days ? { end: w.day + days } : {}) })
}

// ——— Audiences ———
export type Audience = { label: string; species?: number; village?: number; area?: Area }
export const members = (w: World, a: Audience) =>
  w.people.filter(
    (p) =>
      (a.species === undefined || (p.species ?? 0) === a.species) &&
      (a.village === undefined || p.village === a.village) &&
      (!a.area || within(w, a.area, p))
  )

// ——— Time limits ———
type Change = { path: string; before: unknown; after: unknown }
export type Timer = { id: number; label: string; end: number; changes: Change[] }
const universal = ['disease', 'immortal', 'noSleep', 'afterlife'] as const
const personal = ['frozen', 'immortal', 'noSleep', 'prophet'] as const
const civic = ['assembly', 'suffrage', 'limits', 'pluralism', 'militia', 'pacifist'] as const
const social = ['toil', 'focus', 'decreed', 'customs'] as const
const cultural = ['school', 'sealed'] as const

/** Every standing rule a divine act can switch on or off, by path. One-time effects never appear here. */
export function standing(w: World) {
  const all = new Map<string, unknown>()
  const put = (path: string, value: unknown) => {
    if (value !== undefined && value !== false) all.set(path, structuredClone(value))
  }
  for (const k of universal) put('world/' + k, w[k])
  const n = nature(w)
  for (const k of Object.keys(natural) as (keyof Nature)[]) all.set('nature/' + k, n[k])
  for (const v of w.villages) {
    const at = 'town/' + v.id + '/'
    put(at + 'frozen/frozen', v.frozen)
    put(at + 'government/government', v.government)
    for (const k of Object.keys(laws) as (keyof typeof laws)[]) put(at + 'market/' + k, v.market?.[k])
    for (const k of civic) put(at + 'politics/' + k, v.politics?.[k])
    for (const k of social) put(at + 'society/' + k, v.society?.[k])
    for (const k of cultural) put(at + 'culture/' + k, v.culture?.[k])
    put(at + 'closed/closed', w.migration?.closed.includes(v.id))
  }
  for (const p of w.people) for (const k of personal) put('person/' + p.id + '/' + k, p[k])
  return all
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
export function difference(before: Map<string, unknown>, after: Map<string, unknown>): Change[] {
  return [...new Set([...before.keys(), ...after.keys()])]
    .filter((path) => !same(before.get(path), after.get(path)))
    .map((path) => ({ path, before: before.get(path), after: after.get(path) }))
}
function assign(object: object | undefined, key: string, value: unknown) {
  if (!object) return
  const target = object as Record<string, unknown>
  if (value === undefined) delete target[key]
  else target[key] = structuredClone(value)
}
function restore(w: World, { path, before }: Change) {
  const [scope, id, section, key] = path.split('/')
  if (scope === 'world') assign(w, id, before ?? false)
  else if (scope === 'nature') amend(w, { [id]: before })
  else if (scope === 'person')
    assign(
      w.people.find((p) => p.id === +id),
      section,
      before
    )
  else {
    const v = w.villages.find((v) => v.id === +id)
    if (!v) return
    if (section === 'closed') {
      const m = w.migration
      if (m) m.closed = before ? [...new Set([...m.closed, v.id])] : m.closed.filter((x) => x !== v.id)
    } else if (section === 'frozen' || section === 'government') assign(v, key, before)
    else assign(v[section as 'market' | 'politics' | 'society' | 'culture'], key, before)
  }
}
export function schedule(w: World, label: string, days: number, changes: Change[]) {
  ;(w.timers ??= []).push({ id: w.nextId++, label, end: w.day + days, changes })
}
/** Put back what an act changed, except where someone has since decided otherwise. */
function undo(w: World, timer: Timer) {
  const now = standing(w)
  for (const change of timer.changes) if (same(now.get(change.path), change.after)) restore(w, change)
}

export type Standing = { id: number; label: string; end?: number }
const wording = (w: World, z: Zone) =>
  z.key === 'rain'
    ? `Rainfall ${z.value}× · ${z.area.label}`
    : z.key === 'oxygen'
      ? `Oxygen ${z.value}% · ${z.area.label}`
      : `Climate baseline ${z.value}°C · ${z.area.label}`
/** Regional and timed acts in force, for the interface and for lifting them early. */
export const decrees = (w: World): Standing[] => [
  ...(w.zones ?? []).map((z) => ({ id: z.id, label: wording(w, z), end: z.end })),
  ...(w.timers ?? []).map((t) => ({ id: t.id, label: t.label, end: t.end })),
]
export function lift(w: World, id: number) {
  const timer = w.timers?.find((t) => t.id === id)
  if (timer) {
    w.timers = w.timers!.filter((t) => t !== timer)
    undo(w, timer)
  }
  w.zones = w.zones?.filter((z) => z.id !== id)
}
export function decreesDay(w: World) {
  if (!w.zones?.length && !w.timers?.length) return
  for (const d of decrees(w)) {
    if (d.end === undefined || w.day < d.end) continue
    lift(w, d.id)
    log(w, 'divine', `A decree ended · ${d.label}.`)
  }
}

// ——— Reading a scope from a command ———
const words: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  twelve: 12,
  twenty: 20,
  fifty: 50,
  hundred: 100,
}
const units: Record<string, number> = { day: 1, week: 7, season: 30, year: 120 }
export function readDuration(s: string) {
  const m = s.match(/ for (?:the next )?(\d+|[a-z]+)(?: hundred)? (day|week|season|year)s?$/i)
  if (!m) return
  const count = /^\d+$/.test(m[1]) ? +m[1] : words[m[1].toLowerCase()]
  if (count === undefined) return
  const hundred = / hundred /i.test(m[0]) && m[1].toLowerCase() !== 'hundred' ? 100 : 1
  return { rest: s.slice(0, m.index), days: count * hundred * units[m[2].toLowerCase()] }
}
/** “every Avian”, “all Avians”, “the Avians” and “Avians” all name one lineage. */
export function readSpecies(w: World, s: string) {
  for (const k of w.species ?? []) {
    const name = k.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const m = s.match(
      new RegExp(`(?<![\\p{L}\\d])(?:every |each |all (?:the )?|the )?${name}s?(?![\\p{L}\\d])`, 'iu')
    )
    if (m) return { id: k.id, name: k.name, rest: s.replace(m[0], 'everyone') }
  }
}
export function readPlace(w: World, s: string, here?: Point) {
  for (const m of s.matchAll(/ (?:in|across|over|throughout|around|near|within) /gi)) {
    const phrase = s.slice(m.index + m[0].length)
    const area = readArea(w, phrase, here)
    if (area) return { area, name: phrase, rest: s.slice(0, m.index) }
  }
}
