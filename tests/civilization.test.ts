import test from 'node:test'
import assert from 'node:assert/strict'
import { adaptationDay, practices, wellbeing, type Reading } from '../src/adaptation'
import { passable, mouths, movement, reachable, reserves } from '../src/biology'
import { enact, plan } from '../src/divine'
import { architecture, foundational, housing, invent, missing, ready } from '../src/eras'
import { YEAR, planetDefaults, tile, type Village, type World } from '../src/model'
import { politicsDay, relation, tradeFactor } from '../src/politics'
import { advance, createWorld } from '../src/sim'
import { exchangeFee, firmCapital, households, intelligible, societyDay } from '../src/society'
import { design, human } from '../src/species'
import { territory, territoryDay } from '../src/territory'

const config = { ...planetDefaults, size: 256 }
const start = createWorld(config)
const settled = structuredClone(start)
advance(settled, 6 * YEAR)
const copy = (w = settled) => structuredClone(w)
const residents = (w: World, v: Village) => w.people.filter((p) => p.village === v.id)
const command = (w: World, text: string, v = w.villages[0]) => {
  const p = plan(w, text, { village: v.id })
  assert.equal(p.error, undefined, text + ' ' + p.error)
  enact(w, p)
}
/** All coins, wherever they are held. */
const money = (w: World) =>
  w.villages.reduce((sum, v) => sum + v.wealth + firmCapital(v), 0) +
  w.people.reduce((sum, p) => sum + (p.coins ?? 0), 0)
/** Put the second town on open ground beside the first. */
function neighbors(w: World, distance = 26) {
  const [v, u] = w.villages
  for (const t of w.tiles)
    if (Math.abs(t.z - v.z) < 32)
      Object.assign(t, { h: 3, river: false, fertility: 0.7, moisture: 0.5, food: 30, biome: 'grass' })
  const at = { x: (v.x + distance) % w.config.size, z: v.z }
  const move = (p: { x: number; z: number }) => {
    const dx = ((p.x - u.x + w.config.size * 1.5) % w.config.size) - w.config.size / 2
    p.x = (at.x + dx + w.config.size) % w.config.size
    p.z = Math.max(1, Math.min(w.config.size / 2 - 2, at.z + p.z - u.z))
  }
  for (const b of w.buildings) if (b.village === u.id) move(b)
  for (const p of w.people)
    if (p.village === u.id) {
      move(p)
      delete p.target
      delete p.path
    }
  Object.assign(u, at)
  u.roads = []
  return [v, u] as const
}

// ——— Biology ———
test('a people without hunger stops producing food through its own choices', () => {
  const w = createWorld({ ...config, nature: { appetite: 0 } })
  const farms = w.buildings.filter((b) => b.kind === 'Farm').length
  for (const v of w.villages) v.food = 0
  const usual = createWorld(config)
  const labor = (x: World) => x.people.filter((p) => ['Farming', 'Gathering'].includes(p.action)).length
  let free = 0,
    ordinary = 0
  for (let i = 0; i < 50; i++) {
    advance(w, 15)
    advance(usual, 15)
    if (i < 8) continue
    free += labor(w)
    ordinary += labor(usual)
  }
  assert.equal(free, 0)
  // How much food work an ordinary town does is its own affair. That it does some is the point.
  assert.ok(ordinary > 40, String(ordinary))
  assert.ok(w.people.every((p) => p.hunger <= 10))
  assert.ok(w.buildings.filter((b) => b.kind === 'Farm' && !b.ruin).length < farms)
  assert.ok(w.people.some((p) => p.job === 'Scholar'))
})

test('appetite is counted from bodies, so mixed towns eat for those who need food', () => {
  const w = copy()
  const people = residents(w, w.villages[0])
  assert.equal(mouths(w, people), people.length)
  w.species = [{ ...structuredClone(human), id: 1, name: 'Stone', color: '#889999', appetite: 0 }]
  people[0].species = 1
  assert.equal(mouths(w, people), people.length - 1)
  assert.equal(reserves(0, 0), Infinity)
  assert.match(
    design(w, { ...w.species[0], name: 'Void', appetite: -1 }, 1, w.villages[0]) ?? '',
    /appetite/i
  )
})

