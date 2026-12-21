import { readDuration } from './decree'
import { examples, worldly } from './divine'
import type { Selection, World } from './model'
import { lookup, powers } from './powers'
import { endings, errands, lores, sayings, skies, states, things, type Table } from './wording'

// People do not type commands, they say what they want. This module turns loose
// wording into the exact commands the compiler knows. It only proposes: every
// proposal is compiled, checked, previewed and confirmed like a typed command.

const courtesy =
  /^(?:(?:hey|hi|ok|okay|oh|god|now|please|just|also|then|maybe|can|could|would|will|you|we|i|i'd|i'll|want|wants|wanna|like|need|to|gonna|going to|let's|lets|let us|let me|try|help me|should|must|there should be)\s+)+/
const farewell =
  /(?:\s+(?:please|pls|plz|now|right now|for me|thanks|thank you|here|over here|right here|there|over there|at this place|somewhere|again|too|immediately|quickly|instantly|(?:near|by|next to|close to|beside|around|in|at|on|for|to|of) (?:this|the|that) (?:town|village|city|settlement|place|area|person)))+$/
const articles =
  /\b(?:a|an|the|some|any|my|our|their|his|its|new|another|more|a lot of|lots of|lot of|bunch of|many|few|big|huge|giant|small|little|tiny|nice|whole|entire|really|very|super)\b/g
const making =
  /^(?:(?:place|put|put down|add|make|create|build|found|start|spawn|drop|construct|establish|raise|summon|generate|form|begin|send|cast|call|bring|cause|do|trigger|unleash|plant|grow|open|invent|set up|launch|give|get|have|install|introduce|provide|supply|conjure|let there be)\s+)+/
const ending =
  /^(?:stop|end|no|remove|delete|get rid of|cancel|turn off|halt|prevent|cure|destroy|clear|abolish|undo|ban|quit)\s+/
const crowd =
  /\b(?:everyone|everybody|people|humans|humanity|villagers|citizens|residents|inhabitants|population|all|they|them|folks|settlers)\b/
const one =
  /\b(?:him|her|he|she|this (?:person|guy|man|woman|human|villager|one)|that (?:person|guy|man|woman))\b/

const worldwide = /\beveryone\b|humanity|appetite|need for food|^Set (?:fertility|strength|lifespan)/

const squash = (s: string) => s.replace(/\s+/g, ' ').trim()
const bare = (s: string) => squash(s.replace(articles, ' '))
function find(table: Table, s: string, single: boolean) {
  for (const [pattern, say] of table)
    if (pattern.test(s)) return typeof say === 'function' ? say(single) : say
}

/** The commands a loose wording most plainly asks for, without its place or duration. */
function meaning(s: string, single: boolean): string[] {
  const core = bare(s)
  if (!core) return []
  const out: (string | undefined)[] = []
  const taught = core.match(
    /^(?:teach|show|give|reveal|invent|discover|unlock|research|learn|introduce) (.+)$/
  )
  const lore = taught && lores.find(([p]) => p.test(taught[1]))
  if (lore) out.push(lore[1])
  out.push(find(sayings, core, single))
  if (ending.test(core))
    out.push(find(endings, core.replace(ending, '').replace(/^all (?:of )?/, ''), single))
  // Try every split, since “make all of them live forever” has two verbs.
  const words = core
    .replace(/^(?:make|let|turn|help|allow|force|cause|get|keep|have|set) /, '')
    .split(' ')
  for (let i = 1; i < words.length; i++) {
    const who = words.slice(0, i).join(' ')
    const what = words
      .slice(i)
      .join(' ')
      .replace(/^(?:(?:to|be|become|into|feel|as|able to) )+/, '')
    if (/^(?:it|weather|world|planet|earth|climate|everything|land|ground|place|this place)$/.test(who))
      out.push(find(skies, what, single))
    if (one.test(who) || crowd.test(who)) out.push(find(states, what, single || one.test(who)))
  }
  const thing = core.replace(making, '')
  out.push(find(things, thing, single))
  // “Food for everyone”, “give them houses”
  const gift =
    thing.match(/^(.+?) (?:for|to) .+$/) ??
    thing.match(/^(?:them|people|everyone|us|me|him|her|town|city|village) (.+)$/)
  if (gift) out.push(find(things, gift[1], single))
  return [...new Set(out.filter((x): x is string => !!x))]
}

// ——— Spelling ———
const common =
  'a an the and or of to in on at by for from with without near here there this that these those it is be been are was i me my you your they we us our he him his she her them their who what when where why how all some any no not every each two three four five six seven eight nine ten hundred thousand more most less much many few new old big small great little good bad day week month season year please now just can could will would should want need like let make get go give take put place add create build start stop turn set say tell talk speak show see look help keep bring send call have has do does did than then into over under around between among up down out off back away again only also very really too so if as but about after before world planet earth land sea sky god human person people man men woman women child town city village house home farm bridge church temple school war peace food water rain snow sun hot cold warm heat fire tree forest mountain river lake island gold rich poor happy sad sick healthy strong smart fast slow live life die dead death kill love hate fight friend king queen leader hello move walk run fly swim sleep eat work play everyone everybody delete remove destroy found wings forever light right night sight bear beer bigger smaller taller robot pyramid phone car dragon dinosaur ghost ship boat train talk think feel hear bad worse worst best same other degree celsius villager settler citizen'
let lexicon: Set<string> | undefined
function vocabulary() {
  if (lexicon) return lexicon
  lexicon = new Set(common.split(' '))
  const phrases = powers().flatMap((p) => [p.phrase, ...(p.aliases ?? [])])
  for (const phrase of [...phrases, ...examples, ...worldly])
    for (const word of phrase.toLowerCase().match(/[a-z]+/g) ?? []) lexicon.add(word)
  // Filler words are known too, so “anothr” is read as “another”.
  const filler = [courtesy, farewell, articles, making, ending, crowd].map((x) => [x] as const)
  for (const table of [things, endings, states, skies, sayings, filler])
    for (const [pattern] of table)
      for (const word of pattern.source.match(/[a-z]{4,}/g) ?? []) lexicon.add(word)
  return lexicon
}
/** Edit distance that counts two swapped letters as one slip. */
function slips(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 2) return 9
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 0; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + +(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1)
    }
  return d[a.length][b.length]
}
const unfamiliar = (word: string) =>
  /^[a-z]{3,}$/.test(word) && !vocabulary().has(word) && !vocabulary().has(word.replace(/e?s$/, ''))
