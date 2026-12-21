import {
  YEAR,
  hash,
  log,
  tile,
  type Person,
  type Point,
  type Tile,
  type Village,
  type World,
} from './model'
import type { Need } from './adaptation'
import {
  mouths,
  movement,
  passable,
  range,
  reachable,
  reserves,
  shelf,
  soil,
  together,
  type Movement,
} from './biology'
import { housing as beds } from './eras'
import { relation } from './politics'
import { traffic } from './territory'
import { architectSite, establish, gridDistance, settlement } from './civ'
import { remember } from './life'
import type { Context, Power } from './edict'

// The household remains on its home ration roll until it arrives. Paths are stacks
// of plain tile coordinates so saves, undo and worker snapshots need no repair.
type Trail = { id: number; path: Point[] }
type Journey = { from: number; to?: number; goal: Point; party: Trail[]; reason: string }
export type Migration = {
  journeys: Journey[]
  closed: number[]
  last: Record<number, number>
  arrivals: Record<number, number>
  departures: Record<number, number>
}
const state = (w: World) =>
  (w.migration ??= { journeys: [], closed: [], last: {}, arrivals: {}, departures: {} } as Migration)
const point = ({ x, z }: Point): Point => ({ x, z })
const closed = (w: World, v: Village) => !!w.migration?.closed.includes(v.id)
const leaving = (w: World, v: Village) => w.migration?.journeys.find((j) => j.from === v.id)
const home = (w: World, v: Village) => w.people.filter((p) => p.village === v.id)
const directions = [
  [0, 1],
  [0, -1],
  [1, 0],
  [-1, 0],
]
const limit = 18
const canExpand = (w: World) =>
  w.villages.length + (w.migration?.journeys.filter((j) => !j.to).length ?? 0) < limit

/** Walkable catchment. Longitude wraps through tile(); no polar shortcuts,
 * sea crossings or sheer cliffs. Ordinary roads speed up a traveling party. */
function explore(
  w: World,
  move: Movement,
  start: Tile,
  steps: number,
  visit: (t: Tile, d: number) => boolean,
  // A traveler standing in a doorway can still leave.
  doorway?: Tile
) {
  const parent = new Map<Tile, Tile>([[start, start]])
  const blocked = new Set(w.buildings.filter((b) => b.kind !== 'Farm').map((b) => tile(w, b)))
  blocked.delete(doorway)
  let edge = [start]
  for (let d = 0; d <= steps && edge.length; d++) {
    const next: Tile[] = []
    for (const t of edge) {
      if (visit(t, d)) return parent
      for (const [dx, dz] of directions) {
        const u = tile(w, { x: t.x + dx, z: t.z + dz })
        if (!u || parent.has(u) || (blocked.has(u) && !move.fly) || !passable(move, t, u)) continue
        parent.set(u, t)
        next.push(u)
      }
    }
    edge = next
  }
  return parent
}

function landing(w: World, p: Point, move: Movement) {
  const center = tile(w, p)
  if (!center || (center.h < 1 && !(move.swim && shelf(center)))) return
  const busy = (t: Tile) => w.buildings.some((b) => b.kind !== 'Farm' && tile(w, b) === t)
  if (!busy(center)) return center
  for (const [dx, dz] of directions) {
    const t = tile(w, { x: center.x + dx, z: center.z + dz })
    if (t && (t.h > 0 || move.swim) && passable(move, center, t) && !busy(t)) return t
  }
}

function routes(w: World, party: Person[], goal: Point) {
  const move = together(w, party)
  const end = landing(w, goal, move)
  if (!end) return
  const starts = new Set(party.map((p) => tile(w, p)))
  const back = explore(w, move, end, 80 * range(move), (t) => starts.delete(t) && !starts.size)
  if (starts.size) return
  return party.map((p) => {
    const path: Point[] = []
    let at = tile(w, p)!
    while (at !== end) {
      at = back.get(at)!
      path.push(point(at))
    }
    return { id: p.id, path: path.reverse() }
  })
}

