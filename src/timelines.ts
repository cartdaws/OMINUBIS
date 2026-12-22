import { YEAR, copyWorld, type World } from './model'
import {
  Divergence,
  fingerprint,
  frameInterval,
  framesOf,
  lineage,
  perform,
  retention,
  type Entry,
  type Frame,
  type Timeline,
} from './journal'

/** Where timelines and frames are kept. The browser uses IndexedDB; tests keep them in memory. */
export interface Shelf {
  put(t: Timeline): void
  frame(key: string, w: World): void
  drop(keys: string[]): void
}

const fresh = () =>
  Array.from({ length: 4 }, (_, i) =>
    ((Date.now() * (i + 1) + Math.random() * 1e9) >>> 0).toString(36)
  ).join('')

/**
 * The journal for a playing session: which timeline the live world is on, how far along its
 * entries it is, when to save frames, and when an act must start a new branch.
 */
export class Keeper {
  book: Timeline[] = []
  current = ''
  /** Entries of the current lineage already applied to the live world. */
  applied = 0
  private cache?: { id: string; entries: Entry[] }
  constructor(
    readonly shelf: Shelf,
    readonly version: string,
    readonly id: () => string = fresh
  ) {}

  get timeline() {
    return this.book.find((t) => t.id === this.current)!
  }
  get entries() {
    if (this.cache?.id !== this.current || this.cache.entries.length !== this.count())
      this.cache = { id: this.current, entries: lineage(this.book, this.current) }
    return this.cache.entries
  }
  private count() {
    const t = this.timeline
    return t ? t.entries.length + (t.parent ? (t.kept ?? 0) : 0) : 0
  }
  /** True while replaying history that already has later acts in it. */
  get behind() {
    return this.applied < this.entries.length
  }
  /**
   * True anywhere before the timeline's latest day. Its later days are already history,
   * fixed by its acts and its random stream, so anything new done here needs a branch.
   */
  past(w: World) {
    return this.behind || w.day < this.timeline.head.day
  }
  /** Recorded acts still to come on this timeline. */
  get ahead() {
    return this.entries.slice(this.applied)
  }

  /** A new first timeline, for a new world or a restored save. */
  begin(w: World, label: string, origin: Timeline['origin'] = 'genesis') {
    const t: Timeline = {
      id: this.id(),
      label,
      created: Date.now(),
      entries: [],
      frames: [],
      head: this.headOf(w),
      name: w.config.name,
      seed: w.config.seed,
      planet: !!w.config.planet,
      origin,
      version: this.version,
    }
    this.book.push(t)
    this.current = t.id
    this.applied = 0
    this.snap(w)
    this.shelf.put(t)
    return t
  }

  /** Split here. Later recorded acts stay on the old timeline. */
  branch(w: World, label?: string, origin: Timeline['origin'] = 'branch') {
    const from = this.timeline
    const t: Timeline = {
      ...from,
      id: this.id(),
      label:
        label ??
        from.label.replace(/ · branch \d+$/, '') + ' · branch ' + (this.children(from.id).length + 1),
      parent: from.id,
      kept: this.applied,
      fork: w.day,
      created: Date.now(),
      entries: [],
      frames: [],
      head: this.headOf(w),
      origin,
      version: this.version,
    }
    this.book.push(t)
    this.current = t.id
    this.snap(w)
    this.shelf.put(t)
    return t
  }

  children(id: string) {
    return this.book.filter((t) => t.parent === id)
  }

  /**
   * Keep a history an experiment ran as a branch of the moment it started from. Its entries
   * are what the experiment did at the start: a reroll of luck, a new act, or both.
   */
  graft(from: { id: string; applied: number; day: number }, w: World, prelude: Entry[], label: string) {
    const parent = this.book.find((t) => t.id === from.id)
    if (!parent) throw new Error('The timeline this experiment started from is gone.')
    const t: Timeline = {
      ...parent,
      id: this.id(),
      label,
      parent: parent.id,
      kept: from.applied,
      fork: from.day,
      created: Date.now(),
      entries: [...prelude],
      frames: [],
      head: this.headOf(w),
      origin: 'experiment',
      version: this.version,
    }
    this.book.push(t)
    this.current = t.id
    this.applied = from.applied + prelude.length
    this.snap(w)
    this.shelf.put(t)
    return t
  }

