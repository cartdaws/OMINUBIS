import * as T from 'three'
import { seabed } from './biology'
import { tile, type World } from './model'
import { breeze, cloudShade, overcast } from './pixels'

// A sub-tile distance field gives foam that wraps sandbars and follows coast edits.
// A pair of chamfer passes is linear in the map area, irrespective of shoreline length.
function shore(w: World) {
  const n = (w.config.size + 40) * 4
  const rows = (w.config.planet ? w.config.size / 2 + 40 : w.config.size + 40) * 4
  const d = new Uint8Array(n * rows).fill(255)
  for (const t of w.tiles) {
    if (t.h < 1) continue
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4; i++) d[((t.z + 20) * 4 + j) * n + (t.x + 20) * 4 + i] = 0
  }
  // Give the distance transform neighboring land on both sides of the date line.
  // The fragment shader wraps only longitude, keeping latitude clamped.
  if (w.config.planet)
    for (let j = 80; j < rows - 80; j++) {
      const start = j * n
      d.copyWithin(start, start + n - 160, start + n - 80)
      d.copyWithin(start + n - 80, start + 80, start + 160)
    }
  for (let i = n + 1; i < n * rows - n - 1; i++)
    d[i] = Math.min(d[i], d[i - 1] + 3, d[i - n] + 3, d[i - n - 1] + 4, d[i - n + 1] + 4)
  for (let i = n * rows - n - 2; i > n; i--)
    d[i] = Math.min(d[i], d[i + 1] + 3, d[i + n] + 3, d[i + n + 1] + 4, d[i + n - 1] + 4)
  const tex = new T.DataTexture(d, n, rows, T.RedFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}

/** Water turns clear above submerged buildings. One texel per tile, or nothing when there are none. */
function windows(w: World) {
  const n = w.config.size + 40,
    rows = w.config.size / 2 + 40
  const sunk = w.buildings.filter((b) => seabed(tile(w, b)))
  if (!sunk.length) return
  const d = new Uint8Array(n * rows)
  for (const b of sunk)
    for (let dz = -4; dz <= 4; dz++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = ((b.x + dx + w.config.size) % w.config.size) + 20,
          z = b.z + dz + 20
        if (z < 0 || z >= rows) continue
        const i = z * n + x
        d[i] = Math.max(d[i], 255 * Math.min(1, Math.max(0, (3.3 - Math.hypot(dx, dz)) / 1.5)))
      }
  const tex = new T.DataTexture(d, n, rows, T.RedFormat)
  tex.minFilter = tex.magFilter = T.LinearFilter
  // Rows are one byte per cell and widths are not multiples of four.
  tex.unpackAlignment = 1
  tex.needsUpdate = true
  return tex
}

