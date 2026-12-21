import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, YEAR, type World } from '../src/model'
import { createWorld } from '../src/sim'
import { marketPowers, marketsDay, reportMarket } from '../src/markets'

const initial = createWorld({ ...defaults, population: 180, size: 96 })
function town() {
  const w = structuredClone(initial)
  const [v, other] = w.villages
  w.villages = [v, other]
  w.people = w.people.slice(0, 6)
  for (const [i, p] of w.people.entries()) {
    p.hunger = 15
    p.health = 85
    p.coins = i
    p.age = 30 * YEAR
    p.village = i < 5 ? v.id : other.id
    p.action = 'Gathering'
  }
  w.people[0].action = 'Farming'
  w.people[1].action = 'Building'
  w.people[2].health = 45
  w.people[3].age = 61 * YEAR
  w.people[4].age = 6 * YEAR
  v.wealth = 100
  v.price = 1
  v.food = 13
  other.food = 40
  w.day = 1
  v.flow = {
    day: 1,
    opening: 10,
    gathered: 2,
    meals: 4,
    harvest: 6,
    spoiled: 1,
    trade: 0,
    waterFactor: 1,
    farms: 1,
  }
  return w
}
function cast(w: World, phrase: string) {
  const power = marketPowers.find((p) => p.phrase === phrase)!
  assert.ok(power, phrase)
  const village = w.villages[0]
  const ctx = { w, point: village, village }
  assert.equal(power.check(ctx), undefined, phrase)
  power.apply(ctx)
}
const wealth = (w: World) =>
  w.people.reduce((sum, p) => sum + (p.coins ?? 0), 0) + w.villages.reduce((sum, v) => sum + v.wealth, 0)
const approx = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-8, a + ' should equal ' + b)

test('all market commands have observable effects and pure validation, respecting local stasis', () => {
  assert.ok(marketPowers.length >= 20)
  assert.equal(new Set(marketPowers.map((p) => p.phrase)).size, marketPowers.length)
  for (const cmd of marketPowers) {
    const w = town()
    const [village, neighbor] = w.villages
    const ctx = { w, point: village, village }
    village.frozen = true
    assert.ok(cmd.check(ctx), cmd.phrase)
    village.frozen = false
    if (['Lift the embargo', 'Repeal economic laws'].includes(cmd.phrase))
      cast(w, 'Impose a trade embargo')
    if (cmd.phrase === 'Send food aid') {
      village.food = 100
      neighbor.food = 0
    }
    const before = structuredClone(w)
    assert.equal(cmd.check(ctx), undefined, cmd.phrase)
    assert.deepEqual(w, before)
    cmd.apply(ctx)
    assert.notDeepEqual(w, before, cmd.phrase)
    if (!['Mint coins', 'Destroy the treasury'].includes(cmd.phrase)) approx(wealth(w), wealth(before))
    approx(village.food + neighbor.food, before.villages[0].food + before.villages[1].food)
  }
})

test('taxes, benefits and payroll are actual treasury transfers, even when funds are scarce', () => {
  const w = town()
  const total = wealth(w)
  const [v] = w.villages
  const old = v.wealth
  for (const law of [
    'Fund sick leave',
    'Establish pensions',
    'Pay child benefits',
    'Guarantee a basic income',
    'Tax the rich',
  ])
    cast(w, law)
  marketsDay(w)
  const m = v.market!
  approx(m.benefits, 0.05 + 0.045 + 0.03 + 5 * 0.02)
  approx(m.taxes, 0.15 * m.wages + 0.03 * 3)
  approx(m.fees, 0.05 * 4)
  approx(v.wealth, old + m.taxes + m.fees - m.wages - m.benefits)
  approx(wealth(w), total)
  assert.equal(m.workers, 4)
  cast(w, 'Make meals free')
  v.wealth = 0.01
  marketsDay(w)
  assert.equal(m.fees, 0)
  assert.ok(m.benefits + m.wages <= 0.00300001)
  assert.ok(v.wealth >= 0)
  assert.ok(w.people.every((p) => p.coins! >= 0))
})

test('supported farms, paid builders, food preservation and hunger relief reconcile against real stocks', () => {
  const w = town()
  const [v] = w.villages
  const flow = v.flow!
  const site = w.buildings.find((b) => b.village === v.id)!
  site.progress = 0.2
  w.people[2].hunger = 70
  for (const law of [
    'Open a soup kitchen',
    'Preserve surplus grain',
    'Subsidize farming',
    'Fund public works',
  ])
    cast(w, law)
  const cash = wealth(w)
  marketsDay(w)
  approx(wealth(w), cash)
  assert.ok(site.progress > 0.2)
  approx(flow.harvest, 6 * 1.18)
  approx(flow.spoiled, 0.45)
  approx(flow.meals, 6)
  approx(w.people[2].hunger, 30)
  approx(v.food, flow.opening + flow.harvest + flow.gathered - flow.spoiled + flow.trade - flow.meals)
})

test('emergency shipments require open trade, and caravans lower the purchase cost', () => {
  const w = town()
  const [v, other] = w.villages
  const cmd = marketPowers.find((p) => p.phrase === 'Import emergency food')!
  const ctx = { w, point: v, village: v }
  other.frozen = true
  assert.ok(cmd.check(ctx))
  other.frozen = false
  cast(w, 'Impose a trade embargo')
  assert.ok(cmd.check(ctx))
  cast(w, 'Lift the embargo')
  const cheap = structuredClone(w)
  cast(cheap, 'Organize trade caravans')
  cast(cheap, cmd.phrase)
  w.day = 5
  cast(w, 'Organize famine relief')
  for (const p of w.people) p.frozen = p.village === v.id && p.id === w.people[1].id
  const before = wealth(w)
  v.food = 0
  marketsDay(w)
  assert.ok(v.food > 0)
  approx(v.food + other.food, 40)
  approx(wealth(w), before)
  const regular = town()
  cast(regular, cmd.phrase)
  assert.ok(cheap.villages[0].wealth > regular.villages[0].wealth)
  approx(cheap.villages[0].food, regular.villages[0].food)
})

test('frozen wallets stay untouched, and the inspector is a pure view of active residents', () => {
  const w = town()
  const [v, other] = w.villages
  w.people[0].frozen = true
  other.frozen = true
  v.name = '<script>alert(1)</script>'
  const before = structuredClone(w)
  cast(w, 'Redistribute wealth')
  assert.match(reportMarket(w, v), /Gini.*0\.00/)
  marketsDay(w)
  assert.deepEqual(other, before.villages[1])
  assert.deepEqual(w.people[0], before.people[0])
  const state = structuredClone(w)
  assert.doesNotMatch(reportMarket(w, v), /<script>/)
  assert.deepEqual(w, state)
})
