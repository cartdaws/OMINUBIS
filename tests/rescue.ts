import { strict as assert } from 'node:assert'
import { planetDefaults, copyWorld, tile } from '../src/model'
import { createWorld, advance } from '../src/sim'
import { plan, enact } from '../src/divine'

const w = createWorld({ ...planetDefaults, population: 2000, size: 512 })
const v = w.villages.find((v) => v.name === 'Mirren')!
let land = 0,
  able = 0
for (let dx = -16; dx <= 16; dx++)
  for (let dz = -16; dz <= 16; dz++) {
    const t = tile(w, { x: v.x + dx, z: v.z + dz })!
    if (!t || t.h < 1) continue
    land++
    let flat = true
    for (let x = -1; x <= 1; x++)
      for (let z = -1; z <= 1; z++) {
        const h = tile(w, { x: t.x + x, z: t.z + z })?.h ?? 0
        if (h < 1 || Math.abs(h - t.h) > 1) flat = false
      }
    if (flat) able++
  }
console.log('Starting 33 × 33 neighborhood', {
  land,
  eligibleCentersBeforeSpacing: able,
  buildings: w.buildings.filter((b) => b.village === v.id).map((b) => b.kind),
})
advance(w, 60)
for (const command of ['', 'Give 10000 food to Mirren', 'Build a farm here']) {
  const branch = copyWorld(w)
  if (command) {
    const action = plan(branch, command, { village: v.id })
    if (action.error) {
      console.log(command, action.description, action.error)
      continue
    }
    enact(branch, action)
  }
  advance(branch, 60)
  assert.equal(branch.people.length, 2000 + branch.births - branch.deaths)
  console.log(command || 'Control', {
    survivors: branch.people.filter((p) => p.village === v.id).length,
    stock: branch.villages.find((q) => q.id === v.id)!.food,
  })
}
