/* Reaper Relics: the puzzle itself. Pure state, no DOM and no images, so the tests and the daily payout job
   (which imports the games registry in Node) can load it.

   48 relic stones on three layers of one 6 × 6 grid. A stone is free when no stone sits on it and at least one
   of its left or right neighbours on the same layer is gone. Tapping a free stone sends it to the relic tray,
   which has four spaces. A stone whose twin (the same face) is already in the tray clears with it at once; a
   stone that fills the last space with no twin there ends the run. */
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
/** Spaces in the relic tray. The stone that fills the last one without finding its twin ends the run. */
export const TRAY = 4
export const SHUFFLES = 2, HINTS = 3, UNDOS = 3
/** Input waits this long (in active play time) after each tap, so one tap can't take two stones. */
export const TAP_LOCK_MS = 120
/** A pair found within this long (active play time) of the one before it carries the chain on. */
export const CHAIN_MS = 4000
export const POINTS = { pair: 100, chainStep: 10, chainCap: 50, clear: 1000, speed: 1800, shuffle: 100, hint: 100, undo: 50 } as const
/** What a pair adds for its place in a chain: nothing for the first, 10 for the second, up to 50 from the sixth on. */
export const chainBonus = (chain: number) => Math.min(POINTS.chainCap, POINTS.chainStep * Math.max(0, chain - 1))
/** The most chains can add to a run: all 24 pairs in one chain, 1,050. */
export const MAX_CHAIN = Array.from({ length: PAIRS }, (_, i) => chainBonus(i + 1)).reduce((a, b) => a + b, 0)
/** The fastest possible clear: 47 waits between 48 taps. */
export const MIN_CLEAR_MS = (TILES - 1) * TAP_LOCK_MS
export const speedBonus = (ms: number) => Math.max(0, POINTS.speed - Math.floor(ms / 100))
/** The best score a run can reach (one unbroken chain, cleared at MIN_CLEAR_MS): 6,194. */
export const MAX_SCORE = PAIRS * POINTS.pair + MAX_CHAIN + POINTS.clear + speedBonus(MIN_CLEAR_MS)

const grid: number[] = new Array(LAYERS * ROWS * COLS).fill(-1)
for (const s of SLOTS) grid[(s.z * ROWS + s.y) * COLS + s.x] = s.id
/** The slot id at a grid position, or -1. */
export const slotAt = (x: number, y: number, z: number) =>
  x < 0 || x >= COLS || y < 0 || y >= ROWS || z < 0 || z >= LAYERS ? -1 : grid[(z * ROWS + y) * COLS + x]

export type Blocked = 'covered' | 'sides'
/** Why a present stone can't be picked, or null when it's free. */
export function blockReason(present: readonly boolean[], id: number): Blocked | null {
  const { x, y, z } = SLOTS[id]
  const above = slotAt(x, y, z + 1)
  if (above >= 0 && present[above]) return 'covered'
  const left = slotAt(x - 1, y, z), right = slotAt(x + 1, y, z)
  if (left >= 0 && present[left] && right >= 0 && present[right]) return 'sides'
  return null
}
export const isOpen = (present: readonly boolean[], id: number) => present[id] && blockReason(present, id) === null
/** The free stones. While any stone is left, at least one is free (the left end of a row on the highest layer). */
export const openSlots = (present: readonly boolean[]) => SLOTS.filter(s => isOpen(present, s.id)).map(s => s.id)

/** Every two free stones with the same face, in slot order. */
export function legalPairs(faces: readonly number[], present: readonly boolean[]): [number, number][] {
  const open = openSlots(present), out: [number, number][] = []
  for (let i = 0; i < open.length; i++) for (let j = i + 1; j < open.length; j++) if (faces[open[i]] === faces[open[j]]) out.push([open[i], open[j]])
  return out
}

/* ---------- dealing: every deal can be cleared two free stones at a time, so the tray is never needed ---------- */

/** Remove free stones two at a time at random, with no faces yet. Null if it strands a single stone. */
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

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]] }
  return items
}

