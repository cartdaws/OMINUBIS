import test from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { YEAR, planetDefaults, tile, type Selection, type World } from '../src/model'
import { advance, createWorld } from '../src/sim'
import { contextOf, enact, examples, worldly, forecast, obstacle, plan } from '../src/divine'
import { domains, lookup, powers } from '../src/powers'

const young = createWorld({ ...planetDefaults, size: 256 })
const older = structuredClone(young)
advance(older, 4 * YEAR)

test('the catalog keeps all 138 original powers and none shadow an existing command', () => {
  const d = domains()
  const original = ['Nature', 'People', 'Politics', 'Markets', 'Culture', 'Migration'] as const
  assert.deepEqual(
    original.map((k) => d[k].length),
    [27, 26, 22, 28, 28, 7]
  )
  assert.equal(new Set(powers().map((p) => p.phrase)).size, powers().length)
  for (const s of [...examples, ...worldly]) assert.equal(lookup(s), undefined, s)
})

// Prepare the circumstances a power asks for, using ordinary world state. Each
// command then travels the same route as the player's: text, plan, enact.
function stage(w: World, phrase: string): Selection[] {
  const [v, u] = w.villages
  const adults = w.people.filter((p) => p.village === v.id && p.age > 26 * YEAR && p.partner)
  const land = w.tiles.filter((t, i) => i % 7 === 0)
  const targets: Selection[] = [
    { village: v.id },
    { village: u.id },
    ...adults.slice(0, 6).map((p) => ({ person: p.id })),
    ...w.people
      .filter((p) => p.village === v.id && p.parents.length)
      .slice(0, 12)
      .map((p) => ({ person: p.id })),
    ...w.people
      .filter((p) => p.village === v.id && p.parents.length)
      .map((p) => ({ person: p.parents[0] })),
    ...land.map((t) => ({ point: { x: t.x, z: t.z } })),
  ]
  const requires: Record<string, string[]> = {
    'Break the alliance': ['Form an alliance'],
    'Negotiate a truce': ['Declare war'],
    'Share knowledge with an ally': ['Teach sanitation', 'Form an alliance'],
    'Name this person heir': ['Establish a monarchy'],
    'Lift the embargo': ['Impose a trade embargo'],
    'Repeal economic laws': ['Tax the rich'],
    'Open the borders': ['Close the borders'],
    'Recall travelers': ['Send a household to safety'],
    'Burn the books': ['Build an archive'],
    'Restore lost knowledge': ['Build an archive', 'Erase all local knowledge'],
    'Welcome visiting scholars': ['Seal the borders to scholars'],
    'Restore the ruins': ['Reduce this place to ruins'],
    'Let scholars choose their path': ['Devote scholars to learning'],
    'Dissolve the businesses': ['Charter a business'],
    'Reveal steam power': ['Reveal engineering', 'Reveal metallurgy', 'Invent the printing press'],
    'Reveal medicine': ['Teach sanitation', 'Reveal medicinal herbs', 'Invent writing'],
    'Reveal chemistry': ['Reveal metallurgy', 'Invent writing'],
    'Restore natural appetites': ['Double every appetite'],
    'Make food finite': ['Make food unlimited'],
    'Ground humanity': ['Let humanity fly'],
    'Return humanity to the land': ['Let humanity live from the sea'],
    'Restore the need for company': ['Make humanity solitary'],
    'End feeding on sunlight': ['Let bodies feed on sunlight'],
    'Free bodies from water': ['Bind bodies to water'],
    'Withdraw my presence': ['Manifest here'],
    'Release this prophet': ['Make this person a prophet'],
    'Unite the faiths': ['Stir a schism'],
    'Remove the roads here': ['Build a road here'],
    'Live as they do': ['Walk among them', 'Work as a farmer'],
    'Step here': ['Walk among them', 'Take control of this body'],
    'Close every realm': ['Establish an afterlife', 'Open a paradise for everyone'],
    'Stop the dead returning': ['Establish an afterlife', 'Let the dead return'],
    'Silence the dead': ['Establish an afterlife', 'Let the dead speak in dreams'],
  }
  const steam = [...requires['Reveal steam power'], 'Reveal steam power']
  requires['Reveal mechanized farming'] = steam
  requires['Reveal electricity'] = [...steam, 'Invent writing', 'Reveal chemistry']
  const embodied =
    /^(?:Walk here|Take control|Step here|Work as|Rest this|Live as|Lay hands|Multiply|Reveal who|Leave this body|Ascend)/.test(
      phrase
    )
  if (embodied) requires[phrase] ??= ['Walk among them']
  if (/^(Open a|Let the dead)/.test(phrase)) requires[phrase] ??= ['Establish an afterlife']
  for (const command of requires[phrase] ?? []) {
    const p = plan(w, command, command.includes('person') ? { person: adults[0].id } : { village: v.id })
    if (!p.error) enact(w, p)
  }
  if (w.avatar) {
    const body = w.people.find((p) => p.id === w.avatar!.person)!
    if (/Rest/.test(phrase)) body.energy = 40
    for (const p of w.people.filter((p) => p.village === v.id && p !== body).slice(0, 8))
      Object.assign(p, { x: body.x + 1, z: body.z, action: 'Exploring', health: 60 })
  }
  const sites = w.buildings.filter((b) => b.village === v.id)
  if (/^Complete/.test(phrase)) sites[0].progress = 0.4
  if (/timber/.test(phrase)) for (const b of sites) b.era = 3
  targets.push(...sites.map((b) => ({ building: b.id })))
  return targets
}
/** Conditions that chance rarely gives a four-year-old world. */
function circumstances(w: World, phrase: string) {
  const [v, u] = w.villages
  const locals = w.people.filter((p) => p.village === v.id)
  for (const p of locals) p.coins = 2 + (p.id % 5)
  v.wealth += 500
  v.tech = [...new Set([...v.tech, 'Agriculture', 'Husbandry', 'Milling', 'Masonry'])]
  if (/^Teach|^Domesticate|^Reveal medicinal|^Reveal metallurgy|^Invent/.test(phrase)) v.tech = []
  // Not every world has ice on land.
  if (/^Melt the ice/.test(phrase))
    for (const t of w.tiles)
      if (t.h > 0 && w.villages.every((q) => Math.abs(q.x - t.x) + Math.abs(q.z - t.z) > 30))
        t.biome = 'ice'
  // Whichever town becomes the ally has something left to learn.
  if (/Share knowledge/.test(phrase)) for (const t of w.villages) if (t !== v) t.tech = ['Agriculture']
  if (/election/.test(phrase)) {
    delete v.leader
    delete v.politics!.ballots
  }
  if (/days of prayer/.test(phrase)) delete v.culture!.tradition
  if (/wildfire/.test(phrase)) for (const t of w.tiles) if (t.trees) t.moisture = 0.05
  if (/a school/.test(phrase)) v.culture!.school = false
  if (/a business/.test(phrase))
    w.buildings.push({ id: w.nextId++, kind: 'Market', x: v.x, z: v.z, progress: 1, village: v.id })
  if (/currenc/.test(phrase)) {
    v.society!.currency = { name: 'Ka', value: 1 }
    u.society!.currency = { name: 'Lu', value: 1 }
  }
  if (/import|Send food aid|household to safety|settlers|travelers/i.test(phrase)) {
    // Bring the second town within walking distance on open ground.
    for (const t of w.tiles)
      if (Math.abs(t.z - v.z) < 30 && t.h < 60)
        Object.assign(t, { h: 3, river: false, fertility: 0.8, moisture: 0.5, food: 50, biome: 'grass' })
    const shift = { x: (v.x + 30) % w.config.size, z: v.z }
    for (const b of w.buildings)
      if (b.village === u.id)
        Object.assign(b, {
          x: (shift.x + b.x - u.x + w.config.size) % w.config.size,
          z: shift.z + b.z - u.z,
        })
    for (const p of w.people) if (p.village === u.id) Object.assign(p, shift)
    for (const p of locals) Object.assign(p, { x: v.x, z: v.z + 3 })
    u.roads = []
    Object.assign(u, shift)
    const [giver, taker] = /aid/.test(phrase) ? [v, u] : [u, v]
    giver.food = 9000
    taker.food = /household|travelers/i.test(phrase) ? 900 : 5
    v.price = 5
    u.price = 1
    u.stability = v.stability = 80
  }
  for (const [i, p] of locals.entries()) {
    if (!p.life) continue
    p.hunger = i % 2 ? 60 : 5
    p.energy = 40
    p.health = i % 2 ? 90 : 60
    p.life.skills[p.life.preference] = 0.3 + 0.4 * ((i % 3) / 2)
    if (/friendship/.test(phrase)) p.life.bonds = p.life.bonds.slice(0, 3)
    if (/grief|mourning/i.test(phrase)) p.life.grief = 12
    if (/rival|feud/i.test(phrase) && locals[i + 1]) {
      const affinity = /Mend/.test(phrase) ? -60 : 5
      p.life.bonds = p.life.bonds.filter((b) => b.id !== locals[i + 1].id).slice(0, 10)
      p.life.bonds.push({ id: locals[i + 1].id, affinity })
      if (locals[i + 1].life) {
        locals[i + 1].life!.bonds = locals[i + 1].life!.bonds.filter((b) => b.id !== p.id).slice(0, 10)
        locals[i + 1].life!.bonds.push({ id: p.id, affinity })
      }
    }
    if (/their craft/.test(phrase)) {
      const child = p.age < 14 * YEAR
      p.life.skills = child ? {} : { Farmer: 0.9 }
      for (const q of locals) if (p.parents.includes(q.id)) Object.assign(p, { x: q.x, z: q.z })
    }
    if (/prophet/i.test(phrase)) p.prophet = true
    if (/schism|faiths/i.test(phrase)) p.faith = 60
    if (/ancestral/.test(phrase)) p.genes.metabolism = 2.5
  }
}

