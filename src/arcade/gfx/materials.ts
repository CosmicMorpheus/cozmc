import {
  BufferAttribute, BufferGeometry, Color, CustomBlending, type Material, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, Plane, type Side, SrcAlphaFactor, type Texture, Vector2, Vector3,
  Vector4, type WebGLProgramParametersWithUniforms, ZeroFactor,
} from 'three'
import { type Painted, RECIPES, type SurfaceMap, sheetsOf } from './bakes'
import type { CreateMaterials, Detail, Surface } from './contract'

/* ============================================================
   REAL SURFACES. An object is built from shapes; each shape is told
   what it is made of (`dress`), the shapes become one geometry
   (`assemble`), and one shared material (`mats.real()`) draws them all:
     const g = assemble([dress(barrel, 'gunmetal'), dress(shield, 'paint', { color: '#5f7d45', wear: 0.6 }), dress(tyre, 'rubber')], { low: 3 })
     new Mesh(g, mats.real())
   Any mixture of surfaces is one draw call and one shader.
   assemble() also works out, from the shape alone: how far each spot is
   from a sharp outer edge (paint chips off there), from an inner corner
   (dirt collects there), and how hemmed in it is (soft shade).
   ============================================================ */
/** What a thing is made of: the map, the colour, and how it reacts to light. Lengths are world units; `size` is how much of the object one tile covers. */
interface Stuff { map: SurfaceMap; color: string; rough: number; metal?: number; normal?: number; size?: number; wear?: number; dust?: number; grime?: number }
const STUFF = {
  /** Woven pressure-suit nylon: folds, one taped and double-stitched seam per tile, running along u. */
  suit: { map: 'suit', color: '#d8d6d0', rough: 0.86, normal: 1, size: 7, wear: 0.15, dust: 0.3, grime: 0.8 },
  /** Plain cloth, straps, webbing, a flag. */
  cloth: { map: 'fabric', color: '#bdb8ac', rough: 0.88, normal: 1, size: 5, wear: 0.1, dust: 0.3, grime: 0.7 },
  /** The gold mirror of a sun visor. `film` adds the colours of a thin coating. */
  visorGold: { map: 'glass', color: '#e6b562', rough: 0.12, metal: 1, normal: 0.6, size: 12, dust: 0.12, grime: 0.3 },
  /** Dark glass with a cold mirror coating. */
  visorTint: { map: 'glass', color: '#3f5f86', rough: 0.13, metal: 0.92, normal: 0.6, size: 12, dust: 0.10, grime: 0.3 },
  /** Painted metal, chipped to bare metal at the edges. Any colour; muted ones look real. */
  paint: { map: 'metal', color: '#8a8c88', rough: 0.52, normal: 1, size: 9, wear: 0.5, dust: 0.3, grime: 0.8 },
  /** The same on built-up plates with gaps and flush screws: hulls, boxes, backpacks. */
  panel: { map: 'panel', color: '#b8b8b4', rough: 0.50, normal: 1, size: 14, wear: 0.4, dust: 0.28, grime: 0.8 },
  titanium: { map: 'titanium', color: '#a39c92', rough: 0.36, metal: 1, normal: 1, size: 9, wear: 0.4, dust: 0.2, grime: 0.7 },
  /** Bright bare metal: springs, rods, screws, cable ends. */
  steel: { map: 'titanium', color: '#b9bbbd', rough: 0.28, metal: 1, normal: 0.7, size: 9, wear: 0.4, dust: 0.15, grime: 0.8 },
  gunmetal: { map: 'gunmetal', color: '#4a4d52', rough: 0.44, metal: 0.95, normal: 1, size: 8, wear: 0.6, dust: 0.25, grime: 0.7 },
  rubber: { map: 'rubber', color: '#26262a', rough: 0.80, normal: 1, size: 6, wear: 0.4, dust: 0.45, grime: 0.5 },
  /** Crumpled metal-coated film: gold by default, silver with color '#c9c9cc'. */
  foil: { map: 'foil', color: '#e3ad5c', rough: 0.22, metal: 1, normal: 1.15, size: 8, dust: 0.03, grime: 0.3 },
  /** Four by four cells a tile. */
  cells: { map: 'cells', color: '#0c1a3e', rough: 0.22, metal: 0.35, normal: 1, size: 8, dust: 0.12, grime: 0.4 },
  carbon: { map: 'carbon', color: '#3a3c42', rough: 0.20, metal: 0.5, normal: 0.8, size: 5, wear: 0.2, dust: 0.12, grime: 0.6 },
  /** Struck gold: coins, medals. */
  gold: { map: 'gold', color: '#efc678', rough: 0.27, metal: 1, normal: 1, size: 7, wear: 0.5, dust: 0.05, grime: 1 },
  /** Burnt logs, grain along u. With `glow`, embers shine in the cracks in the colour given as `light`. */
  char: { map: 'bark', color: '#2b2522', rough: 0.92, normal: 1, size: 8, dust: 0.1, grime: 0.6 },
  /** Wet alien hide. */
  hide: { map: 'skin', color: '#8a4a50', rough: 0.30, normal: 1, size: 9, dust: 0, grime: 0.9 },
  /** Loose moon dust and soil. */
  regolith: { map: 'soil', color: '#77746f', rough: 1, normal: 1, size: 18, dust: 0, grime: 0.6 },
  /** Asteroids, boulders, moon stones. */
  rock: { map: 'rock', color: '#82786c', rough: 0.95, normal: 1, size: 13, wear: 0.35, dust: 0.45, grime: 0.6 },
  /** Dirty ice, for crusts and comets. */
  ice: { map: 'rock', color: '#b9d2e0', rough: 0.34, normal: 0.8, size: 8, wear: 0.3, dust: 0.15, grime: 0.5 },
  /** A lamp or lit panel: give it `glow`. */
  lamp: { map: 'glass', color: '#ffffff', rough: 0.3, normal: 0.3, size: 8, grime: 0 },
} satisfies Record<string, Stuff>
export type StuffName = keyof typeof STUFF

