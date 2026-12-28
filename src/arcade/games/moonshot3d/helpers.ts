import {
  BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, Data3DTexture, DataTexture, DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh,
  MeshDepthMaterial, type MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, ShapeUtils, SphereGeometry, type Texture, TubeGeometry, Vector2, Vector3,
} from 'three'
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { type BrandArt, BRAND, FOIL_GLSL, glsl, markPixels, noMark } from '../../gfx/brand'
import type { Detail, Materials } from '../../gfx/contract'
import { type CreatePart, pin, pool, subject, X, Y } from './contract'

/* ============================================================
   THE COURSE'S HELPERS (fuel, pad, bonfire, coins, flags), and the
   modelling kits they share with cannon.ts, fx.ts and hazards.ts.

   Every model is one mesh and one draw call: its finish is written on its
   corners, so a can with a painted arrow and a zinc cap needs one material.
   What moves inside a model (a pad's springs) is a morph target, which
   costs no draw call either.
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

/* ============================================================
   THE WORKSHOP: how cannon.ts, this file and fx.ts make things that look
   used. A shape has hard faces and thin bevels (`spin`, `plate`, `block`),
   is dressed in a finish (`dress`: paint that chips, dust that settles,
   relief), and is welded into one mesh whose corners know how much light
   reaches them (`weld`). One material, `worn`, does the rest in the shader
   from a small cloud of noise, in the object's own space: nothing needs
   its texture laid out, and nothing repeats or shimmers.
   ============================================================ */
/** c colour, r roughness, m metal, g light of its own, bump: relief of the surface, chip: paint worn through to steel (0 to 1), dust: moon dust that has settled, ember: glowing cracks,
    foil: a holographic film over it, 0 to 1 (not together with ember). */
export interface Dress { c: string; r: number; m?: number; g?: number; bump?: number; chip?: number; dust?: number; ember?: number; foil?: number }
/** What else is on it. relief: pressed shape from the marks picture; gold, white: paint through its stencil; stripes: hazard stripes; ribs: windings along y (the gun's coils: they
    glow with its charge); reeds: a coin's edge; weave: open webbing; brand: COZMC's icon printed on it, as its picture has it (`at` gives the place in the picture, 0 to 1, top row first;
    `relief` is how much light of its own the print has: 0 plain ink, up to 0.9). */
export type Mark = 'relief' | 'gold' | 'white' | 'stripes' | 'ribs' | 'reeds' | 'weave' | 'brand'
const MARKS: Mark[] = ['relief', 'gold', 'white', 'stripes', 'ribs', 'reeds', 'weave', 'brand']
export const BLACK: Dress = { c: '#010101', r: 1, g: -1 }

/** Dress a shape. `shade`: a factor on the colour, corner by corner. `mark`: what is on it, how strong (relief), and where a corner lies in the picture. */
export function dress(g: BufferGeometry, d: Dress, shade?: (x: number, y: number, z: number) => number, mark?: { kind: Mark; relief?: number; at?: (x: number, y: number, z: number) => readonly [number, number] }): BufferGeometry {
  const p = g.attributes.position, colour = new Color(d.c), n = p.count, c = new Float32Array(n * 3), f = new Float32Array(n * 4), w = new Float32Array(n * 3), k = new Float32Array(n * 4)
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), s = shade ? Math.max(0, shade(x, y, z)) : 1
    c.set([colour.r * s, colour.g * s, colour.b * s], i * 3); f.set([d.r, d.m ?? 0, d.g ?? 0, d.bump ?? 0.5], i * 4); w.set([d.chip ?? 0, d.dust ?? 0.5, d.foil ? -d.foil : d.ember ?? 0], i * 3)
    if (mark) { const [u, v] = mark.at?.(x, y, z) ?? [0, 0]; k.set([u, v, mark.relief ?? 1, MARKS.indexOf(mark.kind) + 1], i * 4) }
  }
  g.setAttribute('color', new BufferAttribute(c, 3)); g.setAttribute('finish', new BufferAttribute(f, 4)); g.setAttribute('wear', new BufferAttribute(w, 3)); g.setAttribute('mark', new BufferAttribute(k, 4))
  return g
}
/** Where COZMC's icon is printed, for Mark 'brand': the whole square picture `w` wide, upright, its middle at (x, y). Outside it the surface keeps its own colour, which should be black. */
export const iconAt = (w: number, x = 0, y = 0) => (px: number, py: number): [number, number] => [(px - x) / w + 0.5, 0.5 - (py - y) / w]
/** One of the four tiles of the marks picture, for a face `w` by `h` about (x, y): 0 coin, 1 can, 2 stencil, 3 hatch. */
export const tileAt = (tile: number, w: number, h = w, x = 0, y = 0) => (px: number, py: number): [number, number] => [((tile & 1) + 0.5 + Math.max(-0.49, Math.min(0.49, (px - x) / w))) / 2, ((tile >> 1) + 0.5 + Math.max(-0.49, Math.min(0.49, (py - y) / h))) / 2]

/** Turned on a lathe round Y from [radius, height] corners, bottom to top on the outside. Faces stay flat and crisp; each corner gets a thin bevel (none at 0). */
export function spin(profile: readonly (readonly [number, number])[], sides: number, bevel = 0.14, open: readonly number[] = [0, Math.PI * 2]): BufferGeometry {
  const rings: number[][] = [], joins: boolean[] = [], last = profile.length - 1
  for (let k = 0; k < last; k++) {
    const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, ur = (r1 - r0) / l, uy = (y1 - y0) / l, b = Math.min(bevel, l * 0.4), a = k ? b : 0, e = k < last - 1 ? b : 0
    rings.push([r0 + ur * a, y0 + uy * a, uy, -ur], [r1 - ur * e, y1 - uy * e, uy, -ur]); joins.push(true, k < last - 1 && bevel > 0)
  }
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], w = sides + 1
  for (const [r, y, nr, ny] of rings) for (let i = 0; i < w; i++) { const a = open[0] + (i / sides) * (open[1] - open[0]), s = Math.sin(a), c = Math.cos(a); pos.push(r * s, y, r * c); nor.push(nr * s, ny, nr * c) }
  for (let k = 0; k < rings.length - 1; k++) if (joins[k]) for (let i = 0; i < sides; i++) {
    const a = k * w + i, b = a + 1, c = a + w, d = c + 1
    if (rings[k][0] > 1e-4) idx.push(a, b, d); if (rings[k + 1][0] > 1e-4) idx.push(a, d, c)
  }
  return shape(pos, nor, idx)
}
function shape(pos: number[], nor: number[], idx: number[]) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx)
  return g
}
type Flat = readonly (readonly [number, number])[]
const area = (p: Flat) => p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y }, 0)
/** Every corner moved in by d (out, when d is below 0). The outline runs anticlockwise. */
const inset = (p: Flat, d: number): [number, number][] => p.map(([x, y], i) => {
  const [a, b] = p[(i + p.length - 1) % p.length], [c, e] = p[(i + 1) % p.length], l0 = Math.hypot(x - a, y - b), l1 = Math.hypot(c - x, e - y), n0 = [(b - y) / l0, (x - a) / l0], n1 = [(y - e) / l1, (c - x) / l1], k = d / Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1])
  return [x + (n0[0] + n1[0]) * k, y + (n0[1] + n1[1]) * k]
})
/** Cut from sheet: an outline in x and y, `thick` deep about z = 0, thin bevels front and back, with holes. `back` false leaves out the side nobody sees. */
export function plate(outline: Flat, thick: number, bevel = 0.12, holes: readonly Flat[] = [], back = true): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [], h = thick / 2, ccw = (p: Flat, up: boolean) => (area(p) > 0 === up ? p : [...p].reverse())
  const loops = [ccw(outline, true), ...holes.map(q => ccw(q, false))]
  for (const z of back ? [1, -1] : [1]) {
    const inner = loops.map(l => inset(l, bevel)), base = pos.length / 3, all = inner.flat()
    all.forEach(([x, y]) => { pos.push(x, y, h * z); nor.push(0, 0, z) })
    for (const [a, b, c] of ShapeUtils.triangulateShape(inner[0].map(q => new Vector2(...q)), inner.slice(1).map(l => l.map(q => new Vector2(...q))))) idx.push(...(z > 0 ? [base + a, base + b, base + c] : [base + a, base + c, base + b]))
  }
  for (const l of loops) {
    const n = l.length, inner = inset(l, bevel)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, [x0, y0] = l[i], [x1, y1] = l[j], len = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (y1 - y0) / len, ny = (x0 - x1) / len
      const own = (q: number) => { const [ax, ay] = l[(q + n - 1) % n], [bx, by] = l[q], [cx, cy] = l[(q + 1) % n], l0 = Math.hypot(bx - ax, by - ay), l1 = Math.hypot(cx - bx, cy - by), ux = (by - ay) / l0 + (cy - by) / l1, uy = (ax - bx) / l0 + (bx - cx) / l1, m = Math.hypot(ux, uy); return ux * nx + uy * ny > m * 0.9 ? [ux / m, uy / m] : [nx, ny] }      // gentle bends are shaded round
      const a = own(i), b = own(j), o = pos.length / 3
      const put = (x: number, y: number, z: number, q: number[]) => { pos.push(x, y, z); nor.push(...q) }
      put(...inner[i], h, [0, 0, 1]); put(...inner[j], h, [0, 0, 1]); put(x0, y0, h - bevel, [...a, 0]); put(x1, y1, h - bevel, [...b, 0])
      put(x0, y0, -h + (back ? bevel : 0), [...a, 0]); put(x1, y1, -h + (back ? bevel : 0), [...b, 0]); put(...inner[i], -h, [0, 0, -1]); put(...inner[j], -h, [0, 0, -1])
      for (let k = 0; k < (back ? 3 : 2); k++) { const q = o + k * 2; idx.push(q, q + 2, q + 3, q, q + 3, q + 1) }
    }
  }
  return shape(pos, nor, idx)
}
/** A rounded rectangle's outline, `n` steps to a corner. */
export const rounded = (w: number, h: number, r: number, n = 3, x = 0, y = 0): [number, number][] => [[1, -1, -0.5], [1, 1, 0], [-1, 1, 0.5], [-1, -1, 1]].flatMap(([sx, sy, q]) =>
  Array.from({ length: n + 1 }, (_, i): [number, number] => { const a = (q + (i / n) * 0.5) * Math.PI; return [x + sx * (w / 2 - r) + Math.cos(a) * r, y + sy * (h / 2 - r) + Math.sin(a) * r] }))
