import { Color, DirectionalLight, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, sheetsOf } from '../../gfx/bakes'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { settled, whenSettled } from '../../gfx/compile'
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
/** Never in the picture while the player aims: nothing stands in the first 200 units of the course, and the effects begin with the shot. These are
    built after the first picture (Renderer3D.rest), so that the first picture needs half the shaders and none of the hazards' maps. */
const LATER: ReadonlySet<string> = new Set(['helpers', 'hazards', 'fx'])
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
  const parts: Part[] = [], junk: (() => void)[] = []                     // parts: those that are built, in the order of PARTS
  const slots: (Part | undefined)[] = PARTS.map(() => undefined)
  const join = (i: number, p: Part) => { slots[i] = p; parts.length = 0; for (const q of slots) if (q) parts.push(q) }
  /** What is left to build after the first picture, a slice at a time. A slice answers false while it waits for the graphics card (asked, never
      waited for), unless told to hurry: then it goes on at once, and the page stands still for as long as the card needs. */
  const todo: ((hurry: boolean) => boolean | void)[] = []
  const more = (hurry: boolean) => { const next = todo.shift(); if (next && next(hurry) === false) todo.unshift(next); return todo.length === 0 }
  let telling: ((done: number, of: number, what: string) => void) | undefined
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
      const first = PARTS.map((p, i) => [i, ...p] as const).filter(p => !LATER.has(p[1])), late = PARTS.map((p, i) => [i, ...p] as const).filter(p => LATER.has(p[1]))
      const OF = first.length + 10, WAIT = 4, cell = o.tier === 'high' ? 0.95 : 1.15     // WAIT: how many of those the wait for the graphics card counts as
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
      for (const [i, name, make] of first) {
        await say(name)
        let made!: Part
        await run(() => { const n = scene.children.length; join(i, made = make(kit)); debug.owned[name] = scene.children.slice(n); early() })
        const steps = made.build ?? []
        // its maps are drawn with shaders handed over a moment ago: wait for those here, where the page stays alive, not inside the first drawing
        if (steps.length) await whenSettled(renderer, pause, 20_000, (left, of) => part((0.5 * (of - left)) / of / (steps.length + 1), name))
        for (let i = 0; i < steps.length; i++) { part((i + 1) / (steps.length + 1), name); await run(steps[i]) }
      }
      await say('shaders')
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(blank); parts.forEach(p => p.showAll()); cheapShadows(scene, cell) })
      let compiled!: Promise<unknown>
      quiet(() => { renderer.setRenderTarget(pipeline.targets[0]); compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null) })
      await whenSettled(renderer, pause, 30_000, (left, of) => part((of - left) / of, 'shaders'))      // the same wait, with the page told how far it is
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
      })

      /* ---- what the first picture does not show: queued here, built by rest() and render() ---- */
      const kids: Object3D[] = [], was: boolean[] = [], shown: boolean[] = [], made: (readonly [number, Part])[] = []
      const check = () => {
        const error = o.gl.getError()
        if (broken || (error && error !== o.gl.CONTEXT_LOST_WEBGL)) throw new Error(broken || `WebGL error ${error}`)
      }
      late.forEach(([i, name, make], k) => todo.push(() => {
        telling?.(k, late.length + 1, name)
        const n = scene.children.length, p = make(kit), mine = scene.children.slice(n)
        made.push([i, p]); debug.owned[name] = mine
        // in the scene, where their shaders are prepared with its lights, but not in the picture before those are finished
        for (const m of mine) { kids.push(m); was.push(m.visible); m.visible = false }
        renderer.debug.checkShaderErrors = true                           // a shader that fails while a map is drawn must not go unnoticed
        early()
        const steps = (p.build ?? []).map(step => () => { step() })
        if (steps.length) todo.unshift(hurry => hurry || settled(renderer), ...steps)
      }))
      todo.push(() => {
        telling?.(late.length, late.length + 1, 'shaders')
        kids.forEach((m, i) => { m.visible = was[i] })
        for (const [, p] of made) p.showAll()
        cheapShadows({ traverse: fn => kids.forEach(m => m.traverse(fn)) }, cell)
        early()
        kids.forEach((m, i) => { shown[i] = m.visible; m.visible = false })
      }, hurry => hurry || settled(renderer), () => {
        /* One small hidden picture with all of it showing, as warm() draws for the rest: this reaches the shadow shaders and puts every shape and
           map on the graphics card, so that nothing is left for the middle of a flight. Into a corner of the scene's own target, so nothing is made. */
        const to = pipeline.targets[0], view = to.viewport.clone()
        kids.forEach((m, i) => { m.visible = shown[i] })
        camera.position.set(rules.W / 2, rules.GROUND - EYE_ROW, DIST); camera.updateMatrixWorld(); camera.layers.enableAll()
        shade(blank); sun.shadow.needsUpdate = true
        to.viewport.set(0, 0, Math.min(64, to.width), Math.min(48, to.height))
        renderer.setRenderTarget(to); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null)
        to.viewport.copy(view)
        check()
        renderer.debug.checkShaderErrors = false
        for (const [i, p] of made) join(i, p)                             // from the next picture on they are updated, which puts away what was shown
        cut = true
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
    async rest(pause, tell) {
      telling = tell
      while (todo.length) {
        const n = todo.length
        quiet(() => more(false))
        if (todo.length === n) await new Promise<void>(go => setTimeout(go, 8))     // waiting for the graphics card
        await pause()
      }
    },
    render(f) {
      const now = performance.now(), gapMs = lastAt ? now - lastAt : 1000, { phase, phaseT } = f.s
      if (gapMs > 250 || Math.hypot(f.camX - lastX, f.camY - lastY) > 64 || (phase === 'aim' && (lastPhase !== 'aim' || phaseT < lastT))) cut = true
      lastAt = now; lastX = f.camX; lastY = f.camY; lastPhase = phase; lastT = phaseT
      renderer.info.reset()
      // the shot has gone off before everything it may meet was built: build the rest now, whatever it takes, so that nothing in its way is unseen
      if (todo.length && phase !== 'aim' && phase !== 'power') while (!more(true)) { /* all of it */ }
      look(f); shade(f); debug.before?.()
      pipeline.render(scene, camera, sun, { calm: f.s.calm, still: f.still, cut, gapMs })
      cut = false
      if (todo.length && !f.still) more(false)                             // while the player aims: one slice after each picture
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
