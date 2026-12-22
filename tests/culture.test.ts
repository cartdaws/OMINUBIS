import test from 'node:test'
import assert from 'node:assert/strict'
import { YEAR, planetDefaults, tile } from '../src/model'
import { createWorld } from '../src/sim'
import { cultureDay, culturePowers, reportCulture } from '../src/culture'
import type { Context } from '../src/edict'

function setup(population = 24): Context {
  const w = createWorld({ ...planetDefaults, size: 256, population })
  const village = w.villages[0]
  const person = w.people.find((p) => p.village === village.id && p.age >= 14 * YEAR)!
  return { w, village, person, point: village }
}
function cast(ctx: Context, phrase: string) {
  const p = culturePowers.find((p) => p.phrase === phrase)!
  assert.equal(p.check(ctx), undefined, phrase)
  p.apply(ctx)
}
test('culture commands have distinct, working effects with side-effect free checks', () => {
  const ctx = setup(90)
  const { w, village } = ctx
  village.tech = []
  const seen = new Set()
  for (const p of culturePowers) {
    assert.ok(!seen.has(p.phrase))
    seen.add(p.phrase)
    if (p.phrase === 'Erase all local knowledge') cast(ctx, 'Build an archive')
    if (p.phrase === 'Welcome visiting scholars') w.villages[1].tech.push('Boatbuilding')
    const state = () => JSON.stringify([w.rng, w.people, w.villages, w.events])
    const before = state()
    assert.equal(p.check(ctx), undefined, p.phrase)
    assert.equal(state(), before, p.phrase)
    p.apply(ctx)
    assert.notEqual(state(), before, p.phrase)
    village.frozen = true
    assert.ok(p.check(ctx), p.phrase)
    village.frozen = false
  }
  assert.ok(village.tech.includes('Boatbuilding'))
})
test('education transfers a real skill, preserves stasis, resists HTML and replays exactly', () => {
  const ctx = setup(5)
  const { w, person, village } = ctx
  const [a, b] = w.people.filter((p) => p !== person)
  a.age = b.age = 7 * YEAR
  b.frozen = true
  // Whether a child already knows some farming varies from world to world.
  a.life!.skills = {}
  b.life!.skills = {}
  person!.name = '<script>alert(1)</script>'
  person!.life!.skills.Farmer = 0.85
  cast(ctx, 'Name a teacher')
  w.day = 10
  const clone = structuredClone(w)
  cultureDay(w)
  cultureDay(clone)
  assert.deepEqual(w.villages, clone.villages)
  assert.deepEqual(w.people, clone.people)
  assert.ok(a.life!.skills.Farmer > 0)
  assert.equal(b.life!.skills.Farmer, undefined)
  const report = reportCulture(w, village)
  assert.match(report, /&lt;script&gt;/)
  assert.doesNotMatch(report, /<script>/)
  village.frozen = true
  const before = structuredClone(w.villages)
  cultureDay(w)
  assert.deepEqual(w.villages, before)
})
test('sustained hardship can erase undocumented knowledge and an intact archive permits recovery', () => {
  const ctx = setup(2)
  const { w, village: v } = ctx
  v.food = 0
  for (w.day = 10; w.day <= 60; w.day += 10) cultureDay(w)
  assert.deepEqual(v.tech, [])
  assert.deepEqual(v.culture!.lost, ['Agriculture'])
  cast(ctx, 'Teach agriculture')
  cast(ctx, 'Build an archive')
  for (; w.day <= 120; w.day += 10) cultureDay(w)
  assert.deepEqual(v.tech, ['Agriculture', 'Writing'])
  cast(ctx, 'Erase all local knowledge')
  cast(ctx, 'Restore lost knowledge')
  assert.deepEqual(v.tech, ['Agriculture', 'Writing'])
  assert.deepEqual(v.culture!.lost, [])
  cast(ctx, 'Burn the books')
  cast(ctx, 'Erase all local knowledge')
  assert.ok(culturePowers.find((p) => p.phrase === 'Restore lost knowledge')!.check(ctx))
})
test('a seasonal feast uses real food, prayer changes individual attitudes differently', () => {
  const ctx = setup(5)
  const { w, village: v } = ctx
  const [a, b, frozen] = w.people
  a.trait = 'Devout'
  b.trait = 'Skeptical'
  frozen.frozen = true
  const before = w.people.map((p) => p.faith)
  cast(ctx, 'Call for days of prayer')
  assert.ok(a.faith > before[0] && b.faith < before[1])
  assert.equal(frozen.faith, before[2])
  const balance = () => v.food - w.people.reduce((s, p) => s + p.hunger / 20, 0)
  const start = balance(),
    food = v.food
  cast(ctx, 'Establish a harvest feast')
  assert.ok(v.food < food)
  assert.ok(Math.abs(balance() - start) < 1e-8)
})
test('prosperous schools discover technologies and organic waste fertilizes fields', () => {
  const ctx = setup(24)
  const { w, village: v } = ctx
  cast(ctx, 'Open a school')
  const field = tile(
    w,
    w.buildings.find((b) => b.kind === 'Farm')!
  )!
  field.fertility = 0.2
  const start = v.tech.slice()
  for (w.day = 10; w.day <= YEAR * 3; w.day += 10) {
    v.flow = {
      day: w.day,
      opening: v.food,
      gathered: 0,
      meals: 0,
      harvest: 2,
      spoiled: 2,
      trade: 0,
      waterFactor: 1,
      farms: 1,
    }
    cultureDay(w)
  }
  assert.ok(v.tech.length > start.length)
  assert.ok(v.tech.includes('Composting'))
  assert.ok(field.fertility > 0.2)
})
