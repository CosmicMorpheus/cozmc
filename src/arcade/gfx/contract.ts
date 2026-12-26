import type * as THREE from 'three'

/* Shared by all three 3D games. Types and constants only: this file must never import three at run time. */
export type TierName = 'high' | 'medium' | 'low'
export interface Tier {
  maxW: number; maxH: number            // drawing-buffer cap (always 4:3)
  msaa: number                          // asked for; the pipeline clamps it to what RGBA16F supports
  layered: boolean                      // true: TAA, motion blur and separate subject layer
  shadowMap: number                     // square, texels
  shadows: boolean                      // false: LightShadow.intensity 0 and the map is not refreshed
  bloomLevels: number                   // 0 = off
  contacts: number                      // most contact shadows in the soil shader
  blurTaps: number
  textures: 256 | 512
  triangles: number; calls: number      // whole-frame ceilings, checked by tests
}
export const TIERS: Record<TierName, Tier> = {
  high:   { maxW: 1280, maxH: 960, msaa: 4, layered: true,  shadowMap: 1024, shadows: true,  bloomLevels: 4, contacts: 12, blurTaps: 8, textures: 512, triangles: 60_000, calls: 90 },
  medium: { maxW: 960,  maxH: 720, msaa: 4, layered: false, shadowMap: 512,  shadows: true,  bloomLevels: 2, contacts: 6,  blurTaps: 0, textures: 512, triangles: 24_000, calls: 60 },
  low:    { maxW: 640,  maxH: 480, msaa: 4, layered: false, shadowMap: 512,  shadows: false, bloomLevels: 0, contacts: 6,  blurTaps: 0, textures: 256, triangles: 14_000, calls: 45 },
}
/** Mid-run relief, in order. None of these compiles a shader or changes sample counts. */
export type Step = 0 | 1 | 2 | 3
export const STEPS: readonly { scale: number; bloom: boolean; blur: boolean; shadows: boolean }[] = [
  { scale: 1,    bloom: true,  blur: true,  shadows: true },
  { scale: 0.8,  bloom: true,  blur: true,  shadows: true },
  { scale: 0.65, bloom: true,  blur: false, shadows: true },
  { scale: 0.65, bloom: false, blur: false, shadows: false },
]
export const LAYER = { world: 0, subject: 1, sky: 2 } as const

/* ---------- stage.ts ---------- */
export type ViewState = 'loading' | '3d' | 'classic' | 'unavailable'
export interface BuildOptions {
  gl: WebGL2RenderingContext; canvas: HTMLCanvasElement; tier: TierName; halfFloatOnly: boolean
  /** true: warm() may leave for rest() what the first picture does not show. Otherwise warm() builds everything, and rest() finds nothing to do. */
  lazy?: boolean
  /** what the game says its first picture wears (Moonshot: the suit), so that only that one's maps are fetched before it */
  look?: string
  /** The picture would look different now though nothing in the game has changed (a map that was being fetched has come): where no run is on, the
      stage draws the waiting picture again. */
  again?: () => void
  /** true (a tier prepared beside the picture that is on, GfxHook.keep): the builder waits for the graphics card after every slice, and a run may begin
      between any two. So no slice may be long, on the page or on the card: what can be split is (the test pictures draw one thing at a time). */
  fine?: boolean
  /** with `fine`: await this before a slice whose orders may keep the graphics card for long (the first use of a shader), and give the slice at
      once when it resolves. The builder then knows that the card is busy until it has caught up, and can keep a run from beginning just then. */
  between?: () => Promise<void>
  /** for the tools, with `fine`: told how many ms of the page's own time each slice's work took */
  spent?: (ms: number) => void
  /** for the tools: maps made beforehand left out, spoilt or captured (premade.ts) */
  maps?: import('./premade').MapTest
}
/** What a game's lazy chunk returns. Every method is called inside quiet(). */
export interface Renderer3D<F> {
  /** Build and compile in slices; `pause` resolves when it is safe to go on (never during a run).
      `tell` is called as each slice begins: how many are done, how many there are, and what this one is. It must not touch three. */
  warm(pause: () => Promise<void>, tell?: Tell): Promise<void>
  /** What warm() left for later (BuildOptions.lazy) because the first picture does not need it: things met only in flight. The stage calls it once,
      after the first picture, and it builds on in slices while nothing else happens; render() must cope with a run that begins before it is over
      (by building what is missing in time, or at that moment). Tools that want everything built before 'ready' get it that way (GfxHook.lazy). */
  rest?(pause: () => Promise<void>, tell?: Tell): Promise<void>
  /** How many slices rest() still has to build (0 or left out: everything is built). While any are left, a run's pictures take longer. */
  readonly left?: number
  /** The last picture drawn showed a player who is only aiming: a late picture or two would cost the run nothing. Left out: never. */
  readonly aiming?: boolean
  render(frame: F): void
  resize(w: number, h: number): void                // drawing-buffer pixels, before STEPS scale
  setStep(step: Step): void
  readonly stats: { programs: number; calls: number; triangles: number }
  dispose(): void
}
export type Tell = (done: number, of: number, what: string) => void
/** `detail` of the 'cozmc:graphics-progress' event on the game's canvas while the state is 'loading', and of 'cozmc:graphics-rest' after the first
    picture while what is met only in flight is still being built (`what` is 'complete' when that is over). */
