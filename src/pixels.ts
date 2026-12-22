import * as T from 'three'

// Every surface in the world is a block, and every block wears a texture of square pixels.
// The texture is worked out in the shader from the position on the face, so it costs no
// geometry, no downloads and no memory. Pixels are the same size on every block, large or
// small, and melt away before they get finer than the screen can show.

/** Seconds on the wind's clock, shared by everything that sways. */
export const breeze = { value: 0 }

/** How dark the shadows of passing clouds are, from 0 to 1. */
export const overcast = { value: 0 }
/** 1 to draw pixels, 0 to leave faces plain when quality is low. */
export const texture = { value: 1 }
/** Shadows of blocky clouds sliding over land and sea alike. Returns the light left. */
export const cloudShade = /* glsl */ `
uniform float breeze;
uniform float overcast;
float puff(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float billow(vec2 p){
  vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(puff(i),puff(i+vec2(1,0)),f.x),mix(puff(i+vec2(0,1)),puff(i+1.),f.x),f.y);
}
float sunlit(vec2 at){
  vec2 p=floor((at+vec2(breeze*.55,breeze*.16))*2.)/2.;
  float m=billow(p*.085)*.7+billow(p*.23+7.)*.3;
  return 1.-overcast*(step(.565,m)*.6+step(.605,m)*.4);
}`

/** Pixels along one tile. */
export const GRAIN = 16

const helpers = /* glsl */ `
varying vec3 vSpot;
varying vec3 vFace;
#ifdef TURF
varying vec3 vTurf;
varying float vDrop;
#endif
float speck(vec2 p){
  vec3 q=fract(vec3(p.xyx)*.1031);
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
`

type Style = {
  /** How strongly pixels differ from one another, from 0 to 1. */
  strength: number
  /** Stands still, so each block can have its own pattern. Moving blocks share one, or it would crawl. */
  still?: boolean
  /** Ground: turf hangs in uneven pixels over the soil below it. */
  turf?: boolean
  /** Plants: green blocks have dense foliage and move in the wind. */
  leaves?: boolean
}

/** Lamplight on the ground: brightest in the middle and falling off in square steps. */
export function pool(material: T.MeshBasicMaterial) {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec2 vLit;varying float vUp;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvLit=position.xz*vec2(length(instanceMatrix[0].xyz),length(instanceMatrix[2].xyz));vUp=normal.y;'
      )
    shader.fragmentShader =
      'varying vec2 vLit;varying float vUp;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 lit=(floor(vLit*8.)+.5)/8.;
        float fall=max(0.,1.-length(lit)/1.5);
        diffuseColor.rgb*=floor(fall*fall*9.+.5)/9.;
        if(vUp<.5) discard;`
      )
  }
  return material
}

export function pixelated<M extends T.Material>(material: M, { strength, still, turf, leaves }: Style) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: strength }
    shader.uniforms.breeze = breeze
    shader.uniforms.overcast = overcast
    shader.uniforms.texture16 = texture
    const defines = turf ? '#define TURF\n' : ''
    shader.vertexShader =
      defines +
      'varying vec3 vSpot;\nvarying vec3 vFace;\nvarying float vLight;\n' +
      cloudShade +
      '\n' +
      (leaves ? 'varying float vLeaf;\n' : '') +
      (turf
        ? 'attribute vec3 turf;\nattribute float drop;\nvarying vec3 vTurf;\nvarying float vDrop;\n'
        : '') +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vFace=normal;
        #ifdef USE_INSTANCING
          vec3 extent=vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
          vSpot=(position+.5)*extent;
          ${still ? `vSpot+=floor(fract(instanceMatrix[3].xyz*vec3(.713,.391,.577))*64.)/${GRAIN}.;` : ''}
        #else
          vSpot=position;
        #endif
        ${turf ? 'vTurf=turf;vDrop=drop;' : ''}
        ${
          leaves
            ? `#if defined(USE_INSTANCING)&&defined(USE_INSTANCING_COLOR)
          // Leaves and grass are the blocks greener than they are red, or blossom pink.
          vLeaf=max(step(instanceColor.r*.98,instanceColor.g)*step(instanceColor.b*1.25,instanceColor.g),
            step(.75,instanceColor.r)*step(instanceColor.g*1.2,instanceColor.b));
          vec3 rooted=instanceMatrix[3].xyz;
          float gust=sin(breeze*1.3+rooted.x*.55+rooted.z*.35)+.5*sin(breeze*2.9+rooted.x*1.7);
          // Blades bend from the root. Whole crowns lean a little.
          float bend=extent.x<.06?(position.y+.5)*.05:.014;
          transformed.xz+=vLeaf*bend*gust/max(extent.xz,vec2(.02));
        #endif`
            : ''
        }
        {
          vec4 over=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            over=instanceMatrix*over;
          #endif
          // Once per corner is enough: tiles are small beside a cloud.
          vLight=sunlit((modelMatrix*over).xz);
        }`
      )
    shader.fragmentShader =
      defines +
      'uniform float grain;\nuniform float texture16;\nvarying float vLight;\n' +
      (leaves ? 'varying float vLeaf;\n' : '') +
      helpers +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 side=step(.5,abs(vFace));
          vec2 spot=(side.y>.5?vSpot.xz:side.x>.5?vSpot.zy:vSpot.xy)*${GRAIN}.;
          vec2 across=fwidth(spot);
          float shown=texture16*(1.-smoothstep(.3,1.1,max(across.x,across.y)));
          // A hair inside the face, so pixels never flicker along an edge.
          vec2 cell=floor(spot+.002)+dot(side,vec3(17.,59.,131.));
          #ifdef TURF
            float hang=floor(speck(vec2(cell.x,7.))*4.);
            if(vDrop<8.&&floor(vDrop*${GRAIN}.)<hang) diffuseColor.rgb=vTurf*(.86+.14*speck(cell+3.));
          #endif
          if(shown>0.){
          float fine=speck(cell),broad=speck(floor(cell*.25)+91.);
          float shade=(fine-.5)*.75+(broad-.5)*.45+(fine>.93?.34:0.)-(fine<.05?.3:0.);
          ${
            leaves
              ? `float gap=step(speck(floor(cell*.5)+37.),.3)*step(fine,.62)+step(fine,.1);
          shade-=vLeaf*min(gap,1.)*.62;
          shade+=vLeaf*step(.86,fine)*.4;`
              : ''
          }
          diffuseColor.rgb*=1.+grain*shade*shown;
          }
          diffuseColor.rgb*=vLight;
        }`
      )
  }
  material.customProgramCacheKey = () => ['pixels', still, turf, leaves].join()
  return material
}
