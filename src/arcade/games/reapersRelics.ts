/* Reaper Relics: The Eclipse Gate. A COZMC relic-matching game: free stones fly into the relic tray, and two of a
   kind clear there. Clearing the board opens the next level, each one harder than the last, and the run goes on
   until the tray fills or no move is left.
   The cabinet: input, timing, motion, sound, the screen's resolution and the ArcadeGame contract. The rules live in
   reapersRelicsEngine.ts and the drawing in reapersRelicsArt.ts. Images load only in the browser, inside create(). */
import type { ArcadeGame, StartOptions } from '../types'
import { TIER_SKINS } from '../types'
import { notForTheGame } from '../keys'
import { sfx } from '../sfx'
import {
  CHAIN_MS, COLS, LADDER, LAYERS, MAX_SCORE, POINTS, ROWS, SHAPES, SLOTS, advance, blockReason, breakdown, canShuffle, canUndo,
  createRelics, hint, isStuck, levelShape, levelSpec, levelTally, lost, nextLevel, pairsLeft, score, shuffle, slotAt, tap, undo,
  type RelicsState,
} from './reapersRelicsEngine'
import {
  CARD_READY, FACES, GOLD, GREEN, INFINITY, LAYOUTS, RIMS, clock, dealDuration, hitTest, layoutOf, paintBackdrop, paintBlocked,
  paintChain, paintCover, paintDealing, paintEnd, paintHover, paintLevelBanner, paintLevelCard, paintMarks, paintPath, paintPaused,
  paintPops, paintReveal, paintShimmer, paintSparks, paintStones, paintStuck, paintTrayPanel, paintTrayWarning, relicStone, socketBox,
  stoneSize, tileBox, type BoardView, type Layout, type LevelBanner, type LevelCard, type Pop, type Spark,
} from './reapersRelicsArt'

/** The rules in one line, for the page before a run and the first level's status. */
export const RELICS_RULES = 'Tap free relics into the tray. Two of a kind clear. Clear the board to reach the next level.'

/** What is new on a level, for its banner and the card before it. */
export function levelNote(level: number): string {
  if (level <= 1) return 'Tap free relics into the tray. Two of a kind clear.'
  const now = levelSpec(level), was = levelSpec(level - 1)
  if (now.tray < was.tray) return now.tray === 3 ? 'The eclipse seals a tray space: three are left.' : 'The eclipse seals another space: two are left.'
  if (now.veil > 0 && was.veil === 0) return 'Veiled relics hide their faces until they come free.'
  if (level > LADDER.length + 1) return 'The eclipse holds: every level from here is this hard.'
  if (now.faces > was.faces) return 'New relics join the deal, and twins lie further apart.'
  return 'Twins lie further apart, and more relics hide their faces.'
}

/* What the page says under the board (an aria-live status line). The game sends a number through
   onEvent('relics-status', code * 1e6 + a * 1e4 + b * 100 + c) and the cabinet turns it into words here. */
