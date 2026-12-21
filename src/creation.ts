import { charter, establish, furnish, gridDistance, nearestVillage } from './civ'
import { reserve } from './earthPowers'
import type { Context, Power } from './edict'
import { remember } from './life'
import { YEAR, hash, log, tile, wrap, type Person, type Point, type Tile, type World } from './model'
import { POPULATION_LIMIT, death, spawn } from './people'
import { collapse } from './territory'

const draw = (w: World, ...key: unknown[]) => hash([w.config.seed, w.day, ...key].join('/')) / 4294967296
const planetary = (w: World) =>
  w.config.planet ? undefined : 'Create a planetary world to use this power.'

/** Towns keep this many tiles between their centers, so each has fields of its own. */
const elbow = 18

/** The closest open ground with room for homes and fields. */
export function homestead(w: World, from: Point): Tile | undefined {
  const reach = 72
  const n = w.config.size
  const spots: { x: number; z: number; d: number }[] = []
  for (let dx = -reach; dx <= reach; dx += 2)
    for (let dz = -reach; dz <= reach; dz += 2) {
      const d = Math.hypot(dx, dz)
      if (d <= reach) spots.push({ x: wrap(from.x + dx, n), z: from.z + dz, d })
    }
  spots.sort((a, b) => a.d - b.d)
  for (const p of spots) {
    const t = tile(w, p)
    if (!t || t.h < 1 || t.river || t.biome === 'ice') continue
    if (w.villages.some((v) => gridDistance(w, v, t) < elbow)) continue
    let open = 0,
      seen = 0
    for (let dx = -8; dx <= 8; dx += 2)
      for (let dz = -8; dz <= 8; dz += 2) {
        const u = tile(w, { x: t.x + dx, z: t.z + dz })
        seen++
        if (u && u.h > 0 && !u.river && Math.abs(u.h - t.h) <= 2) open++
      }
    if (open / seen >= 0.72) return t
  }
}

function founding(phrase: string, count: number, aliases: string[]): Power {
  const error = ({ w, point }: Context) =>
    planetary(w) ??
    (w.people.length + count > POPULATION_LIMIT
      ? 'The world can hold 2,000 people. There is no room for ' + count + ' more.'
      : homestead(w, point)
        ? undefined
        : 'No open land nearby has room for a town. Tap another part of the map.')
  return {
    phrase,
    aliases,
    scope: 'land',
    level: 1,
    check: error,
    describe({ w, point }) {
      const site = homestead(w, point)!
      const near = nearestVillage(w, site)
      return `${charter(w, site).name} will be founded at (${site.x}, ${site.z}) with ${count} settlers, homes, farms and food.${near ? ` ${near.name} is ${Math.round(gridDistance(w, near, site))} tiles away.` : ''}`
    },
    apply({ w, point }) {
      const v = charter(w, homestead(w, point)!)
      establish(w, v)
      spawn(w, count, v, 0, v)
      furnish(w, v, true)
    },
  }
}

/** Those within a radius who can be harmed. */
const within = (w: World, at: Point, radius: number) =>
  w.people.filter((p) => !p.frozen && gridDistance(w, p, at) <= radius)
/** Take health, and return the cause if it was fatal. */
function hurt(w: World, p: Person, amount: number, cause: string) {
  if (p.immortal || w.immortal) amount = Math.min(amount, p.health - 1)
  p.health = Math.max(0, p.health - amount)
  if (p.health <= 0) return cause
  remember(w, p, 'Lived through ' + cause + '.')
}
function bury(w: World, lost: Map<Person, string>) {
  if (!lost.size) return
  const ids = new Map(w.people.map((p) => [p.id, p]))
  for (const [p, cause] of lost) death(w, p, cause, ids)
  w.people = w.people.filter((p) => p.health > 0)
}
/** Harm several people at once and settle every death. */
export function strike(w: World, people: Person[], cause: string, amount: (p: Person) => number) {
  const lost = new Map<Person, string>()
  for (const p of people) {
    const fatal = hurt(w, p, amount(p), cause)
    if (fatal) lost.set(p, fatal)
  }
  bury(w, lost)
  return lost.size
}
const land = ({ w, point }: Context) =>
  planetary(w) ?? ((tile(w, point)?.h ?? 0) < 1 ? 'Choose a place on land.' : undefined)
const count = (n: number, one: string, many = one + 's') => n + ' ' + (n === 1 ? one : many)

