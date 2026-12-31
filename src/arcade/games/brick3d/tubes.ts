import { Color } from 'three'
import { FOIL_STOPS } from '../../gfx/brand'
import { createNeon, type Neon, type NeonLine, neonFrame } from '../../gfx/neon'
import { TUBE } from '../../gfx/night'
import { type BrickFrame, DIST, FLOOR, PANEL, type Rules } from './contract'

/* ============================================================
   THE CABINET'S NEON: one tube round every panel of the rig, one down
   each rail's outer side and along each arm, one of fire round the COZMC sign (site.ts),
   and two short ones beside the hanging plate. All of them are one
   mesh and one draw call. Every tube stands outside the well, and none
   near it is of fire: there it would look like the danger lamps.

   What they do, picture only:
   - one to three lines: they swell once and fade back;
   - four lines: they run once through COZMC's foil (but not the sign's:
     its fire is its own);
   - danger: they go down to a quarter or less within half a second, so
     that red wins (the sign's, far from the well, to 0.4);
   - top-out: they go out one panel after another, as the stone rises.
   Nothing repeats and nothing flickers. With reduced motion they are
   steady: only danger and the top-out change them.
   ============================================================ */

const HOLD = 0, NEXT = 1, LINES = 2, MONITOR = 3, RAILS = 4, SIGN_FRAME = 5, ADVERT = 6, PANELS = [HOLD, NEXT, LINES, MONITOR, RAILS] as const
/** The sign, in the classic picture's pixels: its board's edges (the tube runs along them), its middle, how wide the icon's picture is (the infinity in it is 18, so
    32 px on a canvas 343 px wide), the share of that picture's height that is shown, and how far behind the play plane it stands. */
export const SIGN = { left: 1.6, right: 28.4, top: 103.2, bottom: 116.8, x: 15, y: 110, icon: 26, band: 0.5, depth: -20 } as const
/** A point of the classic picture, `z` in front of the play plane, in world units. */
export const seenX = (x: number, z: number) => 96 + (x - 96) * (1 - z / DIST), seenY = (row: number, z: number) => FLOOR - 72 + (72 - row) * (1 - z / DIST)

/** Each group's light in danger. The green ones, brightest to the eye, go lowest: the red lamps must win in shades of grey too. And what is left of that when
    the stone has passed (not the sign's: it is scenery, far from the well, and stays readable). */
const DANGER: readonly number[] = [0.14, 0.14, 0.22, 0.25, 0.22, 0.40], OUT = 0.6
/** How far the stone must have risen (0 the floor, 1 the top) for each panel to go out: from the foot of the rig upwards. */
const GOES: readonly number[] = [0.80, 0.62, 0.42, 0.08, 0.94]
const SWELL = 600, FOIL = 1200                                            // ms
/** The plate's two tubes: always this share of the plate's own light. */
const PLATE_SHARE = 0.5

