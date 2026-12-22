import { YEAR, clamp, hash, wrap, type Person, type World } from './model'
import { gridDistance } from './civ'
import { discuss, estranged } from './doctrine'
import { rumor } from './presence'
import { solace } from './beyond'

export interface Life {
  mood: string
  ambition: string
  preference: string
  empathy: number
  curiosity: number
  sociability: number
  skills: Record<string, number>
  bonds: { id: number; affinity: number }[]
  grief: number
  focus?: number
  // Kinship is durable even after a weak social connection fades.
  children: number[]
  heardThrough: number
  knownDeaths: number
}

const ambitions: Record<string, string> = {
  Forager: 'Find the richest gathering grounds',
  Farmer: 'Keep the granary full through winter',
  Builder: 'Give every family a home',
  Woodcutter: 'Stock the village with timber',
  Priest: 'Bring neighbors together in prayer',
  Scholar: 'Understand how the world works',
  Healer: 'Learn to heal the sick',
  Artisan: 'Master a craft and teach others',
}

/** Stable per-person variation, independent of the weather and simulation random stream. */
export function beginLife(w: World, p: Person): Life {
  const sample = (key: string) => hash(p.id + '/' + w.config.seed + '/' + key) / 4294967296
  const empathy = clamp(sample('care') * 0.9 + (p.trait === 'Gentle' ? 0.35 : 0))
  const curiosity = clamp(sample('learn') * 0.9 + (p.trait === 'Curious' ? 0.35 : 0))
  const sociability = clamp(sample('speak') * 0.9 + (p.trait === 'Bold' ? 0.25 : 0))
  const preference =
    p.trait === 'Devout'
      ? 'Priest'
      : empathy > 0.78
        ? 'Healer'
        : curiosity > 0.76
          ? w.config.planet && sample('study') < 0.5
            ? 'Scholar'
            : 'Artisan'
          : p.trait === 'Industrious'
            ? 'Builder'
            : ['Farmer', 'Woodcutter', 'Forager', 'Builder'][Math.floor(sample('work') * 4)]
  return {
    mood: 'Hopeful',
    ambition: ambitions[preference],
    preference,
    empathy,
    curiosity,
    sociability,
    skills: {},
    bonds: [],
    grief: 0,
    children: [],
    knownDeaths: w.deaths,
    heardThrough: w.day,
  }
}

export function remember(w: World, p: Person, text: string) {
  p.memories.unshift('Year ' + (1 + Math.floor(w.day / YEAR)) + ' · ' + text)
  // Retain the original birth / founding record alongside recent memories.
  if (p.memories.length > 12) p.memories.splice(p.life ? 11 : 12, 1)
}

export function affinity(p: Person, id: number) {
  return p.life?.bonds.find((b) => b.id === id)?.affinity ?? 0
}

/** Directed, bounded social memory. Never overwrite the family tree to make room. */
function connect(w: World, p: Person, q: Person, change: number, kin = false) {
  const life = p.life
  if (!life) return
  life.focus = q.id
  let b = life.bonds.find((b) => b.id === q.id)
  if (!b) {
    if (life.bonds.length >= 12) {
      let replace = -1,
        least = Infinity
      life.bonds.forEach((edge, i) => {
        if (edge.id !== p.partner && Math.abs(edge.affinity) < least) {
          least = Math.abs(edge.affinity)
          replace = i
        }
      })
      if (!kin && least >= Math.abs(change)) return
      if (replace >= 0) life.bonds.splice(replace, 1)
    }
    b = { id: q.id, affinity: 0 }
    life.bonds.push(b)
  }
  const before = b.affinity
  b.affinity = clamp(before + change, -100, 100)
  if (kin) return
  if (before < 25 && b.affinity >= 25) remember(w, p, 'Became friends with ' + q.name + '.')
  if (before > -25 && b.affinity <= -25) remember(w, p, 'Fell out with ' + q.name + ' over our beliefs.')
}

/** People who share an occasion come to know each other a little. */
export const acquaint = (w: World, p: Person, q: Person, change: number) => {
  connect(w, p, q, change)
  connect(w, q, p, change)
}

export function bondFamily(w: World, p: Person, q: Person, child = false) {
  if (child) p.life?.children.push(q.id)
  if (!p.frozen) connect(w, p, q, 60, true)
  connect(w, q, p, 60, true)
}

