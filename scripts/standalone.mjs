import { build } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

// Build the same entry points as the hosted edition. The bundled simulation worker
// launches from a Blob so that no resource request crosses a file:// origin.
const out = await build({
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  plugins: [
    {
      name: 'offline-worker',
      enforce: 'pre',
      transform(source, id) {
        if (!id.endsWith('/src/main.ts')) return
        const init = "new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })"
        assert(source.includes(init), 'Check the worker entry in src/main.ts')
        return (
          "import SkipWorker from './worker.ts?worker&inline'\n" +
          source.replace(init, 'new SkipWorker()')
        )
      },
    },
  ],
  build: {
    write: false,
    assetsInlineLimit: Number.MAX_SAFE_INTEGER,
    rollupOptions: { input: 'src/main.ts', output: { inlineDynamicImports: true } },
  },
})
const files = [out].flat().flatMap((entry) => entry.output)
assert.equal(files.length, 2)
const js = files.find((f) => f.type === 'chunk').code
const css = files.find((f) => f.fileName.endsWith('.css')).source
const eye = 'data:image/svg+xml;base64,' + (await readFile('public/eye.svg')).toString('base64')
const notices = await readFile('public/THIRD_PARTY.txt', 'utf8')
const head = '<script type="module" src="/src/main.ts"></script>'
const shell = await readFile('index.html', 'utf8')
assert(shell.includes(head))
const page = shell
  .replace(head, () => '<script type="module">' + js.replace(/<\/script/gi, '<\\/script') + '</script>')
  .replaceAll('/eye.svg', eye)
  .replace('</head>', () => '<style>' + css + '</style></head>')
  .replace(
    '</body>',
    () => '<pre hidden>' + notices.replaceAll('&', '&amp;').replaceAll('<', '&lt;') + '</pre></body>'
  )
await mkdir('release', { recursive: true })
await writeFile('release/OMINUBIS.html', page)
console.log('Standalone build', Buffer.byteLength(page), 'bytes')
