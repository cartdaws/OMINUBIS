// Disasters as they happen. calamity.ts says what one is made of and what shape it takes. Here
// it meets the world: water runs over low ground, lava runs downhill, fire follows dry trees and
// ash drifts with the wind. The dead, the ruins and the poor harvests all follow from that.
//
// Nobody is told how to react. People who can see danger weigh it against their own nerve, and
// run, take shelter or stay. Survivors remember, and as long as someone alive remembers, a town
// is wary of building where the ground betrayed it. All chance comes from hashes, so a disaster
// never disturbs the world's own luck.
import {
  forms,
  known,
  matter,
  readCalamity,
  shapeOf,
  type Form,
  type MatterName,
  type Recipe,
} from './calamity'
import { deltaX, gridDistance } from './civ'
import { strike as wound } from './creation'
import type { Context, Power } from './edict'
import {
  YEAR,
  clamp,
  hash,
  log,
  tile,
  wrap,
  type Building,
  type Person,
  type Point,
  type Tile,
  type Village,
  type World,
} from './model'
import { movement, seabed } from './biology'
import { collapse } from './territory'

export type Hazard = Point & {
  id: number
  form: Form
  matter: MatterName
  also?: MatterName[]
  label: string
  noun?: string
  /** A name of its own, for the ones people talk about for years. */
  name: string
  power: number
  radius: number
  start: number
  end: number
  /** Tiles it drifts each day. */
  dx: number
  dz: number
  /** Nobody sent it. */
  natural?: boolean
  /** Cells alight, or the lava so far. */
  cells?: number[]
  dead: number
  fallen: number
}
/** Ground people have reason to distrust, for as long as anyone remembers. */
export type Scar = Point & { radius: number; day: number; name: string }
export type Disasters = {
  active: Hazard[]
  scars: Scar[]
  /** How restless the world is by itself. 0 is never, 1 is ordinary. */
  unrest: number
  /** Soil on its way back to what it was, by tile. */
  mending: Record<number, number>
  /** How many the world has seen. */
  count: number
}
export const quiet = (unrest = 0): Disasters => ({
  active: [],
  scars: [],
  unrest,
  mending: {},
  count: 0,
})
export const disastersOf = (w: World): Disasters => (w.disasters ??= quiet())
export const ongoing = (w: World) => w.disasters?.active ?? []
/** The most that can rage at once. */
const LIMIT = 24

const draw = (w: World, ...key: unknown[]) => {
  let h = hash([w.config.seed, w.day, ...key].join('/'))
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
const index = (w: World, t: Point) =>
  Math.round(t.z) * w.config.size +
  (w.config.planet ? wrap(Math.round(t.x), w.config.size) : Math.round(t.x))
const count = (n: number, one: string, many = one + 's') =>
  n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many)
const capital = (s: string) => s[0].toUpperCase() + s.slice(1)
const sides = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]
const beside = (w: World, t: Point) => sides.map(([dx, dz]) => tile(w, { x: t.x + dx, z: t.z + dz }))
/** Every tile within a radius and how far away it is. */
function* disc(w: World, at: Point, radius: number): Generator<[Tile, number]> {
  const r = Math.ceil(radius),
    x = Math.round(at.x),
    z = Math.round(at.z)
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++) {
      const d = Math.hypot(dx, dz)
      if (d > radius) continue
      const t = tile(w, { x: x + dx, z: z + dz })
      if (t) yield [t, d]
    }
}
/** The nearest tile that will do. */
export function closest(w: World, at: Point, radius: number, fits: (t: Tile) => boolean) {
  let best = Infinity,
    found: Tile | undefined
  for (const [t, d] of disc(w, at, radius))
    if (d < best && fits(t)) {
      best = d
      found = t
    }
  return found
}
export const molten = (w: World, t?: Tile) => !!t?.lava && t.lava > w.day
export const burning = (w: World, t?: Tile) => t?.burnt !== undefined && w.day - t.burnt <= 1
const firm = (w: World, t: Tile) => t.h > 0 && !molten(w, t)

/** Brick and steel stand where timber does not. */
const sturdy = (b: Building) =>
  (b.kind === 'Tower' || b.kind === 'Temple' ? 1.7 : 1) * (1 + 0.35 * (b.era ?? 0))
function nearestTown(w: World, at: Point) {
  let near: Village | undefined,
    best = 40
  for (const v of w.villages) {
    const d = gridDistance(w, v, at)
    if (d >= best) continue
    best = d
    near = v
  }
  return near && { name: near.name, distance: best }
}

// ——— Harm ———

function hurt(w: World, h: Hazard, people: Person[], cause: string, amount: (p: Person) => number) {
  const still = new Set(w.villages.filter((v) => v.frozen).map((v) => v.id))
  const awake = people.filter((p) => p.health > 0 && !p.frozen && !still.has(p.village))
  if (!awake.length) return
  const before = w.people.length
  wound(w, awake, cause, amount)
  h.dead += before - w.people.length
}
function topple(w: World, h: Hazard, b: Building) {
  if (b.ruin || w.villages.find((v) => v.id === b.village)?.frozen) return
  collapse(w, b)
  h.fallen++
}
/** Harmed soil slowly returns to what it was. */
function spoil(w: World, t: Tile, change: number) {
  if (t.h < 1 || !change) return
  disastersOf(w).mending[index(w, t)] ??= t.fertility
  t.fertility = clamp(t.fertility + change, 0.03, 1)
}
function char(w: World, t: Tile) {
  if (t.h < 1) return
  t.burnt = w.day
  t.trees = 0
  t.food = 0
  ++w.terrainVersion
}
/** Move whoever stands in water or lava to the nearest ground that will hold them. */
function rescue(w: World, at: Point, radius: number) {
  for (const p of w.people) {
    if (gridDistance(w, p, at) > radius) continue
    const t = tile(w, p),
      move = movement(w, p)
    if (t && (firm(w, t) || t.bridge || move.fly || (move.swim && seabed(t)))) continue
    const safe = closest(w, p, 16, (q) => firm(w, q))
    if (!safe) continue
    p.x = safe.x
    p.z = safe.z
    delete p.path
    delete p.target
  }
}
/** What stood where the ground itself has gone is gone too. */
function swallow(w: World, h: Hazard, gone: Set<number>, cause: string) {
  if (!gone.size) return
  const still = new Set(w.villages.filter((v) => v.frozen).map((v) => v.id))
  const taken = w.buildings.filter((b) => gone.has(index(w, b)) && !still.has(b.village))
  if (taken.length) {
    h.fallen += taken.filter((b) => !b.ruin).length
    w.buildings = w.buildings.filter((b) => !taken.includes(b))
    ++w.structuresVersion
  }
  for (const v of w.villages) {
    if (v.roads.some((r) => gone.has(index(w, r)))) {
      v.roads = v.roads.filter((r) => !gone.has(index(w, r)))
      ++w.structuresVersion
    }
    if (!gone.has(index(w, v))) continue
    // A town whose heart is lost gathers around what is left of it.
    const left = w.buildings
      .filter((b) => b.village === v.id && !b.ruin)
      .sort((a, b) => gridDistance(w, a, v) - gridDistance(w, b, v))[0]
    const heart = closest(w, left ?? v, 26, (t) => firm(w, t) && !gone.has(index(w, t)))
    if (heart) Object.assign(v, { x: heart.x, z: heart.z })
  }
  const caught = w.people.filter((p) => gone.has(index(w, p)))
  hurt(w, h, caught, cause, (p) => 45 + 75 * draw(w, h.id, 'swallow', p.id))
}

