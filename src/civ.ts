import { mistrust } from './disasters'
import { carriers, divers, mouths, nature, reserves, seabed, shelf, soil } from './biology'
import { linked } from './architect'
import { architecture, buildRate, harvestRate, housing, outputRate, priority } from './eras'
import { tradeFactor } from './politics'
import { dealRate, keeps, millRate } from './society'
import { traffic } from './territory'
import { YEAR, clamp, dist, hash, log, random, tile, worldDistance, wrap } from './model'
import type { Building, Person, Point, Tile, Village, World } from './model'
import { localTemperature } from './sim'

type Kind = Building['kind']
// Wood and stone are paid once, at the start of an ordinary build.
export const costs: Record<Kind, [number, number]> = {
  House: [8, 0],
  Farm: [5, 0],
  Well: [6, 5],
  Windmill: [20, 10],
  Temple: [18, 14],
  Market: [14, 4],
  Workshop: [13, 7],
  Tower: [14, 20],
}
const neighbors = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
]

// Distances in the immediate neighborhood of a town are measured on its tile
// grid. Longitude wraps across the map cut just as it does in the globe view.
export function deltaX(w: World, from: number, to: number) {
  const d = to - from,
    n = w.config.size
  return w.config.planet && Math.abs(d) > n / 2 ? d - Math.sign(d) * n : d
}

export function gridDistance(w: World, a: Point, b: Point) {
  return Math.hypot(deltaX(w, a.x, b.x), b.z - a.z)
}

const key = (w: World, p: Point) => p.z * 1000 + (w.config.planet ? wrap(p.x, w.config.size) : p.x)

export function nearestVillage(w: World, p: Point): Village {
  return w.villages.reduce((a, b) => (worldDistance(w, a, p) < worldDistance(w, b, p) ? a : b))
}

// Founding a distant outpost and previewing it share this non-mutating lookup.
// Even a short ocean crossing may separate two islands. Check that local land
// connects to the settlement via a bounded overland route, allowing river fords.
function connected(w: World, point: Point, v: Village) {
  const swim = divers(
    w,
    w.people.filter((p) => p.village === v.id)
  )
  if (worldDistance(w, point, v) > 24 || gridDistance(w, point, v) > 24) return false
  const origin = tile(w, point)
  if (!origin) return false
  const queue = [origin],
    seen = new Set(queue)
  for (const t of queue) {
    if (t.x === v.x && t.z === v.z) return true
    for (const [dx, dz] of neighbors) {
      const u = tile(w, { x: t.x + dx, z: t.z + dz })
      if (u && !seen.has(u) && (u.h >= 1 || u.river || swim) && gridDistance(w, u, v) <= 26) {
        seen.add(u)
        queue.push(u)
      }
    }
  }
  return false
}

export function settlement(w: World, p: Point): Village {
  const v = nearestVillage(w, p)
  if (!w.config.planet || connected(w, p, v)) return v
  // A second village on this landmass may be closer by foot than the one across the inlet.
  const alternate = w.villages
    .filter((u) => u !== v && connected(w, p, u))
    .sort((a, b) => worldDistance(w, p, a) - worldDistance(w, p, b))[0]
  return alternate ?? charter(w, p)
}

/** A new, still unregistered town with a name of its own. */
export function charter(w: World, p: Point): Village {
  const start = [
    'Ash',
    'Green',
    'Nor',
    'Willow',
    'Sol',
    'West',
    'Kestrel',
    'Grey',
    'Juniper',
    'Lake',
    'Silver',
    'Raven',
  ]
  const end = [
    'haven',
    'reach',
    'point',
    'field',
    'mere',
    'dale',
    'wood',
    'watch',
    'ford',
    'bank',
    'ridge',
    'stone',
  ]
  const h = hash(w.config.seed + '@' + p.x + ',' + p.z)
  const base = start[h % start.length] + end[Math.floor(h / start.length) % end.length]
  let name = base
  for (let i = 2; w.villages.some((c) => c.name === name); i++) name = base + ' ' + i
  return {
    id: w.nextId,
    name,
    x: p.x,
    z: p.z,
    food: 0,
    wood: 0,
    stone: 0,
    tech: [],
    government: 'Kin group',
    stability: 75,
    wealth: 0,
    price: 1,
    religion: 'None',
    roads: [],
  }
}

