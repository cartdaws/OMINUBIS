import test from 'node:test'
import assert from 'node:assert/strict'
import { readCalamity } from '../src/calamity'
import { mistrust, ongoing, surge } from '../src/disasters'
import { enact, plan } from '../src/divine'
import { gridDistance } from '../src/civ'
import { YEAR, planetDefaults, tile, type Selection, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { actEntry, replay } from '../src/journal'

// Nature is kept quiet, so that whatever happens was sent.
const start = createWorld({ ...planetDefaults, size: 128, seed: 'fury', unrest: 0 })
advance(start, YEAR)
const copy = () => structuredClone(start) as World
const town = start.villages[0]
const send = (w: World, text: string, target: Selection = { village: town.id }) => {
  const p = plan(w, text, target)
  assert.equal(p.error, undefined, text + ' — ' + p.error)
  enact(w, p)
  return ongoing(w).at(-1)
}
const inTown = (w: World) => w.people.filter((p) => p.village === town.id)
const same = (a: World, b: World) => assert.equal(JSON.stringify(a), JSON.stringify(b))

test('ordinary words become a shape, a matter and a strength', () => {
  const read = (s: string) => {
    const r = readCalamity(s)
    return r && [r.form, r.matter, r.noun ?? ''].join(' ').trim()
  }
  const cases: [string, string | undefined][] = [
    ['volcano', 'eruption lava'],
    ['please spawn a volcano over there', 'eruption lava'],
    ['tsunami', 'wave water'],
    ['acid rain', 'rain acid'],
    ['a tornado of fire', 'whirl fire'],
    ['tornado of teapots', 'whirl objects teapots'],
    ['rain of frogs', 'rain beasts'],
    ['giant spiders', 'swarm beasts'],
    ['godzilla', 'swarm beasts'],
    ['lava', 'flood lava'],
    ['sheep', undefined],
    ['a nice day', undefined],
    ['build a house', undefined],
  ]
  for (const [said, meant] of cases) assert.equal(read(said), meant, said)
  assert.ok(readCalamity('giant tsunami')!.power > readCalamity('tsunami')!.power)
  assert.ok(readCalamity('tiny meteor')!.power < readCalamity('meteor')!.power)
})

test('commands name the place and the length, and asking for less never brings more', () => {
  const w = copy()
  const other = w.villages.at(-1)!
  const p = plan(w, `acid rain on ${other.name} for 20 days`, { village: town.id })
  assert.equal(p.op?.kind, 'disaster')
  const h = send(w, `acid rain on ${other.name} for 20 days`)!
  assert.equal(h.end - h.start, 20)
  assert.ok(gridDistance(w, h, other) < 2)
  assert.equal(send(w, 'tornado at 40, 30')!.z, 30)
  const sea = plan(w, 'volcano in the sea', { village: town.id })
  assert.ok(sea.op?.kind === 'disaster' && tile(w, sea.op.point)!.h < 0)
  for (const s of ['prevent a volcano', 'no tsunami', 'protect them from acid rain'])
    assert.notEqual(plan(w, s, { village: town.id }).op?.kind, 'disaster', s)
  // Leaving it to fate gives the same answer at the same moment.
  assert.deepEqual(plan(w, 'random disaster').op, plan(w, 'random disaster').op)
  assert.equal(plan(w, 'random disaster').op?.kind, 'disaster')
})

test('one disaster can be calmed by name, and the rest go on', () => {
  const w = copy()
  send(w, 'hurricane')
  send(w, 'volcano')
  send(w, 'stop the storm')
  assert.deepEqual(
    ongoing(w).map((h) => h.form),
    ['eruption']
  )
  send(w, 'Calm ' + ongoing(w)[0].name)
  assert.equal(ongoing(w).length, 0)
})

test('a volcano raises a cone, and its lava cools into the best soil', () => {
  const w = copy()
  const h = send(w, 'volcano')!
  const before = tile(start, h)!.h
  assert.ok(tile(w, h)!.h > before + 3)
  advance(w, 45)
  const flows = w.tiles.flatMap((t, i) => (t.lava !== undefined ? [i] : []))
  assert.ok(flows.length > 5, 'lava covered ' + flows.length)
  assert.equal(ongoing(w).length, 0)
  const land = flows.filter((i) => w.tiles[i].h > 0)
  const mean = () => land.reduce((s, i) => s + w.tiles[i].fertility, 0) / land.length
  const fresh = mean()
  advance(w, 12 * YEAR)
  assert.ok(mean() > fresh + 0.3, `${fresh} to ${mean()}`)
})

test('a tsunami covers low ground near the sea, and leaves high ground dry', () => {
  const w = copy()
  const p = plan(w, 'giant tsunami', { village: town.id })
  assert.ok(p.op?.kind === 'disaster')
  const wet = surge(w, { ...p.op.point, form: 'wave', power: p.op.recipe.power, radius: 32 })
  assert.ok(wet.size > 10)
  for (const [i, depth] of wet) {
    assert.ok(w.tiles[i].h > 0 && depth > 0)
    assert.ok(w.tiles[i].h < 12)
  }
  enact(w, p)
  advance(w, 2)
  // Whoever is left stands on something.
  for (const q of w.people) {
    const t = tile(w, q)!
    assert.ok(t.h > 0 || t.bridge, q.name + ' is in the water')
  }
})

test('people weigh danger for themselves: some run or shelter, and others carry on', () => {
  const w = copy()
  send(w, 'toxic cloud for 12 days')
  const seen = new Set<string>()
  for (let i = 0; i < 8; i++) {
    advance(w, 1)
    for (const p of inTown(w)) seen.add(p.action)
  }
  assert.ok(seen.has('Fleeing') || seen.has('Sheltering'), [...seen].join())
  assert.ok([...seen].some((a) => a !== 'Fleeing' && a !== 'Sheltering'))
})

test('a town distrusts scarred ground only while people remember', () => {
  const w = copy()
  const h = send(w, 'sinkhole')!
  advance(w, 2)
  const fear = mistrust(w, w.villages[0])!(h)
  assert.ok(fear > 0.5, 'fear ' + fear)
  // The same ground, seen by people who were all born afterwards.
  for (const p of w.people) p.age = 0
  assert.equal(mistrust(w, w.villages[0])!(h), 0)
})

test('a wildfire finds a wood, spreads through it and burns out', () => {
  const w = copy()
  send(w, 'wildfire')
  const count = () => w.tiles.filter((t) => t.burnt !== undefined).length
  const first = count()
  advance(w, 20)
  assert.ok(count() > first, `${first} then ${count()}`)
  assert.equal(ongoing(w).filter((h) => h.form === 'blaze').length, 0)
})

test('kind things fall too, and do people good', () => {
  const w = copy()
  const food = w.villages[0].food
  send(w, 'rain of bread')
  advance(w, 5)
  const plain = copy()
  advance(plain, 5)
  assert.ok(w.villages[0].food > plain.villages[0].food, `${food}: ${w.villages[0].food}`)
})

test('disasters never touch the luck of the world, and replay exactly', () => {
  const w = copy()
  const luck = w.rng
  send(w, 'giant tornado of fire')
  assert.equal(w.rng, luck)
  const twin = structuredClone(w)
  advance(w, 60)
  for (let i = 0; i < 60; i++) advance(twin, 1)
  same(w, twin)
  // Recorded in a journal and performed again from the start.
  const a = copy(),
    b = copy(),
    entries = []
  for (const text of ['volcano', 'acid rain for 9 days', 'random disaster']) {
    const p = plan(a, text, { village: town.id })
    assert.equal(p.error, undefined, text)
    entries.push(actEntry(a, p, text, { village: town.id }))
    enact(a, p)
    advance(a, 7)
  }
  replay(b, entries, { from: 0, until: { day: a.day, applied: entries.length } })
  same(a, b)
})

test('nature brings its own when allowed, more when violent, and none when quiet', () => {
  const seen = (unrest: number) => {
    const w = createWorld({ ...planetDefaults, size: 256, seed: 'unrest', population: 0, unrest })
    advance(w, 8 * YEAR)
    return w.disasters?.count ?? 0
  }
  const [none, some, many] = [0, 1, 5].map(seen)
  assert.equal(none, 0)
  assert.ok(some > 3, 'ordinary ' + some)
  assert.ok(many > 2.5 * some, `violent ${many}, ordinary ${some}`)
})

test('a world saved before disasters existed stays calm until asked', () => {
  const w = copy()
  delete w.disasters
  delete w.config.unrest
  advance(w, 5)
  assert.equal(ongoing(w).length, 0)
  send(w, 'Let nature take its course')
  assert.equal(w.disasters!.unrest, 1)
  send(w, 'meteor')
  assert.ok(ongoing(w).length)
})
