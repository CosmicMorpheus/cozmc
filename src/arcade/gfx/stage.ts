import { type Chunk, type Renderer3D, STEPS, type Step, TIERS, type TierName, type View, type ViewState } from './contract'
import { quiet } from './quiet'

/* ============================================================
   THE STAGE: puts a 3D picture under a game's own 2D canvas.
   The 2D canvas keeps the input, the focus and the HUD. Whatever
   goes wrong here, the game goes on in its classic drawing within
   one picture. Nothing is built or compiled while a run is on.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

const ON_KEY = 'cozmc-arcade-3d', TIER_KEY = 'cozmc-arcade-3d-tier', FX_KEY = 'cozmc-arcade-fx'
const here: Record<string, string> = {}                                   // choices, while the browser refuses to save them
const saved = (key: string) => { try { return here[key] ?? localStorage.getItem(key) } catch { return here[key] ?? null } }
const save = (key: string, v: string) => { try { localStorage.setItem(key, v); delete here[key] } catch { here[key] = v } }
const ORDER: readonly TierName[] = ['low', 'medium', 'high']
const TIME_TO_READY = 8000                                                // ms of idle time before giving up for this visit

/** For the tests and the picture tools only (see hook()). The stage fills in the lower half. */
export interface GfxHook {
  software?: boolean; tier?: TierName; governor?: boolean
  state?: ViewState; step?: Step; running?: TierName | null; T?: number; error?: unknown
  renderer?: Renderer3D<unknown> | null; gl?: WebGL2RenderingContext | null; canvas?: HTMLCanvasElement | null; rules?: unknown
  /** resolves with the state once loading has ended, whichever way */
  ready?: Promise<ViewState>
}
const hook = (): GfxHook | undefined =>
  (import.meta.env.DEV || import.meta.env.VITE_GFX_TEST === '1' ? (window as unknown as { __gfx?: GfxHook }).__gfx : undefined)

/* ---------------- the governor ---------------- */
export type Verdict = 'ok' | 'down' | 'down2' | 'classic'
/** Watches the time between pictures during a run and says when to do less. It never says to do more. */
export function governor() {
  const gaps = new Float64Array(60)
  let n = 0, skip = 30, slow = 0, T = 1000 / 60, medians: number[] = []
  const median = (a: ArrayLike<number>) => Float64Array.from(a).sort()[a.length >> 1]
  return {
    /** the display's own time between pictures: a phone locked to 30 a second isn't blamed on 3D */
    set display(ms: number) { T = Math.max(1000 / 60, Math.min(34, ms)) },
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
      const m = median(gaps), late = gaps.reduce((s, g) => s + (g > 1.5 * T ? 1 : 0), 0)
      medians.push(m)
      const awful = m > 1.8 * T
      slow = awful || m > 1.11 * T || late > gaps.length * 0.1 ? slow + 1 : 0
      if (!awful && slow < 2) return 'ok'
      return step === 3 ? 'classic' : awful && step < 2 ? 'down2' : 'down'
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
const drawnByProcessor = (gl: WebGL2RenderingContext) => {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  return !!info && /swiftshader|llvmpipe|softpipe|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))
}

class Stopped extends Error {}
class Unfit extends Error {}                                              // this browser or computer can't: 'unavailable', not 'classic'

