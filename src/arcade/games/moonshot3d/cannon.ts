import { BoxGeometry, type BufferGeometry, Group, Matrix4, Mesh } from 'three'
import { type CreatePart, pin, subject } from './contract'
import { BRAND } from '../../gfx/brand'
import { createNeon, type NeonLine } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
import { bar, BLACK, block, circle, dress, type Dress, plate, type Point, spin, weld, workshop } from './helpers'

/* ============================================================
   THE LAUNCH GUN: a coil gun on a four-wheeled lunar carriage. It turns
   about the game's own pivot, 9 above the ground, and its mouth is exactly
   where the astronaut leaves it, 15 along the barrel. Three meshes: the
   carriage, the cradle that turns, and the barrel that slides back in the
   cradle when it fires. The mouth is wide enough for the helmet.
   ============================================================ */
const PAINT: Dress = { c: '#17191d', r: 0.52, chip: 0.72, bump: 0.45, dust: 0.6 }, STEEL: Dress = { c: '#6d7177', r: 0.44, m: 0.85, bump: 0.45, dust: 0.55 }, GUN: Dress = { c: '#34363b', r: 0.46, m: 0.75, chip: 0.1, bump: 0.5, dust: 0.55 }
const COPPER: Dress = { c: '#9c5a32', r: 0.4, m: 0.9, bump: 0.2, dust: 0.25 }, CHROME: Dress = { c: '#c9ced4', r: 0.18, m: 1, bump: 0.05, dust: 0.1 }, HOSE: Dress = { c: '#121315', r: 0.7, bump: 0.3, dust: 0.6 }, LAMP: Dress = { c: BRAND.phosphor, r: 0.4, g: 1.7, dust: 0 }

const round = (g: BufferGeometry, a: number) => g.rotateY(a)
/** A block with bevels where they can be seen, a plain box on Medium and Low: there the bevel would be under a pixel wide. */
const beam = (hi: boolean, x: number, y: number, z: number, b: number) => hi ? block(x, y, z, b) : new BoxGeometry(x, y, z)
/** Bolts in a ring round Y at height y. */
const bolts = (n: number, r: number, y: number, size: number, d: Dress, outward: boolean, from = -1.7, to = 1.7) => Array.from({ length: n }, (_, i) => {
  const b = spin([[size, 0], [size, size * 0.8], [0, size * 0.8]], 6, 0), a = from + ((i + 0.5) / n) * (to - from)
  return dress((outward ? b.rotateX(Math.PI / 2).translate(0, y, r) : b.translate(0, y, r)).rotateY(a), d)
})

