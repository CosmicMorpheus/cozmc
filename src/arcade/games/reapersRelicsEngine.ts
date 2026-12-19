/* Reaper Relics: the puzzle itself. Pure state, no DOM and no images, so the tests and the daily payout job
   (which imports the games registry in Node) can load it.

   A run is a climb through levels. Each level deals its relic stones in its own shape, on up to four layers of
   one 6 × 6 grid. A stone is free when no stone sits on it and at least one of its left or right neighbours on
   the same layer is gone. Tapping a free stone sends it to the relic tray, which has four spaces. A stone whose
   twin (the same face) is already in the tray clears with it at once. Clearing the board opens the next level,
   and every level is harder than the one before: bigger boards, twins dealt further apart, and veiled relics
   that hide their faces until they come free. The run ends when there is no way on: a stone fills the last
   space with no twin there, or one space is left, no free stone can clear, and no undo or shuffle is left. */
import { rng } from '../../lib/daily'

export const COLS = 6, ROWS = 6, LAYERS = 4
export interface Slot { readonly id: number; readonly x: number; readonly y: number; readonly z: number }
/** Every place a stone can sit, in a stable order (layer, row, column): a level's shape fills some of them.
    Deals depend on this order. */
export const SLOTS: readonly Slot[] = Array.from({ length: LAYERS * ROWS * COLS }, (_, id) =>
  ({ id, x: id % COLS, y: Math.floor(id / COLS) % ROWS, z: Math.floor(id / (COLS * ROWS)) }))
/** The slot id at a grid position, or -1. */
export const slotAt = (x: number, y: number, z: number) =>
  x < 0 || x >= COLS || y < 0 || y >= ROWS || z < 0 || z >= LAYERS ? -1 : (z * ROWS + y) * COLS + x

/* ---------- the boards: each level's shape, layer by layer, row by row ---------- */
export interface Shape { readonly name: string; readonly layers: readonly (readonly string[])[] }
/** Every row of every layer holds an even number of stones, and every stone above the base sits on one. */
export const SHAPES: readonly Shape[] = [
  { name: 'Eclipse', layers: [   // 48
    ['.####.', '######', '######', '######', '######', '.####.'],
    ['......', '..##..', '.####.', '.####.', '..##..', '......'],
    ['......', '......', '..##..', '..##..', '......', '......'],
  ] },
  { name: 'Moon Halo', layers: [   // 52
    ['######', '######', '######', '######', '######', '######'],
    ['......', '.####.', '.#..#.', '.#..#.', '.####.', '......'],
    ['......', '.#..#.', '......', '......', '.#..#.', '......'],
  ] },
  { name: 'Twin Spires', layers: [   // 56
    ['##..##', '######', '######', '######', '######', '##..##'],
    ['......', '##..##', '##..##', '##..##', '##..##', '......'],
    ['......', '......', '##..##', '##..##', '......', '......'],
  ] },
  { name: 'Sky Bridge', layers: [   // 60
    ['######', '######', '######', '######', '######', '######'],
    ['......', '......', '######', '######', '......', '......'],
    ['......', '......', '.####.', '.####.', '......', '......'],
    ['......', '......', '..##..', '..##..', '......', '......'],
  ] },
  { name: 'Fortress', layers: [   // 60
    ['######', '######', '######', '######', '######', '######'],
    ['######', '#....#', '#....#', '#....#', '#....#', '######'],
    ['......', '#....#', '......', '......', '#....#', '......'],
  ] },
  { name: 'Stairway', layers: [   // 72
    ['######', '######', '######', '######', '######', '######'],
    ['..####', '..####', '..####', '..####', '..####', '..####'],
    ['......', '....##', '....##', '....##', '....##', '......'],
    ['......', '......', '....##', '....##', '......', '......'],
  ] },
]
export const boardOf = (shape: Shape): boolean[] => SLOTS.map(s => shape.layers[s.z]?.[s.y]?.[s.x] === '#')
export const stonesIn = (shape: Shape) => boardOf(shape).filter(Boolean).length

