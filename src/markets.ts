import { linked } from './architect'
import { clamp, log, worldDistance, YEAR, type Person, type Village, type World } from './model'
import type { Context, Power } from './edict'
import { carriers, mouths, reserves } from './biology'
import { tradeFactor } from './politics'
import { dealRate } from './society'
import { traffic } from './territory'

// Money circulates between the common treasury (v.wealth) and resident purses.
// Market production in civDay and explicit divine minting are separate money sources.
// A ration's local price is an index. Towns recover part of the cost through a
// shared food bill, but lack of money never locks a resident out of communal food.
export const laws = {
  taxFree: ['Abolish income tax', 'Abolish taxes', 'End taxation'],
  progressive: ['Tax the rich', 'Tax the wealthy', 'Introduce a wealth tax'],
  flatPay: ['Mandate equal pay', 'Equal pay for equal work'],
  minimum: ['Set a minimum wage', 'Raise the wage floor'],
  basic: ['Guarantee a basic income', 'Introduce universal basic income'],
  pension: ['Establish pensions', 'Pay the elderly'],
  children: ['Pay child benefits', 'Support children'],
  sick: ['Fund sick leave', 'Guarantee sick pay'],
  freeMeals: ['Make meals free', 'Abolish food fees'],
  kitchen: ['Open a soup kitchen', 'Feed the hungry'],
  grainStores: ['Preserve surplus grain', 'Insulate the granaries'],
  farm: ['Subsidize farming', 'Pay farm subsidies'],
  works: ['Fund public works', 'Hire construction crews'],
  cap: ['Cap food prices', 'Set a food price ceiling'],
  floor: ['Guarantee crop prices', 'Set a grain price floor'],
  caravans: ['Organize trade caravans', 'Establish a merchant guild'],
  embargo: ['Impose a trade embargo', 'Ban trade', 'Close the markets'],
  relief: ['Organize famine relief', 'Automate emergency imports'],
} as const
type Law = keyof typeof laws
export type Market = Partial<Record<Law, boolean>> & {
  wages: number
  taxes: number
  fees: number
  benefits: number
  workers: number
  poor: number
  lossAvoided: number
  served: number
}

const ledger = (): Market => ({
  wages: 0,
  taxes: 0,
  fees: 0,
  benefits: 0,
  workers: 0,
  poor: 0,
  lossAvoided: 0,
  served: 0,
})
const policies = Object.keys(laws) as Law[]
const residents = (w: World, v: Village) => w.people.filter((p) => !p.frozen && p.village === v.id)
const savings = (group: Person[]) => group.reduce((sum, p) => sum + (p.coins ?? 0), 0)

function wage(p: Person, m: Market, productivity: number) {
  if (p.age < 14 * YEAR || p.action === 'Sleeping' || p.health <= 25) return 0
  const farm = p.action === 'Gathering' || p.action === 'Farming'
  const skill = p.life?.skills[p.action === 'Gathering' ? 'Forager' : p.job] ?? 0
  const base = m.flatPay
    ? 0.09
    : (0.055 + 0.045 * skill) * (farm ? 0.6 + productivity : p.action === 'Crafting' ? 1.5 : 1)
  return m.minimum ? Math.max(0.085, base) : base
}

function benefit(p: Person, m: Market) {
  return (
    (m.basic ? 0.02 : 0) +
    (m.pension && p.age >= 60 * YEAR ? 0.045 : 0) +
    (m.children && p.age < 14 * YEAR ? 0.03 : 0) +
    (m.sick && p.health < 60 ? 0.05 : 0)
  )
}

