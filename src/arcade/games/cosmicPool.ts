import type { ArcadeGame, GameHandle, GameHooks } from '../types'
import { sfx } from '../sfx'
import { notForTheGame } from '../keys'
import { PoolSound } from './pool/sound'
import { artwork, cover, observatory } from './pool/spheres'
import { Session, limit, type Mode } from './pool/session'
import { LEVELS, type Level } from './pool/rival'
import { DT } from './pool/physics'
import { DAY_MS, utcDay } from '../../lib/daily'
import { CHOICES, Display, angleStep, oriented, type Choice, type Control } from './pool/ui'

/** The first UTC day whose Daily is a scored match against the computer. Before it the Daily was the five shots, and a
    day's board never mixes the two. */
export const DAILY_MATCH_FROM = '2027-01-02'
const MATCH_AT = Date.parse(`${DAILY_MATCH_FROM}T00:00:00Z`)
const matchDay = (day: number) => day >= Math.floor(MATCH_AT / DAY_MS)

/** Wins and losses against the computer, kept in this browser: they are never a score. */
const RECORD = 'cozmc-pool-matches'
function readRecord(): [number, number][] {
  try {
    const kept = JSON.parse(localStorage.getItem(RECORD) ?? '')
    if (Array.isArray(kept) && kept.length === LEVELS.length && kept.every(r => Array.isArray(r) && r.length === 2 && r.every(Number.isSafeInteger))) return kept
  } catch { /* none yet, or private mode */ }
  return LEVELS.map(() => [0, 0])
}

export interface PoolHandle extends GameHandle {
  startRack(): void
  showHelp(): void
  readonly summary: { cleared: number, strokes: number, points: number[] }
}

