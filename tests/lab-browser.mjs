// Drives experiments and investigations in a real browser: compare acts, keep a history
// as a branch, and ask why something in the yearly record changed.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('screenshots', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.setDefaultTimeout(90000)
  await p.goto(process.env.GAME_URL || 'http://localhost:3000/')
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.keyboard.press('Space')
  const click = (a) => p.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
  const text = () => p.locator('#panel').innerText()
  const snap = (n) => p.screenshot({ path: 'screenshots/' + n + '.jpg', quality: 92 })
  const skip = async (days) => {
    await click('time')
    await click('skip:' + days)
    await p.waitForSelector('#panel', { state: 'hidden' })
  }
  const day = () => p.locator('#day').innerText()

  // A comparison runs beside the world and leaves it untouched.
  const before = await day()
  await click('history')
  await click('lab')
  await p.locator('#arm1').fill('Give everyone unlimited food')
  await p.locator('#arm2').fill('Bless everyone')
  await p.locator('#lab-days').selectOption('30')
  await p.locator('#lab-reps').selectOption('3')
  await click('lab-run')
  await p.waitForFunction(() =>
    /histories of a month/.test(document.querySelector('#panel').textContent)
  )
  const results = await text()
  assert.match(results, /Give everyone unlimited food[\s\S]*Bless everyone[\s\S]*Doing nothing/)
  assert.match(results, /Stored food/)
  assert.equal(await day(), before)
  await snap('lab')

  // One history becomes a branch of the moment the comparison began.
  await click('lab-keep:1')
  await p.waitForFunction(() => /Kept as/.test(document.querySelector('#toast').textContent))
  assert.match(await day(), /Day 31/)
  await click('worlds')
  await p.waitForSelector('.timeline.current')
  assert.match(
    await p.locator('.timeline.current').innerText(),
    /Give everyone unlimited food[\s\S]*you are here/
  )
  await click('close')

  // A few years of record raise questions, and one is rerun to weigh explanations.
  for (let i = 0; i < 3; i++) await skip(120)
  await click('history')
  await click('inquire')
  await p.waitForSelector('[data-do^="ask:"]')
  await click('ask:0')
  await p.waitForSelector('.explain', { timeout: 180000 })
  const found = await text()
  assert.match(found, /What the record shows[\s\S]*Explanations, tested/i)
  assert.match(found, /The rerun matches the record[\s\S]*supported/)
  assert.match(found, /Luck/)
  await snap('inquiry')

  // The rules of death are set apart from what residents believe about it.
  await click('faith')
  await click('beyond')
  assert.match(
    await text(),
    /How death works[\s\S]*Nothing survives death[\s\S]*What the living believe/i
  )
  for (const words of [
    'Establish an afterlife',
    'Open a paradise for the faithful',
    'Let the dead speak in dreams',
  ]) {
    await p.locator('#words').fill(words)
    await p.locator('#words').press('Enter')
    await p.waitForSelector('#panel [data-do="enact"]')
    await click('enact')
    await p.waitForSelector('#panel [data-do="enact"]', { state: 'detached' })
  }
  await click('faith')
  await click('beyond')
  const death = await text()
  assert.match(
    death,
    /Souls are kept[\s\S]*Souls go where their lives lead them[\s\S]*In the dreams of those who loved them/
  )
  assert.match(death, /Elysium[\s\S]*paradise/)
  assert.match(death, /Believe something survives death\s*\d+%/)
  await snap('beyond')
  assert.deepEqual(errors, [])
  console.log('Comparison, keeping a history, an investigation and the rules of death passed.')
} finally {
  await browser.close()
}