export interface Dress {
  color?: string; /** 0 mirror to 1 chalk */ rough?: number; metal?: number
  /** Relief: 1 as made, 0 smooth */ normal?: number
  /** World units one tile of the pattern covers: smaller is finer */ size?: number
  /** Worn edges and chips, 0 to 1 */ wear?: number; /** Moon dust on what looks up and what is low */ dust?: number; /** Dirt in the joints */ grime?: number
  /** Light of its own, in `light`'s colour (its own colour if left out), at most 3 */ glow?: number; light?: string
  /** Thin-film colours, 0 to 1 (visors) */ film?: number
  /** How the pattern lies: 'box' from six sides (default); 'x', 'y' or 'z' wrapped round that axis (tubes, limbs, barrels); 'keep' the shape's own uv times `repeat` */
  wrap?: 'box' | 'x' | 'y' | 'z' | 'keep'; repeat?: readonly [number, number]
  /** Turn the pattern a quarter (grain, seams) */ turn?: boolean
  /** Slide the pattern, in tiles, so that two like parts don't match */ shift?: readonly [number, number]
}
export interface RealOptions {
  /** World layer: weak surroundings, receives the shadow map, not cut off at the ground */ world?: boolean
  side?: Side
  /** A material of its own under this name, instead of the shared one: for morph targets, skinning, or a `patch` */ own?: string
  /** Change the shader further. Runs after this file's own changes; needs `own`. */ patch?: (shader: WebGLProgramParametersWithUniforms) => void
}
declare module './contract' {
  interface Materials {
    /** The one material for everything made with dress() and assemble(). Cached; call only while building. */
    real(o?: RealOptions): MeshStandardMaterial
  }
}

