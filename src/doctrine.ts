import { needs, wellbeing, type Need } from './adaptation'
import { acquaint, affinity, remember } from './life'
import { YEAR, clamp, hash, log, type Person, type Village, type World } from './model'
import { gridDistance } from './civ'
import { townPower, type Power } from './edict'

// Words do not arrive intact. A saying is read for the few ideas it names, and
// each listener fills the rest with their own convictions and with what they
// lack. Teachings pass from mouth to mouth, leaders gain followers and gifts by
// bending them, and congregations that drift too far apart divide.

/** Each conviction runs from −1 to 1 between two poles. */
export const axes = [
  ['mercy', 'severity'],
  ['sharing', 'private gain'],
  ['obedience', 'freedom'],
  ['toil', 'rest'],
  ['inquiry', 'mystery'],
  ['fellowship', 'solitude'],
  ['peace', 'struggle'],
  ['restraint', 'celebration'],
] as const
export type Creed = number[]
const blank = (): Creed => axes.map(() => 0)

export type Teaching = {
  id: number
  day: number
  text: string
  /** How much of the saying its words settle. The rest is left to the listener. */
  clarity: number
  tenets: Creed
  /** The person who said it. Absent when the voice had no body. */
  speaker?: number
  /** What the first listeners took it to mean. */
  readings: { name: string; sense: string }[]
}
export const rites = {
  gathering: ['Gathering', 'gather together as friends', 'gather every season'],
  fast: ['Fast', 'fast and live a simple life', 'keep a seasonal fast'],
  alms: ['Almsgiving', 'give and share with the poor', 'give alms every season'],
  vigil: ['Vigil', 'comfort and care for those who mourn', 'keep a vigil for the grieving'],
  festival: ['Festival', 'feast and sing in joy', 'hold a seasonal festival'],
  sabbath: ['Day of rest', 'rest from work', 'keep a day of rest'],
  pilgrimage: ['Shared labor', 'work and build in duty', 'labor together every season'],
} as const
type Rite = keyof typeof rites
export type Sect = {
  id: number
  name: string
  day: number
  creed: Creed
  founder?: number
  leader?: number
  parent?: number
  /** Written doctrine drifts slowly and tolerates less. */
  scripture?: boolean
  revisions: number
  offerings: number
  members: number
  peak: number
  ended?: number
  rite?: Rite
  /** How followers have fared after each rite. */
  lore: Partial<Record<Rite, number>>
  before?: number
}
export type Doctrine = { teachings: Teaching[]; sects: Sect[] }
const state = (w: World): Doctrine => (w.doctrine ??= { teachings: [], sects: [] })
const draw = (w: World, ...key: (string | number)[]) =>
  hash([w.config.seed, w.day, ...key].join('/')) / 4294967296

// ——— Reading words ———
const M = 0,
  S = 1,
  O = 2,
  T = 3,
  I = 4,
  F = 5,
  P = 6,
  R = 7
