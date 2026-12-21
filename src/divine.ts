import { copyWorld } from './model'
import { YEAR, clamp, hash, log, tile, worldDistance, wrap } from './model'
import type { Building, Genes, Person, Point, Rule, Selection, World } from './model'
import { architectSite, construct, gridDistance, nearestVillage, settlement } from './civ'
import { POPULATION_LIMIT, landing, spawn } from './people'
import type { Context, Power } from './edict'
import { about, domainOf, lookup, validate } from './powers'
import { advance, localTemperature } from './sim'

export const examples = [
  'Make it rain',
  'Spawn two humans',
  'Plant a forest here',
  'Bless everyone',
  'Stop rainfall for one year',
  'Double atmospheric oxygen',
  'Make every human immortal',
  'Give 100 food',
  'Build a temple here',
  'Create a mountain here',
  'Reveal myself to humanity',
  'Set temperature to -5°C for 10 days',
  'Remove the need for sleep',
  'Eliminate disease',
  'Freeze time in this city',
  'Make this person a prophet',
  'Tell this person: Care for the hungry',
  'Set lifespan to 120 years',
  'Establish an afterlife',
  'Restore rainfall',
]

export function progression(w: World) {
  if (w.config.mode === 'free') return { level: 3, next: 'Unlimited Godhood' }
  if (w.births < 1)
    return { level: 1, next: 'Witness a birth to unlock terrain, architecture and climate.' }
  if (w.births < 5)
    return {
      level: 2,
      next: `Witness ${5 - w.births} more birth${w.births === 4 ? '' : 's'} to unlock time and biological laws.`,
    }
  return { level: 3, next: 'All powers unlocked' }
}

type Aim = { point: Point; village: number; person?: number; building?: number }
type Stock = 'wood' | 'food' | 'stone'
type Op =
  | { kind: 'rain' | 'temperature' | 'oxygen'; value: number; days: number }
  | { kind: 'spawn'; point: Point; count: number }
  | { kind: 'forest' | 'mountain'; point: Point }
  | { kind: 'architect'; point: Point; building: Building['kind'] }
  | { kind: 'provision'; village: number; stock: Stock; count: number }
  | { kind: 'freeze'; person: number; on: boolean }
  | { kind: 'stasis'; village: number; on: boolean }
  | { kind: 'disease' | 'afterlife'; on: boolean }
  | { kind: 'immortal' | 'noSleep'; person?: number; on: boolean }
  | { kind: 'genetics'; person?: number; gene: keyof Genes; value: number }
  | { kind: 'prophet' | 'speech'; person: number; message?: string }
  | { kind: 'power'; phrase: string; aim: Aim }
  | { kind: 'bless' | 'heal' | 'smite' | 'reveal'; person?: number }

type Policy = { level: number; systems: string[]; risks: string }
// The compiler only emits the operations below. There is no evaluation of player text.
const registry: Record<Exclude<Op['kind'], 'power'>, Policy> = {
  rain: {
    level: 1,
    systems: ['Soil', 'Food', 'Health'],
    risks:
      'Moisture changes gradually. Stored food may buffer a drought, but shortages can weaken families.',
  },
  temperature: {
    level: 2,
    systems: ['Climate', 'Health', 'Farms'],
    risks:
      'Local temperature also depends on season and elevation. Extreme heat or cold can put lives at risk.',
  },
  oxygen: {
    level: 2,
    systems: ['Atmosphere', 'Forests', 'Fire'],
    risks:
      'Oxygen-rich air makes dry vegetation more vulnerable to fire. Ignition still depends on the weather.',
  },
  spawn: {
    level: 1,
    systems: ['Population', 'Labor', 'Food'],
    risks: 'More hands gather resources but new mouths also deplete food stores.',
  },
  forest: {
    level: 2,
    systems: ['Trees', 'Labor', 'Fire'],
    risks: 'New timber can support construction. Dry woodland can also burn.',
  },
  mountain: {
    level: 2,
    systems: ['Land', 'Forests', 'Food'],
    risks: 'Trees and food on raised tiles are lost. New slopes can interrupt gathering.',
  },
  architect: {
    level: 2,
    systems: ['Settlement', 'Labor', 'Land'],
    risks: 'The site loses its trees and occupies land that could have served other uses.',
  },
  provision: {
    level: 1,
    systems: ['Stores', 'Economy'],
    risks: 'A one-time gift buys time. Population growth and construction can consume the surplus.',
  },
  freeze: {
    level: 3,
    systems: ['Time', 'Labor', 'Family'],
    risks: 'Others keep aging. The frozen resident cannot work or care for their own needs.',
  },
  stasis: {
    level: 3,
    systems: ['Time', 'Settlement', 'Labor'],
    risks: 'Weather continues. Residents may awaken to different conditions.',
  },
  disease: {
    level: 2,
    systems: ['Health', 'Population'],
    risks:
      'Reducing illness can increase pressure on food. Hunger, age and climate still affect health.',
  },
  afterlife: {
    level: 3,
    systems: ['Souls', 'Death'],
    risks:
      'This supernatural law affects future deaths. Existing souls and mortal remains are unchanged.',
  },
  immortal: {
    level: 3,
    systems: ['Death', 'Population', 'Food'],
    risks: 'Immortality does not create food. Longer lives can strain supplies.',
  },
  noSleep: {
    level: 3,
    systems: ['Energy', 'Labor'],
    risks: 'More waking hours may change work patterns. Food is still essential.',
  },
  genetics: {
    level: 3,
    systems: ['Inheritance', 'Health', 'Population'],
    risks:
      'Children can inherit altered traits with variation. Resources and other traits can limit the benefits.',
  },
  prophet: {
    level: 2,
    systems: ['Belief', 'Religion'],
    risks:
      'Prophets can influence the growth of religion. Residents may still question divine authority.',
  },
  speech: {
    level: 1,
    systems: ['Memory', 'Belief'],
    risks:
      'Your words enter memory. Acceptance depends on faith and temperament. A message does not compel obedience.',
  },
  bless: {
    level: 1,
    systems: ['Health', 'Hunger', 'Faith'],
    risks: 'Relief is immediate, but the population still needs a lasting food supply.',
  },
  heal: {
    level: 1,
    systems: ['Health', 'Faith'],
    risks: 'A cure today does not prevent starvation or future illness.',
  },
  smite: {
    level: 1,
    systems: ['Health', 'Faith'],
    risks: 'Weakened residents may die if food is scarce. Some react with fear, others with resentment.',
  },
  reveal: {
    level: 1,
    systems: ['Faith', 'Memory'],
    risks: 'Residents remember the revelation. Skeptics and devotees may interpret it differently.',
  },
}

