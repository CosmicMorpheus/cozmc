import type { ArcadeGame, GameHooks, GameResult, StartOptions } from '../types'
import { FIRE_CANCEL_EVENT, STICK_EVENT, notForTheGame, tilt } from '../keys'
import { sfx } from '../sfx'
import {
  DAILY_RIG, HANDLING, HULL, LASER, LEVELS, MAX_CHAIN, MAX_RATE, MAX_SCORE, MODULES, POINTS, RULES, TICK_MS, ahead, cleanBonus, createSalvageState, extras, FERRY_TICKS, fingerprint, levelTicks, played as asInput, recorder, replay, rigFor, tickSalvage,
  type Input, type Rig, type SalvageEvent, type SalvageState,
} from './salvageEngine'
import { AMBER, CAM, CYAN, H, PHOS, RED, TOW_CAM, W, drawCover, drawHud, drawWire, lateSplit, lesson, type Card, type Message, type Recoil, type Spark, type View } from './salvageArt'
import { SALVAGE_ID, verifyDaily } from './salvageDaily'
import { DEMO } from './salvageDemo'
import { demoAt, introPages, type Clip } from './salvageIntro'
import { RADIO, relayName, type Line } from './salvageRadio'
import type { Picture, SalvageScene } from './salvageScene'

/** The board's limits: a Daily run, and each level of Free Play, is worth MAX_SCORE, and nothing can earn faster than finishing it in
 * the shortest time the rules allow (MAX_RATE; tests/salvage.test.ts checks both against real runs). */
export const MAX_PER_SECOND = Math.ceil(MAX_RATE)

/** The controls, in a few short lines. The introduction (salvageIntro.ts) explains the rest. */
function briefing(rig: Rig, touch: boolean, daily: boolean) {
  const more = daily || rig.fast ? '' : ' · upgrades each level'
  const split = rig.tier === 3 ? ', hold down to split big ones' : ''
  return touch
    ? ['Stick: fly', 'TOW: latch or detach', `FIRE: tap for small rocks${split}`, `Laser: ${LASER[rig.tier]}${more}`]
    : ['Arrows or WASD: fly', 'Space: latch or detach', `F or click: tap for small rocks${split}`, `Laser: ${LASER[rig.tier]}${more || ' · V changes the view'}`]
}

type Handling = Pick<Extract<SalvageEvent, { type: 'deliver' }>, 'condition' | 'steady' | 'docking'>

/** Keep the last delivery and surviving hull visible after the ferry takes over the lane. */
function salvageResult(state: SalvageState, totals: Handling, n: number, news = ''): GameResult {
  const won = state.reason === 'ferry', across = state.level - (won ? 0 : 1), left = state.reason === 'hull' ? RADIO.hull.text : RADIO.time.text
  const detail = state.chain
    ? `${won ? 'Every ferry is home' : left} · ${across} ${across === 1 ? 'ferry' : 'ferries'} across${news}`
    : won
    ? `Handling ${state.handling}/${MODULES * HANDLING} · Hull bonus +${cleanBonus(state)}`
    : `${left} · ${n} of ${MODULES} satellites recycled`
  return {
    score: state.score, ms: Math.round(state.tick * TICK_MS), detail,
    victory: state.chain ? won ? `All ${LEVELS} levels` : across ? `Level ${state.level} reached` : undefined : won ? 'Ferry crossed' : undefined,
    finalHud: { score: state.score, lives: Math.max(0, state.hull), level: state.level },
    breakdown: n ? [
      { label: 'Condition', points: totals.condition, max: n * POINTS.condition },
      { label: 'Steady tow', points: totals.steady, max: n * POINTS.steady },
      { label: 'Docking', points: totals.docking, max: n * POINTS.docking },
    ] : undefined,
  }
}

const VIEW_KEY = 'cozmc-salvage-view', RUN_KEY = 'cozmc-salvage-last-run', DAILY_KEY = 'cozmc-salvage-daily-run', TAUGHT_KEY = 'cozmc-salvage-taught', DONE_KEY = 'cozmc-salvage-contracts'
/** The card between two levels moves on by itself after this long. */
const CARD_MS = 10_000
const read = (key: string) => { try { return localStorage.getItem(key) } catch { return null } }
const write = (key: string, value: string) => { try { localStorage.setItem(key, value) } catch { /* private mode: nothing is kept */ } }

