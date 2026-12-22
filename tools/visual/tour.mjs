// The same ten views every round: node tour.mjs <tag> [names,comma,separated]
import { chromium } from 'playwright-core'
const [tag = 'x', only, port = '4190'] = process.argv.slice(2)
const want = only && only !== 'all' ? only.split(',') : null
const out = 'shots/'
const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await browser.newPage({ viewport: { width: 1200, height: 700 } })
const errors = []
p.on('pageerror', (e) => errors.push(String(e)))
p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 400)))
p.setDefaultTimeout(40000)
await p.goto(`http://127.0.0.1:${port}/`)
await p.waitForSelector('#loading', { state: 'hidden' })
await p.addStyleTag({ content: 'body > *:not(canvas):not(#app){visibility:hidden!important} #hud,#labels,#panel,#toast,#badge,#pilot{visibility:hidden!important}' })
await p.keyboard.press('Space')
const spots = await p.evaluate(() => {
  const s = window.scene, w = s.w, n = w.config.size, v = w.villages[0]
  const at = (x, z) => w.tiles[z * n + ((x % n) + n) % n]
  const near = (ok, min = 0) => { let best, d = 1e9
    for (const t of w.tiles) { const q = Math.hypot(t.x - v.x, t.z - v.z); if (q < d && q >= min && ok(t)) { best = t; d = q } } return best && { x: best.x, z: best.z } }
  const wood = near((t) => t.h > 1 && !t.trees && [[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,-1],[2,0],[0,2]].filter(([a,b]) => at(t.x+a,t.z+b)?.trees).length >= 4, 10)
  const beach = near((t) => t.h === 1 && [1,2,3,4,5,6].every((k) => (at(t.x-k,t.z)?.h ?? 1) <= 0), 4)
  const cliff = near((t) => t.h > 1 && t.h < 5 && !t.trees && [3,4].some((k) => (at(t.x+k,t.z)?.h ?? 0) >= t.h + 3) && (at(t.x+1,t.z)?.h ?? 9) <= t.h+1, 6)
  // The middle of the widest stretch of river, its mouth, and the highest ground.
  const count = (t, r, ok) => { let k = 0; for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) { const q = at(t.x + dx, t.z + dz); if (q && ok(q)) k++ } return k }
  const most = (list, score) => { let b, s = -1; for (const t of list) { const q = score(t); if (q > s) { s = q; b = t } } return b && { x: b.x, z: b.z } }
  const wet = w.tiles.filter((t) => t.river)
  const river = most(wet, (t) => count(t, 7, (q) => q.river) + (count(t, 7, (q) => q.h < 0) ? 0 : 20)), mouth = most(wet, (t) => (count(t, 2, (q) => q.h < 0) >= 3 ? count(t, 6, (q) => q.river) : 0))
  const peak = most(w.tiles.filter((t) => t.z > n * 0.09 && t.z < n * 0.41), (t) => t.h * 3 + count(t, 4, (q) => q.h > 7) * 0.4)
  const isRoad = (x, z) => v.roads.some((r) => r.x === x && r.z === z)
  let road, len = 0
  for (const r of v.roads) for (const [dx, dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    let k = 0; while (isRoad(r.x + dx * (k + 1), r.z + dz * (k + 1)) && at(r.x + dx * (k + 1), r.z + dz * (k + 1)).h === at(r.x, r.z).h) k++
    if (k > len) { len = k; road = { x: r.x, z: r.z, heading: Math.atan2(dx, dz) } } }
  return { river, mouth, peak, road, len, v: { x: v.x, z: v.z }, wood, beach, cliff }
})
const set = (o) => p.evaluate(async (o) => {
  const s = window.scene, w = s.w
  w.clock = o.hour * 3600
  if (o.eye) { s.look(o.view ?? 'first'); s.pilot = { id: o.id ?? -1, x: o.eye.x, z: o.eye.z, heading: o.heading, pitch: o.pitch ?? 0, moved: 0, scale: 1 } }
  else if (s.view !== 'god') { s.view = 'god'; s.pilot = undefined; s.orbitView.suspend = false }
  if (o.focus) s.orbitView.path.focus(o.focus, o.level)
  if (o.orbit) s.orbitView.path.overview()
  const end = performance.now() + (o.wait ?? 2600)
  while (performance.now() < end) { s.frozenKey = ''; await new Promise(requestAnimationFrame) }
}, o)
const { v, wood, beach, cliff } = spots
const street = spots.road
const shots = {
  town: { hour: 10, focus: v, level: 2.6, wait: 4500 },
  wide: { hour: 10, focus: v, level: 1.1, wait: 4500 },
  street: { hour: 10, eye: street, heading: street.heading, pitch: 0.05 },
  street2: { hour: 14, eye: street, heading: street.heading + 0.8, pitch: 0 },
  wood: { hour: 11, eye: wood, heading: 0.6, pitch: 0.05 },
  cliff: { hour: 11, eye: cliff, heading: Math.PI / 2, pitch: 0.12 },
  beach: { hour: 11, eye: beach, heading: -Math.PI / 2 + 0.3, pitch: -0.08 },
  sunset: { hour: 17.4, eye: beach, heading: 1.2, pitch: 0.16 },
  night: { hour: 22, eye: street, heading: street.heading, pitch: 0.08 },
  nighttown: { hour: 22, focus: v, level: 2.2, wait: 4500 },
  close: { hour: 10, focus: v, level: 5, wait: 4500 },
  closenight: { hour: 21, focus: v, level: 4, wait: 4500 },
  coast: { hour: 9, focus: beach, level: 3.4, wait: 4500 },
  duskt: { hour: 17.2, focus: v, level: 2.2, wait: 4500 },
  river: { hour: 10, focus: spots.river, level: 2, wait: 4000 },
  mouth: { hour: 10, focus: spots.mouth, level: 2, wait: 4000 },
  peak: { hour: 10, focus: spots.peak, level: 1.7, wait: 4000 },
  face0: { hour: 11, eye: street, heading: 0 }, face1: { hour: 11, eye: street, heading: 0 }, face2: { hour: 11, eye: street, heading: 0 }, face3: { hour: 11, eye: street, heading: 0 },
  orbitdusk: { hour: 18.5, orbit: true, wait: 5000 },
  orbitnight: { hour: 23, orbit: true, wait: 2500 },
  orbit: { hour: 10, orbit: true, wait: 5000 },
}
for (const [name, o] of Object.entries(shots)) {
  if (want && !want.includes(name)) continue
  await set(o)
  if (name.startsWith('face')) {
    const who = await p.evaluate(({ k, hour }) => { const s = window.scene
      const jobs = new Set(), list = []
      for (const q of s.w.people) { const a = s.where(q.id); if (a && s.props.visible.has(q.id) && q.age > 16 * 120 && !jobs.has(q.job)) { jobs.add(q.job); list.push({ ...a, id: q.id, job: q.job }) } }
      return list[k] }, { k: +name.slice(4), hour: o.hour })
    if (who) { const a = await p.evaluate((who) => { const s = window.scene, V = s.eye.position; const y = V.y
      for (let i = 0; i < 12; i++) { const a = who.angle + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.35, f = V.clone().set(who.x, y, who.z), g = V.clone().set(who.x + Math.sin(a) * 1.3, y, who.z + Math.cos(a) * 1.3); if (s.props.clear(f, g, 0.1) === 1) return a } return who.angle }, who)
      await set({ ...o, eye: { x: who.x + Math.sin(a) * 1.1, z: who.z + Math.cos(a) * 1.1 }, heading: a + Math.PI, pitch: -0.2, wait: 900 }) } if (who) console.log(name, who.job)
  }
  await p.screenshot({ path: out + tag + '-' + name + '.jpg', quality: 88, type: 'jpeg' })
}
console.log(JSON.stringify(spots)); console.log(errors.length ? [...new Set(errors)].slice(0, 4) : 'no errors')
await browser.close()
