import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, tile, type World } from '../src/model'
import { construct, civDay } from '../src/civ'
import { advance, createWorld } from '../src/sim'

function checkSites(w: World) {
  const lots = new Set<string>()
  for (const b of w.buildings) {
    for (let i = -1; i <= 1; ++i)
      for (let j = -1; j <= 1; ++j) {
        const p = { x: b.x + i, z: b.z + j },
          key = JSON.stringify(p)
        const t = tile(w, p)!
        assert.ok(t.h > 0)
        assert.equal(t.h, tile(w, b)!.h)
        assert.equal(t.trees, 0)
        assert.ok(!lots.has(key), 'building plots cannot overlap')
        lots.add(key)
      }
  }
  for (const v of w.villages) {
    const roads = v.roads.map((p) => JSON.stringify(p))
    assert.equal(roads.length, new Set(roads).size)
    assert.ok(roads.every((p) => !lots.has(p)))
    assert.ok(v.roads.every((r) => tile(w, r)!.h >= 1))
  }
}

test('town plans have valid plots, reserve neighboring land and connect paths', () => {
  const w = createWorld({ ...defaults, size: 96, population: 1200 })
  assert.ok(w.villages.length > 1)
  for (const v of w.villages) {
    assert.ok(w.buildings.some((b) => b.village === v.id))
    assert.ok(v.roads.length > 0)
  }
  checkSites(w)
})

test('divine buildings occupy a real plot and can fail without mutating state', () => {
  const w = createWorld({ ...defaults, start: 'wild', population: 0 })
  const before = structuredClone(w)
  assert.equal(construct(w, 'House', { x: 0, z: 0 }), undefined)
  assert.deepEqual(w, before)
  const home = construct(w, 'House', w.villages[0])!
  assert.equal(home.progress, 1)
  assert.equal(w.buildings[0], home)
  assert.equal(w.villages[0].wood, 0)
  checkSites(w)
})

test('construction spends scarce wood once and requires labor', () => {
  const w = createWorld({ ...defaults, start: 'wild', population: 2 })
  const v = w.villages[0]
  w.day = 4
  v.wood = 7
  civDay(w)
  assert.equal(w.buildings.length, 0)
  v.wood = 8
  civDay(w)
  assert.equal(v.wood, 0)
  assert.equal(w.buildings[0].progress, 0)
  for (let i = 0; i < 20; i++) civDay(w)
  assert.equal(w.buildings[0].progress, 1)
  assert.equal(v.wood, 0)
})

test('a frozen village neither harvests nor constructs', () => {
  const w = createWorld(defaults)
  w.villages[0].frozen = true
  const before = structuredClone(w)
  advance(w, 40)
  assert.deepEqual(w.villages, before.villages)
  assert.deepEqual(w.buildings, before.buildings)
})

test('low moisture depresses yield and raises prices, irrigation mitigates it', () => {
  const wet = createWorld(defaults)
  const dry = structuredClone(wet)
  for (const t of dry.tiles) t.moisture = 0
  const irrigated = structuredClone(dry)
  irrigated.villages[0].tech.push('Irrigation')
  for (const w of [wet, dry, irrigated]) {
    w.day = 1
    civDay(w)
  }
  const [a, b, c] = [wet, dry, irrigated].map((w) => w.villages[0])
  assert.ok(a.food > c.food && c.food > b.food)
  assert.ok(a.price < c.price && c.price < b.price)
})

test('trade redistributes real rations and wealth without creating either', () => {
  const w = createWorld({ ...defaults, population: 180, size: 96 })
  const [seller, buyer] = w.villages
  const sum = (k: 'food' | 'wealth', w: World) => w.villages.reduce((s, v) => s + v[k], 0)
  seller.food = 3500
  seller.price = 0.3
  buyer.price = 8
  buyer.food = 0
  w.day = 10
  const noTrade = structuredClone(w)
  noTrade.day = 9
  civDay(noTrade)
  civDay(w)
  assert.ok(buyer.food > noTrade.villages[1].food)
  assert.ok(seller.wealth > noTrade.villages[0].wealth)
  assert.ok(w.events.some((e) => e.text.includes('rations')))
  for (const k of ['food', 'wealth'] as const) assert.ok(Math.abs(sum(k, w) - sum(k, noTrade)) < 1e-8)
})

test('daily food changes reconcile with foraging, consumption, harvest, spoilage and trade', () => {
  const w = createWorld({ ...defaults, size: 96, population: 280 })
  for (let i = 0; i < 50; i++) {
    if (i === 8) w.rain = 0
    advance(w, 1)
    for (const v of w.villages) {
      const f = v.flow!
      assert.equal(f.day, w.day)
      assert.ok(f.waterFactor <= f.farms)
      assert.ok(
        Math.abs(v.food - (f.opening + f.gathered - f.meals + f.harvest - f.spoiled + f.trade)) < 1e-7
      )
    }
    assert.ok(Math.abs(w.villages.reduce((total, v) => total + v.flow!.trade, 0)) < 1e-6)
  }
})
