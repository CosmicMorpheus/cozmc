import { type BufferGeometry, CylinderGeometry } from 'three'
import { ball, Model, tube, turned } from './foes-bake'

/* ============================================================
   THE PROBE: a hostile sensor drone. An anodised violet shell built
   of plates, machined steel rings and a band of hazard stripes round
   its waist, a red lens with a white-hot core in a barrel that looks
   the way it flies, a short gold mast and four dark claws below. The
   game tests a box 12 wide and 8 high; the mast stands 1 above.
   ============================================================ */
export function probeShape(level: number): BufferGeometry {
  const n = [9, 12, 22][level], few = [4, 5, 9][level], hi = level > 1, m = new Model(), VIOLET = '#4f329a', shell = { color: VIOLET, metal: 0.85, rough: 0.30, wear: 0.22, dust: 0, size: 5, wrap: 'y' } as const
  // underneath: hot, in a dark cap
  m.add(turned([[0, -2.45], [1.8, -2.5]], n), 'lamp', { color: '#ff3212', glow: 2.0 }, 3)
  m.add(turned([[1.8, -2.5], [2.9, -2.5], [3.7, -2.1]], n), 'gunmetal', { color: '#2e2b30', dust: 0, wear: 0.3 })
  // lower shell
  m.add(turned(hi ? [[3.7, -2.1], [5.3, -1.0], [5.85, -0.15], [5.85, 0.0]] : [[3.7, -2.1], [5.4, -0.9], [5.86, 0.02]], n), 'panel', shell, 0, 0, (_x, y) => 0.62 + 0.38 * Math.min(1, (y + 2.1) / 2))
  // the waist: a steel ring, hazard stripes, a steel ring
  m.add(turned(hi ? [[5.85, 0.0], [6.0, 0.05], [6.0, 0.22], [5.86, 0.27]] : [[5.86, 0.02], [6.0, 0.14], [5.86, 0.27]], n), 'steel', { rough: 0.3, dust: 0 })
  for (let i = 0; i < 12; i++) m.add(turned(hi ? [[5.86, 0.27], [5.9, 0.3], [5.9, 1.0], [5.86, 1.03]] : [[5.88, 0.27], [5.88, 1.03]], hi ? 2 : 1, i * Math.PI / 6, Math.PI / 6), 'paint', { color: i % 2 ? '#d9a21a' : '#121114', rough: 0.55, wear: 0.5, dust: 0, size: 4 })
  m.add(turned(hi ? [[5.86, 1.03], [6.0, 1.08], [6.0, 1.25], [5.85, 1.3]] : [[5.86, 1.03], [6.0, 1.16], [5.85, 1.3]], n), 'steel', { rough: 0.3, dust: 0 })
  // upper shell, flat on top, with a raised hatch ring
  m.add(turned(hi ? [[5.85, 1.3], [5.6, 2.45], [4.95, 3.35], [4.1, 3.88], [2.0, 4.0], [0, 4.0]] : [[5.85, 1.3], [5.5, 2.7], [4.2, 3.85], [0, 4.0]], n), 'panel', shell)
  if (hi) m.add(turned([[3.2, 3.97], [3.3, 4.09], [3.7, 4.03]], n), 'steel', { dust: 0 })
  // the lens in its barrel, looking ahead: dark housing, red glass, a white-hot core
  m.add(turned(hi ? [[1.9, -1.7], [2.25, -1.6], [2.3, 0.15], [2.05, 0.3], [1.75, 0.3], [1.7, 0.0]] : [[2.25, -1.7], [2.3, 0.2], [1.75, 0.3], [1.7, 0.0]], few + 4).rotateZ(-Math.PI / 2).translate(5.68, 0.55, 0), 'gunmetal', { color: '#2b2930', wear: 0.5, dust: 0 })
  m.add(ball(1.72, 5.5, 0.55, 0, few + 3, hi ? 6 : 3, 0.34, 1, 1), 'lamp', { color: '#ff2010', glow: 1.5, rough: 0.12 }, 3)
  m.add(ball(0.62, 5.9, 0.6, 0, 4, 2, 0.4, 1, 1), 'lamp', { color: '#fff1e6', glow: 3 }, 2)
  // two small sensor blisters, and the mast
  if (hi) for (const s of [-1, 1]) m.add(ball(0.75, 3.6, 2.9, s * 2.9, few, 4, 1, 0.7, 1), 'gunmetal', { color: '#26242c', dust: 0 })
  m.add(new CylinderGeometry(0.2, 0.28, 0.7, 4, 1, true).translate(-1.4, 4.3, 0), 'gold', { dust: 0 }); m.add(ball(0.36, -1.4, 4.64, 0, 4, hi ? 4 : 2), 'gold', { dust: 0, glow: 0.6, light: '#ffb020' }, 4)
  // four claws, curling in
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; m.add(tube([[3.0, -2.2, 0], [4.3, -2.9, 0], [4.2, -3.6, 0], [3.3, -3.92, 0]], 0.5, 0.08, hi ? 5 : 3, hi ? 5 : 3).rotateY(a), 'gunmetal', { color: '#1d1c20', rough: 0.4, dust: 0, wear: 0.6 }) }
  return m.done()
}
