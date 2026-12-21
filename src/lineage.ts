import { YEAR, type Person, type World } from './model'
import { speciesOf } from './species'
import { btn, escape as e, ib, icon, num, pct, row, title } from './ui'
import './lineage.css'

function pin(w: World, id: number) {
  return w.tracked?.includes(id)
    ? btn('track:' + id, 'Tracked', 'Check', 'chip active')
    : btn('track:' + id, 'Track', 'Eye', 'chip')
}

export function details(w: World, p: Person): string {
  const species = speciesOf(w, p)
  const color = /^#[\da-f]{6}$/i.test(species.color) ? species.color : 'currentColor'
  const life = p.life
  const controls = `<div class="kin-controls">${btn('family:' + p.id, 'Family tree', 'Sprout', 'chip')}${pin(w, p.id)}</div>
    <button class="line" data-do="species"><i class="kin-swatch" style="background:${color}"></i><span>${e(species.name)}</span>${icon('Dna', 17)}</button>`
  if (!life) return controls
  const metrics = [
    ['Empathy', life.empathy],
    ['Curiosity', life.curiosity],
    ['Sociability', life.sociability],
  ] as const
  const bonds = [...life.bonds]
    .sort((a, b) => Math.abs(b.affinity) - Math.abs(a.affinity))
    .slice(0, 4)
    .map(({ id, affinity }) => {
      const name = w.dead[id]?.name ?? w.people.find((q) => q.id === id)?.name
      if (!name) return ''
      const bond =
        id === p.partner
          ? 'Partner'
          : p.parents.includes(id)
            ? 'Parent'
            : life.children.includes(id)
              ? 'Child'
              : affinity >= 25
                ? 'Friend'
                : affinity <= -25
                  ? 'Rival'
                  : 'Acquaintance'
      const score = (Math.round(affinity) > 0 ? '+' : '') + num(Math.round(affinity) || 0)
      return `<button class="line" data-do="person:${id}">
        ${icon(w.dead[id] ? 'Skull' : 'Users', 16)}<span>${e(name)}<small>${bond} · ${score} affinity</small></span>${icon('ChevronRight', 14)}</button>`
    })
    .join('')
  return (
    controls +
    '<h3>Inner life</h3>' +
    row('Mood', life.mood) +
    (life.grief > 0 ? row('Grieving', num(life.grief) + ' days left') : '') +
    row('Ambition', life.ambition) +
    row('Preferred work', life.preference) +
    (p.job in life.skills ? row(p.job + ' skill', pct(life.skills[p.job])) : '') +
    `<div class="kin-metrics">${metrics
      .map(
        ([label, value]) =>
          `<div><small>${label}</small><b>${pct(value)}</b><meter min="0" max="1" value="${value}" aria-label="${label}"></meter></div>`
      )
      .join('')}</div>` +
    (bonds ? '<h3>Strongest bonds</h3>' + bonds : '')
  )
}

// Build a read-only reverse index once per panel. Archived parents still connect
// branches even in worlds where the afterlife was disabled.
function indexFamily(w: World) {
  const living = new Map(w.people.map((p) => [p.id, p]))
  const children = new Map<number, number[]>()
  const record = (id: number) => living.get(id) ?? w.dead[id]
  function add(id: number, parents: number[]) {
    for (const parent of parents) {
      const ids = children.get(parent)
      if (ids) ids.push(id)
      else children.set(parent, [id])
    }
  }
  for (const p of w.people) add(p.id, p.parents)
  for (const [id, p] of Object.entries(w.dead)) add(Number(id), p.parents)
  const kids = (id: number) => children.get(id) ?? []
  function status(id: number) {
    const p = living.get(id)
    if (p) {
      const age = p.age < YEAR ? 'Under 1' : num(Math.floor(p.age / YEAR)) + ' yr'
      return p.job === 'Child' ? age : age + ' · ' + e(p.job)
    }
    const d = w.dead[id]
    return d ? 'Died in Year ' + num(1 + Math.floor(d.day / YEAR)) : 'Unknown'
  }
  function node(id: number, relation?: string, primary = false) {
    const who = record(id)
    if (!who) return '<small>Unknown</small>'
    const label = primary ? 'Inspect' : 'Family tree of'
    return `<button data-do="${primary ? 'person' : 'family'}:${id}" class="kin-node${primary ? ' kin-root' : ''}" title="${label} ${e(who.name)} · #${id}">
      ${relation ? `<small>${e(relation)}</small>` : ''}
      <strong>${e(who.name)}</strong>
      <small>${living.has(id) ? '' : icon('Skull', 12)}${status(id)}</small>
    </button>`
  }
  // Multiple lines can converge. Each descendant counts once at the nearest generation.
  function lineage(id: number) {
    const seen = new Set([id])
    let generation = [id],
      depth = 0,
      alive = 0
    const recent: number[] = []
    while (generation.length) {
      const next = []
      for (const parent of generation) {
        for (const child of kids(parent)) {
          if (seen.has(child)) continue
          seen.add(child)
          next.push(child)
          if (living.has(child)) {
            alive++
            recent.push(child)
          }
        }
      }
      if (next.length) depth++
      generation = next
    }
    return { total: seen.size - 1, depth, alive, recent: recent.slice(-2) }
  }
  return { living, record, kids, status, node, lineage }
}

