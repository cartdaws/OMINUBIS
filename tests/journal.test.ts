import test from 'node:test'
import assert from 'node:assert/strict'
import { YEAR, copyWorld, defaults, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { enact, plan } from '../src/divine'
import {
  actEntry,
  appliedBy,
  fingerprint,
  framesOf,
  lineage,
  nearest,
  replay,
  retention,
  travel as travelFrom,
  slotOf,
  type Frame,
} from '../src/journal'
import { Keeper, type Shelf } from '../src/timelines'
import { annal } from '../src/annals'
import { runTrial } from '../src/trials'

/** Frames kept in memory, as IndexedDB keeps them in the browser. */
function memory() {
  const frames = new Map<string, World>()
  const shelf: Shelf = {
    put: () => {},
    frame: (key, w) => frames.set(key, copyWorld(w)),
    drop: (keys) => keys.forEach((k) => frames.delete(k)),
  }
  return { frames, shelf }
}
let n = 0
const ids = () => 't' + ++n

/** Live play: a command is previewed, recorded, then performed. */
function act(k: Keeper, w: World, text: string, target = {}) {
  const p = plan(w, text, target)
  assert.equal(p.error, undefined, text + ': ' + p.error)
  const branched = k.record(w, actEntry(w, p, text, target))
  enact(w, p)
  return branched
}

/** Advance one day at a time as the frame loop does, keeping a hash for every day. */
function live(
  k: Keeper,
  w: World,
  days: number,
  seen: Map<number, string>,
  acts: Record<number, string[]> = {}
) {
  for (let i = 0; i < days; i++) {
    advance(w, 1)
    k.day(w)
    for (const text of acts[w.day] ?? []) act(k, w, text)
    seen.set(w.day, fingerprint(w))
  }
}

/** Replay a timeline from its best frame, the way travel does. */
function travel(k: Keeper, frames: Map<string, World>, id: string, day: number) {
  const entries = lineage(k.book, id)
  const applied = appliedBy(entries, day)
  const f = nearest(framesOf(k.book, id), day, applied)!
  const w = copyWorld(frames.get(f.key)!)
  replay(w, entries, { from: f.applied, until: { day, applied }, checks: framesOf(k.book, id) })
  return { w, applied }
}

const acts = {
  40: ['Make it rain for 30 days'],
  90: ['Grow a forest here', 'Spawn 3 people here'],
  91: ['Heal everyone'],
  200: ['Set the temperature to 26 °C for 1 year'],
}

test('a fingerprint ignores the clock and the tracking list, and nothing else', () => {
  const w = createWorld({ ...defaults, seed: 'print' })
  const a = fingerprint(w)
  const b = copyWorld(w)
  b.clock = 3
  b.tracked = [1, 2]
  assert.equal(fingerprint(b), a)
  b.people[0].hunger += 0.001
  assert.notEqual(fingerprint(b), a)
})

test('replay reaches the same world on any day, from any saved frame', () => {
  const { frames, shelf } = memory()
  const w = createWorld({ ...defaults, seed: 'journal', population: 24 })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w, 'First')
  const seen = new Map<number, string>()
  live(k, w, 3 * YEAR + 17, seen, acts)
  assert.equal(k.entries.length, 5)
  assert.ok(k.timeline.frames.length >= 3, 'yearly frames')
  for (const day of [1, 40, 41, 90, 91, 92, 150, 200, 250, YEAR * 2 + 3, 3 * YEAR + 17]) {
    const { w: back } = travel(k, frames, k.current, day)
    assert.equal(back.day, day)
    assert.equal(fingerprint(back), seen.get(day), 'day ' + day)
  }
})

test('going back replays recorded acts, and a new act starts a branch', () => {
  const { frames, shelf } = memory()
  const w0 = createWorld({ ...defaults, seed: 'branching', population: 24 })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w0, 'First')
  const seen = new Map<number, string>()
  let w = w0
  live(k, w, 300, seen, acts)
  const trunk = k.current
  // Back to day 60: one act behind us, four still recorded ahead.
  let back = travel(k, frames, trunk, 60)
  w = back.w
  k.arrive(trunk, back.applied, w)
  assert.equal(k.applied, 1)
  assert.ok(k.behind)
  const again = new Map<number, string>()
  live(k, w, 160, again)
  assert.equal(k.applied, 5, 'recorded acts happened again')
  assert.equal(fingerprint(w), seen.get(220))
  // Back to day 60 once more, and this time do something else on day 70.
  back = travel(k, frames, trunk, 60)
  w = back.w
  k.arrive(trunk, back.applied, w)
  live(k, w, 9, again)
  const branched = act(k, w, 'Grow a forest here', {
    point: { x: w.villages[0].x + 4, z: w.villages[0].z },
  })
  assert.ok(branched, 'a branch was made')
  assert.equal(branched!.parent, trunk)
  assert.equal(branched!.kept, 1)
  assert.equal(branched!.fork, 69)
  assert.equal(lineage(k.book, trunk).length, 5, 'the old timeline keeps its acts')
  assert.equal(lineage(k.book, k.current).length, 2)
  const mine = new Map<number, string>()
  live(k, w, 100, mine)
  assert.equal(k.applied, 2, 'acts of the old timeline are not replayed on the branch')
  assert.notEqual(mine.get(169), seen.get(169))
  // Both timelines replay from their own frames.
  assert.equal(fingerprint(travel(k, frames, k.current, 150).w), mine.get(150))
  assert.equal(fingerprint(travel(k, frames, trunk, 250).w), seen.get(250))
  // The branch may start from the trunk's frames before the split, never after it.
  const usable = framesOf(k.book, k.current)
  assert.ok(usable.every((f) => f.day <= 69 || f.key.startsWith(k.current)))
})

