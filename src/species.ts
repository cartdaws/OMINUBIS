import { YEAR, clamp, log, tile, type Genes, type Person, type Point, type World } from './model'
import { progression } from './divine'
import { shelf } from './biology'
import { POPULATION_LIMIT, spawn } from './people'

/** A lineage shares body traits. Its gene values are founder means, not living individuals' genes. */
export type Species = {
  id: number
  name: string
  color: string
  genes: Genes
  comfort: number
  speed: number
  sleep: number
  stature: number
  /** Optional departures from ordinary human needs and movement. */
  appetite?: number
  flight?: boolean
  amphibious?: boolean
  company?: number
  sunlight?: boolean
  moist?: boolean
}

export const human: Species = {
  id: 0,
  name: 'Human',
  color: '#dba678',
  genes: { lifespan: 79, fertility: 1, metabolism: 1, strength: 1, resistance: 1 },
  comfort: 0,
  speed: 1,
  sleep: 1,
  stature: 1,
}

export const geneBounds: Record<keyof Genes, [number, number]> = {
  lifespan: [10, 500],
  strength: [0.2, 3],
  metabolism: [0.2, 3],
  fertility: [0, 3],
  resistance: [0.1, 3],
}

export const speciesRanges = {
  ...geneBounds,
  comfort: [-30, 30],
  speed: [0.5, 2],
  sleep: [0, 2],
  stature: [0.65, 1.4],
} as const

// Species IDs index an append-only archive, independent of the entity counter.
// Extinct lineages retain their identity in family records and restored saves.
export function speciesOf(w: World, p: Pick<Person, 'species'>): Species {
  if (!p.species) return human
  const entry = w.species?.[p.species - 1]
  if (entry?.id === p.species) return entry
  return w.species?.find((s) => s.id === p.species) ?? human
}

/** Game balance model, not measured physiology. A larger frame, faster travel,
 * extra waking hours and thermal specialization cost food. Metabolism applies
 * separately to the resulting ration in peopleDay. */
export function foodFactor(s: Species) {
  return (
    1 + 0.55 * (s.stature - 1) + 0.22 * (s.speed - 1) + 0.2 * (1 - s.sleep) + 0.003 * Math.abs(s.comfort)
  )
}

const baseline = { speed: 1, energy: 1, comfort: 0, food: 1, stature: 1 }

export function adaptations(w: World, p: Pick<Person, 'species'>) {
  const s = speciesOf(w, p)
  if (s === human) return baseline
  return {
    speed: s.speed,
    energy: s.sleep,
    comfort: s.comfort,
    food: foodFactor(s),
    stature: s.stature,
  }
}

const normalize = (name: string) => name.normalize('NFKC').trim().replace(/ +/g, ' ')
const traits = Object.keys(speciesRanges) as (keyof typeof speciesRanges)[]
const genes = Object.keys(geneBounds) as (keyof Genes)[]

/** Pure preflight, also repeated on commit to guard against population changes. */
export function design(w: World, s: Species, count: number, point: Point): string | undefined {
  if (progression(w).level < 3) return 'Species creation unlocks at level 3 after five births.'
  const name = typeof s?.name === 'string' ? normalize(s.name) : ''
  if (!/^\p{L}[\p{L}\p{M}\p{N} ’'-]{0,31}$/u.test(name))
    return 'Use 1–32 characters starting with a letter. Spaces, numbers, hyphens and apostrophes are allowed.'
  const key = name.toLowerCase()
  if (
    key === 'human' ||
    key === 'humans' ||
    w.species?.some((other) => normalize(other.name).toLowerCase() === key)
  )
    return 'A species with that name already exists.'
  if (typeof s.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(s.color))
    return 'Choose a six-digit hex color such as #81c9a4.'
  const { comfort, speed, sleep, stature } = s
  const values = { ...s.genes, comfort, speed, sleep, stature }
  const { appetite = 1 } = s
  if (!Number.isFinite(appetite) || appetite < 0 || appetite > 3) return 'Set appetite between 0 and 3.'
  const { company = 1 } = s
  if (!Number.isFinite(company) || company < 0 || company > 3) return 'Set company between 0 and 3.'
  for (const trait of traits) {
    const [min, max] = speciesRanges[trait]
    const value = values[trait]
    if (!Number.isFinite(value) || value < min || value > max)
      return 'Set ' + trait + ' between ' + min + ' and ' + max + '.'
  }
  const room = POPULATION_LIMIT - w.people.length
  if (room <= 0) return 'The population limit has been reached.'
  if (!Number.isInteger(count) || count < 1 || count > room)
    return 'Choose a whole number of founders from 1 to ' + room + '.'
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.z))
    return 'Choose a land tile for the founders.'
  const site = tile(w, point)
  if (!site || (site.h < 1 && !(s.amphibious && shelf(site))))
    return s.amphibious
      ? 'Choose land or shallow sea for the founders.'
      : 'Choose a land tile for the founders.'
}

export function createSpecies(w: World, s: Species, count: number, point: Point): void {
  const error = design(w, s, count, point)
  if (error) throw new Error(error)
  const site = tile(w, point)!
  const archive = (w.species ??= [])
  const species = { ...s, name: normalize(s.name), genes: { ...s.genes }, id: archive.length + 1 }
  archive.push(species)
  const first = founders(w, species, count, site)
  log(
    w,
    'divine',
    species.name + ' entered the world with ' + count + (count === 1 ? ' founder.' : ' founders.'),
    site,
    first.id
  )
}

/** Unrelated founders whose genes vary around the species' design. */
export function founders(
  w: World,
  species: NonNullable<World['species']>[number],
  count: number,
  site: Point
): Person {
  const born = species.id === 0 || w.people.some((p) => p.species === species.id)
  const start = w.people.length
  spawn(w, count, site, species.id)
  const year = 1 + Math.floor(w.day / YEAR)
  for (let i = start; i < w.people.length; i++) {
    const p = w.people[i]
    // Reuse the existing seeded founder draws, halving their dispersion
    // around the designed means. A zero fertility design remains sterile.
    for (const gene of genes) {
      const variation = 1 + (p.genes[gene] / human.genes[gene] - 1) * 0.5
      p.genes[gene] = clamp(species.genes[gene] * variation, ...geneBounds[gene])
    }
    p.genes.lifespan = Math.round(p.genes.lifespan)
    if (!species.sleep) p.energy = 100
    p.memories = [
      `Year ${year} · ${born ? 'I came to join others of the ' : 'I belong to the first generation of '}${species.name}${born ? ' line' : ''}.`,
    ]
  }
  return w.people[start]
}