// ——— Water ———

/**
 * How deep water would stand on each tile. It starts from the sea near the disaster, or from the
 * ground itself for a flood, loses height as it runs inland, and never climbs above its own level.
 */
export function surge(w: World, h: Pick<Hazard, 'x' | 'z' | 'form' | 'power' | 'radius'>) {
  const depth = new Map<number, number>(),
    level = new Map<number, number>(),
    queue: Tile[] = []
  const spring = h.form === 'flood'
  const height = spring ? (tile(w, h)?.h ?? 1) + 0.7 + 1.1 * h.power : 2.6 + 2.4 * h.power
  const loss = spring ? 0.12 : 0.42
  const add = (t: Tile, l: number) => {
    const i = index(w, t)
    if ((level.get(i) ?? -1) >= l) return
    level.set(i, l)
    queue.push(t)
  }
  if (spring) add(tile(w, h)!, height)
  else
    // Only the water's edge matters. The open sea just swells.
    for (const [t, d] of disc(w, h, h.radius))
      if (t.h <= 0 && !t.river && beside(w, t).some((q) => q && q.h > 0))
        add(t, height * Math.sqrt(1 - (0.75 * d) / h.radius))
  for (let k = 0; k < queue.length && k < 60000; k++) {
    const t = queue[k],
      i = index(w, t),
      l = level.get(i)!
    if (t.h > 0) depth.set(i, l - t.h + 0.35)
    for (const q of beside(w, t)) {
      if (!q || (q.h <= 0 && !q.river)) continue
      const next = l - (q.river ? loss * 0.35 : loss)
      if (next >= q.h && gridDistance(w, q, h) <= h.radius + 6) add(q, next)
    }
  }
  return depth
}
function flood(w: World, h: Hazard) {
  const depth = surge(w, h),
    m = matter(h.matter)
  for (const [i, d] of depth) {
    const t = w.tiles[i]
    if (t.trees && draw(w, h.id, 'tree', i) < 0.25 * d) t.trees--
    t.food = h.matter === 'plenty' ? 100 : 0
    t.moisture = 1
    if (m.burn && draw(w, h.id, 'burn', i) < 0.8) char(w, t)
    if (h.matter === 'lava') {
      t.lava = w.day + 20
      t.trees = 0
    }
    // The sea leaves salt behind. A flood leaves silt.
    spoil(w, t, h.matter === 'water' ? (h.form === 'wave' ? -0.22 : 0.08) : (m.soil ?? 0) * 8)
  }
  if (depth.size) ++w.terrainVersion
  for (const b of w.buildings) {
    const d = depth.get(index(w, b)) ?? 0
    if (d > 0 && draw(w, h.id, 'house', b.id) < (d * (0.24 + 2 * (m.build ?? 0))) / sturdy(b))
      topple(w, h, b)
  }
  const lost: Person[] = [],
    over = new Map<number, number>()
  for (const p of w.people) {
    const d = depth.get(index(w, p))
    if (d === undefined || p.frozen) continue
    const move = movement(w, p)
    if (move.fly || (move.swim && h.matter === 'water')) continue
    // Whoever is quick, or has seen this before, may reach higher ground.
    const age = p.age / YEAR,
      frail = age < 9 || age > 60 ? 0.4 : 1
    const legs = clamp(0.25 + 0.35 * p.genes.strength * frail + p.energy / 400, 0.05, 0.8)
    const wise = p.memories.some((s) => /drown|flood|tsunami|wave/i.test(s)) ? 0.25 : 0
    const runs = draw(w, h.id, 'run', p.id) < legs + wise - 0.09 * d
    const safe = runs && closest(w, p, 12, (t) => firm(w, t) && !depth.has(index(w, t)))
    if (!safe) {
      lost.push(p)
      over.set(p.id, d)
      continue
    }
    p.x = safe.x
    p.z = safe.z
    p.energy = Math.max(5, p.energy - 40)
    p.action = 'Fleeing'
    delete p.path
    delete p.target
  }
  const cause = h.matter === 'water' ? 'drowning' : m.cause
  hurt(w, h, lost, cause, (p) => 22 + m.harm + 34 * over.get(p.id)! * draw(w, h.id, 'drown', p.id))
}

// ——— Ground ———

