import { mouths, movement, range, reserves, seabed, together } from './biology'
import { architecture, housing, styles } from './eras'
import { remember } from './life'
import { landing } from './people'
import {
  YEAR,
  clamp,
  hash,
  log,
  tile,
  worldDistance,
  type Building,
  type Person,
  type Village,
  type World,
} from './model'
import { strike } from './creation'
import { mourn, relation, resent, strain, tide } from './politics'
import { might, wounds } from './war'
import { townPower, vacant, type Power } from './edict'
import { intelligible, society } from './society'

// Where a civilization reaches and what it leaves behind.

/** Recent contact between two towns, lower id first. Drawn on the globe and the ground. */
export type Route = { a: number; b: number; day: number; volume: number }
export function traffic(w: World, from: Village, to: Village, volume: number) {
  if (!w.config.planet) return
  const [a, b] = from.id < to.id ? [from.id, to.id] : [to.id, from.id]
  const routes = (w.routes ??= [])
  const known = routes.find((r) => r.a === a && r.b === b)
  if (known) {
    known.volume = known.volume * 0.7 + volume
    known.day = w.day
    return
  }
  routes.push({ a, b, day: w.day, volume })
  if (routes.length > 40) {
    const oldest = routes.reduce((x, y) => (x.day <= y.day ? x : y))
    w.routes = routes.filter((r) => r !== oldest)
  }
}

/** Land a town can use follows from its numbers and how its people move. */
export const territory = (w: World, v: Village, people: Person[]) =>
  people.length
    ? (10 + Math.min(14, 1.6 * Math.sqrt(people.length))) *
        (1 + 0.35 * (range(together(w, people)) - 1)) +
      (v.society?.territory ?? 0)
    : 0

function borders(w: World, towns: Map<Village, Person[]>) {
  const list = [...towns.keys()]
  const reach = new Map(list.map((v) => [v, territory(w, v, towns.get(v)!)]))
  for (const v of list) v.society!.rivals = []
  for (const [i, v] of list.entries())
    for (const u of list.slice(i + 1)) {
      const a = v.society!,
        b = u.society!
      const status = relation(v, u)
      const fought = a.wars.includes(u.id)
      if (status === 'War' && !fought) {
        a.wars.push(u.id)
        b.wars.push(v.id)
      } else if (status !== 'War' && fought) {
        a.wars = a.wars.filter((id) => id !== u.id)
        b.wars = b.wars.filter((id) => id !== v.id)
        // The side that had the better of the fighting dictates the frontier.
        const [winner, loser] = tide(v, u) >= 0 ? [v, u] : [u, v]
        winner.society!.territory = Math.min(8, winner.society!.territory + 3)
        loser.society!.territory = Math.max(-8, loser.society!.territory - 3)
        log(w, 'society', `${winner.name} took borderlands from ${loser.name} in the settlement.`, loser)
      }
      const span = reach.get(v)! + reach.get(u)!
      const distance = worldDistance(w, v, u)
      if (distance >= span) continue
      a.rivals.push(u.id)
      b.rivals.push(v.id)
      // Overlapping claims hurt most when either side is short of food.
      const scarce = (t: Village) => clamp(1 - t.food / (1 + 10 * mouths(w, towns.get(t)!)))
      const pressure = (1 - distance / span) * (0.8 + scarce(v) + scarce(u))
      if (status === 'Alliance') continue
      strain(v, u, pressure + 0.4 * (1 - intelligible(v, u)))
      // Hungry people resent whoever farms the land between them.
      resent(v, u, 1.5 * (1 - distance / span) * scarce(v))
      resent(u, v, 1.5 * (1 - distance / span) * scarce(u))
    }
  // Fighting injures particular people, who can no longer work or care as before.
  for (const [v, people] of towns) {
    if (!v.society!.wars.length) continue
    const foes = [...towns].filter(([u]) => v.society!.wars.includes(u.id))
    const theirs = Math.max(0, ...foes.map(([u, group]) => might(w, u, group)))
    if (!theirs) continue
    const hurt = new Map(
      wounds(w, v, people, theirs / (theirs + might(w, v, people))).map(({ p, harm }) => [p, harm])
    )
    const lost = strike(w, [...hurt.keys()], 'the fighting', (p) => hurt.get(p)!)
    if (!lost) continue
    mourn(v, lost)
    log(w, 'society', `${lost} from ${v.name} died in the fighting.`, v)
    for (const [u] of foes) resent(v, u, 4 * lost)
  }
}

