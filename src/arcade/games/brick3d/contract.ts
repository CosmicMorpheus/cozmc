import type * as THREE from 'three'
import type { BrickScene } from '../brickByBrickArt'
import { LAYER, type Materials, type Tier } from '../../gfx/contract'

/* ============================================================
   BRICK BY BRICK IN 3D: what its parts agree on. Types, numbers and a few
   small helpers. The spec is threed/DESIGN-bb.md. Frozen: a change needs
   the integrator (the owner of index.ts) and is made for both builders.

   1 unit = 1 classic pixel. X as on screen, Y up from the well's floor,
   the play plane is Z = 0: every brick's FRONT FACE lies in it, so each
   cell is the same 7 x 7 square of the screen as in the classic drawing.
   Depth goes away from the eye (Z below 0).
   ============================================================ */

export type Piece = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L'
export type Cell = readonly [number, number]

/** The game's own numbers and shapes, handed over by brickByBrickArt.ts: one copy of each. */
export interface Rules {
  readonly W: number; readonly H: number                                  // 192 x 144
  readonly COLS: number; readonly ROWS: number; readonly HIDDEN: number   // 10, 22, 2: rows 0 and 1 are never drawn
  readonly C: number; readonly BX: number; readonly BY: number            // 7; the visible well's top left: 61, 2
  readonly CLEAR_S: number                                                // 0.28: how long finished lines stay
  readonly ORDER: readonly Piece[]
  cellsOf(p: Piece, r: number): Cell[]                                    // cells of a piece in rotation r, in its box
}

/** One picture. Built by brickByBrickArt.ts; read-only for everyone else. */
export interface BrickFrame {
  readonly s: Readonly<BrickScene<Piece>>
  readonly skin: string
  /** This picture's colour of each piece, '#rrggbb'. Black Hole drifts in 60 steps (still with reduced motion). At most 157 different strings ever. */
  readonly pal: Readonly<Record<Piece, string>>
  readonly now: number                                // ms, for cosmetics only; 0 with reduced motion
  readonly calm: boolean                              // reduced motion
  readonly still: boolean                             // no run on: accumulate, then show
  /** The picture before a run: an empty well with one sample of every piece (SAMPLE), and no falling piece. */
  readonly samples: boolean
  readonly danger: boolean                            // the stack is in the top five rows: walls red, arrows lit
  /** Top out: rows from here down are grey stone, their gaps filled (ROWS when there is none). Already whole for reduced motion. */
  readonly grey: number
  /** Finished lines (s.clearing): 0 all lit, to 1 wiped away from the middle outwards. Stays 0 with reduced motion. */
  readonly wipe: number
}

/* ---- the camera: the same lens as Moonshot, and it never moves ---- */
export const FOV = 14, EYE_ROW = 72, DIST = 72 / Math.tan((7 * Math.PI) / 180)   // 586.41
export const FLOOR = 142                                                  // the screen row of the well's floor: BY + 20 rows
export const DEEP = 7                                                     // a brick is a cube: its back is at Z = -7
export const X = (x: number) => x, Y = (y: number) => FLOOR - y
/** The middle of a cell's front face. Row r counts the two hidden rows, as the board does. */
export const cellX = (c: number) => 61 + c * 7 + 3.5, cellY = (r: number) => FLOOR - (2 + (r - 2) * 7 + 3.5)
/** Move something to depth z without moving it on screen: scaled about the eye. For what must not shift against the 2D words. */
export function pin(o: THREE.Object3D, x: number, y: number, z: number, scale = 1) {
  const ex = 96, ey = FLOOR - EYE_ROW, k = 1 - z / DIST
  o.position.set(ex + (x - ex) * k, ey + (Y(y) - ey) * k, z); o.scale.setScalar(scale * k)
}