function erupt(w: World, h: Hazard) {
  const at = tile(w, h)!,
    base = Math.max(1, at.h),
    peak = base + 7 + 3.5 * h.power,
    gone = new Set<number>()
  for (const [t, d] of disc(w, h, h.radius)) {
    const crater = d < 1.2
    const target = Math.min(
      25,
      Math.round(crater ? peak - 2 : base - 1 + (peak - base + 1) * (1 - d / h.radius) ** 0.9)
    )
    if (target <= t.h || target < 1) continue
    const i = index(w, t)
    if (target - t.h >= 2 || crater) gone.add(i)
    Object.assign(t, { h: target, river: false, trees: 0, food: 0, moisture: 0.1, biome: 'tundra' })
    delete t.bridge
    // In time, volcanic ground is the best there is.
    disastersOf(w).mending[i] = 0.95
    t.fertility = 0.04
    t.burnt = w.day
    if (crater && h.matter === 'lava') t.lava = h.end
  }
  h.cells = [index(w, at)]
  ++w.terrainVersion
  swallow(w, h, gone, matter(h.matter).cause)
  rescue(w, h, h.radius + 3)
}
/** Lava takes the lowest way, one tile at a time, lights what it meets and builds land in the sea. */
function flow(w: World, h: Hazard) {
  const cells = (h.cells ??= []),
    taken = new Set(cells),
    fading = 1 - (w.day - h.start) / (h.end - h.start + 6)
  const steps = Math.round(3 * h.power * fading)
  for (let k = 0; k < steps && cells.length < 220 * h.power; k++) {
    let best = Infinity,
      next: Tile | undefined
    for (const i of cells.slice(-46)) {
      const t = w.tiles[i]
      for (const q of beside(w, t)) {
        if (!q || taken.has(index(w, q)) || q.h > t.h) continue
        const score = Math.max(q.h, -1) + 0.9 * draw(w, h.id, 'way', q.x, q.z)
        if (score >= best) continue
        best = score
        next = q
      }
    }
    if (!next) break
    const at = next,
      i = index(w, at)
    taken.add(i)
    cells.push(i)
    disastersOf(w).mending[i] = 0.95
    if (at.h <= 0) at.biome = 'tundra'
    Object.assign(at, {
      h: Math.max(1, at.h),
      river: false,
      trees: 0,
      food: 0,
      fertility: 0.03,
      moisture: 0.05,
    })
    at.lava = w.day + 22
    at.burnt = w.day
    ++w.terrainVersion
    for (const b of w.buildings) if (gridDistance(w, b, at) < 1.6) topple(w, h, b)
    const caught = w.people.filter((p) => gridDistance(w, p, at) < 0.9)
    hurt(w, h, caught, 'lava', (p) => 30 + 90 * draw(w, h.id, 'lava', p.id))
    for (const q of beside(w, at)) if (q) ignite(w, h, q, 0.35)
  }
  rescue(w, h, 30)
}
function quake(w: World, h: Hazard, power: number) {
  const reach = h.radius * Math.min(1, 0.35 + power / h.power)
  let cracked = false
  for (const [t, d] of disc(w, h, reach)) {
    if (t.h < 2) continue
    // Cliffs give way first.
    const steep = Math.max(...beside(w, t).map((q) => (q ? t.h - Math.max(0, q.h) : 0)))
    if (steep < 3 || draw(w, h.id, 'crack', t.x, t.z) > 0.4 * power * (1 - d / reach)) continue
    t.h--
    t.trees = 0
    cracked = true
  }
  if (cracked) ++w.terrainVersion
  for (const b of w.buildings) {
    const d = gridDistance(w, b, h)
    if (d >= reach || b.kind === 'Farm') continue
    if (draw(w, h.id, 'fall', b.id) < (0.75 * power * (1 - d / reach)) / sturdy(b)) topple(w, h, b)
  }
  const near = (p: Person) => 1 - gridDistance(w, p, h) / reach
  const caught = w.people.filter((p) => near(p) > 0 && draw(w, h.id, 'hit', p.id) < 0.55)
  hurt(w, h, caught, 'an earthquake', (p) => 75 * power * near(p) * draw(w, h.id, 'quake', p.id))
}
function impact(w: World, h: Hazard, at: Point, radius: number) {
  const center = tile(w, at)
  if (!center) return
  const gentle = h.matter === 'plenty' || h.matter === 'beauty'
  const middle = center.h,
    gone = new Set<number>()
  for (const [t, d] of disc(w, at, radius)) {
    if (middle <= 0 || t.h < 1) continue
    const f = d / radius
    if (gentle) {
      if (h.matter === 'plenty') t.food = 100
      continue
    }
    if (radius > 2 && f < 0.62)
      t.h = clamp(Math.min(t.h, middle - Math.round(2.4 * (1 - f) * Math.sqrt(radius))), 1, 25)
    else if (radius > 2 && f < 0.95) t.h = Math.min(25, Math.max(t.h, middle + (f < 0.8 ? 2 : 1)))
    char(w, t)
    spoil(w, t, -0.3 * (1 - f))
    if (f < 0.72) gone.add(index(w, t))
  }
  ++w.terrainVersion
  if (gentle) return
  const cause = h.noun ? 'falling ' + h.noun : /^the /.test(h.name) ? 'a ' + h.label : h.name
  swallow(w, h, gone, cause)
  for (const b of w.buildings) {
    const f = 1 - gridDistance(w, b, at) / (radius * 2.2)
    if (f > 0 && draw(w, h.id, 'blast', b.id) < (1.1 * f) / sturdy(b)) topple(w, h, b)
  }
  const near = (p: Person) => 1 - gridDistance(w, p, at) / (radius * 2)
  hurt(
    w,
    h,
    w.people.filter((p) => near(p) > 0),
    cause,
    (p) => 110 * near(p) * (0.5 + draw(w, h.id, 'blast', p.id))
  )
  if (h.also?.includes('fire') || matter(h.matter).burn)
    for (const [t, d] of disc(w, at, radius * 1.7)) if (d > radius * 0.8) ignite(w, h, t, 0.12)
  rescue(w, at, radius + 3)
}
/** The highest ground in reach lets go, and what lies downhill of it is buried. */
function slide(w: World, h: Hazard) {
  let at: Tile | undefined
  for (const [t] of disc(w, h, h.radius)) if (!at || t.h > at.h) at = t
  const buried = new Set<number>()
  for (let k = 0; at && k < 9 + 6 * h.power; k++) {
    const here: Tile = at
    for (const [t, d] of disc(w, here, 1.2 + 0.4 * h.power)) {
      if (t.h < 1 || buried.has(index(w, t))) continue
      if (k < 3 || t.h > here.h) t.h = Math.max(1, t.h - 1)
      else if (d > 0.5 && draw(w, h.id, 'pile', t.x, t.z) < 0.4) t.h++
      t.trees = 0
      t.food = 0
      spoil(w, t, -0.2)
      buried.add(index(w, t))
    }
    let next: Tile | undefined
    for (const [q, d] of disc(w, here, 1.5 + 0.4 * h.power))
      if (d > 0 && q.h > 0 && q.h < here.h && (!next || q.h < next.h)) next = q
    at = next
  }
  ++w.terrainVersion
  for (const b of w.buildings)
    if (buried.has(index(w, b)) && draw(w, h.id, 'bury', b.id) < 0.85) topple(w, h, b)
  const caught = w.people.filter((p) => buried.has(index(w, p)))
  hurt(w, h, caught, 'a landslide', (p) => 40 + 80 * draw(w, h.id, 'bury', p.id))
}
function pit(w: World, h: Hazard) {
  const floor = tile(w, h)!.h,
    gone = new Set<number>()
  for (const [t, d] of disc(w, h, h.radius)) {
    if (t.h < 1) continue
    const f = d / h.radius,
      drop = Math.round((3 + 2 * h.power) * (1 - f * f) + 0.6)
    // Holes that reach the water beneath fill from below.
    if (floor - drop < -1 && f < 0.6) Object.assign(t, { h: 0, river: true, fertility: 0, moisture: 1 })
    else t.h = Math.max(1, Math.min(t.h, floor) - drop)
    t.trees = 0
    t.food = 0
    if (f < 0.9) gone.add(index(w, t))
  }
  ++w.terrainVersion
  swallow(w, h, gone, 'a sinkhole')
  rescue(w, h, h.radius + 2)
}

