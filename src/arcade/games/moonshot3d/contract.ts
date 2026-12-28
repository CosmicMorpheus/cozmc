import type * as THREE from 'three'
import type { Rules, Scene } from '../moonshotArt'
import { LAYER, type Materials, type Tier } from '../../gfx/contract'
import type { BrandArt } from '../../gfx/brand'
import type { Premade } from '../../gfx/premade'

/** One picture. Built by moonshotArt.ts; read-only for everyone else. */
export interface MoonFrame {
  readonly s: Readonly<Scene>
  readonly camX: number; readonly camY: number        // unrounded; camX already steadied for reduced motion
  readonly jx: number; readonly jy: number            // 0 with reduced motion
  /** The astronaut, or null while hidden. x is already steadied for reduced motion. */
  readonly hero: { x: number; y: number; sx: number; sy: number; vx: number; vy: number; look: 1 | -1 } | null
  readonly now: number                                // ms, for cosmetics only; 0 with reduced motion
  readonly still: boolean                             // no run on: accumulate, then show
}
export type Thing = Scene['objs'][number]

export const FOV = 14, EYE_ROW = 72, DIST = 72 / Math.tan((7 * Math.PI) / 180)   // 586.41
export const X = (x: number) => x, Y = (y: number) => 124 - y
/** Move something to depth z without moving it on screen: scaled about the eye. Used so the astronaut is never hidden. */
export function pin(o: THREE.Object3D, x: number, y: number, z: number, f: MoonFrame, scale = 1) {
  const ex = f.camX + 96 - f.jx, ey = 52 - f.camY + f.jy, k = 1 - z / DIST
  o.position.set(ex + (x - ex) * k, ey + (Y(y) - ey) * k, z); o.scale.setScalar(scale * k)
}

/** What index.ts works out once per picture for all parts. */
export interface World {
  readonly visible: readonly Thing[]                  // camX - 40 < x < camX + 232, as in classic
  readonly craters: readonly Thing[]                  // the visible ones, in x order
  /** Contact shadow for the soil shader, in world units (Y up); past the tier's limit the nearest to the astronaut are kept. */
  contact(x: number, y: number, z: number, r: number): void
  /** Everything asked for with contact() this picture: x, y, z, r for each. terrain.ts reads it, and is updated last. */
  readonly contacts: { readonly count: number; readonly data: Float32Array }
  /** Ask for the one shared point light, in world units (Y up); the highest priority wins. strength is three's intensity (candela). */
  light(priority: number, x: number, y: number, z: number, color: string, strength: number): void
}
export interface Kit {
  scene: THREE.Scene; mats: Materials; tier: Tier; rules: Rules; gl: THREE.WebGLRenderer
  /** maps made beforehand (gfx/premade.ts): ask it before drawing one, and tell it when one was drawn */
  maps: Premade
  /** COZMC's marks (gfx/brand.ts): the pixel infinity icon and the wordmark, as pictures that may still be on their way */
  brand: BrandArt
  /** the suit the first picture wears, where the game said */
  look?: string
  /** call when something that was being fetched has come and the picture would now look different */
  again?: () => void
}
export interface Part {
  update(f: MoonFrame, w: World): void                // allocate nothing, create nothing
  /** Show one of everything this part can draw (all skins, used and unused) for the hidden warm-up picture. */
  showAll(): void
  dispose(): void                                     // its geometries and own materials; the kit's are not its own
  /** The canvas has another size on the page. Called from the renderer's resize(), never each picture: here a part may ask the page how large it is. */
  resize?(canvas: HTMLCanvasElement): void
  /** What create() left of making its objects, where that takes long enough to hold the page: index.ts runs these first, one to a slice, in order.
      They draw nothing. update(), showAll() and `build` are not asked for before the last has run; dispose() may be. */
  readonly make?: readonly (() => void)[]
  /** What is left of building it, in pieces that each take a while where shaders are slow to make (its own maps, drawn on the graphics card).
      index.ts runs them one to a slice straight after create, in order, so the page can show progress between them. Nothing is drawn before the last. */
  readonly build?: readonly (() => void)[]
}
export type CreatePart = (kit: Kit) => Part

/** Everything that is not ground, hills or sky goes through this once: subject layer, casts a shadow, never receives one. */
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
