import { Bone, Matrix4, Quaternion, Skeleton, Vector3, Vector4 } from 'three'
import { AT, BONE, BONES, REST } from '../moonshot3d/heroBody'
import { CAPSULES } from '../moonshot3d/heroPose'

/* ============================================================
   THE BUILDER'S STANCE. The Moonshot astronaut's skeleton (heroBody.ts:
   same bones, same rest places), stood on its feet. Moonshot's own poses
   (heroPose.ts) all hang the body behind a flying helmet; here the boots
   are planted on the ground and the rest is worked out upwards from
   them. A pose is a list of numbers; each follows its target like a
   weight on a spring, so nothing ever jumps. Lengths are the suit's own
   units; the helmet's centre is the origin, as in Moonshot.
   ============================================================ */

/* Where each number lives. "far" is the arm and leg on the well's side, "near" the one towards us. */
export const S = {
  face: 0,                                                                // which way the chest looks: 0 = at the well (+X), PI/2 = at us
  lean: 1, tilt: 2,                                                       // the chest: forwards, and to its own left
  bow: 3, twist: 4,                                                       // the waist
  look: 5,                                                                // x, y, z of where the visor points
  far: 8, near: 17,                                                       // arms: hand x (outward) y z from the shoulder, elbow x y z, turn, bend, curl
  legFar: 26, legNear: 33,                                                // legs: boot x (outward) y (above the ground) z (ahead) from the spot they stand on, knee x y z, ankle
  high: 40,                                                               // the helmet's centre above the ground
  shift: 41, ahead: 42,                                                   // the helmet from above the spot: sideways (to the well) and towards us
} as const
export const COUNT = 43
type Limb = readonly number[]
export interface Stance { lean?: number; tilt?: number; bow?: number; twist?: number; far: Limb; near: Limb; legFar: Limb; legNear: Limb; high: number; shift?: number; ahead?: number }
export const stance = (d: Stance) => {
  const a = new Float32Array(COUNT); a[S.lean] = d.lean ?? 0; a[S.tilt] = d.tilt ?? 0; a[S.bow] = d.bow ?? 0; a[S.twist] = d.twist ?? 0
  a.set(d.far, S.far); a.set(d.near, S.near); a.set(d.legFar, S.legFar); a.set(d.legNear, S.legNear); a[S.high] = d.high; a[S.shift] = d.shift ?? 0; a[S.ahead] = d.ahead ?? 0
  return a
}

