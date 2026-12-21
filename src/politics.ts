import type { Context, Power } from './edict'
import { ready } from './eras'
import { distance, rift } from './doctrine'
import { exchangeFee, intelligible } from './society'
import { begin, council, learn, might, reachable } from './war'
import { clamp, hash, log, worldDistance, YEAR, type World, type Village, type Person } from './model'

// Each treaty is held by the lower village id, never mirrored. The ten-day
// council clock advances only when both settlements have active residents.
type Treaty = {
  status: 'Neutral' | 'Alliance' | 'War' | 'Truce'
  trust: number
  elapsed: number
  fatigue: number
  /** What each side holds against the other, lower id first. */
  grudges?: [number, number]
  /** Who has had the better of the fighting. Positive favors the lower id. */
  tide?: number
  cause?: string
}
export type Politics = {
  treaties: Record<number, Treaty>
  term: number
  dissent: number
  heir?: number
  ballots?: string
  suffrage?: boolean
  limits?: boolean
  pluralism?: boolean
  militia?: boolean
  pacifist?: boolean
  assembly?: boolean
  /** How the last wars changed residents' lives, and how they felt when this one began. */
  lesson?: number
  before?: number
  fallen?: number
}
/** Shared with factions and borders, which act on the same treaties and dissent. */
export const civics = (v: Village) => state(v)
export const relation = (v: Village, u: Village) => treaty(v, u)?.status ?? 'Neutral'
/** Which side came out ahead in the latest war. */
export const tide = (v: Village, u: Village) => (treaty(v, u)?.tide ?? 0) * (v.id < u.id ? 1 : -1)
export const grudge = (v: Village, u: Village) => treaty(v, u)?.grudges?.[v.id < u.id ? 0 : 1] ?? 0
/** One town remembers a wrong done by another. */
export function resent(v: Village, u: Village, amount: number) {
  const g = (contact(v, u).grudges ??= [0, 0])
  const i = v.id < u.id ? 0 : 1
  g[i] = clamp(g[i] + amount, 0, 100)
}
export function strain(v: Village, u: Village, amount: number) {
  const t = contact(v, u)
  if (t.status === 'Neutral') t.trust = clamp(t.trust - amount, -100, 100)
}
/** A town counts its dead. */
export function mourn(v: Village, lost: number) {
  const s = state(v)
  s.fallen = (s.fallen ?? 0) + lost
}
export function unsettle(v: Village, amount: number) {
  const s = state(v)
  s.dissent = clamp(s.dissent + amount, 0, 100)
}
const state = (v: Village): Politics => (v.politics ??= { treaties: {}, term: 0, dissent: 0 })
const treaty = (v: Village, u: Village) => (v.id < u.id ? v : u).politics?.treaties[Math.max(v.id, u.id)]
const contact = (v: Village, u: Village): Treaty =>
  (state(v.id < u.id ? v : u).treaties[Math.max(v.id, u.id)] ??= {
    status: 'Neutral',
    trust: 0,
    elapsed: 0,
    fatigue: 0,
  })
export function tradeFactor(v: Village, u: Village) {
  const status = treaty(v, u)?.status
  return status === 'War' ? Infinity : (status === 'Alliance' ? 0.7 : 1) * exchangeFee(v, u)
}
const open = (p: Person) => !p.frozen && p.age >= 18 * YEAR
const electoral = (v: Village) => v.government === 'Council' || v.government === 'Republic'
const stable = (v: Village, change: number) => {
  v.stability = clamp(v.stability + change, 0, 100)
}
const hasTemple = (w: World, v: Village) =>
  w.buildings.some((b) => b.village === v.id && b.kind === 'Temple' && b.progress === 1)

function install(w: World, v: Village, p: Person, reason: string, government = v.government) {
  const s = state(v)
  v.government = government
  v.leader = p.id
  s.term = 0
  delete s.ballots
  delete s.heir
  log(w, 'society', v.name + ' ' + reason + ' ' + p.name + ' (' + government + ').', p, p.id)
}

