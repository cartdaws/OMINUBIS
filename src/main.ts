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
import { hud, quick, speeds } from './hud'
import { $, btn, ib, icon, escape as e, title, num, date, food, faith, clockOf, hour, DAY } from './ui'
import type { Icon } from './ui'
import * as panels from './panels'
import { faith as faithPage, faiths } from './divinityUI'
import { powerList, type Page, type TownTab } from './civilizationUI'
import { save, load, list, remove } from './storage'
import { plan, forecast, enact, unknown, type Plan } from './divine'
import { domainOf, lookup } from './powers'
import type { SkipProgress } from './worker'

/** Bump this to show the note about new features once more. */
const edition = '0.4.4'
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
let checkpoints: World[] = [],
  pending: Plan | undefined,
  worker: Worker | undefined,
  prevEvent: object | undefined
let hideLabels = false
let domain: Page = 'Essentials',
  townTab: TownTab = 'Overview'
let speciesDraft: Draft | undefined
let familyId = 0,
  faithId = 0
const sound = new Sound()
const panel = $('#panel'),
  backdrop = $('#backdrop')
$('#hud').innerHTML = hud()
const input = $<HTMLInputElement>('#words')
const scene = init()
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
  checkpoints.unshift(copyWorld(w))
  checkpoints.length = Math.min(checkpoints.length, w.config.size > 64 || w.people.length > 500 ? 5 : 10)
}
function replace(next: World, reset = true) {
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
function refresh() {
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
  document.body.className = ''
  document.querySelectorAll('#tools button').forEach((b) => b.classList.remove('selected'))
  refresh()
}
function open(name: string, html: string, dialog = false) {
  page = name
  modal = dialog
  $('#hud').inert = $('#labels').inert = dialog
  document.body.className = dialog ? 'dialog' : 'drawer'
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
            : '') +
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
      open(name, panels.time(w, checkpoints), true)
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
 ${btn('worlds', 'Worlds & saves', 'Save', 'line')}<small>OMINUBIS · Divinity 0.4.4</small>`,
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
  if (page === 'worlds') open('worlds', panels.worlds(saves, w), true)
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
  input.value = s
  const p = plan(w, s, target())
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
  if (!p.error) {
    const { baseline, changed, days } = forecast(w, p)
    content +=
      `<small class="accent">${e(p.systems.join(' · '))}</small><h3>Estimate after ${days} days</h3>` +
      panels.comparison(baseline, changed) +
      `<p>${e(p.risks)}</p><small>Two simulated futures from this moment. Further interventions can change the outcome.</small>`
  }
  open(
    'preview',
    content +
      `<div class="actions">${btn('edit', 'Edit', 'Pencil', 'chip')}${btn('close', 'Cancel', undefined, 'chip')}${p.error ? btn('powers', 'Powers', 'Sparkles', 'gold') : btn('enact', 'Confirm', 'Check', 'gold')}</div>`,
    true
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
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }: MessageEvent<SkipProgress>) => {
    if (data.w) {
      mark()
      speed = 0
      replace(data.w, false)
      toast('Advanced ' + num(days) + ' days')
      return
    }
    $('#progress').textContent = num(data.done) + ' / ' + num(days) + ' days'
  }
  worker.onerror = () => {
    close()
    toast('Time travel failed. Your world is unchanged.')
  }
  worker.postMessage({ w, days })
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
    case 'edit-species':
      if (speciesDraft) open('species', editor(w, speciesDraft), true)
      break
    case 'introduce': {
      if (!speciesDraft || page !== 'species-preview') break
      const { kind, count, point } = speciesDraft
      const first = w.people.length
      mark()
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
        enact(w, done)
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
    case 'skip':
      skip(+id)
      break
    case 'rewind': {
      const target = checkpoints[+id]
      await save(w, w.config.name + ' · Before rewind')
      speed = 0
      replace(copyWorld(target))
      toast('History restored. Original timeline saved.')
      break
    }
    case 'worlds':
      await catalog()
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
      await save(w, w.config.name + ' · Before load', 'previous')
      speed = 0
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
  replace(createWorld(config))
}
window.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape') {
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
  if (ev.key.toLowerCase() === 'g') void act('globe')
  if (ev.key === 'q' || ev.key === 'e') scene.orbit(ev.key === 'q' ? -0.5 : 0.5)
})
$('#scene').addEventListener('pointerdown', () => (following = false))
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
      const prev = Math.floor(w.day / 30)
      advance(w, ticks)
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
  const p = following && position()
  if (p) scene.focus(p)
  scene.rate = speed
  scene.update(w, dt, paused, selection)
  labels()
  sound.update(w, scene.center, scene.level)
  requestAnimationFrame(frame)
}
frame(last)
$('#loading').hidden = true
try {
  $('#news').hidden = localStorage.getItem('ominubis-news') === edition
} catch {
  $('#news').hidden = false
}
