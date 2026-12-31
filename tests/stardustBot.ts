/** A careful bot for Infinity Maze, used by the tests and for tuning the ladder by simulation.
 * A tile is safe when the reaper can get there clearly before any hunting voidling can. At each tile
 * the bot takes the shortest safe way to the nearest star (or to a turned voidling while Supernova
 * lasts); with no safe way to one, it heads for the side with the most safe room. */
import { BOARDS, COLS, DIRS, OPPOSITE, ROWS, VECTOR, actorPosition, cell, continueRun, createStardustState, levelSpec, tickStardust, type Direction, type StardustState } from '../src/arcade/games/stardustRunEngine'
import { isFloor, step, type Board } from '../src/arcade/games/stardustRunBoards'

/** Steps from a tile to every other; `behind` is a tile it can't step back into first (voidlings never turn back). */
function steps(b: Board, x: number, y: number, behind = -1): Int16Array {
  const out = new Int16Array(COLS * ROWS).fill(-1)
  const queue = [cell(x, y)]; out[queue[0]] = 0
  if (behind >= 0) out[behind] = 32000
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i]
    for (const d of DIRS) {
      const n = step(b, at % COLS, Math.floor(at / COLS), VECTOR[d].x, VECTOR[d].y)
      if (n && isFloor(b, n.x, n.y) && out[cell(n.x, n.y)] === -1) { out[cell(n.x, n.y)] = out[at] + 1; queue.push(cell(n.x, n.y)) }
    }
  }
  return out
}

export function botDirection(s: StardustState, margin = 0.35): Direction | undefined {
  const b = BOARDS[s.board], spec = levelSpec(s.level)
  // plan from the tile the reaper is about to reach, as a player presses a turn early
  const ahead = s.player.dir && s.player.progress > 0 ? step(b, s.player.x, s.player.y, VECTOR[s.player.dir].x, VECTOR[s.player.dir].y) : null
  const p = ahead ?? s.player
  const hunters = s.foes.filter(f => f.mode === 'out' && !f.scared).map(f => {
    // a voidling is committed to the tile it's heading for, and won't come back the way it came
    const to = f.dir && f.progress > 0 ? step(b, f.x, f.y, VECTOR[f.dir].x, VECTOR[f.dir].y)! : f
    const from = f.dir && f.progress > 0 ? cell(f.x, f.y) : -1
    const h = steps(b, to.x, to.y, from)
    if (from >= 0) h[from] = h[cell(to.x, to.y)] + 1 + Math.round((1 - f.progress))
    return h
  })
  // also the pen's door: a voidling may step out of it at any moment
  if (s.foes.some(f => f.mode === 'leaving' || f.mode === 'pen')) hunters.push(steps(b, 13, 11))
  const foeTime = (at: number) => Math.min(...hunters.map(h => h[at] < 0 ? Infinity : h[at] / (spec.foeSpeed + 0.5)), Infinity)
  const prey = new Set(s.frightTicks > 45 ? s.foes.filter(f => f.scared && f.mode === 'out').map(f => {
    const q = actorPosition(f); return cell((Math.round(q.x) + COLS) % COLS, Math.round(q.y))
  }) : [])
  const goal = (at: number) => prey.size ? prey.has(at) : s.dust.has(at) || s.orbs.has(at)
  let best: Direction | undefined, bestD = Infinity, roomiest: Direction | undefined, room = -1
  let boldest: Direction | undefined, lead = -Infinity
  const safe = (at: number, d: number) => d / spec.playerSpeed + margin < foeTime(at)
  // Planning from the tile ahead, turning back is only for when every way on is unsafe; without this the
  // bot would flip between two tiles, each plan undoing the last.
  const back = ahead && s.player.dir ? OPPOSITE[s.player.dir] : null
  for (const first of [...DIRS.filter(d => d !== back), ...(back ? [back] : [])]) {
    if (first === back && (best || roomiest)) break
    const n0 = step(b, p.x, p.y, VECTOR[first].x, VECTOR[first].y)
    if (!n0 || !isFloor(b, n0.x, n0.y)) continue
    // with no safe way at all, the step that keeps the biggest lead on the voidlings
    const edge = foeTime(cell(n0.x, n0.y)) - 1 / spec.playerSpeed
    if (edge > lead || (edge === lead && first === s.player.dir)) { lead = edge; boldest = first }
    if (!safe(cell(n0.x, n0.y), 1)) continue
    const seen = new Set([cell(p.x, p.y), cell(n0.x, n0.y)]), queue: [number, number][] = [[cell(n0.x, n0.y), 1]]
    let found = Infinity
    for (let i = 0; i < queue.length; i++) {
      const [at, d] = queue[i]
      if (found === Infinity && goal(at)) found = d
      for (const dir of DIRS) {
        const n = step(b, at % COLS, Math.floor(at / COLS), VECTOR[dir].x, VECTOR[dir].y)
        if (n && isFloor(b, n.x, n.y) && !seen.has(cell(n.x, n.y)) && safe(cell(n.x, n.y), d + 1)) { seen.add(cell(n.x, n.y)); queue.push([cell(n.x, n.y), d + 1]) }
      }
    }
    // keep going the same way on a tie, so the bot doesn't dither
    if (found < bestD || (found === bestD && first === s.player.dir)) { best = first; bestD = found }
    if (queue.length > room || (queue.length === room && first === s.player.dir)) { room = queue.length; roomiest = first }
  }
  return best ?? roomiest ?? boldest
}

/** Plays a whole run (or up to maxTicks) and returns the final state. */
export function playRun(seed: number, maxTicks = 60 * 60 * 40, margin = 0.35): StardustState {
  const s = createStardustState(seed)
  for (let t = 0; t < maxTicks && !s.over; t++) {
    if (s.phase === 'card') continueRun(s)
    const input = s.phase === 'play' && t % 2 === 0 ? botDirection(s, margin) : undefined
    tickStardust(s, input)
  }
  return s
}
