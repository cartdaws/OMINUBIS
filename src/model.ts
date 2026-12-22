import type { Politics } from './politics'
import type { Market } from './markets'
import type { Culture } from './culture'
import type { Migration } from './migration'
import type { Life } from './life'
import type { Species } from './species'
import type { Society } from './society'
import type { Adaptation, Reading } from './adaptation'
import type { Nature } from './biology'
import type { Route } from './territory'
import type { Timer, Zone } from './decree'
import type { Doctrine } from './doctrine'
import type { Avatar, Incarnation, Presence } from './presence'
import type { Annal, Tally } from './annals'
import type { Belief, Beyond } from './beyond'
import type { Disasters } from './disasters'
import { note } from './annals'
// Serializable deterministic state. One tile is one render unit, +z points south.
// Day 0 = spring 1, year 1. One compressed year = 120 days.
export type Point = { x: number; z: number }
export type Tile = Point & {
  h: number
  trees: number
  fertility: number
  moisture: number
  food: number
  river: boolean
  /** A deck that lets walkers cross water. */
  bridge?: boolean
  /** The day lava here turns solid, and the day this ground last burned. */
  lava?: number
  burnt?: number
  biome?: 'ice' | 'desert' | 'steppe' | 'forest' | 'grass' | 'tundra' | 'tropic'
}
// integer h, sea at 0. h>=1 is land. trees integer 0..3, fertility and moisture 0..1, food 0..100.
export const RISE = 0.46
export const YEAR = 120
export type Config = {
  name: string
  seed: string
  size: number
  planet?: boolean
  water: number
  mountains: number
  forest: number
  temperature: number
  rain: number
  oxygen?: number
  population: number
  start: 'wild' | 'village'
  mode: 'free' | 'progression'
  /** How often nature brings its own disasters. 0 is never, 1 is ordinary. */
  unrest?: number
  /** Premises that hold from the first day. */
  nature?: Partial<Nature>
}
// size 48|64|96. water mountains forest 0..1, temperature Celsius, rain multiplier 0..2
export type Genes = {
  lifespan: number
  fertility: number
  metabolism: number
  strength: number
  resistance: number
}
export type Person = Point & {
  coins?: number
  /** Lived experience of each need, updated by adaptation.ts. */
  felt?: Reading
  life?: Life
  /** Convictions, the faith this person follows and the teachings they know. See doctrine.ts. */
  creed?: number[]
  sect?: number
  heard?: number[]
  species?: number
  id: number
  name: string
  age: number
  sex: 'F' | 'M'
  health: number
  hunger: number
  energy: number
  faith: number
  trait: string
  job: string
  action: string
  thought: string
  memories: string[]
  partner?: number
  parents: number[]
  genes: Genes
  village: number
  target?: Point
  /** The rest of the way to the target, last step first. */
  path?: Point[]
  /** Climbing steep ground because no easier way exists. */
  scramble?: boolean
  /** Squeezing past houses that have closed every other way out. */
  squeeze?: boolean
  immortal?: boolean
  noSleep?: boolean
  frozen?: boolean
  prophet?: boolean
  pregnant?: number
  coParent?: { id: number; genes: Genes }
  lastBirth?: number
  /** For a soul: the day it left its body. */
  died?: number
  /** The soul this body carries, kept across lives, and the lives it lived before. See beyond.ts. */
  soul?: number
  past?: string[]
  /** For a soul: the realm it went to and the body it returned in. */
  realm?: number
  reborn?: number
  /** What this person believes about death. Unset until something shapes it. */
  beyond?: Belief
}
// age in days. health hunger energy 0..100 (high hunger = bad), faith -100..100. x,z floating.
export type Building = Point & {
  id: number
  kind: 'House' | 'Farm' | 'Windmill' | 'Temple' | 'Market' | 'Workshop' | 'Well' | 'Tower'
  progress: number
  village: number
  /** Building style, wear from disuse from 0 to 1, and whether it has collapsed. */
  era?: number
  wear?: number
  ruin?: boolean
}
// progress 0..1, building center integer, reserve at least 3 tile spacing
export type FoodFlow = {
  day: number
  opening: number
  gathered: number
  meals: number
  harvest: number
  spoiled: number
  trade: number
  waterFactor: number
  farms: number
}
export type Village = Point & {
  politics?: Politics
  market?: Market
  culture?: Culture
  society?: Society
  adaptation?: Adaptation
  flow?: FoodFlow
  id: number
  name: string
  food: number
  wood: number
  stone: number
  tech: string[]
  government: string
  leader?: number
  stability: number
  wealth: number
  price: number
  religion: string
  frozen?: boolean
  roads: Point[]
}
export type EventKind =
  'birth' | 'death' | 'build' | 'divine' | 'nature' | 'society' | 'discovery' | 'love'
