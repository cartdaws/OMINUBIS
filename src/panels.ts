import { soulLines } from './beyondUI'
import {
  btn,
  ib,
  icon,
  row,
  command,
  escape as e,
  title,
  pct,
  num,
  food,
  faith,
  date,
  eventIcons,
} from './ui'
import { details } from './lineage'
import { styles } from './eras'
import { foodFactor, speciesOf } from './species'
import {
  coordinates,
  tile,
  YEAR,
  type Selection,
  type Building,
  type World,
  type Config,
  type Village,
  type Person,
} from './model'
import { marine, natural, seabed, shelf } from './biology'
import { beliefs, embodiment } from './divinityUI'
import { embodied } from './presence'
import { airAt, decrees } from './decree'
import { localTemperature } from './sim'
import { progression } from './divine'
import type { SaveInfo } from './storage'
import {
  circumstances,
  civilizations,
  lawsOfNature,
  powerTabs,
  report,
  tabs,
  type Page,
  type TownTab,
} from './civilizationUI'

const names = ['Amarune', 'Thalassa', 'Caelum', 'Nivara', 'Solenne', 'Eryndor', 'Aster', 'Galene']
export function fresh() {
  return {
    name: names[Math.floor(Math.random() * names.length)],
    seed: Math.random().toString(36).slice(2, 10),
  }
}
/** Starting biology. Societies are left to work out what it means for them. */
function premises(c: Config) {
  const n = { ...natural, ...c.nature }
  const check = (k: string, label: string, on: boolean) =>
    `<label class="check"><input type="checkbox" name="${k}" ${on ? 'checked' : ''}>${label}</label>`
  return `<h3>Human nature</h3><div class="duo"><label>Appetite<select name="appetite">${[
    [1, 'Natural'],
    [0, 'No need to eat'],
    [0.5, 'Half'],
    [2, 'Double'],
  ]
    .map(([v, name]) => `<option value="${v}" ${v === n.appetite ? 'selected' : ''}>${name}</option>`)
    .join(
      ''
    )}</select></label><div class="checks">${check('abundance', 'Unlimited food', n.abundance)}${check('flight', 'Natural flight', n.flight)}${check('amphibious', 'Amphibious life', n.amphibious)}</div><label>Company<select name="company">${[
    [1, 'Natural'],
    [0, 'Solitary'],
    [2, 'Craves company'],
  ]
    .map(([v, name]) => `<option value="${v}" ${v === n.company ? 'selected' : ''}>${name}</option>`)
    .join(
      ''
    )}</select></label><div class="checks">${check('sunlight', 'Feeds on sunlight', n.sunlight)}${check('moist', 'Dries out without water', n.moist)}</div></div>`
}
export function genesis(c: Config) {
  function range(
    k: keyof Config,
    label: string,
    min: number,
    max: number,
    step = 1,
    scale = 1,
    unit = ''
  ) {
    const v = Number(c[k]) * scale
    return `<label class="slider">${label}<output>${Math.round(v)}${unit}</output><input name="${k}" type="range" min="${min}" max="${max}" value="${v}" step="${step}" data-unit="${unit}"></label>`
  }
  return (
    title('Create a world', 'Globe') +
    `<form id="genesis">
 <div class="duo"><label>World name<input name="name" maxlength="24" required value="${e(c.name)}"></label><label>Seed<div class="flex"><input name="seed" maxlength="40" required value="${e(c.seed)}">${ib('random', 'Random seed', 'Shuffle', 'chip')}</div></label></div>
 <h3>Origins</h3><div class="flex presets">${[0, 1, 2, 144].map((n, i) => btn('preset:' + n, ['Empty', 'Solo', 'First pair', 'Villages'][i], (['Globe', 'Sprout', 'Heart', 'House'] as const)[i], 'chip' + (n === c.population ? ' active' : ''))).join('')}</div>
 <div class="duo"><label>Population<input name="population" type="number" min="0" max="2000" required value="${c.population}"></label><label>Settlement<select name="start"><option value="wild">Wilderness</option><option value="village" ${c.start === 'village' ? 'selected' : ''}>Established</option></select></label></div>
 <p id="origins"></p>
 <div class="duo"><label>Planet grid<select name="size">${[256, 384, 512].map((v, i) => `<option value="${v}" ${c.size === v ? 'selected' : ''}>${['Small', 'Medium', 'Large'][i]} · ${v} × ${v / 2}</option>`).join('')}</select></label>
 <label>Godhood<select name="mode"><option value="free">Unlimited</option><option value="progression" ${c.mode === 'progression' ? 'selected' : ''}>Progression</option></select></label></div>
 <h3>Land & climate</h3><div class="duo">${range('water', 'Ocean target', 15, 80, 1, 100, '%')}${range('mountains', 'Mountains', 0, 100, 1, 100, '%')}${range('forest', 'Forest density', 0, 100, 1, 100, '%')}${range('temperature', 'Temperature', -10, 40, 1, 1, '°C')}${range('rain', 'Rainfall', 0, 200, 5, 100, '%')}${range('oxygen', 'Oxygen', 10, 45, 1, 1, '%')}<label>Natural disasters<select name="unrest">${[
   [1, 'Ordinary'],
   [0, 'Never'],
   [5, 'Violent'],
 ]
   .map(
     ([v, name]) => `<option value="${v}" ${(c.unrest ?? 0) === v ? 'selected' : ''}>${name}</option>`
   )
   .join('')}</select></label></div>
 ${premises(c)}
 <p>Progression unlocks powers at one and five births. Unlimited grants all powers immediately.</p>
 <div class="actions">${btn('worlds', 'Back', 'ChevronLeft', 'chip')}<button class="gold">${icon('Sparkles')}Create world</button></div></form>`
  )
}

