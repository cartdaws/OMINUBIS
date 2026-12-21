import { strict as assert } from 'node:assert'
import { serialize } from 'node:v8'
import { planetDefaults as defaults, YEAR, type World } from '../src/model'
import { createWorld, advance } from '../src/sim'
import { plan, enact } from '../src/divine'

// Cross-seed emergence and a long horizon. Each experiment starts from state, never cached outcomes.
function check(w: World, initial: number) {
  assert.equal(w.people.length, initial + w.births - w.deaths)
  assert.equal(Object.keys(w.dead).length, w.deaths)
  assert.ok(w.people.length <= 2000)
  assert.equal(w.history.at(-1)?.day, w.day)
  assert.ok(w.history.length <= 720 && w.events.length <= 300)
  assert.ok(w.tiles.every((t) => Number.isFinite(t.food) && t.food >= 0))
  assert.ok(
    w.people.every((p) => !w.dead[p.id] && p.health > 0 && p.health <= 100 && p.memories.length <= 12)
  )
  assert.ok(
    w.villages.every((v) =>
      [v.food, v.wood, v.stone, v.wealth].every((x) => Number.isFinite(x) && x >= 0)
    )
  )
}
const seeds = ['Elysium', 'oak', 'maple', 'Solenne', 'River', 'Val', 'a1', 'abc', 'Elysium2', 'Foam']
let families = 0,
  shelters = 0
for (const seed of seeds) {
  const w = createWorld({ ...defaults, seed, population: 0, start: 'wild' })
  enact(w, plan(w, 'Spawn two humans'))
  advance(w, YEAR * 3)
  check(w, 2)
  if (w.births) families++
  if (w.buildings.some((b) => b.kind === 'House' && b.progress === 1)) shelters++
}
console.log({ seeds: seeds.length, families, shelters })
const w = createWorld(defaults)
const start = performance.now()
for (let century = 1; century <= Number(process.env.CENTURIES || 10); century++) {
  advance(w, 100 * YEAR)
  check(w, defaults.population)
  console.log({
    year: century * 100,
    living: w.people.length,
    births: w.births,
    deaths: w.deaths,
    buildings: w.buildings.length,
    ms: Math.round(performance.now() - start),
    serializedKiB: Math.round(serialize(w).length / 1024),
  })
}
