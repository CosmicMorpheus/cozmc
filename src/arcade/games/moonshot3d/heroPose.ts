import { Bone, Matrix4, Quaternion, Skeleton, Vector3, Vector4 } from 'three'
import { AT, BONE, BONES, REST } from './heroBody'

/* ============================================================
   THE ASTRONAUT'S MOVEMENT. A pose is a list of numbers: how the body
   lies, where the visor looks, where each hand and foot is. Every
   picture mixes a target from a few drawn poses and lets each number
   follow it like a weight on a spring, so limbs lag, swing and settle
   and nothing ever jumps. The skeleton is then worked out from the
   numbers: elbows and knees by the lengths of the limbs, and nothing
   may go below the ground. It reads the game and never changes it.
   ============================================================ */

/* Where each number lives. "low" is the arm or leg on the side of the ground when the chest faces us, "high" the other. */
export const P = {
  lie: 0,                                                                 // which way the head points, in the picture's plane (radians, 0 = right)
  face: 1,                                                                // turn about that line: 0 = chest at the ground (travelling right), PI/2 = chest at us
  deep: 2,                                                                // head nearer to us than the feet
  bow: 3, side: 4, twist: 5,                                              // the waist
  look: 6,                                                                // x, y, z of where the visor points
  up: 9,                                                                  // how much the head stays upright, 0 to 1
  low: 10, high: 20,                                                      // arms: hand x (outward) y z, elbow x y z, turn, bend, curl, -
  legLow: 30, legHigh: 38,                                                // legs: foot x y z, knee x y z, ankle, -
  back: 46,                                                               // how far behind the helmet's plane the body is
  pull: 47,                                                               // stretched, 1 = not
} as const
export const SIZE = 48
type Limb = readonly number[]
interface Drawn { bow?: number; side?: number; twist?: number; low: Limb; high: Limb; legLow: Limb; legHigh: Limb }
const drawn = (d: Drawn) => {
  const a = new Float32Array(SIZE); a[P.bow] = d.bow ?? 0; a[P.side] = d.side ?? 0; a[P.twist] = d.twist ?? 0
  a.set(d.low, P.low); a.set(d.high, P.high); a.set(d.legLow, P.legLow); a.set(d.legHigh, P.legHigh); a[P.pull] = 1
  return a
}
/* hand and elbow from the shoulder, foot and knee from the hip, in the body's own axes: x outward, y to the head, z to the front */
const POSES = {
  /** Shot out of the gun, or thrown up hard: a needle. */
  needle: drawn({ bow: -0.10, low: [1.2, -9.1, -1.6, 0.9, -0.2, -1, 0.2, 0, 0.5], high: [1.5, -8.9, -1.0, 1, -0.2, -0.8, 0.2, 0, 0.5], legLow: [0.1, -10.4, -1.6, 0.1, 0, 1, -0.75], legHigh: [0.3, -9.9, -2.9, 0.1, 0, 1, -0.85] }),
  /** Falling free: arms and knees apart, everything loose. */
  loose: drawn({ bow: -0.16, side: 0.05, low: [6.0, -3.6, 3.0, 0.8, -0.5, -0.7, 0.3, 0.1, 0.4], high: [7.6, 1.2, 0.0, 0.2, -0.9, -0.6, 0.2, -0.1, 0.3], legLow: [1.7, -7.7, -4.6, 0.35, 0.1, 1, -0.5], legHigh: [2.4, -9.3, -1.6, 0.5, 0, 1, -0.4] }),
  /** Wide open, as swimmers float: a star. */
  star: drawn({ bow: -0.24, side: -0.04, low: [8.6, -1.4, 1.6, 0.4, -0.7, -0.7, 0.15, 0, 0.25], high: [8.0, 4.2, -0.6, 0.6, -0.4, -0.8, 0.15, 0, 0.2], legLow: [3.6, -9.2, -2.2, 0.6, 0.1, 1, -0.5], legHigh: [4.4, -9.0, -0.6, 0.7, 0, 1, -0.45] }),
  /** Loosely curled, one knee drawn up. */
  curl: drawn({ bow: 0.34, side: 0.08, low: [3.8, -5.6, 5.0, 1, -0.5, -0.4, 0.3, 0.1, 0.55], high: [6.2, -4.2, 3.2, 1, -0.2, -0.6, 0.3, 0, 0.45], legLow: [1.0, -8.4, -3.2, 0.3, 0.2, 1, -0.4], legHigh: [1.5, -4.9, 1.8, 0.4, 0.6, 1, -0.05] }),
  /** Drawn in to pass something close: arms along the chest, knees together. */
  slim: drawn({ bow: 0.02, low: [0.6, -7.6, 3.2, 1, -0.2, -0.9, 0.3, 0.2, 0.5], high: [0.8, -7.8, 2.8, 1, -0.2, -0.8, 0.3, 0.2, 0.5], legLow: [-0.3, -10.4, -1.8, 0, 0.1, 1, -0.75], legHigh: [0.0, -10.0, -2.6, 0.1, 0.1, 1, -0.8] }),
  /** Reaching for the ground, knees coming up. */
  reach: drawn({ bow: 0.42, low: [2.9, 6.4, 5.2, 1, -0.2, -0.4, 0.4, -0.5, 0], high: [4.0, 5.2, 6.0, 1, 0, -0.3, 0.4, -0.5, 0.05], legLow: [0.9, -5.6, 2.6, 0.4, 0.4, 1, 0.1], legHigh: [1.7, -7.4, 0.0, 0.5, 0.4, 1, -0.1] }),
  /** Folded up by a bounce. */
  tuck: drawn({ bow: 0.85, low: [3.0, 0.4, 5.8, 1, -0.6, -0.2, 0.3, 0.2, 0.8], high: [3.6, -1.4, 6.0, 1, -0.4, -0.2, 0.3, 0.2, 0.8], legLow: [0.7, -3.0, 2.2, 0.3, 0.7, 1, 0.15], legHigh: [1.2, -4.0, 1.4, 0.5, 0.6, 1, 0] }),
  /** The jets push from the back: arms thrown out and down, legs left behind. */
  kick: drawn({ bow: -0.32, low: [5.2, -6.0, -2.2, 0.8, 0.1, -1, 0.2, 0.2, 0.1], high: [6.2, -4.6, -1.8, 0.8, 0.2, -1, 0.2, 0.2, 0.1], legLow: [0.7, -9.8, -3.2, 0.2, 0, 1, -0.8], legHigh: [1.5, -8.0, -5.4, 0.3, 0, 1, -0.7] }),
  /** Along the ground on one side, arms braced ahead. */
  slide: drawn({ bow: 0.12, side: 0.10, low: [2.6, 5.4, 5.4, 1, -0.6, 0.2, 0.3, -0.3, 0.1], high: [2.6, 1.6, 6.6, 1, 0.2, -0.2, 0.5, -0.4, 0.2], legLow: [0.4, -9.6, 1.6, 0.2, 0.2, 1, -0.3], legHigh: [1.8, -8.0, 3.4, 0.6, 0.5, 1, 0] }),
  /** Come to rest: propped on an elbow, one knee up. */
  rest: drawn({ bow: 0.20, side: -0.10, low: [2.4, -2.2, 5.6, 0.5, -1, 0.1, 0.8, 0, 0.55], high: [2.4, -7.4, 3.4, 1, 0, -0.5, 0.3, 0.1, 0.4], legLow: [0.3, -9.9, 2.0, 0.2, 0.3, 1, -0.25], legHigh: [0.4, -5.0, 3.2, 1.0, 0.5, 1, 0.1] }),
  /** In the octopus's arms: pushing, kicking. */
  fight: drawn({ bow: 0.18, low: [5.0, -4.6, 3.6, 1, -0.4, -0.4, 0.2, -0.4, 0.1], high: [7.4, -0.6, 0.6, 0.6, -0.6, -0.8, 0.2, -0.3, 0.1], legLow: [0.8, -8.0, 2.8, 0.3, 0.4, 1, 0], legHigh: [1.8, -6.6, -2.6, 0.5, 0.2, 1, -0.4] }),
  /** Drawn out long, arms ahead, into the hole. */
  drawnOut: drawn({ bow: -0.05, low: [1.4, 8.6, 2.0, 1, 0, -0.4, 0.2, 0, 0], high: [2.6, 7.6, 3.0, 1, 0, -0.4, 0.2, 0, 0], legLow: [0.1, -10.6, -0.8, 0, 0, 1, -0.9], legHigh: [0.9, -10.0, -2.2, 0, 0, 1, -0.9] }),
  /** In the gun's mouth: hands on the rim, elbows up and out, as out of a hatch. */
  loaded: drawn({ bow: 0.05, low: [-2.0, 1.2, 4.5, 1, 0.8, 0, 0.6, 0.6, 0.7], high: [-2.0, 1.2, 4.5, 1, 0.8, 0, 0.6, 0.6, 0.7], legLow: [0, -9.5, 1, 0, 0, 1, -0.5], legHigh: [0, -9.5, 1, 0, 0, 1, -0.5] }),
}
type PoseName = keyof typeof POSES