/** Slips rarely touch the first letter. Without this, “light” would become “fight”. */
const plausible = (typed: string, word: string) =>
  typed[0] === word[0] || (typed[0] === word[1] && typed[1] === word[0])
/** Likely readings of a misspelled command. Names of people and towns are left alone. */
function spellings(w: World, s: string): string[] {
  const words = vocabulary()
  const parts = s.split(' ')
  if (!parts.some(unfamiliar)) return []
  const names = new Set(
    [...w.villages, ...w.people, ...(w.species ?? [])].flatMap((x) => x.name.toLowerCase().split(' '))
  )
  let out = ['']
  let changed = false
  for (const part of parts) {
    let choices = [part]
    if (unfamiliar(part) && !names.has(part)) {
      const limit = part.length >= 7 ? 2 : 1
      const near = [...words]
        .filter((x) => x.length >= 3 && plausible(part, x))
        .map((x) => ({ x, d: slips(part, x) }))
        .filter(({ d }) => d <= limit)
        .sort((a, b) => a.d - b.d || +(b.x[0] === part[0]) - +(a.x[0] === part[0]))
        .slice(0, 4)
      if (near.length) {
        choices = near.map(({ x }) => x)
        changed = true
      }
    }
    out = out.flatMap((o) => choices.map((c) => (o ? o + ' ' : '') + c)).slice(0, 48)
  }
  return changed ? out : []
}

