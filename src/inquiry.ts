import { YEAR, type World } from './model'
import { appliedBy, type Entry } from './journal'
import { yearly, type Annal } from './annals'
import { metrics, spread, type Metric, type Outcome, type Trial } from './trials'
import { signTest } from './experiment'

// A historical investigation asks why something changed. It reports what was observed
// at the time, then tests competing explanations by rerunning the period: with history's
// own luck, under rerolled luck, without each of your acts, and without all of them.
// Observations that cannot be removed and rerun, such as a war, are reported as
// observations only.

export type Question = {
  metric: Metric
  from: number
  to: number
  before: number
  after: number
  label: string
}

const tracked: Metric[] = ['population', 'food', 'faith', 'towns', 'knowledge', 'buildings']

/** The largest changes in the yearly record, most striking first. */
export function notable(w: World, limit = 6): Question[] {
  const a = w.annals ?? []
  const found: (Question & { score: number })[] = []
  for (const metric of tracked)
    for (const span of [1, 3, 10])
      for (let i = span; i < a.length; i++) {
        const before = value(a[i - span], metric),
          after = value(a[i], metric)
        const change = after - before
        if (!change) continue
        const scale = Math.max(Math.abs(before), metric === 'faith' ? 20 : metric === 'towns' ? 1 : 10)
        found.push({
          metric,
          from: a[i - span].day,
          to: a[i].day,
          before,
          after,
          label: describe(metric, before, after, a[i - span].day, a[i].day),
          score: (Math.abs(change) / scale) * (span === 1 ? 1.2 : span === 3 ? 1 : 0.7),
        })
      }
  found.sort((x, y) => y.score - x.score)
  const picked: Question[] = []
  for (const q of found) {
    // One question per metric and period of history.
    if (picked.some((p) => p.metric === q.metric && p.from < q.to && q.from < p.to)) continue
    const { score: _score, ...rest } = q
    picked.push(rest)
    if (picked.length >= limit) break
  }
  return picked
}

const value = (a: Annal, m: Metric) =>
  m === 'population'
    ? a.population
    : m === 'food'
      ? a.food
      : m === 'faith'
        ? Math.round(a.faith)
        : m === 'towns'
          ? a.towns
          : m === 'knowledge'
            ? a.knowledge
            : m === 'buildings'
              ? a.buildings
              : 0

const year = (day: number) => 'Year ' + (Math.floor(day / YEAR) + 1)
export function describe(metric: Metric, before: number, after: number, from: number, to: number) {
  const what = metrics[metric].label.toLowerCase()
  const way = after > before ? 'rose' : 'fell'
  return `Why ${what} ${way} from ${before} to ${after} between ${year(from)} and ${year(to)}`
}

/** A custom question about any metric between two days the timeline has reached. */
export function ask(metric: Metric, from: number, to: number, before: number, after: number): Question {
  return { metric, from, to, before, after, label: describe(metric, before, after, from, to) }
}

export type Observation = { label: string; before: number; during: number }

