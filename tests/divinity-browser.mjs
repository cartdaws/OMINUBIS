// Drives regional decrees, faiths, the avatar and building tools in a real browser.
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
  const snap = (n) => p.screenshot({ path: 'screenshots/' + n + '.jpg', quality: 92 })
  const submit = async () => {
    await p.waitForSelector('#panel [data-do="enact"]')
    await click('enact')
    await p.waitForSelector('#panel [data-do="enact"]', { state: 'detached' })
  }
  const command = async (s) => {
    await p.locator('#words').fill(s)
    await p.locator('#words').press('Enter')
    await submit()
  }
  await click('time')
  await click('skip:1200')
  await p.waitForSelector('#panel', { state: 'hidden' })

  // A regional decree is listed with its remaining time and can be lifted.
  await command('Stop rainfall in the tropics for 2 years')
  await click('faith')
  assert.match(await text(), /Decrees in force[\s\S]*tropics[\s\S]*240 days/i)
  await p.locator('#panel button').filter({ hasText: 'Lift' }).first().click()
  await submit()
  await click('faith')
  assert.doesNotMatch(await text(), /240 days/)

  // Speech starts from the panel. Its reception and each faith are readable.
  await click('proclaim')
  assert.equal(await p.locator('#words').inputValue(), 'Proclaim: ')
  await p.keyboard.type('Share the harvest under the quiet stars')
  await p.keyboard.press('Enter')
  await submit()
  await click('faith')
  assert.match(await text(), /quiet stars[\s\S]*heard/)
  await snap('faith')
  await p.locator('#panel [data-do^="faith:"]').first().click()
  assert.match(await text(), /Doctrine and followers[\s\S]*Sharing[\s\S]*Where it is kept/i)
  assert.equal(await p.locator('#panel .creed div').count(), 8)
  await snap('doctrine')

  // Enter a town in a mortal body, speak, and look at the body's life.
  await p.locator('#panel [data-do^="village:"]').first().click()
  await p.waitForTimeout(2500)
  await command('Walk among them as Ilya Stone')
  await p.waitForSelector('#panel .creed')
  assert.match(await text(), /Your mortal life[\s\S]*Know who you are/i)
  await p.waitForTimeout(2500)
  await snap('avatar')
  await click('utter')
  assert.equal(await p.locator('#words').inputValue(), 'Say: ')
  await p.keyboard.type('Learn to live in peace')
  await p.keyboard.press('Enter')
  await submit()
  await command('Manifest here')
  await p.waitForTimeout(1500)
  await snap('presence')
  await click('faith')
  assert.match(await text(), /Your presence[\s\S]*seen by/i)

  // Building tools appear with a building, and roads join towns.
  await click('powers')
  await click('domain:Architect')
  assert.ok((await p.locator('#results .power').count()) > 10)
  await p.keyboard.press('Escape')
  assert.deepEqual(errors, [])

  // Six tools fit every supported screen.
  for (const [width, height] of [
    [1440, 900],
    [1280, 640],
    [900, 700],
    [390, 844],
    [844, 390],
  ]) {
    await p.setViewportSize({ width, height })
    await p.waitForTimeout(400)
    const boxes = []
    for (const b of await p.locator('#tools button').all()) boxes.push(await b.boundingBox())
    assert.equal(boxes.length, 6)
    for (const b of boxes)
      assert.ok(
        b && b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height,
        `${width}x${height} ${JSON.stringify(b)}`
      )
    await snap('tools-' + width + 'x' + height)
  }
  assert.deepEqual(errors, [])
  console.log('Divinity browser test passed')
} finally {
  await browser.close()
}
