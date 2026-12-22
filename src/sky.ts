import * as T from 'three'
import { clamp, type Point } from './model'

const cube = new T.BoxGeometry()
/** Clouds are heaps of soft, faceted puffs. */
const puffGeometry = new T.IcosahedronGeometry(0.5, 1)
const cloudMaterial = new T.MeshLambertMaterial({ flatShading: true })
const transform = new T.Matrix4()

// Strong underside shading keeps the little banks of cumulus distinct from snow.
function cloud(seed: number) {
  const rand = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  const bank = new T.InstancedMesh(puffGeometry, cloudMaterial, 36)
  const block = (x: number, y: number, z: number, w: number, h: number, d: number, c: number) => {
    bank.setMatrixAt(bank.count, transform.makeScale(w, h, d).setPosition(x, y + h * 0.5, z))
    bank.setColorAt(bank.count++, new T.Color(c))
  }
  bank.count = 0
  // Offset puffs form a broken silhouette instead of a solid rectangular raft.
  const broad = rand() > 0.5 ? -1 : 1
  const puff = (x: number, z: number, w: number, h: number, d: number) => {
    block(x, -0.1 * h, z, w * 1.1, 0.7 * h, d * 1.1, 0xd5e7fa)
    block(x - 0.11, 0.05 * h, z + 0.08, w, 0.95 * h, d, 0xe8f4ff)
    block(x - 0.05, 0.45 * h, z - 0.04, w * 0.72, 0.62 * h, d * 0.72, 0xf5faff)
  }
  puff(0, 0, 3.15, 1.9 + rand(), 2.62)
  puff(-broad * 1.61, -0.32, 1.95, 1.28 + rand() * 0.6, 2)
  puff(broad * 0.48, 1.32, 1.8, 1.02, 1.31)
  puff(broad * 1.58, -0.33, 1.62, 1.22, 1.73)
  puff(-broad * 1.28, 1, 1.41, 0.97, 1.37)
  puff(-broad * 2.55, 0.15, 0.96, 0.65, 0.97)
  puff(broad * 1.69, 0.81, 0.82, 0.7, 0.87)
  puff(broad * 2.9, -0.03, 0.58 + rand() * 0.49, 0.44, 0.71)
  puff(-broad * 0.41, -1.34, 1.31, 1.05, 1.17)
  puff(-broad * 3.8, -0.15, 0.68, 0.38, 0.59)
  return bank
}

const wings = new T.MeshLambertMaterial({ side: T.DoubleSide })
export class Sky {
  group = new T.Group()
  private banks = [
    [-27, -11],
    [28, -9],
    [23, 26],
    [-24, 26],
    [4, -27],
    [-11, 33],
    [41, 16],
    [-42, 10],
  ].map(([u, v], i) => {
    const mesh = cloud(i * 8376)
    this.group.add(mesh)
    return { mesh, u, v }
  })
  private flock = new T.InstancedMesh(cube, wings, 18)
  constructor() {
    this.flock.frustumCulled = false
    this.group.add(this.flock)
    for (let i = 0; i < 18; i++) this.flock.setColorAt(i, new T.Color(i % 3 === 0 ? 0x404257 : 0xfff9dc))
  }
  update(n: number, clock: number, zoom: number, camera: T.Camera, center?: Point) {
    // Repeat the cloud and flight bands across the region as the camera moves.
    // Keep them in world space to preserve parallax when dragging or turning.
    // Fit a whole number of repeats around the equator so the clouds also
    // stay continuous when the camera wraps to the other side of the map.
    const repeat = n / Math.max(1, Math.round(n / 96))
    const cx = center?.x ?? n / 2
    const cz = center?.z ?? n / 2
    const nearest = (value: number, to: number) =>
      center ? value + repeat * Math.round((to - value) / repeat) : value
    const originX = n / 2
    const originZ = center ? n / 4 : n / 2
    const a = Math.PI / 6 + clock * 0.005
    const scale = center ? 1 : 0.66 + n / 192
    const cos = Math.cos(a) * scale,
      sin = Math.sin(a) * scale
    const p = new T.Vector3()
    this.banks.forEach(({ mesh, u, v }, i) => {
      mesh.position.set(
        nearest(originX + cos * u + sin * v, cx),
        (center ? 9.1 : 5.7) + Math.sin(clock * 0.16 + i * 2.1) * 0.39,
        nearest(originZ - sin * u + cos * v, cz)
      )
      p.copy(mesh.position).project(camera)
      const f = clamp((Math.max(Math.abs(p.x), Math.abs(p.y)) - 0.46) * 3.8)
      const fade = center
        ? clamp(
            (repeat * 0.5 - Math.max(Math.abs(mesh.position.x - cx), Math.abs(mesh.position.z - cz))) / 4
          )
        : 1
      const s = fade * f * clamp(2.15 - zoom) * (0.89 + Math.cos(i * 3.7) * 0.31)
      mesh.visible = s > 0.09
      mesh.scale.set(s, s * 0.96, s * 0.98)
    })
    for (let i = 0; i < 6; i++) {
      const t = clock * 0.123 + i * 0.087 + (i > 2 ? 2.77 : 0)
      const r = scale * (20 + (i % 3) * 1.31)
      const x = nearest(originX + r * Math.sin(t), cx),
        z = nearest(originZ + r * Math.cos(t), cz)
      const y = (center ? 8.35 : 5.35) + Math.sin(clock * 0.93 + i * 1.7) * 0.46
      this.flock.setMatrixAt(
        i * 3,
        transform
          .makeRotationY(t)
          .scale(p.set(0.43, 0.13, 0.15))
          .setPosition(x, y, z)
      )
      for (let j = 1; j <= 2; j++) {
        const f = j === 1 ? -1 : 1
        const flap = 0.26 + Math.sin(i * 3.21 + clock * 5.3) * 0.61
        transform
          .makeRotationFromEuler(new T.Euler(-flap * f, t, 0, 'YXZ'))
          .scale(p.set(0.21, 0.09, 0.47))
        transform.setPosition(
          x + 0.24 * f * Math.sin(t),
          y + 0.21 * Math.sin(flap),
          z + 0.24 * f * Math.cos(t)
        )
        this.flock.setMatrixAt(i * 3 + j, transform)
      }
    }
    this.flock.instanceMatrix.needsUpdate = true
  }
}