export function family(w: World, id: number): string {
  const { living, record, kids, node, lineage } = indexFamily(w)
  const head = title('Family tree', 'Sprout')
  const who = record(id)
  if (!who) return head + '<p>No family record here.</p>' + btn('people', 'People', 'Users', 'line')
  const partner = (living.get(id) ?? w.souls.find((p) => p.id === id))?.partner
  const { total, depth, alive } = lineage(id)
  const branches = who.parents
    .map((parent) => {
      const grandparents = record(parent)?.parents ?? []
      return `<div class="kin-parent">
        ${grandparents.length ? `<div class="kin-elders">${grandparents.map((gp) => node(gp, 'Grandparent')).join('')}</div>` : ''}
        ${node(parent, 'Parent')}</div>`
    })
    .join('')
  const descendants = kids(id)
    .map((child) => {
      const grandchildren = kids(child)
      const leaves = grandchildren
        .slice(0, 6)
        .map((gc) => node(gc, 'Grandchild'))
        .join('')
      return `<div class="kin-branch">${node(child, 'Child')}
      ${leaves ? `<div class="kin-leaves">${leaves}</div>` : ''}
      ${grandchildren.length > 6 ? btn('family:' + child, 'See all ' + num(grandchildren.length) + ' children', 'ChevronRight', 'line') : ''}
      </div>`
    })
    .join('')
  return (
    head +
    `<div class="kin-controls">${btn('tracked', 'Tracked lives', 'Eye', 'chip')}${pin(w, id)}</div>
    <p>Choose a relative to follow their branch. Open the gold card to inspect ${e(who.name)}.</p>
    <div class="kin-metrics"><div><b>${num(total)}</b><small>${total === 1 ? 'Descendant' : 'Descendants'}</small></div><div><b>${num(alive)}</b><small>Living</small></div><div><b>${num(depth)}</b><small>${depth === 1 ? 'Generation' : 'Generations'}</small></div></div>
    ${branches ? `<div class="kin-parents">${branches}</div>` : '<small class="kin-origin">No recorded parents</small>'}
    <div class="kin-pair">${node(id, 'Inspect', true)}${partner ? node(partner, living.has(id) ? 'Partner' : 'Partner at death') : ''}</div>
    ${descendants ? `<div class="kin-children">${descendants}</div>` : '<p>No children recorded.</p>'}` +
    btn('people', 'Find another person', 'Search', 'line')
  )
}

export function tracked(w: World): string {
  const { living, record, kids, lineage, node, status } = indexFamily(w)
  const pins = new Set(w.tracked)
  const cards = [...pins]
    .map((id) => {
      const who = record(id)
      if (!who) return ''
      const { total, alive, recent } = lineage(id)
      return `<section class="kin-tracked">
      <div><button class="line" data-do="person:${id}">${icon(living.has(id) ? 'Eye' : 'Skull', 17)}<span>${e(who.name)}<small>${status(id)}</small></span>${icon('ChevronRight', 14)}</button>
      ${ib('track:' + id, 'Stop tracking ' + e(who.name), 'X', '', 16)}</div>
      ${recent.length ? `<small>${alive === 1 ? 'Living descendant' : 'Living descendants'}</small><div class="kin-pair">${recent.map((n) => node(n)).join('')}</div>` : ''}
      ${btn('family:' + id, 'Family tree · ' + (total ? num(alive) + ' of ' + num(total) + ' living' : 'No descendants'), 'Sprout', 'line')}
    </section>`
    })
    .join('')
  const suggestions = w.people
    .filter((p) => !pins.has(p.id))
    .sort((a, b) => kids(b.id).length - kids(a.id).length || b.age - a.age)
    .slice(0, 3)
    .map(
      (p) =>
        `<div class="kin-suggest"><button class="line" data-do="person:${p.id}"><span>${e(p.name)}<small>${status(p.id)} · ${kids(p.id).length === 1 ? '1 child' : num(kids(p.id).length) + ' children'}</small></span></button>${pin(w, p.id)}</div>`
    )
    .join('')
  return (
    title('Tracked lives', 'Eye') +
    (cards ||
      '<p>Track someone to revisit their life and follow their descendants, even after death.</p>') +
    (suggestions ? '<h3>Track a life</h3>' + suggestions : '') +
    btn('people', 'Find people', 'Search', 'line')
  )
}
