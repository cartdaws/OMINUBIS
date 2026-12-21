import {
  YEAR,
  clamp,
  hash,
  log,
  tile,
  worldDistance,
  type World,
  type Village,
  type Person,
  type Building,
} from './model'
import type { Context, Power } from './edict'
import { mouths, reserves } from './biology'
import { foundational, inquiry, ready } from './eras'
import { remember } from './life'
import { relation } from './politics'
import { intelligible } from './society'
import { traffic } from './territory'

type Rite = 'Harvest feast' | 'Vigil' | 'Days of prayer' | 'Debate' | 'Craft fair'
export type Culture = {
  school?: boolean
  archive?: boolean
  sealed?: boolean
  teacher?: number
  scripture?: string
  tradition?: Rite
  books: string[]
  lost: string[]
  lessons: number
  exchanges: number
  strain: number
  study: number
}

type Town = { w: World; v: Village; c: Culture; people: Person[]; sites: Building[] }
function town(w: World, v: Village, people: Person[], sites: Building[]): Town {
  return {
    w,
    v,
    people,
    sites,
    c: v.culture ?? { books: [], lost: [], lessons: 0, exchanges: 0, strain: 0, study: 0 },
  }
}
const active = (p: Person) => !p.frozen && p.health > 0
const locals = (w: World, v: Village) => w.people.filter((p) => p.village === v.id && active(p))
const completed = (w: World, v: Village) =>
  w.buildings.filter((b) => b.village === v.id && b.progress === 1)
const has = (t: Town, k: Building['kind']) => t.sites.some((b) => b.kind === k)
const knows = (t: Town, k: string) => t.v.tech.includes(k)
const roll = (t: Town, k: string) => hash([t.w.config.seed, t.v.id, t.w.day, k].join('/')) / 4294967296
const believers = (t: Town) => t.people.filter((p) => p.faith > 15 || p.prophet)
const practicing = (v: Village) => v.religion !== 'None' && v.religion !== 'Free thinkers'
const adjust = (p: Person, n: number) => {
  p.faith = clamp(p.faith + n, -100, 100)
}
const livingTeacher = (p: Person) => p.age >= 14 * YEAR && p.health >= 35 && p.hunger < 50
const scribes = (t: Town) => t.c.archive && knows(t, 'Writing')
function record(t: Town) {
  const { v, c } = t
  c.lost = c.lost.filter((k) => !v.tech.includes(k))
  if (scribes(t)) for (const tech of v.tech) if (!c.books.includes(tech)) c.books.push(tech)
}
function reveal(t: Town, k: string, reason: string) {
  t.v.tech.push(k)
  record(t)
  log(t.w, 'discovery', t.v.name + ' learned ' + k + ' ' + reason + '.', t.v)
}
function lose(t: Town, k: string) {
  t.v.tech = t.v.tech.filter((x) => x !== k)
  if (!t.c.lost.includes(k)) t.c.lost.push(k)
}
function teacher(t: Town) {
  const available = t.people.filter((p) => p.life && livingTeacher(p))
  const skill = (p: Person) => Math.max(0, ...Object.values(p.life!.skills)) + 0.25 * p.life!.curiosity
  return (
    available.find((p) => p.id === t.c.teacher) ??
    available.reduce<Person | undefined>(
      (best, p) => (!best || skill(p) > skill(best) ? p : best),
      undefined
    )
  )
}
// Apprentices can only learn a skill their teacher already knows better.
function lessons(t: Town, teach: Person, group: Person[], intensity: number) {
  const skills = Object.entries(teach.life!.skills)
  for (const pupil of group) {
    const life = pupil.life
    if (!life || pupil === teach || pupil.age < 5 * YEAR || pupil.hunger > 55) continue
    let lesson = '',
      gap = 0
    for (const [k, value] of skills) {
      const gain = value - (life.skills[k] ?? 0)
      if (gain > gap) {
        gap = gain
        lesson = k
      }
    }
    if (gap < 0.02) continue
    const old = life.skills[lesson] ?? 0
    life.skills[lesson] = clamp(old + gap * intensity * (0.5 + 0.5 * life.curiosity))
    ++t.c.lessons
    if (old < 0.25 && life.skills[lesson] >= 0.25)
      remember(t.w, pupil, teach.name + ' taught me the work of a ' + lesson.toLowerCase() + '.')
  }
}
function feast(t: Town) {
  for (const p of t.people) {
    const ration = Math.min(t.v.food, p.hunger / 20, 1)
    t.v.food -= ration
    if (t.v.flow?.day === t.w.day) t.v.flow.meals += ration
    p.hunger = clamp(p.hunger - 20 * ration, 0, 100)
  }
}
function rite(t: Town, k: Rite) {
  const { w, v, people, c } = t
  switch (k) {
    case 'Harvest feast':
      if (v.food > mouths(w, people)) feast(t)
      break
    case 'Craft fair':
      for (const mentor of people
        .filter(livingTeacher)
        .filter((p) => p.life)
        .slice(0, 4))
        lessons(t, mentor, people, 0.15)
      break
    case 'Vigil':
      for (const p of people) if (p.life?.grief) p.life.grief = Math.max(0, p.life.grief - 8)
      break
    case 'Debate': {
      const center = people.reduce((sum, p) => sum + p.faith, 0) / people.length
      for (const p of people) adjust(p, (center - p.faith) * 0.4 * (p.life?.empathy ?? 0.5))
      break
    }
    case 'Days of prayer':
      for (const p of people) adjust(p, p.trait === 'Skeptical' ? -2 : p.trait === 'Devout' ? 5 : 1)
      break
  }
  if (c.tradition !== k) {
    c.tradition = k
    log(t.w, 'society', v.name + ' adopted a seasonal custom · ' + k + '.', v)
  }
}

