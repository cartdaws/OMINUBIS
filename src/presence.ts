import { gridDistance, nearestVillage } from './civ'
import { creedOf, teach } from './doctrine'
import type { Context, Power } from './edict'
import { acquaint, affinity, remember } from './life'
import { trail } from './migration'
import {
  YEAR,
  clamp,
  hash,
  log,
  tile,
  worldDistance,
  type Person,
  type Point,
  type World,
} from './model'
import { POPULATION_LIMIT, landing, make, occupied } from './people'

// Two ways to be among people. A manifestation is seen but has no body. An
// avatar is an ordinary resident whose will is yours: they tire, hunger, age
// and die by the same rules, and nobody knows who they are until they give
// people a reason to suspect it.

export type Presence = Point & { day: number; seen: Record<number, number> }
type Order =
  | { kind: 'go'; path: Point[]; goal: Point }
  | { kind: 'work'; job: string }
  | { kind: 'rest' }
  /** The player walks this body directly and it goes nowhere on its own. */
  | { kind: 'held' }
export type Avatar = {
  person: number
  day: number
  order?: Order
  /** Suspicion by person, from 0 to 1. At 1 they are certain. */
  known: Record<number, number>
  wonders: number
}
export type Incarnation = {
  name: string
  person: number
  born: number
  ended: number
  fate: string
  known: number
  wonders: number
}
const sight = 9
const draw = (w: World, ...key: (string | number)[]) =>
  hash([w.config.seed, w.day, ...key].join('/')) / 4294967296
const awake = (w: World, p: Person) =>
  !p.frozen &&
  p.health > 0 &&
  p.age >= 4 * YEAR &&
  p.action !== 'Sleeping' &&
  !w.villages.find((v) => v.id === p.village)?.frozen

// ——— Manifestation ———
function behold(w: World, presence: Presence) {
  for (const p of w.people) {
    if (!awake(w, p) || worldDistance(w, p, presence) > sight) continue
    const times = (presence.seen[p.id] = (presence.seen[p.id] ?? 0) + 1)
    // Wonder fades with repetition. Doubters look for another explanation first.
    const wonder = 1 / times
    const moved = draw(w, 'behold', p.id) < 0.5 + p.faith / 250 + (p.trait === 'Skeptical' ? -0.3 : 0.1)
    p.faith = clamp(p.faith + wonder * (moved ? 18 : -3), -100, 100)
    p.thought = moved ? 'The light is here, and it sees me.' : 'There must be a reason for that light.'
    if (times === 1)
      remember(w, p, moved ? 'Stood before the divine light.' : 'Saw a strange light and doubted it.')
  }
}
/** Curious and faithful people walk toward a presence they can see. */
export function drawn(w: World, p: Person): Point | undefined {
  const at = w.presence
  if (!at || p.age < 14 * YEAR || p.hunger > 45 || (at.seen[p.id] ?? 0) > 6) return
  const d = worldDistance(w, p, at)
  if (d > 2.5 * sight || d < 2) return
  const pull = (p.life?.curiosity ?? 0.5) + Math.max(0, p.faith) / 100
  return pull > 0.8 ? { x: at.x, z: at.z } : undefined
}

// ——— Embodiment ———
export const embodied = (w: World) => w.avatar && w.people.find((p) => p.id === w.avatar!.person)
export function incarnate(w: World, point: Point, name?: string) {
  const v = nearestVillage(w, point)
  const p = make(w, v, point, draw(w, 'body') < 0.5 ? 'F' : 'M', 22 * YEAR)
  if (name) p.name = name
  Object.assign(p, { faith: 0, energy: 100, hunger: 10, thought: 'So this is what it is to be tired.' })
  p.memories = []
  creedOf(w, p)
  remember(w, p, 'Came to ' + v.name + ' as a stranger.')
  w.avatar = { person: p.id, day: w.day, known: {}, wonders: 0 }
  w.tracked = [...new Set([...(w.tracked ?? []), p.id])]
  return p
}
export const incarnation = (w: World, point: Point, name?: string) => {
  if (!w.config.planet) return 'Create a planetary world to walk among its people.'
  if (embodied(w)) return 'You already walk among them as ' + embodied(w)!.name + '.'
  if (w.people.length >= POPULATION_LIMIT) return 'The population limit has been reached.'
  if (name && !/^\p{L}[\p{L}’'-]*(?: \p{L}[\p{L}’'-]*){0,2}$/u.test(name))
    return 'Use a name made of letters.'
  if (!landing(w, point)) return 'Create land to walk on first.'
}