export const creationPowers: Power[] = [
  founding('Found a town here', 24, ['Build a town here', 'Create a town here', 'Place a town here']),
  founding('Found a village here', 12, ['Build a village here', 'Create a village here']),
  founding('Found a city here', 60, ['Build a city here', 'Create a city here']),
  {
    phrase: 'Grant them a child',
    aliases: ['Bless them with a child', 'Give them a baby'],
    scope: 'person',
    level: 1,
    check: ({ w, person: p }) => {
      const mother = parent(w, p!)
      return typeof mother === 'string' ? mother : undefined
    },
    describe: ({ w, person: p }) => `${(parent(w, p!) as Person).name} will expect a child.`,
    apply({ w, person: p }) {
      const mother = parent(w, p!) as Person
      const father = w.people.find((q) => q.id === mother.partner)!
      mother.pregnant = w.day + Math.round(0.75 * YEAR)
      mother.coParent = { id: father.id, genes: { ...father.genes } }
      remember(w, mother, 'Learned that a child was on the way.')
    },
  },
  {
    phrase: 'Shake the earth here',
    aliases: ['Send an earthquake here', 'Cause an earthquake here'],
    scope: 'land',
    level: 2,
    check: land,
    describe: ({ w, point }) => {
      const near = w.buildings.filter((b) => !b.ruin && gridDistance(w, b, point) <= 9).length
      return `An earthquake strikes around (${point.x}, ${point.z}). ${near ? count(near, 'building stands', 'buildings stand') + ' within reach.' : 'No buildings stand nearby.'}`
    },
    apply({ w, point }) {
      const safe = reserve(w, tile(w, point)!, 9)
      for (let dx = -9; dx <= 9; dx++)
        for (let dz = -9; dz <= 9; dz++) {
          const t = tile(w, { x: point.x + dx, z: point.z + dz })
          if (!t || t.h < 2 || Math.hypot(dx, dz) > 9 || safe.has(t)) continue
          if (draw(w, 'crack', t.x, t.z) < 0.22) t.h--
        }
      ++w.terrainVersion
      let fallen = 0
      for (const b of w.buildings) {
        const d = gridDistance(w, b, point)
        if (b.ruin || b.kind === 'Farm' || d > 9 || draw(w, 'quake', b.id) > 0.75 - 0.06 * d) continue
        collapse(w, b)
        fallen++
      }
      const lost = strike(w, within(w, point, 9), 'an earthquake', (p) => 70 * draw(w, 'hurt', p.id))
      log(
        w,
        'divine',
        `The earth shook. ${count(fallen, 'building')} fell and ${count(lost, 'person', 'people')} died.`,
        point
      )
    },
  },
  {
    phrase: 'Strike lightning here',
    aliases: ['Send lightning here', 'Lightning strike here'],
    scope: 'land',
    level: 1,
    check: land,
    describe: ({ point }) =>
      `Lightning strikes (${point.x}, ${point.z}). Trees burn, and anyone standing there is badly hurt or killed.`,
    apply({ w, point }) {
      for (const [dx, dz] of [
        [0, 0],
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const t = tile(w, { x: point.x + dx, z: point.z + dz })
        if (t?.trees) Object.assign(t, { trees: 0, food: 0 })
      }
      ++w.terrainVersion
      const b = w.buildings.find((b) => !b.ruin && b.kind !== 'Well' && gridDistance(w, b, point) < 1.5)
      if (b) collapse(w, b)
      const lost = strike(w, within(w, point, 1.2), 'lightning', (p) => 60 + 60 * draw(w, 'bolt', p.id))
      log(
        w,
        'divine',
        `Lightning struck.${b ? ' It destroyed a ' + b.kind.toLowerCase() + '.' : ''}${lost ? ' It killed ' + count(lost, 'person', 'people') + '.' : ''}`,
        point
      )
    },
  },
  {
    phrase: 'Send a plague',
    aliases: ['Send a plague to this town', 'Start a plague'],
    scope: 'village',
    level: 2,
    check: ({ w, village: v }) =>
      planetary(w) ??
      (v.frozen
        ? 'Resume time in this settlement first.'
        : w.people.some((p) => p.village === v.id)
          ? undefined
          : 'Nobody lives there.'),
    describe: ({ w, village: v }) =>
      `Sickness sweeps through ${v.name}. All ${w.people.filter((p) => p.village === v.id).length} residents fall ill, and the weakest will die.`,
    apply({ w, village: v }) {
      const people = w.people.filter((p) => p.village === v.id && !p.frozen)
      const lost = strike(w, people, 'plague', (p) => {
        const frail = p.age < 6 * YEAR || p.age > 55 * YEAR ? 25 : 0
        return (25 + frail + 65 * draw(w, 'plague', p.id)) / Math.max(0.4, p.genes.resistance)
      })
      log(w, 'divine', `Plague swept ${v.name} and killed ${count(lost, 'person', 'people')}.`, v)
    },
  },
  {
    phrase: 'Take this life',
    aliases: ['Kill this person', 'End this life', 'Strike this person dead'],
    scope: 'person',
    level: 1,
    check: ({ w, person: p }) =>
      p!.immortal || w.immortal ? p!.name + ' is immortal. Remove immortality first.' : undefined,
    describe: ({ person: p }) => `${p!.name} dies now. Family and friends will grieve.`,
    apply({ w, person: p }) {
      strike(w, [p!], 'divine will', () => 1000)
    },
  },
  {
    phrase: 'End every life in this town',
    aliases: ['Kill everyone in this town'],
    scope: 'village',
    level: 3,
    check: ({ w, village: v }) =>
      planetary(w) ??
      (w.immortal
        ? 'Everyone is immortal. Remove immortality first.'
        : w.people.some((p) => p.village === v.id && !p.immortal && !p.frozen)
          ? undefined
          : 'Nobody there can die.'),
    describe: ({ w, village: v }) =>
      `All ${w.people.filter((p) => p.village === v.id).length} people of ${v.name} die. The town is left empty.`,
    apply({ w, village: v }) {
      const people = w.people.filter((p) => p.village === v.id && !p.frozen)
      strike(w, people, 'divine will', () => 1000)
    },
  },
]

function parent(w: World, p: Person): Person | string {
  const q = w.people.find((q) => q.id === p.partner)
  if (!q) return p.name + ' has no partner.'
  const mother = p.sex === 'F' ? p : q
  if (mother.sex !== 'F') return 'This couple cannot have a child together.'
  if (mother.pregnant) return mother.name + ' is already expecting a child.'
  if (mother.age < 18 * YEAR || mother.age > 44 * YEAR)
    return mother.name + ' is not of an age to have a child.'
  if (w.people.length >= POPULATION_LIMIT) return 'The population limit has been reached.'
  return mother
}
