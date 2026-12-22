// Miniatures are built from local-space blocks. Keep permanent structures in one
// instance buffer, inhabitants in another and only rebuild the former on edits.
import * as T from 'three'
import { detailed } from './lod'
import { movement, seabed } from './biology'
import {
  RISE,
  YEAR,
  clamp,
  tile,
  type World,
  type Person,
  type Point,
  type Selection,
  type Building,
} from './model'
import { standing } from './people'
import { DAY, clockOf } from './ui'

const beam = 0x653923,
  bark = 0x9b5930,
  cedar = 0xb07442,
  plank = 0xd69650,
  oak = 0x824324
const chalk = 0xffefca,
  grey = 0x86786f,
  rock = 0xb2a690,
  ash = 0x534b4f,
  shadow = 0x44292a
const glass = 0x29526b,
  amber = 0xffbe4c,
  gold = 0xffb829,
  ivory = 0xfff8df,
  crimson = 0xc02b2a
const roofColors = [
  [0xaa3122, 0xca4522, 0xeb5a26, 0xff8140],
  [0x9c2422, 0xb43120, 0xd64421, 0xee6634],
  [0xb6431f, 0xde5421, 0xf9782c, 0xff9f43],
  [0x294469, 0x315c89, 0x4477a3, 0x6499b5],
]
const skinColors = [0xffca94, 0xec965c, 0xb0623c, 0xf9b57b, 0x944328]
const clothColors = [
  0xd83629, 0x1d768f, 0x458c4f, 0xf19923, 0xc171be, 0xf15b23, 0xffdb72, 0x5770bb, 0xf8ecce,
]
const hairColors = [0x512d26, 0x2d2022, 0xef8a22, 0xa83621, 0x4c352e, 0x8b491e, 0xffbd4e]
const half = Math.PI / 2,
  tau = Math.PI * 2
// At the date line draw each prop in the same unwrapped strip as the ground.
function imageX(n: number, x: number, center: number) {
  return n ? x + n * Math.round((center - x) / n) : x
}
const height = (w: World, p: Point) => (tile(w, p)?.h ?? 0) * RISE
// Submerged towns are drawn a little below the surface, whatever their true depth.
export const BED = -2.45
export const near = 3
const DECK = 0.2
// Walls and roofs of engineered, industrial and electric towns.
const eraWalls = [0xd9d2c3, 0xb5614a, 0xe9eef0],
  eraRoofs = [
    [0x4c5560, 0x5d6874, 0x6f7b88, 0x8b97a3],
    [0x3a3432, 0x4a4240, 0x5b514e, 0x716561],
    [0x2f4a5c, 0x3d6078, 0x4d7893, 0x76a2bb],
  ]
const blockHeights = {
  House: 2.15,
  Windmill: 4.75,
  Tower: 3.7,
  Farm: 0.38,
  Temple: 3.45,
  Workshop: 2.15,
  Market: 1.3,
  Well: 1.4,
}

class Blocks {
  mesh: T.InstancedMesh
  base = new T.Matrix4()
  local = new T.Matrix4()
  col = new T.Color()
  private euler = new T.Euler()
  private quat = new T.Quaternion()
  private pos = new T.Vector3()
  private scale = new T.Vector3()
  constructor(
    private scene: T.Scene,
    private geometry: T.BufferGeometry,
    private material: T.Material,
    n: number,
    private dynamic = false
  ) {
    this.mesh = this.allocate(n)
  }
  allocate(n: number) {
    const mesh = new T.InstancedMesh(this.geometry, this.material, n)
    mesh.count = 0
    mesh.castShadow = !this.material.transparent
    mesh.receiveShadow = !this.material.transparent
    mesh.frustumCulled = false
    if (this.dynamic) mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.scene.add(mesh)
    return mesh
  }
  clear() {
    this.mesh.count = 0
  }
  finish() {
    const m = this.mesh
    m.instanceMatrix.clearUpdateRanges()
    m.instanceMatrix.addUpdateRange(0, m.count * 16)
    m.instanceMatrix.needsUpdate = true
    if (m.instanceColor) {
      m.instanceColor.clearUpdateRanges()
      m.instanceColor.addUpdateRange(0, m.count * 3)
      m.instanceColor.needsUpdate = true
    }
  }
  at(x: number, y: number, z: number, angle = 0, size = 1, ys = size) {
    this.base
      .makeRotationY(angle)
      .scale(this.scale.set(size, ys, size))
      .setPosition(x, y, z)
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number,
    rz = 0,
    rx = 0,
    ry = 0
  ) {
    let m = this.mesh
    if (m.count === m.instanceMatrix.count) {
      m = this.allocate(m.count * 2)
      m.count = this.mesh.count
      m.instanceMatrix.array.set(this.mesh.instanceMatrix.array)
      m.setColorAt(0, this.col)
      m.instanceColor!.array.set(this.mesh.instanceColor!.array)
      this.dispose()
      this.mesh = m
    }
    if (!rz && !rx && !ry) this.local.makeScale(w, h, d).setPosition(x, y, z)
    else
      this.local.compose(
        this.pos.set(x, y, z),
        this.quat.setFromEuler(this.euler.set(rx, ry, rz)),
        this.scale.set(w, h, d)
      )
    m.setMatrixAt(m.count, this.local.premultiply(this.base))
    m.setColorAt(m.count++, this.col.setHex(color))
  }
  dispose() {
    this.scene.remove(this.mesh)
    this.mesh.dispose()
  }
}

// Rounded shapes for figures, roofs and spires. Each is a unit solid centred on the origin,
// so a piece is placed and sized exactly as a box would be.
function wedgeGeometry() {
  // A roof prism: a triangle across x and y, run along z.
  const p = [
    -0.5, -0.5, 0.5, 0.5, -0.5, 0.5, 0, 0.5, 0.5, -0.5, -0.5, -0.5, 0.5, -0.5, -0.5, 0, 0.5, -0.5,
  ]
  const tris = [0, 1, 2, 5, 4, 3, 0, 3, 4, 0, 4, 1, 1, 4, 5, 1, 5, 2, 2, 5, 3, 2, 3, 0]
  const g = new T.BufferGeometry()
  g.setAttribute(
    'position',
    new T.Float32BufferAttribute(
      tris.flatMap((i) => p.slice(i * 3, i * 3 + 3)),
      3
    )
  )
  g.computeVertexNormals()
  return g
}
export const shapes = {
  box: new T.BoxGeometry(),
  ball: detailed(new T.SphereGeometry(0.5, 10, 7), new T.SphereGeometry(0.5, 6, 4), 2.3),
  rod: detailed(new T.CylinderGeometry(0.5, 0.5, 1, 8), new T.CylinderGeometry(0.5, 0.5, 1, 5), 2.3),
  cone: detailed(new T.ConeGeometry(0.5, 1, 8), new T.ConeGeometry(0.5, 1, 5), 2.3),
  limb: detailed(
    new T.CapsuleGeometry(0.25, 0.5, 3, 8).scale(2, 1, 2),
    new T.CapsuleGeometry(0.25, 0.5, 1, 5).scale(2, 1, 2),
    2.3
  ),
  wedge: wedgeGeometry(),
}
type Shape = keyof typeof shapes
type Piece = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
  rz?: number,
  rx?: number,
  ry?: number
) => void

/** One instance buffer per shape, all placed from the same base transform. */
class Kit {
  base = new T.Matrix4()
  parts: Record<Shape, Blocks>
  box: Piece
  ball: Piece
  rod: Piece
  cone: Piece
  limb: Piece
  wedge: Piece
  constructor(scene: T.Scene, material: T.Material, n: number, dynamic = false) {
    const make = (s: Shape, share: number) => {
      const b = new Blocks(scene, shapes[s], material, Math.max(64, Math.round(n * share)), dynamic)
      b.base = this.base
      return b
    }
    this.parts = {
      box: make('box', 1),
      ball: make('ball', 0.4),
      rod: make('rod', 0.15),
      cone: make('cone', 0.1),
      limb: make('limb', 0.5),
      wedge: make('wedge', 0.05),
    }
    const p = this.parts
    this.box = p.box.box.bind(p.box)
    this.ball = p.ball.box.bind(p.ball)
    this.rod = p.rod.box.bind(p.rod)
    this.cone = p.cone.box.bind(p.cone)
    this.limb = p.limb.box.bind(p.limb)
    this.wedge = p.wedge.box.bind(p.wedge)
  }
  at(x: number, y: number, z: number, angle = 0, size = 1, ys = size) {
    this.parts.box.at(x, y, z, angle, size, ys)
  }
  /** Lying down: the figure's up axis points along its facing. */
  lying(x: number, y: number, z: number, angle: number, size: number) {
    this.base
      .makeRotationY(angle)
      .multiply(new T.Matrix4().makeRotationX(Math.PI / 2))
      .scale(new T.Vector3(size, size, size))
      .setPosition(x, y, z)
  }
  clear() {
    for (const b of Object.values(this.parts)) b.clear()
  }
  finish() {
    for (const b of Object.values(this.parts)) b.finish()
  }
  dispose() {
    for (const b of Object.values(this.parts)) b.dispose()
  }
  set visible(v: boolean) {
    for (const b of Object.values(this.parts)) b.mesh.visible = v
  }
}

