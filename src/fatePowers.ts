import type { Context, Power } from './edict'
import { affinity, remember, type Life } from './life'
import { YEAR, type Person, type World } from './model'
import { adaptations } from './species'

type Resident = Person & { life: Life }
type Resolve<P> = (p: P, w: World) => string | (() => string)

function experience(w: World, p: Person, text: string) {
  p.thought = text
  remember(w, p, text)
}

// Select the same eligible resident(s) at check and application time. Returning
// a deferred effect keeps checks pure, including the simulation random stream.
function personal(
  phrase: string,
  level: Power['level'],
  resolve: Resolve<Person>,
  ...aliases: string[]
): Power {
  function prepare({ person: p, w }: Context) {
    if (!p || !w.people.includes(p) || p.health <= 0) return 'Select a living person first.'
    if (p.frozen || w.villages.find((v) => v.id === p.village)?.frozen)
      return 'Resume time for this person and their settlement first.'
    return resolve(p, w)
  }
  return {
    phrase,
    level,
    scope: 'person',
    aliases,
    check(ctx) {
      const result = prepare(ctx)
      return typeof result === 'string' ? result : undefined
    },
    apply(ctx) {
      const result = prepare(ctx)
      if (typeof result === 'string') throw new Error(result)
      experience(ctx.w, ctx.person!, result())
    },
  }
}

const resident = (p: Person): p is Resident => !!p.life

function inner(phrase: string, level: Power['level'], resolve: Resolve<Resident>, ...aliases: string[]) {
  return personal(
    phrase,
    level,
    (p, w) =>
      resident(p) ? resolve(p, w) : 'This power requires a planet with individual life histories.',
    ...aliases
  )
}

function neighbors(w: World, p: Resident) {
  return w.people.filter(
    (q): q is Resident => q !== p && q.village === p.village && !q.frozen && q.health > 0 && resident(q)
  )
}

const kin = (p: Resident, q: Resident) =>
  p.partner === q.id ||
  p.parents.includes(q.id) ||
  q.parents.includes(p.id) ||
  p.parents.some((id) => q.parents.includes(id))

// Never evict existing relationships to make room for a new one.
const room = (p: Resident, q: Resident) =>
  p.life.bonds.length < 12 || p.life.bonds.some((b) => b.id === q.id)

function tie(p: Resident, q: Resident, value: number) {
  const edge = p.life.bonds.find((b) => b.id === q.id)
  if (edge) edge.affinity = value
  else p.life.bonds.push({ id: q.id, affinity: value })
  p.life.focus = q.id
}

function link(p: Resident, q: Resident, value: number) {
  tie(p, q, value)
  tie(q, p, value)
}

function bestSkill(p: Resident) {
  return Object.entries(p.life.skills)
    .filter(([role, value]) => value > 0 && role !== 'Prophet' && role !== 'Child')
    .sort((a, b) => b[1] - a[1])[0]
}

