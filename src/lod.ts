import * as T from 'three'

// Round shapes drawn by the thousand are cheap only when they are small on screen.
// Each one here has a fine and a coarse version that share one geometry object, so
// every mesh using it switches at once when the view moves in or out.

const all: T.BufferGeometry[] = []
let current = -1

/** A geometry drawn coarse while the view is zoomed out below `below`. */
export function detailed(fine: T.BufferGeometry, coarse: T.BufferGeometry, below: number) {
  const g = new T.BufferGeometry()
  g.userData = { fine, coarse, below, on: false }
  use(g, fine)
  all.push(g)
  return g
}

function use(g: T.BufferGeometry, from: T.BufferGeometry) {
  g.setIndex(from.index)
  for (const name of Object.keys(g.attributes)) if (!from.attributes[name]) g.deleteAttribute(name)
  for (const [name, attribute] of Object.entries(from.attributes)) g.setAttribute(name, attribute)
  g.groups = from.groups.map((x) => ({ ...x }))
  g.boundingBox = from.boundingBox
  g.boundingSphere = from.boundingSphere
}

/** Choose fine or coarse shapes for the current zoom. Cheap to call every frame. */
export function zoomed(level: number) {
  if (level === current) return
  current = level
  for (const g of all) {
    const on = level < g.userData.below
    if (on === g.userData.on) continue
    g.userData.on = on
    use(g, on ? g.userData.coarse : g.userData.fine)
  }
}
