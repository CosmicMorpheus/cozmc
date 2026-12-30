import { BufferAttribute, BufferGeometry, Euler, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Quaternion, Vector2, Vector3, Vector4 } from 'three'
import { BRAND, glsl } from '../../gfx/brand'
import { assemble, dress } from '../../gfx/materials'
import { GRID_GLSL, PHOSPHOR_LIGHT } from '../../gfx/night'
import { bake } from '../moonshot3d/backdrop'
import { type CreatePart, DIST, EYE, NET, NET_BACK, NET_FRONT } from './contract'

/* ============================================================
   THE GROUND the trampoline stands on: moon soil and stones. It is
   Moonshot's regolith (moonshot3d/terrain.ts), adapted: the court
   never scrolls, there are no pits and no landing line (the net is
   the line). The soil's shape (worn craters of every size, boot
   prints along the deck, the tracks of the rover that brought it,
   the drifts and shadows round stones) and the low sunlight on it
   are one picture drawn while loading. The fine grain is the 'soil'
   detail from gfx/bakes.ts. The game's own sun and shadows fall on
   top of it, and so does the shade of the deck itself.
   World layer: Y = 0 is the soil where the trampoline stands.
   ============================================================ */

/** The picture: LONG units along (it repeats), from z = NEAR towards us to NEAR - DEEP behind. */
const LONG = 384, NEAR = 29, DEEP = 64, GRAIN = 48, LEFT = -48, WIDE = 288
/** Flat where the trampoline stands; falling away towards the eye, and over the horizon behind. The same as Moonshot's. */
export const profile = (z: number) => z > 7 ? -(z - 7) * Math.tan((20 * Math.PI) / 180) : z > -20 ? 0 : -((z + 20) ** 2) / 60
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const wave = (x: number, z: number, n: number, k: number, at: number) => Math.sin((x / LONG) * Math.PI * 2 * n + z * k + at)
/** Slow swells in front, at most 0.5 high; dead flat where the legs stand. */
const swell = (x: number, z: number) => smooth(9, 18, z) * 0.25 * (wave(x, z, 5, 0.11, 0) + 0.6 * wave(x, z, 13, -0.17, 1) + 0.4 * wave(x, z, 9, 0.3, 2))
const SWELL = /* glsl */`float wave(vec2 p, float n, float k, float at) { return sin(p.x / ${LONG}.0 * 6.2831853 * n + p.y * k + at); }
float swell(vec2 p) { return smoothstep(9.0, 18.0, p.y) * 0.25 * (wave(p, 5.0, 0.11, 0.0) + 0.6 * wave(p, 13.0, -0.17, 1.0) + 0.4 * wave(p, 9.0, 0.3, 2.0)); }`
/** How high the soil is at (x, z). */
export const land = (x: number, z: number) => profile(z) + swell(x, z)

/* ---------- the Bonfire's light ---------- */
/** Where the Bonfire stands (camp.ts builds it): on the slope in front of the deck, bottom left, between the rover's two tracks. `across`: its ring; `squat`: how much lower than the shared
    Bonfire's it is made, so that its flame ends under the front rail (row 132). */
export const FIRE = { x: 20, z: 20, across: 8, squat: 0.72 } as const
/** How steep the soil is there (radians): what stands on it leans this much towards the eye. */
export const SLOPE = (20 * Math.PI) / 180
/** The firelight's middle: a little above the embers. */
export const FIRE_AT = [FIRE.x, land(FIRE.x, FIRE.z) + 0.3 * FIRE.across * FIRE.squat, FIRE.z] as const
/** How its strength breathes (1 with reduced motion and on a still picture). The flame itself moves with the same seconds. */
export const breath = (seconds: number) => seconds ? 0.92 + 0.05 * Math.sin(seconds * 11) + 0.04 * Math.sin(seconds * 23) : 1
/** vec3 firelight(here, n): what the fire sheds on a spot of the world (here: world place, n: its normal), to be multiplied by the spot's own colour.
    Worked out in the shaders of the few things near it, so it is there on every tier and never waits for the one shared lamp. `fire`: its strength. */
