import { Bone, Matrix4, Quaternion, Skeleton, Vector3, Vector4 } from 'three'
import { AT, BONE, BONES, REST } from '../moonshot3d/heroBody'

/* ============================================================
   THE ASTRONAUT'S MOVEMENT IN MOON BOUNCE. The suit and its bones are
   Moonshot's (moonshot3d/heroBody.ts); the way they move is this
   game's: upright, feet first. A pose is a list of numbers; every
   picture mixes a target from a few drawn poses and lets each number
   follow it like a weight on a spring, so limbs lag and settle and
   nothing jumps. The skeleton is then worked out from the numbers.
   Lengths here are the suit's own (the helmet's radius is 6); hero.ts
   draws it at HERO_SCALE. It reads the game and never changes it.
   ============================================================ */

/* Where each number lives. "far" is the arm or leg on the side away from the eye, "near" the other. */
export const P = {
  lie: 0,                                                                 // which way the head points, in the picture's plane (radians, PI/2 = up)
  face: 1,                                                                // turn about that line: PI/2 = chest at us, less = turned to the right
  deep: 2,                                                                // head nearer to us than the feet
  bow: 3, side: 4, twist: 5,                                              // the waist
  look: 6,                                                                // x, y, z of where the visor points
  up: 9,                                                                  // how much the head stays upright, 0 to 1
  far: 10, near: 20,                                                      // arms: hand x (outward) y z, elbow x y z, turn, bend, curl, -
  legFar: 30, legNear: 38,                                                // legs: foot x y z, knee x y z, ankle, -
  flat: 46,                                                               // how level the soles are held, 0 to 1
  back: 47,                                                               // how far behind the helmet's middle the neck is
} as const
export const SIZE = 48
type Limb = readonly number[]
interface Drawn { bow?: number; side?: number; twist?: number; flat?: number; far: Limb; near: Limb; legFar: Limb; legNear: Limb }
const drawn = (d: Drawn) => {
  const a = new Float32Array(SIZE); a[P.bow] = d.bow ?? 0; a[P.side] = d.side ?? 0; a[P.twist] = d.twist ?? 0; a[P.flat] = d.flat ?? 0
  a.set(d.far, P.far); a.set(d.near, P.near); a.set(d.legFar, P.legFar); a.set(d.legNear, P.legNear)
  return a
}
/* hand and elbow from the shoulder, foot and knee from the hip, in the body's own axes: x outward, y to the head, z to the front */
const POSES = {
  /** On the net before a run: weight on both feet, hands loose. */
  stand: drawn({ bow: 0.04, flat: 1, far: [1.9, -8.6, 1.6, 0.9, -0.2, -1, 0.25, 0, 0.45], near: [2.3, -8.3, 2.2, 0.9, -0.2, -1, 0.25, 0, 0.45], legFar: [0.9, -10.75, 0.3, 0.2, 0, 1, 0], legNear: [1.2, -10.75, -0.3, 0.25, 0, 1, 0] }),
  /* In the air the whole figure stays inside the game's ball (12 across at HERO_SCALE): knees drawn up, hands no higher than the helmet. */
  /** Thrown up hard: knees snatched up, arms flung up and out. */
  rise: drawn({ bow: 0.16, far: [4.6, 4.6, 1.0, 1, 0.1, -0.5, 0.2, 0, 0.1], near: [5.4, 3.8, 2.0, 1, 0.1, -0.5, 0.2, 0, 0.1], legFar: [0.6, -5.4, 3.0, 0.3, 0.3, 1, -0.2], legNear: [1.0, -6.0, 2.0, 0.4, 0.3, 1, -0.3] }),
  /** Near the top: loose, arms out for balance, one knee drawn up. */
  float: drawn({ bow: 0.22, side: 0.05, far: [6.2, -1.2, 1.8, 0.3, -0.9, -0.5, 0.2, 0, 0.3], near: [6.8, 0.6, 2.6, 0.3, -0.9, -0.4, 0.2, 0, 0.3], legFar: [1.4, -5.8, 2.4, 0.4, 0.3, 1, -0.1], legNear: [1.9, -5.0, 3.8, 0.5, 0.4, 1, 0] }),
  /** Falling: tucked, knees up, arms forward, looking down. */
  tuck: drawn({ bow: 0.46, flat: 0.5, far: [2.4, -3.6, 5.8, 1, -0.6, -0.3, 0.3, 0.1, 0.6], near: [3.4, -4.8, 5.4, 1, -0.5, -0.3, 0.3, 0.1, 0.6], legFar: [0.6, -5.0, 4.0, 0.3, 0.5, 1, 0.2], legNear: [1.1, -5.6, 3.4, 0.4, 0.4, 1, 0.1] }),
  /** About to touch something: soles level and under the body, knees still bent to take it, arms wide. */
  reach: drawn({ bow: 0.20, flat: 1, far: [5.8, 0.6, 1.2, 0.4, -0.8, -0.5, 0.2, 0, 0.2], near: [6.4, 1.8, 2.2, 0.4, -0.8, -0.4, 0.2, 0, 0.2], legFar: [0.9, -6.2, 2.6, 0.3, 0.2, 1, 0], legNear: [1.3, -6.4, 2.0, 0.3, 0.2, 1, 0] }),
  /** On the sagging net: a deep crouch, arms thrown down and back. */
  crouch: drawn({ bow: 0.92, flat: 1, far: [4.4, -6.8, -3.2, 1, 0, -1, 0.2, 0.2, 0.5], near: [5.0, -6.2, -3.8, 1, 0, -1, 0.2, 0.2, 0.5], legFar: [2.6, -4.6, 1.4, 1, 0.2, 1, 0], legNear: [3.0, -5.0, 2.2, 1, 0.2, 1, 0] }),
  /** A stomp: the near leg driven down, the other knee up. */
  stomp: drawn({ bow: 0.30, twist: 0.25, flat: 0.9, far: [5.6, 5.6, 1.8, 0.6, -0.6, -0.5, 0.2, 0, 0.1], near: [4.8, -6.4, -2.6, 1, 0, -1, 0.2, 0.2, 0.5], legFar: [1.0, -5.0, 4.6, 0.3, 0.6, 1, 0.3], legNear: [0.5, -10.9, 0.5, 0.1, 0, 1, 0] }),
  /** Knocked away: limp. */
  hit: drawn({ bow: -0.38, side: 0.22, far: [7.4, 3.6, -2.6, 0.4, -0.6, -0.8, 0.2, 0, 0.1], near: [6.6, -3.4, -3.2, 0.6, 0, -1, 0.2, 0, 0.1], legFar: [3.2, -9.2, -3.0, 0.5, 0, 1, -0.6], legNear: [2.2, -8.2, -4.6, 0.4, 0, 1, -0.7] }),
}
type PoseName = keyof typeof POSES

