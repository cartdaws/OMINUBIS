import { generatePlanet } from './planet'
import { clamp, dist, random, tile, type World, type Point } from './model'

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Interpolated lattice fields give independent large and small features.
function noise(seed: number) {
  const lattice = (x: number, z: number) => {
    let h = Math.imul(x, 15485863) ^ Math.imul(z, 32452843) ^ seed
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d)
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b)
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1
  }
  return (x: number, z: number, scale: number) => {
    x /= scale
    z /= scale
    const i = Math.floor(x),
      j = Math.floor(z),
      s = smooth(0, 1, x - i),
      t = smooth(0, 1, z - j)
    return mix(
      mix(lattice(i, j), lattice(i + 1, j), s),
      mix(lattice(i, j + 1), lattice(i + 1, j + 1), s),
      t
    )
  }
}

export function generate(w: World) {
  if (w.config.planet) return generatePlanet(w)
  const { size: n, mountains, forest, water, seed, population } = w.config
  const c = n / 2,
    rand = () => random(w),
    field = noise(w.rng)
  // Compensate for the continuous ocean rim on low-water maps. The target
  // remains approximate because elevation and freshwater channels clip land.
  const radius =
    n *
    Math.sqrt((1 - clamp(water, 0.06, 0.95)) / Math.PI) *
    (1 + (9.7 / n) * clamp((0.4 - water) / 0.25) ** 2)
  const phase = rand() * 6.28
  const side = seed === 'Elysium' || rand() < 0.5 ? 1 : -1
  const angle = Math.PI / 6 + (seed === 'Elysium' ? 0 : (rand() - 0.5) * 1.65)
  const cos = Math.cos(angle),
    sin = Math.sin(angle)
  const peaks = Array.from({ length: 6 }, (_, i) => ({
    x: (i - 2.7) * radius * 0.265 + rand() * 3 - 1.5,
    z: -radius * (0.5 + rand() * 0.25),
    height: (i === 2 ? 20 : i === 3 ? 15 : 7 + rand() * 9) * mountains,
    width: radius * (0.26 + rand() * 0.12),
  }))
  const campRadius = Math.min(9, radius * 0.48)
  const clearings = population || w.config.start === 'village'
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const u = ((x - c) * cos - (z - c) * sin) * side,
        v = (x - c) * sin + (z - c) * cos
      // Nothing finer than a few tiles, which would only be static.
      const rough = field(x, z, 6) * 1.35 + field(x, z, 3.5) * 0.5
      const coast = Math.min(
        radius - Math.hypot(u * 0.94, v * 1.06) + field(x, z, 10) * n * 0.115 + rough * 1.36,
        Math.min(x, z, n - 1 - x, n - 1 - z) * 1.75 - 0.5
      )
      const wild = smooth(campRadius - 1, campRadius + 6, Math.max(Math.abs(x - c), Math.abs(z - c)))
      let mountain = 0
      for (const peak of peaks)
        mountain = Math.max(
          mountain,
          peak.height * clamp(1 - Math.hypot(u - peak.x, v - peak.z) / peak.width)
        )
      const elevation = 3.5 + mountain * 1.2 + mountains * (field(x - 50, z, 10) * 4 + rough * 1.5)
      let h = Math.round(
        mix(
          3,
          Math.min(Math.max(elevation, 1.68), coast * (0.85 + mountain * 0.12) + 0.5),
          clearings ? wild : 1
        )
      )
      const channel =
        radius * 0.47 +
        Math.sin(v * 0.29 + phase) * 2.2 +
        Math.cos(v * 0.56) * 0.72 -
        Math.max(0, v - 7) * 0.45
      const d = Math.abs(u - channel) + field(x, z, 4) * 0.25
      const width = clamp(0.9 + v * 0.03 + field(x, z, 7) * 0.3, 0.78, 2)
      const river = v > -radius * 0.56 && d < width && coast >= 0
      if (river) h = 0
      else if (h > 0 && v > -radius * 0.56)
        h = Math.min(h, Math.max(1, Math.round(1 + (d - width) * 1.25)))
      if (h <= 0 && !river) h = -Math.floor(-coast * 0.65)
      const freshwater = clamp((4 - d) / 4) * (v > -radius * 0.56 ? 1 : 0)
      const moisture = clamp(
        0.51 + 0.2 * field(x + 30, z, 8) + freshwater * 0.35 + (w.config.rain - 1) * 0.23
      )
      const fertility = clamp(
        (0.82 + field(x, z, 8) * 0.26 - 0.075 * Math.max(0, h - 4)) * (h === 1 ? 0.5 : 1)
      )
      const grove = clamp(0.65 + field(x, z - 60, 6) * 0.7 + field(x, z, 3) * 0.26, 0.12, 1.5)
      const trees =
        h > 1 && h < 10 && rand() < forest * grove * (clearings ? 0.07 + 0.8 * wild : 0.77)
          ? 1 + Math.floor(rand() * 2.2)
          : 0
      w.tiles.push({
        x,
        z,
        h,
        trees,
        moisture: h > 0 ? moisture : 1,
        food: h > 0 ? (20 + rand() * 50) * fertility : 0,
        fertility: h > 0 ? fertility : 0,
        river,
      })
    }
  const name = () =>
    ['High', 'Rose', 'Star', 'Alder', 'Oaken', 'Haven', 'Lark', 'Silver', 'Elden', 'Moss'][
      Math.floor(rand() * 10)
    ] +
    ['hold', 'wood', 'fall', 'shore', 'spire', 'ford', 'mere', 'crest', 'brook'][Math.floor(rand() * 9)]
  function camp(p: Point) {
    w.villages.push({
      id: w.nextId++,
      x: p.x,
      z: p.z,
      name: seed === 'Elysium' && !w.villages.length ? 'Eldenwood' : name(),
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
  }
  const origin = tile(w, { x: c, z: c })!
  camp(origin.h > 0 ? origin : (w.tiles.find((t) => t.h > 0) ?? origin))
  const requested = Math.min(8, Math.ceil(population / 120))
  for (let i = 0; w.villages.length < requested && i < 1200; i++) {
    const t = w.tiles[Math.floor(rand() * w.tiles.length)]
    if (t.h < 2 || t.h > 5 || w.villages.some((v) => dist(t, v) < 16)) continue
    const near = w.tiles.filter((q) => dist(q, t) < 6)
    if (near.filter((q) => q.h > 0 && Math.abs(q.h - t.h) <= 2).length < 95) continue
    for (const q of near) if (q.h > 0 && dist(q, t) < 5) q.h = t.h
    camp(t)
  }
}
