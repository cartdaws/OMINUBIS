// Sends disasters in a real browser: preview, warning, the disasters page, calming, and the settings.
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
  await p.goto(process.env.GAME_URL || 'http://localhost:3000/')
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.keyboard.press('Space')
  const click = (a) => p.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
  const text = () => p.locator('#panel').innerText()
  const confirm = async () => {
    await p.waitForSelector('#panel [data-do="enact"]')
    await click('enact')
    await p.waitForSelector('#panel [data-do="enact"]', { state: 'detached' })
  }
  const command = async (s) => {
    await p.locator('#words').fill(s)
    await p.locator('#words').press('Enter')
    await confirm()
  }

  assert.equal(await p.locator('.peril').count(), 0, 'a new world starts calm')
  // Even while time stands still, the blow is seen to fall.
  await command('volcano')
  await p.waitForSelector('.peril')
  assert.match(await p.locator('.peril').first().innerText(), /Mount \w+[\s\S]*days left/)
  await p.waitForTimeout(2500)
  await p.screenshot({ path: 'screenshots/disaster-volcano.jpg', quality: 92 })
  await command('tornado of teapots')
  await command('acid rain for 20 days')
  assert.match(await p.locator('#perils').innerText(), /1 more/)

  // The page lists all three, and one can be calmed from there.
  await click('disasters')
  await p.waitForSelector('.raging')
  assert.equal(await p.locator('.raging').count(), 3)
  assert.match(await text(), /Tornado of teapots[\s\S]*Natural disasters[\s\S]*Ordinary/)
  await p.screenshot({ path: 'screenshots/disaster-page.jpg', quality: 92 })
  await p.locator('.raging', { hasText: 'Tornado' }).locator('[data-do^="cmd:Calm"]').click()
  await confirm()
  assert.equal(await p.locator('.peril').count(), 2)

  // How often nature strikes is a choice, now or when a world is made.
  await click('powers')
  await click('disasters')
  await click('cmd:Quiet the restless earth')
  await confirm()
  await click('powers')
  await click('disasters')
  assert.match(await p.locator('#panel .chip.active').innerText(), /Never/)
  await click('cmd:Calm every disaster')
  await confirm()
  assert.equal(await p.locator('.peril').count(), 0)
  await click('worlds')
  await click('new')
  assert.equal(await p.locator('#genesis [name=unrest]').inputValue(), '1')
  await p.locator('#genesis [name=unrest]').selectOption('0')
  await p.locator('#genesis button.gold').click()
  await p.waitForSelector('#genesis', { state: 'detached' })
  await p.waitForSelector('#loading', { state: 'hidden' })

  // On a phone, the warning fits the screen and does not cover the clock.
  await p.setViewportSize({ width: 390, height: 780 })
  await command('hurricane')
  await p.waitForSelector('.peril')
  const box = await p.locator('.peril').first().boundingBox(),
    clock = await p.locator('#clock').boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 390, 'the warning fits')
  assert.ok(box.y >= clock.y + clock.height, 'the warning is below the clock')
  await p.screenshot({ path: 'screenshots/disaster-phone.jpg', quality: 92 })
  assert.deepEqual(errors, [])
  console.log('disasters in the browser: ok')
} finally {
  await browser.close()
}
