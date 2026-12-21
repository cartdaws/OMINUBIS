import assert from 'node:assert/strict'
import test from 'node:test'
import { defaults, planetDefaults, tile, YEAR } from '../src/model'
import { POPULATION_LIMIT, peopleDay } from '../src/people'
import { advance, createWorld } from '../src/sim'
import {
  adaptations,
  createSpecies,
  design,
  foodFactor,
  human,
  speciesOf,
  type Species,
} from '../src/species'

const camp = (population = 0) => createWorld({ ...defaults, population, start: 'wild' })
const lineage = (): Species => ({
  ...human,
  id: 75, // Caller IDs never overwrite entries or assign strangers to a lineage.
  name: 'Aurora',
  color: '#a0ffee',
  genes: { ...human.genes, lifespan: 120, strength: 1.5, metabolism: 0.9 },
  sleep: 0,
  speed: 1.2,
  comfort: -8,
  stature: 0.85,
})

test('legacy humans keep neutral adaptations and progression unlocks at the fifth birth', () => {
  const w = camp(1)
  const p = w.people[0]
  assert.equal(speciesOf(w, p), human)
  assert.deepEqual(adaptations(w, p), { speed: 1, energy: 1, comfort: 0, food: 1, stature: 1 })
  assert.equal(design(w, lineage(), 2, p), undefined)
  w.config.mode = 'progression'
  w.births = 4
  assert.match(design(w, lineage(), 2, p)!, /level 3/)
  assert.throws(() => createSpecies(w, lineage(), 2, p), /level 3/)
  w.births++
  assert.equal(design(w, lineage(), 2, p), undefined)
})

test('invalid founders, habitat, traits and duplicate names cannot mutate the world', () => {
  const w = camp(1)
  const v = w.villages[0]
  const ocean = w.tiles.find((t) => t.h <= 0)!
  createSpecies(w, { ...lineage(), name: '  Quiet   Star ' }, 2, v)
  assert.equal(w.species![0].name, 'Quiet Star')
  const before = structuredClone(w)
  for (const count of [0, -1, 1.5, NaN, Infinity, POPULATION_LIMIT - w.people.length + 1]) {
    assert.throws(() => createSpecies(w, lineage(), count, v), /founders/)
  }
  for (const point of [ocean, { x: NaN, z: 0 }, { x: 0, z: Infinity }, { x: -3, z: -2 }]) {
    assert.throws(() => createSpecies(w, lineage(), 1, point), /land/)
  }
  for (const name of ['quiet STAR', 'HUMAN', 'Humans', '', '<b>', 'a'.repeat(33)]) {
    assert.throws(() => createSpecies(w, { ...lineage(), name }, 1, v))
  }
  for (const change of [
    { color: '#123' },
    { comfort: NaN },
    { speed: 0 },
    { stature: 1.41 },
    { sleep: -1 },
    { genes: { ...human.genes, lifespan: Infinity } },
    { genes: { ...human.genes, fertility: -0.1 } },
  ])
    assert.throws(() => createSpecies(w, { ...lineage(), ...change }, 1, v))
  assert.deepEqual(w, before)
})

test('founders start on real land with independent, seeded, heritable genes', () => {
  const w = camp(3)
  for (const p of w.people) p.sex = 'M'
  const existing = structuredClone(w.people)
  const designA = lineage()
  const replay = structuredClone(w)
  for (const world of [w, replay]) createSpecies(world, designA, 2, world.villages[0])
  assert.deepEqual(w, replay)
  assert.deepEqual(w.people.slice(0, 3), existing)
  const [a, b] = w.people.slice(3)
  assert.notEqual(a.sex, b.sex)
  assert.notEqual(a.genes.strength, b.genes.strength)
  assert.equal(w.births, 0)
  assert.equal(w.events[0].kind, 'divine')
  assert.equal(w.events[0].person, a.id)
  for (const p of [a, b]) {
    assert.equal(speciesOf(w, p).name, 'Aurora')
    assert.equal(p.species, w.species![0].id)
    assert.ok(p.memories[0].includes('Aurora'))
    assert.ok(tile(w, p)!.h > 0)
    assert.ok(Math.abs(p.genes.strength - 1.5) <= 0.15)
    assert.ok(Math.abs(p.genes.lifespan - 120) <= 10)
  }
  designA.genes.strength = 3
  a.genes.strength = 2
  assert.equal(speciesOf(w, a).genes.strength, 1.5)
  assert.equal(speciesOf(w, b).genes.strength, 1.5)
  assert.equal(b.genes.strength, replay.people[4].genes.strength)
})