function evolve(t: Town) {
  const { v, w, c, people } = t,
    n = people.length
  const faithful = believers(t),
    dissenters = people.filter((p) => p.faith < -15)
  if (n >= 5 && roll(t, 'rites') < 0.4) {
    if (people.some((p) => p.life?.grief)) rite(t, 'Vigil')
    else if (faithful.length > n * 0.25 && dissenters.length > n * 0.25) rite(t, 'Debate')
    else if (faithful.length > n * 0.6 && has(t, 'Temple')) rite(t, 'Days of prayer')
    else if (has(t, 'Workshop') && c.school) rite(t, 'Craft fair')
    else if (v.food > 15 * mouths(w, people) && has(t, 'Farm')) rite(t, 'Harvest feast')
    else if (c.tradition) rite(t, c.tradition)
  } else if (c.tradition) rite(t, c.tradition)
  const preacher = people.find((p) => p.prophet) ?? faithful.find((p) => p.job === 'Priest')
  if (preacher && !practicing(v) && faithful.length > n * 0.5) {
    v.religion = 'Path of ' + preacher.name
    log(
      w,
      'society',
      preacher.name + ' brought a congregation together in ' + v.name + '.',
      v,
      preacher.id
    )
  }
  if (practicing(v) && preacher) {
    for (const p of people) {
      if (p === preacher) continue
      const trust = p.trait === 'Skeptical' ? -0.15 : (p.life?.sociability ?? 0.5)
      adjust(p, (preacher.faith - p.faith) * 0.04 * trust)
    }
  }
  if (c.scripture === v.religion && knows(t, 'Writing')) for (const p of faithful) adjust(p, 1.5)
}

// Study depends on safety, free time, and contact with literate teachers.
// New methods supplement the seven basic discoveries in civ.ts.
function study(t: Town) {
  const { c, v, people } = t,
    n = people.length
  const mentor = teacher(t)
  if (!mentor) return
  const interest = people.reduce((s, p) => s + (p.life?.curiosity ?? 0), 0) / n
  const school = c.school ? 1 : 0
  // Towns where many adults must search for food have fewer hours for study.
  const leisure = clamp(0.4 + (1.4 * inquiry(people)) / Math.max(1, n * interest), 0.4, 1.6)
  c.study +=
    (0.1 + interest) *
    leisure *
    (0.5 + school * 0.55 + (knows(t, 'Writing') ? 0.3 : 0)) *
    clamp(v.stability / 70) *
    clamp(reserves(v.food, mouths(t.w, people)) / 5)
  if (c.study < 1) return
  c.study = 1
  const choices: [string, boolean, string][] = [
    [
      'Sanitation',
      t.w.disease && has(t, 'Well') && people.some((p) => p.health < 90),
      'to care for the sick',
    ],
    ['Composting', has(t, 'Farm') && !!v.flow?.spoiled, 'to nourish fields with spoiled grain'],
    [
      'Writing',
      n >= 8 && (has(t, 'Market') || has(t, 'Temple') || !!school),
      'to keep communal records',
    ],
    ['Cartography', t.w.villages.length > 1 && has(t, 'Market'), 'to find distant trading partners'],
    ['Printing', knows(t, 'Writing') && has(t, 'Workshop') && !!school, 'to make books for students'],
  ]
  const choicesNow = choices.filter(([k, ready]) => ready && !knows(t, k))
  if (!choicesNow.length || roll(t, 'idea') > 0.18 + interest * 0.2) return
  const [k, , why] = choicesNow[Math.floor(roll(t, 'choice') * choicesNow.length)]
  reveal(t, k, why)
  remember(t.w, mentor, 'Helped discover ' + k + '.')
  c.study = 0
}

