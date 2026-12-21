import {
  YEAR,
  clamp,
  random,
  tile,
  wrap,
  worldDistance,
  log,
  type World,
  type Person,
  type Genes,
  type Village,
  type Point,
  type Building,
} from './model'
import { localTemperature } from './sim'
import {
  basking,
  diet,
  mouths,
  movement,
  parched,
  reachable,
  reserves,
  shelf,
  type Movement,
} from './biology'
import { housing as beds } from './eras'
import { drawn, obey, will } from './presence'
import { keeps, toolRate, water, workday } from './society'
import { airAt } from './decree'
import { adaptations } from './species'
import {
  affinity,
  beginLife,
  bondFamily,
  chooseRole,
  practice,
  receiveNews,
  remember,
  socialCircle,
} from './life'
import { deltaX, establish, gridDistance, settlement } from './civ'

export const POPULATION_LIMIT = 2000
const adulthood = 18 * YEAR
const workAge = 14 * YEAR
const names = {
  F: 'Asha Mira Edda Yuna Liora Suri Sana Elva Dahlia Tali Aria Nara Dara Zia Esme Nia Ora Lina Aiya Alba Kala Amara Vela Ayla Lila Kaia Una June Yara Ines Seren Aster Freya Zora Cora Anya Naia Rhea Fia Uma',
  M: 'Ari Ilan Ash Luan Ryo Finn Theo Enzo Milo Kian Asa Jules Elias Leif Rio Otto Tariq Sage Jiro Koa Niko Rye Evan Soren Eren Dax Akio Hugo Remy Silas Nils Samir Kai Emil Enki Tobin Oren Ravi Ezra Rune',
}
const families =
  'Wren Dale Reed Moss Stone Park Noor Vale Kei Ward Rowan Aster Sun Han Fox Arden Sol Hall Frost Ember Lark Finch Jun Briar Moon Stern Hale Rai Ash Brook Sato Wilde Elm Mossen Ray Lake Fenn Holt Linn Fern'.split(
    ' '
  )
const given = { F: names.F.split(' '), M: names.M.split(' ') }
const traits = ['Devout', 'Skeptical', 'Curious', 'Bold', 'Gentle', 'Industrious']
const pick = <T>(w: World, a: T[]) => a[Math.floor(random(w) * a.length)]
const position = (p: Point) => ({ x: p.x, z: p.z })
const family = (p: Person) => p.name.split(' ').at(-1)!
/** A quantitative trait model. Alleles are approximated by a midpoint and bounded variation. */
function genetics(w: World, mother?: Genes, father?: Genes): Genes {
  const value = (key: keyof Genes) => {
    const mean = mother && father ? (mother[key] + father[key]) / 2 : key === 'lifespan' ? 79 : 1
    return mean * (1 + (random(w) - 0.5) * (mother ? 0.12 : key === 'lifespan' ? 0.28 : 0.4))
  }
  return {
    lifespan: Math.round(value('lifespan')),
    strength: value('strength'),
    fertility: value('fertility'),
    resistance: value('resistance'),
    metabolism: value('metabolism'),
  }
}

export function make(
  w: World,
  v: Village,
  at: Point,
  sex: Person['sex'],
  age: number,
  mother?: Person
): Person {
  const trait = pick(w, traits)
  const bias = trait === 'Devout' ? 35 : trait === 'Skeptical' ? -45 : 0
  const faith = clamp(
    Math.round(18 + bias + 60 * (random(w) - 0.5) + (mother?.faith ?? 0) * 0.2),
    -100,
    100
  )
  const name = pick(w, given[sex]) + ' ' + (mother ? family(mother) : pick(w, families))
  const child = age < workAge
  const co = mother?.coParent
  const p: Person = {
    id: w.nextId++,
    name,
    age,
    sex,
    trait,
    faith,
    village: v.id,
    ...position(at),
    health: 100,
    hunger: random(w) * 15,
    energy: 55 + 45 * random(w),
    job: child ? 'Child' : 'Forager',
    action: child ? 'Playing' : 'Exploring',
    thought: child
      ? 'Where is my family?'
      : faith > 35
        ? 'Who placed me beneath this sky?'
        : 'I need to find food and shelter.',
    parents: mother && co ? [mother.id, co.id] : [],
    memories: [],
    genes: genetics(w, mother?.genes, co?.genes),
  }
  if (mother?.species) p.species = mother.species
  if (w.config.planet) p.life = beginLife(w, p)
  remember(
    w,
    p,
    mother ? 'Born to ' + mother.name + ' in ' + v.name + '.' : 'Began life in ' + v.name + '.'
  )
  w.people.push(p)
  return p
}

