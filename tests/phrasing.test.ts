import test from 'node:test'
import assert from 'node:assert/strict'
import { enact, plan, unknown } from '../src/divine'
import { YEAR, defaults, planetDefaults, type Selection } from '../src/model'
import { errand, rephrase, suggest } from '../src/phrasing'
import { lookup, powers } from '../src/powers'
import { advance, createWorld } from '../src/sim'
import { endings, errands, sayings, skies, states, things } from '../src/wording'

const w = createWorld({ ...planetDefaults, size: 256 })
advance(w, 60)
const [town, other] = w.villages
const adult = w.people.find((p) => p.village === town.id && p.age > 20 * YEAR)!
const hears = (s: string, target: Selection = { village: town.id }) => {
  const p = plan(w, s, target)
  return p.op?.kind === 'power' ? p.op.phrase : (p.heard ?? p.error ?? s)
}

test('everyday wording reaches the command it asks for', () => {
  const said: [string, string][] = [
    ['place a town', 'Found a town here'],
    ['can you please make a new town over here', 'Found a town here'],
    ['i want a city', 'Found a city here'],
    ['build a big church', 'Build a temple here'],
    ['let there be mountains', 'Create a mountain here'],
    ['make it snow', 'Set temperature to -5'],
    ['make the world colder', 'Lower temperature by 8'],
    ['give everyone wings', 'Let humanity fly'],
    ['i want them to live underwater', 'Let humanity live from the sea'],
    ['make all of them live forever', 'Make everyone immortal'],
    ['kill everyone', 'End every life in this town'],
    ['make them fight', 'Declare war'],
    ['become a human', 'Walk among them'],
    ['tell everyone to be kind', 'Proclaim: Be kind'],
    ['more people', 'Spawn 10 humans'],
  ]
  for (const [s, expected] of said) assert.equal(hears(s), expected, s)
})

test('spelling slips are read as the nearest known words', () => {
  assert.equal(hears('plase a twon'), 'Found a town here')
  assert.equal(hears('plase anothr vilage'), 'Found a village here')
  assert.equal(hears('bild a vilage'), 'Found a village here')
  assert.equal(hears('send an earthqauke'), 'Shake the earth here')
  assert.match(hears('mak it rian'), /make it rain/)
})

test('every everyday phrase leads to a command that exists', () => {
  const target = { village: town.id, person: adult.id }
  for (const table of [things, endings, states, skies, sayings])
    for (const [pattern, say] of table)
      for (const single of [true, false]) {
        const s = typeof say === 'function' ? say(single) : say
        const p = plan(w, s, target)
        assert.notEqual(p.error, unknown, `${pattern} → ${s}`)
        assert.equal(p.heard, undefined, `${pattern} → ${s} is not exact`)
      }
  assert.ok(errands.length)
})

test('names choose the person or town they belong to', () => {
  const first = adult.name.split(' ')[0]
  const p = plan(w, 'kill ' + adult.name)
  assert.ok(p.op?.kind === 'power' && p.op.phrase === 'Take this life' && p.op.aim.person === adult.id)
  if (w.people.filter((q) => q.name.split(' ')[0] === first).length === 1)
    assert.equal(plan(w, 'please heal ' + first).error, undefined)
  const q = plan(w, 'destroy ' + other.name)
  assert.ok(q.op?.kind === 'power' && q.op.phrase === 'Reduce this place to ruins')
  assert.equal(q.op.aim.village, other.id)
  const r = plan(w, 'put a village near ' + other.name, { village: town.id })
  assert.ok(r.op?.kind === 'power' && r.op.phrase === 'Found a village here')
  assert.equal(r.op.aim.village, other.id)
  assert.match(plan(w, 'tell everyone that ' + other.name + ' is holy').heard!, new RegExp(other.name))
})

test('numbers and durations are kept exactly', () => {
  assert.match(plan(w, 'please add 37 villagers to the town').title, /37/)
  for (const n of [0, -4, 2001]) assert.ok(plan(w, `please make ${n} people`).error, String(n))
  const p = plan(w, 'make it colder for 2 years')
  assert.equal(p.error, undefined)
  assert.match(p.heard!, /240 days/)
  assert.match(plan(w, 'make it 31 degrees').heard!, /31/)
})

