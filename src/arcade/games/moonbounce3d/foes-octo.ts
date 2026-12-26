import type { BufferGeometry } from 'three'
import { ball, Model, tube, turned, warp } from './foes-bake'

/* ============================================================
   THE OCTOPUS: Moonshot's animal, floating: wet mottled crimson skin,
   dark above and pale below, amber eyes with a dark slit under heavy
   folds, eight tapering arms that curl up at their ends and never stop
   moving. The mantle is a broad sack, flat on top: that is what is
   landed on. A red light glows at its beak, underneath. The game
   tests a box 13 wide and 10 high; the arms' ends may pass it by 1.5
   at the sides.
   ============================================================ */
/** tag.y: 0 at an arm's root to 1 at its tip. */
export const OCTO_MOVE = /* glsl */`
if (tag.y > 0.0) { float a_ = tag.y, ph = inst.w * 2.4 + atan(position.z, position.x) * 3.0; transformed.xz *= 1.0 + 0.10 * a_ * sin(ph) - 0.06 * a_ * act.x; transformed.y += a_ * a_ * (0.5 * sin(ph + 1.3) + 0.45 * act.x); }`
export function octoShape(level: number): BufferGeometry {
  const n = [8, 11, 22][level], few = [4, 5, 9][level], hi = level > 1, m = new Model(), RED = '#c8394c', skin = { color: RED, rough: 0.30, size: 2.6, normal: 0.75, wrap: 'y' } as const
  const hide = (_x: number, y: number) => { const t = Math.max(0, Math.min(1, (y + 1) / 6)), d = 1.35 - 0.6 * t * t * (3 - 2 * t); return [d, d * (1 + 0.9 * (1 - t) * (1 - t)), d * (1 + 0.7 * (1 - t) * (1 - t))] as const }
  m.add(turned([[0, -0.72], [1.6, -0.7]], n), 'lamp', { color: '#ff2a12', glow: 2.0 }, 3)
  // the mantle: narrow where the arms meet it, swelling above, lumpy all over
  m.add(warp(turned(hi ? [[1.6, -0.7], [3.3, -0.7], [4.7, -0.1], [5.7, 1.0], [6.25, 2.4], [6.1, 3.5], [5.3, 4.4], [3.8, 4.92], [1.8, 5.0], [0, 5.0]] : [[1.6, -0.7], [4.4, -0.3], [5.9, 1.3], [6.2, 3.1], [5.0, 4.6], [2.8, 5.0], [0, 5.0]], n), p => { const a = Math.atan2(p.z, p.x), k = 1 + (0.04 * Math.sin(a * 4 + p.y * 1.1) + 0.02 * Math.sin(a * 9 - p.y * 2)) * (p.y < 4.6 ? 1 : 0); p.x *= k; p.z *= k * 0.92 }), 'hide', skin, 0, 0, hide)
  for (const s of [-1, 1]) {
    // an eye on its mound: amber, a dark slit across it, a heavy fold above
    if (hi) m.add(ball(1.5, 4.25, 1.75, s * 2.75, few + 2, few), 'hide', { ...skin, color: '#7c2532' })
    m.add(ball(1.02, 5.05, 1.75, s * 3.25, hi ? 12 : 8, hi ? 7 : 4), 'lamp', { color: '#ffa424', glow: 0.95, rough: 0.15 }, 2)
    m.add(ball(1, 5.63, 1.72, s * 3.62, hi ? 8 : 6, 2, 0.5, 0.2, 0.78), 'visorTint', { color: '#050304', rough: 0.15, metal: 0, dust: 0 })
    m.add(ball(1.2, 4.95, 2.12, s * 3.2, few + 1, hi ? 4 : 2, 1, 0.5, 1), 'hide', { ...skin, color: '#5e1a26' })
  }
  // arms: out, down, and curling up at the end
  const steps = [3, 4, 9][level], sides = [3, 4, 7][level]
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4, c = Math.cos(a), s = Math.sin(a) * 0.92, long = i % 2 ? 1 : 0.9, low = i % 2 ? -3.7 : -3.2
    m.add(tube([[c * 3.0, 0.0, s * 3.0], [c * 4.5, -1.8, s * 4.5], [c * 5.5 * long, low, s * 5.5 * long], [c * 6.9 * long, low + 0.2, s * 6.9 * long], [c * 7.6 * long, low + 1.3, s * 7.6 * long], [c * 6.9 * long, low + 2.1, s * 6.9 * long]], 1.5, 0.2, steps, sides), 'hide', { ...skin, color: i % 2 ? RED : '#b53246' }, 0,
      (x, y, z) => Math.max(0.02, Math.min(1, (Math.hypot(x, z) - 3.0) / 4.5 + (y > low + 0.9 && Math.hypot(x, z) > 6 ? 0.25 : 0))), hide)
  }
  return m.done()
}
