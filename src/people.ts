import {
  YEAR,
  clamp,
  random,
  tile,
  dist,
  log,
  type World,
  type Person,
  type Genes,
  type Village,
  type Point,
  type Building,
} from './model'
import { localTemperature } from './sim'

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
function remember(w: World, p: Person, text: string) {
  p.memories.unshift('Year ' + (1 + Math.floor(w.day / YEAR)) + ' · ' + text)
  if (p.memories.length > 12) p.memories.pop()
}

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

function make(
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
  remember(
    w,
    p,
    mother ? 'Born to ' + mother.name + ' in ' + v.name + '.' : 'Began life in ' + v.name + '.'
  )
  w.people.push(p)
  return p
}

function nearby(w: World, center: Point, radius: number): Point {
  for (let i = 0; i < 6; i++) {
    const at = {
      x: center.x + (random(w) - 0.5) * radius * 2,
      z: center.z + (random(w) - 0.5) * radius * 2,
    }
    if ((tile(w, at)?.h ?? 0) > 0) return at
  }
  return position(center)
}

/** Village assignment is round-robin for genesis, nearest to the cursor for interventions. */
export function spawn(w: World, count: number, point?: Point) {
  const total = Math.min(Math.floor(count), POPULATION_LIMIT - w.people.length)
  if (total <= 0) return
  let center = point
  if (point && (tile(w, point)?.h ?? 0) < 1) {
    center = undefined
    let best = Infinity
    for (const t of w.tiles)
      if (t.h > 0 && dist(t, point) < best) {
        center = t
        best = dist(t, point)
      }
    if (!center) return
  }
  const villages = center
    ? [w.villages.reduce((a, b) => (dist(a, center!) < dist(b, center!) ? a : b))]
    : w.villages
  const obstacles = footprints(w)
  const initial = !point && w.day === 0 && !w.people.length
  const balance = villages.map((v) =>
    w.people.reduce((n, p) => n + (p.village === v.id ? (p.sex === 'F' ? 1 : -1) : 0), 0)
  )
  for (let i = 0; i < total; i++) {
    const j = i % villages.length,
      v = villages[j]
    const sex = balance[j] > 0 ? 'M' : 'F'
    balance[j] += sex === 'F' ? 1 : -1
    const spread = center
      ? Math.min(3, Math.sqrt(i) * 0.55)
      : Math.min(7, 1.6 + Math.sqrt(i / villages.length))
    const at = spread ? nearby(w, center ?? v, spread) : (center ?? v)
    const years =
      initial && w.config.start === 'village' && i >= villages.length * 2
        ? 6 + random(w) * 51
        : 18 + random(w) * 8
    const p = make(w, v, at, sex, Math.floor(YEAR * years))
    displace(w, p, obstacles, false)
    if (p.age >= workAge && initial && w.config.start === 'village')
      p.job = pick(w, ['Forager', 'Builder', 'Farmer', 'Woodcutter'])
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
        index.set((b.z + dz) * w.config.size + b.x + dx, b)
      }
  }
  return index
}

function displace(w: World, p: Person, obstacles: Map<number, Building>, walking: boolean) {
  const b = obstacles.get(Math.round(p.z) * w.config.size + Math.round(p.x))
  if (!b) return
  const dx = p.x - b.x,
    dz = p.z - b.z
  const radius = b.kind === 'Temple' ? 1.26 : b.kind === 'Well' ? 0.61 : 1.06
  if (dx * dx + dz * dz >= radius * radius) return
  // Slide around the wall, with a stable choice of side for each walker.
  const angle = Math.atan2(dz, dx) + (walking ? (p.id % 2 ? 0.46 : -0.46) : 0)
  p.x = b.x + radius * Math.cos(angle)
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
}

function community(w: World, v: Village): Community {
  const buildings = w.buildings.filter((b) => b.village === v.id)
  let housing = 0,
    fields = 0
  for (const b of buildings)
    if (b.progress >= 1) {
      if (b.kind === 'House') housing += v.tech.includes('Masonry') ? 8 : 5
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
  }
}

function profession(w: World, c: Community, p: Person) {
  if (p.age < workAge) return 'Child'
  if (p.prophet) return 'Prophet'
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
  if (gather) {
    // Sample local patches, away from depleted cells. Always draw food from actual land.
    const center = dist(p, c.v) > 12 ? c.v : p
    let t = tile(w, center)!
    for (let i = 0; i < 5; i++) {
      const q = tile(w, nearby(w, center, 4))!
      if (q.food > t.food) t = q
    }
    return position(t)
  }
  if (c.buildings.length && p.age >= workAge && random(w) < 0.7) {
    const site = c.buildings.find((b) =>
      p.job === 'Builder'
        ? b.progress < 1
        : p.job === 'Artisan'
          ? b.kind === 'Workshop'
          : p.prophet || p.job === 'Priest'
            ? b.kind === 'Temple'
            : false
    )
    const b = site ?? pick(w, c.buildings)
    return nearby(w, b, 1.15)
  }
  return nearby(w, c.v, p.age < workAge ? 3 : 7)
}

