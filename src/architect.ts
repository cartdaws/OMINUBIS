import { architectSite, costs, gridDistance, level, nearestVillage } from './civ'
import type { Context, Power } from './edict'
import { styles } from './eras'
import { log, tile, wrap, type Building, type Point, type Tile, type Village, type World } from './model'

// Editing what already stands. Every change is checked against terrain, other
// buildings and existing routes before the forecast, and again on commit.

const kinds = ['House', 'Farm', 'Windmill', 'Temple', 'Market', 'Workshop', 'Well', 'Tower'] as const
const steps = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
]
const span = 9
const same = (a: Point, b: Point) => a.x === b.x && a.z === b.z
const spot = ({ x, z }: Point): Point => ({ x, z })

/** Where a building would land if moved, ignoring the ground it occupies now. */
export function relocation(w: World, b: Building, point: Point): Tile | string {
  if (b.ruin) return 'Restore or demolish the ruin instead.'
  const owner = w.villages.find((v) => v.id === b.village)!
  if (gridDistance(w, owner, point) > 24) return `Choose a place within 24 tiles of ${owner.name}.`
  const site = architectSite({ ...w, buildings: w.buildings.filter((x) => x !== b) }, b.kind, point)
  if (!site || gridDistance(w, site.lot, point) > 3)
    return 'No suitable site there. Choose open, level land.'
  if (site.owner.id !== b.village) return `That site belongs to ${site.owner.name}.`
  if (same(site.lot, b)) return 'The building already stands there.'
  return site.lot
}
export function relocate(w: World, b: Building, point: Point) {
  const lot = relocation(w, b, point)
  if (typeof lot === 'string') throw new Error(lot)
  Object.assign(b, spot(lot))
  level(w, b)
  ++w.structuresVersion
  return lot
}

/** Cheapest walkable line between two places. It may bridge water up to a limit, never a cliff or a wall. */
export function survey(w: World, from: Point, to: Point): Tile[] | string {
  const start = tile(w, from),
    end = tile(w, to)
  if (!start || !end) return 'Choose places on the map.'
  if (gridDistance(w, from, to) > 120) return 'A road can span up to 120 tiles.'
  const n = w.config.size
  const blocked = new Set<Tile | undefined>()
  for (const b of w.buildings)
    for (let dx = -1; dx <= 1; dx++)
      for (let dz = -1; dz <= 1; dz++) blocked.add(tile(w, { x: b.x + dx, z: b.z + dz }))
  const paved = new Set(w.villages.flatMap((v) => v.roads.map((p) => tile(w, p))))
  type Node = { t: Tile; cost: number; wet: number; back?: Node }
  // Bucketed search keeps the order deterministic and avoids sorting.
  const buckets: Node[][] = [[{ t: start, cost: 0, wet: start.h < 1 ? 1 : 0 }]]
  const best = new Map<number, number>()
  let looked = 0
  for (let cost = 0; cost < buckets.length; cost++)
    for (const node of buckets[cost] ?? []) {
      const { t, wet } = node
      const id = (t.z * n + t.x) * (span + 1) + wet
      if (best.has(id)) continue
      best.set(id, cost)
      if (t === end) {
        const path: Tile[] = []
        for (let at: Node | undefined = node; at; at = at.back) path.push(at.t)
        return path.reverse()
      }
      if (++looked > 60000) return 'No practical route was found.'
      for (const [dx, dz] of steps) {
        const next = tile(w, { x: t.x + dx, z: t.z + dz })
        if (!next || (blocked.has(next) && next !== end && !blocked.has(t))) continue
        if (Math.abs(Math.max(0, next.h) - Math.max(0, t.h)) > 1) continue
        const over = next.h < 1 ? wet + 1 : 0
        if (over > span || (over && !next.river && next.h < -3)) continue
        const price =
          cost + (paved.has(next) || next.bridge ? 1 : over ? 6 : 2 + Math.min(2, next.trees))
        ;(buckets[price] ??= []).push({ t: next, cost: price, wet: over, back: node })
      }
    }
  return `No route avoids the cliffs and stays under ${span} tiles of open water at a time.`
}
/** Tiles that would be newly paved, leaving out the ground under buildings. */
export function paving(w: World, route: Tile[]) {
  const paved = new Set(w.villages.flatMap((v) => v.roads.map((p) => tile(w, p))))
  const covered = new Set(
    w.buildings
      .filter((b) => b.kind !== 'Well')
      .flatMap((b) =>
        [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => tile(w, { x: b.x + dx, z: b.z + dz })))
      )
  )
  return route.filter((t) => !paved.has(t) && !covered.has(t))
}
export function pave(w: World, v: Village, route: Tile[]) {
  let bridges = 0
  for (const t of paving(w, route)) {
    if (t.h < 1) {
      t.bridge = true
      bridges++
    }
    if (t.trees) t.trees = 0
    v.roads.push(spot(t))
  }
  ++w.structuresVersion
  ++w.terrainVersion
  return bridges
}
/** Places joined by continuous road or bridge. Trade between them is cheaper. */
export function linked(w: World, from: Village) {
  const n = w.config.size
  const key = (x: number, z: number) => z * n + wrap(x, n)
  const roads = new Set(w.villages.flatMap((v) => v.roads.map((p) => key(p.x, p.z))))
  const seen = new Set<number>()
  const queue: Point[] = []
  const visit = (x: number, z: number) => {
    const k = key(x, z)
    if (!roads.has(k) || seen.has(k)) return
    seen.add(k)
    queue.push({ x: wrap(x, n), z })
  }
  const around = (v: Village, f: (x: number, z: number) => void) => {
    for (let dx = -3; dx <= 3; dx++) for (let dz = -3; dz <= 3; dz++) f(v.x + dx, v.z + dz)
  }
  around(from, visit)
  for (const p of queue) for (const [dx, dz] of steps) visit(p.x + dx, p.z + dz)
  return (to: Village) => {
    let joined = false
    around(to, (x, z) => (joined ||= seen.has(key(x, z))))
    return joined
  }
}
const nearRoads = (w: World, point: Point) =>
  w.villages.flatMap((v) =>
    v.roads.filter((p) => gridDistance(w, p, point) <= 2.5).map((p) => ({ v, p }))
  )

