import { copyWorld } from './model'
import { YEAR, clamp, hash, log, tile, worldDistance, wrap } from './model'
import type { Building, Genes, Person, Point, Rule, Selection, Village, World } from './model'
import { announce, pave, paving, relocate, relocation, survey } from './architect'
import { architectSite, construct, gridDistance, nearestVillage, settlement } from './civ'
import { POPULATION_LIMIT, landing, spawn } from './people'
import {
  decrees,
  difference,
  lift,
  members,
  readDuration,
  readPlace,
  readSpecies,
  schedule,
  standing,
  within,
  zone,
  type Area,
  type Audience,
} from './decree'
import { read, sense, teach } from './doctrine'
import type { Context, Power } from './edict'
import { embodied, incarnate, incarnation, speak } from './presence'
import { readCalamity, type Recipe } from './calamity'
import {
  closest,
  foretell,
  hindrance,
  ongoing,
  raging,
  soothe,
  suitable,
  unleash,
  whim,
} from './disasters'
import { locate, rephrase, resemble } from './phrasing'
import { about, domainOf, lookup, validate } from './powers'
import { founders } from './species'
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
/** Commands that need a planet, where regions, faiths and embodiment exist. */
export const worldly = [
  'Double rainfall in the deserts for 5 years',
  'Set temperature in the tropics to 40°C',
  'Proclaim: Share what you have with the poor',
  'Walk among them',
  'Let humanity fly for 10 years',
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
/** Any act may be limited to an audience or a number of days. Climate can be limited to a region. */
type Limits = { days?: number; group?: Audience }
type Op = Limits & Act
type Act =
  | { kind: 'rain' | 'temperature' | 'oxygen'; value: number; days: number; area?: Area }
  | { kind: 'spawn'; point: Point; count: number; species?: number }
  | { kind: 'forest' | 'mountain'; point: Point }
  | { kind: 'architect'; point: Point; building: Building['kind'] }
  | { kind: 'provision'; village: number; stock: Stock; count: number }
  | { kind: 'freeze'; person: number; on: boolean }
  | { kind: 'stasis'; village: number; on: boolean }
  | { kind: 'disease' | 'afterlife'; on: boolean }
  | { kind: 'immortal' | 'noSleep'; person?: number; on: boolean }
  | { kind: 'genetics'; person?: number; gene: keyof Genes; value: number }
  | { kind: 'prophet'; person: number }
  | { kind: 'speech'; person?: number; message: string }
  | { kind: 'utter'; message: string }
  | { kind: 'incarnate'; point: Point; name?: string }
  | { kind: 'move'; building: number; point: Point }
  | { kind: 'road'; from: number; to: number }
  | { kind: 'lift'; decree: number }
  | { kind: 'disaster'; point: Point; recipe: Recipe }
  | { kind: 'calm'; hazard: number }
  | { kind: 'power'; phrase: string; aim: Aim; towns?: number[] }
  | { kind: 'bless' | 'heal' | 'smite' | 'reveal'; person?: number }

type Policy = { level: number; systems: string[]; risks: string }
// The compiler only emits the operations below. There is no evaluation of player text.
const registry: Record<Exclude<Act['kind'], 'power'>, Policy> = {
  calm: {
    level: 1,
    systems: ['Weather', 'Land'],
    risks: 'What it has already done remains.',
  },
  disaster: {
    level: 1,
    systems: ['Land', 'Weather', 'Bodies', 'Buildings'],
    risks: 'It harms whoever is in its way. Survivors run, shelter, mourn and rebuild as they see fit.',
  },
  utter: {
    level: 1,
    systems: ['Conversation', 'Belief', 'Trust'],
    risks: 'Only people within earshot hear a mortal voice. Friends listen more closely than strangers.',
  },
  incarnate: {
    level: 2,
    systems: ['Body', 'Relationships', 'Recognition'],
    risks: 'This body tires, hungers, ages and can die. Nobody will know who you are.',
  },
  move: {
    level: 2,
    systems: ['Buildings', 'Land', 'Housing'],
    risks: 'The new site is cleared and leveled. The old one is left bare.',
  },
  road: {
    level: 2,
    systems: ['Roads', 'Trade', 'Travel'],
    risks: 'A road brings trade, travelers and ideas in both directions.',
  },
  lift: {
    level: 1,
    systems: ['Decrees'],
    risks: 'Only what the decree changed is restored. Choices people made since then stand.',
  },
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
  /** The exact command a loose wording was taken to mean. */
  heard?: string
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

export const unknown =
  'I do not know how to do that yet. Try other words, or pick something close below.'
const vague = /^Select a living person|^Erasing memories|^Choose Species/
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

/** Everything a command can say about where, for whom and for how long. */
type Scope = { days: number; area?: Area; species?: number }
const climatic = /\b(?:rain|rainfall|raining|precipitation|drought|storm|temperature|oxygen|o2)\b/i
const spoken = /^(?:tell|teach|say|speak|whisper|message|proclaim|preach|declare|announce)\b/i
const audible = ['bless', 'heal', 'smite', 'reveal', 'genetics', 'immortal', 'noSleep', 'speech']
const lasting = ['power', 'freeze', 'stasis', 'disease', 'afterlife', 'immortal', 'noSleep', 'prophet']

/** Understand a command as written, or find the nearest exact command that says the same. */
/** “Stop the storm”: end the one that is meant, if it is under way. */
function calming(w: World, input: string, target: Selection): Plan | undefined {
  const said = input
    .trim()
    .match(
      /^(?:please )?(?:stop|end|calm|cancel|remove|undo|put out|extinguish) (.+?)(?: at \(?(\d+)\s*,\s*(\d+)\)?)?[.!?]*$/i
    )
  if (!said || !ongoing(w).length) return
  const at = said[2] ? { x: +said[2], z: +said[3] } : contextOf(w, target).point
  const h = raging(w, said[1], at)
  if (!h) return
  const policy = registry.calm
  return {
    title: 'Calm ' + h.name,
    description: `It ends now, ${h.end - w.day} day${h.end - w.day === 1 ? '' : 's'} early.`,
    risks: policy.risks,
    systems: policy.systems,
    op: { kind: 'calm', hazard: h.id },
    day: w.day,
    rng: w.rng,
    nextId: w.nextId,
    revision: revision(w),
  }
}
/** Places named by what they are: the nearest sea, wood or height. */
const grounds: [RegExp, (t: World['tiles'][number]) => boolean][] = [
  [
    / (?:in|into|at|on|under|out at|off) (?:the )?(?:sea|ocean|open sea|open ocean|deep)$/i,
    (t) => t.h < -2,
  ],
  [/ (?:in|on|over) (?:the )?(?:woods?|forest|jungle|trees)$/i, (t) => t.trees > 1],
  [/ (?:in|on|over) (?:the )?(?:mountains?|hills?|peaks?)$/i, (t) => t.h >= 7],
]

/** “A giant tornado of fire on Vesper for 3 days”: any disaster at all, wherever it is wanted. */
function catastrophe(w: World, input: string, target: Selection): Plan | undefined {
  if (!w.config.planet) return
  if (
    /^(?:end|destroy|kill|ruin|doom) (?:the |this )?(?:whole |entire )?(?:world|planet|earth)[.!]*$/i.test(
      input.trim()
    )
  )
    input = 'apocalypse'
  // Asking for less of something is never a wish for more of it.
  if (
    /^(?:please )?(?:prevent|stop|avoid|no|don'?t|do not|never|end|protect|save|undo|remove|calm|cancel|without|survive|less|fewer|reduce|put out|extinguish)\b/i.test(
      input.trim()
    )
  )
    return calming(w, input, target)
  // A command that names a power outright keeps to it, even when it cannot be done there.
  const older = /^(?:Flood the lowlands|Start a wildfire)/
  const said = input.trim().replace(/[.!?]+$/, '')
  const power = lookup(said) ?? lookup(splitTarget(said)?.[0] ?? '')
  if (power && !older.test(power.phrase)) return
  const timed = readDuration(input.replace(/[.!?]+$/, '').trim())
  const raw = (timed?.rest ?? input).trim()
  // Where it is wanted may follow: over a town, or at coordinates.
  let text = raw,
    at = target
  const spot = raw.match(/ (?:at|on|near|over) (?:tile )?\(?(\d+)\s*,\s*(\d+)\)?$/i)
  if (spot) {
    text = raw.slice(0, spot.index)
    at = { point: { x: +spot[1], z: +spot[2] } }
  } else
    for (const v of w.villages) {
      const m = raw.match(
        new RegExp(
          `^(.+?) (?:on|over|in|at|near|to|into|onto|across|around|toward|towards|above|upon|against|for) ${v.name}$`,
          'i'
        )
      )
      if (!m) continue
      text = m[1]
      at = { village: v.id }
      break
    }
  for (const [words, fits] of grounds) {
    if (spot || !words.test(text)) continue
    const from = contextOf(w, at).point
    const near = closest(w, from, 60, fits)
    if (!near) return reject('There is no such place near here.')
    text = text.replace(words, '')
    at = { point: { x: near.x, z: near.z } }
    break
  }
  if (
    /^(?:burn|set fire to|ignite|torch)(?: down)?(?: (?:this|that|the))? (?:town|city|village|place|land|area|forest|trees|woods|it|everything)(?: down)?$/i.test(
      text
    )
  )
    text = 'wildfire'
  const fate =
    /^(?:(?:send|spawn|make|create|cause|bring|surprise (?:me|them) with|start|unleash|trigger) )?(?:an?y? |some |the )?(?:random |surprise |natural |terrible |any )*(?:disaster|catastrophe|calamity)(?: here)?$/i.test(
      text
    )
  const recipe = fate ? whim(w) : readCalamity(text)
  if (!recipe) return
  if (timed) {
    if (!(timed.days >= 1 && timed.days <= 1200))
      return reject('A disaster can last from 1 day to 10 years.')
    recipe.days = timed.days
  }
  // Exact coordinates are kept to. Otherwise it goes to the nearest place where it can happen.
  const here = contextOf(w, at).point
  const point = spot ? here : suitable(w, recipe, here)
  const error = hindrance(w, recipe, point)
  if (error) return reject(error)
  const policy = registry.disaster
  return {
    title: recipe.label[0].toUpperCase() + recipe.label.slice(1),
    description: foretell(w, recipe, point),
    risks: policy.risks,
    systems: policy.systems,
    op: { kind: 'disaster', point, recipe },
    day: w.day,
    rng: w.rng,
    nextId: w.nextId,
    revision: revision(w),
  }
}

export function plan(w: World, input: string, target: Selection = {}): Plan {
  const strict = compile(w, input, target)
  // Older commands share a few names with disasters. Asked for by name, the disaster comes.
  const older =
    strict.op?.kind === 'power' && /^(?:Flood the lowlands|Start a wildfire)/.test(strict.op.phrase)
  const exact = older && lookup(input)?.phrase.toLowerCase() === input.trim().toLowerCase()
  if ((strict.error || (older && !exact)) && typeof input === 'string' && input.length <= 240) {
    const wrath = catastrophe(w, input, target)
    if (wrath) return wrath
  }
  if (!strict.error || typeof input !== 'string' || !input.trim() || input.length > 240) return strict
  const named = locate(w, input)
  if (named) ({ text: input, target } = named)
  let answer = strict
  const consider = (say: string) => {
    const p = compile(w, say, target)
    if (!p.error) return { ...p, heard: say }
    // A reason such as “Choose open sea” helps more than not being understood.
    if (
      p.error !== unknown &&
      (answer.error === unknown || (answer === strict && vague.test(strict.error!)))
    )
      answer = { ...p, heard: say }
  }
  for (const say of [...(named ? [input] : []), ...rephrase(w, input, target)]) {
    const p = consider(say)
    if (p) return p
  }
  const near = answer.error === unknown && resemble(input)
  const guess = near && consider(near)
  if (guess) return guess
  // Asking for a person only helps when the wish was about one.
  const personal = /\b(?:him|her|he|she|this|that)\b/i.test(input)
  return answer === strict && vague.test(strict.error) && !personal ? reject(unknown) : answer
}

/** Read the scope of a command, interpret what remains, then check that the two belong together. */
function compile(w: World, input: string, target: Selection = {}): Plan {
  if (typeof input !== 'string' || !input.trim() || input.length > 240)
    return interpret(w, input, target, { days: 0 })
  let raw = input
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/^please /i, '')
  const at = contextOf(w, target).point
  const voice = proclamation(w, raw, at)
  if (voice) return voice
  if (spoken.test(raw)) return interpret(w, raw, target, { days: 0 })
  raw = raw.replace(/[.!?]+$/, '').trim()
  const scope: Scope = { days: 0 }
  const whole = raw
  const timed = () => {
    const found = lookup(raw) ? undefined : readDuration(raw)
    if (!found) return
    scope.days = found.days
    raw = found.rest
  }
  timed()
  if (raw !== whole && !scope.days) return reject('Choose a duration of 1 day to 1,000 years.')
  const kind = lookup(raw) ? undefined : readSpecies(w, raw)
  // “Spawn 10 Avians” adds founders to a species that already exists.
  const more =
    kind &&
    kind.rest.match(
      /^(?:spawn|create|add|summon|bring|place|make) (?:(\d+|an?|more) )?(?:new |more )?everyone( here)?$/i
    )
  if (more && !scope.days) {
    const n = !more[1] || /more/i.test(more[1]) ? 10 : /^an?$/i.test(more[1]) ? 1 : +more[1]
    return interpret(w, `spawn ${n} people here`, target, { ...scope, species: kind.id })
  }
  let group: Audience | undefined
  if (kind && !/^(?:create|design|make|engineer|spawn) (?:a )?(?:new )?species/i.test(raw)) {
    raw = kind.rest
    group = { label: 'every living ' + kind.name, species: kind.id }
  }
  const place = lookup(raw) || !w.config.planet ? undefined : readPlace(w, raw, at)
  let towns: Village[] | undefined
  if (place) {
    const town = w.villages.find((v) => v.name.toLowerCase() === place.name.toLowerCase())
    const power = lookup(place.rest)
    if (power) {
      if (!town && power.scope === 'village') {
        towns = w.villages.filter((v) => within(w, place.area, v))
        raw = place.rest
      }
    } else if (climatic.test(place.rest)) {
      scope.area = place.area
      raw = place.rest
    } else if (group || everyoneWords.test(place.rest.toLowerCase())) {
      group = {
        ...group,
        label:
          (group?.label ?? 'everyone') +
          (town
            ? ' in ' + town.name
            : place.area.kind === 'near'
              ? ' ' + place.area.label
              : ' in ' + place.area.label),
        ...(town ? { village: town.id } : { area: place.area }),
      }
      raw = place.rest
    }
    timed()
    // “Set the temperature in the tropics to 40” states its value after the place.
  } else if (climatic.test(raw)) {
    const inner = raw.match(/^(.+?)( (?:in|across|over|near|around|within) .+?)( (?:to|by) -?\d.*)$/i)
    const found = inner && readPlace(w, inner[2], at)
    if (found && !found.rest) {
      scope.area = found.area
      raw = inner[1] + inner[3]
    }
  }
  if (towns) return regional(w, raw, towns, place!.area, scope.days)
  const p = interpret(w, raw, target, scope)
  if (p.error || !p.op) return p
  if (group) {
    if (!audible.includes(p.op.kind) || ('person' in p.op && p.op.person !== undefined))
      return reject('That power cannot be limited to ' + group.label + '.')
    const people = members(w, group)
    if (!people.length) return reject('Nobody matches ' + group.label + '.')
    p.op.group = group
    p.description = p.description
      .replace(/^Everyone|all living inhabitants/, group.label[0].toUpperCase() + group.label.slice(1))
      .replace(' This includes future generations.', '')
    p.description += ` Reaches ${people.length} ${people.length === 1 ? 'person' : 'people'}.`
  }
  return limit(w, p, scope.days)
}

/** Give a plan an end, if what it changes can be put back. */
function limit(w: World, p: Plan, days: number): Plan {
  if (!days || !p.op || p.op.kind === 'rain' || p.op.kind === 'temperature' || p.op.kind === 'oxygen')
    return p
  if (days < 1 || days > 120000) return reject('Choose a duration of 1 day to 1,000 years.')
  const once = 'This act happens once, so it cannot end after a time. Remove the duration.'
  if (!lasting.includes(p.op.kind)) return reject(once)
  p.op.days = days
  // A rehearsal shows whether anything lasting changes. Only catalog powers can surprise us here.
  const copy = copyWorld(w)
  const count = copy.timers?.length ?? 0
  enact(copy, p)
  if ((copy.timers?.length ?? 0) === count) return reject(once)
  p.description += ` Ends after ${days} day${days === 1 ? '' : 's'} unless people change it first.`
  return p
}

/** One town power used on every town in a region. */
function regional(w: World, raw: string, towns: Village[], area: Area, days: number): Plan {
  const power = lookup(raw)!
  const able = towns.filter((v) => !obstacle(w, power, { village: v.id }))
  if (!able.length)
    return reject(
      towns.length
        ? (obstacle(w, power, { village: towns[0].id }) ?? 'No town there can use this power.')
        : 'There are no towns in ' + area.label + '.'
    )
  const p = interpret(w, raw, { village: able[0].id }, { days: 0 })
  if (p.error || p.op?.kind !== 'power') return p
  p.op.towns = able.map((v) => v.id)
  p.description = `This will affect ${able.length} of ${towns.length} towns: ${able.map((v) => v.name).join(', ')}.`
  return limit(w, p, days)
}

/** Words addressed to many people at once. */
function proclamation(w: World, raw: string, at: Point): Plan | undefined {
  const m =
    raw.match(
      /^(?:proclaim|preach|declare|announce)(?: (?:in|on|at|to|across|near|around|within) ([^:]+))?: ?(.+)$/i
    ) ??
    raw.match(
      /^(?:tell|teach|speak to|say to) ((?:everyone|everybody|humanity|all|every|the) ?[^:]*): ?(.+)$/i
    )
  if (!m) return
  const message = m[2].trim()
  const whom = (m[1] ?? '').trim()
  const kind = readSpecies(w, whom)
  const place = readPlace(w, ' in ' + whom, at) ?? readPlace(w, ' ' + whom, at)
  const town = place && w.villages.find((v) => v.name.toLowerCase() === place.name.toLowerCase())
  const known = /^(?:everyone|everybody|humanity|all|all people|the people)?$/i
  if (!kind && !place && !known.test(whom))
    return reject('Name a species, a town or a region to speak to.')
  const group: Audience = {
    label:
      (kind ? 'every living ' + kind.name : 'everyone') +
      (town
        ? ' in ' + town.name
        : place
          ? (place.area.kind === 'near' ? ' ' : ' in ') + place.area.label
          : ''),
    ...(kind ? { species: kind.id } : {}),
    ...(town ? { village: town.id } : place ? { area: place.area } : {}),
  }
  const people = members(w, group)
  if (!people.length) return reject('Nobody matches ' + group.label + '.')
  const p = interpret(w, 'Tell this person: ' + message, { person: people[0].id }, { days: 0 })
  if (p.error || p.op?.kind !== 'speech') return p
  delete p.op.person
  p.op.group = group
  p.title = 'Proclaim a teaching'
  p.description = `${people.length} ${people.length === 1 ? 'person hears' : 'people hear'} “${message}”. ${reading(message)}`
  return p
}
/** Tell the player how much a saying leaves open. */
function reading(message: string) {
  const { tenets, clarity } = read(message)
  return clarity < 0.2
    ? 'These words settle very little. Listeners will hear what they already hope for.'
    : `It speaks most clearly of ${sense(tenets, 2)}. ${clarity < 0.6 ? 'Much is left to interpretation.' : 'Its meaning is hard to mistake.'}`
}

/** The closest place, or the first town, where a power can be used after all. */
function elsewhere(w: World, power: Power, ctx: Context, leeway: number, anywhere: boolean) {
  const rank = progression(w).level
  if (rank < power.level || !w.config.planet) return
  if (power.scope === 'village' && anywhere) {
    const v = w.villages.find((v) => !validate(power, contextOf(w, { village: v.id }), rank))
    return v && contextOf(w, { village: v.id })
  }
  if (power.scope !== 'land' || !['Nature', 'Creation'].includes(domainOf(power))) return
  const { x, z } = ctx.point
  for (let r = 1; r <= leeway; r += r < 9 ? 1 : 3)
    for (let i = 0, n = Math.min(28, 8 * r); i < n; i++) {
      const a = (2 * Math.PI * i) / n
      const point = {
        x: wrap(Math.round(x + r * Math.cos(a)), w.config.size),
        z: Math.round(z + r * Math.sin(a)),
      }
      if (!tile(w, point)) continue
      const there = contextOf(w, { point })
      if (!validate(power, there, rank)) return there
    }
}

function interpret(w: World, input: string, target: Selection, scope: Scope): Plan {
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
  // Someone who points at nothing leaves the place to us. A tapped tile allows a little leeway.
  const anywhere = !Object.values(target).some((x) => x !== undefined)
  let leeway = target.point ? 9 : 48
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
      leeway = 0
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
    !/ (?:road|bridge) (?:from|between) /i.test(raw) &&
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
  const embody = raw.match(
    /^(?:walk among (?:them|us|humanity|the people)|become (?:mortal|human)|take (?:a )?(?:mortal|human) (?:form|body)|incarnate)(?: here)?(?: as (.+?))?(?: (?:at \(?(\d+), ?(\d+)\)?|in (.+)))?$/i
  )
  if (embody) {
    const town = w.villages.find((v) => v.name.toLowerCase() === embody[4]?.toLowerCase())
    if (embody[4] && !town) return reject(`No town is called ${embody[4]}.`)
    const at = town ?? (embody[2] ? { x: +embody[2], z: +embody[3] } : contextOf(w, target).point)
    if (!tile(w, at) || at.x >= w.config.size) return reject('Choose coordinates on the map.')
    const error = incarnation(w, at, embody[1])
    if (error) return reject(error)
    const site = landing(w, at)!
    return issue(
      { kind: 'incarnate', point: pointOf(site), name: embody[1] },
      'Walk among them',
      `You enter the world as ${embody[1] ?? 'a stranger'} near ${nearestVillage(w, site).name}, with an ordinary body, no family and no reputation.`
    )
  }
  const utter = raw.match(/^(?:say(?: aloud)?|speak(?: aloud)?)\s*[:,]\s*(.+)$/i)
  if (utter) {
    const body = embodied(w)
    if (!body) return reject('Walk among them first, or use “Proclaim:” to speak from beyond.')
    if (body.frozen || body.action === 'Sleeping') return reject(body.name + ' cannot speak right now.')
    if (utter[1].length > 140 || /[<>]/.test(utter[1]))
      return reject('Use up to 140 plain-text characters, without angle brackets.')
    return issue(
      { kind: 'utter', message: utter[1].trim() },
      body.name + ' speaks',
      `People within five tiles hear “${utter[1].trim()}”. ${reading(utter[1])}`
    )
  }
  const shift = raw.match(/^move (?:this|the selected) building to \(?(\d+)\s*,\s*(\d+)\)?$/i)
  if (shift) {
    const b = w.buildings.find((b) => b.id === target.building)
    if (!b) return reject('Select a building first.')
    const to = { x: +shift[1], z: +shift[2] }
    if (!tile(w, to) || to.x >= w.config.size) return reject('Choose coordinates on the map.')
    const lot = relocation(w, b, to)
    if (typeof lot === 'string') return reject(lot)
    return issue(
      { kind: 'move', building: b.id, point: to },
      `Move the ${b.kind.toLowerCase()}`,
      `It will stand at (${lot.x}, ${lot.z}) instead of (${b.x}, ${b.z}).`
    )
  }
  const join = raw.match(
    /^(?:build|make|lay|pave) a (?:road|bridge) (?:from|between) (.+?) (?:to|and) (.+)$/i
  )
  if (join) {
    const [a, b] = [join[1], join[2]].map((s) => {
      const list = w.villages.filter((v) => v.name.toLowerCase() === s.toLowerCase())
      return list.length === 1 ? list[0] : undefined
    })
    if (!w.config.planet) return reject('Create a planetary world to use this power.')
    const unknown = !a ? join[1] : !b ? join[2] : undefined
    if (unknown) return reject(`No town is called ${unknown}.`)
    if (!a || !b || a === b)
      return reject('Name two different towns, as in “Build a road from Eldenwood to Vesper”.')
    const route = survey(w, a, b)
    if (typeof route === 'string') return reject(route)
    const fresh = paving(w, route)
    if (!fresh.length) return reject('These towns are already joined by road.')
    const wet = fresh.filter((t) => t.h < 1).length
    return issue(
      { kind: 'road', from: a.id, to: b.id },
      'Build a road',
      `Pave ${fresh.length} tiles between ${a.name} and ${b.name}${wet ? `, bridging ${wet} tiles of water` : ''}.`
    )
  }
  const end = raw.match(/^(?:lift|end|cancel) decree (\d+)$/i)
  if (end) {
    const d = decrees(w).find((d) => d.id === +end[1])
    if (!d) return reject('That decree is no longer in force.')
    return issue({ kind: 'lift', decree: d.id }, 'Lift a decree', d.label + ' will end now.')
  }
  const power = lookup(raw)
  if (power) {
    let ctx = contextOf(w, target)
    const error = validate(power, ctx, progression(w).level)
    let moved = ''
    if (error) {
      const other = elsewhere(w, power, ctx, leeway, anywhere)
      if (!other) return reject(error)
      if (power.scope === 'land')
        moved = ` This is the nearest suitable place, ${Math.round(gridDistance(w, ctx.point, other.point))} tiles away.`
      ctx = other
    }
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
      (power.describe?.(ctx) ?? `This will affect ${subject}.`) + moved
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
      `Send a private teaching. “${message}” ${reading(message)}`
    )
  }

  if (s.includes('@')) return reject('Use a full name or select a resident and refer to “this person”.')
  const { days, area } = scope
  if (days && (days < 1 || days > 120000)) return reject('Choose a duration of 1 day to 1,000 years.')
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
    if (area) {
      return issue(
        { kind: key, value, days, area },
        label,
        `${area.label[0].toUpperCase() + area.label.slice(1)} • ${{ rain: 'rainfall', temperature: 'climate baseline', oxygen: 'oxygen' }[key]} ${value}${unit}${days ? ` for ${days} day${days === 1 ? '' : 's'}` : ' until lifted'}. The rest of the world keeps ${w[key]}${unit}.`
      )
    }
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
  const life = s.match(
    /^(?:spawn|create|add|summon|bring|place|make) (?:(\d+|a|an) )?(?:new )?(?:humans?|people|persons?|individuals?|villagers?|inhabitants?|residents?|population)(?: here| at this location)?$/
  )
  if (life) {
    const count = life[1] && !/^an?$/.test(life[1]) ? +life[1] : 1
    if (count < 1 || count + w.people.length > POPULATION_LIMIT)
      return reject(
        `Spawn 1 or more people without exceeding the limit of 2,000. There are ${w.people.length} alive.`
      )
    const kin = w.species?.find((k) => k.id === scope.species)
    const site = landing(w, point, !!(w.nature?.amphibious || kin?.amphibious))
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
      { kind: 'spawn', point: site, count, ...(kin ? { species: kin.id } : {}) },
      kin
        ? `Add ${count} ${kin.name} founder${count === 1 ? '' : 's'}`
        : `Create ${count} human${count === 1 ? '' : 's'}`,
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
  return reject(unknown)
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
  /meteor|wildfire|flood|salt|blight|parch|destroy|confiscate|ruins|war$|burn the|erase|confuse|dictator|seal|shake the earth|lightning|plague|take this life|end every life/i
/** Attitudes follow individual traits, not a universal morality score. */
function witness(w: World, p: Person, op: Op, event: string): boolean {
  const skept = p.trait === 'Skeptical',
    devout = p.trait === 'Devout'
  const harmful =
    (op.kind === 'power' &&
      (grievous.test(op.phrase) || domainOf(lookup(op.phrase)!) === 'Disasters')) ||
    (op.kind === 'disaster' && !['plenty', 'beauty', 'coins'].includes(op.recipe.matter)) ||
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
  return accepts
}

/**
 * Commit a previously validated operation on the exact tick used to preview it. Experiments
 * that replay an act under different luck pass strict = false, and the act is checked again.
 */
export function enact(w: World, plan: Plan, strict = true): void {
  const op = plan.op
  if (!op || plan.error) throw new Error(plan.error ?? 'Incomplete plan')
  if (progression(w).level < policyOf(op).level) throw new Error('This power is not unlocked here.')
  if (
    strict &&
    (plan.day !== w.day ||
      plan.rng !== w.rng ||
      plan.nextId !== w.nextId ||
      plan.revision !== revision(w))
  )
    throw new Error('World changed since preview. Preview the command again.')
  if (op.kind === 'power') {
    const power = lookup(op.phrase)!
    const ctx = resolve(w, op.aim)
    const error = validate(power, ctx, progression(w).level)
    if (error) throw new Error(error)
    const before = op.days ? standing(w) : undefined
    for (const id of op.towns ?? [op.aim.village]) {
      const site = resolve(w, { ...op.aim, village: id })
      if (!op.towns || !validate(power, site, progression(w).level)) power.apply(op.towns ? site : ctx)
    }
    if (before) lapse(w, op, plan.title, before)
    const { person, village, point } = ctx
    if (power.quiet) return
    // Personal powers write their own memories. Others are seen by those they touch.
    if (power.scope !== 'person')
      for (const p of w.people) {
        if (p.frozen || w.villages.find((v) => v.id === p.village)?.frozen) continue
        if (
          power.scope === 'land'
            ? worldDistance(w, point, p) > 10
            : power.scope !== 'world' && !(op.towns ?? [village.id]).includes(p.village)
        )
          continue
        witness(w, p, op, plan.title)
      }
    const place =
      power.scope === 'person'
        ? person!.name
        : power.scope === 'village'
          ? (op.towns ?? [village.id]).map((id) => w.villages.find((v) => v.id === id)!.name).join(', ')
          : ''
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
  const before = op.days ? standing(w) : undefined
  const recipients = person
    ? [person]
    : op.group
      ? members(w, op.group)
      : village
        ? w.people.filter((p) => p.village === village.id)
        : w.people
  switch (op.kind) {
    case 'disaster':
      unleash(w, op.recipe, op.point)
      break
    case 'calm':
      soothe(w, op.hazard)
      break
    case 'rain':
    case 'temperature':
    case 'oxygen': {
      if (op.area) {
        zone(w, op.kind, op.value, op.area, op.days)
        break
      }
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
      if (op.species)
        founders(
          w,
          w.species!.find((s) => s.id === op.species)!,
          op.count,
          op.point
        )
      else spawn(w, op.count, op.point)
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
      else if (op.group) for (const p of recipients) p[op.kind] = op.on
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
    case 'utter': {
      const { heard, accepted } = speak(w, op.message)
      const body = embodied(w)!
      log(
        w,
        'divine',
        `${body.name} spoke to ${heard} ${heard === 1 ? 'person' : 'people'}, and ${accepted} agreed.`,
        body,
        body.id
      )
      return
    }
    case 'incarnate': {
      const body = incarnate(w, op.point, op.name)
      log(w, 'divine', `You walk among them as ${body.name}.`, body, body.id)
      return
    }
    case 'move': {
      const b = w.buildings.find((b) => b.id === op.building)
      if (!b) throw new Error('This building no longer exists.')
      point = relocate(w, b, op.point)
      break
    }
    case 'road': {
      const [a, b] = [op.from, op.to].map((id) => w.villages.find((v) => v.id === id)!)
      const route = survey(w, a, b)
      if (typeof route === 'string') throw new Error(route)
      announce(w, a, b, pave(w, a, route))
      break
    }
    case 'lift':
      lift(w, op.decree)
      break
  }
  if (before && !['rain', 'temperature', 'oxygen'].includes(op.kind)) lapse(w, op, plan.title, before)
  const event = person && op.kind !== 'speech' ? `${plan.title} • ${person.name}` : plan.title
  const accepted: Person[] = []
  const seen = 'area' in op && op.area ? recipients.filter((p) => within(w, op.area!, p)) : recipients
  for (const p of op.kind === 'lift' ? [] : seen) {
    if (p.frozen || w.villages.find((v) => v.id === p.village)?.frozen) continue
    // A catastrophe is seen from further off than a small wonder.
    const seen = op.kind === 'disaster' ? 12 + 6 * op.recipe.power : 10
    if ('point' in op && worldDistance(w, point ?? op.point, p) > seen) continue
    if (op.kind === 'road' && p.village !== op.from && p.village !== op.to) continue
    if (witness(w, p, op, event)) accepted.push(p)
  }
  if (op.kind === 'speech' && w.config.planet) teach(w, op.message, accepted)
  const detail =
    op.kind === 'rain' || op.kind === 'oxygen' || op.kind === 'temperature'
      ? ` · ${op.value}${op.kind === 'rain' ? '×' : op.kind === 'temperature' ? '°C' : '%'}${op.area ? ' · ' + op.area.label : ''}${op.days ? ' for ' + op.days + ' days' : ''}`
      : op.kind === 'genetics'
        ? ` · ${op.value}`
        : village
          ? ` · ${village.name}`
          : op.group
            ? ` · ${op.group.label}`
            : ''
  log(w, 'divine', event + detail, point, person?.id)
}

/** Remember what a timed act switched on or off, so exactly that can be put back. */
function lapse(w: World, op: Op, title: string, before: Map<string, unknown>) {
  const changes = difference(before, standing(w))
  if (!changes.length) return
  const place =
    op.group?.label ??
    (op.kind === 'power' && lookup(op.phrase)!.scope === 'village'
      ? (op.towns ?? [op.aim.village]).map((id) => w.villages.find((v) => v.id === id)?.name).join(', ')
      : '')
  schedule(w, title + (place && ' · ' + place), op.days!, changes)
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
