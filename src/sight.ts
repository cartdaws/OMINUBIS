import * as T from 'three'

// How far can a camera back away from a body before something solid is in between?
// Everything standing in the world is a cube with its own transform, so the line is tested
// against the very blocks that are drawn: roofs overhang the ground they stand on.

const block = new T.Matrix4(),
  inverse = new T.Matrix4(),
  a = new T.Vector3(),
  b = new T.Vector3()

/** Where a line enters a unit cube grown by `pad` on each axis, from 0 to 1. Negative inside, 2 for a miss. */
function enter(px: number, py: number, pz: number) {
  let near = -Infinity,
    far = Infinity
  for (const [p, d, half] of [
    [a.x, b.x, px],
    [a.y, b.y, py],
    [a.z, b.z, pz],
  ]) {
    if (Math.abs(d) < 1e-9) {
      if (Math.abs(p) > half) return 2
      continue
    }
    const u = (-half - p) / d,
      v = (half - p) / d
    near = Math.max(near, Math.min(u, v))
    far = Math.min(far, Math.max(u, v))
  }
  if (near > far || far < 0 || near > 1) return 2
  return near
}

/** The part of the line from `from` to `to`, 0 to 1, that stays `margin` clear of every block in a mesh. */
export function clearance(
  mesh: T.InstancedMesh,
  from: T.Vector3,
  to: T.Vector3,
  margin: number,
  shift = 0
) {
  const m = mesh.instanceMatrix.array
  const length = from.distanceTo(to)
  let best = 1
  for (let i = 0; i < mesh.count; i++) {
    const o = i * 16
    const dx = m[o + 12] + shift - from.x,
      dy = m[o + 13] - from.y,
      dz = m[o + 14] - from.z
    const sx = Math.hypot(m[o], m[o + 1], m[o + 2]),
      sy = Math.hypot(m[o + 4], m[o + 5], m[o + 6]),
      sz = Math.hypot(m[o + 8], m[o + 9], m[o + 10])
    const reach = length + margin + (sx + sy + sz) / 2
    if (dx * dx + dy * dy + dz * dz > reach * reach || !sx || !sy || !sz) continue
    block.fromArray(m, o)
    block.elements[12] += shift
    inverse.copy(block).invert()
    a.copy(from).applyMatrix4(inverse)
    b.copy(to).applyMatrix4(inverse).sub(a)
    let t = enter(0.5 + margin / sx, 0.5 + margin / sy, 0.5 + margin / sz)
    // Standing right beside a wall is fine. Only passing through it is not.
    if (t < 0) t = enter(0.5, 0.5, 0.5)
    if (t >= 0 && t < best) best = t
  }
  return best
}
