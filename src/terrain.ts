import * as T from 'three'
import { detailed } from './lod'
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
  face(vertices: number[], nx: number, ny: number, nz: number, c: T.Color, shade?: number[]) {
    const n = this.positions.length / 3
    this.positions.push(...vertices)
    for (let i = 0; i < 4; i++) {
      const l = shade ? shade[i] : 1
      this.normals.push(nx, ny, nz)
      this.colors.push(c.r * l, c.g * l, c.b * l)
    }
    this.indices.push(n, n + 1, n + 2, n, n + 2, n + 3)
  }
  top(x: number, y: number, z: number, s: number, c: T.Color, shade?: number[]) {
    this.face([x - s, y, z - s, x - s, y, z + s, x + s, y, z + s, x + s, y, z - s], 0, 1, 0, c, shade)
  }
  side(x: number, y: number, z: number, dx: number, dz: number, low: number, c: T.Color) {
    const a = x + (dx + dz) / 2,
      b = z + (dz - dx) / 2,
      u = x + (dx - dz) / 2,
      v = z + (dz + dx) / 2
    this.face([a, low, b, a, y, b, u, y, v, u, low, v], dx, 0, dz, c, [0.74, 1, 1, 0.74])
  }
  build() {
    const geo = new T.BufferGeometry()
    geo.setIndex(this.indices)
    geo.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    return geo
  }
}

const cube = new T.BoxGeometry(1, 1, 1)
const daylight = new T.MeshLambertMaterial()
/** Faceted leaves and stone catch the light plane by plane. */
const facets = new T.MeshLambertMaterial({ flatShading: true })
const earth = new T.MeshLambertMaterial({ vertexColors: true })
const plantShapes = {
  box: [cube, daylight],
  leaf: [detailed(new T.IcosahedronGeometry(0.5, 1), new T.IcosahedronGeometry(0.5, 0), 1.7), facets],
  stone: [new T.DodecahedronGeometry(0.5, 0), facets],
  cone: [detailed(new T.ConeGeometry(0.5, 1, 7), new T.ConeGeometry(0.5, 1, 5), 1.7), facets],
  trunk: [
    detailed(new T.CylinderGeometry(0.36, 0.5, 1, 7), new T.CylinderGeometry(0.36, 0.5, 1, 4), 1.7),
    daylight,
  ],
} as const
type PlantShape = keyof typeof plantShapes
const turn = new T.Euler(),
  spin = new T.Quaternion(),
  where = new T.Vector3(),
  size = new T.Vector3()
/** Plants and stones for one chunk, one instance buffer per shape. Positions give the base, not the centre. */
class Blocks {
  parts = new Map<PlantShape, { m: T.Matrix4[]; c: T.Color[] }>()
  add(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: T.Color | number,
    shape: PlantShape = 'box',
    rx = 0,
    rz = 0,
    ry = 0
  ) {
    let list = this.parts.get(shape)
    if (!list) this.parts.set(shape, (list = { m: [], c: [] }))
    const m = new T.Matrix4()
    if (!rx && !rz && !ry) m.makeScale(w, h, d).setPosition(x, y + h * 0.5, z)
    else
      m.compose(where.set(x, y + h * 0.5, z), spin.setFromEuler(turn.set(rx, ry, rz)), size.set(w, h, d))
    list.m.push(m)
    list.c.push(typeof c === 'number' ? color(c) : c)
  }
  build() {
    const g = new T.Group()
    for (const [shape, { m: matrices, c: colors }] of this.parts) {
      const [geometry, material] = plantShapes[shape]
      const m = new T.InstancedMesh(geometry, material, colors.length)
      for (let i = 0; i < m.count; i++) {
        m.setMatrixAt(i, matrices[i])
        m.setColorAt(i, colors[i])
      }
      m.castShadow = m.receiveShadow = true
      g.add(m)
    }
    return g
  }
}
const release = (g: T.Group) => {
  for (const m of g.children) (m as T.InstancedMesh).dispose()
}