// Stems and the conviction each leans toward. Unlisted words are left open.
const lexicon: [RegExp, [number, number][]][] = [
  [/^(?:merc|kind|compassion|forgiv|gentl|comfort|pity|tender|spare)/, [[M, 1]]],
  [/^(?:care|caring|heal|tend|sick|weak|protect|love|mourn|orphan)/, [[M, 0.9]]],
  [/^(?:punish|judg|vengeance|aveng|smite|cruel|harsh|wrath|condemn)/, [[M, -1]]],
  [/^(?:shar|give|giving|gift|generous|alms|charit)/, [[S, 1]]],
  [
    /^(?:hungry|poor|needy|feed|bread)/,
    [
      [S, 0.7],
      [M, 0.4],
    ],
  ],
  [
    /^(?:common|equal|subsid|benefit|pension)/,
    [
      [S, 0.8],
      [F, 0.2],
    ],
  ],
  [/^(?:tax|fund|pay)/, [[S, 0.4]]],
  [/^(?:own|profit|keep|hoard|property|wealth|riches|earn)$/, [[S, -0.8]]],
  [/^(?:trade|market|merchant)/, [[S, -0.4]]],
  [/^(?:obey|obedien|kneel|worship|command|duty|submit|loyal)/, [[O, 1]]],
  [/^(?:law|order|king|ruler|lead|serve|follow|rite|assigned)/, [[O, 0.7]]],
  [/^(?:free|liberty|choos|vote|voice|rebel|tolera|calling|assembly)/, [[O, -0.9]]],
  [/^(?:work|toil|labor|build|plow|plough|harvest|effort|craft|industr)/, [[T, 1]]],
  [/^(?:farm|farming|longer|watch)/, [[T, 0.5]]],
  [/^(?:rest|sleep|idle|leisure|sabbath|shorter|noon)/, [[T, -1]]],
  [/^(?:learn|know|study|school|book|scholar|understand|wisdom|read)/, [[I, 1]]],
  [/^(?:teach|truth|seek|question|ask|discover)/, [[I, 0.7]]],
  [/^(?:myster|secret|silen|unknow|believe|faith)/, [[I, -0.7]]],
  [/^(?:together|gather|friend|unit|unite|neighbor|neighbour|communit)/, [[F, 1]]],
  [/^(?:famil|home|hall|meet)/, [[F, 0.7]]],
  [/^(?:alone|solitud|apart|hermit|solitar|spread)/, [[F, -1]]],
  [/^(?:peace|calm|harmon|truce)/, [[P, 1]]],
  [/^(?:fight|war|sword|conquer|militia|enem|struggle|victor|battle)/, [[P, -1]]],
  [/^(?:strong|strength|defend|brave)/, [[P, -0.5]]],
  [/^(?:fast|restrain|modest|humbl|simpl|pure|abstain|temper|patien)/, [[R, 1]]],
  [/^(?:feast|joy|celebrat|danc|wine|drink|sing|song|plenty)/, [[R, -1]]],
]
const empty =
  /^(?:the|a|an|and|or|of|to|for|in|on|at|by|with|all|every|each|your|you|my|me|i|we|our|us|who|those|is|are|be|it|its|this|that|as|live|life|one|others?|from|must|shall|will|always|them|they|their|than|more|first|year|day|days)$/
const flips = /^(?:not|never|no|dont|stop|end|without|refuse|avoid|abolish|forbid|cease|less|ban)$/

/** Find the convictions a sentence names. A negation turns the next few words around. */
export function read(text: string): { tenets: Creed; clarity: number } {
  const tenets = blank()
  let known = 0,
    content = 0,
    flipped = 0
  const list = text
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^\p{L}]+/u)
    .filter(Boolean)
  for (const word of list) {
    if (flips.test(word)) {
      flipped = 4
      continue
    }
    flipped--
    if (empty.test(word)) continue
    content++
    const entry = lexicon.find(([stem]) => stem.test(word))
    if (!entry) continue
    known++
    for (const [axis, lean] of entry[1]) tenets[axis] += lean * (flipped > 0 ? -0.8 : 1)
  }
  return { tenets: tenets.map((x) => clamp(x, -1, 1)), clarity: content ? known / (content + 0.5) : 0 }
}
/** The strongest convictions in a creed, in words. */
export function sense(c: Creed, count = 1) {
  const list = c
    .map((x, i) => ({ x, i }))
    .sort((a, b) => Math.abs(b.x) - Math.abs(a.x))
    .slice(0, count)
    .filter(({ x }) => Math.abs(x) > 0.12)
    .map(({ x, i }) => axes[i][x > 0 ? 0 : 1])
  return list.join(', ') || 'no single idea'
}
export const distance = (a: Creed, b: Creed) =>
  Math.sqrt(a.reduce((sum, x, i) => sum + (x - b[i]) ** 2, 0) / a.length)
const toward = (from: Creed, to: Creed, rate: number) => {
  for (let i = 0; i < from.length; i++) from[i] = clamp(from[i] + rate * (to[i] - from[i]), -1, 1)
}
const average = (list: Creed[]) =>
  blank().map((_, i) => list.reduce((sum, c) => sum + c[i], 0) / (list.length || 1))