function work(w: World, c: Community, p: Person, obstacles: Map<number, Building>) {
  displace(w, p, obstacles, false)
  const adult = p.age >= workAge
  if (p.age === workAge || p.prophet || (adult && ((p.id + w.day) % 30 === 0 || p.job === 'Child')))
    p.job = profession(w, c, p)
  if (p.energy < 15 && !(w.noSleep || p.noSleep)) {
    p.action = 'Sleeping'
    p.energy = Math.min(100, p.energy + 80)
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
                  : 'Exploring'
  if (!p.target || dist(p, p.target) < 0.5 || p.action !== nextAction) p.target = seek(w, c, p, gather)
  p.action = nextAction
  const length = dist(p, p.target)
  if (length > 0) {
    const scale = Math.min(1, ((adult ? 0.76 : 0.48) * clamp(p.genes.strength, 0.7, 1.35)) / length)
    const next = { x: p.x + (p.target.x - p.x) * scale, z: p.z + (p.target.z - p.z) * scale }
    if ((tile(w, next)?.h ?? 0) > 0) Object.assign(p, next)
    else p.target = undefined
  }
  displace(w, p, obstacles, true)
  p.energy = w.noSleep || p.noSleep ? 100 : Math.max(0, p.energy - 13 - (gather ? 2 : 0))
  if (!adult) return

  const vigor =
    clamp(p.health / 80, 0.15, 1) *
    clamp(p.genes.strength, 0.1, 3) *
    (p.trait === 'Industrious' ? 1.12 : 1)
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

function physiology(w: World, c: Community, p: Person, ration: number) {
  const temp = localTemperature(w, tile(w, p)?.h)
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
  let damage = starvation + stress * 0.28 + Math.max(0, 15 - w.oxygen) * 0.9
  const elderly = Math.max(0, p.age / YEAR - p.genes.lifespan)
  damage += elderly * 0.8
  const diseaseRisk = 0.0011 * (1 + 2 * (1 - shelter) + p.hunger / 50) * (c.herbalism ? 0.45 : 1)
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
      : w.oxygen < 15
        ? 'thin air'
        : stress
          ? 'exposure'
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

function death(w: World, p: Person, cause: string, ids: Map<number, Person>) {
  w.deaths++
  w.dead[p.id] = { name: p.name, parents: p.parents, day: w.day }
  if (w.afterlife) w.souls.push(p)
  log(w, 'death', p.name + ' died of ' + cause + ' at ' + Math.floor(p.age / YEAR) + '.', p, p.id)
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
  if (!q || p === q || !q.health || q.frozen || q.hunger > 55 || q.age < 6 * YEAR || dist(p, q) > 2.5)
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
  const able = (p: Person) => !p.frozen && p.health > 55 && p.hunger < 40 && p.age >= adulthood
  const singles = residents.filter((p) => p.sex === 'M' && !p.partner && able(p))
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
    if ((w.day + p.id) % 5 === 0 && p.age >= 6 * YEAR && p.hunger <= 55) {
      const companion = p.partner ? ids.get(p.partner) : residents[(w.day + p.id) % residents.length]
      conversation(w, p, companion)
    }
    if (p.sex !== 'F' || !able(p) || p.pregnant) continue
    if (!p.partner && singles.length && random(w) < (residents.length < 5 ? 0.3 : 0.058)) {
      for (let i = 0; i < 4; i++) {
        const j = Math.floor(random(w) * singles.length),
          q = singles[j]
        if (closeKin(p, q) || dist(p, q) > 16) continue
        singles[j] = singles[singles.length - 1]
        singles.pop()
        p.partner = q.id
        q.partner = p.id
        remember(w, p, 'Fell in love with ' + q.name + '.')
        remember(w, q, 'Fell in love with ' + p.name + '.')
        log(w, 'love', p.name + ' and ' + q.name + ' became partners.', p, p.id)
        break
      }
    }
    const q = p.partner ? ids.get(p.partner) : undefined
    if (!q || !able(q) || p.age >= 44 * YEAR || w.people.length >= POPULATION_LIMIT) continue
    if (p.lastBirth !== undefined && w.day - p.lastBirth < YEAR * 2) continue
    const supply = clamp(c.foodDays / 4)
    const space = clamp((c.housing + 2) / residents.length, 0.02, 1)
    const chance =
      (residents.length === 2 ? 0.05 : 0.0032) *
      supply *
      space *
      Math.sqrt(p.genes.fertility * q.genes.fertility)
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
    c.foodDays = c.v.food / (c.residents.length || 1)
    let need = 0
    for (const p of c.residents) {
      if (p.frozen || c.v.frozen) {
        if (p.pregnant) p.pregnant++
        if (p.lastBirth !== undefined) p.lastBirth++
        continue
      }
      // A resident in stasis only learns of a partner's death upon waking.
      if (p.partner && w.dead[p.partner]) {
        remember(w, p, 'Learned of the loss of ' + w.dead[p.partner].name + '.')
        p.faith = clamp(p.faith + (p.trait === 'Devout' ? 2 : -12), -100, 100)
        delete p.partner
      }
      p.age++
      work(w, c, p, obstacles)
      const intake = (p.age < workAge ? 0.5 : 1) * p.genes.metabolism * (p.pregnant ? 1.1 : 1)
      p.hunger += 20 * intake
      need += appetite(w, p)
    }
    if (c.v.frozen) continue
    const ration = need > 0 ? clamp(c.v.food / need) : 0
    for (const p of c.residents) {
      if (p.frozen) continue
      const cause = physiology(w, c, p, ration)
      if (cause) death(w, p, cause, ids)
    }
  }
  if (w.deaths !== startDeaths) w.people = w.people.filter((p) => p.health > 0)
  for (const c of areas.values()) if (!c.v.frozen) social(w, c, ids)
}
