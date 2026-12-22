// Terrain is sampled on a sphere, not a rectangular noise map. The same longitude
// meets itself at the seam and east-west details converge near both poles.
import { clamp, hash, random, wrap, type Tile, type World } from './model'

const tau = Math.PI * 2
const mix = (a: number, b: number, t: number) => a + (b - a) * t
/** The short way round between two longitudes. */
const arc = (d: number, n: number) => wrap(d + n / 2, n) - n / 2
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

/** The four cells beside one, joined across the date line. Rows beyond the poles fall outside the array. */
const beside = (n: number, i: number) => [
  i - n,
  i + n,
  i % n === 0 ? i + n - 1 : i - 1,
  i % n === n - 1 ? i - n + 1 : i + 1,
]

/** Straight-line distance in tiles, near enough, from every cell to the nearest marked one. */
function distances(n: number, mark: (i: number) => boolean, len: number, cap = 60) {
  const d = new Float32Array(len)
  for (let i = 0; i < len; i++) d[i] = mark(i) ? 0 : cap
  const look = (i: number, x: number, dx: number, dz: number, step: number) => {
    const j = i + dz * n + (wrap(x + dx, n) - x)
    if (j >= 0 && j < len && d[j] + step < d[i]) d[i] = d[j] + step
  }
  // Two rounds carry distances across the date line.
  for (let round = 0; round < 2; round++) {
    for (let i = 0; i < len; i++) {
      const x = i % n
      look(i, x, -1, 0, 1)
      look(i, x, 0, -1, 1)
      look(i, x, -1, -1, 1.414)
      look(i, x, 1, -1, 1.414)
    }
    for (let i = len - 1; i >= 0; i--) {
      const x = i % n
      look(i, x, 1, 0, 1)
      look(i, x, 0, 1, 1)
      look(i, x, 1, 1, 1.414)
      look(i, x, -1, 1, 1.414)
    }
  }
  return d
}

/** Connected groups of equal cells smaller than `least` take on the value of what surrounds them. */
function absorb(n: number, mask: Uint8Array, least: number) {
  const seen = new Uint8Array(mask.length)
  const group: number[] = []
  for (let i = 0; i < mask.length; i++) {
    if (seen[i]) continue
    group.length = 0
    group.push(i)
    seen[i] = 1
    for (let k = 0; k < group.length; k++)
      for (const j of beside(n, group[k]))
        if (j >= 0 && j < mask.length && !seen[j] && mask[j] === mask[i]) {
          seen[j] = 1
          group.push(j)
        }
    if (group.length < least) {
      const other = mask[i] ? 0 : 1
      for (const k of group) mask[k] = other
    }
  }
}

/** Land and sea with natural edges: no islets, puddles, one-tile spits or one-tile inlets. */
function shoreline(n: number, continents: Float32Array, level: number) {
  let mask = Uint8Array.from(continents, (c) => (c > level ? 1 : 0))
  for (let round = 0; round < 2; round++) {
    const next = mask.slice()
    for (let i = 0; i < mask.length; i++) {
      const x = i % n
      let land = 0,
        seen = 0
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++) {
          const j = i + dz * n + (wrap(x + dx, n) - x)
          if (j < 0 || j >= mask.length || j === i) continue
          seen++
          land += mask[j]
        }
      if (mask[i] && land < seen * 0.36) next[i] = 0
      if (!mask[i] && land > seen * 0.64) next[i] = 1
    }
    mask = next
  }
  absorb(n, mask, 10)
  // What is still joined to land, or open to water, on one side only is filled or worn away.
  for (let round = 0; round < 2; round++)
    for (let i = 0; i < mask.length; i++) {
      const around = beside(n, i).filter((j) => j >= 0 && j < mask.length)
      const same = around.filter((j) => mask[j] === mask[i]).length
      if (around.length === 4 && same <= 1) mask[i] = mask[i] ? 0 : 1
    }
  return mask
}

