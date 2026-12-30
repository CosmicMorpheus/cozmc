import { type BufferGeometry, CatmullRomCurve3, Vector3 } from 'three'
import { ball, curved, Model, tube, turned, warp } from '@game/games/moonbounce3d/foes-bake'

/* THE THREE ALIENS OF THE MOON BOUNCE COVER: the game's own octopus, hopper and saucer (foes-octo.ts, foes-hopper.ts, foes-ufo.ts: the same bodies, colours
   and parts, looking along +X), cut fine for a still, and startled: eyes wide open, mouths open, the octopus throwing two arms up. */
type V3 = [number, number, number]
const EYE = '#fff0cf', NIGHT = '#050304'
/** A wide round eye: ball, amber iris, pupil, two small lights; it looks along `gaze`. */
const eye = (m: Model, c: V3, r: number, gaze: V3, iris: string) => {
  const g = new Vector3(...gaze).normalize(), on = (d: number, up = 0, side = 0) => { const s = new Vector3(0, 1, 0).cross(g).normalize(), u = g.clone().cross(s); return g.clone().multiplyScalar(d).addScaledVector(u, up).addScaledVector(s, side).normalize() }
  m.add(ball(r, c[0], c[1], c[2], 48, 36), 'lamp', { color: EYE, glow: 0.34, rough: 0.12, normal: 0 }, 2)
  const cap = (d: Vector3, half: number, lift: number) => { const b = ball(r + lift, 0, 0, 0, 72, 54), p = b.attributes.position, ix = b.index!.array, keep: number[] = [], v = new Vector3(), into = (i: number) => v.fromBufferAttribute(p, i).normalize().dot(d) > Math.cos(half); for (let i = 0; i < ix.length; i += 3) if (into(ix[i]) || into(ix[i + 1]) || into(ix[i + 2])) keep.push(ix[i], ix[i + 1], ix[i + 2]); void p
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); const k = v.dot(d), h = Math.cos(half); if (k < h) { const s = v.clone().addScaledVector(d, -k).normalize(); v.copy(d).multiplyScalar(h).addScaledVector(s, Math.sin(half)); p.setXYZ(i, v.x * (r + lift), v.y * (r + lift), v.z * (r + lift)) } }
    b.setIndex(keep); return b.translate(c[0], c[1], c[2]) }
  m.add(cap(on(1), 0.60, 0.012 * r), 'lamp', { color: iris, glow: 0.75, rough: 0.1, normal: 0 }, 2)
  m.add(cap(on(1), 0.36, 0.024 * r), 'visorTint', { color: NIGHT, rough: 0.08, metal: 0, dust: 0, normal: 0, grime: 0 })
  m.add(cap(on(1, 0.34, 0.26), 0.13, 0.034 * r), 'lamp', { color: '#ffffff', glow: 2.2, normal: 0 }, 2); m.add(cap(on(1, -0.28, -0.24), 0.07, 0.034 * r), 'lamp', { color: '#ffffff', glow: 1.4, normal: 0 }, 2)
}
/** A mouth pushed into a body that looks along +X: the corners inside the oval go in. */
interface Mouth { y: number; wide: number; high: number; deep: number }
const inMouth = (q: Mouth, y: number, z: number) => 1 - (z / q.wide) ** 2 - ((y - q.y) / q.high) ** 2
const lip = (q: Mouth, front: (y: number, z: number) => number, r: number) => { const p: V3[] = []; for (let i = 0; i <= 28; i++) { const a = i / 28 * 6.2832 + 1.57, z = Math.cos(a) * q.wide * 1.02, y = q.y + Math.sin(a) * q.high * 1.02; p.push([front(y, z), y, z]) } return tube(p, r, r, 140, 20) }