for (const [domain, list] of Object.entries(domains()))
  test(domain + ' powers work when typed, change the world and survive further days', () => {
    const failures: string[] = []
    for (const power of list) {
      const w = structuredClone(older)
      circumstances(w, power.phrase)
      let target: Selection | undefined
      for (const t of stage(w, power.phrase))
        if (!obstacle(w, power, t)) {
          target = t
          break
        }
      if (!target) {
        failures.push(power.phrase + ' — ' + obstacle(w, power, { village: w.villages[0].id }))
        continue
      }
      const p = plan(w, power.phrase, target)
      if (p.error) {
        failures.push(power.phrase + ' — ' + p.error)
        continue
      }
      assert.ok(p.risks && p.systems.length)
      const before = structuredClone(w)
      enact(w, p)
      // A quiet act of a mortal body is not announced.
      if (power.quiet) assert.deepEqual(w.events[0], before.events[0], power.phrase)
      else assert.equal(w.events[0].kind, 'divine', power.phrase)
      // Compare everything except the announcement and what witnesses felt about it.
      const essence = ({ tiles, ...x }: World) => ({
        ...x,
        events: [],
        // Tiles come last so the comparison usually ends before reaching them.
        people:
          power.scope === 'person'
            ? x.people
            : x.people.map((q) => ({
                ...q,
                faith: q.village === target!.village ? 0 : q.faith,
                memories: [],
                thought: '',
              })),
        tiles,
      })
      if (isDeepStrictEqual(essence(w), essence(before))) failures.push(power.phrase + ' — no effect')
      advance(w, 12)
      assert.ok(
        w.people.every((q) => Number.isFinite(q.x + q.health + q.hunger + q.energy) && tile(w, q))
      )
      assert.ok(
        w.villages.every((v) => v.food >= 0 && v.wealth >= -1e-9 && Number.isFinite(v.price)),
        power.phrase
      )
    }
    assert.deepEqual(failures, [])
  })

