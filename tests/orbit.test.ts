import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import * as T from 'three'
import { makeSurface, normal, recolor } from '../src/globeArt'
import { coordinates, copyWorld, planetDefaults, tile, worldDistance } from '../src/model'
import { createWorld, advance } from '../src/sim'
import { plan, enact, forecast } from '../src/divine'
import { createSpecies, human } from '../src/species'

const seed = createWorld({ ...planetDefaults, size: 256 })
test('the spherical mesh resolves the same tiles as the world at both hemispheres and the map cut', () => {
  const n = seed.config.size
  const mesh = new T.Mesh(makeSurface(seed, 'none'), new T.MeshBasicMaterial())
  const { owners } = mesh.geometry.userData
  assert.equal(new Set(owners).size, seed.tiles.length)
  for (const [x, z] of [
    [0, 60],
    [255, 60],
    [33, 110],
    [65, 5],
    [83, 44],
    [143, 39],
    [150, 74],
  ]) {
    const dir = normal(x, z, n)
    const ray = new T.Raycaster(dir.clone().multiplyScalar(3), dir.clone().negate())
    const hit = ray.intersectObject(mesh)[0]
    assert.ok(hit?.faceIndex != null)
    const cell = owners[Math.floor(hit.faceIndex / 2)]
    assert.equal(cell, x + z * n)
    assert.equal(tile(seed, { x: x + n, z }), seed.tiles[cell])
  }
  assert.match(coordinates(seed, { x: -1, z: 0 }), /N.*E/)
  assert.ok(worldDistance(seed, { x: 0, z: 66 }, { x: n - 1, z: 66 }) < 1)
  mesh.geometry.dispose()
})
test('season and resource recoloring reuses the mesh and topography requires a rebuild', () => {
  const w = copyWorld(seed),
    g = makeSurface(w, 'none')
  const before = g.attributes.tint.array.slice()
  const coords = g.attributes.position.array
  assert.equal(recolor(w, g, 'moisture'), true)
  assert.equal(g.attributes.position.array, coords)
  assert.notDeepEqual(g.attributes.tint.array, before)
  assert.equal(recolor(w, g, 'none'), true)
  assert.deepEqual(g.attributes.tint.array, before)
  const a = plan(w, 'Create a mountain at 40, 40')
  enact(w, a)
  assert.equal(recolor(w, g, 'none'), false)
  assert.notEqual(w.tiles[40 * 256 + 40].h, seed.tiles[40 * 256 + 40].h)
})
test('a mixed population and tracking list survive a forecast without mutating the original', () => {
  const w = copyWorld(seed)
  createSpecies(w, { ...human, name: 'Dawn', speed: 1.6 }, 4, w.villages[0])
  w.tracked = [w.people.at(-1)!.id]
  const control = structuredClone(w)
  const command = plan(w, 'Stop rainfall for one year')
  const { changed, baseline, days } = forecast(w, command)
  assert.deepEqual(w, control)
  advance(control, days)
  assert.deepEqual(control, baseline)
  enact(w, command)
  advance(w, days)
  assert.deepEqual(w, changed)
  assert.ok(w.people.find((p) => p.id === w.tracked![0])?.life)
  changed.tracked!.length = 0
  changed.species![0].genes.metabolism = 3
  assert.equal(w.tracked.length, 1)
  assert.equal(w.species![0].genes.metabolism, 1)
})
