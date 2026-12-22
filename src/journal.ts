import { copyWorld, hash, type Point, type World } from './model'
import { advance } from './sim'
import { enact, plan as compile, type Plan } from './divine'
import { createSpecies, type Species } from './species'
import type { Selection } from './model'

// A timeline is a starting world plus everything the player did to it, in order.
// The simulation is deterministic, so the same start and the same acts give the
// same world on any day. Snapshots ("frames") only save replay time, and each
// carries a fingerprint so a replay can prove it arrived where history went.

/** One thing done to the world from outside, on the day it was done. */
export type Entry = { day: number; title: string; rng: number; nextId: number } & (
  | { kind: 'act'; plan: Plan; text?: string; target?: Selection }
  | { kind: 'species'; species: Species; count: number; point: Point }
  /** A reroll of the random stream, used to repeat an experiment under different luck. */
  | { kind: 'chance'; seed: number }
)

/** A saved world partway along a timeline: the day, and how many entries had been applied. */
export type Frame = { day: number; applied: number; hash: string; key: string; version?: string }

export type Timeline = {
  id: string
  label: string
  /** The timeline this one split from, how many of its entries it keeps, and the day it split. */
  parent?: string
  kept?: number
  fork?: number
  created: number
  /** Entries after the split. Inherited entries are read from the parent. */
  entries: Entry[]
  frames: Frame[]
  head: { day: number; population: number; towns: number }
  name: string
  seed: string
  planet: boolean
  /** How the timeline began. */
  origin: 'genesis' | 'save' | 'branch' | 'experiment' | 'divergence'
  /** Version of OMINUBIS that recorded it. */
  version: string
}

export class Divergence extends Error {
  constructor(
    message: string,
    readonly day: number,
    readonly applied: number
  ) {
    super(message)
  }
}

/** A short hash of everything that can change what happens next. The clock and the tracking list are left out. */
export function fingerprint(w: World): string {
  const { clock: _clock, tracked: _tracked, ...state } = w
  const s = JSON.stringify(state)
  // cyrb53: two 32-bit lanes are plenty to tell worlds apart.
  let h1 = 0xdeadbeef,
    h2 = 0x41c6ce57
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
}

const stamp = (w: World) => ({ day: w.day, rng: w.rng, nextId: w.nextId })

export function actEntry(w: World, p: Plan, text?: string, target?: Selection): Entry {
  return { ...stamp(w), kind: 'act', title: p.title, plan: structuredClone(p), text, target }
}
export function speciesEntry(w: World, species: Species, count: number, point: Point): Entry {
  return {
    ...stamp(w),
    kind: 'species',
    title: species.name + ' entered the world',
    species: structuredClone(species),
    count,
    point: { x: point.x, z: point.z },
  }
}
export function chanceEntry(w: World, seed: number): Entry {
  return { ...stamp(w), kind: 'chance', title: 'Chance rerolled', seed }
}

/**
 * Apply an entry. Strict replay insists on the exact state the entry was recorded in.
 * Loose replay, used by experiments and investigations under different luck, applies
 * an act wherever it still makes sense and reports why when it does not.
 */
export function perform(w: World, e: Entry, strict = true): string | undefined {
  if (strict && (w.day !== e.day || w.rng !== e.rng || w.nextId !== e.nextId))
    throw new Divergence(`“${e.title}” no longer meets the world it was made in.`, w.day, -1)
  try {
    if (e.kind === 'chance') w.rng = hash(w.rng + '/' + e.seed) || 1
    else if (e.kind === 'species') createSpecies(w, e.species, e.count, e.point)
    else if (strict) enact(w, e.plan)
    else if (e.text !== undefined) {
      // The same words, read again in this version of the world.
      const p = compile(w, e.text, e.target)
      if (p.error) return p.error
      enact(w, p)
    } else enact(w, e.plan, false)
  } catch (error) {
    if (strict) throw new Divergence(error instanceof Error ? error.message : String(error), w.day, -1)
    return error instanceof Error ? error.message : String(error)
  }
}

/** Every entry a timeline carries, inherited ones first. */
export function lineage(book: Timeline[], id: string): Entry[] {
  const t = book.find((t) => t.id === id)
  if (!t) throw new Error('Unknown timeline ' + id)
  if (!t.parent) return t.entries
  return [...lineage(book, t.parent).slice(0, t.kept ?? 0), ...t.entries]
}

/** The chain of timelines from the first one down to this one. */
export function ancestry(book: Timeline[], id: string): Timeline[] {
  const t = book.find((t) => t.id === id)
  if (!t) return []
  return t.parent ? [...ancestry(book, t.parent), t] : [t]
}

/**
 * Frames this timeline may start a replay from. A parent's frame counts if it was taken
 * no later than the split and before any entry the branch dropped.
 */
