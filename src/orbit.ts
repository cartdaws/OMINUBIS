import * as T from 'three'
import { clamp, wrap, tile, type Point, type World, type Selection } from './model'
import { normal, makeSurface, recolor, globeMaterial, starField, clouds, relief } from './globeArt'
import type { Overlay } from './terrain'

const tau = Math.PI * 2
const latitude = (p: Point, n: number) => Math.PI / 2 - (tau * (p.z + 0.5)) / n
const longitude = (p: Point, n: number) => tau * ((p.x + 0.5) / n - 0.5)
const arc = (x: number) => wrap(x + Math.PI, tau) - Math.PI

export class Orbit {
  private stage = new T.Scene()
  private view = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10)
  private sphere = new T.Group()
  private shell = new T.Mesh(new T.BufferGeometry(), globeMaterial())
  private banks?: ReturnType<typeof clouds>
  private sun = new T.DirectionalLight(0xfff3dc, 2)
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
  private world?: World
  private targetLon = 0
  private targetLat = 0
  private lon = 0
  private lat = 0
  private aim = 1
  private radius = 1
  private last = ''
  private zoomToGround?: { p: Point; level: number }
  private pointers = new Map<number, Point>()
  private start?: Point
  private moved = false
  private initialWidth = 0
  private lastRender = ''
  zoom = 1
  active = false
  constructor(
    private canvas: HTMLCanvasElement,
    private onPick: (s: Selection) => void,
    private descend: (p: Point, zoom: number) => void
  ) {
    this.view.position.z = 4
    this.atmosphere.position.z = -1.2
    this.sun.position.set(-3, 4, 4)
    this.sphere.add(this.shell)
    this.stage.add(this.sphere, this.sun, new T.AmbientLight(0xd2e3ff, 1.4), this.atmosphere)
    canvas.addEventListener(
      'wheel',
      (ev) => {
        if (!this.active) return
        ev.preventDefault()
        const factor = Math.exp(clamp(-ev.deltaY * 0.0025, -0.5, 0.5))
        const hit = this.pick(ev.clientX, ev.clientY, false)
        if (hit && factor > 1) this.aimAt(hit, clamp(factor - 1, 0.15, 0.7))
        this.magnify(factor)
      },
      { passive: false }
    )
    const spacing = () => {
      const [a, b] = this.pointers.values()
      return Math.hypot(a.x - b.x, a.z - b.z)
    }
    canvas.addEventListener('pointerdown', (ev) => {
      if (!this.active) return
      canvas.setPointerCapture(ev.pointerId)
      this.pointers.set(ev.pointerId, { x: ev.clientX, z: ev.clientY })
      this.start = { x: ev.clientX, z: ev.clientY }
      this.moved = this.pointers.size > 1
      this.zoomToGround = undefined
      if (this.pointers.size === 2) this.initialWidth = spacing()
    })
    canvas.addEventListener('pointermove', (ev) => {
      const p = this.pointers.get(ev.pointerId)
      if (!p || !this.active) return
      const dx = ev.clientX - p.x,
        dy = ev.clientY - p.z
      p.x = ev.clientX
      p.z = ev.clientY
      if (this.pointers.size === 2) {
        const d = spacing()
        if (this.initialWidth > 3) this.magnify(d / this.initialWidth)
        this.initialWidth = d
        return
      }
      if (!this.start) return
      if (Math.hypot(p.x - this.start.x, p.z - this.start.z) > 4) this.moved = true
      if (this.moved) {
        this.targetLon -= (dx / this.radius) * 1.24
        this.targetLat = clamp(this.targetLat + (dy / this.radius) * 1.24, -1.565, 1.565)
      }
    })
    canvas.addEventListener('pointercancel', () => this.pointers.clear())
    canvas.addEventListener('pointerup', (ev) => {
      if (!this.active || !this.pointers.delete(ev.pointerId) || this.moved || ev.button) return
      const p = this.pick(ev.clientX, ev.clientY)
      this.onPick(p ? { point: p } : {})
    })
    canvas.addEventListener('dblclick', (ev) => {
      if (!this.active) return
      const p = this.pick(ev.clientX, ev.clientY)
      if (p) this.land(p, 1.45)
    })
  }
  private pick(x: number, y: number, exact = true): Point | undefined {
    const w = this.world!
    const box = this.canvas.getBoundingClientRect()
    if (exact) {
      const ray = new T.Raycaster()
      ray.setFromCamera(
        new T.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2),
        this.view
      )
      const hit = ray.intersectObject(this.shell, false)[0]
      if (hit?.faceIndex == null) return
      const index = this.shell.geometry.userData.owners[Math.floor(hit.faceIndex / 2)]
      const t = w.tiles[index]
      return { x: t.x, z: t.z }
    }
    const sx = (x - box.left - box.width / 2) / this.radius,
      sy = (box.height / 2 - y + this.view.position.y * this.radius) / this.radius
    if (sx * sx + sy * sy > 1) return
    // Inverse the same rotation used to render. Intersect the front cap only.
    const p = new T.Vector3(sx, sy, Math.sqrt(1 - sx * sx - sy * sy)).applyQuaternion(
      this.sphere.quaternion.clone().invert()
    )
    const n = w.config.size
    return {
      x: wrap(Math.floor(n * (0.5 + Math.atan2(p.x, p.z) / tau)), n),
      z: clamp(Math.floor((n * Math.acos(clamp(p.y, -1, 1))) / tau), 0, n / 2 - 1),
    }
  }
  project(p: Point) {
    const w = this.world!,
      n = w.config.size
    const pos = normal(p.x, p.z, n).applyQuaternion(this.sphere.quaternion)
    const r = this.radius * (1 + relief(tile(w, p)?.h ?? 0))
    return {
      x: this.canvas.clientWidth / 2 + pos.x * r,
      y: this.canvas.clientHeight / 2 - pos.y * r + this.view.position.y * this.radius,
      visible: pos.z > 0.12,
    }
  }
  get center(): Point {
    const n = this.world!.config.size
    return {
      x: wrap(Math.round(n * (0.5 + this.lon / tau) - 0.5), n),
      z: clamp(Math.round(n * (0.25 - this.lat / tau) - 0.5), 0, n / 2 - 1),
    }
  }
  private aimAt(p: Point, frac = 1) {
    const n = this.world!.config.size
    this.targetLon += arc(longitude(p, n) - this.targetLon) * frac
    this.targetLat += (latitude(p, n) - this.targetLat) * frac
  }
  get limit() {
    return Math.max(2.2, this.world!.config.size / 118)
  }
  magnify(factor: number) {
    this.aim = clamp(this.aim * factor, 0.7, this.limit)
    if (this.aim < this.limit) this.zoomToGround = undefined
  }
  rotate(radians: number) {
    this.targetLon += radians
  }
  land(p: Point, level: number) {
    this.aimAt(p)
    this.aim = this.limit
    this.zoomToGround = { p, level }
  }
  enter(w: World, p?: Point, fromSurface = false) {
    const fresh = this.world !== w
    this.world = w
    this.active = true
    this.lastRender = ''
    this.aim = 1
    this.zoomToGround = undefined
    if (fresh) {
      this.last = ''
      if (!this.stage.background) this.stage.background = starField()
      if (this.banks) {
        this.sphere.remove(this.banks)
        this.banks.geometry.dispose()
        this.banks.material.dispose()
        this.banks.dispose()
      }
      this.banks = clouds(w)
      this.sphere.add(this.banks)
    }
    const start = w.villages[0]
    this.aimAt(p ?? { x: start.x + w.config.size * 0.135, z: w.config.size * 0.234 })
    this.zoom = fromSurface ? this.limit : 1
    this.lon = this.targetLon
    this.lat = this.targetLat
  }
  update(
    w: World,
    render: T.WebGLRenderer,
    dt: number,
    clock: number,
    overlay: Overlay,
    night: boolean
  ) {
    const speed = 1 - Math.exp(-dt * 11)
    this.lat += (this.targetLat - this.lat) * speed
    this.lon += (this.targetLon - this.lon) * speed
    this.zoom += (this.aim - this.zoom) * speed
    if (
      this.zoom >= this.limit - 0.035 &&
      this.aim >= this.limit &&
      Math.abs(this.targetLon - this.lon) < 0.02 &&
      Math.abs(this.lat - this.targetLat) < 0.02
    ) {
      this.active = false
      this.pointers.clear()
      this.descend(this.zoomToGround?.p ?? this.center, this.zoomToGround?.level ?? 0.93)
      return
    }
    const width = this.canvas.clientWidth,
      height = this.canvas.clientHeight
    const key = [
      w.terrainVersion,
      w.temperature,
      overlay,
      Math.floor(w.day / (overlay === 'none' ? 12 : 4)),
    ].join('/')
    const frameKey = [
      width,
      height,
      key,
      this.lat.toFixed(6),
      this.lon.toFixed(6),
      this.zoom.toFixed(6),
      clock,
      night,
      render.getPixelRatio(),
    ].join('/')
    if (frameKey === this.lastRender) return
    this.lastRender = frameKey
    if (this.last !== key) {
      if (!this.last || !recolor(w, this.shell.geometry, overlay)) {
        this.shell.geometry.dispose()
        this.shell.geometry = makeSurface(w, overlay)
      }
      this.last = key
    }
    const wide = width > 800
    const portrait = width <= 700 && height >= 644
    const space = portrait ? (height - 384) * 0.48 : height * (wide ? 0.339 : 0.32)
    this.radius = Math.min(space, width * (wide ? 0.395 : 0.435)) * this.zoom
    const bg = this.stage.background as T.Texture
    const aspect = width / height
    bg.repeat.set(Math.min(1, aspect / 1.6), Math.min(1, 1.6 / aspect))
    bg.offset.set((1 - bg.repeat.x) / 2, (1 - bg.repeat.y) / 2)
    this.view.left = -(this.view.right = width / (2 * this.radius))
    this.view.bottom = -(this.view.top = height / (2 * this.radius))
    this.view.position.y = wide ? (-height * 0.025) / this.radius : portrait ? 8 / this.radius : 0
    this.view.updateProjectionMatrix()
    this.sphere.rotation.set(this.lat, -this.lon, 0, 'XYZ')
    this.shell.material.uniforms.time.value = clock
    const sun = this.shell.material.uniforms.sun.value
    sun.set(-0.55, 0.55, 0.69).normalize()
    if (night) sun.applyAxisAngle(new T.Vector3(0, 1, 0), (clock * tau) / 80)
    this.sun.position.copy(sun).multiplyScalar(5)
    this.banks!.visible = overlay === 'none'
    this.banks!.rotation.y = clock * 0.003
    render.render(this.stage, this.view)
  }
}
