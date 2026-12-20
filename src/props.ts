// Miniatures are built from local-space blocks. Keep permanent structures in one
// instance buffer, inhabitants in another and only rebuild the former on edits.
import * as T from 'three'
import { RISE, YEAR, clamp, tile, type World, type Person, type Point, type Selection, type Building } from './model'

const beam=0x653923, bark=0x9b5930, cedar=0xb07442, plank=0xd69650, oak=0x824324
const chalk=0xffefca, grey=0x86786f, rock=0xb2a690, ash=0x534b4f, shadow=0x44292a
const glass=0x29526b, amber=0xffbe4c, gold=0xffb829, ivory=0xfff8df, crimson=0xc02b2a
const roofColors=[
  [0xaa3122,0xca4522,0xeb5a26,0xff8140],
  [0x9c2422,0xb43120,0xd64421,0xee6634],
  [0xb6431f,0xde5421,0xf9782c,0xff9f43],
  [0x294469,0x315c89,0x4477a3,0x6499b5]
]
const skinColors=[0xffca94,0xec965c,0xb0623c,0xf9b57b,0x944328]
const clothColors=[0xd83629,0x1d768f,0x458c4f,0xf19923,0xc171be,0xf15b23,0xffdb72,0x5770bb,0xf8ecce]
const hairColors=[0x512d26,0x2d2022,0xef8a22,0xa83621,0x4c352e,0x8b491e,0xffbd4e]
const half=Math.PI/2,tau=Math.PI*2
const height=(w:World,p:Point)=>(tile(w,p)?.h??0)*RISE
const blockHeights={House:2.15,Windmill:4.75,Tower:3.7,Farm:.38,Temple:3.45,Workshop:2.15,Market:1.3,Well:1.4}

class Blocks {
  mesh:T.InstancedMesh
  base=new T.Matrix4()
  local=new T.Matrix4()
  col=new T.Color()
  private euler=new T.Euler()
  private quat=new T.Quaternion()
  private pos=new T.Vector3()
  private scale=new T.Vector3()
  constructor(private scene:T.Scene,private geometry:T.BoxGeometry,private material:T.Material,n:number,private dynamic=false){
    this.mesh=this.allocate(n)
  }
  allocate(n:number){
    const mesh=new T.InstancedMesh(this.geometry,this.material,n)
    mesh.count=0
    mesh.castShadow=!this.material.transparent
    mesh.receiveShadow=!this.material.transparent
    mesh.frustumCulled=false
    if(this.dynamic)mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.scene.add(mesh)
    return mesh
  }
  clear(){this.mesh.count=0}
  finish(){
    const m=this.mesh
    m.instanceMatrix.clearUpdateRanges()
    m.instanceMatrix.addUpdateRange(0,m.count*16)
    m.instanceMatrix.needsUpdate=true
    if(m.instanceColor){
      m.instanceColor.clearUpdateRanges()
      m.instanceColor.addUpdateRange(0,m.count*3)
      m.instanceColor.needsUpdate=true
    }
  }
  at(x:number,y:number,z:number,angle=0,size=1,ys=size){
    this.base.makeRotationY(angle).scale(this.scale.set(size,ys,size)).setPosition(x,y,z)
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,rz=0,rx=0,ry=0){
    let m=this.mesh
    if(m.count===m.instanceMatrix.count){
      m=this.allocate(m.count*2)
      m.count=this.mesh.count
      m.instanceMatrix.array.set(this.mesh.instanceMatrix.array)
      m.setColorAt(0,this.col)
      m.instanceColor!.array.set(this.mesh.instanceColor!.array)
      this.dispose()
      this.mesh=m
    }
    if(!rz&&!rx&&!ry)this.local.makeScale(w,h,d).setPosition(x,y,z)
    else this.local.compose(this.pos.set(x,y,z),this.quat.setFromEuler(this.euler.set(rx,ry,rz)),this.scale.set(w,h,d))
    m.setMatrixAt(m.count,this.local.premultiply(this.base))
    m.setColorAt(m.count++,this.col.setHex(color))
  }
  dispose(){
    this.scene.remove(this.mesh)
    this.mesh.dispose()
  }
}