// Dry years shrink the harvest, including the marginal gains from farm labor.
// Public projects, improved storage and extra field shifts share the payroll
// shortfall with workers when funds run low, without creating overdrafts.
function production(w: World, v: Village, m: Market, funded: number, farmers: number, builders: number) {
  const flow = v.flow
  if (m.works && builders && funded > 0) {
    const site = w.buildings.find((b) => b.village === v.id && b.progress < 1 && !b.ruin)
    if (site) {
      site.progress = Math.min(1, site.progress + 0.025 * Math.sqrt(builders) * funded)
      w.structuresVersion++
      if (site.progress === 1)
        log(
          w,
          'build',
          v.name + ' completed a ' + site.kind.toLowerCase() + ' through public works.',
          site
        )
    }
  }
  if (!flow || flow.day !== w.day) return
  if (m.farm && farmers && flow.farms) {
    const surplus = flow.harvest * 0.18 * clamp(farmers / flow.farms) * funded
    flow.harvest += surplus
    v.food += surplus
  }
  if (m.grainStores && m.workers) {
    m.lossAvoided = flow.spoiled * 0.55 * funded
    flow.spoiled -= m.lossAvoided
    v.food += m.lossAvoided
  }
}

function settle(w: World, v: Village, group: Person[]) {
  const m = (v.market ??= ledger())
  Object.assign(m, ledger())
  if (m.cap) v.price = Math.min(1, v.price)
  if (m.floor) v.price = Math.max(1.5, v.price)
  const flow = v.flow?.day === w.day ? v.flow : undefined
  const n = group.length
  const productivity = clamp(((flow?.gathered ?? 0) + (flow?.harvest ?? 0)) / n)
  const bill = m.freeMeals ? 0 : (0.05 * v.price * (flow?.meals ?? 0)) / n
  let demand = 0,
    need = 0,
    farmers = 0,
    builders = 0
  for (const p of group) {
    const pay = wage(p, m, productivity)
    if (pay) {
      m.workers++
      if (p.action === 'Farming') farmers++
      if (p.action === 'Building') builders++
    }
    demand += pay + benefit(p, m)
    if (m.kitchen && p.hunger > 30) need += (p.hunger - 30) / 20
  }
  const bonus = (action: string) =>
    (m.grainStores ? 0.005 : 0) +
    (m.farm && action === 'Farming' ? 0.035 : 0) +
    (m.works && action === 'Building' ? 0.04 : 0)
  demand +=
    (m.grainStores ? m.workers * 0.005 : 0) +
    (m.farm ? farmers * 0.035 : 0) +
    (m.works ? builders * 0.04 : 0)
  // Leave funds for inter-village trade. Scale all payouts in the same proportion.
  const funded = demand > 0 ? clamp((0.3 * v.wealth) / demand) : 0
  production(w, v, m, funded, farmers, builders)
  const served = need > 0 ? clamp(v.food / need) : 0
  const povertyLine = 0.1 * v.price
  for (const p of group) {
    const base = wage(p, m, productivity)
    const gross = base ? (base + bonus(p.action)) * funded : 0
    const welfare = benefit(p, m) * funded
    const purse = p.coins ?? 0
    const tax = (m.taxFree ? 0 : 0.15 * gross) + (m.progressive ? 0.03 * Math.max(0, purse - 2) : 0)
    const balance = purse + gross + welfare - tax
    const fee = Math.min(bill, balance)
    p.coins = balance - fee
    m.wages += gross
    m.taxes += tax
    m.benefits += welfare
    m.fees += fee
    if (p.coins < povertyLine) m.poor++
    if (served && p.hunger > 30) {
      const extra = (p.hunger - 30) * served
      p.hunger -= extra
      m.served += extra / 20
    }
  }
  v.wealth += m.taxes + m.fees - m.wages - m.benefits
  v.food = Math.max(0, v.food - m.served)
  if (flow) flow.meals += m.served
  // Low purchasing power matters most when reserves are also depleted.
  const scarcity = clamp(1 - reserves(v.food, mouths(w, group)) / 6)
  v.stability = clamp(v.stability - (0.65 * scarcity * m.poor) / n + 0.25 * clamp(m.served / n), 0, 100)
}

