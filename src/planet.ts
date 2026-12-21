// Terrain is sampled on a sphere, not a rectangular noise map. The same longitude
// meets itself at the seam and east-west details converge near both poles.
import { clamp, hash, random, wrap, type Tile, type World } from './model'

const tau = Math.PI * 2
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (q: number) => q * q * (3 - 2 * q)
const ramp = (lo: number, hi: number, x: number) => smooth(clamp((x - lo) / (hi - lo)))

function lattice(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return ((n ^ (n >>> 16)) >>> 0) / 2147483648 - 1
}

function fields(seed: number) {
  // Hash axis contributions once and reuse them at all eight lattice corners.
  return (x: number, y: number, z: number, scale: number, key: number) => {
    x *= scale
    y *= scale
    z *= scale
    const i = Math.floor(x),
      j = Math.floor(y),
      k = Math.floor(z)
    const u = smooth(x - i),
      v = smooth(y - j),
      t = smooth(z - k)
    const channel = seed ^ Math.imul(key, 73856093)
    const a = channel ^ Math.imul(i, 15485863),
      b = channel ^ Math.imul(i + 1, 15485863)
    const c = Math.imul(j, 32452843),
      d = Math.imul(j + 1, 32452843)
    const e = Math.imul(k, 49979687),
      f = Math.imul(k + 1, 49979687)
    return mix(
      mix(
        mix(lattice(a ^ c ^ e), lattice(b ^ c ^ e), u),
        mix(lattice(a ^ d ^ e), lattice(b ^ d ^ e), u),
        v
      ),
      mix(
        mix(lattice(a ^ c ^ f), lattice(b ^ c ^ f), u),
        mix(lattice(a ^ d ^ f), lattice(b ^ d ^ f), u),
        v
      ),
      t
    )
  }
}

// Equirectangular cells cover unequal areas. Use a cos(latitude)-weighted
// quantile for sea level, before freshwater channels and settlement grading.
function seaLevel(heights: Float32Array, width: number, target: number) {
  const bins = new Float64Array(4096)
  let total = 0
  for (let z = 0; z < width / 2; z++) {
    const weight = Math.sin((tau * (z + 0.5)) / width)
    for (let x = 0; x < width; x++) {
      bins[Math.floor((heights[z * width + x] + 2) * 1024)] += weight
      total += weight
    }
  }
  let cumulative = 0
  for (let b = 0; b < bins.length; b++) {
    cumulative += bins[b]
    if (cumulative >= total * target) return (b + 0.5) / 1024 - 2
  }
  return 0
}

function sphere(w: World) {
  const { size: n, seed, mountains, water } = w.config,
    half = n / 2,
    len = n * half
  const noise = fields(hash(seed))
  const continents = new Float32Array(len)
  const ranges = new Float32Array(len)
  const weather = new Float32Array(len)
  for (let z = 0; z < half; z++) {
    const phi = (tau * (z + 0.5)) / n
    const r = Math.sin(phi),
      b = Math.cos(phi)
    for (let x = 0; x < n; x++) {
      const theta = (tau * (x + 0.5)) / n
      const a = r * Math.cos(theta),
        c = r * Math.sin(theta)
      // Displaced sampling bends tectonic ridges and continental margins.
      const u = a + 0.128 * noise(a, b, c, 5, 1) + 0.032 * noise(a, b, c, 20, 2)
      const v = b + 0.128 * noise(a, b, c, 5, 3) + 0.032 * noise(a, b, c, 20, 4)
      const t = c + 0.128 * noise(a, b, c, 5, 5) + 0.032 * noise(a, b, c, 20, 6)
      const i = z * n + x
      const rough =
        noise(u, v, t, 17, 10) * 0.13 + noise(u, v, t, 34, 11) * 0.076 + noise(u, v, t, 70, 12) * 0.042
      continents[i] =
        noise(u, v, t, 1.95, 7) * 0.69 +
        noise(u, v, t, 4.1, 8) * 0.39 +
        noise(u, v, t, 8.2, 9) * 0.225 +
        rough
      const ridge = Math.abs(noise(u, v, t, 4.6, 13) + 0.22 * noise(u, v, t, 12, 14))
      ranges[i] =
        (1 - ramp(0.025, 0.36, ridge)) *
        clamp(0.59 + 0.82 * noise(u, v, t, 3.4, 15) + 0.39 * noise(u, v, t, 12, 16)) *
        (0.77 + 0.27 * noise(u, v, t, 30, 17))
      weather[i] = noise(u, v, t, 3.8, 18) * 0.35 + noise(u, v, t, 12, 19) * 0.135 + rough * 0.33
    }
  }
  const level = seaLevel(continents, n, clamp(water, 0.1, 0.9))
  const terrain = new Uint8Array(len)
  // Do not bake any assumptions about settlement locations into the terrain.
  for (let i = 0; i < len; i++) {
    const inland = continents[i] - level
    if (inland > 0)
      terrain[i] = Math.max(
        1,
        Math.round(
          0.85 +
            3.1 * ramp(-0.04, 0.32, inland) +
            mountains * (1.6 * inland + 16 * ranges[i] * ramp(0.02, 0.29, inland))
        )
      )
  }
  return { terrain, continents, level, weather }
}

