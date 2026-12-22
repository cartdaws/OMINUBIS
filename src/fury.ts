import * as T from 'three'
import { matter, type MatterName } from './calamity'
import { burning, molten, ongoing, surge, type Hazard } from './disasters'
import { RISE, clamp, tile, wrap, type Point, type World } from './model'

// Disasters as they look: walls of water, funnels, plumes and fireballs, all in cubes. The
// simulation settles a disaster in one stroke, at the moment it is sent or at midnight. Here it
// takes the time it should: the wave runs in before the houses fall, and the fireball lands
// before there is a crater. Nothing here changes the world.

const cube = new T.BoxGeometry(1, 1, 1)
const m4 = new T.Matrix4(),
  spin = new T.Quaternion(),
  turn = new T.Euler(),
  place = new T.Vector3(),
  size = new T.Vector3(),
  tone = new T.Color()
const golden = 2.399963

/** A buffer of cubes, refilled every frame. */
class Pile {
  mesh: T.InstancedMesh
  constructor(
    material: T.Material,
    private room: number,
    shadow = false
  ) {
    this.mesh = new T.InstancedMesh(cube, material, room)
    this.mesh.frustumCulled = false
    this.mesh.castShadow = shadow
    this.mesh.count = 0
    this.mesh.setColorAt(0, tone.set(0xffffff))
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  clear() {
    this.mesh.count = 0
  }
  put(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: number | T.Color,
    rx = 0,
    ry = 0,
    rz = 0
  ) {
    const i = this.mesh.count
    if (i >= this.room || w <= 0.001 || h <= 0.001) return
    this.mesh.count++
    if (rx || ry || rz) spin.setFromEuler(turn.set(rx, ry, rz))
    else spin.identity()
    this.mesh.setMatrixAt(i, m4.compose(place.set(x, y, z), spin, size.set(w, h, d)))
    this.mesh.setColorAt(i, typeof color === 'number' ? tone.setHex(color) : color)
  }
  finish() {
    this.mesh.visible = this.mesh.count > 0
    if (!this.mesh.count) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.needsUpdate = true
  }
}

/** A number from 0 to 1 that is always the same for the same pair. */
const luck = (a: number, b: number) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x6b43a9b5, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296
}
const ease = (a: number, b: number, v: number) => {
  const x = clamp((v - a) / (b - a))
  return x * x * (3 - 2 * x)
}
const motley = [0xd8443a, 0x3f7fd0, 0xf2c14b, 0x58a65c, 0xe9e2d2, 0x9b5fc0, 0xe07a3a]

type Tide = { x: number; z: number; ground: number; depth: number; at: number }
type Sight = {
  /** When it began, on the clock of this module. */
  born: number
  x: number
  z: number
  /** For water: when each tile is reached, and how deep. */
  tides?: Tide[]
  swell?: Tide[]
  /** Ruins that fell with it, for their dust. */
  rubble?: Point[]
}
/** How long the old scene stays on screen, so that what falls does not fall before it is struck. */
const holds: Partial<Record<Hazard['form'], number>> = {
  strike: 1.5,
  wave: 2.7,
  flood: 1.1,
  quake: 0.5,
  slide: 0.6,
  pit: 0.5,
  eruption: 0.7,
}
/** Seconds that the opening of each shape lasts. */
const openings: Partial<Record<Hazard['form'], number>> = {
  strike: 6,
  wave: 9,
  flood: 7,
  quake: 3.6,
  slide: 3.5,
  pit: 3,
  eruption: 6,
}

export class Fury {
  readonly group = new T.Group()
  private solid = new Pile(new T.MeshLambertMaterial(), 2600, true)
  private light = new Pile(new T.MeshBasicMaterial({ fog: false }), 2200)
  private mist = new Pile(
    new T.MeshLambertMaterial({ transparent: true, opacity: 0.5, depthWrite: false }),
    1100
  )
  private sights = new Map<number, Sight>()
  private world?: World
  private time = 0
  /** Shake of the view, in tiles. */
  shake = 0
  /** Light lost to clouds, ash or darkness, 0 to 1. */
  gloom = 0
  /** Brightness of a flash, 0 to 1. */
  flash = 0
  private focus: Point = { x: 0, z: 0 }
  /** How far across the view reaches, in tiles. */
  private span = 20
  private level = 1
  /** How loud it is, 0 to 1, and whether the noise is high like wind or low like the ground. */
  roar = 0
  pitch = 200
  /** Something is unfolding that should be seen even while time stands still. */
  busy = false
  /** The world should be drawn as it was a moment ago. */
  holding = false
  constructor() {
    this.mist.mesh.renderOrder = 4
    this.group.add(this.solid.mesh, this.light.mesh, this.mist.mesh)
  }

