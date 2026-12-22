import test from 'node:test'
import assert from 'node:assert/strict'
import { movement, passable } from '../src/biology'
import { deltaX, gridDistance } from '../src/civ'
import { copyWorld, planetDefaults, tile, type Building, type Point, type World } from '../src/model'
import { ground, route } from '../src/people'
import { advance, createWorld } from '../src/sim'

const base = createWorld({ ...planetDefaults, size: 256, seed: 'walking' })
const walker = { species: 0 }

/** A flat, empty 21×21 field on the first town's land, with nothing standing on it. */
function field() {
  const w = copyWorld(base)
  const v = w.villages[0]
  w.buildings = []
  for (const u of w.villages) u.roads = []
  for (let dz = -10; dz <= 10; dz++)
    for (let dx = -10; dx <= 10; dx++)
      Object.assign(tile(w, { x: v.x + dx, z: v.z + dz })!, {
        h: 3,
        trees: 0,
        river: false,
        bridge: false,
      })
  return { w, o: { x: v.x, z: v.z } }
}
const put = (w: World, kind: Building['kind'], at: Point) =>
  w.buildings.push({
    id: w.nextId++,
    kind,
    x: at.x,
    z: at.z,
    village: w.villages[0].id,
    progress: 1,
  } as Building)
const lot = (w: World, b: Point, p: Point) =>
  Math.abs(deltaX(w, b.x, Math.round(p.x))) <= 1 && Math.abs(Math.round(p.z) - b.z) <= 1

test('walkers go around a building, not through it', () => {
  const { w, o } = field()
  const house = { x: o.x, z: o.z }
  put(w, 'House', house)
  const from = { x: o.x - 4, z: o.z },
    to = { x: o.x + 4, z: o.z }
  const path = route(w, from, to, movement(w, walker), ground(w))!
  assert.ok(path, 'a route exists')
  assert.ok(path.every((p) => !lot(w, house, p)))
  assert.deepEqual(path[0], to, 'the route ends exactly at the goal')
  // Steps are between neighbouring cells, never through the corner of a wall.
  const steps = [...path].reverse()
  steps.reduce((a, b) => (assert.ok(gridDistance(w, a, b) < 1.5), b), from)
})

test('walkers take the ramp instead of the cliff, and prefer the road', () => {
  const { w, o } = field()
  for (let dz = -10; dz <= 10; dz++) tile(w, { x: o.x, z: o.z + dz })!.h = 9
  for (let dx = 1; dx <= 10; dx++)
    for (let dz = -10; dz <= 10; dz++) tile(w, { x: o.x + dx, z: o.z + dz })!.h = 9
  // A gentle ramp at the north end.
  for (const [dx, h] of [
    [-3, 5],
    [-2, 7],
    [-1, 8],
  ] as const)
    for (let dz = -10; dz <= -8; dz++) tile(w, { x: o.x + dx, z: o.z + dz })!.h = h
  const m = movement(w, walker)
  const path = [...route(w, { x: o.x - 5, z: o.z }, { x: o.x + 4, z: o.z }, m, ground(w))!].reverse()
  let prev = tile(w, { x: o.x - 5, z: o.z })!
  for (const p of path) {
    const t = tile(w, p)!
    assert.ok(passable(m, prev, t), 'no step climbs more than two levels')
    prev = t
  }
  assert.ok(
    path.some((p) => p.z <= o.z - 8),
    'the route used the ramp'
  )
  // On flat land a road a little out of the way is still preferred.
  const flat = field()
  for (let dx = -6; dx <= 6; dx++) flat.w.villages[0].roads.push({ x: flat.o.x + dx, z: flat.o.z + 1 })
  const onRoad = route(
    flat.w,
    { x: flat.o.x - 6, z: flat.o.z },
    { x: flat.o.x + 6, z: flat.o.z },
    m,
    ground(flat.w)
  )!
  assert.ok(onRoad.filter((p) => p.z === flat.o.z + 1).length > 6)
})