export function createPool(canvas: HTMLCanvasElement, hooks: GameHooks): PoolHandle {
  const c = canvas.getContext('2d', { alpha: false })!
  const sound = new PoolSound(), ui = new Display()
  const game: Session = new Session({
    ...hooks,
    onHud(hud) {
      // Balls potted in practice are shown on the table, never as the cabinet's score.
      const shown = !game.ranked ? { ...hud, score: 0 } : hud
      hooks.onHud(shown)
      // The cabinet skips a change within 80 ms of the last one, and a table can stay still for minutes: say it again.
      clearTimeout(settled)
      settled = setTimeout(() => hooks.onHud(shown), 100)
    },
    onOver(result) {
      clearTimeout(settled)
      if (game.today) { hooks.onOver(result); return }
      const cleared = game.results.filter(Boolean).length
      hooks.onOver({ ...result, victory: cleared === 5 ? 'Table cleared' : 'Run complete',
        detail: cleared + ' of 5 shots made · ' + game.totalShots + ' strokes' })
    },
  }, sound)
  ui.record = readRecord()
  game.onMatch = (level, won) => {
    ui.record = readRecord(); ui.record[level][won ? 0 : 1]++
    try { localStorage.setItem(RECORD, JSON.stringify(ui.record)) } catch { /* private mode: kept for this visit */ }
  }
  let seed: number | undefined, settled: ReturnType<typeof setTimeout> | undefined
  sound.setMuted(sfx.muted)
  let active = false, destroyed = false, animation = 0, then = 0, accumulator = 0
  let dirty = true
  const oldStyle = canvas.style.cssText, oldLabel = canvas.getAttribute('aria-label')
  const host = canvas.parentElement?.classList.contains('screen') ? canvas.parentElement : null
  const oldAspect = host?.style.aspectRatio
  const listeners = new AbortController()
  const opts = { signal: listeners.signal }
  const live = document.createElement('span')
  live.setAttribute('role', 'status')
  live.style.cssText = 'position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden;pointer-events:none'
  canvas.insertAdjacentElement('afterend', live)
  canvas.style.touchAction = 'none'; canvas.style.imageRendering = 'auto'
  canvas.style.display = 'block'; canvas.style.userSelect = 'none'
  canvas.dataset.pool = 'true'

  function draw() {
    if (destroyed) return
    if (!active) { cover(c); return }
    ui.render(c, game)
    let description = game.versus ? (game.today ? 'Today’s match. ' : '') + 'Eight-ball against ' + game.rival + '. ' + (game.phase === 'think' ? game.rival + ' is thinking.' : game.phase === 'rolling' ? '' : game.turn ? '' : 'Your turn.') : game.practice ? 'Free rack. ' + game.potted + ' of 15.' :
      'Shot ' + (game.level + 1) + ' of 5. ' + game.card.title + '. ' + game.card.goal
    description = oriented(description, ui.portrait) + ' ' + oriented(game.feedback, ui.portrait) + ' ' + game.action + '.'
    if (game.phase === 'aim') {
      const { angle, power, top, side } = game.shot
      const heading = ((angle * 180 / Math.PI + (ui.portrait ? 90 : 0)) % 360 + 360) % 360
      description += ' Angle ' + heading.toFixed(2) + ' degrees. Power ' + power + ' percent. Vertical spin ' + Math.round(top * 100) + '. Side spin ' + Math.round(side * 100) + '.'
    }
    if (ui.offered(game)) description += ' Press F to play the computer instead.'
    if (ui.help) description = 'Help. Arrows aim and set power. WASD changes spin. Space shoots. R replays. ' + (game.ranked ? 'Replays never score. ' : '') + 'F changes the game. Escape closes.'
    if (ui.menu) description = 'Choose a game. 1, ' + (ui.daily ? 'Today’s match' : 'Five shots') + ', ranked. 2, 3 and 4, eight-ball against the computer: Rookie, Regular or Pro. 5, Free rack. ' + [ui.daily ? 'Today’s match' : 'Five shots', 'Rookie', 'Regular', 'Pro', 'Free rack'][ui.pick] + ' selected. Enter starts it. Escape closes.'
    if (live.textContent !== description) {
      live.textContent = description
      canvas.setAttribute('aria-label', 'COZMC Billiards. ' + description + ' Press ? for controls.')
    }
    dirty = false
  }
  const running = () => (game.phase === 'rolling' || game.phase === 'think') && !ui.covered && !document.hidden
  function frame(time: number) {
    animation = 0
    if (!active || destroyed) return
    if (running() && game.phase === 'think') {
      game.think(then ? Math.min(.25, Math.max(0, (time - then) / 1000)) : 0)
      then = time; accumulator = 0
      dirty = true
    } else if (running()) {
      // Preserve fixed simulation time through frame drops. Background time
      // is paused entirely. One replay advances at half the normal rate.
      if (then) accumulator += Math.min(.25, Math.max(0, (time - then) / 1000)) * (game.replaying ? .5 : 1)
      then = time
      while (accumulator >= DT && game.phase === 'rolling') { game.tick(); accumulator -= DT }
      dirty = true
    }
    if (dirty) draw()
    if (running()) animation = requestAnimationFrame(frame)
  }
  function refresh() {
    dirty = true
    if (!destroyed && active && !animation) animation = requestAnimationFrame(frame)
  }
  function resize() {
    if (destroyed) return
    const was = ui.portrait
    ui.portrait = active && matchMedia('(orientation: portrait) and (max-width: 760px)').matches
    const { w, h } = ui.l
    if (host) host.style.aspectRatio = ui.portrait ? '768 / 1570' : oldAspect || ''
    canvas.dataset.orientation = ui.portrait ? 'portrait' : 'landscape'
    const css = canvas.getBoundingClientRect().width
    const scale = active ? limit((css || w) * Math.max(1.5, window.devicePixelRatio || 1) / w, 1, ui.portrait ? 2.4 : 3.2) : 1
    const width = 2 * Math.round(w * scale / 2), height = 2 * Math.round(h * scale / 2)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height
    }
    if (was !== ui.portrait) host?.parentElement?.scrollIntoView({ block: 'start' })   // started or turned: the whole table in view
    if (active) refresh(); else draw()
  }
  let drag: { id: number, control: Control, x: number, y: number } | null = null
  function cancel() {
    if (drag && canvas.hasPointerCapture(drag.id)) canvas.releasePointerCapture(drag.id)
    drag = null; ui.down = ui.hover = 'none'; then = 0; refresh()
  }
  function pointer(e: PointerEvent) {
    const r = canvas.getBoundingClientRect()
    const x = (e.clientX - r.left) * ui.l.w / r.width, y = (e.clientY - r.top) * ui.l.h / r.height
    return { x, y, control: ui.locate(game, x, y) }
  }
  function adjust(control: Control, x: number, y: number) {
    if (game.phase !== 'aim') return
    const l = ui.l
    if (control === 'table') {
      const p = ui.tablePoint(x, y), dx = p.x - game.cue.x, dy = p.y - game.cue.y
      if (Math.hypot(dx, dy) > .035) game.shot.angle = Math.atan2(dy, dx)
    } else if (control === 'power') game.shot.power = limit(Math.round((x - l.p0) / (l.p1 - l.p0) * 100), 0, 100)
    else if (control === 'spin') {
      const a = (x - l.spin) / (l.r * .8), b = (l.cy - y) / (l.r * .8)
      if (Math.hypot(a, b) < .115) game.setSpin(0, 0)
      else game.setSpin(Math.abs(a) < .10 ? 0 : a, Math.abs(b) < .10 ? 0 : b)
    }
  }
  let playing: Choice = 'five'
  function choose(next: Choice) {
    playing = next
    if (next === 'five' && ui.daily) { beginToday(seed!); return }
    begin(next === 'five' ? 'challenges' : next === 'rack' ? 'rack' : 'match', seed, next.startsWith('match') ? Number(next[5]) as Level : 1)
  }
  function activate(control: Control) {
    if (control === 'mode') { ui.help = false; ui.menu = true; ui.pick = ui.offered(game) ? 2 : CHOICES.indexOf(playing); refresh(); return }
    if (CHOICES.includes(control as Choice)) { choose(control as Choice); return }
    if (ui.menu) { ui.menu = false; then = accumulator = 0; refresh(); return }
    if (control === 'close' || control === 'help') ui.help = !ui.help
    else if (control === 'replay') game.replay()
    else if (control === 'action') game.actionPress()
    else if (game.phase === 'aim') {
      if (control === 'reset') game.shot.angle = game.practice ? 0 : game.card.angle
      if (control === 'less' || control === 'more') game.shot.angle += control === 'less' ? -angleStep : angleStep
    }
    then = accumulator = 0; refresh()
  }
  canvas.addEventListener('pointerdown', e => {
    if (!active || drag || e.button !== 0 || !e.isPrimary || game.phase === 'over') return
    e.preventDefault(); canvas.focus({ preventScroll: true }); sound.unlock()
    const pt = pointer(e)
    drag = { id: e.pointerId, ...pt }; ui.down = pt.control
    canvas.setPointerCapture(e.pointerId)
    adjust(pt.control, pt.x, pt.y); refresh()
  }, opts)
  canvas.addEventListener('pointermove', e => {
    if (!active || !e.isPrimary || drag && drag.id !== e.pointerId) return
    const { x, y, control } = pointer(e)
    if (drag) { adjust(drag.control, x, y); refresh() }
    if (control !== ui.hover) {
      ui.hover = control; canvas.style.cursor = control === 'none' ? 'default' : control === 'table' ? 'crosshair' : 'pointer'
      refresh()
    }
  }, opts)
  canvas.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return
    const d = drag, { x, y, control } = pointer(e)
    drag = null; ui.down = 'none'; refresh()
    if (d.control !== control || Math.hypot(x - d.x, y - d.y) > 34) return
    if (control === 'table' && game.phase === 'place') {
      const pos = ui.tablePoint(x, y)
      if (!game.place(pos.x, pos.y)) game.feedback = 'Too close. Tap clear cloth inside the rails.'
    } else if (control !== 'table' && control !== 'power' && control !== 'spin' && control !== 'none') activate(control)
  }, opts)
  canvas.addEventListener('lostpointercapture', e => { if (drag?.id === e.pointerId) cancel() }, opts)
  canvas.addEventListener('pointercancel', e => { if (drag?.id === e.pointerId) cancel() }, opts)
  canvas.addEventListener('pointerleave', () => { ui.hover = 'none'; refresh() }, opts)
  // Like the other cabinets, a run keeps its keys wherever focus drifts, except in fields, menus and dialogs.
  window.addEventListener('keydown', e => {
    if (!active || game.phase === 'over' || drag || notForTheGame(e)) return
    const k = e.key.toLowerCase()
    if ((k === ' ' || k === 'enter') && (e.target as Element | null)?.closest?.('button, a')) return
    if (ui.menu) {
      const move = { arrowleft: -1, arrowup: -1, arrowright: 1, arrowdown: 1 }[k], n = '12345'.indexOf(k)
      if (!move && n < 0 && !['enter', ' ', 'escape'].includes(k)) return
      e.preventDefault()
      if (e.repeat && !move) return
      sound.unlock()
      if (move) { ui.pick = (ui.pick + move + CHOICES.length) % CHOICES.length; refresh() }
      else if (k === 'escape') activate('close')
      else choose(CHOICES[n < 0 ? ui.pick : n])
      return
    }
    if (!['f', '?', 'h', 'escape', 'r', ' ', 'enter', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', '0', 'c'].includes(k)) return
    if (k === 'f' && !ui.help && !ui.offered(game)) return
    e.preventDefault()
    if (e.repeat && ['f', '?', 'h', 'r', ' ', 'enter', 'escape'].includes(k)) return
    sound.unlock()
    if (k === 'f' && !ui.help) { activate('mode'); return }
    if (ui.help) { activate(k === 'f' ? 'mode' : 'close'); return }
    if (k === '?' || k === 'h') activate('help')
    else if (k === ' ' || k === 'enter') activate('action')
    else if (k === 'r') activate('replay')
    else if (game.phase === 'aim') {
      const a = game.shot
      const step = angleStep * (e.shiftKey ? .2 : 1)
      if (k === 'arrowleft') a.angle -= step
      if (k === 'arrowright') a.angle += step
      if (k === 'arrowup' || k === 'arrowdown') a.power = limit(a.power + (k === 'arrowup' ? 1 : -1) * (e.shiftKey ? 5 : 1), 0, 100)
      if (k === 'w' || k === 's') game.setSpin(a.side, a.top + (k === 'w' ? .05 : -.05))
      if (k === 'a' || k === 'd') game.setSpin(a.side + (k === 'd' ? .05 : -.05), a.top)
      if (k === '0') game.setSpin(0, 0)
      if (k === 'c') activate('reset')
      refresh()
    }
  }, opts)
  document.addEventListener('visibilitychange', cancel, opts)
  window.addEventListener('blur', cancel, opts)
  window.addEventListener('resize', resize, opts)
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize)
  observer?.observe(canvas)
  resize()
  void artwork().then(refresh)
  void observatory().then(() => { if (!active) draw() })
  void document.fonts?.ready.then(() => { if (!destroyed) resize() })
  function beginToday(next: number) { begin('match', next, 1, true) }
  function begin(mode: Mode, next?: number, level: Level = 1, today = false) {
    if (destroyed) return
    seed = next; ui.offer = next === undefined
    cancel(); ui.help = ui.menu = false; active = true
    then = accumulator = 0
    if (today) game.startToday(next!)
    else if (mode === 'match') game.startMatch(level); else game.start(mode, seed)
    resize(); draw()
  }
  return {
    prepare: daily => daily && matchDay(utcDay()) ? MATCH_CONTROLS : cosmicPool.controls,
    start(options) {
      playing = 'five'
      ui.daily = options?.seed !== undefined && options.day !== undefined && matchDay(options.day)
      if (ui.daily) beginToday(options!.seed!); else begin('challenges', options?.seed)
    },
    startRack() { begin('rack', seed) },
    get summary() { return { cleared: game.results.filter(Boolean).length, strokes: game.totalShots, points: game.results.slice() } },
    showHelp() { if (active) { activate(ui.help ? 'close' : 'help'); canvas.focus({ preventScroll: true }) } },
    setMuted(value) {
      sfx.setMuted(value); sound.setMuted(value)
      if (!value) sound.unlock()
    },
    destroy() {
      if (destroyed) return
      destroyed = true; active = false; clearTimeout(settled); listeners.abort(); observer?.disconnect(); cancelAnimationFrame(animation)
      cancel(); sound.destroy(); live.remove()
      if (host) host.style.aspectRatio = oldAspect || ''
      canvas.style.cssText = oldStyle
      if (oldLabel === null) canvas.removeAttribute('aria-label'); else canvas.setAttribute('aria-label', oldLabel)
      delete canvas.dataset.pool; delete canvas.dataset.orientation
    }
  }
}

