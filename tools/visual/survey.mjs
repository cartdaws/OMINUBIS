import { chromium } from 'playwright-core'
const only = process.argv[3]?.split(',')
const tag = process.argv[2] ?? 'sv', out = 'shots/' + tag + '-'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1200, height: 700 } })
const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300)))
await p.goto('http://127.0.0.1:4190/'); await p.waitForSelector('#loading', { state: 'hidden' })
await p.keyboard.press('Space')
await p.addStyleTag({ content: '#hud,#labels,#panel,#toast,#badge{visibility:hidden!important}' })
const shot = async (name, o, change, arg) => {
  if (only && !only.includes(name)) return
  if (change) await p.evaluate(change, arg)
  await p.evaluate(async (o) => { const s = window.scene, w = s.w; w.clock = (o.hour ?? 11) * 3600
    const at = o.at ?? { x: w.villages[0].x, z: w.villages[0].z }
    s.orbitView.path.focus(at, o.level ?? 2.2)
    const end = performance.now() + 2600; while (performance.now() < end) { s.frozenKey = ''; await new Promise(requestAnimationFrame) } }, o)
  await p.screenshot({ path: out + name + '.jpg', type: 'jpeg', quality: 88 })
}
// Places of each biome: the spot whose surroundings hold most of it, with some relief and trees.
const spots = await p.evaluate(() => { const w = window.scene.w, n = w.config.size, best = {}
  for (let z = 8; z < n / 2 - 8; z += 4) for (let x = 0; x < n; x += 4) { const count = {}; let land = 0
    for (let dz = -8; dz <= 8; dz += 2) for (let dx = -8; dx <= 8; dx += 2) { const t = w.tiles[(z + dz) * n + ((x + dx + n) % n)]; if (t.h > 0) { land++; count[t.biome] = (count[t.biome] ?? 0) + 1 + (t.trees ? .3 : 0) } }
    for (const [k, v] of Object.entries(count)) if (v > (best[k]?.v ?? 0)) best[k] = { x, z, v } }
  return best })
for (const [k, at] of Object.entries(spots)) await shot('biome-' + k, { at, level: 1.9 })
for (const [i, s] of ['spring', 'summer', 'autumn', 'winter'].entries()) await shot('season-' + s, { level: 1.8 }, (d) => { window.scene.w.day = d }, i * 30 + 5)
await shot('rain', {}, () => { const w = window.scene.w; w.day = 5; w.raining = true; w.rain = 1; w.zones = undefined })
for (const era of [1, 2, 3, 4]) await shot('era' + era, { level: 2.6 }, (era) => { const w = window.scene.w; w.raining = false; for (const b of w.buildings) b.era = era; w.structuresVersion++ }, era)
await shot('ruins', { level: 2.6 }, () => { const w = window.scene.w; for (const b of w.buildings) { b.era = 0; b.ruin = b.id % 2 === 0; if (b.id % 3 === 0) b.progress = 0.5 } w.structuresVersion++ })
await shot('underwater', { level: 2.6 }, () => { const w = window.scene.w, n = w.config.size, v = w.villages[0]
  const sea = w.tiles.filter((t) => t.h <= -2 && Math.hypot(t.x - v.x, t.z - v.z) < 26).sort((a, b) => Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z)); const c = sea[Math.floor(sea.length / 3)]
  const mine = w.buildings.filter((b) => b.village === v.id); mine.forEach((b, i) => { b.ruin = false; b.progress = 1; b.x = c.x + (i % 4) * 4 - 6; b.z = c.z + Math.floor(i / 4) * 4 - 6 }); v.x = c.x; v.z = c.z; v.roads = []; w.structuresVersion++ })
console.log(Object.keys(spots).join(), errors.length ? [...new Set(errors)].slice(0, 4) : 'no errors')
await b.close()
