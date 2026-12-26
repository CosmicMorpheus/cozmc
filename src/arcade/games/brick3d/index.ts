import { Color, DirectionalLight, NoToneMapping, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, detailShaders, sheetsOf } from '../../gfx/bakes'
import { handOver, mark, whenSettled } from '../../gfx/compile'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { prepareEnvironment } from '../../gfx/env'
import { createMaterials } from '../../gfx/materials'
import { createPipeline } from '../../gfx/pipeline'
import { quiet } from '../../gfx/quiet'
import { cheapShadows } from '../../gfx/shadow'
import { backdropShaders } from '../moonshot3d/backdrop'
import { createBackdrop } from './backdrop'
import { createBricks } from './bricks'
import { type BrickFrame, type CreatePart, DIST, EYE_ROW, FLOOR, FOV, type Kit, type Part, type Piece, type Rules, type World } from './contract'
import { createCrew } from './crew'
import { createFx } from './fx'
import { createGhost } from './ghost'
import { createGround } from './ground'
import { createMinis } from './minis'
import { createRig } from './rig'

/* ============================================================
   BRICK BY BRICK IN 3D: the scene, the camera and the lights, and one
   picture of them per frame. It reads the game's state (BrickFrame) and
   changes nothing in it. The camera never moves: 1 unit = 1 classic
   pixel on the play plane Z = 0, Y up from the well's floor (contract.ts).
   Same sun, same lens and same passes as Moonshot.
   ============================================================ */

/** In the order they are updated. The ground is last: it reads the contact shadows the others asked for. */
const PARTS: readonly (readonly [string, CreatePart])[] = [
  ['backdrop', createBackdrop], ['rig', createRig], ['bricks', createBricks], ['ghost', createGhost], ['minis', createMinis],
  ['crew', createCrew], ['fx', createFx], ['ground', createGround],
]
const TO_SUN = new Vector3(-0.590, 0.735, 0.334).normalize(), SHADOW_BOX = 250

/** What the gallery (kit3d) uses to look at one part up close. The game never touches it. */
export interface Debug { camera: PerspectiveCamera; scene: Scene; renderer: WebGLRenderer; owned: Record<string, readonly { visible: boolean }[]>; before: (() => void) | null }