/** One traveler's way to a place, last step first, or nothing when it cannot be reached. */
export function trail(w: World, p: Person, goal: Point): Point[] | undefined {
  const move = movement(w, p)
  const from = tile(w, p)
  const end = landing(w, goal, move)
  if (!end || !from) return
  const back = explore(w, move, end, 260 * range(move), (t) => t === from, from)
  if (!back.has(from)) return
  const path: Point[] = []
  for (let at = from; at !== end;) {
    at = back.get(at)!
    path.push(point(at))
  }
  return path.reverse()
}

/** The household readiest to leave. */
const choose = (w: World, v: Village): Person[] | undefined => willing(w, v)[0]
/** Households that set out together when hunger threatens everyone. */
function band(w: World, v: Village, limit: number) {
  const group: Person[] = []
  for (const family of willing(w, v)) if (group.length + family.length <= limit) group.push(...family)
  return group.length ? [...new Set(group)] : undefined
}
function willing(w: World, v: Village): Person[][] {
  if (v.frozen || closed(w, v) || leaving(w, v)) return []
  const residents = home(w, v)
  const families: Person[][] = []
  const dependents = new Map<number, Person[]>()
  for (const child of residents)
    if (child.age < 18 * YEAR)
      for (const id of child.parents) {
        const children = dependents.get(id) ?? []
        children.push(child)
        dependents.set(id, children)
      }
  const byId = new Map(residents.map((p) => [p.id, p]))
  for (const p of residents) {
    if (p.age < 18 * YEAR || (p.partner && p.partner < p.id && byId.has(p.partner))) continue
    const mate = p.partner && byId.get(p.partner)
    const adults = mate ? [p, mate] : [p]
    const family = [...new Set([...adults, ...adults.flatMap((a) => dependents.get(a.id) ?? [])])]
    if (family.some((a) => a.frozen || a.action === 'Migrating' || a.id === v.leader || a.health < 30))
      continue
    families.push(family)
  }
  // Couples and families with a taste for exploration tend to go first.
  const score = (family: Person[]) =>
    (family[0].partner ? 50 : 0) +
    family.reduce((s, p) => s + Number(p.trait === 'Bold' || p.trait === 'Curious') * 6, 0) +
    family[0].health / 10
  return families.sort((a, b) => score(b) - score(a))
}

function available(w: World, t: Tile, move: Movement) {
  return (
    (t.h > 0 ? t.moisture > 0.16 && t.fertility > 0.32 : move.swim && shelf(t)) &&
    t.food > 4 &&
    t.biome !== 'ice' &&
    w.villages.every((v) => gridDistance(w, v, t) > 24) &&
    !w.migration?.journeys.some((j) => !j.to && gridDistance(w, j.goal, t) <= 24)
  )
}

// Reuse the same lot test as divine house construction. No new village,
// free building or reservation of an entity ID until the group arrives.
function frontier(w: World, v: Village, move: Movement, p?: Point) {
  const start = landing(w, v, move)
  if (!start || !canExpand(w)) return
  if (p) {
    const site = architectSite(w, 'House', p)
    return site && site.owner.id === w.nextId && available(w, site.lot, move) ? site.lot : undefined
  }
  const candidates: { t: Tile; score: number }[] = []
  explore(w, move, start, 42 * range(move), (t, d) => {
    if (d >= 24 && available(w, t, move)) {
      const score = 2 * soil(t) + t.moisture + 0.006 * t.food - 0.024 * d
      candidates.push({ t, score })
    }
    return false
  })
  for (const { t } of candidates.sort((a, b) => b.score - a.score).slice(0, 32)) {
    const site = architectSite(w, 'House', t)
    if (site && site.owner.id === w.nextId && available(w, site.lot, move)) return site.lot
  }
}

function housing(w: World, v: Village) {
  return beds(v, w.buildings)
}