/** Things to try first, each a single tap away. */
export function news() {
  const tries: [string, string, string][] = [
    ['Found a town here', 'Found a town', 'Settlers, homes and farms appear on open ground nearby.'],
    ['Walk among them', 'Live as a human', 'Get a body that eats, sleeps, ages and can die.'],
    ['Manifest here', 'Appear in the sky', 'Those nearby see you. The rest hear rumors.'],
    [
      'Proclaim: Share what you have',
      'Teach them something',
      'Then open Faith to see what each person thought you meant.',
    ],
    [
      'Stop rainfall in the tropics for 2 years',
      'Dry out the tropics',
      'Decrees can cover one region and end on their own.',
    ],
    [
      'Set oxygen in the tropics to 12% for 1 year',
      'Thin the air over the tropics',
      'Only the people and forests there will feel it.',
    ],
    ['Let humanity fly', 'Give everyone wings', 'See how towns and trade change over the years.'],
    [
      'Let humanity live from the sea',
      'Let people live underwater',
      'Give it a few years and they build on the seabed.',
    ],
    [
      'Erupt a volcano here',
      'Raise a volcano',
      'Lava runs downhill for weeks. Years later, its soil is the richest there is.',
    ],
    ['tsunami', 'Send a tsunami', 'Or a hurricane, a meteor, acid rain, or anything else you can name.'],
  ]
  return (
    title('New things to try', 'Feather') +
    '<p>Type what you want in your own words. “Place a town”, “make it snow” and “skip 10 years” all work, and spelling slips are fine. You always see a preview first.</p><p>New in 0.6: disasters. Name any you like, even “tornado of teapots”. People run, shelter, mourn and rebuild as they see fit. New worlds bring disasters of their own, which you can turn off under Powers, Disasters.</p><p>The land has been remade: smooth coasts, winding rivers in their valleys, and towns on dry ground. Your saved worlds keep the land they had.</p><p>The world has been repainted, cube by cube: pixel textures, lantern light, golden evenings and people dressed for their work.</p><p>New in 0.5: history is a tree of timelines. Go back to any year, act differently and a branch begins. Under History, compare possible acts side by side or ask why something changed. Under Faith, decide what follows death. Walk among them and steer your body in first person.</p><p>Time now runs on a real clock. At 1s a second passes each second and people walk at their own pace all day; 1m, 1h, 1d and 1w run faster. The dial shows the hour, and night falls when it should.</p><p>People find their way around houses, cliffs and water, keep to roads and cross only on bridges.</p><p>Towns decide for themselves whether to go to war, and remember what it cost them. Open a town to see why.</p>' +
    tries
      .map(
        ([say, name, about]) =>
          `<button type="button" class="line power" data-do="cmd:${e(say)}"><span>${name}<small>${about}</small></span>${icon('ChevronRight', 15)}</button>`
      )
      .join('')
  )
}
export function graph(w: World, k: 'population' | 'food' | 'faith' = 'population') {
  const values = w.history.slice(-180).map((s) => s[k])
  const min = Math.min(...values, 0),
    max = Math.max(...values, 1)
  if (values.length < 2) return '<p>The first trend line appears after five days.</p>'
  const points = values
    .map((v, i) => `${(300 * i) / (values.length - 1)},${58 - ((v - min) / (max - min)) * 54}`)
    .join(' ')
  return `<svg viewBox="0 0 300 60" class="plot" aria-label="${e(k)} from ${num(values[0])} to ${num(values.at(-1)!)}"><polygon points="0,60 ${points} 300,60" fill="#b9d3ff1a"/><polyline points="${points}" fill="none" stroke="#b9d3ff" stroke-width="1.6"/></svg><small>Last ${(values.length - 1) * 5} days · Range ${num(Math.min(...values))} to ${num(Math.max(...values))}</small>`
}
const residents = (w: World, id: number) => w.people.filter((p) => p.village === id)
const personName = (w: World, id: number) =>
  w.people.find((p) => p.id === id)?.name ?? w.dead[id]?.name ?? 'Unknown'