/** Powers from the catalog carry their own rank and describe their domain. */
function policyOf(op: Op): Policy {
  if (op.kind !== 'power') return registry[op.kind]
  const power = lookup(op.phrase)!
  return { level: power.level, ...about[domainOf(power)] }
}
/** Rebuild the live target from ids, since a preview runs on a detached copy. */
function resolve(w: World, aim: Aim): Context {
  const village = w.villages.find((v) => v.id === aim.village)
  if (!village) throw new Error('Unknown settlement.')
  return {
    w,
    point: aim.point,
    village,
    person: w.people.find((p) => p.id === aim.person),
    building: w.buildings.find((b) => b.id === aim.building),
  }
}
/** Split "power in place" at whichever separator leaves a known power before it. */
function splitTarget(s: string) {
  for (const m of s.matchAll(/ (?:for|to|in|at|on|near) (?:tile )?/gi))
    if (lookup(s.slice(0, m.index))) return [s.slice(0, m.index), s.slice(m.index + m[0].length)]
}
export function contextOf(w: World, target: Selection): Context {
  const person = w.people.find((p) => p.id === target.person)
  const building = w.buildings.find((b) => b.id === target.building)
  const chosen = w.villages.find(
    (v) => v.id === (target.village ?? person?.village ?? building?.village)
  )
  const at = person ?? building ?? target.point ?? chosen ?? w.villages[0]
  const point = { x: Math.round(at.x), z: Math.round(at.z) }
  if (w.config.planet) point.x = wrap(point.x, w.config.size)
  return { w, point, village: chosen ?? nearestVillage(w, point), person, building }
}
/** Why a catalog power cannot be used right now, or nothing when it can. */
export const obstacle = (w: World, power: Power, target: Selection) =>
  validate(power, contextOf(w, target), progression(w).level)

export type Plan = {
  title: string
  description: string
  risks: string
  systems: string[]
  error?: string
  op?: Op
  day?: number
  rng?: number
  nextId?: number
  revision?: number
}

function reject(error: string): Plan {
  return { title: 'Command unavailable', description: error, error, risks: '', systems: [] }
}
const pointOf = (p: Point): Point => ({ x: Math.round(p.x), z: Math.round(p.z) })
const numberWords: Record<string, string> = {
  one: '1',
  two: '2',
  three: '3',
  four: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  nine: '9',
  ten: '10',
  twelve: '12',
  twenty: '20',
  fifty: '50',
  hundred: '100',
}
const units: Record<string, number> = { day: 1, week: 7, season: 30, year: YEAR }
const geneBounds: Record<keyof Genes, [number, number]> = {
  lifespan: [10, 500],
  strength: [0.2, 3],
  metabolism: [0.2, 3],
  fertility: [0, 3],
  resistance: [0.1, 3],
}
// A snapshot marker catches two previews opened on the same day, even for
// operations such as freezing time that consume no simulation randomness.
function revision(w: World) {
  return hash(
    JSON.stringify([
      w.config.seed,
      w.events.length,
      w.events[0],
      w.terrainVersion,
      w.structuresVersion,
      w.rules,
    ])
  )
}

const personWords =
  /\b(?:(?:this|the selected|selected) (?:individual|person|human|villager|resident|inhabitant|1)|him|her|them)\b/
const everyoneWords =
  /\b(?:everyone|everybody|humanity|all(?: (?:humans|people|individuals|villagers|residents|inhabitants))?|every (?:human|individual|person|villager|resident|inhabitant))\b/

