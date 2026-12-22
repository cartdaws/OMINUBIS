import '@fontsource/instrument-serif/latin-400.css'
import '@fontsource/instrument-serif/latin-400-italic.css'
import '@fontsource-variable/instrument-sans/wght.css'
import './style.css'
import { draft, editor, readDesign, previewSpecies, ration, type Draft } from './speciesUI'
import { design, createSpecies } from './species'
import { family, tracked } from './lineage'
import {
  planetDefaults as defaults,
  copyWorld,
  tile,
  worldDistance,
  wrap,
  type Config,
  type Point,
  type Selection,
  type World,
} from './model'
import { natural } from './biology'
import { createWorld, advance, localRainfall } from './sim'
import { Scene } from './scene'
import { Sound } from './sound'
import { errand, suggest } from './phrasing'
import { disasterPage, warnings } from './disasterUI'
import { ongoing } from './disasters'
import { hud, quick, speeds } from './hud'
import { $, btn, ib, icon, escape as e, title, num, date, food, faith, clockOf, hour, DAY } from './ui'
import type { Icon } from './ui'
import * as panels from './panels'
import { faith as faithPage, faiths } from './divinityUI'
import { powerList, type Page, type TownTab } from './civilizationUI'
import {
  save,
  load,
  list,
  remove,
  putTimeline,
  timelines,
  putFrame,
  frameRecord,
  dropFrames,
  dropTimelines,
  usage,
} from './storage'
import { Keeper, type Shelf } from './timelines'
import { actEntry, appliedBy, framesOf, lineage, nearest, speciesEntry, type Timeline } from './journal'
import { WORLD_SCHEMA } from './schema'
import { worlds as worldsPage } from './eternityUI'
import type { Stored, WorkerReply } from './worker'
import { lab as labPage, inquiry as inquiryPage, type Inquiry, type Lab } from './labUI'
import { beyondPage } from './beyondUI'
import { jobs, type Result } from './experiment'
import { explain, notable, observed, probes, type Probe, type Question } from './inquiry'
import type { Outcome, Trial } from './trials'
import { Pilot, type View } from './control'
import { embodied } from './presence'
import { landing, occupied } from './people'
import { plan, forecast, enact, unknown, type Plan } from './divine'
import { YEAR } from './model'
import { domainOf, lookup } from './powers'

/** Bump this to show the note about new features once more. */
const edition = '0.6.0'
let w = createWorld(defaults),
  /** Game seconds per real second. One is real time. */
  speed = 1,
  lastSpeed = 1
let selection: Selection = {},
  following = false,
  page = '',
  modal = false,
  collapsed = innerWidth < 1000
let metric: 'population' | 'food' | 'faith' = 'population',
  query = ''
let checkpoints: { w: World; applied: number; id: string }[] = [],
  pending: Plan | undefined,
  pendingAim: Selection = {},
  worker: Worker | undefined,
  prevEvent: object | undefined
let hideLabels = false
let domain: Page = 'Essentials',
  townTab: TownTab = 'Overview'
let speciesDraft: Draft | undefined
let familyId = 0,
  faithId = 0
const sound = new Sound()

// The journal. A new world is kept in memory until it is worth keeping: once you act in
// it, branch it, or it has lived a year. Writes go one after another in the background.
const held = new Map<string, World>()
let writes: Promise<unknown> = Promise.resolve(),
  warned = false
const queue = (job: () => Promise<unknown>) =>
  (writes = writes.then(job).catch(() => {
    if (!warned) toast('Browser storage is unavailable. Timelines last only until you close this page.')
    warned = true
  }))
const worthy = (t: Timeline) =>
  t.entries.length > 0 || !!t.parent || t.origin !== 'genesis' || t.head.day >= YEAR
const shelf: Shelf = {
  put(t) {
    if (!worthy(t)) return
    for (const f of t.frames) {
      const kept = held.get(f.key)
      if (!kept) continue
      held.delete(f.key)
      queue(() => putFrame(f.key, kept, edition))
    }
    const copy = structuredClone(t)
    queue(() => putTimeline(copy))
  },
  frame(key, world) {
    const t = keeper.book.find((t) => key.startsWith(t.id + ':'))
    if (t && worthy(t)) queue(() => putFrame(key, world, edition))
    else held.set(key, world)
  },
  drop(keys) {
    for (const k of keys) held.delete(k)
    queue(() => dropFrames(keys))
  },
}
const keeper = new Keeper(shelf, edition)
timelines()
  .then((stored) => {
    const known = new Set(keeper.book.map((t) => t.id))
    keeper.book.unshift(...stored.filter((t) => !known.has(t.id)))
  })
  .catch(() => {})
/** One way to start a worker, so the offline edition can swap in its inline copy. */
function spawn() {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
}
const panel = $('#panel'),
  backdrop = $('#backdrop')