const v0 = new Vector3(), v1 = new Vector3(), v2 = new Vector3(), n0 = new Vector3()
/** Say what a shape is made of. Returns a new geometry with a corner per triangle corner (the old one is used up); move, turn or merge it freely afterwards. */
export function dress(from: BufferGeometry, name: StuffName, o: Dress = {}): BufferGeometry {
  const k: Stuff = STUFF[name], g = from.index ? from.toNonIndexed() : from, p = g.attributes.position, n = g.attributes.normal, count = p.count, size = o.size ?? k.size ?? 8
  if (g !== from) from.dispose()
  if (!n) throw new Error('dress() needs normals')
  const uv = new Float32Array(count * 2), color = new Float32Array(count * 3), stuff = new Float32Array(count * 4), worn = new Float32Array(count * 4), shine = new Float32Array(count * 4), own = g.attributes.uv
  const tone = new Color(o.color ?? k.color), light = new Color(o.light ?? o.color ?? k.color), wrap = o.wrap ?? 'box', [sx, sy] = o.shift ?? [0, 0], [ru, rv] = o.repeat ?? [1, 1], id = RECIPES[k.map].id
  let round = 1
  const axis = wrap === 'x' ? 0 : wrap === 'z' ? 2 : 1, a1 = (axis + 1) % 3, a2 = (axis + 2) % 3
  if (wrap !== 'box' && wrap !== 'keep') {                                // whole tiles round the middle, so there is no seam
    let r = 0
    for (let i = 0; i < count; i++) r += Math.hypot(p.getComponent(i, a1), p.getComponent(i, a2)) / count
    round = Math.max(1, Math.round((r * Math.PI * 2) / size))
  }
  for (let t = 0; t < count; t += 3) {
    let first = 0
    v0.fromBufferAttribute(p, t); v1.fromBufferAttribute(p, t + 1); v2.fromBufferAttribute(p, t + 2); n0.copy(v1).sub(v0).cross(v2.sub(v0))
    const ax = Math.abs(n0.x), ay = Math.abs(n0.y), az = Math.abs(n0.z), face = ax > ay && ax > az ? 0 : ay > az ? 1 : 2, sign = n0.getComponent(face) < 0 ? -1 : 1
    for (let i = t; i < t + 3; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let a: number, b: number
      if (wrap === 'keep') { a = own.getX(i) * ru; b = own.getY(i) * rv } else if (wrap === 'box') {
        a = (face === 0 ? -z * sign : face === 1 ? x : x * sign) / size; b = (face === 1 ? -z * sign : y) / size; a += face * 0.37; b += face * 0.21
      } else {
        a = Math.atan2(p.getComponent(i, a2), p.getComponent(i, a1)) / (Math.PI * 2)
        if (i === t) first = a; else a -= Math.round(a - first)
        a *= round; b = p.getComponent(i, axis) / size
        // caps, which look along the axis, take the pattern flat
        if (Math.abs(n0.getComponent(axis)) > 0.97 * n0.length()) { a = p.getComponent(i, a1) / size; b = p.getComponent(i, a2) / size }
      }
      uv[i * 2] = (o.turn ? b : a) + sx; uv[i * 2 + 1] = (o.turn ? a : b) + sy
      tone.toArray(color, i * 3)
      stuff.set([id, o.rough ?? k.rough, o.metal ?? k.metal ?? 0, o.normal ?? k.normal ?? 1], i * 4)
      worn.set([o.wear ?? k.wear ?? 0, o.dust ?? k.dust ?? 0, o.grime ?? k.grime ?? 0, o.film ?? 0], i * 4)
      shine.set([light.r, light.g, light.b, Math.min(3, o.glow ?? 0)], i * 4)
    }
  }
  for (const key of Object.keys(g.attributes)) if (key !== 'position' && key !== 'normal') g.deleteAttribute(key)
  g.morphAttributes = {}
  g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(color, 3))
  g.setAttribute('stuff', new BufferAttribute(stuff, 4)); g.setAttribute('worn', new BufferAttribute(worn, 4)); g.setAttribute('shine', new BufferAttribute(shine, 4))
  return g
}

