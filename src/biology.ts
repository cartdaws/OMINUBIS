import type { Context, Power } from './edict'
import { YEAR, clamp, tile, type Person, type Tile, type World } from './model'
import { localRainfall } from './sim'
import { adaptations, speciesOf } from './species'
import { flood } from './territory'

// Premises of an experiment. This module states what bodies need and where they
// can go. It never says how a society should respond. Work, travel, trade,
// settlement, prices and research consult these facts and find their own balance.
export type Nature = {
  /** Multiplies every meal. Zero removes the need to eat. */
  appetite: number
  /** Stores never run low, but people still eat. */
  abundance: boolean
  flight: boolean
  amphibious: boolean
  /** Multiplies the friends a person needs. At zero, bodies need space from one another. */
  company: number
  /** Bodies make part of their food from daylight. */
  sunlight: boolean
  /** Bodies dry out away from water and damp ground. */
  moist: boolean
}
export const natural: Nature = {
  appetite: 1,
  abundance: false,
  flight: false,
  amphibious: false,
  company: 1,
  sunlight: false,
  moist: false,
}
export const nature = (w: World): Nature => (w.nature ? { ...natural, ...w.nature } : natural)

export type Movement = { fly: boolean; swim: boolean }
const walking: Movement = { fly: false, swim: false }
export function movement(w: World, p: Pick<Person, 'species'>): Movement {
  const s = speciesOf(w, p)
  const fly = !!(w.nature?.flight || s.flight),
    swim = !!(w.nature?.amphibious || s.amphibious)
  return fly || swim ? { fly, swim } : walking
}
/** A group can only go where all of its members can follow. */
export function together(w: World, group: Person[]): Movement {
  const all = group.map((p) => movement(w, p))
  return { fly: all.every((m) => m.fly), swim: all.every((m) => m.swim) }
}
/** Building on the seabed takes a whole town able to work there. */
export const divers = (w: World, people: Person[]) =>
  people.length ? marine(w) && people.every((p) => movement(w, p).swim) : marine(w)
export const seabed = (t?: Tile) => !!t && t.h < 1 && !t.river && t.biome !== 'ice'
/** Shallow shelves can hold foundations. Light and warmth fail farther down. */
export const shelf = (t?: Tile) => seabed(t) && t!.h >= -4
/** Growing conditions, including kelp beds, which thin out with depth. */
export const soil = (t: Tile) => (seabed(t) ? clamp(0.75 + 0.1 * t.h) : t.fertility)

/** Tiles a body can occupy. */
export const reachable = (m: Movement, t?: Tile) => !!t && (m.fly || m.swim || t.h > 0 || !!t.bridge)
/** One step between neighboring tiles, including cliffs and shorelines. */
export function passable(m: Movement, a: Tile, b: Tile) {
  if (m.fly) return true
  const from = Math.max(0, a.h),
    to = Math.max(0, b.h)
  return (b.h > 0 || m.swim || !!b.bridge) && Math.abs(from - to) <= 2
}
/** Travel range relative to walking, used to bound route searches. */
export const range = (m: Movement) => (m.fly ? 2 : 1)

/** Share of a town able to carry goods straight over the obstacle. */
export function carriers(w: World, people: Person[]) {
  const n = people.length || 1
  let air = 0,
    sea = 0
  for (const p of people) {
    const m = movement(w, p)
    if (m.fly) air++
    if (m.fly || m.swim) sea++
  }
  return { air: air / n, sea: sea / n }
}

const need = (w: World, p: Person) => (w.nature?.appetite ?? 1) * (speciesOf(w, p).appetite ?? 1)
/** Daily rations for one body, before age and pregnancy. */
export const diet = (w: World, p: Person) => adaptations(w, p).food * need(w, p)

/** Daylight from 0 to 1 at a latitude. Poles go dark in winter, and the tropics barely change. */
export function daylight(w: World, z: number, day = w.day) {
  const latitude = (clamp(1 - (4 * (z + 0.5)) / w.config.size, -1, 1) * Math.PI) / 2
  const tilt = 0.41 * Math.sin((2 * Math.PI * (day - 14)) / YEAR)
  return Math.max(0, Math.cos(latitude - tilt))
}
export const sunfed = (w: World, p: Pick<Person, 'species'>) =>
  !!(w.nature?.sunlight || speciesOf(w, p).sunlight)
const harvest = 1.5
/** Share of today's diet a body makes from light. Rain, deep water and sleep block the sun. */
export function basking(w: World, p: Person) {
  if (!sunfed(w, p)) return 0
  const depth = Math.min(0, tile(w, p)?.h ?? 0)
  return (
    harvest *
    daylight(w, p.z) *
    (localRainfall(w, p.x, p.z) ? 0.4 : 1) *
    Math.max(0, 1 + 0.12 * depth) *
    (p.action === 'Sleeping' ? 0.5 : 1)
  )
}
/** Towns plan stores around an ordinary year of light, not around today's weather. */
function reliance(w: World, p: Person) {
  if (!sunfed(w, p)) return 1
  const year = [14, 44, 74, 104].reduce((sum, day) => sum + daylight(w, p.z, day), 0) / 4
  return clamp(1 - harvest * 0.85 * year, 0.15, 1)
}