export function establish(w: World, v: Village) {
  if (v.id !== w.nextId) return
  w.nextId++
  w.villages.push(v)
  log(w, 'society', v.name + ' was founded with separate stores and local rule.', v)
}

function clear(w: World, t: Tile) {
  if (!t.trees) return
  t.trees = 0
  ++w.terrainVersion
}

// Join the nearest path by walking from the door. No paths across cliffs, roofs or rivers.
function connect(w: World, v: Village, b: Building) {
  if (seabed(tile(w, b))) return
  const occupied = new Set<number>()
  for (const building of w.buildings) {
    for (let dx = -1; dx <= 1; ++dx)
      for (let dz = -1; dz <= 1; ++dz) {
        occupied.add(key(w, { x: building.x + dx, z: building.z + dz }))
      }
  }
  const roads = new Set(v.roads.map((p) => key(w, p)))
  const door = neighbors
    .map(([dx, dz]) => tile(w, { x: b.x + dx * 2, z: b.z + dz * 2 }))
    .find((t) => t && t.h > 0 && !occupied.has(key(w, t)))
  if (!door || roads.has(key(w, door))) return
  const parent = new Map<Tile, Tile | undefined>([[door, undefined]])
  const queue = [door]
  let end: Tile | undefined = door
  if (roads.size)
    for (const t of queue) {
      if (roads.has(key(w, t))) {
        end = parent.get(t)
        break
      }
      for (const [dx, dz] of neighbors) {
        const next = tile(w, { x: t.x + dx, z: t.z + dz })
        if (
          !next ||
          next.h <= 0 ||
          Math.abs(t.h - next.h) > 1 ||
          parent.has(next) ||
          occupied.has(key(w, next))
        )
          continue
        parent.set(next, t)
        queue.push(next)
      }
      if (queue.length > 350) break
    }
  while (end) {
    clear(w, end)
    v.roads.push({ x: end.x, z: end.z })
    end = parent.get(end)
  }
}

/** Search flat lots, compact first. Farms value water and fertility, houses prefer road access. */
function chooseLot(
  w: World,
  v: Village,
  kind: Kind,
  near: Point,
  radius: number,
  complete: boolean,
  initial = false
) {
  const blocked = new Set<number>()
  for (const b of w.buildings) {
    for (let dx = -2; dx <= 2; ++dx)
      for (let dz = -2; dz <= 2; ++dz) {
        blocked.add(key(w, { x: b.x + dx, z: b.z + dz }))
      }
  }
  const roads = new Set(w.villages.flatMap((c) => c.roads.map((p) => key(w, p))))
  const swim =
    !initial &&
    divers(
      w,
      w.people.filter((p) => p.village === v.id)
    )
  const x = Math.round(near.x),
    z = Math.round(near.z)
  let choice: Tile | undefined,
    best = Infinity
  // People do not hurry back to ground that betrayed them, while they remember it.
  const wary = mistrust(w, v)
  for (let dx = -radius; dx <= radius; ++dx)
    for (let dz = -radius; dz <= radius; ++dz) {
      const t = tile(w, { x: x + dx, z: z + dz })
      const d = Math.hypot(dx, dz)
      const wet = swim && shelf(t)
      if (
        !t ||
        (t.h <= 0 && !wet) ||
        d > radius ||
        (d > best + 4 && !keeps(v, 'apart')) ||
        blocked.has(key(w, t))
      )
        continue
      // Reserve neighboring settlements' land. Established masons can terrace mild slopes.
      if ((initial || !complete) && w.villages.length > 1) {
        const range = deltaX(w, v.x, t.x) ** 2 + (t.z - v.z) ** 2
        if (w.villages.some((c) => c !== v && deltaX(w, c.x, t.x) ** 2 + (t.z - c.z) ** 2 < range))
          continue
      }
      let flat = true,
        trees = 0,
        grading = 0
      const tolerance = (initial && v.tech.includes('Masonry')) || w.config.planet ? 1 : 0
      for (let i = -1; i <= 1; ++i)
        for (let j = -1; j <= 1; ++j) {
          const neighbor = tile(w, { x: t.x + i, z: t.z + j })
          if (
            !neighbor ||
            (wet ? !seabed(neighbor) : neighbor.h < 1) ||
            Math.abs(neighbor.h - t.h) > tolerance ||
            roads.has(key(w, neighbor))
          )
            flat = false
          else {
            trees += neighbor.trees
            grading += Math.abs(neighbor.h - t.h)
          }
        }
      if (!flat) continue
      let score = d + grading * 0.35
      if (wary) score += 7 * wary(t)
      if (!complete) {
        score += trees * 0.55 + random(w) * 1.5
        if (kind === 'Farm') score -= 2 * (t.moisture + soil(t))
        else if (kind === 'House' && keeps(v, 'apart')) {
          // Leave a clearing around every home, at the price of a longer walk.
          let gap = 9
          for (const b of w.buildings) if (b.village === v.id) gap = Math.min(gap, gridDistance(w, b, t))
          score -= 2 * gap
        } else if (neighbors.some(([i, j]) => roads.has(key(w, { x: t.x + i * 2, z: t.z + j * 2 }))))
          score -= 1.8
      }
      if (score < best) {
        best = score
        choice = t
      }
    }
  return choice
}