/** Along Y: the breech at -7.4, the mouth at 15. The side towards us is +Z. */
function barrelModel(hi: boolean, lo: boolean): BufferGeometry {
  const n = hi ? 32 : lo ? 9 : 14, fine = hi ? 0.14 : 0, soot = (_x: number, y: number) => 1 - 0.6 * Math.max(0, Math.min(1, (y - 12.4) / 2.6)), list: BufferGeometry[] = [
    dress(spin([[0, -7.4], [2.2, -7.4], [2.2, -6.8], [4.1, -6.8], [4.7, -6.2], [4.7, -4.9], [5.3, -4.9], [5.3, -4.1], [4.6, -4.1]], n, fine), GUN),                    // breech
    dress(spin([[4.75, -4.1], [4.75, 5.05]], n), PAINT), dress(spin([[4.75, 4.2], [5.05, 4.2], [5.05, 5.05], [4.6, 5.05]], n, fine), PAINT),                        // the painted jacket
    dress(spin([[4.6, 5], [4.6, 11.6]], n), GUN),
    // the mouth: a heavy ring, sooted, with hazard stripes and a lip that the shots have polished
    dress(spin([[4.7, 10.9], [6.2, 11.4], [7.05, 12.1], [7.05, 12.55]], n, fine), STEEL, soot),
    dress(spin([[7.05, 12.55], [6.9, 12.55], [6.9, 13.75], [7.05, 13.75]], n, 0), { c: '#ffffff', r: 0.55, chip: 0.45, bump: 0.3, dust: 0.45 }, soot, { kind: 'stripes', at: (x, y, z) => [(Math.atan2(x, z) / (Math.PI * 2)) * 14 + y * 0.32, 0] }),
    dress(spin([[7.05, 13.75], [7.3, 13.95], [7.3, 14.9], [7, 15.15], [6.5, 15.15], [6.35, 14.95], [6.3, 13.4], [5, 11.4]], n, hi ? 0.14 : 0.1), { ...STEEL, c: '#5b5a58' }, soot),
    dress(spin([[5.05, 11.5], [4.6, 10.6], [0, 10.4]], hi ? 28 : 12, 0.02), BLACK),
  ]
  // three coils of copper between steel cheeks
  for (const y of [5.3, 7.2, 9.1]) list.push(
    dress(spin([[5.55, y + 0.25], [5.75, y + 0.45], [5.75, y + 1.35], [5.55, y + 1.55]], n, 0), COPPER, undefined, { kind: 'ribs', relief: 3.4 }),
    dress(spin([[4.6, y - 0.12], [6.25, y - 0.12], [6.25, y + 0.25], [4.6, y + 0.25]], n, 0), STEEL), dress(spin([[4.6, y + 1.55], [6.25, y + 1.55], [6.25, y + 1.8], [4.6, y + 1.8]], n, 0), STEEL),
  )
  // girders that tie jacket, coils and mouth together
  for (const a of [0.62, -0.62, ...(hi ? [2.2, -2.2] : [])]) {
    list.push(round(dress(beam(hi, 0.75, 15, 0.8, 0.12).translate(0, 4.1, 6.35), PAINT), a))
    for (const y of [-2.9, 4.6, 11]) list.push(round(dress(beam(hi, 1.35, 0.9, 1.5, 0.12).translate(0, y, 5.75), GUN), a))
  }
  list.push(...bolts(hi ? 11 : lo ? 0 : 5, 4.85, -5.55, 0.26, STEEL, true), ...(hi ? bolts(9, 5.05, 4.62, 0.17, STEEL, true) : []))
  // power and coolant, looped from the breech to the first coil
  const loop = (a: number, out: number): Point[] => [[-5.6, 4.2], [-6.9, 5.6], [-5.4, 6.5 + out], [-1, 6.0 + out], [3, 5.9 + out], [5, 6.1], [5.9, 5.6]].map(([y, q]) => [Math.sin(a) * q, y, Math.cos(a) * q] as Point)
  list.push(dress(bar(loop(-1.15, 0.1), 0.34, hi ? 20 : 8, hi ? 6 : 4), HOSE), dress(bar(loop(-1.38, 0.35), 0.26, hi ? 20 : 8, hi ? 6 : 4), { ...HOSE, c: '#3d1210' }))
  if (hi) list.push(dress(bar(loop(1.2, 0), 0.3, 20, 6), HOSE))
  return weld(list, 0.8, 0.85)
}
/** What the barrel slides in: a clamp with its trunnions, two recoil cylinders with bright rods, and the toothed arc that aims it. Turns, but does not kick. */
function cradleModel(hi: boolean, lo: boolean): BufferGeometry {
  const n = hi ? 32 : lo ? 9 : 14, fine = hi ? 0.12 : 0, list: BufferGeometry[] = [
    dress(spin([[4.8, -3.6], [5.6, -3.6], [5.6, -2.3], [4.8, -2.3]], n, fine), GUN), dress(spin([[4.8, 2.7], [5.6, 2.7], [5.6, 3.9], [4.8, 3.9]], n, fine), GUN),
    ...[-1, 1].flatMap(s => [
      dress(spin([[2.1, 5], [2.1, 6.3], [1.5, 6.6], [1.5, 8.1], [1.15, 8.35], [0, 8.35]], hi ? 22 : 11, s > 0 ? 0.12 : 0).rotateX((s * Math.PI) / 2), STEEL),
      dress(beam(hi, 1.5, 7.2, 1, 0.14).translate(0, 0.15, s * 5.5), GUN),
    ]),
  ]
  for (const a of [1.95, -1.95]) {                                         // recoil cylinders, low on either side
    list.push(round(dress(spin([[0, -4.6], [1.0, -4.6], [1.0, 2.9], [0.55, 2.9]], hi ? 14 : 8, fine).translate(0, 0, 6.3), PAINT), a), round(dress(spin([[0.42, 2.9], [0.42, 10.8], [0, 10.8]], hi ? 10 : 6, 0).translate(0, 0, 6.3), CHROME), a), round(dress(beam(hi, 1.2, 0.8, 1.6, 0.12).translate(0, 10.7, 5.9), STEEL), a))
  }
  const teeth = hi ? 22 : lo ? 6 : 8, arc: [number, number][] = [], inner: [number, number][] = []
  for (let i = 0; i < teeth; i++) for (const [q, r] of [[0, 5.5], [0.35, 5.95], [0.65, 5.95], [0.95, 5.5]]) { const a = Math.PI * 0.98 + ((i + q) / teeth) * Math.PI * 0.62; arc.push([Math.cos(a) * r, Math.sin(a) * r]) }
  for (let i = 8; i >= 0; i--) { const a = Math.PI * 0.98 + (i / 8) * Math.PI * 0.62; inner.push([Math.cos(a) * 4.5, Math.sin(a) * 4.5]) }
  list.push(dress(plate([...arc, ...inner], 0.55, 0.06, [], false).rotateZ(-0.35).translate(0, 0, 6.35), STEEL))
  return weld(list, 0.8, 0.7)
}