export function octoWatch(): BufferGeometry {
  const n = 220, m = new Model(), RED = '#8c2531', DARK = '#4a141b'
  const skin = { color: RED, rough: 0.30, size: 7, normal: 0.42, grime: 0.18, wrap: 'box' } as const, M: Mouth = { y: 0.75, wide: 1.25, high: 1.0, deep: 2.2 }
  const hide = (_x: number, y: number) => { const t = Math.max(0, Math.min(1, (y + 1) / 6.5)), d = 1.5 - 0.75 * t * t * (3 - 2 * t), pale = (1 - t) * (1 - t); return [d, d * (1 + 0.8 * pale), d * (1 + 0.7 * pale)] as const }
  m.add(turned([[0, -0.72], [1.6, -0.7]], 48), 'lamp', { color: '#ff2a12', glow: 2.0 }, 3)
  const sack: [number, number][] = [[1.6, -0.7], [3.3, -0.7], [4.7, -0.1], [5.7, 1.0], [6.25, 2.4], [6.1, 3.7], [5.3, 4.8], [3.8, 5.45], [1.8, 5.65], [0, 5.7]]
  const spots = Array.from({ length: 22 }, (_, i) => [i * 2.4 % 6.2832, 1.5 + (i * 1.37) % 3.6, 0.35 + (i * 0.31) % 0.5] as const)
  m.add(warp(turned(curved(sack, 110), n), p => { const a = Math.atan2(p.z, p.x), k = 1 + (0.035 * Math.sin(a * 4 + p.y * 1.1) + 0.015 * Math.sin(a * 9 - p.y * 2)) * Math.min(1, Math.max(0, (5.4 - p.y))); p.x *= k; p.z *= k * 0.94; const q = p.x > 2 ? inMouth(M, p.y, p.z) : -1; if (q > 0) p.x -= M.deep * Math.min(1, q * 2.2) }), 'hide', skin, 0, 0,
    (x, y, z) => { const h = hide(x, y); if (x > 1.5 && inMouth(M, y, z) > 0.03) return [0.10, 0.03, 0.03] as const; const a = Math.atan2(z, x); let s = 1; for (const [b, v, r] of spots) { const d = Math.hypot(((a - b + 9.4248) % 6.2832 - 3.1416) * 5.6, y - v); if (d < r * 1.3) s = Math.min(s, d < r ? 0.45 : 0.45 + 0.55 * (d - r) / (r * 0.3)) } return [h[0] * s, h[1] * s, h[2] * s] as const })
  m.add(lip(M, (_y, z) => 5.30 - 0.12 * z * z, 0.30), 'hide', { ...skin, color: DARK }, 0, 0, () => 1.5)
  for (const s of [-1, 1]) {
    const c: V3 = [4.35, 3.75, s * 2.35]
    m.add(ball(2.02, c[0] - 0.62, c[1] + 0.05, c[2], 48, 36), 'hide', { ...skin, color: DARK }, 0, 0, () => 1.15)
    eye(m, c, 1.72, [1, 0.42, s * 0.10], '#ff9a1f')
    m.add(warp(ball(0.42, 0, 0, 0, 36, 20, 1.1, 0.8, 3.2), p => { p.y -= 0.10 * p.z * p.z }).rotateX(s * 0.42).translate(c[0] + 0.45, c[1] + 2.15, c[2]), 'hide', { ...skin, color: DARK })       // brows, up
  }
  const sucker = (pts: V3[], r0: number, r1: number) => { const c = new CatmullRomCurve3(pts.map(p => new Vector3(...p))), mid = new Vector3(), a = new Vector3(), b = new Vector3(); for (let i = 5; i < 23; i++) { const u = i / 23.5, r = r0 + (r1 - r0) * u, at = c.getPointAt(u), t = c.getTangentAt(u); c.getPointAt(Math.max(0, u - 0.06), a); c.getPointAt(Math.min(1, u + 0.06), b); mid.copy(a).add(b).multiplyScalar(0.5).sub(at); if (mid.length() < 0.01) mid.set(-at.x, 0.4, -at.z); mid.addScaledVector(t, -mid.dot(t)).normalize(); for (const w of [-1, 1]) { const side = t.clone().cross(mid).multiplyScalar(w * 0.42), d = mid.clone().add(side).normalize(), q = at.clone().addScaledVector(d, r * 0.93); m.add(ball(r * 0.34, q.x, q.y, q.z, 16, 12), 'hide', { color: '#d9828a', rough: 0.3, size: 3, normal: 0.2, grime: 0.1 }) } } }
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4, c = Math.cos(a), s = Math.sin(a) * 0.92, long = i % 2 ? 1 : 0.9, low = i % 2 ? -3.7 : -3.2, up = i === 1 || i === 6
    const h = i === 1 ? 1 : 0.70, pts: V3[] = up ? [[c * 3.0, 0.0, s * 3.0], [c * 5.6, -1.3, s * 5.6], [c * 7.6, 0.4, s * 7.5], [c * 8.2, 3.6 * h, s * 8.0], [c * 7.5, 6.6 * h, s * 7.5], [c * 8.3, 8.7 * h, s * 8.2], [c * 9.6, 8.5 * h, s * 9.3], [c * 9.7, 7.3 * h, s * 9.3]]
      : [[c * 3.0, 0.0, s * 3.0], [c * 4.5, -1.8, s * 4.5], [c * 5.5 * long, low, s * 5.5 * long], [c * 6.9 * long, low + 0.2, s * 6.9 * long], [c * 8.3 * long, low + 0.9, s * 8.5 * long], [c * 9.0 * long, low + 2.0, s * 9.4 * long], [c * 8.6 * long, low + 2.9, s * 9.2 * long]]
    m.add(tube(pts, 1.35, up ? 0.22 : 0.16, 120, 28), 'hide', { ...skin, color: i % 2 ? RED : '#7a2230' }, 0, 0, up ? () => 1.25 : hide); if (up) sucker(pts, 1.35, 0.22)
    const e = pts[pts.length - 1]; m.add(ball(up ? 0.24 : 0.18, ...e, 16, 12), 'hide', skin)
  }
  return m.done()
}