function nearby(w: World, center: Point, radius: number, move?: Movement): Point {
  for (let i = 0; i < 6; i++) {
    const at = {
      x: center.x + (random(w) - 0.5) * radius * 2,
      z: center.z + (random(w) - 0.5) * radius * 2,
    }
    if (w.config.planet) at.x = wrap(at.x, w.config.size)
    const t = tile(w, at)
    if (t && (t.h > 0 || (move?.swim && reachable(move, t)))) return at
  }
  return position(center)
}

/** Redirect a water target to its nearest shore. The preview uses this exact landing. */
export function landing(w: World, point: Point, swim = false): Point | undefined {
  if ((tile(w, point)?.h ?? 0) > 0 || (swim && shelf(tile(w, point))))
    return w.config.planet ? { x: wrap(point.x, w.config.size), z: point.z } : point
  let best = Infinity,
    center: Point | undefined
  for (const t of w.tiles) {
    if (t.h <= 0 || Math.abs(t.z - point.z) >= best) continue
    const d = worldDistance(w, t, point)
    if (d < best) {
      center = position(t)
      best = d
    }
  }
  return center
}

/** Round-robin genesis, then local membership or an independent camp on distant land. */
export function spawn(w: World, count: number, point?: Point, species = 0, owner?: Village) {
  const total = Math.min(Math.floor(count), POPULATION_LIMIT - w.people.length)
  if (total <= 0) return
  const center = point && landing(w, point, movement(w, { species }).swim)
  if (point && !center) return
  const villages = owner ? [owner] : center ? [settlement(w, center)] : w.villages
  if (center && !owner) establish(w, villages[0])
  const obstacles = footprints(w)
  const initial = !point && w.day === 0 && !w.people.length
  const balance = villages.map((v) =>
    w.people.reduce(
      (n, p) => n + (p.village === v.id && (p.species ?? 0) === species ? (p.sex === 'F' ? 1 : -1) : 0),
      0
    )
  )
  for (let i = 0; i < total; i++) {
    const j = i % villages.length,
      v = villages[j]
    const sex = balance[j] > 0 ? 'M' : 'F'
    balance[j] += sex === 'F' ? 1 : -1
    const spread = center
      ? Math.min(3, Math.sqrt(i) * 0.55)
      : Math.min(7, 1.6 + Math.sqrt(i / villages.length))
    const at = spread ? nearby(w, center ?? v, spread, movement(w, { species })) : (center ?? v)
    const years =
      initial && w.config.start === 'village' && i >= villages.length * 2
        ? 6 + random(w) * 51
        : 18 + random(w) * 8
    const p = make(w, v, at, sex, Math.floor(YEAR * years))
    if (species) p.species = species
    displace(w, p, obstacles, false)
    if (p.age >= workAge && initial && w.config.start === 'village')
      p.job = pick(w, ['Forager', 'Builder', 'Farmer', 'Woodcutter'])
    if (p.life && p.age >= workAge)
      p.life.skills[p.job] = clamp((p.age - workAge) / (50 * YEAR), 0, 0.65)
  }
}

// Building envelopes are disjoint 3x3 cell squares by the lot placement contract.
// Farms remain traversable, so only solid buildings need indexing.
function footprints(w: World) {
  const index = new Map<number, Building>()
  for (const b of w.buildings) {
    if (b.kind === 'Farm') continue
    for (let dz = -1; dz <= 1; ++dz)
      for (let dx = -1; dx <= 1; ++dx) {
        index.set(
          (b.z + dz) * w.config.size + (w.config.planet ? wrap(b.x + dx, w.config.size) : b.x + dx),
          b
        )
      }
  }
  return index
}

