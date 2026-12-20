import assert from 'node:assert/strict'
import test from 'node:test'
import { YEAR, defaults, tile } from '../src/model'
import { createWorld, advance } from '../src/sim'
import { peopleDay, spawn } from '../src/people'

const camp = (population = 2) => createWorld({ ...defaults, population, start: 'wild' })

test('an empty map can receive two adult founders and sustain a family', () => {
  const w = camp(0)
  spawn(w, 2, w.villages[0])
  const [mother, father] = w.people
  assert.ok(mother.age >= 18 * YEAR && father.age >= 18 * YEAR)
  advance(w, 2 * YEAR)
  assert.equal(mother.partner, father.id)
  assert.equal(father.partner, mother.id)
  const child = w.people.find((p) => p.parents.length)!
  assert.ok(child)
  assert.deepEqual(child.parents, [mother.id, father.id])
  assert.ok(mother.memories.some((m) => m.includes(child.name)))
  assert.ok(w.buildings.some((b) => b.kind === 'House' && b.progress === 1))
  assert.ok(w.people.every((p) => tile(w, p)!.h > 0))
})

test('forage transfers food from land and rationing accounts for appetite', () => {
  const w = camp()
  const [v] = w.villages
  const food = () => w.tiles.reduce((s, t) => s + t.food, v.food)
  const hunger = () => w.people.reduce((s, p) => s + p.hunger / 20, 0)
  w.disease = false
  const before = food(),
    beforeHunger = hunger()
  const dailyUse = w.people.reduce((s, p) => s + p.genes.metabolism, 0)
  const beforeForage = before - v.food
  peopleDay(w)
  const consumption = dailyUse + beforeHunger - hunger()
  assert.ok(food() - v.food < beforeForage)
  assert.ok(Math.abs(before - food() - consumption) < 1e-8)
  assert.ok(v.food >= 0 && w.tiles.every((t) => t.food >= 0))
})

test('newborn genetics persist through parental death and suspended gestation', () => {
  const w = camp()
  const [m, f] = w.people
  w.afterlife = true
  m.pregnant = w.day + 2
  m.genes.strength = 2
  f.genes.strength = 1
  m.coParent = { id: f.id, genes: { ...f.genes } }
  m.frozen = true
  f.age = 200 * YEAR
  advance(w, 8)
  assert.ok(w.dead[f.id])
  assert.equal(w.souls.length, 1)
  assert.equal(m.pregnant, w.day + 2)
  m.frozen = false
  advance(w, 2)
  const baby = w.people.find((p) => p.parents.length)!
  assert.deepEqual(baby.parents, [m.id, f.id])
  assert.ok(Math.abs(baby.genes.strength - 1.5) < 0.1)
})

test('immortality keeps a starving resident alive but does not feed them', () => {
  const w = camp(1)
  const [p] = w.people
  w.villages[0].food = 0
  w.tiles.forEach((t) => (t.food = 0))
  w.immortal = true
  w.noSleep = true
  for (let i = 0; i < 40; ++i) peopleDay(w)
  assert.equal(p.energy, 100)
  assert.equal(p.hunger, 100)
  assert.equal(p.health, 1)
  assert.equal(w.deaths, 0)
  w.immortal = false
  peopleDay(w)
  assert.equal(w.deaths, 1)
  assert.equal(w.souls.length, 0)
  assert.equal(w.people.length, 0)
})

test('first-degree relatives do not form partnerships', () => {
  const w = camp()
  const [a, b] = w.people
  a.parents = [9998, 9999]
  b.parents = [9998, 9997]
  advance(w, YEAR)
  assert.equal(a.partner, undefined)
  assert.equal(b.partner, undefined)
  assert.equal(w.births, 0)
})

test('walkers stay outside completed solid building footprints', () => {
  const w = createWorld(defaults)
  for (let i = 0; i < 90; i++) {
    for (const b of w.buildings) {
      if (b.progress !== 1 || b.kind === 'Farm') continue
      const radius = b.kind === 'Temple' ? 1.2 : b.kind === 'Well' ? 0.55 : 1
      for (const p of w.people) assert.ok(Math.hypot(p.x - b.x, p.z - b.z) >= radius)
    }
    advance(w, 1)
  }
})

test('a frozen partner learns of bereavement upon waking', () => {
  const w = camp()
  const [a, b] = w.people
  a.partner = b.id
  b.partner = a.id
  a.frozen = true
  b.age = 200 * YEAR
  const snapshot = structuredClone(a)
  advance(w, 4)
  assert.deepEqual(snapshot, a)
  assert.ok(w.dead[b.id])
  a.frozen = false
  advance(w, 1)
  assert.equal(a.partner, undefined)
  assert.ok(a.memories.some((m) => m.includes(b.name)))
})