// ——— People ———
/** Character shapes the first convictions. Upbringing and company change them later. */
export function convictions(w: World, p: Person): Creed {
  const life = p.life
  const own = axes.map(
    (_, i) => 1.5 * (hash([p.id, w.config.seed, 'creed', i].join('/')) / 4294967296 - 0.5)
  )
  if (life) {
    own[M] += 0.8 * (life.empathy - 0.5)
    own[I] += 0.8 * (life.curiosity - 0.5)
    own[F] += 0.8 * (life.sociability - 0.5)
  }
  if (p.trait === 'Industrious') own[T] += 0.4
  if (p.trait === 'Devout') own[O] += 0.4
  if (p.trait === 'Skeptical') own[O] -= 0.4
  if (p.trait === 'Bold') own[P] -= 0.3
  if (p.trait === 'Gentle') own[P] += 0.3
  return own.map((x) => clamp(x, -1, 1))
}
export const creedOf = (w: World, p: Person) => (p.creed ??= convictions(w, p))

// What a person lacks colors what they hope to be told. This describes a mind,
// not an outcome. Which needs go unmet depends entirely on the world.
const hopes: Record<Need, [number, number][]> = {
  Food: [[S, 1]],
  Health: [[M, 1]],
  Rest: [[T, -1]],
  Shelter: [
    [S, 0.5],
    [T, 0.4],
  ],
  Safety: [
    [O, 0.5],
    [P, 0.5],
  ],
  Belonging: [[F, 1]],
  Means: [[S, 0.7]],
  Purpose: [
    [I, 0.5],
    [O, -0.4],
  ],
}
function hope(w: World, p: Person): Creed {
  const wish = creedOf(w, p).map((x) => 0.7 * x)
  if (p.felt)
    for (const need of needs)
      for (const [axis, lean] of hopes[need]) wish[axis] += lean * Math.max(0, 0.75 - p.felt[need])
  return wish.map((x) => clamp(x, -1, 1))
}
/** One listener's understanding of a saying. */
export function understand(w: World, p: Person, t: Pick<Teaching, 'tenets' | 'clarity'>): Creed {
  const wish = hope(w, p)
  return t.tenets.map((x, i) =>
    clamp(x * (0.35 + 0.65 * t.clarity) + 1.5 * wish[i] * (1 - t.clarity), -1, 1)
  )
}
/** Take a saying to heart. Ideas it neither names nor leaves open stay as they were. */
function absorb(w: World, p: Person, t: Teaching, rate: number, clarity = t.clarity) {
  const heard = understand(w, p, { tenets: t.tenets, clarity })
  const creed = creedOf(w, p)
  for (let i = 0; i < creed.length; i++) {
    const weight = Math.max(Math.abs(t.tenets[i]), (1 - clarity) * Math.abs(heard[i]))
    creed[i] = clamp(creed[i] + rate * weight * (heard[i] - creed[i]), -1, 1)
  }
  p.heard = [t.id, ...(p.heard ?? []).filter((id) => id !== t.id)].slice(0, 4)
  return heard
}
/** A new saying enters the world. Those who accept it each make their own sense of it. */
export function teach(w: World, text: string, accepted: Person[], speaker?: number) {
  const d = state(w)
  const t: Teaching = { id: w.nextId++, day: w.day, text, ...read(text), speaker, readings: [] }
  d.teachings.unshift(t)
  for (const p of accepted) {
    if (p.age < 6 * YEAR) continue
    const heard = absorb(w, p, t, p.prophet ? 0.8 : 0.55)
    if (t.readings.length < 6) t.readings.push({ name: p.name, sense: sense(heard) })
  }
  // Sayings nobody remembers are dropped first.
  if (d.teachings.length > 40) {
    const known = new Set(w.people.flatMap((p) => p.heard ?? []))
    const forgotten = d.teachings.findLastIndex((x) => !known.has(x.id))
    d.teachings.splice(forgotten < 0 ? d.teachings.length - 1 : forgotten, 1)
  }
  return t
}

const sectOf = (w: World, p: Person) =>
  p.sect === undefined ? undefined : w.doctrine?.sects.find((s) => s.id === p.sect)
