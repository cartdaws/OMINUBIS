import { chromium } from 'playwright-core'
const out = 'shots/' + (process.argv[2] ?? 'sw') + '-'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const errors = []
const open = async (o) => { const p = await b.newPage(o); p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 300))); p.setDefaultTimeout(150000); await p.goto('http://127.0.0.1:4190/'); await p.waitForSelector('#loading', { state: 'hidden' }); return p }
const click = (p, a) => p.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
const look = (p, o) => p.evaluate(async (o) => { const s = window.scene, w = s.w; if (o.hour) w.clock = o.hour * 3600; const v = o.big ? [...w.villages].sort((a, b) => w.people.filter((q) => q.village === b.id).length - w.people.filter((q) => q.village === a.id).length)[0] : w.villages[0]
  const at = o.cold ? w.tiles.filter((t) => t.h > 1 && t.h < 6 && (t.biome === 'tundra' || t.biome === 'forest') && t.trees && t.z < w.config.size / 6).sort((a, b) => a.z - b.z).at(150) : v
  if (w.config.planet) s.orbitView.path.focus({ x: at.x, z: at.z }, o.level)
  const end = performance.now() + 2600; while (performance.now() < end) { s.frozenKey = ''; await new Promise(requestAnimationFrame) } return [at.x, at.z, w.people.length, w.day] }, o)
{ const p = await open({ viewport: { width: 1200, height: 700 } }); await p.keyboard.press('Space')
  await p.evaluate(() => { window.scene.w.day = 95 }); console.log('cold', await look(p, { cold: true, level: 1.9, hour: 11 })); await p.screenshot({ path: out + 'winter.jpg', type: 'jpeg', quality: 85 })
  await p.evaluate(() => { window.scene.w.day = 0 })
  const t = Date.now(); for (let i = 0; i < 6; i++) { await click(p, 'time'); await click(p, 'skip:1200'); await p.waitForSelector('#panel', { state: 'hidden' }) } console.log('60 years in', Date.now() - t, 'ms')
  console.log('old', await look(p, { big: true, level: 1.7, hour: 11 })); await p.screenshot({ path: out + 'old.jpg', type: 'jpeg', quality: 85 })
  await look(p, { big: true, level: 1.7, hour: 21 }); await p.screenshot({ path: out + 'oldnight.jpg', type: 'jpeg', quality: 85 })
  const f = await p.evaluate(async () => { const a = []; let l = performance.now(); for (let i = 0; i < 200; i++) { await new Promise(requestAnimationFrame); const t = performance.now(); a.push(t - l); l = t } a.sort((x, y) => x - y); return [a[100], a[190], a[199]] }); console.log('old town frames median/p95/worst', f.map((x) => x.toFixed(1)).join(' '))
  await p.close() }
for (const [name, vp] of [['phone', { width: 390, height: 844 }], ['phoneland', { width: 844, height: 390 }]]) { const p = await open({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await p.waitForTimeout(800); await p.screenshot({ path: out + name + '0.jpg', type: 'jpeg', quality: 85 }); await look(p, { level: 1.9, hour: 10 }); await p.screenshot({ path: out + name + '1.jpg', type: 'jpeg', quality: 85 }); await click(p, 'faith'); await p.waitForTimeout(500); await p.screenshot({ path: out + name + '2.jpg', type: 'jpeg', quality: 85 }); await p.close() }
console.log(errors.length ? [...new Set(errors)].slice(0, 4) : 'no errors'); await b.close()
