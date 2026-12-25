import { type BufferGeometry, Group, Mesh } from 'three'
import { type CreatePart, pin, subject } from './contract'
import { bar, block, GOLD, IRON, join, type Look, painted, type Point, settle, STEEL, tint, turned } from './helpers'

/* ============================================================
   THE CANNON: a stout green barrel that turns about the game's own
   pivot (its mouth is exactly where the astronaut leaves it), on an
   iron carriage with spoked wheels. Firing drives the barrel back in
   its sleeve and rocks the carriage; both settle in half a second.
   ============================================================ */
const GREEN: Look = { c: '#4fbf32', r: 0.3, m: 0.05, d: 0.6 }, DARK: Look = { c: '#17601b', r: 0.36, m: 0.1 }, PALE: Look = { c: '#c3f7ac', r: 0.3, g: 0.03 }

function barrelModel(hi: boolean): BufferGeometry {
  const n = hi ? 24 : 14, ring = (y: number, r: number, h: number, look: Look) => tint(turned([[r - 0.6, y], [r, y + 0.18], [r, y + h - 0.18], [r - 0.6, y + h]], n), look)
  return join([
    tint(turned([[0.01, -3.1], [1.7, -2.85], [2.9, -1.8], [3.3, 0], [3.1, 5], [2.85, 10.5], [3, 12.6]], n), GREEN),
    ring(-0.9, 3.65, 1.5, DARK), ring(3.8, 3.55, 1.6, DARK), ring(8.2, 3.4, 1.5, DARK), ...(hi ? [ring(11.4, 3.15, 0.6, GOLD)] : []),
    tint(turned([[2.9, 12], [3.5, 12.35], [3.75, 13], [3.75, 14.4], [3.45, 15], [2.55, 15], [2.4, 14.6]], n), PALE),
    tint(turned([[2.4, 14.7], [2.35, 11], [0, 10.9]].reverse().map(([r, y]) => [r, y] as const), n), { c: '#020402', r: 1, d: -1 }),   // the bore
    tint(turned([[0, -4.6], [0.9, -4.3], [0.9, -3.5], [0.5, -2.8]], hi ? 12 : 8), GOLD),
    tint(turned([[0.7, 0], [0.65, 0.9], [0, 1.05]], hi ? 8 : 6).rotateZ(Math.PI / 2).translate(-3, 1.6, 0), GOLD),   // touch-hole, on the upper side
  ])
}
function wheel(hi: boolean, z: number, near: boolean): BufferGeometry[] {
  const y = 3.7, n = hi ? 22 : 16, spokes = near ? 8 : 0
  const list = [
    tint(turned((near ? [[3.3, -0.6], [3.7, -0.3], [3.7, 0.35], [3.35, 0.6], [2.75, 0.55], [2.75, -0.55]] : [[3.7, 0], [3.5, 0.6], [2.75, 0.55]]) as [number, number][], n).rotateX(Math.PI / 2).translate(0, y, z), { c: '#8d94a3', r: 0.38, m: 0.7 }),
  ]
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * Math.PI * 2 + 0.2
    list.push(tint(turned([[0.5, 0.7], [0.32, 2.9]], hi ? 6 : 4).rotateZ(a).translate(0, y, z), { c: '#c9d0dc', r: 0.35, m: 0.6 }))
  }
  if (near) list.push(tint(turned([[1.35, -0.6], [1.3, 0.6], [0.7, 0.95], [0.5, 1.25], [0, 1.35]].slice(1) as [number, number][], hi ? 12 : 8).rotateX(Math.PI / 2).translate(0, y, z), GOLD))
  return list
}
/** Feet on the ground at 0, the pivot 9 above it. */
function carriageModel(hi: boolean): BufferGeometry {
  const cheek = (z: number) => [
    tint(block(9.5, 3, 1.3, 0.35).rotateZ(0.12).translate(0, 5, z), { ...IRON, c: '#7b8094' }),
    tint(block(3.8, 5, 1.2, 0.35).translate(0, 7.1, z), { ...IRON, c: '#7b8094' }),
    tint(bar([[-3, 5, z], [-6.6, 2.9, z * 0.8], [-9.6, 0.75, z * 0.5]] as Point[], u => 1.15 - 0.35 * u, hi ? 5 : 3, hi ? 7 : 5), { ...IRON, c: '#7b8094' }),
  ]
  return settle(join([
    ...cheek(3.9), ...cheek(-3.9), ...wheel(hi, 5.4, true), ...wheel(hi, -5.4, false),
    tint(turned([[1.5, 0.3], [1.3, 0.9], [0, 1.1]], hi ? 12 : 9).rotateX(Math.PI / 2).translate(0, 9, 4.4), STEEL),   // the pin it turns on
    tint(block(2.6, 1.1, 5, 0.3).translate(-9.9, 0.6, 0), IRON),
  ]), [[0, 9, 0, 3.4], [0, 4, 3.5, 2]], 0.4)
}

export const createCannon: CreatePart = ({ scene, mats, rules, tier }) => {
  const hi = tier.triangles > 20_000, paint = painted(mats, 'metal', 0.22), tube = barrelModel(hi), cart = carriageModel(hi)
  const all = new Group(), barrel = new Mesh(tube, paint), carriage = new Mesh(cart, paint)
  all.add(barrel, carriage); subject(all); scene.add(all)
  return {
    update(f, w) {
      all.visible = f.camX < 60
      if (!all.visible) return
      const { s } = f, a = (s.angle * Math.PI) / 180, since = s.phase === 'aim' || s.phase === 'power' || s.calm ? 9 : s.phaseT
      const kick = s.phase === 'fly' && since < 0.7 ? Math.min(1, since / 0.03) * Math.exp(-since * 9) * Math.cos(since * 14) : 0   // back at once, then a springy return
      pin(all, rules.PIVOT_X, rules.PIVOT_Y, -10, f)
      const back = kick * 4.2
      barrel.position.set(-Math.cos(a) * back, -Math.sin(a) * back, 0); barrel.rotation.z = a - Math.PI / 2
      barrel.scale.set(1 + 0.16 * kick, 1 - 0.1 * kick, 1 + 0.16 * kick)
      carriage.position.set(-1.6 * kick, -9, 0); carriage.rotation.z = 0.05 * Math.max(0, kick)
      w.contact(rules.PIVOT_X, 2.5, -8, 7)
    },
    showAll() { all.visible = true },
    dispose() { tube.dispose(); cart.dispose(); paint.dispose() },
  }
}
