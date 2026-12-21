import test from 'node:test'
import assert from 'node:assert/strict'
import { earthPowers } from '../src/earthPowers'
import { defaults, planetDefaults, tile, type Tile } from '../src/model'
import { advance, createWorld } from '../src/sim'

const grass = {
  h: 4,
  fertility: 0.6,
  trees: 2,
  food: 52,
  moisture: 0.19,
  river: false,
  biome: 'forest',
} as const
const ocean = {
  h: -1,
  fertility: 0,
  trees: 0,
  food: 0,
  moisture: 1,
  river: false,
  biome: 'grass',
} as const
function fixture(planet = false) {
  const w = createWorld({
    ...(planet ? planetDefaults : defaults),
    size: planet ? 256 : 48,
    start: 'wild',
    population: 0,
  })
  const point = { x: planet ? 0 : 12, z: 12 }
  const village = w.villages[0]
  w.villages = [village]
  Object.assign(village, { x: 32, z: 32, roads: [] })
  const at = (x: number, z = 0) => tile(w, { x: point.x + x, z: point.z + z })!
  for (const t of w.tiles) Object.assign(t, grass)
  at(1).h = 6
  return { w, point, village, at }
}
function power(name: string) {
  const command = earthPowers.find((p) => p.phrase === name)
  assert.ok(command, 'Missing power ' + name)
  return command
}