/** Only scan personal ties after a death. A frozen observer receives news on waking. */
export function receiveNews(w: World, p: Person) {
  const life = p.life
  if (!life) return
  if (life.knownDeaths !== w.deaths) {
    const close = new Set([...p.parents, ...life.children])
    if (p.partner) close.add(p.partner)
    for (const b of life.bonds) if (b.affinity >= 25) close.add(b.id)
    for (const id of close) {
      const dead = w.dead[id]
      if (!dead) continue
      if (id === p.partner) delete p.partner
      if (dead.day <= life.heardThrough) continue
      // Believing the dead live on softens a loss.
      life.grief = Math.max(life.grief, Math.round((9 + life.empathy * 24) * solace(p)))
      p.faith = clamp(p.faith + (p.trait === 'Devout' ? 2 : -6 - 6 * life.empathy), -100, 100)
      life.focus = id
      remember(w, p, 'Lost ' + dead.name + '.')
    }
    life.bonds = life.bonds.filter((b) => !w.dead[b.id])
    life.knownDeaths = w.deaths
  }
  life.heardThrough = w.day
  if (p.hunger > 55) life.mood = 'Hungry'
  else if (p.health < 60) life.mood = 'Hurting'
  else if (life.grief) {
    life.mood = 'Grieving'
    const lost = life.focus && w.dead[life.focus]
    if (p.action !== 'Sleeping')
      p.thought = lost ? 'I miss ' + lost.name + '.' : 'I miss the ones we lost.'
  } else if (p.energy < 15) life.mood = 'Weary'
  else if (p.partner) life.mood = 'Loved'
  else if (life.sociability > 0.62 && !life.bonds.some((b) => b.affinity >= 25)) life.mood = 'Lonely'
  else if (p.job === life.preference) life.mood = 'Fulfilled'
  else life.mood = 'Content'
}

/** Practice has diminishing returns. A preferred role is learned more quickly. */
export function practice(w: World, p: Person, job: string) {
  const life = p.life
  if (!life) return 0
  const before = life.skills[job] ?? 0
  const after = clamp(
    before + (1 - before) * (0.003 + 0.003 * life.curiosity + (life.preference === job ? 0.003 : 0))
  )
  life.skills[job] = after
  if (before < 0.75 && after >= 0.75) remember(w, p, 'Became proficient as a ' + job.toLowerCase() + '.')
  return after
}

function learn(w: World, p: Person, q: Person) {
  const life = p.life!,
    job = q.job
  const prior = life.skills[job] ?? 0
  const lead = (q.life!.skills[job] ?? 0) - prior
  if (lead <= 0.05) return
  life.skills[job] = clamp(prior + lead * (0.025 + 0.12 * life.curiosity))
  if (!prior && lead > 0.25)
    remember(w, p, q.name + ' taught me the work of a ' + job.toLowerCase() + '.')
}

/** Quarterly role choices combine personal goals, past learning and available work. */
export function preferredRole(p: Person, available: string[], fallback: string) {
  const life = p.life!
  if (available.includes(life.preference)) return life.preference
  let result = fallback
  for (const job of available)
    if ((life.skills[job] ?? 0) > Math.max(0.2, life.skills[result] ?? 0)) result = job
  return result
}

/** Weigh personal calling and skill against how each occupation has gone for neighbors. */
export function chooseRole(
  p: Person,
  jobs: string[],
  fallback: string,
  returns?: Record<string, number>
) {
  if (!returns || !p.life) return preferredRole(p, jobs, fallback)
  const known = jobs.filter((job) => returns[job] !== undefined)
  const mean = known.reduce((sum, job) => sum + returns[job], 0) / (known.length || 1)
  const appeal = (job: string) =>
    (job === p.life!.preference ? 0.35 : 0) +
    0.3 * (p.life!.skills[job] ?? 0) +
    (job === fallback ? 0.1 : 0) +
    (job === 'Scholar' ? 0.25 * p.life!.curiosity : 0) +
    1.5 * ((returns[job] ?? mean) - mean)
  return jobs.reduce((a, b) => (appeal(b) > appeal(a) ? b : a), fallback)
}

const available = (p: Person) =>
  !p.frozen &&
  p.health > 0 &&
  p.action !== 'Sleeping' &&
  p.action !== 'Talking' &&
  p.action !== 'Helping' &&
  p.action !== 'Receiving care'

/** Four-tile spatial bins. A resident may visit their household or sample up to
 * two neighbors from each adjacent bin. Cost stays bounded in crowded camps. */