const S = {
  start: 1, covered: 2, sides: 3, park: 4, lastSpace: 5, pair: 6, chain: 7, full: 8, stuck: 9, stuckOut: 10,
  hintTwin: 11, hintPair: 12, hintPark: 13, noHints: 14, undone: 15, undonePair: 16, noUndo: 17, noUndosLeft: 18,
  shuffled: 19, noShuffles: 20, paused: 21, resumed: 22, level: 23, cleared: 24, secret: 25, focus: 26, noMoves: 27,
} as const
export const RELICS_STATUS = S
const two = (n: number) => Math.max(0, Math.min(99, Math.floor(n)))
export const relicsCode = (code: number, a = 0, b = 0, c = 0) => code * 1_000_000 + two(a) * 10_000 + two(b) * 100 + two(c)
/** The face code for a veiled relic, which keeps its face hidden in words too. */
export const VEILED = 99
const face = (i: number) => (i === VEILED ? 'veiled relic' : FACES[i]?.name ?? 'Relic')
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const count = (n: number, one: string) => `${n} ${n === 1 ? one : one + 's'}`
export function relicsMessage(value: number): string {
  const code = Math.floor(value / 1_000_000), a = Math.floor(value / 10_000) % 100, b = Math.floor(value / 100) % 100, c = value % 100
  switch (code) {
    case S.start: return RELICS_RULES
    case S.covered: return `That ${face(a)} is covered. Clear the stone on top of it first.`
    case S.sides: return `That ${face(a)} is boxed in. Free its left or right side first.`
    case S.park: return `${face(a)} to the tray. ${count(b, 'space')} left.`
    case S.lastSpace: return `${face(a)} to the tray. Last space: only a twin of a tray relic is safe.`
    case S.pair: return `${face(a)} pair cleared. ${count(b, 'pair')} left.`
    case S.chain: return `${face(a)} pair cleared, chain ×${c}. ${count(b, 'pair')} left.`
    case S.full: return `The tray is full. The run ends on level ${a}, with ${count(b, 'level')} cleared.`
    case S.noMoves: return `No moves left: no free twin for the last space, and no undo or shuffle. The run ends on level ${a}, with ${count(b, 'level')} cleared.`
    case S.stuck: return 'No free twin for the tray. Undo or shuffle, or the next relic fills it.'
    case S.stuckOut: return 'No free twin for the tray and no undo or shuffle left. The next relic fills it.'
    case S.hintTwin: return `Hint: the marked ${face(a)} clears with its twin in the tray. ${count(b, 'hint')} left.`
    case S.hintPair: return `Hint: the two marked ${face(a)} relics are a free pair. ${count(b, 'hint')} left.`
    case S.hintPark: return `Hint: send the marked ${face(a)} to the tray to open the way. ${count(b, 'hint')} left.`
    case S.noHints: return 'No hints left. Each new level brings one back.'
    case S.undone: return `Undone: the ${face(a)} is back on the board. ${count(b, 'undo')} left.`
    case S.undonePair: return `Undone: the ${face(a)} pair is back. ${count(b, 'undo')} left.`
    case S.noUndo: return 'Nothing to undo since the level began or the last shuffle.'
    case S.noUndosLeft: return 'No undos left. Each new level brings one back.'
    case S.shuffled: return `Shuffled: the relics on the board traded faces. ${count(b, 'shuffle')} left.`
    case S.noShuffles: return 'No shuffles left this run.'
    case S.paused: return 'Paused. The board stays covered until you resume.'
    case S.resumed: return 'Back to the relics.'
    case S.level: return `Level ${a}: ${SHAPES[b]?.name ?? 'a new board'}. ${levelNote(a)}`
    case S.cleared: return `Level ${a} cleared! Tap or press Enter for level ${a + 1}.`
    case S.secret: return `Level ${a} cleared, and the hidden relic with it. Tap or press Enter for level ${a + 1}.`
    case S.focus: return `${cap(face(a))}, ${['free', 'covered', 'boxed in'][b] ?? 'free'}.`
    default: return ''
  }
}
/** The page's tool counts, packed in one number: shuffles, hints and undos left, and whether undo can act now. */
export const relicsTools = (v: number) => ({ shuffles: Math.floor(v / 1000) % 10, hints: Math.floor(v / 100) % 10, undos: Math.floor(v / 10) % 10, canUndo: v % 10 === 1 })

const STEP: Record<string, [number, number]> = { arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] }
/** How long a stone takes to fly to the tray, in seconds. */
const FLIGHT = .26
/** A level's last pair bursts before its card shows, in seconds. */
const CARD_DELAY = .75
const size = (L: Layout) => ({ width: L.W, height: L.H })

/** ready: before the first run · deal: a level's stones come in · play · done: a level is clear and its card shows ·
    over: the run has ended */