export function collapse(w: World, b: Building) {
  b.ruin = true
  b.progress = 0.35
  b.wear = 1
  ++w.structuresVersion
}
/** Bodies that lose the sea abandon what they built there. A town center moves to the nearest shore. */
export function flood(w: World) {
  for (const v of w.villages) {
    if (w.people.some((p) => p.village === v.id && movement(w, p).swim)) continue
    const sunk = w.buildings.filter((b) => b.village === v.id && !b.ruin && seabed(tile(w, b)))
    for (const b of sunk) collapse(w, b)
    const shore = seabed(tile(w, v)) && landing(w, v)
    if (shore) Object.assign(v, { x: shore.x, z: shore.z })
    if (sunk.length || shore)
      log(w, 'society', `The sea reclaimed ${sunk.length} buildings of ${v.name}.`, v)
  }
}
/** Unused buildings decay for three years, stand as ruins, then return to the soil. */
function decay(w: World, v: Village, residents: Person[]) {
  const people = residents.length
  const sites = w.buildings.filter((b) => b.village === v.id && b.progress >= 1)
  const spare = housing(v, sites) - 2.5 * people - 10
  const houses = sites.filter((b) => b.kind === 'House')
  const idle = new Set(spare > 12 ? houses.slice(-Math.floor(spare / 12)) : [])
  // Fields return to the wild once a town with ample stores has no farmers left.
  if (!residents.some((p) => p.job === 'Farmer') && reserves(v.food, mouths(w, residents)) > 24)
    for (const b of sites) if (b.kind === 'Farm') idle.add(b)
  const vanished = new Set<Building>()
  for (const b of w.buildings) {
    if (b.village !== v.id) continue
    if (b.ruin) {
      b.wear = (b.wear ?? 1) + 10 / (20 * YEAR)
      if (b.wear >= 2) vanished.add(b)
    } else if (b.progress >= 1 && (!people || idle.has(b))) {
      b.wear = (b.wear ?? 0) + 10 / (3 * YEAR)
      if (b.wear < 1) continue
      collapse(w, b)
      log(w, 'nature', `An abandoned ${b.kind.toLowerCase()} in ${v.name} fell to ruin.`, b)
    } else if (b.wear) delete b.wear
  }
  if (!vanished.size) return
  w.buildings = w.buildings.filter((b) => !vanished.has(b))
  ++w.structuresVersion
}

const cost = (level: number) => [6 + 3 * level, 4 * level]
function outdated(w: World, v: Village) {
  const level = architecture(v)
  return w.buildings
    .filter((b) => b.village === v.id && b.progress >= 1 && b.kind !== 'Farm' && (b.era ?? 0) < level)
    .sort((a, b) => (a.era ?? 0) - (b.era ?? 0) || a.id - b.id)[0]
}
/** Builders with nothing urgent to raise bring the oldest structure up to date. */
function renovate(w: World, v: Village, people: Person[]) {
  const b = outdated(w, v)
  const builders = people.filter((p) => p.action === 'Building').length
  if (!b || !builders || w.buildings.some((x) => x.village === v.id && x.progress < 1 && !x.ruin)) return
  const level = (b.era ?? 0) + 1
  const [wood, stone] = cost(level)
  if (v.wood < wood || v.stone < stone) return
  v.wood -= wood
  v.stone -= stone
  b.era = level
  ++w.structuresVersion
  if (w.buildings.filter((x) => x.village === v.id && x.era === level).length === 1)
    log(
      w,
      'build',
      `${v.name} rebuilt its first ${b.kind.toLowerCase()} in the ${styles[level].toLowerCase()} style.`,
      b
    )
}