function displace(w: World, p: Person, obstacles: Map<number, Building>, walking: boolean) {
  const x = Math.round(p.x)
  const b = obstacles.get(
    Math.round(p.z) * w.config.size + (w.config.planet ? wrap(x, w.config.size) : x)
  )
  if (!b) return
  const dx = deltaX(w, b.x, p.x),
    dz = p.z - b.z
  const radius = b.kind === 'Temple' ? 1.26 : b.kind === 'Well' ? 0.61 : 1.06
  if (dx * dx + dz * dz >= radius * radius) return
  // Slide around the wall, with a stable choice of side for each walker.
  const angle = Math.atan2(dz, dx) + (walking ? (p.id % 2 ? 0.46 : -0.46) : 0)
  p.x = b.x + radius * Math.cos(angle)
  if (w.config.planet) p.x = wrap(p.x, w.config.size)
  p.z = b.z + radius * Math.sin(angle)
}

export function avoidBuildings(w: World) {
  const obstacles = footprints(w)
  for (const p of w.people) if (!p.frozen) displace(w, p, obstacles, false)
}

interface Community {
  v: Village
  buildings: Building[]
  residents: Person[]
  housing: number
  foodDays: number
  woodYield: number
  herbalism: boolean
  fields: number
  water: number
}

function community(w: World, v: Village): Community {
  const buildings = w.buildings.filter((b) => b.village === v.id)
  const housing = beds(v, buildings)
  let fields = 0
  for (const b of buildings)
    if (b.progress >= 1) {
      if (b.kind === 'Farm') fields++
    }
  // Brush and deadfall are renewable background flows. A fire reduces timber gathering.
  let timber = 0
  for (let z = -12; z <= 12; z += 3)
    for (let x = -12; x <= 12; x += 3) {
      const t = tile(w, { x: x + v.x, z: z + v.z })
      if (t?.trees) timber += t.trees
    }
  return {
    v,
    buildings,
    residents: [],
    housing,
    foodDays: 0,
    woodYield: 0.18 + 0.35 * clamp(timber / 12),
    herbalism: v.tech.includes('Herbalism'),
    fields,
    water: water(
      v,
      buildings.some((b) => b.kind === 'Well' && b.progress >= 1)
    ),
  }
}

function profession(w: World, c: Community, p: Person) {
  if (p.age < workAge) return 'Child'
  if (p.prophet) return 'Prophet'
  if (p.life) {
    // Full stores free people from food work. Ordinary towns rarely reach this point.
    const jobs = ['Woodcutter']
    if (!w.config.planet || c.foodDays < 30) jobs.push('Forager')
    if (c.fields && (!w.config.planet || c.foodDays < 24)) jobs.push('Farmer')
    if (w.config.planet && c.foodDays > 8) jobs.push('Scholar')
    if (c.housing < c.residents.length || c.buildings.some((b) => b.progress < 1 && !b.ruin))
      jobs.push('Builder')
    if (c.herbalism) jobs.push('Healer')
    if (p.faith > 0 && c.buildings.some((b) => b.kind === 'Temple' && b.progress >= 1))
      jobs.push('Priest')
    if (c.buildings.some((b) => b.kind === 'Workshop' && b.progress >= 1)) jobs.push('Artisan')
    if (c.foodDays < 2) return 'Forager'
    const own = p.life.preference
    if (keeps(c.v, 'calling') && (jobs.includes(own) || own === 'Forager' || own === 'Scholar'))
      return own
    const returns = c.v.society?.returns
    if (returns && keeps(c.v, 'assigned'))
      return jobs.reduce((a, b) => ((returns[b] ?? 0) > (returns[a] ?? 0) ? b : a))
    return chooseRole(p, jobs, pick(w, jobs), c.v.society?.returns)
  }
  if (p.trait === 'Devout' && c.buildings.some((b) => b.kind === 'Temple' && b.progress >= 1))
    return 'Priest'
  if (p.trait === 'Gentle' && c.herbalism) return 'Healer'
  if (p.trait === 'Curious' && c.buildings.some((b) => b.kind === 'Workshop' && b.progress >= 1))
    return 'Artisan'
  if (c.fields && random(w) < 0.42) return 'Farmer'
  if (p.trait === 'Industrious' || (c.buildings.some((b) => b.progress < 1) && random(w) < 0.5))
    return 'Builder'
  return random(w) < 0.22 ? 'Woodcutter' : 'Forager'
}

