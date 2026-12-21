import assert from 'node:assert/strict'
import test from 'node:test'
import type { Context } from '../src/edict'
import { fatePowers } from '../src/fatePowers'
import { affinity } from '../src/life'
import { defaults, planetDefaults, YEAR } from '../src/model'
import { createWorld, advance } from '../src/sim'

function camp() {
  const w = createWorld({ ...planetDefaults, population: 2, size: 256, start: 'wild' })
  const [p, q] = w.people
  const ctx = { w, person: p, point: p, village: w.villages[0] }
  return { ctx, w, p, q }
}
function power(phrase: string) {
  const found = fatePowers.find((x) => x.phrase === phrase)
  assert.ok(found, phrase)
  return found
}
function cast(ctx: Context, phrase: string) {
  const spell = power(phrase)
  const prior = structuredClone(ctx.w.people)
  const rng = ctx.w.rng
  assert.equal(spell.check(ctx), undefined, phrase)
  assert.deepEqual(ctx.w.people, prior)
  assert.equal(ctx.w.rng, rng)
  spell.apply(ctx)
  assert.ok(ctx.person!.memories[0].endsWith(ctx.person!.thought))
  assert.equal(ctx.w.rng, rng)
}

test('all personal interventions guard against stasis, dead targets and missing selections', () => {
  const { ctx, w, p } = camp()
  assert.ok(fatePowers.length >= 22)
  const commands = fatePowers
    .flatMap((x) => [x.phrase, ...(x.aliases ?? [])])
    .map((s) => s.toLowerCase())
  assert.equal(new Set(commands).size, commands.length)
  for (const spell of fatePowers) {
    assert.equal(spell.scope, 'person')
    assert.match(spell.check({ ...ctx, person: undefined })!, /living/)
    assert.match(spell.check({ ...ctx, person: structuredClone(p) })!, /living/)
    p.frozen = true
    assert.match(spell.check(ctx)!, /time/)
    p.frozen = false
    ctx.village.frozen = true
    assert.throws(() => spell.apply(ctx), /time/)
    ctx.village.frozen = false
  }
  const legacy = createWorld({ ...defaults, population: 2 })
  const old = {
    w: legacy,
    person: legacy.people[0],
    point: legacy.people[0],
    village: legacy.villages[0],
  }
  assert.match(power('Forge a friendship').check(old)!, /planet/)
  cast(old, 'Induce hunger')
  assert.equal(old.person.hunger, 85)
  assert.equal(w.people.length, 2)
})

test('a second chance at youth preserves ancestry, relationships and the gestation clock', () => {
  const { ctx, w, p, q } = camp()
  p.age = 12 * YEAR
  assert.ok(power('Restore youth').check(ctx))
  p.age = 44 * YEAR
  p.pregnant = w.day + 71
  p.coParent = { id: q.id, genes: { ...q.genes } }
  p.partner = q.id
  q.partner = p.id
  const before = structuredClone(p)
  cast(ctx, 'Restore youth')
  assert.equal(p.age, 25 * YEAR)
  assert.equal(p.pregnant, before.pregnant)
  assert.equal(p.partner, before.partner)
  assert.deepEqual(p.coParent, before.coParent)
  assert.ok(power('Restore youth').check(ctx))
  assert.ok(power('Start a feud').check(ctx))
  cast(ctx, 'Strengthen family ties')
  assert.equal(affinity(p, q.id), 90)
  assert.equal(affinity(q, p.id), 90)
  p.life!.skills = { Farmer: 0.9 }
  q.life!.skills = { Builder: 0.5 }
  cast(ctx, 'Exchange talents with partner')
  assert.deepEqual(p.life!.skills, { Builder: 0.5 })
  assert.deepEqual(q.life!.skills, { Farmer: 0.9 })
})

