// Lay several tour shots on one sheet: node sheet.mjs out.jpg a.jpg b.jpg ...
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const [out, ...files] = process.argv.slice(2)
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const p = await b.newPage({ viewport: { width: 1610, height: Math.ceil(files.length / 2) * 470 } })
await p.setContent('<body style="margin:0;background:#111;display:grid;grid-template-columns:1fr 1fr;gap:6px;font:12px sans-serif;color:#fff">' + files.map((f) => `<div style="position:relative"><img style="width:100%;display:block" src="data:image/jpeg;base64,${readFileSync(f).toString('base64')}"><b style="position:absolute;left:6px;top:4px;text-shadow:0 0 4px #000">${f.split('/').pop()}</b></div>`).join(''))
await p.waitForTimeout(300)
await p.screenshot({ path: out, type: 'jpeg', quality: 90 })
await b.close()