// ——— Fire ———

/** Fire takes hold where there is something dry to burn. */
function ignite(w: World, h: Hazard, t: Tile, chance: number) {
  if (t.h < 1 || !t.trees || burning(w, t)) return
  if (draw(w, h.id, 'spark', t.x, t.z) > chance * (1.35 - t.moisture)) return
  if (h.form === 'blaze') {
    char(w, t)
    h.cells!.push(index(w, t))
    return
  }
  // Another disaster's sparks start a fire with a life of its own.
  const fires = ongoing(w)
  if (fires.length >= LIMIT || fires.some((f) => f.form === 'blaze' && gridDistance(w, f, t) < 8)) return
  const power = Math.min(1, 0.7 * h.power)
  begin(w, { form: 'blaze', matter: 'fire', label: 'fire', power }, t, !!h.natural)
}
function blaze(w: World, h: Hazard) {
  const front = h.cells ?? [],
    heat = h.power ** 0.5
  h.cells = []
  for (const i of front.slice(0, 70)) {
    const t = w.tiles[i]
    // Next door is easy. Embers can also cross a gap.
    for (let dz = -2; dz <= 2; dz++)
      for (let dx = -2; dx <= 2; dx++) {
        const q = tile(w, { x: t.x + dx, z: t.z + dz })
        if (q && q !== t)
          ignite(w, h, q, (Math.max(Math.abs(dx), Math.abs(dz)) > 1 ? 0.14 : 0.62) * heat)
      }
    // A big trunk goes on burning for a day or two.
    if (w.day - (t.burnt ?? 0) < 3 && draw(w, h.id, 'log', i) < 0.5) h.cells.push(i)
    for (const b of w.buildings) {
      if (b.ruin || b.kind === 'Well' || gridDistance(w, b, t) > 2.3) continue
      if (draw(w, h.id, 'roof', b.id) > (0.3 * h.power) / sturdy(b)) continue
      topple(w, h, b)
      // Roofs carry it on.
      const under = tile(w, b)!
      char(w, under)
      h.cells.push(index(w, under))
    }
    const caught = w.people.filter((p) => gridDistance(w, p, t) < 1.4)
    hurt(w, h, caught, 'fire', (p) => 34 * heat * draw(w, h.id, 'burn', p.id))
  }
  if (!h.cells.length) {
    h.end = w.day
    return
  }
  const mid = w.tiles[h.cells[Math.floor(h.cells.length / 2)]]
  h.x = mid.x
  h.z = mid.z
  h.radius = clamp(Math.sqrt(h.cells.length) * 1.5, 3, 14)
}

// ——— Air ———

const contents = (h: Hazard) => [h.matter, ...(h.also ?? [])].map((name) => ({ name, m: matter(name) }))
/** Where it heads next. Swarms go where the food is, and whirlwinds wander. */
function steer(w: World, h: Hazard) {
  const { pace } = forms[h.form]
  if (h.form === 'swarm') {
    let best = -Infinity
    for (const [t, d] of disc(w, h, h.radius + 5)) {
      if (t.h < 1) continue
      const s = t.food + 40 * t.fertility - d * 2 + 12 * draw(w, h.id, 'scent', t.x, t.z)
      if (s <= best) continue
      best = s
      h.dx = clamp(deltaX(w, h.x, t.x), -pace, pace)
      h.dz = clamp(t.z - h.z, -pace, pace)
    }
  } else if (h.form === 'whirl') {
    const turn = (draw(w, h.id, 'turn') - 0.5) * 1.6,
      c = Math.cos(turn),
      s = Math.sin(turn)
    ;[h.dx, h.dz] = [h.dx * c - h.dz * s, h.dx * s + h.dz * c]
  }
}
/** One day of something that hangs over the land or crosses it. */
function weather(w: World, h: Hazard) {
  const rows = w.tiles.length / w.config.size,
    from = { x: h.x, z: h.z }
  const steps = Math.max(1, Math.ceil(Math.hypot(h.dx, h.dz) / Math.max(1.5, h.radius)))
  const touched = new Map<number, number>()
  for (let k = 1; k <= steps; k++) {
    const x = from.x + (h.dx * k) / steps
    h.x = w.config.planet ? wrap(x, w.config.size) : clamp(x, 1, w.config.size - 2)
    h.z = clamp(from.z + (h.dz * k) / steps, 1, rows - 2)
    for (const [t, d] of disc(w, h, h.radius)) {
      const i = index(w, t),
        f = h.power * (1 - 0.6 * (d / h.radius) ** 2)
      if (f > (touched.get(i) ?? 0)) touched.set(i, f)
    }
  }
  const made = contents(h),
    { force } = forms[h.form]
  let felled = false
  for (const [i, f] of touched) {
    const t = w.tiles[i]
    if (t.h < 1) continue
    for (const { name, m } of made) {
      if (m.food) t.food = clamp(t.food + m.food * f, 0, 100)
      if (m.wet) t.moisture = clamp(t.moisture + m.wet * f)
      if (m.soil) spoil(w, t, m.soil * f)
      if (t.trees && m.tree && draw(w, h.id, name, 'tree', i) < m.tree * f * force) {
        t.trees--
        felled = true
      }
      if (m.burn && draw(w, h.id, name, 'burn', i) < 0.12 * m.burn * f) ignite(w, h, t, 0.8)
    }
  }
  if (felled) ++w.terrainVersion
  const wear = force * made.reduce((s, { m }) => s + (m.build ?? 0), 0)
  if (wear)
    for (const b of w.buildings) {
      const f = touched.get(index(w, b))
      if (f && !b.ruin && b.kind !== 'Farm' && draw(w, h.id, 'house', b.id) < (wear * f) / sturdy(b))
        topple(w, h, b)
    }
  // Standing crops and open granaries share the fate of the fields.
  const crops = made.reduce((s, { m }) => s + (m.food ?? 0), 0)
  if (crops)
    for (const b of w.buildings) {
      const f = b.kind === 'Farm' && !b.ruin && touched.get(index(w, b))
      const v = f && w.villages.find((v) => v.id === b.village)
      if (f && v && !v.frozen) v.food = Math.max(0, v.food + 0.13 * crops * f)
    }
  const inside = w.people.filter((p) => touched.has(index(w, p)))
  // Each thing harms on its own, so a death is put down to what did it.
  for (const { name, m } of made) {
    if (m.coins)
      for (const p of inside)
        if (p.health > 0 && p.age > 8 * YEAR)
          p.coins = Math.round(100 * ((p.coins ?? 0) + 2 * m.coins * draw(w, h.id, 'coin', p.id))) / 100
    if (!m.harm) continue
    const cause = h.noun && name === h.matter ? 'falling ' + h.noun : m.cause
    const caught = inside.filter((p) => p.health > 0 && draw(w, h.id, name, 'hit', p.id) < 0.5)
    const blow = 1.3 * m.harm * (h.form === 'whirl' ? 6 : 1)
    hurt(
      w,
      h,
      caught,
      cause,
      (p) =>
        blow * touched.get(index(w, p))! * exposure(p, m.roof, h) * draw(w, h.id, name, 'harm', p.id)
    )
  }
  // A great storm pushes the sea onto the land.
  const push = 0.35 * h.power - 0.25
  if (h.form === 'storm' && h.matter === 'water' && push > 0.15 && (w.day - h.start) % 2 === 0)
    lend(h, { form: 'wave', power: push }, (part) => flood(w, part))
  if (h.form === 'shower')
    for (let k = 0; k < Math.round(2 + 2 * h.power); k++) {
      const a = 2 * Math.PI * draw(w, h.id, 'angle', k),
        r = h.radius * Math.sqrt(draw(w, h.id, 'reach', k))
      const at = { x: h.x + Math.cos(a) * r, z: h.z + Math.sin(a) * r }
      if ((tile(w, at)?.h ?? 0) > 0) impact(w, h, at, 1.1 + 0.5 * h.power)
    }
}
/** Let part of a disaster act in another shape, and count its toll as the whole one's. */
function lend(h: Hazard, change: Partial<Hazard>, run: (part: Hazard) => void) {
  const part: Hazard = { ...h, also: undefined, ...change, dead: 0, fallen: 0 }
  run(part)
  h.dead += part.dead
  h.fallen += part.fallen
}
/** How much of it reaches a body. Everyone sleeps, and most sleep under a roof. */
const exposure = (p: Person, roof: number, h: Hazard) =>
  p.action === 'Sheltering' ? 1 - roof : h.form === 'whirl' ? 0.7 : 1 - 0.45 * roof

