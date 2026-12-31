import { BufferAttribute, BufferGeometry, Euler, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, type MeshStandardMaterial, Quaternion, Vector2, Vector3, Vector4 } from 'three'
import type { Tier } from '../../gfx/contract'
import { assemble, dress } from '../../gfx/materials'
import { GRID_GLSL, PHOSPHOR_LIGHT } from '../../gfx/night'
import { bake } from '../moonshot3d/backdrop'
import { type CreatePart, DIST } from './contract'

/* ============================================================
   THE GROUND: a flat lunar plain from just in front of the rig to the
   horizon, seen from 70 units up, so it lies in the picture from row 142
   to row 72. Its shape (worn craters of every size, the ruts of the sled
   that hauled the blocks, boot prints round the rig, the drifts and
   shadows round stones) and the low sun on it are one picture drawn on
   the graphics card while loading, TILE units square; far away the same
   picture is read five times larger, so the plain has big craters too.
   The fine grain is the shared 'soil' detail. The game's own sun and
   shadows fall on top. World layer; updated last: it reads the contacts.
   ============================================================ */

const TILE = 512, Z0 = 40, GRAIN = 48, WIDE = 5
const SUN = 'vec3(-0.737, 0.375, 0.563)'                                    // lower than the real one, as in Moonshot: long shadows in the dust

