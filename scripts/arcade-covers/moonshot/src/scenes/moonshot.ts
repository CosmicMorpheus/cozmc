import { CylinderGeometry, Mesh, Vector3 } from 'three'
import { createGun } from '../cannon'
import { FIRE, GREEN, halo, plume, ribbon, sparks } from '../fire'
import { createGround, createRange, createStones } from '../land'
import { KEY_AROUND, NIGHT_DOME } from '../light'
import { tube, TUBE } from '../neon'
import { blackHole, earth, nebulaSky } from '../sky'
import type { P3, Scene } from '../studio'
import { createSuit } from '../suit'

const scene: Scene = {
  title: { text: 'MOONSHOT', left: 0.078, width: 0.605, top: 0.21, climb: 6 },
  build(s) {
    const n = s.num, arr = (v: Vector3) => v.toArray() as unknown as P3
    s.around(KEY_AROUND)
    s.look({ from: [0, 22, 60], at: [0, 30.8, 0], fov: 52, blur: 0.14, focus: [4, 28, 16] })
    /** a point by where it is seen: x, y from -1 to 1 (right, up), and how far ahead of the camera */
    const seen = (x: number, y: number, far: number) => { const p = new Vector3(x, y, 0.5).unproject(s.camera).sub(s.camera.position), a = s.camera.getWorldDirection(new Vector3()); return p.multiplyScalar(far / p.dot(a)).add(s.camera.position) }
    s.sky(nebulaSky({ heart: [0.18, 0.22, -1], tilt: 0.30, light: 1.0, gold: 0.7, violet: 1.3, seed: n('sky', 0) }))

    const ground = createGround(s, { at: [-10, 0], grid: 14, light: 1.0, far: 260, bumps: 0.35 }); void ground
    const seenX = (x: number, z: number) => x / ((60 - z) * 0.65)      // -1 to 1 across the picture
    createRange(s, { z: -700, x: [-900, 900], high: 105, seed: 3, light: 1.2, wide: 0.9, shape: x => 1 - 0.45 * Math.exp(-(((seenX(x, -700) - 0.72) / 0.22) ** 2)) })
    createRange(s, { z: -330, x: [-460, 460], high: 50, seed: 8, light: 1.5, wide: 0.5, shape: x => { const u = seenX(x, -330); return 0.95 - 0.55 * Math.exp(-(((u - 0.70) / 0.26) ** 2)) - 0.2 * Math.exp(-(((u + 0.1) / 0.3) ** 2)) } })
    createStones(s, [{ at: [22, 8], r: 2.6 }, { at: [28, -6], r: 1.6 }, { at: [14, -30], r: 2.2 }, { at: [44, -40], r: 4 }, { at: [-6, -14], r: 1.3 }, { at: [-20, 22], r: 1.8 }, { at: [62, -70], r: 5 }])
    blackHole(s, arr(seen(n('bx', 0.72), n('by', 0.46), 1500)), n('br', 54), { lean: 0.27, roll: 0.22, light: 1.5, disc: 4.2 })
    earth(s, arr(seen(n('ex', 0.33), n('ey', 0.80), 1500)), n('er', 46))

    /* the astronaut: up and to the right, one fist at us */
    const suit = createSuit(s, undefined, n('maps', 4096)), H = seen(n('hx', 0.20), n('hy', -0.105), 47), F = seen(n('fx', 0.80), n('fy', 0.225), n('fz', 40))
    suit.pose({ at: arr(H), up: [0.50, 0.56, 0.60], front: [-0.06, -0.66, 0.74], head: { look: [0.14, 0.02, 1], up: [0.24, 1, 0.1] }, bow: -0.10, side: 0.22, twist: 0.1,
      left: { to: arr(F), world: true, elbow: [0.3, -0.9, -0.4], hand: 'fist', point: [n('px', 0.36), n('py', 0.30), 0.9], back: [0.15, 1, -0.1], size: 1.68, long: 1.58 },
      right: { to: [n('ax', 7.6), n('ay', -4.9), n('az', -2.2)], elbow: [n('ux', 0.2), n('uy', 0.6), n('uz', -1)], hand: 'fist', size: 1.05 },
      legLeft: { to: arr(seen(n('lx', -0.30), n('ly', -0.47), 58)), world: true, knee: [0.2, 0.1, 1], ankle: n('ankle', 0.45), long: 1.25 }, legRight: { to: arr(seen(n('rx', -0.45), n('ry', -0.285), 62)), world: true, knee: [0.4, 0.3, 1], ankle: n('ankle', 0.45), long: 1.25 } })
    const feet = suit.where.feet[0].clone().add(suit.where.feet[1]).multiplyScalar(0.5)

    /* the gun, lower left, its mouth to us, aimed at the boots */
    const LIFT = n('lift', 10), P = new Vector3(n('gx', -41), 9 * n('gs', 0.93) + LIFT, n('gz', -17)), way = feet.clone().sub(P).normalize(), gun = createGun(s, { at: [P.x, LIFT, P.z], yaw: -Math.atan2(way.z, way.x), aim: Math.asin(way.y) + 0.16, size: n('gs', 0.93), shine: 0.7 }), M = gun.mouth, D = gun.way; gun.back(1.6)

    /* it stands on a low launch stand with a line of light round its edge */
    const slab = new Mesh(new CylinderGeometry(15.5, 18.5, 7.5, 8, 1).toNonIndexed(), s.mats.surface({ color: '#23252c', rough: 0.55, metal: 0.6, detail: 'metal', world: true })); slab.geometry.computeVertexNormals(); slab.position.set(P.x + 1, LIFT - 3.75, P.z); slab.rotation.y = 0.2; slab.castShadow = slab.receiveShadow = true; s.stage.add(slab)
    const rim = (r: number, y: number, c: string, l: number) => { const pts: P3[] = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI * 2 + 0.2; pts.push([P.x + 1 + Math.sin(a) * r, y, P.z + Math.cos(a) * r]) } for (let i = 0; i < 8; i++) s.stage.add(tube([pts[i], pts[i + 1]], c, 0.16, l)) }
    rim(15.6, LIFT + 0.05, TUBE.green, 2.2); rim(17.4, LIFT - 3.6, TUBE.violet, 1.2)

    /* light */
    s.shadows([-8, 16, -8], 58)
    s.lamp({ from: [-0.55, 0.75, 0.62], color: '#e6ecff', light: 2.35, size: 0.10 })
    s.lamp({ from: [0.85, 0.35, -0.5], color: '#a45cff', light: 4.2, size: 0.08 })
    s.spot({ at: arr(M.clone().addScaledVector(D, 5)), to: arr(H), color: '#ff7a1f', light: 9000, angle: 0.9, size: 3 })
    s.spot({ at: [-6, 1, 26], to: arr(H), color: '#7dff5a', light: 280, angle: 0.8, size: 4, shadow: false })
    s.spot({ at: [-30, 20, 24], to: arr(feet), color: '#ffe0c0', light: n('boot', 3200), angle: 0.3, size: 3, shadow: false })      // so that the boots are seen
    s.spot({ at: arr(feet.clone().add(new Vector3(6, -14, 12))), to: arr(feet), color: '#8dff6a', light: n('bootg', 260), angle: 0.7, size: 2, shadow: false }); s.spot({ at: arr(feet.clone().add(new Vector3(-4, 16, -14))), to: arr(feet), color: '#a88bff', light: n('bootv', 2600), angle: 0.7, size: 2, shadow: false })      // and stand off the fire: green below, violet above
    s.lamp({ from: [-0.80, -0.12, -0.42], color: '#ff7a1f', light: 5.0, size: 0.12 })
    s.spot({ at: [-60, 46, 20], to: [-38, 14, -12], color: '#cfd6ff', light: 17000, angle: 0.5, size: 5 })
    s.dome(0.24, NIGHT_DOME)
    suit.visor(s.mirror(arr(H), [suit.group.children[1]]))

    /* fire and light out of the mouth, all the way to the boots */
    const tip = arr(M.clone().addScaledVector(D, 1).lerp(feet, n('tip', 0.82)))
    plume(s, { from: arr(M.clone().addScaledVector(D, -5)), to: arr(M.clone().addScaledVector(D, 10)), r0: 7.5, r1: 11, colors: GREEN, light: n('green', 0.8), thick: 0.14, torn: 0.8, grain: 4, long: 0.5, fade: [0, 0.1, 0.25, 1], order: 0 })
    plume(s, { from: arr(M.clone().addScaledVector(D, -3)), to: tip, r0: 7.5, r1: 3.2, wide: `(mix(4.0, 3.2, smoothstep(0.0, 0.8, s)) + 1.6 * sin(s * 9.0 + 1.0) * s)`, colors: FIRE, light: n('fire', 4.6), thick: 0.6, torn: 1.45, grain: 1.9, long: 0.17, fade: [0.05, 0.3, 0.8, 1], steps: 40, order: 1 })
    plume(s, { from: arr(M.clone().addScaledVector(D, -1)), to: arr(M.clone().addScaledVector(D, 26)), r0: 9, r1: 13, colors: 'vec3 heat(float t) { return mix(vec3(0.05, 0.018, 0.07), vec3(0.42, 0.13, 0.05), t); }', light: 1.0, thick: 0.10, torn: 1.5, grain: 5, long: 0.6, fade: [0, 0.1, 0.2, 1], hollow: 0.5, order: 0 })
    halo(s, { at: arr(M), r: 34, color: '#ff6a1f', light: 0.40, rays: 6, order: 2 }); halo(s, { at: arr(M), r: 20, color: '#6dff4a', light: 0.35, rays: 9, seed: 4, order: 2 })
    /* sparks go round the astronaut and stay under the title */
    const on = (p: Vector3) => { const q = p.clone().project(s.camera); return new Vector3(q.x * 1.333, q.y, 0) }, hip = on(suit.where.hips), bones = [[on(suit.where.feet[0]), hip, 0.13], [on(suit.where.feet[1]), hip, 0.13], [hip, on(H), 0.24], [on(suit.where.hands[1]), on(H), 0.12]] as const
    const clear = (p: Vector3) => { const q = on(p); return q.y < 0.22 + 0.075 * q.x && !bones.some(([a, b, r]) => { const w = b.clone().sub(a), k = Math.min(1, Math.max(0, q.clone().sub(a).dot(w) / w.lengthSq())); return a.clone().addScaledVector(w, k).distanceTo(q) < r }) }, keep = (a: Vector3, b: Vector3) => clear(a) && clear(b) && clear(a.clone().lerp(b, 0.5))
    halo(s, { at: arr(M.clone().lerp(feet, 0.42)), r: 11, color: '#ffc870', light: n('flash', 0.9), rays: 7, seed: 9, order: 2 })
    sparks(s, { keep, at: arr(M), way: arr(D), n: 800, far: [5, 44], open: 0.42, from: 5.5, size: 0.10, long: 3.0, light: 9 })
    sparks(s, { keep, at: arr(M), way: arr(D), n: 110, far: [4, 26], open: 0.8, from: 6.5, size: 0.08, long: 2.0, light: 7, colors: ['#8dff6a', '#c8ffb0', '#59ff5a'], seed: 20 })
    /* the trail: bands of green and gold light wound round the way they came */
    const across = new Vector3(0, 1, 0).cross(D).normalize(), over = D.clone().cross(across), goal = suit.where.hips.clone()
    ;([] as [string, number, number][]).forEach(([c, a0, r]) => { const pts: P3[] = []; for (let i = 0; i <= 70; i++) { const t = i / 70, a = +a0 + t * 1.9, q = M.clone().addScaledVector(D, -4).lerp(goal, t * 0.34), k = +r * (1 - 0.55 * t); pts.push(arr(q.addScaledVector(across, Math.cos(a) * k).addScaledVector(over, Math.sin(a) * k))) } ribbon(s, pts, { w: 0.9, color: c as string, light: 2.6, fade: [0.9, 0.6, 0], order: 4 }) })
    s.before.push(suit.group)
    s.grade = { exposure: n('exposure', 1.05), bloom: n('bloom', 0.36), threshold: 1.0, vignette: 0.35 }
  },
}
export default scene