/** What the record shows for the period, against the same length of time just before it. */
export function observed(w: World, entries: Entry[], q: Question) {
  const acts = entries
    .map((e, index) => ({ e, index }))
    .filter(({ e }) => e.day >= q.from - YEAR && e.day <= q.to && e.kind !== 'chance')
  const a = w.annals ?? []
  const span = Math.max(1, Math.round((q.to - q.from) / YEAR))
  const inside = a.map((x, i) => ({ x, i })).filter(({ x }) => x.day > q.from && x.day <= q.to)
  const outside = a
    .map((x, i) => ({ x, i }))
    .filter(({ x }) => x.day > q.from - span * YEAR && x.day <= q.from)
  const sum = (rows: typeof inside, read: (x: Annal, i: number) => number) =>
    rows.reduce((s, { x, i }) => s + read(x, i), 0)
  const rows: Observation[] = [
    {
      label: 'Births',
      before: sum(outside, (_, i) => yearly(a, i).births),
      during: sum(inside, (_, i) => yearly(a, i).births),
    },
    {
      label: 'Deaths',
      before: sum(outside, (_, i) => yearly(a, i).deaths),
      during: sum(inside, (_, i) => yearly(a, i).deaths),
    },
  ]
  const causes = new Set([...inside, ...outside].flatMap(({ x }) => Object.keys(x.causes)))
  for (const c of causes)
    rows.push({
      label: 'Deaths from ' + c,
      before: sum(outside, (x) => x.causes[c] ?? 0),
      during: sum(inside, (x) => x.causes[c] ?? 0),
    })
  const kinds = {
    society: 'Political and social events',
    nature: 'Natural events',
    divine: 'Divine events',
    discovery: 'Discoveries',
    build: 'Construction',
  } as const
  for (const [k, label] of Object.entries(kinds))
    rows.push({
      label,
      before: sum(outside, (x) => x.kinds[k as keyof typeof kinds] ?? 0),
      during: sum(inside, (x) => x.kinds[k as keyof typeof kinds] ?? 0),
    })
  // Report what changed, largest change first. Unchanged rows say little.
  const changes = rows
    .filter((r) => r.before !== r.during)
    .sort((x, y) => Math.abs(y.during - y.before) - Math.abs(x.during - x.before))
  return { acts, changes, years: span, recorded: inside.length > 0 }
}

export type Probe = {
  kind: 'history' | 'without' | 'none'
  entry?: number
  replicate: number
  trial: Trial
}

/** The reruns an investigation needs, starting from a frame at or before the period. */
export function probes(
  q: Question,
  entries: Entry[],
  start: { day: number; applied: number },
  replicates: number,
  acts: number[]
) {
  const until = { day: q.to, applied: appliedBy(entries, q.to) }
  const base = {
    entries,
    from: start.applied,
    until,
    every: Math.max(1, q.to - start.day),
    at: [q.from],
  }
  const list: Probe[] = []
  for (let r = 0; r < replicates; r++) {
    list.push({ kind: 'history', replicate: r, trial: { ...base, seed: r } })
    for (const entry of acts)
      list.push({ kind: 'without', entry, replicate: r, trial: { ...base, seed: r, skip: [entry] } })
    if (acts.length > 1)
      list.push({ kind: 'none', replicate: r, trial: { ...base, seed: r, skip: acts } })
  }
  return list
}

export type Explanation = {
  kind: 'chance' | 'act' | 'conditions' | 'reproduced'
  title: string
  verdict: 'supported' | 'partly' | 'not supported' | 'untested'
  detail: string
  entry?: number
}

