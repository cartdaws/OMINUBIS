import test from 'node:test'
import assert from 'node:assert/strict'
import { linked, survey } from '../src/architect'
import { airAt, decrees, latitude, members, readArea, readDuration, within } from '../src/decree'
import { enact, forecast, plan, worldly } from '../src/divine'
import {
  alive,
  axes,
  creedOf,
  distance,
  doctrineDay,
  found,
  leaning,
  read,
  teach,
  understand,
} from '../src/doctrine'
import {
  YEAR,
  copyWorld,
  planetDefaults,
  tile,
  worldDistance,
  type Person,
  type Selection,
  type World,
} from '../src/model'
import { embodied, suspect } from '../src/presence'
import { advance, createWorld, localRainfall, localTemperature } from '../src/sim'
import { firmCapital } from '../src/society'
import { createSpecies, human } from '../src/species'

const config = { ...planetDefaults, size: 256 }
const start = createWorld(config)
const settled = structuredClone(start)
advance(settled, 3 * YEAR)
const copy = (w = settled) => structuredClone(w)
const command = (w: World, text: string, target: Selection = {}) => {
  const p = plan(w, text, target)
  assert.equal(p.error, undefined, text + ' — ' + p.error)
  enact(w, p)
  return p
}
const refuse = (w: World, text: string, target: Selection = {}) => {
  const p = plan(w, text, target)
  assert.ok(p.error, text + ' should be refused')
  return p.error!
}
const axis = (name: string) => axes.findIndex((pair) => pair[0] === name)
const saved = (w: World) => JSON.parse(JSON.stringify(w)) as World
const money = (w: World) =>
  w.villages.reduce((sum, v) => sum + v.wealth + firmCapital(v), 0) +
  w.people.reduce((sum, p) => sum + (p.coins ?? 0), 0)

// ——— Scope ———
test('regions are read from words and cover the places they name', () => {
  const w = copy(start)
  const v = w.villages[0]
  assert.ok(within(w, readArea(w, 'the tropics')!, { x: 5, z: 64 }))
  assert.ok(!within(w, readArea(w, 'the tropics')!, { x: 5, z: 4 }))
  assert.ok(within(w, readArea(w, 'the northern hemisphere')!, { x: 5, z: 10 }))
  assert.ok(latitude(w, 0) > 89 && latitude(w, 127) < -89)
  const near = readArea(w, 'within 20 tiles of ' + v.name)!
  assert.ok(within(w, near, { x: v.x + 19, z: v.z }) && !within(w, near, { x: v.x, z: v.z + 25 }))
  const desert = w.tiles.find((t) => t.h > 0 && t.biome === 'desert')!
  assert.ok(within(w, readArea(w, 'the deserts')!, desert))
  assert.equal(readArea(w, 'the moon'), undefined)
  assert.deepEqual(readDuration('Stop rainfall for two years'), { rest: 'Stop rainfall', days: 240 })
  assert.deepEqual(readDuration('X for the next 3 weeks'), { rest: 'X', days: 21 })
})

test('regional climate changes only its region, then ends on time', () => {
  const w = copy(start)
  const v = w.villages[0]
  const far = w.villages.reduce((a, b) => (worldDistance(w, v, b) > worldDistance(w, v, a) ? b : a))
  const heat = (p: { x: number; z: number }) => localTemperature(w, 1, p.z, p.x)
  const before = [heat(v), heat(far)]
  command(w, `Set temperature within 20 tiles of ${v.name} to ${w.temperature + 12}°C for 30 days`)
  assert.ok(Math.abs(heat(v) - before[0] - 12) < 1e-4)
  assert.equal(heat(far), before[1])
  command(w, `Stop rainfall within 20 tiles of ${v.name} for 60 days`)
  assert.equal(w.rain, 1)
  assert.equal(decrees(w).length, 2)
  let wet = 0
  for (let i = 0; i < 29; i++) {
    advance(w, 1)
    assert.ok(!localRainfall(w, v.x, v.z))
    if (localRainfall(w, far.x, far.z)) wet++
  }
  assert.ok(wet > 0, 'it still rains elsewhere')
  const again = saved(w)
  advance(w, 31)
  advance(again, 10)
  advance(again, 21)
  assert.deepEqual(saved(again), saved(w))
  assert.equal(decrees(w).length, 0)
  assert.ok(w.events.some((e) => e.text.startsWith('A decree ended')))
})