const personLink = (w: World, id: number) =>
  btn('person:' + id, personName(w, id), w.dead[id] ? 'Skull' : 'Users', 'chip')
export function overview(w: World, metric: 'population' | 'food' | 'faith') {
  return (
    title(w.config.name, 'Globe') +
    `<small>${date(w.day)} · Seed ${e(w.config.seed)}</small><div class="flex">${btn('new', 'New world', 'Plus', 'chip')}${btn('worlds', 'Saves', 'Save', 'chip')}</div><h3>Trends</h3><div class="flex">${(['population', 'food', 'faith'] as const).map((k) => btn('metric:' + k, k === 'population' ? 'People' : k === 'food' ? 'Food' : 'Opinion', undefined, 'chip' + (metric === k ? ' active' : ''))).join('')}</div>` +
    graph(w, metric) +
    (w.config.planet ? row('Planet grid', w.config.size + ' × ' + w.config.size / 2) : '') +
    row('Population', w.people.length) +
    row('Living species', new Set(w.people.map((p) => p.species ?? 0)).size) +
    row('Births / deaths', w.births + ' / ' + w.deaths) +
    row('Food in stores', num(food(w))) +
    row('Mean divine opinion', num(faith(w)) + ' (−100 to 100)') +
    row('Afterlife', w.afterlife ? 'Open' : 'Closed') +
    row('Souls preserved', w.souls.length) +
    (civilizations(w) ||
      '<h3>Settlements</h3>' +
        w.villages
          .map((v) =>
            btn(
              'village:' + v.id,
              v.name + ' · ' + residents(w, v.id).length + ' people',
              'House',
              'line'
            )
          )
          .join('')) +
    lawsOfNature(w) +
    '<h3>Environment</h3>' +
    row(
      w.config.planet ? 'Climate baseline' : 'Lowland temperature',
      num(w.config.planet ? w.temperature : localTemperature(w)) + '°C'
    ) +
    row('Atmospheric oxygen', w.oxygen + '%') +
    row('Rainfall', w.rain + '×') +
    row('Disease', w.disease ? 'Present' : 'Absent') +
    row('Forests', num(w.tiles.reduce((a, b) => a + b.trees, 0)) + ' trees') +
    w.rules.map((r) => row(r.key + ' restored in', r.end - w.day + ' days')).join('') +
    decrees(w)
      .map((d) => row(d.label, d.end === undefined ? 'Until lifted' : d.end - w.day + ' days'))
      .join('')
  )
}
export function people(w: World, q: string) {
  const match = q.trim().toLowerCase()
  const people = w.people.filter((p) =>
    (p.name + ' ' + p.job + ' ' + speciesOf(w, p).name + ' ' + p.trait).toLowerCase().includes(match)
  )
  return (
    `<small>${people.length} living · ${w.people.filter((p) => p.age < 18 * YEAR).length} children in this world</small>` +
    people
      .slice(0, 100)
      .map(
        (p) =>
          `<button class="line" data-do="person:${p.id}">${icon('Users', 17)}<span>${e(p.name)}${p.species ? ' · ' + e(speciesOf(w, p).name) : ''} <small>${Math.floor(p.age / YEAR)} · ${e(p.job)} · ${e(p.trait)}</small></span>${icon('ChevronRight', 15)}</button>`
      )
      .join('') +
    (people.length > 100
      ? '<p>Search for a name, occupation or trait to narrow these results.</p>'
      : '') +
    (match
      ? Object.entries(w.dead)
          .filter(([, d]) => d.name.toLowerCase().includes(match))
          .slice(-20)
          .map(([id]) => personLink(w, +id))
          .join('')
      : '')
  )
}
export function events(w: World, q: string) {
  return (
    w.events
      .filter((ev) => ev.text.toLowerCase().includes(q.toLowerCase()))
      .map(
        (ev) =>
          `<button class="line ${ev.kind}" data-do="event:${w.events.indexOf(ev)}">${icon(eventIcons[ev.kind], 19)}<span><small>${date(ev.day)}</small>${e(ev.text)}</span></button>`
      )
      .join('') || '<p>No matching events.</p>'
  )
}
export function recent(w: World, collapsed: boolean) {
  const latest = w.events.slice(0, 3)
  return (
    `<button data-do="collapse" class="event-title">${icon('ScrollText', 17)} Chronicle ${icon(collapsed ? 'ChevronRight' : 'ChevronDown', 16)}</button>` +
    (collapsed
      ? ''
      : latest
          .map(
            (ev, i) =>
              `<button class="event ${ev.kind}" data-do="event:${i}" title="${e(ev.text)}">${icon(eventIcons[ev.kind], 16)}<span>${e(ev.text)}</span></button>`
          )
          .join(''))
  )
}
function bar(label: string, val: number) {
  return `<div class="bar"><span>${label}</span><div><i style="width:${Math.min(100, Math.max(0, val))}%"></i></div><b>${num(val)}</b></div>`
}
function foodReport(v: Village) {
  const f = v.flow
  if (!f) return ''
  const signed = (n: number) => (n > 0 ? '+' : '') + n.toFixed(1)
  const net = f.gathered + f.harvest - f.meals - f.spoiled + f.trade
  return (
    '<h3>Food balance</h3><small>' +
    date(f.day) +
    ' · rations</small>' +
    row('Foraging', signed(f.gathered)) +
    row('Harvest', signed(f.harvest)) +
    row('Meals', signed(-f.meals)) +
    row('Spoilage', signed(-f.spoiled)) +
    row('Net trade', signed(f.trade)) +
    row('Daily change', signed(net)) +
    (f.farms
      ? '<p>Soil moisture and irrigation allowed ' +
        pct(f.waterFactor / f.farms) +
        ' of water-unlimited output across ' +
        f.farms +
        ' farm' +
        (f.farms === 1 ? '' : 's') +
        '. Temperature and available labor also affect yield.</p>'
      : '<p>No productive farms. Residents rely on gathered food, trade and existing stores.</p>')
  )
}
export function inspect(w: World, s: Selection, following: boolean, tab: TownTab = 'Overview') {
  const p = w.people.find((a) => a.id === s.person),
    b = w.buildings.find((a) => a.id === s.building),
    v = w.villages.find((a) => a.id === (s.village ?? b?.village ?? p?.village))
  if (p) {
    const kids = [
      ...w.people.filter((a) => a.parents.includes(p.id)).map((a) => a.id),
      ...Object.entries(w.dead)
        .filter(([, d]) => d.parents.includes(p.id))
        .map(([id]) => +id),
    ]
    return (
      title(p.name, 'Users') +
      `<small>${Math.floor(p.age / YEAR)} years · ${p.sex} · ${e(p.trait)} · ${e(p.job)}</small><blockquote>“${e(p.thought)}”</blockquote>
 <div class="flex">${btn('follow', following ? 'Following' : 'Follow', 'Target', 'chip' + (following ? ' active' : ''))}${btn('talk', 'Speak', 'Feather', 'chip')}${btn('genetics', 'Genes', 'Dna', 'chip')}</div>` +
      row('Activity', p.frozen || v?.frozen ? 'Frozen' : p.action) +
      bar('Health', p.health) +
      bar('Hunger', p.hunger) +
      bar('Energy', p.energy) +
      row('Divine opinion', num(p.faith) + ' / 100') +
      (p.prophet ? row('Calling', 'Prophet') : '') +
      (p.immortal || w.immortal ? row('Mortality', 'Immortal') : '') +
      (p.pregnant ? row('Child due in', p.pregnant - w.day + ' days') : '') +
      `<div class="flex">${command('Bless this person', 'Bless', 'Heart')}${command((p.frozen ? 'Unfreeze' : 'Freeze') + ' this person', p.frozen ? 'Unfreeze' : 'Freeze', 'Snowflake')}${p.prophet ? command('Release this prophet', 'Release', 'Undo2') : command('Make this person a prophet', 'Prophet', 'Sun')}${embodied(w) && embodied(w) !== p ? command('Lay hands on this person', 'Lay hands', 'Heart') : ''}</div>` +
      embodiment(w, p) +
      circumstances(w, p) +
      beliefs(w, p) +
      details(w, p) +
      soulLines(w, p.id) +
      '<h3>Family</h3>' +
      (p.partner ? '<p>Partner</p>' + personLink(w, p.partner) : '<p>No current partner</p>') +
      (p.parents.length ? '<p>Parents</p>' + p.parents.map((id) => personLink(w, id)).join('') : '') +
      (kids.length ? '<p>Children</p>' + kids.map((k) => personLink(w, k)).join('') : '') +
      '<h3>Memories</h3>' +
      p.memories.map((m) => `<p>${e(m)}</p>`).join('') +
      (v ? btn('village:' + v.id, v.name, 'House', 'line') : '')
    )
  }
  if (s.person && w.dead[s.person]) {
    const d = w.dead[s.person],
      soul = w.souls.find((a) => a.id === s.person)
    return (
      title(d.name, 'Skull') +
      row('Died', date(d.day)) +
      soulLines(w, s.person) +
      btn('family:' + s.person, 'Family tree', 'Sprout', 'line') +
      (soul ? '<h3>Preserved memories</h3>' + soul.memories.map((m) => `<p>${e(m)}</p>`).join('') : '') +
      '<h3>Parents</h3>' +
      (d.parents.length ? '' : '<p>Founder</p>') +
      d.parents.map((id) => personLink(w, id)).join('') +
      '<h3>Children</h3>' +
      w.people
        .filter((child) => child.parents.includes(s.person!))
        .map((child) => personLink(w, child.id))
        .join('') +
      Object.entries(w.dead)
        .filter(([, child]) => child.parents.includes(s.person!))
        .map(([id]) => personLink(w, +id))
        .join('') +
      btn('people', 'Living people', 'Users', 'line')
    )
  }
  if (b && v)
    return (
      title(b.kind, 'House') +
      (b.ruin ? row('Condition', 'Ruin') : row('Completion', pct(b.progress))) +
      (w.config.planet && b.kind !== 'Farm' && !b.ruin ? row('Style', styles[b.era ?? 0]) : '') +
      (b.wear && !b.ruin ? row('Wear', pct(b.wear)) : '') +
      row('Location', b.x + ', ' + b.z) +
      (seabed(tile(w, b)) ? row('Depth', -tile(w, b)!.h + ' steps below the sea') : '') +
      btn('village:' + v.id, v.name, 'House', 'line') +
      btn('focus', 'Look closer', 'Target', 'line') +
      (w.config.planet ? renovate(b) : '')
    )
  if (v) {
    const pop = residents(w, v.id)
    if (w.config.planet && tab !== 'Overview')
      return title(v.name, 'Landmark') + tabs(tab) + report(w, v, tab)
    return (
      title(v.name, 'Landmark') +
      (w.config.planet ? tabs(tab) : '') +
      (w.config.planet ? row('Location', coordinates(w, v)) : '') +
      row('Residents', pop.length) +
      row('Government', v.government) +
      (v.leader ? personLink(w, v.leader) : '') +
      row('Religion', v.religion) +
      row('Local time', v.frozen ? 'Frozen' : 'Flowing') +
      bar('Stability', v.stability) +
      row('Food stores', num(v.food)) +
      row('Food price', v.price.toFixed(2)) +
      row('Wealth', num(v.wealth)) +
      row('Timber & stone', num(v.wood) + ' / ' + num(v.stone)) +
      `<div class="flex">${command('Give 100 food', 'Give food', 'Wheat')}${command((v.frozen ? 'Unfreeze' : 'Freeze') + ' time in this city', v.frozen ? 'Unfreeze' : 'Freeze', 'Snowflake')}</div>${foodReport(v)}<h3>Knowledge</h3><p>${e(v.tech.join(' · ') || 'No discoveries yet')}</p><h3>Buildings</h3>` +
      w.buildings
        .filter((a) => a.village === v.id)
        .map((a) =>
          btn(
            'building:' + a.id,
            a.kind + (a.ruin ? ' · Ruin' : a.progress < 1 ? ' · ' + pct(a.progress) : ''),
            'House',
            'chip'
          )
        )
        .join('') +
      '<h3>Residents</h3>' +
      pop
        .slice(0, 20)
        .map((a) => personLink(w, a.id))
        .join('') +
      (pop.length > 20 ? btn('people', 'Search all people', 'Search', 'line') : '')
    )
  }
  const t = s.point && tile(w, s.point)
  if (!t) return title('Beyond the map', 'Compass') + '<p>Choose a tile within the world.</p>'
  return (
    title(
      t.river ? 'River' : t.h <= 0 ? 'Ocean' : t.trees ? 'Woodland' : t.h > 6 ? 'Mountain' : 'Land',
      'MapPin'
    ) +
    (w.config.planet ? row('Location', coordinates(w, t)) + row('Biome', t.biome ?? 'Water') : '') +
    row('Coordinates', t.x + ', ' + t.z) +
    row('Elevation', t.h + ' steps') +
    (t.h > 0
      ? row('Temperature', num(localTemperature(w, t.h, t.z, t.x)) + '°C') +
        row('Oxygen', num(airAt(w, t)) + '%') +
        row('Soil moisture', pct(t.moisture)) +
        row('Fertility', pct(t.fertility)) +
        row('Forage', num(t.food)) +
        row('Trees', t.trees)
      : seabed(t) && marine(w)
        ? row('Water temperature', num(localTemperature(w, t.h, t.z, t.x)) + '°C') +
          row('Kelp and shellfish', num(t.food)) +
          row('Foundations', shelf(t) ? 'Possible' : 'Too deep')
        : '') +
    `<div class="flex">${btn('focus', 'Explore surface', 'Target', 'chip')}${btn('build', 'Build', 'Hammer', 'chip')}${command('Spawn two humans', 'Create life', 'Users')}${btn('species', 'Species', 'Dna', 'chip')}${command('Create a mountain here', 'Raise mountain', 'Mountain')}${command('Plant a forest here', 'Plant forest', 'TreePine')}${command('Manifest here', 'Manifest', 'Eye')}${w.config.planet ? (embodied(w) ? command('Walk here', 'Walk here', 'Compass') : command('Walk among them', 'Walk among them', 'Users')) + command('Build a road here', 'Build road', 'MapPin') + (road(w, t) ? command('Remove the roads here', 'Remove road', 'Trash2') : '') : ''}</div>`
  )
}
const road = (w: World, t: { x: number; z: number }) =>
  w.villages.some((v) => v.roads.some((p) => p.x === t.x && p.z === t.z))