function place(
  w: World,
  v: Village,
  kind: Kind,
  near: Point,
  radius: number,
  complete: boolean,
  initial = false
) {
  const choice = chooseLot(w, v, kind, near, radius, complete, initial)
  if (!choice) return
  return buildLot(w, v, kind, choice, complete, initial)
}

function buildLot(w: World, v: Village, kind: Kind, choice: Tile, complete: boolean, initial = false) {
  const b: Building = {
    id: w.nextId++,
    x: choice.x,
    z: choice.z,
    kind,
    village: v.id,
    progress: complete ? 1 : 0,
  }
  if (architecture(v)) b.era = architecture(v)
  w.buildings.push(b)
  level(w, b)
  if (!initial) connect(w, v, b)
  ++w.structuresVersion
  return b
}

/** Flatten and clear the ground under a building. */
export function level(w: World, b: Building) {
  const { h } = tile(w, b)!
  for (let dx = -1; dx <= 1; ++dx)
    for (let dz = -1; dz <= 1; ++dz) {
      const q = tile(w, { x: b.x + dx, z: b.z + dz })!
      if (q.h !== h) {
        q.h = h
        ++w.terrainVersion
      }
      clear(w, q)
    }
}

/** Resolve the actual lot before assigning its town. No cloning of planetary terrain is needed. */
export function architectSite(w: World, kind: Kind, point: Point) {
  const v = nearestVillage(w, point)
  const lot = chooseLot(w, v, kind, point, dist(v, point) === 0 ? 12 : 4, true)
  if (!lot) return
  return { lot, owner: w.config.planet ? settlement(w, lot) : v }
}

export function construct(w: World, kind: Kind, point: Point): Building | undefined {
  const site = architectSite(w, kind, point)
  if (!site) return
  establish(w, site.owner)
  return buildLot(w, site.owner, kind, site.lot, true)
}

function steward(w: World, people: Person[], faith: number) {
  let best = -Infinity,
    chosen: Person | undefined
  for (const p of people) {
    if (p.age < 16 * YEAR || p.frozen) continue
    const score =
      random(w) * 35 +
      Math.min(45, p.age / YEAR) +
      0.25 * p.health -
      Math.abs(p.faith - faith) * 0.25 +
      (p.prophet && faith > 20 ? 30 : 0)
    if (score > best) {
      chosen = p
      best = score
    }
  }
  return chosen
}

