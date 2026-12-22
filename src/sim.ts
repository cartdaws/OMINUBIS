import { politicsDay } from './politics'
import { marketsDay } from './markets'
import { cultureDay } from './culture'
import { migrationDay } from './migration'
import { societyDay } from './society'
import { territoryDay } from './territory'
import { adaptationDay } from './adaptation'
import { marine, natural } from './biology'
import { YEAR, clamp, hash, log, random, tile, wrap, type Config, type Tile, type World } from './model'
import { generate } from './world'
import { avoidBuildings, spawn, peopleDay } from './people'
import { found, civDay } from './civ'
import { airAt, decreesDay, heatAt, rainAt } from './decree'
import { doctrineDay } from './doctrine'
import { beyondDay } from './beyond'
import { disastersDay, quiet, warmth } from './disasters'
import { presenceDay } from './presence'
import { annal } from './annals'

/** The state contains the entire random stream and no callbacks, shared config or derived caches. */
export function createWorld(config: Config): World {
  const w: World = {
    config: { ...config },
    day: 0,
    clock: 7 * 3600,
    rng: hash(config.seed),
    nextId: 1,
    tiles: [],
    villages: [],
    people: [],
    buildings: [],
    events: [],
    history: [],
    rules: [],
    rain: config.rain,
    temperature: config.temperature,
    oxygen: config.oxygen ?? 21,
    raining: false,
    disease: true,
    immortal: false,
    noSleep: false,
    afterlife: false,
    souls: [],
    dead: {},
    terrainVersion: 0,
    structuresVersion: 0,
    births: 0,
    deaths: 0,
  }
  if (config.unrest) w.disasters = quiet(config.unrest)
  if (config.nature) w.nature = { ...natural, ...config.nature }
  generate(w)
  log(w, 'nature', `${config.name} came into being.`, w.villages[0])
  if (config.population > 0) {
    spawn(w, config.population)
    found(w)
    avoidBuildings(w)
  }
  record(w)
  return w
}

/** Latitude is measured from the center of a row. Seasons invert across the
 * equator and have less impact near it. The two-argument call remains the
 * original island temperature indicator. */
export function localTemperature(w: World, height = 1, z?: number, x?: number) {
  const season = Math.sin((2 * Math.PI * (w.day - 14)) / YEAR)
  // Passing a longitude includes regional decrees.
  const zone =
    x === undefined || z === undefined || !(w.zones?.length || w.disasters?.active.length)
      ? 0
      : heatAt(
          w,
          clamp(Math.round(z), 0, w.config.size / 2 - 1) * w.config.size +
            wrap(Math.round(x), w.config.size)
        ) + (w.disasters?.active.length ? warmth(w, { x, z }) : 0)
  const lowland = w.temperature + zone - 0.9 * (Math.max(height, w.config.planet ? 1 : height) - 1)
  if (!w.config.planet || z === undefined) return lowland + 9 * season
  const north = clamp(1 - (4 * (z + 0.5)) / w.config.size, -1, 1)
  const p = north * north
  const air = lowland + 8 - p * (38 + 12 * p * p) + 14 * north * season
  // Water evens out both seasons and latitudes.
  return height < 1 ? 14 + (air - 14) / 2 : air
}

const REGION = 8
const INTERVAL = 8
interface WeatherMap {
  seed: number
  seaLevel: Float64Array
  daily: number[]
  remote: number[][]
  settlements: string
}

// Derived index only. Nothing that changes the next tick lives in the cache.
const weatherMaps = new WeakMap<World, WeatherMap>()
function weatherMap(w: World) {
  const n = w.config.size
  const settlements = w.villages.map((v) => v.x + ',' + v.z).join('|')
  const cached = weatherMaps.get(w)
  if (cached?.settlements === settlements) return cached
  const map: WeatherMap = {
    seed: hash(w.config.seed),
    seaLevel: new Float64Array(n / 2),
    settlements,
    daily: [],
    remote: Array.from({ length: INTERVAL }, () => []),
  }
  for (let z = 0; z < n / 2; z += REGION)
    for (let x = 0; x < n; x += REGION) {
      // The 17-tile settlement construction radius always gets daily water
      // and forage accounting, including plots that cross the longitude seam.
      const active = w.villages.some((v) => {
        const dx = Math.abs(x + REGION / 2 - v.x)
        return Math.max(Math.min(dx, n - dx), Math.abs(z + REGION / 2 - v.z)) <= 17 + REGION / 2
      })
      const phase = (x / REGION + (3 * z) / REGION) % INTERVAL
      const list = active ? map.daily : map.remote[phase]
      list.push(z * n + x)
    }
  weatherMaps.set(w, map)
  return map
}