/** Everything the architect can do to a building that already stands. */
function renovate(b: Building) {
  const kinds = ['House', 'Farm', 'Workshop', 'Market', 'Temple', 'Well', 'Tower', 'Windmill']
  return (
    '<h3>Architect</h3><div class="flex">' +
    (b.progress < 1 ? command('Complete this building', b.ruin ? 'Restore' : 'Finish', 'Check') : '') +
    btn('move', 'Move', 'Compass', 'chip') +
    command('Demolish this building', 'Demolish', 'Trash2') +
    '</div>' +
    (b.ruin
      ? ''
      : '<p>Turn it into</p><div class="flex">' +
        kinds
          .filter((k) => k !== b.kind)
          .map((k) => command('Turn this building into a ' + k.toLowerCase(), k, 'Hammer'))
          .join('') +
        '</div>' +
        (b.kind === 'Farm'
          ? ''
          : '<p>Rebuild it in</p><div class="flex">' +
            styles
              .filter((_, i) => i !== (b.era ?? 0))
              .map((s) => command(`Rebuild this in ${s.toLowerCase()} style`, s, 'House'))
              .join('') +
            '</div>'))
  )
}
export function powers(w: World, build = false, page: Page = 'Essentials') {
  const rank = progression(w)
  return (
    (build ? title('Divine architect', 'Hammer') : title('Divine powers', 'Sparkles')) +
    `<p class="accent">${w.config.mode === 'progression' ? 'Level ' + rank.level + ' · ' : ''}${e(rank.next)}</p><p>Powers act on what you have selected, or on the view center. Every power is forecast before you confirm it.</p>` +
    (build
      ? ['House', 'Farm', 'Windmill', 'Market', 'Workshop', 'Temple', 'Well', 'Tower']
          .map((k) => btn('cmd:Build a ' + k.toLowerCase() + ' here', k, 'House', 'line'))
          .join('') +
        (w.config.planet
          ? '<h3>Roads</h3>' +
            btn('cmd:Build a road here', 'Road to the selected place', 'MapPin', 'line') +
            btn('road', 'Road between two towns', 'Compass', 'line')
          : '') +
        '<p>Select a building on the map to move, convert, restyle or demolish it.</p>'
      : powerTabs(page) +
        '<div class="flex">' +
        btn('species', 'Create a species', 'Sprout', 'chip') +
        btn('genetics', 'Edit genes', 'Dna', 'chip') +
        (w.config.planet ? btn('disasters', 'Disasters', 'Zap', 'chip') : '') +
        '</div>' +
        `<div class="search">${icon('Search')}<input id="search" placeholder="Search all powers" aria-label="Search all powers"></div><div id="results"></div>`)
  )
}
export function genetics(w: World, p?: Person) {
  const kind = p && speciesOf(w, p)
  const info =
    p && kind
      ? row('Species', kind.name) +
        row('Stature · movement', kind.stature + '× · ' + kind.speed + '×') +
        row('Thermal shift', kind.comfort + '°C') +
        row('Sleep need', p.noSleep || w.noSleep ? 'None' : kind.sleep + '×') +
        row('Adult food demand', pct(p.genes.metabolism * foodFactor(kind)) + ' of human baseline')
      : ''

  return (
    title('Genetics', 'Dna') +
    info +
    btn('species', 'Create a species', 'Sprout', 'line') +
    `<p>Change a trait in ${p ? e(p.name) : 'all living people'}. Children can inherit the change. Values other than lifespan are multipliers.</p>` +
    (['lifespan', 'metabolism', 'fertility', 'strength', 'resistance'] as const)
      .map(
        (k) =>
          `<label class="gene">${k}<div class="flex"><input id="${k}" type="number" value="${p ? p.genes[k].toFixed(k === 'lifespan' ? 0 : 2) : k === 'lifespan' ? 90 : 1}" step="${k === 'lifespan' ? 1 : 0.1}">${btn('gene:' + k, 'Preview', 'ArrowRight', 'chip')}</div></label>`
      )
      .join('')
  )
}
export function time(w: World, points: World[]) {
  return (
    title('Time travel', 'History') +
    `<p>${date(w.day)} · 120 days in a year</p><div class="flex">${[1, 30, 120, 1200, 12000, 120000].map((d, i) => btn('skip:' + d, ['Day', 'Season', 'Year', '10 years', 'Century', 'Millennium'][i], 'SkipForward', 'chip')).join('')}</div><p>Long skips run in a background worker. Cancel to stay in the present.</p><h3>Rewind</h3><p>Return to a recent moment. History replays from there, your acts included, until you do something different. Then a branch begins and both histories are kept.</p>` +
    points
      .map((c, i) =>
        btn('rewind:' + i, date(c.day) + ' · ' + c.people.length + ' people', 'Undo2', 'line')
      )
      .join('') +
    btn('worlds', 'Saved timelines', 'Save', 'line')
  )
}
export function comparison(base: World, changed: World, branch = false) {
  const soil = (w: World) =>
    w.tiles.reduce((s, t) => s + (t.h > 0 ? t.moisture : 0), 0) /
    Math.max(1, w.tiles.filter((t) => t.h > 0).length)
  return (
    `<div class="compare"><small>Outcome</small><small>${branch ? 'Saved' : 'Unchanged'}</small><small>${branch ? 'Current' : 'Intervention'}</small>` +
    [
      ['People', base.people.length, changed.people.length],
      ['Food', num(food(base)), num(food(changed))],
      ['Opinion', num(faith(base)), num(faith(changed))],
      ['Soil water', pct(soil(base)), pct(soil(changed))],
      ['Buildings', base.buildings.length, changed.buildings.length],
      ['Births', base.births, changed.births],
      ['Deaths', base.deaths, changed.deaths],
    ]
      .map(([k, a, b]) => `<span>${k}</span><b>${a}</b><b class="${a !== b ? 'accent' : ''}">${b}</b>`)
      .join('') +
    '</div>'
  )
}