/* ---------- how hard each level is ---------- */
export interface LevelSpec {
  /** index into SHAPES */
  shape: number
  /** the most stones the deal's own way through ever holds in the tray at once (0: twins dealt side by side, as
      free pairs) */
  hold: number
  /** how readily that way fills the tray up to hold before it matches, 0 to 1 */
  spread: number
  /** how many of the relic faces the deal uses: more kinds means fewer twins for each stone */
  faces: number
  /** open spaces in the relic tray (the eclipse seals the fourth on the hardest levels) */
  tray: number
  /** the share of the stones that start covered or boxed in that hide their faces until they come free */
  veil: number
}
/** The climb: a gentle first board, then each level a little harder. */
export const LADDER: readonly LevelSpec[] = [
  { shape: 0, hold: 0, spread: 0, faces: 12, tray: 4, veil: 0 },
  { shape: 1, hold: 2, spread: .4, faces: 14, tray: 4, veil: 0 },
  { shape: 2, hold: 2, spread: .7, faces: 16, tray: 4, veil: .25 },
  { shape: 3, hold: 3, spread: .6, faces: 18, tray: 4, veil: .4 },
  { shape: 4, hold: 3, spread: .8, faces: 19, tray: 4, veil: .55 },
  // from here the eclipse seals one of the tray's spaces
  { shape: 5, hold: 2, spread: .5, faces: 19, tray: 3, veil: .5 },
  { shape: 1, hold: 2, spread: .65, faces: 19, tray: 3, veil: .6 },
  { shape: 2, hold: 2, spread: .75, faces: 19, tray: 3, veil: .7 },
  { shape: 3, hold: 2, spread: .85, faces: 19, tray: 3, veil: .8 },
  { shape: 4, hold: 2, spread: .95, faces: 19, tray: 3, veil: .85 },
]
/** From the end of the ladder on, the eclipse seals a second space, every level is this hard, and the boards take turns. */
export const PEAK: Omit<LevelSpec, 'shape'> = { hold: 1, spread: 1, faces: 19, tray: 2, veil: .9 }
const PEAK_SHAPES = [5, 0, 1, 2, 3, 4]
export const levelSpec = (level: number): LevelSpec =>
  level <= LADDER.length ? LADDER[Math.max(1, level) - 1] : { ...PEAK, shape: PEAK_SHAPES[(level - LADDER.length - 1) % PEAK_SHAPES.length] }
export const levelShape = (level: number) => SHAPES[levelSpec(level).shape]

/** Spaces in the relic tray (some levels seal one). The stone that fills the last open one without finding its
    twin ends the run. */
export const TRAY = 4
/** Relic faces in all: the first twelve are the first board's; the Infinity face (the hidden relic's) is in every deal. */
export const FACE_COUNT = 19, FIRST_FACES = 12, INFINITY_FACE = 11
/** Help at the start of a run. Shuffles never come back; each level opened gives back one hint and one undo, up to these. */
export const SHUFFLES = 2, HINTS = 3, UNDOS = 3
/** Input waits this long (in active play time) after each tap, so one tap can't take two stones. */
export const TAP_LOCK_MS = 120
/** A pair found within this long (active play time) of the one before it carries the chain on. */
export const CHAIN_MS = 4000
export const POINTS = { pair: 100, chainStep: 10, chainCap: 50, level: 1000, speed: 1800, shuffle: 100, hint: 100, undo: 50 } as const
/** What a pair adds for its place in a chain: nothing for the first, 10 for the second, up to 50 from the sixth on. */
export const chainBonus = (chain: number) => Math.min(POINTS.chainCap, POINTS.chainStep * Math.max(0, chain - 1))
/** A level's speed bonus: 1,800, less 1 point for every 0.1 s spent on it (gone at 3:00). */
export const speedBonus = (ms: number) => Math.max(0, POINTS.speed - Math.floor(ms / 100))
/** The most one level can score, cleared in one unbroken chain as fast as taps are allowed. */
export function levelMax(pairs: number) {
  let chain = 0
  for (let i = 1; i <= pairs; i++) chain += chainBonus(i)
  return pairs * POINTS.pair + chain + POINTS.level + speedBonus((2 * pairs - 1) * TAP_LOCK_MS)
}
/** The fastest any level can score, in points a second (a whole run can't beat its fastest level). */
export const MAX_RATE = Math.max(...SHAPES.map(s => { const p = stonesIn(s) / 2; return levelMax(p) / ((2 * p - 1) * TAP_LOCK_MS / 1000) }))
/** No end to the climb, so the leaderboard's ceiling is set far above any run a person could play. */
export const MAX_SCORE = 1_000_000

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

