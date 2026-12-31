import { BoxGeometry, Group, Mesh } from 'three'
import { easePower } from '../../billboards'
import { picturePlates } from '../../gfx/brand'
import { assemble, dress } from '../../gfx/materials'
import { createNeon, neonFrame } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
import { type CreatePart, DIST, EYE, Y, subject } from './contract'
import { mayKeep } from './giveway'

/* ============================================================
   THE COZMC SIGN: the pixel infinity, large, on a black board with a
   tube of fire round it, on two lit legs at the left of the court. It
   stands 43 units behind the plane the game is played on, as the
   billboard at the right does: nothing tests it, and everything of the
   game is drawn in front of it.

   The mark is the site's own picture, upright and untouched. Only the
   middle band of the picture is shown (gfx/brand.ts: the rest of it is
   empty black), so the board is 26 units wide and 13 high; the infinity
   itself is then 18.7 units wide, 33 px on a canvas 343 px wide. Below
   that it could not be read, so there is no smaller one anywhere here.

   Whatever passes in front must stay easy to see: the whole sign, mark,
   tube and legs, gives its light up as the billboard does (giveway.ts).
   With reduced motion it keeps one lower light throughout.
   ============================================================ */

/** As it is seen (classic pixels): the middle of the mark, how wide the picture is, how much of its height is shown, and how deep it stands. */
const AT = { x: 20, row: 109.5 }, WIDE = 26, BAND = 0.5, HIGH = WIDE * BAND, DEPTH = -43
/** Its least light with something in front of it, and its light with reduced motion, of what it has when nothing is near. */
const LEAST = 0.02, STEADY = 0.02
/** The mark's light of its own, and the brightest any part of it is drawn at full light. */
const GLOW = 0.9, MOST = 1.2
const FIRE = { color: TUBE.fire, core: TUBE.fireCore, wide: 0.6, halo: 3.4 }

export const createSign: CreatePart = ({ scene, mats, brand }) => {
  const k = 1 - DEPTH / DIST, all = new Group()
  all.position.set(EYE.x * (1 - k), EYE.y * (1 - k), DEPTH); all.scale.setScalar(k)     // sizes below are as seen: made larger by k about the eye
  const cy = Y(AT.row), foot = -EYE.y * (1 - k) / k - 1, nx = WIDE / 2 + 0.6, ny = HIGH / 2 + 0.6, under = cy - ny
  const cap = { value: MOST }
  const mark = picturePlates(() => brand.texture('icon'), mats, 1, GLOW, cap, [{ x: AT.x, y: cy, z: 0, w: WIDE, field: 0, around: [0.6, 0.6], band: BAND, glow: GLOW, finish: 'board' }])
  mark.material.clippingPlanes = null                                     // as the billboard's face: one shader for both
  // a dark back to it, so that the tube has something to sit on
  const back = assemble([dress(new BoxGeometry(2 * nx + 1, 2 * ny + 1, 1.4).translate(AT.x, cy, -1), 'paint', { color: '#070707', rough: 0.8, wear: 0.3, dust: 0.2, size: 7 })], { shade: 0 })
  const board = subject(new Mesh(back, mats.real()), false)
  const neon = createNeon([
    ...neonFrame(AT.x - nx, cy - ny, AT.x + nx, cy + ny, 0.3, { ...FIRE, glow: 1.5 }),
    ...[-7, 7].map(x => ({ ...FIRE, a: [AT.x + x, under, -0.6] as const, b: [AT.x + x, foot, -0.6] as const, halo: 2.6, glow: 0.9 })),
  ])
  all.add(board, mark, neon.mesh); scene.add(all)
  const light = (v: number) => { cap.value = MOST * v; neon.power(0, v) }
  let power = 1, last = 0
  return {
    update(f) {
      if (f.calm) { light(STEADY); return }
      const want = mayKeep(f, AT.x, AT.row, 2 * nx, 2 * ny, LEAST)
      power = last === 0 || f.still ? want : easePower(power, want, f.now - last)
      last = f.now
      light(power)
    },
    showAll() { light(1) },
    dispose() { neon.dispose(); scene.remove(all); back.dispose(); mark.geometry.dispose(); mark.material.dispose() },
  }
}