/** For shading: the body as capsules, a to b with a radius, in this order (heroBody.ts, PART). The last is the helmet. */
export const CAPSULES = 10
const RADII = [4.4, 2.7, 2.2, 1.9, 2.2, 1.9, 2.8, 2.4, 2.8, 2.4]

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** What moves the body in one picture. Heights are above the ground. */
export interface Moment {
  dt: number; snap: boolean; now: number; calm: boolean
  phase: string; t: number
  high: number; vx: number; vy: number; look: 1 | -1                      // the helmet's centre, speed (y up), way
  fold: number                                                            // the game's squash: above 0 pressed flat, below 0 drawn tall
  puff: number                                                            // seconds since the jets fired
  toHole: number                                                          // the way to the hole's middle, radians
  aim: number; charge: number                                             // in the gun: its angle, and how far down they duck
  tries: number                                                           // jets used so far: a new way to fly after each
  block: readonly Block[]                                                 // what they are about to pass, or have just passed
}
/** Something the helmet will miss: its middle from the helmet's (y up), its radius in the game, and how much it matters now, 0 to 1. */
export interface Block { x: number; y: number; r: number; w: number }

export function createPose() {
  const now = new Float32Array(SIZE), speed = new Float32Array(SIZE), goal = new Float32Array(SIZE), stiff = new Float32Array(SIZE).fill(11)
  for (let i = P.low; i < P.back; i++) stiff[i] = i < P.legLow ? 13 : 10
  stiff[P.lie] = 9; stiff[P.face] = 7; stiff[P.look] = stiff[P.look + 1] = stiff[P.look + 2] = 11; stiff[P.back] = stiff[P.pull] = 14
  const bones = Array.from({ length: BONES }, () => new Bone()), skeleton = new Skeleton(bones, REST.map(p => new Matrix4().makeTranslation(-p[0], -p[1], -p[2])))
  const capsA = Array.from({ length: CAPSULES }, () => new Vector4()), capsB = Array.from({ length: CAPSULES }, () => new Vector3())
  const head = new Quaternion(), feet = new Vector3(), hips = new Vector3(), nozzle = [new Vector3(), new Vector3()], down = new Vector3()

  /* ---- scratch ---- */
  const U = new Vector3(), F = new Vector3(), X = new Vector3(), V = new Vector3(), H = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), e = new Vector3(), pole = new Vector3(), off = new Vector3()
  const chestQ = new Quaternion(), hipQ = new Quaternion(), q = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), m = new Matrix4(), one = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0), FRONT = new Vector3(0, 0, 1)
  const neck = new Vector3(), waist = new Vector3(), pull = new Matrix4()
  let floor = -1e9, long = 1, turning = 0, clearing = 0, brace = 0, ahead = 1, bounces = 0, block: readonly Block[] = []
  const wrap = (v: number) => v - Math.PI * 2 * Math.round(v / (Math.PI * 2))
  /** Near misses must look like misses: a hand or foot is moved out of the circle of whatever goes by, and the joint behind it bends away. */
  const keepOut = (at: Vector3, pad: number, joint: Vector3) => {
    for (const o of block) if (o.w > 0) {
      const r = o.r + pad, D = Math.hypot(o.x, o.y) || 1, at_ = Math.hypot(at.x - o.x, at.y - o.y), in_ = clearing * o.w
      const x = (at.x - o.x) / r - o.x / D * 1.3, y = (at.y - o.y) / r - o.y / D * 1.3, l = Math.hypot(x, y) || 1e-3, out = in_ * smooth(r + 4, r, at_), far = Math.max(r, at_)      // always out on the helmet's side: beyond it, the arm would cross the thing
      at.x += (o.x + x / l * far - at.x) * out; at.y += (o.y + y / l * far - at.y) * out
      const k = in_ * smooth(r + 7, r + 1, at_) * 1.6; joint.x += x / l * k; joint.y += y / l * k
    }
  }
  const bent = [new Vector3(), new Vector3(), new Vector3(), new Vector3()]

  const basis = (y: Vector3, z: Vector3, to: Quaternion) => {             // y kept, z as near as it can be
    c.copy(z).addScaledVector(y, -z.dot(y)); if (c.lengthSq() < 1e-6) c.set(y.z, y.x, y.y).addScaledVector(y, -(y.z * y.x + y.x * y.y + y.y * y.z)); c.normalize()
    e.crossVectors(y, c); m.makeBasis(e, y, c); return to.setFromRotationMatrix(m)
  }
  const set = (i: number, at: Vector3, turn: Quaternion) => { bones[i].matrixWorld.compose(at, turn, one); if (long !== 1) bones[i].matrixWorld.premultiply(pull) }
  /** Turn a bone from `at` just enough that its far end stays above the ground. */
  const lift = (at: Vector3, end: Vector3, turn: Quaternion, least: number) => {
    const low = floor + least; if (end.y >= low) return
    a.subVectors(end, at); const l = a.length(), y = between(low - at.y, -l, l), flat = Math.hypot(a.x, a.z) || 1e-3, k = Math.sqrt(Math.max(0, l * l - y * y)) / flat
    b.set(a.x * k, y, a.z * k); a.divideScalar(l); b.divideScalar(l); q.setFromUnitVectors(a, b); turn.premultiply(q); end.copy(at).addScaledVector(b, l)
  }
  /** Two bones from `at` to `to`; the middle joint goes towards `pole`, and stays above the ground. */
  const reach = (at: Vector3, to: Vector3, l1: number, l2: number, mid: Vector3, least: number, limb: number) => {
    d.subVectors(to, at); let l = d.length(); if (l < 1e-3) { d.set(0, -1, 0); l = 1 } else d.divideScalar(l)
    const far = between(l, Math.abs(l1 - l2) + 0.9, (l1 + l2) * 0.995); to.copy(at).addScaledVector(d, far)
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
    a.copy(pole).addScaledVector(d, -pole.dot(d)); if (a.lengthSq() < 1e-6) a.set(0, 0, 1).addScaledVector(d, -d.z); a.normalize()
    const last = bent[limb]                                               // an elbow swings round to its new side; it never snaps over
    if (turning > 0) {
      b.copy(last).addScaledVector(d, -last.dot(d)); const l0 = b.length()
      if (l0 > 0.05) { b.divideScalar(l0); c.crossVectors(b, a); const angle = Math.atan2(c.dot(d), b.dot(a)); if (Math.abs(angle) > turning) { q.setFromAxisAngle(d, Math.sign(angle) * turning); a.copy(b).applyQuaternion(q) } }
    }
    mid.copy(at).addScaledVector(d, along)
    b.copy(UP).addScaledVector(d, -d.y); const rise = b.length()
    if (rise > 1e-3 && out > 1e-3) {                                      // not under the ground: tip the elbow's circle up as far as needed
      b.divideScalar(rise); const need = Math.min(1, (floor + least - mid.y) / (out * rise)), has = a.dot(b)
      if (has < need) { c.copy(a).addScaledVector(b, -has); const k = c.length(); if (k < 1e-4) c.crossVectors(b, d); else c.divideScalar(k); a.copy(b).multiplyScalar(need).addScaledVector(c, Math.sqrt(Math.max(0, 1 - need * need))) }
    }
    last.copy(a); mid.addScaledVector(a, out); pole.copy(a)
  }

  function solve(low: number, high: number, floorAt: number) {
    floor = floorAt; const s = now
    const lie = s[P.lie], cl = Math.cos(lie), sl = Math.sin(lie), cf = Math.cos(s[P.face]), sf = Math.sin(s[P.face]), cd = Math.cos(s[P.deep]), sd = Math.sin(s[P.deep])
    U.set(cl * cd, sl * cd, sd); F.set(sl * cf, -cl * cf, sf); basis(U, F, chestQ)
    // the head
    V.set(s[P.look], s[P.look + 1], s[P.look + 2]).normalize(); H.copy(U).multiplyScalar(1 - s[P.up]).addScaledVector(UP, s[P.up]); H.addScaledVector(V, -H.dot(V))
    if (H.lengthSq() < 1e-4) H.copy(UP).addScaledVector(V, -V.y); H.normalize(); X.crossVectors(H, V); m.makeBasis(X, H, V); head.setFromRotationMatrix(m)
    // the neck sits on the ball, between where the head and the body want it
    neck.copy(U).multiplyScalar(-0.72).addScaledVector(H, -0.28).normalize().multiplyScalar(4.75); off.set(0, 0, -s[P.back]); neck.add(off)
    long = s[P.pull]; if (long !== 1) { const k = long - 1, w = 1 / Math.sqrt(long) - 1; pull.set(1 + w + (k - w) * U.x * U.x, (k - w) * U.x * U.y, (k - w) * U.x * U.z, 0, (k - w) * U.x * U.y, 1 + w + (k - w) * U.y * U.y, (k - w) * U.y * U.z, 0, (k - w) * U.x * U.z, (k - w) * U.y * U.z, 1 + w + (k - w) * U.z * U.z, 0, 0, 0, 0, 1) }

    waist.set(AT.waist[0] - AT.neck[0], AT.waist[1] - AT.neck[1], AT.waist[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck); lift(neck, waist, chestQ, 5.7)
    q1.setFromAxisAngle(RIGHT, s[P.bow]); q2.setFromAxisAngle(FRONT, s[P.side]); hipQ.copy(chestQ).multiply(q1).multiply(q2); q1.setFromAxisAngle(UP, s[P.twist]); hipQ.multiply(q1)
    hips.set(0, -3.2, 0).applyQuaternion(hipQ).add(waist); lift(waist, hips, hipQ, 5.0)
    const old = long; long = 1; set(BONE.head, off.set(0, 0, 0), head); long = old
    set(BONE.chest, neck, chestQ); set(BONE.pelvis, waist, hipQ)
    capsA[0].set(neck.x, neck.y, neck.z, RADII[0]); a.copy(neck).lerp(waist, 0.3); capsA[0].set(a.x, a.y, a.z, RADII[0]); capsB[0].copy(hips)
    a.set(0, -5.9 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck); capsA[1].set(a.x, a.y, a.z, 3.1); capsB[1].set(0, -10.6 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    for (let i = 0; i < 2; i++) nozzle[i].set(i ? -4 : 4, -15.3 - AT.neck[1], -6.55 - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    down.copy(U).negate()

    for (let i = 0; i < 2; i++) {                                         // left, right
      const side = i ? -1 : 1, o = i ? high : low, g = i ? (high === P.high ? P.legHigh : P.legLow) : (low === P.low ? P.legLow : P.legHigh), k = i * 5
      /* arm */
      const S = armS, E = armE, W = armW
      S.set(side * AT.shoulder[0], AT.shoulder[1] - AT.neck[1], AT.shoulder[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
      W.set(side * s[o], s[o + 1], s[o + 2]).applyQuaternion(chestQ).add(S); W.y = Math.max(W.y, floor + 2.2)
      if (brace > 0.01) { d.set(ahead * (S.z > 0 ? -2.5 : 2.5), floor + 2.3, S.z > 0 ? 6.2 : -6.2); W.lerp(d, brace) }      // hands to the ground itself, under the helmet
      pole.set(side * s[o + 3], s[o + 4], s[o + 5]).applyQuaternion(chestQ).normalize(); if (clearing > 0.01) { keepOut(W, 5.4, pole); pole.normalize() } reach(S, W, 5.0, 4.6, E, 2.9, i); W.y = Math.max(W.y, floor + 2.0)
      X.copy(pole).negate(); d.subVectors(S, E).normalize(); basis(d, X, q1); set(BONE.upper + k, S, q1)
      d.subVectors(E, W).normalize(); basis(d, X, q2); q.setFromAxisAngle(UP, side * s[o + 6]); set(BONE.elbow + k, E, hipQ2.copy(q1).slerp(q2, 0.5)); set(BONE.fore + k, E, q2)
      handQ.copy(q2).multiply(q); q.setFromAxisAngle(RIGHT, s[o + 7]); handQ.multiply(q)
      a.set(0, -5.2, 0).applyQuaternion(handQ).add(W); lift(W, a, handQ, 1.2); set(BONE.hand + k, W, handQ)
      a.set(0, AT.knuckle[1] - AT.wrist[1], 0).applyQuaternion(handQ).add(W); q.setFromAxisAngle(FRONT, -side * s[o + 8]); handQ.multiply(q); b.set(0, -3.0, 0).applyQuaternion(handQ).add(a); e.copy(a); lift(e, b, handQ, 1.3); set(BONE.fingers + k, e, handQ)
      const n = 2 + i * 2; capsA[n].set(S.x, S.y, S.z, RADII[n]); capsB[n].copy(E); capsA[n + 1].set(E.x, E.y, E.z, RADII[n + 1]); capsB[n + 1].copy(W).addScaledVector(d, -2.3)
      /* leg */
      S.set(side * AT.hip[0], AT.hip[1] - AT.waist[1], AT.hip[2] - AT.waist[2]).applyQuaternion(hipQ).add(waist); set(BONE.hip + k, S, hipQ)
      W.set(side * s[g], s[g + 1], s[g + 2]).applyQuaternion(hipQ).add(S); W.y = Math.max(W.y, floor + 2.9)
      pole.set(side * s[g + 3], s[g + 4], s[g + 5]).applyQuaternion(hipQ).normalize(); if (clearing > 0.01) { keepOut(W, 4.6, pole); pole.normalize() } reach(S, W, 5.6, 5.4, E, 3.4, 2 + i); W.y = Math.max(W.y, floor + 2.8)
      X.copy(pole); d.subVectors(S, E).normalize(); basis(d, X, q1); set(BONE.thigh + k, S, q1); set(BONE.hip + k, S, hipQ2.copy(hipQ).slerp(q1, 0.5))
      d.subVectors(E, W).normalize(); basis(d, X, q2); set(BONE.knee + k, E, hipQ2.copy(q1).slerp(q2, 0.5)); set(BONE.shin + k, E, q2)
      handQ.copy(q2); q.setFromAxisAngle(RIGHT, -s[g + 6]); handQ.multiply(q)
      for (let j = 0; j < 2; j++) for (const z of TOES) { a.set(0, -2.3, z).applyQuaternion(handQ).add(W); lift(W, a, handQ, 0.9) }
      set(BONE.foot + k, W, handQ); a.set(0, -1, 1.0).applyQuaternion(handQ).add(W); if (!i) feet.copy(a); else feet.add(a).multiplyScalar(0.5)
      const l = 6 + i * 2; capsA[l].set(S.x, S.y, S.z, RADII[l]); capsB[l].copy(E); capsA[l + 1].set(E.x, E.y, E.z, RADII[l + 1]); capsB[l + 1].copy(W)
    }
    a.set(REST[BONE.whip][0] - AT.neck[0], REST[BONE.whip][1] - AT.neck[1], REST[BONE.whip][2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    q.setFromAxisAngle(FRONT, whipX); q1.setFromAxisAngle(RIGHT, whipZ); q2.copy(chestQ).multiply(q).multiply(q1); set(BONE.whip, a, q2)
    if (long !== 1) { for (const v of nozzle) v.applyMatrix4(pull); feet.applyMatrix4(pull); hips.applyMatrix4(pull); for (let i = 0; i < CAPSULES; i++) { capsB[i].applyMatrix4(pull); a.set(capsA[i].x, capsA[i].y, capsA[i].z).applyMatrix4(pull); capsA[i].set(a.x, a.y, a.z, capsA[i].w) } }
  }
  const armS = new Vector3(), armE = new Vector3(), armW = new Vector3(), handQ = new Quaternion(), hipQ2 = new Quaternion(), TOES = [5.0, -3.0] as const
  let whipX = 0, whipZ = 0, whipSpeed = 0, lastVx = 0, lastVy = 0, started = false, struck = 0, fallFrom = 0, lastFall = 0

  const mix = (name: PoseName, w: number) => { if (w <= 0) return 0; const p = POSES[name]; for (let i = P.bow; i < SIZE; i++) if (i < P.look || i >= P.low) goal[i] += p[i] * w; return w }
  const near = (angle: number, to: number) => angle + Math.PI * 2 * Math.round((to - angle) / (Math.PI * 2))

  return {
    skeleton, capsA, capsB, head, feet, hips, nozzle, down, values: now,
    update(o: Moment) {
      goal.fill(0); const { look, t, calm } = o, v = Math.hypot(o.vx, o.vy), T = o.now / 1000
      if (!started) o.snap = true
      let wanted = 0, plant = 0; ahead = look; block = o.block
      let lie = look > 0 ? 0 : Math.PI, face = 0.95, deep = 0.32, lx = look * 0.62, ly = -0.05, lz = 0.78, upright = 0.25, back = 12, w = 0
      const ground = o.phase !== 'aim' && o.phase !== 'power' ? o.high : 1e9, rolling = o.high < 6.6 && Math.abs(o.vy) < 14
      const fold = between(o.fold * 1.35, 0, 1), tall = between(-o.fold * 1.5, 0, 1)
      if (o.phase === 'fly') {
        const dir = v > 6 ? Math.atan2(o.vy, o.vx) : lie, land = (o.vy + Math.sqrt(Math.max(0, o.vy * o.vy + 140 * Math.max(0, o.high - 6)))) / 70   // seconds to the ground
        const sli = rolling ? 1 : 0, settle = rolling ? smooth(34, 7, Math.abs(o.vx)) : 0, bra = o.vy < 30 ? smooth(0.75, 0.3, land) * (1 - sli) : 0, tuc = fold * (1 - sli * 0.6), up = Math.max(tall, smooth(70, 190, o.vy) * smooth(0.9, 0.35, t % 1e9 > 0.9 ? 0.35 + (1 - smooth(120, 230, o.vy)) * 0.55 : t))
        const jet = o.puff < 0.55 ? smooth(0, 0.05, o.puff) * smooth(0.55, 0.28, o.puff) : 0, free = Math.max(0, 1 - sli) * (1 - bra)
        const hang = free * (1 - up) * 0.30                                // they hang back from their path a little: head up, feet down
        lie = near(dir, 0); if (look < 0 && lie < 0) lie += Math.PI * 2
        { const down_ = look > 0 ? -lie : lie - Math.PI, soon = smooth(0.95, 0.22, land) * (o.vy < 30 ? 1 : 0), most = 0.87 + (0.26 - 0.87) * soon; if (down_ > most) lie = look > 0 ? -most : Math.PI + most }      // never head first: at the steepest a shallow dive, nearly level by the time they touch down
        lie += (look > 0 ? 1 : -1) * hang * (1 - Math.abs(Math.sin(dir)))
        if (sli) lie = look > 0 ? 0.10 : Math.PI - 0.10
        w += mix('slide', sli * (1 - tuc)); w += mix('tuck', tuc); const rest = Math.max(0, 1 - w)
        const n = mix('kick', jet * rest) , k = mix('reach', bra * (rest - n)), u = mix('needle', up * (rest - n - k)); w += n + k + u
        const thin = mix('slim', clearing * Math.max(0, 1 - w)); w += thin
        // three ways to fly, each easing into the next
        const left = Math.max(0, 1 - w), turnOf = (((calm ? 0 : t / 2.1) + (o.tries + bounces) * 1.37) % 3 + 3) % 3, i0 = Math.floor(turnOf), part = smooth(0.35, 1, turnOf - i0); w += mix(FREE[i0], left * (1 - part)) + mix(FREE[(i0 + 1) % 3], left * part)
        plant = bra * (1 - clearing * 0.5)
        deep = 0.34 * free * (1 - up * 0.5) + 0.06; face = 0.95 - 0.38 * sli - 0.28 * bra * (1 - sli)
        if (!calm) {
          const calmDown = smooth(130, 20, Math.abs(o.vy)) * free * (1 - jet), roll = Math.sin(t * 1.35 + 0.6)
          face += roll * 0.72 * calmDown * (1 - clearing); deep += Math.sin(t * 1.0) * 0.20 * calmDown; lie += Math.sin(t * 1.7) * 0.16 * calmDown + Math.sin(t * 2.9 + 1) * 0.035 * free
          // limbs drift, each in its own time
          const s1 = (0.70 + 0.6 * calmDown) * free * (1 - up * 0.7) * (1 - 0.85 * clearing), pedal = T * 3.1, kick_ = smooth(-10, 60, o.vy) * free * (1 - jet) * (1 - 0.8 * up) * (1 - clearing)
          goal[P.legLow + 1] += Math.sin(pedal) * 1.5 * kick_; goal[P.legLow + 2] += Math.cos(pedal) * 2.6 * kick_; goal[P.legHigh + 1] -= Math.sin(pedal) * 1.5 * kick_; goal[P.legHigh + 2] -= Math.cos(pedal) * 2.6 * kick_      // treading, slowly, on the way up
          goal[P.low] += Math.sin(T * 1.9) * 0.7 * s1; goal[P.low + 1] += Math.sin(T * 1.43 + 1) * 1.5 * s1; goal[P.low + 2] += Math.sin(T * 2.3 + 2) * 0.9 * s1
          goal[P.high] += Math.sin(T * 1.63 + 4) * 0.7 * s1; goal[P.high + 1] += Math.sin(T * 1.21 + 5) * 1.7 * s1; goal[P.high + 2] += Math.sin(T * 2.05) * 1.0 * s1
          goal[P.legLow + 1] += Math.sin(T * 1.75 + 2) * 1.1 * s1; goal[P.legLow + 2] += Math.sin(T * 2.2) * 1.5 * s1; goal[P.legHigh + 1] += Math.sin(T * 1.55) * 0.9 * s1; goal[P.legHigh + 2] += Math.sin(T * 2.2 + 2.6) * 1.6 * s1
          if (sli) { const shake = Math.min(1, v / 80); goal[P.legHigh + 1] += (1.4 + Math.sin(T * 17) * 0.9) * shake; goal[P.legHigh + 2] -= (5.5 + Math.sin(T * 13) * 1.2) * shake; goal[P.legLow + 2] -= (2.6 + Math.sin(T * 19) * 0.8) * shake; goal[P.high] += 3.6 * shake; goal[P.high + 1] += Math.sin(T * 11) * 1.5 * shake; goal[P.high + 2] -= (5.4 + Math.sin(T * 9) * 1.2) * shake; lie += Math.sin(T * 21) * 0.03 * shake }
        }
        const cd = Math.cos(dir), sn = Math.sin(dir); lx = cd * 0.66; ly = sn * 0.36 - 0.02 + 0.22 * bra; lz = 0.80
        if (sli) { lx = look * 0.55; ly = 0.06; lz = 0.83 } upright = 0.30 + 0.35 * sli
        // pass close and the body swings behind the helmet, away from the thing: nothing they are seen to touch is something they missed
        let most = 0
        for (const b of o.block) {
          const D = Math.hypot(b.x, b.y), need = Math.asin(Math.min(0.94, (b.r + 7.2) / Math.max(D, 1))) * b.w * smooth(33, 24, D - b.r), to = Math.atan2(b.y, b.x), off_ = wrap(lie + Math.PI - to)
          if (Math.abs(off_) < need) lie += ((off_ < 0 ? -1 : 1) * need - off_) * clearing
          most = Math.max(most, b.w)
        }
        wanted = most
        // almost stopped: they are already settling when the game says so
        if (settle > 0) {
          for (let i = P.bow; i < SIZE; i++) if ((i < P.look || i >= P.low) && i < P.back) goal[i] += (POSES.rest[i] - goal[i]) * settle
          const m = (a: number, b: number) => a + (b - a) * settle
          lie = m(lie, look > 0 ? REST_LIE : Math.PI - REST_LIE); face = m(face, 0.56); deep = m(deep, 0.04); back = m(back, 11); lx = m(lx, look * 0.26); ly = m(ly, 0.10); lz = m(lz, 0.96); upright = m(upright, 0.62)
          if (!calm) goal[P.bow] += Math.sin(T * 2.6) * 0.05 * settle      // breathing hard
        }
      } else if (o.phase === 'stopped') {
        const wave = smooth(0, 0.26, t); mix('rest', 1); lie = look > 0 ? REST_LIE : Math.PI - REST_LIE; face = 0.56; deep = 0.04; back = 11
        const beat = calm || t > 1.05 ? 0.35 : Math.sin((t - 0.12) * 12)
        const h = P.high, lerp = (i: number, to: number) => { goal[h + i] += (to - goal[h + i]) * wave }
        lerp(0, 7.4 - 0.3 * beat); lerp(1, 0.6 + 2.1 * beat); lerp(2, -3.4); lerp(3, 0.2); lerp(4, -1); lerp(5, -0.2); lerp(6, 1.35); lerp(7, 0); lerp(8, 0)
        lx = look * 0.26; ly = 0.10; lz = 0.96; upright = 0.62
      } else if (o.phase === 'grabbed') {
        mix('fight', 1); lie = look > 0 ? 0.2164 : Math.PI - 0.2164; face = 1.05; deep = -0.10; back = 4 + 8 * smooth(0.45, 0.1, t)
        const k = calm ? 0 : 1, f = T * 15; lx = look * 0.35; ly = -0.12; lz = 0.92; upright = 0.55
        face += k * Math.sin(f * 0.62) * 0.22; goal[P.twist] += k * Math.sin(f * 0.8) * 0.28; goal[P.bow] += k * Math.sin(f * 0.53) * 0.2
        goal[P.legLow + 1] += k * Math.sin(f) * 2.2; goal[P.legLow + 2] += k * Math.cos(f * 0.9) * 3; goal[P.legHigh + 1] += k * Math.sin(f + 2.4) * 2.4; goal[P.legHigh + 2] += k * Math.cos(f * 0.9 + 2.6) * 3.2
        goal[P.high] += k * Math.sin(f * 0.7) * 1.4; goal[P.high + 1] += k * Math.cos(f * 0.8) * 1.7; goal[P.low + 2] += k * Math.sin(f * 0.75 + 1) * 1.6; lx += k * Math.sin(f * 0.5) * 0.16
      } else if (o.phase === 'captured') {
        mix('drawnOut', 1); if (t < lastFall || t < 0.03) fallFrom = near(o.toHole, now[P.lie]); lastFall = t
        const p = Math.min(1, t / 0.8), way = fallFrom - 4.2 * t; lie = near(way, now[P.lie]); face = 0.95 - 0.2 * p; deep = 0.10; goal[P.pull] = 1 + 1.3 * p ** 1.4; upright = 0; lx = Math.cos(way) * 0.6; ly = Math.sin(way) * 0.6
        goal[P.side] += 0.75 * p; goal[P.legLow] += 2.6 * p; goal[P.legHigh] -= 2.0 * p; goal[P.legLow + 2] -= 2.5 * p; goal[P.legHigh + 2] -= 2.5 * p      // the feet lag behind: they are wound up along the spiral, never swung like a clock's hand
      } else if (o.aim >= 0) {                                              // waiting in the gun
        mix('loaded', 1); goal[P.low + 1] += o.charge; goal[P.high + 1] += o.charge; lie = o.aim;      // they duck, and the hands stay on the rim
        /* A gun pointing up is a hatch: chest to us, an arm over each side of the rim. Lying flat that same pose leaves the lower arm hanging in the air
           under the muzzle, so the lower the gun, the more they roll chest-down, shoulders across the bore and both hands on the lip ahead of them. */
        const flat = smooth(1.2, 0.62, o.aim)
        face = 1.05 - 0.75 * flat; deep = 0; back = 3 + 2 * flat; lx = Math.cos(o.aim) * 0.6; ly = Math.sin(o.aim) * 0.35 - 0.05; lz = 0.8; upright = 0.45
        for (const h of [P.low, P.high]) { goal[h] += 1.5 * flat; goal[h + 1] += (0.4 - 0.7 * o.charge) * flat; goal[h + 2] -= 1.7 * flat; goal[h + 4] -= 0.5 * flat }
      } else {                                                              // lying beside the gun before a run, feet to the right
        mix('rest', 1); lie = Math.PI - REST_LIE; face = Math.PI - 0.56; deep = 0.04; back = 4; lx = 0.18; ly = 0.06; lz = 0.98; upright = 0.62
      }
      if (look < 0 && o.phase !== 'captured' && o.phase !== 'aim') face = Math.PI - face
      goal[P.lie] = near(lie, now[P.lie]); goal[P.face] = face; goal[P.deep] = deep; goal[P.look] = lx; goal[P.look + 1] = ly; goal[P.look + 2] = lz; goal[P.up] = upright; goal[P.back] = back; goal[P.pull] ||= 1

      const jumpX = o.snap ? 0 : o.vx - lastVx, jumpY = o.snap ? 0 : o.vy - lastVy + 70 * o.dt; lastVx = o.vx; lastVy = o.vy
      if (o.snap) { now.set(goal); speed.fill(0); whipX = whipSpeed = 0; struck = 0; started = true } else if (o.dt > 0) {
        const hit = Math.hypot(jumpX, jumpY); if (hit > 30) bounces++
        if (hit > 30 && !calm) {                                          // a knock: the limbs keep going the way they went
          const k = Math.min(1, 260 / hit) * 0.085; q.copy(chestQ).invert(); a.set(-jumpX * k, -jumpY * k, 0).applyQuaternion(q)
          for (const [i, side, s] of LIMBS) { speed[i] += a.x * side * s * (look > 0 ? 1 : -1); speed[i + 1] += a.y * s; speed[i + 2] += a.z * s }
          whipSpeed += between((jumpX - jumpY) * 0.05, -14, 14); struck = 1
        }
        struck = Math.max(0, struck - o.dt * 1.6)
        const steps = Math.ceil(o.dt * 120), dt = o.dt / steps, fast = o.phase === 'grabbed' || o.phase === 'captured' ? 1.7 : 1 + 0.9 * fold + 0.5 * (o.puff < 0.3 ? 1 : 0), turn = o.phase === 'grabbed' ? 2 : 1 + 0.4 * fold + 1.5 * clearing, chest_ = o.phase === 'fly' && o.puff < 0.3 ? 2.4 : 1
        for (let j = 0; j < steps; j++) {
          for (let i = 0; i < SIZE; i++) { const k = stiff[i] * (i < P.low ? turn : fast) * (i === P.lie ? chest_ : 1), z = i < P.low || i >= P.back ? 0.95 : 0.62; speed[i] += ((goal[i] - now[i]) * k * k - 2 * z * k * speed[i]) * dt; now[i] += speed[i] * dt }
          whipSpeed += (-whipX * 300 - whipSpeed * 5) * dt; whipX = between(whipX + whipSpeed * dt, -0.6, 0.6)
        }
      }
      whipZ = whipX * 0.4; clearing = o.snap ? wanted : clearing + (wanted - clearing) * Math.min(1, o.dt * 14); brace = o.snap ? plant : brace + (plant - brace) * Math.min(1, o.dt * 12)
      // the body can't point into the ground: as steep as the helmet's height allows
      if (ground < 1e8) {
        const resting = (o.phase === 'stopped' || rolling) && Math.abs(o.vx) < 34 || o.phase === 'aim', most = Math.asin(between((ground - (resting ? 4.6 : 5.6)) / 12, 0.02, 1)), l = now[P.lie] - Math.PI * 2 * Math.floor(now[P.lie] / (Math.PI * 2) + 0.25), turns = now[P.lie] - l   // l: -PI/2 to 3PI/2
        const held = l <= Math.PI / 2 ? Math.min(l, most) : l <= Math.PI + 0.5 ? Math.max(l, Math.PI - most) : l
        if (held !== l) { now[P.lie] = held + turns; if ((speed[P.lie] > 0) === (l < Math.PI / 2)) speed[P.lie] = 0 }
      }
      turning = o.snap ? 0 : Math.max(1e-3, o.dt * 11)
      const swap = o.phase === 'aim' && o.aim < 0 ? true : look < 0
      solve(swap ? P.high : P.low, swap ? P.low : P.high, -ground)
      return struck
    },
    dispose() { skeleton.dispose() },
  }
}
const REST_LIE = 0.22                                                       // as far up as the chest can come with a helmet this size on the ground
const FREE = ['loose', 'star', 'curl'] as const
const LIMBS = [[P.low, 1, 1], [P.high, -1, 1], [P.legLow, 1, 1.25], [P.legHigh, -1, 1.25]] as const
