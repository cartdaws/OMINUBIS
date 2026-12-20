import test from 'node:test'
import assert from 'node:assert/strict'
import { YEAR, defaults, type World } from '../src/model'
import { advance, createWorld, localTemperature } from '../src/sim'

function verify(w: World) {
  assert.equal(w.tiles.length, w.config.size ** 2)
  assert.ok(w.tiles.every((t) => t.moisture >= 0 && t.moisture <= 1 && t.food >= 0 && t.food <= 100))
  assert.ok(w.people.every((p) => p.health >= 0 && p.health <= 100 && p.hunger >= 0 && p.hunger <= 100))
  assert.ok(w.villages.every((v) => v.food >= 0 && v.wood >= 0 && v.stone >= 0))
  const population = w.config.population + w.births - w.deaths
  assert.equal(w.people.length, population)
  const ids = [...w.people, ...w.buildings, ...w.villages].map((entity) => entity.id)
  assert.equal(new Set(ids).size, ids.length)
  assert.ok(w.events.length <= 300 && w.events.every((e, i) => e.day <= (w.events[i - 1]?.day ?? w.day)))
  assert.ok(w.history.length <= 720 && w.history.every((h, i) => h.day > (w.history[i - 1]?.day ?? -1)))
}

test('seeded generation, independent state and divergent seeds', () => {
  const a = createWorld(defaults),
    b = createWorld({ ...defaults })
  assert.deepEqual(a, b)
  assert.notEqual(a.config, defaults)
  const c = createWorld({ ...defaults, seed: 'Elsewhere' })
  assert.notDeepEqual(
    a.tiles.map((t) => t.h),
    c.tiles.map((t) => t.h)
  )
  verify(a)
})

test('accelerated updates match single days, including after snapshot restoration', () => {
  const a = createWorld(defaults),
    b = structuredClone(a)
  advance(a, YEAR)
  for (let day = 0; day < 41; day++) advance(b, 1)
  const restored = structuredClone(b)
  for (let day = 41; day < YEAR; day++) advance(restored, 1)
  assert.deepEqual(a, restored)
  verify(a)
  assert.throws(() => advance(a, Infinity), RangeError)
  assert.throws(() => advance(a, -1), RangeError)
})

test('empty world, seasonal temperatures, water balance and exact law expiry', () => {
  const w = createWorld({ ...defaults, population: 0, start: 'wild', rain: 0 })
  assert.equal(w.people.length, 0)
  assert.equal(w.buildings.length, 0)
  assert.ok(localTemperature(w, 1) > localTemperature(w, 6))
  w.rules.push({ key: 'rain', before: 1, end: YEAR })
  const tiles = w.tiles.filter((t) => t.h > 0)
  const total = () => tiles.reduce((sum, t) => sum + t.moisture, 0)
  const original = total()
  advance(w, YEAR - 1)
  assert.equal(w.rain, 0)
  assert.ok(total() < original / 3)
  advance(w, 1)
  assert.equal(w.rain, 1)
  assert.equal(w.rules.length, 0)
  const low = total()
  advance(w, YEAR)
  assert.ok(total() > low)
  verify(w)
})

test('two founders can establish a settlement and pass on their genes', () => {
  const w = createWorld({ ...defaults, population: 2, start: 'wild' })
  const ids = w.people.map((p) => p.id)
  assert.equal(w.buildings.length, 0)
  advance(w, 10 * YEAR)
  assert.ok(w.births > 0)
  assert.ok(w.people.some((p) => ids.every((id) => p.parents.includes(id))))
  assert.ok(w.buildings.some((b) => b.progress >= 1))
  verify(w)
})

test('dry forests can burn in enriched air, affecting timber and rendering', () => {
  const w = createWorld({ ...defaults, start: 'wild', population: 0, rain: 0 })
  const control = structuredClone(w)
  const timber = (state: World) => state.tiles.reduce((sum, t) => sum + t.trees, 0)
  w.oxygen = 100
  control.oxygen = 10
  advance(w, YEAR)
  advance(control, YEAR)
  assert.ok(w.terrainVersion > control.terrainVersion)
  assert.ok(timber(w) < timber(control))
  assert.ok(w.events.some((e) => e.text.includes('wildfire')))
  verify(w)
})