// Restrict the ballot to six nominees so even large electorates take O(n)
// votes to resolve. Voters favor neighbors with shared work, beliefs and ties.
function election(w: World, v: Village, adults: Person[], exclude = false, reason = 'elected') {
  const s = state(v)
  const candidates = adults.filter((p) => !exclude || p.id !== v.leader)
  if (!candidates.length) return
  const appeal = (p: Person) =>
    (p.life?.sociability ?? 0.5) +
    (p.life?.empathy ?? 0.5) * 0.6 +
    p.health / 200 +
    (p.id === v.leader ? (v.stability - 50) / 60 : 0)
  const nominees = candidates.sort((p, q) => appeal(q) - appeal(p) || p.id - q.id).slice(0, 6)
  const elders = adults.filter((p) => p.age >= 35 * YEAR)
  const voters = s.suffrage || !elders.length ? adults : elders
  const tally = nominees.map(() => 0)
  for (const voter of voters) {
    const affinity = (p: Person) =>
      appeal(p) +
      (p.job === voter.job ? 0.55 : 0) -
      Math.abs(p.faith - voter.faith) / 100 -
      (p.creed && voter.creed ? 0.4 * distance(p.creed, voter.creed) : 0) +
      (voter.life?.bonds.find((b) => b.id === p.id)?.affinity ?? 0) / 100 +
      (p.id === voter.partner ? 0.6 : 0)
    let best = 0
    for (let i = 1; i < nominees.length; i++)
      if (affinity(nominees[i]) > affinity(nominees[best])) best = i
    tally[best]++
  }
  const votes = Math.max(...tally)
  install(w, v, nominees[tally.indexOf(votes)], reason)
  s.ballots = votes + ' of ' + voters.length
  s.dissent *= 1 - votes / voters.length
}

function successor(w: World, v: Village, adults: Person[]) {
  const s = state(v)
  const heir =
    adults.find((p) => p.id === s.heir) ??
    adults
      .filter((p) => v.leader !== undefined && p.parents.includes(v.leader))
      .sort((a, b) => b.age - a.age)[0]
  if (v.government === 'Monarchy' && heir) return install(w, v, heir, 'passed the crown to')
  if (v.government === 'Temple rule') return install(w, v, priest(adults), 'consecrated')
  if (!electoral(v)) v.government = 'Council'
  election(w, v, adults)
}
const priest = (adults: Person[]) =>
  adults.slice().sort((a, b) => Number(!!b.prophet) - Number(!!a.prophet) || b.faith - a.faith)[0]

function revolution(w: World, v: Village, adults: Person[]) {
  const replacement = adults.filter((p) => p.id !== v.leader)
  const priesthood =
    hasTemple(w, v) &&
    !state(v).pluralism &&
    replacement.filter((p) => p.faith > 40).length > replacement.length / 2
  if (priesthood) install(w, v, priest(replacement), 'rose up under', 'Temple rule')
  else {
    v.government = electoral(v) ? 'Chiefdom' : 'Republic'
    election(w, v, adults, true, 'revolted and chose')
  }
  state(v).dissent = 0
  stable(v, 12)
}