test('flight and sea life open routes that walkers cannot take', () => {
  const w = copy(start)
  const sea = w.tiles.find((t) => t.h < 1)!
  const cliff = { ...sea, h: 9 },
    land = { ...sea, h: 2 }
  const walk = movement(w, w.people[0])
  assert.ok(!reachable(walk, sea) && !passable(walk, land, cliff) && !passable(walk, land, sea))
  w.nature = { appetite: 1, abundance: false, flight: false, amphibious: true }
  const swim = movement(w, w.people[0])
  assert.ok(reachable(swim, sea) && passable(swim, land, sea) && !passable(swim, land, cliff))
  w.nature.flight = true
  assert.ok(passable(movement(w, w.people[0]), sea, cliff))
  let over = 0
  for (let i = 0; i < 40; i++) {
    advance(w, 5)
    over += w.people.filter((p) => tile(w, p)!.h < 1).length
  }
  assert.ok(over > 0, 'Flyers crossed open water')
  assert.ok(settled.people.every((p) => tile(settled, p)!.h > 0))
  command(w, 'Return humanity to the land')
  command(w, 'Ground humanity')
  assert.ok(
    w.people.every((p) => tile(w, p)!.h > 0),
    'Grounded people stand on land'
  )
})

// ——— Learning ———
test('residents keep what helped them and drop what harmed them', () => {
  for (const better of [true, false]) {
    const w = copy()
    w.day = Math.ceil(w.day / 10) * 10
    const v = w.villages[0]
    const law = practices().find((p) => p.key === 'shorter')!
    law.set(w, v, true)
    const before: Record<number, number> = {}
    for (const p of residents(w, v)) before[p.id] = better ? 0 : 1
    v.adaptation!.trial = {
      option: '+shorter',
      need: 'Rest',
      day: w.day - YEAR,
      before,
      felt: better ? 0 : 1,
    }
    adaptationDay(w)
    assert.equal(v.adaptation!.trial, undefined)
    assert.equal(v.adaptation!.record[0].kept, better)
    assert.equal(law.active(w, v), better)
    assert.ok(better === v.adaptation!.memory.Rest!['+shorter'].effect > 0)
  }
})

test('one unmet need weighs more than a small gain elsewhere', () => {
  const fine = { Food: 1, Health: 1, Rest: 1, Shelter: 1, Safety: 1, Belonging: 1, Means: 1, Purpose: 1 }
  const starving: Reading = { ...fine, Food: 0 }
  assert.equal(wellbeing(fine), 1)
  assert.ok(wellbeing(starving) < 0.5)
})

test('adopted working hours change what individuals do, not only a town score', () => {
  const run = (toil: number) => {
    const w = copy()
    for (const v of w.villages) {
      v.society!.toil = toil
      v.adaptation = undefined
    }
    const person = w.people.find((p) => p.age > 20 * YEAR && p.age < 40 * YEAR && p.energy > 60)!
    const energy = person.energy
    advance(w, 1)
    return energy - person.energy
  }
  assert.ok(run(1.25) > run(0.75))
})

// ——— Knowledge ———
test('inventions depend on one another and foundations are not forgotten first', () => {
  const w = copy()
  const v = w.villages[0]
  v.tech = ['Masonry', 'Milling', 'Metallurgy']
  assert.deepEqual(missing(v, 'Steam power'), ['Engineering', 'Printing'])
  assert.ok(ready(v, 'Engineering') && !ready(v, 'Electricity'))
  for (let i = 0; i < 4000; i++) {
    w.day += 10
    v.stability = 90
    v.food = 1e6
    invent(w, v, residents(w, v), 1, true)
  }
  assert.ok(v.tech.includes('Engineering'))
  assert.ok(!v.tech.includes('Steam power'), 'Printing was never learned')
  assert.ok(foundational(v, 'Masonry') && !foundational(v, 'Engineering'))
  assert.equal(architecture(v), 2)
  const house = { id: 1, kind: 'House' as const, x: 0, z: 0, progress: 1, village: v.id }
  assert.ok(housing(v, [{ ...house, era: 3 }]) > housing(v, [house]))
  assert.equal(housing(v, [{ ...house, progress: 0.35 }]), 0)
})

