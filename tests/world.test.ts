import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, tile } from '../src/model'
import { createWorld } from '../src/sim'

test('land and ocean settings shape usable island worlds at each scale', () => {
  for (const size of [48, 64, 96]) {
    for (const seed of ['Foam', 'Elysium', 'Cliffs']) {
      const config = { ...defaults, size, seed, population: 2, start: 'wild' as const }
      const low = createWorld({ ...config, water: 0.15 })
      const high = createWorld({ ...config, water: 0.8 })
      for (const w of [low, high]) {
        const water = w.tiles.filter((t) => t.h <= 0).length / w.tiles.length
        assert.ok(Math.abs(water - w.config.water) < 0.15)
        assert.ok(w.tiles.some((t) => t.river))
        assert.ok(w.tiles.every((t) => !t.river || t.h === 0))
        assert.ok(w.villages.every((v) => tile(w, v)!.h > 0))
        assert.ok(w.people.every((p) => tile(w, p)!.h > 0))
      }
    }
  }
})

test('zero mountain and forest settings produce open flat terrain', () => {
  const w = createWorld({ ...defaults, mountains: 0, forest: 0, population: 0, start: 'wild' })
  assert.ok(w.tiles.every((t) => t.h <= 4 && !t.trees))
  assert.ok(w.tiles.some((t) => t.h > 1 && t.food > 0))
})
