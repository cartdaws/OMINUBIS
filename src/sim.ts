import { YEAR, clamp, hash, log, random, tile, type Config, type Tile, type World } from './model'
import { generate } from './world'
import { avoidBuildings, spawn, peopleDay } from './people'
import { found, civDay } from './civ'

/** The state contains the entire random stream and no callbacks, shared config or derived caches. */
export function createWorld(config: Config): World {
  const w: World = {
    config: { ...config },
    day: 0,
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

/** A single seasonal band for the whole map, with an elevation penalty for uplands. */
export function localTemperature(w: World, height = 1) {
  return w.temperature + 9 * Math.sin((2 * Math.PI * (w.day - 14)) / YEAR) - 0.9 * (height - 1)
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
  const threshold = clamp(0.28 + (w.oxygen - 21) * 0.009, 0.12, 0.85)
  const queue = [center]
  let lost = 0
  for (const t of queue) {
    if (!t.trees || t.moisture >= threshold || t.h < 1) continue
    lost += t.trees
    t.trees = t.food = 0
    if (Math.hypot(t.x - center.x, t.z - center.z) > 2) continue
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
    climate(w)
    const previousPopulation = w.people.length
    if (previousPopulation) {
      peopleDay(w)
      civDay(w)
      if (!w.people.length) log(w, 'society', 'The last inhabitant has died.', w.villages[0])
    }
    for (let j = w.rules.length - 1; j >= 0; --j) {
      const r = w.rules[j]
      if (w.day < r.end) continue
      w[r.key] = r.before
      w.rules.splice(j, 1)
      const name = { rain: 'Rainfall', temperature: 'Temperature', oxygen: 'Atmospheric oxygen' }[r.key]
      log(w, 'divine', name + ' returned to its former level.')
    }
    if (w.day % 5 === 0) record(w)
  }
}