/** A village start seeds an existing economy. A wild start gets only travel provisions. */
export function found(w: World) {
  for (const v of w.villages) furnish(w, v)
}
export function furnish(w: World, v: Village, village = w.config.start !== 'wild') {
  const people = w.people.filter((p) => p.village === v.id),
    n = people.length
  if (!n) return
  v.food = 5 * n
  if (!village) {
    v.government = 'Kin group'
    return
  }
  v.food = 15 * n
  v.wood = n
  v.stone = 0.4 * n
  v.wealth = n * 2
  v.leader = steward(w, people, 0)?.id
  v.tech = ['Agriculture']
  if (n >= 12) v.tech.push('Husbandry')
  if (n >= 24) v.tech.push('Milling')
  if (n >= 80) v.tech.push('Masonry')
  if (n >= 20) v.religion = 'Keepers of ' + v.name
  const build = (kind: Kind, dx: number, dz: number) =>
    place(w, v, kind, { x: v.x + dx, z: v.z + dz }, 4, true, true)
  // A small town square surrounded by varied craft and residential plots.
  build('Well', 0, 0)
  if (n >= 24) build('Windmill', -5, 4)
  if (n >= 20) build('Temple', 1, -5)
  if (n >= 14) build('Market', 4, -1)
  if (n >= 28) build('Workshop', -3, -4)
  const fields = [
    [-5, 0],
    [-8, 4],
    [-5, 8],
    [-8, -1],
    [-1, 8],
    [4, 8],
  ]
  const homes = [
    [-1, 4],
    [3, 4],
    [7, 5],
    [7, 1],
    [5, -5],
    [-7, -5],
    [-3, -8],
    [1, -9],
    [8, -3],
    [8, 9],
  ]
  const housing = Math.ceil(n / (v.tech.includes('Masonry') ? 8 : 5)),
    farms = Math.ceil(n / 8)
  for (const [x, z] of fields.slice(0, farms)) build('Farm', x, z)
  for (const [x, z] of homes.slice(0, housing)) build('House', x, z)
  for (let i = 0; i < Math.max(housing - homes.length, farms - fields.length); ++i) {
    if (i < housing - homes.length && !place(w, v, 'House', v, 16, true, true)) break
    if (i < farms - fields.length && !place(w, v, 'Farm', v, 16, true, true)) break
  }
  for (const b of w.buildings) if (b.village === v.id) connect(w, v, b)
  log(w, 'society', v.name + ' is home to ' + n + ' people.', v)
}

// Opportunities are independent, with knowledge, climate and scarcity opening different paths.
function research(
  w: World,
  v: Village,
  n: number,
  eaters: number,
  sick: number,
  farms: number,
  workshop: boolean
) {
  const knows = (tech: string) => v.tech.includes(tech)
  const scarcity = clamp(1 - reserves(v.food, eaters) / 10)
  const dryness = clamp(0.6 - (tile(w, v)?.moisture ?? 0))
  const ideas: [string, number, string][] = [
    ['Agriculture', 0.16 + scarcity * 0.4, 'to supplement gathering'],
    ['Husbandry', farms ? 0.065 : 0, 'to graze the fields'],
    ['Herbalism', w.disease ? 0.015 + sick * 0.6 : 0, 'to care for the sick'],
    ['Irrigation', farms ? 0.01 + dryness * 0.22 : 0, 'to buffer dry spells'],
    ['Milling', farms >= 2 ? 0.06 : 0, 'to process grain'],
    ['Masonry', n > 10 ? 0.025 + scarcity * 0.04 : 0, 'to house more families'],
    ['Metallurgy', workshop && knows('Masonry') ? 0.035 : 0, 'to improve tools'],
  ]
  const learning =
    clamp(0.65 + Math.sqrt(n) * 0.08 + (workshop ? 0.25 : 0), 0.4, 2.5) * (0.5 + v.stability / 150)
  for (const [tech, chance, reason] of ideas)
    if (!knows(tech) && chance && random(w) < learning * chance * priority(v, tech)) {
      v.tech.push(tech)
      log(w, 'discovery', v.name + ' discovered ' + tech + ' ' + reason + '.', v)
    }
}