/** Two pairs of each face, shuffled (seeded Fisher–Yates), laid along the removal order. */
function facesAlong(order: [number, number][], random: () => number): number[] {
  const bag: number[] = []
  for (let f = 0; f < FACE_COUNT; f++) bag.push(f, f)
  shuffled(bag, random)
  const faces = new Array<number>(TILES).fill(-1)
  order.forEach(([a, b], k) => { faces[a] = faces[b] = bag[k] })
  return faces
}

/** Replays a removal order and checks every step took two free stones with the same face. */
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

/** One tap, kept so undo can put it back exactly, chain and all. */
export interface Move {
  /** the stone tapped */
  id: number
  /** the tray stone it cleared with, or -1 when it went into the tray */
  twin: number
  /** where that twin sat in the tray */
  at: number
  chain: number
  lastPairMs: number
  chainPoints: number
  lastFace: number
}

export interface RelicsState {
  seed: number
  /** each slot's face; a shuffle deals the board's stones new ones */
  faces: number[]
  present: boolean[]
  /** the stones in the tray, by slot id, in the order they arrived */
  tray: number[]
  pairs: number
  /** the face of the latest pair, or -1 */
  lastFace: number
  /** taps since the start or the last shuffle, newest last */
  moves: Move[]
  /** pairs in the current chain, and when the latest pair was found */
  chain: number
  lastPairMs: number
  chainPoints: number
  shufflesUsed: number
  hintsUsed: number
  undosUsed: number
  /** play time, advanced by the cabinet only while the run is live and not paused */
  activeMs: number
  lockUntil: number
  /** active time of the last pair, once all 24 are found */
  finishedMs: number | null
  /** active time of the tap that filled the tray */
  lostMs: number | null
}

const NEVER = -1e9

export function createRelics(seed: number): RelicsState {
  return {
    seed, faces: deal(seed).faces, present: fullBoard(), tray: [], pairs: 0, lastFace: -1, moves: [],
    chain: 0, lastPairMs: NEVER, chainPoints: 0, shufflesUsed: 0, hintsUsed: 0, undosUsed: 0,
    activeMs: 0, lockUntil: 0, finishedMs: null, lostMs: null,
  }
}

export const pairsLeft = (s: RelicsState) => PAIRS - s.pairs
export const won = (s: RelicsState) => s.finishedMs !== null
export const lost = (s: RelicsState) => s.lostMs !== null
export const over = (s: RelicsState) => won(s) || lost(s)
export const spacesLeft = (s: RelicsState) => TRAY - s.tray.length
export const shufflesLeft = (s: RelicsState) => SHUFFLES - s.shufflesUsed
export const hintsLeft = (s: RelicsState) => HINTS - s.hintsUsed
export const undosLeft = (s: RelicsState) => UNDOS - s.undosUsed
export const canUndo = (s: RelicsState) => !over(s) && s.moves.length > 0 && undosLeft(s) > 0
export function advance(s: RelicsState, ms: number) { if (!over(s) && ms > 0) s.activeMs += ms }

/** Free stones on the board whose twin waits in the tray. */
export const freeTwins = (s: RelicsState) => openSlots(s.present).filter(id => s.tray.some(t => s.faces[t] === s.faces[id]))
/** One space left: from here only a twin of a tray stone is safe. */
export const inDanger = (s: RelicsState) => !over(s) && s.tray.length === TRAY - 1
/** One space left and no free stone can clear: any tap fills the tray. Undo or shuffle are the way out. */
export const isStuck = (s: RelicsState) => inDanger(s) && freeTwins(s).length === 0

export type TapResult =
  | { type: 'busy' } | { type: 'gone' }
  | { type: 'blocked'; id: number; reason: Blocked }
  | { type: 'park'; id: number; spaces: number }
  | { type: 'pair'; id: number; twin: number; at: number; chain: number; bonus: number; won: boolean }
  | { type: 'full'; id: number }

