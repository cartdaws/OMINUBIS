// Drives the powers catalog, town reports and laws of nature in a real browser.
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
  const command = async (s) => {
    await p.locator('#words').fill(s)
    await p.locator('#words').press('Enter')
    await p.waitForSelector('#panel [data-do="enact"]')
    await click('enact')
    await p.waitForSelector('#panel', { state: 'hidden' })
  }
  await click('time')
  await click('skip:1200')
  await p.waitForSelector('#panel', { state: 'hidden' })

  // Every catalog power is listed under a domain.
  await click('powers')
  const sizes = { Nature: 27, People: 26, Politics: 22, Markets: 28, Culture: 28, Migration: 7 }
  for (const [domain, count] of Object.entries(sizes)) {
    await click('domain:' + domain)
    assert.equal(await p.locator('#results .power').count(), count, domain)
  }
  await click('domain:Politics')
  await snap('powers')
  await p.locator('#search').fill('soup')
  assert.equal(await p.locator('#results .power').count(), 1)
  await p.locator('#results .power').click()
  assert.match(await text(), /Estimate after 30 days/i)
  await click('enact')
  await p.waitForSelector('#panel', { state: 'hidden' })

  // Town reports show systems that used to run unseen.
  await click('world')
  assert.match(await text(), /Laws of nature/i)
  await p.locator('#panel [data-do^="village:"]').first().click()
  const reports = {
    Society: /How people are doing[\s\S]*Belonging/i,
    Economy: /Treasury[\s\S]*Households & business/i,
    Politics: /Dissent[\s\S]*Territory/i,
    Culture: /Knowledge exchange[\s\S]*Migration/i,
  }
  for (const [tab, expected] of Object.entries(reports)) {
    await click('town:' + tab)
    assert.match(await text(), expected, tab)
    if (tab === 'Society') await snap('society')
  }
  await click('town:Overview')
  await p.locator('#panel [data-do^="person:"]').first().click()
  assert.match(await text(), /Purpose[\s\S]*Household/)
  await p.keyboard.press('Escape')

  // Change the premises, then watch people live with them.
  await command('Let humanity fly')
  await command('Remove the need for food')
  await click('globe')
  await click('world')
  assert.match(await text(), /No one needs to eat[\s\S]*Flight/)
  await p.keyboard.press('Escape')
  await command('Declare war')
  await p.waitForTimeout(600)
  await snap('war')
  await click('world')
  assert.match(await text(), /At war/)

  // Premises can also be chosen before the first day.
  await click('new')
  await p.locator('[name="appetite"]').selectOption('0')
  await p.locator('[name="amphibious"]').check()
  await p.locator('[name="amphibious"]').scrollIntoViewIfNeeded()
  await snap('premises')
  await p.locator('#genesis .gold').click()
  await p.waitForFunction(() => document.querySelector('#date').innerText.startsWith('Year 1 '))
  await click('world')
  assert.match(await text(), /No one needs to eat[\s\S]*Amphibious/)
  assert.deepEqual(errors, [])
  console.log('Society browser test passed')
} finally {
  await browser.close()
}
