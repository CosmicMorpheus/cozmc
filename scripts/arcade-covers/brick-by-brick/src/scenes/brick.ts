import { BoxGeometry, Color, Mesh, MeshBasicMaterial, Vector3 } from 'three'
import { halo, sparks, streaks, type Streak } from '../fire'
import { bonfire } from '../games'
import { createGround, createRange, createStones } from '../land'
import { KEY_AROUND, NIGHT_DOME } from '../light'
import { tube, TUBE } from '../neon'
import { chance } from '../noise'
import { nebulaSky } from '../sky'
import type { P3, Scene } from '../studio'
import { createSuit } from '../suit'
import { type Brick, brickWall, COLOR, shards, well } from '../wall'

const GAP = 5, FOIL = ['#ff3fb0', '#ffb020', '#3dff6a', '#2ab8ff', '#8a4bff'], LINE = 2
/** from the top row down; '.' is empty. The bar's foot is in the third row from the ground, which is the line it clears; two rows of the gap are still open. */
const STACK = ['T........T', 'TT......TT', 'SSZZJ.SSZT', 'LTZSS.JTTO', 'ZTTJS.ZJSS', 'JTSJJ.ZZTJ']
const scene: Scene = {
  title: { text: 'BRICK BY BRICK', left: 0.068, width: 0.83, top: 0.205, climb: 4 },
  build(s) {
    const n = s.num, arr = (v: Vector3) => v.toArray() as unknown as P3
    /* one long lamp more, over the camera: each brick's domed face catches it as a bar of gloss */
    s.around(KEY_AROUND.replace('return c; }', 'c += vec3(0.95, 0.98, 1.1) * 3.6 * smoothstep(0.25, 0.29, d.y) * smoothstep(0.42, 0.37, d.y) * smoothstep(0.1, 0.4, d.z) * smoothstep(-0.25, 0.1, d.x); return c; }'))
    s.look({ from: [n('cx', 12), n('cy', 24), n('cz', 116)], at: [n('ax', 34), n('ay', 33.2), 0], fov: n('fov', 42.5), blur: 0.10, focus: [30, 24, 2] })
    const seen = (x: number, y: number, far: number) => { const p = new Vector3(x, y, 0.5).unproject(s.camera).sub(s.camera.position), a = s.camera.getWorldDirection(new Vector3()); return p.multiplyScalar(far / p.dot(a)).add(s.camera.position) }
    const on = (x: number, y: number, z: number) => { const p = new Vector3(x, y, 0.5).unproject(s.camera).sub(s.camera.position); return p.multiplyScalar((z - s.camera.position.z) / p.z).add(s.camera.position) }      // the point seen at x, y on the plane z
    s.sky(nebulaSky({ heart: [0.5, 0.25, -1], tilt: 0.3, light: 0.95, gold: 0.3, violet: 1.3 }))
    createGround(s, { at: [30, 30], grid: 14, light: 0.8, far: 300, bumps: 0.3 })
    createRange(s, { z: -330, x: [-300, 700], high: 60, seed: 8, light: 1.4, wide: 0.5, color: '#100c22' })
    createStones(s, [{ at: [58, 30], r: 2.6 }, { at: [96, 14], r: 3.4 }, { at: [30, 40], r: 1.6 }])

    /* the well and its bricks; the rails end behind the title, so that the sky over it is empty */
    const W = 70, HIGH = n('high', 52); well(s, W, HIGH)
    const T = (p: P3[], c: string, r: number, l: number) => s.stage.add(tube(p, c, r, l))
    T([[-0.5, 0.5, 1.6], [-0.5, HIGH, 1.6]], TUBE.green, 0.34, 2.2); T([[W + 0.5, 0.5, 1.6], [W + 0.5, HIGH, 1.6]], TUBE.green, 0.38, 2.4)
    T([[-8, 0.5, 0.6], [-8, HIGH, 0.6]], TUBE.violet, 0.40, 2.2); T([[W + 8, 0.5, 0.6], [W + 8, HIGH, 0.6]], TUBE.violet, 0.44, 2.4)
    T([[-9, -0.2, 4.3], [W + 9, -0.2, 4.3]], TUBE.green, 0.28, 1.8)
    { const back = new Mesh(new BoxGeometry(7, LINE * 7, 0.2), new MeshBasicMaterial({ color: '#04040a' })); back.position.set(GAP * 7 + 3.5, LINE * 3.5, -7); s.stage.add(back) }
    /* where it will land, as the game marks it: a thin line of its own light round the two open places */
    { const l = GAP * 7 + 0.5, e = l + 6, h = LINE * 7 - 0.4; for (const [p, q] of [[[l, h, 0.6], [l, 0.8, 0.6]], [[l, 0.8, 0.6], [e, 0.8, 0.6]], [[e, 0.8, 0.6], [e, h, 0.6]]] as [P3, P3][]) T([p, q], COLOR.I, 0.15, n('ghost', 1.5)) }
    const list: Brick[] = [], c = new Color(), x = (k: number) => k * 7 + 3.5, y = (r: number) => r * 7 + 3.5, hex = (q: Color) => '#' + q.getHexString()
    STACK.forEach((line, i) => { const r = STACK.length - 1 - i; [...line].forEach((ch, k) => {
      if (ch === '.') return; const d = Math.abs(k - GAP), color = COLOR[ch as keyof typeof COLOR]
      if (r !== LINE) { const dim = r > 3 ? 0.7 : 0.95; list.push({ at: [x(k), y(r), -3.5], color: hex(new Color(color).multiplyScalar(dim)), rim: r > 3 ? 0.30 : 0.48, glow: color, light: r > 3 ? 0.02 : 0.035, rimColor: color }); return }
      /* THE line: white gold where the bar strikes it, fire further out */
      const hot = Math.exp(-((d / 4.2) ** 2)); c.set('#ff6a08').lerp(new Color('#ffb21e'), hot)
      list.push({ at: [x(k), y(r), -3.5 + 0.8], color: '#ff8a08', glow: hex(c), light: n('line', 1.05) * (0.45 + 1.0 * hot * hot), rim: 1.1 + 1.5 * hot, rimColor: hex(c.clone().lerp(new Color('#fff0c0'), 0.4)) })
    }) })
    const drop = n('drop', 2) * 7, Z = -3.5 + 0.8; for (let r = 0; r < 4; r++) list.push({ at: [x(GAP), y(r) + drop, Z], color: '#1cc4ff', glow: '#00b4ff', light: 0.50, rim: 1.5, rimColor: '#6fe4ff', size: 0.985 })
    /* whole bricks thrown off by the line, coming at us: few and large. x, y in the picture, how far before the wall, size, turn */
    ;([[0.62, 0.0, 30, 0.72, 'L', 1.1, 2], [0.80, -0.24, 44, 0.80, 'S', 0.75, 5], [0.87, 0.12, 14, 0.66, 'T', 0.7, 8]] as [number, number, number, number, keyof typeof COLOR, number, number][]).forEach(([a, b, z, size, ch, turn, h]) => {
      const ax = new Vector3(chance(h, 1) - 0.5, chance(h, 2) - 0.5, chance(h, 3) - 0.5).normalize().multiplyScalar(turn); list.push({ at: arr(on(a, b, z)), size, turn: arr(ax), color: COLOR[ch], glow: COLOR[ch], light: 0.10, rim: 0.7, rimColor: COLOR[ch] }) })
    brickWall(s, list)

    /* the builder: he sets the bar into the gap with his own hand */
    const suit = createSuit(s, undefined, n('maps', 4096)), H = on(n('hx', -0.505), n('hy', -0.085), n('hz', 36)), size = n('size', 1.42)
    const grip = arr(on(n('gx', -0.16), n('gy', -0.08), n('gz', 16)))
    suit.pose({ at: arr(H), size, up: [0.10, 1, -0.02], front: [n('fx', 0.62), 0, 0.8], head: { look: [n('lx', 0.85), -0.03, 0.8], up: [0.06, 1, 0] }, bow: 0.05, twist: -0.2,
      left: { to: grip, world: true, elbow: [0.1, -1, -0.2], hand: 'open', point: [0.80, 0.60, -0.12], back: [-0.15, 0.1, 1], size: 1.18, long: n('long', 1.5) },
      right: { to: [0.2, -2.6, 6.6], elbow: [0.3, -1, -0.2], hand: 'fist', point: [0.22, 0.9, 0.42], back: [-0.35, 0.3, 1], size: 1.35, long: 1.1 },
      legLeft: { to: [2.4, -10.6, 1.0], knee: [0.25, 0, 1] }, legRight: { to: [2.6, -10.6, 0.2], knee: [0.3, 0, 1] } })

    const F = on(n('bx', 0.76), -0.70, 38); bonfire(s, { at: [F.x, 0.2, F.z], across: 9, ring: 'bricks' })

    /* light */
    const G: P3 = [x(GAP), y(LINE), 2], S = suit.where.hands[0]
    s.shadows([32, 24, 6], 60)
    s.lamp({ from: [-0.35, 0.8, 0.75], color: '#e6ecff', light: 2.3, size: 0.08 })
    s.lamp({ from: [-0.9, 0.35, -0.5], color: '#a45cff', light: 4.2, size: 0.08 })
    s.lamp({ from: [0.85, 0.08, -0.05], color: '#ff9a2f', light: 2.6, size: 0.10 })
    s.spot({ at: [x(GAP) - 2, y(LINE), 14], to: arr(H), color: '#ff8a20', light: 9000, angle: 0.8, size: 3 })
    s.spot({ at: [x(GAP), 52, 12], to: arr(S), color: '#59d6ff', light: 2200, angle: 0.8, size: 3, shadow: false })
    s.spot({ at: arr(seen(-0.3, -1.5, 80)), to: arr(H), color: '#7dff5a', light: 500, angle: 0.8, size: 4, shadow: false })
    for (const side of [-1, 1]) s.spot({ at: [G[0] + side * 9, G[1], 20], to: [G[0] + side * 12, G[1], -3], color: '#ff9a30', light: 700, angle: 1.1, size: 2, shadow: false })
    s.dome(0.22, NIGHT_DOME)
    suit.visor(s.mirror(arr(H), [suit.group.children[1]]))

    /* one flash, where the bar's foot closes the line, and the light that runs out along that line */
    halo(s, { at: [G[0], G[1] - 3, 4], r: 9.5, color: '#ffd890', light: 2.0, rays: 10, seed: 4, order: 3 })
    const rows: Streak[] = []; for (const side of [-1, 1]) for (const h of [-3.6, 3.6]) rows.push({ a: [G[0] + side * 36, G[1] + h, 1.6], b: [G[0] + side * 3, G[1] + h, 1.8], w: 0.55, color: '#ffe8b0', light: 4.5 }); streaks(s, rows, 4)
    for (const [i, side] of [-1, 1].entries()) {
      sparks(s, { at: [G[0] + side * 3, G[1], 3], way: [side, 0.30, 0.7], n: 90, far: [8, 44], open: 0.6, from: 5, size: 0.16, long: 4.0, light: 7, seed: 30 * i })
      shards(s, [G[0] + side * 4, G[1], 3], [side, 0.35, 0.7], 9, [14, 44], 0.7, ['#ffb020', '#ffc83a', '#ff8a10', '#59e6ff'], 1.5, 0.8, i + 1, p => p.clone().project(s.camera).x < 0.16)
    }
    /* the bar's own trail, faint over the title */
    const fall: Streak[] = []; for (let i = 0; i < 20; i++) { const a = x(GAP) + (chance(i, 1) - 0.5) * 6.6, b = 28 + drop + chance(i, 2) * 2; fall.push({ a: [a, b + 12 + 34 * chance(i, 3), -3], b: [a, b, -3], w: 0.12 + 0.3 * chance(i, 5) ** 2, color: i % 4 ? COLOR.I : '#ffffff', light: 1.2 + 1.4 * chance(i, 6) }) } streaks(s, fall, 4)
    if (n('air', 1) < 1) s.air.visible = false
    s.before.push(suit.group)
    s.grade = { exposure: n('exposure', 1.05), bloom: n('bloom', 0.30), threshold: 1.0, vignette: 0.35 }
  },
}
export default scene
