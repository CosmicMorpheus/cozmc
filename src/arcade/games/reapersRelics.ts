/* Reaper Relics: The Eclipse Gate. A COZMC relic-matching game: free stones fly into a four-space tray, and two
   of a kind clear there.
   The cabinet: input, timing, motion, sound and the ArcadeGame contract. The rules live in reapersRelicsEngine.ts
   and the drawing in reapersRelicsArt.ts. Images load only in the browser, inside create(). */
import type { ArcadeGame, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import {
  CHAIN_MS, COLS, LAYERS, MAX_SCORE, PAIRS, ROWS, SLOTS, TRAY, advance, blockReason, breakdown, canUndo, createRelics,
  hint, hintsLeft, isStuck, lost, pairsLeft, score, shuffle, shufflesLeft, slotAt, tap, undo, undosLeft, won,
  type Breakdown, type RelicsState,
} from './reapersRelicsEngine'
import {
  FACES, INFINITY, LAYOUTS, RIMS, clock, hitTest, layoutOf, paintBackdrop, paintBlocked, paintChain, paintCover,
  paintLost, paintMarks, paintPath, paintPaused, paintPops, paintSparks, paintStones, paintStuck, paintTrayPanel, paintTrayWarning,
  paintVictory, relicStone, socketBox, tileBox, type BoardView, type Layout, type Pop, type Spark,
} from './reapersRelicsArt'

/* What the page says under the board (an aria-live status line). The game sends a number through
   onEvent('relics-status', code * 1e6 + a * 1e4 + b * 100 + c) and the cabinet turns it into words here. */
const S = {
  start: 1, covered: 2, sides: 3, park: 4, lastSpace: 5, pair: 6, chain: 7, full: 8, stuck: 9, stuckOut: 10,
  hintTwin: 11, hintPair: 12, hintPark: 13, noHints: 14, undone: 15, undonePair: 16, noUndo: 17, noUndosLeft: 18,
  shuffled: 19, noShuffles: 20, paused: 21, resumed: 22, won: 23, secret: 24, focus: 25,
} as const
export const RELICS_STATUS = S
export const relicsCode = (code: number, a = 0, b = 0, c = 0) => code * 1_000_000 + a * 10_000 + b * 100 + c
const face = (i: number) => FACES[i]?.name ?? 'Relic'
const count = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`
export function relicsMessage(value: number): string {
  const code = Math.floor(value / 1_000_000), a = Math.floor(value / 10_000) % 100, b = Math.floor(value / 100) % 100, c = value % 100
  switch (code) {
    case S.start: return 'Tap free relics into the tray. Two of a kind clear; a full tray ends the run.'
    case S.covered: return `That ${face(a)} is covered. Clear the stone on top of it first.`
    case S.sides: return `That ${face(a)} is boxed in. Free its left or right side first.`
    case S.park: return `${face(a)} to the tray. ${count(b, 'space')} left.`
    case S.lastSpace: return `${face(a)} to the tray. Last space: only a twin of a tray relic is safe.`
    case S.pair: return `${face(a)} pair cleared. ${count(b, 'pair')} left.`
    case S.chain: return `${face(a)} pair cleared, chain ×${c}. ${count(b, 'pair')} left.`
    case S.full: return `The tray is full. The run ends with ${count(b, 'pair')} found.`
    case S.stuck: return 'No free twin for the tray. Undo or shuffle, or the next relic fills it.'
    case S.stuckOut: return 'No free twin for the tray and no undo or shuffle left. The next relic fills it.'
    case S.hintTwin: return `Hint: the marked ${face(a)} clears with its twin in the tray. ${count(b, 'hint')} left.`
    case S.hintPair: return `Hint: the two marked ${face(a)} relics are a free pair. ${count(b, 'hint')} left.`
    case S.hintPark: return `Hint: send the marked ${face(a)} to the tray to open the way. ${count(b, 'hint')} left.`
    case S.noHints: return 'No hints left this run.'
    case S.undone: return `Undone: the ${face(a)} is back on the board. ${count(b, 'undo')} left.`
    case S.undonePair: return `Undone: the ${face(a)} pair is back. ${count(b, 'undo')} left.`
    case S.noUndo: return 'Nothing to undo since the start or the last shuffle.'
    case S.noUndosLeft: return 'No undos left this run.'
    case S.shuffled: return `Shuffled: the relics on the board traded faces. ${count(b, 'shuffle')} left.`
    case S.noShuffles: return 'No shuffles left this run.'
    case S.paused: return 'Paused. The board stays covered until you resume.'
    case S.resumed: return 'Back to the relics.'
    case S.won: return 'All relics found! The Eclipse Gate opens.'
    case S.secret: return 'All relics found, and the hidden relic with them.'
    case S.focus: return `${face(a)}, ${['free', 'covered', 'boxed in'][b] ?? 'free'}.`
    default: return ''
  }
}
/** The page's tool counts, packed in one number: shuffles, hints and undos left, and whether undo can act now. */
export const relicsTools = (v: number) => ({ shuffles: Math.floor(v / 1000) % 10, hints: Math.floor(v / 100) % 10, undos: Math.floor(v / 10) % 10, canUndo: v % 10 === 1 })

const STEP: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
/** How long a stone takes to fly to the tray, in seconds. */
const FLIGHT = .26
const size = (L: Layout) => ({ width: L.W, height: L.H })

/** A stone off the board: flying to the tray, resting in it, or meeting its twin there. */
interface Piece {
  id: number; face: number
  /** drawn corner, and scale against a board stone */
  x: number; y: number; k: number
  /** where its flight began */
  fx: number; fy: number; fk: number
  /** flight progress, 0 to 1 */
  t: number
  /** for the stone that completes a pair: its twin in the tray, else -1 */
  twin: number
  /** the pair's points and chain, for the pop when they burst */
  points: number; chain: number
}

export const reapersRelics: ArcadeGame = {
  // Stable id: it goes into every on-chain score and daily seed. Never rename it.
  id: 'reapers-relics', title: 'Reaper Relics', subtitle: 'The Eclipse Gate',
  tagline: 'Send the relics to the tray. Match them. Open the Eclipse Gate.',
  coverArt: '/assets/reapers-relics/cover.webp',
  controls: ['Tap a free relic: nothing on top, a free left or right side', 'It flies to the tray · two of a kind clear · a full tray ends the run', '2 shuffles · 3 hints · 3 undos', 'Arrows + Enter · S shuffle · H hint · U undo · P pause'],
  width: LAYOUTS.wide.W, height: LAYOUTS.wide.H, maxScore: MAX_SCORE, maxPerSecond: 1100,
  maxLives: 0, levelLabel: 'Pairs left', skins: TIER_SKINS,
  // phones and tablets held upright get the tall board with bigger stones; everything else the wide one
  sizeFor: v => size(v.height > v.width * 1.15 && v.width < 900 ? LAYOUTS.tall : LAYOUTS.wide),
  drawCover(ctx) { paintCover(ctx) },
  create(canvas, hooks, opts) {
    const ctx = canvas.getContext('2d')!
    let L: Layout = opts?.size ? layoutOf(opts.size.width, opts.size.height) : LAYOUTS.wide
    canvas.width = L.W; canvas.height = L.H
    let skin = opts?.skin && RIMS[opts.skin] ? opts.skin : 'classic'
    let state: RelicsState = createRelics(0)
    let running = false, ended = false, paused = false, destroyed = false, stuck = false, secret = false
    let raf = 0, last = performance.now(), time = 0, hudSent = -1e9, hudPending = false
    let hintIds: number[] | null = null, hintTwin = -1
    let cursor = { x: 2, y: 2 }, keyboard = false
    let pieces = new Map<number, Piece>()
    /** the tray's spaces as drawn: a twin keeps its space until its partner reaches it and they burst */
    let slots: number[] = []
    let sparks: Spark[] = [], pops: Pop[] = []
    let flash: { ids: number[]; t: number } | null = null
    let shimmer = 1, newest = -1, newestT = 99, chainPulse = 0
    let finishTimer: ReturnType<typeof setTimeout> | null = null
    let pendingOver: { score: number; ms: number } | null = null
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => motion.matches

    // pictures: the lake, the little reaper for the win frame, the hidden relic. Play never waits for them.
    const lake = new Image(), reaper = new Image(), portrait = new Image()
    const backdrop = document.createElement('canvas'), stones = document.createElement('canvas')
    let stonesDirty = true
    function fit() {
      canvas.width = backdrop.width = stones.width = L.W
      canvas.height = backdrop.height = stones.height = L.H
      paintBackdrop(backdrop.getContext('2d')!, L, lake); stonesDirty = true
    }
    fit()
    lake.onload = () => { if (!destroyed) { paintBackdrop(backdrop.getContext('2d')!, L, lake); draw() } }
    reaper.onload = () => { if (!destroyed) draw() }
    portrait.onload = () => { if (!destroyed) draw() }
    import('./art/relics-lake.webp').then(a => { if (!destroyed) lake.src = a.default }, () => {})
    import('./art/infinity-reaper.webp').then(a => { if (!destroyed) reaper.src = a.default }, () => {})

    const status = (code: number, a = 0, b = 0, c = 0) => hooks.onEvent?.('relics-status', relicsCode(code, a, b, c))
    function sendHud(now: number) {
      hudPending = false; hudSent = now
      hooks.onHud({ score: score(state), lives: 0, level: pairsLeft(state) })
      hooks.onEvent?.('relics-tools', shufflesLeft(state) * 1000 + hintsLeft(state) * 100 + undosLeft(state) * 10 + (running && canUndo(state) ? 1 : 0))
    }
    // the cabinet keeps only one HUD update per 80 ms, so a quick second change waits for the next frame
    function hud() { hudPending = true; const now = performance.now(); if (now - hudSent > 100) sendHud(now) }
    function later(fn: () => void, ms: number) {
      const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn() }, ms)
      timers.add(t)
    }
    function chord(notes: number[], duration = .12) { notes.forEach((f, i) => later(() => sfx.tone(f, duration, 'triangle', .06), i * 70)) }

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
      status(S.focus, state.faces[id], why === 'covered' ? 1 : why === 'sides' ? 2 : 0)
    }
    const view = (): BoardView => ({
      faces: state.faces, present: state.present, hint: hintIds, hintSocket: hintTwin >= 0 ? slots.indexOf(hintTwin) : -1,
      focus: keyboard && running ? cursorStone() : -1, showFaces: running || ended, skin,
    })

    /* ---------- stones off the board ---------- */
    const home = (id: number) => { const b = socketBox(L, Math.max(0, slots.indexOf(id))); return { x: b.x, y: b.y, k: L.tray.k } }
    function launch(id: number, twin: number, points = 0, chain = 0) {
      const b = tileBox(L, SLOTS[id])
      const p: Piece = { id, face: state.faces[id], x: b.x, y: b.y, k: 1, fx: b.x, fy: b.y, fk: 1, t: 0, twin, points, chain }
      pieces.set(id, p)
      return p
    }
    /** A pair meets in the tray: sparks, the points, and its space closes. */
    function burst(p: Piece, twin: Piece) {
      pieces.delete(p.id); pieces.delete(twin.id); slots = slots.filter(id => id !== twin.id)
      const cx = twin.x + L.tw * twin.k / 2, cy = twin.y + L.th * twin.k / 2
      if (!reduced()) for (let i = 0; i < 22; i++) {
        const a = Math.random() * Math.PI * 2, v = 90 + Math.random() * 240
        sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: .45 + Math.random() * .35, color: i % 3 ? '#fff6dc' : i % 2 ? '#ffd13a' : '#8dff6a', size: 3 + Math.round(Math.random() * 3) })
      }
      // one set of points at a time: a quicker pair replaces the last one's
      pops = [{ x: cx, y: cy - 8, t: 0, text: `+${p.points}`, color: p.chain >= 2 ? '#8dff6a' : '#f6ce76', size: 22 }]
      if (p.chain >= 2) chainPulse = 1
      sfx.tone(659 + Math.min(8, p.chain) * 45, .09, 'triangle', .06); later(() => sfx.tone(988 + Math.min(8, p.chain) * 60, .11, 'triangle', .05), 60)
    }
    /** Every flight lands and every pair bursts at once (a new layout, or an undo). */
    function settle(rebuild: boolean) {
      if (rebuild) { pieces.clear(); slots = [...state.tray] }
      else for (const p of [...pieces.values()]) if (p.twin >= 0) {
        pieces.delete(p.id); pieces.delete(p.twin); slots = slots.filter(id => id !== p.twin)
      }
      for (const id of slots) {
        const h = home(id), p = pieces.get(id)
        if (p) Object.assign(p, { x: h.x, y: h.y, k: h.k, t: 1 })
        else pieces.set(id, { id, face: state.faces[id], ...h, fx: h.x, fy: h.y, fk: h.k, t: 1, twin: -1, points: 0, chain: 0 })
      }
      sparks = []; pops = []
    }
    function fly(sec: number) {
      const dur = reduced() ? 0 : FLIGHT
      for (const p of [...pieces.values()]) {
        if (!pieces.has(p.id)) continue
        const twin = p.twin >= 0 ? pieces.get(p.twin) : undefined
        const goal = twin ? { x: twin.x, y: twin.y, k: twin.k } : home(p.id)
        if (p.t < 1) {
          p.t = dur ? Math.min(1, p.t + sec / dur) : 1
          const e = 1 - (1 - p.t) ** 3, mx = (p.fx + goal.x) / 2, my = Math.min(p.fy, goal.y) - 70
          p.x = (1 - e) ** 2 * p.fx + 2 * (1 - e) * e * mx + e * e * goal.x
          p.y = (1 - e) ** 2 * p.fy + 2 * (1 - e) * e * my + e * e * goal.y
          p.k = p.fk + (goal.k - p.fk) * e
        } else {
          const a = Math.min(1, sec * 16)
          p.x += (goal.x - p.x) * a; p.y += (goal.y - p.y) * a; p.k += (goal.k - p.k) * a
        }
        if (p.twin >= 0 && p.t >= 1 && (!twin || twin.t >= 1)) { if (twin) burst(p, twin); else pieces.delete(p.id) }
      }
    }
    const settled = () => ![...pieces.values()].some(p => p.t < 1 || p.twin >= 0)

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
        return
      }
      const f = state.faces[r.id]
      hintIds = hintIds?.filter(h => h !== r.id && state.present[h]) ?? null
      if (!hintIds?.length) hintIds = null
      if (hintTwin >= 0 && !state.tray.includes(hintTwin)) hintTwin = -1
      if (r.type === 'pair') {
        // the twin keeps its space until this stone reaches it
        launch(r.id, r.twin, 100 + r.bonus, r.chain)
        newest = state.pairs - 1; newestT = 0
        if (r.won) finish()
        else status(r.chain >= 2 ? S.chain : S.pair, f, pairsLeft(state), r.chain)
      } else {
        if (slots.length >= TRAY) settle(false)   // taps faster than the bursts: finish them first
        slots.push(r.id); launch(r.id, -1)
        sfx.tone(523, .045, 'triangle', .045)
        if (r.type === 'full') lose()
        else status(r.spaces === 1 ? S.lastSpace : S.park, f, r.spaces)
      }
      stuck = isStuck(state)
      if (stuck) { status(canEscape() ? S.stuck : S.stuckOut); chord([330, 262], .14) }
      keepCursorOnAStone(); stonesDirty = true; hud()
    }
    const canEscape = () => canUndo(state) || shufflesLeft(state) > 0
    function report(b: Breakdown) {
      hooks.onEvent?.('relics-live', 0)
      hooks.onEvent?.('relics-pairs', b.pairs); hooks.onEvent?.('relics-chain', b.chain)
      hooks.onEvent?.('relics-clear', b.clear); hooks.onEvent?.('relics-speed', b.speed); hooks.onEvent?.('relics-help', b.help)
      hooks.onEvent?.('relics-lost', lost(state) ? 1 : 0); hooks.onEvent?.('relics-secret', secret ? 1 : 0)
    }
    function endRun(ms: number, wait: number) {
      const b = breakdown(state)
      report(b)
      pendingOver = { score: b.total, ms: Math.round(ms) }
      // a moment to see the end before the results cover it; the run counts once, here
      finishTimer = setTimeout(() => { finishTimer = null; const o = pendingOver; pendingOver = null; if (o && !destroyed) hooks.onOver(o) }, wait)
    }
    function finish() {
      running = false; ended = true; stuck = false; hintIds = null; hintTwin = -1
      secret = state.lastFace === INFINITY   // the hidden relic: finish with the two Infinity stones
      if (secret && !portrait.src) import('./art/relics-secret.webp').then(a => { if (!destroyed) portrait.src = a.default }, () => {})
      later(() => chord(secret ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047], .22), 300)
      status(secret ? S.secret : S.won)
      endRun(state.finishedMs!, secret ? 4300 : 1800)
    }
    function lose() {
      running = false; ended = true; stuck = false; hintIds = null; hintTwin = -1; secret = false
      later(() => chord([392, 311, 262, 196], .2), 260)
      status(S.full, 0, state.pairs)
      endRun(state.lostMs!, 1900)
    }
    function showHint() {
      if (!running || paused) return
      const r = hint(state)
      if (r.type === 'hint') {
        hintIds = r.ids; hintTwin = r.tray >= 0 ? state.tray[r.tray] : -1
        sfx.tone(880, .06, 'triangle', .04)
        status(r.tray >= 0 ? S.hintTwin : r.ids.length === 2 ? S.hintPair : S.hintPark, state.faces[r.ids[0]], hintsLeft(state))
      } else status(r.type === 'none-left' ? S.noHints : canEscape() ? S.stuck : S.stuckOut)
      hud()
    }
    function takeBack() {
      if (!running || paused) return
      if (!state.moves.length) { status(S.noUndo); return }
      if (undosLeft(state) <= 0) { status(S.noUndosLeft); return }
      const m = undo(state)
      if (!m) return
      settle(true)
      hintIds = null; hintTwin = -1; stuck = isStuck(state); newest = -1
      sfx.tone(392, .08, 'triangle', .05); status(m.twin >= 0 ? S.undonePair : S.undone, state.faces[m.id], undosLeft(state))
      keepCursorOnAStone(); stonesDirty = true; hud()
    }
    function reshuffle() {
      if (!running || paused) return
      if (shufflesLeft(state) <= 0) { status(S.noShuffles); return }
      if (!shuffle(state)) return
      hintIds = null; hintTwin = -1; stuck = isStuck(state); shimmer = reduced() ? 1 : 0
      chord([440, 554, 659, 880], .08); status(S.shuffled, 0, shufflesLeft(state))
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
      if (e.repeat) return
      if (k === 's') { e.preventDefault(); reshuffle() }
      else if (k === 'h') { e.preventDefault(); showHint() }
      else if (k === 'u') { e.preventDefault(); takeBack() }
    }
    const pointer = (e: PointerEvent) => {
      if (!running || paused || (e.pointerType === 'mouse' && e.button !== 0)) return
      const r = canvas.getBoundingClientRect()
      const id = hitTest(L, state.present, (e.clientX - r.left) / r.width * L.W, (e.clientY - r.top) / r.height * L.H)
      if (id < 0) return
      e.preventDefault(); keyboard = false; cursor = { x: SLOTS[id].x, y: SLOTS[id].y }; pick(id)
    }
    const visibility = () => { if (document.hidden && running) setPause(true); last = performance.now() }

    /* ---------- drawing ---------- */
    function draw() {
      ctx.drawImage(backdrop, 0, 0)
      if (ended && won(state) && settled()) {
        paintPath(ctx, L, PAIRS, { time: clock(state.finishedMs ?? 0), open: true })
        paintVictory(ctx, L, breakdown(state).total, { reaper, secret: portrait }, { secret, time, reduced: reduced() })
        return
      }
      if (stonesDirty) { const g = stones.getContext('2d')!; g.clearRect(0, 0, L.W, L.H); paintTrayPanel(g, L); paintStones(g, L, view()); stonesDirty = false }
      ctx.drawImage(stones, 0, 0)
      if (shimmer < 1) {
        ctx.fillStyle = `rgba(255,246,220,${.55 * (1 - shimmer)})`
        for (const s of SLOTS) if (state.present[s.id]) { const b = tileBox(L, s); ctx.fillRect(b.x, b.y, b.w, b.h) }
      }
      if (flash) paintBlocked(ctx, L, flash.ids.filter(id => state.present[id]), flash.t)
      paintMarks(ctx, L, view(), time, reduced())
      const lostFrame = ended && lost(state) && settled()
      if (lostFrame) paintLost(ctx, L, state.pairs, breakdown(state).total)
      paintTrayWarning(ctx, L, state.tray.length, stuck || lost(state), time, reduced())
      const order = [...pieces.values()].sort((p, q) => Number(p.t < 1) - Number(q.t < 1))
      for (const p of order) relicStone(ctx, p.x, p.y, L.tw * p.k, L.th * p.k, p.id, p.face, 'open', skin)
      paintSparks(ctx, sparks)
      paintPops(ctx, pops, reduced())
      const chainLeft = running && state.chain >= 2 ? 1 - (state.activeMs - state.lastPairMs) / CHAIN_MS : 0
      paintChain(ctx, L, state.chain, chainLeft, reduced() ? 0 : chainPulse)
      paintPath(ctx, L, state.pairs, { time: clock(state.lostMs ?? state.activeMs), open: false, newest: newestT < 1.2 ? newest : -1, reduced: reduced() })
      if (!lostFrame && running && stuck) paintStuck(ctx, L, canEscape())
      if (paused) paintPaused(ctx, L)
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      const dt = Math.min(250, Math.max(0, now - last)); last = now
      if (running && !paused && !document.hidden) advance(state, dt)
      const sec = paused ? 0 : dt / 1000
      time += dt / 1000; newestT += sec
      fly(sec)
      for (const p of sparks) { p.t += sec; p.x += p.vx * sec; p.y += p.vy * sec; p.vy += 520 * sec }
      sparks = sparks.filter(p => p.t < p.life)
      pops.forEach(p => { p.t += sec / .9 }); pops = pops.filter(p => p.t < 1)
      if (flash) { flash.t += sec / .7; if (flash.t >= 1) flash = null }
      if (shimmer < 1) shimmer = Math.min(1, shimmer + sec / .5)
      chainPulse = Math.max(0, chainPulse - sec / .35)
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
        pendingOver = null
        state = createRelics(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000))
        running = true; ended = false; paused = false; secret = false; stuck = false
        pieces = new Map(); slots = []; sparks = []; pops = []; hintIds = null; hintTwin = -1; flash = null
        shimmer = 1; newest = -1; newestT = 99
        cursor = { x: 2, y: 2 }; keyboard = false; stonesDirty = true; last = performance.now()
        sfx.start(); status(S.start); sendHud(performance.now()); hooks.onEvent?.('relics-live', 1)
      },
      destroy() {
        destroyed = true; running = false; cancelAnimationFrame(raf)
        lake.onload = null; reaper.onload = null; portrait.onload = null
        for (const t of timers) clearTimeout(t); timers.clear()
        // leaving during the closing moment still records the finished run
        if (finishTimer) { clearTimeout(finishTimer); finishTimer = null }
        if (pendingOver) { const o = pendingOver; pendingOver = null; hooks.onOver(o) }
        removeEventListener('keydown', key)
        canvas.removeEventListener('pointerdown', pointer)
        document.removeEventListener('visibilitychange', visibility)
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused(value: boolean) { setPause(value) },
      setSkin(id: string) { skin = RIMS[id] ? id : 'classic'; stonesDirty = true; draw() },
      setSize(next) {
        const nextL = layoutOf(next.width, next.height)
        if (nextL === L) return
        L = nextL; fit(); settle(false); draw()
      },
      command(name: string) { if (name === 'hint') showHint(); else if (name === 'undo') takeBack(); else if (name === 'shuffle') reshuffle() },
    }
  },
}
