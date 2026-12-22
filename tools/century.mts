// A hundred years on one seed, with population and causes of death.
// npx tsx century.mts <repo folder> <seed> [years]. Compare several seeds with an older commit.
const [root, seed, years = '100'] = process.argv.slice(2)
const { planetDefaults: defaults, YEAR } = await import('file:///' + root + '/src/model.ts')
const { createWorld, advance } = await import('file:///' + root + '/src/sim.ts')
const w = createWorld({ ...defaults, seed, size: 256 })
const rows: string[] = []
for (let y = 0; y < +years; y += 20) { advance(w, 20 * YEAR); rows.push(`${w.people.length}`) }
const causes: Record<string, number> = {}
for (const a of w.annals ?? []) for (const [k, v] of Object.entries(a.causes ?? {})) causes[k] = (causes[k] ?? 0) + (v as number)
console.log(root.split('/').slice(-1)[0].padEnd(15), seed.padEnd(8), 'people every 20 years', rows.join(' '), '| towns', new Set(w.people.map((p: any) => p.village)).size, '| deaths', JSON.stringify(causes))