/** Broadleaf and conifer trees with rounded, faceted crowns. */
function tree(
  b: Blocks,
  x: number,
  y: number,
  z: number,
  s: number,
  snow: boolean,
  autumn: boolean,
  pine: boolean,
  rand: () => number,
  reduced: boolean
) {
  const light = 0.78 + rand() * 0.44
  const lean = (rand() - 0.5) * 0.12
  if (pine) {
    const base = rand() < 0.4 ? 0x17815a : 0x176752
    const leaf = tint(base, light)
    b.add(x, y, z, 0.16 * s, 0.7 * s, 0.16 * s, 0x5b3a2c, 'trunk')
    const tiers = reduced ? 2 : 4
    for (let i = 0; i < tiers; i++) {
      const k = i / tiers
      const width = (1.15 - 0.75 * k) * s
      const c = leaf
        .clone()
        .lerp(color(0x92c148), 0.12 * i)
        .multiplyScalar(0.72 + 0.1 * i)
      b.add(x, y + (0.32 + k * 1.25) * s, z, width, (0.78 - 0.2 * k) * s, width, c, 'cone', lean, -lean)
      if (snow)
        b.add(x, y + (0.62 + k * 1.25) * s, z, width * 0.55, 0.3 * s, width * 0.55, 0xecf8fa, 'cone')
    }
    return
  }
  const c = tint(
    autumn ? (rand() < 0.5 ? 0xf4a025 : 0xe05f26) : rand() < 0.4 ? 0x8dbc29 : 0x51a638,
    light
  )
  b.add(x, y, z, 0.17 * s, 0.75 * s, 0.17 * s, 0x6b4433, 'trunk', lean, -lean)
  if (!reduced)
    for (const side of [-1, 1])
      b.add(
        x + side * 0.12 * s,
        y + 0.5 * s,
        z,
        0.06 * s,
        0.4 * s,
        0.06 * s,
        0x6b4433,
        'trunk',
        0,
        -side * 0.7
      )
  b.add(x, y + 0.55 * s, z, 1.05 * s, 0.9 * s, 1 * s, c.clone().multiplyScalar(0.72), 'leaf')
  if (reduced) return
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + rand(),
      f = 0.75 + rand() * 0.3
    b.add(
      x + Math.cos(a) * 0.32 * s,
      y + (0.62 + rand() * 0.3) * s,
      z + Math.sin(a) * 0.32 * s,
      0.6 * s * f,
      0.55 * s * f,
      0.6 * s * f,
      c.clone().multiplyScalar(0.8 + 0.25 * f),
      'leaf'
    )
  }
  b.add(
    x,
    y + 1.05 * s,
    z,
    0.7 * s,
    0.55 * s,
    0.68 * s,
    snow ? 0xedf5fa : c.clone().lerp(color(0xffe15a), 0.2),
    'leaf'
  )
}

// Coastal, subtropical woodlands: a leaning ringed trunk and a crown of drooping fronds.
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
  const lean = (rand() > 0.5 ? 1 : -1) * 0.12
  const segments = reduced ? 1 : 3
  for (let i = 0; i < segments; i++) {
    const k = i / segments
    b.add(
      x + lean * height * k,
      y + height * k,
      z,
      s * (0.15 - 0.03 * k),
      height / segments + 0.02,
      s * (0.15 - 0.03 * k),
      i % 2 ? 0xa66c46 : 0x8c5130,
      'trunk',
      0,
      -lean
    )
  }
  const tx = x + lean * height,
    top = y + height
  b.add(tx, top - 0.05 * s, z, 0.22 * s, 0.2 * s, 0.22 * s, 0x5b8a2a, 'leaf')
  const fronds = reduced ? 4 : 7
  for (let i = 0; i < fronds; i++) {
    const a = (i / fronds) * Math.PI * 2 + rand() * 0.4
    const reach = 0.42 * s
    b.add(
      tx + Math.sin(a) * reach,
      top - 0.12 * s,
      z + Math.cos(a) * reach,
      0.22 * s,
      0.06 * s,
      0.85 * s,
      tint(0x72b429, 0.8 + rand() * 0.35),
      'leaf',
      0.35,
      0,
      a
    )
  }
  if (!reduced)
    for (const d of [-1, 1])
      b.add(tx + d * 0.06 * s, top - 0.2 * s, z, 0.1 * s, 0.1 * s, 0.1 * s, 0x6b4a22, 'leaf')
}