// Breadth-first drainage from the sea. Each cell's parent is a neighbor
// strictly closer to salt water, preferring low ground and winding coastlines.
function drainage(w: World, terrain: Uint8Array) {
  const n = w.config.size,
    len = terrain.length
  const queue = new Int32Array(len),
    coast = new Int16Array(len),
    basins = new Int32Array(len)
  const near = (i: number) => [
    i - n,
    i + n,
    i % n === 0 ? i + n - 1 : i - 1,
    i % n === n - 1 ? i - n + 1 : i + 1,
  ]
  let head = 0,
    tail = 0
  for (let i = 0; i < len; i++) {
    if (!terrain[i]) queue[tail++] = i
    else coast[i] = -1
  }
  while (head < tail) {
    const i = queue[head++]
    for (const j of near(i))
      if (coast[j] === -1) {
        coast[j] = coast[i] + 1
        queue[tail++] = j
      }
  }
  // Name connected landmasses before small rivers partition them.
  let count = 0
  for (let i = 0; i < len; i++) {
    if (!terrain[i] || basins[i]) continue
    basins[i] = ++count
    queue[0] = i
    head = 0
    tail = 1
    while (head < tail) {
      const k = queue[head++]
      for (const j of near(k))
        if (terrain[j] && !basins[j]) {
          basins[j] = count
          queue[tail++] = j
        }
    }
  }
  const river = new Uint8Array(len)
  const sources: number[] = []
  for (let trial = 0; trial < len / 6 && sources.length < len / 1750; trial++) {
    let current = Math.floor(random(w) * len)
    const x = current % n,
      z = Math.floor(current / n)
    if (coast[current] < 6 || terrain[current] < 4 || Math.min(z, n * 0.5 - z) < n * 0.065) continue
    if (
      sources.some(
        (i) =>
          Math.hypot(Math.min(Math.abs((i % n) - x), n - Math.abs((i % n) - x)), Math.floor(i / n) - z) <
          11
      )
    )
      continue
    sources.push(current)
    while (terrain[current] && !river[current]) {
      river[current] = 1
      let cost = Infinity,
        next = current
      for (const j of near(current)) {
        if (coast[j] !== coast[current] - 1) continue
        const score = terrain[j] + random(w) * 3
        if (score < cost) {
          cost = score
          next = j
        }
      }
      if (next === current) break
      current = next
    }
  }
  return { coast, basins, river }
}