export interface Tubes extends Neon {
  /** `plate`: the light of the sign plate that hangs in the gap (0: not shown). */
  update(f: BrickFrame, plate: number): void
}
export function createTubes(rules: Rules, plate: { left: number; right: number; top: number; bottom: number; z: number } | null): Tubes {
  const frame = (p: { x: number; y: number; w: number; h: number }, out: number, z: number, color: string, glow: number, group: number): NeonLine[] =>
    neonFrame(p.x - out, FLOOR - p.y - p.h - out, p.x + p.w + out, FLOOR - p.y + out, z, { color, wide: 0.42, halo: 2.6, glow, group })
  const down = (x: number, z: number, y0: number, y1: number, o: Omit<NeonLine, 'a' | 'b'>): NeonLine => ({ ...o, a: [x, y0, z], b: [x, y1, z] })
  const rail = { color: TUBE.violet, wide: 0.4, halo: 2.2, glow: 0.8, group: RAILS }, v = PANEL.message, z = SIGN.depth
  const lines = [
    ...frame(PANEL.hold, 1.0, 0.7, TUBE.green, 1.15, HOLD), ...frame(PANEL.next, 1.0, 0.7, TUBE.green, 1.15, NEXT), ...frame(PANEL.lines, 0.7, -5.4, TUBE.violet, 1.0, LINES),
    ...frame({ x: v.x - 0.4, y: v.y - 1.6, w: v.w + 0.8, h: v.h + 3 }, 0, 1.4, TUBE.cyan, 0.8, MONITOR),
    down(54.6, 1.2, 0, FLOOR, rail), down(137.4, 1.2, 0, FLOOR, rail),
    ...[[-2, 53.4], [138.6, 194]].map(([x0, x1]): NeonLine => ({ ...rail, a: [x0, FLOOR - 1.4, -1.8], b: [x1, FLOOR - 1.4, -1.8] })),      // along the top of each arm: over the names, never over the well
    ...neonFrame(seenX(SIGN.left, z), seenY(SIGN.bottom, z), seenX(SIGN.right, z), seenY(SIGN.top, z), z + 0.3, { color: TUBE.fire, core: TUBE.fireCore, wide: 0.6, halo: 3.2, glow: 1.5, group: SIGN_FRAME }),
  ]
  if (plate) for (const x of [plate.left, plate.right]) lines.push(down(x, plate.z, FLOOR - plate.bottom, FLOOR - plate.top, { color: TUBE.green, wide: 0.42, halo: 1.6, glow: 1.0, group: ADVERT }))
  const neon = createNeon(lines), own: Color[] = []
  for (const l of lines) own[l.group ?? 0] ??= new Color(l.color)
  const foil = FOIL_STOPS.map(c => new Color(c)), tint = new Color(), level = new Float32Array(8).fill(1)
  /* what is remembered from picture to picture: looks only */
  let last = -1, began = -1e9, four = false, clearing = false
  const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k) }
  return {
    ...neon,
    update(f, plateLight) {
      const s = f.s, dt = f.now - last, snap = f.calm || f.still || f.samples || last < 0 || dt < 0 || dt > 1000, over = s.overT > 0
      last = f.now
      const now = s.clearing.length > 0
      if (now && !clearing) { began = f.now; four = s.clearing.length >= 4 }
      clearing = now
      const since = snap || f.now < began ? 1e9 : f.now - began, t = since / (four ? FOIL : SWELL), on = t < 1 && !over
      const lift = !on ? 0 : four ? 0.5 * smooth(t / 0.1) * smooth((1 - t) / 0.3) : t < 0.15 ? 0.6 * smooth(t / 0.15) : 0.6 * (1 - (t - 0.15) / 0.85) ** 2
      const risen = over ? (rules.ROWS - f.grey) / (rules.ROWS - rules.HIDDEN) : 0
      for (let g = 0; g <= SIGN_FRAME; g++) {
        const want = !over && !f.danger ? 1 : over && g !== SIGN_FRAME && risen >= GOES[g] ? DANGER[g] * OUT : DANGER[g]
        level[g] = snap ? want : want < level[g] ? Math.max(want, level[g] - dt * 0.0017) : Math.min(want, level[g] + dt * 0.0012)
        neon.power(g, level[g] * (1 + lift * (g === SIGN_FRAME ? 0.4 : 1)))
      }
      const film = on && four ? smooth(t / 0.12) * smooth((1 - t) / 0.2) : 0
      for (const g of PANELS) {
        if (film <= 0) { neon.tint(g, null); continue }
        const x = (((t * 1.0 + g * 0.2) % 1) + 1) % 1 * foil.length, i = Math.floor(x) % foil.length
        neon.tint(g, tint.copy(foil[i]).lerp(foil[(i + 1) % foil.length], smooth(x - Math.floor(x))).lerp(own[g], 1 - film))
      }
      neon.power(ADVERT, PLATE_SHARE * plateLight)
    },
  }
}
