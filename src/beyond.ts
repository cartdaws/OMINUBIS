import { clamp, hash, YEAR, type Person, type World } from './model'
import type { Power } from './edict'
import { remember } from './life'

// What happens after death, if you decide that anything does. The rules here are the
// universe's own: which realm a soul goes to, whether it returns in a newborn, and whether
// it can reach the living. Residents never read these rules. They hold their own beliefs
// about death, which change only through what they live through: a dream of someone they
// lost, a priest who heard a voice, a child who remembers another life, or talk with
// neighbours. All chance here comes from hashes, so the world's own luck is untouched.

export type Who = 'everyone' | 'faithful' | 'faithless' | 'merciful' | 'cruel'
export type Mood = 'paradise' | 'quiet' | 'torment'
export type Realm = { id: number; name: string; mood: Mood; who: Who; souls: number; opened: number }
export type Beyond = {
  realms: Realm[]
  /** Souls return in newborns after a while, remembering their past life or not. */
  return?: { memory: boolean; after: number }
  /** How the dead reach the living. */
  voice?: 'dreams' | 'priests'
  /** Souls waiting to be born again, and the day each may return. */
  waiting: { id: number; due: number }[]
  reborn: number
  dreams: number
  nextRealm: number
}
/** Residents' beliefs, from 0 to 1: that something survives death, that the dead are judged, that they return. */
export type Belief = [survive: number, judged: number, returns: number]

const names: Record<Mood, string[]> = {
  paradise: ['Elysium', 'The Bright Fields', 'Avalon', 'The Garden', 'The Summerland'],
  quiet: ['Asphodel', 'The Grey Shore', 'The Long Hall', 'The Still Water', 'The Hollow Hills'],
  torment: ['The Pit', 'The Ashen Deep', 'Tartarus', 'The Burning Marsh', 'The Cold Below'],
}
const whoLabel: Record<Who, string> = {
  everyone: 'everyone',
  faithful: 'those who held you in high regard',
  faithless: 'those who thought little of you',
  merciful: 'the merciful',
  cruel: 'the severe and cruel',
}
const draw = (...parts: (string | number)[]) => hash(parts.join(':')) / 4294967296

export const beyondOf = (w: World): Beyond =>
  (w.beyond ??= { realms: [], waiting: [], reborn: 0, dreams: 0, nextRealm: 1 })

/** Does a soul answer to a realm? Judgment reads how the person lived, at death. */
export function answers(p: Person, who: Who) {
  if (who === 'everyone') return true
  if (who === 'faithful') return p.faith >= 30
  if (who === 'faithless') return p.faith <= -10
  const mercy = p.creed?.[0] ?? 0
  return who === 'merciful' ? mercy >= 0.25 : mercy <= -0.25
}
/** Realms are tried from the most particular to the most general. */
const order = (r: Realm) => (r.who === 'everyone' ? 1 : 0)
export function realmFor(w: World, p: Person) {
  const realms = [...(w.beyond?.realms ?? [])].sort((a, b) => order(a) - order(b) || a.id - b.id)
  return realms.find((r) => answers(p, r.who))
}
export const judged = (b?: Beyond) => !!b?.realms.some((r) => r.who !== 'everyone')

/** A soul arrives. Called at each death while the afterlife is open. */
export function receive(w: World, p: Person) {
  const b = w.beyond
  p.soul ??= p.id
  p.died ??= w.day
  if (!b) return
  const realm = realmFor(w, p)
  if (realm) {
    p.realm = realm.id
    realm.souls++
  }
  if (b.return) b.waiting.push({ id: p.id, due: w.day + b.return.after })
}

/** What a resident believes about death. Unformed beliefs come from temperament and faith. */
export function beliefOf(p: Person): Belief {
  if (p.beyond) return p.beyond
  return [
    clamp(0.2 + 0.45 * draw('survive', p.id) + p.faith / 400, 0, 1),
    clamp(0.15 + 0.55 * draw('judged', p.id), 0, 1),
    clamp(0.05 + 0.4 * draw('returns', p.id), 0, 1),
  ]
}
function shift(p: Person, toward: Partial<Record<0 | 1 | 2, number>>, rate: number) {
  const b = [...beliefOf(p)] as Belief
  for (const [i, target] of Object.entries(toward)) b[+i] = clamp(b[+i] + (target! - b[+i]) * rate, 0, 1)
  p.beyond = b.map((x) => Math.round(x * 1000) / 1000) as Belief
}
/** Talk carries beliefs about death, slowly, as it carries faith. */
export function talkOfDeath(p: Person, q: Person, rate: number) {
  if (!p.beyond && !q.beyond) return
  const theirs = beliefOf(q)
  shift(p, { 0: theirs[0], 1: theirs[1], 2: theirs[2] }, rate)
}
/** A child begins with something of what the parents believe. */
export function inherit(child: Person, parents: Person[]) {
  const known = parents.filter((x) => x.beyond)
  if (!known.length) return
  const mean = [0, 1, 2].map((i) => known.reduce((s, x) => s + x.beyond![i], 0) / known.length)
  child.beyond = mean.map(
    (m, i) => Math.round(clamp(m + (draw('inherit', child.id, i) - 0.5) * 0.2, 0, 1) * 1000) / 1000
  ) as Belief
}
/** How much a loss hurts. Believing the dead live on softens it. */
export const solace = (p: Person) => 1 - 0.45 * beliefOf(p)[0]