/** From "up is out" to the wheel's own axes. */
const TIP = new Matrix4().makeRotationX(Math.PI / 2)
/** A rover's wheel: woven wire tyre with metal treads, on a dished hub. */
function wheel(x: number, z: number, hi: boolean, lo: boolean): BufferGeometry[] {
  const R = 3.1, s = Math.sign(z), n = z < 0 ? (hi ? 12 : lo ? 5 : 7) : hi ? 28 : lo ? 9 : 13, b = hi && z > 0, turn = (g: BufferGeometry) => g.rotateX((s * Math.PI) / 2).translate(x, R, z), list = [
    turn(dress(spin([[2.2, -0.95], [2.75, -1.05], [3.0, -0.6], [3.0, 0.6], [2.75, 1.05], [2.2, 0.95]], n, b ? 0.2 : 0), { c: '#54575c', r: 0.62, m: 0.7, bump: 1.6, dust: 1 })),
    turn(dress(spin([[2.45, 0.5], [2.2, 0.72], [1.3, 0.35], [0.95, 0.35], [0.95, 0.85], [0.7, 1.05], [0, 1.05]], n, b ? 0.08 : 0), { ...STEEL, c: '#8a8d92', dust: 0.8 })),
  ]
  if (z < 0 || lo) return list
  const many = hi ? 14 : 9
  for (let i = 0; i < many; i++) for (const k of hi ? [-1, 1] : [1]) list.push(turn(dress(new BoxGeometry(hi ? 1.15 : 2.1, 0.16, 0.34).rotateY(hi ? k * 0.5 : 0).translate(hi ? k * 0.45 : 0, 3.04, 0).applyMatrix4(TIP).rotateY((i / many) * Math.PI * 2), { ...STEEL, c: '#7d7f83', dust: 0.9 })))
  for (let i = 0; i < (hi ? 6 : 4); i++) { const a = (i / (hi ? 6 : 4)) * Math.PI * 2 + 0.3; list.push(turn(dress(plate(circle(0.42, hi ? 10 : 6, Math.cos(a) * 1.75, Math.sin(a) * 1.75), 0.1, 0.02, [], false).rotateX(-Math.PI / 2).translate(0, 0.62, 0), { c: '#050505', r: 1, dust: 0 }))) }
  return list
}