/** Degrees that disasters add to one place. */
export function warmth(w: World, p: Point) {
  let sum = 0
  for (const h of ongoing(w)) {
    const reach = h.form === 'eruption' ? h.radius * 3.4 : h.radius
    if (!forms[h.form].sky && h.form !== 'cloud' && h.form !== 'eruption') continue
    const d = gridDistance(w, h, p)
    if (d > reach) continue
    for (const { name, m } of contents(h))
      if (m.heat && !(h.form === 'eruption' && name === h.matter))
        sum += m.heat * Math.min(1.8, h.power) * (1 - 0.5 * (d / reach) ** 2)
  }
  return sum
}

// ——— Beginning and ending ———

const first = [
  'Vel',
  'Kar',
  'Osh',
  'Mir',
  'Tal',
  'Ryn',
  'Dor',
  'Ish',
  'Ael',
  'Bra',
  'Zeph',
  'Nu',
  'Cor',
  'Hal',
]
const last = ['a', 'an', 'ith', 'or', 'une', 'ek', 'ara', 'os', 'el', 'ina']
function christen(w: World, r: Recipe, id: number) {
  const pick = (list: string[], k: string) => list[hash(`${w.config.seed}/${id}/${k}`) % list.length]
  const own = pick(first, 'a') + pick(last, 'b')
  if (r.form === 'eruption') return 'Mount ' + own
  if (r.form === 'storm' && r.power >= 1.3) return capital(r.label) + ' ' + own
  return 'the ' + r.label
}
/** What a recipe would become at a place, without touching the world. */
function shaped(w: World, r: Recipe, at: Point, natural = false): Hazard {
  const f = forms[r.form],
    id = (w.disasters?.count ?? 0) + 1
  const heading = 2 * Math.PI * draw(w, 'heading', id, Math.round(at.x), Math.round(at.z))
  const span = r.days ?? f.days * (r.form === 'eruption' ? Math.sqrt(r.power) : 1)
  return {
    id,
    form: r.form,
    matter: r.matter,
    ...(r.also?.length ? { also: r.also } : {}),
    label: r.label,
    ...(r.noun ? { noun: r.noun } : {}),
    name: christen(w, r, id),
    power: r.power,
    radius: clamp(f.radius * r.power ** 0.55, 1.4, 48),
    x: w.config.planet ? wrap(Math.round(at.x), w.config.size) : Math.round(at.x),
    z: Math.round(at.z),
    start: w.day,
    end: w.day + Math.max(1, Math.round(span)),
    dx: f.pace * Math.cos(heading),
    dz: f.pace * Math.sin(heading) * 0.6,
    ...(natural ? { natural: true } : {}),
    dead: 0,
    fallen: 0,
  }
}
/** Why this cannot happen at a place, if it cannot. */
export function hindrance(w: World, r: Recipe, at: Point): string | undefined {
  const t = tile(w, at)
  if (!t) return 'Choose a place on the map.'
  if (ongoing(w).length >= LIMIT)
    return `The world is already in the grip of ${LIMIT} disasters. Let some pass, or calm them.`
  if (r.form === 'wave' && !surge(w, shaped(w, r, at)).size)
    return 'No sea is near enough to reach land here. Choose a place closer to a coast.'
  if (r.form === 'flood' && t.h < 1) return 'Choose a place on land for the water to burst from.'
  if (r.form === 'pit' && t.h < 1) return 'Choose a place on land.'
  if (r.form === 'blaze' && !closest(w, at, 6, (q) => q.trees > 0))
    return 'Nothing here will burn. Choose woodland.'
  if (r.form === 'slide' && !closest(w, at, shaped(w, r, at).radius, (q) => q.h >= 3))
    return 'The ground is too flat to slide. Choose a hillside.'
}
/** The place itself if it will do, or the nearest that will: trees for a fire, a slope for a landslide. */
export function suitable(w: World, r: Recipe, at: Point): Point {
  if (r.form === 'blaze') {
    // A few garden trees make no wildfire. Look for the edge of a real wood.
    const wood = closest(
      w,
      at,
      16,
      (t) => t.trees > 0 && [...disc(w, t, 2)].filter(([q]) => q.trees).length >= 7
    )
    if (wood) return { x: wood.x, z: wood.z }
  }
  if (!hindrance(w, r, at)) return at
  const fits: Partial<Record<Form, (t: Tile) => boolean>> = {
    blaze: (t) => t.trees > 0,
    slide: (t) => t.h >= 5,
    wave: (t) => t.h < 0,
    flood: (t) => t.h > 0,
    pit: (t) => t.h > 0,
  }
  const near = fits[r.form] && closest(w, at, 40, fits[r.form]!)
  return near && !hindrance(w, r, near) ? { x: near.x, z: near.z } : at
}
function begin(w: World, r: Recipe, at: Point, natural: boolean): Hazard {
  const h = shaped(w, r, at, natural),
    d = disastersOf(w)
  d.count++
  d.active.push(h)
  act(w, h, true)
  return h
}
const toll = (h: Hazard) =>
  h.dead || h.fallen
    ? ' ' +
      [
        h.dead && count(h.dead, 'person', 'people') + ' died',
        h.fallen && count(h.fallen, 'building') + ' fell',
      ]
        .filter(Boolean)
        .join(' and ') +
      '.'
    : ''