/* One unit is about 7 cm. p.x: across, p.y: depth z (towards us is up). */
const MARKS = /* glsl */`
float road(float z) { return 46.0 + 0.40 * z + 9.0 * sin(z * 0.0123) + 3.0 * sin(z * 0.045 + 1.0); }
vec2 ruts(vec2 p) {                                                         // x: height, y: how much the dust is turned over
  float slope = (road(p.y + 1.0) - road(p.y - 1.0)) * 0.5, off = (p.x - road(p.y)) / sqrt(1.0 + slope * slope), d = abs(abs(off) - 6.5), on = smoothstep(1.55, 1.25, d);
  on *= smoothstep(-28.0, -44.0, p.y) * smoothstep(-470.0, -440.0, p.y);
  float tread = smoothstep(-0.4, 0.4, sin(p.y * 3.6 + d * 1.6));
  return vec2(on * (-0.26 + 0.07 * tread) + 0.11 * on * exp(-pow((d - 1.8) / 0.35, 2.0)), on);
}
float walk(vec2 p, vec2 a, vec2 b, int seed) {                              // boot prints from a to b, left and right in turn
  vec2 f = normalize(b - a), d = p - a; float along = dot(d, f), len = length(b - a), h = 0.0, k = floor(along / 5.4);
  if (along < -4.0 || along > len + 4.0 || abs(dot(d, vec2(-f.y, f.x))) > 6.0) return 0.0;
  for (int i = -1; i <= 1; i++) {
    float n = k + float(i); if (n < 0.0 || n * 5.4 > len) continue;
    float side = mod(n, 2.0) * 2.0 - 1.0; vec2 r = rnd(ivec2(int(n), seed), 77) - 0.5, q = d - f * ((n + 0.5) * 5.4 + r.x) - vec2(-f.y, f.x) * (side * 1.8 + r.y * 0.8);
    q = vec2(dot(q, f), dot(q, vec2(-f.y, f.x))); q.y *= 1.0 + 0.25 * smoothstep(0.6, -0.8, q.x);
    float e = length(vec2(max(abs(q.x) - 1.35, 0.0), q.y)) / 0.98;
    h += -0.40 * smoothstep(1.06, 0.86, e) * (0.80 + 0.20 * smoothstep(-0.3, 0.3, sin(q.x * 8.4))) + 0.14 * exp(-pow((e - 1.22) / 0.20, 2.0));
  }
  return h;
}
float prints(vec2 p) {
  return walk(p, vec2(34.0, -40.0), vec2(22.0, -15.0), 3) + walk(p, vec2(18.0, -13.0), vec2(40.0, 9.0), 5) + walk(p, vec2(44.0, 11.0), vec2(150.0, 13.0), 7)
       + walk(p, vec2(12.0, -60.0), vec2(31.0, -42.0), 9) + walk(p, vec2(150.0, 12.0), vec2(190.0, -30.0), 11) + walk(p, vec2(8.0, -6.0), vec2(-30.0, 16.0), 13);
}`
const HEIGHT = /* glsl */`uniform vec4 stones[STONES]; ${MARKS}
float hits(vec2 m, float c, int seed, float chance) { return pits(m / c + 0.13 * float(seed), ivec2(int(${TILE}.0 / c)), seed, chance).x * c; }
void main() {
  vec2 m = vUv * ${TILE}.0, p = vec2(m.x, ${Z0}.0 - m.y);
  float calm = mix(0.22, 1.0, smoothstep(0.0, 16.0, max(abs(p.x - 82.0) - 82.0, abs(p.y + 2.0) - 20.0)));      // trodden flat where the rig and its crew stand
  float h = 1.7 * calm * fbm(m / 128.0, ivec2(4), 1, 3) + 0.5 * calm * fbm(m / 16.0, ivec2(32), 5, 3);
  h += calm * (0.34 * hits(m, 64.0, 14, 0.42) + 0.44 * hits(m, 32.0, 16, 0.40) + 0.60 * hits(m, 16.0, 11, 0.42) + 0.72 * hits(m, 8.0, 12, 0.46) + 0.75 * hits(m, 4.0, 13, 0.5));
  h += mix(0.45, 1.0, calm) * 0.70 * hits(m, 2.0, 17, 0.55) + 0.10 * fbm(m / 2.0, ivec2(256), 31, 2) + 0.05 * fbm(m, ivec2(512), 35, 2);
  vec2 track = ruts(p); h = mix(h, h * 0.7, track.y) + track.x + prints(p);
  for (int i = 0; i < STONES; i++) {
    vec2 d = vec2(mod(p.x - stones[i].x + ${TILE / 2}.0, ${TILE}.0) - ${TILE / 2}.0, mod(p.y - stones[i].y + ${TILE / 2}.0, ${TILE}.0) - ${TILE / 2}.0); float r = stones[i].z, q = length(d) / r;
    if (q < 7.0) h += q < 0.78 ? r * 1.20 * sqrt(1.0 - q * q) : 0.05 * r * exp(-(q - 0.78) * 3.0);
  }
  gl_FragColor = pack(h);
}`
/** rg: slope across and towards us. b: the low sun on it, every shadow included (flat ground 0.4). a: how light the dust is. */
const SHADE = /* glsl */`uniform sampler2D map; uniform vec2 texel; ${MARKS}
void main() {
  vec2 p = vUv, m = p * ${TILE}.0; float o = high(map, p);
  vec2 g = vec2(high(map, p + vec2(texel.x, 0.0)) - high(map, p - vec2(texel.x, 0.0)), high(map, p - vec2(0.0, texel.y)) - high(map, p + vec2(0.0, texel.y))) / (2.0 * texel * ${TILE}.0);
  float day = max(0.0, dot(normalize(vec3(-g.x, 1.0, -g.y)), ${SUN})) / 0.375, shade = 1.0, round = 0.0;
  for (int i = 1; i <= 36; i++) { float t = 0.15 + 15.0 * pow(float(i) / 36.0, 1.9); shade = min(shade, 1.0 - smoothstep(-0.02, 0.03 + t * 0.05, high(map, p + vec2(-0.795, -0.607) * t / ${TILE}.0) - o - t * 0.42)); }
  for (int i = 0; i < 20; i++) { float a = float(i) * 2.4, r = 0.3 + 3.4 * float(i) / 20.0; round += clamp((high(map, p + vec2(cos(a), sin(a)) * r / ${TILE}.0) - o) / r, -0.5, 0.8) / 20.0; }
  float young = pits(m / 16.0 + 1.43, ivec2(32), 11, 0.42).y * 0.22 + pits(m / 8.0 + 1.56, ivec2(64), 12, 0.46).y * 0.20 + pits(m / 32.0 + 2.08, ivec2(16), 16, 0.40).y * 0.16;
  float dust = 0.62 + 0.34 * fbm(m / 64.0, ivec2(8), 41, 3) + 0.26 * fbm(m / 8.0, ivec2(64), 45, 4) + young - 0.55 * max(round, -0.15);
  dust *= 1.0 - 0.20 * ruts(vec2(m.x, ${Z0}.0 - m.y)).y;
  gl_FragColor = vec4(clamp(g * 0.25 + 0.5, 0.0, 1.0), clamp(day * shade * 0.4 * clamp(1.0 - 0.7 * round, 0.3, 1.1), 0.0, 1.0), clamp(dust * 0.6, 0.0, 1.0));
}`

/** Stones that lie about: x, z, radius. None where anything stands or the crew walks, none in front of the well. */
const STONES: readonly (readonly [number, number, number])[] = [
  [9, -34, 1.5], [46, -52, 0.9], [-12, -88, 2.6], [38, -122, 1.7], [4, 9, 0.7], [-28, -210, 4.2], [24, -300, 3.0], [-90, -420, 6.5], [150, 11, 0.6], [171, -44, 1.3],
  [228, -640, 9], [262, -900, 13], [205, -980, 7], [-140, -700, 10], [16, 13, 0.45], [52, -20, 0.5], [-4, -52, 0.8], [30, -76, 0.6], [187, 12, 0.5], [296, -760, 6],
]

