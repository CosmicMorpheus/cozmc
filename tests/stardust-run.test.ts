import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  BOARDS, COLS, ROWS, DIRS, VECTOR, LADDER, PEAK, FOES, ITEMS, POINTS, MAX_RATE, TICK_MS,
  DEAL_TICKS, CARD_LOCK_TICKS, CLEAR_TICKS, DYING_TICKS, RESPAWN_TICKS, BONUS_TICKS, EXTRA_LIFE_AT, LIFE_BACK_EVERY,
  cell, actorPosition, continueRun, createStardustState, foeTarget, levelSeed, levelSpec, speedBonus, tickStardust,
  type Direction, type StardustState, type Voidling,
} from '../src/arcade/games/stardustRunEngine'
import { BONUS_SPOT, DOOR, EXIT, STARTS, isFloor, isPen, step, tileAt } from '../src/arcade/games/stardustRunBoards'
import { plausible } from '../src/arcade/types'
import { stardustRun, MAZE_LEVELS_FROM } from '../src/arcade/games/stardustRun'
import { botDirection } from './stardustBot'

const advance = (s: StardustState, ticks: number, input?: Direction) => {
  const events = []
  for (let i = 0; i < ticks; i++) events.push(...tickStardust(s, i === 0 ? input : undefined))
  return events
}
/** A state in play on level 1, with no voidlings unless given. */
function playing(seed = 1, foes: Voidling[] = []): StardustState {
  const s = createStardustState(seed)
  continueRun(s)
  s.foes = foes
  return s
}
const foe = (id: number, x: number, y: number, extra: Partial<Voidling> = {}): Voidling =>
  ({ id, x, y, dir: null, progress: 0, mode: 'out', scared: false, ...extra })

/* ---------- boards ---------- */

for (const b of BOARDS) {
  test(`board ${b.name}: symmetric, no dead ends, no open blocks, all reachable`, () => {
    assert.equal(b.rows.length, ROWS)
    for (const row of b.rows) { assert.equal(row.length, COLS); assert.equal(row, [...row].reverse().join('')) }
    const floor: number[] = []
    for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) if (isFloor(b, x, y)) floor.push(cell(x, y))
    for (const at of floor) {
      const x = at % COLS, y = Math.floor(at / COLS)
      const ways = DIRS.filter(d => { const n = step(b, x, y, VECTOR[d].x, VECTOR[d].y); return n && isFloor(b, n.x, n.y) })
      assert.ok(ways.length >= 2, `dead end at ${x},${y}`)
      if (x < COLS - 1 && y < ROWS - 1) assert.ok(!(isFloor(b, x + 1, y) && isFloor(b, x, y + 1) && isFloor(b, x + 1, y + 1)), `open 2x2 at ${x},${y}`)
    }
    const seen = new Set([cell(b.spawn.x, b.spawn.y)]), queue = [...seen]
    for (let i = 0; i < queue.length; i++) {
      const x = queue[i] % COLS, y = Math.floor(queue[i] / COLS)
      for (const d of DIRS) {
        const n = step(b, x, y, VECTOR[d].x, VECTOR[d].y)
        if (n && isFloor(b, n.x, n.y) && !seen.has(cell(n.x, n.y))) { seen.add(cell(n.x, n.y)); queue.push(cell(n.x, n.y)) }
      }
    }
    assert.equal(seen.size, floor.length)
    assert.equal(b.orbs.length, 4)
    assert.ok(b.dust.length > 200, 'plenty of stardust')
    // the shared pen, its door, the exit above it, the bonus spot below, and a tunnel on row 14
    assert.equal(tileAt(b, DOOR.x, DOOR.y), '=')
    assert.ok(isFloor(b, EXIT.x, EXIT.y) && isFloor(b, BONUS_SPOT.x, BONUS_SPOT.y))
    for (const p of STARTS.slice(1)) assert.ok(isPen(b, p.x, p.y))
    assert.ok(b.wraps.has(14))
    assert.ok(b.homeward[cell(b.spawn.x, b.spawn.y)] > 0)
  })
}

/* ---------- determinism ---------- */

