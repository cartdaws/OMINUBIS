import { YEAR, type World } from './model'
import { contrasts, phrase, type Design, type Result } from './experiment'
import type { Explanation, Observation, Question } from './inquiry'
import type { Entry } from './journal'
import { metricNames, metrics, spread, type Metric } from './trials'
import { btn, date, escape as e, icon, num, title } from './ui'

// Pages for experiments and investigations. They only draw; main.ts runs the trials.

export type Lab = {
  design: Design
  day: number
  /** The timeline and moment the runs started from, for keeping one as a branch. */
  from: { id: string; applied: number; day: number }
  results: Result[]
  total: number
  started: number
  finished?: number
}

const lengths: [number, string][] = [
  [30, 'A month'],
  [YEAR, 'A year'],
  [5 * YEAR, 'Five years'],
  [20 * YEAR, 'Twenty years'],
]
const verdicts = {
  clear: 'Clear',
  likely: 'Likely',
  unclear: 'Unclear',
  none: 'No difference',
} as const
const signed = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + num(Math.abs(n))

/** The experiment form, a run in progress, or its results. */
export function lab(w: World, run: Lab | undefined, last: string[]) {
  const form =
    `<p class="hint">Run the world forward from now several times: once doing nothing, and once for each act you try. Every act faces the same rerolls of luck, so each comparison is paired. Nothing here touches your world unless you keep one of the histories.</p>` +
    [1, 2, 3]
      .map(
        (i) =>
          `<label class="field">Act ${i}<input id="arm${i}" placeholder="${i === 1 ? 'Give everyone unlimited food' : i === 2 ? 'Let everyone fly' : 'Optional'}" value="${e(last[i - 1] ?? '')}"></label>`
      )
      .join('') +
    `<div class="flex"><label class="field">How long<select id="lab-days">${lengths
      .map(
        ([d, l]) =>
          `<option value="${d}"${d === (run?.design.days ?? YEAR) ? ' selected' : ''}>${l}</option>`
      )
      .join('')}</select></label><label class="field">Histories each<select id="lab-reps">${[3, 6, 10]
      .map((n) => `<option${n === (run?.design.replicates ?? 6) ? ' selected' : ''}>${n}</option>`)
      .join('')}</select></label></div>` +
    `<div class="flex">${btn('lab-run', 'Run the comparison', 'FlaskConical', 'gold')}${run && !run.finished ? btn('lab-stop', 'Stop', 'X', 'chip') : ''}</div>`
  return (
    title('Compare possible acts', 'FlaskConical') + form + (run ? progress(run) + results(run) : '')
  )
}

function progress(run: Lab) {
  const done = run.results.length
  if (run.finished)
    return `<p class="hint" id="lab-progress">${num(done)} histories of ${lengths.find(([d]) => d === run.design.days)?.[1].toLowerCase() ?? num(run.design.days) + ' days'} from ${date(run.day)}, in ${Math.max(1, Math.round((run.finished - run.started) / 1000))} s.</p>`
  return `<p class="hint" id="lab-progress">Running ${num(done)} of ${num(run.total)} histories…</p><div class="meter"><i style="width:${Math.round((100 * done) / Math.max(1, run.total))}%"></i></div>`
}

function results(run: Lab) {
  if (!run.finished) return ''
  const d = run.design
  const failed = run.results.filter((r) => r.error)
  const all = contrasts(d, run.results)
  let html = ''
  for (let arm = 1; arm < d.arms.length; arm++) {
    const label = d.arms[arm].label
    const errors = failed.filter((r) => r.arm === arm)
    const list = all.filter((c) => c.arm === arm)
    const shown = list.filter((c) => c.verdict !== 'none')
    const same = list
      .filter((c) => c.verdict === 'none')
      .map((c) => metrics[c.metric].label.toLowerCase())
    html +=
      `<h3>${e(label)}</h3>` +
      (errors.length === d.replicates
        ? `<p class="hint">This act could not be done: ${e(errors[0].error)}</p>`
        : (shown.length
            ? `<table class="contrast"><thead><tr><th>At the end</th><th>Nothing done</th><th>With the act</th><th>Change</th><th>Finding</th></tr></thead><tbody>${shown
                .sort((a, b) => order(a.verdict) - order(b.verdict))
                .map(
                  (c) =>
                    `<tr class="${c.verdict}" title="${e(phrase(c, label))}"><td>${metrics[c.metric].label}</td><td>${num(c.control.mean)}</td><td>${num(c.value.mean)}</td><td>${signed(c.difference.mean)}</td><td>${verdicts[c.verdict]}</td></tr>`
                )
                .join('')}</tbody></table>`
            : '') +
          (same.length ? `<p class="hint">No difference in ${same.join(', ')}.</p>` : '') +
          lead(
            list.filter((c) => c.verdict === 'clear' || c.verdict === 'likely'),
            label
          ) +
          (errors.length
            ? `<p class="hint">${errors.length} of the histories failed: ${e(errors[0].error)}</p>`
            : '') +
          `<div class="flex">${btn('lab-keep:' + arm, 'Keep this history as a branch', 'GitBranch', 'chip')}</div>`)
  }
  const control = run.results.filter((r) => r.arm === 0 && !r.error)
  if (control.length) {
    const pop = spread(control.map((r) => r.series.at(-1)!.population))
    html += `<h3>${e(d.arms[0].label)}</h3><p class="hint">Population ended between ${num(pop.min)} and ${num(pop.max)} in ${control.length} histories with nothing done. That range is what luck alone does.</p><div class="flex">${btn('lab-keep:0', 'Keep this history as a branch', 'GitBranch', 'chip')}</div>`
  }
  return html
}

