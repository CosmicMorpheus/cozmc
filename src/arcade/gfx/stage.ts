import { type Chunk, type Progress, type Renderer3D, STEPS, type Step, TIERS, type TierName, type View, type ViewState } from './contract'
import { NOTE_KEY, ON_KEY, ORDER, TIER_KEY, heed, resting as slowLately, startIn3D, tooSlow as slowNow } from './choice'
import { mark } from './mark'                                           // not from compile.ts: that one imports three, and this file loads with the arcade
import { quiet } from './quiet'

/* ============================================================
   THE STAGE: puts a 3D picture under a game's own 2D canvas.
   The 2D canvas keeps the input, the focus and the HUD. Whatever
   goes wrong here, the game goes on in its classic drawing within
   one picture. Nothing is built or compiled while a run is on
   (the preview page's change of tier, GfxHook.keep, goes on in
   short slices while a run's player is still aiming).
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

const TRY_KEY = 'cozmc-arcade-3d-try', FX_KEY = 'cozmc-arcade-fx'
const here: Record<string, string> = {}                                   // choices, while the browser refuses to save them
const saved = (key: string) => { try { return here[key] ?? localStorage.getItem(key) } catch { return here[key] ?? null } }
const save = (key: string, v: string) => { try { localStorage.setItem(key, v); delete here[key] } catch { here[key] = v } }
/** The note for the next start (choice.ts): in the browser's own storage or not at all. Where that is blocked or full, all goes on as if there were none. */
const noted = () => { try { return localStorage.getItem(NOTE_KEY) } catch { return null } }
const note = (v: string | null) => { try { if (v === null) localStorage.removeItem(NOTE_KEY); else localStorage.setItem(NOTE_KEY, v) } catch { /* as if there were none */ } }
const coarse = () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
const TIME_TO_READY = 30_000                                              // ms of idle time before giving up for this visit; the page offers the original picture meanwhile

/** For the tests and the picture tools only (see hook()). The stage fills in the lower half. */
export interface GfxHook {
  software?: boolean; tier?: TierName; governor?: boolean
  /** ms of idle time to wait for 3D before giving up, in place of TIME_TO_READY; it counts on software WebGL too (the founder's preview page sets it) */
  patience?: number
  /** true: as on the site, the first picture comes as soon as what it shows is built, and the rest is built after it. Left out, everything is built
      before 'ready', so that a tool can go straight to any moment of a run and count what it finds. */
  lazy?: boolean
  /** everything is built: with `lazy` some time after the state becomes '3d', otherwise together with it */
  complete?: boolean
  /** true (the founder's preview page): a change of tier between runs is built beside the 3D that is on, everything of it, and put in its place
      when it is done. Until then the old tier stays in the picture and a run may begin with it; nothing is built while a run is on. Two 3D
      pictures are in the graphics card's memory for that while, which is why the site does not do it: there the old one is taken down first. */
  keep?: boolean
  /** with `keep`, from the stage: prepare tier `t` that way now. False: not now (a run is on, not everything is built yet, or 3D is off). */
  swap?: (t: TierName) => boolean
  /** with `keep`: the tier being prepared beside the picture. The canvas is told with 'cozmc:graphics-swap' (detail: { phase: 'begin' | 'done' | 'dropped' | 'rest', to, ms }). */
  preparing?: TierName | null
  /** with `keep`, while a tier is being prepared: a guess at how many ms of preparing are left (from how far it is and how long that took; before it is
      far enough to tell, from how long this visit's first build took). The page may hold "Play again" for it when it is nearly done. */
  left?: number
  /** with `keep`: the last preparing, slice by slice: what it was at, ms of the page's own time, ms the graphics card then needed to catch up, and
      whether a run was on (its player aiming). Only slices of 20 ms and more. */
  slices?: [string, number, number, boolean][]
  /** with `keep`: the graphics card is at a long order for the tier being prepared (the first use of a shader): a run begun this moment would have
      its first picture wait behind it. The page may put "Play again" off until this is false, and sets `hurry` meanwhile. */
  busy?: boolean
  /** with `keep`, set by the page: a run is about to begin, give the graphics card nothing more for the tier being prepared. begin() clears it. */
  hurry?: boolean
  /** with `keep`: this run is too slow for the game itself, so it is in the classic picture to its end ('rest'); the 3D stays whole behind it, comes back
      for the picture between runs, and a tier lower is prepared beside it then. (Without `keep` the 3D is taken down at that moment, and the state says 'loading'.) */
  resting?: boolean
  /** maps made beforehand: leave some out, spoil some, or capture what is drawn (premade.ts: MapTest). The stage hands it to the game's 3D. */
  maps?: import('./premade').MapTest
  state?: ViewState; step?: Step; running?: TierName | null; T?: number; error?: unknown
  renderer?: Renderer3D<unknown> | null; gl?: WebGL2RenderingContext | null; canvas?: HTMLCanvasElement | null; rules?: unknown
  /** resolves with the state once loading has ended, whichever way */
  ready?: Promise<ViewState>
  /** the last build: what each slice was and when it began, in ms from the start of the build */
  timeline?: [string, number][]
}
export const hook = (): GfxHook | undefined =>
  (import.meta.env.DEV || import.meta.env.VITE_GFX_TEST === '1' ? (window as unknown as { __gfx?: GfxHook }).__gfx : undefined)