export function territoryDay(w: World) {
  if (!w.config.planet || w.day % 10) return
  const inhabited = new Set(w.people.map((p) => p.village))
  const towns = new Map<Village, Person[]>()
  for (const v of w.villages) {
    if (v.frozen) continue
    const people = w.people.filter((p) => p.village === v.id && !p.frozen && p.health > 0)
    if (!people.length) {
      if (!inhabited.has(v.id)) decay(w, v, [])
      continue
    }
    society(w, v)
    decay(w, v, people)
    renovate(w, v, people)
    towns.set(v, people)
  }
  borders(w, towns)
  if (w.routes) w.routes = w.routes.filter((r) => w.day - r.day <= YEAR)
}

export const territoryPowers: Power[] = [
  townPower(
    'Renovate the settlement',
    2,
    ['Modernize the city', 'Renovate the city'],
    (w, v, people) => {
      if (!people.length) return vacant
      const level = architecture(v)
      if (!outdated(w, v)) return `Every building already uses the ${styles[level].toLowerCase()} style.`
      return () => {
        for (const b of w.buildings)
          if (b.village === v.id && b.progress >= 1 && b.kind !== 'Farm') b.era = level
        ++w.structuresVersion
      }
    }
  ),
  townPower('Restore the ruins', 2, ['Raise the ruins'], (w, v) => {
    const ruins = w.buildings.filter((b) => b.village === v.id && b.ruin)
    if (!ruins.length) return 'There are no ruins here.'
    return () => {
      for (const b of ruins) {
        delete b.ruin
        delete b.wear
        b.progress = 1
      }
      ++w.structuresVersion
    }
  }),
  townPower('Reduce this place to ruins', 3, ['Destroy this city', 'Ruin this city'], (w, v) => {
    const sites = w.buildings.filter((b) => b.village === v.id && !b.ruin)
    return sites.length
      ? () => {
          for (const b of sites) collapse(w, b)
        }
      : 'Nothing stands here.'
  }),
  townPower('Expand the borders', 2, ['Expand their territory'], (w, v, people) => {
    if (!people.length) return vacant
    if ((v.society?.territory ?? 0) >= 8) return 'These borders cannot grow further.'
    return () => {
      const s = society(w, v)
      s.territory = Math.min(8, s.territory + 4)
    }
  }),
]

export function reportTerritory(w: World, v: Village): string {
  if (!w.config.planet) return ''
  const safe = (t: unknown) =>
    String(t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const row = (label: string, value: unknown) =>
    `<div class="row"><span>${safe(label)}</span><b>${safe(value)}</b></div>`
  const name = (id: number) => w.villages.find((u) => u.id === id)?.name ?? 'Unknown'
  const people = w.people.filter((p) => p.village === v.id)
  const own = w.buildings.filter((b) => b.village === v.id && !b.ruin)
  const sunk = own.filter((b) => seabed(tile(w, b))).length
  const ruins = w.buildings.filter((b) => b.village === v.id && b.ruin).length
  const routes = (w.routes ?? []).filter((r) => r.a === v.id || r.b === v.id)
  const rivals = v.society?.rivals ?? []
  return (
    '<h3>Territory</h3>' +
    row('Reach', Math.round(territory(w, v, people)) + ' tiles') +
    (rivals.length ? row('Contested with', rivals.map(name).join(', ')) : '') +
    row('Building style', styles[architecture(v)]) +
    (sunk ? row('On the seabed', sunk + ' of ' + own.length + ' buildings') : '') +
    (ruins ? row('Ruins', ruins) : '') +
    (routes.length
      ? '<h3>Routes</h3>' +
        routes
          .map((r) =>
            row(name(r.a === v.id ? r.b : r.a), `${w.day - r.day} days ago · ${Math.round(r.volume)}`)
          )
          .join('')
      : '')
  )
}
