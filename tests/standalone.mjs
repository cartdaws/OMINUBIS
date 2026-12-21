import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
await mkdir('.artifacts', { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'],
})
try {
  const p = await browser.newPage({ viewport: { width: 900, height: 640 }, offline: true })
  const issues = []
  p.on('pageerror', (e) => {
    issues.push(e.message)
    console.error(e)
  })
  const url = process.env.LOCAL_FILE
    ? new URL('../release/OMINUBIS.html', import.meta.url).href
    : 'https://game.test/OMINUBIS.html'
  const body = await readFile('release/OMINUBIS.html')
  if (!process.env.LOCAL_FILE)
    await p.route(url, (route) => route.fulfill({ contentType: 'text/html', body }))
  p.on('request', (request) => {
    if (request.url() === url) return
    if (/^https?:/.test(request.url())) issues.push(request.url())
  })
  await p.goto(url)
  await p.waitForSelector('#loading', { state: 'hidden' })
  await p.keyboard.press('Space')
  const click = async (name) =>
    p
      .locator('[data-do="' + name + '"]')
      .first()
      .click()
  await click('time')
  await click('skip:120')
  await p.waitForSelector('#panel', { state: 'hidden' })
  assert.match(await p.locator('#date').innerText(), /Year 2/)
  await click('worlds')
  await click('save')
  await p.waitForSelector('button[data-do^="load:"]')
  await p.screenshot({ path: '.artifacts/offline.jpg' })
  assert.deepEqual(issues, [])
  console.log(
    'Offline file loaded, skipped a year and wrote a local save without external asset requests'
  )
} finally {
  await browser.close()
}