/** Let one loose, at once. */
export function unleash(w: World, r: Recipe, at: Point, natural = false) {
  const h = begin(w, r, at, natural),
    near = nearestTown(w, h)
  if (natural && (near || h.power > 1.6)) {
    const where = !near ? ' far from anyone' : (near.distance < 9 ? ' at ' : ' near ') + near.name
    log(w, 'nature', `${capital(h.name)} came${where}.${toll(h)}`, { x: h.x, z: h.z })
  }
  return h
}
/** What a disaster does on its first day, and on each day after. */
function act(w: World, h: Hazard, opening: boolean) {
  // Shaking or striking the sea hard enough moves it.
  const swell = (power: number) => {
    const wave: Recipe = { form: 'wave', matter: 'water', label: 'tsunami', power }
    if (!hindrance(w, wave, h)) begin(w, wave, h, !!h.natural)
  }
  switch (h.form) {
    case 'eruption':
      if (opening) erupt(w, h)
      if (matter(h.matter).harm > 18) flow(w, h)
      // What it throws up comes down around the cone, thinning with distance.
      if (!opening)
        lend(
          h,
          {
            form: 'rain',
            radius: h.radius * 3.4,
            power: 0.45 * h.power,
            dx: 0,
            dz: 0,
            matter: h.also?.[0] ?? h.matter,
          },
          (part) => weather(w, part)
        )
      break
    case 'wave':
    case 'flood':
      if (!opening) break
      flood(w, h)
      rescue(w, h, h.radius + 8)
      break
    case 'quake': {
      const sea = tile(w, h)!.h < 0
      quake(w, h, opening ? h.power : (0.4 * h.power * draw(w, h.id, 'after')) / (w.day - h.start))
      if (opening && sea && h.power >= 0.9) swell(1.1 * h.power)
      break
    }
    case 'strike': {
      if (!opening) break
      const sea = tile(w, h)!.h < 0
      impact(w, h, h, h.radius)
      if (sea) swell(0.9 * h.power)
      break
    }
    case 'slide':
      if (opening) slide(w, h)
      break
    case 'pit':
      if (opening) pit(w, h)
      break
    case 'blaze':
      if (!opening) {
        blaze(w, h)
        break
      }
      h.cells = []
      for (const [t, d] of disc(w, h, 1.5 + 1.2 * h.power))
        if (t.trees || (d < 0.6 && t.h > 0)) {
          char(w, t)
          h.cells.push(index(w, t))
        }
      if (h.cells.length < 2) {
        const tree = closest(w, h, 6, (t) => t.trees > 0)
        if (tree) {
          char(w, tree)
          h.cells.push(index(w, tree))
        }
      }
      break
    default: {
      // The first hours fall where it was sent. It starts to drift the day after.
      const { dx, dz } = h
      if (opening) h.dx = h.dz = 0
      else steer(w, h)
      weather(w, h)
      if (opening) Object.assign(h, { dx, dz })
    }
  }
}
function finish(w: World, h: Hazard) {
  const d = disastersOf(w),
    near = nearestTown(w, h)
  if (near && (h.dead + h.fallen > 0 || h.form === 'eruption' || h.form === 'strike')) {
    const radius = h.form === 'eruption' ? h.radius * 2 : Math.min(16, h.radius)
    d.scars.push({ x: h.x, z: h.z, radius, day: w.day, name: h.name })
    if (d.scars.length > 40) d.scars.shift()
  }
  const long = h.end - h.start > 1
  if (!(h.dead || h.fallen || (long && near))) return
  const end = h.form === 'eruption' ? 'fell quiet' : h.form === 'blaze' ? 'burned out' : 'passed'
  log(w, 'nature', `${capital(h.name)} ${end}.${toll(h)}`, { x: h.x, z: h.z })
}
/** End everything under way. */
export function calm(w: World) {
  const d = disastersOf(w)
  for (const h of d.active.splice(0)) finish(w, h)
}

/** End one of them. */
export function soothe(w: World, id: number) {
  const d = disastersOf(w),
    h = d.active.find((x) => x.id === id)
  if (!h) return
  d.active = d.active.filter((x) => x !== h)
  finish(w, h)
}
/** The disaster under way that someone means by “the storm” or “Mount Vella”, nearest first. */
export function raging(w: World, said: string, at: Point) {
  const plain = (s: string) =>
    s
      .toLowerCase()
      .replace(/^(?:the|this|that|an?) /, '')
      .trim()
  const s = plain(said),
    shape = shapeOf(s)
  return ongoing(w)
    .filter(
      (h) =>
        plain(h.name) === s || plain(h.label) === s || h.form === shape || /^(?:disaster|it)$/.test(s)
    )
    .sort((a, b) => gridDistance(w, a, at) - gridDistance(w, b, at) || a.id - b.id)[0]
}
/** Any disaster at all, for those who leave it to fate. The same moment always brings the same one. */
export function whim(w: World): Recipe {
  const k =
    known[
      hash([w.config.seed, w.day, w.nextId, w.disasters?.count ?? 0, 'whim'].join('/')) % known.length
    ]
  return { ...k.make, power: k.make.power ?? 1 }
}

