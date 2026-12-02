import type { ArcadeGame, GameHooks, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import { COLS, ROWS, TICK_MS, createStardustState, tickStardust, type Direction, type GameEvent } from './stardustRunEngine'
import { W, H, TILE, LEFT, TOP, GOLD, GREEN, CYAN, VIOLET, SKINS, screenPos, text, star, reaper, voidling, world, overlay, paintBackground } from './stardustRunArt'

interface Pop { x: number; y: number; text: string; color: string; life: number }
interface Spark { x: number; y: number; dx: number; dy: number; life: number; color: string }
interface Pulse { x: number; y: number; life: number }

export const stardustRun: ArcadeGame = {
  // Preserve the durable score/seed identifier when renaming the display title.
  id: 'stardust-run', title: 'Infinity Maze',
  tagline: 'Gather the stars. Awaken your Supernova. Outrun the void.',
  coverArt: '/assets/stardust-run/cover.webp',
  controls: ['Arrow keys or WASD to steer', 'Collect stardust; clear the maze for an orbit bonus', 'Gold infinity orbs activate 6 seconds of Supernova', '3 lives · 3 minutes · Space to pause'],
  width: W, height: H, maxScore: 75_000, maxPerSecond: 600,
  maxLives: 3, levelLabel: 'Orbit', touch: ['left', 'up', 'down', 'right'], skins: TIER_SKINS,
  drawCover(ctx) {
    world(ctx, createStardustState(3739851986), 'classic', 0)
    ctx.fillStyle = '#080c1bb8'; ctx.fillRect(LEFT + 2, TOP + 2, COLS * TILE - 4, ROWS * TILE - 4)
    const cx = LEFT + COLS * TILE / 2
    reaper(ctx, cx - 12, 260, 'classic', 150); voidling(ctx, cx + 118, 298, 0, false, 70)
    star(ctx, cx - 135, 260, 13, GOLD); star(ctx, cx - 106, 214, 7, CYAN)
    text(ctx, 'INFINITY', cx, 408, GREEN, 46, 'center'); text(ctx, 'MAZE', cx, 466, GOLD, 46, 'center')
    text(ctx, 'COZMC ARCADE', cx, 518, VIOLET, 20, 'center')
  },
  create(canvas: HTMLCanvasElement, hooks: GameHooks, opts) {
    const ctx = canvas.getContext('2d')!
    canvas.width = W; canvas.height = H
    let state = createStardustState(), skin = opts?.skin ?? 'classic'
    let running = false, ended = false, paused = false, destroyed = false, raf = 0, last = 0, accumulator = 0, visualTime = 0
    let pops: Pop[] = [], sparks: Spark[] = [], pulses: Pulse[] = [], pickupSoundTick = -100, hitFlash = 0, notice = 0
    let lastPowerSecond = 0, endingAnnounced = false
    const heldDirections = new Map<string, Direction>()
    const soundTimers = new Set<ReturnType<typeof setTimeout>>()
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
    const background = document.createElement('canvas'); background.width = W; background.height = H
    const bg = background.getContext('2d')!; paintBackground(bg, skin)
    const image = new Image(); image.onload = () => { if (!destroyed) draw() }
    // Browser-only asset import keeps the shared registry safe for the Node payout job.
    import('./art/infinity-reaper.webp').then(asset => { if (!destroyed) image.src = asset.default }, () => {})
    const keyDirection: Record<string, Direction> = { arrowleft: 'left', a: 'left', arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down', arrowright: 'right', d: 'right' }
    const hud = () => hooks.onHud({ score: state.score, lives: state.lives, level: state.wave })
    const reduced = () => motionQuery.matches
    function chord(notes: number[], duration = .16) {
      notes.forEach((frequency, i) => {
        const timer = setTimeout(() => { soundTimers.delete(timer); if (!destroyed) sfx.tone(frequency, duration, 'triangle', .065) }, i * 75)
        soundTimers.add(timer)
      })
    }
    const key = (e: KeyboardEvent) => {
      if (!running || notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (k === ' ') {
        if ((e.target as HTMLElement | null)?.closest?.('button, a')) return
        e.preventDefault(); if (!e.repeat) { paused = !paused; accumulator = 0; last = performance.now(); hooks.onEvent?.('pause', Number(paused)) }; return
      }
      if (keyDirection[k]) { e.preventDefault(); heldDirections.delete(k); heldDirections.set(k, keyDirection[k]); state.queued = keyDirection[k] }
    }
    const release = (e: KeyboardEvent) => { heldDirections.delete(e.key.toLowerCase()) }
    const visibility = () => { accumulator = 0; last = performance.now(); heldDirections.clear() }
    const blur = () => { heldDirections.clear() }
    function effects(events: GameEvent[]) {
      for (const e of events) {
        if (e.type === 'over') continue
        if (e.type === 'clear') {
          pops.push({ x: LEFT + COLS * TILE / 2, y: TOP + 70, text: 'ORBIT COMPLETE +500', color: GOLD, life: 1.6 })
          sfx.level(); hooks.onEvent?.('maze-orbit', state.wave); continue
        }
        const q = screenPos(e.x, e.y), color = e.type === 'hit' ? '#ff9ea8' : e.type === 'power' ? GOLD : CYAN
        if (e.type !== 'dust') {
          if (e.type !== 'power') pops.push({ x: Math.max(130, Math.min(LEFT + COLS * TILE - 120, q.x)), y: Math.max(TOP + 30, q.y - 22), text: e.type === 'hit' ? 'STAY COSMIC' : `+${e.points}`, color, life: 1 })
          if (!reduced()) for (let i = 0; i < (e.type === 'power' ? 24 : 10); i++) {
            const angle = i * Math.PI * 2 / (e.type === 'power' ? 24 : 10)
            sparks.push({ x: q.x, y: q.y, dx: Math.cos(angle) * (35 + i * 2), dy: Math.sin(angle) * (35 + i * 2), life: .7, color: i % 3 === 0 ? VIOLET : color })
          }
        }
        if (e.type === 'dust' && state.tick - pickupSoundTick > 8) { pickupSoundTick = state.tick; sfx.tone(600 + state.collected % 4 * 100, .035, 'triangle', .025) }
        if (e.type === 'power') { notice = 1.8; endingAnnounced = false; pulses.push({ ...q, life: .85 }); chord([523, 659, 784, 1047], .21); hooks.onEvent?.('supernova', 1) }
        if (e.type === 'capture') { sfx.pickup(); hooks.onEvent?.('maze-catch', state.chain) }
        if (e.type === 'hit') { hitFlash = reduced() ? 0 : .18; sfx.hit() }
      }
      if (events.length) hud()
    }
    function powerStatus() {
      const seconds = Math.ceil(state.powerTicks / 60)
      if (seconds !== lastPowerSecond) {
        if (seconds === 0 && lastPowerSecond > 0) { hooks.onEvent?.('supernova-end', 1); chord([587, 440], .09); notice = 0 }
        hooks.onEvent?.('supernova-time', seconds); lastPowerSecond = seconds
      }
      if (seconds > 0 && seconds <= 2 && !endingAnnounced) { endingAnnounced = true; hooks.onEvent?.('supernova-ending', 1); chord([784, 659], .08) }
    }
    function draw() {
      world(ctx, state, skin, visualTime, { image, background, reduced: reduced(), notice, ending: endingAnnounced && state.powerTicks > 0 })
      ctx.save(); ctx.beginPath(); ctx.rect(LEFT + 3, TOP + 3, COLS * TILE - 6, ROWS * TILE - 6); ctx.clip()
      if (!reduced()) {
        for (const pulse of pulses) {
          const progress = 1 - pulse.life / .85
          ctx.strokeStyle = `rgba(246,206,118,${(1 - progress) * .75})`; ctx.lineWidth = 3 * (1 - progress) + 1
          ctx.beginPath(); ctx.arc(pulse.x, pulse.y, 12 + progress * 160, 0, Math.PI * 2); ctx.stroke()
        }
        for (const spark of sparks) { ctx.globalAlpha = Math.max(0, spark.life / .7); star(ctx, spark.x, spark.y, 2.5, spark.color) }
      }
      ctx.globalAlpha = 1
      for (const pop of pops) { ctx.globalAlpha = Math.min(1, pop.life * 2); text(ctx, pop.text, pop.x, pop.y, pop.color, 18, 'center') }
      ctx.globalAlpha = 1
      if (hitFlash > 0) { ctx.fillStyle = `rgba(255,100,130,${hitFlash * .6})`; ctx.fillRect(LEFT, TOP, COLS * TILE, ROWS * TILE) }
      ctx.restore()
      if (paused || document.hidden) overlay(ctx, 'TAKE A BREATHER', 'SPACE TO CONTINUE')
      else if (state.wavePauseTicks) overlay(ctx, `ORBIT ${state.wave}`, 'THE COSMOS KEEPS GOING')
      else if (state.respawnTicks) overlay(ctx, `${state.lives} LIVES LEFT`, 'READY FOR ANOTHER ORBIT?')
      else if (!running && !ended) overlay(ctx, 'ENTER THE MAZE', 'ARROWS / WASD TO STEER')
      else if (ended) overlay(ctx, state.lives ? 'TIME TO SHINE' : 'RUN COMPLETE', `${state.score.toLocaleString()} STARDUST`, GOLD)
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.max(0, Math.min(50, now - last || 0)); last = now
      if (running && !paused && !document.hidden) {
        accumulator += dt; visualTime += dt / 1000
        let steps = 0
        while (accumulator >= TICK_MS && steps < 3) {
          accumulator -= TICK_MS; steps++
          effects(tickStardust(state, [...heldDirections.values()].at(-1))); powerStatus()
          if (state.over) {
            running = false; ended = true; accumulator = 0; sfx.over(); hud(); hooks.onEvent?.('supernova-time', 0); hooks.onEvent?.('maze-stars', state.collected)
            hooks.onOver({ score: state.score, ms: Math.round(state.tick * TICK_MS) }); break
          }
        }
        const seconds = dt / 1000
        pops.forEach(p => { p.life -= seconds; p.y -= seconds * 18 }); pops = pops.filter(p => p.life > 0)
        sparks.forEach(p => { p.life -= seconds; p.x += p.dx * seconds; p.y += p.dy * seconds }); sparks = sparks.filter(p => p.life > 0)
        pulses.forEach(p => p.life -= seconds); pulses = pulses.filter(p => p.life > 0)
        hitFlash = Math.max(0, hitFlash - seconds); notice = Math.max(0, notice - seconds)
      }
      draw()
    }
    addEventListener('keydown', key); addEventListener('keyup', release); addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    last = performance.now(); draw(); raf = requestAnimationFrame(frame)
    return {
      start(o?: StartOptions) {
        for (const timer of soundTimers) clearTimeout(timer); soundTimers.clear()
        state = createStardustState(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000)); running = true; ended = false; paused = false; heldDirections.clear()
        pops = []; sparks = []; pulses = []; hitFlash = 0; notice = 0; visualTime = 0; pickupSoundTick = -100
        lastPowerSecond = 0; endingAnnounced = false; hooks.onEvent?.('supernova-time', 0)
        accumulator = 0; last = performance.now(); hud(); sfx.start()
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf); image.onload = null
        for (const timer of soundTimers) clearTimeout(timer); soundTimers.clear()
        removeEventListener('keydown', key); removeEventListener('keyup', release); removeEventListener('blur', blur)
        document.removeEventListener('visibilitychange', visibility)
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused(value: boolean) { if (running) { paused = value; accumulator = 0; last = performance.now(); hooks.onEvent?.('pause', Number(paused)) } },
      setSkin(id: string) { skin = SKINS[id] ? id : 'classic'; paintBackground(bg, skin); draw() },
    }
  },
}
