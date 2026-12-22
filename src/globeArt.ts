import * as T from 'three'
import { clamp, hash, wrap, type World, type Tile } from './model'
import { localTemperature } from './sim'
import type { Overlay } from './terrain'

const tau = Math.PI * 2
function seeded(seed: number) {
  return () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
}

// A reusable star field. Turbulence is built once, separately from world randomness.
export function starField() {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  const w = (canvas.width = 1920),
    h = (canvas.height = 1200)
  const random = seeded(183709)
  const pixels = ctx.createImageData(w, h)
  const f = new Float32Array(256 * 256)
  for (let i = 0; i < f.length; i++) f[i] = random()
  function noise(x: number, y: number) {
    const a = Math.floor(x),
      b = Math.floor(y)
    let u = x - a,
      v = y - b
    u *= u * (3 - 2 * u)
    v *= v * (3 - 2 * v)
    const i = (b & 255) * 256,
      j = ((b + 1) & 255) * 256,
      x0 = a & 255,
      x1 = (a + 1) & 255
    return (f[i + x0] * (1 - u) + f[i + x1] * u) * (1 - v) + (f[j + x0] * (1 - u) + f[j + x1] * u) * v
  }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h
      const band = v - 0.7 + u * 0.5 + (noise(4 * u, 4 * v) - 0.5) * 0.36
      const gas =
        0.42 * noise(x / 185, y / 185) +
        0.27 * noise(x / 87, y / 87) +
        0.16 * noise(x / 35, y / 35) +
        0.1 * noise(x / 12, y / 12) +
        0.05 * noise(x / 5, y / 5)
      const cloud = Math.pow(gas, 2.8) * Math.exp(-band * band * 9) * 2.1
      const dust = random() * 3
      const b = (y * w + x) * 4
      // Blue gas turns violet gradually across the sky.
      const violet = clamp((u - 0.3) / 0.4 + (noise(3 * u + 20, 3 * v) - 0.5) * 0.5)
      pixels.data[b] = 4 + cloud * (30 + 23 * violet) + dust
      pixels.data[b + 1] = 10 + cloud * (55 - 18 * violet) + dust
      pixels.data[b + 2] = 26 + cloud * 114 + dust
      pixels.data[b + 3] = 255
    }
  ctx.putImageData(pixels, 0, 0)
  for (let i = 0; i < 6900; i++) {
    const x = random() * w,
      y = random() * h,
      s = random() ** 9
    const bright = random()
    ctx.fillStyle =
      'rgba(' +
      (bright > 0.9 ? '255,220,162' : bright < 0.3 ? '146,203,255' : '230,242,255') +
      ',' +
      (0.23 + 0.63 * random()) +
      ')'
    const r = 0.55 + 1.8 * s
    ctx.fillRect(x, y, r, r)
    if (s > 0.86) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 6)
      glow.addColorStop(0, '#d4efffba')
      glow.addColorStop(0.22, '#91cdff39')
      glow.addColorStop(1, '#68a6ff00')
      ctx.fillStyle = glow
      ctx.fillRect(x - r * 6, y - r * 6, 12 * r, 12 * r)
      if (s > 0.982) {
        ctx.fillStyle = '#edf8ffac'
        ctx.fillRect(x - 5, y, 11, 1)
        ctx.fillRect(x, y - 5, 1, 11)
      }
    }
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  return texture
}

// Unit sphere, north at +y. Tile (n/2, n/4) faces +z. All angles refer to cell centers.
export function normal(x: number, z: number, n: number) {
  const a = tau * ((x + 0.5) / n - 0.5),
    b = (tau * (z + 0.5)) / n
  return new T.Vector3(Math.sin(a) * Math.sin(b), Math.cos(b), Math.cos(a) * Math.sin(b))
}
export function relief(h: number) {
  return h > 0 ? 0.0025 + Math.min(h, 5) * 0.0036 + Math.max(h - 5, 0) * 0.007 : 0
}