/** A ring of points: a round hole, a disc. */
export const circle = (r: number, n: number, x = 0, y = 0): [number, number][] => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * r, y + Math.sin(a) * r] })

/** Dressed shapes into one, darkened where little light gets in: the solid parts are poured into a coarse grid, and each corner looks out from its surface. `floor`: what is below this height is ground. */
export function weld(list: BufferGeometry[], cell = 0.7, depth = 0.8, floor = -1e9): BufferGeometry {
  for (const g of list) {
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'finish', 'wear', 'mark'].includes(k)) g.deleteAttribute(k)
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position.count }, (_, i) => i))
  }
  const g = mergeGeometries(list); list.forEach(o => o.dispose())
  if (depth <= 0) return g
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, ix = g.index!, lo = new Vector3(), size: number[] = []
  g.computeBoundingBox(); lo.copy(g.boundingBox!.min).addScalar(-cell * 4); const hi = g.boundingBox!.max
  size.push(...(['x', 'y', 'z'] as const).map(k => Math.ceil((hi[k] - lo[k]) / cell) + 5))
  const [X_, Y_, Z_] = size, solid = new Float32Array(X_ * Y_ * Z_), at = (x: number, y: number, z: number) => Math.floor((x - lo.x) / cell) + X_ * (Math.floor((y - lo.y) / cell) + Y_ * Math.floor((z - lo.z) / cell))
  const a = new Vector3(), b = new Vector3(), d = new Vector3()
  for (let i = 0; i < ix.count; i += 3) {
    a.fromBufferAttribute(p, ix.getX(i)); b.fromBufferAttribute(p, ix.getX(i + 1)).sub(a); d.fromBufferAttribute(p, ix.getX(i + 2)).sub(a)
    const s = Math.max(1, Math.ceil(b.length() / cell * 1.4)), t = Math.max(1, Math.ceil(d.length() / cell * 1.4))
    for (let u = 0; u <= s; u++) for (let v = 0; v <= t; v++) { const e = u / s, f = v / t; if (e + f <= 1.001) solid[at(a.x + b.x * e + d.x * f, a.y + b.y * e + d.y * f, a.z + b.z * e + d.z * f)] = 1 }
  }
  const seen = (x: number, y: number, z: number) => {                      // how full the space round a point is, smoothly
    if (y < floor) return 1
    const fx = (x - lo.x) / cell - 0.5, fy = (y - lo.y) / cell - 0.5, fz = (z - lo.z) / cell - 0.5, i = Math.floor(fx), j = Math.floor(fy), k = Math.floor(fz); let s = 0
    for (let q = 0; q < 8; q++) { const u = i + (q & 1), v = j + (q >> 1 & 1), w = k + (q >> 2); if (u >= 0 && v >= 0 && w >= 0 && u < X_ && v < Y_ && w < Z_) s += solid[u + X_ * (v + Y_ * w)] * (q & 1 ? fx - i : 1 - fx + i) * (q >> 1 & 1 ? fy - j : 1 - fy + j) * (q >> 2 ? fz - k : 1 - fz + k) }
    return s
  }
  const side = new Vector3(), other = new Vector3()
  for (let i = 0; i < p.count; i++) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(n, i); side.set(b.y, b.z, -b.x).cross(b).normalize(); other.crossVectors(b, side); let shut = 0
    for (let q = 0; q < 5; q++) {
      const ox = q ? (q < 3 ? (q === 1 ? 1 : -1) : 0) : 0, oy = q > 2 ? (q === 3 ? 1 : -1) : 0
      for (const [far, w] of [[1.9, 0.5], [3.4, 0.32], [6, 0.18]] as const) { const m = far * cell, l = q ? 0.75 * m : 0; shut += w * seen(a.x + b.x * m + side.x * ox * l + other.x * oy * l, a.y + b.y * m + side.y * ox * l + other.y * oy * l, a.z + b.z * m + side.z * ox * l + other.z * oy * l) * (q ? 0.16 : 0.36) }
    }
    const k = 1 - depth * Math.min(1, shut * 1.35)
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k)
  }
  return g
}

/** 32 cubed of tiling noise: how high (red) and which way is uphill (the rest). Used by every worn surface and by fire, smoke and dust. */
/* The numbers in both pictures are worked out by the page itself (a quarter of a second on a slow computer) and are the same every time, so they
   are worked out once a visit: a second 3D built in the same visit (another tier) makes its own textures from the same numbers. */
let grainBytes: Uint8Array<ArrayBuffer> | undefined, marksBytes: Uint8Array<ArrayBuffer> | undefined, marksBytesIcon: Uint8Array<ArrayBuffer> | undefined
function grainCloud(): Data3DTexture {
  const N = 32, t = new Data3DTexture(grainBytes ??= grainNumbers(N), N, N, N)
  t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.needsUpdate = true
  return t
}
function grainNumbers(N: number) {
  const v = new Float32Array(N ** 3), data = new Uint8Array(N ** 3 * 4)
  ;[[4, 0.55], [8, 0.3], [16, 0.15]].forEach(([cells, k], o) => {
    const box = Array.from({ length: cells ** 3 }, (_, i) => chance(i * 1.37 + o * 977)), get = (x: number, y: number, z: number) => box[(x % cells) + cells * ((y % cells) + cells * (z % cells))], step = cells / N
    const ease = Array.from({ length: N }, (_, i) => { const p = i * step, c = Math.floor(p), f = p - c; return [c, f * f * (3 - 2 * f)] })
    for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i++) {
      const [a, u] = ease[x], [b, s] = ease[y], [c, t] = ease[z], mix = (p: number, q: number, w: number) => p + (q - p) * w
      v[i] += k * mix(mix(mix(get(a, b, c), get(a + 1, b, c), u), mix(get(a, b + 1, c), get(a + 1, b + 1, c), u), s), mix(mix(get(a, b, c + 1), get(a + 1, b, c + 1), u), mix(get(a, b + 1, c + 1), get(a + 1, b + 1, c + 1), u), s), t)
    }
  })
  let lo = 9, hi = -9; for (const q of v) { lo = Math.min(lo, q); hi = Math.max(hi, q) }
  const at = (x: number, y: number, z: number) => (v[((x + N) % N) + N * (((y + N) % N) + N * ((z + N) % N))] - lo) / (hi - lo), byte = (q: number) => Math.max(0, Math.min(255, Math.round(q * 255)))
  for (let z = 0, i = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, i += 4) {
    data[i] = byte(at(x, y, z)); data[i + 1] = byte(0.5 + (at(x + 1, y, z) - at(x - 1, y, z)) * 1.4); data[i + 2] = byte(0.5 + (at(x, y + 1, z) - at(x, y - 1, z)) * 1.4); data[i + 3] = byte(0.5 + (at(x, y, z + 1) - at(x, y, z - 1)) * 1.4)
  }
  return data
}