/** How big the ground's picture is on a tier. */
const shapeSize = (tier: Tier) => (tier.layered ? 1280 : tier.textures < 512 ? 512 : 768)       // Medium: 768, not 1024, keeps all maps and the shadow map together inside 32 MB

export const createGround: CreatePart = ({ scene, mats, tier, gl, maps }) => {
  const fine = tier.layered, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const size = shapeSize(tier), there = maps.has('ground/shape', size, size)      // made beforehand (premade/): no heights are worked out at all
  const heightMap = there ? null : bake(gl, size, size, 'height', HEIGHT.replaceAll('STONES', String(STONES.length)), { stones: { value: STONES.map(s => new Vector4(s[0], s[1], s[2], 0)) } }, true)
  const shape = keep(bake(gl, size, size, 'picture', SHADE, { map: { value: heightMap?.texture ?? null }, texel: { value: new Vector2(1 / size, 1 / size) } }, true, true, maps, 'ground/shape'))
  heightMap?.dispose()

  const uniforms = { shape: { value: shape.texture }, spots: { value: Array.from({ length: 12 }, () => new Vector4()) }, spotCount: { value: 0 } }
  const m: MeshStandardMaterial = keep(mats.surface({ color: '#2c2b3c', rough: 0.97, detail: 'soil', normal: 0.55, world: true }).clone())      // a copy: the shader below is this part's own
  m.envMapIntensity = 0.12; if (!tier.shadows) m.defines = { ...m.defines, NO_SUN_SHADOWS: '' }
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform sampler2D shape; uniform vec4 spots[12]; uniform int spotCount; float sunny, away;' + GRID_GLSL)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec2 at = vec2(vAt.x, ${Z0}.0 - vAt.z); away = at.y;
        float far = smoothstep(90.0, 620.0, away); vec4 soil = texture2D(shape, at / ${TILE}.0), wide = texture2D(shape, at / ${TILE * WIDE}.0 + vec2(0.37, 0.21));
        float dust = mix(soil.a, wide.a, 0.75 * far) / 0.6 * mix(1.0, 0.55 + 0.45 * wide.a / 0.36, 0.5 + 0.5 * far); sunny = mix(soil.b, wide.b, 0.85 * far) / 0.4;
        diffuseColor.rgb *= min(dust, 1.7) * vec3(0.965, 0.985, 1.05);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #ifdef NO_SUN_SHADOWS                                              // no shadow map here: each thing throws a round shadow of its own size
          for (int i = 0; i < 12; i++) {
            if (i >= spotCount) break;
            vec3 to = spots[i].xyz - vAt; float t = dot(to, vec3(-0.590, 0.735, 0.334)), miss = sqrt(max(0.0, dot(to, to) - t * t)), r1 = spots[i].w * 1.1;
            sunny *= 1.0 - 0.9 * step(0.0, t) * smoothstep(r1 + t * 0.06, r1 * 0.7 - t * 0.04, miss) * smoothstep(40.0, 10.0, t);
          }
        #endif
        reflectedLight.directDiffuse *= sunny; reflectedLight.directSpecular *= sunny;`)
      .replace('#include <opaque_fragment>', `
        outgoingLight *= mix(1.12, 0.50, pow(smoothstep(0.0, 1500.0, away), 0.6)) * mix(1.0, 0.55, smoothstep(1500.0, 5000.0, away)) * mix(0.55, 1.0, smoothstep(${Z0}.0 - 26.0, ${Z0}.0 - 6.0, away));      // falling off with distance; the nearest strip, under the picture's edge, in shade
        for (int i = 0; i < 12; i++) {                                     // soft dark where something stands on the ground
          if (i >= spotCount) break;
          vec3 to = spots[i].xyz - vAt; float d2 = max(dot(to, to), 0.01);
          float reach1 = spots[i].w * 1.85; outgoingLight *= 1.0 - 0.92 * clamp(to.y * 1.4 / sqrt(d2), 0.0, 1.0) * min(1.0, reach1 * reach1 / d2);
        }
        outgoingLight += vec3(0.0009, 0.0011, 0.0022) * (1.0 - min(1.0, sunny));     // shade is lit by the Earth alone
        outgoingLight /= pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.022, 5.0), 0.2);      // the ground is the black canvas: far darker than what stands on it
        outgoingLight += ${PHOSPHOR_LIGHT} * 0.22 * neonGrid(vAt.xz / 14.0) * exp(-away / 260.0) * smoothstep(${Z0}.0 - 24.0, ${Z0}.0 - 10.0, away);      // a phosphor grid, 14 units a cell, that fades with distance
        #include <opaque_fragment>`)
  }

  /* the plain: a fan of strips, closer together near us. Flat: its relief is all in the picture. */
  const plain = keep(new BufferGeometry())
  {
    const depths = [28, 10, 0, -14, -34, -70, -130, -240, -420, -720, -1200, -2000, -3300, -5200], at: number[] = [], up: number[] = [], uv: number[] = [], index: number[] = [], columns = 4
    depths.forEach((z, j) => {
      const half = 110 * (1 - z / DIST) + 30
      for (let i = 0; i <= columns; i++) {
        const x = 96 + (i / columns * 2 - 1) * half
        at.push(x, 0, z); up.push(0, 1, 0); uv.push(x / GRAIN, -z / GRAIN)
        if (i < columns && j < depths.length - 1) { const a = j * (columns + 1) + i, b = a + columns + 1; index.push(a, a + 1, b, a + 1, b + 1, b) }
      }
    })
    const put = (name: string, list: number[], n: number) => plain.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
    put('position', at, 3); put('normal', up, 3); put('uv', uv, 2); plain.setIndex(index)
  }
  const soil = new Mesh(plain, m); soil.receiveShadow = true; soil.renderOrder = -20; soil.frustumCulled = false; scene.add(soil)

  /* stones: a lump knocked flat on several sides, dust on its shoulders and round its foot. The same ones the soil's picture has shadows for. */
  let seed = 41
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const stone = (detail: number) => {
    const g = new IcosahedronGeometry(1, detail), at = g.attributes.position, v = new Vector3(), a = chance() * 9, b = chance() * 9
    const faces = Array.from({ length: 13 }, () => ({ n: new Vector3(chance() - 0.5, chance() - 0.4, chance() - 0.5).normalize(), d: 0.56 + 0.30 * chance() }))
    for (let i = 0; i < at.count; i++) {
      v.fromBufferAttribute(at, i)
      v.multiplyScalar(1 + 0.10 * Math.sin(v.x * 3 + a) * Math.sin(v.y * 3.4 + b) + 0.05 * Math.sin(v.z * 8 + v.x * 7 + a))
      for (const f of faces) { const over = v.dot(f.n) - f.d; if (over > 0) v.addScaledVector(f.n, -over * 0.98) }
      at.setXYZ(i, v.x, v.y * 0.86, v.z)
    }
    g.computeVertexNormals()
    return keep(assemble([dress(g, 'rock', { color: '#666c76', size: 2.6, dust: 0.45, grime: 0.6, wear: 0.5, normal: 1.3 })], { low: 0.55, floor: -0.4 }))
  }
  const real = mats.real({ world: true, own: 'stones', patch: shader => {     // like the soil: never brighter than what stands on it
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      if (vShine.a == 0.0) outgoingLight *= vec3(0.62, 0.62, 0.88) / pow(1.0 + pow(max(outgoingLight.r, outgoingLight.g) / 0.060, 5.0), 0.2);
      #include <opaque_fragment>`)
  } })
  // their shadows are in the soil's picture already, so none of them throws one: pebbles are a few flat faces, the rest rounder
  const pebbles = STONES.filter(s => s[2] < 1.2), rocks = STONES.filter(s => s[2] >= 1.2), mat = new Matrix4()
  const lay = (list: typeof STONES, detail: number) => {
    const o = keep(new InstancedMesh(stone(detail), real, list.length)); o.receiveShadow = true; o.renderOrder = -19; o.frustumCulled = false
    list.forEach(([x, z, r], i) => {
      const k = chance()
      o.setMatrixAt(i, mat.compose(new Vector3(x, r * 0.34, z), new Quaternion().setFromEuler(new Euler(k * 0.6 - 0.3, k * 40, k * 0.5 - 0.25)), new Vector3(r * (1.0 + 0.35 * k), r * (0.85 + 0.25 * k), r)))
    })
    scene.add(o); return o
  }
  lay(pebbles, fine ? 1 : 0); lay(rocks, fine ? 2 : 1)

  return {
    update(_f, w) {
      const c = w.contacts.data
      uniforms.spotCount.value = w.contacts.count
      for (let i = 0; i < w.contacts.count; i++) uniforms.spots.value[i].set(c[i * 4], c[i * 4 + 1], c[i * 4 + 2], c[i * 4 + 3])
    },
    showAll() {},
    dispose() { for (const o of junk) o.dispose() },
  }
}