// ——— The restless world ———

const latitude = (w: World, t: Tile) => Math.abs(90 - ((t.z + 0.5) * 360) / w.config.size)
/** What the land itself brings about, and where. Rates are for a whole planet in an ordinary year. */
const omens: { recipe: string; yearly: number; where: (w: World, t: Tile) => boolean }[] = [
  { recipe: 'great earthquake', yearly: 0.5, where: (_, t) => t.h > 6 || (t.h < 0 && t.h > -5) },
  { recipe: 'volcano', yearly: 0.05, where: (_, t) => t.h > 9 || t.h < -6 },
  {
    recipe: 'hurricane',
    yearly: 0.35,
    where: (w, t) => t.h < 0 && latitude(w, t) > 5 && latitude(w, t) < 30,
  },
  {
    recipe: 'thunderstorm',
    yearly: 0.6,
    where: (_, t) => t.h > 0 && t.moisture > 0.45 && t.biome !== 'ice',
  },
  {
    recipe: 'tornado',
    yearly: 0.4,
    where: (_, t) => t.h > 0 && t.h < 5 && (t.biome === 'grass' || t.biome === 'steppe'),
  },
  { recipe: 'blizzard', yearly: 0.35, where: (w, t) => t.h > 0 && latitude(w, t) > 48 },
  { recipe: 'hail', yearly: 0.3, where: (w, t) => t.h > 0 && latitude(w, t) > 20 },
  { recipe: 'sandstorm', yearly: 0.3, where: (_, t) => t.biome === 'desert' && t.h > 0 },
  { recipe: 'forest fire', yearly: 0.4, where: (_, t) => t.trees > 0 && t.moisture < 0.42 },
  { recipe: 'flood', yearly: 0.3, where: (_, t) => t.h === 1 && t.moisture > 0.7 },
  { recipe: 'landslide', yearly: 0.2, where: (_, t) => t.h > 5 && t.moisture > 0.4 },
  { recipe: 'sinkhole', yearly: 0.06, where: (_, t) => t.h === 2 || t.h === 3 },
  { recipe: 'heat wave', yearly: 0.25, where: (w, t) => t.h > 0 && latitude(w, t) < 45 },
  { recipe: 'cold snap', yearly: 0.25, where: (w, t) => t.h > 0 && latitude(w, t) > 30 },
  {
    recipe: 'locusts',
    yearly: 0.12,
    where: (_, t) => t.h > 0 && (t.biome === 'steppe' || t.biome === 'grass') && t.food > 45,
  },
  { recipe: 'meteor shower', yearly: 0.02, where: () => true },
  { recipe: 'asteroid', yearly: 0.008, where: () => true },
]
function stir(w: World, unrest: number) {
  if (ongoing(w).length > 8) return
  const share = Math.min(1.2, w.tiles.length / 73728)
  for (const o of omens) {
    if (draw(w, 'omen', o.recipe) >= (o.yearly * unrest * share) / YEAR) continue
    for (let k = 0; k < 24; k++) {
      const t = w.tiles[Math.floor(draw(w, 'omen', o.recipe, k) * w.tiles.length)]
      if (!o.where(w, t)) continue
      const r = readCalamity(o.recipe)!
      // Most are modest. A rare one is remembered for generations.
      const might = 0.5 + 0.55 * draw(w, 'might', o.recipe) + 1.5 * draw(w, 'fury', o.recipe) ** 7
      const own: Recipe = { ...r, label: r.label.replace('great ', ''), power: might }
      if (hindrance(w, own, t)) continue
      unleash(w, own, t, true)
      break
    }
  }
}
export function disastersDay(w: World) {
  const d = w.disasters
  if (!d) return
  for (const h of [...d.active]) {
    if (w.day <= h.start) continue
    if (w.day < h.end) act(w, h, false)
    if (w.day < h.end) continue
    d.active = d.active.filter((x) => x !== h)
    finish(w, h)
  }
  if (d.unrest) stir(w, d.unrest)
  if (w.day % 10) return
  // Lava weathers into the richest soil there is. Salt washes out, and burned ground recovers.
  for (const key of Object.keys(d.mending)) {
    const i = +key,
      t = w.tiles[i],
      goal = d.mending[i]
    if (molten(w, t)) continue
    if (t.lava) {
      delete t.lava
      ++w.terrainVersion
    }
    if (t.h > 0 && Math.abs(t.fertility - goal) >= 0.012) {
      t.fertility += (goal - t.fertility) * 0.045
      continue
    }
    if (t.h > 0) t.fertility = goal
    if (t.biome === 'tundra' && goal > 0.9 && t.h < 8 && latitude(w, t) < 50) t.biome = 'grass'
    delete d.mending[i]
  }
}

// ——— People ———