export const FIRELIGHT = /* glsl */`uniform float fire;
vec3 firelight(vec3 here, vec3 n) {
  vec3 to = vec3(${FIRE_AT.map(v => v.toFixed(2)).join(', ')}) - here; float d2 = dot(to, to);
  return mix(${glsl(BRAND.fire)}, ${glsl(BRAND.ember)}, 0.3) * (fire * (0.25 + 0.75 * max(dot(n, to) * inversesqrt(d2), 0.0)) / (d2 + 5.0));
}`
/** `fire` at full strength, in the units of three's point lights (candela). */
export const FIRE_MOST = 225

/* One unit is about 7 cm here too. p.x: along, p.y: towards us (z). Prints run along the front of the deck; the rover came and went in front of them. */
const MARKS = /* glsl */`
float trail(float x) { return 10.2 + 1.3 * sin(x * 0.0327249 + 0.6) + 0.7 * sin(x * 0.0981748 + 1.0); }
float prints(vec2 p) {
  float h = 0.0, k = floor(p.x / 5.6);
  for (int i = -1; i <= 1; i++) {
    float n = k + float(i), x = (n + 0.5) * 5.6, side = mod(n, 2.0) * 2.0 - 1.0, slope = (trail(x + 1.0) - trail(x - 1.0)) * 0.5; vec2 r = rnd(ivec2(int(n), 9), 77) - 0.5;
    if (rnd(ivec2(int(n / 9.0), 3), 79).x > 0.72) continue;                // they stopped here and there
    vec2 f = normalize(vec2(1.0, slope + 0.25 * side * 0.4 + r.x * 0.3)), d = p - vec2(x + r.x, trail(x) + side * 1.5 + r.y); d = vec2(dot(d, f), dot(d, vec2(-f.y, f.x)));
    d.y *= 1.0 + 0.25 * smoothstep(0.6, -0.8, d.x) ; float q = length(vec2(max(abs(d.x) - 1.35, 0.0), d.y)) / 0.98;
    h += -0.42 * smoothstep(1.06, 0.88, q) * (0.80 + 0.20 * smoothstep(-0.3, 0.3, sin(d.x * 8.4))) + 0.15 * exp(-pow((q - 1.22) / 0.20, 2.0));
  }
  return h;
}
float road(float x) { return 19.5 + 1.6 * sin(x * 0.0163625 + 2.2) + 0.8 * sin(x * 0.0490874); }
vec2 wheels(vec2 p) {                                                      // x: height, y: how much the dust is turned over
  float slope = (road(p.x + 1.0) - road(p.x - 1.0)) * 0.5, off = (p.y - road(p.x)) / sqrt(1.0 + slope * slope), d = abs(abs(off) - 4.6), on = smoothstep(1.45, 1.15, d);
  float tread = smoothstep(-0.4, 0.4, sin(p.x * 4.1887902 + d * 1.6));
  return vec2(on * (-0.22 + 0.08 * tread) + 0.11 * exp(-pow((d - 1.7) / 0.32, 2.0)), on);
}`
const HEIGHT = /* glsl */`uniform vec4 stones[STONES]; ${MARKS} ${SWELL}
/** Holes on ground measured in cells of \`c\` units. */
float hits(vec2 m, float c, int seed, float chance) { return pits(m / c + 0.13 * float(seed), ivec2(int(${LONG}.0 / c), 512), seed, chance).x * c; }
void main() {
  vec2 p = vUv, m = p * vec2(${LONG}.0, ${DEEP}.0); float z = ${NEAR}.0 - m.y, open = smoothstep(9.0, 17.0, z), deck = smoothstep(${(NET_FRONT + 3).toFixed(1)}, ${(NET_FRONT + 0.5).toFixed(1)}, z), calm = mix(1.0, 0.5, deck);
  float wild = smoothstep(-0.25, 0.35, noise(p * vec2(9.0, 2.0) + 0.3, ivec2(9, 64), 22));
  float h = 1.5 * open * fbm(m / 48.0, ivec2(8, 64), 1, 3) + 0.55 * calm * fbm(m / 12.0, ivec2(32, 64), 5, 3);
  h += open * 0.40 * hits(m, 24.0, 16, 0.40);
  h += calm * (0.66 * mix(0.5, 1.0, wild) * hits(m, 12.0, 11, 0.46) + 0.80 * mix(0.4, 1.0, wild) * hits(m, 6.0, 12, 0.48));
  h += calm * 0.75 * mix(0.5, 1.0, wild) * hits(m, 3.0, 13, 0.5) + 0.70 * hits(m, 1.5, 17, 0.55);
  h += 0.10 * fbm(m / 2.0, ivec2(192, 512), 31, 2) + 0.05 * fbm(m / 0.75, ivec2(512, 512), 35, 2);
  h += swell(vec2(m.x, z));
  vec2 track = wheels(vec2(m.x, z)); float foot = prints(vec2(m.x, z)); h = mix(h, h * 0.75, track.y) + track.x + foot;
  for (int i = 0; i < STONES; i++) {
    vec2 d = vec2(mod(m.x - stones[i].x + ${LONG / 2}.0, ${LONG}.0) - ${LONG / 2}.0, z - stones[i].y); float r = stones[i].z, q = length(d) / r;
    if (q < 7.0) h += q < 0.78 ? r * 1.20 * sqrt(1.0 - q * q) : 0.05 * r * exp(-(q - 0.78) * 3.0);
  }
  gl_FragColor = pack(h);
}`
/** rg: slope across and towards us. b: the low sun on it, every shadow included (flat ground 0.4). a: how light the dust is. */
const SHADE = /* glsl */`uniform sampler2D map; uniform vec2 texel; ${MARKS}
void main() {
  vec2 size = vec2(${LONG}.0, ${DEEP}.0), p = vUv, m = p * size; float o = high(map, p);
  vec2 g = vec2(high(map, p + vec2(texel.x, 0.0)) - high(map, p - vec2(texel.x, 0.0)), high(map, p - vec2(0.0, texel.y)) - high(map, p + vec2(0.0, texel.y))) / (2.0 * texel * size);
  const vec3 sun = vec3(-0.737, 0.375, 0.563);
  float day = max(0.0, dot(normalize(vec3(-g.x, 1.0, -g.y)), sun)) / 0.375, shade = 1.0, round = 0.0;
  for (int i = 1; i <= 36; i++) { float t = 0.15 + 13.0 * pow(float(i) / 36.0, 1.9); shade = min(shade, 1.0 - smoothstep(-0.02, 0.03 + t * 0.05, high(map, p + vec2(-0.795, -0.607) * t / size) - o - t * 0.42)); }
  for (int i = 0; i < 20; i++) { float a = float(i) * 2.4, r = 0.3 + 3.2 * float(i) / 20.0; round += clamp((high(map, p + vec2(cos(a), sin(a)) * r / size) - o) / r, -0.5, 0.8) / 20.0; }
  float young = pits(m / 12.0 + 1.43, ivec2(32, 512), 11, 0.46).y * 0.22 + pits(m / 6.0 + 1.56, ivec2(64, 512), 12, 0.48).y * 0.20 + pits(m / 24.0 + 2.08, ivec2(16, 512), 16, 0.40).y * 0.16;
  float dust = 0.62 + 0.34 * fbm(m / 48.0, ivec2(8, 64), 41, 3) + 0.26 * fbm(m / 8.0, ivec2(48, 256), 45, 4) + young - 0.55 * max(round, -0.15);
  dust *= 1.0 - 0.22 * wheels(vec2(m.x, ${NEAR}.0 - m.y)).y;
  gl_FragColor = vec4(clamp(g * 0.25 + 0.5, 0.0, 1.0), clamp(day * shade * 0.4 * clamp(1.0 - 0.7 * round, 0.3, 1.1), 0.0, 1.0), clamp(dust * 0.6, 0.0, 1.0));
}`

