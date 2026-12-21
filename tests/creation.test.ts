import test from 'node:test'
import assert from 'node:assert/strict'
import { gridDistance } from '../src/civ'
import { enact, plan } from '../src/divine'
import { YEAR, planetDefaults, tile, type Selection, type World } from '../src/model'
import { POPULATION_LIMIT } from '../src/people'
import { advance, createWorld } from '../src/sim'

const young = createWorld({ ...planetDefaults, size: 256 })
advance(young, 30)
const cast = (w: World, s: string, target: Selection = { village: w.villages[0].id }) => {
  const p = plan(w, s, target)
  assert.equal(p.error, undefined, s)
  enact(w, p)
}
const sound = (w: World) => {
  const ids = new Set(w.people.map((p) => p.id))
  assert.equal(ids.size, w.people.length)
  assert.ok(w.people.every((p) => tile(w, p) && p.health > 0))
  assert.ok(w.people.every((p) => p.partner === undefined || ids.has(p.partner)))
}

test('a founded town has its own land, homes, food and people, and lasts', () => {
  for (const [phrase, count] of [
    ['Found a town here', 24],
    ['Found a village here', 12],
    ['Found a city here', 60],
  ] as const) {
    const w = structuredClone(young)
    cast(w, phrase)
    const v = w.villages.at(-1)!
    assert.equal(w.villages.length, young.villages.length + 1)
    assert.equal(w.people.filter((p) => p.village === v.id).length, count)
    assert.ok(w.villages.every((u) => u === v || gridDistance(w, u, v) >= 18))
    assert.equal(w.villages.filter((u) => u.name === v.name).length, 1)
    const built = w.buildings.filter((b) => b.village === v.id)
    assert.ok(built.some((b) => b.kind === 'House') && built.some((b) => b.kind === 'Farm'))
    assert.ok(built.every((b) => tile(w, b)!.h > 0))
    assert.ok(v.food > 0)
    advance(w, 2 * YEAR)
    assert.ok(v.culture && v.politics && v.society)
    assert.ok(w.people.filter((p) => p.village === v.id).length > count / 2, phrase)
    sound(w)
  }
})

test('towns are refused when the world is full, and several can be placed in turn', () => {
  const w = structuredClone(young)
  for (let i = 0; i < 4; i++) cast(w, 'Found a village here')
  for (const a of w.villages.slice(-4))
    assert.ok(w.villages.every((b) => a === b || gridDistance(w, a, b) >= 18))
  const p = w.people[0]
  while (w.people.length < POPULATION_LIMIT) w.people.push({ ...p, id: w.nextId++ })
  assert.match(plan(w, 'Found a town here').error!, /2,000/)
})

test('disasters harm by distance and every loss is accounted for', () => {
  for (const s of ['Shake the earth here', 'Strike lightning here', 'Send a plague']) {
    const w = structuredClone(young)
    const v = w.villages[0]
    const p = w.people.find((p) => p.village === v.id)!
    const aim =
      s === 'Send a plague' ? { village: v.id } : { point: { x: Math.round(p.x), z: Math.round(p.z) } }
    const health = new Map(w.people.map((p) => [p.id, p.health]))
    const [living, deaths] = [w.people.length, w.deaths]
    cast(w, s, aim)
    assert.equal(living - w.people.length, w.deaths - deaths, s)
    assert.ok(w.people.length < living || w.people.some((q) => q.health < health.get(q.id)!), s)
    const far = w.people.filter((q) => q.village !== v.id)
    assert.ok(far.length && far.every((q) => q.health === health.get(q.id)), s)
    advance(w, 30)
    sound(w)
  }
})

test('immortals outlive every disaster and cannot be taken', () => {
  const w = structuredClone(young)
  const v = w.villages[0]
  cast(w, 'Make everyone immortal')
  const living = w.people.length
  for (let i = 0; i < 3; i++) {
    cast(w, 'Send a plague')
    cast(w, 'Shake the earth here')
  }
  assert.equal(w.people.length, living)
  assert.match(plan(w, 'Take this life', { person: w.people[0].id }).error!, /immortal/)
  assert.match(plan(w, 'End every life in this town', { village: v.id }).error!, /immortal/)
})

test('one life or a whole town can end, and the world goes on', () => {
  const w = structuredClone(young)
  const p = w.people.find((p) => p.partner)!
  const partner = w.people.find((q) => q.id === p.partner)!
  cast(w, 'Take this life', { person: p.id })
  assert.ok(!w.people.includes(p))
  advance(w, 1)
  assert.equal(partner.partner, undefined)
  const v = w.villages[1]
  const rest = w.people.filter((q) => q.village !== v.id).length
  cast(w, 'End every life in this town', { village: v.id })
  assert.equal(w.people.length, rest)
  advance(w, 60)
  sound(w)
})

test('a granted child is born to its parents', () => {
  const w = structuredClone(young)
  const p = w.people.find((p) => !plan(w, 'Grant them a child', { person: p.id }).error)!
  assert.ok(p)
  cast(w, 'Grant them a child', { person: p.id })
  const mother = w.people.find((q) => q.pregnant && (q === p || q.partner === p.id))!
  const { id } = mother
  const parents = [mother.id, mother.partner]
  advance(w, YEAR)
  if (w.people.some((q) => q.id === id))
    assert.ok(w.people.some((q) => q.age < YEAR && parents.every((x) => q.parents.includes(x!))))
})

test('creation powers replay identically from the same world', () => {
  const run = () => {
    const w = structuredClone(young)
    for (const s of ['Found a town here', 'Shake the earth here', 'Send a plague']) cast(w, s)
    advance(w, 45)
    return JSON.stringify(w)
  }
  assert.equal(run(), run())
})