const FAR = 100, SHARP = Math.cos((26 * Math.PI) / 180)
/** For every triangle, how far each corner is from its sharp sides: three numbers for outer edges, three for inner corners. The nearest is then exact everywhere inside. */
function edges(p: ArrayLike<number>, from: number, to: number, outer: Float32Array, inner: Float32Array) {
  const ids = new Map<string, number>(), at = (i: number) => {
    const key = `${Math.round(p[i * 3] * 500)},${Math.round(p[i * 3 + 1] * 500)},${Math.round(p[i * 3 + 2] * 500)}`; let id = ids.get(key)
    if (id == null) ids.set(key, id = ids.size)
    return id
  }
  const corner: number[] = [], normal: number[] = [], sides = new Map<number, number[]>()
  for (let i = from; i < to; i++) corner.push(at(i))
  const M = ids.size
  for (let t = from; t < to; t += 3) {
    v0.fromArray(p, t * 3); v1.fromArray(p, t * 3 + 3).sub(v0); v2.fromArray(p, t * 3 + 6).sub(v0); n0.crossVectors(v1, v2).normalize(); normal.push(n0.x, n0.y, n0.z)
    for (let e = 0; e < 3; e++) { const a = corner[t - from + ((e + 1) % 3)], b = corner[t - from + ((e + 2) % 3)], key = Math.min(a, b) * M + Math.max(a, b), s = sides.get(key); if (s) s.push(t + e); else sides.set(key, [t + e]) }
  }
  outer.fill(1 + FAR, from * 4, to * 4); inner.fill(1 + FAR, from * 4, to * 4)
  sides.forEach(list => {
    if (list.length !== 2) return
    const [a, b] = list, ta = Math.floor((a - from) / 3) * 3, tb = Math.floor((b - from) / 3) * 3, A = normal.slice(ta, ta + 3), B = normal.slice(tb, tb + 3), cos = A[0] * B[0] + A[1] * B[1] + A[2] * B[2]
    if (!(cos < SHARP)) return
    const far = (p[b * 3] - p[(from + ta + ((a - from + 1) % 3)) * 3]) * A[0] + (p[b * 3 + 1] - p[(from + ta + ((a - from + 1) % 3)) * 3 + 1]) * A[1] + (p[b * 3 + 2] - p[(from + ta + ((a - from + 1) % 3)) * 3 + 2]) * A[2]
    const into = far < 0 ? outer : inner, blunt = 1 / Math.min(1, 0.35 + (SHARP - cos) * 1.6)   // a blunt edge wears less: it counts as a little further off
    for (const i of list) {
      const t = from + Math.floor((i - from) / 3) * 3, e = i - t, q = (j: number, v: Vector3) => v.fromArray(p, (t + (j % 3)) * 3)
      q(e + 1, v0); q(e + 2, v1).sub(v0); q(e, v2).sub(v0)
      const tall = n0.crossVectors(v1, v2).length() / Math.max(1e-6, v1.length())
      for (let j = 0; j < 3; j++) into[(t + j) * 4 + e] = 1 + (j === e ? tall * blunt : 0)
    }
  })
}
/** How open each corner is, 0 to 1: short looks through a coarse block model of the whole object. */
function openness(p: ArrayLike<number>, n: ArrayLike<number>, count: number, fine = 34): Float32Array {
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]
  for (let i = 0; i < count * 3; i++) { const a = i % 3; lo[a] = Math.min(lo[a], p[i]); hi[a] = Math.max(hi[a], p[i]) }
  const cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], 1e-3) / fine, dim = lo.map((l, a) => Math.ceil((hi[a] - l) / cell) + 1), full = new Uint8Array(dim[0] * dim[1] * dim[2])
  const spot = (x: number, y: number, z: number) => { const a = Math.floor((x - lo[0]) / cell), b = Math.floor((y - lo[1]) / cell), c = Math.floor((z - lo[2]) / cell); return a < 0 || b < 0 || c < 0 || a >= dim[0] || b >= dim[1] || c >= dim[2] ? -1 : a + dim[0] * (b + dim[1] * c) }
  for (let t = 0; t < count; t += 3) {
    v0.fromArray(p, t * 3); v1.fromArray(p, t * 3 + 3).sub(v0); v2.fromArray(p, t * 3 + 6).sub(v0)
    const s = Math.min(64, Math.max(1, Math.ceil((Math.max(v1.length(), v2.length()) / cell) * 1.6)))
    for (let a = 0; a <= s; a++) for (let b = 0; a + b <= s; b++) { const c = spot(v0.x + (v1.x * a + v2.x * b) / s, v0.y + (v1.y * a + v2.y * b) / s, v0.z + (v1.z * a + v2.z * b) / s); if (c >= 0) full[c] = 1 }
  }
  const out = new Float32Array(count), seen = new Map<string, number>(), ways: number[][] = []
  for (let i = 0; i < 26; i++) { const y = 1 - (2 * i + 1) / 26, r = Math.sqrt(1 - y * y), a = i * 2.39996; ways.push([Math.cos(a) * r, y, Math.sin(a) * r]) }
  for (let i = 0; i < count; i++) {
    const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = n[i * 3], b = n[i * 3 + 1], c = n[i * 3 + 2], key = [x, y, z, a, b, c].map(v => Math.round(v * 40)).join()
    let k = seen.get(key)
    if (k == null) {
      let sum = 0, hit = 0
      for (const w of ways) {
        const f = w[0] * a + w[1] * b + w[2] * c
        if (f < 0.25) continue
        sum += f
        for (let s = 1; s <= 6; s++) { const d = cell * (0.4 + s), q = spot(x + a * cell * 1.3 + w[0] * d, y + b * cell * 1.3 + w[1] * d, z + c * cell * 1.3 + w[2] * d); if (q < 0) break; if (full[q]) { hit += f * (1 - (s - 1) / 7); break } }
      }
      seen.set(key, k = sum ? 1 - 0.9 * (hit / sum) : 1)
    }
    out[i] = k
  }
  return out
}
/** Dressed shapes, each already in its place, into one geometry (they are used up). `low`: dust also lies on the lowest so many units; `floor`: where that starts
    (the bottom of the object if left out); `shade`: 0 leaves out the soft shade between parts. */