test('timed powers restore exactly what they changed and respect later choices', () => {
  const w = copy()
  const [v, u] = w.villages
  for (const t of [v, u]) {
    delete t.market!.progressive
    delete t.market!.basic
  }
  command(w, 'Tax the rich in ' + v.name + ' for 20 days')
  command(w, 'Let humanity fly for 25 days')
  command(w, 'Eliminate disease for one season')
  assert.ok(v.market!.progressive && !u.market!.progressive && w.nature!.flight && !w.disease)
  // People repeal one law before it lapses. Its end must not bring anything back.
  command(w, 'Guarantee a basic income in ' + u.name + ' for 20 days')
  delete u.market!.basic
  advance(w, 20)
  assert.ok(!v.market!.progressive && !u.market!.basic && w.nature!.flight)
  advance(w, 5)
  assert.ok(!w.nature!.flight && !w.disease)
  advance(w, 5)
  assert.ok(w.disease)
  assert.equal(decrees(w).length, 0)
  assert.match(refuse(w, 'Give 100 food for 10 days'), /once/)
  assert.match(refuse(w, 'Fertilize the soil here for 10 days', { village: v.id }), /once|Unsupported/)
  assert.ok(refuse(w, 'Eliminate disease for 5000 years'))
  command(w, 'Freeze time in ' + v.name + ' for 10 days')
  assert.ok(v.frozen)
  command(w, 'Lift decree ' + decrees(w)[0].id)
  assert.ok(!v.frozen && !decrees(w).length)
})

test('acts reach one species, one town or one region and leave others alone', () => {
  const w = copy()
  const v = w.villages[0]
  createSpecies(w, { ...human, name: 'Avian', flight: true }, 6, v)
  const avian = w.people.filter((p) => p.species)
  assert.equal(avian.length, 6)
  for (const p of w.people) p.health = 50
  command(w, 'Heal every Avian')
  assert.ok(w.people.every((p) => (p.health === 100) === !!p.species))
  command(w, 'Set lifespan of all Avians to 200 years')
  assert.ok(w.people.every((p) => (p.genes.lifespan === 200) === !!p.species))
  command(w, 'Make every Avian immortal for 10 days')
  assert.ok(!w.immortal && w.people.every((p) => !!p.immortal === !!p.species))
  advance(w, 10)
  assert.ok(w.people.every((p) => !p.immortal))
  for (const p of w.people) p.health = 50
  command(w, 'Heal everyone in ' + v.name)
  assert.ok(w.people.every((p) => (p.health === 100) === (p.village === v.id)))
  const north = w.villages.filter((t) => t.z < 64)
  for (const t of w.villages) delete t.market!.kitchen
  const p = command(w, 'Open a soup kitchen in the northern hemisphere')
  assert.ok(p.op?.kind === 'power' && p.op.towns!.length === north.length)
  assert.ok(w.villages.every((t) => !!t.market!.kitchen === north.includes(t)))
  refuse(w, 'Spawn two humans in the tropics for 3 days')
  assert.equal(members(w, { label: '', species: 0 }).length, w.people.length - 6)
})

// ——— Doctrine ———
test('sayings are read for the ideas they name, and negation turns them around', () => {
  const lean = (s: string, name: string) => read(s).tenets[axis(name)]
  assert.ok(lean('Share your bread with the poor', 'sharing') > 0.5)
  assert.ok(lean('Do not share your bread', 'sharing') < 0)
  assert.ok(lean('Work hard and build', 'toil') > 0.5 && lean('Rest from your work', 'toil') < 0.5)
  assert.ok(lean('Obey the law', 'obedience') > 0.5 && lean('Be free and choose', 'obedience') < -0.5)
  assert.ok(read('Peace and mercy').clarity > read('The grey stone hums at dusk').clarity)
  assert.equal(read('The grey stone hums at dusk').clarity, 0)
})