/** How far two people stand apart in belief, from 0 to 1. Used wherever faiths meet. */
export function estranged(w: World, p: Person, q: Person) {
  if (!p.creed || !q.creed || p.sect === q.sect) return 0
  return clamp((distance(p.creed, q.creed) - 0.25) / 0.4)
}
/** Conversation carries convictions, sayings and membership between two people. */
export function discuss(w: World, p: Person, q: Person, conflict: boolean) {
  if (!w.config.planet || p.age < 14 * YEAR || q.age < 14 * YEAR) return
  const exchange = (speaker: Person, hearer: Person) => {
    const a = creedOf(w, speaker),
      b = creedOf(w, hearer)
    const trust =
      (0.25 + (hearer.life?.curiosity ?? 0.5)) *
      clamp(0.5 + affinity(hearer, speaker.id) / 120, 0, 1.3) *
      (speaker.prophet ? 2 : 1) *
      (hearer.trait === 'Skeptical' ? 0.5 : 1)
    // Views far from one's own are harder to take in.
    const near = clamp(1.3 - 1.7 * distance(a, b))
    toward(b, a, conflict ? -0.008 : 0.016 * trust * near)
    if (conflict) return
    const news = speaker.heard?.find((id) => !hearer.heard?.includes(id))
    const t = news && w.doctrine?.teachings.find((t) => t.id === news)
    const sect = sectOf(w, speaker)
    // Retelling blurs a saying unless it has been written down.
    if (t && draw(w, 'tell', speaker.id, hearer.id) < 0.5 * trust)
      absorb(w, hearer, t, 0.3, t.clarity * (sect?.scripture ? 1 : 0.75))
    if (!sect || sect.id === hearer.sect || hearer.faith < 5) return
    const current = sectOf(w, hearer)
    const pull = (current ? distance(b, current.creed) : 0.75) - distance(b, sect.creed)
    if (pull > (current ? 0.12 : 0) && draw(w, 'join', speaker.id, hearer.id) < 0.35 * trust)
      join(w, hearer, sect, speaker.name + ' brought me to the ' + sect.name + '.')
  }
  exchange(p, q)
  exchange(q, p)
}
function join(w: World, p: Person, sect: Sect, memory = 'Joined the ' + sect.name + '.') {
  p.sect = sect.id
  remember(w, p, memory)
}

// ——— Congregations ———
export const alive = (w: World) => (w.doctrine?.sects ?? []).filter((s) => s.ended === undefined)
export function found(w: World, name: string, founder: Person | undefined, creed: Creed, parent?: Sect) {
  const sect: Sect = {
    id: w.nextId++,
    name,
    day: w.day,
    creed: creed.slice(),
    founder: founder?.id,
    leader: founder?.id,
    parent: parent?.id,
    revisions: 0,
    offerings: 0,
    members: 0,
    peak: 0,
    lore: {},
  }
  state(w).sects.push(sect)
  if (founder) founder.sect = sect.id
  return sect
}
const believing = (v: Village) => v.religion !== 'None' && v.religion !== 'Free thinkers'
const adult = (p: Person) => p.age >= 14 * YEAR && !p.frozen && p.health > 0
/** Faith a leader draws on: devotion, warmth and a calling. */
const standingOf = (p: Person) =>
  (p.prophet ? 60 : 0) + p.faith + 30 * (p.life?.sociability ?? 0) + (p.job === 'Priest' ? 15 : 0)

