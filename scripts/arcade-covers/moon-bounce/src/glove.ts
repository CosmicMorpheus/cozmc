import { type BufferGeometry } from 'three'
import { ball, blend, box, type Field, skin, stick, type V } from './shape'
import { smooth, vn } from './noise'

/* THE GLOVES of the covers: the games' own glove (cloth back, dark grip, four fingers and a thumb) with fingers that bend, for hands that come close.
   Left hand, hanging: the wrist at the origin, fingers down (-Y), the palm looks to -X, the thumb to +Z. The right hand is its mirror. */
export interface Hand { /** each finger's three joints, index first, in degrees */ bend: [number, number, number][]; /** fingers apart, in degrees each */ spread?: number; /** the thumb's four points */ thumb: V[] }
export const HANDS = {
  fist: { bend: [[84, 104, 62], [86, 104, 62], [87, 105, 62], [88, 106, 62]], thumb: [[-0.35, -0.55, 1.65], [-1.55, -1.35, 2.35], [-2.55, -2.2, 1.45], [-2.75, -2.55, 0.15]] },
  open: { bend: [[-6, 12, 10], [-10, 10, 10], [-8, 12, 12], [0, 18, 14]], spread: 13, thumb: [[-0.2, -0.5, 1.5], [-0.55, -1.2, 2.7], [-0.75, -2.0, 3.6], [-0.85, -2.9, 4.1]] },
  loose: { bend: [[14, 30, 20], [22, 36, 24], [30, 42, 26], [36, 48, 28]], spread: 4, thumb: [[-0.3, -0.5, 1.5], [-0.9, -1.4, 2.3], [-1.3, -2.4, 2.5], [-1.6, -3.2, 2.3]] },
  /** round a bar of about radius 1 */ grip: { bend: [[58, 78, 52], [60, 80, 54], [62, 82, 54], [64, 84, 54]], spread: 0, thumb: [[-0.35, -0.55, 1.6], [-1.7, -1.1, 2.3], [-3.1, -1.7, 1.7], [-3.7, -2.0, 0.7]] },
} satisfies Record<string, Hand>
export type HandName = keyof typeof HANDS
const LEN = [[1.95, 1.3, 1.05], [2.1, 1.42, 1.1], [2.0, 1.34, 1.05], [1.7, 1.1, 0.95]], ROOT: V[] = [[0.3, -2.75, 1.46], [0.38, -2.95, 0.48], [0.32, -2.88, -0.5], [0.2, -2.6, -1.42]], RAD = [0.8, 0.83, 0.79, 0.70]

