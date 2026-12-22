import * as T from 'three'
import { clearance } from './sight'
import { pixelated } from './pixels'
import { RISE, clamp, tile, hash, wrap, type World, type Tile, type Point } from './model'
import { localTemperature } from './sim'

export type Overlay = 'none' | 'moisture' | 'fertility' | 'food'
const color = (hex: number) => new T.Color(hex)
const tint = (hex: number, lightness: number) => color(hex).multiplyScalar(lightness)
const axes = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
]

// Emit only exposed surfaces on cliffs. Each corner can have its own occlusion.
class GroundBatch {
  positions: number[] = []
  colors: number[] = []
  normals: number[] = []
  indices: number[] = []
  /** The turf above a face, and how far below it each corner lies. */
  turf: number[] = []
  drop: number[] = []
  face(
    vertices: number[],
    nx: number,
    ny: number,
    nz: number,
    c: T.Color,
    shade?: number[],
    turf?: T.Color
  ) {
    const n = this.positions.length / 3
    this.positions.push(...vertices)
    const top = turf ? Math.max(vertices[1], vertices[4]) : 0
    for (let i = 0; i < 4; i++) {
      const l = shade ? shade[i] : 1
      this.turf.push(turf ? turf.r : 0, turf ? turf.g : 0, turf ? turf.b : 0)
      this.drop.push(turf ? top - vertices[i * 3 + 1] : 9)
      this.normals.push(nx, ny, nz)
      this.colors.push(c.r * l, c.g * l, c.b * l)
    }
    this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  top(x: number, y: number, z: number, s: number, c: T.Color, shade?: number[]) {
    this.face([x - s, y, z - s, x - s, y, z + s, x + s, y, z + s, x + s, y, z - s], 0, 1, 0, c, shade)
  }
  side(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    low: number,
    c: T.Color,
    turf?: T.Color
  ) {
    const a = x + (dx + dz) / 2,
      b = z + (dz - dx) / 2,
      u = x + (dx - dz) / 2,
      v = z + (dz + dx) / 2
    this.face([a, low, b, a, y, b, u, y, v, u, low, v], dx, 0, dz, c, [0.74, 1, 1, 0.74], turf)
  }
  build() {
    const geo = new T.BufferGeometry()
    geo.setIndex(this.indices)
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geo.setAttribute('turf', new T.Float32BufferAttribute(this.turf, 3))
    geo.setAttribute('drop', new T.Float32BufferAttribute(this.drop, 1))
    return geo
  }
}

const cube = new T.BoxGeometry(1, 1, 1)
const daylight = pixelated(new T.MeshLambertMaterial(), {
  strength: 0.42,
  still: true,
  leaves: true,
})
const earth = pixelated(new T.MeshLambertMaterial({ vertexColors: true }), { strength: 0.3, turf: true })
class Blocks {
  matrices: T.Matrix4[] = []
  colors: T.Color[] = []
  add(x: number, y: number, z: number, w: number, h: number, d: number, c: T.Color | number) {
    this.matrices.push(new T.Matrix4().makeScale(w, h, d).setPosition(x, y + h * 0.5, z))
    this.colors.push(typeof c === 'number' ? color(c) : c)
  }
  build() {
    const m = new T.InstancedMesh(cube, daylight, this.colors.length)
    for (let i = 0; i < m.count; i++) {
      m.setMatrixAt(i, this.matrices[i])
      m.setColorAt(i, this.colors[i])
    }
    m.castShadow = m.receiveShadow = true
    return m
  }
}

function tree(
  b: Blocks,
  x: number,
  y: number,
  z: number,
  s: number,
  snow: boolean,
  autumn: boolean,
  spring: boolean,
  pine: boolean,
  rand: () => number,
  reduced: boolean
) {
  const light = 0.78 + rand() * 0.44
  // Among the broadleaves stand birches and, now and then, a tree in blossom.
  const kind = pine || snow ? 0 : rand()
  const birch = kind > 0.8 && kind < 0.965,
    blossom = spring && kind >= 0.95
  b.add(x, y, z, 0.15 * s, 0.72 * s, 0.15 * s, birch ? 0xe9e2d2 : 0x654033)
  if (birch && !reduced)
    for (let i = 0; i < 3; i++)
      b.add(
        x + (i % 2 ? 0.01 : -0.01),
        y + (0.1 + i * 0.17) * s,
        z,
        0.156 * s,
        0.03 * s,
        0.156 * s,
        0x4a4541
      )
  if (reduced) {
    const c = pine ? 0x216953 : autumn ? 0xe05f26 : 0x5e9e21
    b.add(x, y + 0.37 * s, z, s, 0.74 * s, s, tint(c, light))
    b.add(
      x,
      y + 1.11 * s,
      z,
      0.72 * s,
      0.48 * s,
      0.72 * s,
      snow ? 0xe8faff : tint(pine ? 0x458644 : c, 1.1 * light)
    )
    if (pine) b.add(x, y + 1.58 * s, z, 0.36 * s, 0.42 * s, 0.36 * s, snow ? 0xffffff : 0x82a945)
    return
  }
  if (pine) {
    const base = rand() < 0.4 ? 0x17815a : 0x176752
    const leaf = tint(base, light)
    for (let i = 0; i < 4; i++) {
      const width = (1.03 - 0.205 * i) * s
      const bottom = y + (0.4 + i * 0.35) * s
      const c = leaf
        .clone()
        .lerp(color(0x92c148), 0.047 * i * i)
        .multiplyScalar(0.68 + 0.107 * i)
      b.add(x, bottom, z, width, 0.37 * s, width, c)
      if (i < 3) {
        b.add(x, bottom + 0.04 * s, z, width * 1.27, 0.24 * s, width * 0.56, c)
        b.add(x, bottom + 0.04 * s, z, width * 0.56, 0.24 * s, width * 1.27, c)
      }
      if (snow) b.add(x, bottom + 0.3 * s, z, width * 0.98, 0.095 * s, width * 0.98, 0xecf8fa)
    }
    b.add(x, y + 1.8 * s, z, 0.18 * s, 0.26 * s, 0.18 * s, snow ? 0xffffff : 0x80ac46)
  } else {
    const c = tint(
      blossom
        ? 0xf3a6c0
        : birch
          ? autumn
            ? 0xf7c62f
            : 0xa9cc4a
          : autumn
            ? rand() < 0.5
              ? 0xf4a025
              : 0xe05f26
            : rand() < 0.4
              ? 0x8dbc29
              : 0x51a638,
      light
    )
    b.add(x, y + 0.56 * s, z, 1.05 * s, 0.86 * s, 0.98 * s, c.clone().multiplyScalar(0.67))
    for (let i = 0; i < 4; i++) {
      const f = 0.68 + rand() * 0.28
      const d = i % 2 === 0 ? 1 : -1
      b.add(
        x + d * s * 0.38,
        y + f * s,
        z + (i < 2 ? 1 : -1) * s * 0.28,
        0.63 * s,
        0.5 * s,
        0.8 * s,
        c.clone().multiplyScalar(f)
      )
    }
    b.add(
      x,
      y + 1.25 * s,
      z,
      0.88 * s,
      0.43 * s,
      0.82 * s,
      snow ? 0xedf5fa : c.clone().lerp(color(blossom ? 0xfff0f4 : 0xffe15a), 0.23)
    )
  }
}

// Coastal, subtropical woodlands have tall narrow trunks and stepped fronds.
// Keep one solid silhouette in the distance, adding leaflets only up close.
function palm(
  b: Blocks,
  x: number,
  y: number,
  z: number,
  s: number,
  rand: () => number,
  reduced: boolean
) {
  const height = s * (1.12 + rand() * 0.5)
  const lift = y + height
  const offset = rand() > 0.5 ? 0.09 : -0.09
  b.add(x, y, z, s * 0.14, height * 0.57, s * 0.14, 0x8c5130)
  b.add(x + offset, y + height * 0.55, z, s * 0.13, height * 0.47, s * 0.13, 0xa66c46)
  b.add(x + offset, lift, z, 0.75 * s, 0.21 * s, 0.72 * s, 0x478536)
  b.add(x + offset, lift + 0.17 * s, z, 0.5 * s, 0.17 * s, 0.41 * s, 0x9bc933)
  for (const [dx, dz] of axes) {
    const f = 0.4 * s
    b.add(
      x + offset + dx * f,
      lift + 0.07 * s,
      z + dz * f,
      (0.28 + 0.4 * Math.abs(dx)) * s,
      0.17 * s,
      (0.28 + 0.4 * Math.abs(dz)) * s,
      tint(0x72b429, 0.83 + rand() * 0.32)
    )
    if (!reduced)
      b.add(
        x + offset + dx * f * 1.75,
        lift - 0.1 * s,
        z + dz * f * 1.75,
        0.2 * s,
        0.2 * s,
        0.2 * s,
        0x3c982e
      )
  }
}

const petals = [0xffd63f, 0xf7664e, 0xfff6f2, 0x8f7bf0, 0xf58ac2]
/** Low growth on one open tile: blades of grass in uneven clumps, and sometimes flowers of one kind. */
function meadow(b: Blocks, x: number, y: number, z: number, t: Tile, rand: () => number) {
  const dry = t.biome === 'steppe'
  const green = dry
    ? 0xd9ab45
    : t.biome === 'tundra'
      ? 0x8b9a5c
      : t.biome === 'tropic'
        ? 0x4faf3c
        : 0x79b83a
  const clumps = 1 + Math.floor(rand() * 2)
  for (let i = 0; i < clumps; i++) {
    const u = x + rand() * 0.72 - 0.36,
      v = z + rand() * 0.72 - 0.36
    const tall = (dry ? 0.2 : 0.13) + rand() * 0.13
    for (let j = 0; j < 3; j++)
      b.add(
        u + (j % 2 ? 0.055 : -0.03) + rand() * 0.03,
        y,
        v + (j > 1 ? 0.055 : -0.03) + rand() * 0.03,
        0.04,
        tall * (0.5 + rand() * 0.6),
        0.04,
        tint(green, 0.78 + rand() * 0.4)
      )
  }
  if (rand() > (dry ? 0.12 : 0.27)) return
  const bright = petals[Math.floor(rand() * petals.length)]
  for (let i = 0; i < 2 + rand() * 2; i++) {
    const u = x + rand() * 0.7 - 0.35,
      v = z + rand() * 0.7 - 0.35,
      stem = 0.12 + rand() * 0.09
    b.add(u, y, v, 0.028, stem, 0.028, 0x4f8f35)
    b.add(u, y + stem, v, 0.12, 0.034, 0.045, bright)
    b.add(u, y + stem, v, 0.045, 0.034, 0.12, bright)
    b.add(u, y + stem + 0.02, v, 0.044, 0.034, 0.044, bright === 0xffd63f ? 0xc9781f : 0xffd34a)
  }
}
function cactus(b: Blocks, x: number, y: number, z: number, s: number, rand: () => number) {
  const c = tint(0x4f8f45, 0.85 + rand() * 0.3)
  b.add(x, y, z, 0.2, 0.75 * s, 0.2, c)
  const side = rand() < 0.5 ? 1 : -1
  b.add(x + 0.18 * side, y + 0.3 * s, z, 0.2, 0.12, 0.13, c)
  b.add(x + 0.25 * side, y + 0.36 * s, z, 0.13, 0.26 * s, 0.13, c)
  if (rand() < 0.6) {
    b.add(x - 0.17 * side, y + 0.44 * s, z, 0.18, 0.1, 0.12, c)
    b.add(x - 0.22 * side, y + 0.48 * s, z, 0.12, 0.2 * s, 0.12, c)
  }
  if (rand() < 0.4) b.add(x, y + 0.75 * s, z, 0.09, 0.06, 0.09, 0xf2699a)
}
/** Reeds and rushes where a low shore meets the water. */
function reeds(b: Blocks, x: number, y: number, z: number, rand: () => number) {
  for (let i = 0; i < 5; i++) {
    const u = x + rand() * 0.8 - 0.4,
      v = z + rand() * 0.8 - 0.4,
      tall = 0.3 + rand() * 0.3
    b.add(u, y, v, 0.035, tall, 0.035, tint(0x7da344, 0.8 + rand() * 0.4))
    if (rand() < 0.5) b.add(u, y + tall - 0.02, v, 0.06, 0.13, 0.06, 0x7a4a2a)
  }
}
function toadstools(b: Blocks, x: number, y: number, z: number, rand: () => number) {
  const red = rand() < 0.6
  for (let i = 0; i < 2 + rand() * 2; i++) {
    const u = x + rand() * 0.6 - 0.3,
      v = z + rand() * 0.6 - 0.3,
      s = 0.7 + rand() * 0.7
    b.add(u, y, v, 0.05 * s, 0.1 * s, 0.05 * s, 0xf3e6cf)
    b.add(u, y + 0.09 * s, v, 0.16 * s, 0.06 * s, 0.16 * s, red ? 0xd23b2b : 0xa9774a)
    b.add(u, y + 0.15 * s, v, 0.1 * s, 0.03 * s, 0.1 * s, red ? 0xf6ede2 : 0xc08f5e)
  }
}

function biomeSurface(t: Tile, r: number, snow: boolean) {
  const sand = t.h === 1
  const rock = t.h > 7
  if (snow || t.biome === 'ice') return tint(t.biome === 'ice' ? 0xd7f4ff : 0xeffbff, 0.91 + 0.1 * r)
  if (sand)
    return tint(
      t.biome === 'tropic' ? 0xffedae : t.biome === 'tundra' ? 0xc3b084 : 0xffdb89,
      0.91 + 0.12 * r
    )
  if (rock) return tint(t.biome === 'desert' ? 0xcb8652 : 0x9c9087, 0.86 + 0.2 * r)
  const drought = clamp(1 - t.moisture * 3.4)
  const swatch = {
    desert: [0xfbd37c, 0xd5934e, 0xd69147],
    steppe: [0xd9c24e, 0x94b350, 0xca8b3a],
    forest: [0x92b735, 0x58a346, 0xb98c49],
    grass: [0xb7ce46, 0x70b63a, 0xc6924b],
    tundra: [0xb9b276, 0x699679, 0x946c4a],
    tropic: [0x90bc32, 0x32ae4a, 0xae883e],
    ice: [0xecffff, 0xd7f4ff, 0xecffff],
  }[t.biome ?? 'grass']
  const wet =
    t.biome === 'desert'
      ? clamp(0.28 + 0.18 * Math.sin(0.65 * t.x + 0.83 * t.z) + 0.18 * (1 - t.moisture))
      : clamp(t.fertility * 0.5 + t.moisture * 0.48)
  return color(swatch[0])
    .lerp(color(swatch[1]), wet)
    .lerp(color(swatch[2]), drought * (t.biome === 'desert' ? 0.32 : 1))
    .multiplyScalar(0.88 + 0.18 * r)
}

function surface(w: World, t: Tile, overlay: Overlay, r: number, snow: boolean) {
  if (overlay !== 'none') {
    const v = overlay === 'food' ? t.food / 100 : t[overlay]
    return color(0xc94929)
      .lerp(color(0xffcf50), clamp(v * 2))
      .lerp(color(overlay === 'moisture' ? 0x0e83f0 : 0x0ca770), clamp(v * 2 - 1))
  }
  if (w.config.planet) return biomeSurface(t, r, snow)
  const sand = t.h === 1
  const rock = t.h > 7 && t.h + r * 2 > 8
  const green = color(0xb7ce46)
    .lerp(color(0x67b338), t.fertility * 0.93)
    .lerp(color(0x4c9b52), clamp((t.moisture - 0.47) * 1.8))
  const brown = color(0xc6924b)
  const c = snow
    ? color(0xeffbff)
    : sand
      ? color(0xffde87)
      : rock
        ? color(0x9c9286)
        : green.lerp(brown, clamp(1 - t.moisture * 3.4))
  return c.multiplyScalar(0.88 + 0.17 * r)
}

const CHUNK = 16
function patch(
  w: World,
  startX: number,
  startZ: number,
  busy: Uint8Array,
  overlay: Overlay,
  reduced: boolean
) {
  const g = new GroundBatch(),
    b = new Blocks(),
    n = w.config.size
  let seed = hash(w.config.seed)
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const baseSeed = seed
  const season = Math.floor(w.day / 30) % 4
  for (let z = startZ; z < Math.min(n, startZ + CHUNK); z++)
    for (let x = startX; x < Math.min(n, startX + CHUNK); x++) {
      const i = z * n + x,
        t = w.tiles[i]
      if (t.h <= 0) continue
      seed = (baseSeed ^ Math.imul(0xb5297a4d, i)) >>> 0
      const y = t.h * RISE
      const autumn = season === (w.config.planet && z >= n / 4 ? 0 : 2)
      // Lava cools black. Burned ground greens over in most of two years.
      const charred = t.burnt === undefined ? 0 : clamp(1 - (w.day - t.burnt) / 216)
      const snow =
        !(charred > 0.3 || t.lava !== undefined) &&
        (t.biome === 'ice' ||
          localTemperature(w, t.h, z, x) < 0 ||
          t.h > 10.6 + rand() * 0.5 + Math.max(0, w.temperature - 19) * 0.25)
      const c = surface(w, t, overlay, rand(), snow)
      if (overlay === 'none' && t.lava !== undefined)
        c.setHex(0x33292a).multiplyScalar(0.85 + 0.3 * rand())
      else if (overlay === 'none' && charred) c.lerp(color(0x2c2724), 0.82 * charred)
      const neighbors = axes.map(([dx, dz]) => tile(w, { x: x + dx, z: z + dz }))
      const heights = neighbors.map((q) => Math.max(0, q?.h ?? 0))
      // Light is lost in corners: each corner is darkened by the three blocks that meet there.
      const block = (dx: number, dz: number) => {
        const q = tile(w, { x: x + dx, z: z + dz })
        return !q ? 0 : q.h > t.h ? 1 : q.trees && q.h === t.h ? 0.35 : 0
      }
      const corner = (dx: number, dz: number) => {
        const a = block(dx, 0),
          b = block(0, dz)
        return 1 - 0.17 * (a + b + (a === 1 && b === 1 ? 1 : block(dx, dz)))
      }
      const occlude = t.trees && !busy[i] && overlay === 'none' ? 0.65 : 1
      g.top(x, y, z, 0.5, c.multiplyScalar(occlude), [
        corner(-1, -1),
        corner(-1, 1),
        corner(1, 1),
        corner(1, -1),
      ])
      for (let dir = 0; dir < 4; dir++) {
        const [dx, dz] = axes[dir],
          low = heights[dir]
        if (low >= t.h) continue
        const lip = y - 0.13
        g.side(x, y, z, dx, dz, lip, c)
        for (let h = t.h; h > low; h--) {
          const cliff =
            t.biome === 'ice'
              ? h % 3
                ? 0x91cce0
                : 0x79afce
              : t.biome === 'desert'
                ? h % 3
                  ? 0xc6844e
                  : 0x9e4e32
                : t.biome === 'tundra'
                  ? 0x8b8474
                  : h > 4
                    ? 0x84736c
                    : h >= 2
                      ? 0xab7547
                      : 0xf4c67a
          g.side(
            x,
            h === t.h ? lip : h * RISE,
            z,
            dx,
            dz,
            (h - 1) * RISE - 0.001,
            tint(cliff, 0.8 + rand() * 0.35),
            h === t.h ? c : undefined
          )
        }
      }
      if (busy[i] || overlay !== 'none') continue
      if (t.lava !== undefined) continue
      if (charred > 0.25 && !t.trees) {
        // Black stumps where a wood stood.
        if (rand() < 0.42)
          b.add(
            x + rand() * 0.5 - 0.25,
            y,
            z + rand() * 0.5 - 0.25,
            0.11,
            0.2 + rand() * 0.5,
            0.11,
            0x211c1a
          )
        continue
      }
      if (t.trees) {
        if (t.biome === 'tropic' && !snow && t.h <= 4 && rand() < 0.53) {
          palm(b, x, y, z, 0.67 + t.trees * 0.17 + rand() * 0.21, rand, reduced)
          continue
        }
        tree(
          b,
          x + rand() * 0.26 - 0.13,
          y,
          z + rand() * 0.26 - 0.13,
          0.53 + t.trees * 0.21 + rand() * 0.36,
          snow,
          autumn && t.biome !== 'tropic',
          // The south has its spring while the north has its autumn.
          season === (w.config.planet && z >= n / 4 ? 2 : 0),
          t.biome === 'tundra' || (t.biome !== 'tropic' && (t.h > 4 || rand() > 0.3)),
          rand,
          reduced
        )
      } else if (reduced) continue
      else if (t.biome === 'desert' && !snow && t.h > 1 && t.h < 6 && rand() < 0.035)
        cactus(b, x + rand() * 0.3 - 0.15, y, z + rand() * 0.3 - 0.15, 0.8 + rand() * 0.6, rand)
      else if (
        !snow &&
        t.h === 1 &&
        t.moisture > 0.35 &&
        t.biome !== 'desert' &&
        neighbors.some((q) => q && q.h <= 0) &&
        rand() < 0.16
      )
        reeds(b, x, y, z, rand)
      else if (!snow && t.h > 1 && t.moisture > 0.3 && neighbors.some((q) => q?.trees) && rand() < 0.09)
        toadstools(b, x, y, z, rand)
      else if (t.biome === 'desert' && !snow && t.h < 8 && rand() < 0.16) {
        // Wind-scoured sandstone and gold striations across the dunes.
        const a = rand() * 0.6 + 0.14
        b.add(x, y, z, a, 0.045, 0.13, 0xf8ca72)
        b.add(x - 0.06, y, z + 0.15, a * 0.58, 0.036, 0.07, 0xffdc87)
      } else if (rand() < (t.h > 8 ? 0.2 : 0.09)) {
        const s = rand() * (t.h > 6 ? 0.63 : 0.27) + 0.09
        b.add(
          x - 0.2,
          y,
          z - 0.04,
          s,
          s * 0.71,
          s * 0.93,
          snow ? 0xd5ebf8 : t.biome === 'desert' ? 0xb6653c : t.h === 1 ? 0xc0946a : 0x8b8177
        )
        b.add(x + 0.18, y, z + 0.1, s * 0.63, s * 0.41, s * 0.71, snow ? 0xf9ffff : 0xae9981)
      } else if (!snow && t.h > 1 && t.moisture > 0.14 && rand() < 0.55) {
        meadow(b, x, y, z, t, rand)
      }
    }
  const ground = new T.Mesh(g.build(), earth)
  ground.receiveShadow = true
  ground.castShadow = true
  return { ground, plants: b.build() }
}

// Intersect each orthographic corner ray with sea level and the highest
// possible terrain. Padding keeps the next row of relief loaded during pans.
function bounds(n: number, center?: Point, level = 1, camera?: T.OrthographicCamera) {
  if (!center) return [0, n - 1, 0, n - 1]
  const radius = 52 / Math.max(0.65, level) + 8
  let west = center.x - radius,
    east = center.x + radius,
    north = center.z - radius,
    south = center.z + radius
  if (camera) {
    west = north = Infinity
    east = south = -Infinity
    const v = new T.Vector3()
    const dir = camera.getWorldDirection(new T.Vector3())
    for (const u of [-1, 1])
      for (const t of [-1, 1]) {
        v.set(u, t, -1).unproject(camera)
        for (const h of [0, 25 * RISE]) {
          const d = (h - v.y) / Math.min(-0.25, dir.y)
          const x = v.x + d * dir.x,
            z = v.z + d * dir.z
          west = Math.min(west, x - 3)
          east = Math.max(east, x + 3)
          north = Math.min(north, z - 3)
          south = Math.max(south, z + 3)
        }
      }
  }
  return [west, east, Math.max(0, north), Math.min(n / 2 - 1, south)].map(
    (p) => Math.floor(p / CHUNK) * CHUNK
  )
}

type Chunk = ReturnType<typeof patch> & { key: number }
export class Terrain {
  /** Leave the land as it was drawn, until a disaster on its way has struck. */
  hold = false
  /** How much of a line, 0 to 1, stays clear of trees and rocks. */
  clear(from: T.Vector3, to: T.Vector3, margin: number) {
    let best = 1
    for (const { plants } of this.chunks.values())
      best = Math.min(best, clearance(plants, from, to, margin, plants.position.x))
    return best
  }
  group = new T.Group()
  grounds: T.Mesh[] = []
  private chunks = new Map<number, Chunk>()
  private lastWorld?: World
  private lastKey = ''
  private busy = new Uint8Array()
  private readonly frustum = new T.Frustum()
  private readonly transform = new T.Matrix4()
  private readonly volume = new T.Box3()
  private readonly visible = new Set<number>()
  private evict(id: number, p: Chunk) {
    this.group.remove(p.ground, p.plants)
    p.ground.geometry.dispose()
    p.plants.dispose()
    this.chunks.delete(id)
  }
  update(
    w: World,
    overlay: Overlay,
    reduced: boolean,
    center?: Point,
    level = 1,
    camera?: T.OrthographicCamera
  ) {
    const n = w.config.size
    const planet = w.config.planet
    const height = planet ? n / 2 : n
    const focus = planet ? (center ?? w.villages[0] ?? { x: n / 2, z: n / 4 }) : undefined
    const [west, east, north, south] = bounds(n, focus, level, camera)
    const refresh = this.lastWorld !== w
    // Use a padded volume so that trees and shadows at the camera edge stay
    // resident. Work scales with the camera footprint even on a large globe.
    const clip = planet && camera
    if (clip)
      this.frustum.setFromProjectionMatrix(
        this.transform.multiplyMatrices(clip.projectionMatrix, clip.matrixWorldInverse)
      )
    this.visible.clear()
    let shape = 0
    for (let z = north; z <= south; z += CHUNK)
      for (let x = west; x <= east; x += CHUNK) {
        if (clip) {
          this.volume.min.set(x - 3, 0, z - 3)
          this.volume.max.set(x + CHUNK + 3, 25 * RISE + 3, z + CHUNK + 3)
          if (!this.frustum.intersectsBox(this.volume)) continue
        }
        const id = z * n * 4 + x
        this.visible.add(id)
        shape = Math.imul(shape ^ id, 16777619)
      }
    const season = Math.floor(w.day / 30) % 4
    const lod = planet ? (level < 0.85 ? 2 : level < 1.4 ? 1 : 0) : 0
    const tag = [
      w.terrainVersion,
      w.structuresVersion,
      Math.floor(w.day / (overlay === 'none' ? 9 : 2)),
      w.temperature,
      overlay,
      reduced,
      season,
      west,
      east,
      north,
      south,
      lod,
      shape,
    ].join('/')
    if (!refresh && (tag === this.lastKey || (this.hold && this.chunks.size))) return
    this.lastWorld = w
    this.lastKey = tag
    if (refresh) {
      for (const [id, p] of this.chunks) this.evict(id, p)
      this.busy = new Uint8Array(w.tiles.length)
    }
    const busy = this.busy
    busy.fill(0)
    for (const v of w.villages)
      for (const p of v.roads)
        busy[Math.round(p.z) * n + (planet ? wrap(Math.round(p.x), n) : Math.round(p.x))] = 1
    for (const b of w.buildings)
      for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) busy[(b.z + i) * n + (planet ? wrap(b.x + j, n) : b.x + j)] = 1

