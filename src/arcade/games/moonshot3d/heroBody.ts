import { type BufferGeometry, BufferAttribute, BufferGeometry as Geometry, CatmullRomCurve3, CylinderGeometry, Euler, LatheGeometry, Matrix4, OctahedronGeometry, Quaternion, SphereGeometry, TubeGeometry, Uint8BufferAttribute, Vector2, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

/* ============================================================
   THE ASTRONAUT'S SHAPE: one skinned mesh for the whole suit and all
   the hardware, and the two parts of the helmet that need their own
   (the ball and the glass). Rest pose: standing, arms down, facing +Z,
   the helmet's centre at the origin. 1 unit = 1 game pixel.
   ============================================================ */

export const R = 6                                                        // the helmet: the game's ball, exactly
export type P3 = readonly [number, number, number]
/** A real pressure suit is far wider than its helmet: the shoulders stand this far out, the legs this far apart. */
const SX = 8.0, LX = 3.4
/** The pack: half width, half depth, corner, its middle behind the back, top and foot. */
const HX = 6.4, HZ = 2.66, C = 1.08, PZ = -6.45, PT = -2.7, PB = -13.5
/** Where the joints are at rest (left side; the right is its mirror). */
export const AT = {
  neck: [0, -4.6, -0.4], waist: [0, -11.3, -0.2], shoulder: [SX, -7.1, -0.5], elbow: [SX, -12.1, -0.5], wrist: [SX, -16.7, -0.5], knuckle: [SX, -19.4, -0.5],
  hip: [LX, -13.6, -0.1], knee: [LX, -19.2, -0.1], ankle: [LX, -24.6, -0.1],
} as const satisfies Record<string, P3>
/** Bones. Arms and legs: add ARM or LEG for the right side. The "half" bones stand between two others, so joints keep their volume. */
export const BONE = { head: 0, chest: 1, pelvis: 2, upper: 3, elbow: 4, fore: 5, hand: 6, fingers: 7, hip: 13, thigh: 14, knee: 15, shin: 16, foot: 17, whip: 23 } as const
export const ARM = 5, LEG = 5, BONES = 24
export const REST: readonly P3[] = (() => {
  const l: P3[] = [[0, 0, 0], AT.neck, AT.waist], flip = (p: P3): P3 => [-p[0], p[1], p[2]]
  for (const s of [0, 1]) for (const p of [AT.shoulder, AT.elbow, AT.elbow, AT.wrist, AT.knuckle] as P3[]) l.push(s ? flip(p) : p)
  for (const s of [0, 1]) for (const p of [AT.hip, AT.hip, AT.knee, AT.knee, AT.ankle] as P3[]) l.push(s ? flip(p) : p)
  l.push([-4.3, PT - 0.25, PZ + 0.3])
  return l
})()

/* ---- the map: which part of the picture belongs to what (heroMaps.ts paints it) ---- */
export type Rect = readonly [number, number, number, number]              // u0, v0, u1, v1
export const ISLAND = {
  torso: [0.004, 0.504, 0.496, 0.996], leg: [0.504, 0.504, 0.996, 0.996], arm: [0.004, 0.174, 0.496, 0.496], pack: [0.504, 0.204, 0.996, 0.496],
  boot: [0.004, 0.004, 0.246, 0.166], glove: [0.254, 0.004, 0.496, 0.166],
} as const satisfies Record<string, Rect>
/** Small plain patches for hardware, side by side along the foot of the picture. */
export const SWATCH = { titanium: 0, rubber: 1, accent: 2, white: 3, gold: 4, black: 5, hose: 6, light: 7, mitten: 8, dark: 9 } as const
export type Swatch = keyof typeof SWATCH
const patch = (s: Swatch): Rect => { const x = 0.5 + SWATCH[s] * 0.05; return [x + 0.008, 0.02, x + 0.042, 0.18] }

/** Which capsule of the body a bone belongs to, so that nothing shades itself (heroPose.ts, CAPSULES). */
const PART = [9, 0, 0, 2, 2, 3, 3, 3, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8, 8, 9, 9, 0]

/** Only for one suit (the planet's ring, the comet's ice): the rest fold it away. */
export type Only = 0 | 1 | 3
type Weigh = (p: Vector3) => readonly number[]                            // bone, weight, bone, weight

const mirror = (b: number) => b >= BONE.upper && b < BONE.upper + ARM ? b + ARM : b >= BONE.hip && b < BONE.hip + LEG ? b + LEG : b

/** Collects shapes into one skinned geometry. */
export class Suit {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private bone: number[] = []; private weight: number[] = []; private more: number[] = []; private index: number[] = []
  private point(p: Vector3, n: Vector3, u: number, v: number, w: readonly number[], glow: number, only: number, flip: boolean) {
    this.pos.push(flip ? -p.x : p.x, p.y, p.z); this.nor.push(flip ? -n.x : n.x, n.y, n.z); this.uv.push(u, v)
    const b0 = flip ? mirror(w[0]) : w[0], b1 = w.length > 2 ? (flip ? mirror(w[2]) : w[2]) : 0, w0 = Math.round(w[1] * 255)
    this.bone.push(b0, b1, 0, 0); this.weight.push(w0, 255 - w0, 0, 0); this.more.push(PART[w0 > 127 ? b0 : b1], glow, only)
  }
  /** A curved sheet: `at(a, b)`, a once round (0 = front, then towards +X), b along. Its normals come from the curve itself, not from the triangles. */
  sheet(nu: number, rows: readonly number[], at: (a: number, b: number, to: Vector3) => Vector3, uv: (a: number, b: number, p: Vector3) => readonly [number, number], w: Weigh, { both = false, inside = false } = {}) {
    const p = new Vector3(), q = new Vector3(), a1 = new Vector3(), b1 = new Vector3(), n = new Vector3(), e = 1e-3
    for (const flip of both ? [false, true] : [false]) {
      const base = this.pos.length / 3
      for (const b of rows) for (let i = 0; i <= nu; i++) {
        const a = i / nu; at(a, b, p)
        const lo = Math.max(rows[0], b - e), hi = Math.min(rows[rows.length - 1], b + e), mid = (lo + hi) / 2
        at(a + e, mid, a1); at(a - e, mid, q); a1.sub(q); at(a, hi, b1); at(a, lo, q); b1.sub(q); n.crossVectors(b1, a1).normalize()
        if (inside) n.negate()
        const [u, v] = uv(a, b, p); this.point(p, n, u, v, w(p), 0, 0, flip)
      }
      for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < nu; i++) {
        const k = base + j * (nu + 1) + i, l = k + nu + 1
        if (flip !== inside) this.index.push(k, k + 1, l, k + 1, l + 1, l); else this.index.push(k, l, k + 1, k + 1, l, l + 1)
      }
    }
  }
  /** A ready-made shape in one plain patch of the map, fixed to one bone. */
  put(g: BufferGeometry, s: Swatch, bone: number, m?: Matrix4, { both = false, glow = 0, only = 0 as Only, w }: { both?: boolean; glow?: number; only?: Only; w?: Weigh } = {}) {
    if (m) g.applyMatrix4(m)
    const at = g.getAttribute('position'), no = g.getAttribute('normal'), t = g.getAttribute('uv'), r = patch(s), p = new Vector3(), n = new Vector3(), fixed = [bone, 1]
    for (const flip of both ? [false, true] : [false]) {
      const base = this.pos.length / 3
      for (let i = 0; i < at.count; i++) this.point(p.fromBufferAttribute(at, i), n.fromBufferAttribute(no, i), r[0] + (r[2] - r[0]) * (t ? t.getX(i) : 0.5), r[1] + (r[3] - r[1]) * (t ? t.getY(i) : 0.5), w ? w(p) : fixed, glow, only, flip)
      const ix = g.index ? g.index.array : Array.from({ length: at.count }, (_, i) => i)
      for (let i = 0; i < ix.length; i += 3) flip ? this.index.push(base + ix[i], base + ix[i + 2], base + ix[i + 1]) : this.index.push(base + ix[i], base + ix[i + 1], base + ix[i + 2])
    }
    g.dispose()
  }
  done(): BufferGeometry {
    const g = new Geometry(), f = (a: number[], n: number) => new BufferAttribute(new Float32Array(a), n)
    g.setAttribute('position', f(this.pos, 3)).setAttribute('normal', f(this.nor, 3)).setAttribute('uv', f(this.uv, 2)).setAttribute('more', f(this.more, 3))
    g.setAttribute('skinIndex', new Uint8BufferAttribute(this.bone, 4)).setAttribute('skinWeight', new Uint8BufferAttribute(this.weight, 4, true))
    // the legs last, so that they can be left out while they are inside the gun: userData.legs = where they begin
    const leg = (i: number) => { const b = this.bone[this.index[i] * 4 + (this.weight[this.index[i] * 4] > 127 ? 0 : 1)]; return b >= BONE.hip && b < BONE.whip }, first: number[] = [], last: number[] = []
    for (let i = 0; i < this.index.length; i += 3) (leg(i) ? last : first).push(this.index[i], this.index[i + 1], this.index[i + 2])
    g.userData.legs = first.length
    return g.setIndex([...first, ...last])
  }
}

