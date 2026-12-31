import { Color, DirectionalLight, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, detailShaders, detailsPremade, sheetsOf } from '../../gfx/bakes'
import { loadBrandArt } from '../../gfx/brand'
import { handOver, mark, whenSettled } from '../../gfx/compile'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { prepareEnvironment } from '../../gfx/env'
import { createMaterials } from '../../gfx/materials'
import { NIGHT } from '../../gfx/night'
import { createPipeline } from '../../gfx/pipeline'
import { quiet } from '../../gfx/quiet'
import { createPremade, type MapList } from '../../gfx/premade'
import { cheapShadows, earlyShadows } from '../../gfx/shadow'
import { backdropShaders } from '../moonshot3d/backdrop'
import { createBackdrop, skyTier } from './backdrop'
import { createBricks } from './bricks'
import { type BrickFrame, type CreatePart, DIST, EYE_ROW, FLOOR, FOV, type Kit, type Part, type Piece, type Rules, type World } from './contract'
import { createCrew } from './crew'
import { createFx } from './fx'
import { createGhost } from './ghost'
import { createGround } from './ground'
import { createMinis } from './minis'
import list from './premade/maps.json'
import { createRig } from './rig'
import { createSite } from './site'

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
  ['crew', createCrew], ['site', createSite], ['fx', createFx], ['ground', createGround],
]
/* Every map made beforehand (scripts/arcade-3d/prebake.mjs wrote the list and the pictures): the light all round, the surfaces, the hills, the sky, the Earth
   and the ground. For the site each picture is a file of its own beside this code; a page built as one file carries them inside itself. A map
   whose picture is missing or does not decode is drawn as it always was (gfx/premade.ts). The builder's suit has its own sheets (crewMaps.ts). */
const PICTURES = import.meta.glob<string>('./premade/*.webp', { query: '?url', import: 'default', eager: true })
const URLS: Record<string, string> = Object.fromEntries(Object.entries(PICTURES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]))
/** How long (ms) the site waits for the pictures. Where they haven't come by then the original picture stays for this visit (Premade.late); on the next one
    the browser has them. */
const FETCH = 15_000
/** How far the one shared lamp's light goes, unless who asks says otherwise. */
const REACH = 90
const TO_SUN = new Vector3(-0.590, 0.735, 0.334).normalize(), SHADOW_BOX = 250

