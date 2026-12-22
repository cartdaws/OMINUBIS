import type { World } from './model'
import { beliefOf, judged } from './beyond'
import { btn, command, escape as e, num, pct, row, title } from './ui'

const whoLabel = {
  everyone: 'Everyone',
  faithful: 'Those who held you in high regard',
  faithless: 'Those who thought little of you',
  merciful: 'The merciful',
  cruel: 'The severe and cruel',
} as const

/** The rules of death as they are, beside what the living believe about them. */
export function beyondPage(w: World) {
  const b = w.beyond
  const souls = w.souls.length
  const reborn = w.souls.filter((s) => s.reborn !== undefined).length
  const unplaced = w.souls.filter((s) => s.reborn === undefined && s.realm === undefined).length
  const truth =
    '<h3>How death works</h3><p class="hint">These are the true rules. Nobody alive can read them.</p>' +
    row('Afterlife', w.afterlife ? 'Souls are kept' : 'Nothing survives death') +
    (w.afterlife
      ? row(
          'Judgment',
          judged(b) ? 'Souls go where their lives lead them' : 'Every soul goes to the same place'
        ) +
        row(
          'Return',
          b?.return
            ? b.return.memory
              ? 'Souls are born again, remembering'
              : 'Souls are born again, forgetting'
            : 'Souls do not return'
        ) +
        row(
          'The dead speak',
          b?.voice === 'dreams'
            ? 'In the dreams of those who loved them'
            : b?.voice === 'priests'
              ? 'To priests'
              : 'Never'
        ) +
        (b?.realms.length
          ? '<h4>Realms</h4>' +
            b.realms
              .map(
                (r) =>
                  `<div class="explain ${r.mood === 'paradise' ? 'supported' : r.mood === 'torment' ? 'partly' : ''}"><b>${e(r.name)}</b><span class="verdict">${r.mood === 'paradise' ? 'paradise' : r.mood === 'torment' ? 'torment' : 'quiet'}</span><p>For ${whoLabel[r.who].toLowerCase()}. ${num(r.souls)} soul${r.souls === 1 ? '' : 's'} here.</p></div>`
              )
              .join('')
          : '<p class="hint">There are no realms. Kept souls simply wait.</p>') +
        row('Souls kept', num(souls)) +
        (b?.realms.length ? row('Between realms', num(unplaced)) : '') +
        row('Born again', num(reborn)) +
        (b?.return ? row('Waiting to return', num(b.waiting.length)) : '') +
        (b?.voice ? row('Times the dead reached someone', num(b.dreams)) : '')
      : '')
  const living = w.people.filter((p) => p.health > 0)
  const share = (i: 0 | 1 | 2) =>
    living.filter((p) => beliefOf(p)[i] > 0.5).length / (living.length || 1)
  const shaped = living.filter((p) => p.beyond).length
  const towns = w.villages
    .map((v) => ({ v, people: living.filter((p) => p.village === v.id) }))
    .filter((t) => t.people.length >= 5)
    .slice(0, 8)
  const rememberers = living.filter(
    (p) => p.past?.length && p.memories.some((m) => m.includes('Remembers being'))
  )
  const beliefs =
    '<h3>What the living believe</h3><p class="hint">Beliefs start from temperament and faith. They change only through what people live through and hear from one another.</p>' +
    row('Believe something survives death', pct(share(0))) +
    row('Expect the dead to be judged', pct(share(1))) +
    row('Expect the dead to return', pct(share(2))) +
    row('Beliefs shaped by experience or talk', num(shaped)) +
    (rememberers.length ? row('Children who remember a past life', num(rememberers.length)) : '') +
    (towns.length
      ? `<table class="contrast"><thead><tr><th>Town</th><th>Survival</th><th>Judgment</th><th>Return</th></tr></thead><tbody>${towns
          .map(({ v, people }) => {
            const mean = (i: 0 | 1 | 2) =>
              pct(people.reduce((s, p) => s + beliefOf(p)[i], 0) / people.length)
            return `<tr><td>${e(v.name)}</td><td>${mean(0)}</td><td>${mean(1)}</td><td>${mean(2)}</td></tr>`
          })
          .join('')}</tbody></table>`
      : '')
  const has = (mood: string, who: string) => !!b?.realms.some((r) => r.mood === mood && r.who === who)
  const powers = w.afterlife
    ? '<h4>Shape what follows death</h4><div class="flex">' +
      (has('paradise', 'faithful')
        ? ''
        : command('Open a paradise for the faithful', 'Paradise for the faithful', 'Sun')) +
      (has('torment', 'faithless')
        ? ''
        : command('Open a place of torment for the faithless', 'Torment for the faithless', 'Skull')) +
      (has('quiet', 'everyone')
        ? ''
        : command('Open a quiet realm for everyone', 'Quiet realm', 'Moon')) +
      (b?.return
        ? command('Stop the dead returning', 'Stop return', 'X')
        : command('Let the dead return remembering', 'Return, remembering', 'Undo2')) +
      (b?.voice
        ? command('Silence the dead', 'Silence them', 'X')
        : command('Let the dead speak in dreams', 'Speak in dreams', 'Feather')) +
      (b?.realms.length ? command('Close every realm', 'Close realms', 'X') : '') +
      '</div>'
    : `<div class="flex">${command('Establish an afterlife', 'Establish an afterlife', 'Sparkles')}</div>`
  return (
    title('Death: rules and beliefs', 'Ghost') +
    truth +
    powers +
    beliefs +
    btn('history', 'Chronicle', 'ScrollText', 'chip')
  )
}

/** Lines for one soul or one body that carries an old soul. */
export function soulLines(w: World, id: number) {
  const s = w.souls.find((x) => x.id === id) ?? w.people.find((x) => x.id === id)
  if (!s) return ''
  const realm = w.beyond?.realms.find((r) => r.id === s.realm)
  const reborn =
    s.reborn !== undefined
      ? (w.people.find((p) => p.id === s.reborn) ?? w.souls.find((p) => p.id === s.reborn))
      : undefined
  return (
    (realm ? row('Realm', realm.name) : '') +
    (reborn ? row('Born again as', reborn.name) : '') +
    (s.past?.length ? row('Lived before as', s.past.join(', ')) : '')
  )
}
