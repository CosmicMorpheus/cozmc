import { BoxGeometry, type BufferGeometry, Group, Mesh } from 'three'
import { advertFits, roadsideIndex, roadsideX } from '../../billboards'
import { createAdvertFace } from '../../gfx/billboard'
import { type CreatePart, DIST, subject } from './contract'
import { type Dress, dress, weld, workshop } from './helpers'

/* ============================================================
   THE ROADSIDE BOARDS: "Advertise your token here" (billboards.ts) on
   a matt board on two short posts, standing 38 units behind the play
   plane, as the launch site's sign does: the course never puts
   anything there, and nothing tests it. Scenery only. The game's
   state knows nothing of them, and they use none of its random
   numbers: where they stand follows from the camera alone.

   They stand further apart than the picture is wide (every 300 m,
   the first at 250 m), so ONE board is built and stood wherever the
   picture is nearest. Each place is midway between two distance
   flags, so that no flag and none of its numbers is ever in front of
   a board. No halo and no lamp: in this game a halo means "something
   good here", and whatever flies or lies in front of a board must be
   brighter than the board is.
   ============================================================ */

/** As it is seen while the board is in the middle of the picture (classic pixels): how wide the face is, the row of its middle (the ground there is row 121), and how deep it stands. */
const FACE = 64, ROW = 100, DEPTH = -38
/** Shown only where the face is at least this many CSS px wide: narrower, the words cannot be read. */
const LEAST = 100
const FRAME: Dress = { c: '#343f38', r: 0.85, m: 0.2, bump: 0.3, chip: 0.1, dust: 0.5 }, POST: Dress = { c: '#3b3d42', r: 0.5, m: 0.7, bump: 0.4, dust: 0.7 }

export const createBillboards: CreatePart = ({ scene, mats, tier, brand }) => {
  const face = createAdvertFace(mats, tier, FACE)
  if (!face) return { update() {}, showAll() {}, dispose() {} }          // switched off, or no canvas to draw on: nothing is built
  const k = 1 - DEPTH / DIST                                              // further away, so larger by this much to look the size it should
  const cy = 52 + (124 - ROW - 52) * k                                    // world height of the face's middle (the eye is 52 above the ground)
  const list: BufferGeometry[] = [dress(new BoxGeometry(68, 36, 1.4).translate(0, 0, -1), FRAME)]
  // two short posts, down into the soil (the shared materials show nothing below the ground)
  const foot = -(cy / k) - 1
  for (const x of [-24, 24]) list.push(dress(new BoxGeometry(2, -18 - foot, 1.4).translate(x, (-18 + foot) / 2, -1), POST))
  const body = weld(list, 0.8, 0.5), shop = workshop(mats, brand), board = subject(new Mesh(body, shop.solid), false)      // no shadow: it would fall behind the board, where nobody sees it
  const all = new Group(); all.add(board, face.mesh); all.scale.setScalar(k); all.visible = false; scene.add(all)
  let fits = true
  return {
    update(f) {
      const x = roadsideX(roadsideIndex(f.camX)), sx = x - f.camX
      all.visible = fits && sx > -48 && sx < 240 && f.camY > -62            // as the launch site's sign: out of the picture, it costs nothing
      if (all.visible) all.position.set(x, cy, DEPTH)
    },
    resize(canvas) { fits = advertFits(canvas.clientWidth, FACE, LEAST) },
    showAll() { all.visible = true; all.position.set(96, cy, DEPTH) },
    dispose() { face.dispose(); scene.remove(all); body.dispose(); shop.dispose() },
  }
}