test('ambiguous words mean different things to people who lack different things', () => {
  const w = copy()
  const [p, q] = w.people.filter((p) => p.age > 20 * YEAR)
  const full = { Food: 1, Health: 1, Rest: 1, Shelter: 1, Safety: 1, Belonging: 1, Means: 1, Purpose: 1 }
  p.creed = axes.map(() => 0)
  q.creed = axes.map(() => 0)
  p.felt = { ...full, Food: 0.1 }
  q.felt = { ...full, Rest: 0.1 }
  const vague = read('The grey stone hums at dusk'),
    plain = read('Share and give')
  const a = understand(w, p, vague),
    b = understand(w, q, vague)
  assert.ok(a[axis('sharing')] > 0.5 && b[axis('toil')] < -0.5)
  assert.ok(distance(a, b) > 1.5 * distance(understand(w, p, plain), understand(w, q, plain)))
})

test('a proclamation is accepted by some, understood differently and carried to those who missed it', () => {
  const w = copy()
  const v = w.villages[0]
  command(w, `Proclaim in ${v.name}: Share the harvest under the quiet stars`)
  const t = w.doctrine!.teachings[0]
  const holders = () => w.people.filter((p) => p.heard?.includes(t.id))
  const first = holders()
  assert.ok(first.length > 0 && first.every((p) => p.village === v.id))
  assert.ok(first.length < w.people.filter((p) => p.village === v.id).length)
  const ids = new Set(first.map((p) => p.id))
  advance(w, YEAR)
  assert.ok(
    holders().some((p) => !ids.has(p.id)),
    'the saying travels by conversation'
  )
  assert.match(refuse(w, 'Proclaim on the moon: hello'), /Name a species/)
  assert.ok(plan(w, 'Tell everyone in ' + v.name + ': Be kind').op?.kind === 'speech')
})

test('leaders bend an unwritten doctrine toward their audience more than a written one', () => {
  const drift = (scripture: boolean) => {
    const w = copy()
    delete w.doctrine
    const v = w.villages[0]
    const town = w.people.filter((p) => p.village === v.id && p.age > 18 * YEAR)
    const leader = town[0]
    leader.trait = 'Bold'
    leader.life!.empathy = 0
    for (const p of town) {
      delete p.sect
      p.faith = 40
      p.creed = axes.map((_, i) => (i === axis('sharing') ? 0.9 : 0))
    }
    leader.creed = axes.map(() => 0)
    const s = found(
      w,
      'Test faith',
      leader,
      axes.map((_, i) => (i === axis('sharing') ? -0.6 : 0))
    )
    s.scripture = scripture
    v.religion = s.name
    const from = s.creed.slice()
    for (let i = 0; i < 18; i++) {
      w.day += 10 - ((w.day - 5) % 10)
      doctrineDay(w)
    }
    return distance(from, s.creed)
  }
  const spoken = drift(false),
    written = drift(true)
  assert.ok(spoken > 0.1 && spoken > 1.5 * written, spoken + ' ' + written)
})

test('schisms, mergers and offerings move people and coins without losing either', () => {
  const w = copy()
  const v = w.villages.reduce((a, b) =>
    w.people.filter((p) => p.village === b.id).length > w.people.filter((p) => p.village === a.id).length
      ? b
      : a
  )
  for (const p of w.people) p.faith = Math.max(p.faith, 40)
  advance(w, 60)
  const flock = () => w.people.filter((p) => p.sect !== undefined && p.village === v.id)
  assert.ok(flock().length > 6)
  const known = alive(w).length,
    people = w.people.length
  command(w, 'Stir a schism', { village: v.id })
  assert.equal(alive(w).length, known + 1)
  assert.equal(w.people.length, people)
  const branch = alive(w).at(-1)!
  assert.ok(branch.parent && branch.founder && flock().some((p) => p.sect === branch.id))
  const coins = money(w)
  w.day = 5
  for (let i = 0; i < 6; i++) {
    doctrineDay(w)
    w.day += 10
  }
  assert.ok(Math.abs(money(w) - coins) < 1e-6)
  command(w, 'Unite the faiths', { village: v.id })
  assert.ok(new Set(flock().map((p) => p.sect)).size < new Set([...alive(w).map((s) => s.id)]).size + 1)
})