const palettes = {
  ice: 0xe3f5fc,
  desert: 0xe7b968,
  steppe: 0xc3be58,
  forest: 0x469358,
  grass: 0x87bd4b,
  tundra: 0x85ad8e,
  tropic: 0x389959,
}
const depths = [
  0x4bd5d1, 0x25c3c1, 0x109db7, 0x0a86b4, 0x1270ac, 0x1264a5, 0x11589b, 0x164f96, 0x14488e, 0x114587,
]
function baseColor(t: Tile, overlay: Overlay, snow: boolean) {
  if (t.h <= 0) return t.biome === 'ice' ? 0xc4e5ee : depths[Math.min(9, -t.h)]
  if (overlay !== 'none') {
    const val = overlay === 'food' ? t.food * 0.01 : t[overlay]
    return new T.Color(0xc94929)
      .lerp(new T.Color(0xffcf50), clamp(val * 2))
      .lerp(new T.Color(overlay === 'moisture' ? 0x0e83f0 : 0x0ca770), clamp(val * 2 - 1))
      .getHex()
  }
  if (snow) return 0xf3fcff
  if (t.h === 1) return 0xf6d788
  if (t.h >= 8) return 0x98928b
  if (t.h >= 7) return 0x94886e
  if (t.trees) return t.biome === 'tropic' ? 0x167a4f : 0x2a794f
  if (t.moisture < 0.1 && t.biome !== 'ice') return 0xc69856
  return palettes[t.biome ?? 'grass']
}
export const globeMaterial = () =>
  new T.ShaderMaterial({
    transparent: true,
    uniforms: {
      unfold: { value: 0 },
      originCell: { value: new T.Vector2() },
      width: { value: 384 },
      opacity: { value: 1 },
      time: { value: 0 },
      sun: { value: new T.Vector3(-0.55, 0.55, 0.69).normalize() },
    },
    vertexShader: `
 attribute vec4 tint;
 attribute vec3 grid;
 uniform float unfold;
 uniform float width;
 uniform vec2 originCell;
 varying vec4 paint;
 varying vec3 radial;
 varying vec3 origin;
 void main(){
   radial=mat3(modelViewMatrix)*position;
   paint=tint;
   origin=position;
   vec3 local=radial;
   if(unfold>0.){
     // Offset each complete face by its owner's longitude. A tile straddling
     // the far meridian must never stretch across the visible hemisphere.
     float dx=grid.x-.5-originCell.x;
     dx-=floor((grid.z-originCell.x)/width+.5)*width;
     float dz=grid.y-.5-originCell.y;
     local.xy=mix(radial.xy,vec2(dx,-dz)*(6.28318530718/width),unfold);
     local.z=mix(radial.z,length(position),unfold);
     radial=mix(radial,vec3(0.,0.,1.),unfold);
   }
   gl_Position=projectionMatrix*vec4(local+modelViewMatrix[3].xyz,1.);
 }`,
    fragmentShader: `
 varying vec4 paint;
 varying vec3 radial;
 varying vec3 origin;
 uniform float opacity;
 uniform float time;
 uniform vec3 sun;
 float hash(vec3 p){
   p=fract(p*.1031);
   p+=dot(p,p.yzx+33.33);
   return fract((p.x+p.y)*p.z);
 }
 void main(){
   vec3 n=normalize(radial);
   float day=dot(n,sun);
   float rim=pow(1.-max(n.z,0.),3.);
   vec3 ink=paint.rgb;
   if(paint.a<.5){
     float sparkle=hash(floor(origin*vec3(420.,1150.,400.)));
     float spec=pow(max(0.,dot(n,normalize(vec3(0.,0.,1.)+sun))),42.);
     float wave=sin(sparkle*80.+time*1.1);
     ink+=spec*vec3(.12,.27,.34)+step(.966,sparkle)*max(.0,wave)*(.2+spec*.7);
   }
   vec3 light=mix(vec3(.17,.22,.38),vec3(.38,.49,.64),smoothstep(-.45,.12,day))+vec3(.77,.64,.45)*smoothstep(-.32,1.,day);
   vec3 col=ink*light;
   col=mix(col,vec3(.06,.12,.31),.25*(1.-smoothstep(-.35,.27,day)));
   col=mix(col,vec3(.31,.73,1.),rim*.73);
   gl_FragColor=vec4(col,opacity);
 }`,
  })

// Each tile owns a top face followed by its exposed sides. Topography changes require new
// geometry, but rainfall, seasons, tree cover and resource overlays just repaint it.
type GlobeData = { heights: Int16Array; owners: Uint32Array; light: Float32Array }