/** Once a day: souls return in newborns and may reach the living. */
export function beyondDay(w: World) {
  const b = w.beyond
  if (!b || !w.afterlife) return
  if (b.return && b.waiting.length) rebirths(w, b)
  if (b.voice && w.souls.length && w.people.length) voices(w, b)
}

function rebirths(w: World, b: Beyond) {
  const frozen = new Set(w.villages.filter((v) => v.frozen).map((v) => v.id))
  const newborn = w.people.filter(
    (p) => p.age <= 1 && p.soul === undefined && !p.frozen && !frozen.has(p.village) && p.health > 0
  )
  if (!newborn.length) return
  const due = b.waiting.filter((x) => x.due <= w.day)
  for (const wait of due) {
    if (!newborn.length) break
    const soul = w.souls.find((s) => s.id === wait.id)
    b.waiting.splice(b.waiting.indexOf(wait), 1)
    if (!soul) continue
    const child = newborn.splice(Math.floor(draw('reborn', soul.id, w.day) * newborn.length), 1)[0]
    child.soul = soul.soul ?? soul.id
    child.past = [...(soul.past ?? []), soul.name]
    soul.reborn = child.id
    const realm = b.realms.find((r) => r.id === soul.realm)
    if (realm) realm.souls = Math.max(0, realm.souls - 1)
    b.reborn++
    if (!b.return!.memory) continue
    // A child who remembers carries something of the past life: its convictions and a little skill.
    remember(
      w,
      child,
      `Remembers being ${soul.name}, who died in Year ${Math.floor((soul.died ?? w.day) / YEAR) + 1}.`
    )
    if (soul.creed && child.creed)
      child.creed = child.creed.map((x, i) => Math.round((x * 0.4 + soul.creed![i] * 0.6) * 1000) / 1000)
    if (soul.life && child.life) {
      const best = Object.entries(soul.life.skills).sort((a, c) => c[1] - a[1])[0]
      if (best) child.life.skills[best[0]] = Math.max(child.life.skills[best[0]] ?? 0, best[1] * 0.3)
    }
    // The family hears the child speak of it, and wonders.
    for (const id of child.parents) {
      const parent = w.people.find((x) => x.id === id)
      if (!parent || parent.frozen) continue
      remember(w, parent, `${child.name} speaks of a life as ${soul.name}.`)
      shift(parent, { 0: 1, 2: 1 }, 0.5)
    }
    shift(child, { 0: 1, 2: 1 }, 0.8)
  }
}

function voices(w: World, b: Beyond) {
  const living = new Map(w.people.map((p) => [p.id, p]))
  const frozen = new Set(w.villages.filter((v) => v.frozen).map((v) => v.id))
  const awake = (p?: Person) => p && p.health > 0 && !p.frozen && !frozen.has(p.village)
  // Recent dead are the likeliest to reach someone.
  const recent = w.souls.filter((s) => s.reborn === undefined && w.day - (s.died ?? 0) < 20 * YEAR)
  const priests = w.people.filter((p) => p.job === 'Priest' && awake(p))
  for (const soul of recent) {
    if (draw('voice', soul.id, w.day) > 0.02) continue
    const realm = b.realms.find((r) => r.id === soul.realm)
    const where = !realm
      ? 'with no realm to go to'
      : realm.mood === 'paradise'
        ? 'at peace in ' + realm.name
        : realm.mood === 'torment'
          ? 'suffering in ' + realm.name
          : 'resting in ' + realm.name
    const truth: Partial<Record<0 | 1 | 2, number>> = { 0: 1, 1: judged(b) ? 1 : 0 }
    if (b.voice === 'dreams') {
      // Someone who loved them, if anyone is left.
      const close = [
        soul.partner,
        ...soul.parents,
        ...(soul.life?.children ?? []),
        ...(soul.life?.bonds ?? []).filter((x) => x.affinity >= 25).map((x) => x.id),
      ]
      const target = close.map((id) => (id === undefined ? undefined : living.get(id))).find(awake)
      if (!target) continue
      remember(w, target, `Dreamed of ${soul.name}, ${where}.`)
      shift(target, truth, 0.45)
      if (target.life?.grief && target.life.focus === soul.id)
        target.life.grief = Math.round(target.life.grief * solace(target))
      b.dreams++
    } else {
      const priest =
        priests.find((p) => p.village === soul.village) ??
        priests[Math.floor(draw('priest', soul.id, w.day) * priests.length)]
      if (!priest) continue
      remember(w, priest, `Heard the voice of ${soul.name}, ${where}.`)
      shift(priest, truth, 0.45)
      // The priest tells the town, who believe it less than the priest does.
      for (const p of w.people)
        if (p.village === priest.village && p !== priest && awake(p)) shift(p, truth, 0.06)
      b.dreams++
    }
  }
}