$('#hud').innerHTML = hud()
const input = $<HTMLInputElement>('#words')
const scene = init()
// Development builds expose the scene for measuring scripts.
if (import.meta.env.DEV) Object.assign(window, { scene })
// Walking a body yourself. See control.ts.
const pilot = new Pilot($<HTMLCanvasElement>('#scene'), {
  interact(id) {
    if (document.pointerLockElement) document.exitPointerLock()
    selection = { person: id }
    show('inspect')
  },
  stop: () => stopPilot(),
  view: (v) => scene.look(v),
})
/** Do something to the world without a preview, recorded in the journal like any act. */
function quietly(text: string, aim: Selection = {}) {
  const p = plan(w, text, aim)
  if (p.error) return p.error
  keeper.record(w, actEntry(w, p, text, aim))
  enact(w, p)
}
function startPilot(view: View) {
  const body = embodied(w)
  if (!body) {
    toast('First walk among them as a mortal: try “Live as a human”.')
    return
  }
  if (w.avatar!.order?.kind !== 'held') {
    const error = quietly('Take control of this body')
    if (error) return toast(error)
  }
  close()
  selection = {}
  following = false
  const drawn = scene.where(body.id)
  const kind = body.species ? w.species?.[body.species - 1] : undefined
  pilot.start(body, drawn ?? body, drawn?.angle ?? 0, view, kind?.stature ?? 1)
  scene.look(view)
  document.body.classList.add('piloting')
  toast(
    view === 'first' ? 'You see through ' + body.name + '’s eyes.' : 'You walk as ' + body.name + '.'
  )
}
/** Write where the body has been walked into the world, as a quiet act. */
function syncPilot() {
  if (!pilot.active) return
  const body = embodied(w)
  if (!body) return stopPilot()
  const spot = pilot.spot(w, (q) => !!landing(w, q) && !occupied(w, q))
  if (spot && Math.hypot(spot.x - body.x, spot.z - body.z) >= 0.5) quietly('Step here', { point: spot })
}
/** Long walks are written down every few tiles, so each step stays short. */
function strayed() {
  const body = embodied(w)
  return !!body && worldDistance(w, body, pilot) > 5
}
function stopPilot() {
  if (!pilot.active) return
  if (embodied(w)) {
    syncPilot()
    quietly('Live as they do')
  } else toast('The body you walked in is gone.')
  pilot.stop()
  scene.release()
  scene.pilot = undefined
  document.body.classList.remove('piloting')
}
function init() {
  try {
    return new Scene($<HTMLCanvasElement>('#scene'), pick)
  } catch (error) {
    $('#loading p').textContent =
      'This world needs WebGL 2. Enable hardware acceleration or open it in a compatible browser.'
    throw error
  }
}
function position(): Point | undefined {
  return (
    w.people.find((p) => p.id === selection.person) ??
    w.buildings.find((b) => b.id === selection.building) ??
    w.villages.find((v) => v.id === selection.village) ??
    selection.point
  )
}
function pick(s: Selection) {
  if (modal) return
  following = false
  selection = s
  if (!Object.keys(s).length) {
    close()
    return
  }
  show('inspect')
}
let timer = 0
function toast(message: string) {
  const el = $('#toast')
  el.textContent = message
  el.hidden = false
  clearTimeout(timer)
  timer = window.setTimeout(() => (el.hidden = true), 3200)
}
function mark() {
  checkpoints.unshift({ w: copyWorld(w), applied: keeper.applied, id: keeper.current })
  checkpoints.length = Math.min(checkpoints.length, w.config.size > 64 || w.people.length > 500 ? 5 : 10)
}
function replace(next: World, reset = true) {
  if (pilot.active) {
    pilot.stop()
    scene.release()
    scene.pilot = undefined
    document.body.classList.remove('piloting')
  }
  input.value = ''
  close()
  selection = {}
  following = false
  w = next
  if (reset) {
    checkpoints = []
    mark()
    scene.overlay = 'none'
  }
  prevEvent = undefined
  resetLabels()
  refresh()
}
// Labels float over the world. Scrolling on one still zooms the world beneath it.
$('#labels').addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault()
    $('#scene').dispatchEvent(new WheelEvent('wheel', ev))
  },
  { passive: false }
)
function resetLabels() {
  $('#labels').innerHTML =
    w.villages
      .map(
        (v, i) =>
          `<button class="pin" data-do="village:${v.id}" id="pin${i}">${icon('House', 14)}${e(v.name)}<span></span></button>`
      )
      .join('') + '<div id="target"></div>'
}
function speedTo(s: number) {
  speed = s
  if (s) lastSpeed = s
  refresh()
}
/** Rebuilding a panel under a finger loses the tap, and stops a swipe halfway. */
let pressed = false,
  scrolled = 0
for (const type of ['pointerup', 'pointercancel'])
  addEventListener(type, () => setTimeout(() => (pressed = false)))
panel.addEventListener('pointerdown', () => (pressed = true))
panel.addEventListener('scroll', () => (scrolled = performance.now()), { passive: true })
const handled = () => pressed || panel.matches(':active') || performance.now() - scrolled < 400
let weather = '',
  shown = ''