/** The cover paints the hopper's hide greener (tint in the scene): its teeth and tongue are not hide. */
const UNTINT = () => [1.82, 0.37, 3.3] as const
export function hopperWatch(): BufferGeometry {
  const n = 260, m = new Model(), OLIVE = '#5f6a42', DARK = '#343b26', KNEE = [-3.5, 1.0, 3.65] as const, M: Mouth = { y: 0.95, wide: 2.75, high: 1.55, deep: 3.0 }
  const skin = { color: OLIVE, rough: 0.36, size: 7, normal: 0.42, grime: 0.2, wrap: 'box' } as const
  const spots = Array.from({ length: 26 }, (_, i) => [i * 2.4 % 6.2832, 2.2 + (i * 1.13) % 3.0, 0.3 + (i * 0.27) % 0.5] as const)
  const hide = (x: number, y: number, z: number) => { const t = Math.max(0, Math.min(1, (y + 1.5) / 7)), d = 1.5 - 0.7 * t * t * (3 - 2 * t), pale = (1 - t) * (1 - t), a = Math.atan2(z, x); let s = 1; for (const [b, v, r] of spots) { const e = Math.hypot(((a - b + 9.4248) % 6.2832 - 3.1416) * 4.8, y - v); if (e < r * 1.35) s = Math.min(s, e < r ? 0.42 : 0.42 + 0.58 * (e - r) / (r * 0.35)) } return [d * s * (1 + 0.45 * pale), d * s, d * s * (1 + 0.2 * pale)] as const }
  m.add(turned([[0, -1.75], [1.7, -1.7]], 48).scale(1, 1, 0.9), 'lamp', { color: '#ff3a14', glow: 1.8 }, 3)
  const body: [number, number][] = [[1.7, -1.7], [3.1, -1.4], [4.5, -0.3], [5.15, 0.85], [5.3, 1.6], [5.22, 3.2], [4.7, 4.6], [3.5, 5.32], [1.6, 5.5], [0, 5.5]]
  m.add(warp(turned(curved(body, 130), n), p => {
    const a = Math.atan2(p.z, p.x), side = Math.min(1, Math.max(0, 5.2 - p.y)), k = 1 + (0.03 * Math.sin(a * 5 + p.y * 1.3) + 0.012 * Math.sin(a * 11 - p.y * 2.4)) * side; p.x *= k; p.z *= k * 0.9
    const q = p.x > 2 ? inMouth(M, p.y, p.z) : -1; if (q > 0) p.x -= M.deep * Math.min(1, q * 2.4)
  }), 'hide', skin, 0, 0, (x, y, z) => x > 0.5 && inMouth(M, y, z) > 0.03 ? [0.16, 0.022, 0.03] as const : hide(x, y, z))
  m.add(lip(M, (y, z) => 5.32 * Math.sqrt(Math.max(0.1, 1 - (z / 4.95) ** 2)) - (y < 0.6 ? 0.45 * (0.6 - y) ** 1.5 : 0), 0.34), 'hide', skin, 0, 0, () => 0.85)
  m.add(ball(1, 3.5, -0.10, 0, 40, 28, 1.25, 0.42, 1.55), 'hide', { color: '#c43a3a', rough: 0.2, size: 4, normal: 0.3, grime: 0 }, 0, 0, UNTINT)                         // tongue
  for (const [z, h] of [[-1.35, 0.62], [-0.5, 0.45], [0.55, 0.45], [1.4, 0.62]] as const) m.add(turned([[0, -h], [0.16, -h * 0.75], [0.30, 0.1]], 20).translate(4.72 - 0.10 * z * z, M.y + M.high * Math.sqrt(1 - (z / M.wide) ** 2) - 0.12, z), 'hide', { color: '#e8e2c4', rough: 0.3, size: 3, normal: 0.1, grime: 0 }, 0, 0, UNTINT)
  for (let i = 0; i < 7; i++) { const a = 2.2 + i * 0.47 * (i % 2 ? 1 : -1), r = 2.6 + (i % 3) * 0.7; m.add(ball(0.42 + 0.1 * (i % 3), Math.cos(a) * r, 5.28, Math.sin(a) * r * 0.9, 24, 14, 1, 0.5, 1), 'hide', { ...skin, color: DARK }) }
  for (const s of [-1, 1]) {
    const c: V3 = [3.3, 4.75, s * 2.35]
    m.add(ball(1.98, c[0] - 0.62, c[1] - 0.12, c[2], 48, 36), 'hide', skin, 0, 0, () => 0.75)
    eye(m, c, 1.66, [1, 0.38, s * 0.08], '#ff9a1f')
    m.add(tube([[1.2, 5.3, s * 1.0], [0.6, 7.2, s * 1.5], [1.0, 8.6, s * 2.3], [1.9, 9.1, s * 2.9]], 0.24, 0.10, 40, 16), 'hide', { ...skin, color: DARK }); m.add(ball(0.36, 1.95, 9.12, s * 2.95, 24, 18), 'hide', skin, 0, 0, () => 1.8)
    m.add(tube([[0.4, -0.2, s * 3.0], [-1.8, 1.1, s * 3.6], [KNEE[0], KNEE[1], s * KNEE[2]]], 1.9, 1.25, 40, 36), 'hide', skin, 0, 0, hide)
    m.add(tube([[KNEE[0], KNEE[1], s * KNEE[2]], [-3.3, -2.0, s * 3.8], [-2.5, -4.3, s * 3.75]], 1.25, 0.7, 40, 32), 'hide', skin, 0, 0, hide)
    m.add(ball(1.27, KNEE[0], KNEE[1], s * KNEE[2], 36, 24), 'hide', skin, 0, 0, hide)
    m.add(ball(1, -0.9, -4.95, s * 3.8, 40, 20, 2.4, 0.5, 1.1), 'hide', { ...skin, color: DARK, dust: 0.1 })
    m.add(ball(1.0, 2.6, -0.5, s * 2.9, 28, 18), 'hide', skin, 0, 0, hide)
    m.add(tube([[2.6, -0.6, s * 2.9], [4.1, -2.3, s * 3.5], [3.7, -4.7, s * 3.2]], 1.0, 0.62, 40, 28), 'hide', skin, 0, 0, hide)
    for (const t of [-0.55, 0, 0.55]) m.add(ball(0.52, 4.5 - Math.abs(t) * 0.5, -5.0, s * 3.2 + t * 1.5, 24, 16, 1.7, 0.72, 0.85), 'hide', skin, 0, 0, () => 0.9)      // three toes, flat on the net
  }
  return m.done()
}

