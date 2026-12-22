import { clamp, wrap, tile, RISE, type World, type Point } from './model'
import { relief } from './globeArt'

const turn = Math.PI * 2
const northUp = Math.atan2(56, 97)
const oblique = Math.atan2(Math.hypot(56, 97), 98)
const arc = (d: number, n: number) => wrap(d + n / 2, n) - n / 2
export function ramp(a: number, b: number, v: number) {
  const x = clamp((v - a) / (b - a))
  return x * x * (3 - 2 * x)
}
export interface Pixel {
  x: number
  y: number
}
interface Anchor {
  ground: Point
  height: number
  pixel: Pixel
}
const aim = (at: number, to: number, s: number, epsilon = 0.00001) =>
  Math.abs(to - at) < epsilon ? to : at + (to - at) * s

// One lens for the whole journey. A level is an orthographic zoom, including
// in space. The equatorial pixel pitch of the globe sets the surface scale.
export class Flight {
  private world?: World
  private n = 384
  private fit = 0.25
  private offset = 0
  private px = 1
  private wanted = 0
  private velocity = 0
  private target: Point = { x: 0, z: 0 }
  private targetY = 0
  private bearing = northUp
  private pitch = oblique
  private targetBearing = northUp
  private targetPitch = oblique
  private lock?: Anchor
  private destination?: { p: Point; level: number }
  private auto = false
  private last = ''
  width = 1
  height = 1
  level = 0
  center: Point = { x: 0, z: 0 }
  altitude = 0

  get radius() {
    return (this.scale * this.n) / turn
  }
  get scale() {
    return this.px * this.level
  }
  get longitude() {
    return turn * ((this.center.x + 0.5) / this.n - 0.5)
  }
  get latitude() {
    return turn * (0.25 - (this.center.z + 0.5) / this.n)
  }
  get magnification() {
    return this.level / this.fit
  }
  get offsetY() {
    return this.offset * (1 - this.flatten)
  }
  get start() {
    return Math.max(0.635, this.fit * 1.78)
  }
  get end() {
    return this.start * 1.5
  }
  get flatten() {
    return ramp(this.fit * 1.28, this.start, this.level)
  }
  get detail() {
    return ramp(this.start, this.end, this.level)
  }
  get tilt() {
    return ramp(this.end, Math.max(this.end * 1.5, 1.56), this.level)
  }
  get azimuth() {
    return this.tilt * this.bearing
  }
  get polar() {
    return this.tilt * this.pitch
  }
  get orbital() {
    return this.level < this.end
  }