/** Feet on the ground at 0, the pivot 9 above it. */
function carriageModel(hi: boolean, lo: boolean): BufferGeometry {
  const list: BufferGeometry[] = [], fine = hi ? 0.1 : 0
  for (const z of [7.35, -7.35]) {                                         // the two cheeks that carry the gun
    const top: [number, number][] = Array.from({ length: hi ? 9 : 6 }, (_, i, m = hi ? 8 : 5) => { const a = (i / m) * Math.PI; return [Math.cos(a) * 2.35, 9 + Math.sin(a) * 2.35] })
    const near = z > 0, holes = [[[-2.9, 3.5], [-0.75, 3.5], [-0.75, 6.1], [-1.35, 6.1]], [[0.75, 3.5], [2.9, 3.5], [1.35, 6.1], [0.75, 6.1]]] as [number, number][][]
    list.push(dress(plate([[5.4, 2], [5.4, 3], ...top, [-5.4, 3], [-5.4, 2]], 0.85, 0.12, near ? holes : [], near && hi), PAINT))
    list.push(dress(spin([[2, 0], [2, 0.35], [1.6, 0.5], [1.6, 0.42], [0, 0.42]], hi ? 20 : 12, near ? 0.06 : 0).rotateX((Math.sign(z) * Math.PI) / 2).translate(0, 9, z + Math.sign(z) * 0.4), GUN))
  }
  // the bed: a deep frame with a hatch in its side, a power box behind, tool rails
  list.push(dress(block(14.2, 1.5, 11.8, 0.18).translate(-0.4, 2.35, 0), GUN), dress(beam(hi, 12.6, 0.5, 13, 0.12).translate(-0.4, 3.2, 0), PAINT))
  const box = block(4.4, 3.4, 8, 0.2).translate(-7.6, 4.8, 0)
  list.push(dress(box, PAINT), dress(block(0.5, 0.3, 0.12, 0.03, true).translate(-6.1, 6.6, 4.1), LAMP))      // the power box, with its lamp
  for (const x of [-5.9, 5.4]) for (const z of [8.6, -8.6]) list.push(...wheel(x, z, hi, lo))
  for (const x of [-5.9, 5.4]) list.push(dress(spin([[0.5, -8], [0.5, 8]], 8).rotateX(Math.PI / 2).translate(x, 3.1, 0), GUN))
  // stabilisers front and back: an arm, a jack with a bright rod, a wide foot pressed into the dust
  for (const [s, reach] of [[-1, 11.6], [1, 9.8]]) for (const z of hi && s < 0 ? [4.6, -4.6] : [4.6]) {
    list.push(dress(bar([[s * 6, 2.6, z], [s * 8, 3.4, z], [s * reach, 3.1, z]] as Point[], 0.5, hi ? 8 : 4, hi ? 7 : 5), PAINT), dress(spin([[0.85, 2.0], [0.85, 4.4], [0.5, 4.6], [0, 4.6]], hi ? 12 : 8, 0).translate(s * reach, 0, z), GUN))
    list.push(dress(spin([[0.45, 0.5], [0.45, 2.1]], hi ? 10 : 6).translate(s * reach, 0, z), CHROME), dress(spin([[1.9, 0], [1.75, 0.32], [0.8, 0.62], [0.8, 0.9], [0, 0.9]], hi ? 18 : 10, fine).translate(s * reach, 0, z), STEEL))
  }
  const cable = (z: number, y: number): Point[] => [[-9.7, y, z], [-11.2, y - 0.4, z + 0.6], [-12.2, 0.7, z + 1.2], [-14.5, 0.32, z + 0.4], [-18, 0.32, z + 2], [-24, 0.32, z - 1]]
  list.push(dress(bar(cable(1, 4.6), 0.32, hi ? 20 : 8, hi ? 6 : 3), HOSE), dress(bar(cable(-1.4, 3.9), 0.32, hi ? 20 : 8, hi ? 6 : 3), HOSE))
  return weld(list, 0.8, 0.85, 0)
}

