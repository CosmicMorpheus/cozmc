import { BoxGeometry, type BufferGeometry, Group, Mesh } from 'three'
import { advertFits } from '../../billboards'
import { createAdvertFace } from '../../gfx/billboard'
import { assemble, dress } from '../../gfx/materials'
import { type CreatePart, DIST, EYE, Y, subject } from './contract'

/* ============================================================
   THE FAR MAST: "Advertise your token here" (billboards.ts) on a
   plain board on one mast, standing 43 units behind the court at its
   right, in front of the ridge. Scenery only: it is far behind the
   plane the game is played on, nothing tests it, and everything of
   the game is drawn in front of it.

   Whatever passes in front must stay easy to see, so the board dims
   as the astronaut or a live alien comes near it and is back at its
   own light when they have gone. With reduced motion it does not
   change: it stays at one lower light throughout.
   Not shown where it would be too small to read.
   ============================================================ */

/** As it is seen (classic pixels): the middle of the face, how wide it is, and how deep it stands. */
const AT = { x: 154, row: 110.2 }, FACE = 52, DEPTH = -43
/** How near (classic pixels outside the face's edge) the board is at its dimmest, and from where on it is at its own light. */
const NEAR = 6, CLEAR = 18
/** Its light with reduced motion, where it may not change. */
const STEADY = 0.2

export const createBillboard: CreatePart = ({ scene, mats, tier }) => {
  const face = createAdvertFace(mats, tier, FACE)
  if (!face) return { update() {}, showAll() {}, dispose() {} }          // switched off, or no canvas to draw on: nothing is built
  face.mesh.material.clippingPlanes = null                                // as the camp's plates: the same shader as theirs, not one more
  const k = 1 - DEPTH / DIST, base = new Group()
  base.position.set(EYE.x * (1 - k), EYE.y * (1 - k), DEPTH); base.scale.setScalar(k)   // sizes below are as seen: made larger by k about the eye
  const cy = Y(AT.row), foot = -EYE.y * (1 - k) / k - 1                   // the soil, one unit down into it
  const parts: BufferGeometry[] = [
    dress(new BoxGeometry(FACE + 3, FACE / 2 + 3, 1.6).translate(AT.x, cy, -1), 'paint', { color: '#343f38', rough: 0.8, wear: 0.4, dust: 0.3, size: 7 }),
    dress(new BoxGeometry(2.4, cy - FACE / 4 - foot, 2.4).translate(AT.x, (cy - FACE / 4 + foot) / 2, -1.6), 'titanium', { size: 5, dust: 0.4, wear: 0.4 }),
  ]
  const frameG = assemble(parts, { shade: 0 }), frame = subject(new Mesh(frameG, mats.real()), false)
  face.mesh.position.set(AT.x, cy, 0)
  base.add(frame, face.mesh); scene.add(base)
  let fits = true, power = 1
  /** How far outside the face's edge something at (x, y) is, in classic pixels: dimmer the nearer. */
  const dim = (x: number, y: number) => {
    const gap = Math.max(Math.abs(x - AT.x) - FACE / 2, Math.abs(y - AT.row) - FACE / 4)
    power = Math.min(power, 0.05 + 0.95 * Math.min(1, Math.max(0, (gap - NEAR) / (CLEAR - NEAR))))
  }
  return {
    update(f) {
      base.visible = fits
      if (!fits) return
      if (f.calm) { face.setPower(STEADY); return }
      power = 1
      dim(f.hero.x, f.hero.y)
      for (const foe of f.v.foes) if (!foe.dead) dim(foe.x, foe.y)
      face.setPower(power)
    },
    resize(canvas) { fits = advertFits(canvas.clientWidth, FACE) },
    showAll() { base.visible = true },
    dispose() { face.dispose(); scene.remove(base); frameG.dispose() },
  }
}
