import { fork } from 'node:child_process'
import { practices } from '../src/adaptation'
import { YEAR, planetDefaults, type Village } from '../src/model'
import { advance, createWorld } from '../src/sim'

// Offer towns an institution that does nothing. If they keep it as often as
// real ones, their learning is noise. Run after changing adaptation.ts.
//   npm run placebo -- 50
type Tally = Record<string, [trials: number, kept: number]>
if (process.argv[2] === '--run') {
  const [seed, years] = process.argv.slice(3)
  const believers = new Set<Village>()
  practices().push({
    key: 'placebo',
    name: 'follow the placebo',
    active: (_w, v) => believers.has(v),
    set: (_w, v, on) => void (on ? believers.add(v) : believers.delete(v)),
  })
  const w = createWorld({ ...planetDefaults, size: 256, seed })
  const tally: Tally = {},
    seen = new Set<string>()
  for (let day = 0; day < +years * YEAR; day += YEAR) {
    advance(w, YEAR)
    for (const v of w.villages)
      for (const r of v.adaptation?.record ?? []) {
        const id = v.id + '/' + r.day
        if (seen.has(id)) continue
        seen.add(id)
        const t = (tally[r.option] ??= [0, 0])
        t[0]++
        if (r.kept) t[1]++
      }
  }
  process.send!(tally)
} else {
  const years = process.argv[2] ?? '50'
  const total: Tally = {}
  await Promise.all(
    Array.from(
      { length: 6 },
      (_, i) =>
        new Promise<void>((done, fail) => {
          const child = fork(process.argv[1], ['--run', 'trial-' + (i + 1), years], {
            execArgv: ['--import', 'tsx'],
          })
          child.on('message', (tally: Tally) => {
            for (const [option, [trials, kept]] of Object.entries(tally)) {
              const t = (total[option] ??= [0, 0])
              t[0] += trials
              t[1] += kept
            }
          })
          child.on('exit', (code) => (code ? fail(new Error('A world failed')) : done()))
        })
    )
  )
  console.log(`New institutions kept, six worlds of ${years} years`)
  console.table(
    Object.entries(total)
      .filter(([option]) => option[0] === '+')
      .map(([option, [trials, kept]]) => ({
        institution: option.slice(1),
        trials,
        kept,
        rate: Math.round((100 * kept) / trials) + '%',
      }))
      .sort((a, b) => b.kept / b.trials - a.kept / a.trials)
  )
}
