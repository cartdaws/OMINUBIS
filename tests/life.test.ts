import assert from 'node:assert/strict'
import test from 'node:test'
import { YEAR, planetDefaults, tile } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { peopleDay, spawn } from '../src/people'
import { affinity, interact, socialCircle, remember, preferredRole } from '../src/life'

const camp = (population = 2, size = 256) =>
  createWorld({ ...planetDefaults, population, size, start: 'wild' })

test('a planetary founder pair starts a household, learns, builds and leaves a family record', () => {
  for (const population of [2, 0]) {
    const w = camp(population, 384)
    if (!population) spawn(w, 2, w.villages[0])
    const [a, b] = w.people
    advance(w, 2 * YEAR)
    const child = w.people.find((p) => p.parents.length)
    assert.ok(child?.life)
    assert.equal(a.partner, b.id)
    assert.deepEqual(child.parents, [a.id, b.id])
    assert.ok(a.life!.children.includes(child.id) && b.life!.children.includes(child.id))
    assert.ok(a.life!.skills.Forager > 0)
    assert.ok(w.buildings.some((h) => h.kind === 'House' && h.progress === 1))
    assert.ok(w.people.every((p) => p.life && tile(w, p)!.h > 0))
    assert.match(child.memories.at(-1)!, /Born to/)
  }
})

test('skill, sociability, empathy and curiosity survive a snapshot and deterministic replay', () => {
  const w = camp(48)
  const unique = new Set(w.people.map((p) => p.life!.sociability))
  assert.ok(unique.size >= 30)
  advance(w, 23)
  const restored = structuredClone(w)
  advance(w, 31)
  for (let i = 0; i < 31; ++i) advance(restored, 1)
  assert.deepEqual(w.people, restored.people)
  assert.deepEqual(w.events, restored.events)
  for (const p of w.people) {
    const life = p.life!
    assert.ok(life.bonds.length <= 12)
    assert.ok(life.bonds.every((b) => b.id !== p.id && Math.abs(b.affinity) <= 100))
    assert.ok(Object.values(life.skills).every((x) => x >= 0 && x <= 1))
    assert.ok(life.empathy >= 0 && life.empathy <= 1)
    assert.ok(life.curiosity >= 0 && life.curiosity <= 1)
  }
})

test('neighbors share food conservatively, nurse the sick and comfort the bereaved', () => {
  const w = camp()
  const [p, q] = w.people
  p.life!.empathy = 1
  p.energy = 90
  p.hunger = 10
  q.hunger = 70
  const total = p.hunger + q.hunger
  interact(w, p, q)
  assert.equal(p.hunger + q.hunger, total)
  assert.ok(q.hunger < 70)
  assert.equal(p.energy, 80)
  assert.equal(p.action, 'Helping')
  assert.equal(q.life!.mood, 'Grateful')
  assert.ok(q.memories.some((text) => text.includes(p.name)))
  assert.ok(affinity(q, p.id) > affinity(p, q.id))
  q.health = 40
  interact(w, p, q)
  assert.ok(q.health > 40)
  assert.ok(p.life!.skills.Healer > 0)
  q.health = 100
  q.life!.grief = 12
  interact(w, p, q)
  assert.equal(q.life!.grief, 9)
  assert.ok(affinity(q, p.id) >= 25)
})

test('conversation can build friendship, transfer a craft and turn to rivalry over beliefs', () => {
  const w = camp()
  const [p, q] = w.people
  p.faith = q.faith = 0
  q.job = 'Artisan'
  q.life!.skills.Artisan = 0.9
  p.life!.curiosity = 1
  for (let i = 0; i < 5; i++) interact(w, p, q)
  assert.ok(affinity(p, q.id) >= 25)
  assert.ok(p.life!.skills.Artisan > 0.2)
  assert.equal(
    preferredRole(p, ['Artisan', 'Healer'], 'Healer'),
    p.life!.preference === 'Healer' ? 'Healer' : 'Artisan'
  )
  p.faith = -98
  q.faith = 98
  p.action = q.action = 'Gathering'
  const before = affinity(p, q.id)
  interact(w, p, q)
  assert.ok(affinity(p, q.id) >= before, 'Cooperation is possible across a divide')
  assert.equal(p.faith, -98)
  p.life!.empathy = q.life!.empathy = 0
  for (let i = 0; i < 10; i++) interact(w, p, q)
  assert.ok(affinity(p, q.id) <= -25)
  assert.ok(p.memories.some((text) => text.includes('beliefs')))
  assert.equal(p.life!.mood, 'Frustrated')
})

test('the contact index wraps longitude, excludes frozen people and ignores distant friends', () => {
  const w = camp()
  const [p, q] = w.people
  p.x = 0.1
  q.x = w.config.size - 0.3
  q.z = p.z
  q.frozen = true
  p.life!.sociability = 1
  w.day = 3 - p.id
  const ids = new Map(w.people.map((r) => [r.id, r]))
  const visit = () => socialCircle(w, w.people, ids)(p)
  visit()
  assert.equal(affinity(p, q.id), 0)
  q.frozen = false
  q.z = p.z + 15
  visit()
  assert.equal(affinity(p, q.id), 0)
  q.z = p.z
  visit()
  assert.notEqual(affinity(p, q.id), 0)
  assert.equal(q.life!.focus, p.id)
})

test('a frozen relative learns of a loss on waking, grieves, then recovers', () => {
  const w = camp()
  const [a, b] = w.people
  a.partner = b.id
  b.partner = a.id
  a.frozen = true
  b.age = 300 * YEAR
  const frozen = structuredClone(a)
  advance(w, 3)
  assert.deepEqual(a, frozen)
  assert.ok(w.dead[b.id])
  a.frozen = false
  advance(w, 1)
  assert.equal(a.partner, undefined)
  assert.ok(a.life!.grief > 0)
  assert.equal(a.life!.mood, 'Grieving')
  assert.ok(a.memories.some((s) => s.includes(b.name)))
  advance(w, 40)
  assert.equal(a.life!.grief, 0)
  assert.notEqual(a.life!.mood, 'Grieving')
  const first = a.memories.at(-1)
  for (let i = 0; i < 18; i++) remember(w, a, 'New memory ' + i)
  assert.equal(a.memories.length, 12)
  assert.equal(a.memories.at(-1), first)
})

test('a learned foraging skill increases real harvest without creating food', () => {
  const control = camp(1)
  control.people[0].life!.skills.Forager = 0
  control.people[0].energy = 90
  const experienced = structuredClone(control)
  experienced.people[0].life!.skills.Forager = 0.95
  for (const w of [control, experienced]) {
    const before = w.tiles.reduce((s, t) => s + t.food, 0)
    peopleDay(w)
    const flow = w.villages[0].flow!
    const after = w.tiles.reduce((s, t) => s + t.food, 0)
    assert.ok(Math.abs(before - after - flow.gathered) < 1e-8)
    assert.ok(Math.abs(flow.opening + flow.gathered - flow.meals - w.villages[0].food) < 1e-8)
  }
  assert.ok(experienced.villages[0].flow!.gathered > control.villages[0].flow!.gathered)
})
