import type { Context, Power } from './edict'
import { clamp, tile, type Person, type Tile, type World } from './model'
import { adaptations, speciesOf } from './species'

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
}
export const natural: Nature = { appetite: 1, abundance: false, flight: false, amphibious: false }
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
/** Tiles a body can occupy. */
export const reachable = (m: Movement, t?: Tile) => !!t && (m.fly || m.swim || t.h > 0)
/** One step between neighboring tiles, including cliffs and shorelines. */
export function passable(m: Movement, a: Tile, b: Tile) {
  if (m.fly) return true
  const from = Math.max(0, a.h),
    to = Math.max(0, b.h)
  return (b.h > 0 || m.swim) && Math.abs(from - to) <= 2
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
/** Residents counted by how much their biology needs to eat. Ordinary towns equal their headcount. */
export function mouths(w: World, people: Person[]) {
  if (!w.nature && !w.species) return people.length
  return people.reduce((sum, p) => sum + need(w, p), 0)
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
    apply({ w }: Context) {
      w.nature = { ...nature(w), ...change }
      // Bodies already over open water must be able to finish the day somewhere.
      if (keys.some((k) => k === 'flight' || k === 'amphibious'))
        for (const p of w.people) {
          delete p.target
          if (reachable(movement(w, p), tile(w, p))) continue
          const v = w.villages.find((v) => v.id === p.village)!
          Object.assign(p, { x: v.x, z: v.z })
        }
      if (change.appetite === 0) for (const p of w.people) p.hunger = clamp(p.hunger, 0, 10)
    },
  }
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
]