// Each region has its own deterministic wet/dry draw. Two-day fronts and
// worldwide wet spells are shared by every cell, independent of the camera.
function weatherRoll(seed: number, day: number, origin: number) {
  let h = seed ^ Math.imul(origin, 0x9e3779b1) ^ Math.imul(day >> 1, 0x41c64e6d)
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function wetChance(t: Tile, rain: number) {
  return (
    rain *
    (t.biome === 'desert'
      ? 0.026
      : t.biome === 'steppe'
        ? 0.093
        : t.biome === 'tropic'
          ? 0.27
          : t.biome === 'forest'
            ? 0.22
            : 0.16)
  )
}

/** World-space precipitation used by both the renderer and soil model. */
export function localRainfall(w: World, x: number, z: number): boolean {
  if (!w.config.planet) return w.raining
  const t = tile(w, { x, z })
  if (!t) return false
  const rain = rainAt(w, t.z * w.config.size + t.x)
  if (rain <= 0) return false
  if (w.raining) return true
  const origin = (t.z - (t.z % REGION)) * w.config.size + t.x - (t.x % REGION)
  return weatherRoll(hash(w.config.seed), w.day, origin) < wetChance(t, rain)
}

function waterRegions(w: World, map: WeatherMap, list: number[], days: number) {
  const {
    tiles,
    config: { size: n },
  } = w
  const sea = marine(w),
    zoned = !!w.zones?.length
  for (const origin of list) {
    const roll = weatherRoll(map.seed, w.day, origin)
    const row0 = Math.floor(origin / n)
    for (let z = row0; z < row0 + REGION; z++) {
      const offset = origin + (z - row0) * n
      const air = map.seaLevel[z]
      for (let i = offset; i < offset + REGION; i++) {
        const t = tiles[i]
        if (t.h < 1) {
          // Kelp and shellfish only matter to bodies that can gather them.
          if (sea) t.food = Math.min(60, t.food + 0.5 * days)
          continue
        }
        const rain = zoned ? rainAt(w, i) : w.rain
        const temp = air + (zoned ? heatAt(w, i) : 0) - 0.9 * (t.h - 1)
        const chance = wetChance(t, rain)
        const wet = rain > 0 && (w.raining || roll < chance)
        const river =
          tiles[i - n]?.river ||
          tiles[i + n]?.river ||
          tiles[t.x === 0 ? i + n - 1 : i - 1].river ||
          tiles[t.x === n - 1 ? i - n + 1 : i + 1].river
        // Approximate unsampled days with regional average precipitation.
        // The first update of a new world never integrates before day zero.
        const water = 0.19 * ((wet ? 1 : 0) + (days - 1) * (chance + (1 - chance) * 0.035 * rain))
        const loss = 0.009 + 0.00045 * Math.max(0, temp) + 0.019 * t.moisture
        const recharge = river ? 0.05 * (1 - t.moisture) : 0
        t.moisture = clamp(t.moisture + water + days * (recharge - loss))
        const warmth = clamp(Math.min((temp + 4) / 17, (45 - temp) / 18))
        const growth = warmth * Math.min(t.moisture * 1.75, 1)
        const stress = 1 - growth
        t.food = clamp(
          t.food +
            days *
              (growth * (0.1 + 0.45 * t.fertility + 0.04 * t.trees) -
                stress * stress * stress * stress * t.food * 0.027),
          0,
          100
        )
      }
    }
  }
}

function planetaryClimate(w: World) {
  if (w.rain <= 0) w.raining = false
  else if (random(w) < 0.69) w.raining = random(w) < 0.035 * w.rain
  const map = weatherMap(w)
  for (let z = 0; z < map.seaLevel.length; z++) map.seaLevel[z] = localTemperature(w, 1, z)
  waterRegions(w, map, map.daily, 1)
  waterRegions(w, map, map.remote[w.day % INTERVAL], Math.min(w.day, INTERVAL))
  // Lightning looks for a place first where the air differs from region to region.
  const local = w.zones?.some((z) => z.key === 'oxygen')
  const spark = (air: number) => 0.04 * (Math.max(0, air - 15) / 6) ** 1.65
  if ((w.oxygen > 15 || local) && !w.raining) {
    const place = () => w.tiles[Math.floor(random(w) * w.tiles.length)]
    const target = local ? place() : undefined
    if (random(w) < spark(target ? airAt(w, target) : w.oxygen)) {
      const t = target ?? place()
      if (
        t.trees &&
        !localRainfall(w, t.x, t.z) &&
        random(w) < clamp((localTemperature(w, t.h, t.z, t.x) - 5) / 20)
      )
        ignite(w, t)
    }
  }
}

/**
 * Soil-water balance on land. The compressed season, runoff, transpiration, and
 * recovery rates are gameplay approximations, not real weather forecasts.
 */
function climate(w: World) {
  // Wet spells persist, with a rainfall-dependent long-run wet day frequency.
  if (w.rain <= 0) w.raining = false
  else if (random(w) < 0.69) w.raining = random(w) < 0.18 * w.rain
  const base = localTemperature(w)
  const {
    tiles,
    config: { size },
  } = w
  for (let i = 0; i < tiles.length; ++i) {
    const t = tiles[i]
    if (t.h < 1) continue
    const temp = base - 0.9 * (t.h - 1)
    const river =
      tiles[i - size]?.river ||
      tiles[i + size]?.river ||
      (t.x > 0 && tiles[i - 1].river) ||
      (t.x + 1 < size && tiles[i + 1].river)
    const loss = 0.009 + 0.00045 * Math.max(0, temp) + 0.019 * t.moisture
    const recharge = river ? 0.05 * (1 - t.moisture) : 0
    t.moisture = clamp(t.moisture + (w.raining ? 0.19 : 0) + recharge - loss)
    const warmth = clamp(Math.min((temp + 4) / 17, (45 - temp) / 18))
    const growth = warmth * Math.min(t.moisture * 1.75, 1)
    // A hard drought or freeze spoils unharvested food, not stored food.
    t.food = clamp(
      t.food + growth * (0.1 + 0.45 * t.fertility + 0.04 * t.trees) - (1 - growth) ** 4 * t.food * 0.027,
      0,
      100
    )
  }
  if (!w.raining && w.oxygen > 15) {
    // Combustion requires dry fuel. Enrichment raises the chance of ignition.
    const risk = 0.012 * ((w.oxygen - 15) / 6) ** 1.65 * clamp((base - 6) / 20, 0.03, 3)
    if (random(w) < risk) ignite(w, tiles[Math.floor(random(w) * tiles.length)])
  }
}

/** Burn contiguous patches within a short radius. Water and wet vegetation break the chain. */
function ignite(w: World, center: Tile) {
  const threshold = clamp(0.28 + (airAt(w, center) - 21) * 0.009, 0.12, 0.85)
  const queue = [center]
  let lost = 0
  for (const t of queue) {
    if (!t.trees || t.moisture >= threshold || t.h < 1) continue
    lost += t.trees
    t.trees = t.food = 0
    const dx = Math.abs(t.x - center.x)
    if (Math.hypot(w.config.planet ? Math.min(dx, w.config.size - dx) : dx, t.z - center.z) > 2) continue
    for (const [dx, dz] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const near = tile(w, { x: t.x + dx, z: t.z + dz })
      if (near?.trees) queue.push(near)
    }
  }
  if (lost) {
    ++w.terrainVersion
    log(w, 'nature', `A wildfire burned ${lost} tree${lost === 1 ? '' : 's'} in dry woodland.`, center)
  }
}

function record(w: World) {
  const population = w.people.length
  const food = w.villages.reduce((total, v) => total + v.food, 0)
  const faith = w.people.reduce((total, p) => total + p.faith, 0) / (population || 1)
  w.history.push({ day: w.day, population, food, faith })
  if (w.history.length > 720) w.history.shift()
}

/**
 * A tick is atomic to the renderer. In a fresh world advance(w, 1) runs day 1.
 * Temporary laws ending on N apply through N, then expire before returning to the UI.
 */
export function advance(w: World, days: number) {
  if (!Number.isSafeInteger(days) || days < 0) throw new RangeError('Expected whole, non-negative days')
  for (let i = 0; i < days; ++i) {
    ++w.day
    if (w.config.planet) planetaryClimate(w)
    else climate(w)
    const previousPopulation = w.people.length
    if (previousPopulation) {
      peopleDay(w)
      civDay(w)
      if (w.config.planet && w.people.length) {
        marketsDay(w)
        cultureDay(w)
        politicsDay(w)
        migrationDay(w)
        societyDay(w)
        adaptationDay(w)
        doctrineDay(w)
      }
      if (!w.people.length) log(w, 'society', 'The last inhabitant has died.', w.villages[0])
    }
    presenceDay(w)
    disastersDay(w)
    beyondDay(w)
    // Abandoned places keep decaying after the last resident is gone.
    territoryDay(w)
    for (let j = w.rules.length - 1; j >= 0; --j) {
      const r = w.rules[j]
      if (w.day < r.end) continue
      w[r.key] = r.before
      w.rules.splice(j, 1)
      const name = { rain: 'Rainfall', temperature: 'Temperature', oxygen: 'Atmospheric oxygen' }[r.key]
      log(w, 'divine', name + ' returned to its former level.')
    }
    decreesDay(w)
    if (w.day % 5 === 0) record(w)
    if (w.day % YEAR === 0) annal(w)
  }
}