export interface Progress { done: number; of: number; what: string }
export interface Chunk<F, R> { create(rules: R, o: BuildOptions): Renderer3D<F> }
export interface View<F> {
  readonly state: ViewState
  /** Device pixels per logical pixel of the 2D canvas while 3D draws (3 to 5). */
  readonly k: number
  /** Call from start(): a run is about to begin, so pause all building. */
  begin(): void
  /** Call once per drawn picture. Says whether to draw it in 3D; the only place 2D and 3D are swapped. */
  frame(idle: boolean): boolean
  /** Draw in 3D and ready the 2D canvas for the overlay. False: it failed, the 2D canvas is reset and black, draw classic now. */
  render(frame: F): boolean
  /** Put the 3D picture under what is on the 2D canvas. Same task as render(). */
  flatten(): void
  command(name: string): void
  destroy(): void
}

/* ---------- env.ts, bakes.ts, materials.ts ---------- */
export type Detail = 'soil' | 'rock' | 'fabric' | 'metal' | 'foil' | 'skin' | 'bark'
export interface Baked { normal: THREE.Texture; orm: THREE.Texture }      // orm: r = occlusion, g = roughness, b = metalness (1)
export interface Surface {
  color: string; rough: number; metal?: number; detail?: Detail; normal?: number; repeat?: number
  emissive?: string; glow?: number                                        // glow = emissiveIntensity, at most 3
  vertexColors?: boolean; clearcoat?: number; iridescence?: number        // either of the last two makes it Physical
  world?: boolean                                                         // world layer: weak environment, receives the shadow map, not clipped
  side?: THREE.Side
}
export interface Materials {
  surface(s: Surface): THREE.MeshStandardMaterial                         // cached by value; call only while building
  glow(color: string, strength: number): THREE.MeshBasicMaterial          // additive, leaves alpha alone, no depth write
  flat(color: string, order: number): THREE.MeshBasicMaterial             // marks on the ground: no depth test
  dispose(): void
}

/* ---------- pipeline.ts ---------- */
export interface PassInput { calm: boolean; still: boolean; cut: boolean; gapMs: number }
export interface Pipeline {
  resize(w: number, h: number): void
  setStep(step: Step): void
  /** Draw one picture to the screen. `still`: 8 jittered world renders first. `cut`: forget TAA history. */
  render(scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, input: PassInput): void
  readonly targets: readonly THREE.WebGLRenderTarget[]                    // [scene target first], for compileAsync
  dispose(): void
}
export type CreatePipeline = (r: THREE.WebGLRenderer, tier: TierName, o: { halfFloatOnly: boolean }) => Pipeline
export type BakeEnvironment = (r: THREE.WebGLRenderer) => THREE.Texture   // a PMREM texture; caller disposes
export type BakeDetails = (r: THREE.WebGLRenderer, size: 256 | 512) => Record<Detail, Baked>
export type CreateMaterials = (env: THREE.Texture, details: Record<Detail, Baked>) => Materials
/** Private random stream around any synchronous call into three. */
export type Quiet = <T>(fn: () => T) => T