/** How far behind something its shadow falls for each unit it stands above the soil, and how far to the right (TO_SUN in the contract). */
const BACK = 0.334 / 0.735

export const createTerrain: CreatePart = ({ scene, mats, tier, gl, maps }) => {
  const fine = tier.layered, small = tier.textures < 512, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  let seed = 41
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

  /* ---- stones: where they lie decides the shadows drawn into the soil. Pebbles under and behind the deck, larger ones in front; none where a leg stands. ---- */
  const COUNT = 72, stones = Array.from({ length: COUNT }, (_, i) => {
    const under = i % 3 === 1, big = i % 12 === 5, some = i % 4 === 2
    const z = under ? -15 + chance() * 18 : big ? 17 + chance() * 6 : 10 + chance() * 13
    const r = under ? 0.28 + chance() * 0.34 : big ? 1.5 + chance() * 0.9 : some ? 0.7 + chance() * 0.5 : 0.30 + 0.4 * chance() ** 2
    return new Vector4((i + chance() * 0.95) * (LONG / COUNT), z, r, chance())
  })
  const w = fine ? 2048 : small ? 1024 : 1536, h = Math.round(w / 6)
  const there = maps.has('terrain/shape', w, h)                             // made beforehand: no heights are worked out at all
  const heightMap = there ? null : bake(gl, w, h, 'height', HEIGHT.replaceAll('STONES', String(COUNT)), { stones: { value: stones } })
  const shape = keep(bake(gl, w, h, 'picture', SHADE, heightMap ? { map: { value: heightMap.texture }, texel: { value: new Vector2(1 / w, 1 / h) } } : {}, false, true, maps, 'terrain/shape'))
  heightMap?.dispose()

  /* ---- soil ---- */
  const fire = { value: FIRE_MOST }, uniforms = { fire, shape: { value: shape.texture }, spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 }, eye: { value: new Vector3() } }
  const soilOf = () => {
    const m: MeshStandardMaterial = keep(mats.surface({ color: '#2c2b3c', rough: 0.97, detail: 'soil', normal: 0.55, world: true }).clone())      // a copy: the shader below is this part's own
    m.envMapIntensity = 0.12; if (!tier.shadows) m.defines = { ...m.defines, NO_SUN_SHADOWS: '' }
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRel; varying vec2 vShape; ${SWELL}`).replace('#include <begin_vertex>', `#include <begin_vertex>
        vShape = vec2(position.x / ${LONG}.0, (${NEAR}.0 - position.z) / ${DEEP}.0); transformed.y += swell(position.xz);`).replace('#include <project_vertex>', `#include <project_vertex>
        vRel = mvPosition.xyz;`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vRel; varying vec2 vShape; uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; uniform vec3 eye; vec4 soil; float sunny; ${FIRELIGHT} ${GRID_GLSL}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
        soil = texture2D(shape, vShape); float dust = soil.a / 0.6; sunny = soil.b / 0.4;
        diffuseColor.rgb *= min(dust, 1.7) * vec3(0.965, 0.985, 1.05);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        vec3 here = vRel + eye;
        // the deck's own shade: woven, so a little sun comes through; its near edge is sharp, its far edge is never seen
        float deck = smoothstep(${(NET_FRONT - NET * BACK + 0.25).toFixed(2)}, ${(NET_FRONT - NET * BACK - 0.35).toFixed(2)}, here.z) * smoothstep(${(NET_BACK - NET * BACK - 0.6).toFixed(2)}, ${(NET_BACK - NET * BACK).toFixed(2)}, here.z);
        sunny *= 1.0 - 0.84 * deck;
        #ifdef NO_SUN_SHADOWS                                            // no shadow map here: each thing throws a round shadow of its own size
          for (int i = 0; i < 12; i++) {
            if (i >= spotCount) break;
            vec3 to = spots[i].xyz - vRel; float t = dot(to, vec3(-0.590, 0.735, 0.334)), miss = sqrt(max(0.0, dot(to, to) - t * t)), r1 = spots[i].w * 1.1;
            sunny *= 1.0 - 0.9 * step(0.0, t) * smoothstep(r1 + t * 0.06, r1 * 0.7 - t * 0.04, miss) * smoothstep(40.0, 10.0, t);
          }
        #endif
        reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny;
        vec3 warmth = firelight(here, normal) * material.diffuseContribution * 0.3183;                            // the Bonfire's light on the soil round it`)
        .replace('#include <opaque_fragment>', `
        float toUs = here.z;
        outgoingLight *= mix(1.22, 0.50, pow(smoothstep(5.0, 30.0, toUs), 0.8));          // bright by the deck, falling away into the dark towards us
        for (int i = 0; i < 12; i++) {                                   // soft dark where something is close above the ground
          if (i >= spotCount) break;
          vec3 to = spots[i].xyz - vRel; float d2 = max(dot(to, to), 0.01);
          float reach1 = spots[i].w * 1.85; outgoingLight *= 1.0 - 0.92 * clamp(to.y * 1.4 / sqrt(d2), 0.0, 1.0) * min(1.0, reach1 * reach1 / d2);
        }
        outgoingLight += vec3(0.0009, 0.0011, 0.0022) * (1.0 - min(1.0, sunny));     // shade is lit by the planet alone
        outgoingLight /= pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.022, 5.0), 0.2);      // the ground is the black canvas: far darker than what stands on it
        outgoingLight += warmth;
        // a phosphor grid, 16 across and 5 towards us, one line under each of the deck's legs
        outgoingLight += ${PHOSPHOR_LIGHT} * 0.17 * neonGrid(vec2((here.x - 6.5) / 16.0, toUs / 5.0)) * smoothstep(6.0, 10.0, toUs) * (0.55 + 0.6 * dust);
        #include <opaque_fragment>`)
    }
    return m
  }
  const columns = fine ? 56 : small ? 24 : 32, rows = fine ? [29, 26, 23, 20.5, 18, 16, 14, 12, 10, 8.5, 7, 3, -4, -11, -16, -20, -23, -26, -29, -32, -35] : [29, 24.5, 20, 16, 12.5, 9.5, 7, 0, -10, -16, -20, -24, -28, -32, -35]
  const ground = keep(new BufferGeometry()), put = (g: BufferGeometry, name: string, list: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
  {
    const at: number[] = [], up: number[] = [], uv: number[] = [], index: number[] = [], e = 0.5
    rows.forEach((z, j) => {
      const n = new Vector3(0, 2 * e, profile(z - e) - profile(z + e)).normalize()
      for (let i = 0; i <= columns; i++) {
        const x = LEFT + (i / columns) * WIDE
        at.push(x, profile(z), z); up.push(n.x, n.y, n.z); uv.push(x / GRAIN, (NEAR - z) / GRAIN)
        if (i < columns && j < rows.length - 1) { const a = j * (columns + 1) + i, b = a + columns + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
      }
    })
    put(ground, 'position', at, 3); put(ground, 'normal', up, 3); put(ground, 'uv', uv, 2); ground.setIndex(index)
  }
  const soil = new Mesh(ground, soilOf()); soil.receiveShadow = true; soil.renderOrder = -20; soil.frustumCulled = false; scene.add(soil)

  /* ---- stones: a lump knocked flat on several sides, its edges worn round, dust on its shoulders and round its foot ---- */
  const boulder = (detail: number, wear: number) => {
    const g = new IcosahedronGeometry(1, detail), at = g.attributes.position, n = at.count, v = new Vector3(), u = new Vector3(), faces = Array.from({ length: 15 }, () => ({ n: new Vector3(chance() - 0.5, chance() - 0.4, chance() - 0.5).normalize(), d: 0.55 + 0.30 * chance() }))
    const a = chance() * 9, b = chance() * 9, sums = new Map<string, Vector3>(), key = (i: number) => `${Math.round(at.getX(i) * 500)},${Math.round(at.getY(i) * 500)},${Math.round(at.getZ(i) * 500)}`
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(at, i)
      const lump = 1 + 0.10 * Math.sin(v.x * 3 + a) * Math.sin(v.y * 3.4 + b) + 0.05 * Math.sin(v.z * 8 + v.x * 7 + a) + 0.03 * Math.sin(v.y * 15 + b) * Math.sin(v.x * 13 + a); v.multiplyScalar(lump)
      for (const f of faces) { const over = v.dot(f.n) - f.d; if (over > 0) v.addScaledVector(f.n, -over * 0.98) }
      at.setXYZ(i, v.x, v.y * 0.86, v.z)
    }
    g.computeVertexNormals()                                             // no shared corners: one flat face each, then rounded a little towards their neighbours
    const up = g.attributes.normal
    for (let i = 0; i < n; i++) { const k = key(i), s = sums.get(k) ?? new Vector3(); s.add(u.fromBufferAttribute(up, i)); sums.set(k, s) }
    for (let i = 0; i < n; i++) { v.copy(sums.get(key(i))!).normalize(); u.fromBufferAttribute(up, i).lerp(v, wear).normalize(); up.setXYZ(i, u.x, u.y, u.z) }
    return keep(assemble([dress(g, 'rock', { color: '#666c76', size: 2.6, dust: 0.45, grime: 0.6, wear: 0.5, normal: 1.3 })], { low: 0.55, floor: -0.4 }))
  }
  const real = mats.real({ world: true, own: 'bounce stones', patch: shader => {      // like the soil: darker towards us, never brighter than what stands on it
    shader.uniforms.fire = fire
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\n${FIRELIGHT}`).replace('#include <opaque_fragment>', `
      outgoingLight *= mix(1.15, 0.72, smoothstep(5.0, 30.0, ${DIST.toFixed(2)} - vViewPosition.z));
      outgoingLight *= vec3(0.62, 0.62, 0.88) / pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.060, 5.0), 0.2);
      outgoingLight += firelight(vec3(${EYE.x}.0, ${EYE.y}.0, ${DIST.toFixed(2)}) - vViewPosition, normal) * material.diffuseContribution * 0.3183;
      #include <opaque_fragment>`)
  } })
  const kindOf = (r: number) => r > 1.4 ? 0 : r > 0.65 ? 1 : 2, lists: Matrix4[][] = [[], [], []]
  const pose = (x: number, y: number, z: number, r: number, k: number) => new Matrix4().compose(new Vector3(x, y + r * 0.34, z), new Quaternion().setFromEuler(new Euler(k * 0.6 - 0.3, k * 40, k * 0.5 - 0.25)), new Vector3(r * (1.0 + 0.35 * k), r * (0.85 + 0.25 * k), r))
  for (const s of stones) for (const x of [s.x, s.x - LONG]) if (x > LEFT + 4 && x < LEFT + WIDE - 4) lists[kindOf(s.z)].push(pose(x, land(x, s.y), s.y, s.z, s.w))
  const kinds = [[fine ? 4 : small ? 1 : 2, 0.35], [fine ? 2 : small ? 0 : 1, 0.30], [0, 0.25]].map(([detail, wear], i) => {      // big, middling and small
    const o = keep(new InstancedMesh(boulder(detail, wear), real, Math.max(1, lists[i].length))); o.receiveShadow = true; o.renderOrder = -20; o.frustumCulled = false
    lists[i].forEach((m, j) => o.setMatrixAt(j, m)); o.count = lists[i].length; o.visible = o.count > 0; scene.add(o); return o
  })

  return {
    update(f, w) {
      const eyeX = EYE.x - f.jx, eyeY = EYE.y + f.jy
      uniforms.eye.value.set(eyeX, eyeY, DIST)
      uniforms.spotCount.value = w.contacts.count
      fire.value = FIRE_MOST * breath(f.calm || f.still ? 0 : f.now / 1000)
      const c = w.contacts.data
      for (let i = 0; i < w.contacts.count; i++) uniforms.spots.value[i].set(c[i * 4] - eyeX, c[i * 4 + 1] - eyeY, c[i * 4 + 2] - DIST, c[i * 4 + 3])
    },
    showAll() { soil.visible = true; for (const o of kinds) o.visible = o.count > 0 },
    dispose() { for (const o of junk) o.dispose() },
  }
}