function destination(
  w: World,
  from: Village,
  group: Person[],
  reason: string,
  chosen?: Village,
  want?: Need
) {
  const suitable = []
  const move = together(w, group)
  for (const v of w.villages) {
    if (
      v === from ||
      v.frozen ||
      closed(w, v) ||
      (chosen ? chosen !== v : relation(from, v) === 'War') ||
      gridDistance(w, from, v) > 72 * range(move)
    )
      continue
    const n =
      home(w, v).length +
      group.length +
      (w.migration?.journeys.reduce((sum, j) => sum + (j.to === v.id ? j.party.length : 0), 0) ?? 0)
    const meals = reserves(v.food, (n * mouths(w, group)) / group.length),
      space = housing(w, v) / n
    if (!chosen && (meals < 4 || space < 0.75 || v.stability < 40)) continue
    // Word of how neighbors live decides where a dissatisfied family looks first.
    const gain = want
      ? (v.adaptation?.climate?.[want] ?? 0) - (from.adaptation?.climate?.[want] ?? 0)
      : 0
    if (want && gain < 0.1) continue
    suitable.push({
      v,
      score:
        Math.min(20, meals) +
        10 * Math.min(1, space) +
        v.stability / 4 +
        30 * gain -
        gridDistance(w, from, v) * 0.3,
    })
  }
  for (const { v } of suitable.sort((a, b) => b.score - a.score)) {
    const party = routes(w, group, v)
    if (party) return { from: from.id, to: v.id, goal: point(v), party, reason }
  }
}

function expedition(
  w: World,
  v: Village,
  group: Person[],
  reason: string,
  p?: Point
): Journey | undefined {
  const goal = frontier(w, v, together(w, group), p)
  if (!goal) return
  const party = routes(w, group, goal)
  if (party) return { from: v.id, goal: point(goal), party, reason }
}

function depart(w: World, j: Journey) {
  const m = state(w)
  m.last[j.from] = w.day
  m.journeys.push(j)
  const from = w.villages.find((v) => v.id === j.from)!
  const target = w.villages.find((v) => v.id === j.to)?.name ?? 'new land'
  for (const t of j.party) {
    const p = w.people.find((p) => p.id === t.id)!
    p.action = 'Migrating'
    delete p.target
    remember(w, p, 'Set out for ' + target + ' because of ' + j.reason + '.')
  }
  log(
    w,
    'society',
    from.name + ' sent ' + j.party.length + ' toward ' + target + ' because of ' + j.reason + '.',
    from,
    j.party[0].id
  )
}

function arrive(w: World, j: Journey, party: Person[], from: Village, to: Village) {
  const m = state(w)
  if (from !== to) {
    traffic(w, from, to, party.length)
    const share = party.length / home(w, from).length
    const food = Math.min(from.food * share, 6 * mouths(w, party))
    const timber = Math.min(from.wood * share, 8)
    from.food -= food
    from.wood -= timber
    to.food += food
    to.wood += timber
    if (from.flow?.day === w.day) from.flow.trade -= food
    if (to.flow?.day === w.day) to.flow.trade += food
    if (!j.to && from.tech.includes('Agriculture') && !to.tech.includes('Agriculture'))
      to.tech.push('Agriculture')
    if (party.some((p) => p.id === from.leader)) delete from.leader
    m.departures[from.id] = (m.departures[from.id] ?? 0) + party.length
    m.arrivals[to.id] = (m.arrivals[to.id] ?? 0) + party.length
    m.last[to.id] = w.day
  }
  for (const p of party) {
    p.village = to.id
    p.action = 'Resting'
    p.thought = 'We made it to ' + to.name + '.'
    remember(w, p, (from === to ? 'Returned to ' : 'Settled in ') + to.name + '.')
  }
  log(
    w,
    'society',
    party[0].name + ' reached ' + to.name + ' with ' + (party.length - 1) + ' companions.',
    to,
    party[0].id
  )
}

