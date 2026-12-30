import { Color, DirectionalLight, NoToneMapping, type Object3D, PCFShadowMap, PerspectiveCamera, PointLight, Scene, Vector3, WebGLRenderer } from 'three'
import { bakeDetails, detailShaders, detailsPremade, sheetsOf } from '../../gfx/bakes'
import { loadBrandArt } from '../../gfx/brand'
import { type BuildOptions, type Renderer3D, STEPS, type Step, TIERS } from '../../gfx/contract'
import { handOver, mark, settled, whenSettled } from '../../gfx/compile'
import { prepareEnvironment } from '../../gfx/env'
import { createMaterials } from '../../gfx/materials'
import { NIGHT } from '../../gfx/night'
import { createPipeline } from '../../gfx/pipeline'
import { createPremade, type MapList } from '../../gfx/premade'
import { quiet } from '../../gfx/quiet'
import { cheapShadows, earlyShadows } from '../../gfx/shadow'
import type { Rules } from '../moonshotArt'
import { backdropShaders, createBackdrop } from './backdrop'
import { createBillboards } from './billboards'
import { createCannon } from './cannon'
import { type CreatePart, DIST, EYE_ROW, FOV, type Kit, type MoonFrame, type Part, type Thing, type World } from './contract'
import { createFx } from './fx'
import { createHazards } from './hazards'
import { createHelpers } from './helpers'
import { createHero } from './hero'
import { mapShaders, suitPremade } from './heroMaps'
import { createSign } from './sign'
import list from './premade/maps.json'
import { createTerrain, terrainShaders } from './terrain'

/* ============================================================
   MOONSHOT IN 3D: the scene, the camera and the lights, and one
   picture of them per frame. It reads the game's state (MoonFrame)
   and changes nothing in it. 1 unit = 1 classic pixel, Y up from the
   ground line, play plane Z = 0 (contract.ts).
   ============================================================ */

/** How large a layer of the surfaces' two arrays is (gfx/bakes.ts): High keeps 256; Medium and Low draw at most 960 px across, where 128 is still more
    than the picture can show, and that is 8 MB less. */
const layerSize = (tier: { layered: boolean }) => (tier.layered ? 256 : 128)
/** In the order they are updated. Terrain is last: it reads the contact shadows the others asked for. */
const PARTS: readonly (readonly [string, CreatePart])[] = [
  ['backdrop', kit => createBackdrop(kit, 1, true)], ['cannon', createCannon], ['sign', createSign], ['billboards', createBillboards], ['helpers', createHelpers], ['hazards', createHazards],
  ['hero', createHero], ['fx', createFx], ['terrain', createTerrain],
]
/** Never in the picture while the player aims, so (where the page asks for a lazy start) built after the first picture, by Renderer3D.rest: the
    first picture then needs none of their maps and shaders. Rocks and satellites at the course's first place (x = 200) stay outside the frame, and
    octopuses and black holes come later still. Pick-ups and effects are NOT here: a pad, a bonfire with its glow or a fuel can at x = 200 reaches
    into the right edge of the aiming picture, and would pop in. */
const LATER: ReadonlySet<string> = new Set(['hazards'])
/* Every map made beforehand (scripts/arcade-3d/prebake.mjs wrote the list and the pictures): for the site each picture is a file of its own beside this
   code, fetched only when wanted; a page built as one file carries them inside itself. */
const PICTURES = import.meta.glob<string>('./premade/*.webp', { query: '?url', import: 'default', eager: true })
const URLS: Record<string, string> = Object.fromEntries(Object.entries(PICTURES).map(([path, url]) => [path.slice(path.lastIndexOf('/') + 1), url]))
/** Needed only for hazards (LATER), and so fetched while the first picture is being built, not before it. */
const forLater = (name: string) => name.startsWith('hazard/')
/** How long (ms) the first picture's maps are waited for. Where they haven't come by then the original picture stays for this visit (Premade.late); on the
    next one the browser has them. */