  resize(width: number, height: number, halfSpan: number) {
    if (width === this.width && height === this.height && this.px === height / (2 * halfSpan)) return
    const wide = width > 800,
      portrait = width <= 700 && height >= 644
    const space = portrait ? (height - 384) * 0.48 : height * (wide ? 0.339 : 0.32)
    const radius = Math.min(space, width * (wide ? 0.395 : 0.435))
    const prev = this.fit
    this.width = width
    this.height = height
    this.offset = wide ? -height * 0.025 : portrait ? 8 : 0
    this.px = height / (2 * halfSpan)
    this.fit = (radius * turn) / this.n / this.px
    if (this.level > 0 && this.level <= prev * 1.32) {
      this.level *= this.fit / prev
      if (this.wanted < prev * 1.32) this.wanted *= this.fit / prev
    }
    this.lock = undefined
  }
  reset(w: World, width: number, height: number, halfSpan: number) {
    this.world = w
    this.n = w.config.size
    this.width = 0
    this.resize(width, height, halfSpan)
    this.center = { x: this.facing(w), z: this.n * 0.234 }
    this.target = { ...this.center }
    this.altitude = this.targetY = 0
    this.level = this.wanted = this.fit
    this.pitch = this.targetPitch = oblique
    this.bearing = this.targetBearing = northUp
    this.velocity = 0
    this.auto = false
    this.last = ''
    this.destination = undefined
    this.lock = undefined
  }
  /** The longitude that brings the most towns into view while the first stays well in front. */
  private facing(w: World) {
    const first = w.villages[0].x
    let best = first,
      most = -Infinity
    for (let turned = -0.14; turned <= 0.14; turned += 0.005) {
      const x = first + turned * this.n
      let score = 0
      for (const v of w.villages) {
        const away = (Math.abs(arc(v.x - x, this.n)) / this.n) * turn
        // Past about 72 degrees a town is lost at the edge of the globe.
        if (away < 1.26) score += 1 + 0.2 * Math.cos(away)
      }
      if (score > most + 1e-9) {
        most = score
        best = x
      }
    }
    return wrap(best, this.n)
  }
  private heightAt(p: Point) {
    return Math.max(0, tile(this.world!, p)?.h ?? 0) * RISE
  }
  private bound(p: Point) {
    p.x = wrap(p.x, this.n)
    p.z = clamp(p.z, 0, this.n / 2 - 1)
    return p
  }
  // Same north-up globe-to-grid interpolation as the terrain vertex shader.
  // Surface screen axes come from the camera's azimuth and polar angle.
  private screen(p: Point, center: Point, height: number) {
    const dx = arc(p.x - center.x, this.n),
      dz = p.z - center.z
    const a = this.azimuth,
      tilt = this.polar,
      k = this.flatten
    const east = dx * Math.cos(a) - dz * Math.sin(a)
    const south =
      (dz * Math.cos(a) + dx * Math.sin(a)) * Math.cos(tilt) - (height - this.altitude) * Math.sin(tilt)
    let x = east * this.scale,
      y = south * this.scale
    let visible = true
    if (k < 1) {
      const phi = turn * (0.25 - (p.z + 0.5) / this.n),
        lat = turn * (0.25 - (center.z + 0.5) / this.n),
        delta = (turn * dx) / this.n
      const front = Math.cos(phi) * Math.cos(delta),
        up = Math.sin(phi)
      const r = this.radius * (1 + relief(height / RISE))
      x = x * k + (1 - k) * r * Math.cos(phi) * Math.sin(delta)
      y = y * k - (1 - k) * r * (up * Math.cos(lat) - front * Math.sin(lat))
      visible = k > 0.6 || front * Math.cos(lat) + up * Math.sin(lat) > 0.12
    }
    return { x: this.width / 2 + x, y: this.height / 2 + this.offsetY + y, visible }
  }
  project(p: Point, extra = 0) {
    return this.screen(p, this.center, this.heightAt(p) + extra * this.detail)
  }
  // Invert the smooth projection for both picking and cursor anchoring.
  // In the transition zone neither a sphere nor a plane alone is accurate.
  private solve(pixel: Pixel, unknown: Point, project: (q: Point) => Pixel) {
    const eps = 0.001
    for (let i = 0; i < 7; i++) {
      const q = project(unknown)
      const ex = pixel.x - q.x,
        ey = pixel.y - q.y
      if (Math.abs(ex) + Math.abs(ey) < 0.002) return true
      const u = project({ x: unknown.x + eps, z: unknown.z }),
        v = project({ x: unknown.x, z: unknown.z + eps })
      const a = u.x - q.x,
        b = v.x - q.x,
        c = u.y - q.y,
        d = v.y - q.y
      const det = a * d - b * c
      if (Math.abs(det) < 1e-9) return false
      const dx = (eps * (ex * d - ey * b)) / det,
        dz = (eps * (ey * a - ex * c)) / det
      if (!Number.isFinite(dx + dz) || Math.abs(dx) + Math.abs(dz) > this.n / 3) return false
      unknown.x += dx
      unknown.z += dz
    }
    const q = project(unknown)
    return Math.abs(q.x - pixel.x) + Math.abs(q.y - pixel.y) < 0.5
  }
  at(pixel: Pixel) {
    const x = (pixel.x - this.width / 2) / this.radius,
      y = (this.height / 2 + this.offsetY - pixel.y) / this.radius
    let p = { ...this.center }
    if (this.flatten === 0 && x * x + y * y > 1) return
    if (this.flatten < 0.45 && x * x + y * y < 1) {
      const depth = Math.sqrt(1 - x * x - y * y),
        lat = this.latitude
      const front = depth * Math.cos(lat) - y * Math.sin(lat)
      const phi = Math.asin(clamp(depth * Math.sin(lat) + y * Math.cos(lat), -1, 1))
      p.x += (this.n * Math.atan2(x, front)) / turn
      p.z = this.n * (0.25 - phi / turn) - 0.5
    }
    let h = this.flatten === 1 ? this.altitude : 0
    for (let i = 0; i < 3; i++) {
      if (!this.solve(pixel, p, (q) => this.screen(q, this.center, h))) return
      if (p.z < -0.5 || p.z > this.n / 2 - 0.5) return
      const next = this.heightAt(p)
      if (next === h) break
      h = next
    }
    return this.bound(p)
  }
  private interrupt() {
    this.destination = undefined
    if (this.auto) {
      this.wanted = this.level
      this.velocity = 0
      this.auto = false
      this.target = { ...this.center }
      this.targetY = this.altitude
    }
    this.lock = undefined
  }
  zoom(factor: number, pixel?: Pixel, ground?: Point) {
    const old = this.lock
    this.interrupt()
    this.wanted = clamp(this.wanted * factor, this.fit * 0.7, 18)
    if (!pixel) return
    // An entire wheel burst keeps its original fractional point of contact.
    if (old && Math.hypot(pixel.x - old.pixel.x, pixel.y - old.pixel.y) < 2) {
      this.lock = old
      return
    }
    const p = ground ?? this.at(pixel)
    if (p) {
      this.lock = { ground: p, height: this.heightAt(p), pixel }
      this.targetY = this.lock.height
    }
  }
  pan(dx: number, dy: number) {
    this.interrupt()
    const a = this.azimuth
    const spread = this.flatten + (1 - this.flatten) * Math.max(0.26, Math.cos(this.latitude))
    this.target.x -=
      ((dx * Math.cos(a)) / spread + (dy * Math.sin(a)) / Math.cos(this.polar)) / this.scale
    this.target.z -= ((dy * Math.cos(a)) / Math.cos(this.polar) - dx * Math.sin(a)) / this.scale
    this.bound(this.target)
  }
  rotate(dx: number, dy = 0) {
    this.interrupt()
    if (this.orbital) {
      this.target.x += (this.n * dx) / turn
      this.target.z += (this.n * dy) / turn
      this.bound(this.target)
    } else {
      this.targetBearing += dx
      this.targetPitch = clamp(this.targetPitch + dy, 0.02, 1.21)
    }
  }
  overview() {
    this.interrupt()
    this.auto = true
    this.target = { ...this.center }
    this.wanted = this.fit
  }
  focus(p: Point, level?: number) {
    if (level === undefined && this.destination) {
      this.destination.p = { x: p.x, z: p.z }
      return
    }
    this.lock = undefined
    if (level !== undefined) {
      this.auto = true
      this.destination = undefined
      const distance = Math.hypot(arc(p.x - this.center.x, this.n), p.z - this.center.z)
      if (!this.orbital && distance > 68) {
        this.destination = { p: { x: p.x, z: p.z }, level }
        this.wanted = this.fit
        this.target = { ...this.center }
        return
      }
      this.wanted = clamp(level, this.end * 1.02, 18)
      if (this.orbital) {
        this.targetBearing = northUp
        this.targetPitch = oblique
      }
    }
    this.target = { x: p.x, z: p.z }
    this.targetY = this.heightAt(p) + 0.35
  }
  update(dt: number) {
    const time = clamp(dt, 0, 0.075)
    if (this.destination && this.level < this.fit * 1.28) {
      const { p, level } = this.destination
      this.focus(p, level)
    }
    const glide = 1 - Math.exp(-time * (this.auto ? 12 : 18))
    this.bearing = aim(this.bearing, this.targetBearing, glide)
    this.pitch = aim(this.pitch, this.targetPitch, glide)
    this.altitude = aim(this.altitude, this.targetY, glide)
    this.center.x += arc(this.target.x - this.center.x, this.n) * glide
    this.center.z = aim(this.center.z, this.target.z, glide)
    this.bound(this.center)
    // Critically damp the logarithm. Equal wheel increments feel the same
    // at all altitudes. Bound frame-to-frame travel after a slow GPU frame.
    const error = Math.log(this.level / this.wanted)
    if (Math.abs(error) < 0.00005 && Math.abs(this.velocity) < 0.0005) {
      this.level = this.wanted
      this.velocity = 0
    } else {
      const omega = this.auto ? 10 : 16
      const delta = clamp(error, -7 / omega, 7 / omega)
      const decay = Math.exp(-omega * time)
      const t = (this.velocity + omega * delta) * time
      const shift = (delta + t) * decay - delta
      this.velocity = (this.velocity - omega * t) * decay
      this.level = clamp(this.level * Math.exp(shift), this.fit * 0.7, 18)
    }
    if (this.lock) {
      const { ground, pixel, height } = this.lock
      const q = { ...this.center }
      if (this.solve(pixel, q, (p) => this.screen(ground, p, height))) {
        this.center = this.bound(q)
        this.target = { ...this.center }
      } else this.lock = undefined
    }
    if (!this.destination && this.level === this.wanted) this.auto = false
    const key = [this.level, this.center.x, this.center.z, this.altitude, this.azimuth, this.polar]
      .map((x) => x.toFixed(6))
      .join('/')
    const changed = this.last !== key
    this.last = key
    return changed
  }
}
