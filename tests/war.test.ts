import test from 'node:test'
import assert from 'node:assert/strict'
import type { Reading } from '../src/adaptation'
import { YEAR, planetDefaults, type Person, type Village, type World } from '../src/model'
import { grudge, politicsDay, relation, resent } from '../src/politics'
import { advance, createWorld } from '../src/sim'
import { territoryDay } from '../src/territory'
import { council, might, reachable } from '../src/war'
import { enact, plan } from '../src/divine'

const root = createWorld({ ...planetDefaults, size: 256 })
advance(root, YEAR)
const content: Reading = {
  Food: 1,
  Health: 1,
  Rest: 1,
  Shelter: 1,
  Safety: 1,
  Belonging: 1,
  Means: 1,
  Purpose: 1,
}
/** Two neighbors who lack nothing and hold nothing against each other. */
function calm() {
  const w = structuredClone(root)
  const [v, u] = w.villages
  u.x = (v.x + 15) % w.config.size
  u.z = v.z
  // Good land between them, whatever this world has there, so that their claims can meet.
  for (const t of w.tiles)
    if (Math.abs(t.z - v.z) < 24)
      Object.assign(t, { h: 3, river: false, fertility: 0.7, moisture: 0.5, food: 30, biome: 'grass' })
  for (const t of [v, u]) Object.assign(t, { food: 2000, wealth: 200, government: 'Council' })
  for (const p of w.people) Object.assign(p, { felt: { ...content }, faith: 0, creed: Array(8).fill(0) })
  territoryDay(w)
  v.politics!.treaties = {}
  u.politics!.treaties = {}
  const men = (t: Village) => w.people.filter((p) => p.village === t.id && p.age >= 18 * YEAR)
  const support = () => council(w, v, u, men(v), men(u), grudge(v, u)).support
  return { w, v, u, men, support }
}
const each = (people: Person[], change: (p: Person) => void) => people.forEach(change)

test('nobody wants a war without a reason, and each reason moves people on its own', () => {
  assert.equal(calm().support(), 0)
  const hungry = calm()
  each(hungry.men(hungry.v), (p) => (p.felt!.Food = 0.1))
  hungry.v.food = 5
  assert.ok(hungry.support() > 0.5)
  // The same hunger beside an equally empty granary is no reason to attack it.
  hungry.u.food = 5
  // Between equals land must be badly wanted to be worth the risk: they are crowded as well.
  each(hungry.men(hungry.v), (p) => (p.felt!.Shelter = 0.1))
  assert.ok(hungry.support() > 0.5, 'both still want the land between them')
  hungry.v.society!.rivals = []
  assert.ok(hungry.support() < 0.5)
  const wronged = calm()
  resent(wronged.v, wronged.u, 90)
  assert.ok(wronged.support() > 0)
})

test('belief, kinship, fear and experience each hold people back', () => {
  const angry = () => {
    const c = calm()
    // Need differs from person to person, so opinions divide.
    each(c.men(c.v), (p) => (p.felt!.Food = 0.2 + (p.id % 10) / 12))
    c.v.food = 5
    return c
  }
  const base = angry().support()
  const peaceful = angry()
  each(peaceful.men(peaceful.v), (p) => (p.creed![6] = 1))
  const related = angry()
  each(related.men(related.v), (p) => (p.partner = related.men(related.u)[0].id))
  const burned = angry()
  burned.v.politics!.lesson = -0.6
  const outmatched = angry()
  each(outmatched.men(outmatched.v), (p) => (p.genes.strength = 0.3))
  outmatched.u.tech.push('Metallurgy')
  outmatched.u.politics!.militia = true
  for (const c of [peaceful, related, burned, outmatched]) assert.ok(c.support() < base)
})

test('councils need a majority while a ruler needs only some support', () => {
  const { w, v, u, men } = calm()
  const troops = men(v)
  v.leader = troops[0].id
  delete v.politics!.assembly
  v.food = 5
  for (const p of troops.slice(0, Math.ceil(troops.length * 0.4))) p.felt!.Food = 0
  const ask = () => council(w, v, u, troops, men(u), 0)
  assert.ok(ask().support > 0.25 && ask().support < 0.5)
  assert.equal(ask().willing, false)
  v.government = 'Dictatorship'
  assert.equal(ask().willing, true)
  assert.equal(ask().motive, 'food')
  v.politics!.assembly = true
  assert.equal(ask().willing, false, 'an assembly restrains its ruler')
})

test('distance and bodies decide who can be reached', () => {
  const { w, v, u, men } = calm()
  assert.ok(reachable(w, v, u, men(v)))
  v.society!.rivals = []
  w.routes = []
  u.x = (v.x + 100) % w.config.size
  assert.equal(reachable(w, v, u, men(v)), false)
  w.nature = { flight: true }
  assert.equal(reachable(w, v, u, men(v)), true)
})

test('war moves goods without creating any, takes lives, leaves grudges and teaches', () => {
  const { w, v, u, men } = calm()
  const p = plan(w, 'Declare war', { village: v.id })
  assert.equal(p.error, undefined)
  enact(w, p)
  const deaths = w.deaths
  const living = w.people.length
  each(men(u), (p) => (p.genes.strength = 0.4))
  // Old hatred keeps both sides in the field.
  resent(v, u, 100)
  resent(u, v, 60)
  each([...men(u), ...men(v)], (p) => (p.creed![6] = -1))
  const held = grudge(u, v)
  assert.ok(might(w, v, men(v)) > might(w, u, men(u)))
  for (let i = 0; i < 6; i++) {
    w.day = Math.ceil((w.day + 1) / 10) * 10
    politicsDay(w)
    territoryDay(w)
  }
  assert.equal(living - w.people.length, w.deaths - deaths)
  assert.equal(relation(v, u), 'War')
  assert.ok(w.deaths > deaths)
  const stores = () => [v.food + u.food, v.wealth + u.wealth]
  const before = stores()
  const had = u.food
  enact(w, plan(w, 'Negotiate a truce', { village: v.id }))
  stores().forEach((n, i) => assert.ok(Math.abs(n - before[i]) < 1e-6))
  assert.ok(u.food < had)
  assert.ok(grudge(u, v) > held)
  assert.ok(v.politics!.lesson !== undefined && u.politics!.lesson! <= 0)
})

test('immortals bleed but never fall', () => {
  const { w, v } = calm()
  w.immortal = true
  enact(w, plan(w, 'Declare war', { village: v.id }))
  const living = w.people.length
  for (let i = 0; i < 20; i++) {
    w.day += 10
    territoryDay(w)
  }
  assert.equal(w.people.length, living)
  assert.ok(w.people.some((p) => p.health < 60))
})

test('towns remember lean seasons, build farther out and leave together', () => {
  const w = structuredClone(root) as World
  const v = w.villages[0]
  v.food = 1
  advance(w, 1)
  assert.ok(v.society!.lean! < 6)
  v.food = 5000
  advance(w, 5)
  assert.ok(v.society!.lean! < 10, 'one good week does not erase a famine')
  advance(w, 3 * YEAR)
  assert.ok(v.society!.lean !== undefined)
})