/** Four pictures of 256: a coin's face, a can's front, a stencil, a hatch. Red: where paint goes; green: soft shade; blue and alpha: the slope of the relief.
    `icon`: the pixels of COZMC's icon: the coin's mark is then struck from them (the chunky pixel infinity), not from a smooth curve. */
function marksPicture(icon: ReturnType<typeof markPixels>): DataTexture {
  const T = 256, N = T * 2, t = new DataTexture(icon ? marksBytesIcon ??= marksNumbers(T, icon) : marksBytes ??= marksNumbers(T, null), N, N)
  t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
  return t
}
/** The mark in the icon's picture (192 square): its middle, and how many of the picture's pixels wide it is. */
const GLYPH = { x: 95.5, y: 92.5, wide: 134 }
function marksNumbers(T: number, icon: ReturnType<typeof markPixels>) {
  const N = T * 2, data = new Uint8Array(N * N * 4), clamp = (v: number) => Math.max(0, Math.min(1, v)), smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t) }
  /* The coin's mark from the icon's own pixels: where the picture is bright green there is mark. Three pictures of that, each softer than the last: the mark's
     flat top and crisp steps, its bevel, and the shade that gathers round it. 1.42 of the face's half width across: its strokes are thinner than the curve's it replaces,
     so it is a little larger, and still clear of the beads. */
  let struck: { hard: Float32Array; bevel: Float32Array; round: Float32Array } | null = null
  if (icon) {
    const k = GLYPH.wide * (192 / icon.w) / 1.42, hard = new Float32Array(T * T), green = (x: number, y: number) => x < 0 || y < 0 || x >= icon.w || y >= icon.h ? 0 : icon.data[(x + icon.w * y) * 4 + 1] / 255
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      const x = GLYPH.x * (icon.w / 192) + ((i + 0.5) / T * 2 - 1) * k * (icon.w / 192) - 0.5, y = GLYPH.y * (icon.h / 192) - ((j + 0.5) / T * 2 - 1) * k * (icon.h / 192) - 0.5, a = Math.floor(x), b = Math.floor(y), u = x - a, v = y - b
      hard[i + T * j] = smooth(0.42, 0.62, (green(a, b) * (1 - u) + green(a + 1, b) * u) * (1 - v) + (green(a, b + 1) * (1 - u) + green(a + 1, b + 1) * u) * v)
    }
    const blur = (from: Float32Array, r: number) => {
      const mid = new Float32Array(T * T), out = new Float32Array(T * T)
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { let sum = 0; for (let q = -r; q <= r; q++) sum += from[Math.max(0, Math.min(T - 1, i + q)) + T * j]; mid[i + T * j] = sum / (2 * r + 1) }
      for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) { let sum = 0; for (let q = -r; q <= r; q++) sum += mid[i + T * Math.max(0, Math.min(T - 1, j + q))]; out[i + T * j] = sum / (2 * r + 1) }
      return out
    }
    struck = { hard, bevel: blur(hard, 2), round: blur(blur(hard, 5), 5) }
  }
  const cell = (x: number, y: number) => Math.max(0, Math.min(T - 1, Math.floor((x + 1) / 2 * T))) + T * Math.max(0, Math.min(T - 1, Math.floor((y + 1) / 2 * T)))
  const loop = Array.from({ length: 72 }, (_, i) => { const a = (i / 72) * Math.PI * 2, k = 1 / (1 + Math.sin(a) ** 2); return [Math.cos(a) * k, Math.sin(a) * Math.cos(a) * k * 1.25] })
  const seg = (x: number, y: number, a: number, b: number, c: number, d: number) => { const ux = c - a, uy = d - b, t = clamp(((x - a) * ux + (y - b) * uy) / (ux * ux + uy * uy)); return Math.hypot(x - a - ux * t, y - b - uy * t) }
  const infinity = (x: number, y: number, k: number) => { let d = 9; x /= k; y /= k; if (Math.abs(x) < 1.4 && Math.abs(y) < 0.8) for (let i = 0; i < 72; i++) { const q = loop[(i + 1) % 72]; d = Math.min(d, seg(x, y, loop[i][0], loop[i][1], q[0], q[1])) } return d * k }
  const box = (x: number, y: number, w: number, h: number, r: number) => { const a = Math.abs(x) - w + r, b = Math.abs(y) - h + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(0, Math.max(a, b)) - r }
  const arrow = (x: number, y: number) => { const a = Math.abs(x); return Math.min(Math.max(a * 0.78 + (y - 0.60) * 0.625, 0.03 - y), Math.max(a - 0.175, y - 0.05, -0.56 - y)) }
  const digit = (x: number, y: number, on: string) => { const S: Record<string, number[]> = { a: [-1, 2, 1, 2], b: [1, 2, 1, 0], c: [1, 0, 1, -2], d: [-1, -2, 1, -2], e: [-1, 0, -1, -2], f: [-1, 2, -1, 0], g: [-1, 0, 1, 0] }; return Math.min(...[...on].map(k => seg(x, y, S[k][0], S[k][1], S[k][2], S[k][3]))) }
  type Spot = [height: number, paint: number, shade: number]
  const e = 2.2 / T
  const DRAW: ((x: number, y: number) => Spot)[] = [
    (x, y) => {                                                            // the coin: the mark stands proud of a dished field, beads inside the rim
      const r = Math.hypot(x, y), a = Math.atan2(y, x), bead = Math.hypot((((a / Math.PI) * 24 + 48) % 1 - 0.5) * r * 0.1309, r - 0.835)
      if (struck) {                                                        // COZMC's pixel infinity, struck from the icon's picture
        const i = cell(x, y), up = smooth(0.18, 0.82, struck.bevel[i]), near = smooth(0.04, 0.45, struck.round[i])
        const rays = 0.002 * Math.sin(a * 60) * smooth(0.45, 0.7, r) * smooth(0.79, 0.74, r) * (1 - near)
        return [0.100 * up + 0.022 * Math.sqrt(clamp(1 - (bead / 0.042) ** 2)) + rays - 0.03 * r * r, smooth(0.45, 0.8, struck.bevel[i]), (1 - 0.62 * near * (1 - up) * smooth(0.95, 0.88, r)) * (1 - 0.30 * up * (1 - struck.hard[i]))]
      }
      const d = infinity(x, y, 0.56), up = Math.sqrt(clamp(1 - (d / 0.125) ** 2))
      const rays = 0.002 * Math.sin(a * 60) * smooth(0.45, 0.7, r) * smooth(0.79, 0.74, r) * smooth(0.10, 0.2, d)
      return [0.105 * up ** 0.7 + 0.022 * Math.sqrt(clamp(1 - (bead / 0.042) ** 2)) + rays - 0.03 * r * r, smooth(0.125, 0.085, d), (1 - 0.66 * smooth(0.10, 0.135, d) * smooth(0.95, 0.88, r)) * (1 - 0.45 * smooth(0.24, 0.12, d) * smooth(0.09, 0.13, d))]
    },
    (x, y) => {                                                            // the can's front: a sunk panel, two crossed ribs, a round boss; the painted arrow
      const sunk = box(x, y, 0.84, 0.84, 0.22), rib = Math.min(Math.abs(x - y), Math.abs(x + y)) * 0.7071, boss = Math.hypot(x, y) - 0.60, k = Math.min(rib, boss - 0.02)
      const inside = smooth(0.03, -0.05, sunk), up = smooth(0.12, 0.05, k), ar = arrow(x, y)
      return [-0.10 * inside + 0.10 * inside * up, smooth(e, -e, ar), 1 - 0.42 * inside * (1 - up) - 0.25 * smooth(0.05, 0, Math.abs(sunk + 0.03))]
    },
    (x, y) => {                                                            // the stencil: the mark over a number
      const top = infinity(x, y - 0.40, 0.62) - 0.085
      const n = Math.min(digit((x + 0.52) / 0.15, (y + 0.52) / 0.15, 'abcdef'), digit((x - 0.0) / 0.15, (y + 0.52) / 0.15, 'abc'), digit((x - 0.52) / 0.15, (y + 0.52) / 0.15, 'abgcd')) * 0.15 - 0.052
      return [0, smooth(e, -e, Math.min(top, n)), 1]
    },
    (x, y) => {                                                            // a hatch: a raised lid on eight bolts, cooling slots
      const lid = box(x, y, 0.86, 0.86, 0.16), near = Math.min(...[-0.68, 0, 0.68].flatMap(u => [-0.68, 0, 0.68].map(v => (u || v ? Math.hypot(x - u, y - v) : 9)))), slot = Math.abs(y) < 0.44 ? Math.max(Math.abs((((y + 0.44) / 0.176) % 1) - 0.5) * 0.176 - 0.045, Math.abs(x) - 0.46) : 9
      return [0.05 * smooth(0.03, -0.03, lid) + 0.05 * smooth(0.085, 0.06, near) - 0.07 * smooth(0.02, -0.02, slot), 0, 1 - 0.55 * smooth(0.06, 0, Math.abs(lid)) - 0.4 * smooth(0.14, 0.08, near) * smooth(0.06, 0.09, near) - 0.7 * smooth(0.02, -0.015, slot)]
    },
  ]
  DRAW.forEach((draw, t) => {
    const all = Array.from({ length: T * T }, (_, i) => draw(((i % T) + 0.5) / T * 2 - 1, (Math.floor(i / T) + 0.5) / T * 2 - 1)), h = (x: number, y: number) => all[Math.max(0, Math.min(T - 1, x)) + T * Math.max(0, Math.min(T - 1, y))][0]
    for (let y = 0; y < T; y++) for (let x = 0; x < T; x++) {
      const o = 4 * ((t & 1) * T + x + N * ((t >> 1) * T + y)), [, paint, shade] = all[x + T * y], byte = (v: number) => Math.round(clamp(v) * 255)
      data[o] = byte(paint); data[o + 1] = byte(shade); data[o + 2] = byte(0.5 + (h(x + 1, y) - h(x - 1, y)) * T * 0.0625); data[o + 3] = byte(0.5 + (h(x, y + 1) - h(x, y - 1)) * T * 0.0625)      // half the slope, over ±2
    }
  })
  return data
}

