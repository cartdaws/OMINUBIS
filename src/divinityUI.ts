import { decrees } from './decree'
import { alive, axes, creedOf, distance, rites, sense, type Creed, type Sect } from './doctrine'
import { YEAR, type Person, type Village, type World } from './model'
import { embodied } from './presence'
import { btn, command, date, escape as e, num, pct, row, title } from './ui'

const leader = (w: World, s: Sect) => w.people.find((p) => p.id === s.leader)
const plural = (n: number, word: string) => num(n) + ' ' + (n === 1 ? word : word + 's')

/** Each conviction as a mark between its two poles. */
function creed(c: Creed, other?: Creed) {
  const mark = (x: number, cls = '') =>
    `<i class="${cls}" style="left:${(50 + 48 * x).toFixed(1)}%"></i>`
  return (
    '<div class="creed">' +
    axes
      .map(
        ([a, b], i) =>
          `<span>${b}</span><div>${other ? mark(other[i], 'other') : ''}${mark(c[i])}</div><span>${a}</span>`
      )
      .join('') +
    '</div>'
  )
}

export function faiths(w: World) {
  const body = embodied(w)
  const known = alive(w)
    .slice()
    .sort((a, b) => b.members - a.members)
  const ended = (w.doctrine?.sects ?? []).filter((s) => s.ended !== undefined && s.peak >= 4)
  const force = decrees(w)
  const teachings = w.doctrine?.teachings ?? []
  const holders = (id: number) => w.people.filter((p) => p.heard?.includes(id)).length
  return (
    title('Faith and presence', 'Sun') +
    '<div class="flex">' +
    btn('proclaim', 'Speak to everyone', 'Feather', 'chip') +
    btn('beyond', 'Death: rules and beliefs', 'Ghost', 'chip') +
    (w.presence
      ? command('Withdraw my presence', 'Withdraw presence', 'Eye')
      : command('Manifest here', 'Manifest here', 'Eye')) +
    (body
      ? btn('person:' + body.id, body.name, 'Users', 'chip')
      : command('Walk among them', 'Walk among them', 'Users')) +
    '</div>' +
    (w.presence
      ? row(
          'Your presence',
          `${w.presence.x}, ${w.presence.z} · seen by ${plural(Object.keys(w.presence.seen).length, 'person').replace('persons', 'people')}`
        )
      : '') +
    '<h3>Decrees in force</h3>' +
    (force
      .map(
        (d) =>
          `<div class="row"><span>${e(d.label)}</span><b>${d.end === undefined ? 'Until lifted' : plural(d.end - w.day, 'day')}</b></div>` +
          command('Lift decree ' + d.id, 'Lift', 'Undo2')
      )
      .join('') || '<p>None. Try “Stop rainfall in the tropics for 2 years”.</p>') +
    '<h3>Living faiths</h3>' +
    (known
      .map((s) =>
        btn(
          'faith:' + s.id,
          `${s.name} · ${num(s.members)} · ${sense(s.creed, 2)}`,
          s.scripture ? 'BookOpen' : 'Sun',
          'line'
        )
      )
      .join('') || '<p>No congregation has formed yet.</p>') +
    '<h3>Teachings</h3>' +
    (teachings
      .slice(0, 12)
      .map((t) => {
        const who =
          t.speaker === undefined
            ? 'You'
            : (w.people.find((p) => p.id === t.speaker)?.name ?? w.dead[t.speaker]?.name ?? 'You')
        return `<blockquote>“${e(t.text)}”<small>${e(who)} · ${date(t.day)} · remembered by ${num(holders(t.id))}</small>${t.readings.length ? `<small>${t.readings.map((r) => e(r.name) + ' heard ' + e(r.sense)).join(' · ')}</small>` : '<small>Nobody took it to heart.</small>'}</blockquote>`
      })
      .join('') ||
      '<p>You have taught nothing yet. Speak, and see what people make of your words.</p>') +
    (ended.length
      ? '<h3>Faiths that ended</h3>' +
        ended
          .map((s) =>
            btn(
              'faith:' + s.id,
              `${s.name} · ${plural(s.peak, 'follower')} at its height`,
              'Skull',
              'line'
            )
          )
          .join('')
      : '') +
    (w.incarnations?.length
      ? '<h3>Lives you have led</h3>' +
        w.incarnations
          .map((x) => row(x.name, `${x.fate} · ${date(x.ended)} · known to ${num(x.known)}`))
          .join('')
      : '')
  )
}