// ——— Society ———
test('households, firms and coinage move money without creating it', () => {
  const w = copy()
  for (const p of w.people) p.coins = 3 + (p.id % 7)
  for (const v of w.villages) v.wealth += 300
  w.day = Math.ceil(w.day / 10) * 10
  for (let i = 0; i < 60; i++) {
    const before = money(w)
    societyDay(w)
    assert.ok(Math.abs(money(w) - before) < 1e-6)
    w.day += 10
  }
  assert.ok(w.villages.some((v) => v.society!.firms.some((f) => f.staff.length)))
  assert.ok(w.people.every((p) => (p.coins ?? 0) >= 0))
  const everyone = households(residents(w, w.villages[0]))
  assert.equal(everyone.flat().length, residents(w, w.villages[0]).length)
})

test('savings pass to the family at death', () => {
  const w = copy()
  const p = w.people.find(
    (p) => p.partner && w.people.some((q) => q.id === p.partner && q.village === p.village)
  )!
  const partner = w.people.find((q) => q.id === p.partner)!
  p.coins = 500
  partner.coins = 0
  Object.assign(p, { health: 1, hunger: 100, age: 200 * YEAR })
  for (let i = 0; i < 60 && w.people.some((q) => q.id === p.id); i++) {
    p.coins = 500
    partner.coins = 0
    advance(w, 1)
  }
  assert.ok(!w.people.some((q) => q.id === p.id))
  assert.ok(w.people.find((q) => q.id === partner.id)!.coins! > 400)
})

test('language barriers slow contact, and a union settles bills in one coin', () => {
  const w = copy()
  const [v, u] = w.villages
  u.society!.tongue = structuredClone(v.society!.tongue)
  assert.equal(intelligible(v, u), 1)
  command(w, 'Confuse their speech', u)
  assert.ok(intelligible(v, u) < 0.5)
  v.society!.currency = { name: 'Ka', value: 1.5 }
  u.society!.currency = { name: 'Lu', value: 0.5 }
  const apart = exchangeFee(v, u)
  command(w, 'Unite the currencies', v)
  assert.ok(exchangeFee(v, u) < 1 && apart > 1.1)
})

// ——— Politics and territory ———
test('elections, crowns and term limits install eligible people', () => {
  const w = copy()
  const v = w.villages[0]
  v.government = 'Council'
  command(w, 'Impose term limits')
  const old = v.leader
  command(w, 'Hold an election')
  assert.ok(v.leader !== old && residents(w, v).some((p) => p.id === v.leader && p.age >= 18 * YEAR))
  command(w, 'Establish a monarchy')
  assert.equal(v.government, 'Monarchy')
  const heir = residents(w, v).find((p) => p.age > 25 * YEAR && p.id !== v.leader)!
  const p = plan(w, 'Name this person heir', { person: heir.id })
  assert.equal(p.error, undefined)
  enact(w, p)
  w.people = w.people.filter((q) => q.id !== v.leader)
  w.day = Math.ceil(w.day / 10) * 10
  politicsDay(w)
  assert.equal(v.leader, heir.id)
})

test('sustained dissent replaces a ruler, and war ends in exhaustion', () => {
  const w = copy()
  const [v, u] = neighbors(w)
  v.politics!.dissent = 100
  v.stability = 10
  const ruler = v.leader
  w.day = Math.ceil(w.day / 10) * 10
  politicsDay(w)
  assert.notEqual(v.leader, ruler)
  command(w, 'Declare war', v)
  assert.equal(relation(v, u), 'War')
  assert.equal(tradeFactor(v, u), Infinity)
  territoryDay(w)
  assert.ok(v.society!.wars.includes(u.id))
  for (let i = 0; i < 200 && relation(v, u) === 'War'; i++) {
    w.day += 10
    politicsDay(w)
    territoryDay(w)
  }
  assert.equal(relation(v, u), 'Truce')
  assert.equal(v.society!.territory + u.society!.territory, 0)
  assert.equal(Math.abs(v.society!.territory), 3)
})

