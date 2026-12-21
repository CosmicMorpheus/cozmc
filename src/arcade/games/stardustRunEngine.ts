/** Infinity Maze: the COZMC maze chase. A fixed-step, seeded simulation with no clocks, rendering,
 * storage or browser APIs. One call to tickStardust is one 1/60 s tick; the same seed and the same inputs
 * on the same ticks replay the same run. This is a game engine, not a trusted competition verifier.
 *
 * It plays like a classic maze chase: the voidlings take turns to scatter to their corners and to chase,
 * each with its own way of hunting; a gold orb turns them for a few seconds, and a caught one flies home
 * as a pair of eyes. The run climbs through levels as docs/LEVEL-PLAN.md describes: a ladder of ten
 * levels, then a peak that repeats with the boards taking turns. A run ends only when the last life is lost. */
import { BOARDS, BONUS_SPOT, COLS, EXIT, ROWS, STARTS, cell, isFloor, isPen, isTunnel, step, type Board } from './stardustRunBoards'

export { BOARDS, COLS, ROWS, cell } from './stardustRunBoards'
export type Direction = 'up' | 'left' | 'down' | 'right'
export const TICK_MS = 1000 / 60
/** Voidlings break ties between equally good turns in this order. */
export const DIRS: Direction[] = ['up', 'left', 'down', 'right']
export const VECTOR: Record<Direction, { x: number; y: number }> = {
  left: { x: -1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, right: { x: 1, y: 0 },
}
export const OPPOSITE: Record<Direction, Direction> = { left: 'right', right: 'left', up: 'down', down: 'up' }

/* ---------- the cast ---------- */

/** The four voidlings, in the order they join. Each hunts in its own way. */
export const FOES = [
  { name: 'Nova', hunt: 'chases you straight on', corner: { x: COLS - 2, y: -3 } },
  { name: 'Wisp', hunt: 'cuts in ahead of you', corner: { x: 1, y: -3 } },
  { name: 'Flux', hunt: 'flanks you with Nova', corner: { x: COLS - 1, y: ROWS + 1 } },
  { name: 'Umbra', hunt: 'circles, then keeps its distance', corner: { x: 0, y: ROWS + 1 } },
] as const

/** Bonus items, one kind a level, shown twice a level under the pen. */
export const ITEMS = [
  { name: 'Stardust Shard', points: 100 },
  { name: 'Comet', points: 300 },
  { name: 'Moon', points: 500 },
  { name: 'Planet', points: 700 },
  { name: 'Star', points: 1000 },
  { name: 'Nebula', points: 2000 },
  { name: 'Black Hole', points: 3000 },
  { name: 'COZMC Coin', points: 5000 },
] as const

/* ---------- levels: a ladder, then a peak ---------- */

export interface LevelSpec {
  /** index into BOARDS */
  board: number
  /** voidlings in play */
  foes: number
  /** speeds, in tiles per second */
  foeSpeed: number
  playerSpeed: number
  /** how long a gold orb turns the voidlings */
  frightSeconds: number
  /** scatter, chase, scatter, chase… in seconds; after the last, they chase for good */
  waves: readonly number[]
  /** Nova speeds up and stops scattering once this few stars are left (0: never) */
  rush: number
  /** seconds into a level (or a life) before each voidling leaves the pen */
  release: readonly number[]
  /** index into ITEMS */
  item: number
  /** what changed, said as the level is dealt */
  note: string
}

const WAVES_EASY = [7, 20, 7, 20, 5, 20, 5]
const WAVES_SHORT = [5, 20, 5, 20, 5, 20, 3]
const WAVES_HARD = [5, 20, 5, 20, 3, 25, 1]

/** One row per level for the first ten levels. Each step moves one or two knobs and says which.
 * Never given back: the number of voidlings, their speed, Supernova's length and Nova's rush. */
export const LADDER: readonly LevelSpec[] = [
  { board: 0, foes: 3, foeSpeed: 6.2, playerSpeed: 7.5, frightSeconds: 7, waves: WAVES_EASY, rush: 0, release: [0, 3, 8, 13], item: 0,
    note: 'Collect every star. A gold orb turns the chase for 7 s.' },
  { board: 0, foes: 3, foeSpeed: 6.8, playerSpeed: 7.6, frightSeconds: 6, waves: WAVES_EASY, rush: 0, release: [0, 2, 5, 9], item: 1,
    note: 'The voidlings are quicker. Supernova lasts 6 s.' },
  { board: 1, foes: 4, foeSpeed: 6.9, playerSpeed: 7.7, frightSeconds: 6, waves: WAVES_EASY, rush: 0, release: [0, 2, 5, 9], item: 2,
    note: 'New board. Umbra joins: four voidlings now.' },
  { board: 1, foes: 4, foeSpeed: 7.2, playerSpeed: 7.8, frightSeconds: 5, waves: WAVES_EASY, rush: 20, release: [0, 2, 5, 8], item: 2,
    note: 'Nova rushes when 20 stars are left. Supernova lasts 5 s.' },
  { board: 1, foes: 4, foeSpeed: 7.4, playerSpeed: 7.9, frightSeconds: 5, waves: WAVES_SHORT, rush: 20, release: [0, 2, 4, 7], item: 3,
    note: 'Shorter breathers: the voidlings scatter for 5 s.' },
  { board: 2, foes: 4, foeSpeed: 7.4, playerSpeed: 8.0, frightSeconds: 4, waves: WAVES_SHORT, rush: 25, release: [0, 2, 4, 7], item: 3,
    note: 'New board. Supernova lasts 4 s.' },
  { board: 2, foes: 4, foeSpeed: 7.7, playerSpeed: 8.1, frightSeconds: 4, waves: WAVES_SHORT, rush: 30, release: [0, 1, 3, 5], item: 4,
    note: 'The voidlings leave the pen sooner, and move faster.' },
  { board: 2, foes: 4, foeSpeed: 7.9, playerSpeed: 8.2, frightSeconds: 3, waves: WAVES_SHORT, rush: 30, release: [0, 1, 3, 5], item: 4,
    note: 'Supernova lasts 3 s.' },
  { board: 3, foes: 4, foeSpeed: 7.9, playerSpeed: 8.3, frightSeconds: 3, waves: WAVES_HARD, rush: 35, release: [0, 1, 3, 5], item: 5,
    note: 'New board. The last breather is only a second.' },
  { board: 3, foes: 4, foeSpeed: 8.2, playerSpeed: 8.4, frightSeconds: 2, waves: WAVES_HARD, rush: 40, release: [0, 1, 2, 4], item: 5,
    note: 'Supernova lasts 2 s. Nova rushes at 40 stars.' },
]
/** Every level after the ladder: the hardest settings, with the boards taking turns. */
export const PEAK: LevelSpec = { board: 0, foes: 4, foeSpeed: 8.4, playerSpeed: 8.5, frightSeconds: 2, waves: WAVES_HARD, rush: 40, release: [0, 0.5, 2, 4], item: 6,
  note: 'The peak: every board in turn, at full speed.' }

export function levelSpec(level: number): LevelSpec {
  if (level <= LADDER.length) return LADDER[Math.max(1, level) - 1]
  const n = level - LADDER.length - 1
  return { ...PEAK, board: n % BOARDS.length, item: level >= 13 ? 7 : PEAK.item }
}

/* ---------- scoring ---------- */

export const POINTS = { dust: 10, orb: 50, capture: [200, 400, 800, 1600], level: 1000, speed: 1800 } as const
/** The speed bonus loses a point for every 0.1 s on the level (6 ticks): it is gone after three minutes. */
export const speedBonus = (levelTicks: number) => Math.max(0, POINTS.speed - Math.floor(levelTicks / 6))
export const EXTRA_LIFE_AT = 10_000
export const MAX_LIVES = 5
/** Every fourth level cleared gives a life back, up to the three a run starts with. */
export const LIFE_BACK_EVERY = 4

/* ---------- timing ---------- */

export const DEAL_TICKS = 150, RESPAWN_TICKS = 120, DYING_TICKS = 100, CLEAR_TICKS = 110
/** The level card ignores taps for this long, so a stray tap can't skip it. */
export const CARD_LOCK_TICKS = 60
export const CAPTURE_FREEZE_TICKS = 40
export const BONUS_TICKS = 570
export const WARN_TICKS = 120

/* ---------- state ---------- */

export interface Actor {
  /** The tile being left; progress is the fraction of the way to the next tile in `dir`. */
  x: number; y: number; dir: Direction | null; progress: number
}
export interface Player extends Actor { facing: Direction; stall: number }
/** pen: waiting inside · leaving: heading out of the door · out: in the maze · eyes: caught, flying home · entering: going back in */
export type FoeMode = 'pen' | 'leaving' | 'out' | 'eyes' | 'entering'
export interface Voidling extends Actor { id: number; mode: FoeMode; scared: boolean }
export interface Tally {
  level: number; board: number
  stars: number; orbs: number; captures: number; items: number
  levelBonus: number; speedBonus: number; seconds: number; lifeBack: boolean
}
export type Phase = 'deal' | 'play' | 'dying' | 'clear' | 'card' | 'over'
export type GameEvent =
  | { type: 'dust'; x: number; y: number; points: number }
  | { type: 'power'; x: number; y: number; points: number }
  | { type: 'power-warn' } | { type: 'power-end' }
  | { type: 'capture'; x: number; y: number; points: number; chain: number }
  | { type: 'hit'; x: number; y: number }
  | { type: 'item-show'; item: number } | { type: 'item-gone' }
  | { type: 'item'; x: number; y: number; points: number; item: number }
  | { type: 'life' }
  | { type: 'wave'; mode: 'scatter' | 'chase' }
  | { type: 'clear'; tally: Tally; points: number }
  | { type: 'level'; level: number }
  | { type: 'ready' }
  | { type: 'over' }

export interface StardustState {
  seed: number; randomState: number
  level: number; board: number; phase: Phase; phaseTicks: number
  /** all ticks; ticks that count as play (the clock); this level's play; this life's play (releases, waves) */
  tick: number; playTicks: number; levelTicks: number; lifeTicks: number
  score: number; lives: number; extraLife: boolean; levelsCleared: number
  player: Player; queued: Direction | null; foes: Voidling[]
  dust: Set<number>; orbs: Set<number>; eaten: number; collected: number; caught: number
  wave: number; waveTicks: number; frightTicks: number; chain: number; freezeTicks: number
  item: { kind: number; ticks: number } | null; itemsShown: number; items: number[]
  tally: Tally; lastTally: Tally | null
  over: boolean
}

/* ---------- randomness ---------- */

/** Each level's own deal, from the run's seed and the level number: the Daily is the same climb for everyone. */
export function levelSeed(seed: number, level: number): number {
  let h = (seed ^ Math.imul(level, 0x9e3779b9)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35)
  return (h ^ (h >>> 16)) >>> 0
}
function random(s: StardustState): number {
  s.randomState = (s.randomState + 0x6d2b79f5) >>> 0
  let t = Math.imul(s.randomState ^ (s.randomState >>> 15), 1 | s.randomState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/* ---------- setting up ---------- */

const board = (s: StardustState): Board => BOARDS[s.board]
const freshTally = (level: number, b: number): Tally =>
  ({ level, board: b, stars: 0, orbs: 0, captures: 0, items: 0, levelBonus: 0, speedBonus: 0, seconds: 0, lifeBack: false })

function placeActors(s: StardustState) {
  const b = board(s), spec = levelSpec(s.level)
  s.player = { x: b.spawn.x, y: b.spawn.y, dir: null, progress: 0, facing: 'left', stall: 0 }
  s.queued = 'left'
  s.foes = STARTS.slice(0, spec.foes).map((p, id) => ({ x: p.x, y: p.y, dir: null, progress: 0, id, mode: id === 0 ? 'out' : 'pen', scared: false }))
  s.wave = 0; s.waveTicks = spec.waves[0] * 60
  s.frightTicks = 0; s.chain = 0; s.freezeTicks = 0; s.lifeTicks = 0
}

function deal(s: StardustState, level: number) {
  const spec = levelSpec(level)
  s.level = level; s.board = spec.board; s.randomState = levelSeed(s.seed, level)
  s.dust = new Set(BOARDS[spec.board].dust); s.orbs = new Set(BOARDS[spec.board].orbs)
  s.eaten = 0; s.levelTicks = 0; s.item = null; s.itemsShown = 0
  s.tally = freshTally(level, spec.board)
  placeActors(s)
  s.phase = 'deal'; s.phaseTicks = DEAL_TICKS
}

export function createStardustState(seed = 0x435a4d43): StardustState {
  const s = {
    seed: seed >>> 0, randomState: 0, level: 1, board: 0, phase: 'deal', phaseTicks: 0,
    tick: 0, playTicks: 0, levelTicks: 0, lifeTicks: 0,
    score: 0, lives: 3, extraLife: false, levelsCleared: 0,
    player: { x: 0, y: 0, dir: null, progress: 0, facing: 'left', stall: 0 }, queued: null, foes: [],
    dust: new Set(), orbs: new Set(), eaten: 0, collected: 0, caught: 0,
    wave: 0, waveTicks: 0, frightTicks: 0, chain: 0, freezeTicks: 0,
    item: null, itemsShown: 0, items: [], tally: freshTally(1, 0), lastTally: null, over: false,
  } as StardustState
  deal(s, 1)
  return s
}

/** Tap or Enter: skips the deal, or continues from the level card once it has been up for a moment.
 * Returns the events it caused, or null when it did nothing. */
export function continueRun(s: StardustState): GameEvent[] | null {
  if (s.phase === 'deal') { s.phase = 'play'; s.phaseTicks = 0; return [{ type: 'ready' }] }
  if (s.phase === 'card' && s.phaseTicks >= CARD_LOCK_TICKS) { deal(s, s.level + 1); return [{ type: 'level', level: s.level }] }
  return null
}

/* ---------- movement ---------- */

/** Where an actor is drawn, in tiles; x may run past an edge while it passes through a tunnel. */
export function actorPosition(a: Actor): { x: number; y: number } {
  const d = a.dir ? VECTOR[a.dir] : { x: 0, y: 0 }
  return { x: a.x + d.x * a.progress, y: a.y + d.y * a.progress }
}
function reverse(a: Actor) {
  if (!a.dir) return
  if (a.progress > 0) {
    a.x = (a.x + VECTOR[a.dir].x + COLS) % COLS; a.y += VECTOR[a.dir].y; a.progress = 1 - a.progress
  }
  a.dir = OPPOSITE[a.dir]
}
const next = (b: Board, a: { x: number; y: number }, d: Direction) => step(b, a.x, a.y, VECTOR[d].x, VECTOR[d].y)

/** Moves an actor `speed` tiles per second for one tick, choosing a direction at each tile centre.
 * Leftover distance carries past the centre, so speeds stay exact. */
function advance(a: Actor, speed: number, b: Board, choose: () => Direction | null, entered?: () => void) {
  let budget = speed / 60
  while (budget > 1e-9) {
    if (a.progress === 0) { a.dir = choose(); if (!a.dir) return }
    const need = 1 - a.progress
    if (budget < need - 1e-9) { a.progress += budget; return }
    budget -= need
    const n = next(b, a, a.dir!)!
    a.x = n.x; a.y = n.y; a.progress = 0
    entered?.()
  }
}

/* ---------- the voidlings' minds ---------- */

const dist2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2

/** Where a voidling is heading while it chases or scatters. Exported for the tests. */
export function foeTarget(s: StardustState, f: Voidling): { x: number; y: number } {
  const spec = levelSpec(s.level), p = s.player, ahead = (n: number) => {
    const v = VECTOR[p.facing]; return { x: p.x + v.x * n, y: p.y + v.y * n }
  }
  const rushing = f.id === 0 && spec.rush > 0 && s.dust.size <= spec.rush
  const scatter = s.wave < spec.waves.length && s.wave % 2 === 0 && !rushing
  if (scatter) return FOES[f.id].corner
  if (f.id === 1) return ahead(4)
  if (f.id === 2) {
    const pivot = ahead(2), nova = s.foes[0]
    return { x: pivot.x * 2 - nova.x, y: pivot.y * 2 - nova.y }
  }
  if (f.id === 3 && dist2(f.x, f.y, p.x, p.y) < 64) return FOES[3].corner
  return { x: p.x, y: p.y }
}

function foeTurn(s: StardustState, f: Voidling): Direction | null {
  const b = board(s)
  switch (f.mode) {
    case 'pen': return f.dir === 'up' ? (f.y > 13 ? 'up' : 'down') : (f.y < 15 ? 'down' : 'up')
    case 'leaving': return f.x < EXIT.x ? 'right' : f.x > EXIT.x ? 'left' : 'up'
    case 'entering': return 'down'
    case 'eyes': {
      let best: Direction | null = null, bestSteps = Infinity
      for (const d of DIRS) {
        const n = next(b, f, d)
        if (!n || !isFloor(b, n.x, n.y)) continue
        const steps = b.homeward[cell(n.x, n.y)]
        if (steps >= 0 && steps < bestSteps) { best = d; bestSteps = steps }
      }
      return best
    }
    case 'out': {
      let options = DIRS.filter(d => { const n = next(b, f, d); return !!n && isFloor(b, n.x, n.y) })
      if (f.dir && options.length > 1) options = options.filter(d => d !== OPPOSITE[f.dir!])
      if (!options.length) return null
      if (f.scared) return options[Math.floor(random(s) * options.length)]
      const t = foeTarget(s, f)
      let best = options[0], bestD = Infinity
      for (const d of options) {
        const n = next(b, f, d)!
        const dd = dist2(n.x, n.y, t.x, t.y)
        if (dd < bestD) { best = d; bestD = dd }
      }
      return best
    }
  }
}

function foeSpeed(s: StardustState, f: Voidling): number {
  const spec = levelSpec(s.level)
  if (f.mode === 'eyes' || f.mode === 'entering') return 12
  if (f.mode === 'pen') return 2
  if (f.mode === 'leaving') return 3
  if (isTunnel(board(s), f.x, f.y)) return spec.foeSpeed * 0.5
  if (f.scared) return spec.foeSpeed * 0.6
  if (f.id === 0 && spec.rush > 0 && s.dust.size <= spec.rush) return spec.foeSpeed + 0.5
  return spec.foeSpeed
}

/* ---------- the tick ---------- */

function addScore(s: StardustState, points: number, events: GameEvent[]) {
  s.score += points
  if (!s.extraLife && s.score >= EXTRA_LIFE_AT) {
    s.extraLife = true
    if (s.lives < MAX_LIVES) { s.lives++; events.push({ type: 'life' }) }
  }
}

function collect(s: StardustState, events: GameEvent[]) {
  const { x, y } = s.player, at = cell(x, y), b = board(s)
  if (s.dust.delete(at)) {
    addScore(s, POINTS.dust, events); s.tally.stars += POINTS.dust
    s.eaten++; s.collected++; s.player.stall = 1
    events.push({ type: 'dust', x, y, points: POINTS.dust })
    if (s.eaten === Math.round(b.dust.length * 0.3) || s.eaten === Math.round(b.dust.length * 0.7)) {
      s.item = { kind: levelSpec(s.level).item, ticks: BONUS_TICKS }; s.itemsShown++
      events.push({ type: 'item-show', item: s.item.kind })
    }
  }
  if (s.orbs.delete(at)) {
    addScore(s, POINTS.orb, events); s.tally.orbs += POINTS.orb; s.player.stall = 3
    s.frightTicks = levelSpec(s.level).frightSeconds * 60; s.chain = 0
    for (const f of s.foes) {
      if (f.mode === 'eyes' || f.mode === 'entering') continue
      f.scared = true
      if (f.mode === 'out') reverse(f)
    }
    events.push({ type: 'power', x, y, points: POINTS.orb })
  }
  if (s.item && x === BONUS_SPOT.x && y === BONUS_SPOT.y) {
    const points = ITEMS[s.item.kind].points
    addScore(s, points, events); s.tally.items += points; s.items = [...s.items, s.item.kind].slice(-7)
    events.push({ type: 'item', x, y, points, item: s.item.kind }); s.item = null
  }
}

function clearLevel(s: StardustState, events: GameEvent[]) {
  const t = s.tally
  t.levelBonus = POINTS.level; t.speedBonus = speedBonus(s.levelTicks); t.seconds = s.levelTicks / 60
  addScore(s, t.levelBonus + t.speedBonus, events)
  s.levelsCleared++
  if (s.levelsCleared % LIFE_BACK_EVERY === 0 && s.lives < 3) { s.lives++; t.lifeBack = true }
  s.lastTally = t
  s.frightTicks = 0; s.item = null; s.freezeTicks = 0
  for (const f of s.foes) f.scared = false
  s.phase = 'clear'; s.phaseTicks = CLEAR_TICKS
  events.push({ type: 'clear', tally: t, points: t.levelBonus + t.speedBonus })
}

function playTick(s: StardustState, events: GameEvent[]) {
  s.playTicks++; s.levelTicks++
  if (s.freezeTicks > 0) { s.freezeTicks--; return }
  s.lifeTicks++
  const b = board(s), spec = levelSpec(s.level)

  if (s.frightTicks > 0) {
    s.frightTicks--
    if (s.frightTicks === WARN_TICKS) events.push({ type: 'power-warn' })
    if (s.frightTicks === 0) { for (const f of s.foes) f.scared = false; s.chain = 0; events.push({ type: 'power-end' }) }
  } else if (s.wave < spec.waves.length && --s.waveTicks <= 0) {
    s.wave++
    s.waveTicks = s.wave < spec.waves.length ? spec.waves[s.wave] * 60 : 0
    for (const f of s.foes) if (f.mode === 'out') reverse(f)
    events.push({ type: 'wave', mode: s.wave < spec.waves.length && s.wave % 2 === 0 ? 'scatter' : 'chase' })
  }
  if (s.item && --s.item.ticks <= 0) { s.item = null; events.push({ type: 'item-gone' }) }
  for (const f of s.foes) if (f.mode === 'pen' && s.lifeTicks >= spec.release[f.id] * 60) f.mode = 'leaving'

  // The reaper: an opposite input turns at once, between tiles too; other turns wait for an opening.
  const p = s.player
  if (s.queued && p.dir && s.queued === OPPOSITE[p.dir] && p.progress > 0) { reverse(p); p.facing = p.dir! }
  if (p.stall > 0) p.stall--
  else advance(p, spec.playerSpeed + (s.frightTicks > 0 ? 0.4 : 0), b, () => {
    const open = (d: Direction | null) => { const n = d && next(b, p, d); return !!n && isFloor(b, n.x, n.y) }
    const d = open(s.queued) ? s.queued : open(p.dir) ? p.dir : null
    if (d) p.facing = d
    return d
  }, () => collect(s, events))

  for (const f of s.foes) {
    advance(f, foeSpeed(s, f), b, () => foeTurn(s, f), () => {
      if (f.mode === 'leaving' && f.x === EXIT.x && f.y === EXIT.y) f.mode = 'out'
      else if (f.mode === 'eyes' && f.x === EXIT.x && f.y === EXIT.y) f.mode = 'entering'
      else if (f.mode === 'entering' && isPen(b, f.x, f.y) && f.y >= 14) f.mode = 'leaving'
    })
  }

  // Contact: relative speed stays under a tile a tick, so a half-tile reach can't be skipped over.
  const pp = actorPosition(p)
  for (const f of s.foes) {
    if (f.mode !== 'out') continue
    const q = actorPosition(f)
    let dx = Math.abs(pp.x - q.x); if (dx > COLS / 2) dx = COLS - dx
    if (dx * dx + (pp.y - q.y) ** 2 >= 0.25) continue
    if (f.scared) {
      const points = POINTS.capture[Math.min(s.chain, 3)]
      s.chain++; s.caught++; addScore(s, points, events); s.tally.captures += points
      f.mode = 'eyes'; f.scared = false; s.freezeTicks = CAPTURE_FREEZE_TICKS
      events.push({ type: 'capture', x: q.x, y: q.y, points, chain: s.chain })
    } else {
      s.lives--; s.phase = 'dying'; s.phaseTicks = DYING_TICKS
      s.frightTicks = 0; s.item = null
      events.push({ type: 'hit', x: pp.x, y: pp.y })
      return
    }
  }
  if (!s.dust.size && !s.orbs.size) clearLevel(s, events)
}

/** Mutates only the supplied state. One call is always one 1/60-second tick. */
export function tickStardust(s: StardustState, input?: Direction): GameEvent[] {
  if (s.over) return []
  if (input) s.queued = input
  s.tick++
  const events: GameEvent[] = []
  switch (s.phase) {
    case 'deal':
      if (--s.phaseTicks <= 0) { s.phase = 'play'; events.push({ type: 'ready' }) }
      break
    case 'play': playTick(s, events); break
    case 'dying':
      s.playTicks++; s.levelTicks++
      if (--s.phaseTicks > 0) break
      if (s.lives <= 0) { s.phase = 'over'; s.over = true; events.push({ type: 'over' }); break }
      placeActors(s); s.phase = 'deal'; s.phaseTicks = RESPAWN_TICKS
      break
    case 'clear':
      if (--s.phaseTicks <= 0) { s.phase = 'card'; s.phaseTicks = 0 }
      break
    case 'card': s.phaseTicks++; break
  }
  return events
}

/* ---------- the leaderboard's limits ---------- */

/** The most a level can score: every star and orb, all four voidlings on every orb, both bonus items
 * at the top value, and the full level and speed bonuses. */
export function maxLevelPoints(b: Board): number {
  const chain = POINTS.capture.reduce((a, c) => a + c, 0)
  return b.dust.length * POINTS.dust + b.orbs.length * (POINTS.orb + chain) + 2 * ITEMS[ITEMS.length - 1].points + POINTS.level + POINTS.speed
}
/** The quickest a level can be cleared: every star and orb tile visited once at the top speed. */
export function minLevelSeconds(b: Board): number {
  const fastest = Math.max(...[...LADDER, PEAK].map(l => l.playerSpeed)) + 0.4
  return (b.dust.length + b.orbs.length - 1) / fastest
}
/** Points per second of play no real run can beat, over every board. */
export const MAX_RATE = Math.max(...BOARDS.map(b => maxLevelPoints(b) / minLevelSeconds(b)))