/* ---- small tools ---- */
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
/** Rows of numbers against y, joined by a soft curve. */
function curve(keys: readonly (readonly number[])[]) {
  const n = keys[0].length, out = new Array<number>(n)
  return (t: number) => {                                                 // t: 0 to keys.length - 1
    const i = Math.min(keys.length - 2, Math.max(0, Math.floor(t))), u = t - i, a = keys[Math.max(0, i - 1)], b = keys[i], c = keys[i + 1], d = keys[Math.min(keys.length - 1, i + 2)]
    for (let k = 0; k < n; k++) {
      let m0 = (c[k] - a[k]) / 2, m1 = (d[k] - b[k]) / 2; const s = c[k] - b[k]
      if (s === 0) m0 = m1 = 0; else { const p = m0 / s, q = m1 / s; m0 = p < 0 ? 0 : p > 3 ? 3 * s : m0; m1 = q < 0 ? 0 : q > 3 ? 3 * s : m1 }   // never overshoots
      const u2 = u * u, u3 = u2 * u; out[k] = b[k] * (2 * u3 - 3 * u2 + 1) + m0 * (u3 - 2 * u2 + u) + c[k] * (-2 * u3 + 3 * u2) + m1 * (u3 - u2)
    }
    return out
  }
}
const rowsOf = (keys: number, each: number) => Array.from({ length: (keys - 1) * each + 1 }, (_, i) => i / each)
const power = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** (2 / e)
/** From one bone to the next through the half bone between them, `half` to each side of the joint. */
const joint = (y: number, half: number, a: number, mid: number, b: number): readonly number[] => {
  const t = Math.min(1, Math.max(0, 0.5 - y / (2 * half)))
  return t < 0.5 ? [a, 1 - smooth(0, 0.5, t), mid, smooth(0, 0.5, t)] : [mid, 1 - smooth(0.5, 1, t), b, smooth(0.5, 1, t)]
}
const inRect = (r: Rect, a: number, b: number) => [r[0] + (r[2] - r[0]) * a, r[1] + (r[3] - r[1]) * b] as const
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz)), new Vector3(s, s, s))
const lathe = (pts: readonly (readonly [number, number])[], n: number) => new LatheGeometry(pts.map(p => new Vector2(p[0], p[1])), n)

