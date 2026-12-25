import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, CustomBlending, DynamicDrawUsage, ExtrudeGeometry, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh,
  LatheGeometry, Matrix4, Mesh, MeshDepthMaterial, type MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Quaternion, ShaderMaterial, Shape, SphereGeometry, SrcAlphaFactor, TubeGeometry, Vector2, Vector3, ZeroFactor,
} from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Detail, Materials } from '../../gfx/contract'
import { type CreatePart, pin, pool, subject, X, Y } from './contract'

/* ============================================================
   THE COURSE'S HELPERS (fuel, pad, bonfire, coins, flags), and the
   small modelling kit they share with cannon.ts and hazards.ts.

   Every model is one mesh and one draw call: colour, roughness, metal
   and glow are painted on its corners (`tint`), so a can with a gold
   arrow and a steel cap needs one material, not three. What moves
   inside a model (a pad's springs, the octo's arms) is a morph target,
   which costs no draw call either.
   ============================================================ */

/* ---------------- the modelling kit ---------------- */
export type Point = readonly [number, number, number]
/** Colour, roughness, metal, glow (light of its own, times the colour), and how much of the material's fine detail shows (1 all, 0 smooth, -1 no light at all). */
export interface Look { c: string; r: number; m?: number; g?: number; d?: number }
export const STEEL: Look = { c: '#a9afbc', r: 0.34, m: 0.8 }, IRON: Look = { c: '#4a4b55', r: 0.5, m: 0.6 }, GOLD: Look = { c: '#ffd13a', r: 0.27, m: 0.6, g: 0.16 }

/** Steady noise for shapes: the same numbers every time. */
export const chance = (n: number) => { const s = Math.sin(n * 91.17 + 47.3) * 43758.5453; return s - Math.floor(s) }

