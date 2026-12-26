import type { BufferGeometry } from 'three'
import { ball, Model, tube, turned, warp } from './foes-bake'

/* ============================================================
   THE HOPPER: a living thing, something between a frog and a tick.
   Moist green skin, dark above and pale below, a wide mouth, two
   large dark wet eyes under heavy lids, two stalks with pink lights
   at their tips, two strong folded hind legs and two short forelegs,
   and a throat that glows red underneath. Its head and back are broad
   and flat: that is what is landed on. The game tests a box 11 by 11;
   the stalks stand 2 above.
   ============================================================ */
const KNEE = [-3.5, 1.0, 3.65] as const                                    // (kept inside the box the game tests: the legs may not look like a touch that is none)
/** tag.y: 0 to 1 at a knee (they spread when it squats), 2 to 3 up a stalk (they sway). */
export const HOPPER_MOVE = /* glsl */`
if (tag.y > 1.5) { float k = tag.y - 2.0; transformed.x += k * k * (0.45 * sin(inst.w * 3.1 + position.z) - 0.5 * act.y); transformed.z += k * k * 0.3 * cos(inst.w * 2.3 + position.z); }
else if (tag.y > 0.0) { transformed.z += sign(position.z) * tag.y * act.x * 0.45; transformed.x -= tag.y * act.x * 0.5; transformed.y += tag.y * act.x * 0.5; }`
export function hopperShape(level: number): BufferGeometry {
  const n = [8, 11, 22][level], few = [4, 5, 9][level], hi = level > 1, m = new Model(), GREEN = '#7cc24a', skin = { color: GREEN, rough: 0.36, size: 2.4, normal: 0.7, wrap: 'y' } as const
  const knee = (x: number, y: number, z: number) => Math.max(0, 1 - Math.hypot(x - KNEE[0], y - KNEE[1], Math.abs(z) - KNEE[2]) / 3.4)
  /** Dark on the back, pale and yellowish underneath, as animals are. */
  const hide = (_x: number, y: number) => { const t = Math.max(0, Math.min(1, (y + 1.5) / 6.5)), d = 1.4 - 0.65 * t * t * (3 - 2 * t); return [d * (1 + 0.5 * (1 - t)), d, d * (1 - 0.15 * (1 - t))] as const }
  // the throat, glowing; then the body: a squat sack, flat on top, a little lumpy
  m.add(turned([[0, -1.75], [1.7, -1.7]], n).scale(1, 1, 0.9), 'lamp', { color: '#ff3a14', glow: 1.8 }, 3)
  m.add(warp(turned(hi ? [[1.7, -1.7], [3.1, -1.4], [4.5, -0.3], [5.15, 0.85], [5.3, 1.1], [5.25, 3.2], [4.7, 4.6], [3.5, 5.32], [1.6, 5.5], [0, 5.5]] : [[1.7, -1.7], [4.3, -0.5], [5.25, 1.0], [5.2, 3.4], [4.3, 4.95], [2.6, 5.5], [0, 5.5]], n), p => { const a = Math.atan2(p.z, p.x), k = 1 + 0.035 * Math.sin(a * 5 + p.y * 1.3) * (p.y < 4.8 ? 1 : 0); p.x *= k; p.z *= k * 0.9 }), 'hide', skin, 0, 0, hide)
  // the mouth: a dark line round the front, under a lip
  m.add(turned(hi ? [[5.08, 0.68], [5.26, 0.82], [5.33, 1.0]] : [[5.12, 0.62], [5.36, 1.02]], hi ? 12 : 5, -1.15, 2.3).scale(1.01, 1, 0.91), 'hide', { color: '#16240f', rough: 0.5, size: 3 })
  for (const s of [-1, 1]) {
    // eyes: large, dark, wet, a heavy lid above, a point of light
    m.add(ball(1.5, 3.5, 3.3, s * 2.45, hi ? 14 : 8, hi ? 8 : 5), 'visorTint', { color: '#06080a', rough: 0.12, metal: 0.2, dust: 0 })
    m.add(ball(0.3, 4.48, 4.05, s * 2.2, 4, 2), 'lamp', { color: '#eafff0', glow: 1.2 }, 2)
    if (level) m.add(ball(1.68, 3.25, 3.62, s * 2.45, few + 1, hi ? 4 : 2, 1, 0.62, 1), 'hide', { ...skin, color: '#3f7a2a' })
    // stalks, with a light at the tip
    m.add(tube([[0.3, 5.2, s * 1.2], [0.7, 6.3, s * 1.6], [1.6, 7.05, s * 2.2]], 0.36, 0.2, hi ? 4 : 2, hi ? 5 : 3), 'hide', { ...skin, color: '#3f7a2a' }, 0, (_x, y) => 2 + Math.max(0, Math.min(1, (y - 5.3) / 1.9)))
    m.add(ball(0.5, 1.65, 7.0, s * 2.25, hi ? 8 : 5, hi ? 4 : 3), 'lamp', { color: '#ff7ab8', glow: 2.2 }, 4, 3)
    // hind legs: a thick thigh folded up and back, a shin down, a long flat foot
    m.add(tube([[0.4, -0.2, s * 3.0], [-1.8, 1.1, s * 3.6], [KNEE[0], KNEE[1], s * KNEE[2]]], 1.9, 1.25, hi ? 5 : 2, few), 'hide', { ...skin, wrap: 'x' }, 0, knee, hide)
    m.add(tube([[KNEE[0], KNEE[1], s * KNEE[2]], [-3.3, -2.0, s * 3.8], [-2.5, -4.3, s * 3.75]], 1.25, 0.75, hi ? 4 : 2, few), 'hide', skin, 0, knee, hide)
    m.add(ball(1, -0.9, -4.95, s * 3.8, few + 2, hi ? 4 : 3, 2.4, 0.55, 1.1), 'hide', { ...skin, color: '#4a8a30', dust: 0.2 })
    // forelegs: short, the hands turned in
    m.add(tube([[2.6, -0.6, s * 2.9], [3.9, -2.4, s * 3.3], [3.5, -4.6, s * 3.0]], 0.95, 0.5, hi ? 4 : 2, hi ? 7 : 4), 'hide', skin, 0, 0, hide)
    m.add(ball(1, 3.9, -5.05, s * 2.9, hi ? 8 : 5, 3, 1.25, 0.45, 0.9), 'hide', { ...skin, color: '#4a8a30', dust: 0.2 })
  }
  return m.done()
}