export const thirsty = (w: World, p: Pick<Person, 'species'>) =>
  !!(w.nature?.moist || speciesOf(w, p).moist)
/** How far the ground falls short of what a water-bound body needs. Town water makes up some of it. */
export function parched(w: World, p: Person, supply: number) {
  if (!thirsty(w, p)) return 0
  const t = tile(w, p)
  return !t || t.h < 1 ? 0 : Math.max(0, 0.72 - t.moisture - supply)
}
/** Friends needed relative to an ordinary human. Zero means other people are a burden. */
export const company = (w: World, p: Pick<Person, 'species'>) =>
  (w.nature?.company ?? 1) * (speciesOf(w, p).company ?? 1)

/** Residents counted by how much their biology needs to eat. Ordinary towns equal their headcount. */
export function mouths(w: World, people: Person[]) {
  if (!w.nature && !w.species) return people.length
  return people.reduce((sum, p) => sum + need(w, p) * reliance(w, p), 0)
}
/** Days of food in store. A people without hunger never runs out. */
export const reserves = (food: number, eaters: number) => (eaters > 0 ? food / eaters : Infinity)

/** Marine forage exists for bodies that can reach it. */
export const marine = (w: World) => !!(w.nature?.amphibious || w.species?.some((s) => s.amphibious))

function premise(phrase: string, aliases: string[], change: Partial<Nature>, already: string): Power {
  const keys = Object.keys(change) as (keyof Nature)[]
  return {
    phrase,
    aliases,
    scope: 'world',
    level: 3,
    check: ({ w }) =>
      !w.config.planet
        ? 'Create a planetary world to change the laws of nature.'
        : keys.every((k) => nature(w)[k] === change[k])
          ? already
          : undefined,
    apply: ({ w }: Context) => amend(w, change),
  }
}
/** Change what bodies need or can do, and settle anyone the change leaves stranded. */
export function amend(w: World, change: Partial<Nature>) {
  w.nature = { ...nature(w), ...change }
  if (change.amphibious === false) flood(w)
  // Bodies already over open water must be able to finish the day somewhere.
  if ('flight' in change || 'amphibious' in change)
    for (const p of w.people) {
      delete p.target
      if (reachable(movement(w, p), tile(w, p))) continue
      const v = w.villages.find((v) => v.id === p.village)!
      Object.assign(p, { x: v.x, z: v.z })
    }
  if (change.appetite === 0) for (const p of w.people) p.hunger = clamp(p.hunger, 0, 10)
}
export const naturePowers: Power[] = [
  premise(
    'Remove the need for food',
    ['End hunger', 'Remove hunger'],
    { appetite: 0 },
    'No one needs to eat.'
  ),
  premise(
    'Halve every appetite',
    ['Halve appetites'],
    { appetite: 0.5 },
    'Appetites are already halved.'
  ),
  premise(
    'Double every appetite',
    ['Double appetites'],
    { appetite: 2 },
    'Appetites are already doubled.'
  ),
  premise(
    'Restore natural appetites',
    ['Restore hunger'],
    { appetite: 1 },
    'Appetites are already natural.'
  ),
  premise(
    'Make food unlimited',
    ['Grant unlimited food', 'Give unlimited food'],
    { abundance: true },
    'Food is already unlimited.'
  ),
  premise('Make food finite', ['End unlimited food'], { abundance: false }, 'Food is already finite.'),
  premise(
    'Let humanity fly',
    ['Grant everyone flight', 'Give everyone wings'],
    { flight: true },
    'Everyone can already fly.'
  ),
  premise('Ground humanity', ['Remove flight'], { flight: false }, 'Flight is not a law of this world.'),
  premise(
    'Let humanity live from the sea',
    ['Make everyone amphibious'],
    { amphibious: true },
    'Everyone is already amphibious.'
  ),
  premise(
    'Return humanity to the land',
    ['End amphibious life'],
    { amphibious: false },
    'Amphibious life is not a law of this world.'
  ),
  premise(
    'Make humanity solitary',
    ['Make people solitary', 'Remove the need for company'],
    { company: 0 },
    'Everyone already prefers to be alone.'
  ),
  premise(
    'Make humanity crave company',
    ['Make people crave company'],
    { company: 2 },
    'Everyone already craves company.'
  ),
  premise(
    'Restore the need for company',
    ['Restore natural company'],
    { company: 1 },
    'The need for company is already natural.'
  ),
  premise(
    'Let bodies feed on sunlight',
    ['Feed humanity with sunlight', 'Let humanity live on sunlight'],
    { sunlight: true },
    'Bodies already feed on sunlight.'
  ),
  premise(
    'End feeding on sunlight',
    ['Stop feeding on sunlight'],
    { sunlight: false },
    'Bodies do not feed on sunlight.'
  ),
  premise(
    'Bind bodies to water',
    ['Make bodies depend on water', 'Make bodies dry out'],
    { moist: true },
    'Bodies already depend on water.'
  ),
  premise(
    'Free bodies from water',
    ['End the dependence on water'],
    { moist: false },
    'Bodies do not depend on water.'
  ),
]
