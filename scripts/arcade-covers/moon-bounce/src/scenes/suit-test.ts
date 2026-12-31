import { Color } from 'three'
import { createSuit } from '../suit'
import type { Scene } from '../studio'
import { KEY_AROUND, NIGHT_DOME } from '../light'
/** The suit alone, standing, for looking at its parts. --set view=front|side|back|hand */
const scene: Scene = { build(s) {
  s.around(KEY_AROUND); s.look({ from: [18, 0, 60], at: [0, -9, 0], fov: 34 }); s.shadows([0, -10, 0], 26)
  s.lamp({ from: [-0.5, 0.8, 0.6], color: '#dbe3ff', light: 2.6, size: 0.12 }); s.lamp({ from: [0.8, 0.3, -0.6], color: '#b06bff', light: 4 }); s.lamp({ from: [-0.8, -0.4, -0.4], color: '#ff7a1f', light: 4 }); s.dome(0.5, NIGHT_DOME)
  const suit = createSuit(s, undefined, s.num('maps', 2048))
  suit.pose({ at: [0, 0, 0], up: [0, 1, 0], front: [0, 0, 1], head: { look: [0.2, 0, 1] }, left: { to: [6, 2, 7], hand: 'open', back: [0, 0, -1], point: [0.3, 1, 0.2] }, right: { to: [4, -2, 8], hand: 'fist', point: [0, 0.2, 1], back: [0, 1, 0] }, legLeft: { to: [2, -10.6, 0] }, legRight: { to: [1, -10, 3], ankle: 0 } })
  void Color
} }
export default scene