test('a species founded by two can reproduce and pass on adaptations and individual variation', () => {
  const w = createWorld({ ...planetDefaults, size: 256, population: 0, start: 'wild' })
  createSpecies(w, lineage(), 2, w.villages[0])
  const [a, b] = w.people
  const restored = structuredClone(w)
  for (const world of [w, restored]) advance(world, 2 * YEAR)
  const child = w.people.find((p) => p.parents.length)!
  assert.ok(child)
  assert.deepEqual(new Set(child.parents), new Set([a.id, b.id]))
  assert.ok(a.life?.children.includes(child.id))
  assert.ok(b.life?.children.includes(child.id))
  assert.ok(a.memories.at(-1)?.includes('Aurora'))
  assert.equal(child.species, a.species)
  assert.equal(adaptations(w, child).energy, 0)
  const mean = (a.genes.strength + b.genes.strength) / 2
  assert.ok(Math.abs(child.genes.strength / mean - 1) <= 0.06)
  assert.deepEqual(w.people, restored.people)
  assert.deepEqual(w.events, restored.events)
})

test('movement speed changes distance covered by two equally strong walkers', () => {
  const w = camp()
  const v = w.villages[0]
  createSpecies(w, { ...lineage(), speed: 1.5 }, 1, v)
  const p = w.people[0]
  p.action = 'Gathering'
  p.target = { x: p.x + 4, z: p.z }
  p.genes.strength = 1
  v.food = 0
  const control = structuredClone(w)
  delete control.people[0].species
  peopleDay(w)
  peopleDay(control)
  const humanStep = control.people[0].x - v.x
  assert.ok(humanStep > 0)
  assert.ok(Math.abs((p.x - v.x) / humanStep - 1.5) < 1e-8)
})

test('mixed settlements keep independent lineages and a zero fertility design stays sterile', () => {
  const w = camp(6)
  const s = lineage()
  s.genes.fertility = 0
  createSpecies(w, s, 6, w.villages[0])
  w.villages[0].food = 10000
  advance(w, YEAR * 3)
  assert.ok(w.people.some((p) => p.partner && p.species))
  for (const p of w.people) {
    if (p.species) assert.equal(p.parents.length, 0)
    if (p.partner) assert.equal(p.species ?? 0, w.people.find((q) => q.id === p.partner)!.species ?? 0)
  }
})

test('thermal adaptation reduces cold damage while speed and wakefulness consume actual rations', () => {
  const w = camp()
  const s = { ...lineage(), comfort: -24 }
  createSpecies(w, s, 1, w.villages[0])
  w.disease = false
  w.temperature = -10
  w.villages[0].food = 100
  const p = w.people[0]
  p.energy = 0
  p.hunger = 20
  const control = structuredClone(w)
  delete control.people[0].species
  const factor = foodFactor(s)
  assert.ok(factor > 1)
  assert.ok(factor > foodFactor({ ...s, speed: 1 }))
  assert.ok(factor > foodFactor({ ...s, sleep: 1 }))
  assert.ok(factor < foodFactor({ ...s, stature: 1 }))
  peopleDay(w)
  peopleDay(control)
  assert.notEqual(p.action, 'Sleeping')
  assert.equal(control.people[0].action, 'Sleeping')
  assert.ok(p.health > control.people[0].health)
  const extraFood = w.villages[0].flow!.meals - control.villages[0].flow!.meals
  assert.ok(Math.abs(extraFood - (factor - 1) * p.genes.metabolism) < 1e-8)
})

test('planet creation normalizes longitude at the same landing used for inspection', () => {
  const w = createWorld({ ...planetDefaults, size: 256, population: 0, start: 'wild' })
  const v = w.villages[0]
  createSpecies(w, lineage(), 2, { x: v.x + w.config.size, z: v.z })
  assert.deepEqual(w.events[0].point, { x: v.x, z: v.z })
  assert.ok(w.people.every((p) => p.x >= 0 && p.x < w.config.size && tile(w, p)!.h > 0))
})
