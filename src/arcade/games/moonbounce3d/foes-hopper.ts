import type { BufferGeometry } from 'three'
import { ball, curved, Model, tube, turned, warp } from './foes-bake'

/* ============================================================
   THE HOPPER: a living thing, something between a toad and a tick.
   Dark olive hide, wet where the sun catches it, nearly black on the
   back and pale grey underneath, a wide closed mouth, two small eyes
   that glow from deep sockets under heavy brows (they turn green when
   its back is safe to land on), two thin feelers, two strong folded
   hind legs and two short forelegs, and a throat that glows red
   underneath. Its head and back are broad and flat: that is what is
   landed on. The game tests a box 11 by 11; the feelers stand 1.5
   above. Its colour is in its lights: the hide is nearly grey.
   ============================================================ */
const KNEE = [-3.5, 1.0, 3.65] as const                                    // (kept inside the box the game tests: the legs may not look like a touch that is none)
/** tag.y: 0 to 1 at a knee (they spread when it squats), 2 to 3 up a feeler (they sway). */
export const HOPPER_MOVE = /* glsl */`
if (tag.y > 1.5) { float k = tag.y - 2.0; transformed.x += k * k * (0.45 * sin(inst.w * 3.1 + position.z) - 0.5 * act.y); transformed.z += k * k * 0.3 * cos(inst.w * 2.3 + position.z); }
else if (tag.y > 0.0) { transformed.z += sign(position.z) * tag.y * act.x * 0.45; transformed.x -= tag.y * act.x * 0.5; transformed.y += tag.y * act.x * 0.5; }`
export function hopperShape(level: number): BufferGeometry {
  const n = [8, 11, 24][level], few = [4, 6, 10][level], hi = level > 1, m = new Model(), OLIVE = '#5f6a42', DARK = '#343b26'
  const skin = { color: OLIVE, rough: 0.34, size: 3.4, normal: 0.85, grime: 0.55, wrap: 'y' } as const
  const knee = (x: number, y: number, z: number) => Math.max(0, 1 - Math.hypot(x - KNEE[0], y - KNEE[1], Math.abs(z) - KNEE[2]) / 3.4)
  /** Nearly black along the back, olive on the flanks, pale and grey underneath, as animals are; a darker stripe down each flank. */
  const hide = (x: number, y: number, z: number) => {
    const t = Math.max(0, Math.min(1, (y + 1.5) / 6.5)), d = 1.5 - 0.8 * t * t * (3 - 2 * t), stripe = 1 - 0.22 * Math.max(0, Math.sin(x * 1.9 + Math.abs(z) * 0.8)) * t, pale = (1 - t) * (1 - t)
    return [d * stripe * (1 + 0.25 * pale), d * stripe, d * stripe * (1 - 0.05 * pale)] as const
  }
  // the throat, glowing; then the body: a squat sack, flat on top, a little lumpy
  m.add(turned([[0, -1.75], [1.7, -1.7]], n).scale(1, 1, 0.9), 'lamp', { color: '#ff3a14', glow: 1.8 }, 3)
  const body: [number, number][] = [[1.7, -1.7], [3.1, -1.4], [4.5, -0.3], [5.15, 0.85], [5.3, 1.6], [5.22, 3.2], [4.7, 4.6], [3.5, 5.32], [1.6, 5.5], [0, 5.5]]
  const outline = level ? curved(body, [0, 9, 16][level]).map(([r, y]) => [Math.min(r, 5.32), Math.min(y, 5.5)] as const) : [[1.7, -1.7], [4.3, -0.5], [5.25, 1.0], [5.2, 3.4], [4.3, 4.95], [2.6, 5.5], [0, 5.5]] as const
  m.add(warp(turned(outline, n), p => {
    const a = Math.atan2(p.z, p.x), side = p.y < 4.8 ? 1 : 0, k = 1 + (0.03 * Math.sin(a * 5 + p.y * 1.3) + 0.018 * Math.sin(a * 11 - p.y * 2.4)) * side
    p.x *= k; p.z *= k * 0.9
    if (p.x > 0 && p.y > 0.4 && p.y < 4.6) p.x += 0.15 * Math.sin((p.y - 0.4) / 4.2 * Math.PI) * Math.max(0, Math.cos(a))        // a blunt snout
  }), 'hide', skin, 0, 0, hide)
  // warts along the back, on the two finer levels
  if (level) for (let i = 0; i < (hi ? 6 : 2); i++) { const a = 2.2 + i * 0.47 * (i % 2 ? 1 : -1), r = 2.6 + (i % 3) * 0.7; m.add(ball(0.42 + 0.1 * (i % 3), Math.cos(a) * r, 5.28, Math.sin(a) * r * 0.9, hi ? 6 : 4, 3, 1, 0.5, 1), 'hide', { ...skin, color: DARK, rough: 0.26 }) }
  // the mouth: a dark line round the front, under a lip
  m.add(turned(hi ? [[5.1, 0.62], [5.3, 0.78], [5.4, 0.98]] : [[5.14, 0.6], [5.4, 1.0]], hi ? 14 : 6, -1.0, 2.0).scale(1.02, 1, 0.91), 'hide', { color: '#0d120a', rough: 0.5, size: 3 })
  for (const s of [-1, 1]) {
    // eyes: small, lit from within, deep under a heavy brow
    m.add(ball(0.95, 4.2, 3.25, s * 2.5, hi ? 8 : 5, hi ? 5 : 3), 'hide', { color: '#0a0d08', rough: 0.22, size: 3 })
    m.add(ball(0.5, 4.86, 3.3, s * 2.66, hi ? 8 : 5, hi ? 5 : 3, 0.7, 1, 1), 'lamp', { color: '#ffd9a0', glow: 1.5 }, 4)
    m.add(ball(1.25, 3.9, 3.92, s * 2.5, few + 1, hi ? 5 : 3, 1.15, 0.5, 1.05), 'hide', { ...skin, color: DARK })
    // feelers: thin, swept back
    if (level) m.add(tube([[1.2, 5.3, s * 1.3], [0.4, 6.4, s * 1.7], [-0.9, 6.95, s * 2.2]], 0.2, 0.06, hi ? 5 : 3, hi ? 5 : 3), 'hide', { ...skin, color: DARK }, 0, (_x, y) => 2 + Math.max(0, Math.min(1, (y - 5.3) / 1.7)))
    // hind legs: a thick thigh folded up and back, a shin down, a long flat foot
    m.add(tube([[0.4, -0.2, s * 3.0], [-1.8, 1.1, s * 3.6], [KNEE[0], KNEE[1], s * KNEE[2]]], 1.9, 1.25, [2, 2, 6][level], few), 'hide', { ...skin, wrap: 'x' }, 0, knee, hide)
    m.add(tube([[KNEE[0], KNEE[1], s * KNEE[2]], [-3.3, -2.0, s * 3.8], [-2.5, -4.3, s * 3.75]], 1.25, 0.7, [2, 2, 6][level], few), 'hide', skin, 0, knee, hide)
    m.add(ball(1.2, KNEE[0], KNEE[1], s * KNEE[2], few, hi ? 6 : 3), 'hide', skin, 0, 1, hide)                                   // the knee itself, round
    m.add(ball(1, -0.9, -4.95, s * 3.8, hi ? 11 : 6, hi ? 5 : 3, 2.4, 0.5, 1.1), 'hide', { ...skin, color: DARK, dust: 0.3 })
    // forelegs: short, the hands turned in
    m.add(tube([[2.6, -0.6, s * 2.9], [3.9, -2.4, s * 3.3], [3.5, -4.6, s * 3.0]], 0.9, 0.45, [2, 3, 6][level], [4, 4, 8][level]), 'hide', skin, 0, 0, hide)
    m.add(ball(1, 3.9, -5.05, s * 2.9, hi ? 10 : 5, hi ? 4 : 3, 1.25, 0.42, 0.9), 'hide', { ...skin, color: DARK, dust: 0.3 })
  }
  return m.done()
}