export function plan(w: World, input: string, target: Selection = {}): Plan {
  function issue(op: Op, title: string, description: string): Plan {
    const policy = policyOf(op)
    const rank = progression(w)
    if (rank.level < policy.level) return reject(`Power requires level ${policy.level}. ${rank.next}`)
    return {
      title,
      description,
      risks: policy.risks,
      systems: policy.systems,
      op,
      day: w.day,
      rng: w.rng,
      nextId: w.nextId,
      revision: revision(w),
    }
  }
  if (typeof input !== 'string' || !input.trim())
    return reject('Describe an intervention, for example “Make it rain”.')
  if (input.length > 240) return reject('A command can contain up to 240 characters.')
  let raw = input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^please /i, '')
  // Normalize explicit map references before resolving the selection. Only
  // location-based verbs can consume coordinates. Never redirect a world law.
  if (!/^(?:tell|teach|say to|speak to|whisper to|message) /i.test(raw))
    raw = raw.replace(/[.!?]+$/, '').trim()
  // Catalog powers accept a place or a name after their phrase.
  const aimed = lookup(raw) ? undefined : splitTarget(raw)
  if (aimed) {
    const name = aimed[1].toLowerCase()
    const spot = aimed[1].match(/^\(?(-?\d+)\s*,\s*(-?\d+)\)?$/)
    const towns = w.villages.filter((v) => v.name.toLowerCase() === name)
    const folk = w.people.filter((p) => p.name.toLowerCase() === name)
    if (towns.length + folk.length > 1)
      return reject('Several share that name. Select the one you mean on the map.')
    if (spot) {
      const p = { x: +spot[1], z: +spot[2] }
      if (p.x < 0 || p.x >= w.config.size || !tile(w, p)) return reject('Choose coordinates on the map.')
      target = { point: p }
      raw = aimed[0]
    } else if (towns.length || folk.length) {
      target = towns.length ? { village: towns[0].id } : { person: folk[0].id }
      raw = aimed[0]
    }
  }
  const location = raw.match(/ (?:at|near|on) (?:tile )?\(?(-?\d+)\s*,\s*(-?\d+)\)?$/i)
  if (
    location &&
    /^(?:spawn|create|add|summon|bring|place|make|build|grow|plant|raise|form|give|grant|supply|send|provide|conjure) /i.test(
      raw
    )
  ) {
    const p = { x: +location[1], z: +location[2] }
    if (p.x < 0 || p.x >= w.config.size || !tile(w, p))
      return reject(
        `Use map coordinates x 0–${w.config.size - 1}, z 0–${w.config.size / (w.config.planet ? 2 : 1) - 1}.`
      )
    target = { point: p }
    raw = raw.slice(0, location.index) + ' here'
  }
  const community = raw.match(/ (?:in|at|for|to) ([a-z][a-z0-9 ]*)$/i)
  if (
    community &&
    /^(?:freeze|unfreeze|stop|resume|pause|unpause|restart|thaw|restore|give|grant|supply|send|provide|conjure|build|create|add|spawn|plant|raise|grow) /i.test(
      raw
    )
  ) {
    const matches = w.villages.filter((v) => v.name.toLowerCase() === community[1].toLowerCase())
    if (matches.length > 1)
      return reject('Several towns share that name. Select a specific settlement and use “this city”.')
    if (matches.length) {
      target = { village: matches[0].id }
      const prefix = raw.slice(0, community.index)
      raw =
        prefix +
        (/^(?:freeze|unfreeze|stop|resume|pause|unpause|restart|thaw|restore)/i.test(prefix)
          ? ' in this city'
          : ' here')
    }
  }
  const named =
    /^(?:(?:tell|teach|say to|speak to|whisper to|message|bless|smite|punish|heal|cure|anoint|let|make|choose|appoint|select|name|give|grant|freeze|unfreeze|thaw|reveal myself to) |(?:freeze|resume|stop|unfreeze) time for )([a-z]+ [a-z]+)(?=[:, ]|$)/i.exec(
      raw
    )
  if (named) {
    const name = named[1].toLowerCase()
    const matches = w.people.filter((p) => p.name.toLowerCase() === name)
    if (matches.length > 1)
      return reject(
        'Several residents share that name. Select a specific resident and use “this person”.'
      )
    if (matches.length) {
      target = { person: matches[0].id }
      raw = raw.replace(named[1], 'this person')
    }
  }
  const power = lookup(raw)
  if (power) {
    const ctx = contextOf(w, target)
    const error = validate(power, ctx, progression(w).level)
    if (error) return reject(error)
    const { point, village, person, building } = ctx
    const subject = {
      land: `the land around (${point.x}, ${point.z})`,
      village: village.name,
      person: person?.name ?? '',
      building: building ? `the ${building.kind.toLowerCase()} in ${village.name}` : '',
      world: 'the whole world',
    }[power.scope]
    return issue(
      {
        kind: 'power',
        phrase: power.phrase,
        aim: { point, village: village.id, person: person?.id, building: building?.id },
      },
      power.phrase.replace(/ here$/, ''),
      `This will affect ${subject}.`
    )
  }
  let s = raw
    .toLowerCase()
    .replace(/[.!?]+$/, '')
    .trim()
    .replace(/\b(?:one|a) hundred\b/g, '100')
    .replace(/\b(?:one|a) thousand\b/g, '1000')
    .replace(/\b([1-9]),([0-9]{3})\b/g, '$1$2')
    .replace(
      /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|fifty|hundred)\b/g,
      (n) => numberWords[n]
    )
  const person = w.people.find((p) => p.id === target.person)
  const building = w.buildings.find((b) => b.id === target.building)
  const selectedVillage = w.villages.find(
    (v) => v.id === (target.village ?? person?.village ?? building?.village)
  )
  const aim = person ?? building ?? target.point ?? selectedVillage ?? w.villages[0]
  if (!aim || !tile(w, aim)) return reject('Select a location on the map first.')
  const point = pointOf(aim)
  if (w.config.planet) point.x = wrap(point.x, w.config.size)
  const place = `(${point.x}, ${point.z})`
  const village = selectedVillage ?? nearestVillage(w, point)
  const missing = 'Select a living person on the map first.'
  const direct = raw.match(
    /^(?:tell|teach|say to|speak to|whisper to|message) (?:this |the selected |selected )?(?:person|individual|human|villager|resident|inhabitant|him|her|them)(?:\s*[:,]\s*|\s+)(.+)$/i
  )
  if (direct) {
    if (!person) return reject(missing)
    if (person.frozen || village.frozen)
      return reject('Resume time for this person before speaking to them.')
    const message = direct[1].trim()
    if (message.length > 140 || /[<>]/.test(message))
      return reject('Use up to 140 plain-text characters, without angle brackets.')
    return issue(
      { kind: 'speech', person: person.id, message },
      `Speak to ${person.name}`,
      `Send a private teaching. “${message}”`
    )
  }

  if (s.includes('@')) return reject('Use a full name or select a resident and refer to “this person”.')
  let days = 0
  const duration = s.match(/ for (?:the next )?(\d+|a|an) (day|week|season|year)s?$/)
  if (duration) {
    days = (Number.isNaN(+duration[1]) ? 1 : +duration[1]) * units[duration[2]]
    if (days < 1 || days > 120000) return reject('Choose a duration of 1 day to 1,000 years.')
    s = s.slice(0, duration.index)
  }
  function climate(
    key: Rule['key'],
    value: number,
    label: string,
    unit: string,
    low: number,
    high: number
  ) {
    if (!Number.isFinite(value) || value < low || value > high)
      return reject(`Choose a value from ${low} to ${high}${unit}.`)
    const active = w.rules.find((r) => r.key === key)
    const time = days
      ? ` for ${days} day${days === 1 ? '' : 's'}, then restore ${active?.before ?? w[key]}${unit}`
      : ' until changed'
    let description = `World baseline • ${w[key]}${unit} → ${value}${unit}${time}. ${active ? 'Replaces the active override.' : ''}`
    if (key === 'rain' && value > 0)
      description += ' Rain starts now. The multiplier changes the chance of rain on later days.'
    return issue({ kind: key, value, days }, label, description.trim())
  }
  function rain(value: number) {
    return climate(
      'rain',
      value,
      !value ? 'Stop rainfall' : value === 1 ? 'Restore rainfall' : 'Change rainfall',
      '×',
      0,
      2
    )
  }
  if (
    /^(?:(?:stop|end|disable|remove|ban|turn off) (?:all |the )?(?:rain|rainfall|raining|precipitation)|no (?:rain|rainfall)|(?:create|start|cause|bring|impose|trigger) (?:a )?drought|make it stop raining)$/.test(
      s
    )
  )
    return rain(0)
  if (
    /^(?:(?:restore|resume|restart|enable|return|reset) (?:the )?(?:rain|rainfall|precipitation)|end (?:the )?drought)$/.test(
      s
    )
  )
    return rain(1)
  if (
    /^(?:rain|make it rain|let it rain|(?:increase|bring|summon|start|cause) (?:the )?(?:rain|rainfall|a storm))$/.test(
      s
    )
  )
    return rain(2)
  const weather = s.match(
    /^(double|halve|triple|reset|restore|raise|lower|increase|decrease|reduce|change|set|make) (?:the )?(?:global |atmospheric |world )?(oxygen|o2|temperature|rain|rainfall)(?: levels?)?(?: (?:to |by )?(-?\d+(?:\.\d+)?)\s*(%|×|x|°c|c|degrees?(?: celsius)?)?)?$/
  )
  if (weather) {
    const [, verb, what, n, u] = weather
    const key: Rule['key'] = what.startsWith('rain')
      ? 'rain'
      : what === 'temperature'
        ? 'temperature'
        : 'oxygen'
    if (
      (u === '%' && key === 'temperature') ||
      ((u === 'x' || u === '×') && key !== 'rain') ||
      (u && !['%', 'x', '×'].includes(u) && key !== 'temperature')
    )
      return reject('Use °C for temperature, % for oxygen and × or % for rainfall.')
    const base = w[key]
    const defaultValue = { rain: 1, temperature: w.config.temperature, oxygen: w.config.oxygen ?? 21 }[
      key
    ]
    const fixed: Record<string, number> = {
      double: base * 2,
      halve: base / 2,
      triple: base * 3,
      restore: defaultValue,
      reset: defaultValue,
    }
    if (verb in fixed !== (n === undefined))
      return reject('Try “Set temperature to 25°C”, “Set oxygen to 30%” or “Set rainfall to 1.5×”.')
    if (+n < 0 && /^(raise|lower|increase|decrease|reduce)$/.test(verb) && !s.includes(' to '))
      return reject('Use a positive amount for a relative change.')
    const amount = +n / (key === 'rain' && u === '%' ? 100 : 1)
    const delta =
      s.includes(' by ') ||
      (!s.includes(' to ') && /^(raise|lower|increase|decrease|reduce)$/.test(verb))
    const value = +(
      fixed[verb] ??
      (delta ? base + (/^(lower|decrease|reduce)$/.test(verb) ? -amount : amount) : amount)
    ).toFixed(3)
    if (key === 'rain') return rain(value)
    return key === 'temperature'
      ? climate(key, value, 'Change temperature', '°C', -100, 100)
      : climate(key, value, 'Change atmospheric oxygen', '%', 1, 100)
  }
  if (duration)
    return reject(
      'Timed changes currently support rain, temperature and oxygen. Remove the duration for other powers.'
    )

  const life = s.match(
    /^(?:spawn|create|add|summon|bring|place|make) (?:(\d+|a|an) )?(?:new )?(?:humans?|people|persons?|individuals?|villagers?|inhabitants?|residents?|population)(?: here| at this location)?$/
  )
  if (life) {
    const count = life[1] && !/^an?$/.test(life[1]) ? +life[1] : 1
    if (count < 1 || count + w.people.length > POPULATION_LIMIT)
      return reject(
        `Spawn 1 or more people without exceeding the limit of 2,000. There are ${w.people.length} alive.`
      )
    const site = landing(w, point, !!w.nature?.amphibious)
    if (!site) return reject('Create land before placing inhabitants.')
    const owner = settlement(w, site)
    const where =
      site.x === point.x && site.z === point.z
        ? place
        : `the nearest shore at (${site.x}, ${site.z}), ${Math.ceil(worldDistance(w, point, site))} tiles from ${place}`
    const action =
      owner.id === w.nextId ? `found ${owner.name} with independent stores` : `join ${owner.name}`
    const ground = tile(w, site)!
    const context = w.config.planet
      ? ` The landing tile is ${Math.round(localTemperature(w, ground.h, ground.z))}°C with ${Math.floor(ground.food)} forage rations.`
      : ''
    return issue(
      { kind: 'spawn', point: site, count },
      `Create ${count} human${count === 1 ? '' : 's'}`,
      `New residents will appear near ${where} and ${action}.${context}`
    )
  }
  const gift = s.match(
    /^(?:give|grant|create|add|supply|send|provide|conjure|spawn) (?:us |them |this (?:city|village) )?(\d+) (?:units? of )?(food|wood|stone)(?: here| to this (?:city|village))?$/
  )
  if (gift) {
    const stock = gift[2] as Stock
    const count = +gift[1]
    if (count < 1 || count > 100000) return reject('Give between 1 and 100,000 units.')
    return issue(
      { kind: 'provision', stock, count, village: village.id },
      `Grant ${count} ${stock}`,
      `${village.name} receives a one-time gift. Stores rise to ${Math.round(village[stock] + count)}.`
    )
  }
  const landscape = s.match(
    /^(?:build|make|create|spawn|place|grow|plant|raise|summon|form|add) (?:a |an |some |new )?(mountain|hill|forest|trees|woodland|house|farm|windmill|temple|market|workshop|well|tower)(?: here| at this location)?$/
  )
  if (landscape) {
    const noun = landscape[1]
    if (/^(forest|trees|woodland|mountain|hill)$/.test(noun)) {
      const kind = noun === 'mountain' || noun === 'hill' ? 'mountain' : 'forest'
      const count = affected(w, point, kind).length
      if (!count) return reject('Select an open site away from structures, roads and rivers.')
      return issue(
        { kind, point },
        kind === 'mountain' ? 'Raise a mountain' : 'Grow a forest',
        `${kind === 'mountain' ? 'Lift' : 'Plant'} ${count} tiles near ${place}. Roads, buildings and rivers stay intact.`
      )
    }
    const kind = (noun[0].toUpperCase() + noun.slice(1)) as Building['kind']
    const site = architectSite(w, kind, point)
    if (!site) return reject('No suitable building site here. Select open land and try again.')
    const action =
      site.owner.id === w.nextId
        ? `found ${site.owner.name}, an uninhabited outpost with independent stores`
        : `add it to ${site.owner.name}`
    return issue(
      { kind: 'architect', point, building: kind },
      `Build a ${noun}`,
      `Complete a ${noun} at (${site.lot.x}, ${site.lot.z}) without local labor and ${action}.`
    )
  }

  const time = s.match(
    /^(freeze|stop|pause|unfreeze|resume|unpause|restart|thaw|restore)(?: time)?(?: in| for| at)? (?:this |the selected |selected |the )?(village|city|settlement|town|person|human|individual|inhabitant|villager|resident|him|her|them)$/
  )
  if (time) {
    const on = ['freeze', 'stop', 'pause'].includes(time[1])
    const title = on ? 'Freeze time' : 'Resume time'
    if (/^(city|village|town|settlement)$/.test(time[2])) {
      return issue(
        { kind: 'stasis', on, village: village.id },
        title,
        `The settlement and residents of ${village.name} will ${on ? 'stand still' : 'resume their lives, except those frozen individually'}.`
      )
    }
    if (!person) return reject(missing)
    if (!on && village.frozen) return reject('Resume time in this city first.')
    return issue(
      { kind: 'freeze', on, person: person.id },
      title,
      `${person.name} will ${on ? 'stop aging and acting' : 'resume daily life'}.`
    )
  }
  const law = s.match(
    /^(eliminate|eradicate|end|remove|abolish|disable|banish|prevent|stop|enable|introduce|bring back|return|reinstate|allow|establish|create|restore|start) (?:all |the |a |an )?(diseases?|illness|afterlife|souls|need for sleep|need to sleep|sleep|immortality|death)(?: worldwide| forever| for everyone| for all humans)?$/
  )
  if (law) {
    const on = !/^(eliminate|eradicate|end|remove|abolish|disable|banish|prevent|stop)$/.test(law[1])
    if (law[2] === 'afterlife' || law[2] === 'souls')
      return issue(
        { kind: 'afterlife', on },
        on ? 'Establish an afterlife' : 'End the afterlife',
        on
          ? 'Save people as souls at the moment of death.'
          : 'Only names and family records will remain after future deaths.'
      )
    if (/^disease|illness/.test(law[2]))
      return issue(
        { kind: 'disease', on },
        on ? 'Restore disease' : 'Eliminate disease',
        on ? 'Everyone becomes susceptible to illness again.' : 'Prevent new cases of illness worldwide.'
      )
    if (law[2] === 'immortality' || law[2] === 'death') {
      const immortal = law[2] === 'death' ? !on : on
      return issue(
        { kind: 'immortal', on: immortal },
        immortal ? 'Grant immortality' : 'Restore mortality',
        immortal
          ? 'Everyone alive and all future generations will survive death.'
          : 'Remove immortality from every person, including individual grants.'
      )
    }
    return issue(
      { kind: 'noSleep', on: !on },
      on ? 'Restore sleep' : 'Remove the need for sleep',
      on
        ? 'All people must rest again, including those individually exempted.'
        : 'Current and future inhabitants will no longer need sleep.'
    )
  }

  const single = personWords.test(s)
  const global = everyoneWords.test(s)
  if (single && global) return reject('Choose either one resident or the entire population.')
  if (single && !person) return reject(missing)
  const who = single ? person : undefined
  const subject = who?.name ?? 'Everyone'
  s = s.replace(personWords, '@').replace(everyoneWords, '@')
  if (
    /^(?:(?:make|choose|appoint|anoint|select|designate|name) @ (?:as )?(?:a |my |the )?(?:prophet|messenger)|(?:choose|appoint|anoint|select|designate|name) (?:a |my |the )?(?:prophet|messenger))$/.test(
      s
    )
  ) {
    if (!person || global) return reject(missing)
    return issue(
      { kind: 'prophet', person: person.id },
      'Anoint a prophet',
      `${person.name} receives a divine calling to share with ${village.name}.`
    )
  }
  const biological = s.match(
    /^(?:(?:make|let) @ (immortal|mortal|live forever|sleepless|never sleep|need no sleep|need sleep)|(?:grant|give) @ (immortality|eternal life)|(?:remove|restore) (?:the )?(?:need for sleep|need to sleep|sleep|immortality) (?:for|from|of|to) @)$/
  )
  if (biological) {
    const sleep = s.includes('sleep')
    const on = sleep
      ? !s.includes('need sleep') && !s.startsWith('restore')
      : !s.endsWith(' mortal') && !s.startsWith('remove')
    const kind = sleep ? 'noSleep' : 'immortal'
    if (who && w[kind] && !on)
      return reject('Change the universal law first. Individual exemptions can only grant a power.')
    const state = sleep ? (on ? 'no longer need sleep' : 'need rest') : on ? 'be immortal' : 'be mortal'
    return issue(
      { kind, on, person: who?.id },
      sleep
        ? on
          ? 'Remove the need for sleep'
          : 'Restore sleep'
        : on
          ? 'Grant immortality'
          : 'Restore mortality',
      `${subject} will ${state}.${who ? '' : ' This includes future generations.'}`
    )
  }
  const geneMatch = s.match(
    /^(?:set|change|make) (?:the )?(?:@(?:'s|’s)? )?(?:human |genetic |disease )?(lifespan|life span|fertility|metabolism|strength|resistance)(?: of @)? (?:to )?(\d+(?:\.\d+)?)\s*(years?|x|×|%)?(?: for @)?$/
  )
  if (geneMatch) {
    const gene = geneMatch[1].replace(' ', '') as keyof Genes
    const lifespan = gene === 'lifespan'
    if (geneMatch[3] && /^year/.test(geneMatch[3]) !== lifespan)
      return reject('Use years for lifespan and multipliers or percentages for other traits.')
    const value = +geneMatch[2] / (geneMatch[3] === '%' ? 100 : 1)
    const [min, max] = geneBounds[gene]
    const unit = lifespan ? ' years' : '×'
    if (value < min || value > max) return reject(`Set ${gene} between ${min} and ${max}${unit}.`)
    if (!w.people.length) return reject('Create living inhabitants first.')
    return issue(
      { kind: 'genetics', gene, value, person: who?.id },
      `Alter ${gene}`,
      `Set inherited ${gene} to ${value}${unit} for ${who?.name ?? 'all living inhabitants'}.`
    )
  }
  const contact = s.match(
    /^(bless|heal|cure|punish|smite|reveal myself|reveal yourself|manifest)(?: to)?(?: @)?$/
  )
  if (contact) {
    if (!w.people.length) return reject('Create living inhabitants first.')
    const kind = /^reveal|manifest/.test(s)
      ? 'reveal'
      : /^(punish|smite)/.test(s)
        ? 'smite'
        : s.startsWith('bless')
          ? 'bless'
          : 'heal'
    const [title, effect] = {
      bless: ['Bestow a blessing', 'receives full health, energy and a full stomach'],
      heal: ['Heal the living', 'recovers full health'],
      smite: ['Divine punishment', 'loses up to 40 health points without dying outright'],
      reveal: ['Reveal the divine', 'witnesses a revelation and reconsiders the divine'],
    }[kind]
    if (kind === 'reveal' && who && (who.frozen || village.frozen))
      return reject('Resume time for this person before a revelation.')
    return issue({ kind, person: who?.id }, title, `${subject} ${effect}.`)
  }
  if (/species|underwater|gills/.test(s))
    return reject(
      'Choose Species to design a new population. Underwater survival and custom organs are unavailable.'
    )
  if (/money|forget|memor/.test(s))
    return reject(
      'Erasing memories or currencies is not supported. Send a teaching to a selected person instead.'
    )
  if (/revive|resurrect|restore.*civilization/.test(s))
    return reject('Resurrection is not supported. Restore a saved timeline or spawn new inhabitants.')
  return reject(
    'Unsupported command. Try a single action such as “Give 100 food” or “Stop rainfall for one year”.'
  )
}

function affected(w: World, p: Point, kind: 'forest' | 'mountain') {
  const roads = new Set(w.villages.flatMap((v) => v.roads.map((q) => q.x + w.config.size * q.z)))
  const sites = []
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) {
      if (dx * dx + dz * dz > 3.5 ** 2) continue
      const t = tile(w, { x: p.x + dx, z: p.z + dz })
      if (
        t &&
        !t.river &&
        (kind === 'mountain' ? t.h < 25 : t.h > 1 && t.h < 10 && t.trees < 3) &&
        !roads.has(t.x + w.config.size * t.z) &&
        !w.buildings.some((b) => gridDistance(w, t, b) < 1.6)
      )
        sites.push(t)
    }
  return sites
}