/** Call from a game's create(), after its canvas has its logical size. `still` repaints the idle picture and does nothing during a run. */
export function stage<F, R>(ctx: CanvasRenderingContext2D, rules: R, still: () => void, load: () => Promise<Chunk<F, R>>): View<F> {
  const canvas = ctx.canvas, LW = canvas.width, LH = canvas.height
  const test = hook(), gov = governor()
  let state: ViewState = 'classic', gone = false
  let want = saved(ON_KEY) !== 'off', fx = saved(FX_KEY) !== 'off'
  let tier: TierName = (() => {
    const t = test?.tier ?? saved(TIER_KEY)
    return ORDER.find(x => x === t) ?? (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 'medium' : 'high')
  })()
  let r: Renderer3D<F> | null = null, glCanvas: HTMLCanvasElement | null = null, gl: WebGL2RenderingContext | null = null, lose: ((e: Event) => void) | null = null
  let built: TierName | null = null, ready = false, lost = false, losses = 0, job = 0
  let running = false, starting = false                                   // starting: begin() was called and the run's first picture is still to come
  let step: Step = 0, worst: Step = 0, cleanRuns = 0, noUp = false
  let k = 3, w = 0, h = 0, css = 0, dressed = false, was: string[] = []
  let drawing = false                                                     // inside frame() or render(): the game is drawing this very picture
  const repaint = (worn: boolean) => { if (worn && !running && !drawing) still() }
  let lastAt = 0, probe = 0, probed = false, resized = false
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
    r = null; glCanvas = null; gl = null; lose = null; ready = false; built = null; lost = false
    try { if (old) quiet(() => old.dispose()) } catch { /* it is going anyway */ }
    try { if (context && !context.isContextLost()) context.getExtension('WEBGL_lose_context')?.loseContext() } catch { /* likewise */ }
    c?.remove()
  }
  /** 3D has failed: classic from here on, for this visit or until the player asks again. */
  function fail(why: unknown, to: ViewState = why instanceof Unfit ? 'unavailable' : 'classic') {
    if (test) test.error = why
    if (import.meta.env.DEV && !(why instanceof Unfit)) console.warn('3D stopped:', why)
    job++; want = false
    const worn = dressed
    undress(); strip(); announce(to); repaint(worn)
  }
  const open = () => { if (running || gone) return; const go = openGate; openGate = []; go.forEach(f => f()) }

  async function build(t: TierName) {
    const me = ++job
    strip(); tier = t
    announce('loading')
    const mine = () => { if (gone || me !== job) throw new Stopped() }
    let slice = Date.now(), waited = 0
    const pause = async () => {
      mine()
      if (running) await new Promise<void>(go => openGate.push(go))
      else if (Date.now() - slice < 8) return
      do {
        await new Promise<void>(go => setTimeout(go))
        mine()
        if (running) await new Promise<void>(go => openGate.push(go))
      } while (running)
      mine()
      slice = Date.now()
    }
    const clock = setInterval(() => {                                     // counts idle time only
      if (gone || me !== job || ready) { clearInterval(clock); return }
      if (!running && !document.hidden && (waited += 250) >= TIME_TO_READY && !test?.software) fail(new Error('not ready in time'))
    }, 250)
    try {
      await new Promise<void>(go => setTimeout(go))                       // let create() finish and draw its picture
      await pause()
      if (!canvas.parentElement || typeof WebGL2RenderingContext === 'undefined') throw new Unfit()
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
      const made = quiet(() => chunk.create(rules, { gl: context, canvas: c, tier: t, halfFloatOnly: !full }))
      r = made; built = t
      await quiet(() => made.warm(pause))
      await pause()
      if (context.isContextLost()) throw new Error('context lost while building')
      step = worst = 0; ready = true
      still()                                                             // the idle picture asks frame(), which puts 3D on
    } catch (e) {
      if (!(e instanceof Stopped) && me === job && !gone && !lost) fail(e)
    } finally { clearInterval(clock) }
  }
  /** The graphics context went away. Classic now; build once more at the next idle moment; a second loss ends it for this visit. */
  function dropped() {
    if (!lost || gone) return
    if (++losses > 1) { fail(new Error('context lost twice')); return }
    const t = built ?? tier, worn = dressed
    job++; undress(); strip(); announce('loading'); rebuild = t; repaint(worn)
    if (!running) later(next, 500)
  }
  let rebuild: TierName | null = null
  const next = () => { if (rebuild && !running && want && fx) { const t = rebuild; rebuild = null; void build(t) } }
  const go = () => { if (ready) { announce('loading'); still() } else if (rebuild) { announce('loading'); later(next) } else void build(tier) }

  /* ---- speed ---- */
  /** Time 30 pictures of an idle page, to learn the display's own rate. */
  function look() {
    if (probed || test?.governor === false) return
    const id = ++probe, gaps: number[] = []
    let last = 0
    const tick = (now: number) => {
      if (gone || running || id !== probe || document.hidden) return      // tried again at the next idle picture
      if (last) gaps.push(now - last)
      last = now
      if (gaps.length < 30) { requestAnimationFrame(tick); return }
      gov.display = gaps.sort((a, b) => a - b)[15]; probed = true
      if (test) test.T = gov.display
    }
    requestAnimationFrame(tick)
  }
  function setStep(s: Step) { step = s; if (s > worst) worst = s; quiet(() => r?.setStep(s)); gov.settle(); if (test) test.step = s }
  function watch(now: number) {
    const gap = now - lastAt
    if (!lastAt || test?.governor === false) return
    const v = gov.gap(gap, step)
    if (v === 'ok') return
    if (v !== 'classic') { setStep(Math.min(STEPS.length - 1, step + (v === 'down2' ? 2 : 1)) as Step); return }
    if (built === 'low') { save(TIER_KEY, 'classic'); fail(new Error('too slow'), 'unavailable'); return }
    const lower = ORDER[ORDER.indexOf(built!) - 1]                        // classic for the rest of this run, then one tier down
    noUp = true; save(TIER_KEY, lower); undress(); strip(); tier = rebuild = lower; announce('loading')
  }
  /** Between runs: the only time the tier may change. */
  function afterRun() {
    if (!r || !built || test?.governor === false) return
    const at = ORDER.indexOf(built)
    let to = built
    if (worst >= 2) { cleanRuns = 0; noUp = true; to = ORDER[Math.max(0, at - 1)] }
    else if (worst === 0 && gov.easy) { if (++cleanRuns >= 2 && !noUp) { cleanRuns = 0; to = ORDER[Math.min(2, at + 1)] } }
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
  const back = () => { gov.settle(); lastAt = 0 }
  document.addEventListener('visibilitychange', back)

  function stop() {
    gone = true; job++; timers.forEach(clearTimeout); timers.clear()
    const waiting = openGate; openGate = []; waiting.forEach(f => f())    // they wake, see it is over, and stop
    seen?.disconnect(); document.removeEventListener('visibilitychange', back)
    undress(); strip(); announce('classic')
    if (views.get(ctx) === (view as unknown)) views.delete(ctx)
    if (live === me) live = null
  }
  const me = { retire() { if (gone) return; const worn = dressed; stop(); repaint(worn) } }
  live?.retire(); live = me

  /** The only place 2D and 3D are swapped. */
  function choose(idle: boolean): boolean {
    if (!idle) starting = false
    else if (running && !starting) { running = false; lastAt = 0; afterRun(); open(); if (rebuild) later(next, 50) }
    if (lost) dropped()
    if (state !== '3d') {
      if (ready && r && want && fx && !running) { dress(); announce('3d'); look() } else { undress(); return false }
    } else if (running && idle === false) {
      const now = performance.now()
      watch(now); lastAt = now
      if (state !== '3d') return false                                  // the governor has just given up
    }
    if (resized) dress()
    return true
  }

  const view: View<F> = {
    get state() { return state },
    get k() { return k },
    begin() { running = starting = true; gov.newRun(); lastAt = 0; probe++; worst = step },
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
        if (!ready) { job++; strip() }                                    // half built: stop. Finished: keep it for a change of mind.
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
  else if (saved(TIER_KEY) === 'classic' && !test?.tier) { want = false; announce('unavailable') }
  else void build(tier)
  return view
}
