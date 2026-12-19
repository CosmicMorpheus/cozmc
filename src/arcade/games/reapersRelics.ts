/* Reaper Relics: The Eclipse Gate. A COZMC take on tile-matching solitaire.
   The cabinet: input, timing, sound and the ArcadeGame contract. The rules live in reapersRelicsEngine.ts
   and the drawing in reapersRelicsArt.ts. Images load only in the browser, inside create(). */
import type { ArcadeGame, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import {
  COLS, LAYERS, MAX_SCORE, PAIRS, ROWS, SLOTS, advance, blockReason, breakdown, createRelics, hint, hintsLeft,
  isStuck, pairsLeft, score, slotAt, tap, undo, type RelicsState,
} from './reapersRelicsEngine'
import {
  FACES, H, INFINITY, RIMS, SECRET, W, clock, hitTest, paintBackdrop, paintBlocked, paintCover, paintMarks, paintPath,
  paintPaused, paintRising, paintStones, paintStuck, paintVictory, type BoardView,
} from './reapersRelicsArt'

/* What the page says under the board (an aria-live status line). The game sends a number through
   onEvent('relics-status', code * 10000 + a * 100 + b) and the cabinet turns it into words here. */
const S = { start: 1, covered: 2, sides: 3, select: 4, deselect: 5, mismatch: 6, pair: 7, stuck: 8, hint: 9, noHints: 10, undone: 11, noUndo: 12, paused: 13, resumed: 14, won: 15, focus: 16, secret: 17 } as const
const face = (i: number) => FACES[i]?.name ?? 'Relic'
export function relicsMessage(value: number): string {
  const code = Math.floor(value / 10000), a = Math.floor(value / 100) % 100, b = value % 100
  switch (code) {
    case S.start: return 'Find the matching pairs. Each pair lights a stone on the path to the Eclipse Gate.'
    case S.covered: return `That ${face(a)} is covered. Clear the stone on top of it first.`
    case S.sides: return `That ${face(a)} is boxed in. Free its left or right side first.`
    case S.select: return `${face(a)} selected. Find its twin.`
    case S.deselect: return 'Selection cleared.'
    case S.mismatch: return `Not a match. ${face(a)} is selected now.`
    case S.pair: return `Pair of ${face(a)} found. ${b} ${b === 1 ? 'pair' : 'pairs'} left.`
    case S.stuck: return 'No open pairs. Undo a match.'
    case S.hint: return `Hint: the two ${face(a)} relics marked with cyan corners. ${b} ${b === 1 ? 'hint' : 'hints'} left.`
    case S.noHints: return 'No hints left this run.'
    case S.undone: return `Match undone: the ${face(a)} pair is back.`
    case S.noUndo: return 'Nothing to undo yet.'
    case S.paused: return 'Paused. The board stays covered until you resume.'
    case S.resumed: return 'Back to the relics.'
    case S.won: return 'All relics found! The Eclipse Gate opens.'
    case S.focus: return `${face(a)}, ${['open', 'covered', 'boxed in', 'selected'][b] ?? 'open'}.`
    case S.secret: return `All relics found, and the hidden relic with them. ${SECRET.line}`
    default: return ''
  }
}

const STEP: Record<string, [number, number]> = { arrowleft: [-1, 0], a: [-1, 0], arrowright: [1, 0], d: [1, 0], arrowup: [0, -1], w: [0, -1], arrowdown: [0, 1], s: [0, 1] }

export const reapersRelics: ArcadeGame = {
  // Stable id: it goes into every on-chain score and daily seed. Never rename it.
  id: 'reapers-relics', title: 'Reaper Relics', subtitle: 'The Eclipse Gate',
  tagline: 'Match the relics. Raise the stone path. Open the Eclipse Gate.',
  coverArt: '/assets/reapers-relics/cover.webp',
  controls: ['Tap two matching relics', 'Nothing on top, a free left or right side', '3 hints · undo any time', 'Arrows + Enter · H hint · U undo · P pause'],
  width: W, height: H, maxScore: MAX_SCORE, maxPerSecond: 900,
  maxLives: 0, levelLabel: 'Pairs left', skins: TIER_SKINS,
  drawCover(ctx) { paintCover(ctx) },
  create(canvas, hooks, opts) {
    const ctx = canvas.getContext('2d')!
    canvas.width = W; canvas.height = H
    let skin = opts?.skin && RIMS[opts.skin] ? opts.skin : 'classic'
    let state: RelicsState = createRelics(0)
    let running = false, ended = false, paused = false, destroyed = false, stuck = false, secret = false
    let raf = 0, last = performance.now(), time = 0, hudSent = -1e9, hudPending = false
    let hintPair: [number, number] | null = null
    let cursor = { x: 2, y: 2 }, keyboard = false
    let rising: { id: number; face: number; t: number }[] = []
    let flash: { ids: number[]; t: number } | null = null
    let newest = -1, newestT = 99
    let finishTimer: ReturnType<typeof setTimeout> | null = null
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => motion.matches

    // pictures: the lake, the little reaper for the win frame. Play never waits for them.
    const lake = new Image(), reaper = new Image(), portrait = new Image()
    const backdrop = document.createElement('canvas'); backdrop.width = W; backdrop.height = H
    const stones = document.createElement('canvas'); stones.width = W; stones.height = H
    let stonesDirty = true
    const paintBack = () => paintBackdrop(backdrop.getContext('2d')!, lake)
    paintBack()
    lake.onload = () => { if (!destroyed) { paintBack(); draw() } }
    reaper.onload = () => { if (!destroyed) draw() }
    portrait.onload = () => { if (!destroyed) draw() }
    import('./art/relics-lake.webp').then(a => { if (!destroyed) lake.src = a.default }, () => {})
    import('./art/infinity-reaper.webp').then(a => { if (!destroyed) reaper.src = a.default }, () => {})

    const status = (code: number, a = 0, b = 0) => hooks.onEvent?.('relics-status', code * 10000 + a * 100 + b)
    function sendHud(now: number) {
      hudPending = false; hudSent = now
      hooks.onHud({ score: score(state), lives: 0, level: pairsLeft(state) })
      hooks.onEvent?.('relics-hints', hintsLeft(state))
      hooks.onEvent?.('relics-undo', running && state.history.length ? 1 : 0)
    }
    // the cabinet keeps only one HUD update per 80 ms, so a quick second change waits for the next frame
    function hud() { hudPending = true; const now = performance.now(); if (now - hudSent > 100) sendHud(now) }
    function chord(notes: number[], duration = .12) {
      notes.forEach((f, i) => {
        const t = setTimeout(() => { timers.delete(t); if (!destroyed) sfx.tone(f, duration, 'triangle', .06) }, i * 70)
        timers.add(t)
      })
    }

    /* ---------- the keyboard cursor: a grid cell, aimed at the topmost stone there ---------- */
    const topAt = (x: number, y: number) => { for (let z = LAYERS - 1; z >= 0; z--) { const id = slotAt(x, y, z); if (id >= 0 && state.present[id]) return id } return -1 }
    const cursorStone = () => topAt(cursor.x, cursor.y)
    function moveCursor([dx, dy]: [number, number]) {
      for (let x = cursor.x + dx, y = cursor.y + dy; x >= 0 && x < COLS && y >= 0 && y < ROWS; x += dx, y += dy) {
        if (topAt(x, y) >= 0) { cursor = { x, y }; return }
      }
    }
    function keepCursorOnAStone() {
      if (cursorStone() >= 0) return
      let best: { x: number; y: number } | null = null, bestD = 1e9
      for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
        const d = Math.abs(x - cursor.x) + Math.abs(y - cursor.y)
        if (topAt(x, y) >= 0 && d < bestD) { best = { x, y }; bestD = d }
      }
      if (best) cursor = best
    }
    function announceCursor() {
      const id = cursorStone()
      if (id < 0) return
      const why = blockReason(state.present, id)
      status(S.focus, state.faces[id], id === state.selected ? 3 : why === 'covered' ? 1 : why === 'sides' ? 2 : 0)
    }
    const view = (): BoardView => ({ faces: state.faces, present: state.present, selected: state.selected, hint: hintPair, focus: keyboard && running ? cursorStone() : -1, showFaces: running || ended, skin })

    /* ---------- moves ---------- */
    function pick(id: number) {
      if (!running || paused) return
      const r = tap(state, id)
      if (r.type === 'busy' || r.type === 'gone') return
      if (r.type === 'blocked') {
        const s = SLOTS[r.id]
        const holders = r.reason === 'covered' ? [slotAt(s.x, s.y, s.z + 1)] : [slotAt(s.x - 1, s.y, s.z), slotAt(s.x + 1, s.y, s.z)]
        flash = { ids: [r.id, ...holders.filter(h => h >= 0)], t: 0 }
        sfx.tone(150, .07, 'square', .035); status(r.reason === 'covered' ? S.covered : S.sides, state.faces[r.id])
      } else if (r.type === 'select') { sfx.tone(587, .05, 'triangle', .05); status(S.select, state.faces[r.id]) }
      else if (r.type === 'deselect') { sfx.tone(440, .04, 'triangle', .04); status(S.deselect) }
      else if (r.type === 'mismatch') { sfx.tone(330, .08, 'triangle', .05); status(S.mismatch, state.faces[r.id]) }
      else {
        const f = state.faces[r.a]
        hintPair = null; newest = state.history.length - 1; newestT = 0
        if (!reduced()) rising.push({ id: r.a, face: f, t: 0 }, { id: r.b, face: f, t: 0 })
        if (r.won) finish(f)
        else {
          chord([659, 988], .1)
          stuck = isStuck(state)
          if (stuck) { status(S.stuck); chord([330, 262], .14) } else status(S.pair, f, pairsLeft(state))
          keepCursorOnAStone()
        }
      }
      stonesDirty = true; hud()
    }
    function finish(lastFace: number) {
      running = false; ended = true; stuck = false
      hooks.onEvent?.('relics-live', 0)
      secret = lastFace === INFINITY   // the hidden relic: finish with the two Infinity stones
      if (secret && !portrait.src) import('./art/relics-secret.webp').then(a => { if (!destroyed) portrait.src = a.default }, () => {})
      const b = breakdown(state)
      chord(secret ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047], .22)
      status(secret ? S.secret : S.won)
      hooks.onEvent?.('relics-pairs', b.pairs); hooks.onEvent?.('relics-clear', b.clear)
      hooks.onEvent?.('relics-speed', b.speed); hooks.onEvent?.('relics-help', b.help)
      hooks.onEvent?.('relics-secret', secret ? 1 : 0)
      // a moment to see the gate open before the results cover it; the run counts once, here
      finishTimer = setTimeout(() => { finishTimer = null; if (!destroyed) hooks.onOver({ score: b.total, ms: Math.round(state.finishedMs!) }) }, secret ? 4000 : 1500)
    }
    function showHint() {
      if (!running || paused) return
      const r = hint(state)
      if (r.type === 'hint') { hintPair = r.pair; sfx.tone(880, .06, 'triangle', .04); status(S.hint, state.faces[r.pair[0]], hintsLeft(state)) }
      else status(r.type === 'none-left' ? S.noHints : S.stuck)
      stonesDirty = true; hud()
    }
    function takeBack() {
      if (!running || paused) return
      const pair = undo(state)
      if (!pair) { status(S.noUndo); return }
      hintPair = null; rising = rising.filter(r => r.id !== pair[0] && r.id !== pair[1]); stuck = false
      sfx.tone(392, .08, 'triangle', .05); status(S.undone, state.faces[pair[0]])
      stonesDirty = true; hud()
    }
    function setPause(value: boolean) {
      if (!running || paused === value) return
      paused = value; last = performance.now()
      hooks.onEvent?.('pause', Number(paused)); status(paused ? S.paused : S.resumed); draw()
    }

    /* ---------- input ---------- */
    const key = (e: KeyboardEvent) => {
      if (!running || notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (k === 'p') { e.preventDefault(); if (!e.repeat) setPause(!paused); return }
      if (paused) return
      const step = STEP[k]
      if (step) { e.preventDefault(); if (keyboard) moveCursor(step); keyboard = true; keepCursorOnAStone(); announceCursor(); return }
      if (k === 'enter' || k === ' ') {
        if ((e.target as HTMLElement | null)?.closest?.('button, a, [role="tab"]')) return
        e.preventDefault(); if (e.repeat) return
        keyboard = true; keepCursorOnAStone(); const id = cursorStone(); if (id >= 0) pick(id); return
      }
      if (k === 'escape') { if (state.selected !== null) { state.selected = null; stonesDirty = true; status(S.deselect) } return }
      if (k === 'h') { e.preventDefault(); if (!e.repeat) showHint(); return }
      if (k === 'u') { e.preventDefault(); if (!e.repeat) takeBack() }
    }
    const pointer = (e: PointerEvent) => {
      if (!running || paused || (e.pointerType === 'mouse' && e.button !== 0)) return
      const r = canvas.getBoundingClientRect()
      const id = hitTest(state.present, state.selected, (e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H)
      if (id < 0) return
      e.preventDefault(); keyboard = false; cursor = { x: SLOTS[id].x, y: SLOTS[id].y }; pick(id)
    }
    const visibility = () => { if (document.hidden && running) setPause(true); last = performance.now() }

    /* ---------- drawing ---------- */
    function draw() {
      ctx.drawImage(backdrop, 0, 0)
      if (ended) {
        paintPath(ctx, PAIRS, { time: clock(state.finishedMs ?? 0), open: true })
        paintVictory(ctx, breakdown(state).total, { reaper, secret: portrait }, { secret, time, reduced: reduced() })
        return
      }
      if (stonesDirty) { const g = stones.getContext('2d')!; g.clearRect(0, 0, W, H); paintStones(g, view()); stonesDirty = false }
      ctx.drawImage(stones, 0, 0)
      for (const r of rising) paintRising(ctx, SLOTS[r.id], r.face, r.t, skin)
      if (flash) paintBlocked(ctx, flash.ids.filter(id => state.present[id]), flash.t)
      paintMarks(ctx, view(), time, reduced())
      paintPath(ctx, state.history.length, { time: clock(state.activeMs), open: false, newest: newestT < 1.2 ? newest : -1, reduced: reduced() })
      if (running && stuck) paintStuck(ctx)
      if (paused) paintPaused(ctx)
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.min(250, Math.max(0, now - last)); last = now
      if (running && !paused && !document.hidden) advance(state, dt)
      const sec = dt / 1000
      time += sec; newestT += sec
      rising.forEach(r => { r.t += sec / .35 }); rising = rising.filter(r => r.t < 1)
      if (flash) { flash.t += sec / .7; if (flash.t >= 1) flash = null }
      if (hudPending && now - hudSent > 100) sendHud(now)
      draw()
    }

    addEventListener('keydown', key)
    canvas.addEventListener('pointerdown', pointer)
    document.addEventListener('visibilitychange', visibility)
    draw(); raf = requestAnimationFrame(frame)

    return {
      start(o?: StartOptions) {
        for (const t of timers) clearTimeout(t); timers.clear()
        if (finishTimer) { clearTimeout(finishTimer); finishTimer = null }
        state = createRelics(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000))
        running = true; ended = false; paused = false; secret = false; stuck = isStuck(state)
        hintPair = null; rising = []; flash = null; newest = -1; newestT = 99
        cursor = { x: 2, y: 2 }; keyboard = false; stonesDirty = true; last = performance.now()
        sfx.start(); status(S.start); sendHud(performance.now()); hooks.onEvent?.('relics-live', 1)
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf)
        lake.onload = null; reaper.onload = null; portrait.onload = null
        for (const t of timers) clearTimeout(t); timers.clear()
        // leaving during the win celebration still records the finished run
        if (finishTimer) { clearTimeout(finishTimer); finishTimer = null; const b = breakdown(state); hooks.onOver({ score: b.total, ms: Math.round(state.finishedMs!) }) }
        removeEventListener('keydown', key)
        canvas.removeEventListener('pointerdown', pointer)
        document.removeEventListener('visibilitychange', visibility)
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused(value: boolean) { setPause(value) },
      setSkin(id: string) { skin = RIMS[id] ? id : 'classic'; stonesDirty = true; draw() },
      command(name: string) { if (name === 'hint') showHint(); else if (name === 'undo') takeBack() },
    }
  },
}