function fate(w: World, ending: string) {
  const a = w.avatar!
  const name = w.people.find((p) => p.id === a.person)?.name ?? w.dead[a.person]?.name ?? 'A stranger'
  const certain = Object.values(a.known).filter((x) => x >= 1).length
  ;(w.incarnations ??= []).unshift({
    name,
    person: a.person,
    born: a.day,
    ended: w.day,
    fate: ending,
    known: certain,
    wonders: a.wonders,
  })
  if (w.incarnations.length > 12) w.incarnations.pop()
  delete w.avatar
  return { name, certain }
}
/** Those who knew who had died must decide what a mortal god means. */
function mourn(w: World) {
  const a = w.avatar!
  for (const p of w.people) {
    if ((a.known[p.id] ?? 0) < 1) continue
    const holds = p.trait === 'Devout' || draw(w, 'mourn', p.id) < 0.45 + p.faith / 220
    p.faith = clamp(p.faith + (holds ? 14 : -24), -100, 100)
    if (p.life) p.life.grief = Math.max(p.life.grief, 14)
    remember(
      w,
      p,
      holds ? 'The divine shared our death.' : 'The one we called divine died like anyone else.'
    )
  }
  const { name, certain } = fate(w, 'Died')
  log(
    w,
    'society',
    certain
      ? `${certain} ${certain === 1 ? 'person' : 'people'} mourned ${name} as more than mortal.`
      : `${name} was buried as a stranger. Nobody knew who had walked among them.`
  )
}

/** Suspicion that this resident is more than they seem. */
export function suspect(w: World, p: Person, amount: number) {
  const a = w.avatar
  if (!a || p.id === a.person || amount <= 0 || !p.life) return
  const before = a.known[p.id] ?? 0
  const lean = p.trait === 'Skeptical' ? 0.45 : p.trait === 'Devout' || p.trait === 'Curious' ? 1.3 : 1
  const after = Math.min(1, before + amount * lean)
  a.known[p.id] = after
  if (before >= 1 || after < 1) return
  const body = embodied(w)
  if (!body) return
  const welcome = p.faith > -30
  p.faith = clamp(p.faith + (welcome ? 22 : -8), -100, 100)
  acquaint(w, p, body, welcome ? 30 : -25)
  remember(w, p, `Understood who ${body.name} really is${welcome ? '.' : ', and was afraid.'}`)
  const certain = Object.values(a.known).filter((x) => x >= 1).length
  if (certain === 1)
    log(w, 'society', `${p.name} is certain that ${body.name} is no ordinary mortal.`, p, p.id)
}
/** Talk spreads suspicion. Merely knowing the stranger raises a few quiet questions. */
export function rumor(w: World, p: Person, q: Person) {
  const a = w.avatar
  if (!a) return
  if (p.id === a.person || q.id === a.person) {
    const other = p.id === a.person ? q : p
    // Odd manners alone never make anyone certain.
    if ((a.known[other.id] ?? 0) < 0.3) suspect(w, other, 0.02 * (other.life?.curiosity ?? 0.5))
    return
  }
  const x = a.known[p.id] ?? 0,
    y = a.known[q.id] ?? 0
  if (Math.abs(x - y) < 0.05) return
  const [teller, hearer] = x > y ? [p, q] : [q, p]
  const trust = clamp(0.4 + affinity(hearer, teller.id) / 150)
  suspect(w, hearer, 0.25 * trust * Math.abs(x - y))
}

const near = (w: World, body: Person, radius: number) =>
  w.people.filter((p) => p !== body && awake(w, p) && gridDistance(w, p, body) <= radius)
/** An act no mortal could perform. Everyone who sees it has something to explain. */
function wonder(w: World, body: Person, text: string) {
  const a = w.avatar!
  a.wonders++
  body.energy = Math.max(0, body.energy - 35)
  for (const p of near(w, body, 7)) {
    remember(w, p, `Saw ${body.name} ${text}.`)
    suspect(w, p, 0.45 + 0.25 * draw(w, 'wonder', p.id))
  }
}
/** Speech from a mortal mouth persuades by friendship and reputation, not by decree. */
export function speak(w: World, message: string) {
  const body = embodied(w)!
  const hearers = near(w, body, 5)
  const accepted = hearers.filter((p) => {
    const known = w.avatar!.known[p.id] ?? 0
    const trust =
      0.2 +
      affinity(p, body.id) / 160 +
      0.5 * known +
      0.25 * (body.life?.sociability ?? 0.5) -
      (p.trait === 'Skeptical' ? 0.15 : 0)
    const takes = draw(w, 'listen', p.id, message) < trust
    remember(w, p, `${body.name} said “${message}”${takes ? ', and I believed it.' : '.'}`)
    if (takes) acquaint(w, p, body, 6)
    return takes
  })
  teach(w, message, accepted, body.id)
  body.energy = Math.max(0, body.energy - 6)
  body.action = 'Talking'
  body.thought = 'Did they understand me?'
  return { heard: hearers.length, accepted: accepted.length }
}

