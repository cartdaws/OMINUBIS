import test from 'node:test'
import assert from 'node:assert/strict'
import { feel, setting } from '../src/adaptation'
import { basking, daylight, mouths, parched, seabed, shelf, soil } from '../src/biology'
import { architectSite, construct } from '../src/civ'
import { enact, plan } from '../src/divine'
import { housing } from '../src/eras'
import { YEAR, planetDefaults, tile, worldDistance, type Village, type World } from '../src/model'
import { advance, createWorld, localTemperature } from '../src/sim'
import { customs, firmCapital, keep, keeps, societyDay, type Custom } from '../src/society'

const config = { ...planetDefaults, size: 256 }
const start = createWorld(config)
const settled = structuredClone(start)
advance(settled, 4 * YEAR)
const copy = (w = settled) => structuredClone(w)
const residents = (w: World, v: Village) => w.people.filter((p) => p.village === v.id)
const command = (w: World, text: string, target = {}) => {
  const p = plan(w, text, target)
  assert.equal(p.error, undefined, text + ' ' + p.error)
  enact(w, p)
}
const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length
/** Turn the ground around a town into shallow sea, leaving a small island. */
function archipelago(w: World, v: Village) {
  for (const t of w.tiles) {
    const d = worldDistance(w, t, v)
    if (d <= 7) Object.assign(t, { h: 1, river: false })
    else if (d < 45)
      Object.assign(t, {
        h: -2,
        river: false,
        trees: 0,
        food: 30,
        fertility: 0,
        moisture: 1,
        biome: 'grass',
      })
  }
  w.buildings = w.buildings.filter((b) => b.village !== v.id || worldDistance(w, b, v) < 5)
  for (const p of residents(w, v)) Object.assign(p, { x: v.x, z: v.z + 2, target: undefined })
}

test('bodies that feed on light eat less in the sun and need stores through a polar winter', () => {
  const n = config.size
  assert.ok(daylight(start, n / 4, 44) > 0.9)
  const summer = daylight(start, 8, 44),
    winter = daylight(start, 8, 104)
  assert.ok(summer > winter + 0.3 && winter < 0.1)
  const w = copy(start)
  const people = w.people
  const before = mouths(w, people)
  assert.ok(people.every((p) => basking(w, p) === 0))
  w.nature = { sunlight: true }
  assert.ok(mouths(w, people) < before * 0.7)
  // Empty every store. Only sunfed people come through the season without want.
  const plain = copy(start)
  for (const x of [w, plain]) {
    for (const v of x.villages) v.food = 0
    for (const t of x.tiles) Object.assign(t, { food: 0, fertility: 0, moisture: 0 })
    advance(x, 25)
  }
  assert.ok(mean(w.people.map((p) => p.hunger)) + 10 < mean(plain.people.map((p) => p.hunger)))
})

test('company is a need of the body, so the same town suits some natures and not others', () => {
  const w = copy()
  const v = w.villages[0],
    people = residents(w, v)
  const belonging = () => {
    const s = setting(w, v, people)
    return mean(people.map((p) => feel(w, p, s).Belonging))
  }
  const natural = belonging()
  w.nature = { company: 2 }
  assert.ok(belonging() < natural)
  w.nature = { company: 0 }
  const crowded = belonging()
  keep(w, v, 'apart', true)
  assert.ok(belonging() > crowded)
  // Halls and scattered homes exclude one another.
  keep(w, v, 'halls', true)
  assert.ok(!keeps(v, 'apart') && belonging() < crowded)
})

test('water-bound bodies sicken on dry ground unless the town brings them water', () => {
  const w = copy()
  w.nature = { moist: true }
  const p = w.people[0]
  Object.assign(tile(w, p)!, { moisture: 0.1 })
  assert.ok(parched(w, p, 0) > 0.5 && parched(w, p, 0.35) < parched(w, p, 0))
  const health = (moist: boolean) => {
    const x = copy()
    x.nature = { moist }
    x.rain = 0
    for (const t of x.tiles) t.moisture *= 0.2
    advance(x, 20)
    return mean(x.people.map((q) => q.health))
  }
  assert.ok(health(true) + 15 < health(false))
})

test('customs change what people do and never create or destroy money', () => {
  const w = copy()
  const v = w.villages[0]
  const purse = (p: { coins?: number }) => p.coins ?? 0
  const money = (x: World) =>
    x.villages.reduce((sum, u) => sum + u.wealth + firmCapital(u), 0) +
    x.people.reduce((sum, p) => sum + purse(p), 0)
  const total = money(w)
  for (const k of Object.keys(customs) as Custom[]) keep(w, v, k, true)
  keep(w, v, 'commons', true)
  v.food = 5000
  w.day = 30 * Math.ceil(w.day / 30)
  const bonds = (x: World) =>
    residents(x, x.villages[0]).reduce(
      (sum, p) => sum + p.life!.bonds.reduce((n, b) => n + b.affinity, 0),
      0
    )
  const ties = bonds(w),
    food = v.food
  societyDay(w)
  assert.ok(Math.abs(money(w) - total) < 1e-6)
  assert.ok(bonds(w) > ties, 'a feast brings people closer')
  assert.ok(v.food < food, 'a feast costs food')
  // The two ways of choosing work give a town different occupations.
  const fit = (k: Custom) => {
    const x = copy()
    for (const u of x.villages) {
      u.food = 9000
      keep(x, u, k, true)
    }
    advance(x, 31)
    const adults = x.people.filter((p) => p.age > 18 * YEAR)
    return adults.filter((p) => p.job === p.life!.preference).length / adults.length
  }
  assert.ok(fit('calling') > fit('assigned') + 0.2)
})