/* ---- where the small pieces go: classic pixels, as the 2D drawing puts them ---- */
export interface Slot { readonly cx: number; readonly cy: number; readonly s: 4 | 5 }
export const HOLD: Slot = { cx: 29, cy: 29, s: 5 }, HOLD_USED: Slot = { cx: 29, cy: 25, s: 5 }      // used: dimmed (0.45) and four rows up, 'USED' under it
export const NEXT: readonly Slot[] = [{ cx: 163, cy: 30, s: 5 }, { cx: 163, cy: 56, s: 4 }, { cx: 163, cy: 80, s: 4 }]
export const SAMPLE = (i: number): Slot => ({ cx: 61 + 8 + (i % 4) * 18, cy: 40 + Math.floor(i / 4) * 22, s: 5 })
/** The top left (screen pixels, y down) of cell [x, y] of a small piece, exactly as the classic mini() rounds it. `out` is filled and returned. */
export function miniAt(cells: readonly Cell[], slot: Slot, i: number, out: { x: number; y: number }) {
  let x0 = 9, x1 = 0, y0 = 9, y1 = 0
  for (const [x, y] of cells) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  out.x = Math.round(slot.cx - ((x1 - x0 + 1) * slot.s) / 2) + (cells[i][0] - x0) * slot.s
  out.y = Math.round(slot.cy - ((y1 - y0 + 1) * slot.s) / 2) + (cells[i][1] - y0) * slot.s
  return out
}

/* ---- where the 2D words go: each needs something dark and matt behind it in 3D. x, y, w, h in screen pixels ---- */
export const PANEL = {
  hold: { x: 7, y: 15, w: 45, h: 29 },               // the held piece; 'HOLD' is written above it, rows 5 to 10
  next: { x: 140, y: 15, w: 46, h: 83 },             // three pieces; 'NEXT' above, rows 5 to 10
  lines: { x: 5, y: 55, w: 48, h: 45 },              // 'LINES', the big number, and 'COMBO n' (rows 57 to 98)
  message: { x: 139, y: 109, w: 48, h: 31 },         // the callouts' screen: the 2D canvas draws its meter and words
  crew: { x: 6, y: 104, w: 46, h: 38 },              // free of words: the astronaut stands here, feet on row 142
} as const
/** The well: nothing but bricks, the ghost and the wipe may show inside it, in front of its dark back. */
export const WELL = { x: 61, y: 2, w: 70, h: 140 } as const
/** The classic walls: one pixel wide at x 59 and x 132, floor line at y 142; arrows beside the top five rows at x 54 to 57 and 134 to 137. */
export const WALLS = { left: 59, right: 132, floor: 142, arrowsLeft: 54, arrowsRight: 134, arrowRows: 5 } as const

/** What index.ts works out once per picture for all parts. */
export interface World {
  /** Contact shadow on the soil, in world units (Y up); past the tier's limit the first asked for are kept. */
  contact(x: number, y: number, z: number, r: number): void
  readonly contacts: { readonly count: number; readonly data: Float32Array }   // x, y, z, r for each; the ground reads it, and is updated last
  /** Ask for the one shared point light, in world units; the highest priority wins. strength is three's intensity (candela). Not on Low.
      `reach`: nothing farther away than this gets any of it (90 if left out). The Bonfire asks with a short one, so that none arrives at the rig. */
  light(priority: number, x: number, y: number, z: number, color: string, strength: number, reach?: number): void
  /** The colour as numbers, cached: never make a Color in update(). */
  tone(color: string): THREE.Color
}
export interface Kit {
  scene: THREE.Scene; mats: Materials; tier: Tier; rules: Rules; gl: THREE.WebGLRenderer
  /** maps made beforehand (gfx/premade.ts): ask it before drawing one, and tell it when one was drawn */
  maps: import('../../gfx/premade').Premade
  /** COZMC's marks (gfx/brand.ts): here the pixel infinity icon only, as a picture that may still be on its way */
  brand: import('../../gfx/brand').BrandArt
  /** call when something that was being fetched has come and the picture would now look different */
  again?: () => void
}
export interface Part {
  /** Resolves when what this part unpacks (ready-made maps) is there. index.ts waits for it before the first picture; never touch three after it. */
  readonly ready?: Promise<void>
  update(f: BrickFrame, w: World): void               // allocate nothing, create nothing, never Math.random
  /** Show one of everything this part can draw (all skins, lit and unlit) for the hidden warm-up picture. */
  showAll(): void
  dispose(): void                                     // its geometries and own materials; the kit's are not its own
  /** The canvas has another size on the page. Called from the renderer's resize(), never each picture: here a part may ask the page how large it is. */
  resize?(canvas: HTMLCanvasElement): void
}
export type CreatePart = (kit: Kit) => Part

/** Everything that is not ground, hills or sky goes through this once: subject layer, never receives a shadow. On High, subjects are drawn
    apart from the world and laid over it, so nothing on the world layer can ever stand in front of a subject. */
export function subject<T extends THREE.Object3D>(o: T, casts = true): T {
  o.traverse(m => { m.layers.set(LAYER.subject); m.castShadow = casts; m.receiveShadow = false })
  return o
}
