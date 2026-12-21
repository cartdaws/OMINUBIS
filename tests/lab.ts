import { fork } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { climate, feel, habits, needs, practices, setting } from '../src/adaptation'
import { nature, type Nature } from '../src/biology'
import { era } from '../src/eras'
import { YEAR, planetDefaults, tile } from '../src/model'
import { advance, createWorld } from '../src/sim'

// Run identical founding worlds under different premises and compare what
// their societies become. Nothing here tells a society how to respond.
//   npm run lab -- --years 60 --seeds 3 --only flight,no-hunger
const premises: Record<string, Partial<Nature>> = {
  baseline: {},
  'no-hunger': { appetite: 0 },
  'unlimited-food': { abundance: true },
  'double-appetite': { appetite: 2 },
  flight: { flight: true },
  amphibious: { amphibious: true },
  solitary: { company: 0 },
  gregarious: { company: 2 },
  sunfed: { sunlight: true },
  'water-bound': { moist: true },
  sleepless: {},
}
const option = (name: string, fallback: string) => {
  const i = process.argv.indexOf('--' + name)
  return i < 0 ? fallback : process.argv[i + 1]
}
function measure(name: string, seed: string, years: number) {
  const w = createWorld({ ...planetDefaults, size: 256, seed, nature: premises[name] })
  if (name === 'sleepless') w.noSleep = true
  const activity: Record<string, number> = {}
  let days = 0,
    fallen = 0
  // Each declaration states its cause, so motives can be counted as they happen.
  const causes: Record<string, number> = {}
  const read = (from: number) => {
    for (const e of w.events) {
      if (e.day <= from) continue
      const cause = e.text.match(/went to war over ([a-z ]+)\./)?.[1]
      if (cause) causes[cause] = (causes[cause] ?? 0) + 1
      fallen += +(e.text.match(/^(\d+) from .+ died in the fighting/)?.[1] ?? 0)
    }
  }
  // Sample every ninth day of the last quarter, so no rhythm hides an activity.
  for (let day = 0; day < years * YEAR; day += 9) {
    const from = w.day
    advance(w, 9)
    read(from)
    if (day < years * YEAR * 0.75) continue
    for (const p of w.people)
      if (p.age >= 18 * YEAR) {
        activity[p.action] = (activity[p.action] ?? 0) + 1
        days++
      }
  }
  const towns = w.villages.filter((v) => w.people.some((p) => p.village === v.id))
  const readings = towns.flatMap((v) => {
    const people = w.people.filter((p) => p.village === v.id)
    const s = setting(w, v, people)
    return people.map((p) => feel(w, p, s))
  })
  const count = (list: string[]) => {
    const n: Record<string, number> = {}
    for (const k of list) n[k] = (n[k] ?? 0) + 1
    return Object.entries(n)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([k, v]) => `${k} ${v}`)
      .join(', ')
  }
  return {
    people: w.people.length,
    towns: towns.length,
    births: w.births,
    deaths: w.deaths,
    foodWork: ((activity.Farming ?? 0) + (activity.Gathering ?? 0)) / (days || 1),
    build: (activity.Building ?? 0) / (days || 1),
    farms: w.buildings.filter((b) => b.kind === 'Farm').length,
    buildings: w.buildings.length,
    ruins: w.buildings.filter((b) => b.ruin).length,
    tech: towns.reduce((n, v) => n + v.tech.length, 0) / (towns.length || 1),
    era: count(towns.map(era)),
    firms: towns.reduce((n, v) => n + (v.society?.firms.length ?? 0), 0),
    works: towns.reduce((n, v) => n + (v.society?.works.length ?? 0), 0),
    routes: w.routes?.length ?? 0,
    wars: Object.values(causes).reduce((a, b) => a + b, 0),
    fallen,
    causes,
    trials: towns.reduce((n, v) => n + (v.adaptation?.record.length ?? 0), 0),
    kept: towns.reduce((n, v) => n + (v.adaptation?.record.filter((r) => r.kept).length ?? 0), 0),
    offshore: w.people.filter((p) => (tile(w, p)?.h ?? 0) < 1).length,
    institutions: count(towns.flatMap((v) => habits(w, v))),
    needs: climate(readings),
    // Share of towns living under each institution.
    shares: Object.fromEntries(
      practices().map((p) => [p.name, towns.filter((v) => p.active(w, v)).length / (towns.length || 1)])
    ),
    law: nature(w),
  }
}
type Result = ReturnType<typeof measure>