/** The hour on the dial moves every frame; the rest of the interface waits for the day. */
function tick() {
  const s = clockOf(w)
  const text = hour(s, speed <= 60) + weather
  if (text === shown) return
  shown = text
  $('#hour').textContent = text
  $('#hand').setAttribute('transform', `rotate(${((s / DAY) * 360 + 180).toFixed(1)} 22 22)`)
  document.body.classList.toggle('night', (s < 6 * 3600 || s >= 18 * 3600) && speed < DAY)
}
let alarms = ''
function refresh() {
  const next = warnings(w)
  if (next !== alarms) $('#perils').innerHTML = alarms = next
  if (w.villages.length !== document.querySelectorAll('#labels .pin').length) resetLabels()
  $('#camera [data-do="globe"]').hidden = !w.config.planet
  $('#worldName').textContent = w.config.name
  const season = Math.floor((w.day % 120) / 30)
  const rain = scene.inOrbit ? w.raining : localRainfall(w, scene.center.x, scene.center.z)
  $('#day').textContent = date(w.day)
  weather = ` · ${['Spring', 'Summer', 'Autumn', 'Winter'][season]}${rain ? ' · Rain' : ''}`
  shown = ''
  tick()
  $('#population').textContent = num(w.people.length)
  if (!input.value) offers()
  $('#food').textContent = num(food(w))
  $('#faith').textContent = (faith(w) > 0 ? '+' : '') + num(faith(w))
  document
    .querySelectorAll<HTMLButtonElement>('#speeds button')
    .forEach((b) =>
      b.classList.toggle('active', b.dataset.do === (!speed || modal ? 'pause' : 'speed:' + speed))
    )
  const ev = $('#events')
  if (prevEvent !== w.events[0]) {
    ev.innerHTML = panels.recent(w, collapsed)
    ev.classList.toggle('collapsed', collapsed)
    prevEvent = w.events[0]
  }
  const badge = $('#badge')
  badge.hidden = !!modal || (speed === 1 && scene.overlay === 'none')
  badge.textContent = [
    speed === 0 ? 'Paused' : speed === 1 ? '' : speeds.find(([s]) => s === speed)?.[2],
    scene.overlay === 'none'
      ? ''
      : scene.overlay + (scene.overlay === 'moisture' ? ' · red to blue' : ' · red to green'),
  ]
    .filter(Boolean)
    .join('  ·  ')
  w.villages.forEach((v, i) => {
    const label = $('#pin' + i + ' span')
    if (label) label.textContent = num(w.people.filter((p) => p.village === v.id).length)
  })
  if (!modal && (page === 'family' || page === 'tracked') && !handled()) {
    const before = panel.scrollTop
    panel.innerHTML = page === 'family' ? family(w, familyId) : tracked(w)
    panel.scrollTop = before
  }
  if (!modal && (page === 'faith' || page === 'congregation') && !handled()) {
    const before = panel.scrollTop
    panel.innerHTML = page === 'faith' ? faiths(w) : faithPage(w, faithId)
    panel.scrollTop = before
  }
  if (!modal && page === 'disasters' && !handled()) {
    const before = panel.scrollTop
    panel.innerHTML = disasterPage(w)
    panel.scrollTop = before
  }
  if (!modal && ['world', 'inspect'].includes(page) && !handled()) {
    const before = panel.scrollTop
    panel.innerHTML =
      page === 'world' ? panels.overview(w, metric) : panels.inspect(w, selection, following, townTab)
    panel.scrollTop = before
  }
}
function labels() {
  const orbit = scene.inOrbit
  const changed = $('#labels').classList.contains('orbital') !== orbit
  $('#labels').classList.toggle('orbital', orbit)
  if (changed) refresh()
  $('#camera [data-do=globe]').classList.toggle('active', orbit)
  $('#orbitGuide').hidden = !orbit || !!page
  const used: { x: number; y: number }[] = []
  w.villages.forEach((v, i) => {
    const label = $('#pin' + i)
    const pos = scene.project(v, 1)
    const mix = scene.surfaceMix
    const y = pos.y - (17 * (1 - mix) + Math.min(166, innerHeight * 0.17) * scene.level * mix)
    label.style.setProperty('--pin-stem', String(1 - mix))
    label.hidden =
      hideLabels ||
      !pos.visible ||
      !w.people.length ||
      scene.level > 1.72 ||
      y < 75 ||
      y > innerHeight - 60 ||
      used.some((u) => Math.abs(u.x - pos.x) < 145 && Math.abs(u.y - y) < 39)
    if (!label.hidden) used.push({ x: pos.x, y })
    label.style.transform = `translate(${Math.round(pos.x)}px,${Math.round(y)}px) translate(-50%,-100%)`
  })
  // From orbit, a pulse marks every place where something is raging.
  const raging = orbit ? ongoing(w).slice(0, 12) : [],
    marks = document.querySelectorAll<HTMLElement>('#labels .omen')
  for (let i = marks.length; i < raging.length; i++)
    $('#labels').insertAdjacentHTML('beforeend', '<i class="omen"></i>')
  document.querySelectorAll<HTMLElement>('#labels .omen').forEach((mark, i) => {
    const pos = raging[i] && scene.project(raging[i], 1)
    mark.hidden = !pos?.visible
    if (pos?.visible) mark.style.transform = `translate(${Math.round(pos.x)}px,${Math.round(pos.y)}px)`
  })
  const t = $('#target'),
    p = position()
  t.hidden = !p || (!orbit && page === 'inspect') || modal
  if (p && !t.hidden) {
    const pos = scene.project(p, 0.7)
    t.hidden = !pos.visible
    t.style.transform = `translate(${pos.x}px,${pos.y}px) translate(-50%,-100%)`
  }
}
function close(keepText = false) {
  if (page === 'preview' && !keepText) input.value = ''
  $('#hud').inert = $('#labels').inert = false
  worker?.terminate()
  worker = undefined
  panel.hidden = backdrop.hidden = true
  panel.replaceChildren()
  page = ''
  modal = false
  pending = undefined
  speciesDraft = undefined
  document.body.classList.remove('dialog', 'drawer')
  document.querySelectorAll('#tools button').forEach((b) => b.classList.remove('selected'))
  refresh()
}
function open(name: string, html: string, dialog = false) {
  page = name
  modal = dialog
  $('#hud').inert = $('#labels').inert = dialog
  document.body.classList.remove('dialog', 'drawer')
  document.body.classList.add(dialog ? 'dialog' : 'drawer')
  backdrop.hidden = !dialog
  panel.hidden = false
  panel.className = dialog ? 'modal glass' : 'glass'
  panel.innerHTML = html
  panel.scrollTop = 0
  document
    .querySelectorAll<HTMLButtonElement>('#tools button')
    .forEach((b) => b.classList.toggle('selected', b.dataset.do === name))
  refresh()
}
function show(name: string) {
  switch (name) {
    case 'world':
      open(name, panels.overview(w, metric))
      break
    case 'faith':
      open(name, faiths(w))
      break
    case 'disasters':
      open(name, disasterPage(w))
      break
    case 'inspect':
      open(name, panels.inspect(w, selection, following, townTab))
      break
    case 'people':
    case 'history':
      query = ''
      open(
        name,
        (name === 'people' ? title('People', 'Users') : title('Chronicle', 'ScrollText')) +
          (name === 'people'
            ? '<div class="flex">' +
              btn('tracked', 'Tracked lives', 'Eye', 'chip') +
              btn('species', 'Species', 'Dna', 'chip') +
              '</div>'
            : '<div class="flex">' +
              btn('lab', 'Compare possible acts', 'FlaskConical', 'chip') +
              btn('inquire', 'Ask why something changed', 'Microscope', 'chip') +
              btn('worlds', 'Timelines', 'GitBranch', 'chip') +
              btn('beyond', 'Death', 'Ghost', 'chip') +
              '</div>') +
          `<div class="search">${icon('Search')}<input id="search" placeholder="${name === 'people' ? 'Name, species, job or trait' : 'Search events'}"></div><div id="results"></div>`
      )
      results()
      break
    case 'build':
    case 'powers':
      query = ''
      open(name, panels.powers(w, name === 'build', domain))
      results()
      break
    case 'genetics':
      open(
        name,
        panels.genetics(
          w,
          w.people.find((p) => p.id === selection.person)
        ),
        true
      )
      break
    case 'species':
      speciesDraft = draft(w, position() ?? (scene.inOrbit ? w.villages[0] : scene.center))
      open('species', editor(w, speciesDraft), true)
      break
    case 'time':
      open(
        name,
        panels.time(
          w,
          checkpoints.map((c) => c.w)
        ),
        true
      )
      break
    case 'new':
      open(name, panels.genesis({ ...defaults, ...panels.fresh() }), true)
      origins()
      break
    case 'settings':
      open(
        name,
        title('Settings', 'Settings') +
          `
 <h3>Display</h3><div class="flex">${['auto', 'high', 'low'].map((q) => btn('quality:' + q, q === 'low' ? 'Performance' : q === 'high' ? 'High' : 'Auto', undefined, 'chip' + (q === scene.quality ? ' active' : ''))).join('')}</div>
 ${btn('cycle', scene.nightCycle ? 'Keep daylight' : 'Enable day and night', 'Moon', 'line')}
 ${btn('labels', hideLabels ? 'Show village names' : 'Hide village names', 'MapPin', 'line')}
 ${btn('audio', sound.enabled ? 'Mute audio' : 'Enable audio', sound.enabled ? 'Volume2' : 'VolumeX', 'line')}
 <h3>How to play</h3><p>Drag to turn the planet. Select a settlement to visit, or double-click the globe to land. Use G to return to orbit. Scroll or pinch to zoom. Right-drag or rotate with two fingers to orbit. Select land, a building or a person to inspect it.</p>
 <p>Space pauses time. Keys 1 to 5 run one second, minute, hour, day or week each second. Q and E to orbit, / for commands and Esc to close. Tap the date to travel through time.</p>
 <p>Commands use a local vocabulary. Choose Powers to browse every domain. You can name a place or person, as in “Open a school in Eldenwood”. Save branches from the world name menu.</p>
 ${btn('worlds', 'Worlds & saves', 'Save', 'line')}<small>OMINUBIS · Eternity 0.6.0</small>`,
        true
      )
      break
    case 'layers':
      open(
        name,
        title('Map layers', 'Layers') +
          `<p>Reveal the distribution of resources across land.</p>` +
          (['none', 'food', 'fertility', 'moisture'] as const)
            .map((k, i) =>
              btn(
                'layer:' + k,
                ['Landscape', 'Wild food', 'Soil fertility', 'Soil moisture'][i],
                k === scene.overlay ? 'Check' : 'Layers',
                'line'
              )
            )
            .join('')
      )
      break
  }
}
function results() {
  const el = $('#results')
  if (!el || !['history', 'people', 'powers'].includes(page) || el.matches(':active')) return
  const top = panel.scrollTop
  el.innerHTML =
    page === 'powers'
      ? powerList(w, target(), domain, query)
      : page === 'people'
        ? panels.people(w, query)
        : panels.events(w, query)
  panel.scrollTop = top
}
function origins() {
  const f = $<HTMLFormElement>('#genesis'),
    pop = Number(f.population.value)
  $('#origins').textContent =
    pop > 500
      ? 'Crowding can exhaust food stores. A large world gives settlers more land.'
      : pop === 2
        ? 'Watch the first family grow. Add unrelated settlers for future generations.'
        : pop === 0
          ? 'Begin without people or structures. Use “Spawn two humans” to introduce life.'
          : 'Each person has a name, inherited traits and memories.'
  if (!pop) f.start.value = 'wild'
  f.start.disabled = !pop
  f.querySelectorAll<HTMLButtonElement>('.presets button').forEach((b) =>
    b.classList.toggle('active', b.dataset.do === 'preset:' + pop)
  )
}
async function catalog() {
  open('worlds', title('Worlds & timelines', 'Globe') + '<p>Reading local saves…</p>', true)
  // Some embedded pages may not store anything. Starting a new world still works there.
  const saves = await list().catch(() => {
    toast('This page is not allowed to store saves.')
    return []
  })
  const room = await usage().catch(() => undefined)
  if (page === 'worlds') open('worlds', worldsPage(keeper, w, saves, room), true)
}
/** What a command acts on when it names nothing itself. */
function target(): Selection {
  if (Object.keys(selection).length) return selection
  if (scene.inOrbit && !w.people.length) return { point: { x: w.villages[0].x, z: w.villages[0].z } }
  const center = w.config.planet
    ? { x: wrap(scene.center.x, w.config.size), z: scene.center.z }
    : scene.center
  return tile(w, center) ? { point: center } : {}
}
/** Offers beside the command bar follow what is being typed. */
let offered = ''
function offers() {
  const list = input.value.trim().length > 1 ? suggest(w, input.value, target(), 3) : []
  const html = list.length
    ? list.map((s) => btn('cmd:' + s, s.replace(/ here$/, ''), 'Sparkles', 'chip')).join('')
    : quick(!!w.config.planet && w.people.length > 0)
  if (html !== offered) $('#quick').innerHTML = offered = html
}
function preview(s: string) {
  const chore = errand(s)
  if (chore) {
    input.value = ''
    offers()
    void act(chore).catch(fail)
    return
  }
  if (/^(?:create|design|make|engineer) (?:a )?(?:new )?species[.!]?$/i.test(s.trim())) {
    input.value = ''
    show('species')
    return
  }
  // Where the body was walked counts before anything is judged.
  syncPilot()
  input.value = s
  pendingAim = target()
  const p = plan(w, s, pendingAim)
  pending = p
  const loose = p.heard && p.heard.toLowerCase() !== s.trim().toLowerCase()
  let content =
    title(
      p.error ? (p.error === unknown ? 'Not sure what you mean' : 'Not here, not yet') : p.title,
      'Sparkles'
    ) +
    `<blockquote>${e(s)}${loose ? `<small>Understood as “${e(p.heard!)}”</small>` : ''}</blockquote><p>${e(p.description)}</p>`
  if (p.error) {
    const near = suggest(w, s, target()).filter((x) => x !== p.heard)
    if (/living person/.test(p.error)) content += btn('people', 'Choose a person', 'Users', 'line')
    if (near.length)
      content +=
        '<h3>Did you mean</h3>' +
        near.map((x) => btn('cmd:' + x, x.replace(/ here$/, ''), 'Sparkles', 'line')).join('')
  }
  if (!p.error)
    content +=
      `<small class="accent">${e(p.systems.join(' · '))}</small><div id="forecast"><h3>Looking ahead…</h3></div>` +
      `<p>${e(p.risks)}</p><small>Two simulated futures from this moment. Further interventions can change the outcome.</small>`
  open(
    'preview',
    content +
      `<div class="actions">${btn('edit', 'Edit', 'Pencil', 'chip')}${btn('close', 'Cancel', undefined, 'chip')}${p.error ? btn('powers', 'Powers', 'Sparkles', 'gold') : btn('enact', 'Confirm', 'Check', 'gold')}</div>`,
    true
  )
  // Living two futures takes a moment, so the answer is on screen before it begins.
  if (!p.error)
    requestAnimationFrame(() =>
      setTimeout(() => {
        const box = document.querySelector('#forecast')
        if (pending !== p || !box) return
        const { baseline, changed, days } = forecast(w, p)
        box.innerHTML = `<h3>Estimate after ${days} days</h3>` + panels.comparison(baseline, changed)
      })
    )
}
/** Where an act left its mark on the land. */
function place({ op }: Plan) {
  if (op?.kind === 'power') {
    const power = lookup(op.phrase)!
    return power.scope === 'land' && domainOf(power) !== 'Presence' ? op.aim.point : undefined
  }
  return op && 'point' in op ? op.point : undefined
}
function skip(days: number) {
  open(
    'skip',
    title('Passing time', 'Clock') +
      `<p id="progress">Simulating ${num(days)} days…</p>${btn('close', 'Cancel', 'X', 'chip')}`,
    true
  )
  worker = spawn()
  const id = keeper.current
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if (data.type === 'frame') {
      const key = `${id}:${data.frame.day}:${data.frame.applied}`
      keeper.adopt({ ...data.frame, key, version: edition })
      shelf.frame(key, data.w)
      return
    }
    if (data.type === 'error') {
      close()
      toast(data.message)
      return
    }
    if (data.type) return
    if (data.w) {
      mark()
      speed = 0
      const before = keeper.applied
      keeper.arrive(id, data.applied ?? before, data.w)
      replace(data.w, false)
      if (data.diverged) {
        const branch = keeper.branch(w, undefined, 'divergence')
        toast(
          `A recorded act no longer fit (${data.diverged.reason}). ${branch.label} began in ${date(w.day)}.`
        )
      } else
        toast(
          'Advanced ' +
            num(days) +
            ' days' +
            (keeper.applied > before ? ` · ${keeper.applied - before} recorded acts happened again` : '')
        )
      keeper.snap(w)
      return
    }
    $('#progress').textContent = num(data.done) + ' / ' + num(days) + ' days'
  }
  worker.onerror = () => {
    close()
    toast('Time travel failed. Your world is unchanged.')
  }
  const last = framesOf(keeper.book, id).at(-1)?.day ?? w.day
  worker.postMessage({
    type: 'skip',
    w,
    days,
    entries: keeper.entries,
    applied: keeper.applied,
    interval: frameIntervalOf(w),
    lastFrame: last,
  })
}
const frameIntervalOf = (w: World) =>
  (w.config.planet && w.config.size > 128 ? 5 : w.config.planet ? 2 : 1) * YEAR