const WORN_VERT = /* glsl */`
attribute vec4 finish, mark; attribute vec3 wear;
varying vec4 vFinish, vMark; varying vec3 vWear, vAt, vFace; varying vec2 vUpH; flat varying mat3 vTurn;`
const WORN_BEGIN = /* glsl */`
#include <begin_vertex>
vFinish = finish; vMark = mark; vWear = wear; vAt = position; vFace = normal;
mat3 inWorld = mat3(modelMatrix);
#ifdef USE_INSTANCING
  inWorld = inWorld * mat3(instanceMatrix); vTurn = normalMatrix * mat3(instanceMatrix);
#else
  vTurn = normalMatrix;
#endif
vUpH.x = normalize(inWorld * normal).y;
#ifdef USE_INSTANCING
  vUpH.y = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;
#else
  vUpH.y = (modelMatrix * vec4(position, 1.0)).y;
#endif`
const WORN_FRAG = /* glsl */`
uniform highp sampler3D uGrain; uniform sampler2D uMarks, uBrand; uniform float uCharge;
varying vec4 vFinish, vMark; varying vec3 vWear, vAt, vFace; varying vec2 vUpH; flat varying mat3 vTurn;
float wRough, wMetal; vec3 wGlow, wSlope;
${FOIL_GLSL}`
const WORN_COLOR = /* glsl */`
#include <color_fragment>
{
  vec4 far = texture(uGrain, vAt * 0.043 + 0.17), mid = texture(uGrain, vAt * 0.151 + 0.31), near = texture(uGrain, vAt * 0.47), small = texture(uGrain, vAt * 1.13), fine = texture(uGrain, vAt * 2.9), cut = texture(uGrain, vAt.yzx * vec3(0.05, 1.3, 0.21));
  vec3 face = normalize(vFace); float px = max(length(fwidth(vAt)), 1e-4), bend = min(length(fwidth(face)) / px, 9.0);      // how sharply the surface turns here: a bevel, a rim
  vec3 paint = diffuseColor.rgb, slope = ((far.yzw - 0.5) * 0.5 + (mid.yzw - 0.5) * 0.9 + (near.yzw - 0.5) * 0.7) * vFinish.w;
  float kind = vMark.w, charged = 0.0; vec3 printed = vec3(0.0); wMetal = vFinish.y; vec2 markDx = dFdx(vMark.xy), markDy = dFdy(vMark.xy);      // asked here, where every pixel comes by
  paint *= 0.74 + 0.52 * mix(far.x, mid.x, 0.45);                          // no large area of one flat colour
  if (kind > 0.5 && kind < 3.5) {
    vec4 m = texture(uMarks, vMark.xy); vec2 s = (m.zw - 0.5) * 4.0 * vMark.z;
    slope += vec3(s, 0.0); paint *= m.y;
    float worn_ = m.x * smoothstep(0.16, 0.30, mid.x * 0.5 + near.x * 0.5);
    if (kind > 1.5) { paint = mix(paint, (kind < 2.5 ? vec3(0.92, 0.55, 0.05) : vec3(0.60, 0.60, 0.55)) * (0.72 + 0.5 * mid.x) * m.y, worn_); }
  } else if (kind > 3.5 && kind < 4.5) {
    float u = vMark.x, w = fwidth(u) + 0.02, k = smoothstep(0.25 - w, 0.25 + w, abs(fract(u) - 0.5)); paint = mix(vec3(0.62, 0.34, 0.02), vec3(0.014), k) * (0.75 + 0.5 * mid.x);
  } else if (kind > 4.5 && kind < 5.5) {
    float u = vAt.y * vMark.z, clear_ = 1.0 - smoothstep(0.25, 0.6, fwidth(u)); slope.y += cos(u * 6.2831853) * 0.9 * clear_; paint *= 1.0 - 0.45 * clear_ * (0.5 - 0.5 * sin(u * 6.2831853));
    charged = mix(0.5, 0.5 - 0.5 * sin(u * 6.2831853), clear_);                     // between the windings, where a coil's charge shows
  } else if (kind > 5.5 && kind < 6.5) {
    float u = atan(vAt.y, vAt.x) / 6.2831853 * vMark.z, clear_ = 1.0 - smoothstep(0.25, 0.7, vMark.z / 19.0 * px); slope += vec3(-vAt.y, vAt.x, 0.0) * 0.33 * cos(u * 6.2831853) * clear_; paint *= 1.0 - 0.35 * clear_ * (0.5 + 0.5 * sin(u * 6.2831853));
  } else if (kind > 6.5 && kind < 7.5) {
    vec2 u = vMark.xy, w = fwidth(u), g = abs(fract(u) - 0.5) * 2.0; float clear_ = 1.0 - smoothstep(0.35, 0.9, max(w.x, w.y)); g = smoothstep(vec2(0.35), vec2(0.65), g);
    float web = max(g.x, g.y); paint *= mix(0.72, 0.10 + 1.0 * web, clear_); wGlow = vec3(0.0);
  }
  float shiny = kind > 0.5 && kind < 1.5 ? texture(uMarks, vMark.xy).x : 0.0;      // a coin's mark is polished by hands, the field round it is not
  paint *= 1.0 + 0.30 * shiny; float rough = vFinish.x * (0.78 + 0.5 * mid.x) * (1.0 - 0.35 * shiny), scratch = smoothstep(0.045, 0.0, abs(cut.x - 0.5)) * smoothstep(0.35, 0.65, far.x + 0.3 * near.x);
  // paint worn through: at edges first, then in scuffs, with a dark ring of primer round the bare steel
  float chip = vWear.x, tatty = mid.x * 0.26 + near.x * 0.24 + small.x * 0.27 + fine.x * 0.23 + 0.27 * smoothstep(2.2, 5.5, bend) + 0.10 * scratch - (0.98 - 0.55 * chip), soft = 0.02 + 0.10 * min(px, 1.0), bare = chip > 0.0 ? smoothstep(0.0, soft, tatty) : 0.0, ring = chip > 0.0 ? smoothstep(-0.03 - soft, 0.0, tatty) : 0.0;
  paint = mix(paint, paint * 0.50 + vec3(0.010, 0.008, 0.007), ring); paint = mix(paint, vec3(0.31, 0.305, 0.30) * (0.55 + 0.7 * near.x), bare); wMetal = mix(wMetal, 0.8, bare); rough = mix(rough, 0.46, bare);
  slope += (near.yzw - 0.5) * 0.8 * ring * (1.0 - bare);
  rough *= 1.0 - 0.22 * scratch * step(0.3, wMetal + chip); paint *= 1.0 + 0.35 * scratch * (wMetal + chip) - 0.10 * (1.0 - near.x);
  // moon dust: on what faces up, and thick near the ground
  float low = exp(-max(vUpH.y, 0.0) * 0.42), lies = vWear.y * smoothstep(0.42, 1.05, vUpH.x * 0.62 + (mid.x - 0.5) * 0.75 + (near.x - 0.5) * 0.35 + 0.85 * low + 0.10);
  paint = mix(paint, vec3(0.215, 0.205, 0.195) * (0.75 + 0.5 * near.x), lies * 0.88); wMetal *= 1.0 - lies; rough = mix(rough, 0.97, lies); slope *= 1.0 - 0.4 * lies;
  // cracks that glow, hotter inside
  float crack = vWear.z > 0.0 ? smoothstep(0.045, 0.0, abs(mid.x - 0.5) * (0.5 + 1.2 * near.x)) * smoothstep(0.42, 0.80, far.x * 0.7 + 0.4 * small.x + 0.12 * vWear.z) : 0.0;
  if (kind > 7.5) {                                                         // COZMC's icon, printed: the picture's own colours where it has any, the black surface elsewhere. Dust lies on it; nothing chips it
    vec2 q = vMark.xy, e = max(abs(markDx) + abs(markDy), 1e-5), in_ = clamp((0.5 - abs(q - 0.5)) / e + 0.5, 0.0, 1.0); vec3 ink = textureGrad(uBrand, q, markDx, markDy).rgb * in_.x * in_.y;
    paint = mix(paint, ink, smoothstep(0.004, 0.05, max(ink.r, max(ink.g, ink.b))) * (1.0 - 0.6 * lies)); printed = ink * vMark.z * (1.0 - 0.6 * lies);
  }
  // embers: the brand's fire deep in a crack, its ember where it is hottest
  wGlow = max(vFinish.z, 0.0) * paint * (1.0 + 3.5 * shiny) + crack * vWear.z * mix(${glsl(BRAND.fire, 0.75)}, ${glsl(BRAND.ember, 1.5)}, crack * crack) + uCharge * charged * ${glsl(BRAND.phosphor, 0.8)} + printed;
  wRough = clamp(rough, 0.16, 1.0); wSlope = slope - face * dot(slope, face); diffuseColor.rgb = paint;
  if (vWear.z < 0.0) {                                                      // holographic foil: a thin film over the metal. Its colour comes from the angle to the eye, so it runs through the foil as the thing turns
    vec3 n_ = normalize(normalize(vNormal) - vTurn * wSlope); float facing = abs(dot(n_, normalize(vViewPosition))), much = -vWear.z * (kind > 0.5 && kind < 1.5 ? 0.30 + 0.70 * shiny : 1.0);
    vec3 film = cozmcFoil(1.25 * n_.x + 0.45 * n_.y + 0.8 * (1.0 - facing) + 0.05 * (vAt.x - vAt.y));
    diffuseColor.rgb = mix(paint, film * (0.84 + 0.50 * shiny), much); wGlow = max(vFinish.z, 0.0) * diffuseColor.rgb * (1.0 + 3.5 * shiny); wRough *= 1.0 - 0.2 * much;
  }
}`
interface Shop {
  solid: MeshStandardMaterial; many: MeshStandardMaterial; bendy: MeshStandardMaterial; grain: Data3DTexture; marks: DataTexture
  /** 0 to 1: how far the gun is charged. The coils' windings glow with it. */
  charge: { value: number }
  /** Once a picture: the icon may have come since. */
  refresh(): void
  dispose(): void
}
const shops = new WeakMap<Materials, Shop>()
/** The worn material and its two pictures, made once and shared by the cannon, the helpers and the debris. `many` is for instanced meshes, `bendy` for morphing ones: one material for all would make three look its shader up again every picture.
    `brand`: COZMC's marks. The icon is printed where a shape asks for Mark 'brand', and the coin's mark is struck from its pixels if they are there when the first part asks for the workshop. */
