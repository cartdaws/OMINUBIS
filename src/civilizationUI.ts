import { feel, needs, reportAdaptation, setting, titles } from './adaptation'
import { nature } from './biology'
import { reportCulture } from './culture'
import { examples, obstacle, progression, worldly } from './divine'
import type { Power } from './edict'
import { devotion } from './divinityUI'
import { era } from './eras'
import { reportMarket } from './markets'
import { reportMigration } from './migration'
import type { Person, Selection, Village, World } from './model'
import { relation, reportPolitics } from './politics'
import { domains, type Domain } from './powers'
import { households, reportSociety, savings } from './society'
import { reportTerritory } from './territory'
import { btn, command, escape as e, icon, num, row, type Icon } from './ui'

const emblems: Record<Domain, Icon> = {
  Creation: 'Sparkles',
  Nature: 'Mountain',
  People: 'Heart',
  Politics: 'Landmark',
  Markets: 'Wheat',
  Culture: 'BookOpen',
  Migration: 'Compass',
  Society: 'FlaskConical',
  Territory: 'MapPin',
  Biology: 'Dna',
  Faith: 'Sun',
  Presence: 'Eye',
  Architect: 'Hammer',
  Beyond: 'Ghost',
  Disasters: 'Zap',
}
export type Page = Domain | 'Essentials'

export function powerTabs(current: Page) {
  const tab = (k: Page, i: Icon, count: number) =>
    `<button type="button" role="tab" aria-selected="${k === current}" class="${k === current ? 'active' : ''}" data-do="domain:${k}">${icon(i, 20)}<span>${k}</span><small>${count}</small></button>`
  return (
    '<div class="domains" role="tablist" aria-label="Domains of power">' +
    tab('Essentials', 'Sparkles', examples.length + worldly.length) +
    Object.entries(domains())
      .map(([k, list]) => tab(k as Domain, emblems[k as Domain], list.length))
      .join('') +
    '</div>'
  )
}
/** Every power in a domain, or every match for a search, with the reason any is out of reach. */
export function powerList(w: World, target: Selection, page: Page, query: string) {
  const match = query.trim().toLowerCase()
  const fits = (p: Power) =>
    [p.phrase, ...(p.aliases ?? [])].some((s) => s.toLowerCase().includes(match))
  const catalog = Object.entries(domains()).flatMap(([k, list]) =>
    match ? list.filter(fits) : k === page ? list : []
  )
  const advertised = w.config.planet ? [...worldly, ...examples] : examples
  const simple = match
    ? advertised.filter((s) => s.toLowerCase().includes(match))
    : page === 'Essentials'
      ? advertised
      : []
  const rank = progression(w).level
  const entries = catalog
    .map((p) => ({ p, reason: obstacle(w, p, target) }))
    .sort((a, b) => +!!a.reason - +!!b.reason)
  return (
    simple.map((x) => btn('cmd:' + x, x, 'Sparkles', 'line')).join('') +
      entries
        .map(
          ({ p, reason }) =>
            `<button type="button" class="line power${reason ? ' dim' : ''}" data-do="cmd:${e(p.phrase)}"><span>${e(p.phrase.replace(/ here$/, ''))}${reason ? `<small>${e(reason)}</small>` : ''}</span>${p.level > rank ? `<small>Level ${p.level}</small>` : icon('ChevronRight', 15)}</button>`
        )
        .join('') || '<p>No power matches. Try a simpler word, such as food, war or school.</p>'
  )
}

export const townTabs = ['Overview', 'Society', 'Economy', 'Politics', 'Culture'] as const
export type TownTab = (typeof townTabs)[number]
export const tabs = (current: TownTab) =>
  '<div class="tabs" role="tablist">' +
  townTabs
    .map(
      (k) =>
        `<button type="button" role="tab" aria-selected="${k === current}" class="${k === current ? 'active' : ''}" data-do="town:${k}">${k}</button>`
    )
    .join('') +
  '</div>'
export function report(w: World, v: Village, tab: TownTab) {
  switch (tab) {
    case 'Society':
      return reportAdaptation(w, v) || '<p>Residents have not formed any institutions yet.</p>'
    case 'Economy':
      return reportMarket(w, v) + reportSociety(w, v)
    case 'Politics':
      return reportPolitics(w, v) + reportTerritory(w, v)
    case 'Culture':
      return devotion(w, v) + reportCulture(w, v) + reportMigration(w, v)
  }
  return ''
}

