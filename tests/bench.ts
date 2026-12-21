// node --import tsx tests/bench.ts
import { cpus } from 'node:os'
import { serialize } from 'node:v8'
import { YEAR, planetDefaults as defaults } from '../src/model'
import { createWorld, advance } from '../src/sim'
import { strict as assert } from 'node:assert'

console.log(`${process.version} · ${cpus()[0].model} · seed ${defaults.seed}`)
console.log(
  'Node simulation only. Times include garbage collection. Memory column measures serialized V8 state.'
)
advance(createWorld(defaults), YEAR) // warm-up
const results = []
for (const [population, years, size = defaults.size] of [
  [0, 1],
  [2, 1],
  [144, 1],
  [500, 1],
  [1000, 1],
  [2000, 1],
  [2000, 1, 512],
  [2, 100],
  [144, 100],
]) {
  const start = performance.now()
  const w = createWorld({ ...defaults, size, population, start: population <= 2 ? 'wild' : 'village' })
  assert.equal(w.people.length, population)
  const loaded = performance.now()
  const bytes = serialize(w).byteLength
  const run = performance.now()
  advance(w, years * YEAR)
  const elapsed = performance.now() - run
  assert.equal(w.people.length, population + w.births - w.deaths)
  assert.ok(w.villages.every((v) => v.food >= 0 && v.wood >= 0 && v.stone >= 0))
  assert.ok(w.tiles.every((t) => t.food >= 0 && t.food <= 100))
  results.push({
    size,
    population,
    years,
    generatedMs: +(loaded - start).toFixed(1),
    initialKiB: Math.round(bytes / 1024),
    elapsedMs: Math.round(elapsed),
    msPerDay: +(elapsed / (years * YEAR)).toFixed(3),
    final: w.people.length,
    births: w.births,
    deaths: w.deaths,
    buildings: w.buildings.length,
    finalKiB: Math.round(serialize(w).byteLength / 1024),
  })
  console.log(results.at(-1))
}
console.table(results)