export function recolor(w: World, geometry: T.BufferGeometry, overlay: Overlay) {
  const meta = geometry.userData as Partial<GlobeData>
  const { heights, owners, light } = meta
  if (!heights || !owners || !light || heights.length !== w.tiles.length) return false
  const tint = geometry.getAttribute('tint')
  const buffer = tint.array
  const rand = seeded(hash(w.config.seed))
  let color = 0,
    land = false,
    snow = false
  let last = -1
  for (let i = 0; i < owners.length; i++) {
    const cell = owners[i],
      t = w.tiles[cell]
    if (heights[cell] !== t.h) return false
    const h = t.h
    if (cell !== last) {
      snow = h > 9 + rand() * 2 || t.biome === 'ice' || (h > 0 && localTemperature(w, h, t.z) < 0)
      land = h > 0 || snow
      color = baseColor(t, overlay, snow)
      last = cell
    } else color = snow ? 0xb3c5d6 : h < 3 ? 0xe1b771 : h < 7 ? 0x927047 : 0x796f68
    const k = light[i]
    const r = Math.min(255, Math.round(((color >> 16) & 255) * k)),
      g = Math.min(255, Math.round(((color >> 8) & 255) * k)),
      b = Math.min(255, Math.round((color & 255) * k))
    for (let j = i * 16; j < (i + 1) * 16; j += 4) {
      buffer[j] = r
      buffer[j + 1] = g
      buffer[j + 2] = b
      buffer[j + 3] = land ? 255 : 0
    }
  }
  tint.needsUpdate = true
  return true
}

