import { airAt } from './decree'
import type { Context, Power } from './edict'
import { clamp, tile, type Point, type Tile, type World } from './model'

type Soil = Partial<Omit<Tile, 'x' | 'z'>>
type Cell = { t: Tile; x: number; z: number; d: number; center: Tile; w: World }
type Brush = {
  phrase: string
  aliases?: string[]
  level: Power['level']
  radius: number
  target?: 'sea' | 'river' | 'ice'
  condition?: (w: World, center: Tile) => string | undefined
  spread?: (t: Tile, center: Tile, w: World) => boolean
  edit: (cell: Cell) => Soil | undefined
  unsuitable?: string
}

const fresh = { h: 0, river: true, fertility: 0, moisture: 1, food: 0, trees: 0 }
const barren = { fertility: 0.04, moisture: 0.1, food: 0, trees: 0 }
const rock = { ...barren, biome: 'tundra' } as const
const meadow = { biome: 'grass', fertility: 0.95, moisture: 0.82, food: 65, trees: 0 } as const
const sea = (t: Tile) => t.h <= 0 && !t.river

// Keep structures, roads and village centers intact. A buffer also leaves room
// to step away from the shore. Resolve every cell via tile(), including at ±180°.
export function reserve(w: World, center: Tile, radius: number) {
  const protectedTiles = new Set<Tile>()
  function protect(p: Point, buffer: number) {
    const dx = Math.abs(Math.round(p.x) - center.x)
    if (
      Math.abs(Math.round(p.z) - center.z) > radius + buffer ||
      (w.config.planet ? Math.min(dx, w.config.size - dx) : dx) > radius + buffer
    )
      return
    for (let x = -buffer; x <= buffer; x++)
      for (let z = -buffer; z <= buffer; z++) {
        const t = tile(w, { x: p.x + x, z: p.z + z })
        if (t) protectedTiles.add(t)
      }
  }
  for (const v of w.villages) {
    protect(v, 2)
    for (const road of v.roads) protect(road, 1)
  }
  for (const b of w.buildings) protect(b, 2)
  for (const p of w.people) {
    protect(p, 1)
    if (p.target) protect(p.target, 1)
  }
  return protectedTiles
}

// Build a bounded patch before writing. A river or crater that would cut
// through occupied land is refused in full rather than leaving isolated homes.
function earth(b: Brush): Power {
  function plan({ w, point }: Context): string | [Tile, Soil][] {
    const center = tile(w, point)
    if (!center) return 'Choose a tile on the map.'
    switch (b.target) {
      case 'sea':
        if (!sea(center)) return 'Choose open sea.'
        break
      case 'river':
        if (!center.river) return 'Choose a freshwater tile.'
        break
      case 'ice':
        if (center.h <= 0 || center.biome !== 'ice') return 'Choose an ice field on land.'
        break
      default:
        if (center.h < 1) return 'Choose a location on land.'
    }
    const failure = b.condition?.(w, center)
    if (failure) return failure
    const connected = b.spread && reachable(w, center, b.radius, b.spread)
    const protect = reserve(w, center, b.radius)
    const patch: [Tile, Soil][] = []
    for (let z = -b.radius; z <= b.radius; z++)
      for (let x = -b.radius; x <= b.radius; x++) {
        const d = Math.hypot(x, z)
        if (d > b.radius) continue
        const t = tile(w, { x: center.x + x, z: center.z + z })
        if (
          !t ||
          (connected && !connected.has(t)) ||
          (!b.target && t.h <= 0) ||
          (b.target === 'sea' && !sea(t)) ||
          (b.target === 'river' && !t.river) ||
          (b.target === 'ice' && (t.h <= 0 || t.biome !== 'ice'))
        )
          continue
        const edit = b.edit({ t, x, z, d, w, center })
        if (!edit) continue
        if (protect.has(t)) {
          if (edit.h !== undefined && edit.h !== t.h)
            return 'Choose open terrain farther from settlements, roads and people.'
          if (edit.trees && edit.trees > t.trees) continue
        }
        if ((Object.keys(edit) as (keyof Soil)[]).some((k) => t[k] !== edit[k])) patch.push([t, edit])
      }
    return patch.length
      ? patch
      : (b.unsuitable ?? 'No suitable terrain would change here. Choose another location.')
  }
  return {
    phrase: b.phrase,
    aliases: b.aliases,
    scope: 'land',
    level: b.level,
    check(ctx) {
      const result = plan(ctx)
      return typeof result === 'string' ? result : undefined
    },
    apply(ctx) {
      const result = plan(ctx)
      if (typeof result === 'string') throw new Error(result)
      for (const [t, edit] of result) Object.assign(t, edit)
      ctx.w.terrainVersion++
    },
  }
}