function govern(w: World, v: Village, adults: Person[]) {
  const s = state(v)
  if (!adults.length) {
    if (!w.people.some((p) => p.id === v.leader && p.village === v.id)) delete v.leader
    return
  }
  let ruler = adults.find((p) => p.id === v.leader)
  if (!ruler) {
    if (w.people.some((p) => p.id === v.leader && p.frozen && p.village === v.id)) return
    if (v.government === 'Kin group' && adults.length < 4) return
    successor(w, v, adults)
    ruler = adults.find((p) => p.id === v.leader)!
  }
  s.term += 10
  const division = adults.filter((p) => Math.abs(p.faith - ruler!.faith) > 50).length / adults.length
  const strain =
    (50 - v.stability) / 8 +
    Math.max(0, v.price - 2) +
    (s.pluralism ? 0 : division * 4) +
    (v.government === 'Dictatorship' ? 2 : 0)
  s.dissent = clamp(s.dissent + strain - (s.assembly ? 2 : 0), 0, 100)
  stable(v, (ruler.life?.empathy ?? 0.5) * 1.5 - 0.6 - s.dissent / 45 + (s.pluralism ? division : 0))
  if (s.militia) {
    const pay = adults.length * 0.02
    if (v.wealth < pay) {
      delete s.militia
      log(w, 'society', v.name + ' disbanded its unpaid militia.', v)
    } else v.wealth -= pay
  }
  if (adults.length < 2) return
  if (s.dissent >= 90) revolution(w, v, adults)
  else if (s.dissent >= 55 && !s.assembly) {
    s.assembly = true
    log(w, 'society', v.name + ' formed a public assembly after sustained unrest.', v)
  } else if (electoral(v) && s.term >= (v.government === 'Republic' ? 3 : 4) * YEAR)
    election(w, v, adults, !!s.limits)
}

const locals = (w: World, v: Village) => w.people.filter((p) => p.village === v.id && open(p))
/** The stronger side carries off stores. Everyone remembers how the war went. */
function settle(w: World, v: Village, u: Village, t: Treaty) {
  const lead = (t.tide ?? 0) * (v.id < u.id ? 1 : -1)
  const [winner, loser] = lead >= 0 ? [v, u] : [u, v]
  const share = Math.min(0.35, 0.05 + Math.abs(lead) / 12)
  for (const k of ['food', 'wealth', 'wood', 'stone'] as const) {
    const spoils = loser[k] * share
    loser[k] -= spoils
    winner[k] += spoils
  }
  resent(loser, winner, 20 + 60 * share)
  learn(v, locals(w, v))
  learn(u, locals(w, u))
}

function agreement(
  w: World,
  v: Village,
  u: Village,
  status: Treaty['status'],
  trust: number,
  reason: string
) {
  const t = contact(v, u)
  if (t.status === 'War' && status !== 'War') settle(w, v, u, t)
  Object.assign(t, { status, trust, elapsed: 0, fatigue: 0 })
  if (status === 'War') {
    t.tide = 0
    begin(w, v, u, locals(w, v))
    begin(w, u, v, locals(w, u))
  } else delete t.cause
  log(w, 'society', v.name + ' and ' + u.name + ' ' + reason + '.', v)
}