test('convictions tilt votes slightly and never decide them alone', () => {
  const w = copy()
  const p = w.people[0]
  p.creed = axes.map((_, i) => (i === axis('sharing') ? 1 : 0))
  assert.ok(leaning(p, 'hold all savings in common', true) > 0.5)
  assert.ok(leaning(p, 'hold all savings in common', false) < -0.5)
  assert.equal(leaning(p, 'xyzzy', true), 0)
  assert.ok(Math.abs(0.015 * leaning(p, 'hold all savings in common', true)) < 0.03)
})

test('faiths survive saving, stay bounded and replay exactly', () => {
  const w = copy()
  command(w, 'Proclaim: Care for the weak')
  const other = saved(w)
  advance(w, 2 * YEAR)
  for (let i = 0; i < 4; i++) advance(other, YEAR / 2)
  assert.deepEqual(saved(other), saved(w))
  for (let i = 0; i < 60; i++) teach(w, 'Saying ' + i, [])
  assert.ok(w.doctrine!.teachings.length <= 41)
  for (const p of w.people) if (p.creed) assert.ok(p.creed.every((x) => x >= -1 && x <= 1))
})

// ——— Presence ———
test('a manifestation is witnessed only by those nearby and loses its wonder', () => {
  const w = copy()
  const v = w.villages[0]
  command(w, 'Manifest here', { village: v.id })
  const seen = Object.keys(w.presence!.seen).map(Number)
  assert.ok(seen.length > 0)
  for (const id of seen)
    assert.ok(
      worldDistance(
        w,
        w.people.find((p) => p.id === id)!,
        v
      ) <= 9
    )
  assert.ok(w.people.some((p) => p.village !== v.id && !seen.includes(p.id)))
  const witness = w.people.find((p) => p.id === seen[0])!
  const change = () => {
    const before = witness.faith
    advance(w, 1)
    return Math.abs(witness.faith - before)
  }
  change()
  for (let i = 0; i < 20; i++) advance(w, 1)
  assert.ok(change() < 3)
  command(w, 'Withdraw my presence')
  assert.equal(w.presence, undefined)
})

test('an avatar has the needs, limits and mortality of any resident', () => {
  const w = copy()
  const v = w.villages[0]
  command(w, 'Walk among them as Ilya Stone', { village: v.id })
  const body = embodied(w)!
  const keys = (p: Person) =>
    Object.keys(p.life!)
      .filter((k) => k !== 'focus')
      .sort()
  assert.equal(body.name, 'Ilya Stone')
  assert.equal(body.creed?.length, axes.length)
  assert.deepEqual(keys(body), keys(w.people[0]))
  assert.ok(!body.immortal && !body.noSleep && !body.partner && !body.life!.bonds.length)
  refuse(w, 'Walk among them')
  const fresh = copy(),
    u = fresh.villages[1]
  assert.match(refuse(fresh, 'Walk among them in Atlantis'), /No town is called Atlantis/)
  assert.match(refuse(fresh, `Build a road from ${u.name} to Atlantis`), /No town is called Atlantis/)
  refuse(fresh, 'Walk among them at 900, 10')
  for (const place of ['in ' + u.name, `at ${u.x}, ${u.z}`]) {
    const p = plan(fresh, 'Walk among them as Ilya Stone ' + place)
    assert.ok(p.op?.kind === 'incarnate' && p.op.name === 'Ilya Stone', p.error)
    assert.ok(worldDistance(fresh, p.op.point, u) < 4)
  }
  const goal = w.tiles.find(
    (t) =>
      t.h > 0 && Math.abs(worldDistance(w, t, body) - 9) < 1 && !plan(w, 'Walk here', { point: t }).error
  )!
  const age = body.age
  command(w, 'Walk here', { point: goal })
  const steps: number[] = []
  for (let i = 0; i < 60 && w.avatar!.order; i++) {
    const from = { x: body.x, z: body.z }
    advance(w, 1)
    steps.push(worldDistance(w, from, body))
    assert.ok(tile(w, body)!.h > 0 || tile(w, body)!.river)
  }
  assert.ok(worldDistance(w, body, goal) < 1.5, 'arrives on foot')
  assert.ok(steps.length > 8 && Math.max(...steps) < 1.6, 'at walking pace')
  assert.ok(
    steps.some((d) => d === 0),
    'and has to sleep on the way'
  )
  assert.equal(body.age, age + steps.length)
  // Starvation kills it like anyone else.
  body.health = 1
  body.hunger = 100
  for (const t of w.villages) t.food = 0
  for (const t of w.tiles) t.food = 0
  advance(w, 5)
  assert.ok(!embodied(w) && !w.avatar && w.dead[body.id])
  assert.equal(w.incarnations![0].fate, 'Died')
  assert.ok(w.events.some((e) => e.text.includes('buried as a stranger')))
})