test('an act that no longer fits its moment starts a branch rather than stopping time', () => {
  const { frames, shelf } = memory()
  const w0 = createWorld({ ...defaults, seed: 'diverge', population: 24 })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w0, 'First')
  live(k, w0, 100, new Map(), acts)
  const trunk = k.current
  const { w, applied } = travel(k, frames, trunk, 50)
  k.arrive(trunk, applied, w)
  // Someone meddled: the world now differs from the one the next act was made in.
  w.rng ^= 1
  let note: ReturnType<Keeper['day']>['diverged']
  for (let i = 0; i < 50 && !note; i++) {
    advance(w, 1)
    note = k.day(w).diverged
  }
  assert.ok(note, 'divergence reported')
  assert.equal(note!.branch.origin, 'divergence')
  assert.equal(note!.entry.title, 'Grow a forest')
  assert.equal(k.current, note!.branch.id)
  assert.equal(k.behind, false)
})

test('a replay that does not match a saved frame is caught', () => {
  const { frames, shelf } = memory()
  const w = createWorld({ ...defaults, seed: 'tamper', population: 20 })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w, 'First')
  live(k, w, YEAR + 5, new Map())
  const [first, second] = k.timeline.frames
  assert.equal(second.day, YEAR)
  const start = frames.get(first.key)!
  start.people[0].health = 1
  // Loaded as a starting point, the damaged frame is refused at once.
  assert.throws(() => travelFrom(start, first, k.entries, { day: YEAR + 1, applied: 0 }), /damaged/)
  // Replayed past a good frame, a damaged start is caught when the two disagree.
  const w2 = copyWorld(start)
  assert.throws(
    () => replay(w2, k.entries, { from: 0, until: { day: YEAR + 1, applied: 0 }, checks: [second] }),
    /did not match/
  )
})

test('older frames thin out while recent ones stay dense', () => {
  const frames: Frame[] = []
  for (let day = 0; day <= 300 * YEAR; day += YEAR / 2)
    frames.push({ day, applied: 0, hash: '', key: String(day) })
  const today = 300 * YEAR
  const kept = retention(frames, today, YEAR)
  assert.equal(kept[0].day, 0)
  assert.ok(kept.length < 60, `${kept.length} frames kept`)
  // Every frame from the last two years, one a year to twenty, one a decade to two hundred.
  assert.ok(kept.filter((f) => today - f.day <= 2 * YEAR).length >= 4)
  const slots = kept.map((f) => slotOf(f.day, today, YEAR)).filter(Boolean)
  assert.equal(new Set(slots).size, slots.length, 'one frame per slot')
  // Thinning again later keeps a subset: what was dropped is never needed back.
  const later = retention(kept, today + 50 * YEAR, YEAR)
  assert.ok(later.every((f) => kept.includes(f)))
})

test('two dozen branches evolve on their own and each replays exactly', () => {
  const { frames, shelf } = memory()
  const w0 = createWorld({ ...defaults, seed: 'many', population: 20 })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w0, 'Trunk')
  const trunkSeen = new Map<number, string>()
  live(k, w0, 200, trunkSeen, acts)
  const trunk = k.current
  const commands = ['Make it rain for 10 days', 'Heal everyone', 'Spawn 2 people here', 'Bless everyone']
  const ends: { id: string; day: number; hash: string }[] = []
  for (let i = 0; i < 24; i++) {
    const day = 20 + i * 7
    const parent = i % 3 === 2 && ends.length ? ends.at(-1)!.id : trunk
    const back = travel(k, frames, parent, Math.min(day, k.book.find((t) => t.id === parent)!.head.day))
    const w = back.w
    k.arrive(parent, back.applied, w)
    live(k, w, 3, new Map())
    const made = act(k, w, commands[i % commands.length])
    if (!made) k.branch(w)
    live(k, w, 30 + i, new Map())
    ends.push({ id: k.current, day: w.day, hash: fingerprint(w) })
  }
  assert.equal(new Set(ends.map((e) => e.id)).size, 24)
  assert.ok(k.book.length >= 25)
  for (const e of ends) assert.equal(fingerprint(travel(k, frames, e.id, e.day).w), e.hash, e.id)
  // The trunk was never disturbed.
  assert.equal(fingerprint(travel(k, frames, trunk, 200).w), trunkSeen.get(200))
  // Removing a branch removes its own branches and frames, not anyone else's.
  const victim = ends[1].id
  const before = frames.size
  const gone = k.remove(k.book.find((t) => t.id === victim)!.parent === trunk ? victim : ends[0].id)
  assert.ok(gone.length >= 1)
  assert.ok(frames.size < before)
  for (const e of ends.filter((e) => k.book.some((t) => t.id === e.id)))
    assert.equal(fingerprint(travel(k, frames, e.id, e.day).w), e.hash)
})