const order = (v: keyof typeof verdicts) => ['clear', 'likely', 'unclear', 'none'].indexOf(v)
function lead(list: ReturnType<typeof contrasts>, label: string) {
  const top = list[0]
  return top
    ? `<p class="finding">${icon('Microscope', 16)}<span>${e(phrase(top, label))}</span></p>`
    : ''
}

export type Inquiry = {
  q: Question
  observed: {
    acts: { e: Entry; index: number }[]
    changes: Observation[]
    years: number
    recorded: boolean
  }
  total: number
  done: number
  explanations?: Explanation[]
  error?: string
}

/** Questions the record raises, or one being investigated. */
export function inquiry(w: World, questions: Question[], current?: Inquiry) {
  const head =
    title('Ask why something changed', 'Microscope') +
    `<p class="hint">Pick a change from the yearly record. The record shows what happened at the time. Then the period is rerun with history's own luck, with rerolled luck, without each of your acts, and without all of them, to weigh the explanations against each other.</p>`
  if (!current) {
    if (!questions.length)
      return (
        head +
        `<p class="hint">Nothing has changed enough to ask about yet. The record is written once a year. ${w.annals?.length ? '' : 'The first entry comes at the end of this year.'}</p>`
      )
    return (
      head +
      `<div class="questions">${questions.map((q, i) => btn('ask:' + i, q.label + '?', 'Search', 'chip wide')).join('')}</div>`
    )
  }
  const o = current.observed
  const rows = o.changes
    .slice(0, 8)
    .map((r) => `<tr><td>${e(r.label)}</td><td>${num(r.before)}</td><td>${num(r.during)}</td></tr>`)
    .join('')
  return (
    head +
    `<h3>${e(current.q.label)}?</h3>` +
    `<h4>What the record shows</h4>` +
    (o.recorded
      ? (rows
          ? `<table class="contrast"><thead><tr><th></th><th>${o.years === 1 ? 'Year before' : `${o.years} years before`}</th><th>During</th></tr></thead><tbody>${rows}</tbody></table>`
          : '<p class="hint">Nothing else in the record changed.</p>') +
        (o.acts.length
          ? `<p class="hint">Your acts in or just before the period: ${o.acts.map(({ e: x }) => `${e(x.title)} (${date(x.day)})`).join('; ')}.</p>`
          : '<p class="hint">You did not act in or just before the period.</p>')
      : '<p class="hint">This period comes before the yearly record began.</p>') +
    `<h4>Explanations, tested</h4>` +
    (current.error
      ? `<p class="hint">${e(current.error)}</p>`
      : current.explanations
        ? current.explanations
            .map(
              (x) =>
                `<div class="explain ${x.verdict.replace(' ', '-')}"><b>${e(x.title)}</b><span class="verdict">${x.verdict}</span><p>${e(x.detail)}</p></div>`
            )
            .join('')
        : `<p class="hint" id="lab-progress">Rerunning ${num(current.done)} of ${num(current.total)} histories…</p><div class="meter"><i style="width:${Math.round((100 * current.done) / Math.max(1, current.total))}%"></i></div>`) +
    `<div class="flex">${btn('inquire', 'Other questions', 'ChevronLeft', 'chip')}</div>`
  )
}

export const metricLabel = (m: Metric) => metrics[m].label
export { metricNames }
