import assert from 'node:assert/strict'
import test from 'node:test'
import { planetDefaults, YEAR, tile } from '../src/model'
import { advance, createWorld, localRainfall, localTemperature } from '../src/sim'

const width = 256
const seed = createWorld({ ...planetDefaults, size: width, population: 2, start: 'wild' })

test('latitude cools the poles and reverses seasons across the equator', () => {
  const w = structuredClone(seed)
  const north = width / 8,
    south = width / 2 - north - 1,
    equator = width / 4 - 0.5
  w.day = 14 + YEAR / 4
  const summer = localTemperature(w, 1, north)
  const winter = localTemperature(w, 1, south)
  const lowLatitude = localTemperature(w, 1, equator)
  assert.ok(summer > winter)
  assert.ok(localTemperature(w, 1, 0) < lowLatitude)
  assert.ok(localTemperature(w, 8, north) < summer)
  w.day += YEAR / 2
  assert.equal(localTemperature(w, 1, north), winter)
  assert.equal(localTemperature(w, 1, south), summer)
  assert.equal(localTemperature(w, 1, equator), lowLatitude)
})

test('rain fronts vary regionally, wrap across longitudes and respond to drought', () => {
  const w = structuredClone(seed)
  w.raining = false
  const z = width / 4
  const front = w.tiles.filter((t) => t.z === z).map((t) => localRainfall(w, t.x, z))
  assert.ok(front.includes(true) && front.includes(false))
  assert.equal(localRainfall(w, -1, z), localRainfall(w, width - 1, z))
  w.rain = 0
  assert.equal(localRainfall(w, 0, z), false)
  const land = w.tiles.filter((t) => t.h > 0)
  const home = w.villages[0]
  const far = land.filter((t) => Math.abs(t.z - home.z) > width / 8 && !t.river)
  const moisture = () => far.reduce((total, t) => total + t.moisture, 0)
  const initial = moisture()
  assert.ok(initial > 0)
  advance(w, YEAR)
  assert.ok(moisture() < initial * 0.35)
  assert.ok(land.every((t) => t.food >= 0 && t.food <= 100 && t.moisture >= 0 && t.moisture <= 1))
})

test('a river across the longitude seam replenishes nearby cultivated land', () => {
  const w = structuredClone(seed)
  w.rain = 0
  const v = w.villages[0]
  const z = v.z
  v.x = width - 4
  const bank = tile(w, { x: 0, z })!
  Object.assign(bank, { h: 2, moisture: 0.1, river: false })
  const west = tile(w, { x: width - 1, z })!
  Object.assign(west, { h: 0, river: true })
  advance(w, 1)
  assert.ok(bank.moisture > 0.1)
})

test('planet weather and survival replay exactly after a mid-cycle snapshot', () => {
  const w = structuredClone(seed)
  advance(w, 17)
  const saved = structuredClone(w)
  advance(w, 19)
  for (let i = 0; i < 19; i++) advance(saved, 1)
  assert.deepEqual(w, saved)
})
