import assert from 'node:assert/strict'
import test from 'node:test'
import { Flight } from '../src/flight'
import { planetDefaults, clamp } from '../src/model'
import { createWorld } from '../src/sim'

for (const [width, height] of [
  [840, 520],
  [390, 844],
  [1440, 900],
]) {
  const w = createWorld(planetDefaults)
  const village = w.villages[0]
  const camera = () => {
    const f = new Flight()
    f.reset(w, width, height, clamp((33.8 * height) / width, 17.8, 32))
    return f
  }
  test('continuous globe, terrain and reverse flight at ' + width, () => {
    const f = camera()
    const far = f.level
    f.focus(village, 1.7)
    let partial = 0,
      change = 0
    for (let i = 0; i < 160; i++) {
      const was = f.orbital,
        prev = f.project(village),
        level = f.level
      f.update(1 / 60)
      assert.ok(f.level >= level && f.level / level < 1.13)
      if (f.detail > 0 && f.detail < 1) partial++
      if (f.orbital) assert.equal(f.polar, 0)
      if (was !== f.orbital) {
        change++
        const next = f.project(village)
        assert.ok(Math.hypot(prev.x - next.x, prev.y - next.y) < 1)
      }
    }
    assert.equal(change, 1)
    assert.ok(partial >= 3)
    assert.equal(f.level, 1.7)
    f.overview()
    for (let i = 0; i < 160; i++) {
      const level = f.level
      f.update(1 / 60)
      assert.ok(f.level <= level)
    }
    assert.equal(f.level, far)
  })
  test('zoom anchors the terrain under the pointer at ' + width, () => {
    const f = camera()
    const q = { x: f.center.x + 8, z: f.center.z - 5 },
      pixel = f.project(q)
    const ground = f.at(pixel)!
    assert.ok(Math.hypot(q.x - ground.x, q.z - ground.z) < 0.02)
    for (let burst = 0; burst < 8; burst++) {
      f.zoom(1.55, pixel)
      for (let i = 0; i < 8; i++) {
        f.update(1 / 60)
        const projected = f.project(q)
        assert.ok(Math.hypot(projected.x - pixel.x, projected.y - pixel.y) < 0.25)
      }
    }
    assert.ok(!f.orbital)
  })
}