/* ---- the helmet's own shapes ---- */
const VA = 1.0, VB = 0.7
export const ROUND = 2.5, VISOR = [VA, VB] as const
/** A point on the edge of the visor's opening, in longitude and latitude; `out`: radians outside the glass. */
export const onEdge = (i: number, n: number, out: number) => {
  const p = (i / n) * Math.PI * 2, x = power(Math.cos(p), ROUND), y = power(Math.sin(p), ROUND)
  const nx = Math.sign(x) * Math.abs(x) ** (ROUND - 1) / VA, ny = Math.sign(y) * Math.abs(y) ** (ROUND - 1) / VB, l = Math.hypot(nx, ny) || 1
  return [x * VA + nx / l * out, y * VB + ny / l * out - 0.03]
}
const facing = (lon: number, lat: number, r: number, to = new Vector3()) => to.set(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)).multiplyScalar(r)

/** The ball behind the visor's rim; its map runs round the axis that looks out of the visor. */
export function shellShape(n: number, m: number): BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [], p = new Vector3()
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const [a, b] = onEdge(i % n, n, 0.01); facing(a, b, 1, p)
    const t = (j / m) ** 0.9, th = Math.acos(p.z) * (1 - t) + Math.PI * t; let ps = Math.atan2(p.y, p.x); if (ps < -1e-6) ps += Math.PI * 2; if (i === n) ps = Math.PI * 2
    p.set(Math.sin(th) * Math.cos(ps), Math.sin(th) * Math.sin(ps), Math.cos(th)); pos.push(p.x * R, p.y * R, p.z * R); nor.push(p.x, p.y, p.z); uv.push(ps / (Math.PI * 2), th / Math.PI)
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, l = k + n + 1; index.push(k, l, k + 1, k + 1, l, l + 1) }
  const g = new Geometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  return g.setIndex(index)
}
/** The glass: a little under the ball at its edge, exactly the ball in the middle. uv: -1 to 1 across the opening. */
export function glassShape(n: number, m: number): BufferGeometry {
  const pos: number[] = [], uv: number[] = [], index: number[] = [], p = new Vector3()
  for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
    const t = 1 - (j / m) * 0.998, [a, b] = onEdge(i % n, n, 0); facing(a * t, (b + 0.03) * t - 0.03, R - 0.03 - 0.1 * t ** 8, p); pos.push(p.x, p.y, p.z); uv.push(a * t / VA, (b + 0.03) * t / VB)
  }
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const k = j * (n + 1) + i, l = k + n + 1; index.push(k, k + 1, l, k + 1, l + 1, l) }
  const g = new Geometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  return g.setIndex(index)
}