const vertexShader = `
varying vec2 world;
void main(){
  vec4 q=modelMatrix*vec4(position,1.);
  world=q.xz;
  gl_Position=projectionMatrix*viewMatrix*q;
}
`
const fragmentShader = `
varying vec2 world;
uniform sampler2D shore;
uniform sampler2D windows;
uniform float clarity;
uniform vec2 span;
uniform float circumference;
uniform float time;
uniform float sun;
uniform vec2 dir;
uniform float grounded;
uniform vec3 haze;
uniform vec3 zenith;
${cloudShade}
float random(vec2 p){
    vec3 p3=fract(vec3(p.xyx)*.1031);
    p3+=dot(p3,p3.yzx+33.33);
    return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
    vec2 i=floor(p);
    vec2 f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(random(i),random(i+vec2(1.,0.)),f.x),mix(random(i+vec2(0.,1.)),random(i+1.),f.x),f.y);
}
void main(){
    vec2 p=floor(world*11.)/11.;
    vec2 address=p+20.5;
    if(circumference>0.) address.x=mod(p.x+.5,circumference)+20.;
    float d=texture2D(shore,address/span).r*21.25;
    // Ripples are made of the same square pixels as the shore.
    vec2 uv=vec2(dot(p,vec2(dir.y,-dir.x)),dot(p,dir));
    float m=noise(p*.61) + .32*noise(p*2.7);
    float depth=d+.8*(m-.5)+2.4*noise(p*.21)*smoothstep(1.,8.,d);
    vec3 sand=vec3(.59,.95,.81);
    vec3 shallow=vec3(.075,.76,.78);
    vec3 blue=vec3(.035,.48,.68);
    vec3 deep=vec3(.028,.22,.43);
    vec3 water=mix(sand,shallow,smoothstep(.15,1.85,depth));
    water=mix(water,blue,smoothstep(1.5,6.,depth));
    water=mix(water,deep,smoothstep(4.,16.,depth));
    if(circumference>0.){
      float pole=abs(4.*(p.y+.5)/circumference-1.);
      water=mix(water,vec3(.30,.61,.78),.58*smoothstep(.66,.92,pole));
      float ice=smoothstep(.955,.965,pole+.073*(noise(floor(p*.9)*.27)-.5));
      water=mix(water,vec3(.80,.94,.98),ice);
    }
    water+=vec3(.017,.066,.065)*(m+noise(p*.142)-1.2);
    float foam=d+.12*sin(3.0*m+time*1.52)+.13*sin(dot(p,vec2(.7,1.2))+time);
    float crest=1.-smoothstep(mix(.16,.05,grounded),mix(.29,.13,grounded),foam);
    crest+=.42*(1.-smoothstep(.045,.11,abs(foam-.81)))*step(.49,m);
    vec2 q=vec2(uv.x*1.22-.11*time,uv.y*4.7+sin(.22*uv.x+time)*.38+.32*time);
    float ripple=noise(q);
    float light=smoothstep(.71,.86,ripple)*(.09+.17*m);
    light+=.7*smoothstep(.926,.987,ripple);
    water=mix(water,vec3(.91,1.,.98),clamp(crest+light,0.,1.));
    water*=mix(1.,sunlit(world),.8);
    float gain=sun;
    if(grounded>.5){
      // From the shore, water mirrors the sky the more it is seen edge on, and fades into the haze.
      vec3 away=vec3(world.x-cameraPosition.x,-cameraPosition.y,world.y-cameraPosition.z);
      float far=length(away),edge=1.-min(1.,cameraPosition.y/max(far,.001));
      float tilt=noise(p*2.1+vec2(time*.5,-time*.35))-.5;
      float mirror=clamp(pow(edge,3.)*.62+tilt*.22*edge,0.,.78);
      water=mix(water*sun,mix(haze,zenith,.35+tilt*.5),mirror);
      water=mix(water,haze,smoothstep(26.,95.,far));
      gain=1.;
    }
    float clear=clarity>0.?texture2D(windows,address/span).r*smoothstep(.2,1.1,d):0.;
    gl_FragColor=vec4(water*gain,1.-.74*clear);
}
`
export class Sea {
  private uniforms = {
    shore: { value: null as T.DataTexture | null },
    windows: { value: null as T.DataTexture | null },
    clarity: { value: 0 },
    span: { value: new T.Vector2() },
    circumference: { value: 0 },
    time: { value: 0 },
    dir: { value: new T.Vector2() },
    sun: { value: 1 },
    breeze,
    overcast,
    grounded: { value: 0 },
    haze: { value: new T.Color() },
    zenith: { value: new T.Color() },
  }
  /** Seen by someone standing at the shore, with the sky's colours to mirror. */
  shoreView(sky?: { haze: T.Color; zenith: T.Color }) {
    this.uniforms.grounded.value = sky ? 1 : 0
    if (!sky) return
    this.uniforms.haze.value.copy(sky.haze).convertLinearToSRGB()
    this.uniforms.zenith.value.copy(sky.zenith).convertLinearToSRGB()
  }
  mesh = new T.Mesh(
    new T.PlaneGeometry(950, 950).rotateX(-Math.PI / 2),
    new T.ShaderMaterial({ uniforms: this.uniforms, vertexShader, fragmentShader })
  )
  private map?: World
  private mask?: Uint8Array
  private revision = -1
  private structures = ''
  update(w: World, time: number, angle: number, sun: number) {
    const u = this.uniforms
    const structures = w.structuresVersion + '/' + w.buildings.length
    if (w.config.planet && (this.map !== w || this.structures !== structures)) {
      this.structures = structures
      u.windows.value?.dispose()
      u.windows.value = windows(w) ?? null
      u.clarity.value = u.windows.value ? 1 : 0
      this.mesh.material.transparent = !!u.windows.value
      this.mesh.material.needsUpdate = true
      // Draw before smoke, light and rain, which float above the water.
      this.mesh.renderOrder = -1
    } else if (!w.config.planet) u.clarity.value = 0
    if (this.map !== w || this.revision !== w.terrainVersion) {
      if (this.map !== w || !this.mask || w.tiles.some((t, i) => Number(t.h > 0) !== this.mask![i])) {
        u.shore.value?.dispose()
        u.shore.value = shore(w)
        const n = w.config.size
        u.span.value.set(n + 40, (w.config.planet ? n / 2 : n) + 40)
        u.circumference.value = w.config.planet ? n : 0
        this.mesh.position.set(w.config.planet ? n / 2 : 0, 0, w.config.planet ? n / 4 : 0)
        this.mask = Uint8Array.from(w.tiles, (t) => Number(t.h > 0))
      }
      this.map = w
      this.revision = w.terrainVersion
    }
    u.dir.value.set(Math.sin(angle), Math.cos(angle))
    u.time.value = time
    u.sun.value = sun
  }
}