function seek(w: World, c: Community, p: Person, gather: boolean) {
  const sight = !gather && drawn(w, p)
  if (sight) return sight
  if (gather) {
    // Sample local patches, away from depleted cells. Always draw food from actual land.
    const center = gridDistance(w, p, c.v) > 12 ? c.v : p
    let t = tile(w, center)!
    for (let i = 0; i < 5; i++) {
      const q = tile(w, nearby(w, center, 4, movement(w, p)))!
      if (q.food > t.food) t = q
    }
    return position(t)
  }
  if (c.buildings.length && p.age >= workAge && random(w) < 0.7) {
    const site = c.buildings.find((b) =>
      p.job === 'Builder'
        ? b.progress < 1 && !b.ruin
        : p.job === 'Artisan'
          ? b.kind === 'Workshop'
          : p.prophet || p.job === 'Priest'
            ? b.kind === 'Temple'
            : false
    )
    const b = site ?? pick(w, c.buildings)
    return nearby(w, b, 1.15, movement(w, p))
  }
  return nearby(w, c.v, p.age < workAge ? 3 : keeps(c.v, 'apart') ? 14 : 7, movement(w, p))
}

function work(
  w: World,
  c: Community,
  p: Person,
  obstacles: Map<number, Building>,
  body: ReturnType<typeof adaptations>
) {
  if (p.action === 'Migrating') return
  displace(w, p, obstacles, false)
  const adult = p.age >= workAge
  // The working day is a local custom. Children keep their own hours.
  const toil = adult ? workday(c.v) : 1
  // An avatar has a body like anyone else. Only the choice of what to do with it differs.
  const order = will(w, p)
  if (order?.kind === 'work') p.job = order.job
  else if (
    p.age === workAge ||
    p.prophet ||
    (adult && ((p.id + w.day) % 30 === 0 || p.job === 'Child'))
  ) {
    const role = profession(w, c, p)
    if (p.life && p.job !== role && role === p.life.preference)
      remember(w, p, 'I found my calling as a ' + role.toLowerCase() + '.')
    p.job = role
  }
  const sleepless = w.noSleep || p.noSleep || !body.energy
  if ((p.energy < 15 || order?.kind === 'rest') && !sleepless) {
    p.action = 'Sleeping'
    p.energy = Math.min(100, p.energy + 80)
    if (order?.kind === 'rest') delete w.avatar!.order
    return
  }
  if (order?.kind === 'go') {
    obey(w, p, 0.76 * body.speed * clamp(p.genes.strength, 0.7, 1.35))
    if (!sleepless) p.energy = Math.max(0, p.energy - 13 * body.energy)
    return
  }
  const gather = adult && (c.foodDays < 6 || p.hunger > 32 || (p.job === 'Forager' && c.foodDays < 14))
  const nextAction = gather
    ? 'Gathering'
    : p.job === 'Child'
      ? 'Playing'
      : p.job === 'Builder'
        ? 'Building'
        : p.job === 'Farmer'
          ? 'Farming'
          : p.job === 'Woodcutter'
            ? 'Gathering wood'
            : p.job === 'Priest' || p.job === 'Prophet'
              ? 'Praying'
              : p.job === 'Healer'
                ? 'Healing'
                : p.job === 'Artisan'
                  ? 'Crafting'
                  : p.job === 'Scholar'
                    ? 'Studying'
                    : 'Exploring'
  if (!p.target || gridDistance(w, p, p.target) < 0.5 || p.action !== nextAction)
    p.target = seek(w, c, p, gather)
  p.action = nextAction
  const length = gridDistance(w, p, p.target)
  if (length > 0) {
    const scale = Math.min(
      1,
      ((adult ? 0.76 : 0.48) * body.speed * clamp(p.genes.strength, 0.7, 1.35)) / length
    )
    const next = { x: p.x + deltaX(w, p.x, p.target.x) * scale, z: p.z + (p.target.z - p.z) * scale }
    if (w.config.planet) next.x = wrap(next.x, w.config.size)
    if (reachable(movement(w, p), tile(w, next))) Object.assign(p, next)
    else p.target = undefined
  }
  displace(w, p, obstacles, true)
  p.energy = sleepless ? 100 : Math.max(0, p.energy - (13 + (gather ? 2 : 0)) * body.energy * toil)
  if (!adult) return

  const skill = practice(w, p, gather ? 'Forager' : p.job)
  const vigor =
    (p.life?.grief ? 0.87 : 1) *
    (1 + 0.22 * skill) *
    clamp(p.health / 80, 0.15, 1) *
    clamp(p.genes.strength, 0.1, 3) *
    (p.trait === 'Industrious' ? 1.12 : 1) *
    toil *
    // Shared savings weaken the reason to strain, least for those who feel for others.
    (keeps(c.v, 'commons') ? 1 - 0.3 * (1 - (p.life?.empathy ?? 0.5)) : 1) *
    toolRate(c.v) *
    // Conviction moves people a little. Circumstance moves them more.
    (1 + 0.08 * (p.creed?.[3] ?? 0))
  if (c.v.wood < Math.max(80, c.residents.length * 3)) {
    c.v.wood += c.woodYield * vigor * (p.job === 'Woodcutter' ? 1.35 : 1)
  }
  if (gather) {
    const patch = tile(w, p)!
    const harvested = Math.min(patch.food, 1.94 * vigor)
    patch.food -= harvested
    c.v.food += harvested
    if (c.v.flow) c.v.flow.gathered += harvested
  } else if (p.faith > 55 && random(w) < 0.08) {
    p.action = 'Praying'
    p.faith = Math.min(100, p.faith + 0.2)
  }
}

