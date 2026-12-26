import { Color, DirectionalLight, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, sheetsOf } from '../../gfx/bakes'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { bakeEnvironment } from '../../gfx/env'
import { createMaterials } from '../../gfx/materials'
import { createPipeline } from '../../gfx/pipeline'
import { quiet } from '../../gfx/quiet'
import { cheapShadows } from '../../gfx/shadow'
import type { Rules } from '../moonshotArt'
import { createBackdrop } from './backdrop'
import { createCannon } from './cannon'
import { type CreatePart, DIST, EYE_ROW, FOV, type Kit, type MoonFrame, type Part, type Thing, type World } from './contract'
import { createFx } from './fx'
import { createHazards } from './hazards'
import { createHelpers } from './helpers'
import { createHero } from './hero'
import { createTerrain } from './terrain'

/* ============================================================
   MOONSHOT IN 3D: the scene, the camera and the lights, and one
   picture of them per frame. It reads the game's state (MoonFrame)
   and changes nothing in it. 1 unit = 1 classic pixel, Y up from the
   ground line, play plane Z = 0 (contract.ts).
   ============================================================ */

/** In the order they are updated. Terrain is last: it reads the contact shadows the others asked for. */
const PARTS: readonly (readonly [string, CreatePart])[] = [
  ['backdrop', createBackdrop], ['cannon', createCannon], ['helpers', createHelpers], ['hazards', createHazards],
  ['hero', createHero], ['fx', createFx], ['terrain', createTerrain],
]
const TO_SUN = new Vector3(-0.590, 0.735, 0.334).normalize(), SHADOW_BOX = 250

/** What the gallery (kit3d) uses to look at one part up close. The game never touches it. */
export interface Debug { camera: PerspectiveCamera; scene: Scene; renderer: WebGLRenderer; owned: Record<string, readonly { visible: boolean }[]>; before: (() => void) | null }