/** Paint a shape. `shade` darkens or lightens it corner by corner (position and normal in, factor out): this is where baked shade goes. */
export function tint(g: BufferGeometry, look: Look, shade?: (x: number, y: number, z: number, nx: number, ny: number, nz: number) => number): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, colour = new Color(look.c), c = new Float32Array(p.count * 3), q = new Float32Array(p.count * 4)
  for (let i = 0; i < p.count; i++) {
    const k = shade ? Math.max(0, shade(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i))) : 1
    c[i * 3] = colour.r * k; c[i * 3 + 1] = colour.g * k; c[i * 3 + 2] = colour.b * k
    q[i * 4] = look.r; q[i * 4 + 1] = look.m ?? 0; q[i * 4 + 2] = look.g ?? 0; q[i * 4 + 3] = look.d ?? 1
  }
  g.setAttribute('color', new BufferAttribute(c, 3)); g.setAttribute('finish', new BufferAttribute(q, 4))
  return g
}
/** Many painted shapes into one. The pieces are used up. */
export function join(list: BufferGeometry[]): BufferGeometry {
  for (const g of list) {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'finish'].includes(k)) g.deleteAttribute(k)
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
  }
  const all = mergeGeometries(list)
  list.forEach(g => g.dispose())
  return all
}
/** Darken what sits close to these balls (x, y, z, radius) and close to the ground: soft shade in the joints, worked out once. */
export function settle(g: BufferGeometry, balls: readonly (readonly [number, number, number, number])[], floor = 0): BufferGeometry {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color
  for (let i = 0; i < p.count; i++) {
    let k = 1
    for (const [x, y, z, r] of balls) {
      const dx = x - p.getX(i), dy = y - p.getY(i), dz = z - p.getZ(i), d = Math.max(r * 0.8, Math.hypot(dx, dy, dz)), facing = (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i)) / d
      if (facing > 0) k *= 1 - 0.85 * Math.min(1, facing) * Math.min(1, (r * r) / (d * d))
    }
    if (floor) k *= 1 - floor * Math.max(0, 1 - Math.max(0, p.getY(i)) / 3) * (0.6 - 0.4 * n.getY(i))
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
  }
  return g
}
/** A box with soft edges in 44 triangles: the bevel is shaded round, so it catches the light. `face`: only what looks at the camera, in 14. */
export function block(w: number, h: number, d: number, b = 0.25, face = false): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [], half = [w / 2, h / 2, d / 2], at = (s: number[], axis: number) => (s[0] > 0 ? 4 : 0) + (s[1] > 0 ? 2 : 0) + (s[2] > 0 ? 1 : 0) + axis * 8
  for (let axis = 0; axis < 3; axis++) for (let i = 0; i < 8; i++) {
    const s = [i & 4 ? 1 : -1, i & 2 ? 1 : -1, i & 1 ? 1 : -1], v = s.map((q, k) => q * (half[k] - (k === axis ? 0 : b)))
    pos.push(...v); nor.push(...s.map((q, k) => (k === axis ? q : 0))); uv.push(v[(axis + 1) % 3] / 8, v[(axis + 2) % 3] / 8)
  }
  const tri = (a: number, e: number, f: number, out: number[]) => {
    if (face && out[2] <= 0) return
    const A = a * 3, B = e * 3, C = f * 3, u = [0, 1, 2].map(k => pos[B + k] - pos[A + k]), v = [0, 1, 2].map(k => pos[C + k] - pos[A + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    idx.push(...(n[0] * out[0] + n[1] * out[1] + n[2] * out[2] > 0 ? [a, e, f] : [a, f, e]))
  }
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {                   // faces
    const b1 = (a + 1) % 3, b2 = (a + 2) % 3, c = (p: number, q: number) => { const v = [0, 0, 0]; v[a] = s; v[b1] = p; v[b2] = q; return at(v, a) }, out = [0, 0, 0]
    out[a] = s; tri(c(-1, -1), c(1, -1), c(1, 1), out); tri(c(-1, -1), c(1, 1), c(-1, 1), out)
  }
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) for (const t of [-1, 1]) {   // edges, along axis a
    const b1 = (a + 1) % 3, b2 = (a + 2) % 3, c = (e: number, face: number) => { const v = [0, 0, 0]; v[a] = e; v[b1] = s; v[b2] = t; return at(v, face) }, out = [0, 0, 0]
    out[b1] = s; out[b2] = t; tri(c(-1, b1), c(1, b1), c(1, b2), out); tri(c(-1, b1), c(1, b2), c(-1, b2), out)
  }
  for (let i = 0; i < 8; i++) { const s = [i & 4 ? 1 : -1, i & 2 ? 1 : -1, i & 1 ? 1 : -1]; tri(at(s, 0), at(s, 1), at(s, 2), s) }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(idx)
  return g
}
/** A round bar through some points; `r` is its radius along the way (0 to 1). */
export function bar(points: readonly Point[], r: number | ((u: number) => number), steps: number, sides: number, closed = false): BufferGeometry {
  const g = new TubeGeometry(new CatmullRomCurve3(points.map(p => new Vector3(...p)), closed), steps, 1, sides, closed), p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv
  for (let i = 0; i < p.count; i++) {
    const k = (typeof r === 'number' ? r : r(uv.getX(i))) - 1
    p.setXYZ(i, p.getX(i) + n.getX(i) * k, p.getY(i) + n.getY(i) * k, p.getZ(i) + n.getZ(i) * k)
  }
  return g
}
/** The half of a ball that looks at the camera. */
export const dome = (r: number, across: number, down: number) => new SphereGeometry(r, across, down, 0, Math.PI)
/** A turned shape round the Y axis from [radius, height] pairs, bottom to top. */
export const turned = (profile: readonly (readonly [number, number])[], sides: number) => new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), sides)
/** A stone: an uneven ball with chipped faces, its radius kept between `least` and `most`. */
export function stone(r: number, detail: number, seed: number, rough = 0.12, crease = 0.5, least = 0, most = 99, dent?: (x: number, y: number, z: number) => number): BufferGeometry {
  const g = new IcosahedronGeometry(1, detail), p = g.attributes.position, v = new Vector3()
  const cuts = Array.from({ length: 11 }, (_, i) => { const a = chance(seed + i) * 6.283, z = chance(seed + i + 40) * 2 - 1, q = Math.sqrt(1 - z * z); return new Vector3(Math.cos(a) * q, Math.sin(a) * q, z) })
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i)
    let k = 1 + rough * 0.35 * (Math.sin(v.x * 3.1 + seed) + Math.sin(v.y * 3.7 + seed * 2) * Math.cos(v.z * 2.9 + seed))
    cuts.forEach((c, j) => { const d = v.dot(c) * k, edge = 1 - rough * (0.35 + 0.9 * chance(seed + j + 80)); if (d > edge) k *= edge / d })
    if (dent) k *= dent(v.x, v.y, v.z)
    v.multiplyScalar(Math.max(least, Math.min(most, k * r))); p.setXYZ(i, v.x, v.y, v.z)
  }
  const out = toCreasedNormals(g, crease)
  if (out !== g) g.dispose()
  return out
}

