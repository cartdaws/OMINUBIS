import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { clearance } from '../src/sight'

function blocks(
  ...list: [x: number, y: number, z: number, w: number, h: number, d: number, turn?: number][]
) {
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), list.length)
  list.forEach(([x, y, z, w, h, d, turn = 0], i) =>
    mesh.setMatrixAt(
      i,
      new T.Matrix4().compose(
        new T.Vector3(x, y, z),
        new T.Quaternion().setFromEuler(new T.Euler(0, turn, 0)),
        new T.Vector3(w, h, d)
      )
    )
  )
  return mesh
}
const from = new T.Vector3(0, 1, 0),
  to = new T.Vector3(0, 1, 4)
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)

test('the camera stops short of a block behind the body, whatever its size or turn', () => {
  near(clearance(blocks(), from, to, 0.2), 1)
  // A wall whose near face is at z = 2: stop 0.2 before it.
  near(clearance(blocks([0, 1, 2.5, 3, 3, 1]), from, to, 0.2), 1.8 / 4)
  near(clearance(blocks([0, 1, 2.5, 1, 3, 3, Math.PI / 2]), from, to, 0.2), 1.8 / 4)
  // The nearest of several counts, and blocks off to the side or beyond the end do not.
  near(
    clearance(blocks([0, 1, 3.5, 1, 1, 1], [0, 1, 1.5, 1, 1, 1], [3, 1, 1, 1, 1, 1]), from, to, 0),
    0.25
  )
  near(clearance(blocks([3, 1, 2, 1, 1, 1], [0, 1, 9, 1, 1, 1], [0, 1, -2, 1, 1, 1]), from, to, 0.2), 1)
})

test('leaning on a wall is allowed, and a shifted chunk is tested where it is drawn', () => {
  // The body is within the margin of a wall beside it, moving along it.
  near(clearance(blocks([0.6, 1, 2, 1, 3, 8]), from, to, 0.2), 1)
  near(clearance(blocks([-100, 1, 2.5, 1, 3, 1]), from, to, 0, 100), 0.5)
})