/* ---------------- the governor ---------------- */
/** 'lower': every relief is in use and it is still not smooth, though the game itself keeps its speed: stay in 3D to the end of this run, then one tier down.
    'classic': so slow that the game itself would run slow (it caps its time step at 33 ms): classic at once. */
export type Verdict = 'ok' | 'down' | 'down2' | 'lower' | 'classic'
/** Watches the time between pictures during a run and says when to do less. It never says to do more. */
export function governor() {
  const gaps = new Float64Array(60)
  let n = 0, skip = 30, slow = 0, T = 1000 / 60, known = false, medians: number[] = []
  const median = (a: ArrayLike<number>) => Float64Array.from(a).sort()[a.length >> 1]
  return {
    /** the display's own time between pictures: a phone locked to 30 a second isn't blamed on 3D */
    set display(ms: number) { T = Math.max(1000 / 60, Math.min(34, ms)); known = true },
    get display() { return T },
    /** ignore the next 30 pictures: a run, a step or a return to the tab has just happened */
    settle() { n = 0; skip = 30; slow = 0 },
    newRun() { this.settle(); medians = [] },
    gap(ms: number, step: Step): Verdict {
      if (ms > 250) return 'ok'
      if (skip > 0) { skip--; return 'ok' }
      gaps[n++] = ms
      if (n < gaps.length) return 'ok'
      n = 0
      const m = median(gaps)
      if (m < 0.9 * T) T = Math.max(1000 / 60, m)                         // timed while something held the page back: the display is faster than that
      // not timed yet: it may be a display that shows 30 a second, so after one step only what is slower than that counts
      const t = known || step === 0 ? T : 34, late = gaps.reduce((s, g) => s + (g > 1.5 * t ? 1 : 0), 0)
      medians.push(m)
      const awful = m > 1.8 * (known ? T : 34)
      slow = awful || m > 1.11 * t || late > gaps.length * 0.1 ? slow + 1 : 0
      if (!awful && slow < 2) return 'ok'
      if (step < 3) return awful && step < 2 ? 'down2' : 'down'
      return m > 34 ? 'classic' : 'lower'
    },
    /** a whole run with time to spare */
    get easy() { return medians.length > 0 && median(medians) <= 1.03 * T },
  }
}

/* ---------------- the views ---------------- */
const views = new WeakMap<CanvasRenderingContext2D, View<never>>()
export const viewOf = <F>(ctx: CanvasRenderingContext2D): View<F> | undefined => views.get(ctx) as View<F> | undefined
let live: { retire(): void } | null = null                                // one 3D view per page

/** Some browsers hand out WebGL that the processor draws, without counting it as a "major performance caveat". */
export const drawnByProcessor = (gl: WebGL2RenderingContext) => {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return !!info && /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
}

/** Resolves once the page has had the chance to draw: after the next picture, or 60 ms where none comes (a hidden tab). */
const painted = () => new Promise<void>(go => {
  let open = false
  const once = () => { if (!open) { open = true; go() } }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(once))
  setTimeout(once, 60)
})

class Stopped extends Error {}
class Unfit extends Error {}                                              // this browser or computer can't: 'unavailable', not 'classic'