/** Weigh each explanation against the reruns. */
export function explain(q: Question, entries: Entry[], results: (Probe & Outcome)[]): Explanation[] {
  const recorded = q.after - q.before
  let observedChange = recorded
  const change = (o: Outcome) => {
    const at = (day: number) => o.series.find((s) => s.day === day)?.[q.metric]
    const a = at(q.from),
      b = at(q.to)
    return a === undefined || b === undefined ? undefined : b - a
  }
  const same = (d: number | undefined) =>
    d !== undefined &&
    Math.sign(d) === Math.sign(observedChange) &&
    Math.abs(d) >= Math.abs(observedChange) / 2
  const out: Explanation[] = []
  const history = results.filter((r) => r.kind === 'history' && !r.error)
  const own = history.find((r) => r.replicate === 0)
  if (own) {
    const d = change(own)
    // The yearly record rounds opinion, so allow it one point.
    const match = d !== undefined && Math.abs(d - recorded) <= (q.metric === 'faith' ? 1 : 0)
    if (match) observedChange = d
    out.push({
      kind: 'reproduced',
      title: 'The rerun matches the record',
      verdict: match ? 'supported' : 'not supported',
      detail: match
        ? `Replaying the period with history's own luck gave the same change (${fmt(d)}), so the reruns below start from the world as it was.`
        : `Replaying with history's own luck gave ${fmt(d)} instead of ${fmt(observedChange)}. The record may come from an earlier version of OMINUBIS, so treat the tests below with care.`,
    })
  }
  const rerolled = history.filter((r) => r.replicate > 0)
  if (rerolled.length) {
    const k = rerolled.filter((r) => same(change(r))).length
    const n = rerolled.length
    out.push({
      kind: 'chance',
      title: 'Luck',
      verdict: k <= n / 4 ? 'supported' : k < (3 * n) / 4 ? 'partly' : 'not supported',
      detail:
        `With luck rerolled, the change happened again in ${k} of ${n} histories` +
        (k <= n / 4
          ? '. It depended mostly on how events happened to fall.'
          : k < (3 * n) / 4
            ? '. Chance played a large part.'
            : '. It follows from the circumstances, not from luck.'),
    })
  }
  const pairs = (kind: Probe['kind'], entry?: number) => {
    const list: [number, number][] = []
    for (const h of history) {
      const o = results.find(
        (r) => r.kind === kind && r.entry === entry && r.replicate === h.replicate && !r.error
      )
      const a = change(h),
        b = o && change(o)
      if (a !== undefined && b !== undefined) list.push([a, b])
    }
    return list
  }
  const weigh = (list: [number, number][]) => {
    // How much of the change disappears without the act, in each paired history.
    const removed = list.map(([withIt, without]) => (withIt - without) * Math.sign(observedChange || 1))
    const k = removed.filter((x) => x > 0).length
    const s = spread(removed)
    const share = s.mean / Math.max(1, Math.abs(observedChange))
    return { k, n: list.length, share, p: signTest(Math.max(k, list.length - k), list.length) }
  }
  for (const entry of new Set(results.filter((r) => r.kind === 'without').map((r) => r.entry!))) {
    const list = pairs('without', entry)
    const e = entries[entry]
    const skipped = results.find((r) => r.kind === 'without' && r.entry === entry && r.problems.length)
    if (!list.length) {
      out.push({
        kind: 'act',
        entry,
        title: e.title,
        verdict: 'untested',
        detail: 'The reruns without this act did not finish.',
      })
      continue
    }
    const { k, n, share } = weigh(list)
    out.push({
      kind: 'act',
      entry,
      title: `${e.title} (${year(e.day)})`,
      verdict:
        share >= 0.5 && k >= 0.75 * n
          ? 'supported'
          : share >= 0.2 && k >= n / 2
            ? 'partly'
            : 'not supported',
      detail:
        `Without it, the change was ${Math.round(Math.abs(share) * 100)}% ${share >= 0 ? 'smaller' : 'larger'} on average, and smaller in ${k} of ${n} paired histories.` +
        (skipped ? ' Some later acts could not happen without it.' : ''),
    })
  }
  const none = pairs('none')
  if (none.length) {
    const k = none.filter(([, b]) => same(b)).length
    out.push({
      kind: 'conditions',
      title: 'Conditions already in place',
      verdict: k >= 0.75 * none.length ? 'supported' : k >= none.length / 4 ? 'partly' : 'not supported',
      detail: `Without any of your acts in the period, the change still happened in ${k} of ${none.length} histories.`,
    })
  } else if (!results.some((r) => r.kind === 'without')) {
    const k = history.filter((r) => same(change(r))).length
    out.push({
      kind: 'conditions',
      title: 'Conditions already in place',
      verdict:
        k >= 0.75 * history.length ? 'supported' : k >= history.length / 4 ? 'partly' : 'not supported',
      detail: `You did not act during the period. The change happened in ${k} of ${history.length} histories.`,
    })
  }
  const rank = { supported: 0, partly: 1, 'not supported': 2, untested: 3 }
  return out.sort((a, b) =>
    a.kind === 'reproduced' ? -1 : b.kind === 'reproduced' ? 1 : rank[a.verdict] - rank[b.verdict]
  )
}

const fmt = (d: number | undefined) => (d === undefined ? 'nothing' : (d > 0 ? '+' : '') + d)