export const fatePowers: Power[] = [
  personal(
    'Restore youth',
    3,
    (p) => {
      if (p.age < 26 * YEAR) return 'Choose someone aged 26 or older.'
      return () => {
        // Change biological age, never elapsed time or conception and birth dates.
        p.age = 25 * YEAR
        return 'I feel twenty-five again. I still remember every year.'
      }
    },
    'Make them young again',
    'Rejuvenate this person'
  ),
  personal(
    'Induce hunger',
    1,
    (p) => {
      if (p.hunger >= 85) return 'This person is already starving.'
      return () => {
        p.hunger = 85
        if (p.life) p.life.mood = 'Hungry'
        return 'A hollow ache came over me. I need food.'
      }
    },
    'Make them hungry'
  ),
  personal(
    'Give sweet dreams',
    1,
    (p, w) => {
      if (p.noSleep || w.noSleep || !adaptations(w, p).energy)
        return 'This person has no need for sleep.'
      if (p.energy < 15) return 'This person is already due to sleep.'
      return () => {
        // Let the next work tick actually consume the day of sleep.
        p.energy = 0
        p.action = 'Sleeping'
        return 'I am dreaming of a warm hearth.'
      }
    },
    'Put them to sleep',
    'Induce sleep'
  ),
  personal(
    'Restore energy',
    1,
    (p) => {
      if (p.energy === 100 && p.action !== 'Sleeping') return 'This person is fully rested.'
      return () => {
        p.energy = 100
        if (p.action === 'Sleeping') p.action = p.job === 'Child' ? 'Playing' : 'Exploring'
        return 'I feel as fresh as the first light of dawn.'
      }
    },
    'Wake them up'
  ),
  inner(
    'Share their strength',
    2,
    (p, w) => {
      const q = neighbors(w, p)
        .filter((q) => q.health + 10 < p.health)
        .sort((a, b) => a.health - b.health)[0]
      if (!q) return 'No neighbor needs their vitality. Choose someone healthier.'
      return () => {
        p.health = q.health = (p.health + q.health) / 2
        experience(w, q, 'I felt the strength of ' + p.name + ' flow into me.')
        return 'I gave some of my vitality to ' + q.name + '.'
      }
    },
    'Share their health'
  ),
  inner(
    'Share their meal',
    1,
    (p, w) => {
      const q = neighbors(w, p)
        .filter((q) => q.hunger > p.hunger + 10)
        .sort((a, b) => b.hunger - a.hunger)[0]
      if (!q) return 'No neighbor is substantially hungrier than this person.'
      return () => {
        p.hunger = q.hunger = (p.hunger + q.hunger) / 2
        experience(w, q, p.name + ' shared a meal with me.')
        return 'I shared my food with ' + q.name + '.'
      }
    },
    'Feed a hungry neighbor'
  ),
  inner(
    'Restore ancestral traits',
    3,
    (p, w) => {
      const keys = Object.keys(p.genes) as (keyof Person['genes'])[]
      const parent = neighbors(w, p).find(
        (q) => p.parents.includes(q.id) && keys.some((k) => q.genes[k] !== p.genes[k])
      )
      if (!parent) return 'Choose someone with a living parent here whose genes differ.'
      return () => {
        p.genes = { ...parent.genes }
        return 'I inherited the gifts and limits of ' + parent.name + '.'
      }
    },
    'Inherit parent genes'
  ),
  inner(
    'Inspire courage',
    1,
    (p) => {
      if (p.trait === 'Bold' && p.life.sociability === 1) return 'Already bold and outgoing.'
      return () => {
        p.trait = 'Bold'
        p.life.sociability = 1
        return 'I have the courage to meet new people.'
      }
    },
    'Make them brave'
  ),
  inner(
    'Awaken compassion',
    1,
    (p) => {
      if (p.trait === 'Gentle' && p.life.empathy === 1) return 'Already gentle and compassionate.'
      return () => {
        p.trait = 'Gentle'
        p.life.empathy = 1
        return 'I feel the pain of those around me.'
      }
    },
    'Give them empathy'
  ),
  inner(
    'Spark curiosity',
    1,
    (p) => {
      if (p.trait === 'Curious' && p.life.curiosity === 1) return 'Curiosity is already at its peak.'
      return () => {
        p.trait = 'Curious'
        p.life.curiosity = 1
        return 'Every conversation is a chance to learn.'
      }
    },
    'Make them curious'
  ),
  personal(
    'Inspire diligence',
    1,
    (p) => {
      if (p.trait === 'Industrious') return 'Already industrious.'
      return () => {
        p.trait = 'Industrious'
        return 'I want to make every hour of work count.'
      }
    },
    'Make them industrious'
  ),
  personal(
    'Kindle devotion',
    2,
    (p) => {
      if (p.trait === 'Devout' && p.faith === 100) return 'Devotion is already absolute.'
      return () => {
        p.trait = 'Devout'
        p.faith = 100
        return 'I feel the divine in all things.'
      }
    },
    'Make them devout'
  ),
  personal(
    'Plant doubt',
    2,
    (p) => {
      if (p.trait === 'Skeptical' && p.faith === -100) return 'Already a committed skeptic.'
      return () => {
        p.trait = 'Skeptical'
        p.faith = -100
        return 'Why should the voice above command us?'
      }
    },
    'Make them skeptical'
  ),
  personal(
    'Dismiss this prophet',
    2,
    (p) => {
      if (!p.prophet) return 'Choose a prophet first.'
      return () => {
        delete p.prophet
        if (p.job === 'Prophet') p.job = p.age < 14 * YEAR ? 'Child' : 'Forager'
        return 'The divine no longer speaks through me.'
      }
    },
    'Revoke prophecy'
  ),
  inner(
    'Ease grief',
    1,
    (p) => {
      if (!p.life.grief) return 'This person is not grieving.'
      return () => {
        p.life.grief = 0
        p.life.mood = 'Comforted'
        return 'I can remember those I lost without sorrow.'
      }
    },
    'End mourning',
    'Comfort the grieving'
  ),
  inner(
    'Master their craft',
    2,
    (p) => {
      if (p.job === 'Child') return 'Choose a working resident.'
      if (p.life.skills[p.job] === 1) return 'Already a master of this trade.'
      return () => {
        p.life.skills[p.job] = 1
        return 'I have mastered my work as a ' + p.job.toLowerCase() + '.'
      }
    },
    'Master their trade',
    'Master crafts'
  ),
  inner(
    'Erase learned skills',
    3,
    (p) => {
      if (!Object.values(p.life.skills).some((x) => x > 0)) return 'This person has no learned skills.'
      return () => {
        p.life.skills = {}
        return 'I remember my work but my hands have forgotten how.'
      }
    },
    'Forget all skills'
  ),
  inner(
    'Reveal their calling',
    1,
    (p) => {
      const best = bestSkill(p)
      if (!best) return 'Choose someone with a practiced trade.'
      const [job] = best
      if (p.life.preference === job) return 'Their favorite trade is already their strongest.'
      return () => {
        p.life.preference = job
        p.life.ambition = 'Teach others to work as a ' + job.toLowerCase()
        return 'I want to devote my life to my strongest craft.'
      }
    },
    'Find their vocation'
  ),
  inner(
    'Learn from a master',
    2,
    (p, w) => {
      const job = p.life.preference
      const mentor = neighbors(w, p)
        .filter((q) => q.life.skills[job] > (p.life.skills[job] ?? 0))
        .sort((a, b) => b.life.skills[job] - a.life.skills[job])[0]
      if (!mentor) return 'No one here knows their preferred trade better.'
      return () => {
        p.life.skills[job] = mentor.life.skills[job]
        return mentor.name + ' taught me the ways of a ' + job.toLowerCase() + '.'
      }
    },
    'Find a mentor'
  ),
  inner(
    'Pass on their craft',
    2,
    (p, w) => {
      const best = bestSkill(p)
      if (!best) return 'Choose someone with a practiced trade.'
      const [job, skill] = best
      const pupils = neighbors(w, p).filter(
        (q) => q.parents.includes(p.id) && (q.life.skills[job] ?? 0) < skill
      )
      if (!pupils.length) return 'No children here could learn more of this craft from their parent.'
      return () => {
        for (const child of pupils) {
          child.life.skills[job] = skill
          experience(w, child, p.name + ' passed on the skills of a ' + job.toLowerCase() + '.')
        }
        return 'I passed my best craft on to the next generation.'
      }
    },
    'Teach their children'
  ),
  inner(
    'Exchange talents with partner',
    3,
    (p, w) => {
      const q = neighbors(w, p).find((q) => q.id === p.partner)
      if (!q) return 'Choose someone with a partner here.'
      const a = p.life.skills,
        b = q.life.skills
      if (![...Object.keys(a), ...Object.keys(b)].some((k) => (a[k] ?? 0) !== (b[k] ?? 0)))
        return 'These partners have identical skills.'
      return () => {
        p.life.skills = b
        q.life.skills = a
        experience(w, q, 'My hands know the work of ' + p.name + ' instead of my own.')
        return 'I traded my talents with ' + q.name + '.'
      }
    },
    'Swap skills with partner'
  ),
  inner(
    'Forge a friendship',
    1,
    (p, w) => {
      const q = neighbors(w, p).find(
        (q) => !kin(p, q) && !affinity(p, q.id) && !affinity(q, p.id) && room(p, q) && room(q, p)
      )
      if (!q) return 'No unfamiliar neighbor has room for this friendship.'
      return () => {
        link(p, q, 55)
        experience(w, q, 'I found a friend in ' + p.name + '.')
        return 'I found a friend in ' + q.name + '.'
      }
    },
    'Make a friend'
  ),
  inner(
    'Start a feud',
    2,
    (p, w) => {
      const q = neighbors(w, p).find(
        (q) => !kin(p, q) && affinity(p, q.id) >= 25 && affinity(q, p.id) >= 25
      )
      if (!q) return 'Choose someone with a mutual friend outside their family.'
      return () => {
        link(p, q, -65)
        experience(w, q, 'I can no longer trust ' + p.name + '.')
        return 'My friendship with ' + q.name + ' turned bitter.'
      }
    },
    'Turn friends into rivals'
  ),
  inner(
    'Mend rivalries',
    1,
    (p, w) => {
      const rivals = neighbors(w, p).filter((q) => affinity(p, q.id) <= -25 || affinity(q, p.id) <= -25)
      if (!rivals.length) return 'No rivals here to reconcile.'
      return () => {
        for (const q of rivals) {
          // Preserve any affection that already existed in the other direction.
          for (const [a, b] of [
            [p, q],
            [q, p],
          ]) {
            const edge = a.life.bonds.find((edge) => edge.id === b.id)
            if (edge && edge.affinity < 0) edge.affinity = 10
          }
          experience(w, q, 'I made peace with ' + p.name + '.')
        }
        return (
          'I made peace with ' +
          rivals
            .map((q) => q.name)
            .slice(0, 3)
            .join(', ') +
          '.'
        )
      }
    },
    'End their feuds'
  ),
  inner(
    'Strengthen family ties',
    1,
    (p, w) => {
      const relatives = neighbors(w, p).filter(
        (q) =>
          kin(p, q) && room(p, q) && room(q, p) && (affinity(p, q.id) < 90 || affinity(q, p.id) < 90)
      )
      if (!relatives.length) return 'No family here could grow closer.'
      return () => {
        for (const q of relatives) {
          if (!room(p, q)) continue
          tie(p, q, Math.max(90, affinity(p, q.id)))
          tie(q, p, Math.max(90, affinity(q, p.id)))
          experience(w, q, 'I feel closer to ' + p.name + '.')
        }
        return 'My family feels closer than ever.'
      }
    },
    'Deepen family bonds'
  ),
  inner(
    'Spread their faith',
    2,
    (p, w) => {
      const listeners = neighbors(w, p).filter(
        (q) => affinity(q, p.id) >= 25 && Math.abs(p.faith - q.faith) > 1
      )
      if (!listeners.length) return 'No close friends here disagree about faith.'
      return () => {
        for (const q of listeners) {
          q.faith = (p.faith + q.faith) / 2
          experience(w, q, p.name + ' changed my view of the divine.')
        }
        return 'I shared my beliefs with those who trust me.'
      }
    },
    'Share their beliefs'
  ),
]