  update(w: World, dt: number, paused: boolean, day: number, center: Point, level: number) {
    const list = ongoing(w)
    if (this.world !== w) {
      this.world = w
      this.sights.clear()
      // What was already under way when this world came on screen has no opening to show.
      for (const h of list) this.sights.set(h.id, { born: this.time - 1000, x: h.x, z: h.z })
    }
    if (!paused || this.busy) this.time += Math.min(dt, 0.1)
    this.focus = center
    this.level = level
    this.span = clamp(27 / Math.max(0.4, level) + 7, 9, 44)
    this.shake = this.gloom = this.flash = this.roar = 0
    this.busy = this.holding = false
    for (const pile of [this.solid, this.light, this.mist]) pile.clear()
    const n = w.config.planet ? w.config.size : 0
    const live = new Set<number>()
    for (const h of list) {
      live.add(h.id)
      let s = this.sights.get(h.id)
      if (!s) {
        // Give the view a moment to get there first.
        const fresh = w.day - h.start < 1
        s = { born: this.time + (fresh ? 0.7 : -1000), x: h.x, z: h.z }
        this.sights.set(h.id, s)
      }
      const t = this.time - s.born,
        opening = openings[h.form] ?? 0
      if (t < opening) this.busy = true
      if (t < (holds[h.form] ?? 0)) this.holding = true
      // Drift through the day instead of jumping at midnight.
      const aim = { x: h.x + h.dx * day, z: h.z + h.dz * day }
      const gap = n ? ((aim.x - s.x + n * 1.5) % n) - n / 2 : aim.x - s.x
      const k = Math.abs(gap) > 20 ? 1 : 1 - Math.exp(-3 * dt)
      s.x += gap * k
      s.z += (aim.z - s.z) * k
      const x = n ? s.x + n * Math.round((center.x - s.x) / n) : s.x
      const away = Math.hypot(x - center.x, s.z - center.z)
      if (away > h.radius * (h.form === 'eruption' ? 4 : 1) + 70 / Math.max(0.6, level) + 6) continue
      const near = clamp(1 - (away - h.radius) / 26)
      this.listen(h, t, near * Math.min(1, 0.35 + level / 2))
      this.show(w, h, s, x, t, clamp(1.9 / level, 1, 2.2), clamp(1 - (away - h.radius) / 26))
    }
    for (const id of this.sights.keys()) if (!live.has(id)) this.sights.delete(id)
    this.embers(w, center, level)
    for (const pile of [this.solid, this.light, this.mist]) pile.finish()
  }