/** Called for the avatar in place of an ordinary day's choices. */
export const will = (w: World, p: Person) => (w.avatar?.person === p.id ? w.avatar.order : undefined)
export function obey(w: World, p: Person, reach: number) {
  const a = w.avatar!,
    order = a.order
  if (order?.kind !== 'go') return false
  p.action = 'Traveling'
  let left = reach
  while (left > 0 && order.path.length) {
    const next = order.path[order.path.length - 1]
    const d = gridDistance(w, p, next)
    const n = w.config.size
    let dx = next.x - p.x
    if (Math.abs(dx) > n / 2) dx -= Math.sign(dx) * n
    if (d <= left) {
      p.x = next.x
      p.z = next.z
      order.path.pop()
      left -= Math.max(d, 0.01)
    } else {
      p.x = (((p.x + (dx * left) / d) % n) + n) % n
      p.z += ((next.z - p.z) * left) / d
      left = 0
    }
  }
  // A house may have gone up on the spot. Its doorstep is as close as anyone can get.
  const last = order.path.length === 1 ? order.path[0] : undefined
  if (last && gridDistance(w, p, last) < 1.6 && occupied(w, last)) order.path.pop()
  if (!order.path.length) {
    delete a.order
    settle(w, p)
  }
  return true
}
/** Wherever the avatar stays becomes home, with its stores, prices and neighbors. */
function settle(w: World, p: Person) {
  const v = nearestVillage(w, p)
  if (v.id === p.village || gridDistance(w, p, v) > 12) return
  p.village = v.id
  remember(w, p, 'Arrived in ' + v.name + '.')
  log(w, 'society', p.name + ' arrived in ' + v.name + '.', p, p.id)
}

export function presenceDay(w: World) {
  if (w.presence) behold(w, w.presence)
  if (w.avatar && !embodied(w)) mourn(w)
}

// ——— Powers ———
const mortal = (
  phrase: string,
  aliases: string[],
  scope: Power['scope'],
  check: (c: Context, body: Person) => string | undefined,
  apply: (c: Context, body: Person) => void
): Power => ({
  phrase,
  aliases,
  scope,
  level: 2,
  check(c) {
    const body = embodied(c.w)
    if (!body) return 'Walk among them first.'
    if (body.frozen || c.w.villages.find((v) => v.id === body.village)?.frozen)
      return 'Resume time for ' + body.name + ' first.'
    return check(c, body)
  },
  apply: (c) => apply(c, embodied(c.w)!),
})
const rested = (body: Person) =>
  body.energy < 35 ? body.name + ' is too tired. Let this body rest first.' : undefined