type Sample = [
  terrain: 'forest' | 'sea' | 'coast' | 'river' | 'ice' | 'ash',
  x: number,
  after: Partial<Tile>,
]
const cases: Record<string, Sample> = {
  'Drop a meteor here': ['forest', 0, { h: 1, food: 0, trees: 0 }],
  'Raise a volcanic island here': ['sea', 1, { h: 10, trees: 0 }],
  'Create an atoll here': ['sea', 3, { biome: 'tropic', h: 2 }],
  'Create a lake here': ['forest', 2, { h: 0, river: true }],
  'Carve a river here': ['forest', 0, { h: 0, river: true }],
  'Create an oasis here': ['forest', 1, { biome: 'tropic', trees: 2, food: 65 }],
  'Create a desert here': ['forest', 0, { biome: 'desert', moisture: 0, trees: 0 }],
  'Create a steppe here': ['forest', 0, { biome: 'steppe', food: 30 }],
  'Start a wildfire here': ['forest', 3, { food: 0, trees: 0 }],
  'Restore burned land here': ['ash', 0, { trees: 1, food: 65 }],
  'Flood the lowlands here': ['forest', -4, { h: 0, river: true }],
  'Create an ice field here': ['forest', 0, { biome: 'ice', food: 0 }],
  'Melt the ice here': ['ice', 0, { biome: 'tundra', moisture: 1 }],
  'Form a fertile delta here': ['coast', 1, { fertility: 0.95, h: 2 }],
  'Raise stone pillars here': ['forest', 0, { h: 12, food: 0 }],
  'Raise a plateau here': ['forest', 1, { h: 8 }],
  'Carve a canyon here': ['forest', 0, { h: 1, biome: 'desert' }],
  'Reclaim the coast here': ['coast', 0, { h: 1, river: false }],
  'Level the ground here': ['forest', 1, { h: 4 }],
  'Dry up the river here': ['river', 0, { h: 1, river: false }],
  'Fertilize the soil here': ['forest', 0, { fertility: 1 }],
  'Salt the earth here': ['forest', 0, { fertility: 0, trees: 0, food: 0 }],
  'Ripen the fruit here': ['forest', 0, { food: 100 }],
  'Blight the crops here': ['forest', 0, { food: 0, trees: 2 }],
  'Irrigate the land here': ['forest', 0, { moisture: 1 }],
  'Parch the soil here': ['forest', 0, { moisture: 0 }],
  'Clear the forest here': ['forest', 0, { trees: 0, food: 52 }],
}
for (const [name, [terrain, x, after]] of Object.entries(cases)) {
  test('Earth power • ' + name, () => {
    const context = fixture(),
      { w, at, point } = context
    if (terrain === 'sea' || terrain === 'coast')
      for (const t of w.tiles) if (terrain === 'sea' || t.x >= point.x) Object.assign(t, ocean)
    if (terrain === 'river') Object.assign(at(0), ocean, { h: 0, river: true })
    if (terrain === 'ice') Object.assign(at(0), { biome: 'ice', trees: 0, food: 0 })
    if (terrain === 'ash') Object.assign(at(0), { trees: 0, food: 0 })
    const before = structuredClone(w)
    const p = power(name)
    assert.equal(p.check(context), undefined)
    assert.deepEqual(w, before)
    p.apply(context)
    assert.equal(w.terrainVersion, before.terrainVersion + 1)
    assert.notDeepEqual(w.tiles, before.tiles)
    for (const [key, value] of Object.entries(after)) assert.equal(at(x)[key as keyof Tile], value, key)
    for (const [i, t] of w.tiles.entries()) {
      if (Math.hypot(t.x - point.x, t.z - point.z) > 7) assert.deepEqual(t, before.tiles[i])
      assert.ok(t.h <= 25 && Number.isInteger(t.h))
      assert.ok(
        t.food >= 0 &&
          t.food <= 100 &&
          t.fertility >= 0 &&
          t.fertility <= 1 &&
          t.moisture >= 0 &&
          t.moisture <= 1
      )
      assert.ok(Number.isInteger(t.trees) && t.trees >= 0 && t.trees <= 3)
      if (t.h <= 0) assert.equal(t.food + t.trees + t.fertility, 0)
      if (t.river) assert.equal(t.h, 0)
    }
  })
}
test('Changes wrap around the planet seam and stop at both poles', () => {
  const c = fixture(true)
  power('Create a lake here').apply(c)
  assert.equal(c.at(-2).river, true)
  assert.equal(c.at(-2).x, 254)
  c.point.z = 0
  power('Create an ice field here').apply(c)
  assert.equal(c.at(-1).biome, 'ice')
  assert.equal(c.at(0, 127).biome, 'forest')
})
test('No-op and impossible transformations reject without consuming an action', () => {
  const c = fixture()
  power('Irrigate the land here').apply(c)
  const before = structuredClone(c.w)
  for (const name of [
    'Irrigate the land here',
    'Start a wildfire here',
    'Melt the ice here',
    'Create an atoll here',
    'Dry up the river here',
  ]) {
    assert.ok(power(name).check(c))
    assert.throws(() => power(name).apply(c))
  }
  assert.deepEqual(c.w, before)
})
test('Structures, roads, inhabitants and village centers block terraforming across the seam', () => {
  const c = fixture(true),
    { w, village } = c
  const flood = power('Flood the lowlands here')
  assert.equal(flood.check(c), undefined)
  const nearby = { x: 251, z: 12 }
  village.roads.push(nearby)
  assert.ok(flood.check(c))
  village.roads = []
  w.buildings.push({ ...nearby, id: 4, kind: 'Farm', village: village.id, progress: 1 })
  assert.ok(flood.check(c))
  w.buildings = []
  const p = createWorld({ ...defaults, population: 1 }).people[0]
  w.people.push({ ...p, ...nearby })
  assert.ok(flood.check(c))
  w.people = []
  Object.assign(village, nearby)
  assert.ok(flood.check(c))
  assert.throws(() => flood.apply(c))
  assert.equal(c.at(0).h, 4)
})
test('A wet firebreak prevents spread and oxygen controls ignition', () => {
  const c = fixture(),
    fire = power('Start a wildfire here')
  for (let z = -4; z <= 4; z++) c.at(-1, z).moisture = 1
  c.w.oxygen = 15
  assert.ok(fire.check(c))
  c.w.oxygen = 21
  fire.apply(c)
  assert.equal(c.at(0).trees, 0)
  assert.equal(c.at(-2).trees, 2)
  power('Restore burned land here').apply(c)
  assert.equal(c.at(0).trees, 1)
})

test('High ground shields land behind it from a local flood', () => {
  const c = fixture()
  for (let z = -5; z <= 5; z++) c.at(-1, z).h = 8
  power('Flood the lowlands here').apply(c)
  assert.equal(c.at(0).river, true)
  assert.equal(c.at(-1).h, 8)
  assert.equal(c.at(-2).river, false)
  assert.equal(c.at(1).river, false)
})
test('Freshwater from a lake recharges soil during a drought', () => {
  const lake = fixture(),
    dry = fixture()
  for (const c of [lake, dry]) {
    c.w.rain = 0
    c.w.oxygen = 15
  }
  power('Create a lake here').apply(lake)
  advance(lake.w, 8)
  advance(dry.w, 8)
  assert.ok(lake.at(4).moisture > dry.at(4).moisture)
})
