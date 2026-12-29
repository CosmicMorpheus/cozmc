import { BoxGeometry, type BufferGeometry, Group, Mesh } from 'three'
import { ADVERT_COLOURS, advertFits, easePower, gapTo, powerAt, roadsideIndex, roadsideX } from '../../billboards'
import { createAdvertFace } from '../../gfx/billboard'
import { createNeon, neonFrame } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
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
   a board. One quiet phosphor tube frames it, always at half the face's
   own light: it goes out with the face, so nothing on the course ever
   has a lit board round it.

   Background, and it must stay background: the board is a quarter of
   the picture wide and stands on tall posts, its lower edge above
   everything that lies on the ground (pads, their arrows, rocks, the
   flags' numbers). Whatever flies in front of it or near it (the
   astronaut, a rock, a satellite, a coin, a word the game writes)
   takes its light away: it
   darkens in a fifth of a second and comes back slowly, so it never
   blinks. With reduced motion it keeps one low light.
   ============================================================ */

/** As it is seen while the board is in the middle of the picture (classic pixels): how wide the face is, the row of its middle (the ground there is row 121), and how deep it stands. */
const FACE = 46, ROW = 91, DEPTH = -38
/** Shown only where the face is at least this many CSS px wide: narrower, the words cannot be read. */
const LEAST = 95
/** Its light when nothing is near (of the face's own), with reduced motion, and how near (classic pixels outside the face's edge) something of the
    game takes it all away, and from where on it has it all. */
const OWN = 0.8, STEADY = 0.2, NEAR = 7, CLEAR = 26, HERO = 8                // the astronaut is the largest thing in the picture: 8 more for its body
/** The same for a word the game writes (BOOM!, BONFIRE HEAT!), whose box is known exactly. It is written over the 3D picture as moonshotArt.ts places it (wordAt). */
const WORD_NEAR = 4, WORD_CLEAR = 14
/** How far a word's box is outside the face's edge, in classic pixels; everything seen from the camera. `x`, `y`: the word's own place; `hx`, `hy`: the
    astronaut (NaN: not there). A word that would lie on the astronaut is moved to one side of them, or over or under: then every place it can go counts. */
export const wordGap = (x: number, y: number, letters: number, bx: number, by: number, hx = NaN, hy = NaN) => {
  const half = 3 * letters + 3, mx = Math.max(half, Math.min(192 - half, x)), my = Math.max(28, y - 6) - 4, wide = FACE + 2 * half, high = FACE / 2 + 8
  if (!(Math.abs(mx - hx) < half + 24 && Math.abs(my - hy) < 34)) return gapTo(mx, my, bx, by, wide, high)
  return Math.min(gapTo(mx, my, bx, by, wide, high + 28), gapTo(hx - 10 - half, my, bx, by, wide, high), gapTo(hx + 10 + half, my, bx, by, wide, high))
}
/** The tube round the board: its light is always this share of the face's. */
const TUBE_SHARE = 0.5
/* The brand guide's panel and line greys. */
const FRAME: Dress = { c: ADVERT_COLOURS.panel, r: 0.85, m: 0.2, bump: 0.3, chip: 0.1, dust: 0.5 }, POST: Dress = { c: ADVERT_COLOURS.line, r: 0.5, m: 0.7, bump: 0.4, dust: 0.7 }

export const createBillboards: CreatePart = ({ scene, mats, tier, brand, again }) => {
  const face = createAdvertFace(mats, tier, FACE, 'board', again)
  if (!face) return { update() {}, showAll() {}, dispose() {} }          // switched off, or no canvas to draw on: nothing is built
  const k = 1 - DEPTH / DIST                                              // further away, so larger by this much to look the size it should
  const cy = 52 + (124 - ROW - 52) * k                                    // world height of the face's middle (the eye is 52 above the ground)
  const list: BufferGeometry[] = [dress(new BoxGeometry(FACE + 3, FACE / 2 + 3, 1.4).translate(0, 0, -1), FRAME)]
  // two short posts, down into the soil (the shared materials show nothing below the ground)
  const foot = -(cy / k) - 1
  const under = -(FACE / 4 + 1.5)
  for (const x of [-FACE * 0.36, FACE * 0.36]) list.push(dress(new BoxGeometry(1.6, under - foot, 1.4).translate(x, (under + foot) / 2, -1), POST))
  const body = weld(list, 0.8, 0.5), shop = workshop(mats, brand), board = subject(new Mesh(body, shop.night), false)      // no shadow: it would fall behind the board, where nobody sees it
  const nx = (FACE + 3) / 2 + 0.5, ny = (FACE / 2 + 3) / 2 + 0.5, neon = createNeon(neonFrame(-nx, -ny, nx, ny, 0.1, { color: TUBE.green, wide: 0.42, halo: 2.2, glow: 1.1 }))
  const light = (v: number) => { face.setPower(v); neon.power(0, TUBE_SHARE * v) }
  const all = new Group(); all.add(board, face.mesh, neon.mesh); all.scale.setScalar(k); all.visible = false; scene.add(all)
  let fits = true, power = OWN, last = 0, at = -1
  return {
    update(f, w) {
      const index = roadsideIndex(f.camX), x = roadsideX(index), sx = x - f.camX
      all.visible = fits && sx > -48 && sx < 240 && f.camY > -62            // as the launch site's sign: out of the picture, it costs nothing
      if (!all.visible) { last = 0; return }
      all.position.set(x, cy, DEPTH)
      if (f.s.calm) { light(STEADY); return }
      // where the face is in the picture (it stands deeper than the course, so it passes more slowly), and the nearest thing of the game to it
      const bx = 96 + (sx - 96) / k, by = ROW - f.camY / k
      let gap = f.hero ? gapTo(f.hero.x - f.camX, f.hero.y - f.camY, bx, by, FACE, FACE / 2) - HERO : CLEAR
      for (const t of w.visible) if (t.kind !== 'crater') gap = Math.min(gap, gapTo(t.x - f.camX, t.y - f.camY, bx, by, FACE, FACE / 2))
      let word = WORD_CLEAR
      for (const q of f.s.pops) word = Math.min(word, wordGap(q.x - f.camX, q.y - f.camY, q.text.length, bx, by, f.hero ? f.hero.x - f.camX : NaN, f.hero ? f.hero.y - f.camY : NaN))
      const want = OWN * Math.min(powerAt(gap, NEAR, CLEAR), powerAt(word, WORD_NEAR, WORD_CLEAR)), fresh = at !== index || last === 0 || f.still
      power = fresh ? want : easePower(power, want, f.now - last)
      at = index; last = f.now
      light(power)
    },
    resize(canvas) { fits = advertFits(canvas.clientWidth, FACE, LEAST) },
    showAll() { all.visible = true; all.position.set(96, cy, DEPTH); light(OWN) },
    dispose() { face.dispose(); neon.dispose(); scene.remove(all); body.dispose(); shop.dispose() },
  }
}
