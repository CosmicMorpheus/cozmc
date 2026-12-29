import {
  BufferAttribute, BufferGeometry, CustomBlending, CylinderGeometry, DynamicDrawUsage, Euler, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, ShaderMaterial, Vector2, Vector3, Vector4,
} from 'three'
import type { Tier } from '../../gfx/contract'
import { assemble, dress } from '../../gfx/materials'
import { BLOOD_LIGHT, GRID_GLSL, PHOSPHOR_LIGHT } from '../../gfx/night'
import type { Premade } from '../../gfx/premade'
import { bake, brushOf, HEIGHTS } from './backdrop'
import { type CreatePart, DIST, subject } from './contract'

/* ============================================================
   THE GROUND: moon soil, boulders, the bright landing line, the landing
   marker and the pits you can fall into. The soil's shape (worn craters
   of every size, boot prints, a rover's tracks, the drifts and shadows
   round boulders) and the low sunlight on it are one picture drawn while
   loading, LONG units long. The fine grain comes from the 'soil' detail
   in gfx/bakes.ts, repeated every GRAIN units. The game's own sun and
   shadows fall on top of it.
   ============================================================ */

const LONG = 384, NEAR = 61, DEEP = 96, GRAIN = 48, LINES = 8, HOLES = 6
/** A pit's opening: 14 either side where it crosses the play line. */
const HOLE = { x: 18.3, z: 14, at: 9 }
export const profile = (z: number) => z > 7 ? -(z - 7) * Math.tan((20 * Math.PI) / 180) : z > -20 ? 0 : -((z + 20) ** 2) / 60
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const wave = (x: number, z: number, n: number, k: number, at: number) => Math.sin((x / LONG) * Math.PI * 2 * n + z * k + at)
/** Slow swells, at most 0.6 high; dead flat where things stand. */
const swell = (x: number, z: number) => smooth(9, 20, Math.abs(z)) * 0.3 * (wave(x, z, 5, 0.11, 0) + 0.6 * wave(x, z, 13, -0.17, 1) + 0.4 * wave(x, z, 9, 0.3, 2))
const SWELL = /* glsl */`float wave(vec2 p, float n, float k, float at) { return sin(p.x / ${LONG}.0 * 6.2831853 * n + p.y * k + at); }
float swell(vec2 p) { return smoothstep(9.0, 20.0, abs(p.y)) * 0.3 * (wave(p, 5.0, 0.11, 0.0) + 0.6 * wave(p, 13.0, -0.17, 1.0) + 0.4 * wave(p, 9.0, 0.3, 2.0)); }`
const land = (x: number, z: number) => profile(z) + swell(x, z)

/* ---- a deadly pit: a raised, broken rim, a ledge of rubble just under the play line, then a sheer drop into the dark ---- */
const PIT = 19
const uneven = (a: number) => 0.42 * Math.sin(a * 5 + 1) + 0.30 * Math.sin(a * 11 + 2 + Math.sin(a * 3)) + 0.32 * Math.sin(a * 17 + 4 + 2 * Math.sin(a * 2))
const pit = (r: number, a: number) => {
  const z = HOLE.at + Math.sin(a) * r * HOLE.z, u = uneven(a), rim = (0.9 + 1.1 * smooth(-1, 6, z) * (1 - 0.75 * smooth(12, 21, z))) * (1 + 0.7 * u)
  if (r >= 1) return rim * (1 - smooth(1, 1.42, r)) ** 1.6 - 0.3 * smooth(1.2, 1.45, r)
  const ledge = (1.5 + 0.5 * u) * smooth(1, 0.86, r), drop = smooth(-0.6 + 0.8 * u, 3.4 + 0.8 * u, z) * smooth(0.995, 0.66, r)
  return rim * smooth(0.93, 1, r) - ledge - PIT * drop
}