  private listen(h: Hazard, t: number, near: number) {
    const after = (from: number, length: number) => (t < from ? 0 : clamp(1 - (t - from) / length))
    const [loud, pitch] = (
      {
        eruption: [0.45 + 0.55 * after(0, 5), 130],
        wave: [0.95 * ease(0.2, 2.6, t) * (1 - ease(4, 9, t)), 420],
        flood: [0.7 * after(0.4, 6), 520],
        quake: [after(0, 3.5), 90],
        strike: [t < 1.5 ? 0.5 * ease(0, 1.5, t) : after(1.5, 3.5), t < 1.5 ? 900 : 110],
        slide: [0.9 * after(0, 3), 170],
        pit: [0.8 * after(0, 2.4), 120],
        whirl: [0.8, 520],
        storm: [0.5, 700],
        rain: [0.25, 1900],
        shower: [0.5, 160],
        blaze: [0.4, 900],
        swarm: [0.25, 2400],
        cloud: [0.12, 300],
        spell: [0.08, 240],
      } as Record<Hazard['form'], [number, number]>
    )[h.form]
    if (loud * near <= this.roar) return
    this.roar = loud * near
    this.pitch = pitch
  }
  private ground(w: World, x: number, z: number) {
    return Math.max(0, tile(w, { x, z })?.h ?? 0) * RISE
  }
  private show(w: World, h: Hazard, s: Sight, x: number, t: number, big: number, near: number) {
    const at = { x, z: s.z },
      y = this.ground(w, x, s.z),
      p = Math.sqrt(h.power)
    switch (h.form) {
      case 'eruption':
        this.eruption(w, h, at, y, t, big, near)
        break
      case 'wave':
      case 'flood':
        this.water(w, h, s, x - h.x, t, near)
        break
      case 'quake':
        this.shake += near * h.power * 0.2 * clamp(1 - t / 3) * (t > 0 ? 1 : 0)
        this.dust(w, at, h.radius * 0.7, t, 60, 0xb8a78c)
        break
      case 'strike':
        this.fireball(w, h, at, y, t, h.radius * 0.42, 0, near)
        break
      case 'slide':
        this.shake += near * 0.09 * clamp(1 - t / 2.4) * (t > 0 ? 1 : 0)
        this.dust(w, at, h.radius * 0.8, t, 80, 0xa9977e)
        this.boulders(w, at, h, t)
        break
      case 'pit':
        this.shake += near * 0.08 * clamp(1 - t / 2) * (t > 0 ? 1 : 0)
        this.dust(w, at, h.radius, t, 60, 0xa08a6c)
        break
      case 'whirl':
        this.funnel(h, at, y, p, big)
        break
      case 'storm':
        this.clouds(h, at, big)
        this.fall(w, h, at, h.power > 1.3 ? 520 : 380, big, 0.75)
        if (
          h.also?.includes('lightning') ||
          h.matter === 'lightning' ||
          (h.matter === 'water' && h.power > 1.2)
        )
          this.bolts(w, h, at, near)
        this.gloom = Math.max(this.gloom, clamp(0.42 + 0.13 * h.power, 0, 0.8) * near)
        break
      case 'rain':
        this.fall(w, h, at, 460, big, 0.12)
        if (!['beauty', 'plenty', 'coins', 'fire'].includes(h.matter))
          this.gloom = Math.max(this.gloom, 0.24 * near)
        if (h.matter === 'lightning') this.bolts(w, h, at, near)
        if (h.matter === 'ash') this.gloom = Math.max(this.gloom, 0.3 * near)
        break
      case 'shower':
        for (let i = 0; i < 4 + h.power * 2; i++) {
          const beat = this.time * 0.42 + i / 5,
            k = Math.floor(beat)
          const a = luck(h.id * 7 + i, k) * 6.283,
            r = h.radius * Math.sqrt(luck(k, h.id + i))
          const q = { x: x + Math.cos(a) * r, z: s.z + Math.sin(a) * r }
          this.fireball(w, h, q, this.ground(w, q.x, q.z), (beat - k) * 2.6, 0.3 * big, 1, near * 0.16)
        }
        break
      case 'cloud':
        this.fog(w, h, at, big)
        break
      case 'swarm':
        this.swarm(w, h, at, big)
        break
      case 'blaze':
        this.fire(w, h, x - s.x, big)
        break
      case 'spell':
        if (h.matter === 'dark') this.gloom = Math.max(this.gloom, 0.8 * clamp(near * 1.6))
        else this.fall(w, h, at, h.matter === 'ice' ? 190 : 80, big, 0.2)
        break
    }
  }

  /** Lava glows wherever it lies, and ground that burned yesterday still smoulders. */
  private embers(w: World, center: Point, level: number) {
    if (!w.disasters?.active.length && !Object.keys(w.disasters?.mending ?? {}).length) return
    const reach = Math.min(34, 40 / Math.max(0.7, level)),
      n = w.config.size
    const x0 = Math.round(center.x),
      z0 = Math.round(center.z)
    for (let dz = -reach; dz <= reach; dz++)
      for (let dx = -reach; dx <= reach; dx++) {
        const x = Math.round(x0 + dx),
          z = Math.round(z0 + dz),
          t = tile(w, { x, z })
        if (!t || (t.lava === undefined && t.burnt === undefined)) continue
        const i = z * n + wrap(x, n),
          y = Math.max(0, t.h) * RISE
        if (molten(w, t)) {
          const heat = 0.5 + 0.5 * Math.sin(this.time * 1.3 + luck(i, 1) * 6.3)
          tone.setHex(0xd8300c).lerp(new T.Color(0xffb52e), heat * 0.75)
          this.light.put(x, y + 0.03, z, 1, 0.08, 1, tone.clone())
          // A crust drifts over the top and breaks apart.
          const cx = 0.3 * Math.sin(this.time * 0.35 + i),
            cz = 0.3 * Math.cos(this.time * 0.28 + i * 1.7)
          this.solid.put(x + cx, y + 0.08, z + cz, 0.34, 0.04, 0.26, 0x35211f)
          if (luck(i, 5) < 0.2) this.puff(x, y, z, i, 0x5a4a48, 0.35)
        } else if (burning(w, t) && luck(i, 2) < 0.5) this.puff(x, y, z, i, 0x5c5654, 0.3)
      }
  }
  private puff(x: number, y: number, z: number, seed: number, color: number, wide: number) {
    const q = (this.time * 0.22 + luck(seed, 9)) % 1,
      s = wide * (0.4 + q) * Math.sin(Math.PI * q)
    this.mist.put(x + q * 0.7, y + 0.2 + q * 2.2, z, s, s, s, color, q, q * 2)
  }