type Source={x:number;y:number;z:number;v:number}
type Vane=Source & {angle:number;turn:number}
type Walker={x:number;y:number;z:number;angle:number;stride:number}
const sign=[-1,1]

/** Procedural architecture. Local +z is the front door. */
class Architecture {
  private seed=1
  private v=0
  private angle=0
  smoke:Source[]=[]
  mills:Vane[]=[]
  flocks:Source[]=[]
  constructor(private b:Blocks,private lamps:Blocks){}
  random(){return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296}
  private anchor(x:number,y:number,z:number){
    const p=new T.Vector3(x,y,z).applyMatrix4(this.b.base)
    return {x:p.x,y:p.y,z:p.z,v:this.v}
  }
  roads(w:World){
    const b=this.b
    for(const v of w.villages)for(const p of v.roads){
      const y=height(w,p)
      if(y<RISE)continue
      this.seed=(p.x+79*p.z)*917
      b.at(p.x,y,p.z)
      b.box(0,.012,0,.995,.043,.995,[0xe5b56f,0xeabb7b,0xe7b572,0xdba765][Math.floor(this.random()*4)])
      for(let i=0;i<4;i++){
        b.box(this.random()*.95-.48,.035,this.random()*.95-.48,.09+this.random()*.26,.01,.07+this.random()*.12,
          i===0?0xcc965a:0xf2c987)
      }
    }
  }
  build(w:World,item:Building){
    const {x,z,id,kind,progress}=item
    this.seed=id*3137+x*211+z
    this.v=item.village
    const y=height(w,item)
    if(y<=0)return
    this.angle=kind==='Windmill'?Math.PI/12:kind==='House'||kind==='Workshop'||kind==='Farm'?half*(id%2):0
    const b=this.b
    b.at(x,y,z,this.angle,1,progress<1?.12+progress*.88:1)
    switch(kind){
      case 'House': this.house(false,id); break
      case 'Workshop': this.house(true,id); break
      case 'Farm': this.farm(w,item); break
      case 'Well': this.well(); break
      case 'Windmill': this.mill(); break
      case 'Tower': this.tower(); break
      case 'Temple': this.temple(); break
      case 'Market': this.market(); break
    }
    if(progress<1){
      b.at(x,y,z,this.angle)
      for(const i of sign)for(const j of sign)b.box(1.15*i,1.04,1.15*j,.07,2.08,.07,plank)
      for(const i of sign){
        b.box(0,1.4,1.15*i,2.46,.09,.08,cedar)
        b.box(0,.7,1.15*i,2.55,.07,.07,plank,.49*i)
      }
    }
  }
  /** Gable stepped up in courses, with a highlighted fascia and staggered tiles. */
  private gable(y:number,r:number,d:number,palette:number[],wall:number,n=7,x=0,z=0){
    const b=this.b
    const a=r/n
    b.box(x,y-.035,z,r*2,.095,d,beam)
    for(let i=0;i<n;i++){
      const u=a*(n-i-.5),k=y+i*a*.87
      b.box(x,k,z,u*2,.91*a,d-.39,wall)
      for(const j of sign){
        b.box(x+j*u,k+.065,z,a*1.52,a*1.1,d,palette[i%3?1:2])
        b.box(x+j*u,k-.009,z,a*1.54,a*.19,d+.01,palette[0])
        for(let f=0;f<3;f++){
          b.box(x+j*u,k+.066+a*.55,z+(this.random()-.5)*(d-.28),a*1.31,.014,.1+this.random()*.18,
            palette[this.random()>.6?3:2])
        }
      }
    }
    b.box(x,y+n*a*.87+.042,z,a*1.65,a,d+.09,palette[2])
    for(const j of sign)b.box(x+j*r*.46,y+r*.4,z+d/2+.015,r*1.37,.068,.07,beam,-j*.72)
  }
  private chimney(x:number,y:number,z:number,smoking:boolean){
    const b=this.b
    b.box(x,y-.34,z,.29,.76,.29,rock)
    b.box(x,y-.2,z,.32,.06,.32,grey)
    b.box(x,y,z,.37,.115,.37,0xb9472a)
    b.box(x,y+.06,z,.2,.02,.2,ash)
    if(smoking)this.smoke.push(this.anchor(x,y+.08,z))
  }
  private door(x:number,z:number,y=0){
    const b=this.b
    b.box(x,y+.413,z,.51,.82,.12,beam)
    b.box(x,y+.405,z+.059,.39,.76,.064,cedar)
    for(const i of sign)b.box(x+i*.091,y+.4,z+.094,.019,.72,.012,bark)
    b.box(x+.116,y+.39,z+.117,.041,.056,.04,gold)
    b.box(x,y+.045,z+.165,.63,.1,.41,rock)
    b.box(x,y+.86,z+.055,.63,.077,.29,bark)
  }
  private window(x:number,y:number,z:number,side=false,lit=false){
    const b=this.b
    const pane=(dx:number,dy:number,dz:number,w:number,h:number,d:number,c:number)=>{
      if(side)b.box(x+dz,y+dy,z+dx,d,h,w,c)
      else b.box(x+dx,y+dy,z+dz,w,h,d,c)
    }
    pane(0,0,0,.4,.48,.068,beam)
    pane(0,0,.039,.32,.41,.024,lit?amber:glass)
    this.lamps.base.copy(b.base)
    if(side)this.lamps.box(x+.053,y,z,.008,.41,.32,lit?0xffcc6c:0xffad37)
    else this.lamps.box(x,y,z+.053,.32,.41,.008,lit?0xffcc6c:0xffad37)
    pane(0,0,.051,.032,.41,.022,plank)
    pane(0,.04,.053,.33,.033,.021,plank)
    pane(0,-.25,.03,.5,.06,.18,cedar)
  }
  private house(workshop:boolean,id:number){
    const b=this.b
    const w=.73+this.random()*.18,d=.76+this.random()*.17,h=workshop?1.24:id%3===0?1.63:1.14
    const wall=[0xffe8b9,0xf5cb92,0xfff1cb,0xf7d490,0xffdeac][id%5]
    const palette=roofColors[workshop?3:Math.floor(this.random()*3)]
    b.box(0,.14,0,w*2+.103,.3,d*2+.09,grey)
    b.box(0,h/2+.1,0,w*2,h-.2,d*2,wall)
    for(const j of sign){
      for(const k of sign)b.box(j*w,h/2,k*d,.11,h,.11,beam)
      b.box(j*w,h/2,0,.072,h,.073,bark)
      b.box(j*w,.25,0,.08,.09,2*d,beam)
      b.box(0,.25,j*d,w*2,.09,.08,beam)
      b.box(0,h-.12,j*d,w*2,.1,.08,beam)
      b.box(j*w,h-.12,0,.08,.1,2*d,beam)
      this.window(w,.68,j*.43,true,id%3===1)
    }
    this.door(-.31,d)
    this.window(.36,.68,d,false,id%2===0)
    if(h>1.5){
      b.box(0,1,0,2*w+.16,.09,2*d+.15,beam)
      for(const j of sign){
        this.window(.39*j,1.28,d)
        this.window(w,1.28,.39*j,true)
      }
    }
    if(workshop){
      for(let i=0;i<3;i++)b.box(1.055,.15+i*.18,0,.22,.18,1.33,i===1?oak:plank)
      b.box(-.26,1,d+.3,1.27,.12,.78,cedar,0,.12)
      for(const i of sign)b.box(-.26+i*.55,.5,d+.62,.066,1,.066,beam)
    }else{
      b.box(.355,.36,d+.1,.59,.15,.22,oak)
      b.box(.355,.455,d+.1,.6,.09,.23,0x517522)
      for(let i=0;i<4;i++)b.box(.14+i*.134,.529,d+.137,.087,.099,.082,i%2?crimson:amber)
      if(id%2){
        for(let k=0;k<2;k++)for(let i=0;i<3-k;i++)b.box(w+.135+k*.17,.104+i*.175,.37,.177,.173,.67,(k+i)%2?oak:cedar)
      }
    }
    this.gable(h,w+.174,d*2+.41,palette,wall)
    this.window(0,h+.265,d+.025)
    this.chimney(.432,h+1.03,-.369,workshop||id%3===0)
    // Mirror the timber details for the back and west facades.
    b.base.multiply(new T.Matrix4().makeRotationY(Math.PI))
    for(const j of sign){
      this.window(w,.68,j*.43,true,id%3===0)
      this.window(.38*j,.68,d,false,id%2===0)
      if(h>1.5){
        this.window(w,1.28,j*.43,true)
        this.window(.38*j,1.28,d)
      }
      b.box(w+.067,.305,j*.43,.213,.16,.538,oak)
      b.box(w+.068,.403,j*.43,.231,.093,.555,0x4e792c)
      for(let i=-1;i<=1;i++){
        b.box(w+.18,.463,j*.43+i*.134,.093,.096,.084,i===0?gold:id%3===0?ivory:crimson)
      }
    }
    this.window(0,h+.265,d+.025)
  }
  private spire(x:number,y:number,z:number,r:number,n:number,palette:number[]){
    for(let i=0;i<n;i++){
      const size=r*2*(1-(i/n)**.75)
      this.b.box(x,y+i*.177,z,size,.19,size,palette[i%3?1:2])
    }
    this.b.box(x,y+n*.177,z,.107,.459,.107,gold)
    this.b.box(x,y+n*.177+.22,z,.21,.21,.21,amber,Math.PI/4)
  }
  private temple(){
    const b=this.b
    b.box(0,.16,0,2.11,.31,2.7,rock)
    b.box(0,.99,0,1.78,1.62,2.24,chalk)
    this.gable(1.8,1.05,2.36,roofColors[3],chalk,7,0,-.106)
    for(const i of sign){
      for(let k=0;k<4;k++)b.box(i*.89,.92,-1.07+k*.72,.243,1.65,.158,rock)
      for(let k=0;k<3;k++){
        b.box(i*.91,1,-.71+k*.71,.1,.88,.25,glass)
        b.box(i*.961,1,-.71+k*.71,.03,.74,.073,amber)
      }
      b.box(i*.834,1,1.164,.129,1.69,.142,rock)
    }
    b.box(0,1.51,.78,1.04,3.15,.94,chalk)
    for(const i of sign){
      for(const j of sign)b.box(.499*i,1.54,.78+.445*j,.116,2.94,.116,rock)
      b.box(0,2.72,.78+.463*i,.37,.41,.09,shadow)
      b.box(.51*i,2.72,.78,.08,.41,.37,shadow)
      b.box(.544*i,1.65,.78,.07,.63,.25,glass)
    }
    this.door(0,1.27,.18)
    b.box(0,.114,1.38,1.24,.21,.54,rock)
    b.box(0,1.83,1.26,.48,.48,.094,glass,Math.PI/4)
    b.box(0,1.83,1.311,.33,.33,.033,gold,Math.PI/4)
    b.box(0,1.83,1.331,.198,.198,.042,ivory,Math.PI/4)
    for(const y of [1.219,2.38,3.04])b.box(0,y,.78,1.29,.116,1.14,grey)
    this.spire(0,3.17,.78,.817,9,roofColors[3])
  }
  private well(){
    const b=this.b
    for(const i of sign){
      b.box(.49*i,.24,0,.16,.47,1.13,rock)
      b.box(0,.24,.49*i,.82,.47,.16,grey)
      b.box(.48*i,.85,0,.12,1.25,.12,beam)
    }
    b.box(0,.331,0,.81,.06,.81,0x3b95a2)
    b.box(0,1,0,1.29,.127,.127,cedar)
    b.box(0,.79,0,.031,.48,.031,beam)
    b.box(0,.54,0,.245,.22,.245,bark)
    this.gable(1.399,.803,1.2,roofColors[1],plank,5)
  }
  private tower(){
    const b=this.b
    b.box(0,1.47,0,1.51,2.94,1.51,rock)
    for(const i of sign){
      for(const j of sign)b.box(i*.72,1.54,j*.72,.18,3.02,.18,grey)
      b.box(.76*i,1.93,0,.08,.63,.17,shadow)
      b.box(0,1.93,.76*i,.17,.63,.08,shadow)
      for(let k=-1;k<=1;k++){
        b.box(.852*i,3.33,k*.621,.281,.52,.283,rock)
        if(k===0)b.box(0,3.33,.852*i,.286,.52,.284,rock)
      }
    }
    this.door(0,.76)
    b.box(0,2.897,0,1.996,.365,1.996,grey)
    b.box(0,3.642,0,.077,1.53,.077,beam)
    b.box(.395,4.159,0,.79,.48,.057,crimson)
    b.box(.86,4.075,0,.27,.296,.057,crimson)
  }
  private mill(){
    const b=this.b
    for(let i=0;i<7;i++){
      const size=1.98-i*.142
      b.box(0,.214+i*.417,0,size,.426,size,i===0?rock:chalk)
      if(i===1||i===5)b.box(0,.414+i*.417,0,size+.085,.116,size+.085,bark)
    }
    this.door(0,.994)
    for(const i of sign){
      b.box(i*.48,1.27,.865,.263,.41,.09,glass)
      b.box(.797,1.77,.39*i,.09,.45,.25,glass)
    }
    b.box(0,2.908,0,1.543,.18,1.543,beam)
    this.spire(0,3.035,0,.881,6,roofColors[0])
    b.box(0,2.713,.793,.26,.26,.995,beam)
    this.mills.push({...this.anchor(0,2.713,1.297),angle:this.angle,turn:.32+this.random()*.87})
  }
  private fence(x:number,z:number,w:number,side=false){
    const b=this.b
    for(let i=-1;i<=1;i++){
      b.box(x+(side?0:w*.5*i),.27,z+(side?w*.5*i:0),.107,.54,.107,bark)
      b.box(x+(side?0:w*.5*i),.56,z+(side?w*.5*i:0),.116,.053,.116,plank)
    }
    for(const y of [.17,.38])b.box(x,y,z,side?.064:w,.077,side?w:.064,cedar)
  }
  private farm(w:World,item:Building){
    const b=this.b,t=tile(w,item)!
    const drought=t.moisture<.15
    const vegetables=item.id%3===0
    const winter=w.day%YEAR>=90
    const dry=drought||winter
    const colors=dry?[0xc09a54,0xcdaf5c,0xad8c4b]:vegetables?[0x7dac28,0x85be35,0xa7ce32]:[0xf4a720,0xffca39,0xffdf55]
    b.box(0,.025,0,2.61,.113,2.6,0x955127)
    for(let i=-3;i<=3;i++){
      const x=i*.351
      b.box(x,.082,0,.311,.092,2.41,0xba6c2f)
      const h=dry?.08:vegetables?.17:.34
      b.box(x,h*.5+.13,0,.26,h,2.281,colors[0])
      for(let j=-4;j<=4;j++){
        b.box(x+(this.random()-.5)*.064,.13+h*.65+this.random()*.079,j*.249,.227,h,.232,colors[this.random()>.42?1:2])
        if(!dry&&this.random()>.59)b.box(x+.04,.17+h*1.17,j*.249-.012,.111,.182,.116,vegetables?0xe75924:0xffeb89)
      }
    }
    this.fence(0,-1.315,2.6)
    this.fence(-1.316,0,2.6,true)
    this.fence(.69,1.316,1.26)
    if(item.progress===1&&w.villages.find(v=>v.id===item.village)?.tech.includes('Husbandry')){
      // Find the first open pasture beside this farm, avoiding neighboring roofs.
      for(const [dx,dz] of [[2.1,-.36],[-2.1,-.36],[0,2.1],[0,-2.8]]){
        const s=this.anchor(dx,0,dz)
        if(tile(w,s)?.trees||height(w,s)!==s.y)continue
        const clear=w.buildings.every(q=>q.id===item.id||Math.abs(q.x-s.x)>1.9||Math.abs(q.z-s.z-.4)>2.35)
        if(clear&&this.flocks.every(q=>Math.hypot(q.x-s.x,q.z-s.z)>1.9)){
          this.flocks.push(s)
          break
        }
      }
    }
  }
  private market(){
    const b=this.b
    this.fence(-1.18,0,1.4,true)
    b.box(0,.083,0,2.14,.17,1.82,plank)
    for(const j of sign){
      for(const k of sign)b.box(.921*j,.812,.622*k,.108,1.626,.108,beam)
      b.box(.917*j,1.375,0,.133,.138,1.515,bark)
    }
    for(let i=-4;i<=4;i++){
      const color=i%2?ivory:crimson,x=i*.248
      for(const j of sign){
        b.box(x,1.57,j*.494,.249,.108,1.088,color,0,j*.42)
        b.box(x,1.296,j*.993,.249,i%2?.221:.297,.09,color)
      }
    }
    b.box(0,.39,.622,1.96,.48,.441,cedar)
    b.box(0,.651,.622,2.114,.097,.601,plank)
    for(let i=-1;i<=1;i++){
      const x=i*.568
      b.box(x,.755,.617,.523,.137,.501,bark)
      for(let j=-1;j<=1;j++)for(const k of sign){
        b.box(x+j*.146,.88+k*.019,.617+k*.109,.125,.135,.173,[crimson,0x96c223,0xff9222][i+1])
      }
    }
    for(const x of [1.143,1.235]){
      const z=x===1.143?.747:.292
      b.box(x,.297,z,.396,.591,.394,cedar)
      for(const y of [.116,.454])b.box(x,y,z,.412,.067,.41,ash)
    }
  }
}