export function assemble(list: readonly BufferGeometry[], o: { low?: number; floor?: number; shade?: number } = {}): BufferGeometry {
  const total = list.reduce((a, g) => a + g.attributes.position.count, 0), out = new BufferGeometry(), part = (key: string, n: number) => {
    const all = new Float32Array(total * n); let at = 0
    for (const g of list) { const a = g.attributes[key]; if (!a) throw new Error(`assemble() wants dressed shapes: no ${key}`); all.set(a.array as Float32Array, at); at += a.count * n }
    out.setAttribute(key, new BufferAttribute(all, n)); return all
  }
  const p = part('position', 3), n = part('normal', 3); part('uv', 2); part('color', 3); part('stuff', 4); part('worn', 4); part('shine', 4)
  const outer = new Float32Array(total * 4), inner = new Float32Array(total * 4); let from = 0
  for (const g of list) { const to = from + g.attributes.position.count; edges(p, from, to, outer, inner); from = to; g.dispose() }
  let floor = Infinity
  if (o.floor != null) floor = o.floor; else for (let i = 0; i < total; i++) floor = Math.min(floor, p[i * 3 + 1])
  const open = o.shade === 0 ? null : openness(p, n, total)
  for (let i = 0; i < total; i++) { outer[i * 4 + 3] = o.low ? Math.max(0, 1 - Math.max(0, p[i * 3 + 1] - floor) / o.low) : 0; inner[i * 4 + 3] = open ? 1 - (1 - open[i]) * (o.shade ?? 1) : 1 }
  out.setAttribute('outer', new BufferAttribute(outer, 4)); out.setAttribute('inner', new BufferAttribute(inner, 4))
  return out
}

/* What lies under each surface where it is worn through, by layer. under: colour and metal (a colour of -1 means its own colour, brighter);
   rule: roughness there, how wide the wear reaches (units), how much big patches vary, how many spots wear off away from the edges. */