export function makeSurface(w: World, overlay: Overlay) {
  const n = w.config.size,
    m = n / 2
  const dirs = new Float32Array((n + 1) * (m + 1) * 3)
  for (let z = 0; z <= m; z++)
    for (let x = 0; x <= n; x++) {
      normal(x - 0.5, z - 0.5, n).toArray(dirs, 3 * (z * (n + 1) + x))
    }
  const heights = Int16Array.from(w.tiles, (t) => t.h)
  function neighbor(i: number, dir: number) {
    if (dir === 0) return heights[i - n] ?? 0
    if (dir === 1) return heights[i % n === n - 1 ? i + 1 - n : i + 1]
    if (dir === 2) return heights[i + n] ?? 0
    return heights[i % n === 0 ? i + n - 1 : i - 1]
  }
  let count = heights.length
  for (let i = 0; i < heights.length; i++)
    if (heights[i] > 0) for (let d = 0; d < 4; d++) if (neighbor(i, d) < heights[i]) count++
  const grid = new Uint16Array(count * 12)
  const positions = new Float32Array(count * 12),
    indices = new Uint32Array(count * 6)
  const owners = new Uint32Array(count),
    light = new Float32Array(count)
  let face = 0,
    offset = 0
  function vertex(i: number, r: number) {
    grid[offset] = i % (n + 1)
    grid[offset + 1] = Math.floor(i / (n + 1))
    positions[offset++] = dirs[i * 3] * r
    positions[offset++] = dirs[i * 3 + 1] * r
    positions[offset++] = dirs[i * 3 + 2] * r
  }
  function quad(index: number, shade: number) {
    const i = face * 4,
      j = face * 6
    for (let k = 0; k < 4; k++) grid[(i + k) * 3 + 2] = index % n
    indices[j] = i
    indices[j + 1] = i + 2
    indices[j + 2] = i + 1
    indices[j + 3] = i
    indices[j + 4] = i + 3
    indices[j + 5] = i + 2
    light[face] = shade
    owners[face++] = index
  }
  const rand = seeded(hash(w.config.seed + 'light'))
  const verts = [0, 0, 0, 0]
  for (let z = 0; z < m; z++)
    for (let x = 0; x < n; x++) {
      const index = z * n + x,
        h = heights[index],
        v = z * (n + 1) + x
      verts[0] = v
      verts[1] = v + 1
      verts[2] = v + n + 2
      verts[3] = v + n + 1
      const slope = clamp(
        (Math.max(0, h) - Math.max(0, neighbor(index, 0), neighbor(index, 3))) * 0.13,
        -0.38,
        0.16
      )
      const top = 1 + relief(h)
      for (const i of verts) vertex(i, top)
      quad(index, h > 0 ? 0.91 + rand() * 0.16 + slope : 0.965 + rand() * 0.068)
      if (h <= 0) continue
      for (let j = 0; j < 4; j++) {
        const other = neighbor(index, j)
        if (other >= h) continue
        const low = 1 + relief(other),
          a = verts[j],
          b = verts[(j + 1) % 4]
        vertex(b, top)
        vertex(a, top)
        vertex(a, low)
        vertex(b, low)
        quad(index, j === 0 || j === 3 ? 0.9 : 0.68)
      }
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('grid', new T.BufferAttribute(grid, 3))
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('tint', new T.BufferAttribute(new Uint8Array(count * 16), 4, true))
  geometry.setIndex(new T.BufferAttribute(indices, 1))
  geometry.userData = { heights, owners, light } satisfies GlobeData
  recolor(w, geometry, overlay)
  return geometry
}
/** Towns seen from space: clusters of small square lights that come on as night reaches them. */
export function cityLights(w: World) {
  const spots: [T.Vector3, number][] = []
  const people = new Map<number, number>()
  for (const p of w.people) people.set(p.village, (people.get(p.village) ?? 0) + 1)
  for (const v of w.villages) {
    const n = people.get(v.id) ?? 0
    if (!n) continue
    const rand = seeded(hash(w.config.seed + v.id))
    const lights = Math.min(26, 5 + Math.round(n / 7))
    for (let i = 0; i < lights; i++) {
      const spread = i ? 0.9 + Math.sqrt(lights) * 0.85 * rand() : 0,
        a = rand() * tau
      const x = v.x + Math.cos(a) * spread,
        z = v.z + Math.sin(a) * spread
      const t =
        w.tiles[
          Math.round(clamp(z, 0, w.config.size / 2 - 1)) * w.config.size +
            wrap(Math.round(x), w.config.size)
        ]
      if (!t || t.h <= 0) continue
      spots.push([
        normal(x, z, w.config.size).multiplyScalar(1.003 + relief(t.h)),
        i ? 0.6 + rand() * 0.6 : 1.5,
      ])
    }
  }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { sun: { value: new T.Vector3() }, time: { value: 0 } },
    vertexShader: `
 uniform vec3 sun;
 uniform float time;
 varying vec2 at;
 varying float glow;
 void main(){
   vec3 c=instanceMatrix[3].xyz;
   vec3 n=normalize(mat3(modelViewMatrix)*c);
   at=position.xy*2.;
   float size=length(instanceMatrix[0].xyz);
   glow=(1.-smoothstep(-.12,.22,dot(n,sun)))*smoothstep(.02,.25,n.z)*(.9+.1*sin(time*3.+c.x*900.));
   vec4 q=modelViewMatrix*vec4(c,1.);
   q.xy+=position.xy*size;
   gl_Position=projectionMatrix*q;
 }`,
    fragmentShader: `
 varying vec2 at;
 varying float glow;
 void main(){
   float d=max(abs(at.x),abs(at.y));
   float core=step(d,.34),halo=pow(max(0.,1.-length(at)),2.);
   gl_FragColor=vec4(mix(vec3(1.,.62,.2),vec3(1.,.9,.62),core),glow*max(core,halo*.55));
 }`,
  })
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(1, 1), material, Math.max(1, spots.length))
  mesh.count = spots.length
  mesh.frustumCulled = false
  spots.forEach(([p, s], i) =>
    mesh.setMatrixAt(i, new T.Matrix4().makeScale(0.031 * s, 0.031 * s, 0.031 * s).setPosition(p))
  )
  return mesh
}
export function clouds(w: World) {
  const rand = seeded(hash(w.config.seed + 'skies'))
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 2000)
  const axis = new T.Vector3(0, 1, 0)
  let i = 0
  for (let j = 0; j < 84; j++) {
    const x = rand(),
      z = 0.08 + rand() * 0.84
    const size = 0.014 + rand() * 0.026
    const puffs = 4 + Math.floor(rand() * 7)
    for (let k = 0; k < puffs; k++) {
      const a = (k - puffs * 0.5) * size * 0.105,
        b = (rand() - 0.5) * size * 0.23
      const dir = normal(w.config.size * (x + a), w.config.size * (z + b) * 0.5, w.config.size)
      const q = new T.Quaternion().setFromUnitVectors(axis, dir)
      const s = size * (0.5 + rand() * 0.86) * (0.5 + 0.5 * Math.sin((k / puffs) * Math.PI))
      const mat = new T.Matrix4().compose(
        dir.clone().multiplyScalar(1.049 + s * 0.13),
        q,
        new T.Vector3(s * 1.38, s * 0.48, s)
      )
      mesh.setMatrixAt(i, mat)
      mesh.setColorAt(i++, new T.Color(0xd8ecff))
      mat.compose(
        dir.clone().multiplyScalar(1.049 + s * 0.4),
        q,
        new T.Vector3(s * 1.13, s * 0.18, s * 0.8)
      )
      mesh.setMatrixAt(i, mat)
      mesh.setColorAt(i++, new T.Color(0xffffff))
    }
  }
  mesh.count = i
  return mesh
}