export function create(rules: Rules, o: BuildOptions): Renderer3D<BrickFrame> & { debug: Debug } {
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
  camera.position.set(rules.W / 2, FLOOR - EYE_ROW, DIST); camera.updateMatrixWorld()

  /* ---- lights: all of them always there, so nothing ever recompiles ---- */
  const sun = new DirectionalLight('#fff4e6', 4.0), earthshine = new DirectionalLight('#7fb8ff', 0.15), lamp = new PointLight('#ffffff', 0, 90, 2)
  sun.castShadow = true; sun.shadow.mapSize.set(tier.shadowMap, tier.shadowMap)
  sun.shadow.normalBias = 0.15; sun.shadow.bias = -0.0006
  sun.shadow.autoUpdate = false                                           // asked for picture by picture in shade()
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 600 })
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.camera.layers.enable(1)
  for (const l of [sun, earthshine, lamp]) { l.layers.enableAll(); scene.add(l) }
  scene.add(sun.target, earthshine.target)
  const middle = new Vector3(rules.W / 2, FLOOR / 2, 0)                   // the picture never moves, so neither does the shadow's box
  sun.target.position.copy(middle); sun.position.copy(middle).addScaledVector(TO_SUN, 300)
  earthshine.target.position.copy(middle); earthshine.position.set(middle.x + 200, middle.y + 160, -220)

  const pipeline = createPipeline(renderer, o.tier, { halfFloatOnly: o.halfFloatOnly })
  const parts: Part[] = [], junk: (() => void)[] = []
  const debug: Debug = { camera, scene, renderer, owned: {}, before: null }

  /* ---- what is worked out once per picture for every part ---- */
  const data = new Float32Array(tier.contacts * 4), contacts = { count: 0, data }
  let best = -Infinity
  const tones = new Map<string, Color>()                                  // bounded: BrickFrame.pal has at most 157 colours, the parts a few dozen
  const world: World = {
    contacts,
    contact(x, y, z, r) {
      const i = contacts.count
      if (i >= tier.contacts) return
      contacts.count++; data[i * 4] = x; data[i * 4 + 1] = y; data[i * 4 + 2] = z; data[i * 4 + 3] = r
    },
    light(priority, x, y, z, color, strength) {
      if (priority <= best || strength <= 0 || o.tier === 'low') return
      best = priority; lamp.position.set(x, y, z); lamp.color.copy(world.tone(color)); lamp.intensity = strength
    },
    tone(c) { let v = tones.get(c); if (!v) tones.set(c, v = new Color(c)); return v },
  }

  let step: Step = 0, cut = true, lastAt = 0, warm = false

  function look(f: BrickFrame) {
    contacts.count = 0; best = -Infinity; lamp.intensity = 0
    for (const p of parts) p.update(f, world)
  }
  function shade() {
    const on = tier.shadows && STEPS[step].shadows
    sun.shadow.intensity = on ? 1 : 0                                     // faded as well as frozen: an old shadow must not lie about
    sun.shadow.needsUpdate = !warm || on
  }

  const empty = Array.from({ length: rules.ROWS }, () => Array<Piece | null>(rules.COLS).fill(null))
  const pal = Object.fromEntries(rules.ORDER.map(p => [p, '#808080'])) as Record<Piece, string>
  const blank: BrickFrame = {
    s: { board: empty, clearing: [], clearT: 0, overT: 0, cur: null, ghostY: 0, hold: null, held: false, queue: [], lines: 0, combo: -1, pops: [] },
    skin: 'classic', pal, now: 0, calm: false, still: false, samples: true, danger: false, grey: rules.ROWS, wipe: 0,
  }

  return {
    debug,
    async warm(pause, tell) {
      const OF = PARTS.length + 9, WAIT = 4                               // WAIT: how many of those the wait for the graphics card counts as
      let done = 0, toldAt = 0
      /** Say what comes next, and let the page draw that before the work holds it up. */
      const say = async (what: string) => { if (tell) { toldAt = performance.now(); tell(done++, OF, what); await pause() } }
      /** Part of the way through what say() named. Told at most eight times a second. */
      const part = (k: number, what: string) => { const now = performance.now(); if (tell && now - toldAt > 120) { toldAt = now; tell(done - 1 + k, OF, what) } }
      const run = async (fn: () => void) => { quiet(fn); await pause() }  // quiet() round each slice, never across an await
      /* Hand each part's shaders to the graphics card as soon as the part exists, without waiting for them: a card that compiles in the background
         works on them while the next parts are made. With the scene's target bound: unbound, three prepares the wrong variants. */
      const early = () => { renderer.setRenderTarget(pipeline.targets[0]); renderer.compile(scene, camera); renderer.setRenderTarget(null) }
      const kit = { scene, tier, rules, gl: renderer } as { -readonly [K in keyof Kit]: Kit[K] }
      const unpacking: Promise<void>[] = []
      /* Let the graphics card finish the maps it was asked for before the next is asked of it: whatever comes next would otherwise wait for them with
         the page standing still. Asked without waiting; the page stays alive and its bar keeps moving. (As Moonshot does.) */
      const caughtUp = async (k: number, what: string) => {
        for (let n = 0, there = mark(o.gl, 30_000); ; n++) { await new Promise<void>(go => setTimeout(go, n ? 8 : 0)); await pause(); if (there()) break; part(k, what) }
      }
      let env!: ReturnType<ReturnType<typeof prepareEnvironment>>, details!: ReturnType<typeof bakeDetails>, paintEnv!: ReturnType<typeof prepareEnvironment>
      /* The shaders that draw the maps are known before anything exists: the light all round and its blurs, the surfaces, the hills, the sky and the
         Earth. They go to the graphics card in one batch, and nothing is drawn until they are finished: used sooner, each would hold the page until
         it is. These copies are kept until the last map is drawn. (The builder's suit needs none: crewMaps.ts.) */
      const spare: { dispose(): void }[] = [], unspare = () => { for (const m of spare.splice(0)) m.dispose() }
      junk.push(unspare)
      await say('light')
      await run(() => {
        const { sheets, bare } = backdropShaders(), all = [...detailShaders(), ...sheets]
        spare.push(...all, ...bare); handOver(renderer, all, bare); paintEnv = prepareEnvironment(renderer)
      })
      await whenSettled(renderer, pause, 20_000, (left, of) => part((0.9 * (of - left)) / of, 'light'))
      await run(() => { env = paintEnv(); junk.push(() => env.dispose()) })
      await caughtUp(0.95, 'light')
      await say('surfaces')
      await run(() => { details = bakeDetails(renderer, tier.textures); junk.push(() => Object.values(details).forEach(d => { d.normal.dispose(); d.orm.dispose() })) })
      await caughtUp(0.5, 'surfaces')
      await run(() => { const mats = kit.mats = createMaterials(env, details); junk.push(() => mats.dispose()) })
      for (const [name, make] of PARTS) { await say(name); await run(() => {
        const n = scene.children.length, made = make(kit)
        parts.push(made); debug.owned[name] = scene.children.slice(n)
        if (made.ready) unpacking.push(made.ready)
        early()
      }) }
      await say('shaders')
      await Promise.all(unpacking); await pause()                         // ready-made maps (the builder's suits): a few hundredths of a second
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(); parts.forEach(p => p.showAll()); cheapShadows(scene, o.tier === 'high' ? 0.95 : 1.15) })
      let compiled!: Promise<unknown>
      quiet(() => { renderer.setRenderTarget(pipeline.targets[0]); compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null) })
      // a computer's browser makes the shaders in the background: wait here, where the page stays alive and can say how far it is, not inside the first drawing
      await whenSettled(renderer, pause, 30_000, (left, of) => part((of - left) / of, 'shaders'))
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
        sheetsOf(details).rest(); unspare()                               // every map has been drawn by now
      })
      /* The graphics card takes its orders and carries them out in its own time: a slow one (or a processor standing in for one) may still be many
         seconds behind with the maps and pictures asked for above. The first real picture would wait for all of that with the page standing still, so
         wait for it here instead, where the page stays alive and can say so. Asked without holding anything up; a minute at most. (As Moonshot does.) */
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
      const now = performance.now(), gapMs = lastAt ? now - lastAt : 1000
      if (gapMs > 250) cut = true                                         // the camera never moves: only a long gap makes the last picture stale
      lastAt = now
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
