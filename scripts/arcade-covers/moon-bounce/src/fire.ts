import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3 } from 'three'
import { chance, NOISE } from './noise'
import type { P3, Set } from './studio'

/* FIRE, GAS, SPARKS. A plume is a real volume: every pixel walks through it, so it has depth, hides what is behind it and is hidden by what is before it. */
export const FIRE = /* glsl */`vec3 heat(float t) { vec3 c = mix(vec3(0.55, 0.055, 0.004), vec3(1.0, 0.235, 0.018), smoothstep(0.0, 0.35, t)); c = mix(c, vec3(1.0, 0.50, 0.07), smoothstep(0.30, 0.62, t)); return mix(c, vec3(1.0, 0.86, 0.52), smoothstep(0.62, 1.0, t)); }`
export const GREEN = /* glsl */`vec3 heat(float t) { vec3 c = mix(vec3(0.02, 0.30, 0.03), vec3(0.11, 0.85, 0.08), smoothstep(0.0, 0.45, t)); return mix(c, vec3(0.75, 1.0, 0.55), smoothstep(0.55, 1.0, t)); }`
export interface Plume { from: P3; to: P3; /** how wide at its beginning and its end */ r0: number; r1: number; /** another shape: GLSL of s (0 to 1) */ wide?: string; colors?: string; light?: number; /** how much it hides */ thick?: number; /** how torn, 0 smooth to 1.6 wild */ torn?: number; /** size of its billows */ grain?: number; /** drawn out along its way, 1 round to 0.2 long */ long?: number; fade?: [number, number, number, number]; steps?: number; seed?: number; order?: number; /** hollow in its middle, 0 to 1 */ hollow?: number }
export function plume(set: Set, o: Plume): Mesh {
  const a = new Vector3(...o.from), b = new Vector3(...o.to), L = a.distanceTo(b), R = Math.max(o.r0, o.r1) * 1.5, up = b.clone().sub(a).divideScalar(L), q = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), up), local = new Matrix4().compose(a, q, new Vector3(1, 1, 1)), f = o.fade ?? [0, 0.04, 0.6, 1]
  const m = set.fx({ uniforms: { uIn: { value: local.clone().invert() } }, head: `uniform mat4 uIn; ${NOISE}${o.colors ?? FIRE}
    vec2 thickness(vec3 p) { float s = p.y / ${L.toFixed(3)}, r = length(p.xz); if (s < 0.0 || s > 1.0) return vec2(0.0); float w = ${o.wide ?? `mix(${o.r0.toFixed(3)}, ${o.r1.toFixed(3)}, s)`}, k = ${(1 / (o.grain ?? 3)).toFixed(4)}; vec3 q = p * vec3(k, k * ${(o.long ?? 0.4).toFixed(3)}, k) + ${(o.seed ?? 0).toFixed(2)};
      float n = fbm3(q + 1.3 * vec3(vn(q * 0.7 + 3.0), 0.0, vn(q * 0.7 + 13.0))), d = 1.0 - r / w + (n - 0.52) * ${(o.torn ?? 0.9).toFixed(3)} * 2.0; ${o.hollow ? `d -= ${o.hollow.toFixed(3)} * smoothstep(0.6, 0.0, r / w);` : ''}
      float on = smoothstep(${f[0].toFixed(3)}, ${f[1].toFixed(3)}, s) * (1.0 - smoothstep(${f[2].toFixed(3)}, ${f[3].toFixed(3)}, s)); return vec2(smoothstep(0.0, 0.55, d) * on, clamp(d * (1.0 - 0.45 * s) * (0.55 + 0.45 * on), 0.0, 1.2)); }`,
    frag: `vec3 o3 = (uIn * vec4(uEye, 1.0)).xyz, d3 = normalize((uIn * vec4(normalize(vWorld - uEye), 0.0)).xyz), box0 = vec3(${(-R).toFixed(3)}, 0.0, ${(-R).toFixed(3)}), box1 = vec3(${R.toFixed(3)}, ${L.toFixed(3)}, ${R.toFixed(3)});
      vec3 t0 = (box0 - o3) / d3, t1 = (box1 - o3) / d3, lo = min(t0, t1), hi = max(t0, t1); float near = max(0.0, max(lo.x, max(lo.y, lo.z))), far = min(deep(), min(hi.x, min(hi.y, hi.z))); if (far <= near) discard;
      const int N = ${o.steps ?? 30}; float st = (far - near) / float(N), clear = 1.0; vec3 sum = vec3(0.0); for (int i = 0; i < N; i++) { vec3 p = o3 + d3 * (near + (float(i) + grain()) * st); vec2 k = thickness(p); if (k.x > 0.002) { float a = 1.0 - exp(-k.x * st * ${(o.thick ?? 0.25).toFixed(4)}); sum += clear * a * heat(k.y) * ${(o.light ?? 3).toFixed(3)} * (0.35 + 1.5 * k.y * k.y); clear *= 1.0 - a; } }
      c = vec4(sum, 1.0 - clear);` }), g = new Mesh(new BoxGeometry(R * 2, L, R * 2).translate(0, L / 2, 0), m)
  m.side = 1; g.applyMatrix4(local); g.frustumCulled = false; g.renderOrder = o.order ?? 0; set.air.add(g); return g       // seen from inside too: only the far walls are drawn
}