/** Replay a timeline to a day in a worker, starting from its nearest saved moment. */
// ——— Experiments and investigations ———
// Trials run in a small pool of workers, each with its own copy of the starting world.
let labRun: Lab | undefined
let labArms: string[] = []
let pool: Worker[] = []
let questions: Question[] = []
let investigation: Inquiry | undefined
type Start = { world: World } | { record: Stored; frame: import('./journal').Frame }
function stopPool() {
  for (const x of pool) x.terminate()
  pool = []
}
function runTrials(
  start: Start,
  list: { id: number; trial: Trial }[],
  each: (id: number, o: Outcome) => void,
  done: () => void,
  failed: (message: string) => void
) {
  stopPool()
  const n = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1, list.length))
  let finished = 0
  for (let i = 0; i < n; i++) {
    const part = list.filter((_, j) => j % n === i)
    const x = spawn()
    pool.push(x)
    x.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (data.type === 'outcome') each(data.id, data.outcome)
      else if (data.type === 'finished' && ++finished === n) {
        stopPool()
        done()
      } else if (data.type === 'error') {
        stopPool()
        failed(data.message)
      }
    }
    x.onerror = () => {
      stopPool()
      failed('A background run failed. Your world is unchanged.')
    }
    x.postMessage({ type: 'trials', start, list: part })
  }
}
function showLab() {
  open('lab', labPage(w, labRun, labArms))
}
function startLab() {
  labArms = [1, 2, 3].map((i) => $<HTMLInputElement>('#arm' + i).value.trim())
  const acts = labArms.filter(Boolean)
  if (!acts.length) return toast('Write at least one act to compare with doing nothing.')
  // Check the acts now, so a typo is caught before any history runs.
  for (const text of acts) {
    const p = plan(w, text, target())
    if (p.error) return toast(text + ': ' + p.error)
  }
  syncPilot()
  const days = Number($<HTMLSelectElement>('#lab-days').value)
  const replicates = Number($<HTMLSelectElement>('#lab-reps').value)
  const design = {
    arms: [
      { label: 'Doing nothing' },
      ...acts.map((text) => ({ label: text, act: { text, target: target() } })),
    ],
    days,
    replicates,
  }
  const list = jobs(design, w.day)
  const run: Lab = {
    design,
    day: w.day,
    from: { id: keeper.current, applied: keeper.applied, day: w.day },
    results: [],
    total: list.length,
    started: performance.now(),
  }
  labRun = run
  const start = { world: copyWorld(w) }
  showLab()
  runTrials(
    start,
    list.map((j, id) => ({ id, trial: j.trial })),
    (id, outcome) => {
      if (labRun !== run) return
      const { final: _final, ...rest } = outcome
      run.results.push({ arm: list[id].arm, replicate: list[id].replicate, ...rest })
      if (page === 'lab') {
        const bar = panel.querySelector<HTMLElement>('.meter i')
        if (bar) bar.style.width = Math.round((100 * run.results.length) / run.total) + '%'
        const text = panel.querySelector('#lab-progress')
        if (text) text.textContent = `Running ${num(run.results.length)} of ${num(run.total)} histories…`
      }
    },
    () => {
      if (labRun !== run) return
      run.finished = performance.now()
      if (page === 'lab') showLab()
      else toast('The comparison has finished. Open History to see it.')
    },
    (message) => {
      if (labRun === run) labRun = undefined
      toast(message)
      if (page === 'lab') showLab()
    }
  )
}
/** Run one history of an experiment again and make it a branch of the moment it started from. */
function keepArm(arm: number) {
  const run = labRun
  if (!run?.finished) return
  const a = run.design.arms[arm]
  const trial: Trial = {
    entries: [],
    from: 0,
    until: { day: run.day + run.design.days, applied: 0 },
    act: a.act,
    every: run.design.days,
    keep: true,
  }
  // The start world is rebuilt from the journal, so keep only while the start is still reachable.
  const t = keeper.book.find((x) => x.id === run.from.id)
  if (!t) return toast('The timeline this comparison started from is gone.')
  const entries = lineage(keeper.book, t.id)
  const f = nearest(framesOf(keeper.book, t.id), run.day, run.from.applied)
  if (!f) return toast('No saved moment comes before the start of this comparison.')
  open(
    'skip',
    title('Keeping a history', 'GitBranch') +
      `<p id="progress">Running ${e(a.label)} again from ${date(run.day)}…</p>`,
    true
  )
  void (async () => {
    const kept = held.get(f.key)
    const record = kept ? { schema: WORLD_SCHEMA, data: kept } : await frameRecord(f.key)
    // Replay to the start of the comparison, then run the arm itself.
    const toStart: Trial = {
      entries,
      from: f.applied,
      until: { day: run.day, applied: run.from.applied },
      every: 1e9,
      keep: true,
    }
    runTrials(
      { record, frame: f },
      [{ id: 0, trial: toStart }],
      (_, first) => {
        if (!first.final) return
        runTrials(
          { world: first.final },
          [{ id: 0, trial }],
          (_, o) => {
            close()
            if (o.error || !o.final) return toast(o.error ?? 'The history could not be kept.')
            speed = 0
            const branch = keeper.graft(
              run.from,
              o.final,
              o.prelude,
              `${t.label.replace(/ · .*$/, '')} · ${a.label}`
            )
            replace(o.final)
            toast(`Kept as ${branch.label}. You are there now; the timeline you came from is unchanged.`)
          },
          () => {},
          (m) => {
            close()
            toast(m)
          }
        )
      },
      () => {},
      (m) => {
        close()
        toast(m)
      }
    )
  })()
}
function showInquiry() {
  if (!investigation) questions = notable(w)
  open('inquire', inquiryPage(w, questions, investigation))
}
async function investigate(q: Question) {
  syncPilot()
  const id = keeper.current
  const entries = lineage(keeper.book, id)
  const f = nearest(framesOf(keeper.book, id), q.from, appliedBy(entries, q.from))
  const seen = observed(w, entries, q)
  if (!f) {
    investigation = {
      q,
      observed: seen,
      total: 0,
      done: 0,
      error: 'No saved moment comes before this period, so it cannot be rerun.',
    }
    return showInquiry()
  }
  const kept = held.get(f.key)
  const record = kept ? { schema: WORLD_SCHEMA, data: kept } : await frameRecord(f.key)
  // Your acts from the saved moment to the end of the period, the latest six at most.
  const acts = entries
    .map((x, i) => ({ x, i }))
    .filter(({ x, i }) => i >= f.applied && x.day <= q.to && x.kind !== 'chance')
    .map(({ i }) => i)
    .slice(-6)
  const list = probes(q, entries, { day: f.day, applied: f.applied }, 6, acts)
  const run: Inquiry = { q, observed: seen, total: list.length, done: 0 }
  investigation = run
  const results: (Probe & Outcome)[] = []
  showInquiry()
  runTrials(
    { record, frame: f },
    list.map((p, i) => ({ id: i, trial: p.trial })),
    (i, o) => {
      if (investigation !== run) return
      const { final: _final, ...rest } = o
      results.push({ ...list[i], ...rest })
      run.done = results.length
      const bar = page === 'inquire' && panel.querySelector<HTMLElement>('.meter i')
      if (bar) bar.style.width = Math.round((100 * run.done) / run.total) + '%'
      const text = page === 'inquire' && panel.querySelector('#lab-progress')
      if (text) text.textContent = `Rerunning ${num(run.done)} of ${num(run.total)} histories…`
    },
    () => {
      if (investigation !== run) return
      run.explanations = explain(q, entries, results)
      if (page === 'inquire') showInquiry()
    },
    (message) => {
      if (investigation !== run) return
      run.error = message
      if (page === 'inquire') showInquiry()
    }
  )
}