/** The neon on it, square to the eye: a phosphor tube along either side of the barrel, two rings of fire at the mouth (seen edge on), and one phosphor tube along the
    carriage. Below the ground nothing of it shows, as with everything else. */
const TUBES = { wide: 0.42, halo: 2.2, glow: 1.3 } as const
const barrelTubes = () => createNeon([
  ...[-4.4, 4.4].map((x): NeonLine => ({ ...TUBES, a: [x, -3, 7.6], b: [x, 11, 7.6], color: TUBE.green })),
  ...[[12.0, 6.2], [13.9, 6.6]].map(([y, r]): NeonLine => ({ wide: 0.5, halo: 2.4, glow: 1.4, a: [-r, y, 7.8], b: [r, y, 7.8], color: TUBE.fire, core: TUBE.fireCore })),
])
const carriageTube = () => createNeon([{ ...TUBES, a: [-7.2, 3.4, 8.7], b: [6.6, 3.4, 8.7], color: TUBE.green }])

export const createCannon: CreatePart = ({ scene, mats, rules, tier, brand }) => {
  const hi = tier.triangles > 30_000, lo = !tier.shadows, shop = workshop(mats, brand), paint = shop.night, tube = barrelModel(hi, lo), clamp = cradleModel(hi, lo), cart = carriageModel(hi, lo)
  const all = new Group(), aim = new Group(), barrel = new Mesh(tube, paint), cradle = new Mesh(clamp, paint), carriage = new Mesh(cart, paint)
  aim.add(barrel, cradle); all.add(aim, carriage); subject(all)
  const tubes = barrelTubes(), rail = carriageTube(); barrel.add(tubes.mesh); carriage.add(rail.mesh); scene.add(all)      // after subject(): light throws no shadow
  return {
    update(f, w) {
      all.visible = f.camX < 42 && f.camY > -52      // out of the picture, sideways or below it: it costs nothing
      /* The coils charge as the power is set: a phosphor glow between their windings that rises with the meter, is held at the shot and dies away after it.
         It follows the game's own number and has no movement of its own. */
      shop.charge.value = !all.visible ? 0 : f.s.phase === 'power' ? f.s.power : f.s.phase === 'fly' ? f.s.power * Math.max(0, 1 - f.s.phaseT / 0.6) : 0
      if (!all.visible) return
      tubes.power(0, 0.6 + 0.8 * shop.charge.value)                       // the barrel's tubes brighten with the charge, and fall back with it
      const { s } = f, a = (s.angle * Math.PI) / 180, since = s.phase === 'fly' && !s.calm ? s.phaseT : 9
      // driven back at once, held by the cylinders, then run out again slowly; the carriage rocks on its wheels
      const back = since < 0.9 ? 3.6 * Math.min(1, since / 0.03) * Math.exp(-Math.max(0, since - 0.05) * 5) : 0, rock = since < 0.9 ? Math.min(1, since / 0.04) * Math.exp(-since * 7) * Math.cos(since * 19) : 0
      pin(all, rules.PIVOT_X, rules.PIVOT_Y, -10, f)
      aim.rotation.z = a - Math.PI / 2 + 0.012 * rock; barrel.position.y = -back
      carriage.position.set(-0.7 * rock, -9, 0); aim.position.x = -0.7 * rock
      w.contact(rules.PIVOT_X - 5, 2.5, -6, 6); w.contact(rules.PIVOT_X + 5, 2.5, -6, 6)
    },
    showAll() { all.visible = true },
    dispose() { tube.dispose(); clamp.dispose(); cart.dispose(); tubes.dispose(); rail.dispose(); shop.dispose() },
  }
}