/* One unit is about 7 cm, so a boot print is 4 long and the rover's wheels are 24 apart. p.x: along, p.y: towards us (z). */
const MARKS = /* glsl */`
float trail(float x) { return 35.0 + 6.0 * sin(x * 0.0327249 + 0.6) + 2.0 * sin(x * 0.0981748 + 1.0); }
float prints(vec2 p) {
  if (p.x < 150.0 || p.x > 340.0) return 0.0;
  float h = 0.0, k = floor(p.x / 5.6);
  for (int i = -1; i <= 1; i++) {
    float n = k + float(i), x = (n + 0.5) * 5.6, side = mod(n, 2.0) * 2.0 - 1.0, slope = (trail(x + 1.0) - trail(x - 1.0)) * 0.5; vec2 r = rnd(ivec2(int(n), 9), 77) - 0.5;
    vec2 f = normalize(vec2(1.0, slope + 0.25 * side * 0.4 + r.x * 0.3)), d = p - vec2(x + r.x, trail(x) + side * 1.9 + r.y); d = vec2(dot(d, f), dot(d, vec2(-f.y, f.x)));
    d.y *= 1.0 + 0.25 * smoothstep(0.6, -0.8, d.x) ; float q = length(vec2(max(abs(d.x) - 1.35, 0.0), d.y)) / 0.98;
    h += -0.42 * smoothstep(1.06, 0.88, q) * (0.80 + 0.20 * smoothstep(-0.3, 0.3, sin(d.x * 8.4))) + 0.15 * exp(-pow((q - 1.22) / 0.20, 2.0));
  }
  return h;
}
float road(float x) { return 27.0 + 20.0 * sin(x * 0.0163625 + 2.2) + 3.0 * sin(x * 0.0490874); }
vec2 wheels(vec2 p) {                                                      // x: height, y: how much the dust is turned over
  float slope = (road(p.x + 1.0) - road(p.x - 1.0)) * 0.5, off = (p.y - road(p.x)) / sqrt(1.0 + slope * slope), d = abs(abs(off) - 12.0), on = smoothstep(1.75, 1.45, d);
  float tread = smoothstep(-0.4, 0.4, sin(p.x * 4.1887902 + d * 1.6));
  return vec2(on * (-0.24 + 0.08 * tread) + 0.12 * exp(-pow((d - 2.0) / 0.35, 2.0)), on);
}`
const HEIGHT = /* glsl */`uniform vec4 stones[STONES]; ${MARKS} ${SWELL}
/** Holes on ground measured in cells of \`c\` units. */
float hits(vec2 m, float c, int seed, float chance) { return pits(m / c + 0.13 * float(seed), ivec2(int(${LONG}.0 / c), 512), seed, chance).x * c; }
void main() {
  vec2 p = vUv, m = p * vec2(${LONG}.0, ${DEEP}.0); float z = ${NEAR}.0 - m.y, open = smoothstep(9.0, 20.0, z), calm = mix(0.45, 1.0, smoothstep(4.0, 11.0, abs(z)));
  float wild = smoothstep(-0.25, 0.35, noise(p * vec2(9.0, 2.0) + 0.3, ivec2(9, 64), 22));
  float h = 2.6 * open * fbm(m / 48.0, ivec2(8, 64), 1, 3) + 0.55 * calm * fbm(m / 12.0, ivec2(32, 64), 5, 3);
  h += open * 0.30 * hits(m, 48.0, 14, 0.42) + open * 0.44 * hits(m, 24.0, 16, 0.40);
  h += calm * (0.62 * mix(0.5, 1.0, wild) * hits(m, 12.0, 11, 0.42) + 0.75 * mix(0.4, 1.0, wild) * hits(m, 6.0, 12, 0.46));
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
  float young = pits(m / 12.0 + 1.43, ivec2(32, 512), 11, 0.42).y * 0.22 + pits(m / 6.0 + 1.56, ivec2(64, 512), 12, 0.46).y * 0.20 + pits(m / 24.0 + 2.08, ivec2(16, 512), 16, 0.40).y * 0.16;
  float dust = 0.62 + 0.34 * fbm(m / 48.0, ivec2(8, 64), 41, 3) + 0.26 * fbm(m / 8.0, ivec2(48, 256), 45, 4) + young - 0.55 * max(round, -0.15);
  dust *= 1.0 - 0.22 * wheels(vec2(m.x, ${NEAR}.0 - m.y)).y;
  gl_FragColor = vec4(clamp(g * 0.25 + 0.5, 0.0, 1.0), clamp(day * shade * 0.4 * clamp(1.0 - 0.7 * round, 0.3, 1.1), 0.0, 1.0), clamp(dust * 0.6, 0.0, 1.0));
}`

