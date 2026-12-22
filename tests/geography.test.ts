import assert from 'node:assert/strict'
import test from 'node:test'
import { planetDefaults, tile, worldDistance, type Tile, type World } from '../src/model'
import { createWorld } from '../src/sim'

function oceanFraction(w: World) {
  let total = 0,
    sea = 0
  for (const t of w.tiles) {
    const weight = Math.sin(((t.z + 0.5) * Math.PI * 2) / w.config.size)
    total += weight
    if (t.h < 0) sea += weight
  }
  return sea / total
}

// Independent flood fill over the public coordinate API. Rivers count as
// continental ground in this test, so drainage doesn't split continents.
function regions(w: World, include: (t: Tile) => boolean) {
  const ids = new Int32Array(w.tiles.length),
    sizes: number[] = []
  const index = (t: Tile) => t.z * w.config.size + t.x
  for (const t of w.tiles) {
    if (ids[index(t)] || !include(t)) continue
    const queue = [t]
    ids[index(t)] = sizes.length + 1
    for (const p of queue) {
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const neighbor = tile(w, { x: p.x + dx, z: p.z + dz })
        if (!neighbor || ids[index(neighbor)] || !include(neighbor)) continue
        ids[index(neighbor)] = sizes.length + 1
        queue.push(neighbor)
      }
    }
    sizes.push(queue.length)
  }
  return { ids, sizes }
}

test('planet generation is repeatable and continents change with the seed', () => {
  const config = { ...planetDefaults, size: 256, population: 0, start: 'wild' as const }
  const world = createWorld(config)
  const again = createWorld(config)
  assert.deepEqual(world.tiles, again.tiles)
  assert.deepEqual(world.villages, again.villages)
  assert.equal(world.rng, again.rng)
  const alternate = createWorld({ ...config, seed: 'Northern light' })
  const changed = world.tiles.filter((t, i) => t.h > 0 !== alternate.tiles[i].h > 0)
  assert.ok(changed.length > world.tiles.length * 0.15)
})

test('every globe size respects spherical ocean area and keeps viable spawn locations', () => {
  for (const size of [256, 384, 512]) {
    for (const [water, temperature, forest, population] of [
      [0.15, 40, 1, 2],
      [0.8, -10, 0, 0],
    ]) {
      const w = createWorld({
        ...planetDefaults,
        size,
        seed: 'Rain shadow ' + size,
        population,
        water,
        temperature,
        forest,
        mountains: forest,
        start: 'wild',
      })
      assert.equal(w.tiles.length, (size * size) / 2)
      assert.ok(Math.abs(oceanFraction(w) - water) < 0.01)
      assert.equal(w.villages.length, 1)
      assert.ok(tile(w, w.villages[0])!.h > 0)
      assert.equal(w.people.length, population)
      assert.ok(w.people.every((p) => tile(w, p)!.h > 0))
      assert.ok(
        w.tiles.every(
          (t, i) =>
            t.z * size + t.x === i &&
            t.moisture >= 0 &&
            t.moisture <= 1 &&
            t.fertility >= 0 &&
            t.fertility <= 1 &&
            t.trees >= 0 &&
            t.trees <= 3 &&
            Number.isInteger(t.h)
        )
      )
      if (!forest) assert.ok(w.tiles.every((t) => !t.trees && t.h <= 4))
      assert.equal(tile(w, { x: -1, z: 2 }), tile(w, { x: size - 1, z: 2 }))
      assert.equal(tile(w, { x: size, z: 3 }), tile(w, { x: 0, z: 3 }))
      assert.equal(tile(w, { x: 0, z: -1 }), undefined)
      assert.equal(tile(w, { x: size, z: size / 2 }), undefined)
    }
  }
})

test('opening world has separate settled continents, inland water and seven land biomes', () => {
  const w = createWorld(planetDefaults)
  const n = w.config.size
  const land = regions(w, (t) => t.h >= 0)
  const water = regions(w, (t) => t.h < 0)
  assert.ok(land.sizes.filter((size) => size > 500).length >= 4)
  assert.ok(water.sizes.filter((size) => size > 20).length > 1)
  assert.equal(new Set(w.tiles.filter((t) => t.h > 0).map((t) => t.biome)).size, 7)
  const settledLand = w.villages.map((v) => land.ids[v.z * n + v.x])
  assert.ok(new Set(settledLand).size >= 4)
  for (const v of w.villages) {
    assert.ok(w.buildings.some((b) => b.village === v.id && b.kind === 'House'))
    assert.ok(w.people.some((p) => p.village === v.id))
    assert.ok(w.villages.every((other) => other === v || worldDistance(w, v, other) > 30))
    assert.match(v.name, /^[a-z]+$/i)
  }
  const streams = w.tiles.filter((t) => t.river)
  assert.ok(streams.length > 0)
  const connected = regions(w, (t) => t.h <= 0)
  const outlets = new Set(w.tiles.filter((t) => t.h < 0).map((t) => connected.ids[t.z * n + t.x]))
  assert.ok(streams.every((t) => t.h === 0 && outlets.has(connected.ids[t.z * n + t.x])))
})

test('land is whole: no specks, trenches or teeth, and every river finds its way to the sea', () => {
  for (const [seed, size] of [
    ['Elysium', 384],
    ['Aurora', 384],
    ['Rain shadow', 256],
    ['Halcyon', 512],
  ] as const) {
    const w = createWorld({ ...planetDefaults, seed, size, population: 144 })
    const at = (t: Tile, dx: number, dz: number) => tile(w, { x: t.x + dx, z: t.z + dz })
    const around = (t: Tile) =>
      [at(t, 1, 0), at(t, -1, 0), at(t, 0, 1), at(t, 0, -1)].filter((q): q is Tile => !!q)
    const land = w.tiles.filter((t) => t.h > 0)
    for (const kind of [(t: Tile) => t.h > 0, (t: Tile) => t.h <= 0])
      assert.equal(regions(w, kind).sizes.filter((n) => n < 5).length, 0, seed + ' has specks')
    // A tile above or below all of its neighbours is a tooth.
    const teeth = land.filter((t) => {
      const q = around(t)
      return q.length === 4 && (q.every((o) => o.h < t.h) || q.every((o) => o.h > t.h))
    })
    assert.ok(teeth.length < land.length * 0.002, seed + ' teeth ' + teeth.length)
    // Rivers lie in valleys, wander, and widen, instead of being cut straight through high ground.
    const river = w.tiles.filter((t) => t.river)
    assert.ok(river.length > 60, seed + ' river tiles ' + river.length)
    const walled = river.filter((t) => around(t).some((q) => q.h >= 3))
    assert.ok(walled.length < river.length * 0.08, seed + ' walled ' + walled.length)
    const wet = regions(w, (t) => t.h <= 0)
    const seas = new Set(w.tiles.filter((t) => t.h < 0).map((t) => wet.ids[t.z * size + t.x]))
    assert.ok(
      river.every((t) => seas.has(wet.ids[t.z * size + t.x])),
      seed + ' has a stranded river'
    )
    // Towns stand on dry ground.
    for (const v of w.villages) {
      let water = 0
      for (let dz = -5; dz <= 5; dz++)
        for (let dx = -5; dx <= 5; dx++) if ((at(v as never, dx, dz)?.h ?? 0) <= 0) water++
      assert.equal(water, 0, `${seed} ${v.name} has water in it`)
    }
  }
})
