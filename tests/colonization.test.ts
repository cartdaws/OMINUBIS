import assert from 'node:assert/strict'
import test from 'node:test'
import { civDay, gridDistance } from '../src/civ'
import { enact, plan } from '../src/divine'
import { planetDefaults, tile, worldDistance } from '../src/model'
import { advance, createWorld } from '../src/sim'

const seed = createWorld({ ...planetDefaults, start: 'wild', population: 0, size: 256 })

test('a remote landing founds its own town with local resources and targeted gifts', () => {
  const w = structuredClone(seed)
  assert.equal(w.villages.length, 1)
  enact(w, plan(w, 'Spawn two humans'))
  const home = w.villages[0]
  const site = w.tiles.find(
    (t) => worldDistance(w, t, home) > 40 && t.h >= 2 && t.fertility > 0.8 && t.food > 30
  )!
  const p = plan(w, 'Spawn two humans here', { point: site })
  assert.equal(p.error, undefined)
  assert.equal(w.villages.length, 1)
  const before = w.nextId
  enact(w, p)
  assert.equal(w.villages.length, 2)
  const town = w.villages[1]
  assert.equal(town.id, before)
  assert.match(p.description, new RegExp('found ' + town.name))
  assert.ok(w.people.slice(2).every((h) => h.village === town.id && gridDistance(w, h, site) < 2))
  assert.ok(w.events.some((e) => e.kind === 'society' && e.text.includes(town.name)))
  enact(w, plan(w, 'Give 50 food to ' + town.name))
  assert.equal(town.food, 50)
  assert.equal(home.food, 0)
  advance(w, 2)
  assert.ok(town.flow && town.flow.meals > 0)
  assert.ok(home.flow && home.flow.gathered > 0)
})

// A narrow sea separates two wooded shores across the longitude seam. Terrain
// in this fixture is explicit so rerolling the generator won't move the strait.
function strait() {
  const w = structuredClone(seed)
  for (const t of w.tiles) {
    if (t.z < 35 || t.z > 93) continue
    const land = t.x < 12 || t.x > 244
    Object.assign(t, { river: false, trees: 0, h: land && t.x !== 0 ? 3 : -2 })
  }
  Object.assign(w.villages[0], { x: 253, z: 64, name: 'West Bay' })
  return w
}

test('a market across open water starts a vacant outpost and takes in local settlers', () => {
  const w = strait()
  const p = plan(w, 'Build a market at 3,64')
  assert.equal(p.error, undefined)
  assert.equal(w.buildings.length, 0)
  assert.equal(w.villages.length, 1)
  assert.match(p.description, /uninhabited outpost/)
  enact(w, p)
  const [west, east] = w.villages
  assert.equal(w.buildings[0].village, east.id)
  assert.deepEqual([east.x, east.z], [3, 64])
  enact(w, plan(w, 'Spawn two humans in West Bay'))
  enact(w, plan(w, 'Spawn two humans at 6,64'))
  assert.equal(w.villages.length, 2)
  assert.equal(w.people.filter((h) => h.village === east.id).length, 2)
  east.food = 100
  west.wealth = 50
  w.day = 10
  civDay(w)
  assert.ok(west.food > 0, 'A short sea crossing is affordable. A 250 tile detour is not.')
  assert.ok(west.wealth < 50)
  assert.ok(w.events.some((e) => e.text.includes('sold') && e.text.includes(east.name)))
})

test('terrain brushes and settlement membership wrap, explicit coordinates stay in bounds', () => {
  const w = strait()
  assert.ok(plan(w, 'Spawn two humans at 256,64').error)
  assert.ok(plan(w, 'Spawn two humans at -1,64').error)
  assert.ok(plan(w, 'Spawn two humans at 1,128').error)
  const p = plan(w, 'Spawn two humans at 0,64')
  assert.match(p.description, /nearest shore/)
  assert.equal(p.op?.kind, 'spawn')
  if (p.op?.kind === 'spawn') assert.ok(tile(w, p.op.point)!.h > 0)
  enact(w, plan(w, 'Create a mountain at 255,64'))
  assert.ok(tile(w, { x: 1, z: 64 })!.h > 3)
  enact(w, plan(w, 'Spawn two humans at 2,64'))
  assert.equal(w.villages.length, 1)
  assert.equal(w.people[0].village, w.villages[0].id)
})

test('the same farm and workforce give different yields in tropical and polar climates', () => {
  const w = strait()
  enact(w, plan(w, 'Spawn two humans'))
  enact(w, plan(w, 'Build a farm at 253,64'))
  const farm = w.buildings[0]
  const polar = structuredClone(w)
  polar.buildings[0].z = 1
  for (const world of [w, polar]) {
    const t = tile(world, world.buildings[0])!
    Object.assign(t, { moisture: 1, fertility: 1, h: 3, river: false })
    world.day = 1
    civDay(world)
  }
  assert.equal(farm.kind, 'Farm')
  assert.ok(w.villages[0].food > 1)
  assert.equal(polar.villages[0].food, 0)
})
