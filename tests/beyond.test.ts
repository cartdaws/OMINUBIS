import test from 'node:test'
import assert from 'node:assert/strict'
import { enact, plan } from '../src/divine'
import { YEAR, planetDefaults, type Person, type Selection, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { beliefOf, realmFor } from '../src/beyond'

const start = createWorld({ ...planetDefaults, size: 128, seed: 'beyond' })
advance(start, YEAR)
const copy = () => JSON.parse(JSON.stringify(start)) as World
const command = (w: World, text: string, target: Selection = {}) => {
  const p = plan(w, text, target)
  assert.equal(p.error, undefined, text + ' — ' + p.error)
  enact(w, p)
}
const adults = (w: World) =>
  w.people.filter((p) => p.age > 18 * YEAR && p.age < 50 * YEAR && !p.immortal)
const kill = (w: World, p: Person) => command(w, 'Take this life', { person: p.id })
const soul = (w: World, id: number) => w.souls.find((s) => s.id === id)!

test('realms are not open until there is an afterlife, and each soul goes where its life leads', () => {
  const w = copy()
  assert.match(plan(w, 'Open a paradise for the faithful').error!, /Establish an afterlife first/)
  command(w, 'Establish an afterlife')
  command(w, 'Open a paradise for the faithful')
  command(w, 'Open a place of torment for the faithless')
  command(w, 'Open a quiet realm for everyone')
  assert.match(plan(w, 'Create a heaven for the faithful').error!, /already exists/)
  const [a, b, c] = adults(w)
  a.faith = 60
  b.faith = -40
  c.faith = 10
  // The rules are the universe's. Nobody alive learns them by their being set.
  const before = new Map(w.people.map((p) => [p.id, beliefOf(p).join()]))
  for (const p of [a, b, c]) kill(w, p)
  const realm = (p: Person) => w.beyond!.realms.find((r) => r.id === soul(w, p.id).realm)!
  assert.equal(realm(a).mood, 'paradise')
  assert.equal(realm(b).mood, 'torment')
  assert.equal(realm(c).mood, 'quiet')
  assert.equal(
    w.beyond!.realms.reduce((s, r) => s + r.souls, 0),
    3
  )
  for (const p of w.people) assert.equal(beliefOf(p).join(), before.get(p.id))
  assert.ok(w.people.every((p) => !p.beyond))
  // Judgment reads how the person lived, not what anyone believes.
  assert.equal(realmFor(w, { ...a, faith: -40 })!.mood, 'torment')
  command(w, 'Close every realm')
  assert.equal(soul(w, a.id).realm, undefined)
})

test('a soul keeps its identity through death and rebirth, remembering, and history replays exactly', () => {
  const w = copy()
  command(w, 'Establish an afterlife')
  command(w, 'Let the dead return remembering')
  const first = adults(w)[0]
  kill(w, first)
  assert.equal(soul(w, first.id).soul, first.id)
  const twin = JSON.parse(JSON.stringify(w)) as World
  let child: Person | undefined
  for (let i = 0; i < 6 && !child; i++) {
    advance(w, YEAR / 2)
    child = w.people.find((p) => p.id === soul(w, first.id).reborn)
  }
  assert.ok(child, 'the soul was born again within three years')
  assert.equal(child.soul, first.id)
  assert.deepEqual(child.past, [first.name])
  assert.ok(child.memories.some((m) => m.includes('Remembers being ' + first.name)))
  // The family hears the child and comes to believe the dead return.
  const parents = w.people.filter((p) => child!.parents.includes(p.id) && !p.frozen)
  for (const p of parents) {
    assert.ok(p.memories.some((m) => m.includes('speaks of a life as ' + first.name)))
    assert.ok(p.beyond, p.name + ' has been given something to think about')
  }
  // The same moment run again reaches the same world.
  advance(twin, w.day - twin.day)
  assert.equal(JSON.stringify(twin), JSON.stringify(w))
  // Dying again keeps the soul, and its next life would carry both names.
  kill(w, child)
  assert.equal(soul(w, child.id).soul, first.id)
  assert.deepEqual(soul(w, child.id).past, [first.name])
  assert.ok(w.beyond!.waiting.some((x) => x.id === child!.id))
})

test('the dead reach those who loved them in dreams, and only experience changes belief', () => {
  const w = copy()
  command(w, 'Establish an afterlife')
  command(w, 'Open a paradise for everyone')
  command(w, 'Let the dead speak in dreams')
  const loved = adults(w)
    .filter((p) => p.partner || p.life?.bonds.some((b) => b.affinity >= 25))
    .slice(0, 12)
  for (const p of loved) kill(w, p)
  // Look often: memories are few, and a dream is soon crowded out by daily life.
  const dreamers = new Map<number, number[]>()
  for (let i = 0; i < 2 * YEAR; i += 4) {
    advance(w, 4)
    for (const p of w.people)
      if (!dreamers.has(p.id) && p.memories.some((m) => m.includes('Dreamed of')))
        dreamers.set(p.id, [...p.beyond!])
  }
  assert.ok(
    w.beyond!.dreams > 0 && dreamers.size > 0,
    'someone dreamed of the dead ' + JSON.stringify(w.beyond) + ' ' + w.souls.length
  )
  const beliefs = [...dreamers.values()]
  assert.ok(
    beliefs.filter((b) => b[0] > 0.5).length >= beliefs.length * 0.8,
    'dreamers believe something survives'
  )
  // Everyone goes to the same paradise: no judgment, so dreamers come to doubt it.
  assert.ok(beliefs.filter((b) => b[1] < 0.5).length >= beliefs.length / 2)
})

test('a frozen town receives no souls and no dreams until time resumes there', () => {
  const w = copy()
  command(w, 'Establish an afterlife')
  command(w, 'Let the dead return')
  command(w, 'Let the dead speak in dreams')
  for (const p of adults(w)
    .filter((p) => p.partner)
    .slice(0, 6))
    kill(w, p)
  for (const v of w.villages) command(w, 'Freeze time in this town', { village: v.id })
  advance(w, YEAR + 5)
  assert.equal(w.beyond!.reborn, 0)
  assert.equal(w.beyond!.dreams, 0)
  assert.ok(w.people.every((p) => p.soul === undefined))
  assert.ok(w.beyond!.waiting.length >= 6, 'souls wait rather than vanish')
  for (const v of w.villages) command(w, 'Resume time in this town', { village: v.id })
  advance(w, YEAR)
  assert.ok(w.beyond!.dreams > 0, 'the dead reach the living again')
  assert.ok(w.beyond!.reborn > 0, 'souls are born again once children are born')
})
