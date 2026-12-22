import * as T from 'three'
import { clamp, tile, RISE, type World } from './model'

// Small square things in the air: petals and leaves falling near trees by day, and
// fireflies over the grass after dark. They live in a box that follows the view. Each
// keeps its own place in the world, so moving the camera passes them by.

const COUNT = 220
const SPAN = 17
const cube = new T.BoxGeometry(1, 1, 1)
const transform = new T.Matrix4(),
  turn = new T.Quaternion(),
  angles = new T.Euler(),
  place = new T.Vector3(),
  size = new T.Vector3(),
  shade = new T.Color()
const wrapNear = (v: number, center: number) => v - SPAN * 2 * Math.round((v - center) / (SPAN * 2))
const pick = (i: number, k: number) => {
  const h = Math.imul(i * 374761393 + k * 668265263, 1274126177)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
const petals = [0xf7b8cf, 0xffe9a8, 0xa9cc4a, 0xf4a025]

export class Motes {
  mesh = new T.InstancedMesh(cube, new T.MeshBasicMaterial(), COUNT)
  constructor() {
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    for (let i = 0; i < COUNT; i++) this.mesh.setColorAt(i, shade.set(0xffffff))
  }
  update(
    w: World,
    eye: T.Vector3 | undefined,
    time: number,
    darkness: number,
    weather: number,
    above: boolean
  ) {
    this.mesh.visible = !!eye && weather < 0.6
    if (!eye || !this.mesh.visible) return
    const night = darkness > 0.3
    for (let i = 0; i < COUNT; i++) {
      const drift = night ? 0.12 : 0.35
      const x = wrapNear(pick(i, 1) * 97 + time * drift + Math.sin(time * 0.5 + i) * 0.7, eye.x),
        z = wrapNear(pick(i, 2) * 89 + Math.cos(time * 0.4 + i * 1.7) * 0.9, eye.z)
      const t = tile(w, { x: Math.round(x), z: Math.round(z) })
      const land = !!t && t.h > 0
      const kind = night ? 0 : pick(i, 3) < 0.7 ? 1 : 2
      const ground = land ? t.h * RISE : 0
      // Petals fall and start again. Pollen and fireflies hang in the air.
      const fall = (pick(i, 4) + time * 0.06) % 1
      const y =
        kind === 1
          ? ground + 2.6 * (1 - fall)
          : ground + 0.25 + pick(i, 5) * (night ? 1 : 2.2) + 0.18 * Math.sin(time * 0.9 + i * 2.3)
      const glow = night ? clamp(Math.sin(time * 1.6 + i * 5.1) * 1.6) : 1
      const near = clamp((SPAN - Math.hypot(x - eye.x, z - eye.z)) / 4)
      let s = kind === 0 ? 0.034 * glow : kind === 1 ? 0.05 : 0.016
      // From above they are drawn larger, or they would be lost between pixels.
      if (above) s *= kind === 0 ? 1.9 : kind === 1 ? 1.7 : 0
      if (!land || (kind === 0 && t.h < 2) || (kind === 1 && !leafy(w, x, z))) s = 0
      s *= near
      place.set(x, y, z)
      size.set(s, kind === 1 ? s * 0.25 : s, s)
      turn.setFromEuler(angles.set(kind === 1 ? time + i : 0, i, kind === 1 ? time * 0.7 : 0))
      this.mesh.setMatrixAt(i, transform.compose(place, turn, size))
      if (kind === 0) shade.setHex(0xe9ff7a)
      else if (kind === 1) shade.setHex(petals[i % 4])
      else shade.setHex(0xfff7d6)
      this.mesh.setColorAt(i, shade)
    }
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.needsUpdate = true
  }
}
/** Petals only fall where there is a tree to fall from. */
function leafy(w: World, x: number, z: number) {
  for (let dz = -1; dz <= 1; dz++)
    for (let dx = -1; dx <= 1; dx++)
      if (tile(w, { x: Math.round(x) + dx, z: Math.round(z) + dz })?.trees) return true
  return false
}
