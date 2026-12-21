// npm run test:storage. Real IndexedDB and dedicated worker in a temporary Chromium profile.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { build } from 'vite'

// Bundle the actual modules in memory. The isolated page needs neither a server nor external hosts.
const output = await build({
  configFile: false,
  logLevel: 'error',
  build: {
    write: false,
    minify: false,
    lib: {
      entry: {
        storage: 'src/storage.ts',
        sim: 'src/sim.ts',
        model: 'src/model.ts',
        species: 'src/species.ts',
        worker: 'src/worker.ts',
      },
      formats: ['es'],
      fileName: (_, name) => name + '.js',
    },
  },
})
const sources = new Map<string, string>()
for (const result of [output].flat()) {
  if ('output' in result)
    for (const entry of result.output)
      if (entry.type === 'chunk') sources.set('/' + entry.fileName, entry.code)
}
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
})
try {
  const page = await browser.newPage()
  await page.route('https://local.test/**', (route) => {
    const body = sources.get(new URL(route.request().url()).pathname)
    return route.fulfill(
      body
        ? { contentType: 'text/javascript', body }
        : { contentType: 'text/html', body: '<!doctype html>' }
    )
  })
  await page.goto('https://local.test/')
  const id = await page.evaluate(async () => {
    const { save } = await import('/storage.js')
    const { defaults } = await import('/model.js')
    const { createWorld, advance } = await import('/sim.js')
    const w = createWorld({ ...defaults, name: 'My world', population: 2, start: 'wild' })
    advance(w, 18)
    const pending = save(w, '')
    advance(w, 12)
    return await pending
  })
  await page.reload()
  const status = await page.evaluate(async (key) => {
    const { save, load, list, remove } = await import('/storage.js')
    const { defaults } = await import('/model.js')
    const { createWorld, advance } = await import('/sim.js')
    const original = await load(key)
    const branch = await save({ ...original, day: 25 }, 'New era')
    await save({ ...original, day: 40 }, 'Third era', branch)
    const meta = (await list()).map(({ label, day, population }) => [label, day, population]).sort()
    const restored = await load(branch)
    await remove(key)
    let absent = false
    try {
      await load(key)
    } catch {
      absent = true
    }
    const worker = new Worker('/worker.js', { type: 'module' })
    const days = 480
    const result = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.w) resolve(data.w)
      }
      worker.onerror = (e) => reject(new Error(e.message))
      worker.postMessage({ w: original, days })
    })
    worker.terminate()
    const control = createWorld({ ...defaults, name: 'My world', population: 2, start: 'wild' })
    advance(control, 18 + days)
    return {
      same: JSON.stringify(control) === JSON.stringify(result),
      meta,
      restored: restored.day,
      absent,
      entries: (await list()).length,
    }
  }, id)
  assert.deepEqual(status, {
    meta: [
      ['My world', 18, 2],
      ['Third era', 40, 2],
    ],
    same: true,
    restored: 40,
    absent: true,
    entries: 1,
  })
  const planetary = await page.evaluate(async () => {
    const { save, load } = await import('/storage.js')
    const { planetDefaults } = await import('/model.js')
    const { createWorld, advance } = await import('/sim.js')
    const { createSpecies, human } = await import('/species.js')
    const w = createWorld({ ...planetDefaults, population: 2, start: 'wild' })
    createSpecies(w, { ...human, name: 'Lumen', color: '#8acdde', comfort: 2 }, 4, w.villages[0])
    w.tracked = [w.people[3].id]
    advance(w, 64)
    const key = await save(w, 'Living globe')
    const saved = await load(key)
    const worker = new Worker('/worker.js', { type: 'module' })
    const future = await new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if (data.w) resolve(data.w)
      }
      worker.onerror = (e) => reject(new Error(e.message))
      worker.postMessage({ w: saved, days: 240 })
    })
    worker.terminate()
    advance(w, 240)
    return JSON.stringify(future) === JSON.stringify(w)
  })
  assert.equal(planetary, true)
  console.log('Planet, custom species, pinned identity and 240-day worker replay passed.')
  console.log(
    'IndexedDB save, reload, fork, overwrite, list, delete, missing-key and 480-day worker replay passed.'
  )
} finally {
  await browser.close()
}