function route(w: World, home: Village, aid: boolean) {
  if (home.market?.embargo) return
  const locals = residents(w, home)
  if (!locals.length) return
  const n = mouths(w, locals)
  const ease = carriers(w, locals)
  const roads = linked(w, home)
  let best: { other: Village; amount: number; cost: number; score: number } | undefined
  for (const other of w.villages) {
    if (other === home || other.frozen || other.market?.embargo) continue
    const tariff = tradeFactor(home, other)
    if (!Number.isFinite(tariff)) continue
    const neighbors = residents(w, other)
    if (!neighbors.length) continue
    const population = mouths(w, neighbors)
    const distance = worldDistance(w, home, other)
    const fee =
      distance *
      (home.market?.caravans || other.market?.caravans ? 0.005 : 0.01) *
      (1 - 0.5 * ease.air) *
      (roads(other) ? 0.6 : 1) *
      dealRate(other)
    const price = other.price * (1 + fee) * tariff
    const amount = Math.floor(
      aid
        ? Math.min(home.food - 5 * n, 12 * population - other.food)
        : Math.min(other.food - 10 * population, n * 4, home.wealth / price)
    )
    const score = aid ? reserves(other.food, population) : price
    if (amount > 0 && (!best || best.score > score))
      best = { other, amount, cost: aid ? 0 : price * amount, score }
  }
  return best
}

function ship(w: World, home: Village, aid: boolean) {
  const offer = route(w, home, aid)
  if (!offer) return
  const { other, amount, cost } = offer
  const [from, to] = aid ? [home, other] : [other, home]
  from.food -= amount
  to.food += amount
  if (from.flow) from.flow.trade -= amount
  if (to.flow) to.flow.trade += amount
  traffic(w, from, to, amount)
  from.wealth += cost
  to.wealth = Math.max(0, to.wealth - cost)
  log(
    w,
    'society',
    from.name + (aid ? ' donated ' : ' sold ') + amount + ' emergency rations to ' + to.name + '.',
    to
  )
}

export function marketsDay(w: World) {
  const groups = new Map<number, Person[]>()
  for (const p of w.people) {
    if (p.frozen) continue
    const group = groups.get(p.village)
    if (group) group.push(p)
    else groups.set(p.village, [p])
  }
  for (const v of w.villages) {
    const group = groups.get(v.id)
    if (v.frozen || !group) continue
    if (w.day % 5 === 0 && v.market?.relief && v.food < 3 * mouths(w, group)) ship(w, v, false)
    settle(w, v, group)
  }
}

function power(
  phrase: string,
  run: (v: Village, group: Person[], w: World) => void,
  validation?: (v: Village, group: Person[], w: World) => string | undefined,
  aliases: string[] = [],
  level: Power['level'] = 2
): Power {
  return {
    phrase,
    scope: 'village',
    level,
    aliases,
    check({ w, village: v }: Context) {
      if (v.frozen) return 'Resume local time before changing the economy.'
      const group = residents(w, v)
      if (!group.length) return 'Choose a village with active inhabitants.'
      return validation?.(v, group, w)
    },
    apply({ w, village: v }: Context) {
      run(v, residents(w, v), w)
    },
  }
}

const noMoney = (v: Village) => (v.wealth < 0.01 ? 'The public treasury is empty.' : undefined)
const noSavings = (_v: Village, group: Person[]) =>
  savings(group) < 0.01 ? 'Residents have no savings yet.' : undefined