// ——— Likeness ———
const alike: Record<string, string> = {}
for (const group of [
  'make create build put add establish form raise start begin open launch construct',
  'stop end remove abolish delete destroy demolish cancel',
  'town city village settlement place',
  'people humanity humans everyone residents villagers person',
  'teach reveal invent show introduce',
  'temple church',
  'food meal grain rations',
  'death die life',
  'faith religion belief',
  'war fight conflict',
  'peace truce',
])
  for (const word of group.split(' ')) alike[word] ??= group.split(' ')[0]
alike.building = 'building'
const stem = (s: string) => (s.length > 4 ? s.replace(/(?:ing|ed|es|s)$/, '') : s)
const dull = new Set(
  'a an the here this that of in to for on at it my me their them is be with and all some new i want please'.split(
    ' '
  )
)
const tokens = (s: string) => [
  ...new Set(
    (s.toLowerCase().match(/[a-z]+/g) ?? [])
      .filter((x) => !dull.has(x))
      .map((x) => alike[x] ?? alike[stem(x)] ?? stem(x))
  ),
]
let catalog: { say: string; bag: string[] }[] | undefined
const rarity = new Map<string, number>()
function shelf() {
  if (catalog) return catalog
  const phrases = powers().flatMap((p) =>
    [p.phrase, ...(p.aliases ?? [])].map((s) => ({ say: p.phrase, bag: tokens(s) }))
  )
  const samples = [...examples, ...worldly].map((s) => ({ say: s, bag: tokens(s) }))
  // Everyday nouns lead to the same commands while the player is still typing.
  const nouns = things.flatMap(([pattern, say]) =>
    (pattern.source.match(/[a-z]{4,}/g) ?? []).map((x) => ({
      say: typeof say === 'function' ? say(false) : say,
      bag: tokens(x),
    }))
  )
  catalog = [...phrases, ...samples, ...nouns].filter(({ bag }) => bag.length)
  const seen = new Map<string, number>()
  for (const { bag } of catalog) for (const t of bag) seen.set(t, (seen.get(t) ?? 0) + 1)
  for (const [t, n] of seen) rarity.set(t, Math.log(1 + catalog.length / n))
  return catalog
}
/** Commands ranked by how much of their meaning they share with some words. */
function kindred(s: string): { say: string; score: number }[] {
  const list = shelf()
  const ask = tokens(s)
  if (!ask.length) return []
  const weight = (t: string) => rarity.get(t) ?? 6
  const total = ask.reduce((n, t) => n + weight(t), 0)
  const last = ask.at(-1)!
  const best = new Map<string, number>()
  for (const { say, bag } of list) {
    let shared = 0
    for (const t of bag)
      if (ask.includes(t)) shared += weight(t)
      // A word still being typed counts for part of what it may become.
      else if (last.length >= 3 && t.startsWith(last)) shared += 0.6 * weight(t)
    // Sharing only a verb such as “make” says nothing about what is wanted.
    if (
      !shared ||
      !bag.some((t) => t !== 'make' && t !== 'stop' && (ask.includes(t) || t.startsWith(last)))
    )
      continue
    const size = bag.reduce((n, t) => n + weight(t), 0)
    best.set(say, Math.max(best.get(say) ?? 0, (2 * shared) / (total + size)))
  }
  return [...best]
    .map(([say, score]) => ({ say, score }))
    .sort((a, b) => b.score - a.score || a.say.length - b.say.length)
}

// ——— Entry points ———
const spoken =
  /^(?:tell|say|speak|talk|preach|proclaim|announce|whisper|message|yell|shout|scream|ask|command|order|warn)\b/i