function govern(w: World, v: Village, people: Person[], temple: boolean, faith: number) {
  const prophet = people.find((p) => p.prophet)
  if (v.religion === 'None' && (prophet || (people.length >= 6 && faith > 14 && random(w) < 0.2))) {
    v.religion = prophet ? 'Path of ' + prophet.name : 'Keepers of ' + v.name
    log(w, 'society', v.name + ' formed a faith called ' + v.religion + '.', v)
  } else if (faith < -18 && v.religion !== 'None' && v.religion !== 'Free thinkers') {
    v.religion = 'Free thinkers'
    log(w, 'society', v.name + ' renounced its rites after losing faith.', v)
  }
  if (temple && v.religion !== 'None' && v.religion !== 'Free thinkers') {
    for (const p of people) if (p.faith > 0) p.faith = clamp(p.faith + 0.3, -100, 100)
  }
  if (w.config.planet || people.length < 4) return
  const leader = people.find((p) => p.id === v.leader)
  const revolt = v.stability < 32 && !!leader && random(w) < 0.28
  if (!leader || revolt || (v.government === 'Council' && w.day % (YEAR * 4) === 0)) {
    const elected = steward(w, revolt ? people.filter((p) => p !== leader) : people, faith)
    if (!elected) return
    v.leader = elected.id
    v.government = temple && faith > 50 ? 'Temple rule' : revolt ? 'Chiefdom' : 'Council'
    if (revolt) v.stability += 18
    if (leader !== elected)
      log(
        w,
        'society',
        v.name + (revolt ? ' revolted and chose ' : ' chose ') + elected.name + ' to lead.',
        elected,
        elected.id
      )
  }
}

function develop(
  w: World,
  v: Village,
  n: number,
  eaters: number,
  workers: number,
  buildings: Building[],
  count: Record<Kind, number>
) {
  const project = buildings.find((b) => b.progress < 1 && !b.ruin)
  if (project && workers) {
    const [wood, stone] = costs[project.kind]
    project.progress = Math.min(
      1,
      project.progress +
        (Math.sqrt(workers) * 0.66 * (v.tech.includes('Metallurgy') ? 1.5 : 1) * buildRate(v)) /
          (wood + stone)
    )
    ++w.structuresVersion
    if (project.progress === 1)
      log(w, 'build', v.name + ' built a ' + project.kind.toLowerCase() + '.', project)
    return
  }
  if (w.day % 4 || !workers) return
  const needs: Kind[] = []
  const capacity = housing(v, buildings)
  // Nobody clears new fields while the stores are full, unless people remember
  // going hungry. A field nobody can work feeds no one.
  const hungry = w.config.planet && (v.society?.lean ?? 30) < 6
  const targetFarms = hungry
    ? Math.min(Math.ceil(eaters / 4.5), Math.max(1, Math.floor(workers / 2)))
    : w.config.planet && reserves(v.food, eaters) > 24
      ? 0
      : Math.ceil(eaters / (v.food < 4 * eaters ? 6 : 8))
  if (!count.House) needs.push('House')
  if (count.Farm < targetFarms && v.tech.includes('Agriculture')) needs.push('Farm')
  if (capacity < n) needs.push('House')
  if (!count.Well && (n >= 4 || w.rain < 0.7)) needs.push('Well')
  if (!count.Windmill && count.Farm >= 2 && v.tech.includes('Milling')) needs.push('Windmill')
  if (!count.Temple && v.religion !== 'None' && v.religion !== 'Free thinkers') needs.push('Temple')
  if (!count.Market && n >= 10) needs.push('Market')
  if (!count.Workshop && n >= 15) needs.push('Workshop')
  if (!count.Tower && n >= 40 && v.stability < 55) needs.push('Tower')
  const need = needs.find((k) => v.wood >= costs[k][0] && v.stone >= costs[k][1])
  if (!need || (buildings.length >= 18 && w.day % 20)) return
  // Rebuilding a collapsed structure saves half the materials.
  const ruin = buildings.find((b) => b.ruin && b.kind === need)
  if (ruin) {
    delete ruin.ruin
    delete ruin.wear
    v.wood -= costs[need][0] / 2
    v.stone -= costs[need][1] / 2
    ++w.structuresVersion
    return
  }
  // Once the land nearby is taken, people walk farther to build.
  if (place(w, v, need, v, 16, false) || (w.config.planet && place(w, v, need, v, 28, false))) {
    v.wood -= costs[need][0]
    v.stone -= costs[need][1]
  }
}