export interface Streak { a: P3; b: P3; w: number; color: string; light: number }
/** Lines of light that face the camera: bright and round at b (the head), thinning to a (the tail). */
export function streaks(set: Set, list: readonly Streak[], order = 5): Mesh {
  const n = list.length, at = new Float32Array(n * 12), other = new Float32Array(n * 12), uv = new Float32Array(n * 8), col = new Float32Array(n * 12), wide = new Float32Array(n * 4), index: number[] = [], c = new Color()
  list.forEach((l, i) => { c.set(l.color).multiplyScalar(l.light); for (let k = 0; k < 4; k++) { const v = i * 4 + k, end = k > 1; at.set(end ? l.b : l.a, v * 3); other.set(end ? l.a : l.b, v * 3); uv.set([k % 2 ? 1 : -1, end ? 1 : 0], v * 2); col.set([c.r, c.g, c.b], v * 3); wide[v] = l.w } index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2) })
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('other', new BufferAttribute(other, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setAttribute('color', new BufferAttribute(col, 3)); g.setAttribute('wide', new BufferAttribute(wide, 1)); g.setIndex(index)
  const m = set.fx({ attributes: 'attribute vec3 other, color; attribute float wide;', vary: 'varying vec3 vCol; varying vec2 vEnds;', vert: 'vec3 way = normalize((uv.y > 0.5 ? 1.0 : -1.0) * (position - other)), side = normalize(cross(way, position - uEye)); float l = distance(position, other); w.xyz += side * uv.x * wide + way * (uv.y > 0.5 ? wide : -wide); vCol = color; vEnds = vec2(uv.y > 0.5 ? l + wide : -wide, l) / wide',
    frag: 'if (distance(vWorld, uEye) > deep()) discard; float y = max(0.0, max(-vEnds.x, vEnds.x - vEnds.y)), t = clamp(vEnds.x / vEnds.y, 0.0, 1.0), r = length(vec2(vUv.x / mix(0.35, 1.0, t), y)); float k = exp(-r * r * 4.5) * smoothstep(1.0, 0.75, abs(vUv.x)); c = vec4(vCol * k * (0.04 + 0.96 * t * t), 0.0);' })
  const s = new Mesh(g, m); s.frustumCulled = false; s.renderOrder = order; set.air.add(s); return s
}
/** A smooth band of light through points, facing the camera: thin and dim at its beginning, full at its end (or the other way with `fade`: how bright at 0, 1/2 and 1). */
export function ribbon(set: Set, points: readonly P3[], o: { w: number; color: string; light: number; fade?: P3; order?: number }): Mesh {
  const n = points.length, at = new Float32Array(n * 6), way = new Float32Array(n * 6), uv = new Float32Array(n * 4), index: number[] = []
  points.forEach((p, i) => { const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)]; for (let k = 0; k < 2; k++) { at.set(p, (i * 2 + k) * 3); way.set([b[0] - a[0], b[1] - a[1], b[2] - a[2]], (i * 2 + k) * 3); uv.set([k ? 1 : -1, i / (n - 1)], (i * 2 + k) * 2) } if (i < n - 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) })
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('way', new BufferAttribute(way, 3)); g.setAttribute('uv', new BufferAttribute(uv, 2)); g.setIndex(index); const f = o.fade ?? [0, 0.6, 1]
  const m = set.fx({ uniforms: { uCol: { value: new Color(o.color).multiplyScalar(o.light) } }, attributes: 'attribute vec3 way;', head: 'uniform vec3 uCol;', vert: `w.xyz += normalize(cross(way, position - uEye)) * uv.x * ${o.w.toFixed(4)} * (0.35 + 0.65 * uv.y)`,
    frag: `if (distance(vWorld, uEye) > deep()) discard; float x = abs(vUv.x), t = vUv.y, k = t < 0.5 ? mix(${f[0].toFixed(3)}, ${f[1].toFixed(3)}, t * 2.0) : mix(${f[1].toFixed(3)}, ${f[2].toFixed(3)}, t * 2.0 - 1.0); c = vec4((uCol * (exp(-x * x * 9.0) * 0.45 + exp(-x * x * 160.0)) + vec3(0.6) * exp(-x * x * 260.0)) * k * smoothstep(1.0, 0.8, x), 0.0);` })
  const s = new Mesh(g, m); s.frustumCulled = false; s.renderOrder = o.order ?? 4; set.air.add(s); return s
}
/** Sparks thrown from a point: most along `way` (the wider `open`, the more they spread), slowing and falling a little. */
export function sparks(set: Set, o: { at: P3; way: P3; n: number; far: [number, number]; open: number; size?: number; colors?: readonly string[]; light?: number; seed?: number; from?: number; long?: number; order?: number; /** none below this height */ floor?: number; /** false: this one is left out (by where its head is) */ keep?: (head: Vector3) => boolean }): Mesh {
  const w = new Vector3(...o.way).normalize(), a = new Vector3(0.3, 1, 0.2).cross(w).normalize(), b = w.clone().cross(a), at = new Vector3(...o.at), list: Streak[] = [], s = o.seed ?? 0, colors = o.colors ?? ['#ff5a1f', '#ff8a1f', '#ffb020', '#ffd98a']
  for (let i = 0; i < o.n; i++) {
    const t = chance(i, s) * 6.2832, k = Math.sqrt(chance(i, s + 1)) * o.open, d = w.clone().addScaledVector(a, Math.cos(t) * k).addScaledVector(b, Math.sin(t) * k).normalize(), far = o.far[0] + (o.far[1] - o.far[0]) * chance(i, s + 2) ** 1.6, l = (0.6 + 3.2 * chance(i, s + 3) ** 2) * (o.long ?? 1) * (1.2 - 0.6 * (far / o.far[1])), size = (o.size ?? 0.14) * (0.35 + 1.4 * chance(i, s + 4) ** 3), p = at.clone().addScaledVector(a, Math.cos(t) * (o.from ?? 0)).addScaledVector(b, Math.sin(t) * (o.from ?? 0))
    const head = p.clone().addScaledVector(d, far), tail = p.clone().addScaledVector(d, Math.max(0, far - l)); head.y -= far * far * 0.0012; tail.y -= (far - l) ** 2 * 0.0012; if (o.floor !== undefined && (head.y < o.floor || (head.z > 9 && head.y < o.floor + 14))) continue; if (o.keep && !o.keep(head)) continue; list.push({ a: tail.toArray() as never, b: head.toArray() as never, w: size, color: colors[Math.floor(chance(i, s + 5) * colors.length)], light: (o.light ?? 6) * (0.35 + 1.1 * chance(i, s + 6)) })
  }
  return streaks(set, list, o.order ?? 5)
}
/** A soft glow in the air at a point, facing the camera. `rays`: 0 none; else how many beams stand out of it. */
export function halo(set: Set, o: { at: P3; r: number; color: string; light: number; rays?: number; order?: number; seed?: number; squash?: number }): Mesh {
  const c = new Color(o.color), m = set.fx({ uniforms: { uCol: { value: c } }, head: `uniform vec3 uCol; ${NOISE}`, frag: `vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0) discard; float hid = smoothstep(-${(o.r * 0.25).toFixed(2)}, ${(o.r * 0.25).toFixed(2)}, deep() - distance(vWorld, uEye)), k = pow(1.0 - r, 2.6) * 0.5 + 0.5 * exp(-r * r * 26.0); ${o.rays ? `float a = atan(p.y, p.x); k *= 0.55 + 1.3 * pow(vn(vec3(cos(a), sin(a), ${(o.seed ?? 0).toFixed(1)}) * ${o.rays.toFixed(1)}), 2.5) * (1.0 - exp(-r * 9.0)) + 0.5 * exp(-r * 9.0);` : ''} c = vec4(uCol * k * ${o.light.toFixed(3)} * hid, 0.0);` }), g = new Mesh(new PlaneGeometry(2, 2), m)
  g.position.set(...o.at); g.scale.set(o.r, o.r * (o.squash ?? 1), 1); g.quaternion.copy(set.camera.quaternion); g.renderOrder = o.order ?? 3; set.air.add(g); return g
}
void DoubleSide
