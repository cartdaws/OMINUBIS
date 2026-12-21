import { chromium } from 'playwright-core'
// Measures the complete page at normal speed, not just JavaScript submission time.
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--enable-precise-memory-info'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1120, height: 680 } })
  page.on('pageerror', (error) => console.error(error))
  await page.goto(process.env.GAME_URL || 'http://localhost:3000/')
  await page.waitForSelector('#loading', { state: 'hidden' })
  for (const mode of ['orbital-auto', 'orbital-low', 'surface-low', 'surface-auto']) {
    if (mode === 'surface-low') {
      await page.locator('#camera [data-do=reset]').click()
      await page.waitForSelector('#labels:not(.orbital)')
    }
    if (mode === 'orbital-low' || mode === 'surface-auto') {
      await page.locator('[data-do=settings]').click()
      await page.locator('[data-do="quality:' + (mode === 'orbital-low' ? 'low' : 'auto') + '"]').click()
      await page.keyboard.press('Escape')
    }
    const sample = await page.evaluate(async () => {
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve))
      await frame()
      await frame()
      const start = performance.now()
      for (let i = 0; i < 12; i++) await frame()
      const ms = performance.now() - start
      const gl = document.querySelector('canvas').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        adapter: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
        fps: 12000 / ms,
        heapMiB: performance.memory.usedJSHeapSize / 1048576,
      }
    })
    console.log(mode, sample)
  }
} finally {
  await browser.close()
}
