// Measures how broken a world's terrain is, and writes a map of it as a PPM picture.
// npx tsx terrain.mts <repo folder> <out prefix> <seed> [size] [island]
import { writeFileSync } from 'node:fs'
const [root, out, seed = 'Elysium', size = '384', kind = 'planet'] = process.argv.slice(2)
const m = await import('file:///' + root + '/src/model.ts'), s = await import('file:///' + root + '/src/sim.ts')
const t0 = performance.now()
const w = kind === 'island' ? s.createWorld({ ...m.defaults, seed, size: +size }) : s.createWorld({ ...m.planetDefaults, seed, size: +size })
const ms = Math.round(performance.now() - t0)
const n = w.config.size, rows = w.tiles.length / n, planet = w.config.planet
const at = (x: number, z: number) => (z < 0 || z >= rows ? undefined : planet ? w.tiles[z * n + ((x % n) + n) % n] : x < 0 || x >= n ? undefined : w.tiles[z * n + x])
const near = (t: any) => [at(t.x + 1, t.z), at(t.x - 1, t.z), at(t.x, t.z + 1), at(t.x, t.z - 1)].filter(Boolean) as any[]
const land = w.tiles.filter((t: any) => t.h > 0), dry = (t: any) => t && t.h > 0
const groups = (ok: (t: any) => boolean) => { const seen = new Set<any>(), sizes: number[] = []; for (const t of w.tiles) { if (!ok(t) || seen.has(t)) continue; const q = [t]; seen.add(t); for (const p of q) for (const o of near(p)) if (ok(o) && !seen.has(o)) { seen.add(o); q.push(o) } sizes.push(q.length) } return sizes }
const share = (k: number, of = land.length) => +((100 * k) / Math.max(1, of)).toFixed(2)
const coast = land.filter((t: any) => near(t).some((q) => q.h <= 0))
const spike = land.filter((t: any) => { const q = near(t); return q.length === 4 && (q.every((o) => o.h < t.h) || q.every((o) => o.h > t.h)) })
const nub = coast.filter((t: any) => near(t).filter(dry).length <= 1), notch = w.tiles.filter((t: any) => t.h <= 0 && near(t).filter(dry).length >= 3)
const river = w.tiles.filter((t: any) => t.river), thin = river.filter((t: any) => (dry(at(t.x + 1, t.z)) && dry(at(t.x - 1, t.z))) || (dry(at(t.x, t.z + 1)) && dry(at(t.x, t.z - 1))))
const wall = river.filter((t: any) => near(t).some((q) => q.h >= 3))
const run = (() => { let best = 0; for (const [dx, dz] of [[1, 0], [0, 1]]) for (const t of thin) { if (at(t.x - dx, t.z - dz)?.river && !dry(at(t.x - dx, t.z - dz))) continue; let k = 1; while (at(t.x + dx * k, t.z + dz * k)?.river && dry(at(t.x + dx * k + dz, t.z + dz * k + dx)) && dry(at(t.x + dx * k - dz, t.z + dz * k - dx))) k++; best = Math.max(best, k) } return best })()
let steps = 0, edges = 0, sheer = 0; for (const t of land) for (const q of [at(t.x + 1, t.z), at(t.x, t.z + 1)]) if (dry(q)) { edges++; const d = Math.abs(q!.h - t.h); if (d) steps++; if (d >= 4) sheer++ }
const biomeEdge = land.filter((t: any) => { const q = near(t).filter(dry); return q.length === 4 && q.filter((o) => o.biome !== t.biome).length >= 3 })
const cut = w.villages.filter((v: any) => w.tiles.some((t: any) => t.h <= 0 && Math.abs(t.z - v.z) <= 6 && Math.min(Math.abs(t.x - v.x), n - Math.abs(t.x - v.x)) <= 6)).length
const small = (a: number[]) => a.filter((x) => x < 8).length
console.log(JSON.stringify({ seed, ms, land: share(land.length, w.tiles.length), coastPct: share(coast.length), spikesPct: share(spike.length), nubs: nub.length, notches: notch.length, specks: small(groups(dry)), puddles: small(groups((t) => t.h <= 0)), riverTiles: river.length, thinPct: share(thin.length, river.length), walledPct: share(wall.length, river.length), straightest: run, stepPct: share(steps, edges), sheerPct: share(sheer, edges), biomeSpeckPct: share(biomeEdge.length), townsCutByWater: cut + '/' + w.villages.length, fertile: +(land.reduce((a: number, t: any) => a + t.fertility, 0) / land.length).toFixed(3), trees: share(land.filter((t: any) => t.trees).length), biomes: Object.fromEntries(Object.entries(land.reduce((o: any, t: any) => ((o[t.biome] = (o[t.biome] ?? 0) + 1), o), {})).map(([k, v]) => [k, share(v as number)])) }))
if (out) {
  const k = planet ? 4 : 12, W = n * k, H = rows * k, b = Buffer.alloc(W * H * 3); const base: any = { ice: [225, 240, 250], tundra: [150, 165, 130], desert: [226, 190, 110], steppe: [180, 180, 90], forest: [70, 140, 70], tropic: [50, 155, 80], grass: [120, 180, 75] }
  const town = new Set(w.villages.map((v: any) => Math.round(v.z) * n + Math.round(v.x)))
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { const x = (X / k) | 0, z = (Y / k) | 0, t = w.tiles[z * n + x]; let c: number[]
    if (town.has(z * n + x)) c = [230, 30, 40]; else if (t.river) c = [70, 200, 240]; else if (t.h <= 0) c = [20, 90 + t.h * 6, 170 + t.h * 8]
    else { const g = t.h === 1 ? [240, 220, 150] : t.h > 7 ? [150, 142, 135] : (base[t.biome] ?? base.grass); const up = at(x, z - 1), left = at(x - 1, z); const l = 0.78 + t.h * 0.035 + (Y % k === 0 && up && up.h !== t.h ? (up.h < t.h ? 0.16 : -0.22) : 0) + (X % k === 0 && left && left.h !== t.h ? (left.h < t.h ? 0.16 : -0.22) : 0); c = g.map((v) => Math.min(255, v * l * (t.trees ? 0.84 : 1))) }
    const o = (Y * W + X) * 3; b[o] = c[0]; b[o + 1] = c[1]; b[o + 2] = c[2] }
  writeFileSync(out + '.ppm', Buffer.concat([Buffer.from(`P6\n${W} ${H}\n255\n`), b]))
}
