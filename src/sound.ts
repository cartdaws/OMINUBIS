import {clamp,dist,type Point,type World} from './model'

// Procedural score, wind, droplets and settlement bells. Audio has no effect on world randomness.
export class Sound {
 private ctx?:AudioContext
 private master?:GainNode
 private filter?:BiquadFilterNode
 private wind?:GainNode
 private next=0
 private beat=0
 private event?:object
 enabled=false
 toggle(){
  if(!this.ctx){
   const c=this.ctx=new AudioContext()
   const master=this.master=c.createGain()
   master.connect(c.destination)
   master.gain.value=.001
   const source=c.createBufferSource()
   source.buffer=c.createBuffer(1,3*c.sampleRate,c.sampleRate)
   const track=source.buffer.getChannelData(0)
   for(let i=0;i<track.length;i++)track[i]=Math.random()*2-1
   const f=this.filter=c.createBiquadFilter()
   f.type='lowpass'
   f.frequency.value=600
   const wind=this.wind=c.createGain()
   wind.gain.value=.05
   source.connect(f).connect(wind).connect(master)
   source.loop=true
   source.start()
  }
  this.enabled=!this.enabled
  void this.ctx.resume()
  this.master!.gain.setTargetAtTime(this.enabled?.5:0,this.ctx.currentTime,.1)
 }
 private tone(hz:number,level:number,length:number,delay=0,pan=0){
  const c=this.ctx!,t=c.currentTime+delay
  const osc=c.createOscillator(),gain=c.createGain(),panner=c.createStereoPanner()
  osc.frequency.value=hz
  panner.pan.value=pan
  gain.gain.setValueAtTime(0,t)
  gain.gain.linearRampToValueAtTime(level,t+Math.min(.7,length*.09))
  gain.gain.exponentialRampToValueAtTime(.0001,t+length)
  osc.connect(gain).connect(panner).connect(this.master!)
  osc.start(t); osc.stop(t+length+.05)
 }
 update(w:World,center:Point,zoom:number){
  const c=this.ctx
  if(!c||!this.enabled)return
  const local=clamp(zoom/4)
  const v=w.villages.find(p=>dist(p,center)<9)
  if(this.event!==w.events[0]){
   const kind=w.events[0]?.kind
   if(this.event&&['divine','birth','discovery'].includes(kind))
    [440,659,880].forEach((hz,i)=>this.tone(hz,.05,2,i*.15))
   this.event=w.events[0]
  }
  if(c.currentTime<this.next)return
  this.next=c.currentTime+1.6
  this.filter!.frequency.setTargetAtTime(w.raining?3600:350+Math.random()*500,c.currentTime,.35)
  this.wind!.gain.setTargetAtTime(w.raining?.16:.045+local*.03,c.currentTime,.4)
  const root=[146.83,110,130.81,98][Math.floor(this.beat/4)%4]
  if(this.beat%4===0)[1,1.5,2,3].forEach((s,i)=>this.tone(root*s,.075-i*.012,10,i*.4,(i-1.5)*.3))
  const pan=v?clamp((v.x-center.x)/8,-1,1):0
  this.tone(root*[3,4,4.5,6,8][Math.floor(Math.random()*5)],v?.025+local*.04:.02,3,0,pan)
  if(local>.45&&!w.raining&&Math.random()<.42){
   const f=1400+Math.random()*500
   this.tone(f,.018,.15,.25,.55);this.tone(f*1.2,.012,.2,.38,.55)
  }
  this.beat++
 }
}