test('the same seed and inputs replay the same run, level by level', () => {
  const run = (seed: number) => {
    const s = createStardustState(seed), log: unknown[] = []
    for (let t = 0; t < 9000 && !s.over; t++) {
      if (s.phase === 'card' || s.phase === 'deal') continueRun(s)
      log.push(tickStardust(s, s.phase === 'play' && t % 2 === 0 ? botDirection(s) : undefined))
    }
    return { s, log }
  }
  const a = run(3739851986), b = run(3739851986)
  assert.deepEqual(a.log, b.log)
  assert.deepEqual(a.s, b.s)
  assert.ok(a.s.collected > 0)
  assert.notDeepEqual(run(42).log, a.log)
})

test('each level has its own seed from the run seed and the level number', () => {
  assert.equal(levelSeed(7, 3), levelSeed(7, 3))
  assert.notEqual(levelSeed(7, 3), levelSeed(7, 4))
  assert.notEqual(levelSeed(7, 3), levelSeed(8, 3))
  assert.equal(createStardustState(7).randomState, levelSeed(7, 1))
})

/* ---------- the deal, the clock, movement ---------- */

test('a run opens with the level 1 deal; the clock counts only play', () => {
  const s = createStardustState(1)
  assert.equal(s.phase, 'deal'); assert.equal(s.level, 1); assert.equal(s.lives, 3)
  advance(s, DEAL_TICKS - 1)
  assert.equal(s.phase, 'deal'); assert.equal(s.playTicks, 0)
  assert.ok(advance(s, 1).some(e => e.type === 'ready'))
  assert.equal(s.phase, 'play')
  advance(s, 60)
  assert.equal(s.playTicks, 60)
  const t = createStardustState(1)
  assert.ok(continueRun(t)?.some(e => e.type === 'ready'), 'Enter or a tap skips the deal')
  assert.equal(t.phase, 'play')
})

test('a queued turn waits for an opening; the reaper starts heading left', () => {
  const s = playing()
  const start = { ...s.player }
  advance(s, 10)
  assert.ok(actorPosition(s.player).x < start.x, 'heads left on its own')
  advance(s, 1, 'up')
  for (let t = 0; t < 400; t++) {
    tickStardust(s)
    assert.ok(isFloor(BOARDS[s.board], s.player.x, s.player.y))
    if (s.player.dir === 'up') break
  }
  assert.equal(s.player.dir, 'up', 'turned up at the first opening')
  assert.ok(isFloor(BOARDS[s.board], s.player.x, s.player.y - 1) || s.player.progress > 0)
})

test('an opposite input turns the reaper at once, between tiles', () => {
  const s = playing()
  advance(s, 3)
  const before = actorPosition(s.player)
  tickStardust(s, 'right')
  const after = actorPosition(s.player)
  assert.equal(s.player.dir, 'right')
  assert.ok(after.x > before.x)
})

test('walking off a tunnel comes in on the far side', () => {
  const s = playing()
  s.player = { x: 1, y: 14, dir: 'left', progress: 0, facing: 'left', stall: 0 }; s.queued = 'left'
  advance(s, 30)
  assert.ok(s.player.x > COLS / 2, `came through to x ${s.player.x}`)
  assert.equal(s.player.y, 14)
})

/* ---------- stardust, orbs, voidlings ---------- */

