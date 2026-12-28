import { type BufferGeometry, CylinderGeometry } from 'three'
import { ball, Model, turned } from './foes-bake'

/* ============================================================
   THE UFO: a small survey saucer. Brushed titanium hull in plates, a
   scorched rim with a ring of gold lamps, a tinted cyan canopy with
   the pilot's two green eyes behind it, three stub feet and a red-hot
   thruster underneath. The game tests a box 14 wide and 8 high: the
   rim is the 14, the canopy's flat top is the top, the feet the bottom.
   The aerial stands 1.5 above.
   ============================================================ */
export function ufoShape(level: number): BufferGeometry {
  const n = [9, 12, 22][level], few = [4, 4, 8][level], hi = level > 1, m = new Model(), TI = '#b3b0a8'
  // underneath: the thruster's throat, hot, then a dark heat-stained bowl
  m.add(turned([[0, -2.9], [1.9, -2.95]], n), 'lamp', { color: '#ff3a12', glow: 2.2 }, 3)
  m.add(turned(hi ? [[1.9, -2.95], [2.5, -3.2], [2.9, -3.2], [3.1, -2.7], [4.9, -1.85], [6.3, -1.2]] : [[1.9, -2.95], [3.0, -3.0], [4.9, -1.85], [6.3, -1.2]], n), 'gunmetal', { color: '#3a3636', wear: 0.3, dust: 0, size: 5 })
  // the rim: thick, scorched
  m.add(turned(hi ? [[6.3, -1.2], [6.85, -1.0], [7.0, -0.6], [6.85, -0.2], [6.35, 0.0]] : [[6.3, -1.2], [7.0, -0.85], [7.0, -0.35], [6.35, 0.0]], n), 'gunmetal', { color: '#4c4844', rough: 0.5, wear: 0.35, dust: 0, size: 5, wrap: 'y' })
  // the deck: plates of titanium with their gaps and screws
  m.add(turned(hi ? [[6.35, 0.0], [5.2, 0.75], [4.55, 1.2], [4.5, 1.45]] : [[6.35, 0.0], [4.6, 1.2], [4.55, 1.85]], n), 'panel', { color: TI, metal: 1, rough: 0.34, wear: 0.2, dust: 0.06, size: 4.4, wrap: 'y' })
  if (hi) m.add(turned([[4.5, 1.45], [4.62, 1.5], [4.62, 1.8], [4.3, 1.9]], n), 'steel', { dust: 0 })
  // the canopy: tinted glass, flat on top (this is what is landed on)
  m.add(turned(hi ? [[4.3, 1.9], [4.2, 2.9], [3.85, 3.5], [3.2, 3.9], [1.6, 4.0], [0, 4.0]] : [[4.3, 1.85], [4.15, 3.0], [3.3, 3.9], [0, 4.0]], n), 'visorTint', { color: '#3f9fb8', rough: 0.14, metal: 0.9, glow: 0.10, light: '#59e6ff', dust: 0.05 })
  if (hi) for (let i = 0; i < 4; i++) m.add(new CylinderGeometry(0.11, 0.11, 2.3, 4, 1, true).translate(4.24, 2.9, 0).rotateY(i * Math.PI / 2 + 0.5), 'steel', { dust: 0 })
  // the pilot looks out the front
  for (const z of [-0.75, 0.75]) m.add(ball(0.36, 3.85, 3.0, z, few, hi ? 4 : 2), 'lamp', { color: '#8dff6a', glow: 2.4 }, 2)
  // lamps round the rim
  for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; m.add(ball(0.5, Math.cos(a) * 6.72, -0.6, Math.sin(a) * 6.72, hi ? 8 : 5, hi ? 4 : 3), 'lamp', { color: '#ffd13a', glow: 2.3 }, 1) }
  // three stub feet
  for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.5; m.add(turned(hi ? [[0, -4.0], [0.75, -4.0], [0.8, -3.75], [0.42, -3.6], [0.4, -2.2]] : [[0, -4.0], [0.8, -4.0], [0.42, -3.6], [0.4, -2.2]], hi ? 8 : 4).translate(Math.cos(a) * 4.3, 0, Math.sin(a) * 4.3), 'steel', { color: '#8f9094', dust: 0.1 }) }
  // the aerial, behind the canopy
  m.add(new CylinderGeometry(0.07, 0.11, 4.3, 4, 1, true).translate(-5.2, 2.3, 0.6), 'steel', { dust: 0 }); m.add(ball(0.3, -5.2, 5.2, 0.6, 4, 2), 'lamp', { color: '#ffd13a', glow: 2.2 }, 4)
  return m.done()
}