test('people without a hunger to pay for judge their purse only against their neighbors', () => {
  const w = copy()
  const v = w.villages[0],
    people = residents(w, v)
  const means = () => {
    const s = setting(w, v, people)
    return mean(people.map((p) => feel(w, p, s).Means))
  }
  v.price = 8
  const hungry = means()
  w.nature = { appetite: 0 }
  assert.ok(means() > hungry + 0.1)
})

test('only swimmers build on the seabed, and kelp beds feed a town through a drought', () => {
  for (const amphibious of [false, true]) {
    const w = copy()
    const v = w.villages[0]
    archipelago(w, v)
    w.nature = { amphibious }
    const at = { x: (v.x + 12) % config.size, z: v.z }
    assert.equal(
      !!architectSite(w, 'House', at) && seabed(architectSite(w, 'House', at)!.lot),
      amphibious
    )
    Object.assign(v, { food: 0, wood: 2000, stone: 2000 })
    v.tech = [...new Set([...v.tech, 'Agriculture', 'Masonry'])]
    advance(w, 2 * YEAR)
    const sunk = w.buildings.filter((b) => b.village === v.id && seabed(tile(w, b)))
    if (!amphibious) {
      assert.equal(sunk.length, 0)
      continue
    }
    assert.ok(sunk.some((b) => b.kind === 'House') && sunk.some((b) => b.kind === 'Farm'))
    assert.ok(housing(v, sunk) > 0)
    assert.ok(sunk.every((b) => shelf(tile(w, b)) && soil(tile(w, b)!) > 0.3))
    assert.ok(residents(w, v).some((p) => tile(w, p)!.h < 1))
    // Saving and resuming a sunken town changes nothing.
    const saved = JSON.parse(JSON.stringify(w)) as World
    advance(w, 40)
    advance(saved, 15)
    advance(saved, 25)
    assert.deepEqual(JSON.parse(JSON.stringify(saved)), JSON.parse(JSON.stringify(w)))
  }
})

test('swimmers can found a town at sea, and losing the sea sends everyone ashore alive', () => {
  const w = copy()
  const v = w.villages[0]
  archipelago(w, v)
  w.nature = { amphibious: true }
  v.food = 5000
  const site = w.tiles.find(
    (t) =>
      shelf(t) && worldDistance(w, t, v) < 40 && w.villages.every((u) => worldDistance(w, t, u) > 32)
  )!
  command(w, `Settle this land at ${site.x}, ${site.z}`)
  const count = w.villages.length
  for (let day = 0; day < YEAR && w.villages.length === count; day++) advance(w, 1)
  const town = w.villages.at(-1)!
  assert.ok(w.villages.length > count && seabed(tile(w, town)) && residents(w, town).length > 1)
  town.wood = town.stone = 500
  advance(w, YEAR)
  assert.ok(w.buildings.some((b) => b.village === town.id && seabed(tile(w, b))))
  const living = w.people.length
  command(w, 'Return humanity to the land')
  assert.equal(w.people.length, living)
  assert.ok(w.people.every((p) => tile(w, p)!.h > 0) && w.villages.every((u) => !seabed(tile(w, u))))
  assert.ok(w.buildings.every((b) => !seabed(tile(w, b)) || b.ruin))
  advance(w, 60)
  assert.ok(w.people.length > living * 0.8)
  assert.ok(w.people.every((p) => tile(w, p)!.h > 0 || tile(w, p)!.river))
})

test('water keeps a milder climate than the air, and only swimmers are placed in it', () => {
  const polar = 12
  assert.ok(localTemperature(start, -2, polar) > localTemperature(start, 1, polar))
  const w = copy(start)
  const sea = w.tiles.find((t) => shelf(t) && t.h === -2)!
  const dry = plan(w, 'Spawn two humans', { point: sea })
  assert.ok(dry.op?.kind === 'spawn' && tile(w, dry.op.point)!.h > 0)
  w.nature = { amphibious: true }
  const wet = plan(w, 'Spawn two humans', { point: sea })
  assert.ok(wet.op?.kind === 'spawn' && seabed(tile(w, wet.op.point)))
  enact(w, wet)
  assert.ok(construct(w, 'House', sea))
})
