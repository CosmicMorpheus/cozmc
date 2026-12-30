import { type BufferGeometry, Color, DoubleSide, Matrix4, Mesh, PlaneGeometry, Raycaster, Vector3 } from 'three'
import { FIRE, halo, plume, sparks } from '../fire'
import { alien, trampoline } from '../games'
import { createGround, createRange } from '../land'
import { KEY_AROUND, NIGHT_DOME } from '../light'
import { ring, tube, TUBE } from '../neon'
import { chance, NOISE } from '../noise'
import { planet } from '../planet'
import { nebulaSky } from '../sky'
import type { P3, Scene } from '../studio'
import { createSuit } from '../suit'

const X = 96      // the middle of the deck
const scene: Scene = {
  title: { text: 'MOON BOUNCE', left: 0.075, width: 0.85, top: 0.205, space: 118, climb: 4 },
  build(s) {
    const n = s.num, arr = (v: Vector3) => v.toArray() as unknown as P3
    s.around(KEY_AROUND)
    s.look({ from: [X, n('cy', 19.5), n('cz', 58)], at: [X, n('ay', 22.8), 0], fov: n('fov', 55), roll: n('roll', -0.035), blur: 0.14, focus: [X, 24, 2] })
    const seen = (x: number, y: number, far: number) => { const p = new Vector3(x, y, 0.5).unproject(s.camera).sub(s.camera.position), a = s.camera.getWorldDirection(new Vector3()); return p.multiplyScalar(far / p.dot(a)).add(s.camera.position) }
    s.sky(nebulaSky({ heart: [-0.05, 0.10, -1], tilt: 0.25, light: 1.0, gold: 0.45, violet: 1.35, seed: n('sky', 2.4) }))

    createGround(s, { at: [X, -20], grid: 14, light: 0.40, far: 200, bumps: 0.35, color: '#17141f' })
    createRange(s, { z: -700, x: [X - 900, X + 900], high: 95, seed: 5, light: 1.2, wide: 0.9 })
    createRange(s, { z: -330, x: [X - 460, X + 460], high: 42, seed: 2, light: 1.5, wide: 0.5 })
    planet(s, arr(seen(n('px', 0.70), n('py', 0.73), 1500)), n('pr', 105))

    /* the deck, pressed down under the saucer, and its lit front edge */
    trampoline(s, { dipX: X - 1, dip: 2.6 })
    s.stage.add(tube([[-16, 4.75, 7.5], [208, 4.75, 7.5]], TUBE.green, 0.30, 2.6), tube([[-16, 5.1, -16.6], [208, 5.1, -16.6]], TUBE.green, 0.14, 1.6))

    /* the saucer, at the instant it is hit: its canopy crushed, its rim flexed up round the blow, tilted towards us */
    const K = n('ufo', 2.05), at = new Vector3(X - 1, n('uy', 9), -6), turn: P3 = [0.13, -1.35, 0], tiltZ = -0.09
    const tilt = new Matrix4().makeRotationZ(tiltZ).multiply(new Matrix4().makeRotationX(turn[0])), up = new Vector3(0, 1, 0).applyMatrix4(tilt), top = 1.95
    const on = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(tilt).add(at)            // a place on the saucer, in units of the world
    const crush = (g: BufferGeometry) => {
      const p = g.attributes.position, tag = g.attributes.tag
      for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const r = Math.hypot(x, z), a = Math.atan2(z, x)
        if (y > 1.85 && r < 4.45 && !(tag.getX(i) === 4)) { const k = (y - 1.85) / 2.15; y = 1.85 + 0.85 * k + 0.07 * Math.sin(a * 7 + 1) * k; const o = 1 + 0.10 * Math.sin(k * Math.PI * 0.9) + 0.02 * Math.sin(a * 9) * k; x *= o; z *= o }
        if (y > 0) y -= 0.55 * Math.min(1, y / 1.85); y -= 0.34 * Math.exp(-r * r / 14); y += 0.42 * Math.max(0, (r - 4.4) / 2.6) ** 1.6 * (1 + 0.45 * Math.sin(a * 3 + 0.6)); if (y < -1.3) y = -1.3 + (y + 1.3) * 0.8; if (r > 3.3 && y < -1.9) y = -1.6
        p.setXYZ(i, x, y, z) }
    }
    const saucer = alien(s, 'ufo', { at: [0, 0, 0], size: 1, shape: crush, tint: [0.55, 0.56, 0.62] }); saucer.setMatrixAt(0, new Matrix4().compose(at, saucer.quaternion.clone().setFromRotationMatrix(tilt.clone().multiply(new Matrix4().makeRotationY(turn[1]))), new Vector3(K, K, K)))

    /* the astronaut: down on it with both boots, one fist at us */
    const suit = createSuit(s, undefined, n('maps', 4096)), S = top * K, fR = on(n('rx', -7.0), S + 2.6, n('rz', 1.6)), fL = on(n('lx', 4.4), S + n('ly', 3.1), n('lz', 2.6)), H = new Vector3(X + n('hx', -2), n('hy', 29.4), n('hz', 5.4))
    suit.pose({ at: arr(H), up: [0.06, 0.66, 0.75], front: [-0.10, -0.60, 0.78], head: { look: [-0.06, -0.10, 1], up: [0.06, 1, 0.05] }, bow: n('bow', -0.35), side: 0, twist: 0.08,
      right: { to: [X + n('fx', -15.8), n('fy', 23.0), n('fz', 19)], world: true, elbow: [0.9, 0.1, -0.5], hand: 'fist', point: [-0.10, -0.06, 1], back: [-0.25, 1, 0.05], size: 1.55, long: 1.4 },
      left: { to: [X + n('gx', 17), n('gy', 27), n('gz', -4)], world: true, elbow: [0.3, -0.9, -0.3], hand: 'open', point: [0.9, 0.25, 0.25], back: [-0.1, 0.45, 0.9], size: 1.3, long: 1.25 },
      legRight: { to: arr(fR), world: true, knee: [1.5, 0.5, 0.3], toes: [-0.55, -0.12, 1], instep: arr(up), long: 1.06 }, legLeft: { to: arr(fL), world: true, knee: [1.4, 0.35, 0.5], toes: [0.34, -0.05, 1], instep: arr(up), long: 1.1, size: 1.22 } })
    console.log('hips', suit.where.hips.toArray().map(v => +v.toFixed(1)).join(), 'feet', suit.where.feet.map(f => f.toArray().map(v => +v.toFixed(1)).join()).join(' / '), 'asked', arr(fL).map(v => +v.toFixed(1)).join(), arr(fR).map(v => +v.toFixed(1)).join())
    const M = on(0, S - 0.4, 0)

    /* cracks run out through the glass from under the boots */
    saucer.updateMatrixWorld(); saucer.computeBoundingSphere(); const ray = new Raycaster(), down = up.clone().negate(), floor = (p: Vector3) => { ray.set(p.clone().addScaledVector(up, 6), down); return ray.intersectObject(saucer)[0]?.point }
    ;[fR, fL].forEach((f, j) => { for (let i = 0; i < 13; i++) { const a = (i + chance(i, 80 + j) * 0.7) / 13 * 6.2832, pts: P3[] = []; let d = 2.6, b = a; const c = f.clone().add(new Vector3(0, 0, 1)), end = 5.5 + 4 * chance(i, 82 + j); while (d < end) { const p = floor(c.clone().add(new Vector3(Math.cos(b) * d, 0, Math.sin(b) * d * 1.25))); if (!p || p.clone().sub(at).projectOnPlane(up).length() > 4.45 * K) break; pts.push(arr(p.addScaledVector(up, 0.03))); d += 0.75; b += (chance(i * 7 + pts.length, 84 + j) - 0.5) * 0.5 } if (pts.length > 1) s.stage.add(tube(pts, '#c9f6ff', 0.055, 1.3, undefined, false, false)) } })

    /* the two who look on */
    const O = n('ox', -28.6), G = n('gox', 30.6)
    alien(s, 'octo', { at: [X + O, 10.7, -7], size: n('os', 1.16), turn: [0.05, -0.95, -0.10], a: 0.8, time: 1.1, tint: [2.6, 1.0, 0.95] })
    alien(s, 'alien', { at: [X + G, 12.62, -3], size: n('gs', 1.21), turn: [0.05, -2.15, -0.05], a: 0.6, time: 0.4, tint: [0.55, 2.7, 0.30] })

    /* what stands on the net presses its own dark into it */
    const press = (x: number, z: number, rx: number, rz: number, k: number, y = 6.12) => { const m = new Mesh(new PlaneGeometry(rx * 2, rz * 2).rotateX(-Math.PI / 2), s.fx({ frag: `vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0 || distance(vWorld, uEye) > deep() + 1.2) discard; c = vec4(vec3(0.0), ${k.toFixed(2)} * pow(1.0 - r, 1.3));` })); m.position.set(x, y, z); m.renderOrder = -2; s.air.add(m) }
    if (n('press', 1)) { press(X + O, -7, 14, 9, 0.95); press(X + G, -3, 12, 8.5, 0.95); press(X - 1, -6, 22, 11, 0.9, 4.0)
      const feet = (at: P3, size: number, yaw: number, list: [number, number, number][]) => { for (const [x, z, w] of list) press(at[0] + (Math.cos(yaw) * x + Math.sin(yaw) * z) * size, at[2] + (-Math.sin(yaw) * x + Math.cos(yaw) * z) * size, w * size, w * size * 0.8, 0.95) }
      feet([X + O, 0, -7], 1.16, -0.95, [[5.6, 2.2, 2.6], [5.6, -2.2, 2.6], [2.2, 5.0, 3.4], [2.2, -5.0, 3.4], [-1, 0, 7]]); feet([X + G, 0, -3], 1.21, -2.15, [[4.4, 3.2, 2.4], [4.4, -3.2, 2.4], [-0.6, 3.8, 3.2], [-0.6, -3.8, 3.2], [1, 0, 6]]) }

    /* light */
    s.shadows([X, 18, -4], 44)
    s.lamp({ from: [-0.55, 0.75, 0.62], color: '#e6ecff', light: 2.35, size: 0.10 })
    s.lamp({ from: [0.85, 0.35, -0.5], color: '#a45cff', light: 3.4, size: 0.08 })
    s.lamp({ from: [-0.75, 0.10, -0.62], color: '#ff7a1f', light: 1.5, size: 0.12 })
    s.spot({ at: arr(on(1, S + 3, 5)), to: arr(H), color: '#ff8a2a', light: n('blast', 90), angle: 1.1, size: 4, shadow: false })
    s.spot({ at: arr(on(15, S + 2, 0)), to: arr(H.clone().add(new Vector3(0, -8, -2))), color: '#8dff5a', light: 420, angle: 0.9, size: 4, shadow: false })
    s.spot({ at: [X + 14, 24, 18], to: [X + G, 12, -3], color: '#a8ff70', light: 1300, angle: 0.5, size: 3, shadow: false })
    s.spot({ at: [X - 40, 20, 14], to: [X + O, 11, -7], color: '#ffd0b0', light: 1100, angle: 0.45, size: 3, shadow: false })
    s.spot({ at: [X + 3, 27, 27], to: [X - 1, 14, -4], color: '#e8ecff', light: n('boots', 5200), angle: 0.30, size: 4, shadow: false })
    s.dome(0.24, NIGHT_DOME)
    suit.visor(s.mirror(arr(H), [suit.group.children[1]]))

    /* the blow: rings of green and gold light running out from the boots, sparks, hot dust, broken canopy glass */
    const lay = (o: Mesh, y: number, z = 0) => { o.quaternion.setFromRotationMatrix(tilt); o.position.copy(on(0, y, z)); s.stage.add(o); return o }
    lay(ring(14.55, 0.10, '#8dff6a', 2.6), 0.42 * K); void lay
    const wave = s.fx({ head: NOISE, frag: `vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0 || distance(vWorld, uEye) > deep()) discard; vec3 d = vec3(p / max(r, 1e-3), 0.0); float rays = pow(vn(d * 9.0 + 3.0), 2.0) * 0.8 + pow(vn(d * 26.0), 3.0) * 1.4, body = smoothstep(0.28, 0.5, r) * smoothstep(0.98, 0.70, r);
      vec3 col = 0.55 * mix(vec3(1.0, 0.46, 0.07), vec3(0.24, 1.0, 0.16), smoothstep(0.45, 0.72, r)); float near_ = mix(0.05, 1.0, smoothstep(-0.05, 0.30, p.y)); near_ = mix(near_, 1.0, smoothstep(0.75, 0.98, abs(p.x))); c = vec4(col * near_ * (body * rays * 2.0 + 0.9 * exp(-pow((r - 0.745) / 0.035, 2.0)) + 0.9 * exp(-pow((r - 0.53) / 0.03, 2.0))), 0.0);` }), disc = new Mesh(new PlaneGeometry(45, 45).rotateX(-Math.PI / 2), wave)
    disc.quaternion.setFromRotationMatrix(tilt); disc.position.copy(on(0, S - 0.5, 0)); disc.renderOrder = 1; s.air.add(disc)
    const base = arr(on(0, S - 2.4, 0)), high = arr(on(0, S + 7, 0))
    const back = new Vector3(0, 0, -15); plume(s, { from: arr(new Vector3(...base).add(back)), to: arr(new Vector3(...high).add(back)), r0: 12, r1: 20, wide: 'mix(12.0, 21.0, pow(s, 0.7))', colors: FIRE, light: n('fire', 0.9), thick: 0.035, torn: 1.5, grain: 3.0, long: 0.6, hollow: 1.6, fade: [0, 0.12, 0.15, 0.95], steps: 40, order: 0 })
    halo(s, { at: arr(on(0, S + 4, -24)), r: 54, color: '#ff8a1f', light: 1.5, rays: 9, order: 0 }); halo(s, { at: arr(on(0, S + 3, -24)), r: 42, color: '#7dff4a', light: 0.55, rays: 13, seed: 6, order: 0 })
    /* the blow itself: white-gold light bursting from under the leading boot, a smaller one under the other */
    const F = fL.clone().addScaledVector(up, -2.75), fb = n('flash', 1)
    halo(s, { at: arr(F.clone().add(new Vector3(1.5, 0.2, -2.2))), r: 15, color: '#ffd890', light: 2.6 * fb, rays: 16, seed: 3, order: 3, squash: 0.62 })
    { const m = new Mesh(new PlaneGeometry(26, 26).rotateX(-Math.PI / 2), s.fx({ head: NOISE, frag: `vec2 p = (vUv - 0.5) * 2.0; float r = length(p); if (r > 1.0 || distance(vWorld, uEye) > deep() + 0.25) discard; vec3 d = vec3(p / max(r, 1e-3), 4.0); float o = length(p * vec2(1.0, 0.66)); float rays = 0.25 + 2.4 * pow(vn(d * 11.0), 2.5) + 1.2 * pow(vn(d * 31.0), 3.0), k = smoothstep(0.24, 0.36, o) * pow(1.0 - r, 1.7); c = vec4(mix(vec3(1.0, 0.86, 0.55), vec3(1.0, 0.50, 0.10), smoothstep(0.35, 0.8, r)) * k * rays * ${(4.5 * fb).toFixed(2)}, 0.0);` })); m.quaternion.setFromRotationMatrix(tilt); m.position.copy(F).addScaledVector(up, n('fd', 0.1)).add(new Vector3(0.8, 0, 1.8)); m.renderOrder = 4; s.air.add(m) }
    halo(s, { at: arr(fR.clone().addScaledVector(up, -2).add(new Vector3(-1, 0, -1.5))), r: 7, color: '#ffb850', light: 1.0 * fb, rays: 14, seed: 5, order: 3, squash: 0.5 })
    const eye = new Vector3(), clear = (p: Vector3) => { eye.copy(p).project(s.camera); const x = (eye.x + 1) / 2, y = (1 - eye.y) / 2; return y > 0.215 && !(x > 0.31 && x < 0.64 && y < 0.68) && !(x > 0.17 && x < 0.37 && y > 0.37 && y < 0.60) && !(x > 0.66 && x < 0.84 && y > 0.32 && y < 0.53) && !(y > 0.55 && y < 0.82 && x < 0.27) && !(y > 0.43 && y < 0.82 && x > 0.75) }      // no spark across the two faces, nor in the quiet strip on top
    const w = arr(up); sparks(s, { at: arr(M), way: w, n: 680, far: [6, 44], open: 2.3, from: 10, size: 0.145, long: 3.8, light: 9, floor: 8, keep: clear })
    sparks(s, { at: arr(M), way: w, n: 420, far: [6, 40], open: 2.8, from: 10, size: 0.10, long: 2.5, light: 8, floor: 8, keep: clear, colors: ['#8dff6a', '#c8ffb0', '#59ff5a'], seed: 20 })
    const glass = s.mats.surface({ color: '#3f9fb8', rough: 0.12, metal: 0.9 }).clone(); glass.side = DoubleSide; glass.emissive = new Color('#59e6ff'); glass.emissiveIntensity = 0.35
    for (let i = 0; i < 60; i++) { const a = chance(i, 60) * 6.2832; if (Math.sin(a) > 0.05) continue; const r = 11 + 9 * chance(i, 61), h = 1 + 11 * chance(i, 62) ** 1.5, z = 0.35 + 0.9 * chance(i, 63) ** 2, g = new PlaneGeometry(z, z * 1.7), p = g.attributes.position; p.setX(1, p.getX(0) + z * 0.4); p.setY(3, p.getY(3) + z * 0.5); g.computeVertexNormals(); const m = new Mesh(g, glass); m.position.copy(on(Math.cos(a) * r, S + h, Math.sin(a) * r)); m.rotation.set(chance(i, 64) * 6, chance(i, 65) * 6, chance(i, 66) * 6); m.castShadow = false; s.stage.add(m) }
    s.air.visible = n('air', 1) > 0
    s.before.push(suit.group)
    s.grade = { exposure: n('exposure', 1.05), bloom: n('bloom', 0.42), threshold: 1.0, vignette: 0.35 }
  },
}
export default scene
