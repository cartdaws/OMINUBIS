// Three island worlds by day: node visual/island.mjs <tag>
import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); const errors = []; p.on('pageerror', (e) => errors.push(String(e)))
await p.goto('http://127.0.0.1:4190/'); await p.waitForSelector('#loading', { state: 'hidden' })
await p.addStyleTag({ content: '#hud,#labels,#panel,#toast,#badge{visibility:hidden!important}' })
await p.evaluate(() => { const s = window.scene, old = s.update.bind(s); s.update = (w, dt, paused, sel) => old(window.island ?? w, dt, paused, undefined) })
for (const [i, [seed, size]] of [['Elysium', 48], ['Aurora', 64], ['Northstar', 96]].entries()) {
  await p.evaluate(async ({ seed, size }) => { const s = await import('/src/sim.ts'), m = await import('/src/model.ts'); const w = s.createWorld({ ...m.defaults, seed, size }); w.clock = 11 * 3600; window.island = w }, { seed, size })
  await p.waitForTimeout(3000); await p.screenshot({ path: `shots/${process.argv[2] ?? 'is'}-island${i}.jpg`, type: 'jpeg', quality: 88 })
}
console.log(errors.length ? errors.slice(0, 3) : 'no errors'); await b.close()