function offshore(w: World, center: Tile) {
  for (let x = -5; x <= 5; x++)
    for (let z = -5; z <= 5; z++) {
      if (Math.hypot(x, z) > 5) continue
      const t = tile(w, { x: center.x + x, z: center.z + z })
      if (!t || !sea(t)) return 'Choose deeper water at least six tiles from shore.'
    }
}
function coastal(w: World, center: Tile) {
  for (let x = -2; x <= 2; x++)
    for (let z = -2; z <= 2; z++) if ((tile(w, { x: center.x + x, z: center.z + z })?.h ?? 0) > 0) return
  return 'Choose water beside a coast.'
}

// Fire and flood spread only through connected cells. Water, slopes above
// the flood line and wet vegetation act as natural boundaries.
function reachable(w: World, center: Tile, radius: number, accepts: NonNullable<Brush['spread']>) {
  const seen = new Set([center])
  const reached = new Set<Tile>()
  const queue = [{ x: 0, z: 0, q: center }]
  for (const { x, z, q } of queue) {
    if (q.h < 1 || !accepts(q, center, w)) continue
    reached.add(q)
    for (const [dx, dz] of [
      [0, 1],
      [0, -1],
      [1, 0],
      [-1, 0],
    ]) {
      if (Math.hypot(x + dx, z + dz) > radius) continue
      const near = tile(w, { x: q.x + dx, z: q.z + dz })
      if (!near || seen.has(near)) continue
      seen.add(near)
      queue.push({ x: x + dx, z: z + dz, q: near })
    }
  }
  return reached
}