export function gloveShape(h: Hand, cell = 0.075): BufferGeometry {
  const rad = Math.PI / 180, fingers: { f: Field; joints: V[] }[] = h.bend.map((b, i) => {
    let a = 0; const s = (1.5 - i) * (h.spread ?? 0) * rad, pts: V[] = [ROOT[i]]; for (let j = 0; j < 3; j++) { a += b[j] * rad; const p = pts[j], l = LEN[i][j]; pts.push([p[0] - Math.sin(a) * l, p[1] - Math.cos(a) * l * Math.cos(s), p[2] + Math.cos(a) * l * Math.sin(s)]) }
    const r = RAD[i], bones = [0, 1, 2].map(j => stick(pts[j], pts[j + 1], r * (1 - 0.05 * j), r * (0.97 - 0.06 * j), r * 0.10)); return { joints: pts, f: (x, y, z) => blend(blend(bones[0](x, y, z), bones[1](x, y, z), 0.10), bones[2](x, y, z), 0.10) }      // hardly blended: a padded glove creases sharply where it bends
  })
  const T = h.thumb, thumb = [stick(T[0], T[1], 1.0, 0.95, 0.08), stick(T[1], T[2], 0.92, 0.88, 0.08), stick(T[2], T[3], 0.88, 0.80, 0.05)]
  const palm = box([-0.02, -1.35, 0], [1.08, 1.75, 2.08], 0.85), heel = ball([-0.5, -0.75, 1.0], 1.0, 0.95, 1.2, 1.0), wrist = stick([0, 1.2, 0], [0, -0.4, 0], 1.72, 1.55)
  /* knuckle guards: a raised pad on the outer side of each finger's first bone and a smaller one on its second. How far a point is inside one (above 0), or how far off. */
  const guards = fingers.flatMap((q, i) => [0, 1].map(j => { const a = h.bend[i].slice(0, j + 1).reduce((m, v) => m + v, 0) * rad, p = q.joints[j], e = q.joints[j + 1], l = LEN[i][j], r = RAD[i], o: V = [Math.cos(a), -Math.sin(a), 0], d: V = [(e[0] - p[0]) / l, (e[1] - p[1]) / l, (e[2] - p[2]) / l], c: V = [(p[0] + e[0]) / 2 + o[0] * r, (p[1] + e[1]) / 2 + o[1] * r, (p[2] + e[2]) / 2 + o[2] * r]
    return (x: number, y: number, z: number) => { const X = x - c[0], Y = y - c[1], Z = z - c[2], up = X * o[0] + Y * o[1] + Z * o[2]; if (up < -0.5 || up > 0.5) return -9; const along = Math.abs(X * d[0] + Y * d[1] + Z * d[2]), across = Math.abs(X * (d[1] * o[2] - d[2] * o[1]) + Y * (d[2] * o[0] - d[0] * o[2]) + Z * (d[0] * o[1] - d[1] * o[0])), u = along - l * (j ? 0.28 : 0.31) + 0.18, w = across - r * 0.56 + 0.18; return 0.18 - Math.hypot(Math.max(u, 0), Math.max(w, 0)) - Math.min(Math.max(u, w), 0) } }))
  { const c: V = [1.04, -1.5, 0]; guards.push((x, y, z) => { if (x < 0.4) return -9; const u = Math.abs(y - c[1]) - 0.85 + 0.35, w = Math.abs(z - c[2]) - 1.2 + 0.35; return 0.35 - Math.hypot(Math.max(u, 0), Math.max(w, 0)) - Math.min(Math.max(u, w), 0) }) }      // and one on the back of the hand
  const guard = (x: number, y: number, z: number) => { let m = -9; for (const g of guards) m = Math.max(m, g(x, y, z)); return m }
  const f: Field = (x, y, z) => {
    let d = blend(blend(palm(x, y, z), heel(x, y, z), 0.5), wrist(x, y, z), 0.55)
    d = Math.min(d, 9); const g = Math.min(...fingers.map(q => q.f(x, y, z))); d = blend(d, g, 0.16)
    d = blend(d, blend(blend(thumb[0](x, y, z), thumb[1](x, y, z), 0.10), thumb[2](x, y, z), 0.10), 0.14)
    if (Math.abs(d) < 0.4) { const u = guard(x, y, z); d -= 0.075 * smooth(-0.01, 0.07, u); d += 0.05 * Math.exp(-(((u + 0.05) / 0.045) ** 2)) }
    if (Math.abs(d) < 0.6) d += (vn(x * 1.5 + 4, y * 1.5, z * 1.5) - 0.5) * 0.05 + (vn(x * 3.6, y * 3.6 + 9, z * 3.6) - 0.5) * 0.035 + 0.035 * Math.sin(y * 9 + 2 * vn(x, y, z)) * smooth(-0.5, 0.5, y)          // cloth: never quite even, pleated at the wrist
    return d
  }
  /* what is what: white cloth, dark grip inside, a grey pad behind */
  const paint = (x: number, y: number, z: number, nx: number, ny: number, nz: number): V => {
    let best = 1e9, dark = 0
    fingers.forEach((q, i) => { for (let j = 0; j < 3; j++) { const d = Math.abs(stick(q.joints[j], q.joints[j + 1], RAD[i], RAD[i] * 0.94)(x, y, z)); if (d < best) { best = d; const a = h.bend[i].slice(0, j + 1).reduce((m, v) => m + v, 0) * rad, inside = -(nx * Math.cos(a) - ny * Math.sin(a)); dark = smooth(0.42, 0.62, inside); if (j === 2) { const e = q.joints[3], s = q.joints[2], t = ((x - s[0]) * (e[0] - s[0]) + (y - s[1]) * (e[1] - s[1]) + (z - s[2]) * (e[2] - s[2])) / LEN[i][2] ** 2; dark = Math.max(dark, smooth(0.35, 0.5, t)) } } } })
    for (let j = 0; j < 3; j++) { const d = Math.abs(thumb[j](x, y, z)); if (d < best) { best = d; dark = 0; if (j === 2) { const e = T[3], s = T[2], l = (e[0] - s[0]) ** 2 + (e[1] - s[1]) ** 2 + (e[2] - s[2]) ** 2; dark = smooth(0.55, 0.7, ((x - s[0]) * (e[0] - s[0]) + (y - s[1]) * (e[1] - s[1]) + (z - s[2]) * (e[2] - s[2])) / l) } } }
    if (Math.abs(palm(x, y, z)) < best) dark = smooth(0.55, 0.75, -nx)
    const u = guard(x, y, z), stitch = u > -0.17 && u < -0.10 && Math.sin((x + y * 1.3 + z * 0.9) * 26) > 0.1; if (u > 0.0) return [0.155, 0.162, 0.175]; if (stitch) return [0.33, 0.33, 0.33]
    const w: V = [0.66, 0.65, 0.63], k: V = [0.05, 0.052, 0.058], m = (i: number) => w[i] * (1 - dark) + k[i] * dark; return [m(0), m(1), m(2)]
  }
  const pts = [...fingers.flatMap(q => q.joints), ...T, [0, 1.3, 0] as V, [0, -3, 2.2] as V, [0, 0, -2.2] as V, [1.4, 0, 0] as V, [-1.4, 0, 0] as V], lo = [0, 1, 2].map(i => Math.min(...pts.map(p => p[i])) - 1.3) as V, hi = [0, 1, 2].map(i => Math.max(...pts.map(p => p[i])) + 1.3) as V
  hi[1] = 1.05; return skin(f, lo, hi, cell, paint)
}