function diplomacy(w: World, v: Village, u: Village, a: Person[], b: Person[]) {
  const t = contact(v, u)
  t.elapsed += 10
  if (t.status === 'War') {
    const x = might(w, v, a),
      y = might(w, u, b)
    t.tide = (t.tide ?? 0) + ((x - y) / (x + y)) * (v.id < u.id ? 1 : -1)
    // Larger forces protect their economy but every belligerent pays upkeep.
    const cost = (town: Village, n: number, loss: number) => {
      town.wealth = Math.max(0, town.wealth - n * (0.04 + 0.18 * loss))
      stable(town, -1 - loss * 5)
      t.fatigue += 2 + loss * 3 + (town.wealth < 1 ? 5 : 0) + (town.stability < 35 ? 3 : 0)
    }
    cost(v, a.length, y / (x + y))
    cost(u, b.length, x / (x + y))
    // After a season people ask whether it is still worth it. Either side can sue for peace.
    if (t.elapsed >= 30)
      for (const [town, foe, troops, foes] of [
        [v, u, a, b],
        [u, v, b, a],
      ] as const) {
        const will = council(w, town, foe, troops, foes, grudge(town, foe), true)
        if (will.support < 0.2 && fate(w, town, foe, 'peace') < 0.35) {
          t.tide = (t.tide ?? 0) + (town.id < foe.id ? -1 : 1)
          agreement(w, town, foe, 'Truce', -20, 'made peace after too few would keep fighting')
          return
        }
      }
    if (t.fatigue >= 100)
      agreement(w, v, u, 'Truce', -20, 'negotiated peace as the war exhausted their reserves')
    return
  }
  if (t.status === 'Truce') {
    if (t.elapsed >= YEAR)
      agreement(w, v, u, 'Neutral', 0, 'resumed normal relations after a year of peace')
    return
  }
  const pressure = (town: Village) =>
    Math.max(0, town.price - 2) * 0.8 +
    Math.max(0, 55 - town.stability) / 12 +
    (town.government === 'Dictatorship' ? 1.5 : 0)
  const tolerant = v.politics?.pluralism || u.politics?.pluralism
  const religiousFriction =
    !tolerant &&
    v.religion !== u.religion &&
    (v.government === 'Temple rule' || u.government === 'Temple rule')
  const roll = fate(w, v, u, 'mood')
  // Goods and travelers build trust. Without them towns grow indifferent.
  const route = w.routes?.find((r) => r.a === Math.min(v.id, u.id) && r.b === Math.max(v.id, u.id))
  const warmth = (route ? 1.4 : 0.1) + 0.6 * (intelligible(v, u) - 0.5) - 0.012 * t.trust
  const wrongs = grudge(v, u) + grudge(u, v)
  if (t.grudges) t.grudges = t.grudges.map((g) => (g < 1 ? 0 : g * 0.985)) as [number, number]
  const stress = pressure(v) + pressure(u) + (religiousFriction ? 2.5 * rift(w, v, u) : 0)
  t.trust = clamp(t.trust + warmth + (roll - 0.5) * 3 - stress - 0.02 * wrongs, -100, 100)
  if (t.status === 'Alliance') {
    if (t.trust < 5) {
      resent(v, u, 12)
      resent(u, v, 12)
      agreement(w, v, u, 'Neutral', -10, 'broke their alliance as tensions rose')
    } else if (t.elapsed % YEAR === 0) {
      const rich = v.wealth > u.wealth ? v : u,
        poor = rich === v ? u : v
      if (poor.stability < 50 && rich.stability > 60 && rich.wealth > poor.wealth * 2) {
        const grant = rich.wealth * 0.05
        rich.wealth -= grant
        poor.wealth += grant
        stable(poor, 5)
        log(w, 'society', rich.name + ' sent relief to its struggling ally ' + poor.name + '.', poor)
      }
    }
  } else if (t.trust >= 55)
    agreement(w, v, u, 'Alliance', 75, 'formed an alliance after years of cooperation')
  else if (t.trust < -15 && !v.politics?.pacifist && !u.politics?.pacifist)
    for (const [town, foe, troops, foes] of [
      [v, u, a, b],
      [u, v, b, a],
    ] as const) {
      if (troops.length < 5 || fate(w, town, foe, 'council') > 0.25) continue
      if (!reachable(w, town, foe, troops)) continue
      const will = council(w, town, foe, troops, foes, grudge(town, foe))
      if (!will.willing) continue
      // Those overruled lose faith in the town that overruled them.
      unsettle(town, 25 * (1 - will.support))
      t.cause = will.motive
      agreement(
        w,
        town,
        foe,
        'War',
        -90,
        `went to war over ${will.motive}. In ${town.name}, ${will.yes} of ${will.adults} adults wanted it`
      )
      resent(foe, town, 30)
      return
    }
}
const fate = (w: World, v: Village, u: Village, what: string) =>
  hash([w.config.seed, v.id, u.id, w.day, what].join('/')) / 4294967296

export function politicsDay(w: World) {
  if (!w.config.planet || w.day % 10) return
  const groups = new Map<Village, Person[]>()
  for (const v of w.villages) {
    if (v.frozen) continue
    const adults = w.people.filter((p) => p.village === v.id && open(p))
    govern(w, v, adults)
    if (adults.length >= 2) groups.set(v, adults)
  }
  // Keep distant states independent until a treaty establishes contact.
  const towns = [...groups.keys()]
  for (const v of towns) {
    const near = nearest(w, v, towns)
    if (near) contact(v, near)
  }
  for (const v of towns)
    for (const u of towns)
      if (v.id < u.id && treaty(v, u)) diplomacy(w, v, u, groups.get(v)!, groups.get(u)!)
}