function sphere(w: World) {
  const { size: n, seed, mountains, water } = w.config,
    half = n / 2,
    len = n * half
  const noise = fields(hash(seed))
  const continents = new Float32Array(len),
    ranges = new Float32Array(len),
    hills = new Float32Array(len),
    weather = new Float32Array(len),
    groves = new Float32Array(len),
    courses = new Float32Array(len)
  for (let z = 0; z < half; z++) {
    const phi = (tau * (z + 0.5)) / n
    const r = Math.sin(phi),
      b = Math.cos(phi)
    for (let x = 0; x < n; x++) {
      const theta = (tau * (x + 0.5)) / n
      const a = r * Math.cos(theta),
        c = r * Math.sin(theta)
      // Displaced sampling bends tectonic ridges and continental margins. Nothing here varies
      // faster than every few tiles. Finer noise would be static, a coin toss for each block.
      const u = a + 0.128 * noise(a, b, c, 5, 1) + 0.034 * noise(a, b, c, 10, 2)
      const v = b + 0.128 * noise(a, b, c, 5, 3) + 0.034 * noise(a, b, c, 10, 4)
      const t = c + 0.128 * noise(a, b, c, 5, 5) + 0.034 * noise(a, b, c, 10, 6)
      const i = z * n + x
      const detail = noise(u, v, t, 14, 10)
      continents[i] =
        noise(u, v, t, 1.95, 7) * 0.69 +
        noise(u, v, t, 4.1, 8) * 0.39 +
        noise(u, v, t, 8.2, 9) * 0.225 +
        detail * 0.15 +
        noise(u, v, t, 23, 21) * 0.075
      const ridge = Math.abs(noise(u, v, t, 4.6, 13) + 0.2 * noise(u, v, t, 10, 14))
      ranges[i] =
        (1 - ramp(0.025, 0.36, ridge)) *
        clamp(0.59 + 0.82 * noise(u, v, t, 3.4, 15) + 0.36 * noise(u, v, t, 10, 16)) *
        (0.8 + 0.24 * detail)
      hills[i] = clamp(0.45 + 0.75 * noise(u, v, t, 6.5, 17) + 0.3 * noise(u, v, t, 12, 11))
      weather[i] = noise(u, v, t, 3.8, 18) * 0.36 + noise(u, v, t, 9, 19) * 0.13 + detail * 0.03
      groves[i] = clamp(0.8 + 0.85 * noise(a, b, c, 11, 12) + 0.35 * detail, 0.08, 1.7)
      courses[i] = 0.5 + 0.5 * noise(a, b, c, 13, 20)
    }
  }
  // Cleaning the shores shifts the balance of land and sea a little, so aim again.
  const goal = clamp(water, 0.1, 0.9)
  let aim = goal,
    level = 0,
    mask = new Uint8Array(0)
  for (let round = 0; round < 5; round++) {
    level = seaLevel(continents, n, clamp(aim, 0.02, 0.98))
    mask = shoreline(n, continents, level)
    let sea = 0,
      total = 0
    for (let i = 0; i < len; i++) {
      const weight = Math.sin((tau * (Math.floor(i / n) + 0.5)) / n)
      total += weight
      if (!mask[i]) sea += weight
    }
    const miss = goal - sea / total
    if (Math.abs(miss) < 0.002) break
    aim += miss
  }
  // Rise from the beach to meadows, then hills, and mountains well inland.
  const shore = distances(n, (i) => !mask[i], len)
  let rise = new Float32Array(len)
  for (let i = 0; i < len; i++) {
    if (!mask[i]) continue
    const d = shore[i]
    rise[i] =
      1 +
      ramp(0.7, 2.7, d) +
      ramp(3, 9, d) * (0.65 + 1.1 * hills[i]) +
      mountains * (0.6 * ramp(4, 16, d) + 18 * ranges[i] * ramp(1.8, 9, d))
  }
  // Round slopes off, so contours run in curves and not in teeth.
  for (let round = 0; round < 2; round++) {
    const next = new Float32Array(len)
    for (let i = 0; i < len; i++) {
      if (!mask[i]) continue
      let sum = rise[i] * 4,
        weight = 4
      for (const j of beside(n, i))
        if (j >= 0 && j < len && mask[j]) {
          sum += rise[j]
          weight++
        }
      next[i] = sum / weight
    }
    rise = next
  }
  return { mask, shore, rise, continents, level, weather, groves, courses }
}