/** For shading: the body as capsules, a to b with a radius (heroBody.ts, PART). The last is the helmet. */
export const CAPSULES = 10
const RADII = [4.4, 2.7, 2.2, 1.9, 2.2, 1.9, 2.8, 2.4, 2.8, 2.4]

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/** What moves the body in one picture. Speeds are the game's, y up. */
export interface Moment {
  dt: number; snap: boolean; now: number; calm: boolean                   // now: seconds, for small movements only
  vx: number; vy: number; look: number
  /** Soles on something and no run on: standing. */
  idle: boolean
  /** How far the ball's lowest point is above the net under it. */
  high: number
  /** 0 to 1: something to land on is just below (the net, or the top of an alien). */
  reach: number
  /** Pressed together by a landing (on the net: 'land') or a stomp, 1 fading to 0; `big`: a jump, not a hop. */
  fold: number; kind: 'land' | 'stomp'; big: boolean
  /** Steering: -1, 0, 1. */
  ax: number
  /** -1, or seconds since the hit; `away`: -1 thrown left, 1 right. */
  dead: number; away: number
}

export function createPose() {
  const now = new Float32Array(SIZE), speed = new Float32Array(SIZE), goal = new Float32Array(SIZE), stiff = new Float32Array(SIZE).fill(12)
  for (let i = P.far; i < P.flat; i++) stiff[i] = i < P.legFar ? 14 : 17
  stiff[P.lie] = 12; stiff[P.face] = 8; stiff[P.flat] = 20; stiff[P.bow] = 15
  const bones = Array.from({ length: BONES }, () => new Bone()), skeleton = new Skeleton(bones, REST.map(p => new Matrix4().makeTranslation(-p[0], -p[1], -p[2])))
  const capsA = Array.from({ length: CAPSULES }, () => new Vector4()), capsB = Array.from({ length: CAPSULES }, () => new Vector3())
  const head = new Quaternion(), nozzle = [new Vector3(), new Vector3()], out = { sole: -26.9, low: -26.9, wide: 8 }

  /* ---- scratch ---- */
  const U = new Vector3(), F = new Vector3(), X = new Vector3(), V = new Vector3(), H = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), e = new Vector3(), pole = new Vector3(), off = new Vector3()
  const chestQ = new Quaternion(), hipQ = new Quaternion(), q = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), m = new Matrix4(), one = new Vector3(1, 1, 1), UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0), FRONT = new Vector3(0, 0, 1)
  const neck = new Vector3(), waist = new Vector3(), hips = new Vector3(), S = new Vector3(), E = new Vector3(), W = new Vector3(), handQ = new Quaternion(), midQ = new Quaternion(), level = new Quaternion()
  let whipX = 0, whipSpeed = 0, lastVx = 0, lastVy = 0, started = false, turned = 0

  const basis = (y: Vector3, z: Vector3, to: Quaternion) => {             // y kept, z as near as it can be
    c.copy(z).addScaledVector(y, -z.dot(y)); if (c.lengthSq() < 1e-6) c.set(y.z, y.x, y.y).addScaledVector(y, -(y.z * y.x + y.x * y.y + y.y * y.z)); c.normalize()
    e.crossVectors(y, c); m.makeBasis(e, y, c); return to.setFromRotationMatrix(m)
  }
  const set = (i: number, at: Vector3, turn: Quaternion) => { bones[i].matrixWorld.compose(at, turn, one) }
  /** Two bones from `at` to `to`; the middle joint goes towards `pole`. */
  const reach = (at: Vector3, to: Vector3, l1: number, l2: number, mid: Vector3) => {
    d.subVectors(to, at); let l = d.length(); if (l < 1e-3) { d.set(0, -1, 0); l = 1 } else d.divideScalar(l)
    const far = between(l, Math.abs(l1 - l2) + 0.9, (l1 + l2) * 0.995); to.copy(at).addScaledVector(d, far)
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), side = Math.sqrt(Math.max(0, l1 * l1 - along * along))
    a.copy(pole).addScaledVector(d, -pole.dot(d)); if (a.lengthSq() < 1e-6) a.set(0, 0, 1).addScaledVector(d, -d.z); a.normalize()
    mid.copy(at).addScaledVector(d, along).addScaledVector(a, side); pole.copy(a)
  }

  function solve(first: number, second: number, legFirst: number, legSecond: number) {
    const s = now
    const lie = s[P.lie], cl = Math.cos(lie), sl = Math.sin(lie), cf = Math.cos(s[P.face]), sf = Math.sin(s[P.face]), cd = Math.cos(s[P.deep]), sd = Math.sin(s[P.deep])
    U.set(cl * cd, sl * cd, sd); F.set(sl * cf, -cl * cf, sf); basis(U, F, chestQ)
    // the head
    V.set(s[P.look], s[P.look + 1], s[P.look + 2]).normalize(); H.copy(U).multiplyScalar(1 - s[P.up]).addScaledVector(UP, s[P.up]); H.addScaledVector(V, -H.dot(V))
    if (H.lengthSq() < 1e-4) H.copy(UP).addScaledVector(V, -V.y); H.normalize(); X.crossVectors(H, V); m.makeBasis(X, H, V); head.setFromRotationMatrix(m)
    // the neck sits under the ball, between where the head and the body want it
    neck.copy(U).multiplyScalar(-0.72).addScaledVector(H, -0.28).normalize().multiplyScalar(4.75); off.set(0, 0, -s[P.back]); neck.add(off)
    waist.set(AT.waist[0] - AT.neck[0], AT.waist[1] - AT.neck[1], AT.waist[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    q1.setFromAxisAngle(RIGHT, s[P.bow]); q2.setFromAxisAngle(FRONT, s[P.side]); hipQ.copy(chestQ).multiply(q1).multiply(q2); q1.setFromAxisAngle(UP, s[P.twist]); hipQ.multiply(q1)
    hips.set(0, -3.2, 0).applyQuaternion(hipQ).add(waist)
    set(BONE.head, off.set(0, 0, 0), head); set(BONE.chest, neck, chestQ); set(BONE.pelvis, waist, hipQ)
    a.copy(neck).lerp(waist, 0.3); capsA[0].set(a.x, a.y, a.z, RADII[0]); capsB[0].copy(hips)
    a.set(0, -5.9 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck); capsA[1].set(a.x, a.y, a.z, 3.1); capsB[1].set(0, -10.6 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    for (let i = 0; i < 2; i++) nozzle[i].set(i ? -4 : 4, -15.3 - AT.neck[1], -6.55 - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    // soles held level: straight up, toes the way the hips face
    a.set(0, 0, 1).applyQuaternion(hipQ); a.y = 0; if (a.lengthSq() < 1e-4) a.set(0, 0, 1); basis(UP, a.normalize(), level)
    let sole = 1e9, low = 1e9, wide = 0

    for (let i = 0; i < 2; i++) {                                         // the body's left, then its right
      const side = i ? -1 : 1, o = i ? second : first, g = i ? legSecond : legFirst, k = i * 5
      /* arm */
      S.set(side * AT.shoulder[0], AT.shoulder[1] - AT.neck[1], AT.shoulder[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
      W.set(side * s[o], s[o + 1], s[o + 2]).applyQuaternion(chestQ).add(S)
      pole.set(side * s[o + 3], s[o + 4], s[o + 5]).applyQuaternion(chestQ).normalize(); reach(S, W, 5.0, 4.6, E)
      X.copy(pole).negate(); d.subVectors(S, E).normalize(); basis(d, X, q1); set(BONE.upper + k, S, q1)
      d.subVectors(E, W).normalize(); basis(d, X, q2); q.setFromAxisAngle(UP, side * s[o + 6]); set(BONE.elbow + k, E, midQ.copy(q1).slerp(q2, 0.5)); set(BONE.fore + k, E, q2)
      handQ.copy(q2).multiply(q); q.setFromAxisAngle(RIGHT, s[o + 7]); handQ.multiply(q); set(BONE.hand + k, W, handQ)
      a.set(0, AT.knuckle[1] - AT.wrist[1], 0).applyQuaternion(handQ).add(W); q.setFromAxisAngle(FRONT, -side * s[o + 8]); handQ.multiply(q); set(BONE.fingers + k, a, handQ)
      low = Math.min(low, a.y - 2.6); wide = Math.max(wide, Math.abs(a.x) + 1.5, Math.abs(E.x) + 2.4)
      const n = 2 + i * 2; capsA[n].set(S.x, S.y, S.z, RADII[n]); capsB[n].copy(E); capsA[n + 1].set(E.x, E.y, E.z, RADII[n + 1]); capsB[n + 1].copy(W).addScaledVector(d, -2.3)
      /* leg */
      S.set(side * AT.hip[0], AT.hip[1] - AT.waist[1], AT.hip[2] - AT.waist[2]).applyQuaternion(hipQ).add(waist)
      W.set(side * s[g], s[g + 1], s[g + 2]).applyQuaternion(hipQ).add(S)
      pole.set(side * s[g + 3], s[g + 4], s[g + 5]).applyQuaternion(hipQ).normalize(); reach(S, W, 5.6, 5.4, E)
      X.copy(pole); d.subVectors(S, E).normalize(); basis(d, X, q1); set(BONE.thigh + k, S, q1); set(BONE.hip + k, S, midQ.copy(hipQ).slerp(q1, 0.5))
      d.subVectors(E, W).normalize(); basis(d, X, q2); set(BONE.knee + k, E, midQ.copy(q1).slerp(q2, 0.5)); set(BONE.shin + k, E, q2)
      handQ.copy(q2); q.setFromAxisAngle(RIGHT, -s[g + 6]); handQ.multiply(q).slerp(level, between(s[P.flat], 0, 1))
      set(BONE.foot + k, W, handQ)
      for (const z of TOES) { a.set(0, -2.3, z).applyQuaternion(handQ).add(W); sole = Math.min(sole, a.y); wide = Math.max(wide, Math.abs(a.x) + 2.6) }
      const l = 6 + i * 2; capsA[l].set(S.x, S.y, S.z, RADII[l]); capsB[l].copy(E); capsA[l + 1].set(E.x, E.y, E.z, RADII[l + 1]); capsB[l + 1].copy(W)
    }
    a.set(REST[BONE.whip][0] - AT.neck[0], REST[BONE.whip][1] - AT.neck[1], REST[BONE.whip][2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    q.setFromAxisAngle(FRONT, whipX); q1.setFromAxisAngle(RIGHT, whipX * 0.4); q2.copy(chestQ).multiply(q).multiply(q1); set(BONE.whip, a, q2)
    out.sole = sole; out.low = Math.min(low, sole); out.wide = wide
  }
  const TOES = [5.0, -3.0] as const

  const mix = (name: PoseName, w: number) => { if (w <= 0) return 0; const p = POSES[name]; for (let i = P.bow; i < SIZE; i++) if (i < P.look || i >= P.far) goal[i] += p[i] * w; return w }
  const near = (angle: number, to: number) => angle + Math.PI * 2 * Math.round((to - angle) / (Math.PI * 2))

  return {
    skeleton, capsA, capsB, head, nozzle, values: now,
    /** After update(): the lowest point of the soles, of anything, and the widest point, from the helmet's middle, in the suit's own lengths. */
    out,
    update(o: Moment) {
      goal.fill(0); const { calm } = o, look = o.look < 0 ? -1 : 1, T = o.now
      if (!started) o.snap = true
      let lie = Math.PI / 2, turn = 0.74, deep = 0.05, lx = 0.52, ly = -0.06, lz = 0.85, upright = 0.6, fast = 1
      if (o.dead >= 0) {
        mix('hit', 1); const t = o.dead
        lie += calm ? o.away * 0.5 : o.away * (0.5 + 4.6 * t - 1.6 * t * t); turn = 0.3; deep = 0.12; upright = 0; lx = 0.3; ly = 0.2; fast = 1.8
        if (!calm) { goal[P.far + 1] += Math.sin(t * 13) * 1.6; goal[P.legNear + 2] += Math.sin(t * 11 + 1) * 1.8; goal[P.legFar + 1] += Math.cos(t * 9) * 1.2 }
      } else if (o.idle) {
        mix('stand', 1); turn = 0.62; ly = 0.02
        if (!calm) { const sway = Math.sin(T * 1.1); goal[P.side] += sway * 0.035; goal[P.bow] += Math.sin(T * 1.7) * 0.012; lie -= sway * 0.02; goal[P.far + 2] += Math.sin(T * 0.9 + 1) * 0.5; goal[P.near + 2] += Math.sin(T * 0.8) * 0.5; lx += Math.sin(T * 0.6) * 0.12 }
      } else {
        const fold = between(o.fold, 0, 1), up = o.vy
        let rest = 1
        rest -= mix(o.kind === 'land' ? 'crouch' : 'stomp', fold * (o.kind === 'land' && !o.big ? 0.72 : 1))
        const rise = mix('rise', rest * smooth(105, 175, up)); rest -= rise
        const down = smooth(-15, 70, -up), touch = mix('reach', rest * Math.max(o.reach, 0) * Math.max(down, smooth(4, 0, o.high))); rest -= touch
        const tuck = mix('tuck', rest * smooth(10, 120, -up)); rest -= tuck
        mix('float', rest)
        fast = 1 + 1.4 * fold + 0.8 * touch
        lie -= between(o.vx / 81, -1, 1) * 0.24 * (1 - 0.6 * fold)
        ly = -0.06 - 0.30 * tuck + 0.16 * rise - 0.12 * touch; deep = 0.05 + 0.10 * tuck
        if (!calm) {
          const loose = rest + 0.4 * tuck + 0.25 * rise
          turn += Math.sin(T * 0.9) * 0.30 * rest                         // near the top: a slow part of a turn
          goal[P.far] += Math.sin(T * 1.9) * 0.7 * loose; goal[P.far + 1] += Math.sin(T * 1.43 + 1) * 1.4 * loose; goal[P.far + 2] += Math.sin(T * 2.3 + 2) * 0.9 * loose
          goal[P.near] += Math.sin(T * 1.63 + 4) * 0.7 * loose; goal[P.near + 1] += Math.sin(T * 1.21 + 5) * 1.5 * loose; goal[P.near + 2] += Math.sin(T * 2.05) * 1.0 * loose
          goal[P.legFar + 1] += Math.sin(T * 1.75 + 2) * 0.9 * loose; goal[P.legFar + 2] += Math.sin(T * 2.2) * 1.3 * loose; goal[P.legNear + 1] += Math.sin(T * 1.55) * 0.8 * loose; goal[P.legNear + 2] += Math.sin(T * 2.2 + 2.6) * 1.4 * loose
        }
        // steering: the arms go the other way, the body twists into the push
        if (o.ax) { const k = o.ax * look * (1 - fold); goal[P.twist] += 0.18 * k; goal[P.near] += 1.2; goal[P.far] += 1.2; goal[P.near + 2] -= 2.2 * k; goal[P.far + 2] -= 2.2 * k; goal[P.side] -= 0.10 * o.ax * look }
      }
      goal[P.lie] = near(lie, now[P.lie]); goal[P.face] = Math.PI / 2 - look * turn; goal[P.deep] = deep; goal[P.look] = look * lx; goal[P.look + 1] = ly; goal[P.look + 2] = lz; goal[P.up] = upright; goal[P.back] = 0.5

      const jumpX = o.snap ? 0 : o.vx - lastVx, jumpY = o.snap ? 0 : o.vy - lastVy; lastVx = o.vx; lastVy = o.vy
      if (o.snap) { now.set(goal); speed.fill(0); whipX = whipSpeed = 0; started = true; turned = look } else if (o.dt > 0) {
        const hit = Math.hypot(jumpX, jumpY)
        if (hit > 60 && !calm) whipSpeed += between((jumpX - jumpY) * 0.04, -12, 12)
        if (look !== turned) { turned = look; speed[P.face] = 0 }
        const steps = Math.ceil(o.dt * 120), dt = o.dt / steps
        for (let j = 0; j < steps; j++) {
          for (let i = 0; i < SIZE; i++) { const k = stiff[i] * (i >= P.bow && i < P.look || i >= P.far ? fast : 1), z = i < P.far || i >= P.flat ? 0.95 : 0.66; speed[i] += ((goal[i] - now[i]) * k * k - 2 * z * k * speed[i]) * dt; now[i] += speed[i] * dt }
          whipSpeed += (-whipX * 300 - whipSpeed * 5) * dt; whipX = between(whipX + whipSpeed * dt, -0.6, 0.6)
        }
      }
      // "near" is whichever side of the body is towards the eye: the body's right when it faces right
      if (now[P.face] < Math.PI / 2) solve(P.far, P.near, P.legFar, P.legNear); else solve(P.near, P.far, P.legNear, P.legFar)
    },
    dispose() { skeleton.dispose() },
  }
}
