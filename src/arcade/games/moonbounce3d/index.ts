import { Color, DirectionalLight, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, sheetsOf } from '../../gfx/bakes'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { bakeEnvironment } from '../../gfx/env'
import { createMaterials } from '../../gfx/materials'
import { createPipeline } from '../../gfx/pipeline'
import { quiet } from '../../gfx/quiet'
import { cheapShadows } from '../../gfx/shadow'
import { createBackdrop } from './backdrop'
import { type BounceFrame, type BounceRules, type CreatePart, DIST, EYE, FOV, type Kit, NET, type Part, TO_SUN, type World } from './contract'
import { createFoes } from './foes'
import { createFx } from './fx'
import { createHero } from './hero'
import { createTerrain } from './terrain'
import { createTrampoline } from './trampoline'

/* ============================================================
   MOON BOUNCE IN 3D: the scene, the camera and the lights, and one
   picture of them per frame. It reads the game's state (BounceFrame)
   and changes nothing in it. The camera never moves but to shake:
   the whole court is always in the picture. Units and axes are in
   contract.ts. The engine (gfx/) is the one Moonshot uses.
   ============================================================ */

/** In the order they are updated. The trampoline and the soil are last: they read the contact shadows the others asked for. */
const PARTS: readonly (readonly [string, CreatePart])[] = [
  ['backdrop', createBackdrop], ['foes', createFoes], ['hero', createHero], ['fx', createFx], ['trampoline', createTrampoline], ['terrain', createTerrain],
]
const SUN = new Vector3(...TO_SUN).normalize(), SHADOW_BOX = 250

/** What the gallery (kit3d) uses to look at one part up close. The game never touches it. */
export interface Debug { camera: PerspectiveCamera; scene: Scene; renderer: WebGLRenderer; owned: Record<string, readonly { visible: boolean }[]>; before: (() => void) | null }