  private eruption(w: World, h: Hazard, at: Point, y: number, t: number, big: number, near: number) {
    const m = matter(h.matter),
      top = y + 0.2,
      p = Math.sqrt(h.power)
    const age = clamp((w.day - h.start) / Math.max(1, h.end - h.start)),
      might = p * (1 - 0.6 * age) * ease(0, 1.2, t)
    const smoke = h.also?.includes('ash') || h.matter === 'lava' ? 0x4c4548 : m.color
    for (let i = 0; i < 84; i++) {
      const q = (this.time * 0.11 + i / 84) % 1,
        r = (0.35 + 3.6 * q * q) * might,
        a = i * golden + this.time * 0.25
      const s = (0.55 + 1.9 * q) * might * (1 - 0.7 * ease(0.8, 1, q))
      tone.setHex(smoke).lerp(new T.Color(q < 0.16 ? m.color : 0x9a9294), q < 0.16 ? 1 - q * 5 : q * 0.5)
      const pile = q < 0.09 && m.glow ? this.light : i % 3 ? this.solid : this.mist
      pile.put(
        at.x + Math.cos(a) * r + q * q * 4.5 * might,
        top + q * 11 * might,
        at.z + Math.sin(a) * r * 0.8,
        s,
        s * 0.9,
        s,
        tone.clone(),
        q * 2,
        a
      )
    }
    // Bombs thrown clear of the crater.
    const thrown = t < 5 ? 34 : 16
    for (let i = 0; i < thrown; i++) {
      const beat = this.time / 2.3 + i / thrown,
        k = Math.floor(beat),
        q = beat - k
      const a = luck(i, k) * 6.283,
        reach = (2 + 6 * luck(k, i)) * might,
        s = (0.14 + 0.16 * luck(i + 50, k)) * big
      const high = top + (13 * q - 16 * q * q) * might
      const ground = this.ground(w, at.x + Math.cos(a) * reach * q, at.z + Math.sin(a) * reach * q)
      if (high < ground) continue
      const pile = m.glow ? this.light : this.solid
      const color = h.noun ? motley[i % 7] : i % 3 ? m.color : 0xffd24a
      pile.put(
        at.x + Math.cos(a) * reach * q,
        high,
        at.z + Math.sin(a) * reach * q,
        s,
        s,
        s,
        m.glow ? color : m.color,
        q * 5,
        q * 7
      )
    }
    this.fall(w, { ...h, matter: h.also?.[0] ?? h.matter, radius: h.radius * 3 }, at, 120, big, 0.15)
    if (t > 0 && t < 5) {
      this.flash = Math.max(this.flash, 0.5 * near * clamp(1 - t / 0.7))
      this.dust(w, at, h.radius * 1.3, t, 70, 0x5d5553)
    }
    this.shake += near * (0.16 * h.power * clamp(1 - t / 4) * (t > 0 ? 1 : 0) + 0.008 * might)
    this.gloom = Math.max(this.gloom, 0.22 * near * might)
  }

