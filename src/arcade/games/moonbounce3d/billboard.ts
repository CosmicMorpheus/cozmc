import { BoxGeometry, type BufferGeometry, Group, Mesh } from 'three'
import { ADVERT_COLOURS, advertFits, easePower } from '../../billboards'
import { createAdvertFace } from '../../gfx/billboard'
import { assemble, dress } from '../../gfx/materials'
import { createNeon, neonFrame } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
import { type CreatePart, DIST, EYE, Y, subject } from './contract'
import { mayKeep } from './giveway'

/* ============================================================
   THE FAR MAST: "Advertise your token here" (billboards.ts) on a
   plain board on one mast, standing 43 units behind the court at its
   right, in front of the ridge. Scenery only: it is far behind the
   plane the game is played on, nothing tests it, and everything of
   the game is drawn in front of it. One quiet phosphor tube frames it,
   always at half the face's own light: it goes out with the face.

   Whatever passes in front must stay easy to see, so the board loses
   its light as the astronaut, a live alien or a word the game writes
   comes near it (giveway.ts): dark
   within a fifth of a second, and back over a second and a half when
   they have gone, so that it never blinks, however often something
   passes. With reduced motion it does not change: it stays at one
   lower light throughout.
   Not shown where it would be too small to read.
   ============================================================ */

/** As it is seen (classic pixels): the middle of the face, how wide it is, and how deep it stands. */
const AT = { x: 161, row: 112.4 }, FACE = 44, DEPTH = -43
/** Its light when nothing is near (of the face's own), its dimmest, and its light with reduced motion, where it may not change. */
const OWN = 0.7, LEAST = 0.04, STEADY = 0.05
/** The tube round the board: its light is always this share of the face's. */
const TUBE_SHARE = 0.5

export const createBillboard: CreatePart = ({ scene, mats, tier, again }) => {
  const face = createAdvertFace(mats, tier, FACE, 'board', again)
  if (!face) return { update() {}, showAll() {}, dispose() {} }          // switched off, or no canvas to draw on: nothing is built
  face.mesh.material.clippingPlanes = null                                // as the camp's plates: the same shader as theirs, not one more
  const k = 1 - DEPTH / DIST, base = new Group()
  base.position.set(EYE.x * (1 - k), EYE.y * (1 - k), DEPTH); base.scale.setScalar(k)   // sizes below are as seen: made larger by k about the eye
  const cy = Y(AT.row), foot = -EYE.y * (1 - k) / k - 1                   // the soil, one unit down into it
  const parts: BufferGeometry[] = [
    dress(new BoxGeometry(FACE + 3, FACE / 2 + 3, 1.6).translate(AT.x, cy, -1), 'paint', { color: ADVERT_COLOURS.panel, rough: 0.8, wear: 0.4, dust: 0.3, size: 7 }),
    dress(new BoxGeometry(2.4, cy - FACE / 4 - foot, 2.4).translate(AT.x, (cy - FACE / 4 + foot) / 2, -1.6), 'titanium', { size: 5, dust: 0.4, wear: 0.4 }),
  ]
  const frameG = assemble(parts, { shade: 0 }), frame = subject(new Mesh(frameG, mats.real()), false)
  face.mesh.position.set(AT.x, cy, 0)
  const nx = (FACE + 3) / 2 + 0.5, ny = (FACE / 2 + 3) / 2 + 0.5, neon = createNeon(neonFrame(AT.x - nx, cy - ny, AT.x + nx, cy + ny, 0.1, { color: TUBE.green, wide: 0.42, halo: 2.2, glow: 0.9 }))
  base.add(frame, face.mesh, neon.mesh); scene.add(base)
  const light = (v: number) => { face.setPower(v); neon.power(0, TUBE_SHARE * v) }
  let fits = true, power = OWN, last = 0
  return {
    update(f) {
      base.visible = fits
      if (!fits) { last = 0; return }
      if (f.calm) { light(STEADY); return }
      const want = OWN * mayKeep(f, AT.x, AT.row, FACE, FACE / 2, LEAST)
      power = last === 0 || f.still ? want : easePower(power, want, f.now - last)
      last = f.now
      light(power)
    },
    resize(canvas) { fits = advertFits(canvas.clientWidth, FACE) },
    showAll() { base.visible = true; light(OWN) },
    dispose() { face.dispose(); neon.dispose(); scene.remove(base); frameG.dispose() },
  }
}