/** A tap (or Enter) on a stone. Blocked taps change nothing and cost nothing. */
export function tap(s: RelicsState, id: number): TapResult {
  if (over(s) || s.activeMs < s.lockUntil) return { type: 'busy' }
  if (id < 0 || id >= TILES || !s.present[id]) return { type: 'gone' }
  const reason = blockReason(s.present, id)
  if (reason) return { type: 'blocked', id, reason }
  const move: Move = { id, twin: -1, at: -1, chain: s.chain, lastPairMs: s.lastPairMs, chainPoints: s.chainPoints, lastFace: s.lastFace }
  s.present[id] = false; s.moves.push(move)
  s.lockUntil = s.activeMs + TAP_LOCK_MS
  const at = s.tray.findIndex(t => s.faces[t] === s.faces[id])
  if (at >= 0) {
    const twin = s.tray.splice(at, 1)[0]
    move.twin = twin; move.at = at
    s.pairs++; s.lastFace = s.faces[id]
    s.chain = s.activeMs - s.lastPairMs <= CHAIN_MS ? s.chain + 1 : 1
    s.lastPairMs = s.activeMs
    const bonus = chainBonus(s.chain); s.chainPoints += bonus
    if (s.pairs === PAIRS) s.finishedMs = s.activeMs
    return { type: 'pair', id, twin, at, chain: s.chain, bonus, won: won(s) }
  }
  s.tray.push(id)
  if (s.tray.length >= TRAY) { s.lostMs = s.activeMs; return { type: 'full', id } }
  return { type: 'park', id, spaces: spacesLeft(s) }
}

/** Take back the latest tap: the stone returns to the board, and a pair's twin to its place in the tray.
    Three per run, 50 points each; never refunds time or help, and never after the run is over. */
export function undo(s: RelicsState): Move | null {
  if (!canUndo(s)) return null
  const m = s.moves.pop()!
  s.present[m.id] = true
  if (m.twin >= 0) { s.tray.splice(m.at, 0, m.twin); s.pairs-- }
  else s.tray.splice(s.tray.lastIndexOf(m.id), 1)
  s.chain = m.chain; s.lastPairMs = m.lastPairMs; s.chainPoints = m.chainPoints; s.lastFace = m.lastFace
  s.undosUsed++
  return m
}

/** One free stone at a time, at random, until the board is empty: an order the stones can always leave in. */
function singleOrder(present: readonly boolean[], random: () => number): number[] {
  const board = [...present], out: number[] = []
  for (let open = openSlots(board); open.length; open = openSlots(board)) {
    const id = open[Math.floor(random() * open.length)]
    board[id] = false; out.push(id)
  }
  return out
}

/** Deal the board's stones new faces, so that it can still be cleared from the tray as it stands: twins for the
    tray's stones come first along a random order the board can empty in, then the rest two by two. The tray keeps
    its stones. Two per run, 100 points each; undo can't reach back across a shuffle. */
export function shuffle(s: RelicsState): boolean {
  if (over(s) || shufflesLeft(s) <= 0 || !s.present.some(Boolean)) return false
  const random = rng((s.seed + Math.imul(s.shufflesUsed + 1, 0x9e3779b9) + s.pairs * 977) >>> 0)
  const order = singleOrder(s.present, random)
  const left = new Array<number>(FACE_COUNT).fill(0)
  for (const id of order) left[s.faces[id]]++
  const twins = s.tray.map(id => s.faces[id])
  for (const f of twins) left[f]--          // what remains of each face is whole pairs
  const pairs: number[] = []
  left.forEach((n, f) => { for (let i = 0; i < n; i += 2) pairs.push(f) })
  shuffled(twins, random); shuffled(pairs, random)
  twins.forEach((f, i) => { s.faces[order[i]] = f })
  pairs.forEach((f, k) => { s.faces[order[twins.length + 2 * k]] = s.faces[order[twins.length + 2 * k + 1]] = f })
  s.shufflesUsed++; s.moves = []
  return true
}

/** How much of the board a stone holds back: the stones beside it in its row, and its height. */
function holds(board: readonly boolean[], id: number) {
  const { x, y, z } = SLOTS[id]
  let n = 0
  for (let dx = -1; dx <= 1; dx += 2) for (let k = x + dx; slotAt(k, y, z) >= 0 && board[slotAt(k, y, z)]; k += dx) n++
  return n + z * 8
}