test('aliases, names and coordinates reach the same power', () => {
  const w = structuredClone(older)
  const v = w.villages[1]
  const resident = w.people.find((p) => p.village === v.id && p.age > 20 * YEAR)!
  const same = w.people.filter((p) => p.name === resident.name).length
  assert.equal(same, 1)
  const a = plan(w, 'Tax the wealthy in ' + v.name)
  assert.equal(a.error, undefined)
  assert.ok(a.op?.kind === 'power' && a.op.phrase === 'Tax the rich' && a.op.aim.village === v.id)
  const b = plan(w, 'Induce hunger for ' + resident.name)
  assert.ok(b.op?.kind === 'power' && b.op.aim.person === resident.id)
  const c = plan(w, 'Make ' + resident.name + ' leader')
  assert.ok(c.error || (c.op?.kind === 'power' && c.op.phrase === 'Make this person leader'))
  const t = w.tiles.find(
    (t) => t.h === 3 && !obstacle(w, lookup('Fertilize the soil here')!, { point: t })
  )!
  const d = plan(w, `Fertilize the soil at ${t.x}, ${t.z}`)
  assert.ok(d.op?.kind === 'power' && d.op.aim.point.x === t.x && d.op.aim.point.z === t.z)
  assert.ok(plan(w, 'Induce hunger').error)
})

test('every town power can be aimed at a town by name', () => {
  const v = older.villages[1]
  for (const power of powers())
    if (power.scope === 'village' && !obstacle(older, power, { village: v.id })) {
      const p = plan(older, power.phrase + ' in ' + v.name)
      assert.ok(
        p.op?.kind === 'power' && p.op.phrase === power.phrase && p.op.aim.village === v.id,
        power.phrase
      )
    }
})

test('previews of catalog powers are pure, match real ticks and reject stale commits', () => {
  const w = structuredClone(young)
  const target = { village: w.villages[0].id }
  const before = structuredClone(w)
  for (const power of powers()) obstacle(w, power, target)
  const p = plan(w, 'Open a soup kitchen', target)
  const { changed, days } = forecast(w, p)
  assert.deepEqual(w, before)
  enact(w, p)
  assert.throws(() => enact(w, p), /changed/)
  advance(w, days)
  assert.deepEqual(w, changed)
  assert.equal(contextOf(w, target).village, w.villages[0])
})
