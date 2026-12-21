import * as T from 'three'

/** A visible divine presence: a shaft of light, turning rings and rising motes. */
export class Radiance {
  readonly group = new T.Group()
  private glow = (color: number, opacity: number) =>
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    })
  private shafts = [
    [0.34, 0.2],
    [0.8, 0.1],
    [1.7, 0.045],
  ].map(
    ([radius, opacity]) =>
      new T.Mesh(
        new T.CylinderGeometry(radius * 1.5, radius, 26, 20, 1, true).translate(0, 13, 0),
        this.glow(0xffc46b, opacity)
      )
  )
  private rings = [1.3, 2.1, 3].map(
    (radius, i) =>
      new T.Mesh(
        new T.TorusGeometry(radius, 0.028, 6, 64).rotateX(Math.PI / 2),
        this.glow([0xffd98f, 0xffbd5c, 0xff9f3d][i], 0.4)
      )
  )
  private pool = new T.Mesh(
    new T.CircleGeometry(5.5, 40).rotateX(-Math.PI / 2),
    this.glow(0xffa94d, 0.1)
  )
  private motes = new T.InstancedMesh(
    new T.BoxGeometry(0.055, 0.055, 0.055),
    this.glow(0xffdc9a, 0.8),
    70
  )

  constructor() {
    this.motes.frustumCulled = false
    this.group.add(...this.shafts, ...this.rings, this.pool, this.motes)
    this.group.visible = false
  }
  update(at: { x: number; y: number; z: number } | undefined, time: number, darkness: number) {
    this.group.visible = !!at
    if (!at) return
    this.group.position.set(at.x, at.y + 0.08, at.z)
    const pulse = 1 + 0.06 * Math.sin(time * 1.7)
    this.shafts.forEach((s, i) => {
      s.scale.set(pulse, 1, pulse)
      s.material.opacity = [0.2, 0.1, 0.045][i] * (1 + 0.8 * darkness)
    })
    this.rings.forEach((r, i) => {
      r.position.y = 1.5 + i * 1.25 + 0.15 * Math.sin(time * 0.9 + i)
      r.rotation.set(
        0.16 * Math.sin(time * 0.5 + i),
        time * (i % 2 ? -0.5 : 0.4),
        0.16 * Math.cos(time * 0.4 + i)
      )
    })
    const m = new T.Matrix4()
    for (let i = 0; i < this.motes.count; i++) {
      const rise = (time * (0.35 + 0.02 * (i % 9)) + i * 0.37) % 7
      const angle = i * 2.399 + time * 0.25
      const radius = 0.5 + (i % 11) * 0.26
      const size = Math.sin((Math.PI * rise) / 7)
      m.makeScale(size, size, size).setPosition(Math.cos(angle) * radius, rise, Math.sin(angle) * radius)
      this.motes.setMatrixAt(i, m)
    }
    this.motes.instanceMatrix.needsUpdate = true
  }
}