/** Call from a game's create(), after its canvas has its logical size. `still` repaints the idle picture and does nothing during a run. */
/** `wears`: asked when 3D is built, for BuildOptions.look. */
export function stage<F, R>(ctx: CanvasRenderingContext2D, rules: R, still: () => void, load: () => Promise<Chunk<F, R>>, wears?: () => string): View<F> {
  const canvas = ctx.canvas, LW = canvas.width, LH = canvas.height
  const test = hook(), gov = governor()
  if (!test) startIn3D(saved, save)
  live?.retire()                                                          // the game before this one, if it is still there: first, for it takes its own note away
  let state: ViewState = 'classic', gone = false
  /* unproven: the tier the note names, which has still to show a whole run. felled: the graphics were taken away from it, so the note stays, however the
     game is left. aside: the note is put away while nobody is looking: phones end pages and take graphics away in the background, whatever they show. */
  let unproven: TierName | null = null, felled = false, aside = false
  const jot = () => { aside = document.hidden; if (unproven && !aside) note(unproven) }
  const tidy = () => { if (unproven && !felled && !lost) { note(null); aside = true } }
  let want = saved(ON_KEY) !== 'off', fx = saved(FX_KEY) !== 'off'
  let tier: TierName = (() => {
    const t = test?.tier ?? saved(TIER_KEY)
    return ORDER.find(x => x === t) ?? (t?.startsWith('classic') ? 'low' : 'medium')                         // never High unasked: a weak computer would start a run with it and have to give it up half way
  })()
  /* A better tier is only ever tried at the start of a visit, on a computer, after two whole runs kept the display's own rate, and kept once a whole run went well with it. 'high' waits to be
     tried; 'high?' is being tried, so finding it here means that the last try never came to an end; 'no' ends the matter. */
  let trying = false, barred = false                                      // barred: 3D ended badly at Low, so the original picture for the rest of today
  if (!test?.tier) {
    const left = noted(), now = heed(left, tier, Date.now()), badly = ORDER.some(x => x === left)
    if (now.note !== left) note(now.note)
    if (now.tier === null) barred = true
    else if (now.tier !== tier) save(TIER_KEY, tier = now.tier)
    const t = saved(TRY_KEY), up = ORDER.find(x => x === t)
    if (t?.endsWith('?')) save(TRY_KEY, 'no')
    else if (up && !badly && !barred && !coarse() && ORDER.indexOf(up) > ORDER.indexOf(tier)) { trying = true; tier = up; save(TRY_KEY, `${up}?`) }
  }
  let r: Renderer3D<F> | null = null, glCanvas: HTMLCanvasElement | null = null, gl: WebGL2RenderingContext | null = null, lose: ((e: Event) => void) | null = null
  let built: TierName | null = null, ready = false, lost = false, losses = 0, job = 0
  let running = false, starting = false, asked = false                                   // starting: begin() was called and the run's first picture is still to come. asked: the player has just called for 3D
  let step: Step = 0, worst: Step = 0, cleanRuns = 0, noUp = false, tooSlow = false                // tooSlow: this run was not smooth even with every relief: a tier down when it is over
  let k = 3, w = 0, h = 0, css = 0, dressed = false, was: string[] = []
  let drawing = false                                                     // inside frame() or render(): the game is drawing this very picture
  const repaint = (worn: boolean) => { if (worn && !running && !drawing) still() }
  let lastAt = 0, probe = 0, probed = false, looking = false, resized = false
  let openGate: (() => void)[] = []
  let settled: ((s: ViewState) => void) | null = null
  const timers = new Set<ReturnType<typeof setTimeout>>()
  const later = (fn: () => void, ms = 0) => { const t = setTimeout(() => { timers.delete(t); if (!gone) fn() }, ms); timers.add(t) }

  function announce(s: ViewState) {
    if (test) {
      if (s === 'loading' && !settled) test.ready = new Promise(done => { settled = done })
      if (s !== 'loading') { settled?.(s); settled = null }
      Object.assign(test, { state: s, step, running: built, T: gov.display, renderer: r, gl, canvas: glCanvas, rules })
    }
    if (s === state) return
    state = s
    canvas.dispatchEvent(new CustomEvent('cozmc:graphics', { detail: s }))
  }

  /* ---- the 2D canvas, in 3D's clothes and back ---- */
  const STYLE = ['position', 'zIndex', 'imageRendering'] as const
  function measure() {
    css = canvas.clientWidth || LW * 4
    const dpr = window.devicePixelRatio || 1, t = TIERS[built ?? tier]
    k = Math.max(3, Math.min(5, Math.ceil((css * dpr) / LW)))
    w = Math.max(LW, Math.min(t.maxW, Math.round((css * dpr) / 4) * 4)); h = Math.round((w * LH) / LW)
  }
  function size2d() {
    if (canvas.width !== LW * k || canvas.height !== LH * k) { canvas.width = LW * k; canvas.height = LH * k }
    ctx.setTransform(k, 0, 0, k, 0, 0); ctx.imageSmoothingEnabled = false
  }
  function dress() {
    if (!dressed) { was = STYLE.map(s => canvas.style[s]); dressed = true }
    canvas.style.position = 'relative'; canvas.style.zIndex = '1'; canvas.style.imageRendering = 'auto'
    if (glCanvas) { if (glCanvas.parentElement !== canvas.parentElement) canvas.before(glCanvas); glCanvas.style.display = 'block' }
    measure(); size2d()
    quiet(() => r!.resize(w, h))
    resized = false
  }
  /** The one way back to classic: the canvas as the game made it, and black, since draw() has already painted its black. */
  function undress() {
    if (glCanvas) glCanvas.style.display = 'none'
    if (!dressed) return
    dressed = false
    STYLE.forEach((s, i) => { canvas.style[s] = was[i] })
    canvas.width = LW; canvas.height = LH                                 // this also clears the transform and every saved state
    ctx.imageSmoothingEnabled = false
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, LW, LH)
  }

  /* ---- building and taking down ---- */
  function strip() {                                                      // frees everything WebGL; the 2D canvas is left as it is
    const old = r, c = glCanvas, context = gl
    if (c && lose) c.removeEventListener('webglcontextlost', lose)
    r = null; glCanvas = null; gl = null; lose = null; ready = false; built = null; lost = false; whole = null; resting = false
    if (test) test.resting = false
    drop()
    try { if (old) quiet(() => old.dispose()) } catch { /* it is going anyway */ }
    try { if (context && !context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* likewise */ }
    c?.remove()
  }
  /** 3D has failed: classic from here on, for this visit or until the player asks again. */
  function fail(why: unknown, to: ViewState = why instanceof Unfit ? 'unavailable' : 'classic') {
    if (test) test.error = why
    if (import.meta.env.DEV && !(why instanceof Unfit)) console.warn('3D stopped:', why)
    job++; want = false; trying = false                                   // a try that failed stays marked 'high?', and is not made again
    const worn = dressed
    undress(); strip(); announce(to); repaint(worn)
  }
  const open = () => { if (running || gone) return; const go = openGate; openGate = []; go.forEach(f => f()) }
  let whole: (() => void) | null = null                                   // says that everything is built, once (asked by render() for a page that listens)

  /* ---- a change of tier that keeps the picture (GfxHook.keep: the founder's preview page, never the site) ---- */
  type Spare = { to: TierName; c: HTMLCanvasElement | null; gl: WebGL2RenderingContext | null; r: Renderer3D<F> | null; lose: ((e: Event) => void) | null }
  let pending: Spare | null = null, resting = false                       // resting: classic picture to the end of this run, with the 3D kept whole
  /* A run's player is only aiming so far (the 3D that is on says so, picture by picture): preparing may go on in slices, each waited for, which
     cost the run nothing but a late picture or two. From the shot to the end of the run nothing is prepared. */
  let calm = false, firstBuild = 0
  const held = () => running && !calm
  let spareGate: (() => void)[] = []
  const nudge = () => { const go = spareGate; spareGate = []; go.forEach(f => f()) }
  /** The run that rested is over, or another begins: 3D is in the picture again. */
  const wake = () => { if (!resting) return; resting = false; resized = true; if (test) test.resting = false }
  const swapping = (phase: 'begin' | 'done' | 'dropped' | 'rest', to: TierName, ms = 0) => { if (!gone) canvas.dispatchEvent(new CustomEvent('cozmc:graphics-swap', { detail: { phase, to, ms } })) }
  /** Give up what is being prepared. The 3D that is on stays as it is. */
  function drop() {
    const p = pending
    if (!p) return
    pending = null; if (test) { test.preparing = null; test.left = 0; test.busy = false }
    nudge()
    if (p.c && p.lose) p.c.removeEventListener('webglcontextlost', p.lose)
    try { if (p.r) quiet(() => p.r!.dispose()) } catch { /* it is going anyway */ }
    try { if (p.gl && !p.gl.isContextLost()) p.gl.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* likewise */ }
    swapping('dropped', p.to)
  }
  /** Build tier `t` whole beside the 3D that is on, between runs only, then put it in the old one's place. `trial`: a better tier, to be judged by its first run. */
  async function prepare(t: TierName, trial: boolean) {
    drop()
    const p: Spare = { to: t, c: null, gl: null, r: null, lose: null }, began = performance.now()
    pending = p; if (test) { test.preparing = t; test.left = firstBuild || 3000; test.slices = [] }
    swapping('begin', t)
    const mine = () => { if (gone || pending !== p) throw new Stopped() }
    /* Every slice's orders are waited for before the next slice is given: the graphics card works them off in its own time, and one queue serves
       both pictures. A run that begins must never find more than one short slice of the other tier's orders in front of its first picture. */
    let slice = performance.now(), at = 'start', far = 0, worked = 0, own = -1
    const spent = test ? (ms: number) => { own = Math.max(0, own) + ms } : undefined
    const tell = (done: number, of: number, what: string) => { at = what; far = Math.max(far, Math.min(1, done / of)) }
    /* How long is left: from how far it has come between runs and how long that took (while a player aims everything takes longer, and says little). */
    let idleFar = 0, farWas = 0, heavy = false
    const guess = () => { if (test && pending === p) test.left = Math.round((idleFar > 0.1 ? worked / idleFar : firstBuild || 3000) * (1 - far)) }
    const light = () => { if (heavy) { heavy = false; if (test) test.busy = false } }
    /** For a slice that may keep the graphics card long (a tenth or two of a second where a processor stands in for it): one at a time, each waited
        for, between runs or while a run's player aims, and not when the page says a run is about to begin. `busy` says so until the card is through. */
    const between = async () => {
      mine()
      while (held() || test?.hurry) {
        await new Promise<void>(go => { if (running) spareGate.push(go); else setTimeout(go, 16) })
        mine()
      }
      heavy = true; if (test) test.busy = true
      slice = performance.now()                                           // the wait is not the slice's own time
    }
    const pause = async (idle = false) => {
      mine()
      const wall = performance.now() - slice
      if (!idle && !heavy && !held() && wall < 8) return
      const page = own < 0 ? wall : own                                   // where the builder says how long its own work took, that; else all the time since the last wait
      own = -1
      const there = p.gl && !p.gl.isContextLost() ? mark(p.gl, 30_000) : null, inRun = running, since = performance.now()
      let card = -1
      for (let n = 0; ; n++) {
        await new Promise<void>(go => setTimeout(go, n < 3 ? 0 : 4))
        mine()
        if (card < 0 && (!there || there())) { card = performance.now() - since; light() }
        if (idle ? running : held()) { await new Promise<void>(go => spareGate.push(go)); continue }      // woken when the run is over, or its player aims
        if (card >= 0 && !(test?.hurry && !running)) break
      }
      if (!inRun && !running) { worked += wall + card; idleFar += far - farWas }
      farWas = far; guess()
      if (page + card >= 20) test?.slices?.push([at, Math.round(page), Math.round(card), inRun])
      slice = performance.now()
    }
    try {
      await new Promise<void>(go => setTimeout(go))
      await pause()
      const c = document.createElement('canvas')
      const context = c.getContext('webgl2', {
        alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !test?.software,
      }) as WebGL2RenderingContext | null
      if (!context) throw new Unfit()
      p.c = c; p.gl = context
      const full = !!context.getExtension('EXT_color_buffer_float')
      if (!full && !context.getExtension('EXT_color_buffer_half_float')) throw new Unfit()
      c.setAttribute('aria-hidden', 'true')
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:auto;display:none'
      p.lose = e => { e.preventDefault(); if (pending === p) drop() }
      c.addEventListener('webglcontextlost', p.lose)
      at = 'context'; await pause()
      const chunk = await load()
      await pause()
      const made: Renderer3D<F> = quiet(() => chunk.create(rules, { gl: context, canvas: c, tier: t, halfFloatOnly: !full, lazy: false, fine: true, between, spent, look: wears?.(), maps: test?.maps, again: () => { if (r === made && ready && !gone && !running && !drawing) still() } }))
      p.r = made
      at = 'create'; await pause()
      await quiet(() => made.warm(() => pause(), tell))
      at = 'wait'; await pause(true)                                      // comes back between runs only
      if (context.isContextLost()) throw new Error('context lost while building')
      /* the change itself, within one task: the old one goes, the new one takes its canvas's place and draws the idle picture */
      pending = null; if (test) { test.preparing = null; test.left = 0; test.busy = false }
      c.removeEventListener('webglcontextlost', p.lose)
      strip()
      r = made; glCanvas = c; gl = context; built = tier = t
      lose = e => { e.preventDefault(); lost = true; if (!running) dropped() }
      c.addEventListener('webglcontextlost', lose)
      step = worst = 0; ready = true; trying = trial
      if (trial) save(TRY_KEY, `${t}?`)
      if (dressed) dress()
      announce(state)
      swapping('done', t, Math.round(performance.now() - began))
      if (!running) still()
    } catch (e) {
      if (pending === p) drop()                                           // whatever went wrong, the 3D that is on stays
      if (import.meta.env.DEV && !(e instanceof Stopped)) console.warn('3D tier not changed:', e)
    }
  }
  /** Is there a whole 3D to keep in the picture while another is prepared? */
  const kept = () => !!test?.keep && ready && !!r && !lost
  if (test?.keep) test.swap = t => {
    if (gone || running || !kept() || !want || !fx || !test.complete || pending || t === built || !ORDER.includes(t)) return false
    void prepare(t, ORDER.indexOf(t) > ORDER.indexOf(built!))
    return true
  }

  async function build(t: TierName) {
    const me = ++job
    strip(); tier = t
    announce('loading')
    const mine = () => { if (gone || me !== job) throw new Stopped() }
    let slice = Date.now(), waited = 0, told = false
    const began = performance.now(), timeline: [string, number][] = []
    if (test) test.timeline = timeline
    /** How far the build has come, for a page that wants to show it. Where one does (the preview and the tools: the site shows nothing yet), the next
        pause lets the page draw it before more work holds it up. Each such picture costs time on a slow computer, so the site's pauses stay as they were. */
    const tell = (done: number, of: number, what: string) => {
      if (gone || me !== job) return
      told = !!test; timeline.push([what, Math.round(performance.now() - began)])
      canvas.dispatchEvent(new CustomEvent<Progress>('cozmc:graphics-progress', { detail: { done, of, what } }))
    }
    const pause = async () => {
      mine()
      if (running) await new Promise<void>(go => openGate.push(go))
      else if (!told && Date.now() - slice < 8) return
      do {
        if (told) { told = false; await painted() }
        else await new Promise<void>(go => setTimeout(go))
        mine()
        if (running) await new Promise<void>(go => openGate.push(go))
      } while (running)
      mine()
      slice = Date.now()
    }
    const clock = setInterval(() => {                                     // counts idle time only
      if (gone || me !== job || ready) { clearInterval(clock); return }
      if (!running && !document.hidden && (waited += 250) >= (test?.patience ?? TIME_TO_READY) && (!test?.software || test.patience)) fail(new Error('not ready in time'))
    }, 250)
    try {
      await new Promise<void>(go => setTimeout(go))                       // let create() finish and draw its picture
      await pause()
      if (!canvas.parentElement || typeof WebGL2RenderingContext === 'undefined') throw new Unfit()
      if (!test?.tier) { if (t !== unproven) felled = false; unproven = t; jot() }
      const c = document.createElement('canvas')
      const context = c.getContext('webgl2', {
        alpha: false, depth: false, stencil: false, antialias: false, powerPreference: 'high-performance', failIfMajorPerformanceCaveat: !test?.software,
      }) as WebGL2RenderingContext | null
      if (!context) throw new Unfit()
      glCanvas = c; gl = context
      if (!test?.software && drawnByProcessor(context)) throw new Unfit()
      const full = !!context.getExtension('EXT_color_buffer_float')
      if (!full && !context.getExtension('EXT_color_buffer_half_float')) throw new Unfit()
      c.setAttribute('aria-hidden', 'true')
      c.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;image-rendering:auto;display:none'
      lose = e => { e.preventDefault(); lost = true; if (!running) dropped() }
      c.addEventListener('webglcontextlost', lose)
      const chunk = await load()
      await pause()
      /* What the first picture does not show is built after it, so that the player sees 3D and can aim sooner. Tools ask for that (GfxHook.lazy)
         or get everything built first, as they always did. */
      const lazy = test ? test.lazy === true : true
      if (test) test.complete = false
      const made = quiet(() => chunk.create(rules, { gl: context, canvas: c, tier: t, halfFloatOnly: !full, lazy, look: wears?.(), maps: test?.maps, again: () => { if (ready && me === job && !gone && !running && !drawing) still() } }))
      r = made; built = t
      await quiet(() => made.warm(pause, tell))
      await pause()
      tell(1, 1, 'ready')
      firstBuild ||= Math.round(performance.now() - began)
      if (context.isContextLost()) throw new Error('context lost while building')
      step = worst = 0; ready = true
      still()                                                             // the idle picture asks frame(), which puts 3D on
      if (!lazy || !made.rest) { if (test) test.complete = true }
      else {
        let said = false
        const more = (done: number, of: number, what: string) => {
          if (gone || me !== job) return
          timeline.push([`+${what}`, Math.round(performance.now() - began)])
          canvas.dispatchEvent(new CustomEvent<Progress>('cozmc:graphics-rest', { detail: { done, of, what } }))
        }
        const rest = made.rest.bind(made)
        const end = () => { if (said || gone || me !== job) return; said = true; whole = null; more(1, 1, 'complete'); if (test) test.complete = true }
        if (test) whole = end                                             // a run begun at once holds rest() up to its end, though render() builds what is left at the shot: say so then
        await quiet(() => rest(pause, more))
        mine(); end()
      }
    } catch (e) {
      if (!(e instanceof Stopped) && me === job && !gone && !lost) fail(e)
    } finally { clearInterval(clock) }
  }
  /** The graphics context went away. Classic now; build once more at the next idle moment; a second loss ends it for this visit. */
  function dropped() {
    if (!lost || gone) return
    if (!want || !fx) { job++; strip(); return }                          // nobody is looking at it: build it again if they ask
    if (unproven && !aside) felled = true
    if (++losses > 1) { fail(new Error('context lost twice')); return }
    const t = built ?? tier, worn = dressed
    trying = false; job++; undress(); strip(); announce('loading'); rebuild = t; repaint(worn)
    if (!running) later(next, 500)
  }
  let rebuild: TierName | null = null
  const next = () => {
    if (!rebuild || running || !want || !fx) return
    if (kept()) {                                                         // the preview page: the old tier stays in the picture meanwhile
      if (!test!.complete) { later(next, 200); return }
      const t = rebuild; rebuild = null; tier = built!
      if (t !== built && pending?.to !== t) void prepare(t, false)        // it may have come on a moment ago, at the end of the very run that asked for it
      return
    }
    const t = rebuild; rebuild = null; void build(t)
  }
  const go = () => { if (ready) { asked = true; if (!running) still() } else if (rebuild) { announce('loading'); later(next) } else void build(tier) }

  /** Switched off, a finished renderer waits half a minute for a change of mind, then gives its memory back. */
  let spare = 0
  const shelve = () => { const n = ++spare, put = () => { if (n !== spare || (want && fx) || !r) return; if (running) later(put, 5000); else strip() }; later(put, 30_000) }

  /* ---- speed ---- */
  /** Time 30 pictures of an idle page, to learn the display's own rate. Asked for at every idle picture until it has come to an end once. */
  function look() {
    if (probed || looking || test?.governor === false) return
    looking = true
    const id = ++probe, gaps: number[] = []
    let last = 0
    const tick = (now: number) => {
      if (gone || running || id !== probe || document.hidden) { if (id === probe) looking = false; return }      // tried again at the next idle picture
      if (last) gaps.push(now - last)
      last = now
      if (gaps.length < 30) { requestAnimationFrame(tick); return }
      gov.display = gaps.sort((a, b) => a - b)[15]; probed = true; looking = false
      if (test) test.T = gov.display
    }
    requestAnimationFrame(tick)
  }
  function setStep(s: Step) { step = s; if (s > worst) worst = s; quiet(() => r?.setStep(s)); gov.settle(); if (test) test.step = s }
  function watch(now: number) {
    const gap = now - lastAt
    if (!lastAt || test?.governor === false) return
    // pictures are slower while the rest is being built, or while another tier is prepared as the player aims: that says nothing about this computer
    if (r?.left || (pending && calm)) { gov.settle(); return }
    const v = gov.gap(gap, step)
    if (v === 'ok') return
    if (v === 'lower') { tooSlow = true; noUp = true; return }
    if (v !== 'classic') { setStep(Math.min(STEPS.length - 1, step + (v === 'down2' ? 2 : 1)) as Step); return }
    if (built === 'low') { save(TIER_KEY, slowNow(Date.now())); fail(new Error('too slow'), 'unavailable'); return }
    // the preview page: nothing is taken down. Classic to the end of this run; afterRun() then asks for a tier lower (the step is at its last), prepared beside the 3D
    if (kept()) { resting = true; test!.resting = true; undress(); swapping('rest', ORDER[ORDER.indexOf(built!) - 1]); return }
    const lower = ORDER[ORDER.indexOf(built!) - 1]                        // classic for the rest of this run, then one tier down
    noUp = true; if (trying) { trying = false; save(TRY_KEY, 'no') }
    save(TIER_KEY, lower); undress(); strip(); tier = rebuild = lower; announce('loading')
  }
  /** A whole run was shown in 3D: whatever ends badly from now on is not blamed on it. */
  function proven() { if (unproven) { felled = false; tidy(); unproven = null } }
  /** Between runs: the only time the tier may change. */
  function afterRun() {
    if (!r || !built || test?.governor === false) return
    const at = ORDER.indexOf(built)
    let to = built
    if (tooSlow && built === 'low') { save(TIER_KEY, slowNow(Date.now())); fail(new Error('too slow'), 'unavailable'); return }      // between runs, never in the middle of one
    if (trying) { trying = false; if (worst === 0 && gov.easy) { save(TIER_KEY, built); save(TRY_KEY, '') } else save(TRY_KEY, 'no') }
    if (worst >= 2) { cleanRuns = 0; noUp = true; to = ORDER[Math.max(0, at - 1)] }
    // steady pictures only show that the display's own rate was met, not that a phone has time to spare: there a better tier is the player's to choose
    else if (worst === 0 && gov.easy) { if (++cleanRuns >= 2 && !noUp && at < 2 && !coarse() && saved(TRY_KEY) !== 'no') { noUp = true; save(TRY_KEY, ORDER[at + 1]) } }
    else cleanRuns = 0
    if (to !== built) { save(TIER_KEY, to); rebuild = to; tier = to; later(next); return }
    worst = 0
    if (step > 0 && gov.easy) setStep((step - 1) as Step)
    worst = step
  }

  /* ---- what the page around us does ---- */
  const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    if (!dressed || Math.abs(canvas.clientWidth - css) <= 2) return
    resized = true
    if (!running) still()
  }) : null
  seen?.observe(canvas)
  const back = () => {
    gov.settle(); lastAt = 0; if (dressed && !running && !document.hidden) look()
    if (document.hidden) tidy(); else later(() => { if (!lost) jot() }, 1000)       // back again, and the graphics were not taken away meanwhile
  }
  document.addEventListener('visibilitychange', back); addEventListener('pagehide', tidy)

  function stop() {
    tidy(); gone = true; job++; if (trying && !lost) save(TRY_KEY, tier)          // left before a run could tell: try again next time
    timers.forEach(clearTimeout); timers.clear()
    const waiting = openGate; openGate = []; waiting.forEach(f => f()); nudge()       // they wake, see it is over, and stop
    seen?.disconnect(); document.removeEventListener('visibilitychange', back); removeEventListener('pagehide', tidy)
    undress(); strip(); announce('classic')
    if (views.get(ctx) === (view as unknown)) views.delete(ctx)
    if (live === me) live = null
  }
  const me = { retire() { if (gone) return; const worn = dressed; stop(); repaint(worn) } }
  live = me

  /** The only place 2D and 3D are swapped. */
  function choose(idle: boolean): boolean {
    if (!idle) starting = false
    else if (running && !starting) { running = false; calm = false; lastAt = 0; wake(); if (state === '3d' && !lost) proven(); afterRun(); open(); nudge(); if (rebuild) later(next, 50) }
    if (lost) dropped()
    if (state !== '3d') {
      // everything is built by now, so it may also come on with a run's first picture, or in mid-flight if the player asks
      if (ready && r && want && fx && (!running || starting || asked)) { dress(); announce('3d'); gov.settle(); lastAt = 0 } else { undress(); return false }
    } else if (running && idle === false) {
      const now = performance.now()
      if (!resting) watch(now)
      lastAt = now
      if (state !== '3d') return false                                  // the governor has just given up
    }
    if (resting) { if (dressed) undress(); return false }               // (GfxHook.keep) the game draws its classic picture to the end of this run
    asked = false
    if (!running) look()
    if (resized) dress()
    return true
  }

  const view: View<F> = {
    get state() { return resting ? 'loading' : state },
    get k() { return k },
    begin() { wake(); calm = false; if (test) test.hurry = false; running = starting = true; gov.newRun(); lastAt = 0; probe++; looking = false; worst = step; tooSlow = false },
    frame(idle) {
      if (gone) return false
      drawing = true
      try { return choose(idle) } catch (e) { fail(e); return false } finally { drawing = false }
    },
    render(frame) {
      drawing = true
      try {
        if (!r || !gl) return false
        const it = r
        quiet(() => it.render(frame))
        if (running && pending) { const aims = it.aiming === true; if (aims !== calm) { calm = aims; if (aims) nudge() } }
        if (whole && !it.left) whole()
        if (gl.isContextLost()) { lost = true; dropped(); return false }
        size2d(); ctx.clearRect(0, 0, LW, LH)
        return true
      } catch (e) { fail(e); return false } finally { drawing = false }
    },
    flatten() {
      if (!glCanvas || !dressed) return
      ctx.save(); ctx.globalCompositeOperation = 'destination-over'; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = true
      ctx.drawImage(glCanvas, 0, 0, LW, LH); ctx.restore()
    },
    command(name) {
      if (gone) return
      if (name === '3d-off' || name === 'fx-off') {
        if (name === '3d-off') { want = false; save(ON_KEY, 'off') } else fx = false
        asked = false
        drop()
        if (ready) shelve(); else { job++; strip() }                      // half built: stop
        undress(); announce('classic')
        if (name === '3d-off') still()
      } else if (name === '3d-on') {
        want = true; save(ON_KEY, 'on')
        if (state === 'unavailable') { tier = 'low'; save(TIER_KEY, 'low'); losses = 0; probed = false }
        if (fx && state !== '3d' && state !== 'loading') go()
      } else if (name === 'fx-on') { fx = true; if (want && state === 'classic') go() }
    },
    destroy() { if (!gone) stop() },
  }
  views.set(ctx, view as unknown as View<never>)
  if (!want || !fx) announce('classic')
  else if (barred || (slowLately(saved(TIER_KEY), Date.now()) && !test?.tier)) { want = false; announce('unavailable') }
  else void build(tier)
  return view
}