const trades = ['Farmer', 'Builder', 'Forager', 'Woodcutter', 'Healer', 'Scholar', 'Artisan', 'Priest']
export const presencePowers: Power[] = [
  {
    phrase: 'Manifest here',
    aliases: ['Appear here', 'Show myself here'],
    scope: 'land',
    level: 1,
    check: ({ w, point }) =>
      w.presence && w.presence.x === point.x && w.presence.z === point.z
        ? 'Your presence already rests here.'
        : tile(w, point)
          ? undefined
          : 'Choose a place on the map.',
    apply: ({ w, point }) => {
      w.presence = { x: point.x, z: point.z, day: w.day, seen: w.presence?.seen ?? {} }
      behold(w, w.presence)
    },
  },
  {
    phrase: 'Withdraw my presence',
    aliases: ['Withdraw', 'Vanish'],
    scope: 'world',
    level: 1,
    check: ({ w }) => (w.presence ? undefined : 'You are not visible anywhere.'),
    apply: ({ w }) => {
      const seen = w.presence!.seen
      delete w.presence
      for (const p of w.people)
        if ((seen[p.id] ?? 0) >= 3 && p.faith > 20 && p.life) remember(w, p, 'The light left us.')
    },
  },
  mortal(
    'Walk here',
    ['Go here', 'Travel here'],
    'land',
    ({ w, point }, body) => {
      const path = trail(w, body, point)
      return !path
        ? body.name + ' cannot reach that place on foot.'
        : path.length
          ? undefined
          : 'You are already there.'
    },
    ({ w, point }, body) => {
      w.avatar!.order = { kind: 'go', path: trail(w, body, point)!, goal: point }
      delete body.target
    }
  ),
  ...trades.map((job) =>
    mortal(
      'Work as a ' + job.toLowerCase(),
      [],
      'world',
      ({ w }) => {
        const order = w.avatar!.order
        return order?.kind === 'work' && order.job === job ? 'This is already your work.' : undefined
      },
      ({ w }, body) => {
        w.avatar!.order = { kind: 'work', job }
        body.job = job
        delete body.target
      }
    )
  ),
  {
    ...mortal(
      'Take control of this body',
      ['Take control', 'Control this body', 'Control my body'],
      'world',
      ({ w }) => (w.avatar!.order?.kind === 'held' ? 'You already steer this body.' : undefined),
      ({ w }, body) => {
        w.avatar!.order = { kind: 'held' }
        delete body.target
        delete body.path
        body.action = 'Exploring'
      }
    ),
    quiet: true,
  },
  {
    // Where the player walked the body, written into the world at midnight and before any act.
    ...mortal(
      'Step here',
      ['Stand here'],
      'land',
      ({ w, point }, body) =>
        w.avatar!.order?.kind !== 'held'
          ? 'Take control of this body first.'
          : !landing(w, point) || occupied(w, point)
            ? 'There is no room to stand there.'
            : gridDistance(w, body, point) > 8
              ? 'That is too far to step to. Walk there instead.'
              : gridDistance(w, body, point) < 0.01
                ? 'You are already standing there.'
                : undefined,
      ({ w, point }, body) => {
        body.x = point.x
        body.z = point.z
        delete body.target
        delete body.path
        settle(w, body)
      }
    ),
    quiet: true,
  },
  mortal(
    'Rest this body',
    ['Rest'],
    'world',
    (_c, body) => (body.energy > 85 ? body.name + ' is not tired.' : undefined),
    ({ w }) => void (w.avatar!.order = { kind: 'rest' })
  ),
  mortal(
    'Live as they do',
    ['Live freely', 'Follow no orders'],
    'world',
    ({ w }) => (w.avatar!.order ? undefined : 'This body already follows its own habits.'),
    ({ w }) => delete w.avatar!.order
  ),
  mortal(
    'Lay hands on this person',
    ['Heal by touch'],
    'person',
    ({ w, person }, body) =>
      person === body
        ? 'Choose someone else.'
        : gridDistance(w, person!, body) > 5
          ? person!.name + ' is too far away. Walk closer first.'
          : rested(body),
    ({ w, person }, body) => {
      const before = person!.health
      person!.health = 100
      if (person!.life) person!.life.grief = 0
      wonder(w, body, `heal ${person!.name} with a touch`)
      if (before < 80) suspect(w, person!, 0.4)
      acquaint(w, person!, body, 20)
    }
  ),
  mortal(
    'Multiply the bread',
    ['Multiply the food'],
    'world',
    (_c, body) => rested(body),
    ({ w }, body) => {
      const v = w.villages.find((v) => v.id === body.village)!
      v.food += 80
      wonder(w, body, 'turn one loaf into many')
    }
  ),
  mortal(
    'Reveal who I am',
    ['Reveal my identity'],
    'world',
    ({ w }, body) => (near(w, body, 7).length ? undefined : 'Nobody is close enough to hear.'),
    ({ w }, body) => {
      // A claim without wonders convinces few people. Reputation does the rest.
      for (const p of near(w, body, 7)) {
        const credit =
          0.15 +
          0.2 * w.avatar!.wonders +
          Math.max(0, affinity(p, body.id)) / 200 +
          Math.max(0, p.faith) / 250
        remember(w, p, `${body.name} claimed to be divine.`)
        suspect(w, p, Math.min(1, credit))
      }
    }
  ),
  mortal(
    'Leave this body',
    ['Abandon this body'],
    'world',
    () => undefined,
    ({ w }, body) => {
      remember(w, body, 'Woke as if from a long dream.')
      body.thought = 'Whose life have I been living?'
      fate(w, 'Left the body, which lives on')
    }
  ),
  mortal(
    'Ascend',
    ['Return to the heavens'],
    'world',
    () => undefined,
    ({ w }, body) => {
      for (const p of near(w, body, 10)) {
        suspect(w, p, 1.5)
        remember(w, p, `Saw ${body.name} rise into the light.`)
      }
      const v = w.villages.find((v) => v.id === body.village)
      if (v) {
        v.wealth += body.coins ?? 0
        if (v.leader === body.id) delete v.leader
      }
      for (const p of w.people) if (p.partner === body.id) delete p.partner
      w.dead[body.id] = { name: body.name, parents: body.parents, day: w.day }
      fate(w, 'Ascended')
      w.people = w.people.filter((p) => p !== body)
      if (w.migration)
        for (const j of w.migration.journeys) j.party = j.party.filter((t) => t.id !== body.id)
    }
  ),
]
