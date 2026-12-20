import * as T from 'three'
import { RISE, clamp, tile, hash, type World, type Tile } from './model'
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
const earth = new T.MeshLambertMaterial({ vertexColors: true })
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
  pine: boolean,
  rand: () => number,
  reduced: boolean
) {
  b.add(x, y, z, 0.14 * s, 0.72 * s, 0.14 * s, 0x654033)
  const light = 0.78 + rand() * 0.44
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
      autumn ? (rand() < 0.5 ? 0xf4a025 : 0xe05f26) : rand() < 0.4 ? 0x8dbc29 : 0x51a638,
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
      snow ? 0xedf5fa : c.clone().lerp(color(0xffe15a), 0.23)
    )
  }
}

function surface(w: World, t: Tile, overlay: Overlay, r: number, snow: boolean) {
  if (overlay !== 'none') {
    const v = overlay === 'food' ? t.food / 100 : t[overlay]
    return color(0xc94929)
      .lerp(color(0xffcf50), clamp(v * 2))
      .lerp(color(overlay === 'moisture' ? 0x0e83f0 : 0x0ca770), clamp(v * 2 - 1))
  }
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
  const autumn = Math.floor(w.day / 30) % 4 === 2
  for (let z = startZ; z < Math.min(n, startZ + CHUNK); z++)
    for (let x = startX; x < Math.min(n, startX + CHUNK); x++) {
      const i = z * n + x,
        t = w.tiles[i]
      if (t.h <= 0) continue
      seed = (baseSeed ^ Math.imul(0xb5297a4d, i)) >>> 0
      const y = t.h * RISE
      const snow =
        localTemperature(w, t.h) < 0 || t.h > 10 + rand() * 2 + Math.max(0, w.temperature - 19) * 0.25
      const c = surface(w, t, overlay, rand(), snow)
      const heights = axes.map(([dx, dz]) => Math.max(0, tile(w, { x: x + dx, z: z + dz })?.h ?? 0))
      const shade = heights.map((h, j) =>
        h > t.h ? 0.71 : (w.tiles[(z + axes[j][1]) * n + x + axes[j][0]]?.trees ?? 0) > 0 ? 0.93 : 1
      )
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
          const cliff = h > 4 ? 0x84736c : h >= 2 ? 0xab7547 : 0xf4c67a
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
        tree(
          b,
          x + rand() * 0.26 - 0.13,
          y,
          z + rand() * 0.26 - 0.13,
          0.53 + t.trees * 0.21 + rand() * 0.36,
          snow,
          autumn,
          t.h > 4 || rand() > 0.3,
          rand,
          reduced
        )
      } else if (reduced) continue
      else if (rand() < 0.09 || t.h > 8) {
        const s = rand() * (t.h > 6 ? 0.63 : 0.27) + 0.09
        b.add(
          x - 0.2,
          y,
          z - 0.04,
          s,
          s * 0.71,
          s * 0.93,
          snow ? 0xd5ebf8 : t.h === 1 ? 0xc0946a : 0x8b8177
        )
        b.add(x + 0.18, y, z + 0.1, s * 0.63, s * 0.41, s * 0.71, snow ? 0xf9ffff : 0xae9981)
      } else if (!snow && t.h > 1 && t.moisture > 0.14 && rand() < 0.55) {
        const flower = rand() < 0.24
        const bright = rand() < 0.6 ? 0xffd63f : rand() < 0.5 ? 0xf7664e : 0xfff6f2
        for (let j = 0; j < 3; j++) {
          const u = x + rand() * 0.66 - 0.33,
            v = z + rand() * 0.66 - 0.33
          b.add(u, y, v, 0.1, rand() * 0.1 + 0.08, 0.1, 0x7dba37)
          if (flower) b.add(u, y + 0.15, v, 0.095, 0.08, 0.095, bright)
        }
      }
    }
  const ground = new T.Mesh(g.build(), earth)
  ground.receiveShadow = true
  ground.castShadow = true
  return { ground, plants: b.build() }
}

export class Terrain {
  group = new T.Group()
  grounds: T.Mesh[] = []
  private chunks = new Map<number, ReturnType<typeof patch> & { key: number }>()
  private lastWorld?: World
  private lastKey = ''
  update(w: World, overlay: Overlay, reduced: boolean) {
    const n = w.config.size
    const refresh = this.lastWorld !== w
    const tag = [
      w.terrainVersion,
      w.structuresVersion,
      Math.floor(w.day / (overlay === 'none' ? 9 : 2)),
      w.temperature,
      overlay,
      reduced,
    ].join('/')
    if (!refresh && tag === this.lastKey) return
    this.lastWorld = w
    this.lastKey = tag
    if (refresh) {
      for (const p of this.chunks.values()) {
        p.ground.geometry.dispose()
        p.plants.dispose()
      }
      this.chunks.clear()
      this.group.clear()
    }
    const busy = new Uint8Array(n * n)
    for (const v of w.villages) for (const p of v.roads) busy[Math.round(p.z) * n + Math.round(p.x)] = 1
    for (const b of w.buildings)
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) busy[(b.z + i) * n + b.x + j] = 1
    for (let z = 0; z < n; z += CHUNK)
      for (let x = 0; x < n; x += CHUNK) {
        let key = hash(overlay + String(reduced) + (Math.floor(w.day / 30) % 4))
        for (let j = Math.max(0, z - 1); j <= Math.min(z + CHUNK, n - 1); j++)
          for (let i = Math.max(0, x - 1); i <= Math.min(x + CHUNK, n - 1); i++) {
            const k = j * n + i,
              t = w.tiles[k]
            if (t.h <= 0) continue
            const climate =
              overlay === 'none' ? Math.round(clamp(0.3 - t.moisture) * 3) : Math.floor(t[overlay] * 8)
            const packed =
              t.h * 64 + t.trees * 4 + busy[k] + (localTemperature(w, t.h) < 0 ? 2 : 0) + climate * 4096
            key = Math.imul(key ^ packed ^ k, 16777619)
          }
        const id = z * n + x,
          last = this.chunks.get(id)
        if (last?.key === key) continue
        if (last) {
          this.group.remove(last.ground, last.plants)
          last.ground.geometry.dispose()
          last.plants.dispose()
        }
        const next = patch(w, x, z, busy, overlay, reduced)
        this.chunks.set(id, { ...next, key })
        this.group.add(next.ground, next.plants)
      }
    this.grounds = [...this.chunks.values()].map((p) => p.ground)
  }
}