  /** Record an act before it is performed. Acting while behind history starts a branch. */
  record(w: World, entry: Entry) {
    let branched: Timeline | undefined
    if (this.past(w)) branched = this.branch(w)
    const t = this.timeline
    t.entries.push(entry)
    this.applied++
    t.head = this.headOf(w)
    this.shelf.put(t)
    return branched
  }

  /**
   * After each midnight: re-apply recorded acts that fall due, and save a frame when one is due.
   * A recorded act that no longer fits starts a new branch instead of stopping the world.
   */
  day(w: World) {
    const done: Entry[] = []
    let diverged: { entry: Entry; reason: string; branch: Timeline } | undefined
    const list = this.entries
    while (this.applied < list.length && list[this.applied].day <= w.day) {
      const e = list[this.applied]
      try {
        if (e.day < w.day) throw new Divergence('The day of this act has passed.', w.day, this.applied)
        perform(w, e)
        this.applied++
        done.push(e)
      } catch (error) {
        const branch = this.branch(w, undefined, 'divergence')
        diverged = { entry: e, reason: error instanceof Error ? error.message : String(error), branch }
        break
      }
    }
    const t = this.timeline
    if (!this.behind && w.day > t.head.day) t.head = this.headOf(w)
    const last = this.lastFrame()
    if (!last || w.day - last.day >= frameInterval(w, YEAR)) this.snap(w)
    return { done, diverged }
  }

  private lastFrame(): Frame | undefined {
    return framesOf(this.book, this.current).at(-1)
  }

  /** Save the live world as a frame of the current timeline. */
  snap(w: World, world = w) {
    const t = this.timeline
    const key = `${t.id}:${w.day}:${this.applied}`
    if (t.frames.some((f) => f.key === key)) return
    const f: Frame = {
      day: w.day,
      applied: this.applied,
      hash: fingerprint(world),
      key,
      version: this.version,
    }
    t.frames.push(f)
    if (!this.past(w)) t.head = this.headOf(w)
    this.shelf.frame(key, copyWorld(world))
    this.prune(w.day)
    this.shelf.put(t)
    return f
  }

  /** Accept a frame computed elsewhere, such as by a worker during a long skip. */
  adopt(f: Frame) {
    const t = this.timeline
    if (t.frames.some((x) => x.key === f.key)) return
    t.frames.push(f)
    t.frames.sort((a, b) => a.day - b.day || a.applied - b.applied)
  }

  /** Thin out older frames on the current timeline. */
  prune(today: number) {
    const t = this.timeline
    const kept = retention(t.frames, today, YEAR)
    if (kept.length === t.frames.length) return []
    const gone = t.frames.filter((f) => !kept.includes(f)).map((f) => f.key)
    t.frames = kept
    this.shelf.drop(gone)
    return gone
  }

  /** The live world is now this far along this timeline. */
  arrive(id: string, applied: number, w: World) {
    this.current = id
    this.applied = applied
    const t = this.timeline
    if (!this.past(w)) {
      t.head = this.headOf(w)
      this.shelf.put(t)
    }
  }

  /** Remove a timeline and every branch of it. The current timeline and its ancestors cannot be removed. */
  remove(id: string) {
    const doomed = new Set<string>([id])
    for (let grew = true; grew;) {
      grew = false
      for (const t of this.book)
        if (t.parent && doomed.has(t.parent) && !doomed.has(t.id)) {
          doomed.add(t.id)
          grew = true
        }
    }
    if (doomed.has(this.current)) throw new Error('Leave this timeline before removing it.')
    const gone = this.book.filter((t) => doomed.has(t.id))
    this.book = this.book.filter((t) => !doomed.has(t.id))
    this.shelf.drop(gone.flatMap((t) => t.frames.map((f) => f.key)))
    return gone
  }

  headOf(w: World) {
    return { day: w.day, population: w.people.length, towns: w.villages.length }
  }
}
