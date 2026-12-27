import type { ArcadeGame, GameHooks, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import { BOARDS, ITEMS, TICK_MS, continueRun, createStardustState, levelSpec, tickStardust, type Direction, type GameEvent, type StardustState } from './stardustRunEngine'
import { W, H, LEFT, TOP, MAZE_W, MAZE_H, GOLD, CYAN, VIOLET, SKINS, screenX, screenY, drawFrame, drawCover, type Effects } from './stardustRunArt'

/** Leaderboard limits. A run climbs with no last level, so maxScore is a ceiling far above any real run;
 * maxPerSecond sits above the fastest any level can score (MAX_RATE: tests/stardust-run.test.ts checks it). */
const MAX_SCORE = 3_000_000, MAX_PER_SECOND = 1_500
/** Infinity Maze's rules change on this UTC day, which must be the day the new game is deployed and must
 * not be one of its prize days (RELEASE-INFINITY-MAZE.md). Scores posted before it are judged by the old
 * three-minute game's limits, so past boards and prize days never change. */
export const MAZE_LEVELS_FROM = '2026-12-19'

export const stardustRun: ArcadeGame = {
  // Preserve the durable score/seed identifier when renaming the display title.
  id: 'stardust-run', title: 'Infinity Maze',
  tagline: 'Gather the stars. Awaken your Supernova. Outrun the void.',
  coverArt: '/assets/stardust-run/cover.webp',
  controls: ['Arrow keys, WASD or swipe to steer', 'Clear every star to climb a level', 'Gold orbs turn the voidlings: catch them', 'Lives: 3, +1 at 10,000 · Space to pause'],
  width: W, height: H, maxScore: MAX_SCORE, maxPerSecond: MAX_PER_SECOND,
  limitsBefore: [{ until: Date.parse(`${MAZE_LEVELS_FROM}T00:00:00Z`) / 1000, maxScore: 75_000, maxPerSecond: 600 }],
  maxLives: 5, levelLabel: 'Level', touch: ['left', 'up', 'down', 'right'], skins: TIER_SKINS, pauseButton: true,
  drawCover(ctx) { drawCover(ctx, createStardustState(3739851986)) },
  create(canvas: HTMLCanvasElement, hooks: GameHooks, opts) {
    const ctx = canvas.getContext('2d')!
    canvas.width = W; canvas.height = H
    let state = createStardustState(), skin = opts?.skin ?? 'classic'
    let running = false, paused = false, destroyed = false, raf = 0, last = 0, accumulator = 0, visualTime = 0
    let fx: Effects = { pops: [], sparks: [], pulses: [] }
    let dustSound = 0, lastPowerSecond = 0, swipe: { x: number; y: number; id: number } | null = null
    const heldDirections = new Map<string, Direction>()
    const soundTimers = new Set<ReturnType<typeof setTimeout>>()
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
    const reduced = () => motionQuery.matches
    const keyDirection: Record<string, Direction> = { arrowleft: 'left', a: 'left', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowright: 'right', d: 'right' }
    const hud = () => hooks.onHud({ score: state.score, lives: state.lives, level: state.level })
    const status = (message: string) => hooks.onStatus?.(message)

    function notes(list: number[], gap = 75, duration = .14, type: OscillatorType = 'triangle', volume = .06) {
      list.forEach((frequency, i) => {
        const timer = setTimeout(() => { soundTimers.delete(timer); if (!destroyed) sfx.tone(frequency, duration, type, volume) }, i * gap)
        soundTimers.add(timer)
      })
    }
    function announceLevel(s: StardustState) {
      const spec = levelSpec(s.level)
      status(`Level ${s.level}: ${BOARDS[s.board].name}. ${spec.note}`)
      notes([392, 523, 659, 784, 659, 1047], 95, .12, 'square', .045)
    }
    function setPaused(value: boolean) {
      if (!running || paused === value) return
      paused = value; accumulator = 0; last = performance.now(); heldDirections.clear()
      hooks.onEvent?.('pause', Number(paused))
      status(paused ? 'Paused. The board is covered. Press Space or tap to play on.' : 'Playing.')
    }
    /** Enter, Space or a tap: skips the deal or continues from the level card. */
    function proceed(): boolean {
      const events = continueRun(state)
      if (!events) return false
      accumulator = 0
      if (events.some(e => e.type === 'level')) { announceLevel(state); hud() }
      return true
    }

    const key = (e: KeyboardEvent) => {
      if (!running || notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (k === ' ' || k === 'enter') {
        if ((e.target as HTMLElement | null)?.closest?.('button, a')) return
        e.preventDefault()
        if (e.repeat) return
        if (paused) setPaused(false)
        else if (!proceed() && k === ' ' && state.phase === 'play') setPaused(true)
        return
      }
      if (k === 'p' || k === 'escape') { if (!e.repeat && (k === 'p' || paused)) setPaused(!paused); return }
      if (keyDirection[k]) { e.preventDefault(); heldDirections.delete(k); heldDirections.set(k, keyDirection[k]); if (!paused) state.queued = keyDirection[k] }
    }
    const release = (e: KeyboardEvent) => { heldDirections.delete(e.key.toLowerCase()) }
    const visibility = () => { accumulator = 0; last = performance.now(); heldDirections.clear(); if (document.hidden) setPaused(true) }
    const blur = () => { heldDirections.clear() }
    // On a touch screen the maze itself steers: swipe the way to go; a tap continues or resumes.
    const toCanvas = (e: PointerEvent) => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height } }
    const down = (e: PointerEvent) => {
      if (!running) return
      swipe = { ...toCanvas(e), id: e.pointerId }
      if (paused) { setPaused(false); swipe = null; return }
      if (proceed()) swipe = null
    }
    const move = (e: PointerEvent) => {
      if (!swipe || e.pointerId !== swipe.id || paused) return
      const p = toCanvas(e), dx = p.x - swipe.x, dy = p.y - swipe.y
      if (Math.hypot(dx, dy) < 14) return
      state.queued = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up')
      swipe = { ...p, id: e.pointerId }
    }
    const up = () => { swipe = null }

    function effects(events: GameEvent[]) {
      for (const e of events) {
        switch (e.type) {
          case 'dust':
            if (state.tick - dustSound > 5) { dustSound = state.tick; sfx.tone(state.collected & 1 ? 440 : 523, .045, 'square', .022) }
            break
          case 'power': {
            const x = screenX(e.x), y = screenY(e.y)
            if (!reduced()) { fx.pulses.push({ x, y, life: .85 }); burst(x, y, 20, GOLD) }
            notes([523, 659, 784, 1047], 70, .18); hooks.onEvent?.('supernova', 1)
            status(`Supernova! The voidlings are turned for ${levelSpec(state.level).frightSeconds} seconds: catch them.`)
            break
          }
          case 'power-warn': notes([784, 659], 90, .08); hooks.onEvent?.('supernova-ending', 1); break
          case 'power-end': notes([587, 440], 90, .09); hooks.onEvent?.('supernova-end', 1); break
          case 'capture': {
            const x = screenX(e.x), y = screenY(e.y)
            fx.pops.push({ x, y: y - 6, text: String(e.points), color: CYAN, life: 1 })
            if (!reduced()) burst(x, y, 10, CYAN)
            sfx.tone(320, .22, 'square', .05, 1100); hooks.onEvent?.('maze-catch', e.chain)
            break
          }
          case 'item-show': status(`A ${ITEMS[e.item].name} appeared under the pen: ${ITEMS[e.item].points} points.`); break
          case 'item': {
            const x = screenX(e.x), y = screenY(e.y)
            fx.pops.push({ x, y: y - 8, text: String(e.points), color: GOLD, life: 1.2 })
            notes([784, 988, 1175, 1568], 55, .1, 'square', .04)
            break
          }
          case 'life': notes([1047, 1319, 1568, 2093], 80, .12, 'square', .045); status('Extra life!'); hooks.onEvent?.('maze-life', state.lives); break
          case 'hit':
            sfx.tone(880, 1.1, 'triangle', .07, -800); hooks.onEvent?.('supernova-time', 0)
            status(state.lives > 0 ? `Caught by a voidling. ${state.lives === 1 ? 'Last life' : `${state.lives} lives left`}.` : 'Caught by a voidling.')
            break
          case 'clear':
            sfx.level(); setTimeout(() => { if (!destroyed) sfx.level() }, 260)
            hooks.onEvent?.('maze-orbit', state.levelsCleared + 1)
            status(`Level ${e.tally.level} cleared: +${(e.tally.stars + e.tally.orbs + e.tally.captures + e.tally.items + e.points).toLocaleString('en-US')}.${e.tally.lifeBack ? ' A life comes back.' : ''} Tap or press Enter for level ${e.tally.level + 1}.`)
            break
          case 'wave': case 'ready': case 'item-gone': case 'over': case 'level': break
        }
      }
      if (events.length) hud()
    }
    function burst(x: number, y: number, n: number, color: string) {
      for (let i = 0; i < n; i++) {
        const a = i * Math.PI * 2 / n, speed = 40 + i * 2
        fx.sparks.push({ x, y, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, life: .7, color: i % 3 === 0 ? VIOLET : color })
      }
    }
    function powerClock() {
      const seconds = Math.ceil(state.frightTicks / 60)
      if (seconds !== lastPowerSecond) { hooks.onEvent?.('supernova-time', seconds); lastPowerSecond = seconds }
    }
    function draw() {
      drawFrame(ctx, state, { skin, time: visualTime, reduced: reduced(), paused: running && paused, fx })
      if (!running && state.phase !== 'over') {
        // the idle screen: the board under a title card
        ctx.fillStyle = '#05040cc0'; ctx.fillRect(LEFT, TOP, MAZE_W, MAZE_H)
      }
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.max(0, Math.min(50, now - last || 0)); last = now
      if (running && !paused && !document.hidden) {
        accumulator += dt; visualTime += dt / 1000
        let steps = 0
        while (accumulator >= TICK_MS && steps < 4) {
          accumulator -= TICK_MS; steps++
          effects(tickStardust(state, [...heldDirections.values()].at(-1)))
          powerClock()
          if (state.over) {
            running = false; accumulator = 0; sfx.over(); hud(); hooks.onEvent?.('supernova-time', 0); hooks.onEvent?.('maze-stars', state.collected)
            const detail = `Level ${state.level} reached · ${state.levelsCleared} level${state.levelsCleared === 1 ? '' : 's'} cleared`
            status(`Game over. The run ends on level ${state.level}, with ${state.levelsCleared} level${state.levelsCleared === 1 ? '' : 's'} cleared.`)
            hooks.onOver({ score: state.score, ms: Math.round(state.playTicks * TICK_MS), detail })
            break
          }
        }
        const seconds = dt / 1000
        fx.pops.forEach(p => { p.life -= seconds; p.y -= seconds * 16 }); fx.pops = fx.pops.filter(p => p.life > 0)
        fx.sparks.forEach(p => { p.life -= seconds; p.x += p.vx * seconds; p.y += p.vy * seconds }); fx.sparks = fx.sparks.filter(p => p.life > 0)
        fx.pulses.forEach(p => p.life -= seconds); fx.pulses = fx.pulses.filter(p => p.life > 0)
      } else if (running) visualTime += dt / 4000
      draw()
    }
    addEventListener('keydown', key); addEventListener('keyup', release); addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', move)
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up)
    last = performance.now(); draw(); raf = requestAnimationFrame(frame)
    return {
      start(o?: StartOptions) {
        for (const timer of soundTimers) clearTimeout(timer); soundTimers.clear()
        state = createStardustState(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000)); running = true; paused = false; heldDirections.clear()
        fx = { pops: [], sparks: [], pulses: [] }; visualTime = 0; dustSound = -100; lastPowerSecond = 0
        hooks.onEvent?.('supernova-time', 0)
        accumulator = 0; last = performance.now(); hud(); announceLevel(state)
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf)
        for (const timer of soundTimers) clearTimeout(timer); soundTimers.clear()
        removeEventListener('keydown', key); removeEventListener('keyup', release); removeEventListener('blur', blur)
        document.removeEventListener('visibilitychange', visibility)
        canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', move)
        canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up)
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused,
      setSkin(id: string) { skin = SKINS[id] ? id : 'classic'; draw() },
    }
  },
}