test('the annals keep a yearly record that nothing in the world reads', () => {
  const a = createWorld({ ...defaults, seed: 'annals', population: 30 })
  const b = copyWorld(a)
  advance(a, 3 * YEAR)
  assert.equal(a.annals!.length, 3)
  assert.deepEqual(
    a.annals!.map((x) => x.year),
    [1, 2, 3]
  )
  assert.ok(a.annals![0].kinds.birth! >= 0)
  // Erasing the record changes nothing that follows.
  advance(b, 2 * YEAR)
  delete b.annals
  advance(b, YEAR)
  assert.equal(b.annals!.length, 1)
  delete a.annals
  delete b.annals
  assert.deepEqual(a, b)
  annal(a)
  assert.equal(a.annals!.length, 1)
})

test('worlds saved by 0.4.4 open, run, and replay along a new timeline', async () => {
  const { gunzipSync } = await import('node:zlib')
  const { readFileSync } = await import('node:fs')
  const { upgrade, WORLD_SCHEMA } = await import('../src/schema')
  const saved = JSON.parse(gunzipSync(readFileSync('tests/fixtures/worlds-0.4.4.json.gz')).toString())
  for (const name of ['island', 'planet'] as const) {
    const record = saved[name]
    assert.equal(record.schema, 1)
    const w = upgrade(record.world, record.schema)
    for (const s of w.souls) assert.equal(typeof s.died, 'number')
    if (name === 'planet') {
      assert.equal(w.souls.length, 4)
      assert.ok(
        w.villages.some((v) => v.frozen),
        'a town still stands still'
      )
      assert.equal(w.timers!.length, 1, 'the timed decree survived')
    }
    const { frames, shelf } = memory()
    const k = new Keeper(shelf, 'test', ids)
    k.begin(w, name, 'save')
    const seen = new Map<number, string>()
    const start = w.day
    live(k, w, 200, seen)
    // The decree's two years have not yet passed. Twenty days later they have.
    if (name === 'planet') {
      assert.equal(w.timers!.length, 1)
      assert.equal(w.immortal, true)
    }
    live(k, w, 50, seen)
    if (name === 'planet') {
      assert.equal(w.timers!.length, 0)
      assert.equal(w.immortal, false)
    }
    assert.ok(w.annals!.length >= 2)
    // Replays land on either side of the expiry exactly.
    for (const day of [start + 200, start + 249])
      assert.equal(fingerprint(travel(k, frames, k.current, day).w), seen.get(day))
    if (name === 'planet') assert.equal(travel(k, frames, k.current, start + 200).w.timers!.length, 1)
  }
  assert.throws(() => upgrade(saved.island.world, WORLD_SCHEMA + 1), /newer version/)
})

test('a history kept from an experiment becomes a branch that replays to the same world', () => {
  const { frames, shelf } = memory()
  const w = createWorld({ ...defaults, size: 48, seed: 'graft' })
  const k = new Keeper(shelf, 'test', ids)
  k.begin(w, 'Graft')
  const seen = new Map<number, string>()
  live(k, w, 60, seen, { 20: ['Make it rain for 30 days'] })
  const from = { id: k.current, applied: k.applied, day: w.day }
  // An experiment arm: rerolled luck and a new act, run for a season.
  const arm = runTrial(copyWorld(w), {
    entries: [],
    from: 0,
    until: { day: w.day + 40, applied: 0 },
    seed: 3,
    act: { text: 'Bless everyone' },
    every: 40,
    keep: true,
  })
  assert.equal(arm.error, undefined)
  assert.equal(arm.prelude.length, 2)
  const t = k.graft(from, arm.final!, arm.prelude, 'Graft · Bless everyone')
  assert.equal(t.parent, from.id)
  assert.equal(t.origin, 'experiment')
  assert.equal(k.current, t.id)
  // The original timeline is untouched, and the branch replays from its parent's frames.
  assert.equal(k.book.find((x) => x.id === from.id)!.head.day, 60)
  const back = travel(k, frames, t.id, from.day + 40)
  assert.equal(fingerprint(back.w), fingerprint(arm.final!))
  const middle = travel(k, frames, t.id, from.day + 15)
  assert.equal(middle.w.day, from.day + 15)
})