/** The worst danger someone can see from where they are, and how bad it looks. */
export function peril(w: World, p: Person) {
  let worst: { h: Hazard; level: number } | undefined
  for (const h of ongoing(w)) {
    if (h.form === 'spell' || h.end - h.start <= 1) continue
    const made = contents(h),
      sight = h.form === 'whirl' ? 9 : 5
    // The worst of what it carries, seen through how hard it hits.
    const bite = Math.max(...made.map(({ m }) => m.harm)) * (h.form === 'whirl' ? 5 : 1)
    const wreck = made.reduce((s, { m }) => s + (m.build ?? 0), 0)
    const d = gridDistance(w, p, h) - h.radius * (h.form === 'eruption' ? 2 : 1)
    if (d > sight) continue
    const harm = Math.min(1.4, (bite + 25 * wreck) / 14)
    const level = harm * h.power ** 0.5 * (d <= 0 ? 1 : 1 - d / sight)
    if (level > 0.08 && level > (worst?.level ?? 0)) worst = { h, level }
  }
  return worst
}
export type Alarm = { shelter: true } | { from: Hazard }
/** What someone does about it. Nerve differs, and so does knowing what this is. */
export function alarm(w: World, p: Person, roofs: number): Alarm | undefined {
  const danger = ongoing(w).length ? peril(w, p) : undefined
  if (!danger) return
  const nerve =
    (p.trait === 'Bold' ? 0.42 : p.trait === 'Curious' ? 0.28 : 0.14) + 0.12 * (p.genes.strength - 1)
  const learned = p.memories.some((s) => s.includes('Lived through')) ? 0.12 : 0
  if (danger.level + learned < nerve) return
  const { h } = danger
  // A roof is worth more the better it keeps this out, and only if there is one to spare.
  const housed = hash(p.id + '/roof') / 4294967296 < roofs
  const holds = !['eruption', 'blaze', 'whirl', 'quake'].includes(h.form) && matter(h.matter).roof >= 0.6
  return housed && holds ? { shelter: true } : { from: h }
}
/** Open ground away from a danger, for someone running from it. */
export function refuge(w: World, p: Person, h: Hazard): Point | undefined {
  const away = Math.atan2(p.z - h.z, deltaX(w, h.x, p.x) || 0.01)
  for (const reach of [11, 7, 4])
    for (const turn of [0, 0.5, -0.5, 1, -1]) {
      const t = tile(w, {
        x: Math.round(p.x + Math.cos(away + turn) * reach),
        z: Math.round(p.z + Math.sin(away + turn) * reach),
      })
      if (t && firm(w, t) && !burning(w, t)) return { x: t.x, z: t.z }
    }
}
/** How unsafe a town feels, from 0 to 1: danger at hand, or fresh in memory. */
export function dread(w: World, v: Point) {
  const d = w.disasters
  if (!d) return 0
  let sum = 0
  for (const h of d.active)
    if (h.form !== 'spell' && gridDistance(w, h, v) < h.radius + 8)
      sum += 0.35 * Math.min(1.5, h.power) * Math.min(1, matter(h.matter).harm / 6 + 0.2)
  for (const s of d.scars) {
    const age = (w.day - s.day) / YEAR
    if (age < 1 && gridDistance(w, s, v) < s.radius + 8) sum += 0.3 * (1 - age)
  }
  return Math.min(0.75, sum)
}
/** How little a town wants to build on a spot, 0 to 1. It fades as those who remember die. */
export function mistrust(w: World, v: Village) {
  const near = (w.disasters?.scars ?? []).filter((s) => gridDistance(w, s, v) < 45)
  if (!near.length) return
  const people = w.people.filter((p) => p.village === v.id)
  const spots = near.map((s) => ({
    s,
    memory: people.filter((p) => p.age > w.day - s.day + 5 * YEAR).length / Math.max(1, people.length),
  }))
  return (t: Point) =>
    Math.max(
      ...spots.map(({ s, memory }) => memory * Math.max(0, 1 - gridDistance(w, s, t) / (s.radius + 2)))
    )
}

// ——— Powers ———

/** What the player is told before letting it loose. */
export function foretell(w: World, r: Recipe, at: Point) {
  const h = shaped(w, r, at),
    span = h.end - h.start
  const water = r.form === 'wave' || r.form === 'flood' ? surge(w, h) : undefined
  const people = w.people.filter((p) =>
    water ? water.has(index(w, p)) : gridDistance(w, p, h) <= h.radius
  ).length
  const size =
    r.power < 0.8
      ? 'Small'
      : r.power >= 3
        ? 'World-shaking'
        : r.power >= 2.2
          ? 'Giant'
          : r.power >= 1.55
            ? 'Great'
            : 'Ordinary'
  return [
    `${size} strength at (${h.x}, ${h.z})${span > 1 ? `, lasting about ${span} days` : ''}.`,
    water
      ? `Water covers ${count(water.size, 'tile')} of land.`
      : `It reaches ${Math.round(h.radius)} tiles.`,
    people ? count(people, 'person is', 'people are') + ' in its way.' : 'Nobody is there now.',
    ...(r.noun ? [`${capital(r.noun)} will strike as heavy objects.`] : []),
  ].join(' ')
}
const planetary = (w: World) =>
  w.config.planet ? undefined : 'Create a planetary world to use this power.'
const recipe = (k: (typeof known)[number]): Recipe => ({ ...k.make, power: k.make.power ?? 1 })
function rule(
  phrase: string,
  aliases: string[],
  tell: string,
  check: (w: World) => string | undefined,
  apply: (w: World) => void
): Power {
  return {
    phrase,
    aliases,
    scope: 'world',
    level: 1,
    check: ({ w }: Context) => planetary(w) ?? check(w),
    describe: () => tell,
    apply: ({ w }) => apply(w),
  }
}
const unrest = (value: number) => (w: World) => void (disastersOf(w).unrest = value)
export const disasterPowers: Power[] = [
  ...known.map((k): Power => ({
    phrase: k.phrase,
    aliases: k.aliases,
    scope: 'land',
    level: 1,
    check: ({ w, point }) => planetary(w) ?? hindrance(w, recipe(k), suitable(w, recipe(k), point)),
    describe: ({ w, point }) => `${k.about} ${foretell(w, recipe(k), suitable(w, recipe(k), point))}`,
    apply: ({ w, point }) => void unleash(w, recipe(k), suitable(w, recipe(k), point)),
  })),
  rule(
    'Calm every disaster',
    ['Stop all disasters', 'End all disasters', 'Stop the disasters'],
    'Every disaster under way ends now. What it has done remains.',
    (w) =>
      ongoing(w).length
        ? undefined
        : 'Nothing is raging now. “Stop natural disasters” keeps new ones from coming.',
    calm
  ),
  rule(
    'Let nature take its course',
    ['Allow natural disasters', 'Enable natural disasters', 'Turn on natural disasters'],
    'Quakes, storms, fires and floods come by themselves, where the land makes them likely.',
    (w) => (w.disasters?.unrest === 1 ? 'The world already brings its own disasters.' : undefined),
    unrest(1)
  ),
  rule(
    'Make nature violent',
    ['Make natural disasters frequent', 'More natural disasters'],
    'Natural disasters come five times as often.',
    (w) => (w.disasters?.unrest === 5 ? 'Nature is already violent.' : undefined),
    unrest(5)
  ),
  rule(
    'Quiet the restless earth',
    [
      'Stop natural disasters',
      'Disable natural disasters',
      'Turn off natural disasters',
      'No natural disasters',
      'No more disasters',
    ],
    'No disaster comes unless you send it.',
    (w) => (w.disasters?.unrest ? undefined : 'Nature brings no disasters now.'),
    unrest(0)
  ),
]