export function faith(w: World, id: number) {
  const s = w.doctrine?.sects.find((s) => s.id === id)
  if (!s) return title('Forgotten faith', 'Sun') + '<p>No record of this faith remains.</p>'
  const head = leader(w, s)
  const flock = w.people.filter((p) => p.sect === s.id)
  const parent = w.doctrine!.sects.find((x) => x.id === s.parent)
  const branches = w.doctrine!.sects.filter((x) => x.parent === s.id)
  const founder =
    s.founder === undefined
      ? undefined
      : (w.people.find((p) => p.id === s.founder)?.name ?? w.dead[s.founder]?.name)
  const believed = flock.filter((p) => p.creed)
  const towns = w.villages
    .map((v) => ({ v, n: flock.filter((p) => p.village === v.id).length }))
    .filter(({ n }) => n)
    .sort((a, b) => b.n - a.n)
  const average = believed.length
    ? s.creed.map((_, i) => believed.reduce((sum, p) => sum + p.creed![i], 0) / believed.length)
    : undefined
  return (
    title(s.name, 'Sun') +
    `<p>Teaches ${e(sense(s.creed, 3))}.</p>` +
    row('Followers', num(flock.length) + (s.ended === undefined ? '' : ' · ended ' + date(s.ended))) +
    row('Founded', date(s.day) + (founder ? ' by ' + founder : '')) +
    (parent ? btn('faith:' + parent.id, 'Broke from the ' + parent.name, 'Undo2', 'line') : '') +
    row('Doctrine', s.scripture ? 'Written down' : 'Passed on by word of mouth') +
    row('Reinterpreted', plural(s.revisions, 'time')) +
    (s.rite
      ? row(
          'Shared rite',
          {
            gathering: 'Gathering',
            fast: 'Fast',
            alms: 'Almsgiving',
            vigil: 'Vigil',
            festival: 'Festival',
            sabbath: 'Day of rest',
            pilgrimage: 'Shared labor',
          }[s.rite]
        )
      : '') +
    row('Latest offerings', s.offerings.toFixed(1) + ' coins') +
    '<h3>Doctrine and followers</h3>' +
    creed(s.creed, average) +
    (average
      ? '<small>Bright marks show the doctrine. Pale marks show what followers believe on average.</small>'
      : '') +
    (head
      ? '<h3>Leader</h3>' +
        btn('person:' + head.id, head.name + ' · ' + sense(creedOf(w, head), 2), 'Users', 'line')
      : '') +
    (towns.length
      ? '<h3>Where it is kept</h3>' +
        towns
          .map(({ v, n }) => btn('village:' + v.id, v.name + ' · ' + num(n), 'House', 'line'))
          .join('')
      : '') +
    (branches.length
      ? '<h3>Branches</h3>' + branches.map((x) => btn('faith:' + x.id, x.name, 'Sun', 'line')).join('')
      : '') +
    btn('faith', 'All faiths', 'ChevronLeft', 'line')
  )
}

/** Which faiths a town keeps, beyond the one it is known for. */
export function devotion(w: World, v: Village) {
  const people = w.people.filter((p) => p.village === v.id && p.age >= 14 * YEAR)
  if (!people.length || !w.doctrine) return ''
  const rows = alive(w)
    .map((s) => ({ s, n: people.filter((p) => p.sect === s.id).length }))
    .filter(({ n }) => n)
    .sort((a, b) => b.n - a.n)
  const none = people.filter((p) => p.sect === undefined).length
  return (
    '<h3>Faiths</h3>' +
    rows
      .map(({ s, n }) => btn('faith:' + s.id, `${s.name} · ${pct(n / people.length)}`, 'Sun', 'line'))
      .join('') +
    row('Follow no faith', pct(none / people.length)) +
    '<div class="flex">' +
    command('Unite the faiths', 'Unite', 'Users') +
    command('Stir a schism', 'Divide', 'Zap') +
    command('Set the faith in writing', 'Write down', 'BookOpen') +
    '</div>'
  )
}

export function beliefs(w: World, p: Person) {
  if (!p.creed) return ''
  const s = w.doctrine?.sects.find((s) => s.id === p.sect)
  const t = w.doctrine?.teachings.find((t) => t.id === p.heard?.[0])
  const suspicion = w.avatar?.known[p.id]
  return (
    '<h3>Beliefs</h3>' +
    (s
      ? btn('faith:' + s.id, s.name + (s.leader === p.id ? ' · leader' : ''), 'Sun', 'line') +
        row('Agreement with its doctrine', pct(Math.max(0, 1 - distance(p.creed, s.creed))))
      : row('Faith', 'None')) +
    creed(p.creed, s?.creed) +
    (t ? `<p>Remembers “${e(t.text)}”</p>` : '') +
    (suspicion && suspicion > 0.05
      ? row('Thinks you are among them', suspicion >= 1 ? 'Certain' : pct(suspicion))
      : '')
  )
}

/** Controls for the body you wear. Everything else about it is an ordinary life. */
export function embodiment(w: World, p: Person) {
  const a = w.avatar
  if (a?.person !== p.id) return ''
  const order = a.order
  const known = Object.values(a.known)
  const certain = known.filter((x) => x >= 1).length
  return (
    '<h3>Your mortal life</h3>' +
    row(
      'Doing',
      !order
        ? 'Whatever this body would do'
        : order.kind === 'go'
          ? `Walking to ${order.goal.x}, ${order.goal.z} · ${plural(order.path.length, 'step')} left`
          : order.kind === 'rest'
            ? 'Resting'
            : order.kind === 'held'
              ? 'Going wherever you walk'
              : 'Working as a ' + order.job.toLowerCase()
    ) +
    row('Know who you are', num(certain)) +
    row('Suspect something', num(known.filter((x) => x < 1 && x > 0.15).length)) +
    '<div class="flex">' +
    btn('pilot:first', 'Walk in first person', 'ScanEye', 'gold') +
    btn('pilot:third', 'Over the shoulder', 'Footprints', 'chip') +
    btn('utter', 'Say something', 'Feather', 'chip') +
    command('Rest this body', 'Rest', 'Moon') +
    command('Multiply the bread', 'Multiply bread', 'Wheat') +
    command('Reveal who I am', 'Reveal yourself', 'Sun') +
    (order ? command('Live as they do', 'Live freely', 'Leaf') : '') +
    '</div><div class="flex">' +
    ['Farmer', 'Builder', 'Healer', 'Scholar', 'Artisan', 'Priest']
      .map((k) => command('Work as a ' + k.toLowerCase(), k, 'Hammer'))
      .join('') +
    '</div><div class="flex">' +
    command('Ascend', 'Ascend', 'ArrowUp') +
    command('Leave this body', 'Leave this body', 'Undo2') +
    '</div><small>To walk, select a place on the map and choose Walk here. To heal, select a person within five tiles.</small>'
  )
}