// Stagger meals by ID. A day's metabolic cost is 20 hunger points per ration.
// Unused rations remain in storage. Every resident shares the same shortfall fraction.
function appetite(w: World, p: Person) {
  const untilNextMeal = 4 + ((p.id * 7 + w.day * 3) % 15)
  return Math.max(0, p.hunger - untilNextMeal) / 20
}

/** In a shortage those who bring food in, or can pay for it, eat first, and parents
 * feed their children. Towns that hold savings in common or serve free meals share alike. */
function shares(w: World, c: Community, ids: Map<number, Person>) {
  if (keeps(c.v, 'commons') || c.v.market?.freeMeals) return
  const purse = c.residents.reduce((sum, p) => sum + (p.coins ?? 0), 0) / c.residents.length
  const own = (p: Person) =>
    0.5 +
    (p.action === 'Gathering' || p.action === 'Farming' ? 0.6 : 0) +
    (purse > 0.01 ? 0.5 * clamp((p.coins ?? 0) / purse / 2) : 0.25)
  const claim = (p: Person) => {
    if (p.age >= workAge) return own(p)
    const parents = p.parents.map((id) => ids.get(id)).filter((q) => q && q.village === p.village)
    return parents.length ? Math.max(...parents.map((q) => own(q!))) : 0.5
  }
  const weights = c.residents.filter((p) => !p.frozen).map((p) => ({ p, claim: claim(p) }))
  const total = weights.reduce((sum, { p, claim }) => sum + claim * appetite(w, p), 0)
  return new Map(weights.map(({ p, claim }) => [p.id, clamp((c.v.food * claim) / (total || 1))]))
}

