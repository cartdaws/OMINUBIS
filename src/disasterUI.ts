import { forms } from './calamity'
import { ongoing, type Hazard } from './disasters'
import { gridDistance } from './civ'
import { YEAR, type Point, type World } from './model'
import { btn, command, date, escape as e, icon, num, row, title, type Icon } from './ui'

// What is raging now, what it has cost, and how restless the world is by itself.

const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
/** People close enough to be hurt. */
const inWay = (w: World, h: Hazard) =>
  w.people.filter((p) => gridDistance(w, p, h) <= h.radius * (h.form === 'eruption' ? 1.6 : 1)).length
const left = (w: World, h: Hazard) => {
  const days = h.end - w.day
  return days <= 0 ? 'ending today' : days === 1 ? '1 day left' : days + ' days left'
}
const place = (w: World, at: Point) => {
  let name = '',
    best = 30
  for (const v of w.villages) {
    const d = gridDistance(w, v, at)
    if (d < best) {
      best = d
      name = v.name
    }
  }
  return name
    ? (best < 7 ? 'at ' : 'near ') + name
    : (w.tiles[Math.round(at.z) * w.config.size + Math.round(at.x)]?.h ?? 0) > 0
      ? 'in the wilds'
      : 'at sea'
}
const emblem = (h: Hazard): Icon =>
  h.form === 'eruption' || h.form === 'slide'
    ? 'Mountain'
    : ['rain', 'storm', 'wave', 'flood'].includes(h.form)
      ? 'CloudRain'
      : h.form === 'spell' && h.matter === 'dark'
        ? 'Moon'
        : 'Zap'
/** Warnings over the map: whatever threatens the most people first. */
export function warnings(w: World) {
  const list = ongoing(w)
    .map((h) => ({ h, near: inWay(w, h) }))
    .sort((a, b) => b.near - a.near || b.h.power - a.h.power || a.h.id - b.h.id)
  if (!list.length) return ''
  return (
    list
      .slice(0, 2)
      .map(
        ({ h, near }) =>
          `<button class="glass peril" data-do="hazard:${h.id}" title="Go there">${icon(emblem(h), 17)}<span>${e(capital(h.name.replace(/^the /, '')))}<small>${near ? num(near) + ' in its way' : e(capital(place(w, h)))} · ${left(w, h)}</small></span></button>`
      )
      .join('') +
    (list.length > 2
      ? `<button class="glass peril more" data-do="disasters">${list.length - 2} more</button>`
      : '')
  )
}
const moods: [number, string, string][] = [
  [0, 'Never', 'Quiet the restless earth'],
  [1, 'Ordinary', 'Let nature take its course'],
  [5, 'Violent', 'Make nature violent'],
]
export function disasterPage(w: World) {
  const d = w.disasters,
    list = ongoing(w),
    unrest = d?.unrest ?? 0
  const said = (s: string, name: string) => command(s, name)
  return (
    title('Disasters', 'Zap') +
    '<p>Ask for anything: “giant tsunami”, “acid rain for 20 days”, “tornado of teapots”. It strikes what you have selected, or the middle of the view.</p>' +
    `<div class="flex">${[
      ['Erupt a volcano here', 'Volcano'],
      ['tsunami', 'Tsunami'],
      ['earthquake', 'Earthquake'],
      ['tornado', 'Tornado'],
      ['hurricane', 'Hurricane'],
      ['meteor', 'Meteor'],
      ['wildfire', 'Wildfire'],
      ['acid rain', 'Acid rain'],
      ['locusts', 'Locusts'],
      ['random disaster', 'Surprise me'],
    ]
      .map(([s, name]) => said(s, name))
      .join('')}${btn('domain:Disasters', 'All of them', 'ChevronRight', 'chip')}</div>` +
    '<h3>Under way</h3>' +
    (list.length
      ? list
          .map(
            (h) =>
              `<section class="raging"><button class="line" data-do="hazard:${h.id}"><span>${e(capital(h.name.replace(/^the /, '')))}<small>${e(capital(place(w, h)))} · ${left(w, h)}${h.natural ? ' · natural' : ''}</small></span>${icon('Target', 15)}</button><small>${[
                inWay(w, h) ? num(inWay(w, h)) + ' in its way' : 'Nobody in its way',
                h.dead ? num(h.dead) + ' dead' : '',
                h.fallen ? num(h.fallen) + ' buildings lost' : '',
                forms[h.form].pace && Math.hypot(h.dx, h.dz) > 0.2 ? 'moving ' + bearing(h) : '',
              ]
                .filter(Boolean)
                .join(
                  ' · '
                )}</small>${btn(`cmd:Calm ${h.name} at ${Math.round(h.x)}, ${Math.round(h.z)}`, 'Calm it', 'Leaf', 'chip')}</section>`
          )
          .join('') + (list.length > 1 ? command('Calm every disaster', 'Calm all of them', 'Leaf') : '')
      : '<p>The world is calm.</p>') +
    '<h3>Natural disasters</h3><div class="flex">' +
    moods
      .map(([v, name, say]) =>
        btn(
          v === unrest ? 'disasters' : 'cmd:' + say,
          name,
          undefined,
          'chip' + (v === unrest ? ' active' : '')
        )
      )
      .join('') +
    '</div><p>Quakes follow the mountains, hurricanes are born over warm seas, and fires start where woods are dry.</p>' +
    row('Seen by this world', num(d?.count ?? 0)) +
    memories(w)
  )
}
function bearing(h: Hazard) {
  const a = Math.round((Math.atan2(h.dz, h.dx) / Math.PI) * 4 + 8) % 8
  return ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'][a]
}
/** Places a town still avoids, and how many of the living remember why. */
function memories(w: World) {
  const scars = [...(w.disasters?.scars ?? [])].reverse().slice(0, 8)
  if (!scars.length) return ''
  return (
    '<h3>Remembered</h3>' +
    scars
      .map((s) => {
        const old = w.people.filter(
          (p) => gridDistance(w, p, s) < 45 && p.age > w.day - s.day + 5 * YEAR
        ).length
        return row(
          capital(s.name.replace(/^the /, '')) + ', ' + date(s.day).split(' · ')[0].toLowerCase(),
          old ? num(old) + ' remember' : 'forgotten'
        )
      })
      .join('') +
    '<p>While people remember, their town is wary of building there.</p>'
  )
}