type Source = { x: number; y: number; z: number; v: number }
type Vane = Source & { angle: number; turn: number }
type Walker = {
  x: number
  y: number
  z: number
  angle: number
  stride: number
  lift?: number
  /** Where the person has stood each day since the anchor last caught up, oldest first. */
  trail?: { x: number; z: number }[]
  /** The spot the day's simulation put them, walked toward across the day. */
  ax?: number
  az?: number
  /** The errand of the moment: an offset from the anchor, and which leg of the day it belongs to. */
  leg?: number
  ox?: number
  oz?: number
  asleep?: boolean
}
/** Walking pace in tiles per game second. A figure is about 1.7 m tall, so a tile is about 2.4 m. */
const PACE = 0.55
/** How far people wander from their simulated spot while they work, by what they are doing. */
const roam: Record<string, number> = {
  Building: 0.9,
  Praying: 0.7,
  Talking: 0.8,
  Farming: 1.6,
  Gathering: 2.2,
}
const mix = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x6b43a9b5, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
const sign = [-1, 1]

/** Procedural architecture. Local +z is the front door. */
class Architecture {
  private seed = 1
  private v = 0
  private angle = 0
  private era = 0
  smoke: Source[] = []
  mills: Vane[] = []
  flocks: Source[] = []
  constructor(
    private b: Kit,
    private lamps: Blocks
  ) {}
  random() {
    return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296
  }
  private anchor(x: number, y: number, z: number) {
    const p = new T.Vector3(x, y, z).applyMatrix4(this.b.base)
    return { x: p.x, y: p.y, z: p.z, v: this.v }
  }
  roads(w: World, project: (p: Point) => number | undefined) {
    const b = this.b
    for (const v of w.villages)
      for (const p of v.roads) {
        const x = project(p)
        if (x === undefined) continue
        const y = height(w, p)
        if (tile(w, p)?.bridge) {
          this.deck(w, p, x)
          continue
        }
        if (y < RISE) continue
        this.seed = (p.x + 79 * p.z) * 917
        b.at(x, y, p.z)
        b.box(
          0,
          0.012,
          0,
          0.995,
          0.043,
          0.995,
          [0xe5b56f, 0xeabb7b, 0xe7b572, 0xdba765][Math.floor(this.random() * 4)]
        )
        for (let i = 0; i < 4; i++) {
          b.box(
            this.random() * 0.95 - 0.48,
            0.035,
            this.random() * 0.95 - 0.48,
            0.09 + this.random() * 0.26,
            0.01,
            0.07 + this.random() * 0.12,
            i === 0 ? 0xcc965a : 0xf2c987
          )
        }
      }
  }
  /** One tile of bridge. Rails follow the crossing, and posts stand in the water. */
  private deck(w: World, p: Point, x: number) {
    const b = this.b
    const joins = (dx: number, dz: number) => {
      const t = tile(w, { x: p.x + dx, z: p.z + dz })
      return !!t && (t.bridge || w.villages.some((v) => v.roads.some((r) => r.x === t.x && r.z === t.z)))
    }
    const along =
      (joins(1, 0) ? 1 : 0) + (joins(-1, 0) ? 1 : 0) > (joins(0, 1) ? 1 : 0) + (joins(0, -1) ? 1 : 0)
    b.at(x, DECK, p.z, along ? Math.PI / 2 : 0)
    for (let i = -2; i <= 2; i++) b.box(0, 0, i * 0.2, 0.94, 0.07, 0.17, i % 2 ? 0xb98250 : 0xcb9560)
    for (const i of sign) {
      // No rail where another span turns off this side.
      if (!(along ? joins(0, -i) : joins(i, 0))) b.box(i * 0.44, 0.2, 0, 0.06, 0.06, 1.02, bark)
      for (const j of sign) b.box(i * 0.44, -0.12, j * 0.36, 0.09, 0.62, 0.09, beam)
    }
  }
  /** Sand and coral under and around a submerged town, seen through clear water. */
  floor(w: World, cells: Map<number, number>) {
    const b = this.b,
      n = w.config.size
    for (const [key, x] of cells) {
      const z = Math.floor(key / n)
      this.seed = (key + 11) * 7919
      const y = BED - 0.12 * this.random()
      b.at(x, y, z)
      b.box(
        0,
        -0.2,
        0,
        1,
        0.4,
        1,
        [0xe6d3a0, 0xdcc48d, 0xf0dfb2, 0xd0bd92][Math.floor(this.random() * 4)]
      )
      const r = this.random()
      const dx = this.random() * 0.6 - 0.3,
        dz = this.random() * 0.6 - 0.3
      if (r < 0.12)
        for (let i = 0; i < 4; i++)
          b.box(
            dx + 0.05 * Math.sin(i * 2),
            0.12 + i * 0.2,
            dz,
            0.07,
            0.22,
            0.12,
            i % 2 ? 0x4f8f3a : 0x6fae46
          )
      else if (r < 0.22) {
        const c = [0xf2766b, 0xf7a35c, 0xc77bd8, 0xf5d06a][Math.floor(this.random() * 4)]
        b.box(dx, 0.12, dz, 0.12, 0.24, 0.12, c)
        b.box(dx + 0.1, 0.24, dz, 0.1, 0.2, 0.1, c)
        b.box(dx - 0.09, 0.2, dz + 0.05, 0.09, 0.16, 0.09, c)
      }
    }
  }
  /** Shell domes, coral towers and kelp rows. Rounded walls carry the weight of the water. */
  private reef(kind: Building['kind'], id: number) {
    const b = this.b
    const shell = [0xf4e6d4, 0xf7cfc0, 0xd9e8e6, 0xf3dcae][id % 4],
      trim = [0xe58f7b, 0x4fa7a5, 0xd98cb3, 0xe8b04e][id % 4]
    const dome = (x: number, z: number, r: number, h: number, wall = shell, base = 0) => {
      const n = 6
      for (let i = 0; i < n; i++) {
        const s = 2 * r * Math.sqrt(1 - ((i + 0.35) / n) ** 2)
        const y = base + (h * (i + 0.5)) / n
        b.box(x, y, z, s, h / n + 0.01, s * 0.72, wall)
        b.box(x, y, z, s * 0.72, h / n + 0.012, s, wall)
      }
      b.box(x, base + 0.05, z, r * 2.06, 0.1, r * 1.6, trim)
      b.box(x, base + 0.05, z, r * 1.6, 0.1, r * 2.06, trim)
    }
    const port = (x: number, y: number, z: number, side = false) => {
      b.box(x, y, z, side ? 0.05 : 0.27, 0.27, side ? 0.27 : 0.05, trim)
      b.box(x, y, z, side ? 0.08 : 0.18, 0.18, side ? 0.18 : 0.08, 0xffe9a8)
    }
    switch (kind) {
      case 'Farm':
        for (let i = -3; i <= 3; i++) {
          b.box(i * 0.36, 0.04, 0, 0.12, 0.08, 2.4, bark)
          for (let j = -4; j <= 4; j++)
            for (let k = 0; k < 3; k++)
              b.box(
                i * 0.36 + 0.05 * Math.sin(j + k * 2),
                0.16 + k * 0.22,
                j * 0.27,
                0.1,
                0.24,
                0.16,
                [0x3f7f3a, 0x5a9c3d, 0x86bf4c][k]
              )
        }
        return
      case 'Well':
        // A vent that keeps warm water moving through the town.
        dome(0, 0, 0.5, 0.45, rock)
        for (let k = 0; k < 4; k++)
          b.box(0.04 * Math.sin(k * 2), 0.55 + k * 0.24, 0, 0.12, 0.12, 0.12, 0xdff8ff)
        return
      case 'Market':
        for (const i of sign) for (const j of sign) b.box(i * 0.85, 0.5, j * 0.65, 0.12, 1, 0.12, trim)
        dome(0, 0, 1.1, 0.45, 0xf7b7a0, 1)
        for (const i of [-0.5, 0, 0.5])
          b.box(i, 0.2, 0.2, 0.36, 0.3, 0.5, [0xf2766b, 0xf5d06a, 0x7fd0c4][Math.round(i * 2) + 1])
        return
      case 'Tower':
      case 'Windmill':
        for (let k = 0; k < 6; k++) dome(0, 0, 0.72 - k * 0.07, 0.34, k % 2 ? trim : shell, k * 0.27)
        port(0, 0.9, 0.55)
        return
      case 'Temple':
        dome(0, 0, 1.15, 1.25)
        dome(0, 0, 0.45, 0.6, trim, 1.15)
        b.box(0, 1.85, 0, 0.2, 0.2, 0.2, gold, Math.PI / 4)
        for (const i of sign) dome(i * 1, 0.55, 0.35, 0.8)
        break
      default:
        dome(-0.12, 0, 0.85, kind === 'Workshop' ? 0.95 : 1.05)
        dome(0.72, 0.45, 0.42, 0.55, trim)
    }
    for (const i of [-0.4, 0.15]) port(i, 0.45, 0.88)
    port(-0.95, 0.45, 0, true)
    b.box(-0.12, 0.25, 0.86, 0.3, 0.46, 0.08, shadow)
    this.lamps.base.copy(b.base)
    for (const i of [-0.4, 0.15]) this.lamps.box(i, 0.45, 0.94, 0.2, 0.2, 0.01, 0xffd77a)
  }
  build(w: World, item: Building, x: number) {
    const { z, id, kind, progress } = item
    this.era = item.era ?? 0
    this.seed = id * 3137 + item.x * 211 + z
    this.v = item.village
    const y = height(w, item)
    if (y <= 0) {
      this.angle = half * (id % 4)
      this.b.at(x, BED, z, this.angle, 1, item.ruin ? 0.4 : progress < 1 ? 0.15 + progress * 0.85 : 1)
      if (item.ruin) this.rubble()
      else this.reef(kind, id)
      return
    }
    this.angle =
      kind === 'Windmill'
        ? Math.PI / 12
        : kind === 'House' || kind === 'Workshop' || kind === 'Farm'
          ? half * (id % 2)
          : 0
    const b = this.b
    if (item.ruin) {
      b.at(x, y, z, this.angle)
      this.rubble()
      return
    }
    b.at(x, y, z, this.angle, 1, progress < 1 ? 0.12 + progress * 0.88 : 1)
    switch (kind) {
      case 'House':
        this.house(false, id)
        break
      case 'Workshop':
        this.house(true, id)
        break
      case 'Farm':
        this.farm(w, item)
        break
      case 'Well':
        this.well()
        break
      case 'Windmill':
        this.mill()
        break
      case 'Tower':
        this.tower()
        break
      case 'Temple':
        this.temple()
        break
      case 'Market':
        this.market()
        break
    }
    if (progress < 1) {
      b.at(x, y, z, this.angle)
      for (const i of sign)
        for (const j of sign) b.box(1.15 * i, 1.04, 1.15 * j, 0.07, 2.08, 0.07, plank)
      for (const i of sign) {
        b.box(0, 1.4, 1.15 * i, 2.46, 0.09, 0.08, cedar)
        b.box(0, 0.7, 1.15 * i, 2.55, 0.07, 0.07, plank, 0.49 * i)
      }
    }
  }
  /** Broken walls, fallen beams and moss where a building stood. */
  private rubble() {
    const b = this.b,
      moss = 0x5f7f43
    b.box(0, 0.08, 0, 1.9, 0.16, 1.9, grey)
    for (const i of sign)
      for (const j of sign) {
        const h = 0.25 + this.random() * 0.75
        b.box(i * 0.8, h / 2, j * 0.8, 0.24, h, 0.24, rock)
        b.box(i * 0.8, h + 0.02, j * 0.8, 0.26, 0.05, 0.26, moss)
        const u = 0.15 + this.random() * 0.4
        b.box(i * 0.4, u / 2, j * 0.82, 0.62, u, 0.18, rock)
      }
    for (let i = 0; i < 6; i++)
      b.box(
        this.random() * 1.4 - 0.7,
        0.2,
        this.random() * 1.4 - 0.7,
        0.24,
        0.16,
        0.2,
        i % 2 ? rock : moss
      )
    b.box(0.1, 0.32, 0, 1.3, 0.09, 0.1, bark, 0.32)
  }
  /** A pitched roof: gable walls, two tiled slopes with an overhang, a ridge and barge boards. */
  private gable(y: number, r: number, d: number, palette: number[], wall: number, _n = 7, x = 0, z = 0) {
    const b = this.b
    const rise = r * 0.86
    const pitch = Math.atan2(rise, r)
    const slope = Math.hypot(r, rise)
    b.box(x, y - 0.035, z, r * 2, 0.095, d, beam)
    b.wedge(x, y + rise * 0.47, z, (r - 0.16) * 2, rise * 0.94, d - 0.39, wall)
    for (const j of sign) {
      const cx = x + (j * r) / 2,
        cy = y + rise / 2 + 0.06
      b.box(cx, cy, z, slope + 0.16, 0.085, d + 0.05, palette[1], -j * pitch)
      // Courses of tiles, lighter toward the ridge, with a few odd ones.
      for (let k = 0; k < 5; k++) {
        const t = 0.12 + k * 0.19
        const px = x + j * r * t,
          py = y + rise * (1 - t) + 0.11
        b.box(px, py, z, slope * 0.17, 0.035, d + 0.03, palette[k % 2 ? 2 : 1], -j * pitch)
        if (this.random() > 0.55)
          b.box(
            px,
            py + 0.02,
            z + (this.random() - 0.5) * (d - 0.3),
            slope * 0.1,
            0.03,
            0.14 + this.random() * 0.2,
            palette[3],
            -j * pitch
          )
      }
      b.box(x + j * (r + 0.02), y - 0.02, z, 0.08, 0.06, d + 0.08, palette[0])
      for (const e of sign)
        b.box(cx, cy + 0.025, z + (e * (d + 0.06)) / 2, slope + 0.2, 0.09, 0.06, beam, -j * pitch)
    }
    b.rod(x, y + rise + 0.1, z, 0.13, d + 0.12, 0.13, palette[0], 0, Math.PI / 2)
  }
  private chimney(x: number, y: number, z: number, smoking: boolean) {
    const b = this.b
    b.box(x, y - 0.34, z, 0.29, 0.76, 0.29, rock)
    b.box(x, y - 0.2, z, 0.32, 0.06, 0.32, grey)
    b.box(x, y, z, 0.37, 0.115, 0.37, 0xb9472a)
    b.box(x, y + 0.06, z, 0.2, 0.02, 0.2, ash)
    if (smoking) this.smoke.push(this.anchor(x, y + 0.08, z))
  }
  private door(x: number, z: number, y = 0) {
    const b = this.b
    b.box(x, y + 0.413, z, 0.51, 0.82, 0.12, beam)
    b.box(x, y + 0.405, z + 0.059, 0.39, 0.76, 0.064, cedar)
    for (const i of sign) b.box(x + i * 0.091, y + 0.4, z + 0.094, 0.019, 0.72, 0.012, bark)
    b.box(x + 0.116, y + 0.39, z + 0.117, 0.041, 0.056, 0.04, gold)
    b.box(x, y + 0.045, z + 0.165, 0.63, 0.1, 0.41, rock)
    b.box(x, y + 0.86, z + 0.055, 0.63, 0.077, 0.29, bark)
  }
  private window(x: number, y: number, z: number, side = false, lit = false) {
    const b = this.b
    const pane = (dx: number, dy: number, dz: number, w: number, h: number, d: number, c: number) => {
      if (side) b.box(x + dz, y + dy, z + dx, d, h, w, c)
      else b.box(x + dx, y + dy, z + dz, w, h, d, c)
    }
    pane(0, 0, 0, 0.4, 0.48, 0.068, beam)
    pane(0, 0, 0.039, 0.32, 0.41, 0.024, lit ? amber : glass)
    this.lamps.base.copy(b.base)
    if (side) this.lamps.box(x + 0.053, y, z, 0.008, 0.41, 0.32, lit ? 0xffcc6c : 0xffad37)
    else this.lamps.box(x, y, z + 0.053, 0.32, 0.41, 0.008, lit ? 0xffcc6c : 0xffad37)
    pane(0, 0, 0.051, 0.032, 0.41, 0.022, plank)
    pane(0, 0.04, 0.053, 0.33, 0.033, 0.021, plank)
    pane(0, -0.25, 0.03, 0.5, 0.06, 0.18, cedar)
  }
  private house(workshop: boolean, id: number) {
    const b = this.b
    const w = 0.73 + this.random() * 0.18,
      d = 0.76 + this.random() * 0.17,
      h = (workshop ? 1.24 : id % 3 === 0 ? 1.63 : 1.14) + 0.18 * Math.max(0, this.era - 1)
    const modern = this.era - 2
    const wall =
      modern < 0 ? [0xffe8b9, 0xf5cb92, 0xfff1cb, 0xf7d490, 0xffdeac][id % 5] : eraWalls[modern]
    const roof = Math.floor(this.random() * 3)
    const palette = modern < 0 ? roofColors[workshop ? 3 : roof] : eraRoofs[modern]
    b.box(0, 0.14, 0, w * 2 + 0.103, 0.3, d * 2 + 0.09, grey)
    b.box(0, h / 2 + 0.1, 0, w * 2, h - 0.2, d * 2, wall)
    for (const j of sign) {
      for (const k of sign) b.box(j * w, h / 2, k * d, 0.11, h, 0.11, beam)
      b.box(j * w, h / 2, 0, 0.072, h, 0.073, bark)
      b.box(j * w, 0.25, 0, 0.08, 0.09, 2 * d, beam)
      b.box(0, 0.25, j * d, w * 2, 0.09, 0.08, beam)
      b.box(0, h - 0.12, j * d, w * 2, 0.1, 0.08, beam)
      b.box(j * w, h - 0.12, 0, 0.08, 0.1, 2 * d, beam)
      this.window(w, 0.68, j * 0.43, true, id % 3 === 1)
    }
    this.door(-0.31, d)
    this.window(0.36, 0.68, d, false, id % 2 === 0)
    if (h > 1.5) {
      b.box(0, 1, 0, 2 * w + 0.16, 0.09, 2 * d + 0.15, beam)
      for (const j of sign) {
        this.window(0.39 * j, 1.28, d)
        this.window(w, 1.28, 0.39 * j, true)
      }
    }
    if (workshop) {
      for (let i = 0; i < 3; i++)
        b.box(1.055, 0.15 + i * 0.18, 0, 0.22, 0.18, 1.33, i === 1 ? oak : plank)
      b.box(-0.26, 1, d + 0.3, 1.27, 0.12, 0.78, cedar, 0, 0.12)
      for (const i of sign) b.box(-0.26 + i * 0.55, 0.5, d + 0.62, 0.066, 1, 0.066, beam)
    } else {
      b.box(0.355, 0.36, d + 0.1, 0.59, 0.15, 0.22, oak)
      b.box(0.355, 0.455, d + 0.1, 0.6, 0.09, 0.23, 0x517522)
      for (let i = 0; i < 4; i++)
        b.box(0.14 + i * 0.134, 0.529, d + 0.137, 0.087, 0.099, 0.082, i % 2 ? crimson : amber)
      if (id % 2) {
        for (let k = 0; k < 2; k++)
          for (let i = 0; i < 3 - k; i++)
            b.box(
              w + 0.135 + k * 0.17,
              0.104 + i * 0.175,
              0.37,
              0.177,
              0.173,
              0.67,
              (k + i) % 2 ? oak : cedar
            )
      }
    }
    this.gable(h, w + 0.174, d * 2 + 0.41, palette, wall)
    this.window(0, h + 0.265, d + 0.025)
    this.chimney(0.432, h + 1.03, -0.369, workshop || id % 3 === 0)
    // Mirror the timber details for the back and west facades.
    b.base.multiply(new T.Matrix4().makeRotationY(Math.PI))
    for (const j of sign) {
      this.window(w, 0.68, j * 0.43, true, id % 3 === 0)
      this.window(0.38 * j, 0.68, d, false, id % 2 === 0)
      if (h > 1.5) {
        this.window(w, 1.28, j * 0.43, true)
        this.window(0.38 * j, 1.28, d)
      }
      b.box(w + 0.067, 0.305, j * 0.43, 0.213, 0.16, 0.538, oak)
      b.box(w + 0.068, 0.403, j * 0.43, 0.231, 0.093, 0.555, 0x4e792c)
      for (let i = -1; i <= 1; i++) {
        b.box(
          w + 0.18,
          0.463,
          j * 0.43 + i * 0.134,
          0.093,
          0.096,
          0.084,
          i === 0 ? gold : id % 3 === 0 ? ivory : crimson
        )
      }
    }
    this.window(0, h + 0.265, d + 0.025)
  }
  private spire(x: number, y: number, z: number, r: number, n: number, palette: number[]) {
    const h = n * 0.177
    this.b.cone(x, y + h / 2 - 0.09, z, r * 2, h, r * 2, palette[1])
    this.b.rod(x, y - 0.06, z, r * 2.05, 0.08, r * 2.05, palette[0])
    this.b.rod(x, y + h + 0.1, z, 0.06, 0.4, 0.06, gold)
    this.b.ball(x, y + h + 0.32, z, 0.16, 0.16, 0.16, amber)
  }
  private temple() {
    const b = this.b
    b.box(0, 0.16, 0, 2.11, 0.31, 2.7, rock)
    b.box(0, 0.99, 0, 1.78, 1.62, 2.24, chalk)
    this.gable(1.8, 1.05, 2.36, roofColors[3], chalk, 7, 0, -0.106)
    for (const i of sign) {
      for (let k = 0; k < 4; k++) b.box(i * 0.89, 0.92, -1.07 + k * 0.72, 0.243, 1.65, 0.158, rock)
      for (let k = 0; k < 3; k++) {
        b.box(i * 0.91, 1, -0.71 + k * 0.71, 0.1, 0.88, 0.25, glass)
        b.box(i * 0.961, 1, -0.71 + k * 0.71, 0.03, 0.74, 0.073, amber)
      }
      b.box(i * 0.834, 1, 1.164, 0.129, 1.69, 0.142, rock)
    }
    b.box(0, 1.51, 0.78, 1.04, 3.15, 0.94, chalk)
    for (const i of sign) {
      for (const j of sign) b.box(0.499 * i, 1.54, 0.78 + 0.445 * j, 0.116, 2.94, 0.116, rock)
      b.box(0, 2.72, 0.78 + 0.463 * i, 0.37, 0.41, 0.09, shadow)
      b.box(0.51 * i, 2.72, 0.78, 0.08, 0.41, 0.37, shadow)
      b.box(0.544 * i, 1.65, 0.78, 0.07, 0.63, 0.25, glass)
    }
    this.door(0, 1.27, 0.18)
    b.box(0, 0.114, 1.38, 1.24, 0.21, 0.54, rock)
    b.box(0, 1.83, 1.26, 0.48, 0.48, 0.094, glass, Math.PI / 4)
    b.box(0, 1.83, 1.311, 0.33, 0.33, 0.033, gold, Math.PI / 4)
    b.box(0, 1.83, 1.331, 0.198, 0.198, 0.042, ivory, Math.PI / 4)
    for (const y of [1.219, 2.38, 3.04]) b.box(0, y, 0.78, 1.29, 0.116, 1.14, grey)
    this.spire(0, 3.17, 0.78, 0.817, 9, roofColors[3])
  }
  private well() {
    const b = this.b
    for (const i of sign) {
      b.box(0.49 * i, 0.24, 0, 0.16, 0.47, 1.13, rock)
      b.box(0, 0.24, 0.49 * i, 0.82, 0.47, 0.16, grey)
      b.box(0.48 * i, 0.85, 0, 0.12, 1.25, 0.12, beam)
    }
    b.box(0, 0.331, 0, 0.81, 0.06, 0.81, 0x3b95a2)
    b.box(0, 1, 0, 1.29, 0.127, 0.127, cedar)
    b.box(0, 0.79, 0, 0.031, 0.48, 0.031, beam)
    b.box(0, 0.54, 0, 0.245, 0.22, 0.245, bark)
    this.gable(1.399, 0.803, 1.2, roofColors[1], plank, 5)
  }
  private tower() {
    const b = this.b
    b.box(0, 1.47, 0, 1.51, 2.94, 1.51, rock)
    for (const i of sign) {
      for (const j of sign) b.box(i * 0.72, 1.54, j * 0.72, 0.18, 3.02, 0.18, grey)
      b.box(0.76 * i, 1.93, 0, 0.08, 0.63, 0.17, shadow)
      b.box(0, 1.93, 0.76 * i, 0.17, 0.63, 0.08, shadow)
      for (let k = -1; k <= 1; k++) {
        b.box(0.852 * i, 3.33, k * 0.621, 0.281, 0.52, 0.283, rock)
        if (k === 0) b.box(0, 3.33, 0.852 * i, 0.286, 0.52, 0.284, rock)
      }
    }
    this.door(0, 0.76)
    b.box(0, 2.897, 0, 1.996, 0.365, 1.996, grey)
    b.box(0, 3.642, 0, 0.077, 1.53, 0.077, beam)
    b.box(0.395, 4.159, 0, 0.79, 0.48, 0.057, crimson)
    b.box(0.86, 4.075, 0, 0.27, 0.296, 0.057, crimson)
  }
  private mill() {
    const b = this.b
    for (let i = 0; i < 7; i++) {
      const size = 1.98 - i * 0.142
      b.box(0, 0.214 + i * 0.417, 0, size, 0.426, size, i === 0 ? rock : chalk)
      if (i === 1 || i === 5) b.box(0, 0.414 + i * 0.417, 0, size + 0.085, 0.116, size + 0.085, bark)
    }
    this.door(0, 0.994)
    for (const i of sign) {
      b.box(i * 0.48, 1.27, 0.865, 0.263, 0.41, 0.09, glass)
      b.box(0.797, 1.77, 0.39 * i, 0.09, 0.45, 0.25, glass)
    }
    b.box(0, 2.908, 0, 1.543, 0.18, 1.543, beam)
    this.spire(0, 3.035, 0, 0.881, 6, roofColors[0])
    b.box(0, 2.713, 0.793, 0.26, 0.26, 0.995, beam)
    this.mills.push({
      ...this.anchor(0, 2.713, 1.297),
      angle: this.angle,
      turn: 0.32 + this.random() * 0.87,
    })
  }
  private fence(x: number, z: number, w: number, side = false) {
    const b = this.b
    for (let i = -1; i <= 1; i++) {
      b.box(x + (side ? 0 : w * 0.5 * i), 0.27, z + (side ? w * 0.5 * i : 0), 0.107, 0.54, 0.107, bark)
      b.box(x + (side ? 0 : w * 0.5 * i), 0.56, z + (side ? w * 0.5 * i : 0), 0.116, 0.053, 0.116, plank)
    }
    for (const y of [0.17, 0.38]) b.box(x, y, z, side ? 0.064 : w, 0.077, side ? w : 0.064, cedar)
  }
  private farm(w: World, item: Building) {
    const b = this.b,
      t = tile(w, item)!
    const drought = t.moisture < 0.15
    const vegetables = item.id % 3 === 0
    const winter = w.day % YEAR >= 90
    const dry = drought || winter
    const colors = dry
      ? [0xc09a54, 0xcdaf5c, 0xad8c4b]
      : vegetables
        ? [0x7dac28, 0x85be35, 0xa7ce32]
        : [0xf4a720, 0xffca39, 0xffdf55]
    b.box(0, 0.025, 0, 2.61, 0.113, 2.6, 0x955127)
    for (let i = -3; i <= 3; i++) {
      const x = i * 0.351
      b.box(x, 0.082, 0, 0.311, 0.092, 2.41, 0xba6c2f)
      const h = dry ? 0.08 : vegetables ? 0.17 : 0.34
      // Rows of plants: sheaves of grain, or leafy heads with the odd ripe fruit.
      for (let j = -4; j <= 4; j++) {
        const px = x + (this.random() - 0.5) * 0.064,
          pz = j * 0.249,
          c = colors[this.random() > 0.42 ? 1 : 2]
        if (vegetables || dry) b.ball(px, 0.13 + h * 0.45, pz, 0.24, h * 1.1 + 0.04, 0.23, c)
        else
          for (const k of [-1, 1])
            b.cone(
              px + k * 0.05,
              0.13 + h * 0.5,
              pz + k * 0.04,
              0.12,
              h + this.random() * 0.06,
              0.12,
              c,
              k * 0.12
            )
        if (!dry && this.random() > 0.59)
          b.ball(
            px + 0.04,
            0.15 + h * 1.05,
            pz - 0.012,
            0.1,
            vegetables ? 0.1 : 0.15,
            0.1,
            vegetables ? 0xe75924 : 0xffeb89
          )
      }
    }
    this.fence(0, -1.315, 2.6)
    this.fence(-1.316, 0, 2.6, true)
    this.fence(0.69, 1.316, 1.26)
    if (
      item.progress === 1 &&
      w.villages.find((v) => v.id === item.village)?.tech.includes('Husbandry')
    ) {
      // Find the first open pasture beside this farm, avoiding neighboring roofs.
      for (const [dx, dz] of [
        [2.1, -0.36],
        [-2.1, -0.36],
        [0, 2.1],
        [0, -2.8],
      ]) {
        const s = this.anchor(dx, 0, dz)
        if (tile(w, s)?.trees || height(w, s) !== s.y) continue
        const clear = w.buildings.every(
          (q) =>
            q.id === item.id ||
            Math.abs(imageX(w.config.planet ? w.config.size : 0, q.x, s.x) - s.x) > 1.9 ||
            Math.abs(q.z - s.z - 0.4) > 2.35
        )
        if (clear && this.flocks.every((q) => Math.hypot(q.x - s.x, q.z - s.z) > 1.9)) {
          this.flocks.push(s)
          break
        }
      }
    }
  }
  private market() {
    const b = this.b
    this.fence(-1.18, 0, 1.4, true)
    b.box(0, 0.083, 0, 2.14, 0.17, 1.82, plank)
    for (const j of sign) {
      for (const k of sign) b.box(0.921 * j, 0.812, 0.622 * k, 0.108, 1.626, 0.108, beam)
      b.box(0.917 * j, 1.375, 0, 0.133, 0.138, 1.515, bark)
    }
    for (let i = -4; i <= 4; i++) {
      const color = i % 2 ? ivory : crimson,
        x = i * 0.248
      for (const j of sign) {
        b.box(x, 1.57, j * 0.494, 0.249, 0.108, 1.088, color, 0, j * 0.42)
        b.box(x, 1.296, j * 0.993, 0.249, i % 2 ? 0.221 : 0.297, 0.09, color)
      }
    }
    b.box(0, 0.39, 0.622, 1.96, 0.48, 0.441, cedar)
    b.box(0, 0.651, 0.622, 2.114, 0.097, 0.601, plank)
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.568
      b.box(x, 0.755, 0.617, 0.523, 0.137, 0.501, bark)
      for (let j = -1; j <= 1; j++)
        for (const k of sign) {
          b.box(
            x + j * 0.146,
            0.88 + k * 0.019,
            0.617 + k * 0.109,
            0.125,
            0.135,
            0.173,
            [crimson, 0x96c223, 0xff9222][i + 1]
          )
        }
    }
    for (const x of [1.143, 1.235]) {
      const z = x === 1.143 ? 0.747 : 0.292
      b.box(x, 0.297, z, 0.396, 0.591, 0.394, cedar)
      for (const y of [0.116, 0.454]) b.box(x, y, z, 0.412, 0.067, 0.41, ash)
    }
  }
}

