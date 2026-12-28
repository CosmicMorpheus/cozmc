import { BoxGeometry, type BufferGeometry, Group, Mesh } from 'three'
import { BRAND, brandPlates, MARK_ASPECT, wordmarkFits } from '../../gfx/brand'
import { type CreatePart, DIST, subject } from './contract'
import { type Dress, dress, weld, workshop } from './helpers'

/* ============================================================
   THE LAUNCH SITE'S SIGN: a matt black hoarding on two short posts,
   behind the gun and to its right, with the COZMC wordmark on it and
   two plain white work lamps on its top edge. It stands 34 units
   behind the play plane, where the course never puts anything (the
   first thing on the course is at x 200), and nothing tests it.

   The brand guide's rules for the wordmark: on black, never turned,
   stretched, recoloured or outlined, at least 120 px wide on screen,
   and clear space of the height of its "O" on every side. So the
   whole face of the board is the mark's black field, the lamps are
   white and stand clear of it, and on a screen too narrow for 120 px
   the same board carries the pixel infinity icon instead.
   No halo: in this game a halo means "something good here".
   ============================================================ */

/** Where it stands, in the classic picture's pixels while the camera is at the start: left, right, top row, bottom row (the ground there is row 121). */
const AT = { left: 64, right: 122, top: 91.5, bottom: 120 }, DEPTH = -34
/** How wide the wordmark is on screen, in the picture's pixels (192 across): 120 px on a canvas 591 px wide, and its clear space still fits the board. */
export const WORDMARK_WIDE = 39
/** The icon that stands in for it on a narrow screen: 32 px wide on a canvas 342 px wide. */
const ICON_WIDE = 18
const FRAME: Dress = { c: '#565a60', r: 0.45, m: 0.8, bump: 0.3, chip: 0.1, dust: 0.45 }, POST: Dress = { c: '#3b3d42', r: 0.5, m: 0.7, bump: 0.4, dust: 0.7 }, HOOD: Dress = { c: '#7b7f85', r: 0.4, m: 0.85, bump: 0.2, dust: 0.35 }
const WORK_LAMP: Dress = { c: BRAND.bone, r: 0.4, g: 2.4, dust: 0 }

export const createSign: CreatePart = ({ scene, mats, brand }) => {
  const k = 1 - DEPTH / DIST                                              // further away, so larger by this much to look the size it should
  const wide = (AT.right - AT.left) * k, tall = (AT.bottom - AT.top) * k, cx = 96 + ((AT.left + AT.right) / 2 - 96) * k, cy = 52 + (124 - (AT.top + AT.bottom) / 2 - 52) * k
  const rim = 0.55, list: BufferGeometry[] = [
    dress(new BoxGeometry(wide, tall, 1.2).translate(0, 0, -0.75), FRAME),                                                // the board: its face is the plate, a little in front
  ]
  for (const s of [-1, 1]) {
    const x = s * wide * 0.36
    list.push(dress(new BoxGeometry(1.6, cy - tall / 2 + 1, 1.6).translate(x, -tall / 2 - (cy - tall / 2) / 2 - 0.5, -0.75), POST))                        // a short post under the board, into the soil
    // a work lamp at each end of the top edge, clear of the words the game writes above the board: a hood, and under it a bar of plain white light that
    // shines down the face. Bone white, and well away from the mark
    list.push(...[dress(new BoxGeometry(5.4, 1.5, 2.4).translate(0, 1.25, 0.2), HOOD), dress(new BoxGeometry(4.2, 0.4, 0.5).translate(0, 0.72, 1.5), WORK_LAMP)].map(g => g.translate(s * wide * 0.43, tall / 2, 0)))
  }
  const body = weld(list, 0.8, 0.5), shop = workshop(mats, brand), board = subject(new Mesh(body, shop.solid), false)      // no shadow of its own: it would fall behind the board, where nobody sees it
  /* The face: one plate, black from rim to rim, with the mark in its middle. The wordmark where it can be at least 120 px wide, else the icon. */
  const faceW = wide - 2 * rim, faceH = tall - 2 * rim, pad = (w: number, aspect: number, field: number): [number, number] => [(faceW - w) / 2 - field * (w / aspect), (faceH - w / aspect) / 2 - field * (w / aspect)]
  const word = brandPlates(brand, mats, 'wordmark', [{ x: 0, y: 0, z: 0, w: WORDMARK_WIDE * k, field: 0.85, around: pad(WORDMARK_WIDE * k, MARK_ASPECT.wordmark, 0.85), glow: 0.6, finish: 'board' }])
  const icon = brandPlates(brand, mats, 'icon', [{ x: 0, y: 0, z: 0, w: ICON_WIDE * k, field: 0.25, around: pad(ICON_WIDE * k, 1, 0.25), glow: 0.6, finish: 'board' }])
  const all = new Group(); all.add(board, word, icon); all.position.set(cx, cy, DEPTH); scene.add(all)
  let fits = true
  return {
    update(f) {
      all.visible = f.camX < 132 && f.camY > -62                          // only while the camera is near the start: after that it costs nothing
      word.visible = fits; icon.visible = !fits
    },
    resize(canvas) { fits = wordmarkFits(canvas, WORDMARK_WIDE) },
    showAll() { all.visible = word.visible = icon.visible = true },
    dispose() { body.dispose(); for (const m of [word, icon]) { m.geometry.dispose(); m.material.dispose() } shop.dispose() },
  }
}