/* ---- the whole suit ---- */
/** y, half width, depth in front, depth behind */
const TORSO = [[-4.55, 4.5, 4.1, 3.9], [-5.3, 6.0, 4.4, 4.0], [-6.2, 7.1, 4.7, 4.1], [-7.6, 7.4, 4.9, 4.0], [-9.2, 6.8, 4.8, 3.9], [-10.7, 5.7, 4.3, 3.7], [-11.4, 5.5, 4.1, 3.7], [-12.3, 6.0, 4.3, 4.1], [-13.4, 6.2, 4.2, 4.2], [-14.5, 5.6, 3.7, 3.9], [-15.4, 3.5, 2.8, 2.9], [-15.8, 0.05, 0.05, 0.05]] as const
/** y from the shoulder, radius */
const SLEEVE = [[1.95, 0.05], [1.75, 1.4], [1.1, 2.5], [0.1, 2.95], [-1.2, 2.85], [-2.35, 2.45], [-3.2, 2.75], [-3.8, 2.3], [-4.4, 2.8], [-5.0, 2.3], [-5.6, 2.8], [-6.2, 2.3], [-7.0, 2.55], [-8.0, 2.2], [-8.7, 1.95], [-9.4, 1.9]] as const   // the elbow is a bellows
/** y from the hip, radius */
const TROUSER = [[1.5, 0.05], [1.3, 1.7], [0.6, 3.0], [-0.5, 3.45], [-1.9, 3.4], [-3.2, 3.0], [-3.9, 3.25], [-4.5, 2.75], [-5.1, 3.3], [-5.7, 2.8], [-6.3, 3.3], [-6.9, 2.75], [-7.8, 3.0], [-8.9, 2.75], [-10.2, 2.6], [-11.2, 2.65], [-11.6, 2.4]] as const   // and so is the knee
/** z from the ankle, half width, top, bottom */
const BOOT = [[-3.1, 0.05, -0.8, -0.85], [-2.95, 1.5, 0.2, -1.6], [-2.3, 2.4, 1.3, -1.8], [-0.5, 2.8, 1.8, -1.8], [1.2, 2.75, 1.1, -1.8], [2.9, 2.75, 0.2, -1.8], [4.2, 2.5, -0.25, -1.75], [4.95, 1.6, -0.7, -1.55], [5.15, 0.05, -1.1, -1.15]] as const
export const SPAN = { torso: [-4.55, -15.8], arm: [1.95, -9.4], leg: [1.5, -11.6] } as const

/** The seams that glow in the suit's own lamp colour, steadily: the ring at each wrist, and more quietly the neck's ring, the belt and the boots' cuffs. A
    lamp glows at 2 or more (and those may blink: a suit's shader tells them apart by LAMP). */
const CUFF = 1.6, SEAM = 0.38
export const LAMP = 1.7

