import { BoxGeometry, type BufferGeometry, Mesh } from 'three'
import { createBonfire } from '../../gfx/bonfire'
import { brandPlates, type PlateSpec } from '../../gfx/brand'
import { assemble, type Dress, dress } from '../../gfx/materials'
import { type CreatePart, DIST, FLOOR, subject } from './contract'

/* ============================================================
   THE BUILDING SITE IS COZMC'S: three things that say so, all of them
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
   - The site flag: a square black flag on a pole behind the builder,
     held flat by a rod along its top (there is no wind here), with
     COZMC's pixel infinity icon printed on it.
   - A black enamel badge with the same icon in a truss bay at each top
     corner, beside the HOLD and NEXT name plates.
   The icon is the site's own picture (gfx/brand.ts): upright, square,
   on black, never redrawn or recoloured. The game has no fire, no flag
   and no pick-ups of its own, and its bricks are coloured, upright and
   only in the well and the racks: none of this can be taken for them.
   With reduced motion, and while no run is on, the flame stands still.
   ============================================================ */

/** Where the fire stands (world units: x across, z towards us) and how wide its ring is. Its flame's tip is at row 129. */
const FIRE = { x: 11, z: 6, across: 11 }
/** The fire's share of the one lamp: how strong against what the shared bonfire suggests, how far above the fire's own height it hangs (nearer the
    flame's middle: from lower down it rakes across the suit's folds and stripes them), and how far it goes. The builder stands 24 units from it. The
    lines board's lowest edge and the stabiliser's pad are 35 units away and the rail's nearest steel 43: nothing of the rig is within reach. */
const WARM = 1.2, LIFT = 2, REACH = 34
/** The flag, in the classic picture's pixels: the cloth's left, right, top row and bottom row, and how far behind the play plane it stands. */
const FLAG = { left: 3.3, right: 14.3, top: 104.4, bottom: 115.4, icon: 9.5, depth: -26 }
/** The badges: the middle of each (x, row), in a truss bay beside the name plates; the icon's width; just in front of the truss. */
const BADGES: readonly (readonly [number, number])[] = [[49.5, 7], [181.5, 7]], BADGE = { icon: 6.5, field: 0.1, depth: -1.9 }

const POLE: Dress = { color: '#c9cbcc', rough: 0.4, wear: 0.25, dust: 0.3 }, CAP: Dress = { color: '#2a2c30', rough: 0.6, wear: 0.3, dust: 0.2 }

export const createSite: CreatePart = ({ scene, mats, tier, brand }) => {
  const lo = !tier.shadows
  /** A point of the classic picture, `z` behind the play plane, in world units. */
  const sx = (x: number, z: number) => 96 + (x - 96) * (1 - z / DIST), sy = (row: number, z: number) => FLOOR - 72 + (72 - row) * (1 - z / DIST)

  /* ---- the Bonfire ---- */
  const fire = createBonfire(mats, tier, { across: FIRE.across, ring: 'bricks', detail: tier.layered ? 'full' : lo ? 'card' : 'small' })
  fire.object.position.set(FIRE.x, 0, FIRE.z); scene.add(fire.object)

  /* ---- the flag's pole and rod: bare aluminium, a dark cap, a foot plate in the dust ---- */
  const z = FLAG.depth, k = 1 - z / DIST, left = sx(FLAG.left, z), right = sx(FLAG.right, z), top = sy(FLAG.top, z), bottom = sy(FLAG.bottom, z)
  const poleX = left - 0.75 * k, poleTop = top + 1.3 * k, list: BufferGeometry[] = [
    dress(new BoxGeometry(0.8 * k, poleTop, 0.8 * k).translate(poleX, poleTop / 2, z), 'titanium', { ...POLE, wrap: 'y' }),
    dress(new BoxGeometry(right - poleX + 0.5 * k, 0.55 * k, 0.55 * k).translate((right + poleX + 0.5 * k) / 2, top + 0.3 * k, z + 0.1), 'titanium', POLE),      // the rod the cloth hangs from
    dress(new BoxGeometry(1.3 * k, 0.5 * k, 1.3 * k).translate(poleX, poleTop + 0.25 * k, z), 'paint', CAP),
  ]
  if (!lo) list.push(dress(new BoxGeometry(3.2 * k, 0.35 * k, 3.2 * k).translate(poleX, 0.17 * k, z), 'titanium', { ...POLE, color: '#8e8a82', dust: 0.7 }))
  const poleG = assemble(list, { low: 3, floor: 0, shade: 0 }), pole = subject(new Mesh(poleG, mats.real()))
  scene.add(pole)

  /* ---- the marks: the flag's cloth and the two badges are one mesh and one draw call ---- */
  const cloth = right - left, icon = FLAG.icon * k
  const specs: PlateSpec[] = [{ x: (left + right) / 2, y: (top + bottom) / 2, z: z + 0.12, w: icon, field: 0, around: [(cloth - icon) / 2, (top - bottom - icon) / 2], glow: 0.35, finish: 'cloth' }]
  for (const [x, row] of BADGES) { const d = BADGE.depth, s = 1 - d / DIST; specs.push({ x: sx(x, d), y: sy(row, d), z: d, w: BADGE.icon * s, field: BADGE.field, glow: 0.6, finish: 'enamel' }) }
  const marks = brandPlates(brand, mats, 'icon', specs)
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
    dispose() { fire.dispose(); scene.remove(fire.object, pole, marks); poleG.dispose(); marks.geometry.dispose(); marks.material.dispose() },
  }
}
