import test from 'node:test'
import assert from 'node:assert/strict'
import { copyWorld, defaults } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { DAY, clockOf, hour } from '../src/ui'

test('the clock reads hours, minutes and, at real time, seconds', () => {
  assert.equal(hour(0), '00:00')
  assert.equal(hour(7 * 3600 + 5 * 60 + 9, true), '07:05:09')
  assert.equal(hour(DAY - 1, true), '23:59:59')
})

test('new worlds wake in the morning, and older saves at eight', () => {
  const w = createWorld({ ...defaults, seed: 'clock' })
  assert.equal(clockOf(w), 7 * 3600)
  delete w.clock
  assert.equal(clockOf(w), 8 * 3600)
})

test('the hour of day never changes what the simulation does', () => {
  const a = createWorld({ ...defaults, seed: 'clock-sim' })
  const b = copyWorld(a)
  b.clock = 23 * 3600
  advance(a, 20)
  advance(b, 20)
  delete a.clock
  delete b.clock
  assert.deepEqual(a, b)
})