export function workshop(mats: Materials, brand?: BrandArt): Shop {
  const had = shops.get(mats); if (had) return had
  const grain = grainCloud(), marks = marksPicture(brand ? markPixels(brand, 'icon') : null), base = mats.surface({ color: '#ffffff', rough: 1, metal: 1, vertexColors: true }), key = base.customProgramCacheKey(), uGrain = { value: grain }, uMarks = { value: marks }
  const none = noMark(), uBrand = { value: brand?.texture('icon') ?? none as Texture }, uCharge = { value: 0 }
  const make = () => {
    const m = base.clone(); m.envMapIntensity = base.envMapIntensity
    m.onBeforeCompile = (s, r) => {
      base.onBeforeCompile.call(base, s, r)
      s.uniforms.uGrain = uGrain; s.uniforms.uMarks = uMarks; s.uniforms.uBrand = uBrand; s.uniforms.uCharge = uCharge
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + WORN_VERT).replace('#include <begin_vertex>', WORN_BEGIN)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>' + WORN_FRAG).replace('#include <color_fragment>', WORN_COLOR)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = wRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = wMetal;')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal - vTurn * wSlope);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += wGlow;')
        .replace('#include <opaque_fragment>', 'if (vFinish.z < -0.5) outgoingLight = vColor.rgb;\n#include <opaque_fragment>')
    }
    m.customProgramCacheKey = () => key + '|worn'
    return m
  }
  const shop: Shop = {
    solid: make(), many: make(), bendy: make(), grain, marks, charge: uCharge,
    refresh() { uBrand.value = brand?.texture('icon') ?? none },
    dispose() { for (const o of [shop.solid, shop.many, shop.bendy, grain, marks, none]) o.dispose(); shops.delete(mats) },
  }
  shops.set(mats, shop)
  return shop
}

/* ---------------- models ---------------- */
const RED: Dress = { c: '#7d1710', r: 0.55, chip: 0.56, bump: 0.35, dust: 0.75 }, ZINC: Dress = { c: '#8b9096', r: 0.42, m: 0.85, bump: 0.35, dust: 0.5 }, DARK: Dress = { c: '#3b3d42', r: 0.5, m: 0.7, bump: 0.4, dust: 0.6 }, RUBBER: Dress = { c: '#17181a', r: 0.82, bump: 0.4, dust: 0.8 }