export function create(rules: BounceRules, o: BuildOptions): Renderer3D<BounceFrame> & { debug: Debug } {
  const tier = TIERS[o.tier]
  const renderer = new WebGLRenderer({ canvas: o.canvas, context: o.gl, alpha: false, depth: false, stencil: false, antialias: false })
  renderer.autoClear = false; renderer.toneMapping = NoToneMapping; renderer.localClippingEnabled = true; renderer.info.autoReset = false
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PCFShadowMap
  renderer.setPixelRatio(1)
  let broken = ''
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    broken ||= [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].filter(Boolean).join('\n') || 'a shader did not compile'
  }

  const scene = new Scene(), camera = new PerspectiveCamera(FOV, rules.W / rules.H, 300, 6000)
  camera.layers.enableAll()

  /* ---- lights: all of them always there, so nothing ever recompiles. The same sun as Moonshot's. ---- */
  const sun = new DirectionalLight('#fff4e6', 4.0), earthshine = new DirectionalLight('#7fb8ff', 0.15), lamp = new PointLight('#ffffff', 0, 45, 2)
  sun.castShadow = true; sun.shadow.mapSize.set(tier.shadowMap, tier.shadowMap)
  sun.shadow.normalBias = 0.15; sun.shadow.bias = -0.0006
  sun.shadow.autoUpdate = false                                           // asked for picture by picture in shade()
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 600 })
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.camera.layers.enable(1)
  for (const l of [sun, earthshine, lamp]) { l.layers.enableAll(); scene.add(l) }
  scene.add(sun.target, earthshine.target)
  // the court never scrolls, so the shadow's box never moves
  sun.target.position.set(EYE.x, 0, 0); sun.position.copy(sun.target.position).addScaledVector(SUN, 300)
  earthshine.target.position.copy(sun.target.position); earthshine.position.set(EYE.x + 200, 160, -220)

  const pipeline = createPipeline(renderer, o.tier, { halfFloatOnly: o.halfFloatOnly })
  const parts: Part[] = [], junk: (() => void)[] = []
  const debug: Debug = { camera, scene, renderer, owned: {}, before: null }

  /* ---- what is worked out once per picture for every part ---- */
  const data = new Float32Array(tier.contacts * 4), far = new Float64Array(tier.contacts)
  const contacts = { count: 0, data }
  let eyeX = 0, eyeY = 0, best = -Infinity
  const tones = new Map<string, Color>(), tone = (c: string) => { let v = tones.get(c); if (!v) tones.set(c, v = new Color(c)); return v }
  const world: World = {
    contacts,
    contact(x, y, z, r) {
      if (y - NET > 60) return                                            // too high up to darken anything
      const d = Math.hypot(x - eyeX, y - eyeY)
      let i = contacts.count
      if (i < tier.contacts) contacts.count++
      else {
        i = 0
        for (let j = 1; j < far.length; j++) if (far[j] > far[i]) i = j
        if (far[i] <= d) return
      }
      far[i] = d; data[i * 4] = x; data[i * 4 + 1] = y; data[i * 4 + 2] = z; data[i * 4 + 3] = r
    },
    light(priority, x, y, z, color, strength) {
      if (priority <= best || strength <= 0 || o.tier === 'low') return
      best = priority; lamp.position.set(x, y, z); lamp.color.copy(tone(color)); lamp.intensity = strength
    },
  }

  let step: Step = 0, cut = true, lastAt = 0, wasStill = true, warm = false

  function look(f: BounceFrame) {
    camera.position.set(EYE.x - f.jx, EYE.y + f.jy, DIST)
    camera.updateMatrixWorld()
    contacts.count = 0; best = -Infinity; lamp.intensity = 0
    eyeX = f.hero.x; eyeY = rules.GROUND - f.hero.y
    for (const p of parts) p.update(f, world)
  }
  function shade() {
    const on = tier.shadows && STEPS[step].shadows
    sun.shadow.intensity = on ? 1 : 0                                     // faded as well as frozen: an old shadow must not lie about
    sun.shadow.needsUpdate = !warm || on
  }

  const START = { x: rules.W / 2, y: rules.FLOOR - rules.R, vx: 0, vy: 0, look: 1, sx: 1, sy: 1 }
  const blank: BounceFrame = {
    v: { p: START, foes: [], pops: [], bits: [], trail: [], combo: 0, dying: false, dipX: rules.W / 2, dip: 0, skin: 'classic', dt: 1 / 60, jump: false, now: 0, ox: 0, oy: 0, ax: 0, tap: 0 },
    hero: START, dead: -1, killer: null, killerFace: 'under', cues: [], faces: [], jx: 0, jy: 0, now: 0, calm: false, still: false,
  }

  return {
    debug,
    async warm(pause, tell) {
      const OF = PARTS.length + 7
      let done = 0
      /** Say what comes next, and let the page draw that before the work holds it up. */
      let toldAt = 0
      const say = async (what: string) => { if (tell) { toldAt = performance.now(); tell(done++, OF, what); await pause() } }
      /** Part of the way through what say() named. Told at most eight times a second: each telling lets the page draw. */
      const part = (k: number, what: string) => { const now = performance.now(); if (tell && now - toldAt > 120) { toldAt = now; tell(done - 1 + k, OF, what) } }
      const run = async (fn: () => void) => { quiet(fn); await pause() }  // quiet() round each slice, never across an await
      /* Hand each part's shaders to the graphics card as soon as the part exists, without waiting for them. With the scene's target bound:
         unbound, three prepares the wrong variants. */
      const early = () => { renderer.setRenderTarget(pipeline.targets[0]); renderer.compile(scene, camera); renderer.setRenderTarget(null) }
      const kit = { scene, tier, rules, gl: renderer } as { -readonly [K in keyof Kit]: Kit[K] }
      let env!: ReturnType<typeof bakeEnvironment>, details!: ReturnType<typeof bakeDetails>
      await say('light')
      await run(() => { env = bakeEnvironment(renderer); junk.push(() => env.dispose()) })
      await say('surfaces')
      await run(() => { details = bakeDetails(renderer, tier.textures); junk.push(() => Object.values(details).forEach(d => { d.normal.dispose(); d.orm.dispose() })) })
      await run(() => { const mats = kit.mats = createMaterials(env, details); junk.push(() => mats.dispose()) })
      for (const [name, make] of PARTS) { await say(name); await run(() => {
        const n = scene.children.length
        parts.push(make(kit)); debug.owned[name] = scene.children.slice(n)
        early()
      }) }
      await say('shaders')
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(); parts.forEach(p => p.showAll()); cheapShadows(scene, o.tier === 'high' ? 0.95 : 1.15) })
      let compiled!: Promise<unknown>
      quiet(() => { renderer.setRenderTarget(pipeline.targets[0]); compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null) })
      await compiled; await pause()
      // one small hidden picture of everything, through every pass: this is what reaches the shadow and screen shaders
      const input = { calm: false, still: false, cut: true, gapMs: 16 }
      await say('picture')
      await run(() => pipeline.render(scene, camera, sun, input))
      await say('shadows')
      await run(() => { sun.shadow.needsUpdate = true; pipeline.render(scene, camera, sun, { ...input, cut: false }) })
      quiet(() => {
        const error = o.gl.getError()
        if (broken || (error && error !== o.gl.CONTEXT_LOST_WEBGL)) throw new Error(broken || `WebGL error ${error}`)
        renderer.debug.checkShaderErrors = false; warm = true; cut = true
        sheetsOf(details).rest()                                          // every map has been drawn by now
      })
      /* As in Moonshot: the graphics card carries its orders out in its own time, and a slow one may still be seconds behind with the maps and
         pictures asked for above. Wait for that here, where the page stays alive and can say so, not in front of the first real picture. */
      await say('finishing')
      {
        const gl = o.gl, mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), from = performance.now()
        gl.flush()
        for (let n = 1; mark && performance.now() - from < 60_000; n++) {
          await new Promise<void>(go => setTimeout(go, n < 4 ? 0 : 40)); await pause()
          if (gl.isContextLost() || gl.clientWaitSync(mark, 0, 0) !== gl.TIMEOUT_EXPIRED) break
          part(Math.min(0.95, (performance.now() - from) / 20_000), 'finishing')
        }
        if (mark && !gl.isContextLost()) gl.deleteSync(mark)
      }
      // what comes next is the first picture at its full size, which nothing can interrupt: say so first, and let the page draw that
      await say('first')
    },
    render(f) {
      const now = performance.now(), gapMs = lastAt ? now - lastAt : 1000
      if (gapMs > 250 || (wasStill && !f.still)) cut = true               // a run has begun, or the tab has come back
      lastAt = now; wasStill = f.still
      renderer.info.reset()
      look(f); shade(); debug.before?.()
      pipeline.render(scene, camera, sun, { calm: f.calm, still: f.still, cut, gapMs })
      cut = false
    },
    resize(w, h) { renderer.setSize(w, h, false); pipeline.resize(w, h); cut = true },
    setStep(s) { step = s; pipeline.setStep(s); cut = true },
    get stats() { const { programs, render } = renderer.info; return { programs: programs?.length ?? 0, calls: render.calls, triangles: render.triangles } },
    dispose() {
      parts.forEach(p => p.dispose()); junk.forEach(f => f()); pipeline.dispose(); sun.dispose(); earthshine.dispose(); lamp.dispose()
      renderer.dispose(); renderer.forceContextLoss()
    },
  }
}
