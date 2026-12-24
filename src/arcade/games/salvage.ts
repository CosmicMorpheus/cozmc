import type { ArcadeGame, GameHooks, StartOptions } from '../types'
import { STICK_EVENT, notForTheGame, tilt } from '../keys'
import { sfx } from '../sfx'
import {
  HANDLING, HULL, MAX_RATE, MAX_SCORE, MODULES, POINTS, RULES, TICK_MS, cleanBonus, createSalvageState, fingerprint, played as asInput, recorder, replay, tickSalvage,
  type Input, type SalvageEvent, type SalvageState,
} from './salvageEngine'
import { AMBER, CAM, CYAN, H, PHOS, RED, TOW_CAM, W, drawCover, drawHud, drawWire, lesson, type Message, type View } from './salvageArt'
import { DEMO } from './salvageDemo'
import { RADIO, relayName, type Line } from './salvageRadio'
import type { Picture, SalvageScene } from './salvageScene'

/** The board's limits: the whole contract is worth MAX_SCORE, and nothing can earn faster than finishing it in
 * the shortest time the rules allow (MAX_RATE; tests/salvage.test.ts checks both against real runs). */
export const MAX_PER_SECOND = Math.ceil(MAX_RATE)

const VIEW_KEY = 'cozmc-salvage-view', RUN_KEY = 'cozmc-salvage-last-run', DAILY_KEY = 'cozmc-salvage-daily-run', TAUGHT_KEY = 'cozmc-salvage-taught'
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* private mode: nothing is kept */ } }

/** Nightshift Salvage is a working title (inside the team: Space Debris) and this is its first mission, Last Ferry,
 * built from simple shapes (docs/asteroid-game/PLAN.md). It is listed under IN_THE_WORKS in ./index.ts, so no
 * ordinary build shows it. The id is written into every score: this one is for test sites only, and the permanent
 * one is settled before the first public score, never after. */