function speech(w: World, raw: string, target: Selection): string[] {
  // A colon marks an exact command, which has already explained why it cannot work.
  if (/^(?:say|proclaim|preach|announce)\b[^:]*:/i.test(raw)) return []
  const m =
    raw.match(
      /^(?:tell|ask|command|order|warn|speak to|talk to|say to|preach to|yell at|shout at)\s+(everyone|everybody|people|the people|them|all|all of them|humanity|the world|villagers|the villagers|him|her|this person)(?:\s*[:,]\s*|\s+(?:that\s+|to\s+)?)(.+)$/i
    ) ?? raw.match(/^(?:say|preach|proclaim|announce|yell|shout|scream)()\s*[:,]?\s+(?:that\s+)?(.+)$/i)
  const words = m?.[2].replace(/^["“”']|["“”']$/g, '').trim()
  if (!m || !words) return []
  const text = words[0].toUpperCase() + words.slice(1)
  const personal = /^(?:him|her|this person)$/i.test(m[1])
  if (target.person !== undefined && (personal || /^them$/i.test(m[1])))
    return ['Tell this person: ' + text]
  if (personal) return []
  return [(w.avatar && /^say/i.test(raw) ? 'Say: ' : 'Proclaim: ') + text]
}

/** Replace the name of a person or town with a pointer to them. */
export function locate(w: World, input: string): { text: string; target: Selection } | undefined {
  const text = squash(input)
  // In speech only the listener is a target. Names in the message stay as they are.
  const heard = spoken.test(text) ? text.split(' ').slice(0, 5).join(' ') : text
  const at = (name: string) => {
    const i = heard
      .toLowerCase()
      .search(new RegExp('(?<![a-z])' + name.toLowerCase().replace(/[^a-z ]/g, '.') + '(?![a-z])'))
    return i < 0 || (heard !== text && heard.slice(0, i).trim().split(' ').length > 2) ? -1 : i
  }
  const swap = (name: string, word: string) =>
    text.slice(0, at(name)) + word + text.slice(at(name) + name.length)
  const towns = w.villages.filter((v) => at(v.name) >= 0)
  let folk = w.people.filter((p) => at(p.name) >= 0)
  let called = folk[0]?.name
  if (!folk.length) {
    const words = new Set(
      (heard.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((x) => !vocabulary().has(x))
    )
    folk = w.people.filter((p) => words.has(p.name.split(' ')[0].toLowerCase()))
    called = folk[0]?.name.split(' ')[0]
  }
  if (towns.length + folk.length !== 1) return
  return folk.length
    ? { text: swap(called!, 'this person'), target: { person: folk[0].id } }
    : { text: swap(towns[0].name, 'this town'), target: { village: towns[0].id } }
}

/** Exact commands that a loose wording might mean, best first. */
export function rephrase(w: World, input: string, target: Selection): string[] {
  const raw = squash(input.replace(/[.!?…]+$/, ''))
  if (spoken.test(raw)) return speech(w, raw, target)
  const lower = squash(raw.toLowerCase().replace(/[’‘]/g, "'").replace(/[,;]/g, ' '))
  // Two wishes at once, or a refusal, are left for the player to restate.
  if (/\b(?:and|but|not|don't|dont|except|without|capable)\b/.test(lower.replace('adam and eve', '')))
    return []
  const out: string[] = []
  for (const text of [lower, ...spellings(w, lower)]) {
    const plain = text.replace(courtesy, '').replace(farewell, '')
    const timed = readDuration(plain)
    // “For 0 days” is a mistake to report, not a wish without an end.
    if (timed && !(timed.days > 0)) return []
    const rest = timed?.rest ?? plain
    const tail = timed ? ` for ${timed.days} days` : ''
    if (plain !== lower) out.push(rest + tail)
    // Never guess past a word we do not know. It may name a place that does not exist.
    if (rest.split(' ').some(unfamiliar)) continue
    const single =
      target.person !== undefined && !/\b(?:everyone|everybody|people|humanity|humans|all)\b/.test(rest)
    if (/\d/.test(rest)) {
      // Keep the number the player gave. Only settle what it counts.
      const n = rest.match(/^(?:[a-z ]+ )?(\d+) (?:new |more )?([a-z]+)(?: (?:to|for) [a-z ]+)?$/)
      if (n && /^(?:people|humans?|villagers?|settlers?|citizens|men|women|persons)$/.test(n[2]))
        out.push(`Spawn ${n[1]} humans${tail}`)
      if (n && /^(?:food|wood|stone)$/.test(n[2])) out.push(`Give ${n[1]} ${n[2]}${tail}`)
      const heat = rest.match(/^(?:make|set|turn) .*?(-?\d+) ?(?:°c?|degrees?|celsius)$/)
      if (heat) out.push(`Set temperature to ${heat[1]}°C${tail}`)
      continue
    }
    // A wish about one town must not quietly become a wish about the whole world.
    const local = /\bthis (?:town|village|city|settlement)\b/.test(text) || one.test(rest)
    for (const say of meaning(rest, single || (one.test(rest) && !crowd.test(rest))))
      if (!local || !worldwide.test(say)) out.push(say + tail)
  }
  return [...new Set(out)]
}

/** One clear winner among similar commands, or nothing when several are close. */
export function resemble(input: string): string | undefined {
  const s = input.toLowerCase()
  if (spoken.test(s) || one.test(s)) return
  // Likeness ignores what a verb does to its object. Never let “end” find “start”.
  if (
    /\b(?:stop|end|no|remove|delete|cancel|undo|prevent|halt|ban|abolish|destroy|kill|never|less)\b/.test(
      s
    )
  )
    return
  if (/\d|\b(?:this|and|but|not|don't|dont|without|forget|capable)\b/.test(s)) return
  const [a, b] = kindred(s.replace(courtesy, ''))
  if (a && a.score >= 0.75 && a.score - (b?.score ?? 0) >= 0.08) return a.say
}

/** Commands worth offering while the player types, or when nothing fits. */
export function suggest(w: World, input: string, target: Selection, count = 4): string[] {
  const text = squash(input.toLowerCase())
  if (text.length < 2) return []
  const near = rephrase(w, input, target).filter((s) => /^[A-Z]/.test(s))
  // Finish the word being typed, so “relig” already offers religion.
  const last = text.split(' ').at(-1)!
  const finished =
    last.length < 3 || vocabulary().has(last) ? [] : [...vocabulary()].filter((x) => x.startsWith(last))
  const typed = finished.slice(0, 5).map((x) => text.slice(0, -last.length) + x)
  for (const s of [text, ...typed, ...(typed.length ? [] : spellings(w, text).slice(0, 3))])
    near.push(
      ...kindred(s.replace(courtesy, ''))
        .filter((x) => x.score > 0.2)
        .slice(0, count + 2)
        .map((x) => x.say)
    )
  return [...new Set(near.map((s) => lookup(s)?.phrase ?? s))].slice(0, count)
}

const amounts: Record<string, number> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  five: 5,
  ten: 10,
  twenty: 20,
  fifty: 50,
  hundred: 100,
}
/** A request about time or menus, as the action the interface performs for it. */
export function errand(input: string): string | undefined {
  const whole = squash(input.toLowerCase().replace(/[.!?]+$/, ''))
  const s = whole.replace(courtesy, '').replace(farewell, '')
  const skip = s.match(
    /^(?:skip|advance|fast forward|jump|go|wait|pass)(?: (?:ahead|forward|time|by|to|for))*(?: (\d+|[a-z]+))? (day|week|month|season|year|decade|century|centurie)s?(?: (?:ahead|forward|later))?$/
  )
  if (skip) {
    const n = skip[1] ? (amounts[skip[1]] ?? +skip[1]) : 1
    const unit = {
      day: 1,
      week: 7,
      month: 30,
      season: 30,
      year: 120,
      decade: 1200,
      century: 12000,
      centurie: 12000,
    }[skip[2]]!
    return n >= 1 && n * unit <= 12000 ? 'skip:' + n * unit : undefined
  }
  const forms = [whole, s, squash(s.replace(/\b(?:the|a|an)\b/g, ' '))]
  if (/^(?:what|how)\b.*\b(?:do|play|work|say|type)\b/.test(whole)) return 'powers'
  return errands.find(([p]) => forms.some((x) => p.test(x)))?.[1]
}
