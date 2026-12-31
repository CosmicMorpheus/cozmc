import type { ArcadeGame, GameHooks, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import { MAX_RATE, PICKUPS, TICK_MS, WAVES_PER_ZONE, ZONES, createBeltState, multiplierFor, tickBelt, zoneTitle, type BeltEvent, type BeltState, type Input } from './beltBreakerEngine'
import { W, H, GOLD, GREEN, RED, VIOLET, WHITE, SKINS, drawCover, drawFrame, type Effects } from './beltBreakerArt'

/** Leaderboard limits. A run has no last wave, so maxScore is a ceiling far above any real run; maxPerSecond
 * sits above the fastest any whole wave can pay (MAX_RATE: tests/belt-breaker.test.ts checks it). */
const MAX_SCORE = 5_000_000
export const MAX_PER_SECOND = Math.ceil(MAX_RATE / 100) * 100

/** Belt Breaker is a working title and this is its first playable build, with stand-in graphics
 * (docs/asteroid-game/PLAN.md). It is listed under IN_THE_WORKS in ./index.ts, so no ordinary build shows it.
 * The id is written into every score: settle it before the game is released, never after. */
export const beltBreaker: ArcadeGame = {
  id: 'belt-breaker', title: 'Belt Breaker',
  tagline: 'Break the belt. Beat the wardens. Six zones, then round again.',
  controls: ['← → or A / D to turn, ↑ or W to thrust', 'Space to fire, ↓ or S for a shield', 'Quick kills build a chain: up to ×4', 'Pickups: W wide shot, S shield, D drone, N nova'],
  width: W, height: H, maxScore: MAX_SCORE, maxPerSecond: MAX_PER_SECOND,
  maxLives: 5, levelLabel: 'Wave', touch: ['left', 'right', 'shield', 'thrust', 'fire'], skins: TIER_SKINS, pauseButton: true,
  drawCover,
  create(canvas: HTMLCanvasElement, hooks: GameHooks, opts) {
    const ctx = canvas.getContext('2d')!
    canvas.width = W; canvas.height = H
    let state = createBeltState(), skin = SKINS[opts?.skin ?? ''] ? opts!.skin! : 'classic'
    let running = false, paused = false, destroyed = false, raf = 0, last = 0, accumulator = 0, visualTime = 0
    let fx: Effects = { sparks: [], pops: [], shake: 0 }
    const held = new Set<string>()
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)')
    const reduced = () => motionQuery.matches
    const hud = () => hooks.onHud({ score: state.score, lives: state.lives, level: state.wave })
    const status = (message: string) => hooks.onStatus?.(message)
    const GAME_KEYS = new Set(['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's', ' ', 'shift'])
    const input = (): Input => ({
      left: held.has('arrowleft') || held.has('a'), right: held.has('arrowright') || held.has('d'),
      thrust: held.has('arrowup') || held.has('w'), fire: held.has(' '),
      shield: held.has('arrowdown') || held.has('s') || held.has('shift'),
    })

    function setPaused(value: boolean) {
      if (!running || paused === value) return
      paused = value; accumulator = 0; last = performance.now(); held.clear()
      hooks.onEvent?.('pause', Number(paused))
      status(paused ? 'Paused. The field is covered. Press P or tap to play on.' : 'Playing.')
    }
    const key = (e: KeyboardEvent) => {
      if (!running || notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (k === 'p' || k === 'escape') { if (!e.repeat && (k === 'p' || paused)) setPaused(!paused); return }
      if (!GAME_KEYS.has(k)) return
      if (k === ' ' && (e.target as HTMLElement | null)?.closest?.('button, a')) return
      e.preventDefault()
      if (paused) { if (!e.repeat && k === ' ') setPaused(false); return }
      held.add(k)
    }
    const release = (e: KeyboardEvent) => { held.delete(e.key.toLowerCase()) }
    const visibility = () => { accumulator = 0; last = performance.now(); held.clear(); if (document.hidden) setPaused(true) }
    const blur = () => { held.clear() }
    const tap = () => { if (running && paused) setPaused(false) }

    function burst(x: number, y: number, n: number, color: string, speed = 70) {
      if (reduced()) return
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = speed * (0.35 + Math.random() * 0.65)
        fx.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35 + Math.random() * 0.45, color })
      }
    }
    const pop = (x: number, y: number, value: string, color: string) => fx.pops.push({ x, y: y - 8, text: value, color, life: 0.9 })
    const shake = (amount: number) => { fx.shake = Math.max(fx.shake, amount) }

    function effects(events: BeltEvent[]) {
      for (const e of events) {
        switch (e.type) {
          case 'wave': {
            const spec = state.spec, zone = ZONES[spec.zone]
            status(spec.boss ? `The warden of ${zone.name}. It aims at you and throws rings of shots.`
              : `Wave ${spec.wave}. ${zoneTitle(spec)}. ${spec.kinds.length} rocks${spec.hunters.length ? `, ${spec.hunters.length} voidling${spec.hunters.length > 1 ? 's' : ''}` : ''}. ${(spec.wave - 1) % WAVES_PER_ZONE === 0 ? zone.note : ''}`)
            sfx.level()
            break
          }
          case 'fire': sfx.tone(980, 0.05, 'square', 0.025, -500); break
          case 'chip': sfx.tone(300, 0.04, 'square', 0.03); burst(e.x, e.y, 3, GOLD, 40); break
          case 'rock':
            sfx.noise(0.08 + e.size * 0.06, 0.03 + e.size * 0.025)
            burst(e.x, e.y, 4 + e.size * 4, e.by === 'nova' ? VIOLET : WHITE, 50 + e.size * 20)
            if (e.size === 3) shake(3)
            if (e.points) { pop(e.x, e.y, String(e.points), multiplierFor(state.chain) > 1 ? GOLD : WHITE); hooks.onEvent?.('belt-chain', state.chain) }
            break
          case 'hunter-in': sfx.tone(180, 0.5, 'sawtooth', 0.04, 160); status(e.bounty ? 'A voidling flies in.' : 'You took too long: a voidling with no bounty flies in.'); break
          case 'hunter': sfx.tone(520, 0.2, 'square', 0.05, 700); burst(e.x, e.y, 14, VIOLET, 90); if (e.points) pop(e.x, e.y, String(e.points), GOLD); break
          case 'enemy-fire': sfx.tone(240, 0.09, 'sawtooth', 0.03, -80); break
          case 'boss-hit': sfx.tone(200, 0.05, 'square', 0.04); burst(e.x, e.y, 4, RED, 50); break
          case 'boss':
            sfx.noise(0.6, 0.14); sfx.tone(110, 0.7, 'sawtooth', 0.08, -70)
            burst(e.x, e.y, 60, RED, 160); burst(e.x, e.y, 30, GOLD, 110); shake(9)
            pop(e.x, e.y, String(e.points), GOLD); hooks.onEvent?.('belt-warden', state.wardens)
            status(`The warden is broken: ${e.points.toLocaleString('en-US')} points.`)
            break
          case 'drop': sfx.tone(660, 0.1, 'triangle', 0.05, 300); status(`A ${PICKUPS[e.kind].name} dropped: ${PICKUPS[e.kind].does}.`); break
          case 'pickup':
            sfx.pickup(); pop(e.x, e.y, PICKUPS[e.kind].name.toUpperCase(), e.kind === 'nova' ? VIOLET : GREEN)
            if (e.kind === 'nova') { burst(e.x, e.y, 50, VIOLET, 220); shake(6) }
            status(`${PICKUPS[e.kind].name}: ${PICKUPS[e.kind].does}.`)
            break
          case 'shield-on': sfx.tone(440, 0.25, 'triangle', 0.06, 440); status(`Shield up. ${state.ship.cells} left in store.`); break
          case 'shield-off': sfx.tone(520, 0.15, 'triangle', 0.04, -260); break
          case 'hit':
            sfx.hit(); burst(e.x, e.y, 36, WHITE, 140); burst(e.x, e.y, 18, RED, 90); shake(8)
            status(state.lives > 0 ? `Ship lost. ${state.lives === 1 ? 'Last life' : `${state.lives} lives left`}.` : 'Ship lost.')
            break
          case 'respawn': sfx.tone(330, 0.2, 'triangle', 0.05, 330); break
          case 'life': sfx.start(); status('Extra life!'); break
          case 'clear':
            sfx.level(); setTimeout(() => { if (!destroyed) sfx.level() }, 220)
            hooks.onEvent?.('belt-wave', state.wavesCleared)
            status(e.zone ? `${ZONES[state.spec.zone].name} cleared: +${e.bonus.toLocaleString('en-US')}.` : `Wave ${e.wave} cleared: +${e.bonus.toLocaleString('en-US')}.`)
            break
          case 'over': break
        }
      }
      if (events.length) hud()
    }
    function draw() {
      drawFrame(ctx, state, { skin, time: visualTime, reduced: reduced(), paused: running && paused, running, fx })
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
          effects(tickBelt(state, input()))
          if (state.over) {
            running = false; accumulator = 0; held.clear(); sfx.over(); hud()
            const zone = zoneTitle(state.spec), waves = `${state.wavesCleared} wave${state.wavesCleared === 1 ? '' : 's'} cleared`
            status(`Game over. The run ends in ${zone}, with ${waves}.`)
            hooks.onOver({ score: state.score, ms: Math.round(state.tick * TICK_MS), detail: `${zone} reached · ${waves}` })
            break
          }
        }
        const seconds = dt / 1000
        fx.sparks.forEach(p => { p.life -= seconds; p.x += p.vx * seconds; p.y += p.vy * seconds }); fx.sparks = fx.sparks.filter(p => p.life > 0)
        fx.pops.forEach(p => { p.life -= seconds; p.y -= seconds * 18 }); fx.pops = fx.pops.filter(p => p.life > 0)
        fx.shake = Math.max(0, fx.shake - seconds * 24)
      } else if (!running) visualTime += dt / 4000
      draw()
    }
    addEventListener('keydown', key); addEventListener('keyup', release); addEventListener('blur', blur)
    document.addEventListener('visibilitychange', visibility)
    canvas.addEventListener('pointerdown', tap)
    last = performance.now(); draw(); raf = requestAnimationFrame(frame)
    return {
      start(o?: StartOptions) {
        state = createBeltState(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000)); running = true; paused = false; held.clear()
        fx = { sparks: [], pops: [], shake: 0 }; visualTime = 0
        accumulator = 0; last = performance.now(); hud()
        effects([{ type: 'wave', wave: 1 }])
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf)
        removeEventListener('keydown', key); removeEventListener('keyup', release); removeEventListener('blur', blur)
        document.removeEventListener('visibilitychange', visibility)
        canvas.removeEventListener('pointerdown', tap)
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused,
      setSkin(id: string) { skin = SKINS[id] ? id : 'classic'; draw() },
    }
  },
}