function congregation(w: World, v: Village, people: Person[]) {
  for (const p of people) {
    if (p.creed) continue
    // Children take up part of the outlook and the faith of the home they grew up in.
    const parents = w.people.filter((q) => p.parents.includes(q.id) && q.creed)
    creedOf(w, p)
    if (!parents.length) continue
    toward(p.creed!, average(parents.map((q) => q.creed!)), 0.5)
    const faith = parents.find((q) => q.sect !== undefined)?.sect
    if (faith !== undefined && p.faith > 0) p.sect = faith
  }
  const faithful = people.filter((p) => p.faith > 15)
  if (believing(v) && faithful.length && !alive(w).some((s) => s.name === v.religion)) {
    const founder = faithful.reduce((a, b) => (standingOf(b) > standingOf(a) ? b : a))
    const parent = sectOf(w, founder)
    const sect = found(
      w,
      v.religion,
      founder,
      average([founder.creed!, average(faithful.map((p) => p.creed!))]),
      parent
    )
    for (const p of faithful)
      if (p !== founder && (!p.sect || p.sect === parent?.id) && distance(p.creed!, sect.creed) < 0.55)
        join(w, p, sect)
  }
  const known = alive(w)
  if (!known.length) return
  const count = new Map<number, number>()
  // Character and hardship keep pulling people away from whatever they were taught.
  for (const p of people) {
    toward(p.creed!, convictions(w, p), 0.035)
    toward(p.creed!, hope(w, p), 0.035)
  }
  for (const p of people) if (p.sect !== undefined) count.set(p.sect, (count.get(p.sect) ?? 0) + 1)
  for (const p of people) {
    const sect = sectOf(w, p)
    if (sect) {
      if (p.faith < -15 || sect.ended !== undefined || distance(p.creed!, sect.creed) > 0.6) {
        delete p.sect
        remember(w, p, 'Left the ' + sect.name + '.')
      }
    } else if (p.faith > 15) {
      let best: Sect | undefined,
        appeal = 0
      for (const s of known) {
        const near = count.get(s.id)
        if (!near) continue
        const friends = p.life?.bonds.filter(
          (b) => b.affinity >= 25 && people.some((q) => q.id === b.id && q.sect === s.id)
        ).length
        const pull =
          0.7 - distance(p.creed!, s.creed) + 0.05 * (friends ?? 0) + (0.2 * near) / people.length
        if (pull > appeal) {
          appeal = pull
          best = s
        }
      }
      if (best && draw(w, 'convert', p.id) < 0.5 * appeal) join(w, p, best)
    }
  }
  // The town is known for whichever faith most of its people keep.
  const [top, share] = [...count].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])
  const main = known.find((s) => s.id === top)
  const own = known.find((s) => s.name === v.religion)
  if (
    main &&
    main !== own &&
    share >= 4 &&
    share > people.length * 0.25 &&
    share > 1.3 * (count.get(own?.id ?? -1) ?? 0)
  ) {
    log(w, 'society', `Most believers in ${v.name} now follow the ${main.name}.`, v)
    v.religion = main.name
  }
}

/** Leaders weigh what they believe against whom they could reach and who could support them. */
function reinterpret(w: World, s: Sect, leader: Person, town: Person[]) {
  const audience = town.filter((p) => p !== leader && p.creed && p.faith > -30)
  if (audience.length < 4) return
  const purse = audience.reduce((sum, p) => sum + (p.coins ?? 0), 0) || 1
  const ambition = clamp(
    1.1 - 0.6 * (leader.life?.empathy ?? 0.5) - (leader.trait === 'Devout' ? 0.3 : 0)
  )
  const value = (c: Creed) => {
    let gain = 0
    for (const p of audience) {
      const reach = 1 / (1 + Math.exp((distance(p.creed!, c) - 0.45) * 9))
      gain +=
        reach * ((p.sect === s.id ? 1.2 : 1) / audience.length + (ambition * (p.coins ?? 0)) / purse)
    }
    return (
      ambition * gain -
      0.8 * (1.2 - ambition) * distance(c, leader.creed!) -
      (s.scripture ? 4.5 : 0.35) * distance(c, s.creed)
    )
  }
  const others = audience.filter((p) => p.sect !== s.id)
  const donors = audience
    .slice()
    .sort((a, b) => (b.coins ?? 0) - (a.coins ?? 0))
    .slice(0, Math.ceil(audience.length / 5))
  const options = [leader.creed!, average(donors.map((p) => p.creed!))]
  if (others.length) options.push(average(others.map((p) => p.creed!)))
  let best = s.creed,
    score = value(s.creed) + 0.01
  for (const goal of options) {
    const c = s.creed.slice()
    toward(c, goal, 0.3)
    const v = value(c)
    if (v > score) {
      score = v
      best = c
    }
  }
  if (best === s.creed) return
  const shift = best.map((x, i) => x - s.creed[i])
  const moved = distance(best, s.creed)
  s.creed = best
  s.revisions++
  if (moved < 0.06) return
  const t = w.doctrine!.teachings.find((t) => leader.heard?.includes(t.id))
  const meaning = sense(shift.map((x) => 4 * x))
  remember(w, leader, 'Taught my followers a new understanding of ' + meaning + '.')
  log(
    w,
    'society',
    t
      ? `${leader.name} now reads “${t.text}” as a call to ${meaning}.`
      : `${leader.name} turned the ${s.name} toward ${meaning}.`,
    leader,
    leader.id
  )
}

