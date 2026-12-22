// Watch disasters unfold: node visual/fury.mjs <tag> "words@seconds,seconds" ...
// Each is sent to the first town, and photographed at those moments. More may follow, as in
// "volcano@4@1.3@20@22": seconds, zoom, days already past, and the hour.
import { chromium } from 'playwright-core'
const [tag = 'f', ...asked] = process.argv.slice(2)
const list = asked.length
  ? asked
  : ['tsunami@2.6,3.6,5', 'volcano@1.5,4,9', 'tornado@4', 'meteor@1.4,2.4,4', 'giant hurricane@6', 'acid rain@5', 'fire tornado@5', 'rain of teapots@5']
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })
const errors = []
for (const item of list) {
  const [words, times = '4', level = '1.7', days = '0', hour = '11'] = item.split('@')
  const p = await b.newPage({ viewport: { width: 1100, height: 660 } })
  p.on('pageerror', (e) => errors.push(words + ': ' + String(e).slice(0, 300)))
  p.on('console', (m) => m.type() === 'error' && errors.push(words + ': ' + m.text().slice(0, 300)))
  await p.goto('http://127.0.0.1:4190/')
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.addStyleTag({ content: '#hud,#labels,#panel,#toast,#badge{visibility:hidden!important}' })
  const slow = await p.evaluate(async ({ words, level, hour, days }) => {
    const s = window.scene, w = s.w, d = await import('/src/divine.ts'), sim = await import('/src/sim.ts')
    w.clock = +hour * 3600
    const v = w.villages[0]
    s.orbitView.path.focus({ x: v.x, z: v.z }, +level)
    await new Promise((r) => setTimeout(r, 2600))
    const plan = d.plan(w, words, { village: v.id })
    if (plan.error) return plan.error
    d.enact(w, plan)
    if (+days) sim.advance(w, +days)
    window.began = performance.now()
    const f = []
    let last = performance.now()
    const tick = (t) => { f.push(t - last); last = t; if (performance.now() - window.began < 9000) requestAnimationFrame(tick); else window.gaps = f.sort((a, b) => a - b) }
    requestAnimationFrame(tick)
    return ''
  }, { words, level, hour, days })
  if (slow) { console.log(words, 'REFUSED', slow); await p.close(); continue }
  for (const [i, t] of times.split(',').entries()) {
    // The opening waits 0.7 seconds for the view to arrive.
    await p.evaluate((t) => new Promise((r) => { const go = () => (performance.now() - window.began > (t + 0.7) * 1000 ? r() : requestAnimationFrame(go)); go() }), +t)
    await p.screenshot({ path: `shots/${tag}-${words.replace(/ /g, '')}-${i}.jpg`, type: 'jpeg', quality: 88 })
  }
  await p.waitForFunction(() => window.gaps, null, { timeout: 20000 })
  console.log(words.padEnd(20), await p.evaluate(() => { const f = window.gaps; return `frames median ${f[f.length >> 1].toFixed(1)} p95 ${f[Math.floor(f.length * 0.95)].toFixed(1)} worst ${f.at(-1).toFixed(0)} ms` }))
  await p.close()
}
console.log(errors.length ? [...new Set(errors)].slice(0, 6).join('\n') : 'no errors')
await b.close()