export function create(rules: Rules, o: BuildOptions): Renderer3D<MoonFrame> & { debug: Debug } {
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

  /* ---- lights: all of them always there, so nothing ever recompiles ---- */
  const sun = new DirectionalLight('#fff4e6', 4.0), earthshine = new DirectionalLight('#7fb8ff', 0.15), lamp = new PointLight('#ffffff', 0, 45, 2)
  sun.castShadow = true; sun.shadow.mapSize.set(tier.shadowMap, tier.shadowMap)
  sun.shadow.normalBias = 0.15; sun.shadow.bias = -0.0006
  sun.shadow.autoUpdate = false                                           // asked for picture by picture in shade()
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 600 })
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.camera.layers.enable(1)
  for (const l of [sun, earthshine, lamp]) { l.layers.enableAll(); scene.add(l) }
  scene.add(sun.target, earthshine.target)
  const across = new Vector3(0, 1, 0).cross(TO_SUN).normalize(), up = new Vector3().crossVectors(TO_SUN, across), texel = SHADOW_BOX / tier.shadowMap
  const middle = new Vector3()

  const pipeline = createPipeline(renderer, o.tier, { halfFloatOnly: o.halfFloatOnly })
  const parts: Part[] = [], junk: (() => void)[] = []
  const debug: Debug = { camera, scene, renderer, owned: {}, before: null }

  /* ---- what is worked out once per picture for every part ---- */
  const visible: Thing[] = [], craters: Thing[] = []
  const data = new Float32Array(tier.contacts * 4), far = new Float64Array(tier.contacts)
  const contacts = { count: 0, data }
  let eyeX = 0, eyeY = 0, best = -Infinity
  const tones = new Map<string, Color>(), tone = (c: string) => { let v = tones.get(c); if (!v) tones.set(c, v = new Color(c)); return v }
  const world: World = {
    visible, craters, contacts,
    contact(x, y, z, r) {
      if (y > 60) return                                                  // too high up to darken anything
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

  let step: Step = 0, cut = true, lastAt = 0, lastX = 0, lastY = 0, lastPhase = '', lastT = 0, warm = false

  function look(f: MoonFrame) {
    camera.position.set(f.camX + rules.W / 2 - f.jx, rules.GROUND - EYE_ROW - f.camY + f.jy, DIST)
    camera.updateMatrixWorld()
    visible.length = craters.length = 0
    for (const t of f.s.objs) if (t.x > f.camX - 40 && t.x < f.camX + rules.W + 40) { visible.push(t); if (t.kind === 'crater') craters.push(t) }
    contacts.count = 0; best = -Infinity; lamp.intensity = 0
    eyeX = f.hero ? f.hero.x : f.camX + rules.W / 2; eyeY = f.hero ? rules.GROUND - f.hero.y : 0
    for (const p of parts) p.update(f, world)
  }
  /** Keep the shadow's box round the picture, moved by whole texels so its edges never crawl. */
  function shade(f: MoonFrame) {
    middle.set(f.camX + rules.W / 2, 0, 0)
    const a = middle.dot(across), b = middle.dot(up)
    middle.addScaledVector(across, Math.round(a / texel) * texel - a).addScaledVector(up, Math.round(b / texel) * texel - b)
    sun.target.position.copy(middle); sun.position.copy(middle).addScaledVector(TO_SUN, 300)
    earthshine.target.position.copy(middle); earthshine.position.set(middle.x + 200, middle.y + 160, -220)
    const on = tier.shadows && STEPS[step].shadows
    sun.shadow.intensity = on ? 1 : 0                                     // faded as well as frozen: an old shadow must not lie about
    sun.shadow.needsUpdate = !warm || (on && f.camY >= -40)               // higher than that no ground is in the picture
  }

  const blank: MoonFrame = {
    s: { phase: 'aim', phaseT: 0, angle: 40, power: 0, p: { x: 34, y: 118, vx: 0, vy: 0, sx: 1, sy: 1 }, camX: 0, camY: 0, jx: 0, jy: 0, flash: 0, objs: [], hold: null, bits: [], pops: [], trail: [], skin: 'classic', metres: 0, bonus: 0, puffs: 3, calm: false },
    camX: 0, camY: 0, jx: 0, jy: 0, hero: null, now: 0, still: false,
  }

  return {
    debug,
    async warm(pause, tell) {
      const OF = PARTS.length + 10, WAIT = 4                              // WAIT: how many of those the wait for the graphics card counts as
      let done = 0
      /** Say what comes next, and let the page draw that before the work holds it up. */
      let toldAt = 0
      const say = async (what: string) => { if (tell) { toldAt = performance.now(); tell(done++, OF, what); await pause() } }
      /** Part of the way through what say() named. Told at most eight times a second: each telling lets the page draw, which a fast computer need not wait for. */
      const part = (k: number, what: string) => { const now = performance.now(); if (tell && now - toldAt > 120) { toldAt = now; tell(done - 1 + k, OF, what) } }
      const run = async (fn: () => void) => { quiet(fn); await pause() }  // quiet() round each slice, never across an await
      /* Hand each part's shaders to the graphics card as soon as the part exists, without waiting for them: a card that compiles in the background
         works on them while the next parts draw their maps. With the scene's target bound: unbound, three prepares the wrong variants. */
      const early = () => { renderer.setRenderTarget(pipeline.targets[0]); renderer.compile(scene, camera); renderer.setRenderTarget(null) }
      const kit = { scene, tier, rules, gl: renderer } as { -readonly [K in keyof Kit]: Kit[K] }
      let env!: ReturnType<typeof bakeEnvironment>, details!: ReturnType<typeof bakeDetails>
      await say('light')
      await run(() => { env = bakeEnvironment(renderer); junk.push(() => env.dispose()) })
      await say('surfaces')
      await run(() => { details = bakeDetails(renderer, tier.textures); junk.push(() => Object.values(details).forEach(d => { d.normal.dispose(); d.orm.dispose() })) })
      await run(() => { const mats = kit.mats = createMaterials(env, details); junk.push(() => mats.dispose()) })
      for (const [name, make] of PARTS) {
        await say(name)
        let made!: Part
        await run(() => { const n = scene.children.length; parts.push(made = make(kit)); debug.owned[name] = scene.children.slice(n); early() })
        const steps = made.build ?? []
        for (let i = 0; i < steps.length; i++) { part((i + 1) / (steps.length + 1), name); await run(steps[i]) }
      }
      await say('shaders')
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(blank); parts.forEach(p => p.showAll()); cheapShadows(scene, o.tier === 'high' ? 0.95 : 1.15) })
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
      /* The graphics card takes its orders and carries them out in its own time: a slow one (or a processor standing in for one) may still be many
         seconds behind with the maps and pictures asked for above. The first real picture would wait for all of that with the page standing still, so
         wait for it here instead, where the page stays alive and can say so. Asked without holding anything up; a minute at most. */
      await say('finishing')
      {
        const gl = o.gl, mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), from = performance.now()
        gl.flush()
        for (let n = 1; mark && performance.now() - from < 60_000; n++) {
          await new Promise<void>(go => setTimeout(go, n < 4 ? 0 : 40)); await pause()
          if (gl.isContextLost() || gl.clientWaitSync(mark, 0, 0) !== gl.TIMEOUT_EXPIRED) break
          part((WAIT - 0.02) * (1 - Math.exp(-(performance.now() - from) / 9000)), 'finishing')    // nobody knows how long: it always creeps on, never arrives
        }
        if (mark && !gl.isContextLost()) gl.deleteSync(mark)
        done += WAIT - 1
      }
      // what comes next is the first picture at its full size, which nothing can interrupt: say so first, and let the page draw that
      await say('first')
    },
    render(f) {
      const now = performance.now(), gapMs = lastAt ? now - lastAt : 1000, { phase, phaseT } = f.s
      if (gapMs > 250 || Math.hypot(f.camX - lastX, f.camY - lastY) > 64 || (phase === 'aim' && (lastPhase !== 'aim' || phaseT < lastT))) cut = true
      lastAt = now; lastX = f.camX; lastY = f.camY; lastPhase = phase; lastT = phaseT
      renderer.info.reset()
      look(f); shade(f); debug.before?.()
      pipeline.render(scene, camera, sun, { calm: f.s.calm, still: f.still, cut, gapMs })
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
