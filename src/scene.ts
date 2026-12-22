import * as T from 'three'
import CameraControls from 'camera-controls'
import { clamp, wrap, RISE, tile, type Selection, type World, type Point } from './model'
import { Terrain, type Overlay } from './terrain'
import { Props } from './props'
import { Sky } from './sky'
import { Dome } from './dome'
import { Motes } from './motes'
import { Fury } from './fury'
import { breeze, overcast, texture } from './pixels'
import { Sea } from './sea'
import { Orbit } from './orbit'
import { Radiance } from './radiance'
import { localRainfall, localTemperature } from './sim'
import { DAY, clockOf } from './ui'

const { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster } = T
CameraControls.install({
  THREE: { Vector2, Vector3, Vector4, Quaternion, Matrix4, Spherical, Box3, Sphere, Raycaster },
})
const makeSun = () => {
  const sun = new T.DirectionalLight(0xffefcf, 2.15)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  Object.assign(sun.shadow.camera, { near: 1, far: 180 })
  sun.shadow.bias = -0.00017
  sun.shadow.normalBias = 0.024
  sun.shadow.radius = 2
  return sun
}

export class Scene {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-32, 32, 18, -18, 0.1, 500)
  private orbitView: Orbit
  private controls: CameraControls
  private render: T.WebGLRenderer
  private sun = makeSun()
  private ambient = new T.HemisphereLight(0xe0f6ff, 0xecd2cf, 1.82)
  private sky = new Sky()
  private sea = new Sea()
  private radiance = new Radiance()
  /** Light follows the world's clock. */
  nightCycle = true
  /** Game seconds per real second. */
  rate = 1
  private sunHeight = 1
  private terrain = new Terrain()
  private props = new Props(this.scene, this.camera)
  private ray = new T.Raycaster()
  private target = new T.Vector3()
  private ring = new T.Mesh(
    new T.RingGeometry(0.88, 1, 40).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({
      color: 0xffed91,
      transparent: true,
      depthTest: true,
      depthWrite: false,
      opacity: 0.9,
    })
  )
  private w?: World
  private frozenKey = ''
  private clock = 0
  private weather = 0
  private light = 1
  private userZoom = 1
  private sizeKey = ''
  private start?: { x: number; y: number }
  private rain = new T.InstancedMesh(
    new T.BoxGeometry(1, 1, 1),
    new T.MeshBasicMaterial({ color: 0xe1f8ff, transparent: true, opacity: 0.53 }),
    780
  )
  readonly center: Point = { x: 0, z: 0 }
  level = 1
  /** God's view, or a person's: through their eyes or over their shoulder. */
  view: 'god' | 'first' | 'third' = 'god'
  /** The body being steered: where it stands, which way it faces and where it looks. */
  pilot?: {
    id: number
    x: number
    z: number
    heading: number
    pitch: number
    moved: number
    scale: number
  }
  private eye = new T.PerspectiveCamera(72, 1, 0.04, 140)
  /** How far the shoulder camera has room to stand back, from 0 to 1. */
  private room = 1
  private dome = new Dome()
  private motes = new Motes()
  readonly fury = new Fury()
  /** Everyone as they were before the latest disaster struck. */
  private crowd?: World['people']
  private get lens(): T.Camera {
    return this.piloting ? this.eye : this.camera
  }
  get piloting() {
    return this.view !== 'god' && !!this.pilot
  }
  /** Ground height under a point, in world units, as a figure stands on it. */
  surface(p: Point) {
    return this.ground(p)
  }
  /** Where a person's figure stands on screen, and which way it faces. */
  where(id: number) {
    const p = this.props.where(id) as (Point & { angle?: number }) | undefined
    return p && { x: p.x, z: p.z, angle: p.angle ?? 0 }
  }
  /** Leave a person's view and go back to looking down on the world near them. */
  release() {
    const at = this.pilot
    this.view = 'god'
    this.orbitView.suspend = false
    this.controls.enabled = !this.w?.config.planet
    if (at) this.focus(at, 3)
  }
  look(view: 'first' | 'third') {
    this.view = view
    this.orbitView.suspend = true
    this.controls.enabled = false
  }
  overlay: Overlay = 'none'
  quality: 'auto' | 'high' | 'low' = 'auto'

  constructor(
    private canvas: HTMLCanvasElement,
    private onPick: (s: Selection) => void
  ) {
    const renderer = (this.render = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    }))
    renderer.setClearColor(0x0a4065)
    renderer.shadowMap.type = T.PCFSoftShadowMap
    canvas.addEventListener('webglcontextrestored', () => {
      this.frozenKey = ''
    })
    this.ring.renderOrder = 10
    this.rain.frustumCulled = false
    this.scene.add(
      this.sky.group,
      this.terrain.group,
      this.sea.mesh,
      this.sun,
      this.sun.target,
      this.ambient,
      this.ring,
      this.radiance.group,
      this.rain
    )
    this.scene.fog = new T.Fog(0xa3d5e4, 153, 240)
    this.scene.add(this.dome.mesh, this.motes.mesh, this.fury.group)
    const controls = (this.controls = new CameraControls(this.camera, canvas))
    controls.mouseButtons.left = CameraControls.ACTION.SCREEN_PAN
    controls.mouseButtons.right = CameraControls.ACTION.ROTATE
    controls.touches.one = CameraControls.ACTION.TOUCH_SCREEN_PAN
    controls.touches.two = CameraControls.ACTION.TOUCH_ZOOM_ROTATE
    controls.minZoom = 0.27
    controls.maxZoom = 18
    controls.minPolarAngle = 0.02
    controls.maxPolarAngle = 1.21
    controls.smoothTime = 0.22
    controls.draggingSmoothTime = 0.09
    controls.dollySpeed = 1.35
    controls.dollyToCursor = true
    controls.azimuthRotateSpeed = 0.55
    controls.polarRotateSpeed = 0.36
    canvas.addEventListener('pointerdown', (e) => {
      if (this.w?.config.planet) return
      if (e.pointerType === 'touch') this.userZoom = 0
      this.start = e.isPrimary && !e.button ? { x: e.clientX, y: e.clientY } : undefined
    })
    canvas.addEventListener('pointermove', (e) => {
      if (this.start && Math.hypot(this.start.x - e.clientX, this.start.y - e.clientY) > 6)
        this.start = undefined
    })
    canvas.addEventListener('pointerup', (e) => {
      if (this.start && e.isPrimary) this.pick(e.clientX, e.clientY)
      this.start = undefined
    })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('wheel', () => {
      this.userZoom = 0
    })
    this.orbitView = new Orbit(canvas, onPick, (x, y) => this.pick(x, y))
  }

  get inOrbit() {
    return this.orbitView.active
  }
  get surfaceMix() {
    return this.w?.config.planet ? this.orbitView.path.detail : 1
  }
  globe() {
    if (!this.w?.config.planet) return
    if (this.inOrbit) this.orbitView.path.focus(this.center, 1.6)
    else this.orbitView.path.overview()
  }

  private pick(x: number, y: number) {
    if (!this.w) return
    const rect = this.canvas.getBoundingClientRect()
    this.ray.setFromCamera(
      new T.Vector2((2 * (x - rect.x)) / rect.width - 1, 1 - (2 * (y - rect.y)) / rect.height),
      this.lens
    )
    const pick = this.props.pick(this.ray)
    if (pick) {
      this.onPick(pick)
      return
    }
    const hit = this.ray.intersectObjects(this.terrain.grounds, false)[0]
    const p = hit
      ? hit.point.clone().addScaledVector(hit.face!.normal, -0.02)
      : this.ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3())
    if (p && this.w.config.planet) p.x = wrap(Math.round(p.x), this.w.config.size)
    if (p && tile(this.w, p)) this.onPick({ point: { x: Math.round(p.x), z: Math.round(p.z) } })
    else this.onPick({})
  }
  private ground(p: Point) {
    return this.w ? Math.max(0, tile(this.w, p)?.h ?? 0) * RISE : 0
  }
  /** Where feet rest: land, a bridge deck, or the water's surface. */
  private standingHeight(p: Point) {
    const t = this.w && tile(this.w, p)
    return !t ? 0 : t.h > 0 ? t.h * RISE : t.bridge ? 0.23 : -0.2
  }
  project(p: Point, height = 0) {
    if (this.piloting) {
      const n = this.w?.config.planet ? this.w.config.size : 0
      const x = n ? p.x + n * Math.round((this.center.x - p.x) / n) : p.x
      const q = new T.Vector3(x, this.ground(p) + height, p.z).project(this.eye)
      const r = this.canvas.getBoundingClientRect()
      return {
        visible: q.z < 1 && Math.abs(q.x) < 1.1 && Math.abs(q.y) < 1.1,
        x: ((q.x + 1) * r.width) / 2 + r.x,
        y: ((1 - q.y) * r.height) / 2 + r.y,
      }
    }
    if (this.w?.config.planet) return this.orbitView.path.project(p, height)
    const n = this.w?.config.planet ? this.w.config.size : 0
    const x = n ? p.x + n * Math.round((this.center.x - p.x) / n) : p.x
    const q = new T.Vector3(x, this.ground(p) + height, p.z).project(this.camera)
    const r = this.canvas.getBoundingClientRect()
    return { visible: true, x: ((q.x + 1) * r.width) / 2 + r.x, y: ((1 - q.y) * r.height) / 2 + r.y }
  }
  focus(p: Point, zoom?: number) {
    if (this.w?.config.planet) return this.orbitView.path.focus(p, zoom)
    this.controls.moveTo(p.x, this.ground(p) + 0.56, p.z, true)
    if (zoom !== undefined) this.controls.zoomTo((this.userZoom = zoom), true)
  }
  zoom(factor: number) {
    if (this.w?.config.planet) return this.orbitView.path.zoom(factor)
    this.userZoom = clamp(
      (this.userZoom || this.level) * factor,
      this.controls.minZoom,
      this.controls.maxZoom
    )
    this.controls.zoomTo(this.userZoom, true)
  }
  orbit(radians: number) {
    if (this.w?.config.planet) return this.orbitView.path.rotate(radians)
    this.controls.rotate(radians, 0, true)
  }
  reset(smooth = true) {
    if (this.w?.config.planet) return this.orbitView.path.focus(this.w.villages[0], 1.6)
    const c = (this.w?.config.size ?? 64) * 0.5
    this.controls.setLookAt(c + 56, 98, c + 97, c, 1.1, c, smooth)
    this.controls.zoomTo((this.userZoom = 1), smooth)
  }

  private resize() {
    const width = this.canvas.clientWidth || innerWidth,
      height = this.canvas.clientHeight || innerHeight
    const key = [width, height, this.quality, devicePixelRatio].join(':')
    if (key === this.sizeKey) return
    const low = this.quality === 'low'
    const dpr =
      this.quality === 'high'
        ? Math.min(devicePixelRatio, 2)
        : low
          ? 0.8
          : Math.min(devicePixelRatio, 1.5, Math.sqrt(2150000 / (width * height)))
    this.render.setPixelRatio(dpr)
    this.render.setSize(width, height, false)
    this.render.shadowMap.enabled = !low
    const aspect = width / height
    const half = clamp(33.8 / aspect, 17.8, 32)
    Object.assign(this.camera, { left: -half * aspect, right: half * aspect, top: half, bottom: -half })
    this.camera.updateProjectionMatrix()
    this.eye.aspect = aspect
    this.eye.fov = aspect < 1 ? 82 : 72
    this.eye.updateProjectionMatrix()
    this.sizeKey = key
  }
  private updateRain(w: World) {
    this.rain.visible = this.weather > 0.1
    if (!this.rain.visible) return
    const snow = localTemperature(w, tile(w, this.center)?.h, this.center.z, this.center.x) < 0
    const matrix = new T.Matrix4()
    const radius = clamp(40 / this.level, 4, 75)
    this.rain.material.opacity = this.weather * (snow ? 0.86 : 0.45)
    for (let i = 0; i < this.rain.count; i++) {
      const y = 15 - ((i * 7.631 + this.clock * (snow ? 1.8 : 17)) % 15)
      const x = this.center.x + (((i * 0.67336) % 1) - 0.5) * radius * 2 + Math.sin(i + y * 0.5) * 0.25
      const z = this.center.z + (((i * 0.42331) % 1) - 0.5) * radius * 2
      const width = snow ? 0.115 : 0.042
      matrix.makeScale(width, snow ? 0.1 : 0.53, width).setPosition(x, y, z)
      this.rain.setMatrixAt(i, matrix)
    }
    this.rain.instanceMatrix.needsUpdate = true
  }
  private warmed?: World
  /** While the globe is on screen, build the first town and compile its shaders, so landing never stalls. */
  private warm(w: World) {
    if (this.warmed === w || !w.villages.length) return
    this.warmed = w
    const at = { x: w.villages[0].x, z: w.villages[0].z },
      camera = this.camera
    camera.zoom = 1.7
    camera.rotation.set(-Math.PI / 2, 0, 0, 'YXZ')
    camera.position.set(at.x, 142, at.z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.sea.update(w, this.clock, 0, 1)
    this.terrain.update(w, this.overlay, this.quality === 'low', at, 1.7, camera)
    this.props.camera = camera
    this.props.update(w, 0, true, 1.7, at)
    // Lamps and fireflies are hidden by day, but night should not stall either.
    const hidden: T.Object3D[] = []
    this.scene.traverse((o) => {
      if (!o.visible && o !== this.dome.mesh) hidden.push(o)
    })
    for (const o of hidden) o.visible = true
    const ready = this.render.compileAsync(this.scene, camera)
    for (const o of hidden) o.visible = false
    ready.catch(() => {})
  }
  update(w: World, dt: number, paused: boolean, selection?: Selection) {
    this.resize()
    const n = w.config.size
    if (this.w !== w) {
      this.frozenKey = ''
      this.w = w
      this.orbitView.reset(w, this.camera.top)
      this.controls.enabled = !w.config.planet
      this.controls.setBoundary(
        new Box3(
          new Vector3(-2, -7, w.config.planet ? 0 : -2),
          new Vector3(n + 2, 17, w.config.planet ? n / 2 - 1 : n + 2)
        )
      )
      if (!w.config.planet) this.reset(false)
    }
    dt = clamp(dt, 0, 0.5)
    if (!paused) this.clock += dt
    // Faster than an hour a second, days would flicker. The light holds at noon instead.
    const steady = !this.nightCycle || this.rate >= DAY
    this.orbitView.daytime = steady ? 0.5 : clockOf(w) / DAY
    const path = this.orbitView.path
    let changed: boolean
    const pilot = this.piloting ? this.pilot! : undefined
    if (pilot) {
      // A person's view: the eye stands where they stand. The world streams in around them.
      this.center.x = pilot.x
      this.center.z = pilot.z
      this.level = 1.45
      const g = this.standingHeight(pilot)
      const dir = new T.Vector3(
        Math.sin(pilot.heading) * Math.cos(pilot.pitch),
        Math.sin(pilot.pitch),
        Math.cos(pilot.heading) * Math.cos(pilot.pitch)
      )
      const head = g + 0.72 * pilot.scale
      if (this.view === 'first') {
        this.eye.position.set(pilot.x + dir.x * 0.06, head, pilot.z + dir.z * 0.06)
        this.eye.lookAt(pilot.x + dir.x * 4, head + dir.y * 4, pilot.z + dir.z * 4)
      } else {
        // Come in closer rather than look through a roof, a tree or a hillside.
        const from = new T.Vector3(pilot.x, head + 0.05, pilot.z)
        const to = new T.Vector3(
          pilot.x - Math.sin(pilot.heading) * 2.4,
          Math.max(g + 0.3, head + 0.9 - pilot.pitch * 1.6),
          pilot.z - Math.cos(pilot.heading) * 2.4
        )
        let open = Math.min(this.props.clear(from, to, 0.16), this.terrain.clear(from, to, 0.16))
        for (let t = 0.1; t <= open; t += 0.1) {
          const q = from.clone().lerp(to, t)
          if (this.standingHeight(q) + 0.16 > q.y) open = t - 0.1
        }
        // Give way at once, and ease back out when the view opens up.
        this.room = open < this.room ? open : this.room + (open - this.room) * Math.min(1, dt * 4)
        this.eye.position.lerpVectors(from, to, this.room)
        const ahead = 0.5 + this.room
        this.eye.lookAt(pilot.x + dir.x * ahead, head - 0.1 + dir.y * ahead, pilot.z + dir.z * ahead)
      }
      this.eye.updateMatrixWorld()
      changed = true
    } else if (w.config.planet) {
      path.resize(this.canvas.clientWidth, this.canvas.clientHeight, this.camera.top)
      changed = path.update(dt)
      Object.assign(this.center, path.center)
      this.level = path.level
      if (!path.detail) {
        this.frozenKey = ''
        this.warm(w)
        this.orbitView.render(w, this.render, this.clock, this.overlay, this.nightCycle)
        return
      }
      const camera = this.camera
      camera.zoom = path.level
      camera.rotation.set(path.polar - Math.PI / 2, path.azimuth, 0, 'YXZ')
      camera.position.set(0, 0, 142).applyQuaternion(camera.quaternion)
      camera.position.x += path.center.x
      camera.position.y += path.altitude
      camera.position.z += path.center.z
      camera.updateProjectionMatrix()
    } else {
      this.controls.smoothTime = dt > 0.15 ? 0.085 : 0.22
      changed = this.controls.update(dt)
    }
    const { shake } = this.fury
    if (shake > 0.002 && !pilot) {
      const t = performance.now() / 1000
      this.camera.position.x += shake * Math.sin(t * 61)
      this.camera.position.y += shake * Math.sin(t * 53 + 1)
      this.camera.position.z += shake * Math.sin(t * 47 + 2)
    }
    if (!pilot) this.camera.updateMatrixWorld()
    // Paused worlds do not spend GPU time re-drawing the same scene under panels.
    const key = paused
      ? [
          this.sizeKey,
          this.overlay,
          this.nightCycle,
          w.day,
          w.events.length,
          w.terrainVersion,
          w.structuresVersion,
          w.people.length,
          w.temperature,
          w.raining,
          w.presence?.x,
          w.presence?.z,
          w.avatar?.person,
          JSON.stringify(selection),
        ].join('/')
      : ''
    if (paused && !changed && this.frozenKey === key && !this.fury.busy) return
    this.frozenKey = key
    if (!w.config.planet && !pilot) {
      this.controls.getTarget(this.target, false)
      this.center.x = this.target.x
      this.center.z = this.target.z
      // Wheel zoom toward the pointer may leave a focal point above or below
      // the playable surface. Project it back so the command target stays centered.
      const camera = this.camera.position
      const rise = camera.y - this.target.y
      if (rise > 0) {
        const offset = (this.ground(this.center) - this.target.y) / rise
        this.center.x += (camera.x - this.target.x) * offset
        this.center.z += (camera.z - this.target.z) * offset
      }
      this.level = this.camera.zoom
    }
    const phase = (2 * Math.PI * w.day) / 120
    this.weather +=
      ((localRainfall(w, this.center.x, this.center.z) ? 1 : 0) - this.weather) * Math.min(1, dt * 3)
    this.light += (1 - 0.1 * this.weather - 0.06 * (1 - Math.cos(phase)) - this.light) * dt
    // Noon at the top of the sky, midnight below the world.
    const noon = (clockOf(w) / DAY - 0.5) * 2 * Math.PI
    const aim = this.rate >= DAY || !this.nightCycle ? 1 : Math.cos(noon)
    this.sunHeight += (aim - this.sunHeight) * Math.min(1, dt * 3)
    const sunHeight = this.sunHeight
    // Disasters first: they decide how much light there is, and whether the rest should wait.
    this.fury.update(w, dt, paused, this.rate >= DAY ? 0 : clockOf(w) / DAY, this.center, this.level)
    if (!this.fury.holding) this.crowd = w.people
    const { gloom, flash } = this.fury
    const darkness = clamp(0.46 - 1.12 * sunHeight)
    this.sun.intensity = 2.15 * this.light * (1 - 0.49 * darkness) * (1 - 0.9 * gloom)
    this.ambient.intensity = 1.82 * this.light * (1 - 0.31 * darkness) * (1 - 0.72 * gloom) + 3.2 * flash
    this.sun.color
      .setHex(0xffefcf)
      .lerp(new T.Color(0xffb679), clamp(1 - Math.abs(sunHeight - 0.12) * 3.4))
      .lerp(new T.Color(0x84abff), darkness)
    // Low sun turns the whole land golden, then rose, before the blue of night.
    const golden = clamp(1 - Math.abs(sunHeight - 0.09) * 5.2)
    this.sun.color.lerp(new T.Color(0xff8a3c), golden * 0.55)
    this.sun.intensity *= 1 + 0.25 * golden
    this.ambient.color
      .setHex(0xe0f6ff)
      .lerp(new T.Color(0x808fff), darkness)
      .lerp(new T.Color(0xffb48c), golden * 0.42)
    this.ambient.groundColor
      .setHex(0xecd2cf)
      .lerp(new T.Color(0x604588), darkness)
      .lerp(new T.Color(0xd9788a), golden * 0.35)
    const local = w.config.planet ? this.center : undefined
    const sx = local ? Math.round(local.x) : n / 2,
      sz = local ? Math.round(local.z) : n / 2
    this.sun.target.position.set(sx, 0, sz)
    const sweep = this.nightCycle && this.rate < DAY ? Math.sin(noon) : 0
    this.sun.position.set(sx - 40 + 46 * sweep, 12 + 44 * Math.max(0.2, sunHeight), sz + 18)
    // On foot only what is near can be seen, so shadows can be drawn far finer.
    const extent = pilot ? 22 : local ? 42 : Math.ceil(n * 0.65)
    const lens = this.sun.shadow.camera
    if (lens.right !== extent) {
      Object.assign(lens, { left: -extent, right: extent, top: extent, bottom: -extent })
      lens.updateProjectionMatrix()
    }
    this.sea.update(
      w,
      this.clock,
      w.config.planet ? path.azimuth : this.controls.azimuthAngle,
      this.light * (1 - 0.51 * darkness) * (1 - 0.68 * gloom) + 0.6 * flash
    )
    // Near the ground the haze closes in, and the world beyond it need not be built.
    const fog = this.scene.fog as T.Fog
    fog.near = pilot ? 14 : 153
    fog.far = pilot ? 44 : 240
    this.dome.mesh.visible = !!pilot
    this.sky.grounded = !!pilot
    if (pilot) {
      const light = this.sun.position.clone().sub(this.sun.target.position)
      this.dome.update(this.eye.position, {
        height: sunHeight,
        darkness,
        weather: this.weather,
        // The light never sinks below the land, but the sun in the sky does.
        sun: new T.Vector3(light.x, 56 * sunHeight, light.z),
        moon: light,
        time: this.clock,
      })
      fog.color.copy(this.dome.haze)
      this.sea.shoreView(this.dome)
    } else {
      fog.color.setHex(0xa3d5e4)
      this.sea.shoreView()
    }
    breeze.value = this.clock
    texture.value = this.quality === 'low' ? 0 : 1
    // Fair-weather clouds drop shadows by day. Under rain the whole sky is one cloud.
    overcast.value =
      this.overlay === 'none'
        ? 0.24 * (1 - darkness * 1.4) * (1 - this.weather) * Number(darkness < 0.7)
        : 0
    const near = pilot
      ? this.eye.position
      : new T.Vector3(this.center.x, this.ground(this.center), this.center.z)
    this.motes.update(
      w,
      this.quality !== 'low' && this.level > 1.35 ? near : undefined,
      this.clock,
      darkness,
      this.weather,
      !pilot
    )
    this.sky.update(n, this.clock, this.level, this.lens, local)
    this.terrain.hold = this.props.hold = this.fury.holding
    this.props.crowd = this.fury.holding ? this.crowd : undefined
    this.terrain.update(
      w,
      this.overlay,
      this.quality === 'low' || this.level < 0.63,
      local ?? (pilot ? this.center : undefined),
      this.level,
      pilot ? undefined : this.camera
    )
    this.props.rate = this.rate
    this.props.camera = this.lens
    this.props.closeTo = pilot && { x: this.eye.position.x, z: this.eye.position.z }
    // With no room to stand back, the shoulder view becomes the body's own.
    this.props.hidden = pilot && (this.view === 'first' || this.room < 0.35) ? pilot.id : undefined
    this.props.steer = pilot && {
      id: pilot.id,
      x: pilot.x,
      z: pilot.z,
      angle: pilot.heading,
      moved: pilot.moved,
    }
    // Lamps are lit in a false night as in a true one.
    const night = Math.max(darkness, 0.75 * gloom)
    this.props.update(w, Math.min(dt, 0.12), paused, this.level, this.center, selection, night)
    this.updateRain(w)
    const glow = w.presence
    this.radiance.update(
      glow && {
        x: w.config.planet ? glow.x + n * Math.round((this.center.x - glow.x) / n) : glow.x,
        y: this.ground(glow),
        z: glow.z,
      },
      this.clock,
      darkness
    )
    const item = selection?.person
      ? w.people.find((p) => p.id === selection.person)
      : selection?.building
        ? w.buildings.find((b) => b.id === selection.building)
        : selection?.village
          ? w.villages.find((v) => v.id === selection.village)
          : selection?.point
    this.ring.visible = !!item
    if (item) {
      const figure = selection?.person ? this.props.where(selection.person) : undefined
      const s = selection?.person ? 0.46 : selection?.building ? 1.65 : 0.8
      this.ring.scale.setScalar(Math.max(0.62 / this.level, s))
      const spot = figure ?? item
      const x = w.config.planet ? spot.x + n * Math.round((this.center.x - spot.x) / n) : spot.x
      this.ring.position.set(x, this.ground(spot) + 0.055, spot.z)
    }
    this.render.render(this.scene, this.lens)
    if (this.inOrbit && !pilot)
      this.orbitView.render(w, this.render, this.clock, this.overlay, this.nightCycle)
  }
}
