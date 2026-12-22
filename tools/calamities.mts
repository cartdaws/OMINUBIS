// Lets many disasters loose on the same town and reports what each one did.
// npx tsx calamities.mts <repo folder> [words...]
const [root, ...only] = process.argv.slice(2)
const m = await import('file:///' + root + '/src/model.ts'),
  s = await import('file:///' + root + '/src/sim.ts'),
  d = await import('file:///' + root + '/src/divine.ts')
const base = s.createWorld({ ...m.planetDefaults, size: 256 })
s.advance(base, 5 * m.YEAR)
const v = base.villages[0]
const list = only.length
  ? only
  : `volcano|giant volcano|tsunami|giant tsunami|acid rain|earthquake|great earthquake|tornado|hurricane|thunderstorm|blizzard|hail|sandstorm|meteor|asteroid|meteor shower|flood|sinkhole|heat wave|cold snap|eclipse|locusts|toxic cloud|ashfall|fire tornado|rain of frogs|storm of teapots|raining bread|gold rain|petal storm|lava flood|apocalyptic hurricane|swarm of bees|blood rain`.split('|')
const count = (w: any) => w.people.filter((p: any) => p.village === v.id).length
const standing = (w: any) => w.buildings.filter((b: any) => b.village === v.id && !b.ruin && b.progress >= 1).length
const quietly = structuredClone(base)
s.advance(quietly, m.YEAR)
console.log(`${v.name}: ${count(base)} people, ${standing(base)} buildings. A quiet year leaves ${count(quietly)} and ${standing(quietly)}.`)
for (const words of list) {
  const w = structuredClone(base)
  const p = d.plan(w, words, { village: v.id })
  if (p.error || !p.op) { console.log(words.padEnd(24), 'REFUSED', p.error); continue }
  const t = performance.now()
  d.enact(w, p)
  const day0 = [count(w), standing(w)]
  const seen: Record<string, number> = {}
  for (let i = 0; i < 40; i++) { s.advance(w, 1); for (const q of w.people) if (q.action === 'Fleeing' || q.action === 'Sheltering') seen[q.action] = Math.max(seen[q.action] ?? 0, w.people.filter((x: any) => x.action === q.action).length) }
  const month = [count(w), standing(w)]
  s.advance(w, m.YEAR - 40)
  const year = [count(w), standing(w)]
  s.advance(w, 4 * m.YEAR)
  const bad = w.people.filter((q: any) => !Number.isFinite(q.x + q.z + q.health) || !s || (m.tile(w, q)?.h ?? 0) <= 0 && !m.tile(w, q)?.bridge).length
  console.log(words.padEnd(24), (p.op.kind === 'disaster' ? p.title : 'POWER ' + p.title).padEnd(26), `first day ${day0.join('/')}  40 days ${month.join('/')}  a year ${year.join('/')}  5 years ${count(w)}/${standing(w)}`, JSON.stringify(seen), bad ? 'IN WATER ' + bad : '', Math.round(performance.now() - t) + 'ms')
}
