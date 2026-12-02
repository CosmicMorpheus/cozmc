/** Original COZMC maze simulation. No clocks, rendering, storage, or browser APIs.
 * All gameplay advances in fixed ticks; a seed and the same input ticks replay
 * the same run. This is a game engine, not a trusted competition verifier. */
export type Direction = 'left' | 'up' | 'down' | 'right'
export const COLS = 21, ROWS = 21
export const TICK_MS = 1000 / 60
export const RUN_TICKS = 180 * 60
export const POWER_TICKS = 6 * 60
export const DIRS: Direction[] = ['left', 'up', 'down', 'right']
export const VECTOR: Record<Direction, { x: number; y: number }> = {
  left: { x: -1, y: 0 }, up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, right: { x: 1, y: 0 },
}
const OPPOSITE: Record<Direction, Direction> = { left: 'right', right: 'left', up: 'down', down: 'up' }
export const cell = (x: number, y: number) => y * COLS + x

/** Three orbital lanes, eight bridges, and a crossed stellar core. The layout
 * is authored here, independently of the reference game's maze or code. */
function makeMaze(): readonly string[] {
  const grid = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => '#'))
  const line = (x1: number, y1: number, x2: number, y2: number) => {
    for (let y = y1; y <= y2; y++) for (let x = x1; x <= x2; x++) grid[y][x] = '.'
  }
  const ring = (a: number, b: number) => {
    line(a, a, b, a); line(a, b, b, b); line(a, a, a, b); line(b, a, b, b)
  }
  ring(1, 19); ring(4, 16); ring(7, 13)
  for (const x of [6, 14]) { line(x, 1, x, 4); line(x, 16, x, 19) }
  for (const y of [6, 14]) { line(1, y, 4, y); line(16, y, 19, y) }
  for (const x of [8, 12]) { line(x, 4, x, 7); line(x, 13, x, 16) }
  for (const y of [8, 12]) { line(4, y, 7, y); line(13, y, 16, y) }
  line(10, 7, 10, 13); line(7, 10, 13, 10)
  return grid.map(row => row.join(''))
}
export const MAZE = makeMaze()
export const walkable = (x: number, y: number) => Number.isInteger(x) && Number.isInteger(y) && MAZE[y]?.[x] === '.'
export const FLOOR = Object.freeze(MAZE.flatMap((row, y) => [...row].flatMap((v, x) => v === '.' ? [cell(x, y)] : [])))
export const ORB_CELLS = Object.freeze([cell(1, 1), cell(19, 1), cell(1, 19), cell(19, 19)])
export const SPAWN = Object.freeze({ x: 10, y: 19 })
const HOMES = [{ x: 10, y: 10 }, { x: 4, y: 4 }, { x: 16, y: 16 }]

export interface Actor {
  /** The tile being left; progress is the fraction toward the adjacent tile. */
  x: number; y: number; dir: Direction | null; progress: number
}
export interface Voidling extends Actor { home: number; cooldown: number }
export type GameEvent =
  | { type: 'dust'; x: number; y: number; points: number }
  | { type: 'power'; x: number; y: number; points: number }
  | { type: 'capture'; x: number; y: number; points: number }
  | { type: 'hit'; x: number; y: number }
  | { type: 'clear'; points: number }
  | { type: 'over' }
export interface StardustState {
  seed: number; randomState: number; tick: number; score: number; lives: number; wave: number
  player: Actor; enemies: Voidling[]; queued: Direction | null
  dust: Set<number>; orbs: Set<number>; powerTicks: number; chain: number; collected: number
  invulnerableTicks: number; respawnTicks: number; wavePauseTicks: number; over: boolean
}

const actor = (x: number, y: number): Actor => ({ x, y, dir: null, progress: 0 })
function enemies(): Voidling[] { return HOMES.map((p, home) => ({ ...actor(p.x, p.y), home, cooldown: home * 35 })) }
function dust(): Set<number> { return new Set(FLOOR.filter(v => !ORB_CELLS.includes(v) && v !== cell(SPAWN.x, SPAWN.y))) }

export function createStardustState(seed = 0x435a4d43): StardustState {
  return {
    seed: seed >>> 0, randomState: seed >>> 0, tick: 0, score: 0, lives: 3, wave: 1,
    player: actor(SPAWN.x, SPAWN.y), enemies: enemies(), queued: null,
    dust: dust(), orbs: new Set(ORB_CELLS), powerTicks: 0, chain: 0, collected: 0,
    invulnerableTicks: 100, respawnTicks: 0, wavePauseTicks: 0, over: false,
  }
}