/** A pressed steel fuel can: two halves welded at a seam, crossed ribs, three carrying bars, a hinged cap with its lever. 9.6 wide, 10 high. */
function canModel(hi: boolean) {
  const n = hi ? 5 : 2, tile = tileAt(1, 9.3, 8.5, 0, 4.2), front = plate(rounded(9.2, 8.3, 1.15, n, 0, 4.2), 5.6, hi ? 0.5 : 0.45, [], false), list = [
    dress(front, RED, undefined, { kind: 'gold', relief: 1.15, at: tile }),
    dress(plate(rounded(9.65, 8.7, 1.3, n, 0, 4.36), 0.3, 0.08), RED),                                   // the welded seam
  ]
  // the painted side can only lie on what looks at us: everything else keeps its corner of the picture, where there is no paint
  const m = front.attributes.mark, nz = front.attributes.normal; for (let i = 0; i < m.count; i++) if (nz.getZ(i) < 0.9) m.setXYZW(i, 0, 0, 0, 0)
  for (const z of [-1.5, 0, 1.5]) list.push(dress(bar([[-3.7, 8.1, z], [-3.55, 9.25, z], [-2.9, 9.55, z], [0.2, 9.55, z], [0.85, 9.25, z], [1, 8.1, z]], z ? 0.27 : 0.3, hi ? 14 : 8, hi ? 7 : 4), RED))
  const neck = [
    dress(spin([[1.5, -0.3], [1.25, 0.25], [1.05, 0.3], [1.05, 0.95]], hi ? 18 : 10, 0.08), RED), dress(spin([[1.02, 0.95], [1.38, 0.95], [1.38, 1.5], [1.1, 1.72], [0, 1.72]], hi ? 18 : 10, 0.1), ZINC),
    dress(plate(rounded(0.55, 1.9, 0.2, 1), 0.22, 0.05).rotateX(-1.35).translate(0, 1.55, 1.05), ZINC), dress(block(0.5, 1.1, 0.25, 0.06).translate(0, 0.75, 1.42), ZINC), dress(block(2.1, 0.3, 0.3, 0.08).translate(0, 0.35, 1.3), ZINC),
  ]
  list.push(...neck.map(g => g.rotateZ(-0.32).translate(3, 8.35, 0)))
  list.push(dress(block(0.95, 0.5, 0.5, 0.1).translate(-3.35, 7.72, 2.95), DARK), dress(block(0.62, 0.24, 0.2, 0.05).translate(-3.35, 7.74, 3.2), { c: BRAND.ember, r: 0.4, g: 2.6, dust: 0 }))      // its small light: the brand's ember
  return weld(list, 0.45, 0.75, 0)
}
/** A torn, bent piece of sheet about `s` across. */
function shard(s: number, seed: number, across = 4): BufferGeometry {
  const n = across, pos: number[] = [], idx: number[] = [], w = n + 1
  for (const back of [0, 1]) for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const u = i / n - 0.5, v = j / n - 0.5, k = j * w + i, edge = i % n && j % n ? 0 : 1, bendy = Math.sin(u * 3 + seed) * 0.35 + Math.abs(v + u * 0.4 - 0.1) * 0.55 + u * u * 1.1 + (chance(seed * 7 + k) - 0.5) * 0.16
    pos.push((u * (1.25 + 0.4 * chance(seed)) + edge * (chance(seed + k) - 0.5) * 0.3) * s, (v * (0.7 + 0.5 * chance(seed + 3)) + edge * (chance(seed + k + 50) - 0.5) * 0.3) * s, bendy * s - back * 0.10)
  }
  for (const back of [0, 1]) for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = back * w * w + j * w + i, b = a + 1, c = a + w, d = c + 1; idx.push(...(back ? [a, d, b, a, c, d] : [a, b, d, a, d, c])) }
  const flat = new BufferGeometry(); flat.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); flat.setIndex(idx)
  const g = toCreasedNormals(flat, 1.3); flat.dispose()
  return g
}
const BURNT: Dress = { c: '#1d1816', r: 0.6, m: 0.7, chip: 0.45, bump: 0.7, dust: 0.35 }
/** The piece of a can that flies about when one blows (fx.ts). */
export const debrisModel = () => weld([dress(shard(1.7, 11, 3), BURNT)], 0.5, 0)
/** What is left of a can: the blown-out bottom, still standing in its own tears, and torn sheet round it. */
function wreckModel(hi: boolean) {
  const n = hi ? 9 : 5, pos: number[] = [], idx: number[] = [], around = hi ? 96 : 48, up = hi ? 6 : 4, tear = around / 24
  for (let j = 0; j <= up; j++) for (let i = 0; i <= around; i++) {        // the lower walls, peeled outward and torn to a ragged edge
    const a = (i / around) * Math.PI * 2, q = i % around, c = Math.cos(a), s = Math.sin(a), k = 1 / Math.pow(Math.abs(c) ** 5 + Math.abs(s) ** 5, 0.2), tall = 0.7 + 1.9 * (0.5 + 0.5 * Math.sin(a * 3 + 1) * Math.cos(a * 5 + 2)) + 1.1 * chance(Math.floor(q / tear) * 3 + 1) ** 2 * (0.45 + 0.55 * Math.abs(Math.sin((q / tear) * Math.PI))) + 0.45 * chance(q * 5 + 2) ** 2, v = j / up, out = 1 + 0.42 * v * v * (0.4 + chance(Math.floor(q / tear / 2) + 9))
    pos.push(c * k * 4.4 * out, 0.02 + v * tall, s * k * 2.6 * out + 0.2)
    if (j < up && i < around) { const p = j * (around + 1) + i; idx.push(p, p + around + 1, p + around + 2, p, p + around + 2, p + 1, p, p + around + 2, p + around + 1, p, p + 1, p + around + 2) }
  }
  const wall = new BufferGeometry(); wall.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); wall.setIndex(idx)
  const crisp = toCreasedNormals(wall, 1.5); wall.dispose()
  const list = [dress(crisp, { ...BURNT, c: '#2a1613' }, (_x, y) => 0.55 + 0.35 * y)]
  for (let i = 0; i < 5; i++) list.push(dress(shard(1.5 + 1.2 * chance(i), i * 5 + 2, n).rotateX(-1.1 + chance(i + 3)).rotateY(chance(i + 5) * 6).translate([-6.6, -5, 5.6, 7, 2.5][i], 0.55, (chance(i + 7) - 0.3) * 4), i % 2 ? BURNT : { ...BURNT, c: '#45160f' }))
  list.push(dress(spin([[0, -0.3], [1.38, -0.3], [1.38, 0.25], [1.1, 0.45], [0, 0.45]], hi ? 24 : 14, 0.1).rotateX(0.7).translate(-3.6, 1, 4.2), { ...ZINC, c: '#4c4a49', r: 0.6 }))      // the cap
  return weld(list, 0.5, 0.8, 0)
}

