import { copyWorld, coordinates, tile, type World, type Point, type Genes } from './model'
import { createSpecies, human, speciesRanges, foodFactor, type Species } from './species'
import { landing, POPULATION_LIMIT } from './people'
import { advance, localTemperature } from './sim'
import { comparison } from './panels'
import { title, icon, btn, escape as e, row, num, pct } from './ui'

export type Draft = { kind: Species; count: number; point: Point }
export function draft(w: World, target: Point): Draft {
  const kind = { ...human, color: '#74d3bc', name: 'Sylvan' }
  let i = 1
  while (w.species?.some((s) => s.name.toLowerCase() === kind.name.toLowerCase()))
    kind.name = 'Sylvan ' + ++i
  const site = tile(w, landing(w, target) ?? w.villages[0])!
  return {
    kind,
    count: Math.min(2, Math.max(0, POPULATION_LIMIT - w.people.length)),
    point: { x: site.x, z: site.z },
  }
}

function location(w: World, p: Point) {
  const t = tile(w, p)!
  const address = w.config.planet ? coordinates(w, p) : t.x + ', ' + t.z
  return address + ' · ' + (t.biome ?? 'land') + ' · ' + num(localTemperature(w, t.h, t.z, t.x)) + '°C'
}

export function editor(w: World, { kind, count, point }: Draft) {
  const fields: [keyof typeof speciesRanges, string, string?][] = [
    ['lifespan', 'Lifespan', ' yr'],
    ['fertility', 'Fertility'],
    ['metabolism', 'Metabolism'],
    ['resistance', 'Disease resistance'],
    ['strength', 'Strength'],
    ['stature', 'Stature'],
    ['speed', 'Movement'],
    ['sleep', 'Sleep need'],
    ['comfort', 'Thermal shift', '°C'],
  ]
  const slider = ([k, name, unit = '×']: (typeof fields)[number]) => {
    const [min, max] = speciesRanges[k]
    const value =
      k in kind.genes
        ? kind.genes[k as keyof Genes]
        : kind[k as 'speed' | 'stature' | 'sleep' | 'comfort']
    return `<label class="slider">${name}<output>${value}${unit}</output><input type="range" name="${k}" min="${min}" max="${max}" value="${value}" step="${k === 'lifespan' || k === 'comfort' ? 1 : 0.05}" data-unit="${unit}"></label>`
  }
  const census = [human, ...(w.species ?? [])]
    .map((s) => {
      const members = w.people.filter((p) => (p.species ?? 0) === s.id)
      const c = /^#[\da-f]{6}$/i.test(s.color) ? s.color : '#ffffff'
      const name = `<i class="kin-swatch" style="background:${c}"></i>${e(s.name)} · ${num(members.length)}`
      return members.length
        ? `<button class="chip" data-do="person:${members[0].id}" title="Visit a living member">${name}${icon('ArrowRight', 13)}</button>`
        : `<small>${name}</small>`
    })
    .join('')
  const room = POPULATION_LIMIT - w.people.length
  return (
    title('Species', 'Dna') +
    `<div class="flex census">${census}</div>
 <h3>Create a species</h3><small class="accent">${location(w, point)}</small>
 <p>Founders arrive on land near your target. Individual genes vary around your design. Only members of the same species can have children together.</p>
 <form id="speciesForm">
 <div class="species-name"><label>Name<input name="speciesName" value="${e(kind.name)}" maxlength="32" required></label>
 <label>Skin<input type="color" name="color" value="${kind.color}"></label>
 <label>Founders<input type="number" name="count" value="${count}" min="1" max="${room}" required></label></div>
 <div class="duo">${fields.map(slider).join('')}<div class="ration"><small>Adult food demand</small><b id="ration">${ration(kind)}</b></div></div>
 <div class="checks"><label class="slider">Appetite<output>${kind.appetite ?? 1}×</output><input type="range" name="appetite" min="0" max="3" step="0.05" value="${kind.appetite ?? 1}" data-unit="×"></label>
 <label class="check"><input type="checkbox" name="flight" ${kind.flight ? 'checked' : ''}>Natural flight</label>
 <label class="check"><input type="checkbox" name="amphibious" ${kind.amphibious ? 'checked' : ''}>Amphibious</label>
 <label class="slider">Need for company<output>${kind.company ?? 1}×</output><input type="range" name="company" min="0" max="3" step="0.25" value="${kind.company ?? 1}" data-unit="×"></label>
 <label class="check"><input type="checkbox" name="sunlight" ${kind.sunlight ? 'checked' : ''}>Feeds on sunlight</label>
 <label class="check"><input type="checkbox" name="moist" ${kind.moist ? 'checked' : ''}>Dries out without water</label></div>
 <small>Positive thermal shifts favor heat. Speed, wakefulness and larger bodies cost food. Maturity is 18 for all species.</small>
 <p id="speciesError" role="alert" class="accent">${!room ? 'No room remains for new founders.' : ''}</p>
 <div class="actions">${btn('close', 'Cancel', undefined, 'chip')}<button class="gold" ${room ? '' : 'disabled'}>${icon('Sparkles')}Preview creation</button></div></form>`
  )
}
export function ration(kind: Species) {
  return pct(foodFactor(kind) * kind.genes.metabolism * (kind.appetite ?? 1)) + ' of human'
}
export function readDesign(form: HTMLFormElement, point: Point): Draft {
  const data = new FormData(form)
  const val = (k: string) => Number(data.get(k))
  return {
    point,
    count: val('count'),
    kind: {
      id: 0,
      name: String(data.get('speciesName')).trim(),
      color: String(data.get('color')),
      speed: val('speed'),
      sleep: val('sleep'),
      comfort: val('comfort'),
      stature: val('stature'),
      ...(val('appetite') !== 1 && { appetite: val('appetite') }),
      ...(data.has('flight') && { flight: true }),
      ...(data.has('amphibious') && { amphibious: true }),
      ...(val('company') !== 1 && { company: val('company') }),
      ...(data.has('sunlight') && { sunlight: true }),
      ...(data.has('moist') && { moist: true }),
      genes: {
        lifespan: val('lifespan'),
        strength: val('strength'),
        fertility: val('fertility'),
        resistance: val('resistance'),
        metabolism: val('metabolism'),
      },
    },
  }
}

export function previewSpecies(w: World, { kind, count, point }: Draft) {
  const changed = copyWorld(w),
    baseline = copyWorld(w)
  createSpecies(changed, kind, count, point)
  const id = changed.species!.length,
    days = changed.people.length > 600 ? 7 : 30
  advance(changed, days)
  advance(baseline, days)
  const living = changed.people.filter((p) => p.species === id)
  return (
    title('Create ' + kind.name, 'Dna') +
    `<p>${num(count)} founders at ${location(w, point)}</p>` +
    row('Adult food demand', ration(kind)) +
    row('Living after ' + days + ' days', living.length) +
    `<h3>Estimate after ${days} days</h3>` +
    comparison(baseline, changed) +
    `<p>Both futures use the current conditions. Food and shelter are shared. New arrivals may increase hunger or contribute labor.</p>
 ${kind.genes.lifespan < 30 ? '<p class="accent">Founders start at ages 18–25. This lifespan may cause immediate old-age decline.</p>' : ''}
 ${count === 1 || !kind.genes.fertility ? '<p class="accent">This group cannot reproduce on its own.</p>' : ''}
 <div class="actions">${btn('edit-species', 'Edit', 'Pencil', 'chip')}${btn('close', 'Cancel', undefined, 'chip')}${btn('introduce', 'Confirm', 'Check', 'gold')}</div>`
  )
}