const FETCH = 15_000
const TO_SUN = new Vector3(-0.590, 0.735, 0.334).normalize(), SHADOW_BOX = 250

/** What the picture tools use to look at one part up close. The game never touches it. */
export interface Debug { camera: PerspectiveCamera; scene: Scene; renderer: WebGLRenderer; owned: Record<string, readonly { visible: boolean }[]>; before: (() => void) | null; kit?: Kit }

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
  const sun = new DirectionalLight(NIGHT.key, NIGHT.keyLight), earthshine = new DirectionalLight(NIGHT.back, NIGHT.backLight), lamp = new PointLight('#ffffff', 0, 45, 2)
  // a tier without shadows (Low) never shows the map (its intensity stays 0), so it gets the smallest one: 2 MB less, and the picture is the same
  const shadowTexels = tier.shadows ? tier.shadowMap : 16
  sun.castShadow = true; sun.shadow.mapSize.set(shadowTexels, shadowTexels)
  sun.shadow.normalBias = 0.15; sun.shadow.bias = -0.0006
  sun.shadow.autoUpdate = false                                           // asked for picture by picture in shade()
  Object.assign(sun.shadow.camera, { left: -SHADOW_BOX / 2, right: SHADOW_BOX / 2, top: SHADOW_BOX / 2, bottom: -SHADOW_BOX / 2, near: 1, far: 600 })
  sun.shadow.camera.updateProjectionMatrix(); sun.shadow.camera.layers.enable(1)
  for (const l of [sun, earthshine, lamp]) { l.layers.enableAll(); scene.add(l) }
  scene.add(sun.target, earthshine.target)
  const across = new Vector3(0, 1, 0).cross(TO_SUN).normalize(), up = new Vector3().crossVectors(TO_SUN, across), texel = SHADOW_BOX / tier.shadowMap
  const middle = new Vector3()

  const pipeline = createPipeline(renderer, o.tier, { halfFloatOnly: o.halfFloatOnly })
  const maps = createPremade(list as unknown as MapList, URLS, o.tier, o.maps)
  /* COZMC's marks: fetched beside the maps, and like them never waited for longer than the maps are. What shows a mark shows black until it has come. */
  const brand = loadBrandArt(tier, ['icon', 'wordmark'], () => o.again?.())
  const parts: Part[] = [], junk: (() => void)[] = [() => maps.dispose(), () => brand.dispose()]                     // parts: those that are built, in the order of PARTS
  const slots: (Part | undefined)[] = PARTS.map(() => undefined), unjoined: Part[] = []      // unjoined: made after the first picture, and not in it yet
  const join = (i: number, p: Part) => { slots[i] = p; parts.length = 0; for (const q of slots) if (q) parts.push(q) }
  /* What is left to build after the first picture, a slice at a time. A slice answers false while it waits for the graphics card's shaders (asked,
     never waited for), true when it was only such a question and the answer was yes, and nothing when it did some work. Told to hurry, none waits. */
  const todo: ((hurry: boolean) => boolean | void)[] = []
  /* After each turn a mark is left with the graphics card, and the next turn waits until the card has got that far: a slow one (or a processor
     standing in for one) is never asked for more than it has done, so the pictures in between keep coming. A card that is there at once gets
     more slices a turn, up to eight; a slice that takes long itself ends the turn. */
  let behind: (() => boolean) | null = null, markedAt = 0, batch = 1
  /** One turn. Answers whether anything was done. `hurry`: one slice, now, whatever the graphics card is doing. */
  const more = (hurry: boolean): boolean => {
    if (!todo.length) return false
    if (!hurry && behind) { if (!behind()) return false; batch = performance.now() - markedAt < 20 ? Math.min(8, batch * 2) : 1 }
    behind = null
    const until = performance.now() + 6
    let did = 0
    while (todo.length && (did === 0 || (!hurry && did < batch && performance.now() < until))) {
      const next = todo.shift()!, answer = next(hurry)
      if (answer === false) { todo.unshift(next); break }
      if (answer !== true) did++
    }
    if (did && !hurry) { behind = mark(o.gl); markedAt = performance.now() }
    return did > 0
  }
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

  let step: Step = 0, cut = true, lastAt = 0, lastX = 0, lastY = 0, lastPhase = '', lastT = 0, lastStill = true, warm = false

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
    async warm(pause, heard) {
      /* (BuildOptions.fine) How far it is, by time rather than by steps, as well as that can be known beforehand: where the graphics card is slow
         three quarters of the time go into the first use of each shader (below), and the builder guesses from this how long is left. */
      let stretch = 0, firsts = 0
      const tell: typeof heard = o.fine && heard ? (d, _of, what) => heard(stretch === 0 ? 0.2 * Math.min(1, d / (PARTS.length + 2)) : stretch === 1 ? 0.2 + 0.75 * firsts : 0.97, 1, what) : heard
      const each = PARTS.map((p, i) => [i, ...p] as const), lazy = o.lazy === true, fine = o.fine === true
      const first = lazy ? each.filter(p => !LATER.has(p[1])) : each, late = lazy ? each.filter(p => LATER.has(p[1])) : []
      /* The bar: light, surfaces, one for each part built here, shaders, picture, shadows, the wait for the graphics card (which counts as WAIT of
         them) and the first picture. That is first.length + 5 + WAIT + 1. */
      const WAIT = 4, OF = first.length + 6 + WAIT, cell = o.tier === 'high' ? 0.95 : 1.15     // WAIT: how many of those the wait for the graphics card counts as
      let done = 0
      /** Say what comes next, and let the page draw that before the work holds it up. */
      let toldAt = 0
      const say = async (what: string) => { if (tell) { toldAt = performance.now(); tell(done++, OF, what); await pause() } }
      /** Part of the way through what say() named. Told at most eight times a second: each telling lets the page draw, which a fast computer need not wait for. */
      const part = (k: number, what: string) => { const now = performance.now(); if (tell && now - toldAt > 120) { toldAt = now; tell(done - 1 + k, OF, what) } }
      const run = async (fn: () => void) => {                             // quiet() round each slice, never across an await
        if (o.spent) { const from = performance.now(); quiet(fn); o.spent(performance.now() - from) } else quiet(fn)
        await pause()
      }
      /* Hand shaders to the graphics card as soon as what wears them exists, without waiting for them: a card that compiles in the background
         works on them while the next parts draw their maps. With the scene's target bound: unbound, three prepares the wrong variants.
         `roots`: only these newcomers (which bring no lights), with the scene's lights; left out, everything in the scene. */
      const early = (roots?: readonly Object3D[]) => {
        renderer.setRenderTarget(pipeline.targets[0])
        if (roots) for (const m of roots) renderer.compile(m, camera, scene); else renderer.compile(scene, camera)
        renderer.setRenderTarget(null)
      }
      /* Let the graphics card finish the maps it was asked for before the next is asked of it: whatever comes next would otherwise wait for them with
         the page standing still, which on a slow card is seconds. Asked without waiting; the page stays alive and its bar keeps moving. */
      const caughtUp = async (k: number, what: string) => {
        for (let n = 0, there = mark(o.gl, 30_000); ; n++) { await new Promise<void>(go => setTimeout(go, n ? 8 : 0)); await pause(); if (there()) break; part(k, what) }
      }
      const check = () => {
        const error = o.gl.getError()
        if (broken || (error && error !== o.gl.CONTEXT_LOST_WEBGL)) throw new Error(broken || `WebGL error ${error}`)
      }
      const kit = { scene, tier, rules, gl: renderer, maps, brand, look: o.look, again: o.again } as { -readonly [K in keyof Kit]: Kit[K] }
      let env!: ReturnType<ReturnType<typeof prepareEnvironment>>, details!: ReturnType<typeof bakeDetails>, paintEnv!: ReturnType<typeof prepareEnvironment>
      /* Every shader that draws a map for the first picture is known before anything exists: the environment and its blurs, the surfaces, the
         astronaut's suit, the mountains, the sky, the Earth and the soil. All of them go to the graphics card in one batch, and nothing is drawn
         until they are finished: used sooner, each would hold the page until it is. These copies are kept until the last map is drawn. */
      const spare: { dispose(): void }[] = [], unspare = () => { for (const m of spare.splice(0)) m.dispose() }
      junk.push(unspare)
      /** Every map has been drawn. */
      const mapsDone = () => { sheetsOf(details).rest(); unspare() }
      await say('light')
      /* The maps made beforehand: those the first picture needs are fetched and decoded now (off the page's own thread, all at once), and nothing
         waits for the others: the hazards' come in meanwhile, another suit's when it is chosen. */
      const wear = o.look && Object.keys(list).some(k => k.startsWith(`hero/${o.look}/`)) ? o.look : 'classic'
      /* The site waits only so long (FETCH), and never draws a map that hasn't come (Premade.late says why). A page that wants everything built first
         (the tools) waits for all of it. */
      const within = (p: Promise<unknown>, ms: number) => (lazy ? Promise.race([p, new Promise<void>(go => setTimeout(go, ms))]) : p)
      const hazardMaps = maps.load(forLater)
      let hazardsAsked = false
      void hazardMaps.then(() => { hazardsAsked = true })
      const forFirst = (name: string) => !forLater(name) && (!name.startsWith('hero/') || name.startsWith(`hero/${wear}/`))
      // the tools also change suits and draw at once: every suit is kept at hand for them
      await within(Promise.all([lazy ? undefined : maps.load(name => name.startsWith('hero/'), true), maps.load(forFirst), lazy ? undefined : hazardMaps, brand.ready]), FETCH)
      if (lazy && maps.late(forFirst)) throw new Error('the pictures of the maps did not come in time')
      await pause()
      if (lazy) todo.push(hurry => {                                      // not held up for them: a shot fired before they are here goes on in the original picture
        if (!maps.late(forLater)) return true
        if (hurry || hazardsAsked) throw new Error('the pictures of the hazards did not come in time')
        return false
      })
      await run(() => {
        const size = tier.layered ? 1024 : 512, { sheets, bare } = backdropShaders(maps, tier)
        const all = [...maps.shaders(), ...(suitPremade(maps, size, wear) ? [] : mapShaders()), ...(detailsPremade(maps, tier.textures, layerSize(tier)) ? [] : detailShaders()), ...sheets, ...terrainShaders(maps, tier)]
        spare.push(...all, ...bare); handOver(renderer, all, bare); paintEnv = prepareEnvironment(renderer, maps)
      })
      await whenSettled(renderer, pause, 20_000, (left, of) => part((0.9 * (of - left)) / of, 'light'))
      await run(() => { env = paintEnv(); junk.push(() => env.dispose()) })
      await caughtUp(0.95, 'light')
      await say('surfaces')
      await run(() => { details = bakeDetails(renderer, tier.textures, maps, layerSize(tier)); junk.push(() => Object.values(details).forEach(d => { d.normal.dispose(); d.orm.dispose() })) })
      await caughtUp(0.5, 'surfaces')
      await run(() => { const mats = kit.mats = createMaterials(env, details); junk.push(() => mats.dispose()); debug.kit = kit })
      for (const [i, name, make] of first) {
        await say(name)
        let made!: Part
        const n = scene.children.length
        if (fine) {                                                       // making it, and handing over each of its shaders, are slices of their own
          await run(() => { made = make(kit) })
          for (const m of scene.children.slice(n)) await run(() => early([m]))
        } else await run(() => { made = make(kit); early() })
        for (const step of made.make ?? []) await run(() => { const from = scene.children.length; step(); early(scene.children.slice(from)) })
        quiet(() => { join(i, made); debug.owned[name] = scene.children.slice(n) })
        const steps = made.build ?? []
        // its maps are drawn with shaders handed over a moment ago: wait for those here, where the page stays alive, not inside the first drawing
        if (steps.length) await whenSettled(renderer, pause, 20_000, (left, of) => part((0.5 * (of - left)) / of / (steps.length + 1), name))
        for (let i = 0; i < steps.length; i++) {
          part((i + 1) / (steps.length + 1), name); await run(steps[i])
          await caughtUp((i + 1.5) / (steps.length + 1), name)
        }
      }
      await say('shaders')
      await run(() => { pipeline.resize(64, 48); renderer.setSize(64, 48, false); look(blank); shade(blank); parts.forEach(p => p.showAll()); cheapShadows(scene, cell) })
      let compiled!: Promise<unknown>, shadowsDrawn!: () => void
      quiet(() => {
        renderer.setRenderTarget(pipeline.targets[0])
        shadowsDrawn = earlyShadows(renderer, scene, camera)              // the shadow pass's own shaders: three would make them inside the test picture
        junk.push(shadowsDrawn)
        compiled = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null)
      })
      await whenSettled(renderer, pause, 30_000, (left, of) => part((of - left) / of, 'shaders'))      // the same wait, with the page told how far it is
      await compiled; await pause()
      /* (BuildOptions.fine) The test picture below uses every shader and every map for the first time, and the graphics card pays for each first use:
         in one piece that is a second or two on a processor standing in for a card, with whatever else is asked of it (a run's first picture)
         waiting behind. So draw the things one at a time first, more at a time where the card keeps up, and wait after each: little is then left. */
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
        check(); shadowsDrawn()
        renderer.debug.checkShaderErrors = false; warm = true; cut = true
        if (!late.length) mapsDone()
      })

      /* ---- what the first picture does not show (a lazy start only): queued here, built by rest() and render() ---- */
      const kids: Object3D[] = [], was: boolean[] = [], shown: boolean[] = [], made: (readonly [number, Part])[] = []
      let seen = 0, lateShadows: (() => void) | undefined
      /** What has just been added: in the scene, where its shaders are prepared with the scene's lights, but not in the picture before they are finished. */
      const adopt = () => {
        const fresh = scene.children.slice(seen); seen = scene.children.length
        for (const m of fresh) { kids.push(m); was.push(m.visible); m.visible = false }
        if (fresh.length) early(fresh)
      }
      const finished = (hurry: boolean) => hurry || settled(renderer)
      late.forEach(([i, name, make], k) => todo.push(() => {
        telling?.(k, late.length + 1, name)
        seen = scene.children.length
        const from = kids.length, p = make(kit)
        made.push([i, p]); unjoined.push(p)
        renderer.debug.checkShaderErrors = true                           // a shader that fails while a map is drawn must not go unnoticed
        adopt()
        todo.unshift(...(p.make ?? []).map(step => () => { step(); adopt() }), () => {
          debug.owned[name] = kids.slice(from)
          const steps = p.build ?? []
          // its maps are drawn with shaders handed over in the slices before: not before those are finished
          if (steps.length) todo.unshift(finished, ...steps.map((step, j) => () => { telling?.(k + (j + 1) / (steps.length + 1), late.length + 1, name); step() }))
        })
      }))
      if (late.length) todo.push(() => {
        telling?.(late.length, late.length + 1, 'shaders')
        kids.forEach((m, i) => { m.visible = was[i] })
        for (const [, p] of made) p.showAll()
        kids.forEach((m, i) => { shown[i] = m.visible; m.visible = false })
        todo.unshift(...kids.map(m => () => cheapShadows(m, cell)), () => {
          renderer.setRenderTarget(pipeline.targets[0]); lateShadows = earlyShadows(renderer, scene, camera, kids); renderer.setRenderTarget(null)
          junk.push(lateShadows)
          early(kids)
        })
      }, finished, () => {
        /* One small hidden picture with all of it showing, as warm() draws for the rest: this reaches the shadow shaders and puts every shape and
           map on the graphics card, so that nothing is left for the middle of a flight. Into a corner of the scene's own target, so nothing is made. */
        const to = pipeline.targets[0], view = to.viewport.clone()
        kids.forEach((m, i) => { m.visible = shown[i] })
        camera.position.set(rules.W / 2, rules.GROUND - EYE_ROW, DIST); camera.updateMatrixWorld(); camera.layers.enableAll()
        shade(blank); sun.shadow.needsUpdate = true
        to.viewport.set(0, 0, Math.min(64, to.width), Math.min(48, to.height))
        renderer.setRenderTarget(to); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, camera); renderer.setRenderTarget(null)
        to.viewport.copy(view)
        check(); lateShadows?.()
        renderer.debug.checkShaderErrors = false
        for (const [i, p] of made) join(i, p)                             // from the next picture on they are updated, which puts away what was shown
        cut = true
        mapsDone()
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
    get left() { return todo.length },
    get aiming() { return !lastStill && (lastPhase === 'aim' || lastPhase === 'power') },
    /* The stage calls this after the first picture, and it goes on only while no run is on (pause). During a run render() takes the turns. */
    async rest(pause, tell) {
      telling = tell
      while (todo.length) {
        let moved = false
        quiet(() => { moved = more(false) })
        await new Promise<void>(go => setTimeout(go, moved ? 0 : 4))      // the graphics card says how far it is only between two tasks
        await pause()
      }
      // the last slice's orders too: 'complete' is not said while the graphics card is still at them, or the next pictures would wait for it
      for (const from = performance.now(); behind && performance.now() - from < 30_000;) {
        let there = false
        quiet(() => { there = behind!() })
        if (there) { behind = null; break }
        await new Promise<void>(go => setTimeout(go, 8)); await pause()
      }
    },
    render(f) {
      const now = performance.now(), gapMs = lastAt ? now - lastAt : 1000, { phase, phaseT } = f.s
      if (gapMs > 250 || Math.hypot(f.camX - lastX, f.camY - lastY) > 64 || (phase === 'aim' && (lastPhase !== 'aim' || phaseT < lastT))) cut = true
      lastAt = now; lastX = f.camX; lastY = f.camY; lastPhase = phase; lastT = phaseT; lastStill = f.still
      renderer.info.reset()
      // the shot has gone off before everything it may meet was built: build the rest now, whatever it takes, so that nothing in its way is unseen
      if (todo.length && phase !== 'aim' && phase !== 'power') while (todo.length) more(true)
      look(f); shade(f); debug.before?.()
      pipeline.render(scene, camera, sun, { calm: f.s.calm, still: f.still, cut, gapMs })
      cut = false
      if (todo.length && !f.still) more(false)                            // while the player aims in a run: one turn after each picture
    },
    resize(w, h) { renderer.setSize(w, h, false); pipeline.resize(w, h); cut = true; for (const p of new Set([...parts, ...unjoined])) p.resize?.(o.canvas) },
    setStep(s) { step = s; pipeline.setStep(s); cut = true },
    get stats() { const { programs, render } = renderer.info; return { programs: programs?.length ?? 0, calls: render.calls, triangles: render.triangles } },
    dispose() {
      todo.length = 0                                                     // rest() finds nothing more to do
      for (const p of new Set([...parts, ...unjoined])) p.dispose(); junk.forEach(f => f()); pipeline.dispose(); sun.dispose(); earthshine.dispose(); lamp.dispose()
      renderer.dispose(); renderer.forceContextLoss()
    },
  }
}
