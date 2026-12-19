/* Reaper Relics: the puzzle itself. Pure state, no DOM and no images, so the tests and the daily payout job
   (which imports the games registry in Node) can load it.

   48 relic stones on three layers of one 6 × 6 grid. A stone is open when no stone sits on it and at least one
   of its left or right neighbours on the same layer is gone. Two open stones with the same face make a pair. */
import { rng } from '../../lib/daily'

export const COLS = 6, ROWS = 6, LAYERS = 3
export const LAYOUT: readonly (readonly string[])[] = [
  ['.####.', '######', '######', '######', '######', '.####.'],   // base, 32
  ['......', '..##..', '.####.', '.####.', '..##..', '......'],   // middle, 12
  ['......', '......', '..##..', '..##..', '......', '......'],   // top, 4
]

export interface Slot { readonly id: number; readonly x: number; readonly y: number; readonly z: number }
/** Every stone's place, in a stable order (layer, row, column): deals depend on this order. */
export const SLOTS: readonly Slot[] = (() => {
  const out: Slot[] = []
  LAYOUT.forEach((rows, z) => rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') out.push({ id: out.length, x, y, z }) })))
  return out
})()
export const TILES = SLOTS.length            // 48
export const PAIRS = TILES / 2               // 24
export const FACE_COUNT = 12                 // four stones of each face
export const HINTS = 3
/** Input waits this long (in active play time) after each pair, so one tap can't count twice. */
export const MATCH_LOCK_MS = 250
export const POINTS = { pair: 100, clear: 1000, speed: 1800, hint: 100, undo: 50, helpCap: 800 } as const
/** The fastest possible clear: 23 waits between 24 pairs. */
export const MIN_CLEAR_MS = (PAIRS - 1) * MATCH_LOCK_MS
export const speedBonus = (ms: number) => Math.max(0, POINTS.speed - Math.floor(ms / 100))
/** The best score a run can reach (a clean clear at MIN_CLEAR_MS): 5,143. */
export const MAX_SCORE = PAIRS * POINTS.pair + POINTS.clear + speedBonus(MIN_CLEAR_MS)

const grid: number[] = new Array(LAYERS * ROWS * COLS).fill(-1)
for (const s of SLOTS) grid[(s.z * ROWS + s.y) * COLS + s.x] = s.id
/** The slot id at a grid position, or -1. */
export const slotAt = (x: number, y: number, z: number) =>
  x < 0 || x >= COLS || y < 0 || y >= ROWS || z < 0 || z >= LAYERS ? -1 : grid[(z * ROWS + y) * COLS + x]

export type Blocked = 'covered' | 'sides'
/** Why a present stone can't be picked, or null when it's open. */
export function blockReason(present: readonly boolean[], id: number): Blocked | null {
  const { x, y, z } = SLOTS[id]
  const above = slotAt(x, y, z + 1)
  if (above >= 0 && present[above]) return 'covered'
  const left = slotAt(x - 1, y, z), right = slotAt(x + 1, y, z)
  if (left >= 0 && present[left] && right >= 0 && present[right]) return 'sides'
  return null
}
export const isOpen = (present: readonly boolean[], id: number) => present[id] && blockReason(present, id) === null
export const openSlots = (present: readonly boolean[]) => SLOTS.filter(s => isOpen(present, s.id)).map(s => s.id)

/** Every pair that could be taken right now, in slot order. */
export function legalPairs(faces: readonly number[], present: readonly boolean[]): [number, number][] {
  const open = openSlots(present), out: [number, number][] = []
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) if (faces[open[i]] === faces[open[j]]) out.push([open[i], open[j]])
  return out
}

/* ---------- dealing: every deal can be cleared ---------- */

