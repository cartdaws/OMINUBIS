import type { World } from './model'

// Stored worlds carry the schema they were written with. Each upgrade step only adds
// what a later version expects, so a world saved by any earlier release opens and runs.
// Version 1: OMINUBIS 0.1 to 0.4. Version 2: 0.5 (annals, realms and soul identity).
export const WORLD_SCHEMA = 2

type Step = (w: World) => void
const steps: Record<number, Step> = {
  // 1 → 2: souls record when they died. Their identity is the id they had in life.
  2: (w) => {
    for (const s of w.souls ?? []) s.died ??= w.dead[s.id]?.day ?? w.day
  },
}

export function upgrade(world: World, schema: number): World {
  if (!Number.isInteger(schema) || schema < 1) throw new Error('This save uses an unknown world format.')
  if (schema > WORLD_SCHEMA)
    throw new Error('This save was made by a newer version of OMINUBIS. Update to open it.')
  for (let s = schema + 1; s <= WORLD_SCHEMA; s++) steps[s](world)
  return world
}