/** The kit's material for painted models: `tint` gives colour, roughness, metal and glow; a cool edge of earthlight keeps dark sides off a dark sky. */
export function painted(mats: Materials, detail: Detail, normal: number, repeat = 1): MeshStandardMaterial {
  const base = mats.surface({ color: '#ffffff', rough: 1, metal: 1, detail, normal, repeat, vertexColors: true }), m = base.clone(), key = base.customProgramCacheKey()
  m.envMapIntensity = base.envMapIntensity
  m.onBeforeCompile = (s, r) => {
    base.onBeforeCompile.call(base, s, r)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 finish; varying vec4 vFinish;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFinish = finish;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vFinish;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(vec3(1.0), diffuseColor.rgb, clamp(vFinish.w, 0.0, 1.0));')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(nonPerturbedNormal, normal, clamp(vFinish.w, 0.0, 1.0)));')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = max(0.2, roughnessFactor * vFinish.x);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vFinish.y;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vFinish.z;')
      .replace('#include <opaque_fragment>', `float away = 1.0 - abs(dot(normal, normalize(vViewPosition)));
        outgoingLight += (vec3(0.10, 0.19, 0.34) * (1.0 - vFinish.y) + 0.35 * diffuseColor.rgb) * mix(0.4, 1.0, clamp(vFinish.w, 0.0, 1.0)) * away * away * away * smoothstep(-0.2, 0.7, normal.x + 0.25 * normal.y);
        if (vFinish.w < -0.5) outgoingLight = vColor.rgb;
        #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => key + '|painted'
  return m
}

/** A mesh with morph targets needs materials of its own, for the picture and for the shadow map: sharing one with plain meshes makes three look its shader up again every picture. */
export function morphing(g: BufferGeometry, m: MeshStandardMaterial, shadow: MeshDepthMaterial): Mesh { const o = new Mesh(g, m); o.customDepthMaterial = shadow; return o }

/* ---------------- light without a surface: flames and halos ---------------- */
const FLAMES = 48, GLOWS = 96
const NOISE = `float h2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
  float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }`
/** Tongues of fire on a sheet 16 wide and 17 high: red outside, orange, yellow, a pale heart. `burn` = time, seed, heat. */
const flameMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // colours are already times alpha
  vertexShader: `attribute vec3 burn; varying vec2 at; varying vec3 vBurn;
    void main() { at = vec2(uv.x * 16.0 - 8.0, uv.y * 17.0); vBurn = burn; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`,
  fragmentShader: `varying vec2 at; varying vec3 vBurn; ${NOISE}
    float tongue(vec2 p, float x, float tall, float wide, float t) {
      float u = clamp(p.y / tall, 0.0, 1.3);
      float sway = sin(p.y * 0.55 - t * 7.0 + x * 2.0) * 1.1 * u;
      float w = wide * (0.62 + 1.5 * u * (1.0 - u)) * (1.0 - u * 0.92);
      return (w - abs(p.x - x * (1.0 - 0.35 * u) - sway)) / wide - max(0.0, u - 0.86) * 4.0;
    }
    void main() {
      float t = vBurn.x, s = vBurn.y;
      vec2 p = at; float n = vn(vec2(p.x * 0.42 + s * 7.0, p.y * 0.3 - t * 3.4)) + 0.5 * vn(vec2(p.x * 0.9 - s * 3.0, p.y * 0.62 - t * 5.6));
      p.x += (n - 0.75) * 2.2 * smoothstep(0.0, 9.0, p.y);
      float f = tongue(p, 0.2, 14.6 + 1.4 * sin(t * 5.3 + s), 3.7, t);
      f = max(f, tongue(p, -3.5, 9.4 + 1.6 * sin(t * 6.7 + s + 2.0), 2.3, t + 1.3));
      f = max(f, tongue(p, 3.7, 10.4 + 1.7 * sin(t * 6.1 + s + 4.0), 2.2, t + 2.6));
      f += (n - 0.8) * 0.5 * smoothstep(1.0, 12.0, p.y);
      float soft = fwidth(f) + 0.03, a = smoothstep(0.0, soft + 0.05, f), low = 1.0 - smoothstep(2.0, 13.0, p.y);
      vec3 c = mix(vec3(0.62, 0.02, 0.0), vec3(1.12, 0.16, 0.0), smoothstep(0.06, 0.2, f));
      c = mix(c, vec3(1.45, 0.58, 0.012), smoothstep(0.27, 0.27 + soft + 0.08, f + 0.16 * low));
      c = mix(c, vec3(1.7, 1.28, 0.32), smoothstep(0.52, 0.52 + soft + 0.1, f + 0.2 * low - 0.05));
      a *= smoothstep(0.0, 1.3, p.y);
      gl_FragColor = vec4(c * vBurn.z * a, a * 0.9);
    }`,
})
/** Soft round lights: halos and floating embers. Added on, alpha left alone. `lit` = colour and strength. */
const haloMaterial = () => new ShaderMaterial({
  transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
  vertexShader: 'attribute vec4 lit; varying vec2 at; varying vec4 vLit; void main() { at = uv * 2.0 - 1.0; vLit = lit; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
  fragmentShader: 'varying vec2 at; varying vec4 vLit; void main() { float r = length(at), k = max(0.0, 1.0 - r); gl_FragColor = vec4(vLit.rgb * vLit.a, k * k * (1.0 + 2.0 * exp(-r * 6.0))); }',
})

/* ---------------- models ---------------- */
function canModel(hi: boolean) {
  const PAINT: Look = { c: '#e0241a', r: 0.34 }, PALE: Look = { c: '#f6ead2', r: 0.5 }, down = (_x: number, y: number) => 0.62 + 0.42 * Math.min(1, y / 7)
  const arrow = new Shape(); [[0, 7.5], [2.75, 4.75], [1.15, 4.75], [1.15, 2.2], [-1.15, 2.2], [-1.15, 4.75], [-2.75, 4.75]].forEach(([x, y], i) => (i ? arrow.lineTo(x, y) : arrow.moveTo(x, y)))
  const body = block(9.6, 8.5, 5.8, 0.8).translate(0, 4.25, 0)
  return settle(join([
    tint(body, PAINT, down),
    ...[1.25, 7.75].map(y => tint(block(9.9, 0.85, 6.1, 0.3).translate(0, y, 0), PALE, y < 3 ? () => 0.72 : undefined)),
    ...[-3.95, 3.95].map(x => tint(block(0.75, 4.7, 0.9, 0.3, true).translate(x, 4.5, 2.75), PAINT, down)),   // pressed ribs either side of the arrow
    tint(new ExtrudeGeometry(arrow, { depth: 0.35, bevelThickness: 0.28, bevelSize: 0.28, bevelSegments: 1 }).translate(0, -0.25, 2.8), { ...GOLD, g: 0.42 }),
    tint(bar([[-3.6, 8.2, 0], [-3.2, 9.5, 0], [-1.2, 9.6, 0], [0.4, 9.5, 0], [0.9, 8.2, 0]], 0.42, hi ? 12 : 7, hi ? 6 : 4), PAINT),
    tint(turned([[1.1, 8.3], [1.1, 9.1], [1.4, 9.2], [1.35, 10], [0, 10.15]], hi ? 12 : 8).translate(3, 0, 0), STEEL),
  ]), [[-1.2, 8.4, 0, 1.4], [3, 8.4, 0, 1.4]], 0.35)
}
function wreckModel() {
  const RED: Look = { c: '#8a2318', r: 0.6, m: 0.2 }
  return join([
    tint(turned([[7, 0.04], [4, 0.09], [0, 0.12]], 14), { c: '#0b0a0c', r: 1, d: -1 }),
    ...[0, 1, 2, 3, 4].map(i => tint(block(1 + chance(i) * 1.4, 0.5 + chance(i + 9) * 1.1, 0.35, 0.12).rotateZ((chance(i + 3) - 0.5) * 1.8).rotateY(chance(i + 5) * 2 - 1).translate(-4.4 + i * 2.1, 0.7, (chance(i + 7) - 0.5) * 5), i % 2 ? { c: '#3b3a40', r: 0.7, m: 0.4 } : RED)),
  ])
}
/** `down` 0 to 1: how far the landing has pushed it. The same corners either way, so one can morph into the other. */
function padShape(hi: boolean, down: number) {
  const top = 4 - down * 3, thick = 1.5 - down * 0.7, under = top - thick, spring = Math.max(0.06, under - 0.55), turns = hi ? 5 : 4
  const coil = (x: number) => bar(Array.from({ length: hi ? 19 : 11 }, (_, i, l = hi ? 18 : 10) => [x + Math.cos((i / l) * Math.PI * turns) * 1.75, 0.6 + (i / l) * spring, Math.sin((i / l) * Math.PI * turns) * 1.75 + 1.4] as Point), 0.3 + 0.06 * (1 - down), hi ? 30 : 13, hi ? 4 : 3)
  return join([
    tint(block(17.8, thick, 7.6, 0.55).translate(0, under + thick / 2, 0), { c: '#1fc4f2', r: 0.26, g: 0.5, d: 0.35 }, (_x, y) => 0.35 + 0.85 * Math.max(0, Math.min(1, (y - under) / thick))),
    tint(block(18.2, 0.42 - 0.14 * down, 8.1, 0.15).translate(0, under + 0.16, 0), { c: '#39404f', r: 0.35, m: 0.5 }),
    tint(block(17.2, 0.3, 6.4, 0.14).translate(0, top - 0.13, 0), { c: '#a9f4ff', r: 0.35, g: 0.7 }),
    ...[-6, 0, 6].map(x => tint(coil(x), { c: '#f2f5fb', r: 0.3, m: 0.45, d: 0 })),
    tint(block(18.4, 0.7, 6.4, 0.25).translate(0, 0.33, 0), { c: '#6a7080', r: 0.42, m: 0.5 }),
    ...[-9.05, 9.05].map(x => tint(block(1.9, thick + 0.25, 8.4, 0.55).translate(x, under + thick / 2 - 0.12, 0), { c: '#ffffff', r: 0.32 })),
  ])
}
function padModel(hi: boolean) {
  const g = padShape(hi, 0), low = padShape(hi, 1), a = g.attributes.position.array, b = low.attributes.position.array
  g.morphAttributes.position = [new BufferAttribute(new Float32Array(a.length).map((_, i) => b[i] - a[i]), 3)]; g.morphTargetsRelative = true
  low.dispose()
  return g
}
function fireModel(hi: boolean, lit: boolean) {
  const n = hi ? 9 : 7, list: BufferGeometry[] = []
  for (let i = 0; i < n; i++) {                                            // stones, warmed on the side that faces the fire
    const a = (i / n) * Math.PI * 2 + 0.35, x = Math.cos(a) * 5.7, z = Math.sin(a) * 4.2, r = 1.35 + chance(i) * 0.45
    list.push(tint(stone(r, hi && z > 0 ? 1 : 0, i * 13 + 5, 0.22, hi ? 0.7 : 0.95).scale(1.1, 0.9, 1).translate(x, r * 0.62, z), { c: '#8c8791', r: 0.9 }, (_x, y) => 0.5 + 0.35 * y))
    if (lit && z < 2) list[list.length - 1] = tint(list[list.length - 1], { c: '#a88a78', r: 0.9, g: 0.12 }, (_x, y) => 0.5 + 0.35 * y)
  }
  const logs: readonly (readonly [Point, Point])[] = [[[-5, 0.8, 1.6], [2.8, 5.6, -0.6]], [[5, 0.8, 1.4], [-2.6, 5.4, -0.8]], [[-3.4, 0.9, -2], [3.6, 3.6, 1.6]], [[1.8, 0.7, 3.2], [-0.6, 5.8, -1.4]]]
  logs.forEach(([a, b], i) => {
    const mid: Point = [(a[0] + b[0]) / 2 + 0.2, (a[1] + b[1]) / 2 + 0.25, (a[2] + b[2]) / 2]
    list.push(tint(bar([a, mid, b], u => 0.95 - 0.18 * u + 0.07 * Math.sin(u * 17 + i), hi ? 4 : 3, hi ? 7 : 6), { c: lit ? '#7a4a24' : '#3a2a20', r: 0.9 }, (_x, y) => (lit ? 1.15 : 0.9) - y * 0.12))
    for (const [e, k] of [[a, 0.95], [b, 0.77]] as const) {                // pale sawn ends
      const way = new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize().multiplyScalar(e === a ? -1 : 1)
      const s = new CircleGeometry(k, hi ? 8 : 6).applyQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), way)); list.push(tint(s.translate(e[0], e[1], e[2]), e === a ? { c: '#d9a566', r: 0.8 } : { c: '#c8722c', r: 0.9, g: lit ? 0.35 : 0 }))
    }
  })
  for (let i = 0; i < 5; i++) list.push(tint(stone(0.9 + chance(i + 30) * 0.5, 0, i + 60, 0.2).translate(-2.8 + i * 1.4, 0.6, (chance(i + 20) - 0.3) * 3), { c: '#ff2600', r: 1, g: lit ? 0.6 : 0.25, d: 0 }))
  return settle(join(list), [], lit ? 0.15 : 0.35)
}
/** Only the face and the edge: a coin's back is its face again (see coinTurn). */
function coinModel(hi: boolean) {
  const n = hi ? 24 : 18, round = turned([[3, -0.35], [3, 0.2], [2.7, 0.44], [2.25, 0.14], [0, 0.26]], n)
  const loop = Array.from({ length: 12 }, (_, i) => { const a = (i / 12) * Math.PI * 2, k = 1 / (1 + Math.sin(a) ** 2); return [Math.cos(a) * k * 1.75, 0.3, -Math.sin(a) * Math.cos(a) * k * 2.3] as Point })
  return join([
    tint(round, { ...GOLD, c: '#ffb914', r: 0.25, m: 0.8, g: 0.19, d: 0 }, (x, y, z) => { const r = Math.hypot(x, z); return r > 2.9 ? (Math.round((Math.atan2(z, x) / Math.PI) * n) % 2 ? 0.75 : 1) : r < 2.3 ? 0.6 + 0.04 * r : 1.1 }),
    tint(bar(loop, 0.4, hi ? 32 : 22, 3, true), { c: '#ffdf4a', r: 0.25, m: 0.45, g: 0.34, d: 0 }),
  ]).rotateX(Math.PI / 2)
}
function flagModel(hi: boolean, big: boolean) {
  const cloth = new PlaneGeometry(5.6, 3.6, hi ? 12 : 8, 1), p = cloth.attributes.position
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 5.6 + 0.5; p.setXYZ(i, u * 5.4 + 0.45, p.getY(i) * (1 - 0.12 * u) + 9.8 - u * 0.2 + Math.sin(u * 8.5 + 0.6) * 0.22, Math.sin(u * 8.5) * 1.15 * Math.min(1, u * 2.4)) }
  cloth.computeVertexNormals()
  const back = cloth.clone(), look: Look = big ? { c: '#ffc21c', r: 0.4, m: 0.25, g: 0.2, d: 0.3 } : { c: '#46c531', r: 0.62, g: 0.05, d: 0.3 }
  back.index!.array.forEach((_, i, a) => { if (i % 3 === 0) { const q = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = q } }); back.computeVertexNormals()
  return settle(join([
    tint(turned([[0.42, 0], [0.36, 11.6]], hi ? 7 : 5), { c: '#d7dbe4', r: 0.35, m: 0.7 }), tint(turned([[0.35, 11.5], [0.8, 12], [0, 12.7]], hi ? 8 : 5), GOLD),
    tint(turned([[1.5, 0], [1.2, 0.6], [0.4, 0.8]], hi ? 8 : 6), IRON), tint(cloth, look), tint(back, look), tint(block(0.75, 3.7, 0.5, 0.15, true).translate(0.8, 9.8, 0.05), { c: '#f6fff0', r: 0.5 }),
  ]), [], 0.3)
}
/** A coin seen from behind is a coin seen from the front turned half round, so it only ever turns from edge to edge; never quite edge-on. */
const coinTurn = (a: number) => { const h = a - Math.PI * Math.round(a / Math.PI); return Math.max(-1.37, Math.min(1.37, h)) }

export const createHelpers: CreatePart = ({ scene, mats, rules, tier }) => {
  const hi = tier.triangles > 20_000
  const metal = painted(mats, 'metal', 0.2), springy = painted(mats, 'metal', 0.2), springShade = new MeshDepthMaterial(), bark = painted(mats, 'bark', 0.7), plain = painted(mats, 'metal', 0.05), flame = flameMaterial(), halo = haloMaterial()
  const can = canModel(hi), wreck = wreckModel(), pad = padModel(hi), fire = fireModel(hi, true), ash = fireModel(hi, false), coin = coinModel(hi), flag = flagModel(hi, false), gold = flagModel(hi, true)

  const fuels = pool(16, () => subject(new Mesh(can, metal)), scene), spent = pool(16, () => subject(new Mesh(wreck, metal)), scene), pads = pool(16, () => subject(morphing(pad, springy, springShade)), scene)
  const fires = pool(16, () => subject(new Mesh(fire, bark)), scene), ashes = pool(16, () => subject(new Mesh(ash, bark)), scene), flags = pool(4, () => subject(new Mesh(flag, metal)), scene)
  const pools = [fuels, spent, pads, fires, ashes, flags]
  const coins = subject(new InstancedMesh(coin, plain, 48), false), m = new Matrix4(), tone = new Color()

  const sheet = new PlaneGeometry(16, 17).translate(0, 8.5, 0), burn = new InstancedBufferAttribute(new Float32Array(FLAMES * 3), 3); sheet.setAttribute('burn', burn)
  const spot = new PlaneGeometry(2, 2), lit = new InstancedBufferAttribute(new Float32Array(GLOWS * 4), 4); spot.setAttribute('lit', lit)
  const flames = subject(new InstancedMesh(sheet, flame, FLAMES), false), halos = subject(new InstancedMesh(spot, halo, GLOWS), false)
  flames.renderOrder = 10; halos.renderOrder = 9
  for (const o of [coins, flames, halos]) { o.frustumCulled = false; o.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(o) }
  burn.setUsage(DynamicDrawUsage); lit.setUsage(DynamicDrawUsage)
  const colours = Object.fromEntries(['#59e6ff', '#ff6a1a', '#ffb020', '#ffd13a', '#ffe27a'].map(c => [c, new Color(c)]))
  let nf = 0, ng = 0
  const tongue = (x: number, y: number, z: number, k: number, t: number, seed: number, heat: number) => {
    if (nf < FLAMES) { flames.setMatrixAt(nf, m.makeScale(k, k, 1).setPosition(x, y, z)); burn.setXYZ(nf++, t, seed, heat) }
  }
  const glow = (x: number, y: number, z: number, rx: number, ry: number, c: string, k: number) => {
    if (ng < GLOWS) { halos.setMatrixAt(ng, m.makeScale(rx, ry, 1).setPosition(x, y, z)); tone.copy(colours[c]); lit.setXYZW(ng++, tone.r, tone.g, tone.b, k) }
  }
  const sent = () => { flames.count = nf; halos.count = ng; flames.instanceMatrix.needsUpdate = halos.instanceMatrix.needsUpdate = burn.needsUpdate = lit.needsUpdate = true }

  return {
    update(f, w) {
      const calm = f.s.calm
      let n = 0; nf = ng = 0
      for (const p of pools) p.start()
      for (const o of w.visible) {
        const t = calm ? 0 : o.t
        if (o.kind === 'fuel') {
          const g = (o.used ? spent : fuels).take(); if (g) { g.position.set(X(o.x), 0, 0); g.rotation.y = o.used ? 0 : 0.2 }
          if (!o.used) { w.contact(o.x, 4, 0, 5); glow(o.x, 5, -5, 13, 12, '#ffb020', 0.11) }
        } else if (o.kind === 'pad') {
          const g = pads.take(), down = Math.max(0, Math.min(1, o.squash ?? 0)); if (!g) continue
          g.position.set(o.x, 0, 0); g.morphTargetInfluences![0] = down
          glow(o.x, 3, -5, 20, 13, '#59e6ff', 0.2 + 0.1 * down); w.contact(o.x, 2, 0, 8)
        } else if (o.kind === 'fire') {
          const g = (o.used ? ashes : fires).take(); if (!g) continue
          if (o.used) pin(g, o.x, rules.GROUND, -10, f)
          else {
            g.position.set(o.x, 0, 0)
            const beat = calm ? 1 : 0.92 + 0.08 * Math.sin(o.t * 11) + 0.05 * Math.sin(o.t * 23)
            tongue(o.x, 0.6, -2.5, 1, t * 0.9 + 3, 5, 0.62); tongue(o.x, 0.5, 1, 0.86, t, 1, 0.95); tongue(o.x + 0.3, 0.4, 3.4, 0.5, t * 1.25 + 7, 3, 1.05)
            glow(o.x, 7, -6, 25 * beat, 22 * beat, '#ff6a1a', 0.42)
            if (!calm) for (let i = 0; i < 5; i++) {                       // embers, floating up
              const u = (o.t * (0.42 + i * 0.05) + i * 0.27) % 1, k = 0.65 * (1 - u) + 0.15
              glow(o.x + Math.sin(i * 2.4 + u * 5) * (2.5 + u * 3.5), 5 + u * 15, 2, k * 1.5, k * 1.5, '#ffb020', 1.6 * (1 - u))
            }
            w.light(1, o.x, 8, 6, '#ff8a1f', 500 * beat)
          }
          w.contact(o.x, 1.5, 0, 6)
        } else if (o.kind === 'coin' && !o.used && n < 48) {
          coins.setMatrixAt(n++, m.makeRotationY(coinTurn(calm ? 0.35 : o.t * 5)).setPosition(o.x, Y(o.y), 0))
          glow(o.x, Y(o.y), -3, 6.5, 6.5, '#ffb020', 0.10)
        }
      }
      coins.count = n; coins.instanceMatrix.needsUpdate = true; sent()
      const m0 = Math.floor((f.camX - rules.START_X) / rules.PX_PER_M / 100) * 100
      for (let d = Math.max(100, m0); d <= m0 + 300; d += 100) {
        const g = flags.take(); if (!g) break
        g.position.set(rules.START_X + d * rules.PX_PER_M, 0, -4); g.geometry = d % 1000 ? flag : gold; w.contact(rules.START_X + d * rules.PX_PER_M, 1.2, -1, 2)
      }
      for (const p of pools) p.finish()
    },
    showAll() {
      pools.forEach((p, i) => { const o = p.all[0]; o.visible = true; o.position.set(20 + i * 28, 20, 0) })
      flags.all[1].visible = true; flags.all[1].geometry = gold; flags.all[1].position.set(180, 60, 0)
      nf = ng = 0; tongue(90, 60, 0, 1, 1, 1, 1); glow(60, 60, 0, 9, 9, '#59e6ff', 1); sent()
      coins.count = 1; coins.setMatrixAt(0, m.makeTranslation(180, 40, 0)); coins.instanceMatrix.needsUpdate = true
    },
    dispose() { for (const o of [can, wreck, pad, fire, ash, coin, flag, gold, sheet, spot, metal, springy, springShade, bark, plain, flame, halo, coins, flames, halos]) o.dispose() },
  }
}