function nearest(w: World, v: Village, options: Village[]) {
  let distance = Infinity,
    target: Village | undefined
  for (const u of options)
    if (u !== v) {
      const d = worldDistance(w, v, u)
      if (d < distance) {
        target = u
        distance = d
      }
    }
  return target
}

// Checks only read state. They run before a checkpoint exists and may also run
// when browsing the command catalog.
type Rule = (w: World, v: Village, adults: Person[], person: Person) => boolean
type Effect = (w: World, v: Village, adults: Person[], person: Person) => void
function decree(
  phrase: string,
  aliases: string[],
  allowed: Rule,
  error: string,
  act: Effect,
  scope: 'village' | 'person' = 'village'
): Power {
  const locals = ({ w, village: v }: Context) => w.people.filter((p) => open(p) && p.village === v.id)
  return {
    phrase,
    aliases,
    scope,
    level: 2,
    check(ctx) {
      const { w, village: v, person: p } = ctx
      if (!w.config.planet) return 'Choose a planetary world for civic powers.'
      if (v.frozen) return 'Unfreeze this city first.'
      const adults = locals(ctx)
      if (adults.length < 2) return 'Choose a town with at least two active adults.'
      if (scope === 'person' && (!p || !adults.includes(p)))
        return 'Select an active adult from this town.'
      return allowed(w, v, adults, p!) ? undefined : error
    },
    apply(ctx) {
      act(ctx.w, ctx.village, locals(ctx), ctx.person!)
    },
  }
}
type Eligible = (t: Treaty | undefined, v: Village, u: Village) => boolean
function pact(
  phrase: string,
  aliases: string[],
  eligible: Eligible,
  error: string,
  effect: (w: World, v: Village, u: Village, t: Treaty) => void
): Power {
  function choose(w: World, v: Village) {
    return nearest(
      w,
      v,
      w.villages.filter(
        (u) =>
          u !== v &&
          !u.frozen &&
          eligible(treaty(v, u), v, u) &&
          w.people.filter((p) => p.village === u.id && open(p)).length >= 2
      )
    )
  }
  return decree(
    phrase,
    aliases,
    (w, v) => !!choose(w, v),
    error,
    (w, v) => {
      const u = choose(w, v)!
      effect(w, v, u, contact(v, u))
    }
  )
}