/** What the picture tools use to look at one part up close. The game never touches it. */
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
  const sun = new DirectionalLight(NIGHT.key, NIGHT.keyLight), backLight = new DirectionalLight(NIGHT.back, NIGHT.backLight), lamp = new PointLight('#ffffff', 0, REACH, 2)
  sun.castShadow = true; sun.shadow.mapSize.set(tier.shadowMap, tier.shadowMap)
  sun.shadow.normalBias = 0.15; sun.shadow.bias = -0.0006
  sun.shadow.autoUpdate = false                                           // asked for picture by picture in shade()
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 600 })
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.camera.layers.enable(1)
  for (const l of [sun, backLight, lamp]) { l.layers.enableAll(); scene.add(l) }
  scene.add(sun.target, backLight.target)
  const middle = new Vector3(rules.W / 2, FLOOR / 2, 0)                   // the picture never moves, so neither does the shadow's box
  sun.target.position.copy(middle); sun.position.copy(middle).addScaledVector(TO_SUN, 300)
  backLight.target.position.copy(middle); backLight.position.set(middle.x + 200, middle.y + 160, -220)

  const pipeline = createPipeline(renderer, o.tier, { halfFloatOnly: o.halfFloatOnly })
  const maps = createPremade(list as unknown as MapList, URLS, o.tier, o.maps)
  /* COZMC's pixel infinity icon, for the sign at the builder's side: one small picture, fetched from the site itself beside the maps. Until it has
     come (or if it never does) that is a plain black board. */
  const brand = loadBrandArt(tier, ['icon'], () => o.again?.())
  const parts: Part[] = [], junk: (() => void)[] = [() => maps.dispose(), () => brand.dispose()]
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
    light(priority, x, y, z, color, strength, reach = REACH) {
      if (priority <= best || strength <= 0 || o.tier === 'low') return
      best = priority; lamp.position.set(x, y, z); lamp.color.copy(world.tone(color)); lamp.intensity = strength; lamp.distance = reach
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
    async warm(pause, heard) {
      /* (BuildOptions.fine) How far it is, by time rather than by steps, as well as that can be known beforehand: where the graphics card is slow
         three quarters of the time go into the first use of each shader (below), and the builder guesses from this how long is left. (As Moonshot does.) */
      let stretch = 0, firsts = 0
      const tell: typeof heard = o.fine && heard ? (d, _of, what) => heard(stretch === 0 ? 0.2 * Math.min(1, d / (PARTS.length + 2)) : stretch === 1 ? 0.2 + 0.75 * firsts : 0.97, 1, what) : heard
      const fine = o.fine === true, cell = o.tier === 'high' ? 0.95 : 1.15
      const OF = PARTS.length + 9, WAIT = 4                               // WAIT: how many of those the wait for the graphics card counts as
      let done = 0, toldAt = 0
      /** Say what comes next, and let the page draw that before the work holds it up. */
      const say = async (what: string) => { if (tell) { toldAt = performance.now(); tell(done++, OF, what); await pause() } }
      /** Part of the way through what say() named. Told at most eight times a second. */
      const part = (k: number, what: string) => { const now = performance.now(); if (tell && now - toldAt > 120) { toldAt = now; tell(done - 1 + k, OF, what) } }
      const run = async (fn: () => void) => {                             // quiet() round each slice, never across an await
        if (o.spent) { const from = performance.now(); quiet(fn); o.spent(performance.now() - from) } else quiet(fn)
        await pause()
      }
      /* Hand shaders to the graphics card as soon as what wears them exists, without waiting for them: a card that compiles in the background
         works on them while the next parts are made. With the scene's target bound: unbound, three prepares the wrong variants.
         `roots`: only these newcomers (which bring no lights), with the scene's lights; left out, everything in the scene. */
      const early = (roots?: readonly Object3D[]) => {
        renderer.setRenderTarget(pipeline.targets[0])
        if (roots) for (const m of roots) renderer.compile(m, camera, scene); else renderer.compile(scene, camera)
        renderer.setRenderTarget(null)
      }
      const kit = { scene, tier, rules, gl: renderer, maps, brand, again: o.again } as { -readonly [K in keyof Kit]: Kit[K] }
      const unpacking: Promise<void>[] = []
      /* Let the graphics card finish the maps it was asked for before the next is asked of it: whatever comes next would otherwise wait for them with
         the page standing still. Asked without waiting; the page stays alive and its bar keeps moving. (As Moonshot does.) */
      const caughtUp = async (k: number, what: string) => {
        for (let n = 0, there = mark(o.gl, 30_000); ; n++) { await new Promise<void>(go => setTimeout(go, n ? 8 : 0)); await pause(); if (there()) break; part(k, what) }
      }
      let env!: ReturnType<ReturnType<typeof prepareEnvironment>>, details!: ReturnType<typeof bakeDetails>, paintEnv!: ReturnType<typeof prepareEnvironment>
      /* The shaders that draw the maps are known before anything exists: the light all round and its blurs, the surfaces, the hills, the sky and the
         Earth. Those whose map is not waiting as a picture go to the graphics card in one batch, and nothing is drawn until they are finished: used
         sooner, each would hold the page until it is. These copies are kept until the last map is drawn. (The builder's suit needs none: crewMaps.ts.) */
      const spare: { dispose(): void }[] = [], unspare = () => { for (const m of spare.splice(0)) m.dispose() }
      junk.push(unspare)
      await say('light')
      /* The maps made beforehand are fetched and decoded now, off the page's own thread and all at once. The site (a lazy start) waits only so long, and
         never draws a map that hasn't come (Premade.late says why). A page that wants everything built first (the tools, the one-file preview) waits
         for all of it. */
      const fetched = Promise.all([maps.load(() => true), brand.ready])
      await (o.lazy === true ? Promise.race([fetched, new Promise<void>(go => setTimeout(go, FETCH))]) : fetched)
      if (o.lazy === true && maps.late(() => true)) throw new Error('the pictures of the maps did not come in time')
      await pause()
      await run(() => {
        const { sheets, bare } = backdropShaders(maps, skyTier(tier)), all = [...maps.shaders(), ...(detailsPremade(maps, tier.textures) ? [] : detailShaders()), ...sheets]
        spare.push(...all, ...bare); handOver(renderer, all, bare); paintEnv = prepareEnvironment(renderer, maps)
      })
      await whenSettled(renderer, pause, 20_000, (left, of) => part((0.9 * (of - left)) / of, 'light'))
      await run(() => { env = paintEnv(); junk.push(() => env.dispose()) })
      await caughtUp(0.95, 'light')
      await say('surfaces')
      await run(() => { details = bakeDetails(renderer, tier.textures, maps); junk.push(() => Object.values(details).forEach(d => { d.normal.dispose(); d.orm.dispose() })) })
      await caughtUp(0.5, 'surfaces')
      await run(() => { const mats = kit.mats = createMaterials(env, details); junk.push(() => mats.dispose()) })
      for (const [name, make] of PARTS) {
        await say(name)
        let made!: Part
        const n = scene.children.length
        if (fine) {                                                       // making it, and handing over each of its shaders, are slices of their own
          await run(() => { made = make(kit) })
          for (const m of scene.children.slice(n)) await run(() => early([m]))
          await caughtUp(0.5, name)                                       // a map it copied from a picture, or drew
        } else await run(() => { made = make(kit); early() })
        quiet(() => { parts.push(made); debug.owned[name] = scene.children.slice(n) })
        if (made.ready) unpacking.push(made.ready)
      }
      await say('shaders')
      await Promise.all(unpacking); await pause()                         // ready-made maps (the builder's suits): a few hundredths of a second
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(); parts.forEach(p => p.showAll()); cheapShadows(scene, cell) })
      let compiled!: Promise<unknown>, shadowsDrawn!: () => void
      quiet(() => {
        renderer.setRenderTarget(pipeline.targets[0])
        shadowsDrawn = earlyShadows(renderer, scene, camera)              // the shadow pass's own shaders: three would make them inside the test picture
        junk.push(shadowsDrawn)
        compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null)
      })
      // a computer's browser makes the shaders in the background: wait here, where the page stays alive and can say how far it is, not inside the first drawing
      await whenSettled(renderer, pause, 30_000, (left, of) => part((of - left) / of, 'shaders'))
      await compiled; await pause()
      /* (BuildOptions.fine: a tier prepared beside the picture that is on) The test picture below uses every shader and every map for the first time,
         and the graphics card pays for each first use: in one piece that is a second or two on a processor standing in for a card, with whatever else
         is asked of it (a run's pictures) waiting behind. So draw the things one at a time first, and wait after each: little is then left. (As Moonshot does.) */
      if (fine) {
        const draws: Object3D[] = [], seen = new Set<string>()
        // one of each kind is enough: what costs is the first use of a shader and of its maps, and a second thing that wears the same costs nothing more
        scene.traverse(m => {
          const k = m as unknown as { isMesh?: boolean; isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; isSkinnedMesh?: boolean; visible: boolean; castShadow: boolean; material?: { uuid: string } | { uuid: string }[] }
          if (!(k.isMesh || k.isPoints || k.isLine || k.isSprite) || !k.visible || !k.material) return
          const key = `${[k.material].flat().map(x => x.uuid).join()}|${k.isInstancedMesh ? 'i' : ''}${k.isSkinnedMesh ? 's' : ''}${k.castShadow ? 'c' : ''}`
          if (!seen.has(key)) { seen.add(key); draws.push(m) }
        })
        const all: Object3D[] = []
        scene.traverse(m => { const k = m as unknown as Record<string, unknown>; if (k.isMesh || k.isPoints || k.isLine || k.isSprite) all.push(m) })
        const was = all.map(m => m.visible), to = pipeline.targets[0], view = to.viewport.clone()
        const hide = () => { for (const m of all) m.visible = false }, show = () => all.forEach((m, i) => { m.visible = was[i] })
        const layers = camera.layers.mask
        /** `shadow`: its shadow only (the camera looks at no layer). Otherwise the thing itself, and the shadow map is left alone. */
        const draw = (m: Object3D, shadow: boolean) => run(() => {
          hide(); m.visible = true
          try {
            if (shadow) camera.layers.mask = 0
            sun.shadow.needsUpdate = shadow; to.viewport.set(0, 0, Math.min(64, to.width), Math.min(48, to.height))
            renderer.setRenderTarget(to); renderer.render(scene, camera); renderer.setRenderTarget(null)
          } finally { camera.layers.mask = layers; to.viewport.copy(view); show() }
        })
        stretch = 1
        for (let i = 0; i < draws.length; i++) {
          if (draws[i].castShadow && tier.shadows) { await o.between?.(); await draw(draws[i], true) }
          await o.between?.(); await draw(draws[i], false)
          firsts = (i + 1) / draws.length; part(0, 'shaders')
        }
        stretch = 2
      }
      // one small hidden picture of everything, through every pass: this is what reaches the shadow and screen shaders
      const input = { calm: false, still: false, cut: true, gapMs: 16 }
      await say('picture')
      if (fine) await o.between?.()                                       // the screen's own shaders are used for the first time here
      await run(() => pipeline.render(scene, camera, sun, input))
      await say('shadows')
      if (fine) await o.between?.()
      await run(() => { sun.shadow.needsUpdate = true; pipeline.render(scene, camera, sun, { ...input, cut: false }) })
      quiet(() => {
        const error = o.gl.getError()
        if (broken || (error && error !== o.gl.CONTEXT_LOST_WEBGL)) throw new Error(broken || `WebGL error ${error}`)
        shadowsDrawn()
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
    resize(w, h) { renderer.setSize(w, h, false); pipeline.resize(w, h); cut = true; for (const p of parts) p.resize?.(o.canvas) },
    setStep(s) { step = s; pipeline.setStep(s); cut = true },
    get stats() { const { programs, render } = renderer.info; return { programs: programs?.length ?? 0, calls: render.calls, triangles: render.triangles } },
    dispose() {
      parts.forEach(p => p.dispose()); junk.forEach(f => f()); pipeline.dispose(); sun.dispose(); backLight.dispose(); lamp.dispose()
      renderer.dispose(); renderer.forceContextLoss()
    },
  }
}
