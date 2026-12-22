// Drives the timeline journal in a real browser: record, go back, branch, reload, return.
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
  p.setDefaultTimeout(60000)
  const url = process.env.GAME_URL || 'http://localhost:3000/'
  await p.goto(url)
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.keyboard.press('Space')
  const click = (a) => p.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
  const text = () => p.locator('#panel').innerText()
  const toast = () => p.locator('#toast').innerText()
  const snap = (n) => p.screenshot({ path: 'screenshots/' + n + '.jpg', quality: 92 })
  const command = async (s) => {
    await p.locator('#words').fill(s)
    await p.locator('#words').press('Enter')
    await p.waitForSelector('#panel [data-do="enact"]')
    await click('enact')
    await p.waitForSelector('#panel [data-do="enact"]', { state: 'detached' })
  }
  const skip = async (days) => {
    await click('time')
    await click('skip:' + days)
    await p.waitForSelector('#panel', { state: 'hidden' })
  }

  // An act is recorded, and time passes along the timeline.
  await command('Make it rain for 30 days')
  await skip(120)
  await skip(120)
  await click('worlds')
  await p.waitForSelector('.timeline')
  assert.match(await text(), /Timelines[\s\S]*1 act · you are here/)
  assert.equal((await p.locator('.timeline').count()) >= 1, true)
  const first = (await p.locator('.timeline.current [data-do^="goto:"]').getAttribute('data-do')).slice(
    5
  )

  // Back to the first year: history will replay, so a new act starts a branch.
  await p.locator('#year-' + first).fill('1')
  await click('date:' + first)
  await p.waitForFunction(() =>
    /History replays until you act/.test(document.querySelector('#toast').textContent)
  )
  assert.match(await p.locator('#day').innerText(), /Year 1/)
  await click('worlds')
  await p.waitForSelector('.notice')
  assert.match(await text(), /You are replaying[\s\S]*Doing anything new starts a branch/)
  await click('close')
  await command('Heal everyone')
  await click('worlds')
  await p.waitForSelector('.timeline')
  assert.equal(await p.locator('.timeline').count(), 2)
  assert.match(await text(), /branch 1[\s\S]*you are here/)
  await snap('timelines')

  // After a reload both timelines are still listed, and either can be visited.
  await p.waitForTimeout(800)
  await p.reload()
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.keyboard.press('Space')
  await click('worlds')
  await p.waitForSelector('[data-do="goto:' + first + '"]')
  await click('goto:' + first)
  await p.waitForFunction(() => /latest moment/.test(document.querySelector('#toast').textContent))
  assert.match(await p.locator('#day').innerText(), /Year 3/)
  assert.deepEqual(errors, [])
  console.log('Recording, replay to a year, branching, reload and return to the latest moment passed.')
} finally {
  await browser.close()
}
