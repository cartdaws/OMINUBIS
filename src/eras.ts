import { YEAR, hash, log, type Building, type Person, type Village, type World } from './model'

// The seven basic discoveries live in civ.ts and scholarship in culture.ts.
// These later inventions depend on them, so a town that loses its foundations
// cannot rebuild an industrial economy from memory alone.
export type Field = 'Survival' | 'Industry' | 'Learning'
export const fields: Field[] = ['Survival', 'Industry', 'Learning']
type Invention = { name: string; needs: string[]; field: Field; reason: string }
export const inventions: Invention[] = [
  {
    name: 'Engineering',
    needs: ['Masonry', 'Milling'],
    field: 'Industry',
    reason: 'to raise larger works',
  },
  {
    name: 'Medicine',
    needs: ['Herbalism', 'Sanitation', 'Writing'],
    field: 'Survival',
    reason: 'to treat the sick',
  },
  {
    name: 'Chemistry',
    needs: ['Metallurgy', 'Writing'],
    field: 'Learning',
    reason: 'from smelting notes',
  },
  {
    name: 'Steam power',
    needs: ['Engineering', 'Metallurgy', 'Printing'],
    field: 'Industry',
    reason: 'to drive its workshops',
  },
  {
    name: 'Mechanized farming',
    needs: ['Steam power', 'Husbandry'],
    field: 'Survival',
    reason: 'to work the fields by engine',
  },
  {
    name: 'Electricity',
    needs: ['Steam power', 'Chemistry'],
    field: 'Learning',
    reason: 'to light its streets',
  },
]
const basics: Record<string, Field> = {
  Agriculture: 'Survival',
  Husbandry: 'Survival',
  Herbalism: 'Survival',
  Irrigation: 'Survival',
  Sanitation: 'Survival',
  Composting: 'Survival',
  Milling: 'Industry',
  Masonry: 'Industry',
  Metallurgy: 'Industry',
  Writing: 'Learning',
  Printing: 'Learning',
  Cartography: 'Learning',
}
const needs = (tech: string) => inventions.find((i) => i.name === tech)?.needs ?? []

export const missing = (v: Village, tech: string) => needs(tech).filter((k) => !v.tech.includes(k))
/** Can a town put this idea to use? Basic methods have no fixed order. */
export const ready = (v: Village, tech: string) => !missing(v, tech).length
/** Knowledge still practiced through a later invention is not forgotten first. */
export const foundational = (v: Village, tech: string) => v.tech.some((k) => needs(k).includes(tech))

export function priority(v: Village, tech: string) {
  const focus = v.society?.focus
  const field = basics[tech] ?? inventions.find((i) => i.name === tech)?.field
  return !focus ? 1 : focus === field ? 1.7 : 0.75
}

export const styles = ['Timber', 'Stone', 'Engineered', 'Industrial', 'Electric']
/** The best building style a town can construct today. */
export function architecture(v: Village) {
  const knows = (k: string) => v.tech.includes(k)
  if (!knows('Masonry')) return 0
  if (!knows('Engineering')) return 1
  if (!knows('Steam power')) return 2
  return knows('Electricity') ? 4 : 3
}
export function era(v: Village) {
  const level = architecture(v)
  if (level > 1) return ['Age of engineering', 'Industrial age', 'Electric age'][level - 2]
  if (level) return v.tech.includes('Metallurgy') ? 'Age of metal' : 'Age of stone'
  return v.tech.includes('Agriculture') ? 'Agrarian age' : 'Foraging age'
}

/** Engines only help while there is timber to burn. */
const powered = (v: Village) => v.tech.includes('Steam power') && !!v.society?.fueled
export const buildRate = (v: Village) =>
  (v.tech.includes('Engineering') ? 1.3 : 1) * (powered(v) ? 1.4 : 1)
export const harvestRate = (v: Village) =>
  powered(v) && v.tech.includes('Mechanized farming') ? 1.35 : 1
export const outputRate = (v: Village) =>
  powered(v) ? (v.tech.includes('Electricity') ? 1.95 : 1.5) : 1

/** Beds in completed houses. Later styles stack more families on the same lot. */
export function housing(v: Village, buildings: Building[]) {
  const base = v.tech.includes('Masonry') ? 8 : 5
  let beds = 0
  for (const b of buildings)
    if (b.village === v.id && b.kind === 'House' && b.progress >= 1)
      beds += base + 2 * Math.max(0, (b.era ?? 0) - 1)
  // Shared halls fit more people under the same roof.
  return v.society?.customs?.includes('halls') ? beds * 1.35 : beds
}

/** Inquiry comes from curious adults with time left after finding food and rest. */
export function inquiry(people: Person[]) {
  let minds = 0
  for (const p of people) {
    if (p.age < 14 * YEAR || p.health < 35 || p.action === 'Sleeping' || p.action === 'Migrating')
      continue
    const busy = p.action === 'Gathering' || p.action === 'Farming'
    const study = p.action === 'Studying' ? 2 + (p.life?.skills.Scholar ?? 0) : busy ? 0.25 : 1
    minds += (p.life?.curiosity ?? 0.45) * study
  }
  return minds
}

/** One hashed attempt per invention each ten-day council. No use of the shared random stream. */
export function invent(w: World, v: Village, people: Person[], eaters: number, workshop: boolean) {
  if (v.stability < 40 || v.food < 3 * eaters) return
  const minds = inquiry(people)
  for (const { name, reason } of inventions) {
    if (v.tech.includes(name) || !ready(v, name)) continue
    const chance = Math.min(
      0.0015,
      0.00002 * minds * priority(v, name) * (workshop ? 1.4 : 1) * (v.culture?.school ? 1.5 : 1)
    )
    if (hash([w.config.seed, v.id, w.day, name].join('/')) / 4294967296 >= chance) continue
    const before = era(v)
    v.tech.push(name)
    log(w, 'discovery', `${v.name} developed ${name.toLowerCase()} ${reason}.`, v)
    if (era(v) !== before) log(w, 'society', `${v.name} entered the ${era(v).toLowerCase()}.`, v)
    return
  }
}
