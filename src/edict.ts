import type {World,Village,Person,Building,Point} from './model'
export type Context={w:World,point:Point,village:Village,person?:Person,building?:Building}
export type Power={
  phrase:string
  aliases?:string[]
  scope:'land'|'village'|'person'|'world'|'building'
  level:1|2|3
  check:(ctx:Context)=>string|undefined
  apply:(ctx:Context)=>void
}