test('sleep consumes a work tick, and shared health and satiety are conserved', () => {
  const { ctx, w, p, q } = camp()
  w.noSleep = true
  assert.ok(power('Give sweet dreams').check(ctx))
  w.noSleep = false
  cast(ctx, 'Give sweet dreams')
  advance(w, 1)
  assert.equal(p.action, 'Sleeping')
  assert.equal(p.energy, 80)
  cast(ctx, 'Restore energy')
  assert.equal(p.energy, 100)
  assert.ok(power('Restore energy').check(ctx))
  cast({ ...ctx, person: q }, 'Induce hunger')
  const hunger = p.hunger + q.hunger
  q.health = 30
  const health = p.health + q.health
  q.frozen = true
  assert.ok(power('Share their strength').check(ctx))
  assert.ok(power('Share their meal').check(ctx))
  q.frozen = false
  cast(ctx, 'Share their strength')
  cast(ctx, 'Share their meal')
  assert.equal(q.health, health / 2)
  assert.equal(p.health, q.health)
  assert.equal(q.hunger, hunger / 2)
  assert.equal(q.hunger, p.hunger)
})

test('friendship, belief, rivalry and reconciliation update both residents and survive replay', () => {
  const { ctx, w, p, q } = camp()
  cast(ctx, 'Forge a friendship')
  assert.ok(affinity(p, q.id) >= 25 && affinity(q, p.id) >= 25)
  cast(ctx, 'Plant doubt')
  cast({ ...ctx, person: q }, 'Kindle devotion')
  assert.equal(p.faith, -100)
  assert.equal(q.faith, 100)
  cast(ctx, 'Spread their faith')
  assert.equal(q.faith, 0)
  cast(ctx, 'Start a feud')
  assert.ok(affinity(p, q.id) <= -25 && affinity(q, p.id) <= -25)
  cast(ctx, 'Mend rivalries')
  assert.ok(affinity(p, q.id) >= 0 && affinity(q, p.id) >= 0)
  assert.ok(power('Mend rivalries').check(ctx))
  const copy = JSON.parse(JSON.stringify(w))
  advance(w, 15)
  advance(copy, 15)
  assert.deepEqual(w.people, copy.people)
})

test('trait, grief, profession and training interventions change actual life state', () => {
  const { ctx, p, q } = camp()
  p.trait = 'Devout'
  p.life!.grief = 15
  cast(ctx, 'Ease grief')
  assert.equal(p.life!.grief, 0)
  cast(ctx, 'Inspire courage')
  assert.equal(p.life!.sociability, 1)
  cast(ctx, 'Awaken compassion')
  assert.equal(p.life!.empathy, 1)
  cast(ctx, 'Spark curiosity')
  assert.equal(p.life!.curiosity, 1)
  cast(ctx, 'Inspire diligence')
  assert.equal(p.trait, 'Industrious')
  p.prophet = true
  p.job = 'Prophet'
  cast(ctx, 'Dismiss this prophet')
  assert.ok(!p.prophet)
  assert.equal(p.job, 'Forager')
  p.life!.preference = 'Healer'
  q.life!.skills = { Healer: 0.88 }
  cast(ctx, 'Learn from a master')
  assert.equal(p.life!.skills.Healer, 0.88)
  cast(ctx, 'Master their craft')
  assert.equal(p.life!.skills.Forager, 1)
  cast(ctx, 'Reveal their calling')
  assert.equal(p.life!.preference, 'Forager')
  cast(ctx, 'Erase learned skills')
  assert.deepEqual(p.life!.skills, {})
  assert.ok(power('Erase learned skills').check(ctx))
  assert.ok(p.memories.length <= 12)
})

test('a child can inherit a practiced craft and parental genetics without aliasing', () => {
  const { ctx, w, p } = camp()
  advance(w, 2 * YEAR)
  const child = w.people.find((q) => q.parents.includes(p.id))!
  assert.ok(child)
  p.life!.skills = { Woodcutter: 1 }
  cast(ctx, 'Pass on their craft')
  assert.equal(child.life!.skills.Woodcutter, 1)
  cast({ ...ctx, person: child }, 'Restore ancestral traits')
  assert.deepEqual(child.genes, p.genes)
  assert.notEqual(child.genes, p.genes)
  assert.ok(p.life!.children.includes(child.id))
})
