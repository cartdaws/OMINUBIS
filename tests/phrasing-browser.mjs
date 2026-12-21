// Types everyday wording as a first-time player would, on a phone and on a desktop.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
await mkdir('screenshots', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
try {
  for (const [name, view] of Object.entries({
    phone: { viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true },
    desktop: { viewport: { width: 1440, height: 900 } },
  })) {
    const page = await browser.newPage(view)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(60000)
    await page.goto(process.env.GAME_URL || 'http://localhost:3000/')
    await page.waitForSelector('#loading', { state: 'hidden' })
    const text = () => page.locator('#panel').innerText()
    const click = (a) => page.locator(`[data-do="${a}"]`).filter({ visible: true }).first().click()
    const snap = (n) => page.screenshot({ path: `screenshots/${name}-${n}.jpg`, quality: 92 })
    const type = async (s) => {
      await page.locator('#words').fill(s)
      await page.locator('#words').press('Enter')
    }
    await click('speed:1')
    await snap('first')

    // The note about new features opens once, and each line leads to a preview.
    await page.locator('#news').click()
    assert.match(await text(), /Found a town[\s\S]*Live as a human/)
    await snap('news')
    assert.ok(await page.locator('#news').isHidden())
    await page.locator('#panel [data-do^="cmd:"]').first().click()
    await page.waitForSelector('#panel [data-do="enact"]')
    await click('close')

    // Suggestions follow the typed words.
    await page.locator('#words').fill('make a tow')
    assert.ok((await page.locator('#quick [data-do^="cmd:"]').count()) > 0)
    await snap('typing')

    // The command that used to be refused founds a town and shows it.
    await type('place a town')
    assert.match(await text(), /will be founded at/)
    const town = (await text()).match(/([A-Z]\w+) will be founded/)[1]
    await snap('town-preview')
    await click('enact')
    await page.waitForFunction((t) => document.querySelector('#panel')?.innerText.includes(t), town)
    assert.match(await text(), /24/)
    await snap('town')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#panel', { state: 'hidden' })

    // Slips are read, and the preview says how the words were understood.
    await type('plase anothr vilage')
    assert.match(await text(), /Understood as “Found a village here”/i)
    await click('close')

    // What cannot be done comes with something that can.
    await type('make a chu')
    assert.match(await text(), /Not sure what you mean[\s\S]*Did you mean[\s\S]*temple/i)
    await snap('did-you-mean')
    await page.locator('#panel [data-do^="cmd:"]').first().click()
    await page.waitForFunction(() => /temple/i.test(document.querySelector('#panel').innerText))
    await click('close')

    // Requests about the game itself go straight to it.
    const date = await page.locator('#date').innerText()
    await type('skip 1 year')
    await page.waitForFunction((d) => document.querySelector('#date').innerText !== d, date)
    await type('what can i do')
    assert.match(await text(), /power/i)
    await click('close')

    // The note stays away once it has been read.
    await page.reload()
    await page.waitForSelector('#loading', { state: 'hidden' })
    assert.ok(await page.locator('#news').isHidden())
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log(JSON.stringify({ ok: true }))
} finally {
  await browser.close()
}
