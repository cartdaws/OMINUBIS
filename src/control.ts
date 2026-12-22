import { RISE, tile, type Person, type Point, type World } from './model'
import { standing } from './people'
import { icon } from './ui'

// Walking a body yourself. The controls move the figure on screen at walking pace in
// real time, whatever the speed of the world. Where the body ends up is written into
// the world as an ordinary act at midnight and before anything else you do, so the
// journal can replay it like every other act.

export type View = 'first' | 'third'
type Hooks = {
  /** Something to do with the person in front: talk, heal, look at them. */
  interact(id: number): void
  stop(): void
  view(v: View): void
}

const WALK = 0.72,
  RUN = 1.7

export class Pilot {
  active = false
  view: View = 'first'
  x = 0
  z = 0
  heading = 0
  pitch = -0.05
  /** Distance walked in the last step, for the stride of the figure. */
  moved = 0
  id = 0
  scale = 1
  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private drag?: { id: number; x: number; y: number }
  private pad?: { id: number; x: number; y: number }
  private overlay: HTMLElement
  private hint: HTMLElement
  constructor(
    private canvas: HTMLCanvasElement,
    private hooks: Hooks
  ) {
    this.overlay = document.createElement('div')
    this.overlay.id = 'pilot'
    this.overlay.hidden = true
    this.overlay.innerHTML = `<div id="pilot-bar"><span id="pilot-name"></span><button type="button" data-pilot="view">${icon('Footprints', 17)}<span>Over the shoulder</span></button><button type="button" data-pilot="use">${icon('Users', 17)}<span>Talk to</span></button><button type="button" data-pilot="stop">${icon('X', 17)}<span>Stop</span></button></div><p id="pilot-hint"></p><div id="pilot-stick"><div></div></div><div id="pilot-cross"></div>`
    document.body.append(this.overlay)
    this.hint = this.overlay.querySelector('#pilot-hint')!
    this.overlay.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-pilot]')
      if (!b) return
      e.stopPropagation()
      const what = b.dataset.pilot
      if (what === 'stop') this.hooks.stop()
      else if (what === 'view') this.toggle()
      else if (what === 'use') this.use()
    })
    addEventListener(
      'keydown',
      (e) => {
        if (!this.active || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return
        const k = e.key.toLowerCase()
        if (
          ['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)
        ) {
          this.keys.add(k)
          e.preventDefault()
          e.stopPropagation()
        }
        if (k === 'v') this.toggle()
        if (k === 'f' || k === 'enter') this.use()
      },
      true
    )
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()))
    addEventListener('blur', () => this.keys.clear())
    // Look around: pointer lock on a desktop, dragging elsewhere, and a thumb pad on touch screens.
    canvas.addEventListener('click', () => {
      if (this.active && matchMedia('(pointer: fine)').matches && document.pointerLockElement !== canvas)
        canvas.requestPointerLock?.()?.catch?.(() => {})
    })
    addEventListener('mousemove', (e) => {
      if (this.active && document.pointerLockElement === canvas) this.turn(e.movementX, e.movementY)
    })
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || document.pointerLockElement === canvas) return
      const r = canvas.getBoundingClientRect()
      if (
        e.pointerType === 'touch' &&
        e.clientX - r.left < r.width * 0.42 &&
        e.clientY - r.top > r.height * 0.45
      )
        this.pad = { id: e.pointerId, x: e.clientX, y: e.clientY }
      else this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
      this.moveStick()
    })
    addEventListener('pointermove', (e) => {
      if (this.drag?.id === e.pointerId) {
        this.turn((e.clientX - this.drag.x) * 1.4, (e.clientY - this.drag.y) * 1.4)
        this.drag.x = e.clientX
        this.drag.y = e.clientY
      } else if (this.pad?.id === e.pointerId) {
        const dx = (e.clientX - this.pad.x) / 50,
          dy = (e.clientY - this.pad.y) / 50
        const m = Math.max(1, Math.hypot(dx, dy))
        this.stick = { x: dx / m, y: -dy / m }
        this.moveStick()
      }
    })
    const end = (e: PointerEvent) => {
      if (this.drag?.id === e.pointerId) this.drag = undefined
      if (this.pad?.id === e.pointerId) {
        this.pad = undefined
        this.stick = { x: 0, y: 0 }
        this.moveStick()
      }
    }
    addEventListener('pointerup', end)
    addEventListener('pointercancel', end)
  }

  start(body: Person, from: Point, heading: number, view: View, scale: number) {
    this.id = body.id
    this.x = from.x
    this.z = from.z
    this.heading = heading
    this.pitch = -0.05
    this.scale = scale
    this.active = true
    this.view = view
    this.overlay.hidden = false
    this.overlay.querySelector('#pilot-name')!.textContent = body.name
    this.label()
  }
  stop() {
    this.active = false
    this.overlay.hidden = true
    this.keys.clear()
    this.stick = { x: 0, y: 0 }
    if (document.pointerLockElement === this.canvas) document.exitPointerLock()
  }
  private toggle() {
    this.view = this.view === 'first' ? 'third' : 'first'
    this.label()
    this.hooks.view(this.view)
  }
  private label() {
    const b = this.overlay.querySelector('[data-pilot="view"]')!
    b.innerHTML =
      this.view === 'first'
        ? `${icon('Footprints', 17)}<span>Over the shoulder</span>`
        : `${icon('ScanEye', 17)}<span>Through their eyes</span>`
    this.overlay.classList.toggle('first', this.view === 'first')
  }
  private moveStick() {
    const knob = this.overlay.querySelector<HTMLElement>('#pilot-stick div')!
    knob.style.transform = `translate(${this.stick.x * 26}px, ${-this.stick.y * 26}px)`
  }
  private turn(dx: number, dy: number) {
    this.heading -= dx * 0.0032
    this.pitch = Math.max(-1.1, Math.min(0.9, this.pitch - dy * 0.0028))
  }
  private use() {
    if (this.near !== undefined) this.hooks.interact(this.near)
  }
  /** The person just in front, if anyone is close enough to talk to. */
  near?: number

  /** Walk for one frame. Houses, cliffs and open water stop you, and you slide along them. */
  step(w: World, body: Person, dt: number, where: (id: number) => Point | undefined = () => undefined) {
    const k = this.keys
    if (k.has('arrowleft')) this.heading += dt * 2.2
    if (k.has('arrowright')) this.heading -= dt * 2.2
    const forward =
      (k.has('w') || k.has('arrowup') ? 1 : 0) -
      (k.has('s') || k.has('arrowdown') ? 1 : 0) +
      this.stick.y
    const side = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0) + this.stick.x
    const tired = body.energy < 15 ? 0.45 : 1
    const pace = (k.has('shift') || Math.hypot(this.stick.x, this.stick.y) > 0.95 ? RUN : WALK) * tired
    const fx = Math.sin(this.heading),
      fz = Math.cos(this.heading)
    let vx = fx * forward - fz * side,
      vz = fz * forward + fx * side
    const len = Math.hypot(vx, vz)
    this.moved = 0
    if (len > 0.01) {
      vx = (vx / Math.max(1, len)) * pace * dt
      vz = (vz / Math.max(1, len)) * pace * dt
      const open = standing(w)
      const here = level(w, this)
      const can = (x: number, z: number) => {
        const t = tile(w, { x, z })
        if (!t) return false
        const h = level(w, { x, z })
        if (t.h <= 0 && !t.bridge) return false
        return open({ x, z }) && Math.abs(h - here) <= RISE * 1.05
      }
      // A body has some width: look a little ahead of the feet so the eyes never reach a wall.
      const reach = (v: number) => v + Math.sign(v) * 0.28
      const sx = this.x,
        sz = this.z
      if (can(this.x + reach(vx), this.z + reach(vz))) {
        this.x += vx
        this.z += vz
      } else if (vx && can(this.x + reach(vx), this.z)) this.x += vx
      else if (vz && can(this.x, this.z + reach(vz))) this.z += vz
      this.moved = Math.hypot(this.x - sx, this.z - sz)
      // Walking turns the body to face its way in the shoulder view.
      if (this.view === 'third' && this.moved > 0 && Math.abs(side) > 0.1 && Math.abs(forward) < 0.1)
        this.heading += -Math.sign(side) * dt * 0.8
    }
    // Who is close enough to talk to, preferring whoever is ahead.
    let best = Infinity
    this.near = undefined
    for (const p of w.people) {
      if (p.id === body.id || p.health <= 0) continue
      const at = where(p.id) ?? p
      const dx = at.x - this.x,
        dz = at.z - this.z
      const d = Math.hypot(dx, dz)
      if (d > 2.2) continue
      const ahead = (dx * fx + dz * fz) / (d || 1)
      const score = d - ahead
      if (score < best) {
        best = score
        this.near = p.id
      }
    }
    const who = this.near !== undefined && w.people.find((p) => p.id === this.near)
    const use = this.overlay.querySelector<HTMLButtonElement>('[data-pilot="use"]')!
    use.disabled = !who
    use.querySelector('span')!.textContent = who ? 'Meet ' + who.name.split(' ')[0] : 'Nobody near'
    this.hint.textContent =
      body.energy < 15
        ? `${body.name} is exhausted and can barely walk. Rest soon.`
        : body.hunger > 70
          ? `${body.name} is very hungry.`
          : matchMedia('(pointer: fine)').matches
            ? 'W A S D to walk · Shift to run · click, then move the mouse to look · F to meet someone · V to change view'
            : 'Drag the left thumb pad to walk · drag elsewhere to look'
  }

  /** The tile to record as where the body stands: the nearest one with room to stand. */
  spot(w: World, ok: (p: Point) => boolean): Point | undefined {
    const n = w.config.size
    const cx = Math.round(this.x),
      cz = Math.round(this.z)
    const options: Point[] = []
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) options.push({ x: cx + dx, z: cz + dz })
    options.sort(
      (a, b) => Math.hypot(a.x - this.x, a.z - this.z) - Math.hypot(b.x - this.x, b.z - this.z)
    )
    for (const p of options) {
      const q = { x: w.config.planet ? ((p.x % n) + n) % n : p.x, z: p.z }
      if (ok(q)) return q
    }
  }
}

function level(w: World, p: Point) {
  const t = tile(w, p)
  return !t ? 0 : t.h > 0 ? t.h * RISE : t.bridge ? 0.23 : -0.2
}