/** level 2: High. 1: Medium. 0: Low, about two thirds of Medium. */
export function suitShape(level: number): BufferGeometry {
  const fine = level > 1
  const s = new Suit(), { chest, pelvis, head, upper, elbow, fore, hand, fingers, hip, thigh, knee, shin, foot } = BONE, N = (hi: number, lo: number) => fine ? hi : level || lo < 5 ? lo : Math.max(5, Math.round(lo * 0.62))

  /* cloth */
  const bodice = curve(TORSO), span = SPAN.torso
  s.sheet(N(32, 20), rowsOf(TORSO.length, N(2, 1)), (a, b, to) => {
    const k = bodice(b), p = a * Math.PI * 2, x = Math.sin(p), z = Math.cos(p)
    return to.set(power(x, 2.5) * k[1], k[0], power(z, 2.5) * (z > 0 ? k[2] : k[3]) - 0.3)
  }, (a, _, p) => inRect(ISLAND.torso, a, (p.y - span[1]) / (span[0] - span[1])), p => { const t = smooth(-10.4, -12.2, p.y); return [chest, 1 - t, pelvis, t] })

  const tube = (keys: readonly (readonly number[])[], n: number, each: number, at: P3, rect: Rect, w: Weigh, bend: number, lump: number) => {
    const c = curve(keys), top = keys[0][0], end = keys[keys.length - 1][0]
    s.sheet(n, rowsOf(keys.length, each), (a, b, to) => {
      const k = c(b), p = a * Math.PI * 2, y = k[0], near = Math.exp(-(((y - bend) / 1.9) ** 2))
      const r = k[1] * (1 + lump * Math.sin(y * 5.1 + 1.1 * Math.sin(p + 0.7)) * (0.35 + near) * smooth(0.5, 1.5, k[1]))
      return to.set(at[0] + Math.sin(p) * r, at[1] + y, at[2] + Math.cos(p) * r)
    }, (a, _, p) => inRect(rect, a, (p.y - at[1] - end) / (top - end)), w, { both: true })
  }
  tube(SLEEVE, N(18, 11), N(2, 1), AT.shoulder, ISLAND.arm, p => joint(p.y - AT.elbow[1], 1.7, upper, elbow, fore), -5, fine ? 0.045 : 0)
  tube(TROUSER, N(20, 12), N(2, 1), AT.hip, ISLAND.leg, p => p.y > AT.hip[1] - 2.6 ? joint(p.y - AT.hip[1] + 0.6, 1.6, hip, hip, thigh) : joint(p.y - AT.knee[1], 1.9, thigh, knee, shin), -5.6, fine ? 0.045 : 0)

  /* boots: the shoe, then a thick sole */
  const last = curve(BOOT), A = AT.ankle
  s.sheet(N(20, 12), rowsOf(BOOT.length, N(2, 1)), (a, b, to) => {
    const k = last(b), p = a * Math.PI * 2, x = Math.sin(p), y = Math.cos(p)
    return to.set(A[0] - power(x, 2.7) * k[1], A[1] + (k[2] + k[3]) / 2 + power(y, 2.7) * (k[2] - k[3]) / 2, A[2] + k[0])
  }, (a, _, p) => inRect(ISLAND.boot, a, (p.z - A[2] + 3.1) / 8.25), () => [foot, 1], { both: true })
  const sole = (g: number, y: number) => (a: number, to: Vector3) => { const p = a * Math.PI * 2, z = power(Math.cos(p), 2.6), x = power(Math.sin(p), 2.6); return to.set(A[0] + x * (2.95 - 0.3 * smooth(0.1, -0.9, z) - 0.15 * smooth(0.5, 1, z)) * g, A[1] + y, A[2] + 1.0 + z * 4.3 * g) }
  const soles = [sole(0.86, -1.1), sole(1, -1.25), sole(1.02, -2.1), sole(0.95, -2.3), sole(0.02, -2.3)], rub = patch('rubber')
  s.sheet(N(26, 16), [0, 1, 2, 3, 4], (a, b, to) => { const i = Math.min(3, Math.floor(b)), t = b - i, q = new Vector3(); soles[i](a, to); return to.lerp(soles[i + 1](a, q), t) }, (a, b) => inRect(rub, a, b / 4), () => [foot, 1], { both: true })

  /* gloves: palm on the hand, fingers on their own bone, a little curled at rest */
  const W = AT.wrist, palm = curve([[1.3, 1.8, 1.85], [0.3, 1.75, 1.85], [-0.6, 1.4, 1.7], [-1.75, 1.3, 1.95], [-2.75, 1.1, 1.95], [-3.2, 0.7, 1.55], [-3.35, 0.05, 0.05]])
  s.sheet(N(16, 10), rowsOf(7, 1), (a, b, to) => { const k = palm(b), p = a * Math.PI * 2; return to.set(W[0] + power(Math.sin(p), 2.4) * k[1], W[1] + k[0], W[2] + power(Math.cos(p), 2.4) * k[2]) }, (a, _, p) => inRect(ISLAND.glove, a, (p.y - W[1] + 3.35) / 4.65), () => [hand, 1], { both: true })
  const finger = (x: number, y: number, z: number, dir: P3, len: number, r: number, curl: number, bone: number) => {
    const rad = curve([[0, r], [0.45, r * 1.05], [0.6, r], [0.82, r * 0.98], [0.95, r * 0.78], [1, 0.02]]), d = new Vector3(...dir).normalize(), side = new Vector3(0, 0, 1).cross(d).normalize().negate(), across = new Vector3().crossVectors(side, d), r0 = patch('mitten')
    s.sheet(N(8, 5), fine ? rowsOf(6, 1) : [0, 1.5, 3, 4, 5], (a, b, to) => {
      const k = rad(b), p = a * Math.PI * 2, u = k[0] * len, bend = curl * k[0], cx = Math.sin(bend) * u * 0.6, cy = Math.cos(bend * 0.6) * u, nx = Math.cos(bend)
      return to.set(x, y, z).addScaledVector(d, cy + Math.sin(bend) * Math.sin(p) * k[1]).addScaledVector(side, cx - Math.sin(p) * k[1] * nx).addScaledVector(across, Math.cos(p) * k[1])
    }, (a, b) => inRect(r0, a, 0.96 - b * 0.18), () => [bone, 1], { both: true })
  }
  ;[[-1.38, 2.6], [-0.46, 2.95], [0.46, 2.8], [1.38, 2.3]].forEach(([z, len]) => finger(W[0] - 0.05, W[1] - 2.7, W[2] - z, [0, -1, -z * 0.085], len, 0.72, 0.50, fingers))
  finger(W[0] - 0.5, W[1] - 1.1, W[2] + 1.5, [-0.35, -0.8, 0.42], 2.5, 0.8, 0.4, hand)

  /* the pack: a box with round corners, its map by length along the outline */
  const per = 2 * (2 * HX - 2 * C) + 2 * (2 * HZ - 2 * C) + 2 * Math.PI * C
  const box = (a: number, k: number, y: number, to: Vector3) => {
    let d = (((a % 1) + 1) % 1) * per; const fx = HX - C, fz = HZ - C, q = Math.PI * C / 2; let x = 0, z = 0
    if (d < fx) { x = d; z = HZ } else if ((d -= fx) < q) { x = fx + Math.sin(d / C) * C; z = fz + Math.cos(d / C) * C } else if ((d -= q) < 2 * fz) { x = HX; z = fz - d }
    else if ((d -= 2 * fz) < q) { x = fx + Math.cos(d / C) * C; z = -fz - Math.sin(d / C) * C } else if ((d -= q) < 2 * fx) { x = fx - d; z = -HZ } else if ((d -= 2 * fx) < q) { x = -fx - Math.sin(d / C) * C; z = -fz - Math.cos(d / C) * C }
    else if ((d -= q) < 2 * fz) { x = -HX; z = -fz + d } else if ((d -= 2 * fz) < q) { x = -fx - Math.cos(d / C) * C; z = fz + Math.sin(d / C) * C } else { x = -fx + (d - q); z = HZ }
    const narrow = 1 - 0.13 * smooth(-7, PT, y)
    return to.set(x * k * narrow, y, PZ + z * k)
  }
  const stack: [number, number][] = [[0.02, PT], [0.82, PT], [0.95, PT - 0.14], [1, PT - 0.55], [1, -6.5], [1, -9], [1, PB + 0.55], [0.95, PB + 0.14], [0.82, PB], [0.02, PB]], corner = Math.PI * C / 2 / per
  const turns: number[] = []; { let a = (HX - C) / per; for (const w of [2 * (HZ - C), 2 * (HX - C), 2 * (HZ - C), 2 * (HX - C)]) { const m = N(4, 2); for (let i = 0; i <= m; i++) turns.push(a + corner * i / m); a += corner + w / per } }
  const wrap = [turns[turns.length - 1] - 1, ...turns]
  s.sheet(wrap.length - 1, stack.map((_, i) => i), (a, b, to) => {
    const f = a * (wrap.length - 1), i = Math.max(0, Math.min(wrap.length - 2, Math.floor(f))), r = wrap[i] + (wrap[i + 1] - wrap[i]) * (f - i), j = Math.min(stack.length - 2, Math.floor(b)), t = b - j
    return box(r, stack[j][0] + (stack[j + 1][0] - stack[j][0]) * t, stack[j][1] + (stack[j + 1][1] - stack[j][1]) * t, to)
  }, (a, _, p) => { const f = Math.round(a * (wrap.length - 1)); return inRect(ISLAND.pack, wrap[f] - wrap[0], (p.y - PB) / (PT - PB)) }, () => [chest, 1])

  /* ---- hardware ---- */
  const n = N(24, 14), m = N(18, 10)
  // neck: a dark bellows under the ball, a metal ring on the suit
  s.put(lathe([[3.6, -1.6], [4.15, -0.9], [3.8, -0.5], [4.2, 0], [3.8, 0.5]], n), 'rubber', chest, place(0, -4.6, -0.3))
  s.put(lathe([[4.5, -1.0], [5.2, -0.85], [5.35, 0.25], [5.1, 0.9], [4.5, 0.95]], n), 'titanium', chest, place(0, -4.85, -0.3), { glow: SEAM })   // wide: the ball sits in it
  // the waist's bearing
  { const g = lathe([[0.92, -0.42], [1.06, -0.36], [1.08, 0.3], [0.94, 0.4]], n); g.scale(5.5, 1, 3.92); s.put(g, 'titanium', chest, place(0, -11.15, -0.1), { glow: SEAM }) }
  // arms: a bearing above the elbow, a cuff at the wrist; legs: a band above the boot
  const ring = (r: number, h: number, k = m) => lathe([[r - 0.14, -h], [r + 0.05, -h * 0.8], [r + 0.07, h * 0.8], [r - 0.14, h]], k)
  s.put(ring(2.6, 0.32), 'titanium', upper, place(SX, -9.45, -0.5), { both: true })
  s.put(ring(2.08, 0.5), 'accent', fore, place(SX, -15.75, -0.5), { both: true, glow: CUFF }); s.put(ring(2.0, 0.2), 'titanium', fore, place(SX, -16.42, -0.5), { both: true })
  s.put(ring(2.85, 0.38), 'dark', shin, place(LX, -23.7, -0.1), { both: true, glow: SEAM })

  // the chest unit, with its knobs, screen and connectors
  s.put(new RoundedBoxGeometry(6.4, 3.5, 1.7, N(2, 1), 0.3), 'white', chest, place(0, -8.7, 4.75, -0.04))
  s.put(new RoundedBoxGeometry(2.5, 1.25, 0.16, 1, 0.06), 'black', chest, place(-1.4, -8.35, 5.64, -0.04))
  s.put(new CylinderGeometry(0.48, 0.56, 0.42, N(12, 7)), 'dark', chest, place(1.05, -8.2, 5.7, Math.PI / 2)); s.put(new CylinderGeometry(0.4, 0.46, 0.38, N(12, 7)), 'accent', chest, place(2.35, -8.2, 5.68, Math.PI / 2))
  s.put(new SphereGeometry(0.3, N(8, 5), N(6, 4)), 'light', chest, place(2.3, -9.55, 5.6), { glow: 2.2 })
  // hoses from the pack, under the arms, to the chest
  const pipe = (pts: P3[], r: number, k: Swatch, to = chest, both = true) => s.put(new TubeGeometry(new CatmullRomCurve3(pts.map(p => new Vector3(...p))), N(14, 9), r, N(7, 5)), k, to, undefined, { both })
  pipe([[5.2, -10.3, -4.3], [6.5, -10.5, -1.4], [5.9, -10.1, 2.6], [3.9, -9.7, 4.8], [2.9, -9.2, 5.0]], 0.5, 'hose')
  if (fine) pipe([[4.6, -5.3, -4.0], [6.0, -5.3, -0.4], [5.2, -6.3, 3.4], [3.0, -7.3, 4.8]], 0.36, 'dark')

  // the pack's hardware: two slim tanks, four thrusters, a handle, a beacon and an aerial
  s.put(lathe([[0, -4.4], [0.7, -4.25], [1.12, -3.8], [1.18, 3.7], [0.78, 4.3], [0.42, 4.45], [0.4, 4.85], [0, 4.85]], N(14, 8)), 'gold', chest, place(HX + 0.75, -8.4, PZ - 0.2), { both: true })
  for (const y of fine ? [-6.0, -10.8] : [-8.4]) s.put(ring(1.26, 0.2, N(14, 8)), 'dark', chest, place(HX + 0.75, y, PZ - 0.2), { both: true })
  const bell: [number, number][] = [[0.78, -1.25], [0.62, -0.6], [0.36, -0.1], [0.46, 0.15], [0.46, 0.5]]
  s.put(lathe(bell, N(14, 9)), 'dark', chest, place(4.0, PB - 0.3, PZ - 0.1, 0, 0, 0, 1.4), { both: true }); s.put(lathe([...bell].reverse().slice(2).map(([r, y]) => [r * 0.93, y] as const), N(14, 9)), 'black', chest, place(4.0, PB - 0.3, PZ - 0.1, 0, 0, 0, 1.4), { both: true })
  if (fine) s.put(lathe([[0.4, -0.7], [0.28, -0.1], [0.34, 0.2]], 10), 'dark', chest, place(5.6, PT - 0.6, PZ - 0.8, 0, 0, 2.2, 1.3), { both: true })
  s.put(new TubeGeometry(new CatmullRomCurve3([[-2.1, PT - 0.05, PZ - 0.2], [-1.9, PT + 0.9, PZ - 0.2], [1.9, PT + 0.9, PZ - 0.2], [2.1, PT - 0.05, PZ - 0.2]].map(p => new Vector3(...p))), N(12, 6), 0.26, N(6, 4)), 'titanium', chest)
  s.put(new SphereGeometry(0.45, N(10, 6), N(6, 4)), 'light', chest, place(0, -4.6, PZ - HZ - 0.02), { glow: 2.4 })
  const whip = REST[BONE.whip], rod = (y: number) => place(whip[0], whip[1], whip[2], -0.35).multiply(place(0, y, 0))
  s.put(new CylinderGeometry(0.09, 0.15, 4.6, 5, N(4, 2), true), 'titanium', BONE.whip, rod(2.3)); s.put(new CylinderGeometry(0.32, 0.4, 0.5, N(10, 6)), 'dark', BONE.whip, rod(0.1)); s.put(new SphereGeometry(0.3, N(8, 5), N(6, 4)), 'light', BONE.whip, rod(4.7), { glow: 2.6 })

  /* ---- on the helmet ---- */
  // the visor's frame: thin, metal, hardly proud of the ball; and a short shade over the brow
  const frame = curve([[-0.02, 5.7], [0.0, 6.0], [0.025, 6.08], [0.055, 6.08], [0.085, 5.93]]), metal = patch('titanium')
  s.sheet(N(56, 34), fine ? [0, 1, 2, 3, 4] : [0, 1.2, 3, 4], (a, b, to) => { const k = frame(b), [x, y] = onEdge(a * 56, 56, k[0]); return facing(x, y, k[1], to) }, (a, b) => inRect(metal, a, b / 4), () => [head, 1])
  // hinges, and a lamp on each temple
  for (const flat of [1]) {
    const lon = 1.62, out = facing(lon, -0.02, 1), turn = (r: number, up = 0) => new Matrix4().compose(facing(lon, up, r), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), out), new Vector3(1, 1, 1))
    s.put(lathe([[1.52, -0.5], [1.52, -0.02], [1.5, 0.05], [1.42, 0.12], [1.36, 0.14], [1.02, 0.15], [0.97, 0.13], [0.95, -0.02]], N(18, 10)), 'white', head, turn(5.93), { both: true })
    s.put(lathe([[0.98, -0.02], [0.62, -0.01], [0.58, 0.02], [0.55, 0.13], [0.5, 0.17], [0, 0.19]], N(14, 8)), 'dark', head, turn(5.99), { both: true })
    s.put(new RoundedBoxGeometry(0.75, 0.85, 1.5, N(2, 1), 0.25), 'dark', head, new Matrix4().compose(facing(1.3, 0.62, 5.95), new Quaternion().setFromUnitVectors(new Vector3(1, 0, 0), facing(1.3, 0.62, 1)), new Vector3(1, 1, 1)), { both: true })
    s.put(new SphereGeometry(0.26 * flat, N(8, 5), N(6, 4)), 'light', head, new Matrix4().makeTranslation(...facing(1.19, 0.62, 6.02).toArray()), { both: true, glow: 3 })
  }
  /* ---- for one suit only ---- */
  const hoop = N(56, 30), tilt = place(0, 0, 0, -0.92, 0, 0.10)
  s.put(lathe([[6.12, -0.1], [6.42, -0.12], [6.55, 0], [6.42, 0.12], [6.12, 0.1]], hoop), 'titanium', head, tilt, { only: 3 })
  if (fine) for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283; s.put(new SphereGeometry(0.17, 6, 4), 'light', head, tilt.clone().multiply(place(Math.sin(a) * 6.5, 0, Math.cos(a) * 6.5)), { only: 3, glow: 2 }) }
  const ice = (x: number, y: number, z: number, h: number, rx: number, rz: number, bone: number) => { const g = new OctahedronGeometry(1, 0); g.scale(0.34 + h * 0.1, h, 0.3 + h * 0.08); s.put(g, 'light', bone, place(x, y, z, rx, h * 3, rz), { only: 1, glow: 0.12 }) }
  for (const [x, y, z, h, rx, rz, b] of [[7.7, -4.4, -0.8, 1.5, -0.2, -0.5, upper], [9.2, -5.0, -0.4, 1.1, 0.1, -0.9, upper], [6.4, -4.6, 0.6, 1.0, 0.3, -0.1, upper], [-7.9, -4.4, -0.8, 1.6, -0.2, 0.5, upper + ARM], [-9.3, -5.1, -0.2, 1.1, 0.2, 1.0, upper + ARM], [3.4, PT - 0.1, PZ - 1.0, 1.7, -0.5, -0.3, chest], [1.7, PT - 0.1, PZ - 0.4, 1.2, -0.3, 0.1, chest], [-5.0, PT - 0.3, PZ - 0.8, 1.4, -0.4, 0.4, chest], [5.6, PT - 1.5, PZ - 2.2, 1.2, -0.8, -0.7, chest]] as const) ice(x, y, z, h, rx, rz, b)
  return s.done()
}