export class Props {
  private geometry = new T.BoxGeometry()
  private solid = new T.MeshLambertMaterial()
  private mist = new T.MeshBasicMaterial({ transparent: true, opacity: 0.32, depthWrite: false })
  private amberLight = new T.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
  private houses: Kit
  private lamps: Blocks
  private live: Kit
  private steam: Blocks
  private town: Architecture
  private world?: World
  private projected = new Map<number, number>()
  /** Sea cells close enough to a submerged building to look through, with their drawn column. */
  private shallows = new Map<number, number>()
  private revision = ''
  private poses = new Map<number, Walker>()
  /** Game seconds per real second, from the clock. */
  rate = 1
  /** The body the player is steering, drawn where the player put it. */
  steer?: { id: number; x: number; z: number; angle: number; moved: number }
  /** A person not to draw, because the camera is behind their eyes. */
  hidden?: number
  /** Where the eye is, when looking through a person's eyes or over their shoulder. */
  closeTo?: Point
  camera?: T.Camera
  private open: (p: Point) => boolean = () => true
  private visible = new Set<number>()
  private frustum = new T.Frustum()
  private projection = new T.Matrix4()
  private bounds = new T.Sphere(new T.Vector3(), 1.25)
  private times = new Map<number, number>()
  private tick = -1
  private lod = 1
  constructor(scene: T.Scene, camera?: T.Camera) {
    this.camera = camera
    this.houses = new Kit(scene, this.solid, 8192)
    this.live = new Kit(scene, this.solid, 1536, true)
    this.steam = new Blocks(scene, this.geometry, this.mist, 128, true)
    this.lamps = new Blocks(scene, this.geometry, this.amberLight, 128)
    this.town = new Architecture(this.houses, this.lamps)
  }
  private blades(m: Vane) {
    const b = this.live
    b.at(m.x, m.y, m.z, m.angle)
    const turn = m.turn + (this.times.get(m.v) ?? 0) * 0.42
    for (let i = 0; i < 4; i++) {
      const a = turn + i * half,
        c = Math.cos(a),
        s = Math.sin(a)
      const piece = (x: number, y: number, z: number, w: number, h: number, d: number, col: number) => {
        b.box(x * c - y * s, y * c + x * s, z, w, h, d, col, a)
      }
      piece(1.079, 0, 0.024, 2.298, 0.104, 0.131, beam)
      piece(1.447, 0.272, 0, 1.487, 0.457, 0.063, ivory)
      piece(1.447, 0.51, 0, 1.551, 0.044, 0.076, bark)
      for (let k = 0; k < 5; k++) piece(0.695 + k * 0.379, 0.272, 0.034, 0.039, 0.528, 0.074, cedar)
    }
    b.box(0, 0, 0.125, 0.387, 0.386, 0.193, bark, turn)
    b.box(0, 0, 0.225, 0.161, 0.161, 0.07, grey, turn)
  }
  private sheep(w: World, s: Source, index: number) {
    const t = (this.times.get(s.v) ?? 0) * 0.64 + index
    const a = s.x + 0.293 * Math.sin(t),
      z = s.z + index * 0.796 + 0.5 * Math.cos(t)
    const b = this.live,
      y = height(w, { x: a, z })
    if (Math.abs(s.y - y) > 0.033) return
    b.at(a, y, z, 0.55 * Math.sin(t * 0.5) + 1.26)
    b.box(0, 0.247, 0, 0.331, 0.292, 0.535, ivory)
    b.box(0, 0.313 + 0.105 * Math.cos(t * 3), 0.264, 0.22, 0.22, 0.206, ash)
    b.box(0, 0.429 + 0.105 * Math.cos(t * 3), 0.237, 0.271, 0.096, 0.206, chalk)
    for (const i of sign)
      for (const j of sign) b.box(i * 0.117, 0.076, j * 0.176, 0.067, 0.152, 0.07, shadow)
  }
  /** Carts and boats follow the contact recorded between nearby towns. */
  private caravans(w: World, n: number, center: Point) {
    const b = this.live
    for (const r of w.routes ?? []) {
      if (w.day - r.day > 40) continue
      const v = w.villages.find((v) => v.id === r.a),
        u = w.villages.find((v) => v.id === r.b)
      if (!v || !u) continue
      const x = imageX(n, v.x, center.x),
        dx = imageX(n, u.x, x) - x,
        dz = u.z - v.z
      const t = ((this.times.get(v.id) ?? 0) * 0.02 + r.a * 0.37) % 2
      const u1 = t > 1 ? 2 - t : t
      const at = { x: x + dx * u1, z: v.z + dz * u1 }
      if (Math.max(Math.abs(at.x - center.x), Math.abs(at.z - center.z)) > 60) continue
      const y = height(w, at)
      b.at(at.x, Math.max(0, y), at.z, Math.atan2(dx, dz) + (t > 1 ? Math.PI : 0))
      if (y <= 0) {
        b.box(0, 0.08, 0, 0.42, 0.2, 1.1, cedar)
        b.box(0, 0.7, 0, 0.05, 1.1, 0.05, bark)
        b.box(0, 0.8, 0.02, 0.62, 0.62, 0.04, ivory)
      } else {
        b.box(0, 0.34, 0, 0.5, 0.24, 0.8, plank)
        b.box(0, 0.54, 0, 0.42, 0.24, 0.66, ivory)
        for (const i of sign) for (const j of sign) b.box(i * 0.28, 0.17, j * 0.26, 0.07, 0.3, 0.3, bark)
      }
    }
  }
  private character(w: World, p: Person, targetX: number, dt: number, time: number, selected: boolean) {
    const b = this.live
    const kind = p.species ? w.species?.[p.species - 1] : undefined
    const id = p.id,
      years = p.age / YEAR,
      scale = clamp(0.54 + (0.46 * years) / 16, 0.54, 1) * (kind?.stature ?? 1)
    const pose = this.poses.get(id) ?? {
      x: targetX,
      y: height(w, p),
      z: p.z,
      angle: (id % 4) * half,
      stride: 0,
    }
    this.poses.set(id, pose)
    const steer = this.steer?.id === id ? this.steer : undefined
    if (steer) {
      // The player walks this body directly. Its day's trail starts over from where it stands.
      pose.x = pose.ax = steer.x
      pose.z = pose.az = steer.z
      pose.angle = steer.angle
      pose.trail = []
      pose.ox = pose.oz = 0
      pose.asleep = false
      pose.stride += steer.moved * 13
      pose.lift = 0
      const ground = height(w, pose)
      pose.y = ground > 0 ? ground : tile(w, pose)?.bridge ? DECK + 0.03 : -0.24
      if (this.hidden !== id) this.figure(w, p, pose, steer.moved > 1e-4, time, 2)
      return
    }
    // The simulation moves people once a day, at midnight. On screen each person lives the
    // day in between: an anchor walks the day's route around walls and water at an even
    // pace, and the figure goes about its errands near the anchor, at walking pace in game
    // time. Faster time means faster walking; a skip closes the gap at once.
    const trail = (pose.trail ??= [])
    pose.ax ??= pose.x
    pose.az ??= pose.z
    const end = trail[trail.length - 1] ?? { x: pose.ax, z: pose.az }
    if (Math.abs(end.x - targetX) > 1e-6 || Math.abs(end.z - p.z) > 1e-6)
      trail.push({ x: targetX, z: p.z })
    let d = 0
    for (let i = 0, a = { x: pose.ax, z: pose.az }; i < trail.length; a = trail[i++])
      d += Math.hypot(trail[i].x - a.x, trail[i].z - a.z)
    const game = dt === -1 ? 0 : dt * this.rate
    if (d > 6 || trail.length > 24) {
      pose.x = pose.ax = targetX
      pose.z = pose.az = p.z
      trail.length = 0
      d = 0
    } else {
      // A day's distance takes about a day. Lagging further behind only makes the anchor quicker.
      let budget = (game * Math.max(d, 0.3)) / DAY
      while (budget > 0 && trail.length) {
        const q = trail[0],
          dx = q.x - pose.ax,
          dz = q.z - pose.az,
          gap = Math.hypot(dx, dz)
        if (gap <= budget) {
          pose.ax = q.x
          pose.az = q.z
          trail.shift()
        } else {
          pose.ax += (dx * budget) / gap
          pose.az += (dz * budget) / gap
        }
        budget -= Math.max(gap, 1e-6)
      }
    }
    // Nights are for sleep, unless this body never needs it.
    const clock = clockOf(w)
    const night = clock < 6 * 3600 || clock >= 22 * 3600
    pose.asleep =
      p.action === 'Sleeping' || (night && !w.noSleep && !p.noSleep && this.rate < DAY && !p.frozen)
    // Errands change every few game seconds at real time, and every second or so when time runs fast.
    const reach = pose.asleep || this.rate >= DAY ? 0 : (roam[p.action] ?? 1.5)
    if (reach) {
      const span = Math.max(12 + (id % 7) * 4, this.rate * 0.9)
      const now = w.day * DAY + clock + mix(id, 7) * span
      const leg = Math.floor(now / span)
      if (leg !== pose.leg) {
        pose.leg = leg
        const a = mix(id, leg) * Math.PI * 2,
          r = reach * (0.3 + 0.7 * mix(leg, id))
        const q = { x: pose.ax + Math.sin(a) * r, z: pose.az + Math.cos(a) * r }
        const here = height(w, { x: pose.ax, z: pose.az }),
          there = height(w, q)
        // Only to open ground on the same level, never into a house or the sea.
        if (this.open(q) && Math.abs(there - here) < 1.1 && (there > 0 || here <= 0)) {
          pose.ox = q.x - pose.ax
          pose.oz = q.z - pose.az
        } else if (mix(leg, 3) < 0.5) pose.ox = pose.oz = 0
      }
    } else pose.ox = pose.oz = 0
    const gx = pose.ax + (pose.ox ?? 0),
      gz = pose.az + (pose.oz ?? 0)
    const dx = gx - pose.x,
      dz = gz - pose.z,
      gap = Math.hypot(dx, dz)
    let walking = false
    if (gap > 6) {
      pose.x = gx
      pose.z = gz
    } else if (dt !== -1 && gap > 1e-4) {
      // Walking pace in game time, capped so that fast time reads as hurry rather than a blur.
      const speed = Math.max(Math.min(PACE * this.rate, 3.2), (d * this.rate * 1.5) / DAY)
      const moved = Math.min(gap, speed * dt)
      pose.x += (dx * moved) / gap
      pose.z += (dz * moved) / gap
      pose.angle = Math.atan2(dx, dz)
      pose.stride += moved * 13
      walking = moved > 1e-4
    }
    // Flight is only visible in motion. Swimmers sit low in the water.
    const move = movement(w, p)
    const ground = height(w, pose)
    const cell = tile(w, p)
    const aloft =
      move.fly && (walking || ground <= 0)
        ? 1.15 + 0.12 * Math.sin(time * 3 + id)
        : cell && this.shallows.has(cell.z * w.config.size + cell.x)
          ? BED + 0.5 + 0.12 * Math.sin(time * 1.7 + id)
          : 0
    pose.lift = (pose.lift ?? 0) + (aloft - (pose.lift ?? 0)) * (dt === -1 ? 1 : Math.min(1, dt * 3))
    pose.y = (ground > 0 ? ground : cell?.bridge ? DECK + 0.03 : move.fly ? 0 : -0.24) + pose.lift
    if (this.hidden === id) return
    const close = this.closeTo ? Math.hypot(pose.x - this.closeTo.x, pose.z - this.closeTo.z) : Infinity
    // Up close in a person's eyes, nearby people are drawn in full and distant ones simply.
    const detail =
      selected || close < 10
        ? 2
        : this.closeTo
          ? close < 40
            ? 1
            : 0
          : this.lod < 0.68 || (w.people.length > 600 && this.lod < 1.46)
            ? 0
            : this.lod >= 2.1
              ? 2
              : 1
    this.figure(w, p, pose, walking, time, detail)
  }
  /** Draw one person: a jointed body that walks, works, talks and sleeps. */
  private figure(w: World, p: Person, pose: Walker, walking: boolean, time: number, detail: number) {
    const b = this.live
    const kind = p.species ? w.species?.[p.species - 1] : undefined
    const id = p.id,
      years = p.age / YEAR
    const child = clamp(years / 16)
    const scale = (0.54 + 0.46 * child) * (kind?.stature ?? 1)
    const { x, y, z, angle } = pose
    const skin = kind ? parseInt(kind.color.slice(1), 16) : skinColors[(id * 13) % skinColors.length],
      hair = years > 62 ? 0xbcb3a4 : hairColors[id % 7]
    const tunic = p.frozen ? 0x9de3ff : p.prophet ? ivory : clothColors[id % 9]
    const legs = p.frozen ? 0x9de3ff : [beam, 0x3b4a5e, 0x5a4632, 0x4b3b52][id % 4]
    const robe =
      p.job === 'Priest' || p.job === 'Prophet' || p.prophet || (p.sex === 'F' && id % 3 !== 0)
    if (detail === 0) {
      b.at(x, y, z, angle, scale)
      b.limb(0, 0.27, 0, 0.27, 0.5, 0.22, p.prophet ? amber : tunic)
      b.ball(0, 0.62, 0, 0.22, 0.23, 0.22, skin)
      return
    }
    const sleep = !!pose.asleep
    if (sleep) b.lying(x, y + 0.07 * scale, z, angle, scale)
    else b.at(x, y, z, angle, scale)
    // Proportions change from child to adult: a larger head and shorter limbs when young.
    const head = 0.235 - 0.04 * child
    const hip = 0.36 - 0.03 * (1 - child)
    const thigh = hip * 0.52,
      shin = hip * 0.5
    const s = pose.stride
    const bob = walking && !sleep ? Math.abs(Math.sin(s)) * 0.022 : 0
    const breathe = Math.sin(time * 1.6 + id) * 0.006
    const act = sleep ? 'Sleeping' : p.action
    // Legs: the thigh swings from the hip and the knee bends on the way forward.
    for (const i of sign) {
      const phase = s + (i > 0 ? Math.PI : 0)
      const f = walking ? 0.5 * Math.sin(phase) : act === 'Praying' && !robe ? -0.05 : 0
      const knee = walking ? 0.75 * Math.max(0, Math.sin(phase + 1.3)) : act === 'Praying' ? 0.1 : 0.04
      const hx = 0.062 * i
      const ky = hip + bob - thigh * Math.cos(f),
        kz = thigh * Math.sin(f)
      const g = f - knee
      const ay = ky - shin * Math.cos(g),
        az = kz + shin * Math.sin(g)
      b.limb(hx, (hip + bob + ky) / 2, kz / 2, 0.1, thigh + 0.06, 0.1, legs, 0, -f)
      b.limb(hx, (ky + ay) / 2, (kz + az) / 2, 0.082, shin + 0.05, 0.082, legs, 0, -g)
      b.ball(hx, Math.max(0.025, ay - 0.005), az + 0.035, 0.085, 0.06, 0.14, shadow)
    }
    const top = hip + bob + breathe
    // Body: hips, a rounded chest and, for robes, a skirt that flares to the knee.
    b.ball(0, top + 0.02, 0, 0.21, 0.13, 0.15, robe ? tunic : legs)
    b.ball(0, top + 0.14, 0, 0.25, 0.27, 0.17, tunic)
    b.rod(0, top + 0.04, 0, 0.215, 0.035, 0.155, bark)
    if (robe) b.cone(0, top - 0.09, 0, 0.27, 0.26, 0.21, tunic, Math.PI)
    if (detail > 1) b.ball(0, top + 0.215, 0.035, 0.12, 0.07, 0.1, p.prophet ? gold : tunic)
    // Arms: they swing against the legs, reach to the work in hand, or fold in prayer.
    const shoulder = top + 0.235
    const upper = 0.13 + 0.03 * child,
      fore = 0.12 + 0.03 * child
    for (const i of sign) {
      const swing = walking ? -0.42 * Math.sin(s + (i > 0 ? Math.PI : 0)) : 0
      let a = swing,
        bend = 0.25,
        out = 0.12
      if (act === 'Praying') [a, bend, out] = [0.5, 1.7, -0.05]
      else if (act === 'Talking')
        [a, bend, out] = i > 0 ? [0.9 + 0.3 * Math.sin(time * 4 + id), 1, 0.15] : [0, 0.3, 0.1]
      else if (act === 'Building' && i > 0) [a, bend] = [1.2 + 0.9 * Math.sin(time * 7 + id), 0.6]
      else if ((act === 'Farming' || act === 'Gathering' || act === 'Gathering wood') && !walking)
        [a, bend] = [0.7 + 0.25 * Math.sin(time * 3 + id + i), 0.4]
      else if (act === 'Healing' || act === 'Crafting') [a, bend] = [0.6, 1.2]
      else if (sleep) [a, bend, out] = [0, 0.1, 0.05]
      const sx = 0.155 * i
      b.ball(sx, shoulder, 0, 0.09, 0.08, 0.09, tunic)
      const ex = sx + i * Math.sin(out) * upper,
        ey = shoulder - upper * Math.cos(a) * Math.cos(out),
        ez = upper * Math.sin(a)
      const g = a + bend
      const hx = ex + i * Math.sin(out) * fore * 0.5,
        hy = ey - fore * Math.cos(g),
        hz = ez + fore * Math.sin(g)
      b.limb((sx + ex) / 2, (shoulder + ey) / 2, ez / 2, 0.064, upper + 0.05, 0.064, tunic, -i * out, -a)
      b.limb(
        (ex + hx) / 2,
        (ey + hy) / 2,
        (ez + hz) / 2,
        0.052,
        fore + 0.04,
        0.052,
        skin,
        -i * out * 0.5,
        -g
      )
      b.ball(hx, hy - 0.01, hz, 0.05, 0.056, 0.05, skin)
      if (i > 0 && detail > 1) {
        if (act === 'Building') {
          b.rod(hx, hy + 0.06, hz + 0.02, 0.022, 0.2, 0.022, bark, 0, -g)
          b.box(hx, hy + 0.16 * Math.cos(g), hz + 0.16 * Math.sin(g), 0.05, 0.05, 0.11, grey, 0, -g)
        } else if (act === 'Farming') b.rod(hx, hy, hz, 0.02, 0.42, 0.02, bark, 0, -g + 0.5)
      }
    }
    if ((act === 'Gathering' || act === 'Migrating') && detail > 1)
      b.rod(0, top + 0.13, -0.13, 0.17, 0.2, 0.12, cedar)
    // Head and face.
    const neck = shoulder + 0.03
    const hy = neck + head * 0.55 + (act === 'Talking' ? 0.008 * Math.sin(time * 9) : 0)
    const tilt = act === 'Praying' ? 0.25 : act === 'Studying' ? 0.3 : 0
    b.rod(0, neck, 0, 0.07, 0.06, 0.07, skin)
    b.ball(0, hy, 0.005, head * 0.9, head, head * 0.92, skin, 0, tilt)
    if (kind)
      for (const i of sign)
        b.ball(i * head * 0.5, hy + head * 0.25, -0.01, 0.05, 0.12, 0.04, skin, -i * 0.5)
    if (detail > 1) {
      const fz = head * 0.44
      for (const i of sign) {
        b.ball(
          i * head * 0.19,
          hy + 0.012 - tilt * 0.04,
          fz,
          0.032,
          sleep ? 0.006 : 0.036,
          0.02,
          0x22191b
        )
        b.box(i * head * 0.19, hy + 0.04 - tilt * 0.04, fz + 0.002, 0.045, 0.01, 0.012, hair)
      }
      b.ball(0, hy - 0.012 - tilt * 0.04, fz + 0.012, 0.03, 0.036, 0.035, skin)
      b.box(0, hy - 0.05 - tilt * 0.04, fz - 0.004, 0.05, 0.009, 0.01, 0x8a3b2f)
      for (const i of sign) b.ball(i * head * 0.46, hy, -0.005, 0.03, 0.05, 0.035, skin)
    }
    // Hair, by person: short, long, a bun, or thinning with age.
    const style = (id >> 2) % 4
    if (!(years > 50 && p.sex === 'M' && style === 3)) {
      b.ball(0, hy + head * 0.18, -0.012, head * 0.97, head * 0.78, head * 0.97, hair)
      if (style === 1 || (p.sex === 'F' && style !== 2))
        b.limb(0, hy - head * 0.25, -head * 0.32, head * 0.8, head * 1.1, head * 0.4, hair)
      if (style === 2)
        b.ball(0, hy + head * 0.42, -head * 0.38, head * 0.42, head * 0.42, head * 0.42, hair)
    }
    if (detail > 1 && (p.job === 'Farmer' || (p.job === 'Forager' && id % 2 === 0))) {
      b.rod(0, hy + head * 0.5, 0, head * 1.75, 0.02, head * 1.75, 0xf2c45a)
      b.cone(0, hy + head * 0.72, 0, head * 1.05, head * 0.45, head * 1.05, 0xe0a335)
    }
    if (movement(w, p).fly) {
      const beat = (pose.lift ?? 0) > 0.2 ? 0.5 * Math.sin(time * 11 + id) : -0.9
      for (const i of sign) {
        b.ball(i * 0.26, shoulder + 0.05 + 0.08 * beat, -0.12, 0.42, 0.04, 0.2, ivory, i * beat)
        b.ball(i * 0.36, shoulder + 0.1 + 0.12 * beat, -0.15, 0.3, 0.03, 0.14, 0xf3ead6, i * beat)
      }
    }
    if (w.avatar?.person === id) {
      // Only the player sees this mark. Nobody in the world can.
      const my = hy + head + 0.32 + 0.04 * Math.sin(time * 2.4)
      b.ball(0, my, 0, 0.1, 0.13, 0.1, 0xfff4c2)
      b.cone(0, my - 0.1, 0, 0.06, 0.08, 0.06, gold, Math.PI)
    }
    if (p.prophet) b.rod(0, hy + head + 0.12, 0, head * 2.2, 0.018, head * 2.2, gold)
  }
  update(
    w: World,
    dt: number,
    paused: boolean,
    level: number,
    center: Point,
    selection?: Selection,
    darkness = 0
  ) {
    const reset = this.world !== w
    if (reset) {
      this.world = w
      this.poses.clear()
      this.times.clear()
    }
    this.lod = level
    this.open = standing(w)
    // Cache architecture around a coarse camera cell. Keep enough padding for
    // tilted views and shadows. Culling this batch avoids submitting distant cities.
    const n = w.config.planet ? w.config.size : 0
    const cx = Math.round(center.x / 12) * 12,
      cz = Math.round(center.z / 12) * 12
    const margin = level > 2 ? 76 : level > 1 ? 106 : 172
    const project = (p: Point) => {
      const x = imageX(n, p.x, cx)
      return n && Math.max(Math.abs(cx - x), Math.abs(cz - p.z)) > margin ? undefined : x
    }
    const revision = [
      n ? cx : 0,
      n ? cz : 0,
      margin,
      w.terrainVersion,
      w.structuresVersion,
      Math.floor(w.day / 15),
      w.buildings.length,
    ].join('.')
    if (reset || revision !== this.revision) {
      this.revision = revision
      this.houses.clear()
      this.lamps.clear()
      this.town = new Architecture(this.houses, this.lamps)
      this.town.roads(w, project)
      this.projected.clear()
      this.shallows.clear()
      for (const structure of w.buildings) {
        const x = project(structure)
        if (x === undefined) continue
        if (seabed(tile(w, structure)))
          for (let dz = -near; dz <= near; dz++)
            for (let dx = -near; dx <= near; dx++) {
              const t = tile(w, { x: structure.x + dx, z: structure.z + dz })
              if (seabed(t)) this.shallows.set(t!.z * w.config.size + t!.x, x + dx)
            }
        this.projected.set(structure.id, x)
        this.town.build(w, structure, x)
      }
      this.town.floor(w, this.shallows)
      this.houses.finish()
      this.lamps.finish()
    }
    this.lamps.mesh.visible = darkness > 0.01 && w.people.length > 0
    this.amberLight.opacity = clamp(darkness * 1.45)
    this.live.clear()
    this.steam.clear()
    const frozen = new Set<number>()
    for (const v of w.villages) {
      if (v.frozen || paused) frozen.add(v.id)
      else this.times.set(v.id, (this.times.get(v.id) ?? 0) + dt)
    }
    for (const m of this.town.mills) this.blades(m)
    if (level > 0.72 && w.people.length)
      for (const s of this.town.smoke) {
        const t = (this.times.get(s.v) ?? 0) * 0.358 + s.x * 0.073
        this.steam.at(s.x, s.y, s.z)
        for (let i = 0; i < 5; i++) {
          const q = (t + i * 0.2) % 1,
            size = 0.097 + 0.23 * Math.sin(Math.PI * q)
          this.steam.box(
            q * q * 0.64 + Math.sin(q * 6) * 0.11,
            q * 1.87,
            q * 0.11,
            size,
            size * 0.96,
            size,
            0xfff8ec,
            q
          )
        }
      }
    if (level > 0.72) for (const s of this.town.flocks) for (let i = 0; i < 2; i++) this.sheep(w, s, i)
    if (this.tick !== w.day && this.poses.size > w.people.length * 1.16) {
      const ids = new Set(w.people.map((p) => p.id))
      for (const id of this.poses.keys()) if (!ids.has(id)) this.poses.delete(id)
    }
    const cull = this.camera && (n || w.people.length > 160)
    if (cull) {
      this.camera!.updateMatrixWorld()
      this.projection.multiplyMatrices(this.camera!.projectionMatrix, this.camera!.matrixWorldInverse)
      this.frustum.setFromProjectionMatrix(this.projection)
    }
    this.visible.clear()
    if (level > 0.72) this.caravans(w, n, center)
    for (const p of w.people) {
      const x = imageX(n, p.x, center.x)
      const selected = selection?.person === p.id || this.steer?.id === p.id
      if (!selected) {
        if (cull) {
          // Test where the figure is drawn, which during the day is not where the simulation left it.
          const drawn = this.poses.get(p.id)
          if (drawn) this.bounds.center.set(imageX(n, drawn.x, center.x), drawn.y + 0.4, drawn.z)
          else this.bounds.center.set(x, height(w, p) + 0.4, p.z)
          if (!this.frustum.intersectsSphere(this.bounds)) continue
        } else if (
          !this.camera &&
          Math.max(Math.abs(p.x - center.x), Math.abs(p.z - center.z)) > 60 / level + 3
        )
          continue
      }
      this.visible.add(p.id)
      this.character(
        w,
        p,
        x,
        paused || p.frozen || frozen.has(p.village) ? -1 : dt,
        p.frozen ? 0 : (this.times.get(p.village) ?? 0),
        selected
      )
    }
    this.tick = w.day
    this.live.finish()
    this.steam.finish()
  }
  /** Where a person's figure stands on screen, which may be a few steps from the simulated spot. */
  where(id: number): Point | undefined {
    return this.poses.get(id)
  }
  pick(ray: T.Raycaster): Selection | undefined {
    const w = this.world
    if (!w) return
    const tmp = new T.Vector3(),
      bounds = new T.Box3()
    let best = Infinity,
      result: Selection | undefined
    for (const p of w.people) {
      const q = this.poses.get(p.id)
      if (!q || !this.visible.has(p.id)) continue
      const scale = (p.species ? w.species?.[p.species - 1]?.stature : 1) ?? 1
      const r = 0.172 * scale + Math.min(0.28, 0.22 / this.lod)
      bounds.min.set(q.x - r, q.y, q.z - r)
      bounds.max.set(q.x + r, q.y + 0.79 * scale, q.z + r)
      if (ray.ray.intersectBox(bounds, tmp)) {
        const d = tmp.distanceToSquared(ray.ray.origin)
        if (d < best) {
          best = d
          result = { person: p.id, point: { x: p.x, z: p.z } }
        }
      }
    }
    for (const b of w.buildings) {
      const x = this.projected.get(b.id)
      if (x === undefined) continue
      const y = seabed(tile(w, b)) ? BED : height(w, b),
        r = b.kind === 'Well' ? 0.593 : b.kind === 'Farm' ? 1.323 : 0.94
      bounds.min.set(x - r, y, b.z - r)
      bounds.max.set(x + r, y + blockHeights[b.kind] * (0.18 + 0.82 * b.progress), b.z + r)
      if (ray.ray.intersectBox(bounds, tmp)) {
        const d = tmp.distanceToSquared(ray.ray.origin)
        if (d < best) {
          best = d
          result = { building: b.id, point: { x: b.x, z: b.z } }
        }
      }
    }
    return result
  }
  dispose() {
    for (const b of [this.houses, this.live, this.steam, this.lamps]) b.dispose()
    this.amberLight.dispose()
    this.solid.dispose()
    this.mist.dispose()
    this.geometry.dispose()
  }
}
