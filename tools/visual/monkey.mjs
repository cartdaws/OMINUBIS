// A restless player: random taps, drags, keys, scrolls and commands. Any page error fails.
import { chromium } from 'playwright-core'
const [mode = 'desk', seed0 = '1', secs = '50'] = process.argv.slice(2)
let seed = +seed0 * 7919; const R = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296, pick = (a) => a[Math.floor(R() * a.length)]
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--enable-precise-memory-info'] })
const phone = mode === 'phone', vp = phone ? { width: 390, height: 844 } : { width: 1366, height: 768 }
const p = await b.newPage(phone ? { viewport: vp, isMobile: true, hasTouch: true } : { viewport: vp })
const errors = [], trail = []
p.on('pageerror', (e) => errors.push(String(e.stack ?? e).slice(0, 500) + '\n   after: ' + trail.slice(-6).join(' > '))); p.on('console', (m) => m.type() === 'error' && errors.push(m.text().slice(0, 200)))
p.on('dialog', (d) => d.dismiss()); p.setDefaultTimeout(4000)
await p.goto('http://127.0.0.1:4190/', { timeout: 30000 }); await p.waitForSelector('#loading', { state: 'hidden', timeout: 30000 })
await p.evaluate(() => { window.slow = []; let l = performance.now(); const f = (t) => { if (t - l > 120) window.slow.push(Math.round(t - l)); l = t; requestAnimationFrame(f) }; requestAnimationFrame(f) })
const say = ['Make it rain for 30 days', 'Grow a forest here', 'Give everyone unlimited food', 'Let everyone fly', 'Send an earthquake', 'place a town', 'Freeze time in this town', 'Resume time in this town', 'Establish an afterlife', 'Open a paradise for everyone', 'Let the dead return', 'Spawn 20 people here', 'make it snow', 'Walk among them', 'Say: Be kind to strangers', 'Ascend', 'Let people live underwater', 'meteor', 'plague', 'asdf qwer', '', 'Set the temperature to -20 °C', 'kill everyone', 'Bless everyone', 'Remove gravity', 'Make a volcano here', 'giant tsunami', 'hurricane', 'random disaster', 'random disaster', 'tornado of teapots', 'acid rain for 9 days', 'wildfire', 'locusts', 'eclipse', 'Calm every disaster', 'Make nature violent']
const acts = {
  tap: async () => { const x = R() * vp.width, y = R() * vp.height; phone ? await p.touchscreen.tap(x, y) : await p.mouse.click(x, y) },
  button: async () => { const l = p.locator('[data-do]:visible:not([disabled])'); const n = await l.count(); if (!n) return; const k = l.nth(Math.floor(R() * n)); const d = await k.getAttribute('data-do'); if (/^(delete|erase|drop|skip:12000)/.test(d)) return; trail.push('btn ' + d); await k.click({ timeout: 1200, force: true }) },
  drag: async () => { if (phone) return; await p.mouse.move(R() * vp.width, R() * vp.height); await p.mouse.down({ button: pick(['left', 'left', 'right']) }); await p.mouse.move(R() * vp.width, R() * vp.height, { steps: 8 }); await p.mouse.up(); await p.mouse.up({ button: 'right' }) },
  wheel: async () => { if (phone) return; await p.mouse.wheel(0, (R() - 0.5) * 900) },
  key: async () => p.keyboard.press(pick(['Space', '1', '2', '3', '4', '5', 'g', 'q', 'e', 'Escape', '/'])),
  command: async () => { const s = pick(say); if (await p.locator('#words').isVisible()) { await p.locator('#words').fill(s); await p.locator('#words').press('Enter'); await p.waitForTimeout(250); const c = p.locator('#panel [data-do="enact"]'); if (await c.count()) await c.first().click({ timeout: 1500 }) } },
}
const t0 = Date.now(); let n = 0
while (Date.now() - t0 < +secs * 1000) { const a = pick(['tap', 'tap', 'button', 'button', 'button', 'drag', 'wheel', 'wheel', 'key', 'command', 'command']); trail.push(a); n++; await acts[a]().catch(() => {}); await p.waitForTimeout(40 + R() * 160) }
const st = await p.evaluate(() => { const w = window.scene.w; return { day: w.day, people: w.people.length, nan: w.people.filter((q) => !Number.isFinite(q.x + q.z + q.health)).length, slow: window.slow.sort((a, b) => b - a).slice(0, 5), heap: Math.round(performance.memory.usedJSHeapSize / 1048576) } })
console.log(mode, seed0, n + ' actions', JSON.stringify(st), errors.length ? '\nERRORS ' + errors.length + '\n' + [...new Set(errors)].slice(0, 3).join('\n') : 'no errors')
await p.screenshot({ path: `shots/monkey-${mode}${seed0}.jpg`, type: 'jpeg' }); await b.close()