export function framesOf(book: Timeline[], id: string): Frame[] {
  const chain = ancestry(book, id)
  const usable: Frame[] = []
  let limit = { day: Infinity, applied: Infinity }
  for (let i = chain.length - 1; i >= 0; i--) {
    const t = chain[i]
    for (const f of t.frames) if (f.day <= limit.day && f.applied <= limit.applied) usable.push(f)
    if (t.parent) {
      // A branch inherits `kept` entries counted through its parent's own lineage.
      limit = { day: Math.min(limit.day, t.fork ?? 0), applied: Math.min(limit.applied, t.kept ?? 0) }
    }
  }
  return usable.sort((a, b) => a.day - b.day || a.applied - b.applied)
}

/** The latest frame from which a replay can reach this day and this many applied entries. */
export function nearest(frames: Frame[], day: number, applied: number) {
  let best: Frame | undefined
  for (const f of frames) if (f.day <= day && f.applied <= applied) best = f
  return best
}

/** How many entries have taken place by the end of a day (or before it starts, when `before`). */
export function appliedBy(entries: Entry[], day: number, before = false) {
  let n = 0
  while (n < entries.length && (before ? entries[n].day < day : entries[n].day <= day)) n++
  return n
}

export type Replay = {
  /** Entries applied when the replay began, and where it should stop. */
  from: number
  until: { day: number; applied: number }
  /** Frames to verify on the way, if their day and entry count are reached. */
  checks?: Frame[]
  strict?: boolean
  /** Entries to leave out, by index in the lineage. Implies loose replay. */
  skip?: number[]
  onDay?: (w: World) => void
}

/**
 * Bring a world forward along its entries. Returns how many entries were applied
 * and any that could not be under loose replay.
 */
export function replay(w: World, entries: Entry[], r: Replay) {
  const strict = r.strict ?? !r.skip?.length
  const skip = new Set(r.skip)
  const problems: { entry: number; reason: string }[] = []
  let applied = r.from
  const verify = () => {
    for (const f of r.checks ?? [])
      if (f.day === w.day && f.applied === applied && fingerprint(w) !== f.hash)
        throw new Divergence(`On day ${w.day} the replay did not match the saved world.`, w.day, applied)
  }
  const apply = () => {
    while (applied < r.until.applied && applied < entries.length && entries[applied].day === w.day) {
      if (!skip.has(applied)) {
        const reason = perform(w, entries[applied], strict)
        if (reason) problems.push({ entry: applied, reason })
      }
      applied++
      verify()
    }
  }
  if (w.day > r.until.day) throw new RangeError('This frame is later than the requested day.')
  apply()
  while (w.day < r.until.day) {
    const next = applied < r.until.applied ? (entries[applied]?.day ?? Infinity) : Infinity
    if (next < w.day)
      throw new Divergence('An entry was dated before the frame it follows.', w.day, applied)
    advance(w, 1)
    r.onDay?.(w)
    verify()
    apply()
  }
  return { applied, problems }
}

/** Copy a frame's world and replay it to the requested point. */
export function travel(
  start: World,
  frame: Frame,
  entries: Entry[],
  until: Replay['until'],
  checks?: Frame[]
) {
  const w = copyWorld(start)
  if (fingerprint(w) !== frame.hash)
    throw new Divergence(`The saved world for day ${frame.day} is damaged.`, frame.day, frame.applied)
  const { applied } = replay(w, entries, { from: frame.applied, until, checks })
  return { w, applied }
}

/**
 * Which frames to keep. Recent history stays dense and distant history thins out, so
 * storage grows with the logarithm of age. The first frame of each timeline is always kept,
 * as is any frame a branch splits from.
 */
export function retention(
  frames: Frame[],
  today: number,
  year: number,
  anchors: Set<string> = new Set()
) {
  const keep = new Set<string>()
  if (frames[0]) keep.add(frames[0].key)
  // The earliest frame in each slot is kept, so a slot never changes hands as time goes on
  // and a long skip can decide which frames to send before it reaches the end.
  const taken = new Set<string>()
  for (const f of frames) {
    if (anchors.has(f.key)) keep.add(f.key)
    const slot = slotOf(f.day, today, year)
    if (slot && taken.has(slot)) continue
    if (slot) taken.add(slot)
    keep.add(f.key)
  }
  return frames.filter((f) => keep.has(f.key))
}

/** Which retention slot a frame of this day falls in, or nothing when every frame that recent is kept. */
export function slotOf(day: number, today: number, year: number) {
  const age = today - day
  const band = bands.findIndex((b) => age <= b.age * year)
  const every = bands[band].every * year
  return every ? band + ':' + Math.floor(day / every) : ''
}
const bands = [
  { age: 2, every: 0 },
  { age: 20, every: 1 },
  { age: 200, every: 10 },
  { age: Infinity, every: 100 },
]

/** Days between automatic frames. Large worlds replay more slowly, so they also save less often. */
export const frameInterval = (w: World, year: number) =>
  w.config.planet && w.config.size > 128 ? 5 * year : w.config.planet ? 2 * year : year