function economy(w: World, v: Village, people: Person[]) {
  const n = people.length
  const eaters = mouths(w, people)
  let workers = 0,
    sick = 0,
    faith = 0,
    hungry = 0,
    farmers = 0,
    builders = 0,
    artisans = 0
  for (const p of people) {
    if (p.action !== 'Migrating' && p.age >= 14 * YEAR && p.health > 25) {
      ++workers
      // Skill scales the specialist contribution while leaving the worker count unchanged.
      if (p.action === 'Farming') farmers += 1 + 0.5 * (p.life?.skills.Farmer ?? 0)
      if (p.action === 'Building') builders += 1 + 0.5 * (p.life?.skills.Builder ?? 0)
      if (p.action === 'Crafting') artisans += 1 + 0.5 * (p.life?.skills.Artisan ?? 0)
    }
    if (p.health < 75) ++sick
    if (p.hunger > 50) ++hungry
    faith += p.faith
  }
  const buildings = w.buildings.filter((b) => b.village === v.id)
  const count: Record<Kind, number> = {
    House: 0,
    Farm: 0,
    Well: 0,
    Market: 0,
    Temple: 0,
    Windmill: 0,
    Workshop: 0,
    Tower: 0,
  }
  let crops = 0
  for (const b of buildings) if (b.progress === 1) ++count[b.kind]
  const water = (count.Well ? 0.08 : 0) + (v.tech.includes('Irrigation') ? 0.13 : 0)
  for (const b of buildings)
    if (b.progress === 1 && b.kind === 'Farm') {
      const t = tile(w, b)!
      const temperature = localTemperature(w, t.h, t.z, t.x)
      const heat = clamp(Math.min((temperature + 3) / 15, (42 - temperature) / 16))
      const wet = clamp((t.moisture + water) * 1.8)
      if (v.flow) {
        v.flow.farms++
        v.flow.waterFactor += wet
      }
      crops += heat * wet * (0.45 + 0.65 * soil(t)) * (8 + (v.tech.includes('Husbandry') ? 1.5 : 0))
    }
  const labor = clamp(workers / Math.max(1, 2 * count.Farm))
  const harvest =
    crops *
    labor *
    harvestRate(v) *
    millRate(v) *
    (count.Windmill ? 1.2 : 1) *
    (1 + 0.08 * clamp(farmers / Math.max(count.Farm, 1)))
  if (nature(w).abundance) {
    const gift = Math.max(0, 30 * eaters - v.food)
    v.food += gift
    if (v.flow) v.flow.gathered += gift
  }
  // Barns are built for appetites, not for heads.
  const stored =
    (w.config.planet ? Math.max(eaters, n) : n) *
    (24 + (count.Market ? 12 : 0)) *
    (keeps(v, 'granary') ? 2 : 1)
  v.food += harvest
  const spoiled = v.food * 0.006 + Math.max(0, v.food - stored) * 0.08
  v.food -= spoiled
  if (v.flow) {
    v.flow.harvest = harvest
    v.flow.spoiled = spoiled
  }
  if (v.stone < n * 3 + 15) v.stone += Math.sqrt(workers) * (0.06 + w.config.mountains * 0.1)
  // Price tracks the stock-to-use ratio. Wealth is a shared local purse, also spent in trade.
  v.price += 0.16 * (clamp((12 * eaters) / (v.food + eaters || 1), 0.3, 10) - v.price)
  if (count.Market)
    v.wealth +=
      Math.min(workers, 8 * count.Market) *
      (0.04 + 0.025 * count.Workshop + 0.015 * clamp(artisans / 2)) *
      outputRate(v) *
      clamp(reserves(v.food, eaters) / 12)
  if (v.society && w.config.planet) {
    const days = Math.min(60, reserves(v.food, eaters))
    const past = v.society.lean ?? days
    v.society.lean = days < past ? days : past + (days - past) / (1.5 * YEAR)
  }
  const homes = housing(v, buildings)
  const content =
    68 +
    20 * clamp(homes / n) -
    (52 * hungry) / n -
    (28 * sick) / n -
    25 * clamp((v.price - 1) / 5) +
    (count.Tower ? 4 : 0) +
    (v.government === 'Temple rule' ? (faith / n) * 0.12 : 0)
  v.stability = clamp(v.stability + 0.05 * (content - v.stability), 0, 100)
  if (w.day % 10 === 0 && workers) {
    research(w, v, n, eaters, sick / n, count.Farm, !!count.Workshop)
    govern(w, v, people, !!count.Temple, faith / n)
  }
  develop(w, v, n, eaters, workers + builders, buildings, count)
}

