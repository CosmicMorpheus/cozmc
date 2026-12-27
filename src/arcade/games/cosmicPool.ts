import type { ArcadeGame, GameHandle, GameHooks } from '../types'
import { sfx } from '../sfx'
import { notForTheGame } from '../keys'
import { PoolSound } from './pool/sound'
import { artwork, cover, observatory } from './pool/spheres'
import { Session, limit, type Mode } from './pool/session'
import { DT } from './pool/physics'
import { Display, angleStep, oriented, type Control } from './pool/ui'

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
      const shown = game.practice ? { ...hud, score: 0 } : hud
      hooks.onHud(shown)
      // The cabinet skips a change within 80 ms of the last one, and a table can stay still for minutes: say it again.
      clearTimeout(settled)
      settled = setTimeout(() => hooks.onHud(shown), 100)
    },
    onOver(result) {
      clearTimeout(settled)
      const cleared = game.results.filter(Boolean).length
      hooks.onOver({ ...result, victory: cleared === 5 ? 'Table cleared' : 'Run complete',
        detail: cleared + ' of 5 shots made · ' + game.totalShots + ' strokes' })
    },
  }, sound)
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
    let description = game.practice ? 'Free rack. ' + game.potted + ' of 15.' :
      'Shot ' + (game.level + 1) + ' of 5. ' + game.card.title + '. ' + game.card.goal
    description = oriented(description, ui.portrait) + ' ' + oriented(game.feedback, ui.portrait) + ' ' + game.action + '.'
    if (game.phase === 'aim') {
      const { angle, power, top, side } = game.shot
      const heading = ((angle * 180 / Math.PI + (ui.portrait ? 90 : 0)) % 360 + 360) % 360
      description += ' Angle ' + heading.toFixed(2) + ' degrees. Power ' + power + ' percent. Vertical spin ' + Math.round(top * 100) + '. Side spin ' + Math.round(side * 100) + '.'
    }
    if (ui.help) description = 'Help. Arrows aim and set power. WASD changes spin. Space shoots. R replays. ' + (game.practice ? 'F returns to the five challenges.' : 'F racks 15 balls for unranked practice.') + ' Escape closes.'
    if (live.textContent !== description) {
      live.textContent = description
      canvas.setAttribute('aria-label', 'Cosmic Pool. ' + description + ' Press ? for controls.')
    }
    dirty = false
  }
  function frame(time: number) {
    animation = 0
    if (!active || destroyed) return
    if (game.phase === 'rolling' && !ui.help && !document.hidden) {
      // Preserve fixed simulation time through frame drops. Background time
      // is paused entirely. One replay advances at half the normal rate.
      if (then) accumulator += Math.min(.25, Math.max(0, (time - then) / 1000)) * (game.replaying ? .5 : 1)
      then = time
      while (accumulator >= DT && game.phase === 'rolling') { game.tick(); accumulator -= DT }
      dirty = true
    }
    if (dirty) draw()
    if (game.phase === 'rolling' && !ui.help && !document.hidden) animation = requestAnimationFrame(frame)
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
  function activate(control: Control) {
    if (control === 'mode') { begin(game.practice ? 'challenges' : 'rack', seed); return }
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
    if (!['f', '?', 'h', 'escape', 'r', ' ', 'enter', 'arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'w', 'a', 's', 'd', '0', 'c'].includes(k)) return
    if (k === 'f' && !ui.help) return
    e.preventDefault()
    if (e.repeat && ['f', '?', 'h', 'r', ' ', 'enter', 'escape'].includes(k)) return
    sound.unlock()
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
  function begin(mode: Mode, next?: number) {
    if (destroyed) return
    seed = next
    cancel(); ui.help = false; active = true
    then = accumulator = 0
    game.start(mode, seed)
    resize(); draw()
  }
  return {
    start(options) { begin('challenges', options?.seed) },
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

export const cosmicPool: ArcadeGame = {
  id: 'cosmic-pool', title: 'Cosmic Pool',
  tagline: 'Five shots. Call the pocket and land the Moon.',
  coverArt: '/assets/cosmic-pool/cover.webp',
  width: 1200, height: 900, levelLabel: 'Shot', maxLives: 0, maxScore: 5000, maxPerSecond: 2500,
  controls: ['Tap the cloth to aim. Arrows fine-tune.', 'Drag the Moon for spin and slide for power.', 'Space shoots. ? for help and practice.'],
  drawCover: cover, create: createPool,
}
