import type * as THREE from 'three'
import type { Cue, Face, FoeView, Player, View } from '../moonBounceArt'
import type { Kind } from '../space'
import { LAYER, type Materials, type Tier } from '../../gfx/contract'
import type { BrandArt } from '../../gfx/brand'
import type { Premade } from '../../gfx/premade'

/* ============================================================
   MOON BOUNCE IN 3D: what its files agree on. Frozen: a change
   needs both builders. Types and plain numbers only; this file
   never imports three at run time.

   1 unit = 1 classic pixel. X = x. Y is up from the SOIL (classic
   row 134): Y = 134 - y. The net rests at Y = NET (row 128). The
   game is played on the plane Z = 0; +Z is towards the eye.
   Shared materials cut everything that is not "world" off below
   Y = 0, which is the soil here, so the trampoline's legs show.
   ============================================================ */

/** What stage() is given as the game's rules. `stars` are the 45 the game drew for this visit (x, y in classic pixels; z 2 = bright). */
export interface BounceRules {
  readonly W: 192; readonly H: 144; readonly FLOOR: 128; readonly GROUND: 134; readonly R: 6
  readonly stars: readonly { x: number; y: number; z: number }[]
}

/** One picture. Built by moonBounceArt.ts; read-only for everyone else. */
export interface BounceFrame {
  /** The game's own view: p, foes, pops, bits, trail, combo, dying, dipX, dip, skin, dt, jump, ax, tap. Use the fields below for now, ox and oy. */
  readonly v: Readonly<View>
  /** The astronaut: the game's own object (x, y, vx, vy in classic pixels and pixels a second, y down; look; sx, sy the game's squash). Never null. */
  readonly hero: Readonly<Player>
  /** -1 while alive. After the hit: seconds since it, at most 0.9 (the run ends there). 0.9 at once with reduced motion. Classic hides the astronaut then. */
  readonly dead: number
  /** What ended the run (one of v.foes), with the side it was met on; null while alive or if it has gone. */
  readonly killer: Readonly<FoeView> | null; readonly killerFace: Face
  /** For v.foes[i]: what the present course leads to, as the 2D marks show it (already steadied). Nothing after the hit. Longer than v.foes at times: read by index. */
  readonly cues: readonly (Cue | null)[]; readonly faces: readonly Face[]
  /** The shake, in classic pixels: the camera has already moved. 0 with reduced motion. */
  readonly jx: number; readonly jy: number
  /** ms, for cosmetics only; 0 with reduced motion and on the picture before a run. */
  readonly now: number
  /** Reduced motion: calm poses, no blinking, bobbing, sparks or tumbling. */
  readonly calm: boolean
  /** No run on (before the first, or the last picture of one): accumulate, then show. */
  readonly still: boolean
}

/* ---------- the picture's geometry ---------- */
export const W = 192, H = 144, FLOOR = 128, GROUND = 134, R = 6
export const FOV = 14, EYE_ROW = 72, DIST = 72 / Math.tan((7 * Math.PI) / 180)   // 586.41: the same lens as Moonshot
export const X = (x: number) => x, Y = (y: number) => GROUND - y
/** The net at rest, in world Y. */
export const NET = GROUND - FLOOR                                         // 6
/** The eye when nothing shakes. */
export const EYE = { x: W / 2, y: GROUND - EYE_ROW } as const             // (96, 62)
/** Towards the sun: Moonshot's, which the astronaut's visor and the shared surroundings also assume. */
export const TO_SUN = [-0.590, 0.735, 0.334] as const

/** The membrane: from NET_BACK to NET_FRONT in Z, and well past both screen edges in X (the astronaut leaves on one side and comes back on the other). */
export const NET_FRONT = 6, NET_BACK = -16, NET_X0 = -40, NET_X1 = W + 40
/** How far the net is pressed down at x, in units, exactly as the game has it but not rounded: both the membrane and the boots use this. */
export const sag = (x: number, dipX: number, dip: number) => { const d = Math.max(0, 1 - Math.abs(x - dipX) / 26); return dip * d * d }
/** How deep the net is DRAWN where the game has pressed it `dip` down: about half, 3 at most. The game's own dip would take the boots out of sight
    behind the front rail at every landing; the game itself is not asked and does not change. */
export const shown = (dip: number) => Math.min(3, dip * 0.5)
/** World Y of the membrane's top at x. */
export const netY = (x: number, dipX: number, dip: number) => NET - sag(x, dipX, dip)