function walk(w: World, j: Journey, ids: Map<number, Person>, roads: Set<Tile | undefined>) {
  const from = w.villages.find((v) => v.id === j.from)!
  let target = w.villages.find((v) => v.id === j.to)
  // Include infants born in transit before removing a deceased parent's trail.
  for (const baby of w.people) {
    if (baby.age !== 0 || baby.village !== j.from || j.party.some((t) => t.id === baby.id)) continue
    const parent = j.party.find((t) => baby.parents.includes(t.id))
    if (parent) {
      j.party.push({ id: baby.id, path: parent.path.slice() })
      baby.action = 'Migrating'
    }
  }
  j.party = j.party.filter((t) => ids.has(t.id))
  if (!j.party.length) return false
  const family = j.party.map((t) => ids.get(t.id)!)
  if (from.frozen || target?.frozen || family.some((p) => p.frozen)) return true
  for (const p of family) p.action = 'Migrating'
  const move = together(w, family)
  for (const [i, t] of j.party.entries()) {
    const p = family[i]
    for (let step = 0; step < (move.fly ? 4 : 2) && t.path.length; step++) {
      const at = tile(w, p),
        next = tile(w, t.path.at(-1)!)
      if (step && !move.fly && !roads.has(at)) break
      if (
        !at ||
        !next ||
        !passable(move, at, next) ||
        !reachable(move, next) ||
        gridDistance(w, at, next) > 1
      ) {
        const revised = routes(w, family, j.goal)
        if (revised) {
          j.party = revised
          return true
        }
        for (const member of family) member.action = 'Exploring'
        log(w, 'society', 'Changing terrain cut off the travelers from ' + from.name + '.', p, p.id)
        return false
      }
      Object.assign(p, t.path.pop())
    }
    if (p.hunger < 55 && p.health > 60)
      p.thought = 'We are walking toward ' + (target?.name ?? 'new land') + '.'
  }
  if (j.party.some((t) => t.path.length)) return true
  target ??= settlement(w, j.goal)
  if (target.frozen) return true
  establish(w, target)
  arrive(w, j, family, from, target)
  return false
}

export function migrationDay(w: World) {
  if (!w.config.planet) return
  if (w.migration?.journeys.length) {
    const ids = new Map(w.people.map((p) => [p.id, p]))
    const roads = new Set(w.villages.flatMap((v) => v.roads.map((r) => tile(w, r))))
    w.migration.journeys = w.migration.journeys.filter((j) => walk(w, j, ids, roads))
  }
  if (w.day < 60) return
  for (const v of w.villages) {
    if ((w.day + v.id) % 30) continue
    // Those who went hungry last year do not wait for the next hungry season.
    const scarred = (v.society?.lean ?? 30) < 3
    if (w.day - (w.migration?.last[v.id] ?? -YEAR) < (scarred ? 60 : YEAR)) continue
    const residents = home(w, v),
      n = residents.length
    if (n < 8) continue
    const eaters = mouths(w, residents)
    // Any need that most adults find badly unmet is a reason to look elsewhere.
    const complaint = v.adaptation?.factions.find((f) => f.share > 0.5 && f.met < 0.35)?.need
    const crisis =
      v.food < 3 * eaters
        ? 'food shortages'
        : v.stability < 38
          ? 'unrest'
          : housing(w, v) < n * 0.8
            ? 'crowding'
            : scarred
              ? 'fear of another hungry season'
              : undefined
    const reason = crisis ?? (complaint && 'a lack of ' + complaint.toLowerCase())
    if (!reason || hash(w.config.seed + '@' + v.id + '/' + w.day) % 100 >= 60) continue
    const family = scarred ? band(w, v, Math.min(24, Math.max(4, n / 4))) : choose(w, v)
    if (!family || family.length > n / 2) continue
    const trip =
      destination(w, v, family, reason, undefined, crisis ? undefined : complaint) ??
      (family.length >= 2 && n >= 14 && v.food >= eaters && expedition(w, v, family, reason))
    if (trip) depart(w, trip)
  }
}