export const earthPowers: Power[] = [
  earth({
    phrase: 'Drop a meteor here',
    aliases: ['Create a crater here', 'Summon a meteor here'],
    level: 3,
    radius: 5,
    edit: ({ d, center }) => ({
      ...rock,
      h: clamp(center.h + Math.round(d < 3 ? d - 4 : 4 - 2 * Math.abs(d - 4)), 1, 25),
    }),
  }),
  earth({
    phrase: 'Raise a volcanic island here',
    aliases: ['Create a volcano here', 'Create an island here'],
    level: 3,
    radius: 4,
    target: 'sea',
    condition: offshore,
    edit: ({ d }) => ({ ...rock, h: d === 0 ? 6 : Math.round(13 - 3 * d), river: false }),
  }),
  earth({
    phrase: 'Create an atoll here',
    aliases: ['Form a coral island here'],
    level: 3,
    radius: 4,
    target: 'sea',
    condition: offshore,
    edit: ({ d, x, z }) =>
      d >= 2.25
        ? {
            ...meadow,
            h: d < 3.5 ? 2 : 1,
            biome: 'tropic',
            river: false,
            trees: d < 3.5 && (x + z) % 2 === 0 ? 2 : 0,
          }
        : undefined,
  }),
  earth({
    phrase: 'Create a lake here',
    aliases: ['Dig a lake here'],
    level: 2,
    radius: 3,
    condition: (w, center) => {
      for (let x = -4; x <= 4; x++)
        for (let z = -3; z <= 3; z++) {
          if (x * x + 2 * z * z > 20) continue
          if ((tile(w, { x: center.x + x, z: center.z + z })?.h ?? 0) <= 0)
            return 'Choose land at least four tiles inland.'
        }
    },
    edit: ({ x, z }) => (x * x + 2 * z * z <= 10 ? fresh : undefined),
  }),
  earth({
    phrase: 'Carve a river here',
    aliases: ['Create a river here'],
    level: 2,
    radius: 7,
    edit: ({ x, z }) => {
      const line = (x: number) => Math.round(1.5 * Math.sin(x / 2))
      if (z === line(x) || z === line(x - 1)) return fresh
      if (Math.abs(z - line(x)) === 1) return { moisture: 1 }
    },
  }),
  earth({
    phrase: 'Create an oasis here',
    aliases: ['Make an oasis here'],
    level: 2,
    radius: 3,
    edit: ({ d }) => (d === 0 ? fresh : { ...meadow, biome: 'tropic', trees: d <= 2 ? 2 : 0 }),
  }),
  earth({
    phrase: 'Create a desert here',
    aliases: ['Turn this land into desert'],
    level: 2,
    radius: 5,
    edit: () => ({ ...barren, biome: 'desert', moisture: 0 }),
  }),
  earth({
    phrase: 'Create a steppe here',
    aliases: ['Grow a prairie here'],
    level: 1,
    radius: 5,
    edit: () => ({ biome: 'steppe', trees: 0, moisture: 0.32, fertility: 0.55, food: 30 }),
  }),
  earth({
    phrase: 'Start a wildfire here',
    aliases: ['Start a forest fire here', 'Burn the forest here'],
    level: 2,
    radius: 4,
    condition: (w, t) => (airAt(w, t) <= 15 ? 'Fire needs more than 15% oxygen.' : undefined),
    // The oxygen threshold follows the natural wildfire model in sim.ts.
    spread: (t, _, w) =>
      t.trees > 0 && t.moisture < clamp(0.28 + (airAt(w, t) - 21) * 0.009, 0.12, 0.85),
    edit: () => ({ food: 0, trees: 0 }),
    unsuitable: 'Choose a dry tree to ignite.',
  }),
  earth({
    phrase: 'Restore burned land here',
    aliases: ['Heal the forest here'],
    level: 1,
    radius: 4,
    edit: ({ t }) =>
      !t.trees && t.food < 4 && t.h < 10 && t.biome !== 'ice'
        ? { ...meadow, trees: 1, biome: 'forest' }
        : undefined,
    unsuitable: 'Choose bare land with little food.',
  }),
  earth({
    phrase: 'Flood the lowlands here',
    aliases: ['Flood here', 'Create a flood here'],
    level: 3,
    radius: 5,
    spread: (t, center) => t.h <= center.h,
    edit: () => fresh,
  }),
  earth({
    phrase: 'Create an ice field here',
    aliases: ['Freeze the land here', 'Create a glacier here'],
    level: 2,
    radius: 4,
    edit: () => ({ ...barren, biome: 'ice', moisture: 1 }),
  }),
  earth({
    phrase: 'Melt the ice here',
    aliases: ['Thaw the ice here'],
    level: 1,
    radius: 4,
    target: 'ice',
    edit: () => ({ biome: 'tundra', moisture: 1, fertility: 0.32 }),
  }),
  earth({
    phrase: 'Form a fertile delta here',
    aliases: ['Create a delta here'],
    level: 3,
    radius: 4,
    target: 'sea',
    condition: coastal,
    edit: ({ x, z }) =>
      Math.abs(x) === Math.max(0, Math.floor(z / 2)) ? fresh : { ...meadow, h: 2, river: false },
  }),
  earth({
    phrase: 'Raise stone pillars here',
    aliases: ['Create stone spires here'],
    level: 2,
    radius: 4,
    edit: ({ x, z, t }) =>
      x % 2 === 0 && z % 2 === 0 ? { ...rock, h: Math.min(25, t.h + 8 + Math.abs(x + z)) } : undefined,
  }),
  earth({
    phrase: 'Raise a plateau here',
    aliases: ['Create a mesa here'],
    level: 2,
    radius: 4,
    edit: ({ center }) => ({ h: Math.min(25, center.h + 4) }),
  }),
  earth({
    phrase: 'Carve a canyon here',
    aliases: ['Create a canyon here'],
    level: 2,
    radius: 6,
    edit: ({ t, x, z }) =>
      Math.abs(x - Math.round(Math.sin(z / 2))) <= 1 && t.h > 1
        ? { ...barren, h: Math.max(1, t.h - 6), biome: 'desert' }
        : undefined,
  }),
  earth({
    phrase: 'Reclaim the coast here',
    aliases: ['Create a beach here'],
    level: 2,
    radius: 3,
    target: 'sea',
    condition: coastal,
    edit: () => ({
      h: 1,
      river: false,
      moisture: 0.6,
      fertility: 0.25,
      food: 4,
      trees: 0,
      biome: 'grass',
    }),
  }),
  earth({
    phrase: 'Level the ground here',
    aliases: ['Flatten the land here'],
    level: 1,
    radius: 4,
    edit: ({ center }) => ({ h: center.h }),
  }),
  earth({
    phrase: 'Dry up the river here',
    aliases: ['Drain the lake here', 'Drain the river here'],
    level: 2,
    radius: 4,
    target: 'river',
    edit: () => ({ h: 1, river: false, moisture: 0.18, fertility: 0.68, biome: 'steppe' }),
  }),
  earth({
    phrase: 'Fertilize the soil here',
    aliases: ['Enrich the soil here'],
    level: 1,
    radius: 4,
    edit: () => ({ fertility: 1 }),
  }),
  earth({
    phrase: 'Salt the earth here',
    aliases: ['Ruin the soil here'],
    level: 2,
    radius: 4,
    edit: () => ({ fertility: 0, food: 0, trees: 0 }),
  }),
  earth({
    phrase: 'Ripen the fruit here',
    aliases: ['Grow food here'],
    level: 1,
    radius: 4,
    edit: ({ t }) => (t.fertility > 0 && t.biome !== 'ice' ? { food: 100 } : undefined),
  }),
  earth({
    phrase: 'Blight the crops here',
    aliases: ['Rot the crops here'],
    level: 2,
    radius: 4,
    edit: () => ({ food: 0 }),
  }),
  earth({
    phrase: 'Irrigate the land here',
    aliases: ['Water the soil here'],
    level: 1,
    radius: 5,
    edit: () => ({ moisture: 1 }),
  }),
  earth({
    phrase: 'Parch the soil here',
    aliases: ['Dry the land here', 'Dry the soil here'],
    level: 1,
    radius: 5,
    edit: () => ({ moisture: 0 }),
  }),
  earth({
    phrase: 'Clear the forest here',
    aliases: ['Remove trees here', 'Clear trees here'],
    level: 1,
    radius: 4,
    edit: ({ t }) =>
      t.trees ? { trees: 0, biome: t.biome === 'forest' ? 'grass' : t.biome } : undefined,
  }),
]