function camps(w: World, coast: Int16Array, basins: Int32Array) {
  const { size: n, seed, population, forest } = w.config
  const rand = () => random(w)
  const safe = (t: Tile) => t.x >= 18 && t.x < n - 18 && t.z >= 18 && t.z < n * 0.5 - 18
  const candidates = w.tiles.filter(
    (t) =>
      t.h >= 2 && t.h <= 6 && safe(t) && t.z > n * 0.102 && t.z < n * 0.398 && coast[t.z * n + t.x] >= 4
  )
  const target = Math.max(1, Math.min(14, Math.ceil(population / 40)))
  const seen = new Set<number>()
  const index = (t: Tile) => t.z * n + t.x
  const radius = n / tau
  const metric = (x: number, z: number) => {
    const phi = (tau * (z + 0.5)) / n,
      theta = (tau * (x + 0.5)) / n
    return [Math.sin(phi) * Math.cos(theta), Math.cos(phi), Math.sin(phi) * Math.sin(theta)]
  }
  const locations: number[][] = []
  const vectors = candidates.map((t) => metric(t.x, t.z))
  const names = [
    'Eldenwood',
    'Kestrelbay',
    'Vesper',
    'Solara',
    'Aldermere',
    'Nivora',
    'Caspia',
    'Highwater',
    'Iona',
    'Sallowford',
    'Mirren',
    'Lunara',
    'Ashhaven',
    'Rivermark',
  ]
  const offset = seed === 'Elysium' ? 0 : Math.floor(rand() * names.length)
  for (let k = 0; k < target; k++) {
    let site: Tile | undefined,
      best = -Infinity
    for (let j = 0; j < candidates.length; j++) {
      const t = candidates[j]
      const i = index(t)
      const [a, b, c] = vectors[j]
      let d2 = Infinity
      for (const p of locations) d2 = Math.min(d2, (a - p[0]) ** 2 + (b - p[1]) ** 2 + (c - p[2]) ** 2)
      const d = Math.sqrt(d2) * radius
      if (d < 30) continue
      const geographic =
        k === 0
          ? -Math.hypot(t.x - n * 0.5, t.z - n * 0.21) * 0.3
          : Math.min(d, n * 0.31) * 0.2 + (seen.has(basins[i]) ? 0 : 6)
      const score =
        geographic +
        t.fertility * 6 +
        Math.min(coast[i], 10) * 0.46 -
        Math.abs(coast[i] - 12) * 0.32 -
        Math.abs(t.h - 3) * 0.33
      if (score > best) {
        site = t
        best = score
      }
    }
    if (!site && k === 0) {
      // Tiny islands or polar land may have no sheltered inland valley. Keep
      // a settlement anchor even for an empty world, so spawning remains possible.
      for (const t of w.tiles) {
        if (t.h < 1) continue
        const score =
          (safe(t) ? 100 : 0) +
          Math.min(coast[index(t)], 10) +
          5 * t.fertility -
          Math.abs(t.h - 3) -
          Math.abs(t.z - n * 0.25) * 0.12
        if (score > best) {
          site = t
          best = score
        }
      }
    }
    if (!site) break
    seen.add(basins[index(site)])
    locations.push(metric(site.x, site.z))
    w.villages.push({
      id: w.nextId++,
      x: site.x,
      z: site.z,
      name: names[(offset + k) % names.length],
      food: 0,
      wood: 0,
      stone: 0,
      tech: [],
      government: 'Council',
      stability: 75,
      wealth: 0,
      price: 1,
      religion: 'None',
      roads: [],
    })
    if (!population) continue
    // Preserve coasts and running water, terrace a meadow around each town.
    const r = population / target > 80 ? 13 : 10
    for (let dz = -r - 4; dz <= r + 4; dz++)
      for (let dx = -r - 4; dx <= r + 4; dx++) {
        const t = w.tiles[(site.z + dz) * n + wrap(site.x + dx, n)]
        if (!t || t.h < 2) continue
        const wild = ramp(r - 1, r + 4, Math.max(Math.abs(dx), Math.abs(dz)) + 0.12 * Math.hypot(dx, dz))
        t.h = Math.round(mix(3, t.h, wild))
        if (rand() > wild && rand() > forest * 0.08) t.trees = 0
      }
  }
}

export function generatePlanet(w: World) {
  const { size: n, forest, rain, temperature } = w.config
  const { terrain, continents, level, weather } = sphere(w)
  const { coast, basins, river } = drainage(w, terrain)
  const rand = () => random(w)
  for (let z = 0; z < n / 2; z++) {
    const latitude = Math.abs(0.5 - (z + 0.5) / (n * 0.5)) * 2
    const belt = Math.cos(3 * Math.PI * latitude)
    for (let x = 0; x < n; x++) {
      const i = z * n + x
      const stream = river[i] === 1
      const h = stream ? 0 : terrain[i] || -Math.ceil(clamp((level - continents[i]) * 13, 1, 9))
      const riverside =
        river[i - n] ||
        river[i + n] ||
        river[x === 0 ? i + n - 1 : i - 1] ||
        river[x === n - 1 ? i - n + 1 : i + 1]
      const cold = latitude + 0.045 * (h - 4) + weather[i] * 0.12 - (temperature - 19) / 95
      const moisture =
        h <= 0
          ? 1
          : clamp(
              0.5 +
                weather[i] +
                belt * 0.185 +
                (rain - 1) * 0.25 +
                (riverside ? 0.3 : 0) +
                0.14 * clamp(1 - coast[i] / 9)
            )
      const biome =
        latitude > 0.9 + weather[i] * 0.11 || cold > 0.97
          ? 'ice'
          : cold > 0.76
            ? 'tundra'
            : moisture < 0.27
              ? 'desert'
              : moisture < 0.4
                ? 'steppe'
                : latitude < 0.2
                  ? 'tropic'
                  : moisture > 0.59
                    ? 'forest'
                    : 'grass'
      const fertility =
        h <= 0
          ? 0
          : clamp(
              (0.43 + 0.86 * moisture - 0.07 * Math.max(0, h - 4)) *
                (h === 1 ? 0.53 : 1) *
                (biome === 'ice' ? 0.05 : biome === 'tundra' ? 0.4 : biome === 'desert' ? 0.35 : 1)
            )
      const coverage = clamp(forest * (moisture - 0.24) * 2.05 * fertility)
      const trees =
        h > 1 && h < 10 && biome !== 'ice' && rand() < coverage ? 1 + Math.floor(rand() * 2.2) : 0
      w.tiles.push({
        x,
        z,
        h,
        trees,
        moisture,
        food: h > 0 ? (23 + rand() * 47) * fertility : 0,
        fertility,
        river: stream,
        biome,
      })
    }
  }
  camps(w, coast, basins)
}