type Task = 'expedition' | 'settle' | 'evacuate' | 'invite' | 'recall'
function plan({ w, village: v, point: p }: Context, task: Task): Journey | string {
  if (!w.config.planet) return 'Travel requires a planet.'
  if (v.frozen) return 'Unfreeze the settlement first.'
  if (task === 'recall') {
    const trip = leaving(w, v)
    if (!trip || trip.to === v.id) return 'No outbound household to recall.'
    const family = w.people.filter((p) => trip.party.some((t) => t.id === p.id))
    if (family.some((p) => p.frozen) || w.villages.some((c) => c.id === trip.to && c.frozen))
      return 'Unfreeze the route first.'
    const party = routes(w, family, v)
    return party
      ? { from: v.id, to: v.id, party, goal: point(v), reason: 'a recall' }
      : 'No walkable route home.'
  }
  if (closed(w, v)) return 'Open the borders first.'
  if (task === 'invite') {
    for (const source of w.villages
      .filter((c) => c !== v && gridDistance(w, c, v) <= 72)
      .sort((a, b) => gridDistance(w, a, v) - gridDistance(w, b, v))) {
      const family = choose(w, source)
      const trip = family && destination(w, source, family, 'an invitation', v)
      if (trip) return trip
    }
    return 'No available household can walk here from a neighboring settlement.'
  }
  const family = choose(w, v)
  if (!family) return 'No available adult household. Leaders and frozen families stay home.'
  if (task === 'evacuate')
    return (
      destination(w, v, family, 'an evacuation') ??
      'No reachable neighbor has enough food, housing and stability.'
    )
  if (!canExpand(w)) return 'The settlement limit for expeditions has been reached.'
  return (
    expedition(w, v, family, 'a divine call', task === 'settle' ? p : undefined) ??
    'Choose fertile, walkable land over 24 tiles from any town with space for a house.'
  )
}

function travel(task: Task, phrase: string, aliases: string[]): Power {
  return {
    phrase,
    aliases,
    scope: task === 'settle' ? 'land' : 'village',
    level: 2,
    check(ctx) {
      const trip = plan(ctx, task)
      if (typeof trip === 'string') return trip
    },
    apply(ctx) {
      const trip = plan(ctx, task)
      if (typeof trip === 'string') return
      if (task === 'recall') {
        const m = state(ctx.w)
        m.journeys = m.journeys.filter((j) => j.from !== trip.from)
      }
      depart(ctx.w, trip)
    },
  }
}

function border(shut: boolean): Power {
  const verb = shut ? 'Close' : 'Open'
  return {
    phrase: verb + ' the borders',
    aliases: [verb + ' borders'],
    scope: 'village',
    level: 1,
    check({ w, village: v }) {
      if (!w.config.planet) return 'Travel requires a planet.'
      if (v.frozen) return 'Unfreeze the settlement first.'
      if (closed(w, v) === shut) return 'The borders are already ' + (shut ? 'closed.' : 'open.')
    },
    apply({ w, village: v }) {
      const m = state(w)
      if (shut) m.closed.push(v.id)
      else m.closed = m.closed.filter((id) => id !== v.id)
    },
  }
}

export const migrationPowers: Power[] = [
  travel('expedition', 'Start an expedition', ['Send pioneers', 'Found a colony']),
  travel('settle', 'Settle this land', ['Resettle here', 'Found a colony here']),
  travel('evacuate', 'Send a household to safety', ['Evacuate a family', 'Evacuate']),
  travel('invite', 'Call settlers here', ['Call wanderers', 'Invite settlers']),
  travel('recall', 'Recall travelers', ['Recall the expedition', 'Call travelers home']),
  border(true),
  border(false),
]

export function reportMigration(w: World, v: Village) {
  if (!w.config.planet) return ''
  const m = w.migration
  const outgoing = leaving(w, v)
  const incoming =
    m?.journeys
      .filter((j) => j.to === v.id && j.from !== v.id)
      .reduce((n, j) => n + j.party.length, 0) ?? 0
  return (
    '<h3>Migration</h3><p>Borders ' +
    (closed(w, v) ? 'closed to new journeys' : 'open') +
    ' · ' +
    (m?.arrivals[v.id] ?? 0) +
    ' arrived · ' +
    (m?.departures[v.id] ?? 0) +
    ' left</p>' +
    (incoming ? '<p>' + incoming + ' on the way here.</p>' : '') +
    (outgoing
      ? '<p>' +
        outgoing.party.length +
        ' traveling ' +
        (outgoing.to === v.id ? 'home' : 'to ' + outgoing.goal.x + ', ' + outgoing.goal.z) +
        ' · ' +
        Math.max(0, ...outgoing.party.map((t) => t.path.length)) +
        ' tiles left</p>'
      : '')
  )
}