const callings = ['Way', 'Circle', 'Lantern', 'Children', 'Voice', 'Table', 'House', 'Road']
function divide(w: World, s: Sect, people: Person[]) {
  if (people.length < 10 || alive(w).length >= 40) return
  // Followers usually stand about 0.16 from their doctrine. Twice that is dissent.
  const limit = s.scripture ? 0.25 : 0.3
  const dissent = people.filter((p) => p.id !== s.leader && distance(p.creed!, s.creed) > limit)
  if (dissent.length < 4) return
  const rebel = dissent.reduce((a, b) => (standingOf(b) > standingOf(a) ? b : a))
  const side = people.filter(
    (p) => p.id !== s.leader && distance(p.creed!, rebel.creed!) + 0.05 < distance(p.creed!, s.creed)
  )
  if (side.length < 4 || side.length < people.length * 0.2) return
  if (draw(w, 'schism', s.id) > 0.35) return
  return split(w, s, rebel, side)
}
export function split(w: World, s: Sect, rebel: Person, side: Person[]) {
  const creed = average([rebel.creed!, average(side.map((p) => p.creed!))])
  const given = rebel.name.split(' ')[0]
  const first = hash(rebel.id + s.name) % callings.length
  const taken = (name: string) => state(w).sects.some((x) => x.name === name)
  let title = ''
  for (let i = 0; !title || taken(title); i++)
    title =
      `${callings[(first + i) % callings.length]} of ${given}` +
      (i < callings.length ? '' : ' ' + (1 + Math.floor(i / callings.length)))
  const gap = creed.map((x, k) => x - s.creed[k])
  const next = found(w, title, rebel, creed, s)
  for (const p of side) if (p !== rebel) join(w, p, next, `Followed ${rebel.name} out of the ${s.name}.`)
  remember(w, rebel, `Broke with the ${s.name}.`)
  const leader = w.people.find((p) => p.id === s.leader)
  if (leader && leader !== rebel) acquaint(w, rebel, leader, -30)
  log(
    w,
    'society',
    `${rebel.name} broke with the ${s.name} over ${sense(gap)} and founded the ${next.name}.`,
    rebel,
    rebel.id
  )
  return next
}

/** Followers bring gifts. What leaders pass on depends on what they preach. No coin is made or lost. */
function offerings(s: Sect, leader: Person, people: Person[]) {
  let sum = 0
  for (const p of people) {
    if (p === leader || p.village !== leader.village || !p.coins || p.faith <= 0) continue
    const gift = p.coins * 0.03 * (p.faith / 100)
    p.coins -= gift
    sum += gift
  }
  leader.coins = (leader.coins ?? 0) + sum
  s.offerings = sum
  const alms = leader.coins * 0.5 * clamp(s.creed[S])
  const poor = people
    .filter((p) => p !== leader && p.village === leader.village && p.age >= 18 * YEAR)
    .sort((a, b) => (a.coins ?? 0) - (b.coins ?? 0))
    .slice(0, 4)
  if (!poor.length || !alms) return
  leader.coins -= alms
  for (const p of poor) p.coins = (p.coins ?? 0) + alms / poor.length
}