const grievous =
  /meteor|wildfire|flood|salt|blight|parch|destroy|confiscate|ruins|war$|burn the|erase|confuse|dictator|seal/i
/** Attitudes follow individual traits, not a universal morality score. */
function witness(w: World, p: Person, op: Op, event: string) {
  const skept = p.trait === 'Skeptical',
    devout = p.trait === 'Devout'
  const harmful =
    (op.kind === 'power' && grievous.test(op.phrase)) ||
    op.kind === 'smite' ||
    (op.kind === 'rain' && op.value === 0)
  const aid = ['heal', 'provision', 'bless', 'prophet'].includes(op.kind)
  const receptive = clamp(0.5 + p.faith / 300 + (devout ? 0.25 : skept ? -0.32 : 0), 0.05, 0.95)
  // An independent sample avoids perturbing the weather simply by speaking.
  const accepts = hash(`${w.rng}:${p.id}:${event}`) / 4294967296 < receptive
  const change = harmful ? (devout && accepts ? 4 : -14) : aid ? (accepts ? 15 : 3) : accepts ? 8 : -4
  p.faith = clamp(p.faith + change, -100, 100)
  const memory =
    op.kind === 'speech'
      ? `I heard “${op.message}” and ${accepts ? 'took it to heart' : 'questioned it'}.`
      : `${event}. ${change < 0 ? 'My doubts grew.' : harmful ? 'I feared the divine.' : 'My faith grew.'}`
  p.memories.unshift(`Year ${Math.floor(w.day / YEAR) + 1} · ${memory}`)
  if (p.memories.length > 12) p.memories.length = 12
  p.thought = memory
}