// ——— Powers ———
const site = (
  phrase: string,
  aliases: string[],
  check: (b: Building, c: Context) => string | undefined,
  apply: (b: Building, c: Context) => void
): Power => ({
  phrase,
  aliases,
  scope: 'building',
  level: 2,
  check: (c) => check(c.building!, c),
  apply(c) {
    apply(c.building!, c)
    ++c.w.structuresVersion
  },
})
export const architectPowers: Power[] = [
  site(
    'Demolish this building',
    ['Tear down this building', 'Remove this building'],
    () => undefined,
    (b, { w, village }) => {
      w.buildings = w.buildings.filter((x) => x !== b)
      if (b.ruin) return
      // Half of the materials can be used again.
      const [wood, stone] = costs[b.kind]
      village.wood += wood * 0.5 * b.progress
      village.stone += stone * 0.5 * b.progress
    }
  ),
  site(
    'Complete this building',
    ['Finish this building', 'Restore this building'],
    (b) => (b.progress >= 1 ? 'This building is already complete.' : undefined),
    (b) => {
      b.progress = 1
      delete b.ruin
      delete b.wear
    }
  ),
  ...kinds.map((kind) =>
    site(
      `Turn this building into a ${kind.toLowerCase()}`,
      [`Convert this building to a ${kind.toLowerCase()}`, `Make this building a ${kind.toLowerCase()}`],
      (b) => (b.ruin ? 'Restore this ruin first.' : b.kind === kind ? 'It already is one.' : undefined),
      (b) => {
        b.kind = kind
      }
    )
  ),
  ...styles.map((style, era) =>
    site(
      `Rebuild this in ${style.toLowerCase()} style`,
      [`Restyle this building as ${style.toLowerCase()}`],
      (b) =>
        b.ruin
          ? 'Restore this ruin first.'
          : b.kind === 'Farm'
            ? 'Fields have no architectural style.'
            : (b.era ?? 0) === era
              ? 'It already has this style.'
              : undefined,
      (b) => {
        if (era) b.era = era
        else delete b.era
      }
    )
  ),
  {
    phrase: 'Build a road here',
    aliases: ['Connect this place by road'],
    scope: 'land',
    level: 2,
    check({ w, point }) {
      const route = survey(w, nearestVillage(w, point), point)
      return typeof route === 'string'
        ? route
        : paving(w, route).length
          ? undefined
          : 'A road already leads here.'
    },
    apply({ w, point }) {
      const v = nearestVillage(w, point)
      const route = survey(w, v, point)
      if (typeof route === 'string') throw new Error(route)
      pave(w, v, route)
    },
  },
  {
    phrase: 'Remove the roads here',
    aliases: ['Remove the bridge here', 'Tear up the road here'],
    scope: 'land',
    level: 2,
    check: ({ w, point }) =>
      nearRoads(w, point).length ? undefined : 'No road or bridge is close enough.',
    apply({ w, point }) {
      for (const { v, p } of nearRoads(w, point)) {
        v.roads = v.roads.filter((q) => q !== p)
        delete tile(w, p)!.bridge
      }
      // Anyone left standing over water steps back to the nearest town.
      for (const p of w.people) {
        const t = tile(w, p)
        if (!t || t.h > 0 || t.bridge || t.river || gridDistance(w, p, point) > 4) continue
        if (w.nature?.amphibious || w.nature?.flight) continue
        const v = w.villages.find((v) => v.id === p.village)!
        Object.assign(p, { x: v.x, z: v.z })
        delete p.target
      }
      ++w.structuresVersion
      ++w.terrainVersion
    },
  },
]
export function announce(w: World, v: Village, u: Village, bridges: number) {
  log(
    w,
    'build',
    `A road now joins ${v.name} and ${u.name}${bridges ? `, with ${bridges} tiles of bridge` : ''}.`,
    v
  )
}