/** Rites cost time, food or coins. Congregations keep the ones that fit their creed and leave them better off. */
function worship(w: World, s: Sect, v: Village, people: Person[]) {
  const mean = people.reduce((sum, p) => sum + (p.felt ? wellbeing(p.felt) : 0.5), 0) / people.length
  if (s.rite && s.before !== undefined) {
    const change = mean - s.before
    s.lore[s.rite] = 0.6 * (s.lore[s.rite] ?? change) + 0.4 * change
  }
  const fit = (k: Rite) =>
    agreement(s.creed, read(rites[k][1]).tenets) +
    4 * (s.lore[k] ?? 0) +
    0.25 * draw(w, 'rite', s.id, k) +
    (k === s.rite ? 0.3 : 0)
  const rite = (Object.keys(rites) as Rite[]).reduce((a, b) => (fit(b) > fit(a) ? b : a))
  if (rite !== s.rite) log(w, 'society', `The ${s.name} now ${rites[rite][2]}.`, v)
  s.rite = rite
  s.before = mean
  for (const [i, p] of people.entries()) {
    p.faith = clamp(p.faith + (p.trait === 'Skeptical' ? 0.5 : 2), -100, 100)
    toward(p.creed!, s.creed, s.scripture ? 0.07 : 0.04)
    const next = people[(i + 1) % people.length]
    switch (rite) {
      case 'gathering':
        p.energy = Math.max(0, p.energy - 10)
        if (next !== p) acquaint(w, p, next, 4)
        break
      case 'fast':
        if (p.hunger < 30 && p.age >= 18 * YEAR && !p.pregnant) p.hunger += 15
        break
      case 'alms': {
        const extra = Math.max(0, (p.coins ?? 0) - 3) * 0.05
        const poor = people.reduce((a, b) => ((b.coins ?? 0) < (a.coins ?? 0) ? b : a))
        p.coins = (p.coins ?? 0) - extra
        poor.coins = (poor.coins ?? 0) + extra
        break
      }
      case 'vigil':
        p.energy = Math.max(0, p.energy - 15)
        if (p.life?.grief) p.life.grief = Math.max(0, p.life.grief - 6)
        break
      case 'festival': {
        const meal = Math.min(v.food, p.hunger / 20)
        v.food -= meal
        if (v.flow?.day === w.day) v.flow.meals += meal
        p.hunger = clamp(p.hunger - 20 * meal, 0, 100)
        if (next !== p) acquaint(w, p, next, 2)
        break
      }
      case 'sabbath':
        p.energy = Math.min(100, p.energy + 25)
        v.wood = Math.max(0, v.wood - 0.3)
        break
      case 'pilgrimage':
        p.energy = Math.max(0, p.energy - 20)
        v.wood += 0.4
        break
    }
  }
}

/** Cosine similarity from −1 to 1. */
export function agreement(a: Creed, b: Creed) {
  let dot = 0,
    x = 0,
    y = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    x += a[i] * a[i]
    y += b[i] * b[i]
  }
  return x && y ? dot / Math.sqrt(x * y) : 0
}
const sayings = new Map<string, Creed>()
/** How a person's convictions sit with an institution, read from its name like any other saying. */
export function leaning(p: Person, name: string, on: boolean) {
  if (!p.creed) return 0
  let tenets = sayings.get(name)
  if (!tenets) sayings.set(name, (tenets = read(name).tenets))
  return agreement(p.creed, tenets) * (on ? 1 : -1)
}
/** Two towns' faiths compared. One where nothing is known, as between strangers. */
export function rift(w: World, v: Village, u: Village) {
  const find = (t: Village) => alive(w).find((s) => s.name === t.religion)
  const a = find(v),
    b = find(u)
  return a && b ? clamp(distance(a.creed, b.creed) / 0.45, 0, 1.5) : 1
}