export class Props {
  private geometry=new T.BoxGeometry()
  private solid=new T.MeshLambertMaterial()
  private mist=new T.MeshBasicMaterial({transparent:true,opacity:.32,depthWrite:false})
  private amberLight=new T.MeshBasicMaterial({transparent:true,opacity:0,depthWrite:false})
  private houses:Blocks
  private lamps:Blocks
  private live:Blocks
  private steam:Blocks
  private town:Architecture
  private world?:World
  private revision=''
  private poses=new Map<number,Walker>()
  private visible=new Set<number>()
  private frustum=new T.Frustum()
  private projection=new T.Matrix4()
  private bounds=new T.Sphere(new T.Vector3(),1.25)
  private times=new Map<number,number>()
  private tick=-1
  private lod=1
  constructor(scene:T.Scene,private camera?:T.Camera){
    this.houses=new Blocks(scene,this.geometry,this.solid,8192)
    this.live=new Blocks(scene,this.geometry,this.solid,1536,true)
    this.steam=new Blocks(scene,this.geometry,this.mist,128,true)
    this.lamps=new Blocks(scene,this.geometry,this.amberLight,128)
    this.town=new Architecture(this.houses,this.lamps)
  }
  private blades(m:Vane){
    const b=this.live
    b.at(m.x,m.y,m.z,m.angle)
    const turn=m.turn+(this.times.get(m.v)??0)*.42
    for(let i=0;i<4;i++){
      const a=turn+i*half,c=Math.cos(a),s=Math.sin(a)
      const piece=(x:number,y:number,z:number,w:number,h:number,d:number,col:number)=>{
        b.box(x*c-y*s,y*c+x*s,z,w,h,d,col,a)
      }
      piece(1.079,0,.024,2.298,.104,.131,beam)
      piece(1.447,.272,0,1.487,.457,.063,ivory)
      piece(1.447,.51,0,1.551,.044,.076,bark)
      for(let k=0;k<5;k++)piece(.695+k*.379,.272,.034,.039,.528,.074,cedar)
    }
    b.box(0,0,.125,.387,.386,.193,bark,turn)
    b.box(0,0,.225,.161,.161,.07,grey,turn)
  }
  private sheep(w:World,s:Source,index:number){
    const t=(this.times.get(s.v)??0)*.64+index
    const a=s.x+.293*Math.sin(t),z=s.z+index*.796+.5*Math.cos(t)
    const b=this.live,y=height(w,{x:a,z})
    if(Math.abs(s.y-y)>.033)return
    b.at(a,y,z,.55*Math.sin(t*.5)+1.26)
    b.box(0,.247,0,.331,.292,.535,ivory)
    b.box(0,.313+.105*Math.cos(t*3),.264,.22,.22,.206,ash)
    b.box(0,.429+.105*Math.cos(t*3),.237,.271,.096,.206,chalk)
    for(const i of sign)for(const j of sign)b.box(i*.117,.076,j*.176,.067,.152,.07,shadow)
  }
  private character(w:World,p:Person,dt:number,time:number,selected:boolean){
    const b=this.live
    const id=p.id,years=p.age/YEAR,scale=clamp(.54+.46*years/16,.54,1)
    const pose=this.poses.get(id)??{x:p.x,y:height(w,p),z:p.z,angle:(id%4)*half,stride:0}
    this.poses.set(id,pose)
    const dx=p.x-pose.x,dz=p.z-pose.z,d=Math.sqrt(dx*dx+dz*dz)
    const walking=d>.009&&!p.frozen
    const step=d>2||dt===-1?1:Math.min(1,Math.max(.017,dt*1.1)/Math.max(.001,d))
    if(walking){
      pose.angle=Math.atan2(dx,dz)
      pose.stride+=step*d*13
    }
    pose.x+=dx*step
    pose.z+=dz*step
    pose.y=height(w,pose)
    const {x,y,z,angle}=pose
    if(!selected&&(this.lod<.68||w.people.length>600&&this.lod<1.46)){
      b.at(x,y,z)
      b.box(0,.24,0,.309,.46,.309,p.prophet?amber:clothColors[id%9])
      return
    }
    const sway=walking?Math.sin(pose.stride):0
    const nod=Math.sin(time*4.5+id)
    const detail=this.lod>=1.55||selected
    const skin=skinColors[(id*13)%skinColors.length],hair=years>62?0xbcb3a4:hairColors[id%7]
    const tunic=p.frozen?0x9de3ff:p.prophet?ivory:clothColors[id%9]
    const sleep=p.action==='Sleeping'
    b.at(x,y+(sleep?0:Math.abs(sway)*.052),z,angle,scale,sleep?scale*.55:scale)
    if(detail){
      for(const i of sign){
        b.box(.072*i,.1,sway*i*.061,.109,.186,.106,beam,0,sway*i*.27)
        b.box(.072*i,.052,sway*i*.074+.023,.113,.097,.152,shadow)
      }
    }else b.box(0,.089,0,.231,.178,.119,beam)
    b.box(0,.29,0,.258,.297,.19,tunic)
    if(detail)b.box(0,.269,0,.269,.042,.204,bark)
    for(const i of sign){
      const reach=p.action==='Praying'||p.action==='Talking'?.115+nod*.05:-sway*i*.078
      b.box(i*.167,.337,reach,.085,.156,.13,tunic)
      b.box(i*.167,.244+Math.abs(reach)*.88,reach*1.55,.091,.096,.101,skin)
    }
    const head=.559+.009*nod
    b.box(0,head,0,.311,.284,.294,skin)
    b.box(0,head+.113,-.025,.342,.141,.34,hair)
    if(detail){
      b.box(0,head,-.129,.317,.161,.101,hair)
      b.box(-.112,head+.041,.107,.074,.082,.115,hair)
      for(const i of sign)b.box(.076*i,head-.02,.148,.037,sleep?.012:.053,.019,0x342427)
      b.box(0,head-.088,.149,.062,.016,.016,0x82372d)
      if(p.sex==='F')b.box(0,head-.027,-.213,.163,.227,.181,hair)
      if(p.job==='Farmer'||p.job==='Forager'&&id%2===0){
        b.box(0,head+.183,0,.519,.051,.521,0xffcc58)
        b.box(0,head+.239,0,.309,.086,.316,0xee9d1e)
      }
      if(p.action==='Building'){
        b.box(.167,.431,.134,.032,.276,.034,bark)
        b.box(.167,.57,.134,.089,.096,.192,grey)
      }
      if(p.action==='Gathering')b.box(0,.29,-.17,.264,.231,.173,cedar)
    }
    if(p.prophet){
      for(const i of sign){
        b.box(i*.19,head+.36,0,.029,.035,.394,gold)
        b.box(0,head+.36,i*.19,.391,.035,.029,gold)
      }
    }
  }
  update(w:World,dt:number,paused:boolean,level:number,center:Point,selection?:Selection,darkness=0){
    const reset=this.world!==w
    if(reset){
      this.world=w
      this.poses.clear()
      this.times.clear()
    }
    this.lod=level
    const revision=[w.terrainVersion,w.structuresVersion,Math.floor(w.day/15),w.buildings.length].join('.')
    if(reset||revision!==this.revision){
      this.revision=revision
      this.houses.clear()
      this.lamps.clear()
      this.town=new Architecture(this.houses,this.lamps)
      this.town.roads(w)
      for(const structure of w.buildings)this.town.build(w,structure)
      this.houses.finish()
      this.lamps.finish()
    }
    this.lamps.mesh.visible=darkness>.01&&w.people.length>0
    this.amberLight.opacity=clamp(darkness*1.45)
    this.live.clear()
    this.steam.clear()
    const frozen=new Set<number>()
    for(const v of w.villages) {
      if(v.frozen||paused)frozen.add(v.id)
      else this.times.set(v.id,(this.times.get(v.id)??0)+dt)
    }
    for(const m of this.town.mills)this.blades(m)
    if(level>.72&&w.people.length)for(const s of this.town.smoke){
      const t=(this.times.get(s.v)??0)*.358+s.x*.073
      this.steam.at(s.x,s.y,s.z)
      for(let i=0;i<5;i++){
        const q=(t+i*.2)%1,size=.097+.23*Math.sin(Math.PI*q)
        this.steam.box(q*q*.64+Math.sin(q*6)*.11,q*1.87,q*.11,size,size*.96,size,0xfff8ec,q)
      }
    }
    if(level>.72)for(const s of this.town.flocks)for(let i=0;i<2;i++)this.sheep(w,s,i)
    if(this.tick!==w.day&&this.poses.size>w.people.length*1.16){
      const ids=new Set(w.people.map(p=>p.id))
      for(const id of this.poses.keys())if(!ids.has(id))this.poses.delete(id)
    }
    const cull=this.camera&&w.people.length>160
    if(cull){
      this.camera!.updateMatrixWorld()
      this.projection.multiplyMatrices(this.camera!.projectionMatrix,this.camera!.matrixWorldInverse)
      this.frustum.setFromProjectionMatrix(this.projection)
    }
    this.visible.clear()
    for(const p of w.people){
      const selected=selection?.person===p.id
      if(!selected){
        if(cull){
          this.bounds.center.set(p.x,height(w,p)+.4,p.z)
          if(!this.frustum.intersectsSphere(this.bounds))continue
        }else if(!this.camera&&Math.max(Math.abs(p.x-center.x),Math.abs(p.z-center.z))>60/level+3)continue
      }
      this.visible.add(p.id)
      this.character(w,p,paused||p.frozen||frozen.has(p.village)?-1:dt,p.frozen?0:this.times.get(p.village)??0,selected)
    }
    this.tick=w.day
    this.live.finish()
    this.steam.finish()
  }
  pick(ray:T.Raycaster):Selection|undefined{
    const w=this.world
    if(!w)return
    const tmp=new T.Vector3(),bounds=new T.Box3()
    let best=Infinity,result:Selection|undefined
    for(const p of w.people){
      const q=this.poses.get(p.id)
      if(!q||!this.visible.has(p.id))continue
      const r=.172+Math.min(.28,.22/this.lod)
      bounds.min.set(q.x-r,q.y,q.z-r)
      bounds.max.set(q.x+r,q.y+.79,q.z+r)
      if(ray.ray.intersectBox(bounds,tmp)){
        const d=tmp.distanceToSquared(ray.ray.origin)
        if(d<best){
          best=d
          result={person:p.id,point:{x:p.x,z:p.z}}
        }
      }
    }
    for(const b of w.buildings){
      const y=height(w,b),r=b.kind==='Well'?.593:b.kind==='Farm'?1.323:.94
      bounds.min.set(b.x-r,y,b.z-r)
      bounds.max.set(b.x+r,y+blockHeights[b.kind]*(.18+.82*b.progress),b.z+r)
      if(ray.ray.intersectBox(bounds,tmp)){
        const d=tmp.distanceToSquared(ray.ray.origin)
        if(d<best){
          best=d
          result={building:b.id,point:{x:b.x,z:b.z}}
        }
      }
    }
    return result
  }
  dispose(){
    for(const b of [this.houses,this.live,this.steam,this.lamps])b.dispose()
    this.amberLight.dispose()
    this.solid.dispose()
    this.mist.dispose()
    this.geometry.dispose()
  }
}
