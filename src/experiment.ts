import type { Selection } from './model'
import { metricNames, spread, type Metric, type Outcome, type Trial } from './trials'

// A comparison experiment: the same moment, several possible acts, each repeated under
// several rerolls of luck. Arms share their rerolls, so each comparison is paired.

export type Arm = { label: string; act?: { text: string; target?: Selection } }
export type Design = { arms: Arm[]; days: number; replicates: number }
export type Job = { arm: number; replicate: number; trial: Trial }

export function jobs(d: Design, day: number): Job[] {
  const list: Job[] = []
  const every = Math.max(1, Math.round(d.days / 24))
  for (let replicate = 0; replicate < d.replicates; replicate++)
    d.arms.forEach((arm, i) =>
      list.push({
        arm: i,
        replicate,
        trial: {
          entries: [],
          from: 0,
          until: { day: day + d.days, applied: 0 },
          seed: replicate,
          act: arm.act,
          every,
        },
      })
    )
  return list
}

/** Two-sided sign test: how often k or more of n coin flips would agree by chance. */
export function signTest(k: number, n: number) {
  if (!n) return 1
  const choose = (n: number, r: number) => {
    let c = 1
    for (let i = 1; i <= r; i++) c = (c * (n - r + i)) / i
    return c
  }
  const hi = Math.max(k, n - k)
  let p = 0
  for (let i = hi; i <= n; i++) p += choose(n, i)
  return Math.min(1, (2 * p) / 2 ** n)
}

export type Contrast = {
  metric: Metric
  arm: number
  control: ReturnType<typeof spread>
  value: ReturnType<typeof spread>
  /** Paired differences from the control, and how many point the same way. */
  difference: ReturnType<typeof spread>
  higher: number
  lower: number
  /** Chance that the pairs would agree this well if the act made no difference. */
  p: number
  verdict: 'clear' | 'likely' | 'unclear' | 'none'
}

export type Result = { arm: number; replicate: number } & Outcome

/** Compare each arm with the first (the control) on every metric, at the end of the run. */
export function contrasts(d: Design, results: Result[], metrics: Metric[] = metricNames): Contrast[] {
  const end = (arm: number, r: number) => results.find((x) => x.arm === arm && x.replicate === r)
  const out: Contrast[] = []
  for (let arm = 1; arm < d.arms.length; arm++)
    for (const metric of metrics) {
      const pairs: [number, number][] = []
      for (let r = 0; r < d.replicates; r++) {
        const a = end(0, r),
          b = end(arm, r)
        if (!a || !b || a.error || b.error) continue
        pairs.push([a.series.at(-1)![metric], b.series.at(-1)![metric]])
      }
      const diffs = pairs.map(([a, b]) => b - a)
      const higher = diffs.filter((x) => x > 0).length,
        lower = diffs.filter((x) => x < 0).length
      const p = signTest(Math.max(higher, lower), higher + lower)
      const n = pairs.length
      const verdict =
        higher + lower === 0
          ? 'none'
          : (higher === n || lower === n) && p <= 0.1
            ? 'clear'
            : Math.max(higher, lower) >= 0.8 * n && n >= 3
              ? 'likely'
              : 'unclear'
      out.push({
        metric,
        arm,
        control: spread(pairs.map((x) => x[0])),
        value: spread(pairs.map((x) => x[1])),
        difference: spread(diffs),
        higher,
        lower,
        p,
        verdict,
      })
    }
  return out
}

/** Plain words for one contrast. */
export function phrase(c: Contrast, arm: string) {
  const n = c.higher + c.lower + (c.difference.n - c.higher - c.lower)
  if (c.verdict === 'none') return `${arm} made no difference in any of ${n} paired runs.`
  const way = c.higher >= c.lower ? 'higher' : 'lower'
  const k = Math.max(c.higher, c.lower)
  const odds = c.p >= 0.5 ? 'often' : `about 1 time in ${Math.round(1 / c.p)}`
  return `${way[0].toUpperCase() + way.slice(1)} in ${k} of ${n} paired runs. Agreement this strong would happen by chance ${odds}.`
}