/** Remove open stones two at a time at random, with no faces yet. Null if it strands a single stone. */
function randomRemoval(random: () => number): [number, number][] | null {
  const present = new Array<boolean>(TILES).fill(true), order: [number, number][] = []
  while (order.length < PAIRS) {
    const open = openSlots(present)
    if (open.length < 2) return null
    const i = Math.floor(random() * open.length)
    let j = Math.floor(random() * (open.length - 1)); if (j >= i) j++
    const pair: [number, number] = [open[i], open[j]]
    present[pair[0]] = present[pair[1]] = false; order.push(pair)
  }
  return order
}

/** The guaranteed fallback: from the top layer down, peel the two end stones of each row. Every row has an even count. */
export function peelRemoval(): [number, number][] {
  const order: [number, number][] = []
  for (let z = LAYERS - 1; z >= 0; z--) for (let y = 0; y < ROWS; y++) {
    const row = SLOTS.filter(s => s.z === z && s.y === y).map(s => s.id)
    while (row.length) order.push([row.shift()!, row.pop()!])
  }
  return order
}

/** Two pairs of each face, shuffled (seeded Fisher–Yates), laid along the removal order. */
function facesAlong(order: [number, number][], random: () => number): number[] {
  const bag: number[] = []
  for (let f = 0; f < FACE_COUNT; f++) bag.push(f, f)
  for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]] }
  const faces = new Array<number>(TILES).fill(-1)
  order.forEach(([a, b], k) => { faces[a] = faces[b] = bag[k] })
  return faces
}

/** Replays a removal order and checks every step was a legal pair. */
export function replays(faces: readonly number[], order: readonly (readonly [number, number])[]): boolean {
  const present = new Array<boolean>(TILES).fill(true)
  for (const [a, b] of order) {
    if (a === b || !isOpen(present, a) || !isOpen(present, b) || faces[a] !== faces[b]) return false
    present[a] = present[b] = false
  }
  return present.every(p => !p)
}

const fullBoard = () => new Array<boolean>(TILES).fill(true)

/** A seeded deal and one way to clear it. The same seed gives the same deal on every device. */
export function deal(seed: number): { faces: number[]; solution: [number, number][] } {
  const random = rng(seed)
  for (let attempt = 0; attempt < 60; attempt++) {
    const order = randomRemoval(random)
    if (!order) continue
    const faces = facesAlong(order, random)
    if (replays(faces, order) && legalPairs(faces, fullBoard()).length >= 2) return { faces, solution: order }
  }
  const order = peelRemoval(), faces = facesAlong(order, random)
  return { faces, solution: order }
}

/* ---------- a run ---------- */

export interface RelicsState {
  seed: number
  faces: number[]
  present: boolean[]
  selected: number | null
  /** the pairs taken, in order (undo pops them) */
  history: [number, number][]
  hintsUsed: number
  undosUsed: number
  /** play time, advanced by the cabinet only while the run is live and not paused */
  activeMs: number
  lockUntil: number
  /** active time of the last pair, once all 24 are found */
  finishedMs: number | null
}

export function createRelics(seed: number): RelicsState {
  return { seed, faces: deal(seed).faces, present: fullBoard(), selected: null, history: [], hintsUsed: 0, undosUsed: 0, activeMs: 0, lockUntil: 0, finishedMs: null }
}

export const pairsLeft = (s: RelicsState) => PAIRS - s.history.length
export const won = (s: RelicsState) => s.finishedMs !== null
export const hintsLeft = (s: RelicsState) => HINTS - s.hintsUsed
export const isStuck = (s: RelicsState) => !won(s) && legalPairs(s.faces, s.present).length === 0
export function advance(s: RelicsState, ms: number) { if (!won(s) && ms > 0) s.activeMs += ms }

export type TapResult =
  | { type: 'busy' } | { type: 'gone' }
  | { type: 'blocked'; id: number; reason: Blocked }
  | { type: 'select'; id: number } | { type: 'deselect'; id: number }
  | { type: 'mismatch'; id: number; previous: number }
  | { type: 'match'; a: number; b: number; won: boolean }