const COUNT = 104                                                         // boulders
/** The two shaders the soil's map is drawn with, for handing to the graphics card before createTerrain() needs them. Keep them until it has run. */
const shapeSize = (tier: Tier) => { const w = tier.textures < 512 ? 1280 : 1600; return [w, w / 4] as const }
/** None where the soil's picture is waiting (premade.ts). */
export const terrainShaders = (maps: Premade, tier: Tier) => (maps.has('terrain/shape', ...shapeSize(tier)) ? [] : [HEIGHT.replaceAll('STONES', String(COUNT)), SHADE].map(brushOf))

export const createTerrain: CreatePart = ({ scene, mats, tier, gl, maps }) => {
  const fine = tier.layered, small = tier.textures < 512, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  let seed = 41
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }

  /* ---- boulders: where they lie decides the shadows drawn into the soil. Many pebbles, few big ones, as things break. ---- */
  const stones = Array.from({ length: COUNT }, (_, i) => {
    const back = i % 9 === 4, big = i % 13 === 2, some = i % 4 === 1, z = back ? -11 - chance() * 7 : big ? 27 + chance() * 20 : 12 + chance() * 38
    const r = back ? 0.45 + chance() * 0.45 : big ? 2.0 + chance() * 1.5 : some ? 0.9 + chance() * 0.7 : 0.32 + 0.4 * chance() ** 2
    return new Vector4((i + chance() * 0.95) * (LONG / COUNT), z, r, chance())
  })
  const [w, h] = shapeSize(tier), there = maps.has('terrain/shape', w, h)   // made beforehand: no heights are worked out at all
  const heightMap = there ? null : bake(gl, w, h, 'height', HEIGHT.replaceAll('STONES', String(COUNT)), { stones: { value: stones } })
  const shape = keep(bake(gl, w, h, 'picture', SHADE, heightMap ? { map: { value: heightMap.texture }, texel: { value: new Vector2(1 / w, 1 / h) } } : {}, false, true, maps, 'terrain/shape'))
  heightMap?.dispose()

  /* ---- soil ---- */
  const uniforms = { shape: { value: shape.texture }, from: { value: 0 }, spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 }, holes: { value: Array.from({ length: HOLES }, () => new Vector3(1e6, 0, 0)) }, holeCount: { value: 0 } }
  const soilOf = (hole: boolean) => {
    const m: MeshStandardMaterial = keep(mats.surface({ color: '#2c2b3c', rough: 0.97, detail: 'soil', normal: 0.55, world: true }).clone())      // a copy: the shader below is this part's own
    m.envMapIntensity = 0.12; if (hole) m.defines = { ...m.defines, IN_HOLE: '' }; if (!tier.shadows) m.defines = { ...m.defines, NO_SUN_SHADOWS: '' }
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        varying vec3 vRel; varying vec2 vShape;
        #ifdef IN_HOLE
          attribute float shift; varying vec3 vPit;
        #else
          uniform float from; ${SWELL}
        #endif`).replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifndef IN_HOLE
          vShape = vec2(from + position.x / ${LONG}.0, (${NEAR}.0 - position.z) / ${DEEP}.0); transformed.y += swell(vec2(vShape.x * ${LONG}.0, position.z));
        #else
          vShape = vec2(shift + position.x / ${LONG}.0, (${NEAR}.0 - position.z) / ${DEEP}.0); vPit = position;
        #endif`).replace('#include <project_vertex>', `#include <project_vertex>
        vRel = mvPosition.xyz;                                           // measured from the eye, so it stays exact 70,000 units along`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
        ${GRID_GLSL}
        varying vec3 vRel; varying vec2 vShape; uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; uniform vec3 holes[${HOLES}]; uniform int holeCount; vec4 soil; float sunny;
        #ifdef IN_HOLE
          varying vec3 vPit;
        #endif`)
        .replace('#include <map_fragment>', `float thrown = 0.0;
        #ifndef IN_HOLE
          bool gone = false;                                             // cut away below, once every picture has been read: phones guess wrong at the edge otherwise
          for (int i = 0; i < ${HOLES}; i++) {
            if (i >= holeCount) break;
            vec2 d = (vRel.xz - holes[i].xz) / vec2(${HOLE.x}, ${HOLE.z}.0); float r = length(d); if (r < 1.0) gone = true;
            if (r < 3.0) { float a = atan(d.y, d.x); thrown += smoothstep(3.0, 1.05, r) * smoothstep(0.1, 0.9, 0.5 + 0.3 * sin(a * 9.0 + 2.0 * sin(a * 4.0)) + 0.3 * sin(a * 23.0) + 0.6 * (1.6 - r)); }
          }
        #endif
        #include <map_fragment>
        soil = texture2D(shape, vShape); float dust = soil.a / 0.6; sunny = soil.b / 0.4; vec2 slope = (soil.rg - 0.5) * 4.0;
        #ifdef IN_HOLE
          vec2 at = vec2(vPit.x / ${HOLE.x}, (vPit.z - ${HOLE.at}.0) / ${HOLE.z}.0); float r = length(at), inside = 1.0 - smoothstep(0.93, 1.0, r), under = max(0.0, 1.2 - vPit.y);
          // the walls: broken rock in layers, read from the soil's own shape stood upright
          vec4 wall = texture2D(shape, vec2(vShape.x * 1.5 + 0.31, vPit.y * 1.5 / ${DEEP}.0 + 0.45)), layer = texture2D(shape, vec2(vShape.x * 0.25, vPit.y * 5.0 / ${DEEP}.0 + 0.2));
          dust = mix(dust * 1.25, 0.45 + 0.9 * wall.a + 0.9 * (layer.a - 0.35), inside);
          vec2 s = vec2(-0.795, 0.607) / vec2(${HOLE.x}, ${HOLE.z}.0); float b = dot(at, s), a2 = dot(s, s), far = (-b + sqrt(max(0.0, b * b - a2 * (r * r - 1.0)))) / a2;       // how far to the rim, towards the sun
          float reach = under - 0.9 - far * 0.12 + (wall.a - 0.36) * 5.0;
          sunny = mix(sunny, (1.0 - smoothstep(-0.7, 0.9, reach)) * (0.35 + 1.9 * wall.b) * (0.75 + 0.7 * smoothstep(0.30, 0.50, layer.a)), inside);
          thrown = 0.8 + 0.9 * smoothstep(1.32, 1.04, r) * (1.0 - inside);      // the lip: fresh pale rock
        #endif
        diffuseColor.rgb *= min(dust * (1.0 + 0.40 * thrown), 1.7) * vec3(0.965, 0.985, 1.05);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifdef NO_SUN_SHADOWS                                            // no shadow map here: each thing throws a round shadow of its own size
          for (int i = 0; i < 12; i++) {
            if (i >= spotCount) break;
            vec3 to = spots[i].xyz - vRel; float t = dot(to, vec3(-0.590, 0.735, 0.334)), miss = sqrt(max(0.0, dot(to, to) - t * t)), r1 = spots[i].w * 1.1;
            sunny *= 1.0 - 0.9 * step(0.0, t) * smoothstep(r1 + t * 0.06, r1 * 0.7 - t * 0.04, miss) * smoothstep(40.0, 10.0, t);
          }
        #endif
        reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny;`)
        .replace('#include <opaque_fragment>', `
        #ifndef IN_HOLE
          if (gone) discard;
        #endif
        float toUs = ${NEAR}.0 - vShape.y * ${DEEP}.0;
        outgoingLight *= mix(1.25, 0.42, pow(smoothstep(0.0, 52.0, toUs), 0.8));          // bright by the play line, falling away into the dark towards us
        for (int i = 0; i < 12; i++) {                                   // soft dark where something is close above the ground
          if (i >= spotCount) break;
          vec3 to = spots[i].xyz - vRel; float d2 = max(dot(to, to), 0.01);
          float reach1 = spots[i].w * 1.85; outgoingLight *= 1.0 - 0.92 * clamp(to.y * 1.4 / sqrt(d2), 0.0, 1.0) * min(1.0, reach1 * reach1 / d2);
        }
        #ifdef IN_HOLE
          outgoingLight *= mix(1.0, exp(-max(0.0, under - 2.5) * 0.30), inside); outgoingLight += vec3(0.0100, 0.0094, 0.0086) * dust * inside * exp(-under * 0.10) * smoothstep(1.0, 3.0, under);      // a little light comes back up off the floor
        #endif
        outgoingLight += vec3(0.0009, 0.0011, 0.0022) * (1.0 - min(1.0, sunny));     // shade is lit by the Earth alone
        outgoingLight /= pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.022, 5.0), 0.2);      // the ground is the black canvas: far darker than what stands on it
        #ifndef IN_HOLE
          // a phosphor grid, 16 across and 8 towards us: it starts clear of the landing line, which stays the brightest thing on the ground, and fades towards us
          outgoingLight += ${PHOSPHOR_LIGHT} * 0.15 * neonGrid(vec2(vShape.x * ${LONG}.0 / 16.0, toUs / 8.0)) * smoothstep(9.0, 16.0, toUs) * mix(1.0, 0.45, smoothstep(16.0, 60.0, toUs)) * (0.55 + 0.6 * dust);
        #else
          // a pit ends the run: its lip is a blood-red tube, as red as the lamps on the stakes behind it
          { float lip = (r - 1.015) / 0.030; outgoingLight += ${BLOOD_LIGHT} * (1.4 * exp(-lip * lip) + 0.10 * exp(-abs(r - 1.0) * 9.0)); }
        #endif
        #include <opaque_fragment>`)
    }
    return m
  }
  const WINDOW = 288, columns = fine ? 48 : 26, rows = fine ? [61, 54, 47, 41, 35, 30, 25, 21, 17, 13, 10, 7, 0, -9, -14, -18, -22, -26, -30, -35] : [61, 49, 38, 29, 21, 14, 10, 7, 0, -9, -15, -20, -25, -30, -35]
  const ground = keep(new BufferGeometry()), put = (g: BufferGeometry, name: string, list: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
  {
    const at: number[] = [], up: number[] = [], uv: number[] = [], index: number[] = [], e = 0.5
    rows.forEach((z, j) => {
      const n = new Vector3(0, 2 * e, profile(z - e) - profile(z + e)).normalize()
      for (let i = 0; i <= columns; i++) {
        const x = (i / columns) * WINDOW
        at.push(x, profile(z), z); up.push(n.x, n.y, n.z); uv.push(x / GRAIN, (NEAR - z) / GRAIN)
        if (i < columns && j < rows.length - 1) { const a = j * (columns + 1) + i, b = a + columns + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
      }
    })
    put(ground, 'position', at, 3); put(ground, 'normal', up, 3); put(ground, 'uv', uv, 2); ground.setIndex(index)
  }
  /** Follows the camera a whole GRAIN at a time, so nothing on it ever slides. */
  const soil = new Mesh(ground, soilOf(false)); soil.receiveShadow = true; soil.renderOrder = -20; soil.frustumCulled = false; scene.add(soil)

  /* ---- pits ---- */
  const ringRadii = fine ? [0, 0.4, 0.58, 0.68, 0.76, 0.83, 0.89, 0.94, 0.98, 1, 1.03, 1.08, 1.16, 1.28, 1.45] : [0, 0.45, 0.64, 0.76, 0.86, 0.94, 0.985, 1.02, 1.12, 1.45], spokes = fine ? 72 : small ? 32 : 40
  const dish = keep(new BufferGeometry()), shift = new InstancedBufferAttribute(new Float32Array(HOLES), 1).setUsage(DynamicDrawUsage)
  {
    const at: number[] = [], up: number[] = [], uv: number[] = [], index: number[] = [], e = 0.15
    const top = (x: number, z: number) => profile(z) + pit(Math.hypot(x / HOLE.x, (z - HOLE.at) / HOLE.z), Math.atan2((z - HOLE.at) / HOLE.z, x / HOLE.x))
    ringRadii.forEach((r, j) => {
      for (let i = 0; i <= spokes; i++) {
        const a = (i / spokes) * Math.PI * 2, x = Math.cos(a) * r * HOLE.x, z = HOLE.at + Math.sin(a) * r * HOLE.z, n = new Vector3(top(x - e, z) - top(x + e, z), 2 * e, top(x, z - e) - top(x, z + e)).normalize()
        at.push(x, top(x, z), z); up.push(n.x, n.y, n.z); uv.push(x / GRAIN, (NEAR - z) / GRAIN)
        if (i < spokes && j < ringRadii.length - 1) { const p = j * (spokes + 1) + i, q = p + spokes + 1; if (j) index.push(p, p + 1, q); index.push(p + 1, q + 1, q) }
      }
    })
    put(dish, 'position', at, 3); put(dish, 'normal', up, 3); put(dish, 'uv', uv, 2); dish.setIndex(index); dish.setAttribute('shift', shift)
  }
  const pits = keep(new InstancedMesh(dish, soilOf(true), HOLES)); pits.receiveShadow = true; pits.renderOrder = -20; pits.frustumCulled = false; scene.add(pits)

  /* ---- boulders: a lump knocked flat on several sides, its edges worn round, dust on its shoulders and round its foot ---- */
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
  const real = mats.real({ world: true, own: 'boulders', patch: shader => {      // like the soil: darker towards us, never brighter than what stands on it. Lamps stay as they are.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      outgoingLight *= mix(1.15, 0.80, smoothstep(5.0, 50.0, ${DIST.toFixed(2)} - vViewPosition.z));
      if (vShine.a == 0.0) outgoingLight *= vec3(0.62, 0.62, 0.88) / pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.060, 5.0), 0.2);
      #include <opaque_fragment>`)
  } })
  const kinds = [[fine ? 3 : small ? 1 : 2, 0.35, 12], [small ? 0 : 1, 0.30, 44], [fine ? 1 : 0, 0.25, 90]].map(([detail, wear, most]) => {      // big, middling and small
    const o = keep(new InstancedMesh(boulder(detail, wear), real, most)); o.receiveShadow = true; o.renderOrder = -20; o.frustumCulled = false; o.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(o); return o
  })
  /** A short survey stake with a red lamp, one behind each end of a pit's opening. Red means danger everywhere in this game. */
  const stake = keep(new InstancedMesh(keep(assemble([
    dress(new CylinderGeometry(0.10, 0.10, 4.2, 6).translate(0, 2.1, 0), 'steel'), dress(new CylinderGeometry(0.30, 0.36, 0.5, 8).translate(0, 3.4, 0), 'gunmetal'),
    dress(new CylinderGeometry(0.26, 0.30, 0.8, 8).translate(0, 4.05, 0), 'lamp', { color: '#ff2a14', glow: 3 }),
  ], { low: 1 })), real, HOLES * 2)); stake.renderOrder = -20; stake.frustumCulled = false; stake.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(stake)
  const kindOf = (r: number) => kinds[r > 1.9 ? 0 : r > 0.85 ? 1 : 2]
  const pose = (x: number, y: number, z: number, r: number, k: number) => new Matrix4().compose(new Vector3(x, y + r * 0.34, z), new Quaternion().setFromEuler(new Euler(k * 0.6 - 0.3, k * 40, k * 0.5 - 0.25)), new Vector3(r * (1.0 + 0.35 * k), r * (0.85 + 0.25 * k), r))
  const poses = stones.map(s => pose(0, land(s.x, s.y), s.y, s.z, s.w))
  /** What a pit threw out, lying round its rim. */
  const blocks = Array.from({ length: 13 }, (_, i) => {
    const a = i * 2.4 + 0.5, r = 1.06 + chance() * 0.35, x = Math.cos(a) * r * HOLE.x, z = HOLE.at + Math.sin(a) * r * HOLE.z, size = z < 6 ? 0.4 + 0.25 * chance() : 0.5 + 0.9 * chance() ** 1.5
    return { x, size, at: pose(x, profile(z) + pit(r, a), z, size, chance()) }
  }).filter(b => Math.abs(b.at.elements[14]) > 3)                        // none on the play line itself

  /* ---- landing line and marker ---- */
  const strip = keep(new PlaneGeometry(1, 1)), m = new Matrix4()
  const flat = { depthTest: false, depthWrite: false }
  const line = keep(subject(new InstancedMesh(strip, keep(new ShaderMaterial({
    ...flat, uniforms: { shape: uniforms.shape, spots: uniforms.spots, spotCount: uniforms.spotCount },
    vertexShader: `varying float v, along; varying vec2 rel, ends; void main() { v = uv.y; float len = length(instanceMatrix[0].xyz); ends = vec2(uv.x, 1.0 - uv.x) * len; along = (instanceMatrix * vec4(position, 1.0)).x / ${LONG}.0; vec4 p = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); rel = p.xy; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; varying float v, along; varying vec2 rel, ends; void main() {
      float open = 1.0; for (int i = 0; i < 12; i++) { if (i >= spotCount) break; float up = spots[i].y - rel.y, r = spots[i].w * 1.25; open *= 1.0 - 0.62 * smoothstep(1.0, 0.25, abs(spots[i].x - rel.x) / r) * smoothstep(13.0, 5.0, up) * smoothstep(-12.0, -2.0, spots[i].z + ${DIST.toFixed(2)}); }      // things stand on it, so it is dark under them
      vec4 dust = texture2D(shape, vec2(along, (${NEAR - 2}.0 + v * 2.0) / ${DEEP}.0)), grit = texture2D(shape, vec2(along * 3.0, 0.2 + v * 0.02)); float edge = smoothstep(0.10, 0.50, v + (grit.a - 0.38) * 1.1);
      float end = min(ends.x, ends.y); if (end + (grit.a - 0.4) * 3.0 < 0.25 || v < 0.75 * (1.0 - end / 2.4) + (grit.a - 0.4) * 1.6 * step(end, 3.0)) discard;      // it breaks away to a point over the last two units
      gl_FragColor = vec4(mix(vec3(0.080), vec3(0.315, 0.308, 0.300), edge) * (0.62 + 0.55 * dust.a + 0.45 * grit.b) * mix(0.85, 1.0, min(1.0, dust.b * 2.5)) * open, 1.0); }`,      // about #85858f, crumbling along its lower edge
  })), LINES), false))
  const under = keep(new ShaderMaterial({
    ...flat, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    uniforms: { half_: { value: 6 }, high: { value: 0 } },
    // the shade under them, joined to the landing line and soft below it, and on the line itself a green light that fades as they touch down
    vertexShader: 'uniform float half_; varying vec2 at; void main() { at = vec2(position.x * 2.0 * (half_ + 3.0), (position.y - 0.5) * 6.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(at, 0.0, 1.0); }',
    fragmentShader: `uniform float half_, high; varying vec2 at; void main() {
      float x = abs(at.x), below = smoothstep(-0.7, -1.3, at.y), r = length(vec2(at.x / (half_ + 2.2), (at.y + 1.0) / 4.4)), e = fwidth(at.y);
      float shade = 0.84 * below * smoothstep(1.0, 0.25, r), on = (1.0 - below) * smoothstep(half_ + 0.5, half_ - 0.4, x) * high * smoothstep(-1.0 - e * 0.5, -1.0 + e * 0.5, at.y);
      gl_FragColor = vec4(vec3(0.002, 0.002, 0.004) * shade + vec3(0.30, 0.95, 0.20) * on, max(shade, on * 0.8)); }`,
  })), marker = subject(new Mesh(strip, under), false)
  line.renderOrder = -10; marker.renderOrder = -9; line.frustumCulled = false
  scene.add(line, marker)
  for (const o of [line, pits]) o.instanceMatrix.setUsage(DynamicDrawUsage)

  let from = 0, n = 0, heroX = 0
  const inHole = (o: { x: number }) => Math.abs(o.x - heroX) < 14           // no safe landing to point at there
  const bar = (a: number, b: number) => { if (b > a && n < LINES) line.setMatrixAt(n++, m.makeScale(b - a, 1, 1).setPosition((a + b) / 2, -0.5, 0)) }
  const lay = (o: InstancedMesh, at: Matrix4, x: number) => { if (o.count < o.instanceMatrix.count) { m.copy(at); m.elements[12] = x; o.setMatrixAt(o.count++, m) } }
  return {
    update(f, w) {
      const eyeX = f.camX + 96 - f.jx, eyeY = 52 - f.camY + f.jy, near = f.camY > -60      // from higher up no ground is in the picture
      const x0 = Math.floor((f.camX - 20) / GRAIN) * GRAIN
      soil.position.x = x0; uniforms.from.value = (((x0 % LONG) + LONG) % LONG) / LONG; soil.visible = near
      uniforms.spotCount.value = w.contacts.count
      const c = w.contacts.data
      for (let i = 0; i < w.contacts.count; i++) uniforms.spots.value[i].set(c[i * 4] - eyeX, c[i * 4 + 1] - eyeY, c[i * 4 + 2] - DIST, c[i * 4 + 3])

      from = f.camX - 20; n = 0
      for (const o of kinds) o.count = 0
      stake.count = 0
      let k = 0
      for (const { x } of w.craters) {
        bar(from, x - 14); from = Math.max(from, x + 14)
        if (k < HOLES) { pits.setMatrixAt(k, m.makeTranslation(x, 0, 0)); shift.setX(k, (((x % LONG) + LONG) % LONG) / LONG); uniforms.holes.value[k++].set(x - eyeX, 0, HOLE.at - DIST) }
        lay(stake, m.makeTranslation(0, 0.6, -4), x - 15.6); lay(stake, m.makeTranslation(0, 0.6, -4), x + 15.6)
        if (near) for (let i = 0; i < blocks.length; i++) lay(kindOf(blocks[i].size), blocks[i].at, x + blocks[i].x)
      }
      bar(from, f.camX + 212)
      line.count = n; pits.count = k; line.instanceMatrix.needsUpdate = pits.instanceMatrix.needsUpdate = shift.needsUpdate = true
      uniforms.holeCount.value = k; line.visible = near && n > 0; pits.visible = near && k > 0

      const left = f.camX - 6, base = Math.floor(left / LONG), begin = Math.max(0, Math.floor(((left - base * LONG) / LONG) * COUNT) - 1)
      for (let i = begin; near && i < begin + COUNT; i++) {
        const s = stones[i % COUNT], x = s.x + (base + (i >= COUNT ? 1 : 0)) * LONG
        if (x < left - 4) continue
        if (x > f.camX + 198) break
        let clear = true
        for (const o of w.craters) if (Math.hypot((x - o.x) / HOLE.x, (s.y - HOLE.at) / HOLE.z) < 1.45) { clear = false; break }
        if (clear) lay(kindOf(s.z), poses[i % COUNT], x)
      }
      stake.visible = near && stake.count > 0; stake.instanceMatrix.needsUpdate = true
      for (const o of kinds) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true }

      const hero = f.hero
      marker.visible = near && !!hero && hero.y < 124
      if (hero) { const up = 118 - hero.y; heroX = hero.x; marker.position.set(hero.x, 0, 0); under.uniforms.half_.value = Math.max(1, Math.round(6 - (124 - hero.y) / 22)) + 0.5; under.uniforms.high.value = smooth(1, 14, up) * (w.craters.some(inHole) ? 0 : 0.85) }
    },
    showAll() {
      for (const o of [soil, line, pits, marker, stake, ...kinds]) o.visible = true
      line.count = pits.count = 1; uniforms.holeCount.value = 1; marker.position.set(96, 0, 0)
      line.setMatrixAt(0, m.makeScale(100, 1, 1).setPosition(96, -0.5, 0)); pits.setMatrixAt(0, m.makeTranslation(150, 0, 0)); [...kinds, stake].forEach((o, i) => { o.count = 1; o.setMatrixAt(0, m.makeTranslation(60 + i * 5, 1, 20)) })
    },
    dispose() { for (const o of junk) o.dispose() },
  }
}
