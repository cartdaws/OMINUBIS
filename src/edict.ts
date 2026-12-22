import type { World, Village, Person, Building, Point } from './model'
export type Context = { w: World; point: Point; village: Village; person?: Person; building?: Building }
export type Power = {
  phrase: string
  aliases?: string[]
  scope: 'land' | 'village' | 'person' | 'world' | 'building'
  level: 1 | 2 | 3
  check: (ctx: Context) => string | undefined
  apply: (ctx: Context) => void
  /** Says exactly what will happen, once check has passed. */
  describe?: (ctx: Context) => string
  /** Ordinary acts of a mortal body: nobody witnesses a miracle and the chronicle stays quiet. */
  quiet?: boolean
}

type Effect = string | (() => void)
/** Checks and effects resolve the same way, and checks never write. */
export function townPower(
  phrase: string,
  level: Power['level'],
  aliases: string[],
  resolve: (w: World, v: Village, people: Person[]) => Effect
): Power {
  const prepare = ({ w, village: v }: Context): Effect => {
    if (!w.config.planet) return 'Choose a planetary world for this power.'
    if (v.frozen) return 'Resume time in this settlement first.'
    return resolve(
      w,
      v,
      w.people.filter((p) => p.village === v.id && !p.frozen && p.health > 0)
    )
  }
  return {
    phrase,
    level,
    aliases,
    scope: 'village',
    check(ctx) {
      const r = prepare(ctx)
      return typeof r === 'string' ? r : undefined
    },
    apply(ctx) {
      const r = prepare(ctx)
      if (typeof r === 'string') throw new Error(r)
      r()
    },
  }
}
export const vacant = 'Choose a settlement with active residents.'