const CARBON: Dress = { c: '#1d1f24', r: 0.34, m: 0.2, bump: 0.12, chip: 0.1, dust: 0.3 }, SPRING: Dress = { c: '#a4aab0', r: 0.3, m: 0.9, bump: 0.1, dust: 0.2 }, CYAN: Dress = { c: BRAND.cyan, r: 0.4, g: 1.5, dust: 0 }
/** A bounce rig: a carbon frame on steel coils, webbing stretched across it and lit from below. `down` 0 to 1: how far the landing has pushed it. The same corners either way, so one can morph into the other. */
function padShape(hi: boolean, down: number) {
  const top = 4.05 - down * 2.5, foot = 0.75, tilt = 0.06, list: BufferGeometry[] = []
  const lift = (g: BufferGeometry) => g.rotateX(tilt).translate(0, top - 0.5, 0)
  // the frame that moves: two long tubes, two short, cast corners
  for (const z of [5.6, -5.6]) list.push(lift(dress(spin([[0.52, -8.6], [0.52, 8.6]], hi ? 12 : 7).rotateZ(Math.PI / 2).translate(0, 0, z), CARBON)))
  for (const s of [-1, 1]) {
    list.push(lift(dress(spin([[0.52, -4.7], [0.52, 4.7]], hi ? 12 : 7).rotateX(Math.PI / 2).translate(s * 9.35, 0, 0), CARBON)))
    for (const z of [5.6, -5.6]) list.push(lift(dress(plate(rounded(1.5, 1.22, 0.28, 1), 1.5, 0.12).translate(s * 9.1, 0, z), { ...ZINC, dust: 0.12, bump: 0.15 })))
  }
  // the webbing sags to the middle, further when it is hit; short springs lace it to the frame
  const web = new PlaneGeometry(16.4, 9.2, hi ? 16 : 8, hi ? 6 : 3).rotateX(-Math.PI / 2), p = web.attributes.position
  for (let i = 0; i < p.count; i++) { const u = p.getX(i) / 8.2, v = p.getZ(i) / 4.6; p.setY(i, 0.22 - (0.35 - 0.1 * down) * (1 - u * u) * (1 - v * v)) }
  web.computeVertexNormals()
  list.push(lift(dress(web, { c: '#12718f', r: 0.62, g: 0.75, bump: 0.15, dust: 0 }, (x, _y, z) => 0.55 + 0.75 * Math.max(Math.abs(x) / 8.2, Math.abs(z) / 4.6) ** 6, { kind: 'weave', at: (x, _y, z) => [x * 0.8, z * 0.6] })))
  for (const z of [4.72, -4.72]) list.push(lift(dress(block(16.6, 0.2, 0.34, 0.06).translate(0, 0.24, z), CYAN)))                    // the lit hem
  for (let i = 0; i < (hi ? 11 : 0); i++) list.push(lift(dress(spin([[0.2, -0.45], [0.2, 0.45]], 5).rotateX(Math.PI / 2).translate(-7.5 + i * 1.5, 0.22, 5.05), SPRING)))
  list.push(lift(dress(block(5.6, 0.34, 0.14, 0.05).translate(0, 0.02, 6.1), CYAN)))                                                // a bar of light on the front tube
  // steel coils between frame and skid, and the rods that guide them
  const reach = Math.max(0.25, top - 1.0 - foot), turns = 3.5, steps = hi ? 30 : 15
  for (const [x, z] of [[-6.4, 4.3], [0, 4.3], [6.4, 4.3], [-6.4, -4.3], [6.4, -4.3]]) {
    if (!hi && z < 0) continue
    list.push(dress(bar(Array.from({ length: steps + 1 }, (_, i) => { const a = (i / steps) * Math.PI * 2 * turns; return [x + Math.cos(a) * 0.98, foot + 0.05 + (i / steps) * reach, z + Math.sin(a) * 0.98] as Point }), 0.2, steps, hi ? 5 : 3), SPRING))
    list.push(dress(spin([[0.32, foot - 0.2], [0.32, foot + reach + 0.2]], 6).translate(x, 0, z), DARK))
    list.push(dress(spin([[1.35, 0], [1.35, 0.28], [0, 0.28]], hi ? 14 : 8, 0.08).translate(x, foot - 0.08, z), ZINC))
  }
  // the skid on the ground
  for (const z of hi ? [4.3, -4.3] : [4.3]) list.push(dress(plate([[-9.7, 0.05], [9.7, 0.05], [9.9, 0.3], [9.1, 0.72], [-9.1, 0.72], [-9.9, 0.3]], 2.3, 0.1).translate(0, 0, z), CARBON))
  for (const s of [-1, 1]) list.push(dress(block(1.5, 0.5, 9, 0.1).translate(s * 7.9, 0.42, 0), DARK), dress(block(1.7, 0.42, 0.1, 0.03, true).translate(s * 8, 0.42, 5.5), { c: '#ffffff', r: 0.6, dust: 0.6 }, undefined, { kind: 'stripes', at: (x, y) => [(x + y) * 1.5, 0] }))
  return weld(list, 0.6, down ? 0 : 0.75, 0)
}
function padModel(hi: boolean) {
  const g = padShape(hi, 0), low = padShape(hi, 1), a = g.attributes.position.array, b = low.attributes.position.array
  g.morphAttributes.position = [new BufferAttribute(new Float32Array(a.length).map((_, i) => b[i] - a[i]), 3)]; g.morphTargetsRelative = true
  low.dispose()
  return g
}

/** A log: knotty, not quite round, its bark burnt into plates that the grain picks out. */
function log(a: Point, b: Point, r: number, seed: number, hi: boolean, d: Dress): BufferGeometry[] {
  const A = new Vector3(...a), way = new Vector3(...b).sub(A), l = way.length(), sides = hi ? 14 : 8, rows = hi ? 9 : 5, pos: number[] = [], idx: number[] = [], w = sides + 1
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) {
    const v = j / rows, t = ((i % sides) / sides) * Math.PI * 2, k = r * (1 - 0.22 * v) * (0.86 + 0.24 * chance((i % sides) * 7 + (j >> 1) * 31 + seed) + 0.10 * Math.sin(t * 2 + seed) + 0.07 * Math.sin(v * 9 + seed + t))
    pos.push(Math.cos(t) * k + Math.sin(v * 3.1 + seed) * 0.35, v * l, Math.sin(t) * k + Math.sin(v * 4 + seed * 2) * 0.2)
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const p = j * w + i; idx.push(p, p + w + 1, p + 1, p, p + w, p + w + 1) }
  const rough = new BufferGeometry(); rough.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); rough.setIndex(idx)
  const g = toCreasedNormals(rough, 0.55); rough.dispose()
  const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), way.clone().normalize())
  const end = (v: number, up: number) => { const c = new CircleGeometry(r * (1 - 0.22 * v) * 0.93, sides).rotateX(up * -Math.PI / 2); return dress(c.translate(Math.sin(v * 3.1 + seed) * 0.35, v * l + up * 0.02, Math.sin(v * 4 + seed * 2) * 0.2), { ...d, c: '#3a2618', ember: (d.ember ?? 0) * 0.6 }) }
  return [dress(g, d), end(0, -1), end(1, 1)].map(o => o.applyQuaternion(turn).translate(...a))
}
const moonStone = (r: number, detail: number, seed: number) => stone(r, detail, seed, 0.26, 0.5)
function fireModel(hi: boolean, lit: boolean) {
  const n = hi ? 11 : 8, list: BufferGeometry[] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.35, x = Math.cos(a) * 5.9, z = Math.sin(a) * 4.3, r = 1.05 + chance(i * 3) * 0.75
    list.push(dress(moonStone(r, hi ? 2 : z > 0 ? 1 : 0, i * 13 + 5).scale(1.15, 0.85, 1).rotateY(i).translate(x, r * 0.5, z), { c: ['#6b6864', '#5a5855', '#7a756e'][i % 3], r: 0.95, bump: 1.7, dust: 0.75 }, (px, _y, pz) => { const q = Math.hypot(px, pz * 1.35); return q < 5.6 ? 0.30 + 0.5 * Math.max(0, (q - 4) / 1.6) : 1 }))      // sooted on the side of the fire
  }
  const CHAR: Dress = { c: '#20140d', r: 0.93, bump: 2.2, dust: lit ? 0.1 : 0.45, ember: lit ? 1.25 : 0.34 }
  list.push(
    ...log([-5.2, 0.7, 1.9], [2.6, 6.1, -0.9], 0.95, 3, hi, CHAR), ...log([5.4, 0.7, 1.5], [-2.2, 5.7, -1.1], 1.0, 8, hi, { ...CHAR, c: '#2b1a10' }), ...log([-3.2, 0.8, -2.6], [3.8, 4.4, 1.2], 0.85, 15, hi, CHAR),
    ...log([1.6, 0.6, 3.3], [-0.9, 6.6, -1.2], 0.8, 21, hi, { ...CHAR, c: '#301d11' }), ...log([-4.4, 0.75, 2.7], [4.1, 0.95, 2.4], 0.78, 27, hi, CHAR),
  )
  for (let i = 0; i < (hi ? 12 : 7); i++) list.push(dress(stone(0.5 + chance(i + 30) * 0.45, 0, i + 60, 0.25).translate((chance(i + 11) - 0.5) * 7, 0.4, (chance(i + 20) - 0.4) * 4.6), { c: '#1a0f0b', r: 1, bump: 1.5, dust: lit ? 0 : 0.3, ember: lit ? 2 : 0.6 }))
  return weld(list, 0.6, 0.85, 0)
}

/** Holographic foil on struck gold: the brand's gold under a thin film that runs through the foil's colours as the coin turns, strongest on the rim and on the raised mark.
    Only the face and the edge, since a coin's back is its face again (see coinTurn). The shape is the coin it always was. */
function coinModel(hi: boolean, lo: boolean) {
  const n = hi ? 48 : lo ? 14 : 22, G: Dress = { c: BRAND.gold, r: 0.32, m: 1, g: 0.15, bump: 0.16, dust: 0, foil: 0.9 }
  const face = spin([[2.66, 0.10], [0, 0.10]], n, 0.01), rim = spin([[2.98, 0.24], [2.94, 0.34], [2.72, 0.34], [2.62, 0.10]], n, 0.05), edge = spin([[2.9, -0.30], [3, -0.22], [3, 0.24], [2.94, 0.34]], n, 0.03)
  const flat = [face, rim, edge].map(g => g.rotateX(Math.PI / 2))
  return weld([dress(flat[0], G, undefined, { kind: 'relief', relief: 1.9, at: tileAt(0, 5.9) }), dress(flat[1], { ...G, r: 0.24, g: 0.42, foil: 0.8 }, (x, y) => 0.78 + 0.42 * Math.max(-0.6, (y - x) * 0.24)), dress(flat[2], { ...G, r: 0.36, foil: 0.45 }, undefined, { kind: 'reeds', relief: 72 })], 0.5, 0)
}