const RADII = [4.4, 2.7, 2.2, 1.9, 2.2, 1.9, 2.8, 2.4, 2.8, 2.4]             // Moonshot's capsules, for the light the suit keeps from itself
const SOLE = 1.85                                                         // the ankle above the ground when the boot stands flat
const between = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function createStance() {
  const now = new Float32Array(COUNT), speed = new Float32Array(COUNT), stiff = new Float32Array(COUNT).fill(7)
  for (let i = S.far; i < S.legFar; i++) stiff[i] = 9
  stiff[S.look] = stiff[S.look + 1] = stiff[S.look + 2] = 6; stiff[S.high] = 6; stiff[S.shift] = stiff[S.ahead] = 4; stiff[S.face] = 5
  const bones = Array.from({ length: BONES }, () => new Bone()), skeleton = new Skeleton(bones, REST.map(p => new Matrix4().makeTranslation(-p[0], -p[1], -p[2])))
  const capsA = Array.from({ length: CAPSULES }, () => new Vector4()), capsB = Array.from({ length: CAPSULES }, () => new Vector3())
  const head = new Quaternion(), boots = [new Vector3(), new Vector3()], hand = [new Vector3(), new Vector3()]

  /* ---- scratch ---- */
  const U = new Vector3(), F = new Vector3(), X = new Vector3(), V = new Vector3(), H = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3(), d = new Vector3(), e = new Vector3(), pole = new Vector3(), spot = new Vector3()
  const chestQ = new Quaternion(), hipQ = new Quaternion(), standQ = new Quaternion(), q = new Quaternion(), q1 = new Quaternion(), q2 = new Quaternion(), handQ = new Quaternion(), halfQ = new Quaternion(), m = new Matrix4(), one = new Vector3(1, 1, 1)
  const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0), FRONT = new Vector3(0, 0, 1), neck = new Vector3(), waist = new Vector3(), hips = new Vector3(), Sh = new Vector3(), El = new Vector3(), Wr = new Vector3()
  const bent = [new Vector3(), new Vector3(), new Vector3(), new Vector3()], TOES = [5.0, -3.0] as const
  let floor = 0, turning = 0

  const basis = (y: Vector3, z: Vector3, to: Quaternion) => {             // y kept, z as near as it can be
    c.copy(z).addScaledVector(y, -z.dot(y)); if (c.lengthSq() < 1e-6) c.set(y.z, y.x, y.y).addScaledVector(y, -(y.z * y.x + y.x * y.y + y.y * y.z)); c.normalize()
    e.crossVectors(y, c); m.makeBasis(e, y, c); return to.setFromRotationMatrix(m)
  }
  const set = (i: number, at: Vector3, turn: Quaternion) => { bones[i].matrixWorld.compose(at, turn, one) }
  /** Turn a bone from `at` just enough that its far end stays above the ground. */
  const lift = (at: Vector3, end: Vector3, turn: Quaternion, least: number) => {
    const low = floor + least; if (end.y >= low) return
    a.subVectors(end, at); const l = a.length(), y = between(low - at.y, -l, l), flat = Math.hypot(a.x, a.z) || 1e-3, k = Math.sqrt(Math.max(0, l * l - y * y)) / flat
    b.set(a.x * k, y, a.z * k); a.divideScalar(l); b.divideScalar(l); q.setFromUnitVectors(a, b); turn.premultiply(q); end.copy(at).addScaledVector(b, l)
  }
  /** Two bones from `at` to `to`; the middle joint goes towards `pole`. An elbow swings round to its new side; it never snaps over. */
  const reach = (at: Vector3, to: Vector3, l1: number, l2: number, mid: Vector3, limb: number) => {
    d.subVectors(to, at); let l = d.length(); if (l < 1e-3) { d.set(0, -1, 0); l = 1 } else d.divideScalar(l)
    const far = between(l, Math.abs(l1 - l2) + 0.9, (l1 + l2) * 0.995); to.copy(at).addScaledVector(d, far)
    const along = (l1 * l1 - l2 * l2 + far * far) / (2 * far), out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
    a.copy(pole).addScaledVector(d, -pole.dot(d)); if (a.lengthSq() < 1e-6) a.set(0, 0, 1).addScaledVector(d, -d.z); a.normalize()
    const last = bent[limb]
    if (turning > 0) {
      b.copy(last).addScaledVector(d, -last.dot(d)); const l0 = b.length()
      if (l0 > 0.05) { b.divideScalar(l0); c.crossVectors(b, a); const angle = Math.atan2(c.dot(d), b.dot(a)); if (Math.abs(angle) > turning) { q.setFromAxisAngle(d, Math.sign(angle) * turning); a.copy(b).applyQuaternion(q) } }
    }
    last.copy(a); mid.copy(at).addScaledVector(d, along).addScaledVector(a, out); pole.copy(a)
  }

  function solve() {
    const s = now, cf = Math.cos(s[S.face]), sf = Math.sin(s[S.face])
    floor = -s[S.high]; spot.set(-s[S.shift], floor, -s[S.ahead])            // the place on the ground the boots stand round, from the helmet
    // the way they stand, then the chest leant from it
    F.set(cf, 0, sf); basis(UP, F, standQ)
    q1.setFromAxisAngle(RIGHT, s[S.lean]); q2.setFromAxisAngle(FRONT, s[S.tilt]); chestQ.copy(standQ).multiply(q1).multiply(q2); U.set(0, 1, 0).applyQuaternion(chestQ)
    // the head: upright, looking where it is told
    V.set(s[S.look], s[S.look + 1], s[S.look + 2]).normalize(); H.copy(UP).addScaledVector(V, -V.y); if (H.lengthSq() < 1e-4) H.copy(U).addScaledVector(V, -U.dot(V)); H.normalize(); X.crossVectors(H, V); m.makeBasis(X, H, V); head.setFromRotationMatrix(m)
    // the neck sits on the ball, between where the head and the body want it
    neck.copy(U).multiplyScalar(-0.72).addScaledVector(H, -0.28).normalize().multiplyScalar(4.75)
    waist.set(AT.waist[0] - AT.neck[0], AT.waist[1] - AT.neck[1], AT.waist[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
    q1.setFromAxisAngle(RIGHT, s[S.bow]); hipQ.copy(chestQ).multiply(q1); q1.setFromAxisAngle(UP, s[S.twist]); hipQ.multiply(q1)
    hips.set(0, -3.2, 0).applyQuaternion(hipQ).add(waist); lift(waist, hips, hipQ, 3.6)
    set(BONE.head, a.set(0, 0, 0), head); set(BONE.chest, neck, chestQ); set(BONE.pelvis, waist, hipQ)
    a.copy(neck).lerp(waist, 0.3); capsA[0].set(a.x, a.y, a.z, RADII[0]); capsB[0].copy(hips)
    a.set(0, -5.9 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck); capsA[1].set(a.x, a.y, a.z, 3.1); capsB[1].set(0, -10.6 - AT.neck[1], -6.45 - AT.neck[2]).applyQuaternion(chestQ).add(neck)

    for (let i = 0; i < 2; i++) {                                         // the body's left (the well's side as they stand), then its right
      const side = i ? -1 : 1, o = i ? S.near : S.far, g = i ? S.legNear : S.legFar, k = i * 5
      /* arm */
      Sh.set(side * AT.shoulder[0], AT.shoulder[1] - AT.neck[1], AT.shoulder[2] - AT.neck[2]).applyQuaternion(chestQ).add(neck)
      Wr.set(side * s[o], s[o + 1], s[o + 2]).applyQuaternion(chestQ).add(Sh); Wr.y = Math.max(Wr.y, floor + 1.6)
      pole.set(side * s[o + 3], s[o + 4], s[o + 5]).applyQuaternion(chestQ).normalize(); reach(Sh, Wr, 5.0, 4.6, El, i)
      X.copy(pole).negate(); d.subVectors(Sh, El).normalize(); basis(d, X, q1); set(BONE.upper + k, Sh, q1)
      d.subVectors(El, Wr).normalize(); basis(d, X, q2); q.setFromAxisAngle(UP, side * s[o + 6]); set(BONE.elbow + k, El, halfQ.copy(q1).slerp(q2, 0.5)); set(BONE.fore + k, El, q2)
      handQ.copy(q2).multiply(q); q.setFromAxisAngle(RIGHT, s[o + 7]); handQ.multiply(q)
      a.set(0, -5.2, 0).applyQuaternion(handQ).add(Wr); lift(Wr, a, handQ, 0.6); set(BONE.hand + k, Wr, handQ); hand[i].copy(Wr)
      a.set(0, AT.knuckle[1] - AT.wrist[1], 0).applyQuaternion(handQ).add(Wr); q.setFromAxisAngle(FRONT, -side * s[o + 8]); handQ.multiply(q); b.set(0, -3.0, 0).applyQuaternion(handQ).add(a); e.copy(a); lift(e, b, handQ, 0.6); set(BONE.fingers + k, e, handQ)
      const n = 2 + i * 2; capsA[n].set(Sh.x, Sh.y, Sh.z, RADII[n]); capsB[n].copy(El); capsA[n + 1].set(El.x, El.y, El.z, RADII[n + 1]); capsB[n + 1].copy(Wr).addScaledVector(d, -2.3)
      /* leg: the boot is where it stands, whatever the body does above it */
      Sh.set(side * AT.hip[0], AT.hip[1] - AT.waist[1], AT.hip[2] - AT.waist[2]).applyQuaternion(hipQ).add(waist); set(BONE.hip + k, Sh, hipQ)
      Wr.set(side * s[g], 0, s[g + 2]).applyQuaternion(standQ).add(spot); Wr.y = floor + SOLE + Math.max(0, s[g + 1])
      pole.set(side * s[g + 3], s[g + 4], s[g + 5]).applyQuaternion(standQ).normalize(); reach(Sh, Wr, 5.6, 5.4, El, 2 + i)
      X.copy(pole); d.subVectors(Sh, El).normalize(); basis(d, X, q1); set(BONE.thigh + k, Sh, q1); set(BONE.hip + k, Sh, halfQ.copy(hipQ).slerp(q1, 0.5))
      d.subVectors(El, Wr).normalize(); basis(d, X, q2); set(BONE.knee + k, El, halfQ.copy(q1).slerp(q2, 0.5)); set(BONE.shin + k, El, q2)
      // the boot: flat on the ground when it stands, loose when it is lifted
      a.set(side * 0.22, 0, 1).applyQuaternion(standQ); basis(UP, a, handQ); const loose = between(s[g + 1] / 1.5, 0, 1); if (loose > 0) handQ.slerp(q2, loose)
      q.setFromAxisAngle(RIGHT, -s[g + 6]); handQ.multiply(q)
      for (let j = 0; j < 2; j++) for (const z of TOES) { a.set(0, -SOLE, z).applyQuaternion(handQ).add(Wr); lift(Wr, a, handQ, 0) }
      set(BONE.foot + k, Wr, handQ); boots[i].set(0, -SOLE, 1.0).applyQuaternion(handQ).add(Wr)
      const l = 6 + i * 2; capsA[l].set(Sh.x, Sh.y, Sh.z, RADII[l]); capsB[l].copy(El); capsA[l + 1].set(El.x, El.y, El.z, RADII[l + 1]); capsB[l + 1].copy(Wr)
    }
    a.set(REST[BONE.whip][0] - AT.neck[0], REST[BONE.whip][1] - AT.neck[1], REST[BONE.whip][2] - AT.neck[2]).applyQuaternion(chestQ).add(neck); set(BONE.whip, a, chestQ)
  }

  return {
    skeleton, capsA, capsB, head, boots, hand, values: now,
    /** Move every number towards `goal` (COUNT of them) over dt seconds, or at once, and stand the skeleton up. Returns the helmet's height above the ground. */
    update(goal: Float32Array, dt: number, snap: boolean) {
      if (snap) { now.set(goal); speed.fill(0) } else if (dt > 0) {
        const steps = Math.ceil(dt * 120), h = dt / steps
        for (let j = 0; j < steps; j++) for (let i = 0; i < COUNT; i++) { const k = stiff[i], z = i >= S.far && i < S.legFar ? 0.7 : 0.95; speed[i] += ((goal[i] - now[i]) * k * k - 2 * z * k * speed[i]) * h; now[i] += speed[i] * h }
      }
      turning = snap ? 0 : Math.max(1e-3, dt * 9)
      solve(); return now[S.high]
    },
    dispose() { skeleton.dispose() },
  }
}