const MATCH_CONTROLS = ['One game of eight-ball against Regular. You break.', 'Pot your seven, then the 8. Up to 5,000 points.', 'Tap the cloth to aim. ? for controls, fouls and scoring.']

export const cosmicPool: ArcadeGame = {
  id: 'cosmic-pool', title: 'COZMC Billiards',
  tagline: 'Eight-ball against the computer, for a score in the Daily, and five ranked shots in Free Play.',
  coverArt: '/assets/cosmic-pool/cover.webp',
  coverArtClean: '/assets/cosmic-pool/cover-clean.webp',   // text-free (ChatGPT, 31 Dec 2026); the title comes from the page
  width: 1200, height: 900, levelLabel: 'Shot', maxLives: 0, maxScore: 5000, maxPerSecond: 2500,
  // a whole match, even with every wait skipped, takes more than half a minute
  dailyLimits: { maxScore: 5000, maxPerSecond: 150 },
  // the five-shot Dailies keep their limits (with the 15 minutes a run ending at midnight has to be posted)
  limitsBefore: [{ until: MATCH_AT / 1000 + 900, maxScore: 5000, maxPerSecond: 2500 }],
  controls: ['Tap the cloth to aim. Arrows fine-tune.', 'Drag the Moon for spin and slide for power.', 'Space shoots. ? for help and other games.'],
  drawCover: cover, create: createPool,
}