    const live = new Set<number>()
    // Chunks straddling longitude ±180° use the canonical tiles but draw at
    // their unwrapped coordinates, so the seam is also traversable by picking.
    for (let z = north; z <= south; z += CHUNK)
      for (let unwrapped = west; unwrapped <= east; unwrapped += CHUNK) {
        const id = z * n * 4 + unwrapped
        if (!this.visible.has(id)) continue
        const x = planet ? wrap(unwrapped, n) : unwrapped
        const coarse =
          reduced ||
          lod === 2 ||
          !!(
            focus &&
            lod === 1 &&
            Math.hypot(unwrapped + CHUNK / 2 - focus.x, z + CHUNK / 2 - focus.z) > 30
          )
        let key = hash(overlay + String(coarse) + season)
        let anyLand = false
        for (let j = Math.max(0, z - 1); j <= Math.min(z + CHUNK, height - 1); j++)
          for (
            let i = planet ? x - 1 : Math.max(0, x - 1);
            i <= (planet ? x + CHUNK : Math.min(x + CHUNK, n - 1));
            i++
          ) {
            const k = j * n + (planet ? wrap(i, n) : i),
              t = w.tiles[k]
            if (t.h <= 0) continue
            anyLand ||= j >= z && j < z + CHUNK && i >= x && i < x + CHUNK
            const climate =
              overlay === 'none'
                ? Math.round(clamp(0.3 - t.moisture) * 3)
                : Math.floor(t[overlay] * (overlay === 'food' ? 0.08 : 8))
            const packed =
              t.h * 64 +
              t.trees * 4 +
              busy[k] +
              (localTemperature(w, t.h, t.z, t.x) < 0 ? 2 : 0) +
              climate * 4096 +
              (t.lava === undefined ? 0 : 1 << 20) +
              (t.burnt === undefined ? 0 : (1 + Math.min(9, Math.floor((w.day - t.burnt) / 24))) << 21) +
              (t.biome ? hash(t.biome) : 0)
            key = Math.imul(key ^ packed ^ k, 16777619)
          }
        if (!anyLand) continue
        live.add(id)
        const last = this.chunks.get(id)
        if (last?.key === key) continue
        if (last) this.evict(id, last)
        const next = patch(w, x, z, busy, overlay, coarse)
        next.ground.position.x = next.plants.position.x = unwrapped - x
        this.chunks.set(id, { ...next, key })
        this.group.add(next.ground, next.plants)
      }
    for (const [id, p] of this.chunks) if (!live.has(id)) this.evict(id, p)
    this.grounds = [...this.chunks.values()].map((p) => p.ground)
  }
}