/** As they are planted on the Moon: a thin jointed pole, a rod along the top to hold the cloth out, and nylon still creased from its folds. The cloth is black, with COZMC's icon
    printed where the rod holds it flat; the flag of every 1000 m has a gold hem. Pole, size and place are the flags' own. */
function flagModel(hi: boolean, big: boolean, lo: boolean) {
  const w = 5.6, h = 3.5, nx = hi ? 22 : lo ? 8 : 12, ny = hi ? 12 : lo ? 5 : 6, hem = big ? 0.42 : 0
  /** A piece of the cloth, u0 to u1 across and v0 to v1 down (0 to 1), `a` by `b` squares, with the folds the whole cloth has. */
  const piece = (u0: number, u1: number, v0: number, v1: number, a: number, b: number, back: boolean) => {
    const g = new PlaneGeometry(1, 1, a, b), p = g.attributes.position
    for (let i = 0; i < p.count; i++) {
      const u = u0 + (p.getX(i) + 0.5) * (u1 - u0), v = v0 + (0.5 - p.getY(i)) * (v1 - v0), fold = (q: number, at: number, s: number) => s * Math.exp(-(((q - at) / 0.045) ** 2)), slack = v * (0.35 + 0.65 * u)
      p.setXYZ(i, 0.24 + u * w * (1 - 0.03 * v), 11.55 - v * h - 0.25 * v * u + 0.06 * Math.sin(u * 9) * v, 0.55 * slack * Math.sin(u * 7.5 + v * 1.5 + 0.6) + 0.20 * slack * Math.sin(u * 19 - v * 6) + 0.16 * v * Math.sin(u * 4 + v * 11) + fold(u, 0.34, 0.12) - fold(u, 0.67, 0.12) + fold(v, 0.5, 0.10))
    }
    if (back) g.index!.array.forEach((_, i, x) => { if (i % 3 === 0) { const q = x[i + 1]; x[i + 1] = x[i + 2]; x[i + 2] = q } })
    g.computeVertexNormals()
    return g
  }
  const hu = hem / w, hv = hem / h, NYLON: Dress = { c: '#060606', r: 0.8, bump: 0.7, dust: 0.1 }, HEM: Dress = { c: BRAND.gold, r: 0.62, m: 0.15, bump: 0.7, dust: 0.1, g: 0.14 }
  const cloth: BufferGeometry[] = []
  for (const back of [false, true]) {
    cloth.push(dress(piece(0, 1 - hu, 0, 1 - hv, nx, ny, back), NYLON, undefined, back ? undefined : { kind: 'brand', relief: 0.55, at: iconAt(3.0, 3.0, 9.95) }))      // a luminous print: the flags mark the distance, and must be found against dark hills
    if (big) cloth.push(dress(piece(0, 1, 1 - hv, 1, nx, 1, back), HEM), dress(piece(1 - hu, 1, 0, 1 - hv, 1, ny, back), HEM))
  }
  return weld([
    ...cloth,
    dress(spin([[0.2, 0], [0.2, 5.6], [0.24, 5.6], [0.24, 6.1], [0.17, 6.1], [0.17, 11.8], [0, 11.85]], hi ? 10 : 6, 0.03), ZINC), dress(spin([[0.09, 0], [0.09, w + 0.1], [0, w + 0.12]], hi ? 7 : 5, 0.02).rotateZ(-Math.PI / 2).translate(0.1, 11.62, 0), ZINC),
    dress(moonStone(1.25, hi ? 2 : 1, 5).scale(1.3, 0.36, 1).translate(0.2, 0.12, 0), { c: '#5b5855', r: 1, bump: 1.4, dust: 1 }),
  ], 0.5, 0.45, 0)
}
/** A coin seen from behind is a coin seen from the front turned half round, so it only ever turns from edge to edge; never quite edge-on. */
const coinTurn = (a: number) => { const h = a - Math.PI * Math.round(a / Math.PI); return Math.max(-1.37, Math.min(1.37, h)) }

/* Everything here is solid. Flames, smoke, sparks, scorch marks and halos are fx.ts's, which looks for the same objects. */
export const createHelpers: CreatePart = ({ scene, mats, rules, tier, brand }) => {
  const hi = tier.triangles > 30_000, lo = !tier.shadows, shop = workshop(mats, brand), { solid, many, bendy } = shop, shade = new MeshDepthMaterial()
  const can = canModel(hi), wreck = wreckModel(hi), pad = padModel(hi), fire = fireModel(hi, true), ash = fireModel(hi, false), coin = coinModel(hi, lo), flag = flagModel(hi, false, lo), gold = flagModel(hi, true, lo)

  const fuels = pool(16, () => subject(new Mesh(can, solid)), scene), spent = pool(16, () => subject(new Mesh(wreck, solid)), scene), pads = pool(16, () => subject(morphing(pad, bendy, shade)), scene)
  const fires = pool(16, () => subject(new Mesh(fire, solid)), scene), ashes = pool(16, () => subject(new Mesh(ash, solid)), scene), flags = pool(4, () => subject(new Mesh(flag, solid)), scene)
  const pools = [fuels, spent, pads, fires, ashes, flags]
  const coins = subject(new InstancedMesh(coin, many, 48), false), m = new Matrix4()
  coins.frustumCulled = false; coins.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(coins)

  return {
    update(f, w) {
      const calm = f.s.calm
      let n = 0
      shop.refresh()
      for (const p of pools) p.start()
      for (const o of w.visible) {
        if (o.kind === 'fuel') {
          const g = (o.used ? spent : fuels).take(); if (g) { g.position.set(X(o.x), 0, 0); g.rotation.y = o.used ? 0 : -0.30 }
          w.contact(o.x, o.used ? 1 : 3.5, 0, o.used ? 4 : 5)
        } else if (o.kind === 'pad') {
          const g = pads.take(), down = Math.max(0, Math.min(1, o.squash ?? 0)); if (!g) continue
          g.position.set(o.x, 0, 0); g.morphTargetInfluences![0] = down
          w.contact(o.x, 2, 0, 8)
        } else if (o.kind === 'fire') {
          const g = (o.used ? ashes : fires).take(); if (!g) continue
          if (o.used) pin(g, o.x, rules.GROUND, -10, f); else g.position.set(o.x, 0, 0)
          w.contact(o.x, 1.5, 0, 6)
        } else if (o.kind === 'coin' && !o.used && n < 48 && o.x > f.camX - 6 && o.x < f.camX + rules.W + 6 && o.y > f.camY - 6 && o.y < f.camY + rules.H + 6) coins.setMatrixAt(n++, m.makeRotationY(coinTurn(calm ? 0.35 : o.t * 5)).setPosition(o.x, Y(o.y), 0))
      }
      coins.visible = n > 0; coins.count = n; if (n) coins.instanceMatrix.needsUpdate = true
      const m0 = Math.floor((f.camX - rules.START_X) / rules.PX_PER_M / 100) * 100
      for (let d = Math.max(100, m0); d <= m0 + 300; d += 100) {
        const g = flags.take(); if (!g) break
        pin(g, rules.START_X + d * rules.PX_PER_M, 124, -26, f); g.geometry = d % 1000 ? flag : gold; w.contact(rules.START_X + d * rules.PX_PER_M, 1, -3, 1.6)
      }
      for (const p of pools) p.finish()
    },
    showAll() {
      pools.forEach((p, i) => { const o = p.all[0]; o.visible = true; o.position.set(20 + i * 28, 20, 0) })
      flags.all[1].visible = true; flags.all[1].geometry = gold; flags.all[1].position.set(180, 60, 0)
      coins.visible = true; coins.count = 1; coins.setMatrixAt(0, m.makeTranslation(180, 40, 0)); coins.instanceMatrix.needsUpdate = true
    },
    dispose() { for (const o of [can, wreck, pad, fire, ash, coin, flag, gold, shade, coins]) o.dispose(); shop.dispose() },
  }
}