export const politicalPowers: Power[] = [
  decree(
    'Establish a monarchy',
    ['Crown a monarch', 'Create a kingdom'],
    (_, v) => v.government !== 'Monarchy',
    'A monarch already rules here.',
    (w, v, a) => install(w, v, a.find((p) => p.id === v.leader) ?? a[0], 'crowned', 'Monarchy')
  ),
  decree(
    'Put the temple in charge',
    ['Establish a theocracy', 'Let the temple govern'],
    (w, v) => v.government !== 'Temple rule' && hasTemple(w, v),
    'Choose a town with a completed temple and secular leadership.',
    (w, v, a) => install(w, v, priest(a), 'entrusted the temple to', 'Temple rule')
  ),
  decree(
    'Install a dictator',
    ['Declare a dictatorship'],
    (_, v) => v.government !== 'Dictatorship',
    'This town already has a dictator.',
    (w, v, a) => {
      const strong = a.slice().sort((x, y) => y.genes.strength - x.genes.strength)[0]
      install(w, v, strong, 'ceded absolute power to', 'Dictatorship')
      state(v).dissent = Math.max(25, state(v).dissent)
    }
  ),
  decree(
    'Proclaim a republic',
    ['Create a republic', 'Establish democracy'],
    (_, v) => v.government !== 'Republic',
    'This is already a republic.',
    (w, v, a) => {
      v.government = 'Republic'
      election(w, v, a)
    }
  ),
  decree(
    'Make this person leader',
    ['Appoint this person as ruler'],
    (_, v, a, p) => p.id !== v.leader,
    'This person already leads.',
    (w, v, a, p) =>
      install(w, v, p, 'recognized', v.government === 'Kin group' ? 'Chiefdom' : v.government),
    'person'
  ),
  decree(
    'Name this person heir',
    ['Choose this person as heir'],
    (_, v, a, p) => v.government === 'Monarchy' && p.id !== v.leader && v.politics?.heir !== p.id,
    'Choose a new heir in a monarchy.',
    (w, v, a, p) => {
      state(v).heir = p.id
      log(w, 'society', p.name + ' will inherit the crown of ' + v.name + '.', p, p.id)
    },
    'person'
  ),
  decree(
    'Depose the ruler',
    ['Remove the leader'],
    (_, v, a) => a.some((p) => p.id === v.leader),
    'No active ruler to depose.',
    (w, v, a) => {
      v.government = 'Council'
      election(w, v, a, true, 'replaced its leader with')
    }
  ),
  decree(
    'Hold an election',
    ['Call an election', 'Elect a leader'],
    (_, v) => electoral(v),
    'Only councils and republics hold elections.',
    (w, v, a) => election(w, v, a, !!v.politics?.limits)
  ),
  decree(
    'Grant universal suffrage',
    ['Give everyone the vote'],
    (_, v) => !v.politics?.suffrage,
    'Every adult already has a vote.',
    (w, v) => (state(v).suffrage = true)
  ),
  decree(
    'Impose term limits',
    ['Ban reelection'],
    (_, v) => !v.politics?.limits && electoral(v),
    'Choose a council or republic without term limits.',
    (w, v) => (state(v).limits = true)
  ),
  decree(
    'Protect freedom of worship',
    ['Allow religious freedom'],
    (_, v) => !v.politics?.pluralism,
    'Religious freedom is already protected.',
    (w, v) => (state(v).pluralism = true)
  ),
  decree(
    'Convene a public assembly',
    ['Form an assembly'],
    (_, v) => !v.politics?.assembly,
    'An assembly already meets here.',
    (w, v) => {
      state(v).assembly = true
      state(v).dissent *= 0.5
    }
  ),
  decree(
    'Inspire a revolution',
    ['Start a revolution', 'Incite a revolt'],
    (_, v, a) => a.some((p) => p.id === v.leader),
    'Choose a town with a ruling leader.',
    revolution
  ),
  decree(
    'Raise a militia',
    ['Mobilize the militia'],
    (_, v, a) => !v.politics?.militia && v.wealth >= a.length * 0.02,
    'This requires an unarmed town able to afford one muster.',
    (w, v) => {
      state(v).militia = true
      delete state(v).pacifist
    }
  ),
  decree(
    'Declare neutrality',
    ['Demilitarize the city', 'Adopt pacifism'],
    (w, v) =>
      !v.politics?.pacifist && !w.villages.some((u) => u !== v && treaty(v, u)?.status === 'War'),
    'Conclude outstanding wars before declaring neutrality. Neutral towns cannot repeat this decree.',
    (w, v) => {
      state(v).pacifist = true
      delete state(v).militia
    }
  ),
  pact(
    'Form an alliance',
    ['Forge an alliance', 'Ally with a neighbor'],
    (t) => !t || t.status === 'Neutral' || t.status === 'Truce',
    'No independent neighbor at peace is available.',
    (w, v, u) => agreement(w, v, u, 'Alliance', 85, 'signed an alliance')
  ),
  pact(
    'Break the alliance',
    ['End the alliance', 'Dissolve the alliance'],
    (t) => t?.status === 'Alliance',
    'There is no active alliance.',
    (w, v, u) => agreement(w, v, u, 'Neutral', -25, 'severed their alliance')
  ),
  pact(
    'Declare war',
    ['Start a war', 'Declare war on a neighbor'],
    (t, v, u) => (!t || t.status === 'Neutral') && !v.politics?.pacifist && !u.politics?.pacifist,
    'Choose two active towns without a truce, alliance, neutrality law or ongoing war.',
    (w, v, u) => agreement(w, v, u, 'War', -90, 'went to war by divine decree')
  ),
  pact(
    'Negotiate a truce',
    ['Make peace', 'End the war', 'Negotiate peace'],
    (t) => t?.status === 'War',
    'This town has no active war.',
    (w, v, u) => agreement(w, v, u, 'Truce', 0, 'signed a year of peace')
  ),
  pact(
    'Send an envoy',
    ['Send a diplomat'],
    (t) => t?.status !== 'War' && (t?.trust ?? 0) < 100,
    'No peaceful neighbor can improve relations.',
    (w, v, u, t) => {
      t.trust = Math.min(100, t.trust + 35)
      log(w, 'society', v.name + ' sent an ambassador to ' + u.name + '.', v)
    }
  ),
  pact(
    'Provoke a rivalry',
    ['Sow discord between towns'],
    (t) => !t || (t.status === 'Neutral' && t.trust > -75),
    'No neutral neighbor can be provoked.',
    (w, v, u, t) => {
      t.trust = -75
      log(w, 'society', v.name + ' denounced ' + u.name + '.', v)
    }
  ),
  pact(
    'Share knowledge with an ally',
    ['Teach an ally'],
    (t, v, u) => t?.status === 'Alliance' && v.tech.some((k) => !u.tech.includes(k) && ready(u, k)),
    'Choose an ally missing a local discovery.',
    (w, v, u) => {
      const idea = v.tech.find((k) => !u.tech.includes(k) && ready(u, k))!
      u.tech.push(idea)
      log(w, 'discovery', v.name + ' taught ' + u.name + ' the art of ' + idea + '.', u)
    }
  ),
]

