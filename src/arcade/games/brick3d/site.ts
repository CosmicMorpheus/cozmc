import { createBonfire } from '../../gfx/bonfire'
import { brandPlates } from '../../gfx/brand'
import { type CreatePart, DIST } from './contract'
import { seenX, seenY, SIGN } from './tubes'

/* ============================================================
   THE BUILDING SITE IS COZMC'S: two things that say so, both of them
   scenery. Nothing here is in the game, nothing here moves from its
   place, and nothing here stands in or over the well, the racks or
   the monitor.
   - The Bonfire, on the soil at the builder's left and nearer to us
     than they are, in a ring of plain grey regolith bricks ("Brick by
     brick, we build"). Its light warms the builder's near side through
     the one shared lamp, at the lowest priority and with a reach so
     short that none of it arrives at the rig: the well looks the same
     with the fire lit or out. When the game wants the lamp (a finished
     line, danger) the fire's light gives way.
   - The COZMC sign, behind the builder and over the fire: a black board
     with the pixel infinity icon, lit, in a frame of fire-coloured neon
     (the tube is one of the rig's set: tubes.ts, which has the sign's
     place too).
   The icon is the site's own picture (gfx/brand.ts): upright, square,
   on black, never redrawn or recoloured; only its middle band is shown,
   and the infinity in it is 32 px wide on a canvas of 343. The builder
   stands so that all of it shows. The game has no fire, no sign and no
   pick-ups of its own, and its bricks are coloured, upright and only in
   the well and the racks: none of this can be taken for them.
   With reduced motion, and while no run is on, the flame stands still.
   ============================================================ */

/** Where the fire stands (world units: x across, z towards us) and how wide its ring is. Its flame's tip is at row 129. */
const FIRE = { x: 11, z: 6, across: 11 }
/** The fire's share of the one lamp: how strong against what the shared bonfire suggests, how far above the fire's own height it hangs (nearer the
    flame's middle: from lower down it rakes across the suit's folds and stripes them), and how far it goes. The lines board's lowest edge and the
    stabiliser's pad are 35 units away and the rail's nearest steel 43: nothing of the rig is within reach. */
const WARM = 1.2, LIFT = 2, REACH = 34

export const createSite: CreatePart = ({ scene, mats, tier, brand }) => {
  const lo = !tier.shadows

  /* ---- the Bonfire ---- */
  const fire = createBonfire(mats, tier, { across: FIRE.across, ring: 'bricks', detail: tier.layered ? 'full' : lo ? 'card' : 'small' })
  fire.object.position.set(FIRE.x, 0, FIRE.z); scene.add(fire.object)

  /* ---- the sign's board: black from edge to edge, the icon in its middle ---- */
  const z = SIGN.depth, k = 1 - z / DIST, high = SIGN.icon * SIGN.band
  const marks = brandPlates(brand, mats, 'icon', [{ x: seenX(SIGN.x, z), y: seenY(SIGN.y, z), z, w: SIGN.icon * k, band: SIGN.band, field: 0, around: [(SIGN.right - SIGN.left - SIGN.icon) / 2 * k, (SIGN.bottom - SIGN.top - high) / 2 * k], glow: 0.9, finish: 'board' }])
  scene.add(marks)

  return {
    update(f, w) {
      // the flame's clock is the picture's own: 0 with reduced motion, and held while no run is on (those pictures are laid over one another)
      fire.update(f.calm || f.still ? 0 : f.now / 1000)
      const l = fire.light
      w.light(0, FIRE.x, l.height + LIFT, FIRE.z, l.color, l.strength * WARM, REACH)
      w.contact(FIRE.x, 0, FIRE.z, FIRE.across * 0.62)
    },
    showAll() { fire.showAll() },
    dispose() { fire.dispose(); scene.remove(fire.object, marks); marks.geometry.dispose(); marks.material.dispose() },
  }
}