/* ---------- what the game tests (never change; the pictures must match these on screen) ---------- */
/** Each alien is a box this wide and high about its (x, y). Its top, y - h / 2, is what can be landed on. */
export const SIZE: Readonly<Record<Kind, readonly [w: number, h: number]>> = { ufo: [14, 8], alien: [11, 11], probe: [12, 8], octo: [13, 10] }
/** The astronaut against an alien: a box BOX to each side of (x, y). Against the net: its lowest point is R below y. Leaves at x < -R, returns at W + R. */
export const BOX = R - 2, WRAP = W + 2 * R
/** The astronaut is the Moonshot suit at this size, so that the WHOLE figure is the game's ball (DESIGN-mb.md, "The astronaut"). */
export const HERO_SCALE = 0.44
/** A stomped alien falls behind the trampoline: it is moved back to this depth within 0.2 s (with pin(), so it does not move on screen). */
export const DEAD_Z = -19

/** Move something to depth z without moving it on screen: scaled about the eye. */
export function pin(o: THREE.Object3D, x: number, y: number, z: number, f: BounceFrame, scale = 1) {
  const ex = EYE.x - f.jx, ey = EYE.y + f.jy, k = 1 - z / DIST
  o.position.set(ex + (x - ex) * k, ey + (Y(y) - ey) * k, z); o.scale.setScalar(scale * k)
}

/** What index.ts works out once per picture for all parts. */
export interface World {
  /** Contact shadow, in world units (Y up): something of radius r is at (x, y, z). The membrane and the soil darken under it. Things more than 60 above the net are ignored; past the tier's limit the nearest to the astronaut are kept. */
  contact(x: number, y: number, z: number, r: number): void
  /** Everything asked for with contact() this picture: x, y, z, r for each. trampoline.ts and terrain.ts read it, and are updated last. */
  readonly contacts: { readonly count: number; readonly data: Float32Array }
  /** Ask for the one shared point light, in world units (Y up); the highest priority wins. strength is three's intensity (candela). Nothing on Low. */
  light(priority: number, x: number, y: number, z: number, color: string, strength: number): void
}
export interface Kit {
  scene: THREE.Scene; mats: Materials; tier: Tier; rules: BounceRules; gl: THREE.WebGLRenderer
  /** maps made beforehand (gfx/premade.ts): ask it before drawing one, and tell it when one was drawn */
  maps: Premade
  /** COZMC's marks (gfx/brand.ts): the pixel infinity icon, for the plates and for the suit's shoulder patch */
  brand: BrandArt
  /** the suit the first picture wears, where the game said */
  look?: string
  /** call when something that was being fetched has come and the picture would now look different */
  again?: () => void
}
export interface Part {
  update(f: BounceFrame, w: World): void              // allocate nothing, create nothing
  /** Show one of everything this part can draw (all skins, all aliens alive and stomped, every effect) inside the picture, for the hidden warm-up picture. */
  showAll(): void
  dispose(): void                                     // its geometries and own materials; the kit's are not its own
  /** The canvas has another size on the page. Called from the renderer's resize(), never each picture: here a part may ask the page how large it is. */
  resize?(canvas: HTMLCanvasElement): void
  /** As in Moonshot (moonshot3d/contract.ts): what create() left of making its objects, and of drawing its maps, one piece to a slice. No part here has any yet. */
  readonly make?: readonly (() => void)[]
  readonly build?: readonly (() => void)[]
}
export type CreatePart = (kit: Kit) => Part

/** Everything that is not soil, hills or sky goes through this once: subject layer, casts a shadow, never receives one. */
export function subject<T extends THREE.Object3D>(o: T, casts = true): T {
  o.traverse(m => { m.layers.set(LAYER.subject); m.castShadow = casts; m.receiveShadow = false })
  return o
}
/** `n` ready-made objects, handed out afresh for each picture: start(), take() for each one needed, finish() hides the rest. */
export function pool<T extends THREE.Object3D>(n: number, make: (i: number) => T, scene: THREE.Scene) {
  const all = Array.from({ length: n }, (_, i) => { const o = make(i); o.visible = false; scene.add(o); return o })
  let used = 0
  return {
    all: all as readonly T[],
    start() { used = 0 },
    take(): T | undefined { const o = all[used]; if (o) { used++; o.visible = true } return o },
    finish() { for (let i = used; i < n; i++) all[i].visible = false },
  }
}