// ——— Powers ———

const opened = (w: World) =>
  !w.afterlife ? 'Establish an afterlife first, so there are souls to keep.' : undefined
function realm(phrase: string, aliases: string[], mood: Mood, who: Who): Power {
  return {
    phrase,
    aliases,
    scope: 'world',
    level: 3,
    check: ({ w }) =>
      opened(w) ??
      (w.beyond?.realms.some((r) => r.mood === mood && r.who === who)
        ? 'That realm already exists.'
        : undefined),
    describe: ({ w }) => {
      const b = w.beyond
      const n = (b?.realms.filter((r) => r.mood === mood).length ?? 0) % names[mood].length
      return `Opens ${names[mood][n]}, ${mood === 'paradise' ? 'a paradise' : mood === 'torment' ? 'a place of torment' : 'a quiet realm'} for ${whoLabel[who]}. Souls already kept stay where they are. Nobody alive is told.`
    },
    apply: ({ w }) => {
      const b = beyondOf(w)
      const n = b.realms.filter((r) => r.mood === mood).length % names[mood].length
      b.realms.push({ id: b.nextRealm++, name: names[mood][n], mood, who, souls: 0, opened: w.day })
    },
  }
}
const law = (
  phrase: string,
  aliases: string[],
  check: (w: World, b?: Beyond) => string | undefined,
  apply: (w: World, b: Beyond) => void
): Power => ({
  phrase,
  aliases,
  scope: 'world',
  level: 3,
  check: ({ w }) => opened(w) ?? check(w, w.beyond),
  apply: ({ w }) => apply(w, beyondOf(w)),
})

export const beyondPowers: Power[] = [
  realm(
    'Open a paradise for the faithful',
    ['Create a heaven for the faithful', 'Make a heaven for believers'],
    'paradise',
    'faithful'
  ),
  realm(
    'Open a paradise for everyone',
    ['Create a heaven for everyone', 'Create a heaven', 'Make a heaven'],
    'paradise',
    'everyone'
  ),
  realm(
    'Open a paradise for the merciful',
    ['Create a heaven for the merciful'],
    'paradise',
    'merciful'
  ),
  realm(
    'Open a place of torment for the faithless',
    ['Create a hell for the faithless', 'Create a hell', 'Make a hell'],
    'torment',
    'faithless'
  ),
  realm('Open a place of torment for the cruel', ['Create a hell for the cruel'], 'torment', 'cruel'),
  realm(
    'Open a quiet realm for everyone',
    ['Create a limbo', 'Create an underworld', 'Make an underworld'],
    'quiet',
    'everyone'
  ),
  law(
    'Close every realm',
    ['Remove the realms', 'Destroy heaven and hell'],
    (_, b) => (b?.realms.length ? undefined : 'There are no realms to close.'),
    (w, b) => {
      b.realms = []
      for (const s of w.souls) delete s.realm
    }
  ),
  law(
    'Let the dead return',
    ['Allow reincarnation', 'Enable reincarnation', 'Reincarnate the dead'],
    (_, b) => (b?.return && !b.return.memory ? 'The dead already return.' : undefined),
    (w, b) => {
      b.return = { memory: false, after: YEAR }
      queue(w, b)
    }
  ),
  law(
    'Let the dead return remembering',
    ['Reincarnation with memories', 'Let the dead remember past lives'],
    (_, b) => (b?.return?.memory ? 'The dead already return remembering.' : undefined),
    (w, b) => {
      b.return = { memory: true, after: YEAR }
      queue(w, b)
    }
  ),
  law(
    'Stop the dead returning',
    ['End reincarnation', 'Stop reincarnation'],
    (_, b) => (b?.return ? undefined : 'The dead do not return now.'),
    (_, b) => {
      delete b.return
      b.waiting = []
    }
  ),
  law(
    'Let the dead speak in dreams',
    ['Let the dead visit dreams', 'Allow the dead to speak in dreams'],
    (_, b) => (b?.voice === 'dreams' ? 'The dead already speak in dreams.' : undefined),
    (_, b) => void (b.voice = 'dreams')
  ),
  law(
    'Let the dead speak through priests',
    ['Let priests hear the dead'],
    (_, b) => (b?.voice === 'priests' ? 'Priests already hear the dead.' : undefined),
    (_, b) => void (b.voice = 'priests')
  ),
  law(
    'Silence the dead',
    ['Stop the dead speaking'],
    (_, b) => (b?.voice ? undefined : 'The dead are silent already.'),
    (_, b) => void delete b.voice
  ),
]
/** Souls already kept may return too, from now. */
function queue(w: World, b: Beyond) {
  const waiting = new Set(b.waiting.map((x) => x.id))
  for (const s of w.souls)
    if (s.reborn === undefined && !waiting.has(s.id))
      b.waiting.push({ id: s.id, due: w.day + b.return!.after })
}