test('stardust scores once, and eating it costs the reaper a tick', () => {
  const s = playing()
  s.player = { x: 2, y: 1, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = 'right'
  const events = advance(s, 10)
  assert.ok(events.some(e => e.type === 'dust'))
  assert.equal(s.dust.has(cell(3, 1)), false)
  const score = s.score
  s.player = { x: 3, y: 1, dir: null, progress: 0, facing: 'left', stall: 0 }; s.queued = 'left'
  advance(s, 9); s.queued = 'right'; advance(s, 9)
  assert.equal(s.score, score + POINTS.dust, 'only the new tile at x 2 scored')
  // the stall: with dust ahead the reaper covers less ground than on bare floor
  const a = playing(), bare = playing()
  bare.dust.clear()
  advance(a, 60); advance(bare, 60)
  assert.ok(actorPosition(a.player).x > actorPosition(bare.player).x, 'dust slowed the reaper')
})

test('a gold orb turns every voidling, reverses those outside, and sets the timer', () => {
  const s = playing(1, [foe(0, 10, 1, { dir: 'right', progress: .5 }), foe(1, 13, 14, { mode: 'pen' })])
  s.player = { x: 1, y: 2, dir: null, progress: 0, facing: 'down', stall: 0 }; s.queued = 'down'
  const events = advance(s, 12)
  assert.ok(events.some(e => e.type === 'power'))
  assert.equal(s.orbs.has(cell(1, 3)), false, 'the orb at 1,3 is gone')
  assert.ok(s.frightTicks > 0 && s.frightTicks <= levelSpec(1).frightSeconds * 60)
  assert.ok(s.foes.every(f => f.scared))
  assert.equal(s.foes[0].dir, 'left')
})

test('turned voidlings are caught for 200, 400, 800, 1600, then fly home and come out hunting', () => {
  const s = playing(1, [0, 1, 2, 3].map(id => foe(id, 13, 20, { scared: true })))
  s.frightTicks = 300; s.player = { x: 13, y: 20, dir: null, progress: 0, facing: 'left', stall: 0 }; s.queued = null
  const events = tickStardust(s)
  assert.deepEqual(events.filter(e => e.type === 'capture').map(e => (e as { points: number }).points), [200, 400, 800, 1600])
  assert.equal(s.score, 3000); assert.equal(s.lives, 3)
  assert.ok(s.foes.every(f => f.mode === 'eyes' && !f.scared))
  assert.ok(s.freezeTicks > 0, 'the catch pauses play for a moment')
  s.player = { x: 1, y: 1, dir: null, progress: 0, facing: 'left', stall: 0 }
  const seen = new Set<string>()
  for (let t = 0; t < 600; t++) { tickStardust(s); seen.add(s.foes[0].mode) }
  assert.ok(seen.has('entering') && seen.has('leaving'), 'eyes went into the pen and back out')
  assert.equal(s.foes[0].mode, 'out'); assert.equal(s.foes[0].scared, false)
})

test('a hunting voidling costs a life; the last life ends the run', () => {
  const s = playing()
  const hit = () => {
    s.foes = [foe(0, s.player.x, s.player.y)]
    return tickStardust(s)
  }
  assert.ok(hit().some(e => e.type === 'hit')); assert.equal(s.lives, 2); assert.equal(s.phase, 'dying')
  const playBefore = s.playTicks
  advance(s, DYING_TICKS)
  assert.equal(s.phase, 'deal', 'a fresh deal after the fall')
  assert.equal(s.playTicks - playBefore, DYING_TICKS, 'the fall counts as play; the deal does not')
  assert.deepEqual({ x: s.player.x, y: s.player.y }, BOARDS[s.board].spawn)
  assert.equal(s.foes.length, levelSpec(1).foes)
  advance(s, RESPAWN_TICKS)
  assert.equal(s.phase, 'play')
  hit(); advance(s, DYING_TICKS + RESPAWN_TICKS)
  hit(); const end = advance(s, DYING_TICKS)
  assert.ok(end.some(e => e.type === 'over')); assert.equal(s.lives, 0); assert.equal(s.over, true)
  const frozen = structuredClone(s); advance(s, 50); assert.deepEqual(s, frozen)
})

test('voidlings scatter to their corners, then chase, each in its own way', () => {
  const s = playing(1, [foe(0, 5, 4), foe(1, 21, 4), foe(2, 9, 23), foe(3, 1, 1)])
  s.player = { x: 13, y: 20, dir: 'left', progress: 0, facing: 'left', stall: 0 }
  assert.deepEqual(foeTarget(s, s.foes[0]), FOES[0].corner, 'the first wave scatters')
  s.wave = 1
  assert.deepEqual(foeTarget(s, s.foes[0]), { x: 13, y: 20 }, 'Nova goes straight for the reaper')
  assert.deepEqual(foeTarget(s, s.foes[1]), { x: 9, y: 20 }, 'Wisp aims four tiles ahead')
  assert.deepEqual(foeTarget(s, s.foes[2]), { x: 11 * 2 - 5, y: 20 * 2 - 4 }, 'Flux doubles the line from Nova through two tiles ahead')
  assert.deepEqual(foeTarget(s, s.foes[3]), { x: 13, y: 20 }, 'Umbra hunts from afar…')
  s.foes[3].x = 10; s.foes[3].y = 20
  assert.deepEqual(foeTarget(s, s.foes[3]), FOES[3].corner, '…and backs off up close')
  // Nova's rush: on level 4 it chases through scatter once 20 stars are left
  const r = playing(1, [foe(0, 5, 4)]); r.level = 4; r.wave = 0
  r.dust = new Set([...r.dust].slice(0, 20))
  assert.deepEqual(foeTarget(r, r.foes[0]), { x: r.player.x, y: r.player.y })
})

test('outside the pen, voidlings stay on the floor and only turn back when the waves change', () => {
  const s = createStardustState(9)
  let reversals = 0, waveChanges = 0
  for (let t = 0; t < 60 * 90 && !s.over; t++) {
    if (s.phase === 'card' || s.phase === 'deal') continueRun(s)
    const before = s.foes.map(f => ({ dir: f.dir, mode: f.mode, scared: f.scared }))
    const events = tickStardust(s, t % 2 === 0 ? botDirection(s) : undefined)
    if (events.some(e => e.type === 'wave' || e.type === 'power')) { waveChanges++; continue }
    s.foes.forEach((f, i) => {
      if (f.mode === 'out') assert.ok(isFloor(BOARDS[s.board], f.x, f.y), 'never inside the walls or the pen')
      const was = before[i]
      if (was && was.mode === 'out' && f.mode === 'out' && was.dir && f.dir && VECTOR[was.dir].x === -VECTOR[f.dir].x && VECTOR[was.dir].y === -VECTOR[f.dir].y && !f.scared) reversals++
    })
  }
  assert.equal(reversals, 0)
  assert.ok(waveChanges > 0)
})

/* ---------- bonus items and lives ---------- */

test('a bonus item shows twice a level under the pen, and scores once', () => {
  const s = playing()
  const b = BOARDS[s.board], first = Math.round(b.dust.length * .3)
  s.eaten = first - 1
  s.player = { x: 2, y: 1, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = 'right'
  const shown = advance(s, 10)
  assert.ok(shown.some(e => e.type === 'item-show'))
  assert.equal(s.item?.kind, levelSpec(1).item)
  s.player = { x: BONUS_SPOT.x - 1, y: BONUS_SPOT.y, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = 'right'
  const score = s.score
  const got = advance(s, 10)
  assert.ok(got.some(e => e.type === 'item'))
  assert.equal(s.score, score + ITEMS[0].points); assert.equal(s.item, null); assert.deepEqual(s.items, [0])
  s.item = { kind: 0, ticks: BONUS_TICKS }
  s.player = { x: 1, y: 1, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = null
  assert.ok(advance(s, BONUS_TICKS).some(e => e.type === 'item-gone'))
})

test('one extra life at 10,000 points', () => {
  const s = playing()
  s.score = EXTRA_LIFE_AT - 10
  s.player = { x: 2, y: 1, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = 'right'
  assert.ok(advance(s, 10).some(e => e.type === 'life'))
  assert.equal(s.lives, 4)
  s.score = EXTRA_LIFE_AT * 3
  advance(s, 30)
  assert.equal(s.lives, 4, 'only once')
})

/* ---------- levels ---------- */

function clearNow(s: StardustState) {
  s.dust = new Set([cell(3, 1)]); s.orbs.clear()
  s.player = { x: 2, y: 1, dir: null, progress: 0, facing: 'right', stall: 0 }; s.queued = 'right'
  for (let t = 0; t < 20 && s.phase === 'play'; t++) tickStardust(s)
}

test('clearing a level scores its bonuses, shows the card, and deals the next level on a tap', () => {
  const s = playing(5)
  advance(s, 600)
  const levelTicks = s.levelTicks, before = s.score
  clearNow(s)
  assert.equal(s.phase, 'clear')
  const t = s.lastTally!
  assert.equal(t.levelBonus, POINTS.level)
  assert.equal(t.speedBonus, speedBonus(s.levelTicks))
  assert.ok(s.levelTicks > levelTicks && t.speedBonus < POINTS.speed)
  assert.equal(s.score, before + POINTS.dust + t.levelBonus + t.speedBonus)
  const play = s.playTicks
  advance(s, CLEAR_TICKS)
  assert.equal(s.phase, 'card')
  assert.equal(continueRun(s), null, 'a stray tap can’t skip the card')
  advance(s, CARD_LOCK_TICKS + 500)
  assert.equal(s.playTicks, play, 'the clock stops for the flash and the card')
  assert.ok(continueRun(s)?.some(e => e.type === 'level'))
  assert.equal(s.level, 2); assert.equal(s.phase, 'deal'); assert.equal(s.levelsCleared, 1)
  assert.equal(s.dust.size, BOARDS[levelSpec(2).board].dust.length)
  assert.equal(s.randomState, levelSeed(5, 2))
})

test('the speed bonus loses a point every tenth of a second and is gone at three minutes', () => {
  assert.equal(speedBonus(0), 1800); assert.equal(speedBonus(6), 1799); assert.equal(speedBonus(60 * 60), 1200)
  assert.equal(speedBonus(180 * 60), 0); assert.equal(speedBonus(999_999), 0)
})

test('the ladder never gives back what the player learned to fear, then the peak repeats', () => {
  assert.equal(LADDER.length, 10)
  for (let i = 1; i < LADDER.length; i++) {
    const a = LADDER[i - 1], b = LADDER[i]
    assert.ok(b.foes >= a.foes, `voidlings at level ${i + 1}`)
    assert.ok(b.foeSpeed >= a.foeSpeed, `speed at level ${i + 1}`)
    assert.ok(b.frightSeconds <= a.frightSeconds, `Supernova at level ${i + 1}`)
    assert.ok(b.rush >= a.rush, `rush at level ${i + 1}`)
    assert.ok(b.playerSpeed > b.foeSpeed, 'the reaper outruns a voidling that isn’t rushing')
    assert.ok(b.note.length > 10)
  }
  assert.ok(LADDER[0].foes === 3 && LADDER[0].board === 0, 'level 1 teaches')
  const last = LADDER[LADDER.length - 1]
  assert.ok(PEAK.foes >= last.foes && PEAK.foeSpeed >= last.foeSpeed && PEAK.frightSeconds <= last.frightSeconds)
  assert.deepEqual([11, 12, 13, 14, 15].map(l => levelSpec(l).board), [0, 1, 2, 3, 0], 'the boards take turns')
  assert.ok(levelSpec(30).frightSeconds > 0, 'the peak stays fair: Supernova still works')
})

test('a run climbs through the ladder into the peak; every fourth level gives a life back', () => {
  const s = createStardustState(11)
  s.lives = 2; s.extraLife = true   // keep the 10,000-point life out of it
  const boards: number[] = []
  for (let t = 0; t < 60 * 60 * 12 && s.level < 12; t++) {
    if (s.phase === 'deal') { s.foes = []; continueRun(s); boards.push(s.board) }
    if (s.phase === 'card') { assert.equal(s.lastTally!.lifeBack, s.levelsCleared === LIFE_BACK_EVERY, `level ${s.level}`); continueRun(s) }
    tickStardust(s, s.phase === 'play' && t % 3 === 0 ? botDirection(s) : undefined)
  }
  assert.equal(s.level, 12)
  assert.deepEqual([...boards, s.board], [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 0, 1])
  assert.equal(s.lives, 3, 'a life came back after the fourth level (and none past three)')
  assert.ok(s.collected > 2000)
})

/* ---------- the leaderboard's limits ---------- */

test('no level can score faster than the game’s maxPerSecond, and real runs pass plausible()', () => {
  assert.ok(MAX_RATE <= stardustRun.maxPerSecond, `MAX_RATE ${MAX_RATE.toFixed(0)}`)
  const s = createStardustState(2)
  for (let t = 0; t < 60 * 60 * 3 && !s.over; t++) {
    if (s.phase === 'card' || s.phase === 'deal') continueRun(s)
    tickStardust(s, s.phase === 'play' && t % 2 === 0 ? botDirection(s) : undefined)
    if (t % 600 === 0) assert.ok(plausible(stardustRun, s.score, s.playTicks * TICK_MS), `score ${s.score} at ${s.playTicks} ticks`)
  }
  // a burst at the start: an orb and four voidlings in the first seconds still passes
  assert.ok(plausible(stardustRun, 3000 + 50 + 200, 4000))
  assert.ok(!plausible(stardustRun, stardustRun.maxScore + 1, 1e9))
})

test('scores posted before the new rules keep the old limits', () => {
  const switchAt = Date.parse(`${MAZE_LEVELS_FROM}T00:00:00Z`) / 1000
  // 60,000 in 60 s: fine now, too fast for the old three-minute game
  assert.ok(plausible(stardustRun, 60_000, 60_000, switchAt))
  assert.ok(plausible(stardustRun, 60_000, 60_000))
  assert.ok(!plausible(stardustRun, 60_000, 60_000, switchAt - 1))
  assert.ok(!plausible(stardustRun, 80_000, 1e9, switchAt - 1), 'the old 75,000 ceiling')
  assert.ok(plausible(stardustRun, 70_000, 180_000, switchAt - 1))
})