export function socialCircle(w: World, residents: Person[], ids: Map<number, Person>) {
  const columns = w.config.size / 4
  const cells = new Map<number, Person[]>()
  for (const p of residents) {
    if (!available(p)) continue
    const index = Math.floor(p.z / 4) * columns + Math.floor(p.x / 4)
    const list = cells.get(index)
    if (list) list.push(p)
    else cells.set(index, [p])
  }
  return function visit(p: Person) {
    const life = p.life
    if (!life || !available(p) || p.age < 6 * YEAR || p.hunger > 55 || p.health < 30) return
    const turn = Math.round(8 - 5 * life.sociability)
    if ((w.day + p.id) % turn) return
    const serial = Math.floor((w.day + p.id) / turn)
    let best = -Infinity,
      peer: Person | undefined
    const consider = (q: Person | undefined) => {
      if (!q || q === p || !q.life || !available(q) || q.village !== p.village) return
      const distance = gridDistance(w, p, q)
      if (distance > 3) return
      const need = q.health < 65 || q.hunger > 55 ? life.empathy * 4 : 0
      const score = need + affinity(p, q.id) / 100 - distance / 3
      if (score > best) {
        best = score
        peer = q
      }
    }
    if (serial % 2 === 0) {
      if (p.partner) consider(ids.get(p.partner))
      if (p.parents.length) consider(ids.get(p.parents[Math.floor(serial / 2) % p.parents.length]))
      if (life.children.length)
        consider(ids.get(life.children[Math.floor(serial / 2) % life.children.length]))
    }
    const x = Math.floor(p.x / 4),
      z = Math.floor(p.z / 4)
    for (let dz = -1; dz <= 1; ++dz)
      for (let dx = -1; dx <= 1; ++dx) {
        const list = cells.get((z + dz) * columns + wrap(x + dx, columns))
        if (!list) continue
        const start = (serial + p.id) % list.length
        consider(list[start])
        if (list.length > 1) consider(list[(start + 1) % list.length])
      }
    if (peer) interact(w, p, peer)
  }
}

/** Resolve one local interaction. Sharing transfers satiety point for point,
 * while nursing or comforting a neighbor costs the carer energy. */
export function interact(w: World, p: Person, q: Person) {
  const a = p.life!,
    b = q.life!
  const care =
    a.empathy + 0.12 * (p.creed?.[0] ?? 0) + affinity(p, q.id) / 150 + (p.job === 'Healer' ? 0.4 : 0)
  if (
    p.age >= 14 * YEAR &&
    p.energy >= 12 &&
    care > 0.58 &&
    p.health > 55 &&
    (q.health < 65 || q.hunger > 55 || b.grief > 0)
  ) {
    const food = q.hunger > 55 && p.hunger < 35
    if (food) {
      const gift = Math.min(15, q.hunger - 35, 45 - p.hunger)
      p.hunger += gift
      q.hunger -= gift
    } else if (q.health < 65) q.health += 1 + 3 * practice(w, p, 'Healer')
    else if (b.grief) b.grief = Math.max(0, b.grief - 3)
    else return
    p.energy -= 10
    p.action = 'Helping'
    q.action = 'Receiving care'
    p.thought = (food ? 'I can share my meal with ' : 'I can stay with ') + q.name + '.'
    q.thought = p.name + ' came when I needed someone.'
    b.mood = 'Grateful'
    if (affinity(q, p.id) < 25)
      remember(w, q, p.name + (food ? ' shared a meal with me.' : ' cared for me.'))
    connect(w, p, q, 5)
    connect(w, q, p, 18)
    return
  }
  if (q.age < 6 * YEAR || q.hunger > 55) return
  const gap = q.faith - p.faith
  // Colleagues can cooperate on a shared task despite a religious divide.
  // Proselytizing and prayer still bring disagreements into focus.
  const practical =
    !p.prophet &&
    !q.prophet &&
    p.action === q.action &&
    ['Gathering', 'Gathering wood', 'Building', 'Farming', 'Crafting', 'Healing', 'Playing'].includes(
      p.action
    )
  const conflict =
    !practical &&
    (Math.abs(gap) > 45 + 30 * Math.min(a.empathy, b.empathy) ||
      estranged(w, p, q) > 0.35 + 0.65 * Math.min(a.empathy, b.empathy))
  const feedback = (s: Life) => (conflict ? -18 + 12 * s.empathy : 6 + 6 * s.sociability)
  connect(w, p, q, feedback(a))
  connect(w, q, p, feedback(b))
  const persuasion = (x: Person, y: Person) =>
    (x.trait === 'Skeptical' ? 0.008 : 0.015 + x.life!.curiosity * 0.025) *
    (y.prophet ? 2 : 1) *
    (conflict ? -0.2 : 1)
  if (!practical) {
    p.faith = clamp(p.faith + gap * persuasion(p, q), -100, 100)
    q.faith = clamp(q.faith - gap * persuasion(q, p), -100, 100)
  }
  rumor(w, p, q)
  if (!practical) discuss(w, p, q, conflict)
  p.action = q.action = 'Talking'
  if (conflict) {
    a.mood = b.mood = 'Frustrated'
    p.thought = 'Why can’t ' + q.name + ' see what I see?'
    q.thought = 'I see the divine differently from ' + p.name + '.'
  } else {
    learn(w, p, q)
    learn(w, q, p)
    a.mood = b.mood = 'Engaged'
    p.thought = (p.partner === q.id ? 'I feel safe with ' : 'I like talking to ') + q.name + '.'
    q.thought = 'I have much in common with ' + p.name + '.'
  }
}
