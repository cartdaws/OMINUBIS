import * as T from 'three'
import { clamp } from './model'

const cube=new T.BoxGeometry()
const cloudMaterial=new T.MeshLambertMaterial()
const transform=new T.Matrix4()

// Strong underside shading keeps the little banks of cumulus distinct from snow.
function cloud(seed:number){
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)
  const bank=new T.InstancedMesh(cube,cloudMaterial,36)
  const block=(x:number,y:number,z:number,w:number,h:number,d:number,c:number)=>{
    bank.setMatrixAt(bank.count,transform.makeScale(w,h,d).setPosition(x,y+h*.5,z))
    bank.setColorAt(bank.count++,new T.Color(c))
  }
  bank.count=0
  // Offset puffs form a broken silhouette instead of a solid rectangular raft.
  const broad=rand()>.5?-1:1
  const puff=(x:number,z:number,w:number,h:number,d:number)=>{
    block(x,.05,z,w,.73*h,d,0xd5e7fa)
    block(x-.11,.1*h,z+.08,w*.93,.83*h,d*.93,0xe8f4ff)
    block(x-.05,.7*h,z-.04,w*.76,.3*h,d*.75,0xf5faff)
  }
  puff(0,0,3.15,1.9+rand(),2.62)
  puff(-broad*1.61,-.32,1.95,1.28+rand()*.6,2)
  puff(broad*.48,1.32,1.8,1.02,1.31)
  puff(broad*1.58,-.33,1.62,1.22,1.73)
  puff(-broad*1.28,1,1.41,.97,1.37)
  puff(-broad*2.55,.15,.96,.65,.97)
  puff(broad*1.69,.81,.82,.7,.87)
  puff(broad*2.9,-.03,.58+rand()*.49,.44,.71)
  puff(-broad*.41,-1.34,1.31,1.05,1.17)
  puff(-broad*3.8,-.15,.68,.38,.59)
  return bank
}

const wings=new T.MeshLambertMaterial({side:T.DoubleSide})
export class Sky {
  group=new T.Group()
  private banks=[[-27,-11],[28,-9],[23,26],[-24,26],[4,-27],[-11,33],[41,16],[-42,10]].map(([u,v],i)=>{
    const mesh=cloud(i*8376)
    this.group.add(mesh)
    return {mesh,u,v}
  })
  private flock=new T.InstancedMesh(cube,wings,18)
  constructor(){
    this.flock.frustumCulled=false
    this.group.add(this.flock)
    for(let i=0;i<18;i++)this.flock.setColorAt(i,new T.Color(i%3===0?0x404257:0xfff9dc))
  }
  update(n:number,clock:number,zoom:number,camera:T.OrthographicCamera){
    const c=n/2
    const a=Math.PI/6+clock*.005
    const scale=.66+n/192
    const cos=Math.cos(a)*scale,sin=Math.sin(a)*scale
    const p=new T.Vector3()
    this.banks.forEach(({mesh,u,v},i)=>{
      mesh.position.set(c+cos*u+sin*v,5.7+Math.sin(clock*.16+i*2.1)*.39,c-sin*u+cos*v)
      p.copy(mesh.position).project(camera)
      const f=clamp((Math.max(Math.abs(p.x),Math.abs(p.y))-.46)*3.8)
      const s=f*clamp(2.15-zoom)*(.89+Math.cos(i*3.7)*.31)
      mesh.visible=s>.09
      mesh.scale.set(s,s*.96,s*.98)
    })
    for(let i=0;i<6;i++){
      const t=clock*.123+i*.087+(i>2?2.77:0)
      const r=scale*(20+(i%3)*1.31)
      const x=c+r*Math.sin(t),z=c+r*Math.cos(t)
      const y=5.35+Math.sin(clock*.93+i*1.7)*.46
      this.flock.setMatrixAt(i*3,transform.makeRotationY(t).scale(p.set(.43,.13,.15)).setPosition(x,y,z))
      for(let j=1;j<=2;j++){
        const f=j===1?-1:1
        const flap=.26+Math.sin(i*3.21+clock*5.3)*.61
        transform.makeRotationFromEuler(new T.Euler(-flap*f,t,0,'YXZ')).scale(p.set(.21,.09,.47))
        transform.setPosition(x+.24*f*Math.sin(t),y+.21*Math.sin(flap),z+.24*f*Math.cos(t))
        this.flock.setMatrixAt(i*3+j,transform)
      }
    }
    this.flock.instanceMatrix.needsUpdate=true
  }
}