/* ---------- dealing: every deal comes with a way through that never fills the tray ---------- */

/** Remove free stones two at a time at random, with no faces yet. Null if it strands a single stone. */
function pairRemoval(board: readonly boolean[], random: () => number): [number, number][] | null {
  const present = [...board], order: [number, number][] = [], pairs = board.filter(Boolean).length / 2
  while (order.length < pairs) {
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
export function peelRemoval(board: readonly boolean[]): [number, number][] {
  const order: [number, number][] = []
  for (let z = LAYERS - 1; z >= 0; z--) for (let y = 0; y < ROWS; y++) {
    const row = SLOTS.filter(s => s.z === z && s.y === y && board[s.id]).map(s => s.id)
    while (row.length) order.push([row.shift()!, row.pop()!])
  }
  return order
}

function shuffled<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [items[i], items[j]] = [items[j], items[i]] }
  return items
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

/** The faces for a deal's pairs: the first board uses the first twelve; later boards draw more kinds, always with the
    Infinity face among them. Each kind gets as even a share of the pairs as the count allows, shuffled (seeded
    Fisher–Yates). */
function faceBag(pairs: number, kinds: number, random: () => number): number[] {
  const used = kinds <= FIRST_FACES ? [...Array(kinds).keys()]
    : [INFINITY_FACE, ...shuffled([...Array(FACE_COUNT).keys()].filter(f => f !== INFINITY_FACE), random).slice(0, kinds - 1)]
  const extra = pairs % used.length ? shuffled([...used], random).slice(0, pairs % used.length) : []
  const bag: number[] = []
  for (const f of [...used].sort((a, b) => a - b)) for (let k = Math.floor(pairs / used.length) + (extra.includes(f) ? 1 : 0); k > 0; k--) bag.push(f)
  return shuffled(bag, random)
}

/** Faces laid along a list of twins. */
function facesFor(twins: readonly (readonly [number, number])[], kinds: number, random: () => number): number[] {
  const bag = faceBag(twins.length, kinds, random), faces = new Array<number>(SLOTS.length).fill(-1)
  twins.forEach(([a, b], k) => { faces[a] = faces[b] = bag[k] })
  return faces
}

/** Twins dealt along a one-at-a-time order the board can empty in. Taking the stones in that order never holds
    more than `hold` in the tray (a face only ever waits there once), so the deal can always be cleared. */
function spreadTwins(order: readonly number[], spec: LevelSpec, random: () => number): [number, number][] {
  const twins: [number, number][] = [], waiting: number[] = []
  order.forEach((id, i) => {
    const room = waiting.length < spec.hold && order.length - i >= waiting.length + 2
    if (waiting.length && (!room || random() >= spec.spread)) {
      // often the one that has waited longest, so twins lie far apart
      const k = random() < .5 ? 0 : Math.floor(random() * waiting.length)
      twins.push([waiting[k], id]); waiting.splice(k, 1)
    } else waiting.push(id)
  })
  return twins
}

export interface Deal {
  faces: number[]
  present: boolean[]
  /** stones that hide their face until they come free */
  veiled: boolean[]
  /** a way through, one stone at a time, that never fills the tray */
  route: number[]
}

/** Each level's deal comes from the run's seed and the level, so the Daily is the same climb for everyone. */
export const levelSeed = (seed: number, level: number) => level <= 1 ? seed >>> 0 : (Math.imul(seed ^ 0x5bd1e995, 0x2c1b3c6d) + Math.imul(level, 0x85ebca6b)) >>> 0

/** A seeded deal for a level, with one way to clear it. The same seed and level give the same deal on every device. */
export function dealLevel(seed: number, level: number): Deal {
  const spec = levelSpec(level), board = boardOf(SHAPES[spec.shape]), random = rng(levelSeed(seed, level))
  let faces: number[] | null = null, route: number[] = []
  if (spec.hold === 0) {
    // the first board: twins dealt as pairs that are free together, and at least two of them free at the start
    for (let attempt = 0; attempt < 60 && !faces; attempt++) {
      const order = pairRemoval(board, random)
      if (!order) continue
      const f = facesFor(order, spec.faces, random)
      if (legalPairs(f, board).length >= 2) { faces = f; route = order.flat() }
    }
    if (!faces) { const order = peelRemoval(board); faces = facesFor(order, spec.faces, random); route = order.flat() }
  } else {
    // harder boards: twins dealt apart, the deal's way through using the tray; at least one free pair to begin
    for (let attempt = 0; attempt < 30 && (!faces || legalPairs(faces, board).length < 1); attempt++) {
      route = singleOrder(board, random)
      faces = facesFor(spreadTwins(route, spec, random), spec.faces, random)
    }
  }
  const hidden = shuffled(SLOTS.filter(s => board[s.id] && !isOpen(board, s.id)).map(s => s.id), random)
  const veiled = new Array<boolean>(SLOTS.length).fill(false)
  hidden.slice(0, Math.round(hidden.length * spec.veil)).forEach(id => { veiled[id] = true })
  return { faces: faces!, present: board, veiled, route }
}

/** Replays a way through with the tray's own rules: true when it clears the board and never fills the tray. */
export function replays(faces: readonly number[], present: readonly boolean[], route: readonly number[], size = TRAY): boolean {
  const board = [...present], held: number[] = []
  for (const id of route) {
    if (!isOpen(board, id)) return false
    board[id] = false
    const k = held.indexOf(faces[id])
    if (k >= 0) held.splice(k, 1)
    else if (held.push(faces[id]) >= size) return false
  }
  return !held.length && board.every(p => !p)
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
  /** the level being played, or just cleared while the run waits for nextLevel() */
  level: number
  /** this level's board: each slot's face (a shuffle deals new ones), which slots hold a stone, and which hide
      their face until they come free */
  faces: number[]
  present: boolean[]
  veiled: boolean[]
  /** pairs on this level's board */
  levelPairs: number
  /** the stones in the tray, by slot id, in the order they arrived, and how many spaces are open on this level */
  tray: number[]
  traySize: number
  /** pairs found on this level, and in the whole run */
  pairs: number
  pairsTotal: number
  levelsCleared: number
  /** the face of the latest pair, or -1 */
  lastFace: number
  /** taps since the level began or the last shuffle, newest last */
  moves: Move[]
  /** pairs in the current chain (it starts again on each level), and when the latest pair was found */
  chain: number
  lastPairMs: number
  chainPoints: number
  /** help left now, and help used in the whole run (what it costs) */
  shuffles: number; hints: number; undos: number
  shufflesUsed: number; hintsUsed: number; undosUsed: number
  /** play time, advanced by the cabinet only while a level is in play and not paused */
  activeMs: number
  lockUntil: number
  /** active time when this level began */
  levelStartMs: number
  /** run totals of level bonuses and speed bonuses */
  levelPoints: number
  speedPoints: number
  /** chain points and help cost when this level began, for the level's own tally */
  mark: { chainPoints: number; help: number }
  /** this level's board is clear: the run waits for nextLevel() */
  cleared: boolean
  /** active time the level just cleared took */
  clearMs: number
  /** active time of the end of the run, and why it ended */
  lostMs: number | null
  ending: 'full' | 'stuck' | null
}

const NEVER = -1e9
const helpCost = (s: RelicsState) => POINTS.shuffle * s.shufflesUsed + POINTS.hint * s.hintsUsed + POINTS.undo * s.undosUsed

function setUpLevel(s: RelicsState, level: number) {
  const d = dealLevel(s.seed, level)
  s.level = level; s.faces = d.faces; s.present = d.present; s.veiled = d.veiled
  s.levelPairs = d.present.filter(Boolean).length / 2
  s.tray = []; s.traySize = levelSpec(level).tray; s.pairs = 0; s.moves = []; s.lastFace = -1
  s.chain = 0; s.lastPairMs = NEVER
  s.levelStartMs = s.activeMs; s.cleared = false; s.clearMs = 0
  s.mark = { chainPoints: s.chainPoints, help: helpCost(s) }
}

export function createRelics(seed: number): RelicsState {
  const s: RelicsState = {
    seed, level: 1, faces: [], present: [], veiled: [], levelPairs: 0, tray: [], traySize: TRAY, pairs: 0, pairsTotal: 0, levelsCleared: 0,
    lastFace: -1, moves: [], chain: 0, lastPairMs: NEVER, chainPoints: 0,
    shuffles: SHUFFLES, hints: HINTS, undos: UNDOS, shufflesUsed: 0, hintsUsed: 0, undosUsed: 0,
    activeMs: 0, lockUntil: 0, levelStartMs: 0, levelPoints: 0, speedPoints: 0, mark: { chainPoints: 0, help: 0 },
    cleared: false, clearMs: 0, lostMs: null, ending: null,
  }
  setUpLevel(s, 1)
  return s
}

/** Open the next level once the board is clear: a new deal, the chain starts again, and a hint and an undo come back. */
export function nextLevel(s: RelicsState): boolean {
  if (!s.cleared || lost(s)) return false
  setUpLevel(s, s.level + 1)
  s.hints = Math.min(HINTS, s.hints + 1); s.undos = Math.min(UNDOS, s.undos + 1)
  return true
}

export const pairsLeft = (s: RelicsState) => s.levelPairs - s.pairs
export const lost = (s: RelicsState) => s.lostMs !== null
/** No taps count now: the run is over, or the cleared board waits for the next level. */
export const idle = (s: RelicsState) => lost(s) || s.cleared
export const spacesLeft = (s: RelicsState) => s.traySize - s.tray.length
export const canUndo = (s: RelicsState) => !idle(s) && s.moves.length > 0 && s.undos > 0
export const canShuffle = (s: RelicsState) => !idle(s) && s.shuffles > 0 && s.present.some(Boolean)
export function advance(s: RelicsState, ms: number) { if (!idle(s) && ms > 0) s.activeMs += ms }

/** Free stones on the board whose twin waits in the tray. */
export const freeTwins = (s: RelicsState) => openSlots(s.present).filter(id => s.tray.some(t => s.faces[t] === s.faces[id]))
/** One space left: from here only a twin of a tray stone is safe. */
export const inDanger = (s: RelicsState) => !idle(s) && s.tray.length === s.traySize - 1
/** One space left and no free stone can clear: any tap fills the tray. Undo or shuffle are the way out. */
export const isStuck = (s: RelicsState) => inDanger(s) && freeTwins(s).length === 0
/** Stuck with no undo or shuffle to get out: no way on, so the run ends there. */
export const noWayOn = (s: RelicsState) => isStuck(s) && !canUndo(s) && !canShuffle(s)
/** Does this stone show its face? Veiled stones show theirs once they come free. */
export const shows = (s: RelicsState, id: number) => !s.veiled[id]

/** Veiled stones that have come free show their faces from now on. Returns the ones that just did. */
function unveil(s: RelicsState): number[] {
  const out: number[] = []
  for (const sl of SLOTS) if (s.veiled[sl.id] && isOpen(s.present, sl.id)) { s.veiled[sl.id] = false; out.push(sl.id) }
  return out
}

export type TapResult =
  | { type: 'busy' } | { type: 'gone' }
  | { type: 'blocked'; id: number; reason: Blocked }
  | { type: 'park'; id: number; spaces: number; revealed: number[] }
  | { type: 'pair'; id: number; twin: number; at: number; chain: number; bonus: number; cleared: boolean; revealed: number[] }
  /** the tray filled ('full'), or one space is left with no free twin and no undo or shuffle ('stuck'): the run ends */
  | { type: 'end'; id: number; ending: 'full' | 'stuck'; revealed: number[] }

/** A tap (or Enter) on a stone. Blocked taps change nothing and cost nothing. */
export function tap(s: RelicsState, id: number): TapResult {
  if (idle(s) || s.activeMs < s.lockUntil) return { type: 'busy' }
  if (id < 0 || id >= SLOTS.length || !s.present[id]) return { type: 'gone' }
  const reason = blockReason(s.present, id)
  if (reason) return { type: 'blocked', id, reason }
  const move: Move = { id, twin: -1, at: -1, chain: s.chain, lastPairMs: s.lastPairMs, chainPoints: s.chainPoints, lastFace: s.lastFace }
  s.present[id] = false; s.moves.push(move)
  s.lockUntil = s.activeMs + TAP_LOCK_MS
  const revealed = unveil(s)
  const at = s.tray.findIndex(t => s.faces[t] === s.faces[id])
  if (at >= 0) {
    const twin = s.tray.splice(at, 1)[0]
    move.twin = twin; move.at = at
    s.pairs++; s.pairsTotal++; s.lastFace = s.faces[id]
    s.chain = s.activeMs - s.lastPairMs <= CHAIN_MS ? s.chain + 1 : 1
    s.lastPairMs = s.activeMs
    const bonus = chainBonus(s.chain); s.chainPoints += bonus
    if (s.pairs === s.levelPairs) {
      s.cleared = true; s.levelsCleared++; s.clearMs = s.activeMs - s.levelStartMs
      s.levelPoints += POINTS.level; s.speedPoints += speedBonus(s.clearMs)
    }
    return { type: 'pair', id, twin, at, chain: s.chain, bonus, cleared: s.cleared, revealed }
  }
  s.tray.push(id)
  if (s.tray.length >= s.traySize) { s.lostMs = s.activeMs; s.ending = 'full'; return { type: 'end', id, ending: 'full', revealed } }
  if (noWayOn(s)) { s.lostMs = s.activeMs; s.ending = 'stuck'; return { type: 'end', id, ending: 'stuck', revealed } }
  return { type: 'park', id, spaces: spacesLeft(s), revealed }
}

/** Take back the latest tap: the stone returns to the board, and a pair's twin to its place in the tray.
    50 points each; never across a shuffle or into an earlier level, and never once the run is over. A stone
    that showed its face keeps showing it. */
export function undo(s: RelicsState): Move | null {
  if (!canUndo(s)) return null
  const m = s.moves.pop()!
  s.present[m.id] = true
  if (m.twin >= 0) { s.tray.splice(m.at, 0, m.twin); s.pairs--; s.pairsTotal-- }
  else s.tray.splice(s.tray.lastIndexOf(m.id), 1)
  s.chain = m.chain; s.lastPairMs = m.lastPairMs; s.chainPoints = m.chainPoints; s.lastFace = m.lastFace
  s.undos--; s.undosUsed++
  return m
}

/** Deal the board's stones new faces, so that it can still be cleared from the tray as it stands: twins for the
    tray's stones come first along a random order the board can empty in, then the rest two by two. The tray keeps
    its stones, and veiled stones stay veiled. 100 points each; undo can't reach back across a shuffle. */
export function shuffle(s: RelicsState): boolean {
  if (!canShuffle(s)) return false
  const random = rng((s.seed + Math.imul(s.level, 0x2c1b3c6d) + Math.imul(s.shufflesUsed + 1, 0x9e3779b9) + s.pairs * 977) >>> 0)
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
  s.shuffles--; s.shufflesUsed++; s.moves = []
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
export function solve(faces: readonly number[], present: readonly boolean[], tray: readonly number[] = [], budget = 20000, size = TRAY): number[] | null {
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
    if (held.length >= size - 1) return false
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
  if (idle(s) || isStuck(s)) return { type: 'stuck' }
  if (s.hints <= 0) return { type: 'none-left' }
  const inTray = (id: number) => s.tray.some(t => s.faces[t] === s.faces[id])
  let ids: number[]
  const route = solve(s.faces, s.present, s.tray.map(id => s.faces[id]), 20000, s.traySize)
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
  s.hints--; s.hintsUsed++
  return { type: 'hint', ids, tray: s.tray.findIndex(t => s.faces[t] === s.faces[ids[0]]) }
}

export interface Breakdown { pairs: number; chain: number; levels: number; speed: number; help: number; total: number }
/** The run's score, always worked out from the state: 100 a pair and chain bonuses; for each level cleared, 1,000
    and its speed bonus; less 100 a shuffle, 100 a hint and 50 an undo. */
export function breakdown(s: RelicsState): Breakdown {
  const pairs = s.pairsTotal * POINTS.pair, chain = s.chainPoints, levels = s.levelPoints, speed = s.speedPoints, help = helpCost(s)
  return { pairs, chain, levels, speed, help, total: Math.max(0, pairs + chain + levels + speed - help) }
}
export const score = (s: RelicsState) => breakdown(s).total

export interface LevelTally { pairs: number; chain: number; bonus: number; speed: number; help: number; total: number }
/** What the level just cleared added to the score. */
export function levelTally(s: RelicsState): LevelTally {
  const pairs = s.pairs * POINTS.pair, chain = s.chainPoints - s.mark.chainPoints, help = helpCost(s) - s.mark.help
  const bonus = s.cleared ? POINTS.level : 0, speed = s.cleared ? speedBonus(s.clearMs) : 0
  return { pairs, chain, bonus, speed, help, total: pairs + chain + bonus + speed - help }
}