type Ground = ReturnType<typeof sphere>

/**
 * Rivers run from the feet of the hills to the sea along the easiest winding way, join where
 * they meet, and widen as they go. `bank` is the distance from each cell to the water's edge,
 * negative in the stream itself.
 */
function drainage(w: World, g: Ground) {
  const n = w.config.size,
    len = g.mask.length
  // The cheapest way to the sea from everywhere. Low ground is easy, and slow waves in the
  // cost make rivers wander as they do on a real plain.
  const cost = new Float32Array(len).fill(Infinity),
    next = new Int32Array(len).fill(-1)
  const heap: number[] = []
  const lift = (k: number) => {
    const i = heap[k]
    while (k) {
      const up = (k - 1) >> 1
      if (cost[heap[up]] <= cost[i]) break
      heap[k] = heap[up]
      k = up
    }
    heap[k] = i
  }
  const pop = () => {
    const top = heap[0],
      last = heap.pop()!
    if (heap.length) {
      let k = 0
      for (;;) {
        let kid = 2 * k + 1
        if (kid >= heap.length) break
        if (kid + 1 < heap.length && cost[heap[kid + 1]] < cost[heap[kid]]) kid++
        if (cost[heap[kid]] >= cost[last]) break
        heap[k] = heap[kid]
        k = kid
      }
      heap[k] = last
    }
    return top
  }
  for (let i = 0; i < len; i++)
    if (!g.mask[i] && beside(n, i).some((j) => g.mask[j])) {
      cost[i] = 0
      heap.push(i)
      lift(heap.length - 1)
    }
  const settled = new Uint8Array(len)
  while (heap.length) {
    const i = pop()
    if (settled[i]) continue
    settled[i] = 1
    const x = i % n
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) {
        const j = i + dz * n + (wrap(x + dx, n) - x)
        if ((!dx && !dz) || j < 0 || j >= len || !g.mask[j] || settled[j]) continue
        const c =
          cost[i] + (dx && dz ? 1.414 : 1) * (0.5 + 0.3 * g.rise[j] + 5 * g.courses[j] * g.courses[j])
        if (c >= cost[j]) continue
        cost[j] = c
        next[j] = i
        heap.push(j)
        lift(heap.length - 1)
      }
  }
  const bank = new Float32Array(len).fill(99)
  const taken = new Uint8Array(len)
  const sources: number[] = []
  let land = 0
  for (const m of g.mask) land += m
  const wanted = land ? Math.max(1, Math.round(land / 1250)) : 0
  const trials = Math.floor(len / 24)
  for (let trial = 0; trial < trials && sources.length < wanted; trial++) {
    // Look at several places and begin where the way to the sea is longest. Later trials
    // settle for shorter streams, so that small worlds have fresh water too.
    const patience = 1 - trial / trials
    let start = -1
    for (let look = 0; look < 8; look++) {
      const i = Math.floor(random(w) * len),
        z = Math.floor(i / n)
      if (!g.mask[i] || taken[i] || g.rise[i] > 8 || Math.min(z, n * 0.5 - z) < n * 0.065) continue
      if (g.shore[i] >= 5 + 7 * patience && (start < 0 || cost[i] > cost[start])) start = i
    }
    if (start < 0) continue
    const x = start % n,
      z = Math.floor(start / n)
    const apart = 13 + 12 * patience
    if (
      sources.some((i) => {
        const dx = Math.abs((i % n) - x)
        return Math.hypot(Math.min(dx, n - dx), Math.floor(i / n) - z) < apart
      })
    )
      continue
    let course: [number, number][] = []
    const cells: number[] = []
    let joins = false
    for (let i = start, px = x; i !== -1; i = next[i]) {
      // Unwrap longitude, so a river crossing the date line stays one curve.
      px += arc((i % n) - px, n)
      course.push([px, Math.floor(i / n)])
      if (taken[i]) {
        joins = true
        break
      }
      cells.push(i)
    }
    if (course.length < 7 + 11 * patience && !joins) continue
    sources.push(start)
    for (const i of cells) taken[i] = 1
    // Ease the corners of the grid out of the course.
    for (let round = 0; round < 4; round++)
      course = course.map((p, k) =>
        k === 0 || k === course.length - 1
          ? p
          : [
              (course[k - 1][0] + 2 * p[0] + course[k + 1][0]) / 4,
              (course[k - 1][1] + 2 * p[1] + course[k + 1][1]) / 4,
            ]
      )
    // Then let it meander, more in the open middle than at either end.
    const swing = 1.1 + 1.1 * random(w),
      wave = 9 + 6 * random(w),
      phase = random(w) * tau
    course = course.map((p, k) => {
      if (k === 0 || k === course.length - 1) return p
      const [ax, az] = course[k - 1],
        [bx, bz] = course[k + 1],
        gap = Math.hypot(bx - ax, bz - az) || 1
      const sway =
        swing * Math.min(1, k / 5, (course.length - 1 - k) / 5) * Math.sin((tau * k) / wave + phase)
      return [p[0] - ((bz - az) / gap) * sway, p[1] + ((bx - ax) / gap) * sway]
    })
    let run = 0
    for (let k = 1; k < course.length; k++) {
      const [ax, az] = course[k - 1],
        [bx, bz] = course[k]
      const gap = Math.hypot(bx - ax, bz - az),
        parts = Math.max(1, Math.ceil(gap / 0.4))
      for (let q = 0; q < parts; q++) {
        const cx = mix(ax, bx, q / parts),
          cz = mix(az, bz, q / parts)
        run += gap / parts
        // A spring pool, then a stream, then a river up to three tiles across.
        const half = run < 1 ? 1.25 : 0.78 + 0.8 * ramp(8, 46, run)
        for (let dz = -9; dz <= 9; dz++)
          for (let dx = -9; dx <= 9; dx++) {
            const tx = Math.round(cx) + dx,
              tz = Math.round(cz) + dz
            if (tz < 0 || tz >= n / 2) continue
            const i = tz * n + wrap(tx, n)
            bank[i] = Math.min(bank[i], Math.hypot(tx - cx, tz - cz) - half)
          }
      }
    }
  }
  // Slivers of land left inside a river belong to it.
  const dry = Uint8Array.from(g.mask, (m, i) => (m && bank[i] > 0 ? 1 : 0))
  const whole = dry.slice()
  absorb(n, whole, 10)
  const river = new Uint8Array(len)
  for (let i = 0; i < len; i++) river[i] = g.mask[i] && (!dry[i] || !whole[i]) ? 1 : 0
  // Name connected landmasses. Rivers do not divide them.
  const basins = new Int32Array(len),
    queue = new Int32Array(len)
  let count = 0
  for (let i = 0; i < len; i++) {
    if (!g.mask[i] || basins[i]) continue
    basins[i] = ++count
    queue[0] = i
    for (let head = 0, tail = 1; head < tail; head++)
      for (const j of beside(n, queue[head]))
        if (g.mask[j] && !basins[j]) {
          basins[j] = count
          queue[tail++] = j
        }
  }
  // Whole steps at last. Valley floors open out from the water, and lone bumps and pits go.
  const terrain = new Uint8Array(len)
  for (let i = 0; i < len; i++)
    if (g.mask[i] && !river[i])
      terrain[i] = Math.max(1, Math.round(Math.min(g.rise[i], 1.2 + Math.max(0, bank[i] - 0.4) * 0.62)))
  for (let round = 0; round < 3; round++)
    for (let i = 0; i < len; i++) {
      if (!terrain[i]) continue
      const around = beside(n, i)
        .filter((j) => j >= 0 && j < len)
        .map((j) => terrain[j])
      const high = Math.max(...around),
        low = Math.min(...around)
      if (terrain[i] > high) terrain[i] = Math.max(1, high)
      else if (terrain[i] < low) terrain[i] = low
      else if (around.length === 4) {
        // A step one tile wide between two levels reads as a tooth. Side with the majority.
        const same = around.filter((h) => h === terrain[i]).length
        if (same <= 1) {
          const level = around.find((h) => h > 0 && around.filter((o) => o === h).length >= 3)
          if (level) terrain[i] = level
        }
      }
    }
  return { terrain, basins, river, bank }
}

