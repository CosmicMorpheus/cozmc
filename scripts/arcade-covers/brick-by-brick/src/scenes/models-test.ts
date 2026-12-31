import { alien, bonfire, bricks, trampoline } from '../games'
import { createGround } from '../land'
import { KEY_AROUND, NIGHT_DOME } from '../light'
import { tube, TUBE } from '../neon'
import { nebulaSky } from '../sky'
import type { Scene } from '../studio'
/** What the other two games bring, in one picture: only a proof that all of it stands in the studio. */
const scene: Scene = { title: { text: 'MOON BOUNCE', width: 0.8, climb: 4 }, build(s) {
  s.around(KEY_AROUND); s.look({ from: [96, 24, 70], at: [96, 14, 0], fov: 44 }); s.sky(nebulaSky({})); s.shadows([96, 10, 0], 60); createGround(s, { at: [96, 0] })
  s.lamp({ from: [-0.55, 0.75, 0.62], color: '#e6ecff', light: 2.4, size: 0.1 }); s.lamp({ from: [0.85, 0.35, -0.5], color: '#a45cff', light: 4.2 }); s.dome(0.26, NIGHT_DOME)
  trampoline(s, { dipX: 96, dip: 2 }); s.stage.add(tube([[-16, 4.6, 7.4], [208, 4.6, 7.4]], TUBE.green, 0.25, 2.4))
  alien(s, 'octo', { at: [60, 14, 0], size: 1.4, turn: [0, -1.2, 0], a: 0.5 }); alien(s, 'alien', { at: [80, 13, 0], size: 1.2, turn: [0, -1.2, 0] }); alien(s, 'ufo', { at: [100, 15, 0], turn: [0, -0.5, 0] }); alien(s, 'probe', { at: [118, 14, 0], turn: [0, -0.5, 0] })
  bricks(s, [{ at: [128, 10, 4], color: '#59e6ff', open: 13 }, { at: [135, 10, 4], color: '#59e6ff', open: 7 }, { at: [131, 17, 4], color: '#ff5a1f', kind: 'lit' }]); bonfire(s, { at: [84, 0, 34], across: 8, ring: 'bricks' })
} }
export default scene
