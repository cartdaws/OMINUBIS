import * as T from 'three'

// The sky as someone on the ground sees it: a square sun and moon on their arcs, square
// stars, and flat block clouds drifting overhead. It is one mesh around the eye, and
// everything on it is worked out per pixel from the direction of view.

const vertexShader = /* glsl */ `
varying vec3 ray;
void main(){
  ray=position;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const fragmentShader = /* glsl */ `
varying vec3 ray;
uniform vec3 top,horizon,glow,sun,moon;
uniform float night,cover,time;
uniform vec2 eye;
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
// Whether a cloud block hangs at a height over this cell of sky.
float cloud(vec3 d,float high){
  vec2 cell=floor((eye+d.xz/d.y*high+vec2(time*.22,0.))/3.4);
  return step(.62-.24*cover,noise(cell*.21)*.72+noise(cell*.63+9.)*.28);
}
// A square facing the eye: its two coordinates from -1 to 1, and whether it is in front.
vec3 square(vec3 d,vec3 toward,float size){
  vec3 u=normalize(cross(vec3(0,1,0),toward)),v=cross(toward,u);
  return vec3(dot(d,u)/size,dot(d,v)/size,dot(d,toward));
}
void main(){
  vec3 d=normalize(ray);
  float up=max(d.y,0.);
  vec3 c=mix(horizon,top,pow(up,.55));
  c=mix(c,horizon*.86,clamp(-d.y*3.,0.,1.));
  // Low sun warms its own side of the sky.
  float toward=max(dot(d,sun),0.);
  c+=glow*(pow(toward,7.)*.16+pow(toward,60.)*.2);
  if(night>.02&&d.y>.02){
    // Stars sit on a grid over the dome, so each is a small square.
    vec2 grid=vec2(atan(d.x,d.z)*38.,asin(d.y)*46.);
    vec2 cell=floor(grid);
    float chance=hash(cell+3.);
    vec2 at=abs(fract(grid)-.5);
    float size=chance>.985?.24:.15;
    c+=step(.945,chance)*step(max(at.x,at.y),size)*night*(.4+.6*hash(cell))*smoothstep(.02,.2,d.y)
      *(.75+.25*sin(time*2.+chance*400.));
  }
  vec3 s=square(d,sun,.075);
  if(s.z>0.&&max(abs(s.x),abs(s.y))<1.){
    float rim=step(.72,max(abs(s.x),abs(s.y)));
    c=mix(c,mix(vec3(1.,.98,.86),vec3(1.,.86,.5),rim),smoothstep(-.06,.02,d.y));
  }
  vec3 m=square(d,moon,.06);
  if(night>.02&&m.z>0.&&max(abs(m.x),abs(m.y))<1.){
    vec2 px=floor((m.xy+1.)*4.);
    float mark=step(.68,hash(px+5.));
    c=mix(c,mix(vec3(.93,.95,1.),vec3(.7,.75,.87),mark),night*smoothstep(-.02,.04,d.y));
  }
  if(d.y>.015){
    float under=cloud(d,17.),over=cloud(d,18.6);
    vec3 lit=mix(vec3(1.),horizon,.22)*(1.-.72*night)*(1.-.28*cover);
    vec3 shaded=mix(lit*.84,horizon*.9,.25);
    float seen=smoothstep(.03,.17,d.y)*(.9-.35*night);
    if(under>0.) c=mix(c,shaded,seen);
    else if(over>0.) c=mix(c,lit,seen);
  }
  gl_FragColor=vec4(c,1.);
  #include <colorspace_fragment>
}`

export class Dome {
  private uniforms = {
    top: { value: new T.Color() },
    horizon: { value: new T.Color() },
    glow: { value: new T.Color() },
    sun: { value: new T.Vector3(0, 1, 0) },
    moon: { value: new T.Vector3(0, 1, 0) },
    night: { value: 0 },
    cover: { value: 0 },
    time: { value: 0 },
    eye: { value: new T.Vector2() },
  }
  mesh = new T.Mesh(
    new T.SphereGeometry(110, 32, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.uniforms,
      vertexShader,
      fragmentShader,
    })
  )
  /** The colour of the sky at the horizon, which distant land fades into. */
  readonly haze = this.uniforms.horizon.value
  readonly zenith = this.uniforms.top.value
  constructor() {
    this.mesh.visible = false
    this.mesh.renderOrder = -10
    this.mesh.frustumCulled = false
  }
  update(
    eye: T.Vector3,
    o: {
      height: number
      darkness: number
      weather: number
      sun: T.Vector3
      moon: T.Vector3
      time: number
    }
  ) {
    const u = this.uniforms
    // Dusk and dawn, when the sun stands near the horizon.
    const low = T.MathUtils.clamp(1 - Math.abs(o.height - 0.1) * 3.2, 0, 1)
    const night = T.MathUtils.clamp(o.darkness * 1.25, 0, 1)
    u.top.value
      .setHex(0x5b9bea)
      .lerp(new T.Color(0x6a6fb8), low * 0.6)
      .lerp(new T.Color(0x101a3c), night)
      .lerp(new T.Color(0x6d7d8c), o.weather * 0.45 * (1 - night))
    u.horizon.value
      .setHex(0xb4dcf5)
      .lerp(new T.Color(0xffb27d), low * 0.8)
      .lerp(new T.Color(0x2b3a66), night)
      .lerp(new T.Color(0x9aa6b2), o.weather * 0.5 * (1 - night))
    u.glow.value
      .setHex(0xffd9a0)
      .lerp(new T.Color(0xff8a4a), low)
      .multiplyScalar((1 - night) * (1 - 0.7 * o.weather))
    u.sun.value.copy(o.sun).normalize()
    u.moon.value.copy(o.moon).normalize()
    u.night.value = night
    u.cover.value = o.weather
    u.time.value = o.time
    u.eye.value.set(eye.x, eye.z)
    this.mesh.position.copy(eye)
  }
}