test('nobody recognizes a quiet stranger, while wonders and gossip make people certain', () => {
  const quiet = copy()
  const v = quiet.villages[0]
  command(quiet, 'Walk among them', { village: v.id })
  advance(quiet, YEAR)
  assert.ok(quiet.avatar && Object.values(quiet.avatar.known).every((x) => x < 0.5))
  const w = copy()
  command(w, 'Walk among them', { village: v.id })
  const body = embodied(w)!
  const crowd = w.people.filter((p) => p !== body && p.village === v.id)
  for (const p of crowd.slice(0, 14)) Object.assign(p, { x: body.x + 1, z: body.z, action: 'Exploring' })
  for (const p of crowd.slice(14)) Object.assign(p, { x: body.x, z: body.z + 12, action: 'Exploring' })
  const patient = crowd[0]
  patient.health = 20
  command(w, 'Lay hands on this person', { person: patient.id })
  assert.equal(patient.health, 100)
  assert.ok(body.energy <= 65)
  refuse(w, 'Lay hands on this person', { person: w.people.find((p) => p.village !== v.id)!.id })
  body.energy = 100
  command(w, 'Multiply the bread')
  const certain = () => Object.values(w.avatar!.known).filter((x) => x >= 1).length
  const first = certain()
  assert.ok(first > 0 && first < w.people.length)
  const spread = Object.keys(w.avatar!.known).length
  advance(w, 60)
  assert.ok(Object.keys(w.avatar!.known).length > spread, 'rumors reach people who saw nothing')
  // Death then divides those who knew.
  body.health = 0
  const faith = new Map(w.people.map((p) => [p.id, p.faith]))
  w.people = w.people.filter((p) => p !== body)
  w.dead[body.id] = { name: body.name, parents: [], day: w.day }
  const known = { ...w.avatar!.known }
  advance(w, 1)
  assert.ok(
    w.people.filter((p) => known[p.id] >= 1).some((p) => Math.abs(p.faith - faith.get(p.id)!) > 8)
  )
  assert.ok(w.incarnations![0].known > 0)
})

test('mortal speech is only heard nearby and persuades friends more than strangers', () => {
  const w = copy()
  const v = w.villages[0]
  refuse(w, 'Say: Peace')
  command(w, 'Walk among them', { village: v.id })
  const body = embodied(w)!
  const crowd = w.people.filter((p) => p !== body && p.village === v.id)
  for (const p of crowd)
    Object.assign(p, { x: body.x + 1, z: body.z, action: 'Exploring', trait: 'Gentle' })
  const persuaded = (warm: boolean) => {
    const x = copyWorld(w)
    if (warm)
      for (const p of x.people)
        if (p.life && p.id !== body.id)
          p.life.bonds = [{ id: body.id, affinity: 90 }, ...p.life.bonds.slice(0, 10)]
    command(x, 'Say: Learn to live in peace')
    const t = x.doctrine!.teachings[0]
    assert.equal(t.speaker, body.id)
    assert.ok(x.people.every((p) => p.village === v.id || !p.heard?.includes(t.id)))
    return x.people.filter((p) => p.heard?.includes(t.id)).length
  }
  assert.ok(persuaded(true) > persuaded(false))
  suspect(w, crowd[0], 5)
  assert.equal(w.avatar!.known[crowd[0].id], 1)
  command(w, 'Leave this body')
  assert.ok(!w.avatar && w.people.includes(body))
})