async function travelTo(id: string, day: number) {
  const t = keeper.book.find((t) => t.id === id)
  if (!t) return
  day = Math.max(0, Math.min(Math.round(day), t.head.day))
  const entries = lineage(keeper.book, id)
  const applied = appliedBy(entries, day)
  const frames = framesOf(keeper.book, id)
  const f = nearest(frames, day, applied)
  if (!f) throw new Error('No saved moment of this timeline comes before that day.')
  const kept = held.get(f.key)
  const record = kept ? { schema: WORLD_SCHEMA, data: kept } : await frameRecord(f.key)
  open(
    'skip',
    title('Travelling through time', 'History') +
      `<p id="progress">Replaying ${num(day - f.day)} days of ${e(t.label)} to ${date(day)}…</p>${btn('close', 'Cancel', 'X', 'chip')}`,
    true
  )
  worker = spawn()
  worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
    if (data.type === 'arrived') {
      speed = 0
      keeper.arrive(id, data.applied, data.w)
      replace(data.w)
      toast(
        keeper.past(w)
          ? `${date(w.day)} of ${t.label}. History replays until you act.`
          : `${date(w.day)} · the latest moment of ${t.label}`
      )
    } else if (data.type === 'error') {
      close()
      toast(data.message)
    }
  }
  worker.onerror = () => {
    close()
    toast('Time travel failed. Your world is unchanged.')
  }
  worker.postMessage({
    type: 'travel',
    record,
    frame: f,
    entries,
    until: { day, applied },
    checks: frames,
  })
}
async function act(action: string) {
  const [a, id] = action.split(':')
  if (a === 'cmd') {
    preview(action.slice(4))
    return
  }
  switch (a) {
    case 'close':
      close()
      break
    case 'audio':
      sound.toggle()
      $('#settings [data-do=audio]').innerHTML = icon(sound.enabled ? 'Volume2' : 'VolumeX', 19)
      if (page === 'settings') show(page)
      break
    case 'quality':
      scene.quality = id as Scene['quality']
      show('settings')
      break
    case 'cycle':
      scene.nightCycle = !scene.nightCycle
      show('settings')
      break
    case 'labels':
      hideLabels = !hideLabels
      show('settings')
      break
    case 'collapse':
      collapsed = !collapsed
      prevEvent = undefined
      refresh()
      break
    case 'pause':
      speedTo(speed ? 0 : lastSpeed)
      break
    case 'speed':
      speedTo(+id)
      break
    case 'globe':
      if (!w.config.planet) break
      following = false
      close()
      if (scene.inOrbit && position()) scene.focus(position()!, 1.5)
      else scene.globe()
      selection = {}
      break
    case 'pilot':
      startPilot(id === 'third' ? 'third' : 'first')
      break
    case 'edit-species':
      if (speciesDraft) open('species', editor(w, speciesDraft), true)
      break
    case 'introduce': {
      if (!speciesDraft || page !== 'species-preview') break
      const { kind, count, point } = speciesDraft
      const first = w.people.length
      mark()
      keeper.record(w, speciesEntry(w, kind, count, point))
      createSpecies(w, kind, count, point)
      close()
      await act('person:' + w.people[first].id)
      toast(kind.name + ' entered the world')
      break
    }
    case 'family':
      familyId = +id
      open('family', family(w, +id))
      break
    case 'faith':
      if (!id) {
        if (page === a && !modal) close()
        else show(a)
        break
      }
      faithId = +id
      open('congregation', faithPage(w, faithId))
      break
    case 'tracked':
      open('tracked', tracked(w))
      break
    case 'track': {
      const top = panel.scrollTop
      const ids = new Set(w.tracked)
      if (ids.has(+id)) ids.delete(+id)
      else ids.add(+id)
      w.tracked = [...ids]
      if (page === 'family') open(page, family(w, +id))
      else if (page === 'tracked') open(page, tracked(w))
      else show('inspect')
      panel.scrollTop = top
      break
    }
    case 'reset':
      following = false
      selection = {}
      close()
      scene.reset()
      break
    case 'zoom-in':
    case 'zoom-out':
      scene.zoom(a === 'zoom-in' ? 1.5 : 1 / 1.5)
      break
    case 'layer':
      scene.overlay = id as Scene['overlay']
      close()
      break
    case 'domain':
      domain = id as Page
      show('powers')
      break
    case 'town':
      townTab = id as TownTab
      show('inspect')
      break
    case 'metric':
      metric = id as typeof metric
      show('world')
      break
    case 'event': {
      const ev = w.events[+id]
      if (!ev) break
      if (ev.person) {
        void act('person:' + ev.person)
        break
      }
      if (ev.point) {
        scene.focus(ev.point, 1.6)
        pick({ point: ev.point })
      }
      toast(ev.text)
      break
    }
    case 'person':
    case 'village':
    case 'building': {
      if (modal) close()
      pick({ [a]: +id })
      const p = position()
      if (p) scene.focus(p, a === 'person' ? 6 : a === 'building' ? 4 : 1.7)
      break
    }
    case 'focus':
    case 'follow': {
      following = a === 'follow' && !following
      const p = position()
      if (p) scene.focus(p, selection.person ? 8 : 4)
      refresh()
      break
    }
    case 'gene':
      preview(
        'Set ' +
          id +
          ' to ' +
          $<HTMLInputElement>('#' + id).value +
          (id === 'lifespan' ? ' years' : '') +
          (selection.person ? ' for this person' : '')
      )
      break
    case 'news':
      $('#news').hidden = true
      try {
        localStorage.setItem('ominubis-news', edition)
      } catch {
        // Private windows may refuse. The note simply returns next time.
      }
      open('news', panels.news())
      break
    case 'edit':
    case 'talk':
    case 'proclaim':
    case 'utter':
    case 'road':
    case 'move': {
      close(true)
      // Offer the closest pair of towns, since far ones rarely share a coast.
      const pairs = w.villages.flatMap((v, i) => w.villages.slice(i + 1).map((u) => [v, u] as const))
      const gap = (p: (typeof pairs)[number]) => worldDistance(w, p[0], p[1])
      const pair = pairs.reduce<(typeof pairs)[number] | undefined>(
        (a, b) => (!a || gap(b) < gap(a) ? b : a),
        undefined
      )
      if (a === 'talk') input.value = 'Tell this person: '
      if (a === 'proclaim') input.value = 'Proclaim: '
      if (a === 'utter') input.value = 'Say: '
      if (a === 'move') input.value = 'Move this building to '
      if (a === 'road')
        input.value = `Build a road from ${pair?.[0].name ?? ''} to ${pair?.[1].name ?? ''}`
      input.focus()
      break
    }
    case 'enact':
      if (pending && !pending.error) {
        mark()
        const done = pending
        const towns = w.villages.length
        const branched = keeper.record(w, actEntry(w, done, done.heard ?? input.value, pendingAim))
        enact(w, done)
        if (branched) setTimeout(() => toast('History parted here. ' + branched.label + ' began.'), 3300)
        input.value = ''
        offers()
        toast(done.title)
        close()
        if (done.op?.kind === 'incarnate' && w.avatar) await act('person:' + w.avatar.person)
        else if (w.villages.length > towns) {
          const v = w.villages.at(-1)!
          await act('village:' + v.id)
          scene.focus(v, 4)
        } else {
          // Go and look at what was just made.
          const at = place(done)
          if (at) scene.focus(at, 2.2)
        }
      }
      break
    case 'hazard': {
      const h = ongoing(w).find((x) => x.id === +id)
      if (h) scene.focus(h, h.radius > 14 ? 1.1 : 1.7)
      break
    }
    case 'skip':
      skip(+id)
      break
    case 'rewind': {
      const point = checkpoints[+id]
      if (!keeper.book.some((t) => t.id === point.id)) break
      speed = 0
      const back = copyWorld(point.w)
      keeper.arrive(point.id, point.applied, back)
      replace(back)
      toast(`Back in ${date(w.day)}. History replays until you do something different.`)
      break
    }
    case 'goto': {
      const t = keeper.book.find((t) => t.id === id)
      if (t) await travelTo(id, t.head.day)
      break
    }
    case 'date': {
      const y = +$<HTMLInputElement>('#year-' + id).value
      if (y >= 1) await travelTo(id, (y - 1) * YEAR)
      break
    }
    case 'fork': {
      const t = keeper.branch(w)
      toast(t.label + ' began. Recorded acts of the old timeline will not happen here.')
      await catalog()
      break
    }
    case 'drop': {
      const t = keeper.book.find((t) => t.id === id)
      if (!t) break
      const n = keeper.book.filter((x) => x.parent === id).length
      open(
        'delete',
        title('Delete this timeline?', 'Trash2') +
          `<p>${e(t.label)}${n ? ' and every branch of it' : ''} will be removed from this device.</p><div class="actions">` +
          btn('worlds', 'Keep', undefined, 'chip') +
          btn('erase:' + id, 'Delete', 'Trash2', 'gold') +
          '</div>',
        true
      )
      break
    }
    case 'erase': {
      const gone = keeper.remove(id)
      queue(() => dropTimelines(gone.map((t) => t.id)))
      await catalog()
      break
    }
    case 'prune': {
      const before = keeper.book.reduce((n, t) => n + t.frames.length, 0)
      const now = keeper.current
      for (const t of keeper.book) {
        keeper.current = t.id
        keeper.prune(t.head.day)
        shelf.put(t)
      }
      keeper.current = now
      const after = keeper.book.reduce((n, t) => n + t.frames.length, 0)
      toast(`Kept ${after} of ${before} saved moments. Replays from thinned years take a little longer.`)
      await catalog()
      break
    }
    case 'worlds':
      await catalog()
      break
    case 'lab':
      showLab()
      break
    case 'beyond':
      open('beyond', beyondPage(w))
      break
    case 'lab-run':
      startLab()
      break
    case 'lab-stop':
      stopPool()
      labRun = undefined
      showLab()
      break
    case 'lab-keep':
      keepArm(Number(id))
      break
    case 'inquire':
      investigation = undefined
      showInquiry()
      break
    case 'ask':
      if (questions[Number(id)]) await investigate(questions[Number(id)])
      break
    case 'save':
      await save(w, $<HTMLInputElement>('#savename').value)
      await catalog()
      toast('Timeline saved locally')
      break
    case 'delete':
      open(
        'delete',
        title('Delete this save?', 'Trash2') +
          '<p>This permanently removes the selected timeline from this device.</p><div class="actions">' +
          btn('worlds', 'Keep', undefined, 'chip') +
          btn('remove:' + id, 'Delete', 'Trash2', 'gold') +
          '</div>',
        true
      )
      break
    case 'remove':
      await remove(id)
      await catalog()
      break
    case 'compare': {
      const other = await load(id)
      open(
        'compare',
        title('Compare timelines', 'History') +
          '<p>Saved · ' +
          e(other.config.name) +
          ' · ' +
          date(other.day) +
          '</p><p>Current · ' +
          e(w.config.name) +
          ' · ' +
          date(w.day) +
          '</p>' +
          (other.config.seed !== w.config.seed ? '<p>These worlds have different seeds.</p>' : '') +
          panels.comparison(other, w, true) +
          btn('worlds', 'Back to timelines', 'ChevronLeft', 'chip'),
        true
      )
      break
    }
    case 'load': {
      const next = await load(id)
      speed = 0
      keeper.begin(next, (await list()).find((s) => s.id === id)?.label ?? next.config.name, 'save')
      replace(next)
      toast('World restored · Paused')
      break
    }
    case 'preset': {
      const f = $<HTMLFormElement>('#genesis')
      f.population.value = id
      f.start.value = +id > 2 ? 'village' : 'wild'
      origins()
      break
    }
    case 'random':
      $<HTMLInputElement>('[name=seed]').value = panels.fresh().seed
      break
    default:
      if (page === a && !modal) close()
      else show(a)
  }
}
function fail(err: unknown) {
  console.error(err)
  toast(err instanceof Error ? err.message : 'Unable to complete action')
}
document.addEventListener('click', (ev) => {
  const b = (ev.target as HTMLElement).closest<HTMLElement>('[data-do]')
  if (b) act(b.dataset.do!).catch(fail)
})
backdrop.onclick = () => close()
input.oninput = offers
$('#command').onsubmit = (ev) => {
  ev.preventDefault()
  input.blur()
  if (!input.value.trim()) show('powers')
  else preview(input.value)
}
panel.oninput = (ev) => {
  const t = ev.target as HTMLInputElement
  if (t.id === 'search') {
    query = t.value
    results()
  }
  if (t.type === 'range') t.previousElementSibling!.textContent = t.value + t.dataset.unit
  if (t.name === 'population') origins()
  if (page === 'species' && speciesDraft && t.form) {
    $('#ration').textContent = ration(readDesign(t.form, speciesDraft.point).kind)
    $('#speciesError').textContent = ''
  }
}
panel.onsubmit = async (ev) => {
  ev.preventDefault()
  if (page === 'species' && speciesDraft) {
    speciesDraft = readDesign($<HTMLFormElement>('#speciesForm'), speciesDraft.point)
    const { kind, count, point } = speciesDraft
    const error = design(w, kind, count, point)
    if (error) {
      $('#speciesError').textContent = error
      return
    }
    open('species-preview', previewSpecies(w, speciesDraft), true)
    return
  }
  if (page !== 'new') return
  const f = new FormData($<HTMLFormElement>('#genesis'))
  const value = (k: string) => Number(f.get(k))
  const config: Config = {
    planet: true,
    name: String(f.get('name')).trim() || 'Terra',
    seed: String(f.get('seed')).trim() || 'Elysium',
    water: value('water') / 100,
    mountains: value('mountains') / 100,
    forest: value('forest') / 100,
    rain: value('rain') / 100,
    oxygen: value('oxygen'),
    temperature: value('temperature'),
    unrest: value('unrest'),
    size: value('size'),
    population: value('population'),
    start: f.get('start') === 'village' ? 'village' : 'wild',
    mode: f.get('mode') === 'progression' ? 'progression' : 'free',
  }
  const premise = {
    appetite: value('appetite'),
    abundance: f.has('abundance'),
    flight: f.has('flight'),
    amphibious: f.has('amphibious'),
    company: value('company'),
    sunlight: f.has('sunlight'),
    moist: f.has('moist'),
  }
  if (JSON.stringify(premise) !== JSON.stringify(natural)) config.nature = premise
  try {
    await save(w, w.config.name + ' · Previous world', 'previous')
  } catch {
    toast('Browser storage unavailable. Previous world could not be saved.')
  }
  input.value = ''
  speed = 1
  const made = createWorld(config)
  keeper.begin(made, config.name)
  replace(made)
}
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
    if (pilot.active && !page && !document.pointerLockElement) {
      stopPilot()
      return
    }
    if (!page) {
      following = false
      selection = {}
    }
    close()
    input.blur()
    return
  }
  if (
    modal ||
    /INPUT|SELECT|TEXTAREA/.test((ev.target as HTMLElement).tagName) ||
    ev.altKey ||
    ev.ctrlKey ||
    ev.metaKey
  )
    return
  if (ev.key === '+' || ev.key === '=') scene.zoom(1.5)
  if (ev.key === '-') scene.zoom(1 / 1.5)
  if (ev.key === '/') {
    ev.preventDefault()
    input.focus()
  }
  if (ev.key === ' ') {
    ev.preventDefault()
    act('pause')
  }
  if ('12345'.includes(ev.key)) speedTo(speeds[+ev.key - 1][0])
  if (pilot.active) return
  if (ev.key.toLowerCase() === 'g') void act('globe')
  if (ev.key === 'q' || ev.key === 'e') scene.orbit(ev.key === 'q' ? -0.5 : 0.5)
})
$('#scene').addEventListener('pointerdown', () => (following = false))
keeper.begin(w, w.config.name)
replace(w)
let last = performance.now(),
  lastUi = 0,
  lastTick = 0