function physiology(w: World, c: Community, p: Person, ration: number) {
  const temp = localTemperature(w, tile(w, p)?.h, p.z, p.x) - adaptations(w, p).comfort
  const shelter = clamp(c.housing / c.residents.length)
  const stress = Math.max(0, -temp - 3 - shelter * 10, temp - 39 - shelter * 4)
  const required = appetite(w, p)
  const meal = Math.min(required * ration, c.v.food)
  c.v.food -= meal
  if (c.v.flow) c.v.flow.meals += meal
  p.hunger = clamp(p.hunger - meal * 20, 0, 100)
  // Low-metabolism residents tolerate a shortage longer, so a shared ration
  // need not produce synchronized deaths across an entire population.
  const starvation = Math.max(0, p.hunger - 54) * 0.14 * clamp(p.genes.metabolism ** 2, 0.4, 2)
  let damage = starvation + stress * 0.28 + Math.max(0, 15 - airAt(w, p)) * 0.9
  const elderly = Math.max(0, p.age / YEAR - p.genes.lifespan)
  damage += elderly * 0.8
  const drying = parched(w, p, c.water)
  damage += drying * 4
  const diseaseRisk =
    0.0011 *
    (1 + 2 * (1 - shelter) + p.hunger / 50) *
    (c.herbalism ? 0.45 : 1) *
    (keeps(c.v, 'halls') ? 1.6 : 1) *
    (keeps(c.v, 'baths') ? 0.75 : 1)
  const illness = w.disease && random(w) < diseaseRisk / Math.max(0.1, p.genes.resistance)
  if (illness) {
    damage += c.herbalism ? 8 : 18
    if (p.health > 90) remember(w, p, c.herbalism ? 'Fell ill and took herbs.' : 'Fell ill.')
  }
  const immortal = w.immortal || p.immortal
  p.health = clamp(p.health + (damage ? -damage : 0.6 + (c.herbalism ? 0.3 : 0)), immortal ? 1 : 0, 100)
  if (p.health === 0)
    return p.hunger > 75
      ? 'starvation'
      : airAt(w, p) < 15
        ? 'thin air'
        : stress
          ? 'exposure'
          : drying > 0.1
            ? 'drying out'
            : elderly
              ? 'old age'
              : 'illness'
  if (p.hunger > 55) {
    p.faith = clamp(p.faith + (p.trait === 'Devout' ? 0.4 : -0.45), -100, 100)
    p.thought = p.faith > 20 ? 'Please, let us find enough to eat.' : 'Why leave us to starve?'
  } else if (p.health < 60)
    p.thought = immortal ? 'I cannot die, but it still hurts.' : 'I need someone to care for me.'
  else if (p.action === 'Sleeping') p.thought = 'Dreaming of home.'
  else if (p.action === 'Playing') p.thought = 'How far can I run before sunset?'
  else if (p.action === 'Praying')
    p.thought = p.prophet ? 'How should I share the message?' : 'Can you hear us from so far away?'
  else if (p.pregnant) p.thought = 'Will there be room for the little one?'
  else if (p.action === 'Gathering')
    p.thought =
      c.foodDays < 2 ? 'Our stores are nearly empty.' : 'I should bring food back to ' + c.v.name + '.'
  else if (p.partner) p.thought = 'I wonder how my love is doing.'
  else if (c.housing < c.residents.length) p.thought = 'We need more roofs before winter.'
  else if (p.faith < 0) p.thought = 'Would we fare better on our own?'
  else
    p.thought = p.trait === 'Curious' ? 'What lies beyond this valley?' : 'Today I can make a home here.'
}

export function death(w: World, p: Person, cause: string, ids: Map<number, Person>) {
  if (p.coins) {
    // Savings pass to the household, then to grown children, then to the town.
    const heirs = [...(p.partner ? [p.partner] : []), ...(p.life?.children ?? [])]
      .map((id) => ids.get(id))
      .filter((q) => q && q.health > 0 && q.village === p.village)
    const home = w.villages.find((v) => v.id === p.village)
    if (heirs[0]) heirs[0].coins = (heirs[0].coins ?? 0) + p.coins
    else if (home) home.wealth += p.coins
    p.coins = 0
  }
  w.deaths++
  w.dead[p.id] = { name: p.name, parents: p.parents, day: w.day }
  if (w.afterlife) w.souls.push(p)
  log(w, 'death', p.name + ' died of ' + cause + ' at ' + Math.floor(p.age / YEAR) + '.', p, p.id)
  // Planet residents receive news together after physiology. Frozen people
  // wait until their clocks resume before learning of losses.
  if (p.life) return
  for (const id of p.partner ? [...p.parents, p.partner] : p.parents) {
    const relative = ids.get(id)
    if (!relative || !relative.health || relative.frozen) continue
    if (relative.partner === p.id) delete relative.partner
    relative.faith = clamp(relative.faith + (relative.trait === 'Devout' ? 2 : -12), -100, 100)
    relative.thought = 'I miss ' + p.name + '.'
    remember(w, relative, 'Lost ' + p.name + ' to ' + cause + '.')
  }
}

function closeKin(a: Person, b: Person) {
  return (
    a.parents.includes(b.id) ||
    b.parents.includes(a.id) ||
    a.parents.some((id) => b.parents.includes(id))
  )
}