const UNDER: Record<SurfaceMap, { under: [number, number, number, number]; rule: [number, number, number, number] }> = {
  soil:     { under: [-1, 0, 0, 0],            rule: [1.00, 0.0, 0.5, 0.0] },
  rock:     { under: [-1, 0, 0, 0],            rule: [0.85, 0.5, 0.7, 0.0] },
  fabric:   { under: [0.10, 0.095, 0.09, 0],   rule: [0.95, 0.3, 0.5, 0.0] },
  metal:    { under: [0.42, 0.41, 0.39, 1],    rule: [0.38, 0.62, 0.5, 1.0] },
  foil:     { under: [-1, 0, 0, 1],            rule: [0.40, 0.2, 0.3, 0.0] },
  skin:     { under: [-1, 0, 0, 0],            rule: [0.40, 0.0, 0.6, 0.0] },
  bark:     { under: [0.30, 0.29, 0.28, 0],    rule: [1.00, 0.4, 0.5, 0.0] },
  suit:     { under: [0.13, 0.125, 0.12, 0],   rule: [0.95, 0.4, 0.45, 0.0] },
  titanium: { under: [-1, 0, 0, 1],            rule: [0.24, 0.3, 0.4, 0.2] },
  gunmetal: { under: [0.36, 0.355, 0.35, 1],   rule: [0.30, 0.42, 0.6, 0.6] },
  rubber:   { under: [0.075, 0.074, 0.072, 0], rule: [0.95, 0.4, 0.6, 0.3] },
  cells:    { under: [0.42, 0.43, 0.45, 0.8],  rule: [0.42, 0.0, 0.3, 0.0] },
  carbon:   { under: [0.10, 0.10, 0.10, 0],    rule: [0.70, 0.25, 0.4, 0.0] },
  gold:     { under: [-1, 0, 0, 1],            rule: [0.20, 0.35, 0.4, 0.0] },
  glass:    { under: [-1, 0, 0, 0],            rule: [0.30, 0.0, 0.0, 0.0] },
  panel:    { under: [0.42, 0.41, 0.39, 1],    rule: [0.38, 0.62, 0.5, 1.0] },
}
const LAYERS_ = Object.keys(RECIPES).length
const VERT_DECL = /* glsl */`
attribute vec4 stuff, worn, shine, outer, inner; varying vec4 vStuff, vWorn, vShine, vOuter, vInner; varying vec3 vTile;`
const VERT = /* glsl */`
vStuff = stuff; vWorn = worn; vShine = shine; vOuter = outer; vInner = inner; vTile = vec3(uv, normal.y);`
const DECL = /* glsl */`
varying vec4 vStuff, vWorn, vShine, vOuter, vInner; varying vec3 vTile;
uniform sampler2DArray uRelief, uTint; uniform vec4 uUnder[${LAYERS_}], uRule[${LAYERS_}]; uniform vec2 uKnown[${LAYERS_}]; uniform vec3 uDust;
float vary, chipped, dirty, dusty, shut; vec4 relief;
mat2x3 lean(vec2 uv, vec3 n) {                                            // the way the pattern runs across the surface, from how both change over the screen
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(uv), s1 = dFdy(uv); vec3 a = cross(q1, n), b = cross(n, q0), t = a * s0.x + b * s1.x, u = a * s0.y + b * s1.y;
  float most = max(dot(t, t), dot(u, u)), k = most == 0.0 ? 0.0 : inversesqrt(most); return mat2x3(t * k, u * k);
}`
/* Colour, roughness and metal in one go: the clean surface, then chips through it, then dirt, then dust on top. */
const PAINTED = /* glsl */`
float realRough, realMetal; {
  int id = int(vStuff.x + 0.5); vec3 at = vec3(vTile.xy, vStuff.x); vec4 under = uUnder[id], rule = uRule[id];
  relief = texture(uRelief, at); vec4 tint = texture(uTint, at); float big = texture(uRelief, vec3(vTile.xy * 0.19 + 0.37, id == 14 ? 14.0 : 3.0)).a - 0.5, mask = relief.a;
  float px = max(length(dFdx(vViewPosition)), length(dFdy(vViewPosition)));   // one pixel, in world units
  vec3 own = vColor.rgb, base = own * tint.rgb * uKnown[id].x * (1.0 + rule.z * big * 1.1);
  realRough = clamp(vStuff.y * relief.b * 2.0 * (1.0 + 0.5 * rule.z * big), 0.0, 1.0); realMetal = vStuff.z; shut = tint.a * vInner.w;
  vary = clamp(mask + big * 0.7, 0.0, 1.0);
  // worn through: along sharp outer edges, raggedly, and in spots
  float edge = min(vOuter.x, min(vOuter.y, vOuter.z)) - 1.0, reach = vWorn.x * rule.y * (0.08 + 1.7 * vary * vary * vary), soft = px * 0.6 + 0.02;
  chipped = smoothstep(-soft, soft, reach - edge) * step(0.001, reach);
  float spot = 1.10 - 0.30 * vWorn.x * rule.w; chipped = max(chipped, rule.w > 0.0 ? smoothstep(spot, spot + 0.05, vary) : 0.0);
  float lip = max(0.0, smoothstep(-soft, soft, reach * 1.25 + 0.07 - edge) * step(0.001, reach) - chipped);
  vec3 bare = under.r < 0.0 ? own * min(1.5, 0.97 / max(own.r, max(own.g, own.b))) : under.rgb * (0.75 + 0.5 * vary);
  if (id == 11) { chipped = 1.0 - mask; lip = 0.0; bare = under.rgb; }
  if (rule.w > 0.5) base *= 1.0 - 0.45 * lip;
  base = mix(base, bare, chipped); realRough = mix(realRough, rule.x * (0.75 + 0.5 * relief.b), chipped); realMetal = mix(realMetal, under.a, chipped);
  // dirt: inner corners and hemmed-in places
  float nook = min(vInner.x, min(vInner.y, vInner.z)) - 1.0;
  dirty = clamp(max((1.0 - smoothstep(0.0, 0.55 + px, nook + 0.35 * (vary - 0.5))), 1.35 * (1.0 - vInner.w)) * vWorn.z + (1.0 - tint.a) * 0.5 * vWorn.z, 0.0, 1.0);
  base *= mix(vec3(1.0), vec3(0.30, 0.27, 0.25), 0.85 * dirty); realRough = mix(realRough, 0.92, 0.7 * dirty); realMetal *= 1.0 - 0.6 * dirty;
  // moon dust: on what looks up, on what is low, a little in the corners
  float up = smoothstep(0.1, 1.05, vTile.z + 0.30 * (vary - 0.5));
  dusty = clamp(vWorn.y * (1.15 * up + 1.35 * vOuter.w * vOuter.w * (0.8 + 0.4 * vary) + 0.45 * dirty + 0.15) * (0.75 + 0.5 * vary), 0.0, 0.92);
  base = mix(base, uDust * (0.85 + 0.3 * vary), dusty); realRough = mix(realRough, 1.0, min(1.0, 1.5 * dusty)); realMetal *= 1.0 - dusty;
  diffuseColor.rgb = base;
}`
const BUMPED = /* glsl */`
{
  int id = int(vStuff.x + 0.5); vec2 s = (relief.xy * 2.0 - 1.0) * vStuff.w * (1.0 - 0.6 * dusty) * (1.0 - 0.5 * chipped);
  mat2x3 along = lean(vTile.xy, normal); normal = normalize(along * s + normal * sqrt(max(0.05, 1.0 - dot(s, s))));
  // what is too fine to draw still scatters light: the further off, the rougher (this is what keeps it from sparkling)
  float lod = log2(max(1.0, max(length(dFdx(vTile.xy)), length(dFdy(vTile.xy))) * float(textureSize(uRelief, 0).x)));
  float a = roughnessFactor * roughnessFactor; roughnessFactor = sqrt(sqrt(min(1.0, a * a + 2.0 * uKnown[id].y * vStuff.w * vStuff.w * smoothstep(2.0, 8.0, lod))));
}`
const GLOWING = /* glsl */`
{
  float ember = int(vStuff.x + 0.5) == 6 ? relief.a * relief.a * 1.6 : 1.0;
  totalEmissiveRadiance += vShine.rgb * vShine.a * ember * (1.0 - 0.7 * dusty);
}`
const SHADED = /* glsl */`
{
  float hidden = shut * (1.0 - 0.35 * dirty), facing = saturate(dot(geometryNormal, geometryViewDir));
  reflectedLight.indirectDiffuse *= hidden * 0.33; reflectedLight.indirectSpecular *= saturate(pow(facing + hidden, exp2(-16.0 * material.roughness - 1.0)) - 1.0 + hidden);
  reflectedLight.directDiffuse *= mix(1.0, hidden, 0.45); reflectedLight.directSpecular *= mix(1.0, hidden, 0.7);
  // earthlight along the far edge: what lifts a dark thing off a dark sky
  float rim = 1.0 - saturate(dot(nonPerturbedNormal, geometryViewDir)); rim *= rim * rim * smoothstep(-0.2, 0.8, nonPerturbedNormal.x + 0.35 * nonPerturbedNormal.y) * step(0.5, envMapIntensity) * hidden;
  reflectedLight.indirectDiffuse += rim * (vec3(0.035, 0.060, 0.105) * (1.0 - 0.7 * metalnessFactor) + 0.22 * diffuseColor.rgb);
  if (vWorn.w > 0.0) {                                                    // a thin coating: the colour of the reflection turns with the angle
    float path = 2.6 * sqrt(1.0 - (1.0 - facing * facing) / 1.9) + 0.35 * vary; vec3 bow = 0.5 + 0.5 * cos(6.2831853 * (path * vec3(0.78, 1.0, 1.22) + vec3(0.02, 0.30, 0.55)));
    vec3 k = mix(vec3(1.0), 0.25 + 1.5 * bow, vWorn.w * (1.0 - dusty)); reflectedLight.indirectSpecular *= k; reflectedLight.directSpecular *= k;
  }
}`