test('a wish about one person or town never becomes a wish about the world', () => {
  for (const s of ['make him immortal', 'curse her', 'kill this guy', 'make this person fly']) {
    const p = plan(w, s)
    assert.ok(p.error, s)
  }
  assert.ok(plan(w, 'make everyone in this town immortal').error)
  assert.equal(hears('curse ' + town.name), 'Send a plague')
})

test('opposites, refusals and double wishes are not guessed', () => {
  for (const s of [
    'do not kill anyone',
    "don't start a war",
    'make it rain and kill everyone',
    'everyone except the king dies',
    'prevent an earthquake',
    'stop the election',
    'colorless green ideas',
    'let there be light',
    'make a robot',
  ]) {
    const p = plan(w, s, { village: town.id })
    assert.ok(p.error, s + ' → ' + p.heard)
  }
  for (const s of [
    'kill everyone in Atlantis',
    'feed Atlantis',
    'build a house in Narnia',
    'kill the king',
  ])
    assert.ok(plan(w, s, { person: adult.id }).error, s)
  assert.match(plan(w, 'end the war', { village: town.id }).error!, /no active war/)
  for (const s of ['stop the rain for 0 days', 'please make it colder for zero years'])
    assert.ok(plan(w, s).error, s)
})

test('suggestions are commands that exist and planning never changes the world', () => {
  const before = structuredClone(w)
  for (const s of ['tow', 'make a chu', 'earthq', 'relig', 'zzzz', 'kill him', 'bridge']) {
    for (const x of suggest(w, s, {}))
      assert.notEqual(plan(w, x, { person: adult.id }).error, unknown, x)
    plan(w, s)
  }
  assert.ok(suggest(w, 'tow', {}).includes('Found a town here'))
  assert.ok(suggest(w, 'relig', {}).some((s) => /religion|faith/i.test(s)))
  assert.deepEqual(suggest(w, '', {}), [])
  assert.deepEqual(w, before)
  for (const p of powers()) assert.equal(lookup(p.phrase), p)
})

test('requests about time and menus are recognized, and nothing else is', () => {
  assert.equal(errand('skip 10 years'), 'skip:1200')
  assert.equal(errand('fast forward a decade'), 'skip:1200')
  assert.equal(errand('go forward 3 days please'), 'skip:3')
  assert.equal(errand('pause'), 'speed:0')
  assert.equal(errand('what can i do?'), 'powers')
  assert.equal(errand('make aliens'), 'species')
  for (const s of ['skip 5000 years', 'skip 0 days', 'place a town', 'stop the rain', 'make it rain'])
    assert.equal(errand(s), undefined, s)
  for (const p of powers()) assert.equal(errand(p.phrase), undefined, p.phrase)
})

test('an unsuitable spot moves to the nearest one, unless exact coordinates were given', () => {
  const p = plan(w, 'make a lake', { village: town.id })
  assert.ok(p.op?.kind === 'power', p.error)
  assert.equal(lookup(p.op.phrase)!.scope, 'land')
  const sea = w.tiles.find((t) => t.h < 0)!
  assert.ok(plan(w, `Strike lightning at ${sea.x}, ${sea.z}`).error)
})

test('commands understood loosely commit like exact ones, on flat and round worlds', () => {
  const a = structuredClone(w)
  const b = structuredClone(w)
  enact(a, plan(a, 'plase a town', { village: town.id }))
  enact(b, plan(b, 'Found a town here', { village: town.id }))
  assert.deepEqual(a, b)
  assert.equal(a.villages.length, w.villages.length + 1)
  const flat = createWorld(defaults)
  assert.equal(plan(flat, 'let it rain please').error, undefined)
  assert.match(plan(flat, 'place a town').error!, /planetary/)
  assert.deepEqual(rephrase(flat, 'tell everyone <b>hi</b>', {}), ['Proclaim: <b>hi</b>'])
})