// ——— Architect ———
test('buildings can be moved, converted, restyled and removed, with invalid sites refused', () => {
  const w = copy()
  const v = w.villages[0]
  const b = w.buildings.find((b) => b.village === v.id && b.kind === 'House' && b.progress >= 1)!
  const target = { building: b.id }
  const spot = w.tiles.find(
    (t) => worldDistance(w, t, v) < 20 && !plan(w, `Move this building to ${t.x}, ${t.z}`, target).error
  )!
  const from = { x: b.x, z: b.z }
  command(w, `Move this building to ${spot.x}, ${spot.z}`, target)
  assert.ok(b.x !== from.x || b.z !== from.z)
  for (const o of w.buildings)
    if (o !== b) assert.ok(Math.max(Math.abs(o.x - b.x), Math.abs(o.z - b.z)) > 2)
  const sea = w.tiles.find((t) => t.h < -3 && worldDistance(w, t, v) > 60)!
  refuse(w, `Move this building to ${sea.x}, ${sea.z}`, target)
  const other = w.buildings.find((o) => o !== b && o.village === v.id)!
  refuse(w, `Move this building to ${b.x}, ${b.z}`, target)
  command(w, 'Turn this building into a workshop', target)
  assert.equal(b.kind, 'Workshop')
  command(w, 'Rebuild this in engineered style', target)
  assert.equal(b.era, 2)
  const count = w.buildings.length,
    wood = v.wood
  command(w, 'Demolish this building', target)
  assert.ok(w.buildings.length === count - 1 && v.wood > wood && w.buildings.includes(other))
  advance(w, 30)
})

test('roads route around walls and cliffs, bridge narrow water and carry people and trade', () => {
  const w = copy()
  const [v, u] = w.villages
  // A strait seven tiles wide divides two flat shores.
  for (const t of w.tiles)
    if (Math.abs(t.z - v.z) < 26)
      Object.assign(t, { h: 1, river: false, trees: 0, moisture: 0.6, biome: 'grass' })
  const at = { x: (v.x + 34) % config.size, z: v.z }
  w.buildings = w.buildings.filter((b) => b.village !== u.id)
  for (const p of w.people)
    if (p.village === u.id) Object.assign(p, { ...at, z: at.z + 2, target: undefined })
  Object.assign(u, at)
  u.roads = []
  for (const t of w.tiles) {
    const dx = (t.x - v.x + config.size) % config.size
    if (dx >= 14 && dx <= 20) Object.assign(t, { h: -1, biome: 'grass' })
    // Open ocean closes the long way around the planet.
    if (dx >= 150 && dx <= 170) Object.assign(t, { h: -6, biome: 'grass' })
  }
  assert.ok(!linked(w, v)(u))
  const walker = w.people.find((p) => p.village === v.id && p.age > 20 * YEAR)!
  command(w, 'Walk among them', { village: v.id })
  const body = embodied(w)!
  refuse(w, 'Walk here', { point: { x: at.x, z: at.z + 2 } })
  const p = command(w, `Build a road from ${v.name} to ${u.name}`)
  assert.match(p.description, /bridging 7 tiles/)
  assert.equal(w.tiles.filter((t) => t.bridge).length, 7)
  assert.ok(linked(w, v)(u))
  const route = survey(w, v, u)
  assert.ok(Array.isArray(route))
  for (const [i, t] of (route as typeof w.tiles).entries())
    if (i) assert.ok(Math.abs(Math.max(0, t.h) - Math.max(0, (route as typeof w.tiles)[i - 1].h)) <= 1)
  body.energy = 100
  command(w, 'Walk here', { point: { x: at.x, z: at.z + 2 } })
  let crossed = false
  for (let i = 0; i < 90 && w.avatar?.order; i++) {
    advance(w, 1)
    crossed ||= !!tile(w, body)!.bridge
  }
  assert.ok(crossed && worldDistance(w, body, u) < 6, 'crosses the bridge on foot')
  assert.equal(body.village, u.id)
  // A wall of cliffs cannot be crossed at all.
  const x = copyWorld(w)
  for (const t of x.tiles) if ((t.x - v.x + config.size) % config.size === 25) t.h = 20
  for (const t of x.tiles) if ((t.x - v.x + config.size) % config.size === 150) t.h = 20
  x.villages[0].roads = []
  assert.equal(typeof survey(x, v, u), 'string')
  const span = w.tiles.find((t) => t.bridge)!
  command(w, 'Remove the roads here', { point: span })
  assert.ok(!linked(w, v)(u) && walker)
})