type Phase = 'ready' | 'deal' | 'play' | 'done' | 'over'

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
  tagline: 'Match relics in the tray, clear the board, and climb level after level to the Eclipse Gate.',
  coverArt: '/assets/reapers-relics/cover.webp',
  controls: [
    'Tap a free relic: nothing on top, a free left or right side',
    'It flies to the tray · two of a kind clear · clear the board for the next level',
    'Every level is harder · the run ends when the tray fills',
    'Arrows + Enter · S shuffle · H hint · U undo · P pause',
  ],
  width: LAYOUTS.wide.W, height: LAYOUTS.wide.H, maxScore: MAX_SCORE, maxPerSecond: 1100,
  maxLives: 0, levelLabel: 'Level', skins: TIER_SKINS,
  // phones and tablets held upright get the tall board with bigger stones; everything else the wide one
  sizeFor: v => size(v.height > v.width * 1.15 && v.width < 900 ? LAYOUTS.tall : LAYOUTS.wide),
  drawCover(ctx) { paintCover(ctx) },
  create(canvas, hooks, opts) {
    const ctx = canvas.getContext('2d')!
    let L: Layout = opts?.size ? layoutOf(opts.size.width, opts.size.height) : LAYOUTS.wide
    let skin = opts?.skin && RIMS[opts.skin] ? opts.skin : 'classic'
    let state: RelicsState = createRelics(0)
    let phase: Phase = 'ready', phaseT = 0, dealLen = 0, bannerT = 99
    let paused = false, destroyed = false, stuck = false, secret = false
    let raf = 0, last = performance.now(), time = 0, hudSent = -1e9, hudPending = false
    let hintIds: number[] | null = null, hintTwin = -1
    let cursor = { x: 2, y: 2 }, keyboard = false, hover = -1
    let pieces = new Map<number, Piece>()
    /** the tray's spaces as drawn: a twin keeps its space until its partner reaches it and they burst */
    let slots: number[] = []
    let sparks: Spark[] = [], pops: Pop[] = [], reveals: { id: number; t: number }[] = []
    let flash: { ids: number[]; t: number } | null = null
    let shimmer = 1, newest = -1, newestT = 99, chainPulse = 0
    let banner: LevelBanner = { level: 1, shape: SHAPES[levelSpec(1).shape].name, note: levelNote(1) }
    let card: LevelCard | null = null, cardT = 0
    let finishTimer: ReturnType<typeof setTimeout> | null = null
    let pendingOver: { score: number; ms: number } | null = null
    const timers = new Set<ReturnType<typeof setTimeout>>()
    const motion = matchMedia('(prefers-reduced-motion: reduce)'), reduced = () => motion.matches

    /* ---------- the screen's resolution: the canvas holds as many pixels as the screen shows ---------- */
    const scene = document.createElement('canvas')   // the lake, the tray and the board's stones, redrawn when they change
    let sceneDirty = true, scale = 1, dpr = devicePixelRatio || 1
    /** Screen pixels per layout unit: the canvas's width on the page times the pixel ratio, within reason. */
    const measure = () => Math.max(.25, Math.min(3, 2880 / L.W, (canvas.getBoundingClientRect().width || L.W) * (devicePixelRatio || 1) / L.W))
    function fit() {
      const s = measure(), W = Math.round(L.W * s), H = Math.round(L.H * s)
      if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H }
      if (scene.width !== W || scene.height !== H) { scene.width = W; scene.height = H }
      scale = W / L.W; sceneDirty = true
    }
    fit()
    const resize = typeof ResizeObserver === 'function'
      ? new ResizeObserver(() => { if (!destroyed && Math.round(L.W * measure()) !== canvas.width) { fit(); draw() } }) : null
    resize?.observe(canvas)

    // pictures: the lake, the little reaper for the level card, the hidden relic. Play never waits for them.
    const lake = new Image(), reaper = new Image(), portrait = new Image()
    lake.onload = () => { if (!destroyed) { sceneDirty = true; draw() } }
    reaper.onload = () => { if (!destroyed) draw() }
    portrait.onload = () => { if (!destroyed) draw() }
    import('./art/relics-lake.webp').then(a => { if (!destroyed) lake.src = a.default }, () => {})
    import('./art/infinity-reaper.webp').then(a => { if (!destroyed) reaper.src = a.default }, () => {})
    const loadPortrait = () => { if (!portrait.src) import('./art/relics-secret.webp').then(a => { if (!destroyed) portrait.src = a.default }, () => {}) }

    const status = (code: number, a = 0, b = 0, c = 0) => hooks.onEvent?.('relics-status', relicsCode(code, a, b, c))
    /** A stone's face for the status line, unless it is veiled. */
    const shown = (id: number) => (state.veiled[id] ? VEILED : state.faces[id])
    function sendHud(now: number) {
      hudPending = false; hudSent = now
      hooks.onHud({ score: score(state), lives: 0, level: state.level })
      hooks.onEvent?.('relics-tools', state.shuffles * 1000 + state.hints * 100 + state.undos * 10 + (phase === 'play' && canUndo(state) ? 1 : 0))
    }
    // the page keeps only one HUD update per 80 ms, so a quick second change waits for the next frame
    function hud() { hudPending = true; const now = performance.now(); if (now - hudSent > 100) sendHud(now) }
    function later(fn: () => void, ms: number) {
      const t = setTimeout(() => { timers.delete(t); if (!destroyed) fn() }, ms)
      timers.add(t)
    }
    function chord(notes: number[], duration = .12) { notes.forEach((f, i) => later(() => sfx.tone(f, duration, 'triangle', .06), i * 70)) }
    /** The page's buttons follow the phase: 1 in play, 2 between levels, 0 with no run. */
    function setPhase(next: Phase) {
      phase = next; phaseT = 0; hover = -1; canvas.style.cursor = ''
      hooks.onEvent?.('relics-phase', next === 'play' ? 1 : next === 'deal' || next === 'done' ? 2 : 0)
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
      status(S.focus, shown(id), why === 'covered' ? 1 : why === 'sides' ? 2 : 0)
    }
    const view = (): BoardView => ({
      faces: state.faces, present: state.present, veiled: state.veiled, hint: hintIds, hintSocket: hintTwin >= 0 ? slots.indexOf(hintTwin) : -1,
      focus: keyboard && phase === 'play' ? cursorStone() : -1, showFaces: phase !== 'ready' && phase !== 'deal', skin,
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
      const B = stoneSize(L), cx = twin.x + B.w * twin.k / 2, cy = twin.y + B.h * twin.k / 2
      if (!reduced()) for (let i = 0; i < 26; i++) {
        const a = Math.random() * Math.PI * 2, v = 90 + Math.random() * 250
        sparks.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: .45 + Math.random() * .4, color: i % 3 ? '#fff6dc' : i % 2 ? '#ffd13a' : '#8dff6a', size: 2.5 + Math.round(Math.random() * 3) })
      }
      // one set of points at a time: a quicker pair replaces the last one's
      pops = [{ x: cx, y: cy - 8, t: 0, text: `+${p.points}`, color: p.chain >= 2 ? GREEN : GOLD, size: 22 }]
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

    /* ---------- a level: dealt, played, cleared ---------- */
    function beginLevel() {
      setPhase('deal')
      dealLen = reduced() ? .9 : Math.max(1.5, dealDuration(state.present) + .25)
      banner = { level: state.level, shape: levelShape(state.level).name, note: levelNote(state.level) }
      pieces = new Map(); slots = []; sparks = []; pops = []; reveals = []; flash = null; card = null
      hintIds = null; hintTwin = -1; stuck = false; newest = -1; newestT = 99; chainPulse = 0
      cursor = { x: 2, y: 2 }; keyboard = false; sceneDirty = true
      chord([392, 523, 659, 784], .1)
      status(S.level, state.level, levelSpec(state.level).shape)
      hud()
    }
    /** The stones are down: they turn face up and the clock starts. A tap during the deal gets here at once. */
    function beginPlay() {
      if (phase !== 'deal') return
      setPhase('play'); bannerT = 0; sceneDirty = true; shimmer = reduced() ? 1 : 0
      hud()
    }
    function levelClear() {
      setPhase('done'); cardT = -(reduced() ? .2 : CARD_DELAY)
      hintIds = null; hintTwin = -1; stuck = false
      // the hidden relic: a level that ends on the two Infinity stones
      const found = state.lastFace === INFINITY
      if (found) { secret = true; loadPortrait(); hooks.onEvent?.('relics-secret', 1) }
      const t = levelTally(state), next = state.level + 1
      card = {
        level: state.level, secret: found, total: t.total, run: score(state),
        rows: [
          { label: `Pairs · ${state.pairs} × ${POINTS.pair}`, value: t.pairs },
          { label: 'Chains', value: t.chain },
          { label: 'Level bonus', value: t.bonus },
          { label: `Speed bonus · ${clock(state.clearMs)}`, value: t.speed },
          { label: 'Shuffles, hints, undos', value: -t.help },
        ],
        next: { level: next, shape: levelShape(next).name, note: levelNote(next) },
      }
      later(() => chord(found ? [523, 659, 784, 1047, 1319] : [523, 659, 784, 1047], .2), 320)
      status(found ? S.secret : S.cleared, state.level)
      hud()
    }
    /** On from a level's card to the next level. */
    function proceed() {
      if (phase !== 'done' || cardT < CARD_READY || !nextLevel(state)) return
      sfx.tone(784, .07, 'triangle', .05)
      beginLevel()
    }
    /** The tray filled, or no move is left: the run's score counts once, after a moment to see the end. */
    function endRun(ending: 'full' | 'stuck') {
      setPhase('over'); stuck = false; hintIds = null; hintTwin = -1
      later(() => chord([392, 311, 262, 196], .2), 260)
      status(ending === 'full' ? S.full : S.noMoves, state.level, state.levelsCleared)
      const b = breakdown(state), send = (type: string, v: number) => hooks.onEvent?.(`relics-${type}`, v)
      send('pairs', b.pairs); send('chain', b.chain); send('levels', b.levels); send('speed', b.speed); send('help', b.help)
      send('ending', ending === 'stuck' ? 2 : 1); send('reached', state.level); send('cleared', state.levelsCleared); send('secret', secret ? 1 : 0)
      pendingOver = { score: b.total, ms: Math.round(state.lostMs ?? state.activeMs) }
      finishTimer = setTimeout(() => { finishTimer = null; const o = pendingOver; pendingOver = null; if (o && !destroyed) hooks.onOver(o) }, secret ? 2600 : 2100)
      hud()
    }

    /* ---------- moves ---------- */
    const canEscape = () => canUndo(state) || canShuffle(state)
    function pick(id: number) {
      if (phase !== 'play' || paused) return
      const r = tap(state, id)
      if (r.type === 'busy' || r.type === 'gone') return
      if (r.type === 'blocked') {
        const s = SLOTS[r.id]
        const holders = r.reason === 'covered' ? [slotAt(s.x, s.y, s.z + 1)] : [slotAt(s.x - 1, s.y, s.z), slotAt(s.x + 1, s.y, s.z)]
        flash = { ids: [r.id, ...holders.filter(h => h >= 0)], t: 0 }
        sfx.tone(150, .07, 'square', .035); status(r.reason === 'covered' ? S.covered : S.sides, shown(r.id))
        return
      }
      const f = state.faces[r.id]
      hintIds = hintIds?.filter(h => h !== r.id && state.present[h]) ?? null
      if (!hintIds?.length) hintIds = null
      if (hintTwin >= 0 && !state.tray.includes(hintTwin)) hintTwin = -1
      if (r.revealed.length) { reveals.push(...r.revealed.map(id => ({ id, t: reduced() ? .5 : 0 }))); later(() => sfx.tone(1175, .06, 'sine', .03), 90) }
      if (r.type === 'pair') {
        // the twin keeps its space until this stone reaches it
        launch(r.id, r.twin, POINTS.pair + r.bonus, r.chain)
        newest = state.pairs - 1; newestT = 0
        if (r.cleared) levelClear()
        else status(r.chain >= 2 ? S.chain : S.pair, f, pairsLeft(state), r.chain)
      } else {
        if (slots.length >= state.traySize) settle(false)   // taps faster than the bursts: finish them first
        slots.push(r.id); launch(r.id, -1)
        sfx.tone(523, .045, 'triangle', .045)
        if (r.type === 'end') endRun(r.ending)
        else status(r.spaces === 1 ? S.lastSpace : S.park, f, r.spaces)
      }
      stuck = phase === 'play' && isStuck(state)
      if (stuck) { status(canEscape() ? S.stuck : S.stuckOut); chord([330, 262], .14) }
      keepCursorOnAStone(); sceneDirty = true; hud()
    }
    function showHint() {
      if (phase !== 'play' || paused) return
      const r = hint(state)
      if (r.type === 'hint') {
        hintIds = r.ids; hintTwin = r.tray >= 0 ? state.tray[r.tray] : -1
        sfx.tone(880, .06, 'triangle', .04)
        status(r.tray >= 0 ? S.hintTwin : r.ids.length === 2 ? S.hintPair : S.hintPark, state.faces[r.ids[0]], state.hints)
      } else status(r.type === 'none-left' ? S.noHints : canEscape() ? S.stuck : S.stuckOut)
      hud()
    }
    function takeBack() {
      if (phase !== 'play' || paused) return
      if (!state.moves.length) { status(S.noUndo); return }
      if (state.undos <= 0) { status(S.noUndosLeft); return }
      const m = undo(state)
      if (!m) return
      settle(true)
      hintIds = null; hintTwin = -1; stuck = isStuck(state); newest = -1
      sfx.tone(392, .08, 'triangle', .05); status(m.twin >= 0 ? S.undonePair : S.undone, state.faces[m.id], state.undos)
      keepCursorOnAStone(); sceneDirty = true; hud()
    }
    function reshuffle() {
      if (phase !== 'play' || paused) return
      if (state.shuffles <= 0) { status(S.noShuffles); return }
      if (!shuffle(state)) return
      hintIds = null; hintTwin = -1; stuck = isStuck(state); shimmer = reduced() ? 1 : 0
      chord([440, 554, 659, 880], .08); status(S.shuffled, 0, state.shuffles)
      sceneDirty = true; hud()
    }
    function setPause(value: boolean) {
      if (phase !== 'play' || paused === value) return
      paused = value; last = performance.now()
      hooks.onEvent?.('pause', Number(paused)); status(paused ? S.paused : S.resumed); draw()
    }

    /* ---------- input ---------- */
    const onButton = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('button, a, [role="tab"]')
    const key = (e: KeyboardEvent) => {
      if (phase === 'ready' || phase === 'over' || notForTheGame(e)) return
      const k = e.key.toLowerCase()
      if (phase === 'deal' || phase === 'done') {
        // Enter or Space skips the deal, or moves on from a level's card; the arrows wait, so the page doesn't scroll mid-run
        if (STEP[k]) { e.preventDefault(); return }
        if ((k === 'enter' || k === ' ') && !onButton(e)) { e.preventDefault(); if (!e.repeat) { if (phase === 'deal') beginPlay(); else proceed() } }
        return
      }
      if (k === 'p') { e.preventDefault(); if (!e.repeat) setPause(!paused); return }
      if (paused) return
      const step = STEP[k]
      if (step) { e.preventDefault(); if (keyboard) moveCursor(step); keyboard = true; keepCursorOnAStone(); announceCursor(); return }
      if (k === 'enter' || k === ' ') {
        if (onButton(e)) return
        e.preventDefault(); if (e.repeat) return
        keyboard = true; keepCursorOnAStone(); const id = cursorStone(); if (id >= 0) pick(id); return
      }
      if (e.repeat) return
      if (k === 's') { e.preventDefault(); reshuffle() }
      else if (k === 'h') { e.preventDefault(); showHint() }
      else if (k === 'u') { e.preventDefault(); takeBack() }
    }
    const pointAt = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect()
      return { x: (e.clientX - r.left) / r.width * L.W, y: (e.clientY - r.top) / r.height * L.H }
    }
    const pointer = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (phase === 'deal') { e.preventDefault(); beginPlay(); return }
      if (phase === 'done') { e.preventDefault(); proceed(); return }
      if (phase !== 'play' || paused) return
      const p = pointAt(e), id = hitTest(L, state.present, p.x, p.y)
      if (id < 0) return
      e.preventDefault(); keyboard = false; cursor = { x: SLOTS[id].x, y: SLOTS[id].y }; pick(id)
    }
    /** A mouse over a free stone lights it and shows a hand, so a click lands where you mean. */
    const pointerMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return
      let next = -1, hand = phase === 'deal' || (phase === 'done' && cardT >= CARD_READY)
      if (phase === 'play' && !paused) {
        const p = pointAt(e), id = hitTest(L, state.present, p.x, p.y)
        if (id >= 0 && !blockReason(state.present, id)) { next = id; hand = true }
      }
      hover = next; canvas.style.cursor = hand ? 'pointer' : ''
    }
    const pointerLeave = () => { hover = -1; canvas.style.cursor = '' }
    const visibility = () => { if (document.hidden && phase === 'play') setPause(true); last = performance.now() }

    /* ---------- drawing ---------- */
    function paintScene() {
      const g = scene.getContext('2d')!
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, scene.width, scene.height)
      g.setTransform(scale, 0, 0, scale, 0, 0)
      paintBackdrop(g, L, lake); paintTrayPanel(g, L, state.traySize)
      if (phase !== 'deal') paintStones(g, L, view())
      sceneDirty = false
    }
    function draw() {
      if (sceneDirty) paintScene()
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(scene, 0, 0)
      ctx.setTransform(scale, 0, 0, scale, 0, 0)
      const v = view(), r = reduced(), play = phase === 'play'
      if (phase === 'deal') paintDealing(ctx, L, v, r ? 99 : phaseT)
      if (shimmer < 1) paintShimmer(ctx, L, state.present, shimmer)
      if (reveals.length) paintReveal(ctx, L, reveals)
      if (flash) paintBlocked(ctx, L, flash.ids.filter(id => state.present[id]), flash.t)
      if (play && !paused && hover >= 0 && state.present[hover]) paintHover(ctx, L, hover)
      paintMarks(ctx, L, v, time, r)
      paintTrayWarning(ctx, L, state.tray.length, state.traySize, stuck || lost(state), time, r)
      const B = stoneSize(L), T = stoneSize(L, L.tray.k)
      const order = [...pieces.values()].sort((p, q) => Number(p.t < 1) - Number(q.t < 1))
      for (const p of order) {
        // at rest in the tray, a stone is drawn at its own size so it stays sharp
        if (Math.abs(p.k - L.tray.k) < .004) relicStone(ctx, p.x, p.y, T.w, T.h, p.face, 'open', skin)
        else relicStone(ctx, p.x, p.y, B.w, B.h, p.face, 'open', skin, p.k)
      }
      paintSparks(ctx, sparks)
      paintPops(ctx, L, pops, r)
      if (play && stuck) paintStuck(ctx, L, canEscape(), time, r)
      else if (play) paintChain(ctx, L, state.chain, state.chain >= 2 ? 1 - (state.activeMs - state.lastPairMs) / CHAIN_MS : 0, r ? 0 : chainPulse)
      const levelMs = phase === 'done' ? state.clearMs : (state.lostMs ?? state.activeMs) - state.levelStartMs
      paintPath(ctx, L, { level: state.level, shape: levelShape(state.level).name, lit: state.pairs, total: state.levelPairs, time: clock(levelMs), open: state.cleared, newest: newestT < 1.2 ? newest : -1, reduced: r })
      if (phase === 'over' && phaseT > .3) {
        paintEnd(ctx, L, { ending: state.ending ?? 'full', level: state.level, cleared: state.levelsCleared, total: score(state), secret }, { portrait }, phaseT - .3, { reduced: r, time })
      }
      if (phase === 'deal') paintLevelBanner(ctx, L, banner, r ? 1 : phaseT / .25)
      else if (bannerT < .45) paintLevelBanner(ctx, L, banner, 1 - bannerT / .45)
      if (phase === 'done' && card && cardT >= 0) paintLevelCard(ctx, L, card, cardT, { reaper, portrait }, { reduced: r, time })
      if (paused) paintPaused(ctx, L)
    }
    function frame(now: number) {
      if (destroyed) return
      raf = requestAnimationFrame(frame)
      if ((devicePixelRatio || 1) !== dpr) { dpr = devicePixelRatio || 1; fit() }
      const dt = Math.min(250, Math.max(0, now - last)); last = now
      if (phase === 'play' && !paused && !document.hidden) advance(state, dt)
      const sec = paused ? 0 : dt / 1000
      time += dt / 1000; phaseT += sec; newestT += sec
      if (phase !== 'deal') bannerT += sec
      if (phase === 'deal' && phaseT >= dealLen) beginPlay()
      if (phase === 'done') cardT += sec
      fly(sec)
      for (const p of sparks) { p.t += sec; p.x += p.vx * sec; p.y += p.vy * sec; p.vy += 520 * sec }
      sparks = sparks.filter(p => p.t < p.life)
      pops.forEach(p => { p.t += sec / .9 }); pops = pops.filter(p => p.t < 1)
      reveals.forEach(p => { p.t += sec / .6 }); reveals = reveals.filter(p => p.t < 1)
      if (flash) { flash.t += sec / .7; if (flash.t >= 1) flash = null }
      if (shimmer < 1) shimmer = Math.min(1, shimmer + sec / .5)
      chainPulse = Math.max(0, chainPulse - sec / .35)
      if (hudPending && now - hudSent > 100) sendHud(now)
      draw()
    }

    addEventListener('keydown', key)
    canvas.addEventListener('pointerdown', pointer)
    canvas.addEventListener('pointermove', pointerMove)
    canvas.addEventListener('pointerleave', pointerLeave)
    document.addEventListener('visibilitychange', visibility)
    draw(); raf = requestAnimationFrame(frame)

    return {
      start(o?: StartOptions) {
        for (const t of timers) clearTimeout(t); timers.clear()
        if (finishTimer) { clearTimeout(finishTimer); finishTimer = null }
        pendingOver = null
        state = createRelics(o?.seed ?? Math.floor(Math.random() * 0x1_0000_0000))
        paused = false; secret = false; last = performance.now()
        sfx.start(); beginLevel(); sendHud(performance.now())
      },
      destroy() {
        destroyed = true; cancelAnimationFrame(raf); resize?.disconnect()
        lake.onload = null; reaper.onload = null; portrait.onload = null
        for (const t of timers) clearTimeout(t); timers.clear()
        // leaving during the closing moment still records the finished run
        if (finishTimer) { clearTimeout(finishTimer); finishTimer = null }
        if (pendingOver) { const o = pendingOver; pendingOver = null; hooks.onOver(o) }
        removeEventListener('keydown', key)
        canvas.removeEventListener('pointerdown', pointer)
        canvas.removeEventListener('pointermove', pointerMove)
        canvas.removeEventListener('pointerleave', pointerLeave)
        document.removeEventListener('visibilitychange', visibility)
        canvas.style.cursor = ''
      },
      setMuted(muted: boolean) { sfx.setMuted(muted) },
      setPaused(value: boolean) { setPause(value) },
      setSkin(id: string) { skin = RIMS[id] ? id : 'classic'; sceneDirty = true; draw() },
      setSize(next) {
        const nextL = layoutOf(next.width, next.height)
        if (nextL === L) return
        L = nextL; hover = -1; fit(); settle(false); draw()
      },
      command(name: string) { if (name === 'hint') showHint(); else if (name === 'undo') takeBack(); else if (name === 'shuffle') reshuffle() },
    }
  },
}
