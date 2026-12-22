import { YEAR, type World } from './model'
import type { Timeline } from './journal'
import type { Keeper } from './timelines'
import type { SaveInfo } from './storage'
import { btn, date, escape as e, ib, icon, num, title } from './ui'

const year = (d: number) => 1 + Math.floor(d / YEAR)
const size = (bytes: number) =>
  bytes > 1e9
    ? (bytes / 1e9).toFixed(1) + ' GB'
    : bytes > 1e6
      ? Math.round(bytes / 1e6) + ' MB'
      : Math.round(bytes / 1e3) + ' KB'

/** The timeline tree, the saves from earlier releases, and storage use. */
export function worlds(k: Keeper, w: World, saves: SaveInfo[], usage?: { used: number; quota: number }) {
  const current = k.timeline
  const lineageIds = new Set<string>()
  for (let t: Timeline | undefined = current; t; t = k.book.find((x) => x.id === t!.parent))
    lineageIds.add(t.id)
  const node = (t: Timeline, depth: number): string => {
    const here = t.id === current?.id
    const acts = t.entries.length
    const span = t.parent ? `Split in ${date(t.fork ?? 0)}` : `Began ${date(0)}`
    const removable = !lineageIds.has(t.id)
    return (
      `<div class="timeline${here ? ' current' : ''}" style="--depth:${Math.min(depth, 6)}">
        <div class="tl-head">${icon(t.parent ? 'GitBranch' : 'Globe')}<span><b>${e(t.label)}</b><small>${span} · reached ${date(t.head.day)} · ${num(t.head.population)} people · ${acts} act${acts === 1 ? '' : 's'}${here ? ' · you are here' : ''}</small></span></div>
        <div class="flex tl-tools">${btn('goto:' + t.id, here && !k.past(w) ? 'Latest' : 'Go to latest', 'CircleArrowRight', 'chip')}<label class="tl-year">Year <input id="year-${t.id}" type="number" min="1" max="${year(t.head.day)}" value="${year(here ? w.day : t.head.day)}"></label>${ib('date:' + t.id, 'Go to this year', 'ArrowRight')}${removable ? ib('drop:' + t.id, 'Delete this timeline', 'Trash2') : ''}</div>
      </div>` +
      k
        .children(t.id)
        .sort((a, b) => (a.fork ?? 0) - (b.fork ?? 0))
        .map((c) => node(c, depth + 1))
        .join('')
    )
  }
  const roots = k.book.filter((t) => !t.parent || !k.book.some((p) => p.id === t.parent))
  // The current world first, then the most recently made.
  roots.sort(
    (a, b) => (lineageIds.has(b.id) ? 1 : 0) - (lineageIds.has(a.id) ? 1 : 0) || b.created - a.created
  )
  const ahead = k.ahead.length
  const status = k.past(w)
    ? `<div class="notice">${icon('History')}<p>You are replaying ${e(current.label)} in ${date(w.day)}. ${ahead ? `${ahead} recorded act${ahead === 1 ? '' : 's'} will happen again on ${ahead === 1 ? 'its day' : 'their days'}.` : 'History will unfold as it did.'} Doing anything new starts a branch.</p>${btn('fork', 'Branch here', 'GitBranch', 'chip')}</div>`
    : ''
  return (
    title('Worlds & timelines', 'Globe') +
    `<p>${e(w.config.name)} · ${date(w.day)} · ${w.people.length} people</p><div class="duo">${btn('new', 'New world', 'Plus', 'gold')}${btn('time', 'Time travel', 'History', 'chip')}</div>` +
    status +
    `<h3>Timelines</h3><p class="hint">Every act you take is recorded. Go back to any year and history replays exactly, your acts included, until you do something different. Then a branch begins and both histories are kept.</p><div class="tree">${roots.map((r) => node(r, 0)).join('')}</div>` +
    `<div class="flex">${btn('prune', 'Thin out old moments', 'Scissors', 'chip')}<small>${usage ? `Using ${size(usage.used)} of ${size(usage.quota)} on this device.` : ''}</small></div>` +
    `<h3>Named saves</h3><div class="flex"><input id="savename" maxlength="50" placeholder="Save name" value="${e(w.config.name)}">${btn('save', 'Save', 'Save', 'chip')}</div>` +
    (saves
      .map(
        (s) =>
          `<div class="flex"><button class="line" data-do="load:${s.id}">${icon('Globe')}<span>${e(s.label)}<small>${date(s.day)} · ${s.population} people</small></span>${icon('ChevronRight')}</button>${ib('compare:' + s.id, 'Compare with current world', 'History')}${ib('delete:' + s.id, 'Delete save', 'Trash2')}</div>`
      )
      .join('') || '<p>No named saves yet.</p>')
  )
}
