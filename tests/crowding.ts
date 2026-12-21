// Capture the distribution and recorded causes of mortality in crowded runs.
import { createWorld, advance } from '../src/sim'
import { planetDefaults, YEAR, tile } from '../src/model'
for (const size of [384, 512]) {
  const w = createWorld({ ...planetDefaults, size, population: 2000 })
  const people = new Map(w.people.map((p) => [p.id, p]))
  const town = w.villages.find((v) => v.name === 'Mirren')!
  const trace = []
  const causes = new Map<string, number>()
  for (let i = 0; i < YEAR; i++) {
    advance(w, 1)
    if (i % 10 === 0 && town.flow) {
      const residents = w.people.filter((p) => p.village === town.id)
      trace.push([
        w.day,
        residents.length,
        town.flow.farms,
        ...[
          town.food,
          town.flow.harvest,
          town.flow.gathered,
          town.flow.meals,
          town.flow.trade,
          residents.reduce((sum, p) => sum + p.hunger, 0) / (residents.length || 1),
        ].map((n) => Math.round(n)),
      ])
    }
    for (const e of w.events) {
      if (e.day !== w.day) break
      if (e.kind !== 'death') continue
      const cause = e.text.split(' died of ')[1]?.split(' at ')[0] ?? 'unspecified'
      causes.set(cause, (causes.get(cause) ?? 0) + 1)
    }
  }
  console.log('Mirren · day, residents, farms, food, harvest, gathered, meals, trade, mean hunger')
  for (const row of trace) console.log(row.join(' '))
  console.log({ size, deaths: w.deaths, causes })
  console.table(
    w.villages.map((v) => ({
      name: v.name,
      terrain: tile(w, v)?.biome,
      start: [...people.values()].filter((p) => p.village === v.id).length,
      end: w.people.filter((p) => p.village === v.id).length,
      food: Math.round(v.food),
      farms: v.flow?.farms,
      water: v.flow?.waterFactor,
      price: v.price,
    }))
  )
}
