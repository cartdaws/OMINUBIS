import assert from 'node:assert/strict'
import test from 'node:test'
import { gridDistance, establish, settlement } from '../src/civ'
import type { Context } from '../src/edict'
import { migrationDay, migrationPowers, reportMigration } from '../src/migration'
import { YEAR, planetDefaults, tile, type World } from '../src/model'
import { createWorld } from '../src/sim'

const seed = createWorld({ ...planetDefaults, start: 'wild', size: 256, population: 16 })
function setup(neighbor = true) {
  const w = structuredClone(seed)
  w.villages.length = 1
  const v = w.villages[0]
  Object.assign(v, { x: 242, z: 64, food: 400, wood: 32 })
  for (const t of w.tiles)
    Object.assign(t, { h: 3, river: false, food: 42, moisture: 0.45, fertility: 0.8, biome: 'grass' })
  for (const p of w.people) Object.assign(p, { x: v.x, z: v.z, village: v.id })
  const [a, b, c] = w.people
  a.partner = b.id
  b.partner = a.id
  c.parents = [a.id, b.id]
  c.age = 4 * YEAR
  if (neighbor) {
    const dest = settlement(w, { x: 16, z: 64 })
    establish(w, dest)
    dest.food = 200
    w.buildings.push({ id: w.nextId++, village: dest.id, x: 17, z: 65, kind: 'House', progress: 1 })
  }
  return w
}
function power(phrase: string) {
  return migrationPowers.find((p) => p.phrase === phrase)!
}
function context(w: World): Context {
  return { w, village: w.villages[0], point: { x: 16, z: 64 } }
}
function use(phrase: string, c: Context) {
  const p = power(phrase)
  assert.equal(p.check(c), undefined)
  p.apply(c)
}
function travel(w: World, days: number) {
  for (let i = 0; i < days; i++) {
    ++w.day
    migrationDay(w)
  }
}

test('a family walks the short seam route together and transfers supplies exactly once', () => {
  const w = setup(),
    copy = structuredClone(w)
  const c = context(w),
    [v, dest] = w.villages
  assert.equal(power('Send a household to safety').check(c), undefined)
  assert.deepEqual(w, copy, 'planning is pure')
  use('Send a household to safety', c)
  const family = w.people.slice(0, 3)
  assert.equal(w.migration?.journeys[0].party.length, 3)
  travel(w, 12)
  assert.equal(family[0].x, 254)
  family[2].frozen = true
  travel(w, 2)
  assert.equal(family[0].x, 254)
  family[2].frozen = false
  dest.frozen = true
  travel(w, 2)
  assert.equal(family[0].x, 254)
  dest.frozen = false
  const saved = structuredClone(w)
  travel(w, 18)
  travel(saved, 18)
  assert.deepEqual(w, saved)
  assert.deepEqual(
    w.people.map((p) => p.id),
    copy.people.map((p) => p.id)
  )
  assert.ok(family.every((p) => p.village === dest.id && gridDistance(w, p, dest) < 1))
  assert.equal(v.food + dest.food, 600)
  assert.equal(dest.food, 218)
  assert.equal(dest.wood + v.wood, 32)
  assert.equal(w.migration?.journeys.length, 0)
  assert.match(reportMigration(w, dest), /3 arrived/)
})

test('a free site gets a new settlement only after the expedition, or can be recalled', () => {
  const w = setup(false),
    c = context(w)
  const start = w.nextId
  use('Start an expedition', c)
  assert.equal(w.nextId, start)
  travel(w, 4)
  use('Recall travelers', c)
  travel(w, 4)
  assert.equal(w.villages.length, 1)
  assert.equal(w.migration?.journeys.length, 0)
  use('Settle this land', c)
  assert.equal(w.villages.length, 1)
  travel(w, 31)
  assert.equal(w.villages.length, 2)
  assert.equal(w.villages[1].id, start)
  assert.equal(w.people[2].village, start)
  assert.equal(w.villages[0].food + w.villages[1].food, 400)
})

test('a closed border blocks new departures, open oceans block walking', () => {
  const w = setup(),
    c = context(w),
    dst = { ...c, village: w.villages[1] }
  use('Close the borders', c)
  assert.ok(power('Call settlers here').check(dst))
  use('Open the borders', c)
  for (const t of w.tiles) if (!t.x) t.h = -1
  assert.ok(power('Call settlers here').check(dst))
  tile(w, { x: 0, z: 64 })!.h = 2
  use('Call settlers here', dst)
  assert.equal(w.migration?.journeys[0].to, dst.village.id)
})

test('autonomous pressure favors an existing town, otherwise a buildable frontier', () => {
  for (const neighbor of [true, false]) {
    const w = setup(neighbor)
    for (let i = 0; i < 360 && !w.migration?.journeys.length; i++) travel(w, 1)
    assert.ok(w.migration?.journeys.length)
    const j = w.migration!.journeys[0]
    assert.equal(j.reason, 'crowding')
    assert.equal(j.to, w.villages[1]?.id)
    travel(w, 60)
    assert.equal(w.villages.length, 2)
    assert.equal(w.people[0].village, w.villages[1].id)
    assert.equal(w.people.length, 16)
    assert.equal(w.migration?.arrivals[w.villages[1].id], 3)
  }
})