function random(s: StardustState): number {
  s.randomState = (s.randomState + 0x6d2b79f5) >>> 0
  let t = Math.imul(s.randomState ^ (s.randomState >>> 15), 1 | s.randomState)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export function actorPosition(a: Actor): { x: number; y: number } {
  const d = a.dir ? VECTOR[a.dir] : { x: 0, y: 0 }
  return { x: a.x + d.x * a.progress, y: a.y + d.y * a.progress }
}
function canMove(a: Actor, d: Direction): boolean {
  return walkable(a.x + VECTOR[d].x, a.y + VECTOR[d].y)
}
function reverse(a: Actor) {
  if (!a.dir) return
  if (a.progress > 0) {
    a.x += VECTOR[a.dir].x; a.y += VECTOR[a.dir].y; a.progress = 1 - a.progress
  }
  a.dir = OPPOSITE[a.dir]
}

/** Return true when entering a new tile. Speeds are capped below one tile/tick. */
function move(a: Actor, speed: number, choose: () => Direction | null): boolean {
  if (a.progress === 0) a.dir = choose()
  if (!a.dir) return false
  a.progress += speed / 60
  if (a.progress < 1 - 1e-9) return false
  a.x += VECTOR[a.dir].x; a.y += VECTOR[a.dir].y
  // Finish exactly on the center before choosing another direction next tick.
  a.progress = 0
  return true
}

/** Breadth-first distances keep chasing and fleeing inside the actual lanes. */
function distances(x: number, y: number): Int16Array {
  const out = new Int16Array(COLS * ROWS).fill(-1)
  if (!walkable(x, y)) return out
  const queue = [cell(x, y)]; out[queue[0]] = 0
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head], cx = current % COLS, cy = Math.floor(current / COLS)
    for (const d of DIRS) {
      const nx = cx + VECTOR[d].x, ny = cy + VECTOR[d].y, next = cell(nx, ny)
      if (walkable(nx, ny) && out[next] === -1) { out[next] = out[current] + 1; queue.push(next) }
    }
  }
  return out
}
function foeDirection(s: StardustState, foe: Voidling): Direction | null {
  let choices = DIRS.filter(d => canMove(foe, d))
  if (choices.length > 1 && foe.dir) choices = choices.filter(d => d !== OPPOSITE[foe.dir!])
  if (!choices.length) return null
  const p = s.player
  let target = { x: p.x, y: p.y }
  if (!s.powerTicks && foe.home === 1 && p.dir) {
    // Cyan scouts the next bridge; it never targets a wall.
    for (let i = 1; i <= 3; i++) {
      const x = p.x + VECTOR[p.dir].x * i, y = p.y + VECTOR[p.dir].y * i
      if (!walkable(x, y)) break
      target = { x, y }
    }
  }
  // The pink wanderer retreats to an orbital corner every few seconds.
  if (!s.powerTicks && foe.home === 2 && Math.floor(s.tick / 420) % 3 === 0) target = { x: 19, y: 1 }
  const dist = distances(target.x, target.y)
  const values = choices.map(d => dist[cell(foe.x + VECTOR[d].x, foe.y + VECTOR[d].y)])
  const best = s.powerTicks ? Math.max(...values) : Math.min(...values)
  choices = choices.filter((_, i) => values[i] === best)
  return choices[Math.floor(random(s) * choices.length)]
}

function collect(s: StardustState, events: GameEvent[]) {
  const { x, y } = s.player, at = cell(x, y)
  if (s.dust.delete(at)) {
    s.score += 10; s.collected++; events.push({ type: 'dust', x, y, points: 10 })
  }
  if (s.orbs.delete(at)) {
    s.score += 50; s.powerTicks = POWER_TICKS; s.chain = 0
    for (const foe of s.enemies) if (!foe.cooldown) reverse(foe)
    events.push({ type: 'power', x, y, points: 50 })
  }
}

function resetPositions(s: StardustState) {
  s.player = actor(SPAWN.x, SPAWN.y); s.enemies = enemies(); s.queued = null
  s.powerTicks = 0; s.chain = 0; s.invulnerableTicks = 100
}

/** Mutates only the supplied state. One call always means one 1/60-second tick. */
export function tickStardust(s: StardustState, input?: Direction): GameEvent[] {
  if (s.over) return []
  if (input) s.queued = input
  const events: GameEvent[] = []
  s.tick++
  if (s.tick >= RUN_TICKS) { s.over = true; return [{ type: 'over' }] }
  if (s.respawnTicks > 0) {
    s.respawnTicks--
    if (!s.respawnTicks) resetPositions(s)
    return events
  }
  if (s.wavePauseTicks > 0) { s.wavePauseTicks--; return events }
  if (s.powerTicks > 0) s.powerTicks--
  if (s.invulnerableTicks > 0) s.invulnerableTicks--

  // An opposite input reverses immediately, even between tile centers.
  if (s.queued && s.player.dir && s.queued === OPPOSITE[s.player.dir] && s.player.progress > 0) reverse(s.player)
  const entered = move(s.player, 5, () => {
    if (s.queued && canMove(s.player, s.queued)) return s.queued
    return s.player.dir && canMove(s.player, s.player.dir) ? s.player.dir : null
  })
  if (entered) collect(s, events)

  for (const foe of s.enemies) {
    if (foe.cooldown > 0) { foe.cooldown--; continue }
    const speed = (s.powerTicks ? 2.5 : Math.min(4.3, 3 + (s.wave - 1) * 0.3))
    move(foe, speed, () => foeDirection(s, foe))
  }
  const p = actorPosition(s.player)
  for (const foe of s.enemies) {
    if (foe.cooldown) continue
    const q = actorPosition(foe)
    if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 >= 0.48 ** 2) continue
    if (s.powerTicks) {
      s.chain++; const points = 200 * 2 ** Math.min(s.chain - 1, 3)
      s.score += points
      events.push({ type: 'capture', x: q.x, y: q.y, points })
      const home = HOMES[foe.home]
      Object.assign(foe, actor(home.x, home.y), { cooldown: 180 })
    } else if (!s.invulnerableTicks) {
      s.lives--; s.powerTicks = 0; s.chain = 0
      events.push({ type: 'hit', x: p.x, y: p.y })
      if (s.lives <= 0) { s.over = true; events.push({ type: 'over' }) }
      else s.respawnTicks = 54
      break
    }
  }
  if (!s.over && !s.respawnTicks && !s.dust.size && !s.orbs.size) {
    s.score += 500; s.wave++; s.dust = dust(); s.orbs = new Set(ORB_CELLS)
    resetPositions(s); s.wavePauseTicks = 60
    events.push({ type: 'clear', points: 500 })
  }
  return events
}
