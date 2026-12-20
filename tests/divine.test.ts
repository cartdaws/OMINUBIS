import test from 'node:test'
import assert from 'node:assert/strict'
import { defaults, tile, YEAR, type Selection, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { plan, enact, forecast, progression, examples } from '../src/divine'

function cast(w: World, input: string, target: Selection = {}) {
  const p = plan(w, input, target)
  assert.equal(p.error, undefined, input + ' — ' + p.error)
  enact(w, p)
}

test('preview and cancellation are side effect free, both branches match real ticks', () => {
  const w = createWorld(defaults)
  const before = structuredClone(w)
  const p = plan(w, 'Please stop rainfall for one year.')
  const { days, baseline, changed } = forecast(w, p)
  assert.deepEqual(w, before)
  advance(before, days)
  assert.deepEqual(baseline, before)
  enact(w, p)
  advance(w, days)
  assert.deepEqual(w, changed)
  assert.notDeepEqual(baseline, changed)
  assert.throws(() => enact(w, p), /changed/)
  assert.equal(w.rain, 0)
  advance(w, YEAR - days - 1)
  assert.equal(w.rain, 0)
  advance(w, 1)
  assert.equal(w.rain, 1)
  assert.deepEqual(w.rules, [])
})

test('overlapping climate laws replace previous timers and restore the original baseline', () => {
  const w = createWorld(defaults)
  cast(w, 'Double atmospheric oxygen for five days')
  assert.equal(w.oxygen, 42)
  cast(w, 'Set oxygen to 30% for 2 days')
  cast(w, 'Set temperature to -5°C for 3 days')
  cast(w, 'Make it rain')
  assert.equal(w.raining, true)
  assert.equal(w.rain, 2)
  assert.equal(w.rules.length, 2)
  advance(w, 2)
  assert.equal(w.oxygen, 21)
  assert.equal(w.temperature, -5)
  advance(w, 1)
  assert.equal(w.temperature, defaults.temperature)
  cast(w, 'Stop rainfall')
  assert.equal(w.raining, false)
  advance(w, 2)
  assert.equal(w.oxygen, 21)
})

test('malformed, ambiguous and unsupported operations cannot silently mutate a world', () => {
  const w = createWorld(defaults)
  const before = structuredClone(w)
  for (const s of [
    '',
    'spawn -3 people',
    'create 2001 humans',
    'grant 0 wood',
    'set oxygen to 150%',
    'stop rainfall for 0 days',
    'remove disease for three years',
    'freeze this person',
    'bless this person',
    'freeze the whole world',
    'let everyone live forever and die',
    'make this individual capable of surviving underwater',
    'make everyone forget money',
    'create a new species',
    'set temperature to 1000',
    'set strength to NaN',
    'set fertility to -1',
    'give 12 food to Atlantis',
    'create a mountain at 70,22',
    'raise alert(1)',
    'x'.repeat(241),
  ]) {
    const p = plan(w, s)
    assert.ok(p.error, s)
    assert.throws(() => enact(w, p))
  }
  assert.deepEqual(w, before)
  const stale = plan(w, 'make it rain')
  cast(w, 'establish an afterlife')
  assert.throws(() => enact(w, stale), /changed/)
})

test('genetic edits, blessings, global laws, and stasis have distinct scopes', () => {
  const w = createWorld({ ...defaults, population: 2, start: 'wild' })
  const [a, b] = w.people
  const t = { person: a.id }
  cast(w, 'Set lifespan to 120 years for this person', t)
  cast(w, 'Set strength to 150%')
  cast(w, 'Make this person immortal', t)
  assert.equal(a.genes.lifespan, 120)
  assert.notEqual(b.genes.lifespan, 120)
  assert.equal(b.genes.strength, 1.5)
  assert.ok(a.immortal && !b.immortal && !w.immortal)
  cast(w, 'Make every human immortal')
  assert.ok(w.immortal)
  cast(w, 'Make everyone mortal')
  assert.ok(!w.immortal && !a.immortal)
  cast(w, 'Remove the need for sleep')
  cast(w, 'Eliminate disease')
  assert.ok(w.noSleep && !w.disease)
  cast(w, 'Smite everyone')
  cast(w, 'Bless ' + a.name)
  assert.equal(a.health, 100)
  assert.equal(b.health, 60)
  const ages = [a.age, b.age]
  cast(w, 'Freeze time for this person', t)
  advance(w, 4)
  assert.equal(a.age, ages[0])
  assert.equal(b.age, ages[1] + 4)
  cast(w, 'Freeze time in ' + w.villages[0].name)
  advance(w, 3)
  assert.equal(b.age, ages[1] + 4)
  cast(w, 'Resume time in this city')
  cast(w, 'Thaw this individual', t)
  advance(w, 1)
  assert.equal(a.age, ages[0] + 1)
})

test('selected residents remember direct words and may become prophets', () => {
  const w = createWorld(defaults),
    a = w.people[0],
    b = w.people[1]
  const rng = w.rng
  cast(w, 'Tell ' + a.name + ': Share the grain')
  assert.match(a.memories[0], /Share the grain/)
  assert.doesNotMatch(b.memories[0], /Share the grain/)
  assert.equal(w.rng, rng)
  cast(w, 'Make this person a prophet', { person: a.id })
  assert.equal(a.prophet, true)
  cast(w, 'Reveal myself to humanity')
  assert.match(b.memories[0], /Reveal the divine/)
  advance(w, 1)
  assert.equal(a.job, 'Prophet')
})

test('divine creators affect real stores, structures and topography', () => {
  const w = createWorld({ ...defaults, start: 'wild', population: 0 })
  cast(w, 'Spawn two humans')
  assert.equal(w.people.length, 2)
  const p = w.villages[0]
  const food = p.food
  cast(w, 'Give 100 food to ' + p.name)
  assert.equal(p.food, food + 100)
  cast(w, 'Build a house here', { point: p })
  assert.ok(w.buildings.some((b) => b.kind === 'House' && b.progress === 1))
  const site = w.tiles.find((t) => t.h === 3 && t.trees === 0 && Math.hypot(t.x - p.x, t.z - p.z) > 8)!
  cast(w, 'Plant a forest here', { point: site })
  assert.equal(site.trees, 3)
  cast(w, `Create a mountain at ${site.x}, ${site.z}`)
  assert.ok(tile(w, site)!.h > 3)
  assert.equal(site.trees, 0)
  assert.equal(site.food, 0)
})

test('progression depends on real births, free worlds have all powers', () => {
  const w = createWorld({ ...defaults, mode: 'progression', start: 'wild', population: 0 })
  assert.equal(progression(w).level, 1)
  assert.ok(plan(w, 'Double oxygen').error)
  cast(w, 'Spawn two humans')
  advance(w, 3 * YEAR)
  assert.ok(w.births > 0)
  assert.equal(progression(w).level, 2)
  cast(w, 'Double oxygen')
  assert.ok(plan(w, 'Make everyone immortal').error)
  assert.equal(progression(createWorld(defaults)).level, 3)
})

test('afterlife preserves actual deceased people while future deaths can be made permanent', () => {
  const w = createWorld({ ...defaults, population: 2 })
  const [a, b] = w.people
  cast(w, 'Establish an afterlife')
  cast(w, 'Freeze this person', { person: b.id })
  cast(w, 'Set oxygen to 1%')
  advance(w, 10)
  assert.equal(w.souls.length, 1)
  assert.equal(w.souls[0].id, a.id)
  cast(w, 'Abolish the afterlife')
  cast(w, 'Thaw this person', { person: b.id })
  advance(w, 10)
  assert.equal(w.people.length, 0)
  assert.equal(w.souls.length, 1)
})

test('every advertised example compiles on the starting island and commits to a separate copy', () => {
  const w = createWorld(defaults)
  const before = structuredClone(w)
  for (const input of examples) {
    const target = input.includes('this person') ? { person: w.people[0].id } : {}
    const proposed = plan(w, input, target)
    assert.equal(proposed.error, undefined, input)
    const branch = structuredClone(w)
    enact(branch, structuredClone(proposed))
    assert.equal(branch.events[0].kind, 'divine', input)
    assert.ok(proposed.risks && proposed.systems.length, input)
  }
  assert.deepEqual(w, before)
})