export type Chronicle = { day: number; text: string; kind: EventKind; point?: Point; person?: number }
export type Rule = { key: 'rain' | 'temperature' | 'oxygen'; before: number; end: number }
export type World = {
  migration?: Migration
  nature?: Partial<Nature>
  /** Regional climates and timed acts. See decree.ts. */
  zones?: Zone[]
  timers?: Timer[]
  doctrine?: Doctrine
  presence?: Presence
  avatar?: Avatar
  incarnations?: Incarnation[]
  routes?: Route[]
  species?: Species[]
  tracked?: number[]
  /** Yearly records that are never trimmed, and this year's running counts. See annals.ts. */
  annals?: Annal[]
  /** The rules of death you have set: realms, return and voices. See beyond.ts. */
  beyond?: Beyond
  /** Disasters under way, and the marks of old ones. See disasters.ts. */
  disasters?: Disasters
  tally?: Tally
  config: Config
  day: number
  /** Seconds since midnight. The simulation steps whole days at midnight; the hours between are lived on screen. */
  clock?: number
  rng: number
  nextId: number
  tiles: Tile[]
  villages: Village[]
  people: Person[]
  buildings: Building[]
  events: Chronicle[]
  history: { day: number; population: number; food: number; faith: number }[]
  rules: Rule[]
  rain: number
  temperature: number
  oxygen: number
  raining: boolean
  disease: boolean
  immortal: boolean
  noSleep: boolean
  afterlife: boolean
  souls: Person[]
  dead: Record<number, { name: string; parents: number[]; day: number }>
  terrainVersion: number
  structuresVersion: number
  births: number
  deaths: number
}
export type Selection = { point?: Point; person?: number; building?: number; village?: number }
export const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(x, b))
export function hash(s: string) {
  let v = 2166136261
  for (const c of s) v = Math.imul(v ^ c.charCodeAt(0), 16777619)
  return v >>> 0
}
export function random(w: World) {
  w.rng = (Math.imul(1664525, w.rng) + 1013904223) >>> 0
  return w.rng / 4294967296
}
export function tile(w: World, p: Point) {
  const x = Math.round(p.x),
    z = Math.round(p.z),
    n = w.config.size
  if (w.config.planet) return z >= 0 && z < n / 2 ? w.tiles[z * n + wrap(x, n)] : undefined
  return x >= 0 && z >= 0 && x < n && z < n ? w.tiles[z * n + x] : undefined
}
export const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export function log(w: World, kind: EventKind, text: string, p?: Point, person?: number) {
  w.events.unshift({ day: w.day, text, kind, point: p && { x: p.x, z: p.z }, person })
  note(w, kind)
  if (w.events.length > 300) w.events.pop()
}
export const defaults: Config = {
  name: 'Aetheria',
  seed: 'Elysium',
  size: 64,
  water: 0.43,
  mountains: 0.65,
  forest: 0.55,
  temperature: 19,
  rain: 1,
  oxygen: 21,
  population: 48,
  start: 'village',
  mode: 'free',
}

export const planetDefaults: Config = {
  ...defaults,
  planet: true,
  size: 384,
  water: 0.62,
  population: 144,
  unrest: 1,
}
export const wrap = (x: number, n: number) => ((x % n) + n) % n
export function worldDistance(w: World, a: Point, b: Point) {
  if (!w.config.planet) return dist(a, b)
  const unit = (2 * Math.PI) / w.config.size
  const h =
    Math.sin(((a.z - b.z) * unit) / 2) ** 2 +
    Math.sin((a.z + 0.5) * unit) * Math.sin((b.z + 0.5) * unit) * Math.sin(((a.x - b.x) * unit) / 2) ** 2
  return (2 * Math.asin(Math.sqrt(clamp(h)))) / unit
}
export function coordinates(w: World, p: Point) {
  const n = w.config.size
  const lat = 90 - ((p.z + 0.5) * 360) / n,
    lon = (wrap(p.x + 0.5, n) / n - 0.5) * 360
  return (
    Math.abs(lat).toFixed(1) +
    '°' +
    (lat < 0 ? 'S' : 'N') +
    '  ' +
    Math.abs(lon).toFixed(1) +
    '°' +
    (lon < 0 ? 'W' : 'E')
  )
}

// Tiles contain only scalar fields. Copy them directly to avoid serializing
// tens of thousands of small objects for each forecast or rewind.
export function copyWorld(w: World): World {
  return { ...structuredClone({ ...w, tiles: [] }), tiles: w.tiles.map((t) => ({ ...t })) }
}