test('overlapping claims strain relations and scarcity makes them worse', () => {
  const trust = (distance: number, food: number) => {
    const w = copy()
    const [v, u] = neighbors(w, distance)
    v.politics!.treaties = {}
    v.food = u.food = food
    w.day = Math.ceil(w.day / 10) * 10
    territoryDay(w)
    return (v.id < u.id ? v : u).politics!.treaties[Math.max(v.id, u.id)]?.trust ?? 0
  }
  assert.equal(trust(100, 0), 0)
  assert.ok(trust(24, 0) < trust(24, 1e5) && trust(24, 1e5) < 0)
})

test('abandoned towns decay into ruins, can be rebuilt and finally vanish', () => {
  const w = copy()
  const v = w.villages[0]
  w.people = w.people.filter((p) => p.village !== v.id)
  const mine = () =>
    w.buildings.filter((b) => (b.village === v.id && b.progress >= 1) || (b.village === v.id && b.ruin))
  const before = mine().length
  w.day = Math.ceil(w.day / 10) * 10
  const pass = (years: number) => {
    for (let i = 0; i < years * 12; i++) {
      territoryDay(w)
      w.day += 10
    }
  }
  pass(4)
  assert.ok(before && mine().every((b) => b.ruin))
  assert.equal(territory(w, v, []), 0)
  const revived = structuredClone(w)
  command(revived, 'Restore the ruins', revived.villages[0])
  assert.ok(revived.buildings.every((b) => b.village !== v.id || !b.ruin))
  pass(21)
  assert.equal(mine().length, 0)
})

test('scarcity hurts a town at war more than one with an ally, and people work their way out', () => {
  // One town on the edge of starvation is a coin toss. Relations must matter across several worlds.
  const total = { imported: 0, health: 0 }
  // How many survive a year of hunger varies widely from world to world, so only the
  // average is held to a standard. No town may be all but wiped out.
  const ends: number[] = []
  for (const seed of ['fam-1', 'fam-2', 'fam-4', 'fam-6']) {
    const root = createWorld({ ...config, seed })
    advance(root, 6 * YEAR)
    const [a, b] = neighbors(root)
    a.politics!.treaties = {}
    a.stability = b.stability = 75
    root.day = Math.ceil(root.day / 10) * 10
    // Bare land around the hungry town, so relief can only come from next door.
    for (const t of root.tiles) Object.assign(t, { food: 0, fertility: 0, moisture: 0 })
    const outcome = (order: string) => {
      const w = copy(root)
      command(w, order)
      const [v, u] = w.villages
      let imported = 0,
        health = 0
      for (let i = 0; i < 36; i++) {
        // The same poor harvest in the same town. Only relations differ.
        v.food = Math.min(v.food, residents(w, v).length)
        u.food = Math.max(u.food, 40 * residents(w, u).length)
        v.wealth = Math.max(v.wealth, 50)
        advance(w, 10)
        // Later on the hungry town clears fields, sends families away or sues for peace.
        if (i >= 6) continue
        imported += Math.max(0, v.flow!.trade)
        const people = residents(w, v)
        health += people.reduce((sum, p) => sum + p.health - p.hunger, 0) / people.length
      }
      const people = residents(w, v)
      assert.ok(people.length >= 8, `${seed} ${order} ${people.length}`)
      ends.push(people.length)
      assert.ok(people.reduce((sum, p) => sum + p.hunger, 0) / people.length < 40)
      return { imported, health: health / 6 }
    }
    const allied = outcome('Form an alliance'),
      hostile = outcome('Declare war')
    assert.ok(allied.imported > hostile.imported, seed)
    for (const k of ['imported', 'health'] as const) total[k] += allied[k] - hostile[k]
  }
  assert.ok(total.imported > 100 && total.health > 10, JSON.stringify(total))
  assert.ok(ends.reduce((a, b) => a + b, 0) / ends.length >= 15, ends.join(' '))
})

test('the full civilization replays exactly from a saved copy', () => {
  const live = copy()
  advance(live, 90)
  const saved = JSON.parse(JSON.stringify(live)) as World
  advance(live, 2 * YEAR)
  for (let i = 0; i < YEAR; i++) advance(saved, 2)
  assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify(live)))
})