  /** Where the water goes and when it gets there, worked out once. */
  private chart(w: World, h: Hazard, s: Sight) {
    const depth = surge(w, h),
      n = w.config.size,
      deepest = Math.max(0.1, ...depth.values())
    s.tides = []
    s.swell = []
    const sea = new Map<number, number>(),
      queue: [number, number, number][] = []
    for (const [i, d] of depth) {
      const x = i % n,
        z = Math.floor(i / n)
      const from = Math.hypot(((x - h.x + n * 1.5) % n) - n / 2, z - h.z)
      const at = h.form === 'flood' ? 0.4 + from * 0.14 : 2.3 + 2.4 * (1 - d / deepest)
      s.tides.push({ x, z, ground: w.tiles[i].h * RISE, depth: d * RISE, at })
      if (h.form === 'wave')
        for (const [dx, dz] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const q = tile(w, { x: x + dx, z: z + dz })
          if (!q || q.h > 0 || q.river) continue
          const j = q.z * n + q.x
          if (sea.has(j)) continue
          sea.set(j, 0)
          queue.push([q.x, q.z, 0])
        }
    }
    // The wave first shows as a ridge far out, so follow the water back from the coast.
    for (let k = 0; k < queue.length && queue.length < 1500; k++) {
      const [x, z, d] = queue[k]
      s.swell.push({ x, z, ground: 0, depth: (1.5 + 1.3 * h.power) * RISE, at: 2.15 - d * 0.17 })
      if (d >= 11) continue
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const q = tile(w, { x: x + dx, z: z + dz })
        if (!q || q.h > 0) continue
        const j = q.z * n + q.x
        if (sea.has(j)) continue
        sea.set(j, d + 1)
        queue.push([q.x, q.z, d + 1])
      }
    }
  }
  private water(w: World, h: Hazard, s: Sight, shift: number, t: number, near: number) {
    if (t > 10) return
    if (!s.tides) this.chart(w, h, s)
    const n = w.config.size,
      m = matter(h.matter),
      salt = h.matter === 'water'
    const body = new T.Color(salt ? 0x1f8fb8 : m.color),
      crest = new T.Color(salt ? 0xeafcff : 0xfff0c0)
    const pile = m.glow ? this.light : this.solid
    const draw = (q: Tide, high: number, foam: number) => {
      if (high < 0.03) return
      const x = q.x + shift + n * Math.round((h.x - q.x) / n)
      const jag = 1 + 0.12 * Math.sin(this.time * 6 + q.x * 1.7 + q.z * 2.3)
      pile.put(x, q.ground + (high * jag) / 2, q.z, 1, high * jag, 1, body)
      if (foam > 0.08)
        pile.put(x, q.ground + high * jag + 0.05, q.z, 1.02, 0.12 * foam + 0.03, 1.02, crest)
    }
    for (const q of s.swell!) {
      const g = (t - q.at) / 0.42
      // It rears up as it nears the shore.
      const lift = Math.exp(-g * g) * (0.45 + 0.55 * clamp(1 - (2.15 - q.at) / 1.9))
      draw(q, q.depth * lift * 1.5, lift)
    }
    for (const q of s.tides!) {
      const g = t - q.at
      if (g < 0) continue
      const lift = ease(0, 0.35, g) * (1 - ease(1.6, 4.6, g))
      draw(q, q.depth * lift * (1 + 0.5 * Math.exp(-g * 3)), Math.exp(-g * 1.6))
      if (g < 0.8 && luck(q.x, q.z) < 0.2) {
        const f = g / 0.8
        this.light.put(
          q.x + shift + n * Math.round((h.x - q.x) / n),
          q.ground + q.depth + f * 1.4 - f * f,
          q.z,
          0.12,
          0.12,
          0.12,
          crest
        )
      }
    }
    if (h.form === 'wave') this.shake += near * 0.05 * h.power * ease(1, 2.4, t) * (1 - ease(3.5, 6, t))
  }

  /** A burning stone, its landing, and what it throws up. `beat` marks the small endless kind. */
  private fireball(
    w: World,
    h: Hazard,
    at: Point,
    y: number,
    t: number,
    r: number,
    beat: number,
    near: number
  ) {
    const m = matter(h.matter),
      flying = beat ? 1 : 1.5,
      hot = h.matter === 'stone' || !!m.glow
    if (t < 0) return
    if (t < flying) {
      const q = 1 - t / flying
      const x = at.x + q * 15,
        z = at.z - q * 11,
        high = y + q * 26
      const skin = h.noun ? motley[h.id % 7] : h.matter === 'stone' ? 0x5a4038 : m.color
      this.solid.put(x, high, z, r * 1.5, r * 1.5, r * 1.5, skin, t * 5, t * 4)
      for (let i = 0; i < (beat ? 6 : 22); i++) {
        const b = i / (beat ? 6 : 22),
          s = r * (1.15 - 1.05 * b) * (0.7 + 0.6 * luck(i, 6)),
          // Behind the rock, so that the rock itself is seen.
          far = r * (1.1 + 10 * b)
        const pile = hot ? this.light : this.mist
        pile.put(
          x + far * 0.5 + (luck(i, 3) - 0.5) * r * 1.3,
          high + far * 0.87 + (luck(i, 4) - 0.5) * r * 1.3,
          z - far * 0.37 + (luck(i, 5) - 0.5) * r * 1.3,
          s,
          s,
          s,
          hot
            ? [0xffe08a, 0xffa030, 0xf0701e, 0xc93a16][Math.min(3, Math.floor(b * 3 + luck(i, 9) * 1.4))]
            : m.color,
          i,
          t * 3
        )
      }
      return
    }
    const g = t - flying
    if (g > (beat ? 1.2 : 5)) return
    this.flash = Math.max(this.flash, near * clamp(1 - g / 0.35))
    this.shake += near * 0.5 * r * clamp(1 - g / 1.1)
    const bits = beat ? 9 : 56
    for (let i = 0; i < bits; i++) {
      const a = i * golden,
        speed = (2 + 5 * luck(i, h.id)) * r,
        up = (4 + 7 * luck(h.id, i)) * Math.sqrt(r)
      const x = at.x + Math.cos(a) * speed * g,
        z = at.z + Math.sin(a) * speed * g,
        high = y + up * g - 7 * g * g,
        s = r * 0.26 * (0.5 + luck(i, 8))
      if (high < this.ground(w, x, z)) continue
      const pile = hot && i % 2 ? this.light : this.solid
      pile.put(
        x,
        high,
        z,
        s,
        s,
        s,
        hot && i % 2 ? 0xff9a35 : h.noun || !hot ? m.color : 0x5b473d,
        g * 5,
        a
      )
    }
    if (beat) return
    // A ring of dust runs outward, and a column climbs behind it.
    for (let i = 0; i < 44; i++) {
      const a = i * golden,
        d = r * (1 + 7 * ease(0, 2, g)),
        s = r * (0.7 + 0.8 * g) * clamp(1 - g / 3)
      this.mist.put(
        at.x + Math.cos(a) * d,
        y + 0.3 + s * 0.4,
        at.z + Math.sin(a) * d,
        s,
        s * 0.8,
        s,
        0xc0ab90,
        a,
        g
      )
    }
    for (let i = 0; i < 40; i++) {
      const q = i / 40,
        rise = ease(0, 3, g) * 9 * r * 0.6
      const wide = q > 0.65 ? (q - 0.5) * 6 : 0.8
      const s = r * (0.8 + q) * clamp(1.25 - g / 4)
      tone.setHex(0x6b5a50).lerp(new T.Color(0xff7a28), clamp(1 - g * 1.1))
      const pile = g < 0.8 ? this.light : this.mist
      pile.put(
        at.x + Math.cos(i * golden) * wide * r * 0.5,
        y + q * rise,
        at.z + Math.sin(i * golden) * wide * r * 0.5,
        s,
        s,
        s,
        tone.clone(),
        i
      )
    }
  }

  private funnel(h: Hazard, at: Point, y: number, p: number, big: number) {
    const m = matter(h.matter),
      tall = 8.5 * p,
      odd = h.matter !== 'wind'
    const sway = (q: number, k: number) => Math.sin(this.time * 0.9 + q * 3 + k) * q * 1.1 * p
    for (let i = 0; i < 190; i++) {
      const q = (i / 190 + this.time * 0.05) % 1,
        r = (0.22 + 2.5 * q ** 1.7) * p,
        a = i * golden + this.time * (9 - 5 * q)
      const s = (0.2 + 0.5 * q) * p
      const strange = odd && i % 3 === 0
      tone
        .setHex(strange ? (h.noun ? motley[i % 7] : m.color) : 0x8d949b)
        .lerp(new T.Color(0x4f555e), q * 0.7)
      const pile = strange && m.glow ? this.light : i % 2 ? this.solid : this.mist
      pile.put(
        at.x + sway(q, 0) + Math.cos(a) * r,
        y + q * tall,
        at.z + sway(q, 2) + Math.sin(a) * r,
        s,
        s * 0.6,
        s,
        strange && !h.noun ? m.color : tone.clone(),
        0,
        -a
      )
    }
    // What it has picked up goes round with it.
    for (let i = 0; i < 26; i++) {
      const q = (luck(i, 1) + this.time * 0.09) % 1,
        r = (1.2 + 2.4 * luck(i, 2)) * p,
        a = -this.time * (3 + 2 * luck(i, 3)) + i * golden
      const s = (0.1 + 0.16 * luck(i, 4)) * big
      const color = odd ? (h.noun ? motley[i % 7] : m.color) : [0x8a5a34, 0x5c8a3c, 0x9a948a][i % 3]
      this.solid.put(
        at.x + sway(q, 0) + Math.cos(a) * r,
        y + 0.2 + q * tall * 0.7,
        at.z + Math.sin(a) * r,
        s,
        s,
        s,
        color,
        this.time * 4 + i,
        i
      )
    }
    for (let i = 0; i < 24; i++) {
      const a = i * golden + this.time * 2.4,
        r = (0.8 + 1.3 * luck(i, 6)) * p,
        s = 0.55 * p
      this.mist.put(
        at.x + Math.cos(a) * r,
        y + 0.25,
        at.z + Math.sin(a) * r,
        s,
        s * 0.6,
        s,
        0xb7a68a,
        0,
        a
      )
    }
  }

  /** Banks of cloud turning about an eye. They thin out in the middle, so the land can be seen. */
  private clouds(h: Hazard, at: Point, big: number) {
    const great = h.power >= 1.3,
      m = matter(h.matter)
    const dark = new T.Color(h.matter === 'water' || h.matter === 'lightning' ? 0x59636f : m.color).lerp(
      new T.Color(0x4b545f),
      0.45
    )
    const count = great ? 150 : 80
    for (let i = 0; i < count; i++) {
      const q = Math.sqrt((i + 0.5) / count),
        arm = great ? Math.floor(i % 3) * 2.094 + q * 3.4 : i * golden
      const r = h.radius * (0.42 + 0.72 * q),
        a = arm + luck(i, 2) * 0.55 - this.time * (great ? 0.16 : 0.03)
      const s = (1.1 + 1.7 * luck(i, 3)) * Math.min(1.5, big) * (0.7 + 0.5 * q)
      // Up close they would only be in the way.
      const x = at.x + Math.cos(a) * r,
        z = at.z + Math.sin(a) * r
      if (this.level > 1.5 && Math.hypot(x - this.focus.x, z - this.focus.z) < 26 / this.level) continue
      const bob = 0.3 * Math.sin(this.time * 0.5 + i)
      this.mist.put(
        at.x + Math.cos(a) * r,
        9.6 + bob + luck(i, 5),
        at.z + Math.sin(a) * r,
        s * 1.6,
        s * 0.5,
        s * 1.2,
        dark,
        0,
        -a
      )
    }
  }

  /** Things coming down out of the sky. */
  private fall(w: World, h: Hazard, at: Point, count: number, big: number, slant: number) {
    const m = matter(h.matter),
      [wide, tall] = m.piece
    const slow = ['ash', 'ice', 'beauty', 'sand', 'heat', 'drought'].includes(h.matter)
    const speed = slow
      ? 1.5
      : h.noun || ['beasts', 'plenty', 'coins', 'stone', 'objects'].includes(h.matter)
        ? 6.5
        : 13
    const lying = ['heat', 'drought', 'sand'].includes(h.matter)
    const pile = m.glow ? this.light : this.solid
    const wind = slant * (h.dx >= 0 ? 1 : -1)
    const s = big * (0.95 + 0.25 * Math.min(2, h.power)) * (h.noun || speed === 6.5 ? 1.5 : 1.15)
    for (let i = 0; i < count; i++) {
      const cycle = 11 / speed,
        beat = this.time / cycle + luck(i, 7),
        k = Math.floor(beat),
        q = beat - k
      // Only what falls in view is drawn, so a wide storm is as thick as a small one.
      const wide0 = Math.min(h.radius, this.span),
        from = h.radius <= this.span ? at : this.focus
      const a = luck(i, k) * 6.283,
        r = wide0 * Math.sqrt(luck(k + 9, i))
      const x0 = from.x + Math.cos(a) * r,
        z = from.z + Math.sin(a) * r
      if (Math.hypot(x0 - at.x, z - at.z) > h.radius) continue
      const ground = this.ground(w, x0, z)
      const high = lying ? ground + 0.3 + 1.8 * luck(i, 4) : ground + (1 - q) * 11
      const x =
        x0 -
        wind * (1 - q) * 7 +
        (lying ? (q - 0.5) * 9 * (0.4 + slant * 2) : slow ? Math.sin(this.time + i) * 0.4 : 0)
      const color = h.noun
        ? motley[i % 7]
        : h.matter === 'beauty'
          ? [m.color, 0xffe9a8, 0xc9a5f0][i % 3]
          : m.color
      const tumble = tall < 0.4 && !slow
      pile.put(
        x,
        high,
        z,
        wide * s,
        tall * s,
        wide * s,
        color,
        tumble ? q * 9 + i : 0,
        tumble || slow ? i + q * 4 : 0,
        tall > 0.4 ? wind * 0.6 : 0
      )
      // A splash where it lands.
      if (!slow && q > 0.95) this.mist.put(x, ground + 0.06, z, 0.28 * s, 0.05, 0.28 * s, m.color)
    }
  }
  private bolts(w: World, h: Hazard, at: Point, near: number) {
    for (let i = 0; i < 2; i++) {
      const beat = this.time / (2.1 / Math.sqrt(h.power)) + i * 0.47,
        k = Math.floor(beat),
        q = (beat - k) * 2.1
      if (q > 0.24) continue
      const a = luck(k, h.id + i) * 6.283,
        r = h.radius * 0.8 * Math.sqrt(luck(k + 3, i))
      let x = at.x + Math.cos(a) * r,
        z = at.z + Math.sin(a) * r
      const ground = this.ground(w, x, z)
      for (let y = ground; y < 10; y += 0.75) {
        const wide = 0.09 + 0.05 * Math.sin(this.time * 90)
        this.light.put(x, y + 0.4, z, wide, 0.86, wide, 0xfdf6cf, 0, 0, (luck(k, y * 9) - 0.5) * 0.9)
        x += (luck(k, y * 7 + i) - 0.5) * 0.95
        z += (luck(y * 5 + i, k) - 0.5) * 0.7
      }
      this.flash = Math.max(this.flash, 0.36 * near * clamp(1 - q / 0.24))
    }
  }
  private fog(w: World, h: Hazard, at: Point, big: number) {
    const m = matter(h.matter)
    for (let i = 0; i < 130; i++) {
      const a = i * golden + 0.05 * Math.sin(this.time * 0.3 + i),
        r = h.radius * Math.sqrt((i + 0.5) / 130)
      const x = at.x + Math.cos(a) * r + 0.5 * Math.sin(this.time * 0.4 + i * 2),
        z = at.z + Math.sin(a) * r
      const s = (0.8 + 0.9 * luck(i, 1)) * Math.min(1.5, big)
      const y = this.ground(w, x, z) + 0.35 + 0.8 * luck(i, 2) + 0.15 * Math.sin(this.time * 0.7 + i)
      const pile = m.glow && i % 5 === 0 ? this.light : this.mist
      pile.put(
        x,
        y,
        z,
        pile === this.light ? 0.12 : s * 1.5,
        pile === this.light ? 0.12 : s * 0.5,
        pile === this.light ? 0.12 : s,
        m.color,
        0,
        i
      )
    }
  }
  private swarm(w: World, h: Hazard, at: Point, big: number) {
    const m = matter(h.matter),
      crawl = h.matter === 'beasts' || h.matter === 'objects'
    for (let i = 0; i < 330; i++) {
      const f = 0.6 + luck(i, 1),
        r = h.radius * Math.sqrt(luck(i, 2))
      const a = luck(i, 3) * 6.283 + this.time * f * (crawl ? 0.12 : 0.5)
      const x = at.x + Math.cos(a) * r + Math.sin(this.time * f * 2 + i) * (crawl ? 0.3 : 1.1),
        z = at.z + Math.sin(a) * r + Math.cos(this.time * f * 1.7 + i) * (crawl ? 0.3 : 1.1)
      const ground = this.ground(w, x, z)
      const hop = Math.abs(Math.sin(this.time * 4 * f + i))
      const y =
        ground + (crawl ? 0.07 + 0.3 * hop : 0.3 + 2.2 * luck(i, 4) + 0.25 * Math.sin(this.time * 5 + i))
      const s = m.piece[0] * big * (crawl ? 1.3 : 1.9) * (0.8 + 0.7 * luck(i, 5))
      this.solid.put(
        x,
        y,
        z,
        s,
        s * 0.7,
        s * 1.3,
        h.noun ? motley[i % 7] : i % 4 ? m.color : 0x3b3a22,
        0,
        -a
      )
    }
  }
  private fire(w: World, h: Hazard, shift: number, big: number) {
    const n = w.config.size,
      m = matter(h.matter)
    for (const i of (h.cells ?? []).slice(0, 90)) {
      const x = (i % n) + shift + n * Math.round((h.x - (i % n)) / n),
        z = Math.floor(i / n),
        y = this.ground(w, x, z)
      for (let k = 0; k < 5; k++) {
        const q = (this.time * (1.1 + luck(i, k)) + luck(k, i)) % 1,
          s = (0.4 - 0.34 * q) * Math.min(1.5, big)
        const color = h.matter !== 'fire' ? m.color : q < 0.3 ? 0xffe27a : q < 0.6 ? 0xff9a2a : 0xe0481a
        this.light.put(
          x + (luck(i, k + 9) - 0.5) * 0.8,
          y + 0.15 + q * 1.5,
          z + (luck(k + 9, i) - 0.5) * 0.8,
          s,
          s * 1.3,
          s,
          color,
          0,
          q * 3
        )
      }
      if (i % 2) this.puff(x, y + 0.9, z, i, 0x4a4544, 0.95)
    }
  }
  /** Dust thrown up from the ground over a circle. */
  private dust(w: World, at: Point, radius: number, t: number, count: number, color: number) {
    if (t < 0 || t > 3.4) return
    for (let i = 0; i < count; i++) {
      const a = i * golden,
        r = radius * Math.sqrt((i + 0.5) / count),
        q = clamp((t - luck(i, 1) * 0.8) / 2.4)
      if (q <= 0 || q >= 1) continue
      const x = at.x + Math.cos(a) * r,
        z = at.z + Math.sin(a) * r,
        s = (0.5 + 1.1 * q) * Math.sin(Math.PI * q)
      this.mist.put(x, this.ground(w, x, z) + 0.2 + q * 1.5, z, s, s * 0.8, s, color, q, a)
    }
  }
  private boulders(w: World, at: Point, h: Hazard, t: number) {
    if (t < 0 || t > 2.6) return
    const m = matter(h.matter)
    for (let i = 0; i < 40; i++) {
      const q = clamp((t - luck(i, 2) * 0.7) / 1.8)
      if (q <= 0 || q >= 1) continue
      const x = at.x + (luck(i, 3) - 0.5) * h.radius + q * 3.5,
        z = at.z + (luck(i, 4) - 0.5) * h.radius + q * 3.5,
        s = 0.25 + 0.45 * luck(i, 5)
      this.solid.put(
        x,
        this.ground(w, x, z) + s / 2 + Math.abs(Math.sin(q * 14 + i)) * 0.4,
        z,
        s,
        s,
        s,
        m.color,
        q * 12,
        i
      )
    }
  }
}
export type { MatterName }