/** Depth-first search for a way to clear the board from here, given the faces waiting in the tray, as the stones
    to tap in order. A free twin of a tray stone is always taken first (it only frees things). Null when no way
    was found within the node budget, so a hint can never stall play. */
export function solve(faces: readonly number[], present: readonly boolean[], tray: readonly number[] = [], budget = 20000): number[] | null {
  const board = [...present], held = [...tray], route: number[] = [], seen = new Set<string>()
  let nodes = 0
  function search(): boolean {
    if (!held.length && !board.some(Boolean)) return true
    if (++nodes > budget) return false
    const key = board.map(p => (p ? '1' : '0')).join('') + [...held].sort((a, b) => a - b).join(',')
    if (seen.has(key)) return false
    seen.add(key)
    const open = openSlots(board)
    const twin = open.find(id => held.includes(faces[id]))
    if (twin !== undefined) {
      const k = held.indexOf(faces[twin])
      board[twin] = false; held.splice(k, 1); route.push(twin)
      if (search()) return true
      board[twin] = true; held.splice(k, 0, faces[twin]); route.pop()
      return false
    }
    if (held.length >= TRAY - 1) return false
    // stones with a free twin first (the pair costs no space), then those holding back the most
    const pairable = (id: number) => open.some(o => o !== id && faces[o] === faces[id]) ? 100 : 0
    const moves = open.map(id => ({ id, w: pairable(id) + holds(board, id) })).sort((p, q) => q.w - p.w)
    for (const { id } of moves) {
      board[id] = false; held.push(faces[id]); route.push(id)
      if (search()) return true
      board[id] = true; held.pop(); route.pop()
      if (nodes > budget) return false
    }
    return false
  }
  return search() ? route : null
}

export type HintResult =
  /** ids: one or two board stones to tap, in order; tray: the tray space the first one clears with, or -1 */
  | { type: 'hint'; ids: number[]; tray: number }
  | { type: 'none-left' } | { type: 'stuck' }

/** The next step towards a clear: a free twin for the tray, two free stones that match, or a stone to send to the
    tray to open the way. Charged only when shown; free (and not shown) when only undo or shuffle can help. */
export function hint(s: RelicsState): HintResult {
  if (over(s) || isStuck(s)) return { type: 'stuck' }
  if (s.hintsUsed >= HINTS) return { type: 'none-left' }
  const inTray = (id: number) => s.tray.some(t => s.faces[t] === s.faces[id])
  let ids: number[]
  const route = solve(s.faces, s.present, s.tray.map(id => s.faces[id]))
  if (route) {
    const [a, b] = route
    ids = !inTray(a) && b !== undefined && s.faces[a] === s.faces[b] ? [a, b] : [a]
  } else {
    // no full way found: the best single step
    const twin = freeTwins(s)[0], pair = legalPairs(s.faces, s.present)[0]
    if (twin !== undefined) ids = [twin]
    else if (pair && spacesLeft(s) >= 2) ids = pair
    else ids = [openSlots(s.present).sort((a, b) => holds(s.present, b) - holds(s.present, a))[0]]
  }
  s.hintsUsed++
  return { type: 'hint', ids, tray: s.tray.findIndex(t => s.faces[t] === s.faces[ids[0]]) }
}

export interface Breakdown { pairs: number; chain: number; clear: number; speed: number; help: number; total: number }
/** The score, always worked out from the state: 100 a pair and chain bonuses; for a clear, 1,000 and a speed
    bonus; less 100 a shuffle, 100 a hint and 50 an undo. */
export function breakdown(s: RelicsState): Breakdown {
  const pairs = s.pairs * POINTS.pair, chain = s.chainPoints
  const clear = won(s) ? POINTS.clear : 0
  const speed = won(s) ? speedBonus(s.finishedMs!) : 0
  const help = POINTS.shuffle * s.shufflesUsed + POINTS.hint * s.hintsUsed + POINTS.undo * s.undosUsed
  return { pairs, chain, clear, speed, help, total: Math.max(0, pairs + chain + clear + speed - help) }
}
export const score = (s: RelicsState) => breakdown(s).total