function share(to: Town, from: Village, subject: string) {
  reveal(to, subject, 'from the people of ' + from.name)
  ++to.c.exchanges
  traffic(to.w, from, to.v, 1)
}

function exchange(t: Town, neighbors: Town[]) {
  if (t.c.sealed) return
  for (const source of neighbors) {
    // Scholars cannot cross a battle line.
    if (t === source || source.c.sealed || relation(t.v, source.v) === 'War') continue
    const subject = source.v.tech.find((k) => !knows(t, k) && ready(t.v, k))
    if (!subject) continue
    const reach = knows(t, 'Cartography') || knows(source, 'Cartography') ? 90 : 38
    const distance = worldDistance(t.w, source.v, t.v)
    if (distance > reach) continue
    const market = has(t, 'Market') && has(source, 'Market')
    const chance =
      (((market ? 0.26 : 0.08) * (knows(source, 'Printing') ? 1.8 : 1)) / (1 + distance / reach)) *
      (0.4 + 0.6 * intelligible(source.v, t.v))
    if (roll(t, 'visit' + source.v.id) < chance) {
      share(t, source.v, subject)
      break
    }
  }
}

function sustain(t: Town) {
  const { v, c, people } = t
  record(t)
  const crisis = v.food < 1.5 * mouths(t.w, people) || v.stability < 25
  c.strain = Math.max(0, c.strain + (crisis ? 1 : -1))
  if (c.strain >= 6) {
    const fragile = v.tech.filter((k) => !c.books.includes(k) && !foundational(v, k))
    if (fragile.length) {
      const k = fragile[Math.floor(roll(t, 'loss') * fragile.length)]
      lose(t, k)
      log(t.w, 'discovery', v.name + ' lost the practice of ' + k + ' after prolonged hardship.', v)
    }
    c.strain = 0
  }
  if (knows(t, 'Sanitation') && has(t, 'Well') && t.w.disease)
    for (const p of people) if (p.hunger < 40) p.health = clamp(p.health + 2, 0, 100)
  if (knows(t, 'Composting') && v.flow?.spoiled) {
    const fields = t.sites.filter((b) => b.kind === 'Farm')
    for (const b of fields) {
      const soil = tile(t.w, b)
      if (soil) soil.fertility = clamp(soil.fertility + 0.01 * clamp(v.flow.spoiled / fields.length))
    }
  }
  if (c.school) {
    const mentor = teacher(t)
    if (mentor) {
      c.teacher = mentor.id
      lessons(t, mentor, people, knows(t, 'Printing') ? 0.17 : 0.09)
    } else delete c.teacher
  } else if (has(t, 'Workshop') && people.length >= 8 && v.stability > 65 && roll(t, 'school') < 0.06) {
    c.school = true
    log(t.w, 'society', v.name + ' opened a school beside the workshop.', v)
  }
}

export function cultureDay(w: World) {
  if (w.day % 10) return
  const towns: Town[] = []
  for (const v of w.villages) {
    if (v.frozen) continue
    const people = locals(w, v)
    if (!people.length) continue
    const t = town(w, v, people, completed(w, v))
    v.culture = t.c
    sustain(t)
    study(t)
    if (w.day % (YEAR / 4) === 0) evolve(t)
    towns.push(t)
  }
  if (w.day % (YEAR / 4) === 0) for (const t of towns) exchange(t, towns)
}