export function reportPolitics(w: World, v: Village): string {
  if (!w.config.planet) return ''
  const s = v.politics
  const escape = (text: string) =>
    text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  const row = (label: string, value: string) =>
    '<div class="row"><span>' + escape(label) + '</span><b>' + escape(value) + '</b></div>'
  const heir = w.people.find((p) => p.id === s?.heir && p.village === v.id)
  const laws = [
    s?.assembly && 'Public assembly',
    s?.limits && 'Term limits',
    s?.pluralism && 'Free worship',
    s?.militia && 'Paid militia',
    s?.pacifist && 'Neutrality',
  ].filter(Boolean)
  const relations = w.villages
    .map((u) => {
      const t = u !== v && treaty(v, u)
      if (!t) return ''
      const note =
        t.status === 'War'
          ? 'fatigue ' + Math.round(t.fatigue) + '%'
          : t.status === 'Truce'
            ? YEAR - t.elapsed + ' days'
            : 'trust ' + Math.round(t.trust)
      const held = Math.round(grudge(v, u))
      return (
        row(u.name, t.status + (t.cause ? ' over ' + t.cause : '') + ' · ' + note) +
        (held >= 5 ? row('Grudge against ' + u.name, held + '%') : '')
      )
    })
    .join('')
  return (
    '<h3>Civic life</h3>' +
    row('Dissent', Math.round(s?.dissent ?? 0) + '%') +
    (electoral(v)
      ? row('Electorate', s?.suffrage ? 'All adults' : 'Elders first') +
        row(
          'Next election',
          Math.max(0, (v.government === 'Republic' ? 3 : 4) * YEAR - (s?.term ?? 0)) + ' days'
        )
      : '') +
    (s?.ballots ? row('Winning votes', s.ballots) : '') +
    (heir ? row('Heir', heir.name) : '') +
    (s?.lesson
      ? row(
          'What war taught them',
          s.lesson < -0.02 ? 'Not again' : s.lesson > 0.02 ? 'It paid' : 'Little'
        )
      : '') +
    (laws.length ? '<p>' + laws.join(' · ') + '</p>' : '') +
    (relations ? '<h3>Diplomacy</h3>' + relations : '')
  )
}
