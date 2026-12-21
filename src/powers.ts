import type { Power, Context } from './edict'
import {earthPowers} from './earthPowers'
import {fatePowers} from './fatePowers'
import {politicalPowers} from './politics'
import {marketPowers} from './markets'
import {culturePowers} from './culture'
import {migrationPowers} from './migration'

export const domains = {
  Nature: earthPowers,
  People: fatePowers,
  Politics: politicalPowers,
  Markets: marketPowers,
  Culture: culturePowers,
  Migration: migrationPowers
}
export const powers = Object.values(domains).flat()
const vocabulary = new Map<string,Power>()
const normalize = (s:string) => s.toLowerCase().trim().replace(/[.!?]+$/, '').replace(/\s+/g,' ')
for (const power of powers) {
 for (const phrase of [power.phrase,...power.aliases??[]]){
  const key=normalize(phrase)
  if(vocabulary.has(key)&&vocabulary.get(key)!==power)throw Error('Ambiguous power '+key)
  vocabulary.set(key,power)
 }
}
export function lookup(s:string){
 const key=normalize(s)
 return vocabulary.get(key) ?? vocabulary.get(key+' here')
}
export function validate(power:Power,ctx:Context,rank:number){
 if(rank<power.level)return 'Power requires level '+power.level+'.'
 if(power.scope==='person'&&!ctx.person)return 'Select a living person on the map first.'
 if(power.scope==='building'&&!ctx.building)return 'Select a building first.'
 if(!ctx.w.config.planet && !['Nature','People'].some(k=>domains[k as keyof typeof domains].includes(power)))return 'Create a planetary world to use this power.'
 return power.check(ctx)
}