type Effect = string | (() => void)
function power(
  phrase: string,
  level: Power['level'],
  resolve: (t: Town, p?: Person) => Effect,
  aliases: string[] = [],
  scope: Power['scope'] = 'village'
): Power {
  function prepare({ w, village, person }: Context): Effect {
    const v = scope === 'person' ? w.villages.find((v) => v.id === person?.village) : village
    if (!v || v.frozen) return 'Choose a village where time is running.'
    const people = locals(w, v)
    if (!people.length) return 'No active residents here.'
    if (scope === 'person' && (!person || !people.includes(person)))
      return 'Choose a living resident outside stasis.'
    const t = town(w, v, people, completed(w, v))
    const result = resolve(t, person)
    return typeof result === 'string'
      ? result
      : () => {
          v.culture = t.c
          result()
        }
  }
  return {
    phrase,
    level,
    scope,
    aliases,
    check(ctx) {
      const r = prepare(ctx)
      return typeof r === 'string' ? r : undefined
    },
    apply(ctx) {
      const r = prepare(ctx)
      if (typeof r === 'string') throw Error(r)
      r()
    },
  }
}

function teaching(phrase: string, topic: string, level: Power['level'], ...aliases: string[]) {
  return power(
    phrase,
    level,
    (t) =>
      knows(t, topic)
        ? 'This community already knows ' + topic + '.'
        : () => reveal(t, topic, 'by divine instruction'),
    aliases
  )
}
function custom(phrase: string, k: Rite) {
  return power(phrase, 1, (t) =>
    t.c.tradition === k ? 'This is already the seasonal custom.' : () => rite(t, k)
  )
}
function neighbor(t: Town, eligible: (v: Village) => boolean) {
  const { w, v } = t
  return w.villages
    .filter((b) => b !== v && !b.frozen && eligible(b) && locals(w, b).length)
    .sort((a, b) => worldDistance(w, a, v) - worldDistance(w, b, v))[0]
}
export const culturePowers: Power[] = [
  teaching('Teach agriculture', 'Agriculture', 1, 'Teach farming'),
  teaching('Domesticate livestock', 'Husbandry', 1, 'Teach husbandry'),
  teaching('Reveal medicinal herbs', 'Herbalism', 1, 'Teach herbalism'),
  teaching('Teach irrigation', 'Irrigation', 1),
  teaching('Teach grain milling', 'Milling', 1, 'Teach milling'),
  teaching('Teach masonry', 'Masonry', 1),
  teaching('Reveal metallurgy', 'Metallurgy', 2, 'Teach metallurgy'),
  teaching('Invent writing', 'Writing', 1, 'Teach writing'),
  teaching('Teach composting', 'Composting', 1),
  teaching('Teach sanitation', 'Sanitation', 1),
  teaching('Teach cartography', 'Cartography', 2, 'Teach mapmaking'),
  teaching('Invent the printing press', 'Printing', 2, 'Teach printing'),
  custom('Establish a harvest feast', 'Harvest feast'),
  custom('Begin a mourning vigil', 'Vigil'),
  custom('Call for days of prayer', 'Days of prayer'),
  custom('Start a public debate', 'Debate'),
  custom('Establish a craft fair', 'Craft fair'),
  power(
    'Open a school',
    1,
    ({ c }) =>
      c.school
        ? 'The school is already open.'
        : () => {
            c.school = true
          },
    ['Found a school', 'Establish a school']
  ),
  power(
    'Name a teacher',
    1,
    ({ c, w }, p) => {
      if (!p?.life || !livingTeacher(p)) return 'Choose a healthy adult who has eaten.'
      if (c.teacher === p.id) return 'This person is already teaching.'
      return () => {
        c.teacher = p.id
        c.school = true
        remember(w, p, 'I was chosen to teach our school.')
      }
    },
    ['Choose a teacher'],
    'person'
  ),
  power(
    'Build an archive',
    2,
    (t) =>
      t.c.archive
        ? 'An archive already exists.'
        : () => {
            t.c.archive = true
            if (!knows(t, 'Writing')) reveal(t, 'Writing', 'to preserve their methods')
            record(t)
          },
    ['Found a library', 'Open a library']
  ),
  power('Burn the books', 2, ({ c }) =>
    !c.books.length
      ? 'No books to burn.'
      : () => {
          c.books = []
          delete c.archive
          delete c.scripture
        }
  ),
  power(
    'Erase all local knowledge',
    3,
    (t) =>
      !t.v.tech.length
        ? 'No discoveries to erase.'
        : () => {
            record(t)
            for (const k of [...t.v.tech]) lose(t, k)
          },
    ['Forget all technology', 'Erase local knowledge']
  ),
  power('Restore lost knowledge', 2, (t) => {
    const missing = t.c.books.filter((k) => !knows(t, k))
    if (!missing.length) return 'No forgotten knowledge survives in the archive.'
    return () => {
      for (const k of missing) reveal(t, k, 'from surviving records')
    }
  }),
  power('Seal the borders to scholars', 2, ({ c }) =>
    c.sealed
      ? 'Scholars are already barred.'
      : () => {
          c.sealed = true
        }
  ),
  power(
    'Welcome visiting scholars',
    1,
    (t) => {
      const source = neighbor(
        t,
        (v) => !v.culture?.sealed && v.tech.some((k) => !knows(t, k) && ready(t.v, k))
      )
      if (!source && !t.c.sealed) return 'No other community can teach a new discovery.'
      return () => {
        t.c.sealed = false
        if (source)
          share(
            t,
            source,
            source.tech.find((k) => !knows(t, k) && ready(t.v, k))!
          )
      }
    },
    ['Summon scholars']
  ),
  power(
    'Found a religion',
    2,
    (t) => {
      const founder =
        t.people.find((p) => p.prophet) ?? t.people.reduce((a, b) => (a.faith > b.faith ? a : b))
      const name = 'Fellowship of ' + founder.name
      if (t.v.religion === name) return 'This fellowship already exists.'
      return () => {
        t.v.religion = name
        founder.prophet = true
        adjust(founder, 30)
        remember(t.w, founder, 'I founded the ' + name + '.')
      }
    },
    ['Start a religion']
  ),
  power(
    'Write a sacred text',
    2,
    (t) => {
      if (!practicing(t.v)) return 'A local faith is needed first.'
      if (t.c.scripture === t.v.religion) return 'This faith has a sacred text.'
      return () => {
        if (!knows(t, 'Writing')) reveal(t, 'Writing', 'to set down sacred texts')
        t.c.scripture = t.v.religion
      }
    },
    ['Create scripture']
  ),
  power('Send missionaries', 2, (t) => {
    if (!practicing(t.v) || !believers(t).length) return 'No believers can represent an organized faith.'
    const destination = neighbor(t, (v) => v.religion !== t.v.religion)
    if (!destination) return 'No other settlement has a different faith.'
    return () => {
      const hosts = locals(t.w, destination)
      for (const p of hosts) {
        adjust(p, p.trait === 'Skeptical' ? -4 : p.trait === 'Devout' ? 10 : 3)
        remember(t.w, p, 'Heard missionaries from ' + t.v.name + '.')
      }
      if (!practicing(destination) && hosts.filter((p) => p.faith > 15).length > hosts.length / 2)
        destination.religion = t.v.religion
      log(
        t.w,
        'society',
        destination.name + ' received missionaries from ' + t.v.name + '.',
        destination
      )
    }
  }),
]
function escape(value: unknown) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
export function reportCulture(w: World, v: Village): string {
  const c = v.culture
  if (!c) return ''
  const row = (label: string, value: unknown) =>
    '<div class="row"><span>' + label + '</span><b>' + escape(value) + '</b></div>'
  const teacher = w.people.find((p) => p.id === c.teacher && p.village === v.id && active(p))
  const people = locals(w, v)
  return (
    '<h3>Culture</h3>' +
    row('Seasonal custom', c.tradition ?? 'None') +
    row('School', !c.school ? 'None' : (teacher?.name ?? 'Awaiting a teacher')) +
    row('Lessons given', c.lessons) +
    row('Knowledge exchange', c.sealed ? 'Sealed' : c.exchanges + ' discoveries') +
    row('Archive', c.archive ? c.books.length + ' records' : 'None') +
    row(
      'Believers · doubters',
      people.filter((p) => p.faith > 15).length + ' · ' + people.filter((p) => p.faith < -15).length
    ) +
    (c.scripture ? row('Scripture', c.scripture) : '') +
    (c.lost.length ? row('Forgotten', c.lost.join(', ')) : '')
  )
}