function birth(w: World, v: Village, m: Person, ids: Map<number, Person>) {
  const father = m.coParent && ids.get(m.coParent.id)
  const baby = make(w, v, m, random(w) < 0.5 ? 'F' : 'M', 0, m)
  if (baby.life) {
    bondFamily(w, m, baby, true)
    if (father?.health && !father.frozen) bondFamily(w, father, baby, true)
    if (!adaptations(w, baby).energy) baby.energy = 100
  }
  w.births++
  log(w, 'birth', m.name + ' welcomed ' + baby.name + '.', baby, baby.id)
  remember(w, m, 'Gave birth to ' + baby.name + '.')
  if (father?.health && !father.frozen)
    remember(w, father, 'Welcomed ' + baby.name + ' into the family.')
  delete m.coParent
  delete m.pregnant
  m.lastBirth = w.day
}

// Bounded contact sampling. Nearby people can influence one another without
// requiring a pairwise all-to-all distance table or a language model.
function conversation(w: World, p: Person, q: Person | undefined) {
  if (
    !q ||
    p === q ||
    !q.health ||
    q.frozen ||
    q.hunger > 55 ||
    q.age < 6 * YEAR ||
    gridDistance(w, p, q) > 2.5
  )
    return
  if (
    p.action === 'Sleeping' ||
    q.action === 'Sleeping' ||
    q.action === 'Talking' ||
    p.action === 'Talking'
  )
    return
  const difference = q.faith - p.faith
  const learningRate = p.trait === 'Skeptical' ? 0.008 : p.trait === 'Curious' ? 0.04 : 0.02
  p.faith = clamp(p.faith + difference * learningRate * (q.prophet ? 2 : 1), -100, 100)
  q.faith = clamp(q.faith - difference * (p.prophet ? 0.05 : 0.01), -100, 100)
  p.action = q.action = 'Talking'
  p.thought =
    (p.partner === q.id ? 'I feel safe with ' : 'I wonder what I can learn from ') + q.name + '.'
  q.thought =
    (Math.abs(difference) > 35 ? 'I see the divine differently from ' : 'I have much in common with ') +
    p.name +
    '.'
}

function social(w: World, c: Community, ids: Map<number, Person>) {
  const residents = c.residents
  const able = (p: Person) =>
    p.action !== 'Migrating' && !p.frozen && p.health > 55 && p.hunger < 40 && p.age >= adulthood
  const visit = w.config.planet ? socialCircle(w, residents, ids) : undefined
  const candidates = new Map<number, Person[]>()
  const sizes = new Map<number, number>()
  for (const p of residents) {
    const species = p.species ?? 0
    sizes.set(species, (sizes.get(species) ?? 0) + 1)
    if (p.sex !== 'M' || p.partner || !able(p)) continue
    const group = candidates.get(species)
    if (group) group.push(p)
    else candidates.set(species, [p])
  }
  for (const p of residents) {
    if (p.frozen || !p.health) continue
    if (p.pregnant && p.pregnant <= w.day && w.people.length < POPULATION_LIMIT) {
      birth(w, c.v, p, ids)
      continue
    }
    if (p.age === adulthood) {
      remember(w, p, 'Reached adulthood.')
      if (p.parents.length && residents.every((q) => q.id === p.id || closeKin(p, q))) {
        log(
          w,
          'society',
          p.name + ' came of age among close kin. Newcomers could help this family grow.',
          p,
          p.id
        )
      }
    }
    if (visit) visit(p)
    else if ((w.day + p.id) % 5 === 0 && p.age >= 6 * YEAR && p.hunger <= 55) {
      const companion = p.partner ? ids.get(p.partner) : residents[(w.day + p.id) % residents.length]
      conversation(w, p, companion)
    }
    if (p.sex !== 'F' || !able(p) || p.pregnant) continue
    const species = p.species ?? 0
    const singles = candidates.get(species)
    const lineage = sizes.get(species)!
    if (!p.partner && singles?.length && random(w) < (lineage < 5 ? 0.3 : 0.058)) {
      for (let i = 0; i < 4; i++) {
        const j = Math.floor(random(w) * singles.length),
          q = singles[j]
        if (closeKin(p, q) || gridDistance(w, p, q) > 16) continue
        if (p.life && (affinity(p, q.id) <= -25 || affinity(q, p.id) <= -25)) continue
        singles[j] = singles[singles.length - 1]
        singles.pop()
        p.partner = q.id
        q.partner = p.id
        if (p.life) bondFamily(w, p, q)
        remember(w, p, 'Fell in love with ' + q.name + '.')
        remember(w, q, 'Fell in love with ' + p.name + '.')
        log(w, 'love', p.name + ' and ' + q.name + ' became partners.', p, p.id)
        break
      }
    }
    const q = p.partner ? ids.get(p.partner) : undefined
    if (
      !q ||
      (q.species ?? 0) !== species ||
      !able(q) ||
      p.age >= 44 * YEAR ||
      w.people.length >= POPULATION_LIMIT
    )
      continue
    if (p.lastBirth !== undefined && w.day - p.lastBirth < YEAR * 2) continue
    const supply = clamp(c.foodDays / 4)
    const space = clamp((c.housing + 2) / residents.length, 0.02, 1)
    const chance =
      (lineage === 2 ? 0.05 : 0.0032) * supply * space * Math.sqrt(p.genes.fertility * q.genes.fertility)
    if (random(w) < chance) {
      p.pregnant = w.day + Math.round(0.75 * YEAR)
      p.coParent = { id: q.id, genes: { ...q.genes } }
      remember(w, p, 'Expecting a child with ' + q.name + '.')
    }
  }
}

