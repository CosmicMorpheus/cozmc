import { Group, type Mesh, type Scene, type ShaderMaterial, Vector2, Vector4 } from 'three'
import { LAYER, type Tier } from '../../gfx/contract'
import { createBackdrop as moonSky } from '../moonshot3d/backdrop'
import type { Kit as MoonKit, MoonFrame, World as MoonWorld } from '../moonshot3d/contract'
import { type CreatePart, DIST } from './contract'

/* ============================================================
   THE SKY: Moonshot's own, made by Moonshot's own code and not copied:
   the same nebula, the same stars, the same Earth and the same two
   ranges of hills, so the two games are plainly one world. Only where
   they hang is different, because this picture never moves and the rig
   and its racks cover most of it:
   - the sky is moved up so that its faint glow lies on this horizon (row 72);
   - the Earth is drawn at half size in the one gap that shows whole sky,
     between the hold rack and the lines board;
   - the hills are pressed flat and stood on the horizon, behind the plain
     (rows 56 to 80: the plain itself is drawn over their feet).
   Nothing here is a hit shape, and nothing here reads the game.
   ============================================================ */

/** The tier Moonshot's sky is made for here: the nebula and the Earth's own picture at Moonshot's small size unless the tier is High (the Earth is drawn at
    half Moonshot's size here, and little of the sky shows). index.ts asks Moonshot for the sky's map shaders with the same. */
export const skyTier = (tier: Tier): Tier => (tier.layered ? tier : { ...tier, textures: 256 })
/** The hills at half the fineness each way: here they are 23 rows tall and mostly behind the rig. The pictures made beforehand (premade/) were drawn so. */
const COARSE = 2
const SKY_UP = 40                                                           // Moonshot's glow lies on its row 112; ours belongs on row 72
const EARTH = { x: 30.5, y: 49.5, half: 2 }                                 // classic pixels: the middle of the gap, rows 45 to 54; drawn at 1 / half of Moonshot's size
/** Where the hills' sheets stand: Moonshot shows rows 85 to 124 of them; here those are rows 57 to 80. */
const PRESS = (80 - 57) / (124 - 85), SKYLINE = 57

export const createBackdrop: CreatePart = ({ scene, tier, gl, rules, maps }) => {
  const group = new Group()
  const hash = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s) }      // Moonshot's own, so its stars stand where they stand there
  const kit = { scene: group as unknown as Scene, tier: skyTier(tier), gl, maps, rules: { W: rules.W, H: rules.H, hash } } as unknown as MoonKit
  const sky = moonSky(kit, COARSE)
  scene.add(group)

  /* A Moonshot picture that never changes: no scrolling, no shake, no black holes. Only `now` moves (the Earth turns). */
  const frame = { s: { hold: null }, camX: 0, camY: 0, jx: 0, jy: -SKY_UP, hero: null, now: 0, still: false }
  const world = { visible: [], craters: [], contacts: { count: 0, data: new Float32Array(0) }, contact() {}, light() {} } as unknown as MoonWorld

  for (const o of group.children as Mesh[]) {
    const m = o.material as ShaderMaterial
    if (o.layers.mask === 1 << LAYER.world && m.uniforms?.from) {             // a range of hills
      const k = 1 - o.position.z / DIST, eye = 52
      // Moonshot: row = 72 + (52 - y) / k. Here the eye is 70 up: row = 72 + (70 - (py + sy * y)) / k, to be SKYLINE + PRESS * (row there - 85).
      o.scale.y = PRESS; o.position.y = 70 - k * (SKYLINE - 72 - PRESS * 13) - PRESS * eye
      m.depthTest = false; m.depthWrite = false                               // behind everything: the plain is drawn over their feet, whatever its distance
    } else if (m.uniforms?.turn) {                                            // the Earth: its own place and size
      m.uniforms.size = { value: new Vector2(rules.W * EARTH.half, rules.H * EARTH.half) }
      m.uniforms.cam = { value: new Vector4(0, 0, EARTH.x * EARTH.half - 160, EARTH.y * EARTH.half - 22) }
    }
  }
  return {
    update(f) { frame.now = f.now; sky.update(frame as unknown as MoonFrame, world) },
    showAll() { sky.showAll() },
    dispose() { sky.dispose(); scene.remove(group) },
  }
}