/** How often the graphics were taken away from the 3D view since the page was opened, in however many openings of the game. After the second time the
 * flat view stays: a graphics card that can't bear the picture isn't asked for it again and again, for it may take the whole browser's graphics down. */
let losses = 0

/** Nightshift Salvage: The Scrap Belt (inside the team: Space Debris; its mission was once called Last Ferry),
 * built from simple shapes (docs/asteroid-game/PLAN.md). Its id is written into every score and picks each day's
 * Daily route, so it never changes. */
export const salvage: ArcadeGame = {
  id: SALVAGE_ID, title: 'Nightshift Salvage', subtitle: 'The Scrap Belt', shortTitle: 'Nightshift',
  coverArt: '/assets/nightshift-salvage/cover.webp',
  coverArtClean: '/assets/nightshift-salvage/cover-clean.webp',   // text-free (ChatGPT, 31 Dec 2026); the title comes from the page
  tagline: 'Tow three dead satellites out of the lane before the last ferry leaves.',
  controls: ['Arrows or WASD to fly', 'Space to latch or detach', 'Tow each load through a ring', 'Tap F or click for small rocks'],
  width: W, height: H, maxScore: MAX_CHAIN, maxPerSecond: MAX_PER_SECOND, dailyLimits: { maxScore: MAX_SCORE, maxPerSecond: MAX_PER_SECOND },
  maxLives: HULL, levelLabel: 'Level', touch: ['stick', 'laser', 'tow'], pauseButton: true,
  drawCover,
  create(canvas: HTMLCanvasElement, hooks: GameHooks) {
    const ctx = canvas.getContext('2d')!
    let state = createSalvageState(DEMO.seed), rec = recorder(DEMO.seed)
    let running = false, played = false, paused = false, destroyed = false, raf = 0, last = 0, accumulator = 0, time = 0
    let message: Message | undefined, radio: (Line & { life: number }) | undefined, latched = false, scrapeAt = -Infinity
    const sparks: Spark[] = []
    const totals: Handling = { condition: 0, steady: 0, docking: 0 }
    let recycled = 0, began: Rig = DAILY_RIG   // over the whole run: satellites recycled, and what it started with
    let card: Card | undefined, waited = 0     // between two levels: the lane is held still until the pilot is ready
    let recoil: Recoil | undefined
    let done = Math.max(0, Math.floor(Number(read(DONE_KEY)) || 0))   // Free Play contracts finished on this device: they upgrade the laser
    let scene: SalvageScene | null = null, picture: Picture = 'full', shownFor = 0
    { const kept = read(VIEW_KEY); if (kept === '640' || kept === '320') picture = Number(kept) as 640 | 320 }
    const eye = { x: 0, y: CAM.up as number, back: CAM.back as number }
    const held = new Set<string>(), stick = { x: 0, y: 0 }, keys = { x: 0, y: 0 }
    let mouse = false, fired = false, carry = false   // fired: a press that came and went between two frames; carry: a shot was charging when the controls were taken away
    /** Every control is let go. A shot that was charging is kept, not fired: it goes when fire is next pressed and let go. */
    const letGo = () => { carry = running && !state.over && state.tier === 3 && state.fireHeld; held.clear(); mouse = fired = tapped = false; stick.x = stick.y = keys.x = keys.y = 0 }
    /** Only tow and fire are let go: between two levels, steering already held is kept. */
    const letGoButtons = () => { held.delete(' '); held.delete('f'); mouse = fired = tapped = carry = false }
    let lift: number = CAM.up
    let teaching = !read(TAUGHT_KEY), told = ''   // the lesson runs until this device's first delivery; it only shows words, so a Daily run is the same with or without it
    let tapped = false   // a tow press that came and went between two frames still counts
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)'), coarse = matchMedia('(pointer: coarse)')
    const reduced = () => motionQuery.matches
    let touch = coarse.matches, lastFire = touch ? 'FIRE' : 'F', padTrigger = false

    /* the demo: the recorded contract, played before the first run, and replayed unseen once as a check of this device */
    const sound = fingerprint(replay(DEMO)) === DEMO.fingerprint
    let demo = createSalvageState(DEMO.seed), demoNext = 0, demoInput: Input = {}
    let clip: Clip | null = null, lifted = 0, frozen = 0   // the introduction: the part of the demo being shown, and how far the picture is moved up to clear the words
    function seek(tick: number) {
      const at = demoAt(tick); demo = at.state; demoNext = at.next; demoInput = at.input
      frozen = 0; sparks.length = 0; accumulator = 0; eye.x = demo.tug.x * 0.8; lift = demo.towing >= 0 ? TOW_CAM.up : CAM.up; eye.back = (demo.towing >= 0 ? TOW_CAM : CAM).back as number; eye.y = demo.tug.y * 0.8 + lift
      scene?.cut()
    }
    function demoTick() {
      if (clip && demo.tick >= clip.to) seek(clip.from)
      if (clip?.hold === demo.tick && frozen++ < 75) return
      if (demo.over) { demo = createSalvageState(DEMO.seed); demoNext = 0; demoInput = {} }
      while (demoNext < DEMO.changes.length && DEMO.changes[demoNext][0] <= demo.tick) { const c = DEMO.changes[demoNext++]; demoInput = asInput(c) }
      const events = tickSalvage(demo, demoInput)
      if (clip) for (const e of events) if (e.type === 'burst' || e.type === 'split') burst(e, e.type === 'split' ? 40 : 16, true, 0.25)
    }
    const shown = () => (played ? state : demo)

    /* the 3D scene arrives some seconds after the cabinet opens; until then, and on a device that can't draw it, the 2D view plays */
    // The instruments are laid out on 640 × 480 and drawn at the screen's own sharpness, up to four times that, whatever size the picture behind them is.
    let fine = 0, taken = false, making = false
    function size() {
      const real = (canvas.clientWidth || W) * (window.devicePixelRatio || 1), next = Math.min(4, Math.max(1, Math.ceil(real / W * 4) / 4))
      if (next !== fine) { fine = next; canvas.width = W * fine; canvas.height = H * fine; canvas.style.imageRendering = 'auto' }
      ctx.setTransform(fine, 0, 0, fine, 0, 0)
      scene?.setPicture(picture, Math.round(Math.min(real, W * fine) * H / W))
    }
    size()
    let sizing = 0
    const watch = new ResizeObserver(() => { clearTimeout(sizing); sizing = window.setTimeout(() => { if (!destroyed) { size(); draw() } }, 200) })
    watch.observe(canvas)
    /** The pilot has the controls. Meanwhile nothing of the 3D scene is made, and the picture never changes from flat to 3D: that is done before and after
     * a run, while it is paused, and on the card between two levels. */
    const flying = () => running && !paused && !card
    /** Lets the page draw, and waits for as long as a run is flown or nobody is looking. */
    const rest = async () => {
      const busy = () => flying() || document.hidden
      do await new Promise<void>(go => setTimeout(go, busy() ? 200 : 0)); while (busy() && !destroyed)
      if (destroyed) throw new Error('the cabinet was closed')
    }
    async function build3D() {
      if (making) return
      making = true
      const m = await import('./salvageScene').catch(() => null)   // offline before the 3D code was ever fetched: the 2D view stays
      try {
        while (m && losses < 2 && !scene) {
          await rest()
          try { scene = await m.createScene(coarse.matches, picture, createSalvageState(DEMO.seed), rest) }
          catch (e) { if (!(e instanceof m.Taken)) throw e; losses++; await new Promise(go => setTimeout(go, 500)) }   // (time for the browser to find its feet)
        }
        if (m && !scene) throw new Error('taken away twice')
        if (scene) { if (!scene.full && picture === 'full') picture = 640; size() }
      } catch { if (!destroyed) hooks.onStatus?.('This device can’t draw the 3D view, so the lane is shown flat.') }
      making = false
    }
    void build3D()

    /* controls: keys (the touch stick and button press the same keys) and a controller */
    let source: 'keys' | 'pad' = 'keys', padKind = 'A', padTow = false, padFire = false, padPauseHeld = false
    function pad(): Input | null {
      let pads: (Gamepad | null)[] = []
      try { pads = navigator.getGamepads?.() ?? [] } catch { return null }   // a page without permission for controllers
      for (const p of pads) {
        if (!p?.connected) continue
        const b = (i: number) => !!p.buttons[i]?.pressed, ax = p.axes[0] ?? 0, ay = p.axes[1] ?? 0
        const x = b(14) ? -1 : b(15) ? 1 : tilt(ax), y = b(12) ? 1 : b(13) ? -1 : -tilt(ay)
        const pause = b(9)
        if (pause && !padPauseHeld && running) setPaused(!paused)
        padPauseHeld = pause; padTow = b(0); padFire = b(2) || b(7)
        if (x || y || padTow || padFire) {
          source = 'pad'; padKind = /054c|dualsense|dualshock|playstation/i.test(p.id) ? '✕' : 'A'
          if (padFire) padTrigger = b(7)
        }
        return { x, y, tow: padTow, fire: padFire }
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
      const pressed = held.has('f') || mouse || !!p?.fire
      if (pressed || fired) carry = false
      const fire = pressed || fired || carry
      tapped = fired = false
      keys.x = ease(keys.x, kx); keys.y = ease(keys.y, ky)
      return { x: keys.x || stick.x || p?.x || 0, y: keys.y || stick.y || p?.y || 0, tow, fire }
    }
    const trigger = () => source !== 'pad' ? lastFire : padKind === '✕' ? (padTrigger ? 'R2' : '□') : (padTrigger ? 'RT' : 'X')
    const prompt = () => source === 'pad' ? padKind : touch ? 'TOW' : 'SPACE'

    const hud = () => hooks.onHud({ score: state.score, lives: Math.max(0, state.hull), level: state.level })
    const status = (text: string) => hooks.onStatus?.(text)
    const say = (text: string, color: string, life = 2.2) => { message = { text, color, life } }
    const call = (line: Line, life = 4) => { radio = { ...line, life } }
    /** Satellites are numbered on from level to level. */
    const relay = (id: number) => id + MODULES * (state.level - 1)
    const GAME_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'f'])

    function setPaused(value: boolean) {
      if (!running || paused === value) return
      paused = value; accumulator = 0; last = performance.now(); letGo()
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
      if (card && !paused && !e.repeat && (k === ' ' || k === 'f' || k === 'enter')) {
        if ((e.target as HTMLElement | null)?.closest?.('button, a')) return
        touch = !e.isTrusted && e.target === window; source = 'keys'
        e.preventDefault(); flyOn(); return
      }
      if (!GAME_KEYS.has(k)) return
      if (k === ' ' && (e.target as HTMLElement | null)?.closest?.('button, a')) return
      e.preventDefault()
      if (paused) { if (!e.repeat && k === ' ') setPaused(false); return }
      if (card) { if (k !== ' ' && k !== 'f') held.add(k); return }   // a turn begun on the card carries into the level
      if (k === ' ' && !e.repeat) tapped = true
      touch = !e.isTrusted && e.target === window
      if (k === 'f' && !e.repeat) { lastFire = touch ? 'FIRE' : 'F'; fired = true }
      else if (!mouse && !held.has('f') && !carry && (lastFire === 'FIRE') !== touch) lastFire = touch ? 'FIRE' : 'F'
      held.add(k); source = 'keys'
    }
    const release = (e: KeyboardEvent) => { held.delete(e.key.toLowerCase()) }
    const visibility = () => { accumulator = 0; last = performance.now(); letGo(); if (document.hidden) setPaused(true) }
    const blur = () => { letGo() }
    // the touch stick: how far the thumb has slid, both ways
    const slide = (e: Event) => {
      const at = (e as CustomEvent<{ x: number; y: number }>).detail, on = running && !paused
      stick.x = on ? tilt(at.x) : 0; stick.y = on ? -tilt(at.y) : 0
      if (on && (at.x || at.y)) { source = 'keys'; touch = true; if (!mouse && !held.has('f')) lastFire = 'FIRE' }
    }
    // while paused: a tap on the bottom strip changes the picture's size, a tap anywhere else plays on
    const tap = (e: PointerEvent) => { if (running && !paused && card) { flyOn(); return } if (!running || !paused) return; if (e.offsetY > canvas.clientHeight * 0.85) changeView(); else setPaused(false) }

    // the left mouse button fires; a finger on the picture doesn't, since touch has a button for it
    const down = (e: PointerEvent) => {
      if (running && !paused && !card && e.pointerType === 'mouse' && e.button === 0) {
        mouse = fired = true; source = 'keys'; lastFire = 'LEFT MOUSE'; touch = false
      }
    }
    // A lost pointer isn't a deliberate release. Keep the existing charge until the next press and lift.
    const cancelShot = () => { fired = false; carry = running && !state.over && state.tier === 3 && state.fireHeld }
    const cancelTouch = () => { held.delete('f'); cancelShot() }
    // (with two buttons down, letting go of one arrives as a move)
    const up = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || !mouse) return
      if (e.type === 'pointercancel') { mouse = false; cancelShot() }
      else if (!(e.buttons & 1)) mouse = false
    }

    /** Bits thrown out from a point in the lane. For looks alone: the run never reads them. */
    function burst(at: { x: number; y: number; z: number }, n: number, hot: boolean, speed: number) {
      if (reduced()) n = Math.ceil(n / 3)
      const tz = shown().tug.z, z = tz + ahead(at.z, tz)
      for (let i = 0; i < n && sparks.length < 110; i++) { const a = i * 2.4, b = ((i * 0.618) % 1) * 2 - 1, r = Math.sqrt(1 - b * b), v = speed * (0.5 + ((i * 0.37) % 1)); sparks.push({ x: at.x, y: at.y, z, vx: Math.cos(a) * r * v, vy: Math.sin(a) * r * v, vz: b * v + 0.2, life: 1, hot }) }
    }
    function scatter(ticks: number) {
      for (let i = sparks.length - 1; i >= 0; i--) { const k = sparks[i]; k.x += k.vx * ticks; k.y += k.vy * ticks; k.z += k.vz * ticks; k.life -= ticks / 45; if (k.life <= 0) sparks.splice(i, 1) }
    }

    /** The ferry is across: hold the lane and show what the next level brings. */
    function levelUp(e: Extract<SalvageEvent, { type: 'level' }>) {
      const had = rigFor(done), next = rigFor(++done), seconds = levelTicks(e.level) / 60; write(DONE_KEY, String(done))
      const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
      const news = next.tier !== had.tier ? [`NEW LASER: ${LASER[next.tier].toUpperCase()}`, next.tier === 3 ? 'HOLD FIRE TO SPLIT THE BIG ROCKS' : 'THREE SHOTS SPREAD OUT']
        : next.fast !== had.fast ? ['FASTER ON THE OPEN STRAIGHTS'] : []
      letGoButtons(); waited = 0; recoil = message = radio = undefined; sparks.length = 0; scrapeAt = -Infinity
      eye.x = 0; eye.y = lift = CAM.up; eye.back = CAM.back; scene?.cut()
      card = { paid: `FERRY ACROSS  +${e.points.toLocaleString('en-US')}`, title: `LEVEL ${e.level}`, go: '', lines: [
        ...news.map(text => ({ text, color: CYAN })), ...(e.patched ? [{ text: 'HULL PATCHED: ONE HIT BACK', color: PHOS }] : []),
        { text: `${extras(e.level) > extras(e.level - 1) ? 'MORE' : 'BIGGER'} WRECKAGE · ${clock} ON THE CLOCK`, color: AMBER }] }
      hooks.onEvent?.('salvage-ferry', e.level - 1); sfx.level()
      status(`The ferry is across: ${e.points} points. Level ${e.level} is next. ${card.lines.map(l => l.text[0] + l.text.slice(1).toLowerCase()).join('. ')}. Press ${prompt() === 'SPACE' ? 'Space' : prompt()} to fly on.`)
    }
    /** On to the next level, once the card has been up long enough not to be missed. */
    function flyOn() {
      if (!card || waited < 700) return
      card = undefined; letGoButtons(); accumulator = 0; last = performance.now(); told = ''; shownFor = 0
      say(`LEVEL ${state.level}: CLEAR THE LANE`, CYAN, 3); status(`Level ${state.level}. Playing.`); sfx.start()
    }

    function effects(events: SalvageEvent[]) {
      for (const e of events) {
        switch (e.type) {
          case 'latch': sfx.tone(880, 0.05); setTimeout(() => { if (!destroyed) sfx.tone(1320, 0.07) }, 50); say('LATCHED', PHOS); hooks.onEvent?.('towing', 1); if (!latched) { latched = true; call(RADIO.latch(relay(e.id))) } status(`${relayName(relay(e.id))} latched. Tow it through the recycler ring ahead.`); break
          case 'release': recoil = undefined; sfx.tone(520, 0.15, 'triangle', 0.05, -260); say('LOAD RELEASED', AMBER, 1.4); hooks.onEvent?.('towing', 0); status('You let the satellite go. It drifts, then settles in the lane.'); break
          case 'taut': sfx.tone(260, 0.16, 'sawtooth', 0.035, 420); rumble(0.5, 120); break   // the winch, rising as the line pulls tight
          case 'deliver':
            recoil = undefined
            recycled++; totals.condition += e.condition; totals.steady += e.steady; totals.docking += e.docking
            if (teaching) { teaching = false; write(TAUGHT_KEY, '1') }
            sfx.level(); say(`RECYCLED +${e.points}   HANDLING +${e.condition + e.steady + e.docking}`, PHOS, 2.6); call(RADIO.delivery)
            hooks.onEvent?.('salvage-deliver', state.delivered); hooks.onEvent?.('towing', 0)
            status(`${relayName(relay(e.id))} recycled: ${e.points} points. Handling: condition ${e.condition}, steady tow ${e.steady}, docking ${e.docking}. ${MODULES - state.delivered} to go.`)
            break
          case 'miss': sfx.tone(200, 0.3, 'sawtooth', 0.05, -60); say('WIDE OF THE RING', AMBER); status('The satellite went wide of the recycler ring. Bring it through the next one.'); break
          case 'bump':
            if (e.who === 'cargo' && state.tick - scrapeAt > 300) { scrapeAt = state.tick; call(RADIO.scrape) }
            sfx.hit(); rumble(1, 220); say(e.who === 'tug' ? 'HULL HIT' : 'THE LOAD HIT WRECKAGE', RED)
            status(e.who === 'tug' ? `The tug hit ${e.kind === 'asteroid' ? 'an asteroid' : 'wreckage'}. Hull ${Math.max(0, state.hull)} of ${HULL}.` : 'The load swung into wreckage. That costs some of its condition, and points.')
            break
          case 'fire':
            if (e.recoil) {
              recoil = { direction: e.recoil, life: 1.1 }
              status(`Charged shot swung the load ${e.recoil < 0 ? 'left' : 'right'}.`)
            }
            if (e.big) { sfx.tone(180, 0.35, 'sawtooth', 0.07, -120); sfx.tone(1240, 0.3, 'triangle', 0.05, -900); rumble(0.8, 180) } else sfx.tone(1500, 0.07, 'square', 0.03, -900)
            break
          case 'charged': sfx.tone(990, 0.12, 'triangle', 0.06); break
          case 'crack': sfx.noise(0.06, 0.05); burst(e, 6, true, 0.12); break
          case 'shrug': sfx.tone(320, 0.05, 'triangle', 0.03); burst(e, 4, false, 0.12); break
          case 'burst': sfx.noise(0.16, 0.08); burst(e, e.kind === 'asteroid' ? 30 : 16, true, 0.22); status(e.kind === 'asteroid' ? 'The asteroid breaks up.' : 'Burst. The way is clear.'); break
          case 'split':
            sfx.noise(0.4, 0.12); rumble(1, 260); burst(e, 40, true, 0.3)
            if (lateSplit(state, e.z)) {
              say('LATE SPLIT · WATCH THE LOAD', AMBER, 1.6)
              status('Late split. Watch for fragments near the load.')
            } else {
              say('SPLIT · AIM FOR THE GAP', PHOS, 1.6)
              status('The asteroid split. Aim for the gap as the pieces drift apart.')
            }
            break
          case 'settle': status('The satellite you let go has settled in the lane. It is still in the way.'); break
          case 'lane-clear': sfx.start(); say('LANE CLEAR. THE FERRY IS CROSSING', PHOS, FERRY_TICKS / 60 - 0.5); call(RADIO.ferry, FERRY_TICKS / 60 - 0.2); status('The lane is clear. The lights turn green and the last ferry crosses.'); break
          case 'level': levelUp(e); break
          case 'over': break
        }
      }
    }
    function finish() {
      running = false; accumulator = 0; letGo(); hud(); hooks.onEvent?.('towing', 0)
      message = radio = recoil = undefined   // the clock that would fade them has stopped, and the share card is made from this frame
      const run = rec.finish(state)
      if (run.day != null) {   // the day's best run has its own place, so playing on doesn't lose the one that was posted
        let keepBest = false
        try {
          const cached = JSON.parse(read(DAILY_KEY) ?? 'null')
          if (cached?.score >= run.score) {
            const best = verifyDaily(cached, run.day)
            keepBest = best.ok && best.score >= run.score
          }
        } catch { /* unreadable: replaced */ }
        if (!keepBest) write(DAILY_KEY, JSON.stringify(run))
      }
      write(RUN_KEY, JSON.stringify(run))   // the inputs of the run, kept on this device so it can be replayed and checked
      let news = ''
      if (state.chain) {
        if (state.reason === 'ferry') write(DONE_KEY, String(++done))
        const next = rigFor(done)
        if (next.tier !== began.tier) news = ` · Your next run starts with ${LASER[next.tier]}`
      }
      const result = salvageResult(state, totals, recycled, news)
      if (state.reason === 'ferry') { hooks.onEvent?.('salvage-ferry', state.level); setTimeout(() => { if (!destroyed) sfx.start() }, 250) } else sfx.over()
      status(`${result.victory ?? 'The shift is over'}. ${result.detail?.replace(/\.? · /g, '. ')}.`)
      hooks.onOver(result)
    }
    function draw() {
      const s = shown()
      // (nothing over the last frame of a run: the share card is made from it)
      const foot = clip ? undefined : running && paused ? `PICTURE: ${pictureName()} · V OR TAP HERE TO CHANGE`
        : !played ? `RULES ${RULES} · CHECK ${DEMO.fingerprint} ${sound ? 'OK' : 'DIFFERS ON THIS DEVICE'}${scene && !taken ? '' : ' · 2D VIEW'}` : undefined
      const hint = teaching && running && !card ? lesson(s, prompt(), trigger()) : ''
      const view: View = { hint, reading: (canvas.clientWidth || 900) / W, bare: !!clip, top: lifted * H, eye, time, reduced: reduced(), running: running || !!clip, paused: running && paused, prompt: prompt(), fire: trigger(), carry, recoil, sparks, message, radio, foot, card: card && { ...card, go: `PRESS ${prompt()} TO FLY ON` } }
      let drawn = false
      ctx.save()
      if (lifted) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H); ctx.translate(0, -lifted * H) }
      if (scene?.taken() && !taken) { taken = true; losses++ }   // graphics taken away: the 2D view plays until they come back
      // given back empty: the sky, Earth and light were painted there, so all of it is made again
      if (taken && scene && !scene.lost() && !flying()) { scene.dispose(); scene = null; taken = false; void build3D() }
      if (scene && !taken) {
        try { scene.render(s, view); ctx.imageSmoothingEnabled = picture === 'full'; ctx.drawImage(scene.canvas, 0, 0, W, H); drawn = true }
        catch { scene.dispose(); scene = null }
      }
      if (!drawn) drawWire(ctx, s, view)
      drawHud(ctx, s, view)
      ctx.restore()
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.max(0, Math.min(50, now - last || 0)); last = now
      const live = running && !paused && !card, attract = !played && !reduced()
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
          if (paused) break   // the controller paused us while being polled
          rec.note(state, now)
          effects(tickSalvage(state, now))
          if (card) { hud(); break }
          if (state.over) { finish(); break }
        }
        if (live && running && teaching) { const now = lesson(state, prompt(), trigger()); if (now !== told) { told = now; if (now) status(`${now.toLowerCase().replace(/(^|\. )\w/g, c => c.toUpperCase())}.`) } }
        scatter(steps)
        if (message) message.life -= dt / 1000
        if (recoil && (recoil.life -= dt / 1000) <= 0) recoil = undefined
        if (radio) radio.life -= dt / 1000
        if (live && running) hud()   // every frame: the cabinet drops updates that come too close together
      } else {   // still listen for a controller's pause button, and for the pilot to be ready
        const was = padTow || padFire, p = pad()
        if (card && !paused && !document.hidden) { waited += dt; if (waited > CARD_MS || (!was && (p?.tow || p?.fire))) flyOn() }
        if (card) hud()   // the cabinet drops updates that come too close together, so the first may not have shown
      }
      // the camera follows the tug loosely, and hardly at all for someone who asked for less motion
      const s = shown(), follow = reduced() ? 0.55 : 0.8, ease = Math.min(1, dt / 140)
      const loaded = s.towing >= 0 && !reduced(), back = loaded ? TOW_CAM.back : CAM.back, up = loaded ? TOW_CAM.up : CAM.up, drift = Math.min(1, dt / 380)
      lift += (up - lift) * drift; eye.back += (back - eye.back) * drift
      eye.x += (s.tug.x * follow - eye.x) * ease; eye.y += (s.tug.y * follow + lift - eye.y) * ease
      // nothing has moved since the last frame on a screen faster than the rules' 60 a second: leave it, and save the battery
      if (moving && !steps) return
      if (live && scene && !taken) {
        if (shownFor && scene.pace(now - shownFor) === 'out') { picture = 640; size(); status('This device draws the classic picture more smoothly, so the game has switched to it. Press V to change it back.') }
        shownFor = now
      } else shownFor = 0
      draw()
    }
    addEventListener('keydown', key); addEventListener('keyup', release); addEventListener('blur', blur); addEventListener(STICK_EVENT, slide)
    addEventListener(FIRE_CANCEL_EVENT, cancelTouch)
    document.addEventListener('visibilitychange', visibility)
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointerdown', tap);   // (in this order: the click that plays on is not a shot)
    for (const type of ['pointerup', 'pointermove', 'pointercancel'] as const) addEventListener(type, up)
    last = performance.now(); draw(); raf = requestAnimationFrame(frame)
    return {
      prepare(daily: boolean) {
        if (!running) {
          touch = coarse.matches; lastFire = touch ? 'FIRE' : 'F'; source = 'keys'
          if (played) {
            played = false; demo = createSalvageState(DEMO.seed); demoNext = 0; demoInput = {}
            sparks.length = 0; message = radio = recoil = undefined
            eye.x = 0; eye.y = lift = CAM.up; eye.back = CAM.back
            accumulator = 0; scene?.cut(); draw()
          }
        }
        return briefing(daily ? DAILY_RIG : rigFor(done), coarse.matches, daily)
      },
      intro: daily => introPages(daily ? DAILY_RIG : rigFor(done), coarse.matches, daily),
      showIntro(page, daily, covered) {
        if (running || (page === null && !clip)) return
        clip = page === null ? null : introPages(daily ? DAILY_RIG : rigFor(done), coarse.matches, daily)[page].clip
        lifted = clip ? Math.max(0, covered - 0.26) : 0   // the tug's engines are about 72% of the way down
        seek(clip ? reduced() ? clip.still : clip.from : 0); draw()
      },
      start(o?: StartOptions) {
        clip = null; lifted = 0
        const seed = o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000)
        const rig = began = o?.day != null ? DAILY_RIG : rigFor(done)   // every Daily run is flown with the same, and is one mission long
        state = createSalvageState(seed, rig, o?.day == null); rec = recorder(seed, o?.day)
        totals.condition = totals.steady = totals.docking = recycled = 0; recoil = undefined; card = undefined
        running = true; played = true; paused = false; letGo(); sparks.length = 0; hooks.onEvent?.('towing', 0)
        message = undefined; latched = false; scrapeAt = -Infinity; told = ''; call(RADIO.start); scene?.cut(); shownFor = 0
        accumulator = 0; last = performance.now(); hud()
        say(state.chain ? 'LEVEL 1: CLEAR THE LANE' : 'THE SCRAP BELT: CLEAR THE LANE', CYAN, 3)
        status(`The Scrap Belt. ${MODULES} dead satellites are in the lane. Latch each one and tow it through a recycler ring. Mind the wreckage: the load swings wide. Your laser is ${LASER[rig.tier]}.`)
        sfx.start()
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf); watch.disconnect(); clearTimeout(sizing)
        removeEventListener('keydown', key); removeEventListener('keyup', release); removeEventListener('blur', blur); removeEventListener(STICK_EVENT, slide)
        removeEventListener(FIRE_CANCEL_EVENT, cancelTouch)
        document.removeEventListener('visibilitychange', visibility)
        canvas.removeEventListener('pointerdown', tap); canvas.removeEventListener('pointerdown', down); for (const type of ['pointerup', 'pointermove', 'pointercancel'] as const) removeEventListener(type, up)
        scene?.dispose(); scene = null
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused,
      setSkin() { draw() },   // (the cabinet calls this once the pixel font has loaded: repaint)
    }
  },
}