function camps(w: World, coast: Float32Array, basins: Int32Array, bank: Float32Array) {
  const { size: n, seed, population, forest } = w.config
  const rand = () => random(w)
  const safe = (t: Tile) => t.x >= 18 && t.x < n - 18 && t.z >= 18 && t.z < n * 0.5 - 18
  const target = Math.max(1, Math.min(14, Math.ceil(population / 40)))
  const spread = population / target > 80 ? 13 : 10
  // Room for a whole town on dry ground. Water may pass nearby, but never through.
  const fits = (room: number) =>
    w.tiles.filter((t) => {
      const i = t.z * n + t.x
      return (
        t.h >= 2 &&
        t.h <= 6 &&
        safe(t) &&
        t.z > n * 0.102 &&
        t.z < n * 0.398 &&
        coast[i] >= room &&
        bank[i] >= room
      )
    })
  const roomy = fits(6)
  const candidates = roomy.length ? roomy : fits(4)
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
        // A town wants all its ground dry, and fresh water within an easy walk.
        -3.2 * Math.max(0, spread - Math.min(coast[i], bank[i])) +
        2.6 * ramp(24, spread + 1, bank[i]) +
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
    const r = spread
    for (let dz = -r - 4; dz <= r + 4; dz++)
      for (let dx = -r - 4; dx <= r + 4; dx++) {
        const t = w.tiles[(site.z + dz) * n + wrap(site.x + dx, n)]
        if (!t || t.h < 2) continue
        const wild = ramp(r - 1, r + 4, Math.max(Math.abs(dx), Math.abs(dz)) + 0.12 * Math.hypot(dx, dz))
        const was = t.h
        t.h = Math.round(mix(3, t.h, wild))
        // Ground lowered from a frozen height is no longer frozen.
        if (t.h < was && t.biome === 'ice' && t.h < 9) t.biome = 'tundra'
        if (rand() > wild && rand() > forest * 0.08) t.trees = 0
      }
  }
}