export const salvage: ArcadeGame = {
  id: 'salvage-preview', title: 'Nightshift Salvage', subtitle: 'Last Ferry', playtest: true,
  tagline: 'Tow three dead satellites out of the lane before the last ferry leaves.',
  controls: ['Arrows or W A S D to fly: tap to nudge, hold to go. The tug cruises on its own', 'Space latches the module in the brackets, and lets it go', 'Tow it through the recycler ring: it swings wide behind you', 'A controller works too. V changes the picture'],
  width: W, height: H, maxScore: MAX_SCORE, maxPerSecond: MAX_PER_SECOND,
  maxLives: HULL, levelLabel: 'Cleared', touch: ['stick', 'tow'], pauseButton: true,
  drawCover,
  create(canvas: HTMLCanvasElement, hooks: GameHooks) {
    const ctx = canvas.getContext('2d')!
    let state = createSalvageState(DEMO.seed), rec = recorder(DEMO.seed)
    let running = false, played = false, paused = false, destroyed = false, raf = 0, last = 0, accumulator = 0, time = 0
    let message: Message | undefined, radio: (Line & { life: number }) | undefined, latched = false, scrapeAt = -Infinity
    let scene: SalvageScene | null = null, picture: Picture = 'full', shownFor = 0
    { const kept = read(VIEW_KEY); if (kept === '640' || kept === '320') picture = Number(kept) as 640 | 320 }
    const eye = { x: 0, y: CAM.up, back: CAM.back as number }
    const held = new Set<string>(), stick = { x: 0, y: 0 }, keys = { x: 0, y: 0 }
    const letGo = () => { held.clear(); stick.x = stick.y = keys.x = keys.y = 0 }
    let lift: number = CAM.up
    let teaching = !read(TAUGHT_KEY), told = ''   // the lesson runs until this device's first delivery; it only shows words, so a Daily run is the same with or without it
    let tapped = false   // a tow press that came and went between two frames still counts
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)')
    const reduced = () => motionQuery.matches

    /* the demo: the recorded contract, played before the first run, and replayed unseen once as a check of this device */
    const sound = fingerprint(replay(DEMO)) === DEMO.fingerprint
    let demo = createSalvageState(DEMO.seed), demoNext = 0, demoInput: Input = {}
    function demoTick() {
      if (demo.over) { demo = createSalvageState(DEMO.seed); demoNext = 0; demoInput = {} }
      while (demoNext < DEMO.changes.length && DEMO.changes[demoNext][0] <= demo.tick) { const c = DEMO.changes[demoNext++]; demoInput = asInput(c) }
      tickSalvage(demo, demoInput)
    }
    const shown = () => (played ? state : demo)

    /* the 3D scene arrives a moment after the cabinet opens; until then, and on a device that can't draw it, the 2D view plays */
    // The instruments are laid out on 640 × 480 and drawn at the screen's own sharpness, up to three times that.
    let fine = 0, taken = false, build3D: (() => boolean) | undefined
    function size() {
      const real = (canvas.clientWidth || W) * (window.devicePixelRatio || 1), next = picture === 'full' ? Math.min(3, Math.max(1, Math.ceil(real / W * 4) / 4)) : 1
      if (next !== fine) { fine = next; canvas.width = W * fine; canvas.height = H * fine; canvas.style.imageRendering = picture === 'full' ? 'auto' : '' }
      ctx.setTransform(fine, 0, 0, fine, 0, 0)
      scene?.setPicture(picture, Math.round(Math.min(real, W * fine) * H / W))
    }
    size()
    let sizing = 0
    const watch = new ResizeObserver(() => { clearTimeout(sizing); sizing = window.setTimeout(() => { if (!destroyed && picture === 'full') { size(); draw() } }, 200) })
    watch.observe(canvas)
    import('./salvageScene').then(m => {
      build3D = () => {
        scene?.dispose(); scene = null; taken = false
        try { scene = m.createScene(coarse.matches); if (!scene.full && picture === 'full') picture = 640; size() } catch { scene = null; return false }
        return true
      }
      if (!destroyed && !build3D()) { hooks.onStatus?.('This device can’t draw the 3D view, so the lane is shown flat.') }
    }, () => { /* offline before the 3D code was ever fetched: the 2D view stays */ })

    /* controls: keys (the touch stick and button press the same keys) and a controller */
    let source: 'keys' | 'pad' = 'keys', padKind = 'A', padTow = false, padPauseHeld = false
    function pad(): Input | null {
      let pads: (Gamepad | null)[] = []
      try { pads = navigator.getGamepads?.() ?? [] } catch { return null }   // a page without permission for controllers
      for (const p of pads) {
        if (!p?.connected) continue
        const b = (i: number) => !!p.buttons[i]?.pressed, ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0
        const x = b(14) ? -1 : b(15) ? 1 : tilt(ax), y = b(12) ? 1 : b(13) ? -1 : -tilt(ay)
        const pause = b(9)
        if (pause && !padPauseHeld && running) setPaused(!paused)
        padPauseHeld = pause; padTow = b(0)
        if (x || y || padTow) { source = 'pad'; padKind = /054c|dualsense|dualshock|playstation/i.test(p.id) ? '✕' : 'A' }
        return { x, y, tow: padTow }
      }
      return null
    }
    function rumble(strength: number, ms: number) {
      if (source !== 'pad' || reduced()) return
      try { for (const p of navigator.getGamepads?.() ?? []) (p as any)?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch?.(() => {}) } catch { /* no rumble here */ }
    }
    /** A key is all or nothing, so a held one starts at just under half and is full a tenth of a second later: a tap is a nudge. */
    const ease = (now: number, want: number) => !want ? 0 : now * want > 0 ? Math.max(-1, Math.min(1, now + want * 0.1)) : want * 0.4
    const input = (): Input => {
      const p = pad()
      const kx = (held.has('arrowright') || held.has('d') ? 1 : 0) - (held.has('arrowleft') || held.has('a') ? 1 : 0)
      const ky = (held.has('arrowup') || held.has('w') ? 1 : 0) - (held.has('arrowdown') || held.has('s') ? 1 : 0)
      const tow = tapped || held.has(' ') || !!p?.tow
      tapped = false
      keys.x = ease(keys.x, kx); keys.y = ease(keys.y, ky)
      return { x: keys.x || stick.x || p?.x || 0, y: keys.y || stick.y || p?.y || 0, tow }
    }
    const prompt = () => source === 'pad' ? padKind : coarse.matches ? 'TOW' : 'SPACE'

    const hud = () => hooks.onHud({ score: state.score, lives: Math.max(0, state.hull), level: state.delivered })
    const status = (text: string) => hooks.onStatus?.(text)
    const say = (text: string, color: string, life = 2.2) => { message = { text, color, life } }
    const call = (line: Line, life = 4) => { radio = { ...line, life } }
    const GAME_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' '])

    function setPaused(value: boolean) {
      if (!running || paused === value) return
      paused = value; accumulator = 0; last = performance.now(); letGo(); tapped = false
      hooks.onEvent?.('pause', Number(paused))
      status(paused ? 'Paused. The lane is covered. Press P or tap to play on.' : 'Playing.')
    }
    const pictureName = () => picture === 'full' ? 'FULL' : `CLASSIC ${picture}`
    function changeView() {
      picture = picture === 'full' ? 640 : picture === 640 ? 320 : scene && !scene.full ? 640 : 'full'
      write(VIEW_KEY, String(picture)); size(); draw()
      status(picture === 'full' ? 'The full picture.' : `The classic picture, ${picture} pixels across.`)
    }
    const key = (e: KeyboardEvent) => {
      if (notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (k === 'v' && !e.repeat) { changeView(); return }
      if (!running) return
      if (k === 'p' || k === 'escape') { if (!e.repeat && (k === 'p' || paused)) setPaused(!paused); return }
      if (!GAME_KEYS.has(k)) return
      if (k === ' ' && (e.target as HTMLElement | null)?.closest?.('button, a')) return
      e.preventDefault()
      if (paused) { if (!e.repeat && k === ' ') setPaused(false); return }
      if (k === ' ' && !e.repeat) tapped = true
      held.add(k); source = 'keys'
    }
    const release = (e: KeyboardEvent) => { held.delete(e.key.toLowerCase()) }
    const visibility = () => { accumulator = 0; last = performance.now(); letGo(); if (document.hidden) setPaused(true) }
    const blur = () => { letGo() }
    // the touch stick: how far the thumb has slid, both ways
    const slide = (e: Event) => { const at = (e as CustomEvent<{ x: number; y: number }>).detail, on = running && !paused; stick.x = on ? tilt(at.x) : 0; stick.y = on ? -tilt(at.y) : 0; if (on) source = 'keys' }
    // while paused: a tap on the bottom strip changes the picture's size, a tap anywhere else plays on
    const tap = (e: PointerEvent) => { if (!running || !paused) return; if (e.offsetY > canvas.clientHeight * 0.85) changeView(); else setPaused(false) }

    function effects(events: SalvageEvent[]) {
      for (const e of events) {
        switch (e.type) {
          case 'latch': sfx.tone(880, 0.05); setTimeout(() => sfx.tone(1320, 0.07), 50); say('LATCHED', PHOS); if (!latched) { latched = true; call(RADIO.latch(e.id)) } status(`${relayName(e.id)} latched. Tow it through the recycler ring ahead.`); break
          case 'release': sfx.tone(520, 0.15, 'triangle', 0.05, -260); say('LET GO', AMBER, 1.4); status('You let the module go. It drifts, then settles in the lane.'); break
          case 'taut': sfx.tone(260, 0.16, 'sawtooth', 0.035, 420); rumble(0.5, 120); break   // the winch, rising as the line pulls tight
          case 'deliver':
            if (teaching) { teaching = false; write(TAUGHT_KEY, '1') }
            sfx.level(); say(`RECYCLED +${e.points}   HANDLING +${e.condition + e.steady + e.docking}`, PHOS, 2.6); call(RADIO.delivery)
            hooks.onEvent?.('salvage-deliver', state.delivered)
            status(`${relayName(e.id)} recycled: ${e.points} points. Handling: condition ${e.condition}, steady tow ${e.steady}, docking ${e.docking}. ${MODULES - state.delivered} to go.`)
            break
          case 'miss': sfx.tone(200, 0.3, 'sawtooth', 0.05, -60); say('WIDE OF THE RING', AMBER); status('The module went wide of the recycler ring. Bring it through the next one.'); break
          case 'bump':
            if (e.who === 'cargo' && state.tick - scrapeAt > 300) { scrapeAt = state.tick; call(RADIO.scrape) }
            sfx.hit(); rumble(1, 220); say(e.who === 'tug' ? 'HULL HIT' : 'THE LOAD HIT WRECKAGE', RED)
            status(e.who === 'tug' ? `The tug hit ${e.kind === 'asteroid' ? 'an asteroid' : 'wreckage'}. Hull ${Math.max(0, state.hull)} of ${HULL}.` : 'The load swung into wreckage. That costs some of its condition, and points.')
            break
          case 'settle': status('The module you let go has settled in the lane. It is still in the way.'); break
          case 'lane-clear': sfx.start(); say('LANE CLEAR. THE FERRY IS CROSSING', PHOS, 4.5); call(RADIO.ferry, 4.8); status('The lane is clear. The lights turn green and the last ferry crosses.'); break
          case 'over': break
        }
      }
    }
    function finish() {
      running = false; accumulator = 0; letGo(); hud()
      const run = rec.finish(state)
      if (run.day != null) {   // the day's best run has its own place, so playing on doesn't lose the one that was posted
        let best: { day?: number; score?: number; rules?: number } = {}
        try { best = JSON.parse(read(DAILY_KEY) ?? '{}') ?? {} } catch { /* unreadable: replaced */ }
        if (best.day !== run.day || best.rules !== run.rules || run.score > (best.score ?? -1)) write(DAILY_KEY, JSON.stringify(run))
      }
      write(RUN_KEY, JSON.stringify(run))   // the inputs of the run, kept on this device so it can be replayed and checked
      const got = `${state.delivered} of ${MODULES} modules recycled`
      const detail = state.reason === 'ferry' ? `The ferry crossed · handling ${state.handling} of ${MODULES * HANDLING}${cleanBonus(state) === POINTS.clean ? ' · tug unhurt' : ''}` : state.reason === 'hull' ? `${RADIO.hull.text} · ${got}` : `${RADIO.time.text} · ${got}`
      if (state.reason === 'ferry') { hooks.onEvent?.('salvage-ferry', 1); setTimeout(() => { if (!destroyed) sfx.start() }, 250) } else sfx.over()
      status(`${state.reason === 'ferry' ? 'Contract complete.' : 'The shift is over.'} ${detail.replace(' · ', '. ')}.`)
      hooks.onOver({ score: state.score, ms: Math.round(state.tick * TICK_MS), detail })
    }
    function draw() {
      const s = shown()
      // (nothing over the last frame of a run: the share card is made from it)
      const foot = running && paused ? `PICTURE: ${pictureName()} · V OR TAP HERE TO CHANGE`
        : !played ? `RULES ${RULES} · CHECK ${DEMO.fingerprint} ${sound ? 'OK' : 'DIFFERS ON THIS DEVICE'}${scene ? '' : ' · 2D VIEW'}` : undefined
      const hint = teaching && running ? lesson(s, prompt()) : ''
      const view: View = { hint, eye, time, reduced: reduced(), running, paused: running && paused, prompt: prompt(), message, radio, foot }
      let drawn = false
      if (scene?.lost()) taken = true
      else if (taken) build3D?.()   // given back empty: the sky, Earth and light were painted there, so all of it is made again
      if (scene && !scene.lost()) {   // graphics taken away: the 2D view plays until they come back
        try { scene.render(s, view); ctx.imageSmoothingEnabled = picture === 'full'; ctx.drawImage(scene.canvas, 0, 0, W, H); drawn = true }
        catch { scene.dispose(); scene = null }
      }
      if (!drawn) drawWire(ctx, s, view)
      drawHud(ctx, s, view)
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.max(0, Math.min(50, now - last || 0)); last = now
      const live = running && !paused, attract = !played && !reduced()
      let steps = 0
      const moving = (live || attract) && !document.hidden
      if (moving) {
        accumulator += dt; time += dt / 1000
        // a screen's frames come a hair early or late: without this one now and then would hold two steps, and the next none
        if (Math.abs(accumulator - TICK_MS) < 0.6) accumulator = TICK_MS
        while (accumulator >= TICK_MS && steps < 4) {
          accumulator -= TICK_MS; steps++
          if (!live) { demoTick(); continue }
          const now = input()
          rec.note(state, now)
          effects(tickSalvage(state, now))
          if (state.over) { finish(); break }
        }
        if (live && running && teaching) { const now = lesson(state, prompt()); if (now !== told) { told = now; if (now) status(`${now.toLowerCase().replace(/(^|\. )\w/g, c => c.toUpperCase())}.`) } }
        if (message) message.life -= dt / 1000
        if (radio) radio.life -= dt / 1000
        if (live && running) hud()   // every frame: the cabinet drops updates that come too close together
      } else pad()   // still listen for a controller's pause button
      // the camera follows the tug loosely, and hardly at all for someone who asked for less motion
      const s = shown(), follow = reduced() ? 0.55 : 0.8, ease = Math.min(1, dt / 140)
      const loaded = s.towing >= 0 && !reduced(), back = loaded ? TOW_CAM.back : CAM.back, up = loaded ? TOW_CAM.up : CAM.up, drift = Math.min(1, dt / 380)
      lift += (up - lift) * drift; eye.back += (back - eye.back) * drift
      eye.x += (s.tug.x * follow - eye.x) * ease; eye.y += (s.tug.y * follow + lift - eye.y) * ease
      // nothing has moved since the last frame on a screen faster than the rules' 60 a second: leave it, and save the battery
      if (moving && !steps) return
      if (live && scene) {
        if (shownFor && scene.pace(now - shownFor) === 'out') { picture = 640; size(); status('This device draws the classic picture more smoothly, so the game has switched to it. Press V to change it back.') }
        shownFor = now
      } else shownFor = 0
      draw()
    }
    addEventListener('keydown', key); addEventListener('keyup', release); addEventListener('blur', blur); addEventListener(STICK_EVENT, slide)
    document.addEventListener('visibilitychange', visibility)
    canvas.addEventListener('pointerdown', tap)
    last = performance.now(); draw(); raf = requestAnimationFrame(frame)
    return {
      start(o?: StartOptions) {
        const seed = o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000)
        state = createSalvageState(seed); rec = recorder(seed, o?.day)
        running = true; played = true; paused = false; letGo(); message = undefined; tapped = false; latched = false; scrapeAt = -Infinity; told = ''; call(RADIO.start); scene?.cut(); shownFor = 0
        accumulator = 0; last = performance.now(); hud()
        say('LAST FERRY: CLEAR THE LANE', CYAN, 3)
        status(`Last Ferry. ${MODULES} dead satellite modules are in the lane. Latch each one and tow it through a recycler ring. Mind the wreckage: the load swings wide.`)
        sfx.start()
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf); watch.disconnect(); clearTimeout(sizing)
        removeEventListener('keydown', key); removeEventListener('keyup', release); removeEventListener('blur', blur); removeEventListener(STICK_EVENT, slide)
        document.removeEventListener('visibilitychange', visibility)
        canvas.removeEventListener('pointerdown', tap)
        scene?.dispose(); scene = null
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused,
      setSkin() { draw() },   // (the cabinet calls this once the pixel font has loaded: repaint)
    }
  },
}