export const marketPowers: Power[] = [
  ...policies.map((key) => {
    const [phrase, ...aliases] = laws[key]
    return power(
      phrase,
      (v) => {
        const m = (v.market ??= ledger())
        m[key] = true
        if (key === 'cap') {
          delete m.floor
          v.price = Math.min(1, v.price)
        }
        if (key === 'floor') {
          delete m.cap
          v.price = Math.max(1.5, v.price)
        }
      },
      (v) => (v.market?.[key] ? 'This policy is already in effect.' : undefined),
      aliases,
      1
    )
  }),
  power(
    'Lift the embargo',
    (v) => {
      delete v.market!.embargo
    },
    (v) => (v.market?.embargo ? undefined : 'Trade is already open.'),
    ['Restore trade']
  ),
  power(
    'Repeal economic laws',
    (v) => {
      for (const key of policies) delete v.market![key]
    },
    (v) =>
      policies.some((key) => v.market?.[key]) ? undefined : 'No special economic policies are active.',
    ['Reset the economy']
  ),
  power(
    'Mint coins',
    (v, g) => {
      v.wealth += 5 * g.length
    },
    undefined,
    ['Mint money', 'Fill the treasury']
  ),
  power(
    'Destroy the treasury',
    (v) => {
      v.wealth = 0
    },
    noMoney,
    ['Burn public funds'],
    3
  ),
  power(
    'Pay a public dividend',
    (v, g) => {
      const pool = v.wealth / 2
      v.wealth -= pool
      for (const p of g) p.coins = (p.coins ?? 0) + pool / g.length
    },
    noMoney,
    ['Distribute treasury funds']
  ),
  power(
    'Redistribute wealth',
    (_v, g) => {
      const mean = savings(g) / g.length
      for (const p of g) p.coins = mean
    },
    (_v, g) =>
      g.every((p) => (p.coins ?? 0) === (g[0].coins ?? 0))
        ? 'Everyone already holds the same savings.'
        : undefined,
    ['Equalize wealth']
  ),
  power(
    'Confiscate private fortunes',
    (v, g) => {
      v.wealth += savings(g)
      for (const p of g) p.coins = 0
    },
    noSavings,
    ['Nationalize savings'],
    3
  ),
  power(
    'Collect an emergency levy',
    (v, g) => {
      const mean = savings(g) / g.length
      for (const p of g) {
        const levy = Math.max(0, (p.coins ?? 0) - mean) / 2
        if (levy) {
          p.coins! -= levy
          v.wealth += levy
        }
      }
    },
    (_v, g) =>
      g.every((p) => (p.coins ?? 0) === (g[0].coins ?? 0))
        ? 'No resident holds above-average wealth.'
        : undefined
  ),
  power(
    'Import emergency food',
    (v, _g, w) => ship(w, v, false),
    (v, _g, w) =>
      route(w, v, false)
        ? undefined
        : 'No open supplier with ten days of surplus and an affordable price.',
    ['Buy grain']
  ),
  power(
    'Send food aid',
    (v, _g, w) => ship(w, v, true),
    (v, _g, w) =>
      route(w, v, true)
        ? undefined
        : 'Aid requires spare food, open trade and a settlement short of food.',
    ['Donate rations']
  ),
]

function row(label: string, value: number | string) {
  const safe = String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  return '<div class="row"><span>' + label + '</span><b>' + safe + '</b></div>'
}
const amount = (n: number) => n.toFixed(2)

export function reportMarket(w: World, v: Village): string {
  const m = v.market
  const group = residents(w, v)
  const total = savings(group)
  const wallets = group.map((p) => p.coins ?? 0).sort((a, b) => a - b)
  const n = wallets.length
  const gini = total
    ? wallets.reduce((sum, balance, i) => sum + (2 * i + 1 - n) * balance, 0) / (n * total)
    : 0
  const active = policies.filter((key) => m?.[key]).map((key) => laws[key][0])
  return (
    '<h3>Local economy</h3>' +
    row('Treasury', amount(v.wealth)) +
    row('Resident savings', amount(total)) +
    (total ? row('Wealth inequality · Gini', amount(gini)) : '') +
    (m && n
      ? row('Wages · workers', amount(m.wages) + ' · ' + m.workers) +
        row('Tax · food fees', amount(m.taxes) + ' · ' + amount(m.fees)) +
        row('Benefits paid', amount(m.benefits)) +
        row('Low savings', wallets.filter((balance) => balance < 0.1 * v.price).length + ' of ' + n) +
        (m.kitchen ? row('Extra meals', amount(m.served)) : '') +
        (m.grainStores ? row('Rations saved', amount(m.lossAvoided)) : '')
      : '') +
    (active.length ? '<p>' + active.join(' · ') + '</p>' : '')
  )
}