export function generatePlanet(w: World) {
  const { size: n, forest, rain, temperature } = w.config
  const ground = sphere(w)
  const { continents, level, weather, groves, shore: coast } = ground
  const { terrain, basins, river, bank } = drainage(w, ground)
  const rand = () => random(w)
  for (let z = 0; z < n / 2; z++) {
    const latitude = Math.abs(0.5 - (z + 0.5) / (n * 0.5)) * 2
    const belt = Math.cos(3 * Math.PI * latitude)
    for (let x = 0; x < n; x++) {
      const i = z * n + x
      const stream = river[i] === 1
      const h = stream ? 0 : terrain[i] || -Math.ceil(clamp((level - continents[i]) * 13, 1, 9))
      // Height chills. The tallest ranges carry ice in any climate.
      const cold =
        latitude +
        0.045 * (h - 4) +
        0.05 * Math.max(0, h - 9) +
        weather[i] * 0.12 -
        (temperature - 19) / 95
      const moisture =
        h <= 0
          ? 1
          : clamp(
              0.5 +
                weather[i] +
                belt * 0.185 +
                (rain - 1) * 0.25 +
                0.3 * clamp(1.2 - bank[i] / 5) +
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
      const coverage = clamp(forest * (moisture - 0.24) * 2.3 * fertility * groves[i])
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
  camps(w, coast, basins, bank)
}
