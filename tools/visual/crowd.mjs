import { chromium } from 'playwright-core'
const tag = process.argv[2], out = 'shots/' + tag + '-'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.setDefaultTimeout(150000); const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
await p.goto('http://127.0.0.1:4190/'); await p.waitForSelector('#loading', { state: 'hidden' }); await p.keyboard.press('Space')
const click = (a) => p.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
for (let i = 0; i < 6; i++) { await click('time'); await click('skip:1200'); await p.waitForSelector('#panel', { state: 'hidden' }) }
await p.addStyleTag({ content: '#hud,#labels,#panel,#toast,#badge{visibility:hidden!important}' })
await p.keyboard.press('1')
const go = (hour, level, wait) => p.evaluate(async ({ hour, level, wait }) => { const s = window.scene, w = s.w; w.clock = hour * 3600; const n = (v) => w.people.filter((q) => q.village === v.id).length; const v = [...w.villages].sort((a, b) => n(b) - n(a))[0]; s.orbitView.path.focus({ x: v.x, z: v.z }, level)
  await new Promise((r) => setTimeout(r, wait)); const near = w.people.filter((q) => q.village === v.id), pos = near.map((q) => s.props.where(q.id)).filter(Boolean); let close = 0; for (let i = 0; i < pos.length; i++) if (pos.some((q, j) => j !== i && Math.hypot(q.x - pos[i].x, q.z - pos[i].z) < 0.28)) close++
  const act = {}; for (const q of near) act[q.action] = (act[q.action] ?? 0) + 1
  const sim = near.filter((q, i) => near.some((r, j) => j !== i && Math.hypot(q.x - r.x, q.z - r.z) < 0.28)).length
  const mid = near.filter((q) => Math.hypot(q.x - v.x, q.z - v.z) < 5).length
  return JSON.stringify({ people: near.length, drawnOverlapping: close, simOverlapping: sim, nearCentre: mid, act }) }, { hour, level, wait })
console.log(await go(10, 3.4, 9000)); await p.screenshot({ path: out + 'day.jpg', type: 'jpeg', quality: 88 })
console.log(await go(23, 3.4, 9000)); await p.screenshot({ path: out + 'late.jpg', type: 'jpeg', quality: 88 })
console.log(errors.length ? errors.slice(0, 3) : 'no errors'); await b.close()
