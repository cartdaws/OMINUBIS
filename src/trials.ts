import type { Selection, World } from './model'
import { enact, plan } from './divine'
import { chanceEntry, perform, replay, type Entry } from './journal'

// A trial runs one possible history from a saved moment: history's own luck or a
// reroll, with or without some of the recorded acts, with or without a new one.
// Experiments and investigations are built from trials, and workers run them in parallel.

export const metrics = {
  population: { label: 'People', read: (w: World) => w.people.length },
  food: {
    label: 'Stored food',
    read: (w: World) => Math.round(w.villages.reduce((s, v) => s + v.food, 0)),
  },
  faith: {
    label: 'Opinion of you',
    read: (w: World) => Math.round(w.people.reduce((s, p) => s + p.faith, 0) / (w.people.length || 1)),
  },
  towns: {
    label: 'Inhabited towns',
    read: (w: World) => new Set(w.people.map((p) => p.village)).size,
  },
  buildings: {
    label: 'Buildings',
    read: (w: World) => w.buildings.filter((b) => !b.ruin && b.progress >= 1).length,
  },
  knowledge: {
    label: 'Discoveries',
    read: (w: World) => {
      const lived = new Set(w.people.map((p) => p.village))
      return new Set(w.villages.flatMap((v) => (lived.has(v.id) ? v.tech : []))).size
    },
  },
  births: { label: 'Births so far', read: (w: World) => w.births },
  deaths: { label: 'Deaths so far', read: (w: World) => w.deaths },
  wealth: {
    label: 'Wealth',
    read: (w: World) =>
      Math.round(
        w.villages.reduce((s, v) => s + v.wealth, 0) + w.people.reduce((s, p) => s + (p.coins ?? 0), 0)
      ),
  },
  souls: { label: 'Souls kept', read: (w: World) => w.souls.length },
} satisfies Record<string, { label: string; read: (w: World) => number }>
export type Metric = keyof typeof metrics
export const metricNames = Object.keys(metrics) as Metric[]

export type Trial = {
  /** The lineage, how many of its entries the start world has had, and where to stop. */
  entries: Entry[]
  from: number
  until: { day: number; applied: number }
  /** Recorded entries to leave out, by index. */
  skip?: number[]
  /** Reroll luck at the start. Zero or absent keeps history's own luck. */
  seed?: number
  /** A new act at the start, read from words in the start world. */
  act?: { text: string; target?: Selection }
  /** Days between samples, and particular days to sample. The first and last day are always sampled. */
  every: number
  at?: number[]
  /** Return the final world, to keep it as a branch. */
  keep?: boolean
}
export type Sample = { day: number } & Record<Metric, number>
export type Outcome = {
  series: Sample[]
  /** Recorded acts that could not happen in this history, and why. */
  problems: { entry: number; reason: string }[]
  /** Entries a branch kept from this trial must carry, in order, before the remaining lineage. */
  prelude: Entry[]
  error?: string
  final?: World
}

export const sample = (w: World): Sample => {
  const s = { day: w.day } as Sample
  for (const k of metricNames) s[k] = metrics[k].read(w)
  return s
}

/** Run a trial on a world that is already a private copy. */
export function runTrial(w: World, t: Trial): Outcome {
  const prelude: Entry[] = []
  const series: Sample[] = [sample(w)]
  try {
    if (t.seed) {
      const e = chanceEntry(w, t.seed)
      perform(w, e)
      prelude.push(e)
    }
    if (t.act) {
      const p = plan(w, t.act.text, t.act.target)
      if (p.error) return { series, problems: [], prelude, error: p.error }
      prelude.push({
        day: w.day,
        rng: w.rng,
        nextId: w.nextId,
        title: p.title,
        kind: 'act',
        plan: p,
        ...t.act,
      })
      enact(w, p)
    }
    const loose = !!(t.seed || t.act || t.skip?.length)
    const at = new Set(t.at)
    const start = w.day
    const { problems } = replay(w, t.entries, {
      from: t.from,
      until: t.until,
      skip: t.skip,
      strict: !loose,
      onDay: (x) => {
        if (x.day === t.until.day) return
        if ((x.day - start) % t.every === 0 || at.has(x.day)) series.push(sample(x))
      },
    })
    if (series.at(-1)!.day !== w.day) series.push(sample(w))
    return { series, problems, prelude, final: t.keep ? w : undefined }
  } catch (error) {
    return {
      series,
      problems: [],
      prelude,
      error: error instanceof Error ? error.message : String(error),
    }
  }
}

/** Mean, range and spread of numbers. */
export function spread(xs: number[]) {
  const n = xs.length
  const mean = xs.reduce((s, x) => s + x, 0) / (n || 1)
  const sd = Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, n - 1))
  return { mean, min: Math.min(...xs), max: Math.max(...xs), sd, n }
}