export function doctrineDay(w: World) {
  if (!w.config.planet || w.day % 10 !== 5) return
  const towns = new Map<number, Person[]>()
  const flocks = new Map<number, Person[]>()
  for (const p of w.people) {
    if (!adult(p)) continue
    const list = towns.get(p.village)
    if (list) list.push(p)
    else towns.set(p.village, [p])
  }
  for (const v of w.villages) {
    const people = towns.get(v.id)
    if (people && !v.frozen) congregation(w, v, people)
  }
  if (!w.doctrine) return
  for (const p of w.people)
    if (p.sect !== undefined && adult(p)) {
      const list = flocks.get(p.sect)
      if (list) list.push(p)
      else flocks.set(p.sect, [p])
    }
  const phase = Math.floor(w.day / 10)
  for (const s of alive(w)) {
    const people = flocks.get(s.id) ?? []
    s.members = people.length
    s.peak = Math.max(s.peak, people.length)
    if (!people.length) {
      if (w.day - s.day > 30) {
        s.ended = w.day
        if (s.peak >= 4) log(w, 'society', `The ${s.name} died out with its last follower.`)
      }
      continue
    }
    let leader = people.find((p) => p.id === s.leader)
    if (!leader) {
      leader = people.reduce((a, b) => (standingOf(b) > standingOf(a) ? b : a))
      if (s.leader !== undefined && people.length >= 4)
        log(w, 'society', `${leader.name} now leads the ${s.name}.`, leader, leader.id)
      s.leader = leader.id
    }
    const home = w.villages.find((v) => v.id === leader.village)!
    if (home.frozen) continue
    if (home.culture?.scripture === s.name) s.scripture = true
    // Leaders speak every week to those who can hear them.
    for (const p of people)
      if (p !== leader && p.village === leader.village)
        toward(
          p.creed!,
          s.creed,
          0.02 * (s.scripture ? 1.6 : 1) * (0.5 + (leader.life?.sociability ?? 0.5))
        )
    if ((phase + s.id) % 3 === 0) {
      offerings(s, leader, people)
      const flock = people.filter((p) => p.village === home.id && gridDistance(w, p, home) < 24)
      if (flock.length >= 4) worship(w, s, home, flock)
    }
    if ((phase + s.id) % 6 === 1) reinterpret(w, s, leader, towns.get(home.id) ?? [])
    if ((phase + s.id) % 4 === 2) divide(w, s, people)
  }
  // Keep the record of faiths that mattered, and forget the smallest extinct ones.
  const past = w.doctrine.sects.filter((s) => s.ended !== undefined)
  if (past.length > 30) {
    const least = past.reduce((a, b) => (b.peak < a.peak ? b : a))
    w.doctrine.sects = w.doctrine.sects.filter((s) => s !== least)
  }
}

// ——— Powers ———
const local = (w: World, v: Village) =>
  alive(w)
    .map((s) => ({
      s,
      people: w.people.filter((p) => p.sect === s.id && p.village === v.id && adult(p) && p.creed),
    }))
    .filter(({ people }) => people.length)
    .sort((a, b) => b.people.length - a.people.length)
export const faithPowers: Power[] = [
  townPower('Unite the faiths', 2, ['Reconcile the faiths', 'Call a council of faiths'], (w, v) => {
    const list = local(w, v)
    if (list.length < 2) return 'This town does not have two faiths to unite.'
    return () => {
      const [first, ...rest] = list
      const all = list.flatMap((x) => x.people)
      toward(first.s.creed, average(all.map((p) => p.creed!)), 0.6)
      for (const { people } of rest)
        for (const p of people) {
          // Those too far from the compromise keep their own way.
          if (distance(p.creed!, first.s.creed) < 0.6) join(w, p, first.s, 'Our faiths became one.')
        }
      log(w, 'society', `The faiths of ${v.name} met under the ${first.s.name}.`, v)
    }
  }),
  townPower('Stir a schism', 2, ['Divide the faith', 'Split the faith'], (w, v) => {
    const [first] = local(w, v)
    if (!first || first.people.length < 6)
      return 'A faith here needs six followers before it can divide.'
    return () => {
      const list = first.people
        .filter((p) => p.id !== first.s.leader)
        .sort((a, b) => distance(b.creed!, first.s.creed) - distance(a.creed!, first.s.creed))
      const side = list.slice(0, Math.max(2, Math.floor(list.length / 3)))
      split(
        w,
        first.s,
        side.reduce((a, b) => (standingOf(b) > standingOf(a) ? b : a)),
        side
      )
    }
  }),
  townPower('Set the faith in writing', 2, ['Fix the doctrine in writing'], (w, v) => {
    const [first] = local(w, v)
    if (!first) return 'This town has no organized faith.'
    if (first.s.scripture) return 'This faith is already written down.'
    return () => {
      first.s.scripture = true
      if (v.culture && first.s.name === v.religion) v.culture.scripture = v.religion
    }
  }),
  {
    phrase: 'Release this prophet',
    aliases: ['Silence this prophet', 'End this calling'],
    scope: 'person',
    level: 2,
    check: ({ person }) => (person!.prophet ? undefined : 'Choose a prophet.'),
    apply: ({ w, person }) => {
      delete person!.prophet
      remember(w, person!, 'The voice fell silent, and I was free of the calling.')
    },
  },
]
