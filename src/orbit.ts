import * as T from 'three'
import { clamp, type World, type Point, type Selection } from './model'
import { relation } from './politics'
import { makeSurface, normal, recolor, globeMaterial, starField, cityLights, clouds } from './globeArt'
import type { Overlay } from './terrain'

import { Flight, ramp, type Pixel } from './flight'

const tau = Math.PI * 2

export class Orbit {
  private stage = new T.Scene()
  private view = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  private sphere = new T.Group()
  private shell = new T.Mesh(new T.BufferGeometry(), globeMaterial())
  private banks?: ReturnType<typeof clouds>
  private sun = new T.DirectionalLight(0xfff3dc, 2)
  /** The world's time of day, 0 to 1. Noon lights the face turned toward the viewer. */
  daytime = 0.5
  private atmosphere = new T.Mesh(
    new T.PlaneGeometry(3, 3),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;void main(){
   float d=length(p)-.995;
   vec3 light=vec3(.12,.55,1.)*(.84-.26*p.x+.25*p.y);
   float intensity=.65*exp(-38.*abs(d))+.29*exp(-7.*abs(d))+.5*exp(-170.*abs(d));
   gl_FragColor=vec4(light,intensity*smoothstep(-.06,.002,d));
  }`,
    })
  )
  private links = new T.Group()
  private linked = ''
  private towns?: ReturnType<typeof cityLights>
  private townKey = ''
  private lightTowns(w: World) {
    const key = [w.villages.length, Math.floor(w.day / 30), w.terrainVersion].join('/')
    if (this.towns && this.townKey === key) return
    this.dropTowns()
    this.townKey = key
    this.towns = cityLights(w)
    this.sphere.add(this.towns)
  }
  private dropTowns() {
    if (!this.towns) return
    this.sphere.remove(this.towns)
    this.towns.geometry.dispose()
    this.towns.material.dispose()
    this.towns.dispose()
    this.towns = undefined
  }
  private world?: World
  readonly path = new Flight()
  private sky?: T.Texture
  private last = ''
  private lastRender = ''
  private pointers = new Map<number, Pixel>()
  private start?: Pixel
  private moved = false
  private spacing = 0
  private angle = 0
  private enabled = false
  /** While looking through a person's eyes, the canvas belongs to the first-person controls. */
  suspend = false
  get active() {
    return this.enabled && this.path.orbital
  }
  constructor(
    private canvas: HTMLCanvasElement,
    onPick: (s: Selection) => void,
    surfacePick: (x: number, y: number) => void
  ) {
    this.view.position.z = 4
    this.atmosphere.position.z = -1.2
    this.shell.renderOrder = -2
    this.sphere.add(this.shell, this.links)
    this.stage.add(this.sphere, this.sun, new T.AmbientLight(0xd2e3ff, 1.4), this.atmosphere)
    const pointer = (ev: MouseEvent): Pixel => {
      const r = canvas.getBoundingClientRect()
      return { x: ev.clientX - r.left, y: ev.clientY - r.top }
    }
    canvas.addEventListener(
      'wheel',
      (ev) => {
        if (!this.enabled || this.suspend) return
        ev.preventDefault()
        const units = ev.deltaMode === 1 ? 16 : ev.deltaMode === 2 ? canvas.clientHeight : 1
        this.path.zoom(Math.exp(clamp(-ev.deltaY * units * 0.0023, -0.6, 0.6)), pointer(ev))
      },
      { passive: false }
    )
    const pinch = (init: boolean) => {
      const [a, b] = this.pointers.values()
      const distance = Math.hypot(a.x - b.x, a.y - b.y)
      const angle = Math.atan2(b.y - a.y, b.x - a.x)
      const center = { x: (a.x + b.x) * 0.5, y: (a.y + b.y) * 0.5 }
      if (!init && this.spacing > 3 && distance > 3) {
        if (!this.active) {
          const delta = angle - this.angle
          if (Math.abs(delta) > 0.001) this.path.rotate(Math.atan2(Math.sin(delta), Math.cos(delta)))
        }
        this.path.zoom(distance / this.spacing, center)
      }
      this.spacing = distance
      this.angle = angle
    }
    canvas.addEventListener('pointerdown', (ev) => {
      if (!this.enabled || this.suspend) return
      canvas.setPointerCapture(ev.pointerId)
      this.start = pointer(ev)
      this.pointers.set(ev.pointerId, this.start)
      this.moved = this.pointers.size > 1
      if (this.pointers.size === 2) pinch(true)
    })
    canvas.addEventListener('pointermove', (ev) => {
      const old = this.pointers.get(ev.pointerId)
      if (!this.enabled || this.suspend || !old) return
      const p = pointer(ev)
      this.pointers.set(ev.pointerId, p)
      if (this.pointers.size > 1) {
        pinch(false)
        return
      }
      if (!this.start) return
      if (Math.hypot(this.start.x - p.x, this.start.y - p.y) > 4) this.moved = true
      if (!this.moved) return
      const dx = p.x - old.x,
        dy = p.y - old.y
      if (ev.buttons & 2 && !this.active) this.path.rotate(-dx * 0.006, -dy * 0.006)
      else this.path.pan(dx, dy)
    })
    canvas.addEventListener('lostpointercapture', (ev) => this.pointers.delete(ev.pointerId))
    canvas.addEventListener('pointercancel', () => this.pointers.clear())
    canvas.addEventListener('pointerup', (ev) => {
      if (
        !this.pointers.delete(ev.pointerId) ||
        this.moved ||
        ev.button ||
        !this.enabled ||
        this.suspend
      )
        return
      if (!this.active) return surfacePick(ev.clientX, ev.clientY)
      const p = this.pick(pointer(ev))
      onPick(p ? { point: p } : {})
    })
    canvas.addEventListener('dblclick', (ev) => {
      if (!this.active) return
      const p = this.pick(pointer(ev))
      if (p) this.path.focus(p, 1.6)
    })
  }
  private pick(pixel: Pixel): Point | undefined {
    const w = this.world!
    if (this.path.flatten > 0) {
      const p = this.path.at(pixel)
      if (p) return { x: Math.round(p.x) % w.config.size, z: Math.round(p.z) }
      return
    }
    const ray = new T.Raycaster()
    ray.setFromCamera(
      new T.Vector2((pixel.x / this.path.width) * 2 - 1, 1 - (pixel.y / this.path.height) * 2),
      this.view
    )
    const hit = ray.intersectObject(this.shell, false)[0]
    if (hit?.faceIndex == null) return
    const t = w.tiles[this.shell.geometry.userData.owners[Math.floor(hit.faceIndex / 2)]]
    return { x: t.x, z: t.z }
  }
  reset(w: World, halfSpan: number) {
    this.pointers.clear()
    this.enabled = !!w.config.planet
    this.world = w
    this.last = this.lastRender = this.linked = ''
    this.dropTowns()
    if (this.banks) {
      this.sphere.remove(this.banks)
      this.banks.geometry.dispose()
      this.banks.material.dispose()
      this.banks.dispose()
      this.banks = undefined
    }
    if (!this.enabled) return
    this.path.reset(w, this.canvas.clientWidth, this.canvas.clientHeight, halfSpan)
    this.sky ??= starField()
    this.banks = clouds(w)
    this.banks.material.transparent = true
    this.banks.renderOrder = -1
    this.sphere.add(this.banks)
  }
  /** Arcs between towns in contact. Gold carries trade and people, red is war. */
  private connect(w: World) {
    const pairs = new Map<string, { a: number; b: number; war: boolean }>()
    for (const r of w.routes ?? []) pairs.set(r.a + '/' + r.b, { a: r.a, b: r.b, war: false })
    for (const v of w.villages)
      for (const u of w.villages)
        if (v.id < u.id && relation(v, u) === 'War')
          pairs.set(v.id + '/' + u.id, { a: v.id, b: u.id, war: true })
    const key = [...pairs].map(([k, p]) => k + p.war).join()
    if (key === this.linked) return
    this.linked = key
    for (const old of this.links.children as T.Mesh<T.BufferGeometry, T.Material>[]) {
      old.geometry.dispose()
      old.material.dispose()
    }
    this.links.clear()
    for (const { a, b, war } of pairs.values()) {
      const v = w.villages.find((x) => x.id === a),
        u = w.villages.find((x) => x.id === b)
      if (!v || !u) continue
      const from = normal(v.x, v.z, w.config.size),
        to = normal(u.x, u.z, w.config.size)
      const lift = 0.03 + 0.1 * from.angleTo(to)
      const points = Array.from({ length: 25 }, (_, i) =>
        from
          .clone()
          .lerp(to, i / 24)
          .normalize()
          .multiplyScalar(1.02 + lift * Math.sin((Math.PI * i) / 24))
      )
      this.links.add(
        new T.Mesh(
          new T.TubeGeometry(new T.CatmullRomCurve3(points), 32, 0.0048, 6),
          new T.MeshBasicMaterial({ color: war ? 0xff5a45 : 0xffd98a, transparent: true, opacity: 0.85 })
        )
      )
    }
  }
  render(w: World, render: T.WebGLRenderer, clock: number, overlay: Overlay, night: boolean) {
    const f = this.path
    const { width, height, latitude, longitude, radius, detail, flatten } = f
    const key = [
      w.terrainVersion,
      w.temperature,
      overlay,
      Math.floor(w.day / (overlay === 'none' ? 12 : 4)),
    ].join('/')
    this.connect(w)
    this.lightTowns(w)
    const frameKey = [
      this.linked,
      width,
      height,
      key,
      latitude.toFixed(6),
      longitude.toFixed(6),
      f.level.toFixed(6),
      clock,
      this.daytime.toFixed(4),
      this.townKey,
      night,
      render.getPixelRatio(),
    ].join('/')
    if (!detail && frameKey === this.lastRender) return
    this.lastRender = frameKey
    this.links.visible = flatten < 0.02
    if (this.last !== key) {
      if (!this.last || !recolor(w, this.shell.geometry, overlay)) {
        this.shell.geometry.dispose()
        this.shell.geometry = makeSurface(w, overlay)
      }
      this.last = key
    }
    const aspect = width / height
    this.sky!.repeat.set(Math.min(1, aspect / 1.6), Math.min(1, 1.6 / aspect))
    this.sky!.offset.set((1 - this.sky!.repeat.x) / 2, (1 - this.sky!.repeat.y) / 2)
    this.view.left = -(this.view.right = width / (2 * radius))
    this.view.bottom = -(this.view.top = height / (2 * radius))
    this.view.position.y = f.offsetY / radius
    this.view.updateProjectionMatrix()
    this.sphere.rotation.set(latitude, -longitude, 0, 'XYZ')
    const u = this.shell.material.uniforms
    u.time.value = clock
    u.unfold.value = flatten
    u.width.value = w.config.size
    u.originCell.value.set(f.center.x, f.center.z)
    u.opacity.value = 1 - detail
    const sun = u.sun.value
    sun.set(-0.55, 0.55, 0.69).normalize()
    // At noon it shines from behind the viewer, at midnight from behind the globe.
    if (night) sun.applyAxisAngle(new T.Vector3(0, 1, 0), (this.daytime - 0.4) * tau)
    this.towns!.visible = flatten < 0.02
    this.towns!.material.uniforms.sun.value.copy(sun)
    this.towns!.material.uniforms.time.value = clock
    this.sun.position.copy(sun).multiplyScalar(5)
    this.banks!.visible = overlay === 'none' && flatten < 0.45
    this.banks!.material.opacity = 1 - ramp(0, 0.45, flatten)
    this.banks!.rotation.y = clock * 0.003
    this.atmosphere.visible = flatten < 0.98
    this.stage.background = detail ? null : this.sky!
    // At this point both cameras are exactly north-up with equal pixel scale.
    // Reveal the already-rendered diorama through the aligned tile faces.
    if (detail) {
      render.autoClear = false
      render.clearDepth()
    }
    try {
      render.render(this.stage, this.view)
    } finally {
      render.autoClear = true
    }
  }
}