/** Commit a previously validated operation on the exact tick used to preview it. */
export function enact(w: World, plan: Plan): void {
  const op = plan.op
  if (!op || plan.error) throw new Error(plan.error ?? 'Incomplete plan')
  if (
    plan.day !== w.day ||
    plan.rng !== w.rng ||
    plan.nextId !== w.nextId ||
    plan.revision !== revision(w) ||
    progression(w).level < policyOf(op).level
  )
    throw new Error('World changed since preview. Preview the command again.')
  if (op.kind === 'power') {
    const power = lookup(op.phrase)!
    const ctx = resolve(w, op.aim)
    const error = validate(power, ctx, progression(w).level)
    if (error) throw new Error(error)
    power.apply(ctx)
    const { person, village, point } = ctx
    // Personal powers write their own memories. Others are seen by those they touch.
    if (power.scope !== 'person')
      for (const p of w.people) {
        if (p.frozen || w.villages.find((v) => v.id === p.village)?.frozen) continue
        if (
          power.scope === 'land'
            ? worldDistance(w, point, p) > 10
            : power.scope !== 'world' && p.village !== village.id
        )
          continue
        witness(w, p, op, plan.title)
      }
    const place = power.scope === 'person' ? person!.name : power.scope === 'village' ? village.name : ''
    log(
      w,
      'divine',
      plan.title + (place && ' · ' + place),
      power.scope === 'world' ? undefined : (person ?? point),
      power.scope === 'person' ? person!.id : undefined
    )
    return
  }
  const id = 'person' in op ? op.person : undefined
  const person = id === undefined ? undefined : w.people.find((p) => p.id === id)
  if (id !== undefined && !person) throw new Error('The selected person has died.')
  const village = 'village' in op ? w.villages.find((v) => v.id === op.village) : undefined
  if ('village' in op && !village) throw new Error('Unknown settlement.')
  let point = 'point' in op ? op.point : (person ?? village)
  const recipients = person
    ? [person]
    : village
      ? w.people.filter((p) => p.village === village.id)
      : w.people
  switch (op.kind) {
    case 'rain':
    case 'temperature':
    case 'oxygen': {
      const before = w.rules.find((r) => r.key === op.kind)?.before ?? w[op.kind]
      w.rules = w.rules.filter((r) => r.key !== op.kind)
      w[op.kind] = op.value
      if (op.kind === 'rain') w.raining = op.value > 0
      if (op.days) w.rules.push({ key: op.kind, before, end: w.day + op.days })
      break
    }
    case 'forest':
    case 'mountain':
      for (const t of affected(w, op.point, op.kind)) {
        if (op.kind === 'forest') t.trees = 3
        else {
          t.h = Math.min(25, Math.max(0, t.h) + Math.ceil(9 - 2.35 * gridDistance(w, t, op.point)))
          t.food = t.trees = 0
          t.fertility = 0.16
          t.moisture = 0.3
        }
      }
      ++w.terrainVersion
      break
    case 'spawn':
      spawn(w, op.count, op.point)
      break
    case 'architect': {
      const site = construct(w, op.building, op.point)
      if (!site) throw new Error('This building site is no longer available.')
      point = site
      break
    }
    case 'provision':
      village![op.stock] += op.count
      break
    case 'stasis':
      village!.frozen = op.on
      break
    case 'freeze':
      person!.frozen = op.on
      break
    case 'prophet':
      person!.prophet = true
      break
    case 'afterlife':
    case 'disease':
      w[op.kind] = op.on
      break
    case 'immortal':
    case 'noSleep':
      if (person) person[op.kind] = op.on
      else {
        w[op.kind] = op.on
        if (!op.on) for (const p of recipients) delete p[op.kind]
      }
      break
    case 'genetics':
      for (const p of recipients) p.genes[op.gene] = op.value
      break
    case 'heal':
    case 'bless':
    case 'smite':
      for (const p of recipients) {
        p.health = op.kind === 'smite' ? Math.max(Math.min(1, p.health), p.health - 40) : 100
        if (op.kind === 'bless') {
          p.hunger = 0
          p.energy = 100
        }
      }
      break
    case 'speech':
    case 'reveal':
      break
  }
  const event = person && op.kind !== 'speech' ? `${plan.title} • ${person.name}` : plan.title
  for (const p of recipients) {
    if (p.frozen || w.villages.find((v) => v.id === p.village)?.frozen) continue
    if ('point' in op && worldDistance(w, point ?? op.point, p) > 10) continue
    witness(w, p, op, event)
  }
  const detail =
    op.kind === 'rain' || op.kind === 'oxygen' || op.kind === 'temperature'
      ? ` · ${op.value}${op.kind === 'rain' ? '×' : op.kind === 'temperature' ? '°C' : '%'}${op.days ? ' for ' + op.days + ' days' : ''}`
      : op.kind === 'genetics'
        ? ` · ${op.value}`
        : village
          ? ` · ${village.name}`
          : ''
  log(w, 'divine', event + detail, point, person?.id)
}

/** Same initial state and random stream. Both paths execute real ticks and may diverge. */
export function forecast(w: World, p: Plan): { days: number; baseline: World; changed: World } {
  const changed = copyWorld(w)
  enact(changed, p)
  const baseline = copyWorld(w)
  const days = changed.people.length > 600 ? 7 : 30
  advance(baseline, days)
  advance(changed, days)
  return { days, baseline, changed }
}