const DEEPER = new Color(1, 0.5, 0.4)

/* The one place a surface becomes a material. Every lit thing in the game goes through surface(), so they all share the same light. */
export const createMaterials: CreateMaterials = (env, details) => {
  const made = new Map<string, Material>(), tiled = new Map<string, Texture>()
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]                     // nothing but the ground itself shows below it
  const once = <M extends Material>(key: string, make: () => M) => {
    let m = made.get(key) as M | undefined
    if (!m) made.set(key, m = make())
    return m
  }
  /** `repeat` belongs to a texture, not a material. A copy is only a new view of the same memory, so each repeat costs nothing. */
  const tile = (d: Detail, which: 'normal' | 'orm' | 'tint', n: number) => {
    const t = (details[d] as Painted)[which]
    if (!t || n === 1) return t ?? null
    const key = `${d} ${which} ${n}`
    let c = tiled.get(key)
    if (!c) { c = t.clone(); c.repeat.set(n, n); tiled.set(key, c) }
    return c
  }
  const build = (s: Surface) => {
    const metal = s.metal ?? 0, n = s.normal ?? 0.5, k = s.repeat ?? 1, color = new Color(s.color), glow = new Color(s.emissive ?? '#000000')
    const orm = s.detail ? tile(s.detail, 'orm', k) : null, tint = s.detail ? tile(s.detail, 'tint', k) : null
    if (s.detail && tint) color.multiplyScalar(1 / (details[s.detail] as Painted).mean)   // the tint only ever darkens: put its average back
    // gold that glows its own yellow turns olive in the shade; a deeper, oranger glow keeps it gold
    if (metal >= 0.5 && s.emissive === s.color) glow.multiply(DEEPER)
    const base = {
      color, roughness: Math.max(s.rough, metal > 0.3 ? 0.25 : 0.12), metalness: metal, emissive: glow, emissiveIntensity: Math.min(3, s.glow ?? 0),
      vertexColors: !!s.vertexColors, envMap: env, envMapIntensity: s.world ? 0.25 : 1, clippingPlanes: s.world ? null : ground,
      ...(s.side != null && { side: s.side }),
      ...(s.detail && { map: tint, normalMap: tile(s.detail, 'normal', k), normalScale: new Vector2(n, n), aoMap: orm, roughnessMap: orm, metalnessMap: orm }),
      ...(tint && s.glow && { emissiveMap: tint }),                         // so a glowing cloth still shows its weave
    }
    if (s.clearcoat == null && s.iridescence == null) return new MeshStandardMaterial(base)
    return new MeshPhysicalMaterial({
      ...base, clearcoat: s.clearcoat ?? 0, clearcoatRoughness: 0.08,
      iridescence: s.iridescence ?? 0, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 520, iridescenceThicknessMaximum: 520,
    })
  }
  const sheets = sheetsOf(details), layers = Object.keys(RECIPES) as SurfaceMap[]
  const uniforms = {
    uRelief: { value: sheets.relief }, uTint: { value: sheets.tint }, uDust: { value: new Color('#86837e') },
    uUnder: { value: layers.map(k => new Vector4(...UNDER[k].under)) }, uRule: { value: layers.map(k => new Vector4(...UNDER[k].rule)) },
    uKnown: { value: layers.map((k, i) => new Vector2(1 / sheets.mean[i], RECIPES[k].spread)) },
  }
  const real = (o: RealOptions) => {
    const m = new MeshStandardMaterial({ color: '#ffffff', roughness: 1, metalness: 1, vertexColors: true, envMap: env, envMapIntensity: o.world ? 0.25 : 1, clippingPlanes: o.world ? null : ground, ...(o.side != null && { side: o.side }) })
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + VERT_DECL).replace('#include <begin_vertex>', '#include <begin_vertex>' + VERT)
      s.fragmentShader = s.fragmentShader.replace('#include <normalmap_pars_fragment>', '#include <normalmap_pars_fragment>' + DECL)
        .replace('#include <color_fragment>', PAINTED).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = realRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = realMetal;')
        .replace('#include <normal_fragment_maps>', BUMPED).replace('#include <emissivemap_fragment>', GLOWING).replace('#include <aomap_fragment>', SHADED)
      o.patch?.(s)
    }
    m.customProgramCacheKey = () => 'real' + (o.patch ? ' ' + o.own : '')
    return m
  }
  return {
    real: (o = {}) => once(`real ${o.world ? 1 : 0} ${o.side ?? ''} ${o.own ?? ''}`, () => real(o)),
    surface: s => once(JSON.stringify(s, Object.keys(s).sort()), () => build(s)),
    // added light that leaves alpha alone: plain additive blending would darken the world on High
    glow: (color, strength) => once(`glow ${color} ${strength}`, () => new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(Math.min(3, strength)), depthWrite: false, clippingPlanes: ground, transparent: true,
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    })),
    // `order` belongs on the mesh (renderOrder); it is part of the key so two orders never share a material by accident
    flat: (color, order) => once(`flat ${color} ${order}`, () => {
      const m = new MeshBasicMaterial({ color, depthTest: false, depthWrite: false }); m.userData.order = order
      return m
    }),
    dispose() { made.forEach(m => m.dispose()); made.clear(); tiled.forEach(t => t.dispose()); tiled.clear(); sheets.dispose() },
  }
}