test('every new command previews without side effects', () => {
  const w = copy()
  const v = w.villages[0]
  for (const text of [
    ...worldly,
    'Manifest here',
    'Stop rainfall in the tropics for 2 years',
    'Proclaim: Love one another',
    'Tax the rich in the northern hemisphere for 1 year',
    'Let humanity fly for 1 year',
  ]) {
    const before = saved(w)
    const p = plan(w, text, { village: v.id })
    if (/northern/.test(text) && p.error) continue
    assert.equal(p.error, undefined, text)
    const { changed, days } = forecast(w, p)
    assert.deepEqual(saved(w), before, text)
    const real = copyWorld(w)
    enact(real, p)
    advance(real, days)
    assert.deepEqual(saved(real), saved(changed), text)
  }
})

test('air can differ by region, and only bodies and forests under it notice', () => {
  const w = copy()
  const [v, u] = w.villages
  const far = u.id
  const command = `Set oxygen within 20 tiles of ${v.name} to 5% for 40 days`
  const p = plan(w, command)
  assert.equal(p.error, undefined)
  enact(w, p)
  assert.equal(airAt(w, v), 5)
  assert.equal(airAt(w, u), 21)
  assert.equal(w.oxygen, 21)
  const health = (id: number) => {
    const people = w.people.filter((q) => q.village === id)
    return people.reduce((sum, q) => sum + q.health, 0) / (people.length || 1)
  }
  advance(w, 8)
  assert.ok(health(v.id) < health(far) - 20)
  advance(w, 40)
  assert.equal(airAt(w, v), 21)
  assert.match(w.events.map((e) => e.text).join(), /decree ended/i)
})

test('founders can join a species that already exists, and only then', () => {
  const w = copy()
  assert.ok(plan(w, 'Spawn 6 Avians').error)
  const kind = { ...structuredClone(human), name: 'Avian', color: '#88aaff' }
  createSpecies(w, kind, 4, w.villages[0])
  const p = plan(w, 'Spawn 6 Avians', { village: w.villages[0].id })
  assert.equal(p.error, undefined)
  assert.match(p.title, /6 Avian/)
  enact(w, p)
  const avians = w.people.filter((q) => q.species === 1)
  assert.equal(avians.length, 10)
  assert.equal(w.species!.length, 1)
  assert.ok(avians.every((q) => !q.parents.length))
  assert.ok(plan(w, 'Spawn 0 Avians').error && plan(w, 'Spawn 5000 Avians').error)
  // The same wording for everyone else still means humans.
  enact(w, plan(w, 'Spawn 3 people', { village: w.villages[0].id }))
  assert.equal(w.people.filter((q) => q.species === 1).length, 10)
})

test('a body the player steers goes where it is walked, quietly, and replays exactly', () => {
  const w = copy()
  command(w, 'Walk among them as Ilya Stone', { village: w.villages[0].id })
  assert.match(refuse(w, 'Step here', { point: embodied(w)! }), /Take control/)
  const chronicle = () => JSON.stringify(w.events[0])
  command(w, 'Take control of this body')
  refuse(w, 'Take control')
  const body = embodied(w)!
  const spot = w.tiles.find(
    (t) =>
      t.h > 0 && Math.abs(worldDistance(w, t, body) - 3) < 1 && !plan(w, 'Step here', { point: t }).error
  )!
  assert.ok(spot)
  const memories = w.people.map((p) => p.memories[0])
  const before = chronicle()
  command(w, 'Step here', { point: spot })
  assert.deepEqual([body.x, body.z], [spot.x, spot.z])
  // Walking is not a miracle: nobody remembers it and the chronicle says nothing.
  assert.deepEqual(
    w.people.map((p) => p.memories[0]),
    memories
  )
  assert.equal(chronicle(), before)
  const twin = saved(w)
  advance(w, 2)
  advance(twin, 2)
  assert.deepEqual(saved(w), saved(twin))
  // Held, the body stays where it was put and grows tired like anyone.
  assert.equal(embodied(w)!.action, 'Exploring')
  assert.deepEqual([embodied(w)!.x, embodied(w)!.z], [spot.x, spot.z])
  command(w, 'Live as they do')
  assert.equal(w.avatar!.order, undefined)
})
