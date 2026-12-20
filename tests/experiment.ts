import { strict as assert } from 'node:assert'
import { defaults, YEAR, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { enact, plan } from '../src/divine'

// The same Year 101 checkpoint, four possible histories. Include labor and
// actual meal data in the audit rather than inferring causes from population.
const root = createWorld(defaults)
advance(root, 100 * YEAR)
for (const command of ['', 'Give 10000 food', 'Set fertility to 0.6', 'Set metabolism to 0.65']) {
  const w: World = structuredClone(root)
  if (command) {
    const op = plan(w, command)
    assert.equal(op.error, undefined)
    enact(w, op)
  }
  console.log(command || 'No intervention')
  for (let i = 0; i < 10 * YEAR; i++) {
    advance(w, 1)
    if ([12820, 12830, 12840, 12850, 12858, 13200].includes(w.day)) {
      const v = w.villages[0]
      const workers = w.people.filter((p) => p.age >= 14 * YEAR && p.health > 25)
      console.log(
        'day',
        w.day,
        'living',
        w.people.length,
        'able workers',
        workers.length,
        'hungry',
        w.people.filter((p) => p.hunger > 50).length,
        'harvest',
        v.flow?.day === w.day ? v.flow.harvest.toFixed(1) : '—',
        'stores',
        v.food.toFixed(1)
      )
    }
  }
  assert.equal(w.people.length, defaults.population + w.births - w.deaths)
}