function frame(now: number) {
  const dt = Math.max(0, Math.min(1, (now - last) / 1000))
  last = now
  const paused = modal || !speed
  if (!paused) {
    // Time runs in seconds. The world takes its daily step each midnight.
    const clock = clockOf(w) + speed * dt
    const ticks = Math.floor(clock / DAY)
    w.clock = clock - ticks * DAY
    if (ticks) {
      syncPilot()
      const prev = Math.floor(w.day / 30)
      for (let i = 0; i < ticks; i++) {
        advance(w, 1)
        const { done, diverged } = keeper.day(w)
        if (done.length)
          toast(
            done.length > 1 ? done.length + ' recorded acts happened again' : 'Again: ' + done[0].title
          )
        if (diverged)
          toast(`“${diverged.entry.title}” no longer fit. ${diverged.branch.label} began here.`)
      }
      if (Math.floor(w.day / 30) > prev) mark()
      if (now - lastUi > 160 || speed < DAY) {
        refresh()
        // Checking every power is only worth repeating when the player asks.
        if (page !== 'powers') results()
        lastUi = now
      }
    }
  }
  if (now - lastTick > 90) {
    tick()
    lastTick = now
  }
  if (pilot.active && !modal) {
    const body = embodied(w)
    if (!body) stopPilot()
    else {
      pilot.step(w, body, Math.min(dt, 0.25), (id) => scene.where(id))
      if (strayed()) syncPilot()
      scene.pilot = {
        id: body.id,
        x: pilot.x,
        z: pilot.z,
        heading: pilot.heading,
        pitch: pilot.pitch,
        moved: pilot.moved,
        scale: pilot.scale,
      }
    }
  } else if (scene.pilot) scene.pilot = { ...scene.pilot, moved: 0 }
  const p = following && !pilot.active && position()
  if (p) scene.focus(p)
  scene.rate = speed
  scene.update(w, dt, paused, selection)
  labels()
  sound.update(w, scene.center, scene.level, scene.fury)
  requestAnimationFrame(frame)
}
frame(last)
$('#loading').hidden = true
try {
  $('#news').hidden = localStorage.getItem('ominubis-news') === edition
} catch {
  $('#news').hidden = false
}