/** What one resident has and lacks, in the same terms their town acts on. */
export function circumstances(w: World, p: Person) {
  const v = w.villages.find((v) => v.id === p.village)
  if (!v || !w.config.planet) return ''
  const people = w.people.filter((q) => q.village === v.id)
  const r = p.felt ?? feel(w, p, setting(w, v, people))
  const worst = needs.reduce((a, b) => (r[b] < r[a] ? b : a))
  const home = households(people).find((h) => h.includes(p)) ?? [p]
  const firm = v.society?.firms.find((f) => f.owner === p.id || f.staff.includes(p.id))
  return (
    '<h3>Needs</h3>' +
    needs
      .map(
        (k) =>
          `<div class="bar${k === worst && r[k] < 0.7 ? ' lacking' : ''}"><span>${k}</span><div><i style="width:${Math.round(100 * r[k])}%"></i></div><b>${Math.round(100 * r[k])}</b></div>`
      )
      .join('') +
    (r[worst] < 0.7 ? row('Sides with', titles[worst]) : '') +
    row('Purse', (p.coins ?? 0).toFixed(1)) +
    row(
      'Household',
      home.length + (home.length === 1 ? ' person' : ' people') + ' · ' + savings(home).toFixed(1)
    ) +
    (firm ? row(firm.owner === p.id ? 'Owns' : 'Works at', firm.name) : '')
  )
}

export function lawsOfNature(w: World) {
  if (!w.config.planet) return ''
  const n = nature(w)
  return (
    '<h3>Laws of nature</h3>' +
    row('Appetite', n.appetite ? n.appetite + '×' : 'No one needs to eat') +
    row('Food', n.abundance ? 'Unlimited' : 'Finite') +
    row(
      'Movement',
      [n.flight && 'Flight', n.amphibious && 'Amphibious'].filter(Boolean).join(' · ') || 'On foot'
    ) +
    row('Company', n.company ? (n.company > 1 ? 'Craved' : 'Natural') : 'Solitary by nature') +
    row(
      'Other needs',
      [n.sunlight && 'Feeds on sunlight', n.moist && 'Dries out without water']
        .filter(Boolean)
        .join(' · ') || 'None'
    ) +
    '<div class="flex">' +
    command(
      n.appetite ? 'Remove the need for food' : 'Restore natural appetites',
      n.appetite ? 'End hunger' : 'Restore hunger',
      'Wheat'
    ) +
    command(
      n.abundance ? 'Make food finite' : 'Make food unlimited',
      n.abundance ? 'Finite food' : 'Unlimited food',
      'Sprout'
    ) +
    command(
      n.flight ? 'Ground humanity' : 'Let humanity fly',
      n.flight ? 'End flight' : 'Grant flight',
      'Feather'
    ) +
    command(
      n.amphibious ? 'Return humanity to the land' : 'Let humanity live from the sea',
      n.amphibious ? 'End sea life' : 'Grant sea life',
      'Globe'
    ) +
    command(
      n.company === 1 ? 'Make humanity solitary' : 'Restore the need for company',
      n.company === 1 ? 'Make solitary' : 'Restore company',
      'Users'
    ) +
    command(
      n.sunlight ? 'End feeding on sunlight' : 'Let bodies feed on sunlight',
      n.sunlight ? 'End sun feeding' : 'Feed on sunlight',
      'Sun'
    ) +
    command(
      n.moist ? 'Free bodies from water' : 'Bind bodies to water',
      n.moist ? 'Free from water' : 'Bind to water',
      'CloudRain'
    ) +
    '</div>'
  )
}
export function civilizations(w: World) {
  if (!w.config.planet) return ''
  const wars = w.villages.flatMap((v, i) =>
    w.villages.slice(i + 1).flatMap((u) => (relation(v, u) === 'War' ? [v.name + ' and ' + u.name] : []))
  )
  return (
    '<h3>Settlements</h3>' +
    w.villages
      .map((v) => {
        const n = w.people.filter((p) => p.village === v.id).length
        const first = v.adaptation?.factions[0]
        const facts = n
          ? [
              era(v),
              v.government,
              v.society && 'speaks ' + v.society.tongue.name,
              first && titles[first.need].toLowerCase() + ' lead',
            ]
          : ['Abandoned']
        return `<button type="button" class="line" data-do="village:${v.id}">${icon(n ? 'House' : 'Skull')}<span>${e(v.name)} · ${num(n)} people<small>${e(facts.filter(Boolean).join(' · '))}</small></span>${icon('ChevronRight', 15)}</button>`
      })
      .join('') +
    wars.map((s) => row('At war', s)).join('') +
    (w.routes?.length ? row('Active routes', w.routes.length) : '')
  )
}