function biomeSurface(t: Tile, r: number, snow: boolean) {
  const sand = t.h === 1
  const rock = t.h > 7 && t.h + r * 2 > 8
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
      const snow =
        t.biome === 'ice' ||
        localTemperature(w, t.h, z) < 0 ||
        t.h > 10 + rand() * 2 + Math.max(0, w.temperature - 19) * 0.25
      const c = surface(w, t, overlay, rand(), snow)
      const neighbors = axes.map(([dx, dz]) => tile(w, { x: x + dx, z: z + dz }))
      const heights = neighbors.map((q) => Math.max(0, q?.h ?? 0))
      const shade = heights.map((h, j) => (h > t.h ? 0.71 : (neighbors[j]?.trees ?? 0) > 0 ? 0.93 : 1))
      const occlude = t.trees && !busy[i] && overlay === 'none' ? 0.65 : 1
      g.top(x, y, z, 0.5, c.multiplyScalar(occlude), [
        shade[2] * shade[3],
        shade[2] * shade[1],
        shade[0] * shade[1],
        shade[0] * shade[3],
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
            tint(cliff, 0.8 + rand() * 0.35)
          )
        }
      }
      if (busy[i] || overlay !== 'none') continue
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
          t.biome === 'tundra' || (t.biome !== 'tropic' && (t.h > 4 || rand() > 0.3)),
          rand,
          reduced
        )
      } else if (reduced) continue
      else if (t.biome === 'desert' && !snow && t.h < 8 && rand() < 0.16) {
        // Wind-scoured sandstone and gold striations across the dunes.
        const a = rand() * 0.6 + 0.14
        b.add(x, y, z, a, 0.045, 0.13, 0xf8ca72)
        b.add(x - 0.06, y, z + 0.15, a * 0.58, 0.036, 0.07, 0xffdc87)
      } else if (rand() < 0.09 || t.h > 8) {
        const s = rand() * (t.h > 6 ? 0.63 : 0.27) + 0.09
        b.add(
          x - 0.2,
          y - s * 0.12,
          z - 0.04,
          s,
          s * 0.8,
          s * 0.93,
          snow ? 0xd5ebf8 : t.biome === 'desert' ? 0xb6653c : t.h === 1 ? 0xc0946a : 0x8b8177,
          'stone',
          0,
          0,
          rand() * 3
        )
        b.add(
          x + 0.18,
          y - s * 0.08,
          z + 0.1,
          s * 0.63,
          s * 0.5,
          s * 0.71,
          snow ? 0xf9ffff : 0xae9981,
          'stone',
          0,
          0,
          rand() * 3
        )
      } else if (!snow && t.h > 1 && t.moisture > 0.14 && rand() < 0.55) {
        const flower = rand() < (t.biome === 'steppe' ? 0.1 : 0.24)
        const bright = rand() < 0.6 ? 0xffd63f : rand() < 0.5 ? 0xf7664e : 0xfff6f2
        for (let j = 0; j < 3; j++) {
          const u = x + rand() * 0.66 - 0.33,
            v = z + rand() * 0.66 - 0.33
          b.add(
            u,
            y,
            v,
            0.05,
            rand() * 0.16 + 0.12,
            0.05,
            t.biome === 'steppe' ? 0xdca83e : t.biome === 'tundra' ? 0x879757 : 0x7dba37,
            'cone'
          )
          if (flower) b.add(u, y + 0.15, v, 0.09, 0.07, 0.09, bright, 'leaf')
        }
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
    release(p.plants)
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
    if (!refresh && tag === this.lastKey) return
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
