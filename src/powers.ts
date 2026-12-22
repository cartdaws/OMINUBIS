import { naturePowers } from './biology'
import { creationPowers } from './creation'
import { culturePowers } from './culture'
import { earthPowers } from './earthPowers'
import type { Context, Power } from './edict'
import { faithPowers } from './doctrine'
import { fatePowers } from './fatePowers'
import { architectPowers } from './architect'
import { presencePowers } from './presence'
import { marketPowers } from './markets'
import { migrationPowers } from './migration'
import { politicalPowers } from './politics'
import { societyPowers } from './society'
import { territoryPowers } from './territory'
import { beyondPowers } from './beyond'
import { disasterPowers } from './disasters'

export type Domain =
  | 'Creation'
  | 'Nature'
  | 'People'
  | 'Politics'
  | 'Markets'
  | 'Culture'
  | 'Migration'
  | 'Society'
  | 'Territory'
  | 'Biology'
  | 'Faith'
  | 'Presence'
  | 'Architect'
  | 'Beyond'
  | 'Disasters'

// Modules in the simulation import one another. Collect their powers on first
// use, after every module has finished loading.
let index: { domains: Record<Domain, Power[]>; words: Map<string, Power>; owner: Map<Power, Domain> }
const normalize = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[.!?]+$/, '')
    .replace(/\s+/g, ' ')
function build() {
  if (index) return index
  const domains: Record<Domain, Power[]> = {
    Creation: creationPowers,
    Nature: earthPowers,
    People: fatePowers,
    Politics: politicalPowers,
    Markets: marketPowers,
    Culture: culturePowers,
    Migration: migrationPowers,
    Society: societyPowers,
    Territory: territoryPowers,
    Biology: naturePowers,
    Faith: faithPowers,
    Presence: presencePowers,
    Architect: architectPowers,
    Beyond: beyondPowers,
    Disasters: disasterPowers,
  }
  const words = new Map<string, Power>()
  const owner = new Map<Power, Domain>()
  for (const [domain, list] of Object.entries(domains))
    for (const power of list) {
      owner.set(power, domain as Domain)
      for (const phrase of [power.phrase, ...(power.aliases ?? [])]) {
        const key = normalize(phrase)
        if (words.has(key) && words.get(key) !== power) throw new Error('Ambiguous power ' + key)
        words.set(key, power)
      }
    }
  return (index = { domains, words, owner })
}
export const domains = () => build().domains
export const powers = () => Object.values(domains()).flat()
export const domainOf = (power: Power) => build().owner.get(power)!

export function lookup(s: string) {
  const { words } = build()
  const key = normalize(s)
  return words.get(key) ?? words.get(key + ' here')
}
export function validate(power: Power, ctx: Context, rank: number) {
  if (rank < power.level) return 'Power requires level ' + power.level + '.'
  if (power.scope === 'person' && !ctx.person) return 'Select a living person on the map first.'
  if (power.scope === 'building' && !ctx.building) return 'Select a building first.'
  if (!ctx.w.config.planet && !['Nature', 'People'].includes(domainOf(power)))
    return 'Create a planetary world to use this power.'
  return power.check(ctx)
}

/** Shown before a forecast. The forecast itself reports what actually follows. */
export const about: Record<Domain, { systems: string[]; risks: string }> = {
  Creation: {
    systems: ['Life', 'Death', 'Settlement'],
    risks:
      'New towns compete for land and trade. Sudden loss leaves grief, empty homes and unfinished work.',
  },
  Nature: {
    systems: ['Land', 'Water', 'Food'],
    risks: 'Homes and roads are spared, but nearby food, timber and travel routes can change.',
  },
  People: {
    systems: ['Body', 'Mind', 'Relationships'],
    risks: 'One life changes directly. Friends, family and coworkers respond in their own way.',
  },
  Politics: {
    systems: ['Government', 'Diplomacy', 'Dissent'],
    risks: 'Residents can still vote, protest or revolt. Neighbors may answer in kind.',
  },
  Markets: {
    systems: ['Wages', 'Treasury', 'Prices'],
    risks: 'Every payment comes from somebody. Residents may later put this law on trial and drop it.',
  },
  Culture: {
    systems: ['Knowledge', 'Belief', 'Customs'],
    risks: 'Ideas spread through contact and can be lost in hard times.',
  },
  Migration: {
    systems: ['Households', 'Travel', 'Settlement'],
    risks: 'Travelers carry a share of the stores and can be cut off on the way.',
  },
  Society: {
    systems: ['Technology', 'Business', 'Language'],
    risks: 'New tools consume materials, and private wealth can concentrate.',
  },
  Territory: {
    systems: ['Borders', 'Buildings', 'Rivalry'],
    risks: 'Larger claims overlap with neighbors and can strain relations.',
  },
  Biology: {
    systems: ['Needs', 'Movement', 'Every society'],
    risks: 'This changes what bodies need or can do. How societies respond is not scripted.',
  },
  Faith: {
    systems: ['Belief', 'Congregations', 'Politics'],
    risks: 'Followers interpret doctrine for themselves. Pressure toward one faith can create another.',
  },
  Presence: {
    systems: ['Witnesses', 'Rumor', 'Mortality'],
    risks: 'People explain what they see in their own ways. A mortal body can tire, starve and die.',
  },
  Architect: {
    systems: ['Buildings', 'Roads', 'Housing'],
    risks: 'Homes, trade and work depend on what stands here. Residents adapt to the change you leave.',
  },
  Disasters: {
    systems: ['Land', 'Weather', 'Bodies', 'Buildings'],
    risks: 'It harms whoever is in its way. Survivors run, shelter, mourn and rebuild as they see fit.',
  },
  Beyond: {
    systems: ['Souls', 'Death', 'Belief'],
    risks:
      'These are the true rules of death. Nobody is told them. People learn only from dreams, voices or children who remember.',
  },
}