// Exchange between hungry and well-stocked neighbors. Difficult terrain raises transport costs.
function trade(w: World, groups: Map<Village, Person[]>) {
  for (const [buyer, people] of groups) {
    const need = mouths(w, people)
    if (buyer.market?.embargo || buyer.food > 7 * need || buyer.wealth < 1) continue
    const roads = linked(w, buyer)
    for (const [seller, workers] of groups) {
      const keep = mouths(w, workers)
      if (
        seller === buyer ||
        seller.market?.embargo ||
        seller.food < 18 * keep ||
        !w.buildings.some((b) => b.kind === 'Market' && b.progress === 1 && b.village === seller.id)
      )
        continue
      const steps = Math.ceil(worldDistance(w, buyer, seller))
      const ease = carriers(w, workers)
      let cost = 1
      for (let i = 1; i < steps; ++i) {
        const f = i / steps
        const t = tile(w, {
          x: buyer.x + deltaX(w, buyer.x, seller.x) * f,
          z: buyer.z + (seller.z - buyer.z) * f,
        })!
        cost +=
          0.01 + Math.max(0, t.h - 3) * 0.025 * (1 - ease.air) + (t.h < 1 ? 0.15 * (1 - ease.sea) : 0)
      }
      // A finished road or bridge between two towns spares most of the climb and the crossing.
      const haul =
        (cost - 1) *
        (roads(seller) ? 0.55 : 1) *
        (buyer.market?.caravans || seller.market?.caravans ? 0.5 : 1) *
        dealRate(seller)
      const unit = (1 + haul) * seller.price * tradeFactor(buyer, seller)
      if (unit >= buyer.price) continue
      const amount = Math.floor(Math.min(seller.food - 14 * keep, buyer.wealth / unit, 5 * need))
      if (amount <= 0) continue
      seller.food -= amount
      buyer.food += amount
      if (seller.flow) seller.flow.trade -= amount
      if (buyer.flow) buyer.flow.trade += amount
      traffic(w, seller, buyer, amount)
      seller.wealth += unit * amount
      buyer.wealth -= unit * amount
      log(w, 'society', seller.name + ' sold ' + amount + ' rations to ' + buyer.name + '.', buyer)
      break
    }
  }
}

export function civDay(w: World) {
  const groups = new Map<Village, Person[]>()
  for (const v of w.villages) {
    if (v.frozen) continue
    const people = w.people.filter((p) => p.village === v.id && !p.frozen)
    if (!people.length) continue
    groups.set(v, people)
    economy(w, v, people)
  }
  if (groups.size > 1 && w.day % 10 === 0) trade(w, groups)
}