test('no route over open water for walkers, but a swimmer or a bridge gets across', () => {
  const { w, o } = field()
  // Low coasts, so a swimmer can step down into the sea.
  for (let dz = -10; dz <= 10; dz++)
    for (let dx = -10; dx <= 10; dx++) tile(w, { x: o.x + dx, z: o.z + dz })!.h = 1
  // The goal stands on an islet three tiles out to sea on every side.
  const to = { x: o.x + 6, z: o.z }
  for (let dz = -4; dz <= 4; dz++)
    for (let dx = -4; dx <= 4; dx++)
      if (Math.max(Math.abs(dx), Math.abs(dz)) >= 2) tile(w, { x: to.x + dx, z: to.z + dz })!.h = -6
  const g = ground(w)
  const from = { x: o.x - 4, z: o.z }
  assert.equal(route(w, from, to, movement(w, walker), g), undefined)
  assert.ok(route(w, from, to, { fly: false, swim: true }, g))
  for (const dx of [2, 3, 4]) tile(w, { x: o.x + dx, z: o.z })!.bridge = true
  ++w.terrainVersion
  const path = route(w, from, to, movement(w, walker), ground(w))!
  assert.ok(path.some((p) => tile(w, p)!.bridge))
})

test('someone caught inside walls walks out, and nobody is left standing still', () => {
  const { w, o } = field()
  for (const [dx, dz] of [
    [0, 0],
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
  ])
    put(w, 'House', { x: o.x + dx, z: o.z + dz })
  const out = route(w, o, { x: o.x + 6, z: o.z + 6 }, movement(w, walker), ground(w))
  assert.ok(out, 'a way out of the lot')
  // In a living town, everyone awake keeps moving and stays out of buildings.
  const town = copyWorld(base)
  advance(town, 20)
  const still = new Map<number, number>()
  let moves = 0,
    inside = 0
  for (let day = 0; day < 20; day++) {
    const before = new Map(town.people.map((p) => [p.id, { x: p.x, z: p.z }]))
    advance(town, 1)
    const walls = town.buildings.filter((b) => b.kind !== 'Farm' && b.kind !== 'Well')
    for (const p of town.people) {
      const a = before.get(p.id)
      if (!a || ['Sleeping', 'Talking', 'Migrating'].includes(p.action)) continue
      const moved = gridDistance(town, a, p) > 0.01
      still.set(p.id, moved ? 0 : (still.get(p.id) ?? 0) + 1)
      if (!moved) continue
      moves++
      if (walls.some((b) => Math.hypot(deltaX(town, b.x, p.x), p.z - b.z) < 0.8)) inside++
    }
  }
  assert.ok(moves > 1000)
  assert.ok(inside / moves < 0.01, `${inside} of ${moves} moves ended inside a building`)
  assert.ok(Math.max(...still.values()) < 8, 'nobody awake stands still for a week')
})

test('someone shut in by a new house squeezes out past its corner, and only then', () => {
  const { w, o } = field()
  // One cell of land with water on three sides and a house on the fourth.
  for (let dz = -2; dz <= 2; dz++)
    for (let dx = -3; dx <= 0; dx++) if (dx || dz) tile(w, { x: o.x + dx, z: o.z + dz })!.h = -4
  const house = { x: o.x + 2, z: o.z }
  put(w, 'House', house)
  const g = ground(w)
  const m = movement(w, walker)
  const to = { x: o.x + 7, z: o.z }
  assert.equal(route(w, o, to, m, g), undefined)
  assert.equal(route(w, o, to, m, g, true), undefined)
  const out = route(w, o, to, m, g, true, true)!
  assert.ok(out, 'a way out past the house')
  // Through as little of the house as possible, and never through open water.
  assert.ok(out.filter((p) => lot(w, house, p)).length <= 2, JSON.stringify(out))
  for (const p of out) assert.ok(tile(w, p)!.h > 0)
  // Anyone with another way round does not squeeze.
  const free = { x: o.x, z: o.z + 5 }
  assert.ok(route(w, free, to, m, g)!.every((p) => !lot(w, house, p)))
})