/** One compressed day. Work precedes communal rationing, so agent order cannot monopolize food. */
export function peopleDay(w: World) {
  const ids = new Map<number, Person>()
  const areas = new Map(w.villages.map((v) => [v.id, community(w, v)]))
  for (const p of w.people) {
    ids.set(p.id, p)
    areas.get(p.village)!.residents.push(p)
  }
  const obstacles = footprints(w)
  const startDeaths = w.deaths
  for (const c of areas.values()) {
    if (!c.v.frozen)
      c.v.flow = {
        day: w.day,
        opening: c.v.food,
        gathered: 0,
        meals: 0,
        harvest: 0,
        spoiled: 0,
        trade: 0,
        waterFactor: 0,
        farms: 0,
      }
    c.foodDays = reserves(c.v.food, mouths(w, c.residents))
    let need = 0
    for (const p of c.residents) {
      if (p.frozen || c.v.frozen) {
        if (p.pregnant) p.pregnant++
        if (p.lastBirth !== undefined) p.lastBirth++
        continue
      }
      // A resident in stasis only learns of a partner's death upon waking.
      if (!p.life && p.partner && w.dead[p.partner]) {
        remember(w, p, 'Learned of the loss of ' + w.dead[p.partner].name + '.')
        p.faith = clamp(p.faith + (p.trait === 'Devout' ? 2 : -12), -100, 100)
        delete p.partner
      }
      p.age++
      if (p.life?.grief) p.life.grief--
      const body = adaptations(w, p)
      work(w, c, p, obstacles, body)
      const intake =
        (p.age < workAge ? 0.5 : 1) * p.genes.metabolism * diet(w, p) * (p.pregnant ? 1.1 : 1)
      const sun = basking(w, p) * (keeps(c.v, 'noon') ? 1.25 : 1)
      // An underfed body slows down, so a small shortfall is hard but survivable.
      const spare = w.config.planet ? 1 - 0.3 * clamp((p.hunger - 25) / 45) : 1
      p.hunger = Math.max(0, p.hunger + 20 * intake * spare * (1 - sun))
      need += appetite(w, p)
    }
    if (c.v.frozen) continue
    const ration = need > 0 ? clamp(c.v.food / need) : 0
    const claims = ration < 1 && w.config.planet ? shares(w, c, ids) : undefined
    for (const p of c.residents) {
      if (p.frozen) continue
      const cause = physiology(w, c, p, claims?.get(p.id) ?? ration)
      if (cause) death(w, p, cause, ids)
    }
  }
  if (w.deaths !== startDeaths) w.people = w.people.filter((p) => p.health > 0)
  for (const c of areas.values())
    if (!c.v.frozen) {
      if (w.config.planet) for (const p of c.residents) if (p.health && !p.frozen) receiveNews(w, p)
      social(w, c, ids)
    }
}