/** The survey saucer: a dark hull, a clear thick rim with its gold lamps, a cyan canopy. */
export function ufoWatch(): BufferGeometry {
  const n = 160, m = new Model()
  m.add(turned([[0, -2.9], [1.9, -2.95]], n), 'lamp', { color: '#ff3a12', glow: 2.2 }, 3)
  m.add(turned([[1.9, -2.95], [2.5, -3.2], [2.9, -3.2], [3.1, -2.7], [4.9, -1.95], [6.1, -1.45]], n), 'gunmetal', { color: '#3a3a40', wear: 0.05, dust: 0, size: 6, normal: 0.4, grime: 0.3 })
  m.add(turned([[6.1, -1.45], [6.55, -1.42], [6.62, -1.3], [6.62, -0.62], [6.9, -0.52], [7.02, -0.34], [7.02, -0.12], [6.9, 0.06], [6.35, 0.16]], n), 'gunmetal', { color: '#33343a', rough: 0.36, wear: 0.05, dust: 0, size: 6, normal: 0.35, wrap: 'y', grime: 0.3 })
  m.add(turned([[6.35, 0.16], [6.25, 0.22], [6.1, 0.31], [5.3, 0.78], [4.95, 1.02], [4.8, 1.13], [4.72, 1.2]], n), 'panel', { color: '#77797f', metal: 1, rough: 0.34, wear: 0.06, dust: 0, size: 4.4, wrap: 'y', normal: 0.8 })
  m.add(turned(curved([[4.70, 1.10], [4.82, 1.35], [4.86, 1.55], [4.74, 1.80], [4.3, 1.9]], 24), n), 'steel', { dust: 0, wear: 0.05 })
  m.add(turned(curved([[4.3, 1.9], [4.2, 2.9], [3.85, 3.5], [3.2, 3.9], [1.6, 4.0], [0, 4.0]], 90), n), 'visorTint', { color: '#1f7f98', rough: 0.12, metal: 0.9, glow: 0.05, light: '#59e6ff', dust: 0, normal: 0.2, grime: 0.1 })
  for (let i = 0; i < 24; i++) { const a = (i + 0.5) * Math.PI / 12, c = Math.cos(a), s = Math.sin(a); m.add(ball(0.30, c * 6.62, -0.96, s * 6.62, 28, 18), 'lamp', { color: i % 3 === 1 ? '#8dff6a' : '#ffb83a', glow: 2.0 }, 2); m.add(turned([[0.30, 0], [0.44, 0], [0.44, 0.12], [0.30, 0.12]], 24).rotateZ(-Math.PI / 2).translate(6.60, -0.96, 0).rotateY(-a), 'steel', { dust: 0, wear: 0 }) }
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; m.add(turned([[0, -4.0], [0.75, -4.0], [0.8, -3.75], [0.42, -3.6], [0.4, -2.2]], 40).translate(Math.cos(a) * 4.3, 0, Math.sin(a) * 4.3), 'steel', { color: '#8f9094', dust: 0.1 }) }
  return m.done()
}