/** A tap (or Enter) on a stone. Blocked taps change nothing and cost nothing. */
export function tap(s: RelicsState, id: number): TapResult {
  if (won(s) || s.activeMs < s.lockUntil) return { type: 'busy' }
  if (id < 0 || id >= TILES || !s.present[id]) return { type: 'gone' }
  const reason = blockReason(s.present, id)
  if (reason) return { type: 'blocked', id, reason }
  if (s.selected === id) { s.selected = null; return { type: 'deselect', id } }
  const previous = s.selected
  if (previous === null) { s.selected = id; return { type: 'select', id } }
  if (s.faces[previous] !== s.faces[id]) { s.selected = id; return { type: 'mismatch', id, previous } }
  // both were open before either goes
  s.present[previous] = s.present[id] = false
  s.history.push([previous, id]); s.selected = null
  s.lockUntil = s.activeMs + MATCH_LOCK_MS
  if (s.history.length === PAIRS) s.finishedMs = s.activeMs
  return { type: 'match', a: previous, b: id, won: won(s) }
}

/** Put the last pair back where it was. Costs 50 points every time; never refunds time or help. */
export function undo(s: RelicsState): [number, number] | null {
  if (won(s) || !s.history.length) return null
  const pair = s.history.pop()!
  s.present[pair[0]] = s.present[pair[1]] = true
  s.selected = null; s.undosUsed++
  return pair
}

/** Depth-first search for a way to clear the board, with a node budget so it can never stall play. */
export function solve(faces: readonly number[], present: readonly boolean[], budget = 4000): [number, number][] | null {
  const seen = new Set<string>(), board = [...present]
  let nodes = 0
  const key = () => board.map(p => (p ? '1' : '0')).join('')
  const holds = (id: number) => {
    const { x, y, z } = SLOTS[id]
    let n = 0
    for (let dx = -1; dx <= 1; dx += 2) for (let k = x + dx; slotAt(k, y, z) >= 0 && board[slotAt(k, y, z)]; k += dx) n++
    return n + z * 8
  }
  const weight = ([a, b]: [number, number]) => holds(a) + holds(b)
  function search(path: [number, number][]): [number, number][] | null {
    if (board.every(p => !p)) return path
    if (++nodes > budget) return null
    const k = key()
    if (seen.has(k)) return null
    seen.add(k)
    // stones on higher layers, and stones that hold others in, are freed first
    const pairs = legalPairs(faces, board).sort((p, q) => weight(q) - weight(p))
    for (const [a, b] of pairs) {
      board[a] = board[b] = false
      const found = search([...path, [a, b]])
      board[a] = board[b] = true
      if (found) return found
      if (nodes > budget) return null
    }
    return null
  }
  return search([])
}

export type HintResult = { type: 'hint'; pair: [number, number] } | { type: 'none-left' } | { type: 'stuck' }
/** Show a pair that can be taken now, preferring one that still leads to a clear board. Charged only when shown. */
export function hint(s: RelicsState): HintResult {
  if (won(s)) return { type: 'stuck' }
  const pairs = legalPairs(s.faces, s.present)
  if (!pairs.length) return { type: 'stuck' }
  if (s.hintsUsed >= HINTS) return { type: 'none-left' }
  const route = solve(s.faces, s.present)
  s.hintsUsed++
  return { type: 'hint', pair: route?.[0] ?? pairs[0] }
}

export interface Breakdown { pairs: number; clear: number; speed: number; help: number; total: number }
/** The score, always worked out from the state: 100 a pair, 1,000 and a speed bonus for a clear, less help. */
export function breakdown(s: RelicsState): Breakdown {
  const pairs = s.history.length * POINTS.pair
  const clear = won(s) ? POINTS.clear : 0
  const speed = won(s) ? speedBonus(s.finishedMs!) : 0
  const help = Math.min(POINTS.helpCap, POINTS.hint * s.hintsUsed + POINTS.undo * s.undosUsed)
  return { pairs, clear, speed, help, total: Math.max(0, pairs + clear + speed - help) }
}
export const score = (s: RelicsState) => breakdown(s).total