if (process.argv[2] === '--run') {
  const [name, seed, years] = process.argv.slice(3)
  process.send!({ name, result: measure(name, seed, +years) })
} else {
  const years = +option('years', '40'),
    seeds = Array.from({ length: +option('seeds', '2') }, (_, i) => 'lab-' + (i + 1)),
    names = option('only', Object.keys(premises).join(',')).split(',')
  const queue = names.flatMap((name) => seeds.map((seed) => ({ name, seed })))
  const results: Record<string, Result[]> = {}
  const started = performance.now()
  const next = (): Promise<void> => {
    const job = queue.shift()
    if (!job) return Promise.resolve()
    return new Promise<void>((done, fail) => {
      const child = fork(process.argv[1], ['--run', job.name, job.seed, String(years)], {
        execArgv: ['--import', 'tsx'],
      })
      child.on('message', (m: { name: string; result: Result }) =>
        (results[m.name] ??= []).push(m.result)
      )
      child.on('exit', (code) => (code ? fail(new Error(job.name + ' failed')) : done()))
    }).then(next)
  }
  // Leave cores free for whatever else this computer is doing.
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, next))
  const mean = (list: Result[], f: (r: Result) => number) =>
    list.reduce((n, r) => n + f(r), 0) / list.length
  console.log(
    `${years} years, ${seeds.length} seeds, ${((performance.now() - started) / 1000).toFixed(1)} s\n`
  )
  const numbers = [
    'people',
    'towns',
    'births',
    'deaths',
    'foodWork',
    'build',
    'farms',
    'buildings',
    'ruins',
    'tech',
    'firms',
    'works',
    'routes',
    'wars',
    'fallen',
    'trials',
    'kept',
    'offshore',
  ] as const
  console.table(
    Object.fromEntries(
      names.map((name) => [
        name,
        Object.fromEntries(numbers.map((k) => [k, +mean(results[name], (r) => r[k]).toFixed(2)])),
      ])
    )
  )
  console.table(
    Object.fromEntries(
      names.map((name) => [
        name,
        Object.fromEntries(needs.map((k) => [k, +mean(results[name], (r) => r.needs[k]).toFixed(2)])),
      ])
    )
  )
  // Institutions diverge only if worlds with different premises differ more
  // than worlds that merely started from different seeds.
  const gap = (a: Result, b: Result) =>
    Object.keys(a.shares).reduce((sum, k) => sum + Math.abs(a.shares[k] - b.shares[k]), 0)
  const average = (list: number[]) => list.reduce((a, b) => a + b, 0) / (list.length || 1)
  const within = (name: string) =>
    average(results[name].flatMap((a, i) => results[name].slice(i + 1).map((b) => gap(a, b))))
  const base = names[0]
  console.table(
    Object.fromEntries(
      names.map((name) => {
        const across = average(results[name].flatMap((a) => results[base].map((b) => gap(a, b))))
        const noise = (within(name) + within(base)) / 2
        return [name, { ['from ' + base]: +across.toFixed(2), 'between seeds': +noise.toFixed(2) }]
      })
    )
  )
  const share = (name: string, k: string) => mean(results[name], (r) => r.shares[k])
  for (const name of names) {
    const list = Object.keys(results[name][0].shares)
      .map((k) => ({ k, now: share(name, k), was: share(base, k) }))
      .sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was))
      .filter((x) => (name === base ? x.now > 0.25 : Math.abs(x.now - x.was) > 0.2))
      .slice(0, 8)
      .map(
        (x) =>
          `${x.k} ${Math.round(100 * x.now)}%${name === base ? '' : ` (${Math.round(100 * x.was)}%)`}`
      )
    console.log(`${name}: ${list.join(' | ')}`)
  }
  for (const name of names) {
    const all: Record<string, number> = {}
    for (const r of results[name])
      for (const [k, n] of Object.entries(r.causes)) all[k] = (all[k] ?? 0) + n
    console.log(
      `${name} wars: ${
        Object.entries(all)
          .map(([k, n]) => `${k} ${n}`)
          .join(', ') || 'none'
      }`
    )
  }
  for (const name of names)
    for (const r of results[name]) console.log(`${name}: ${r.era} | ${r.institutions}`)
}
