import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  COLS, FLOOR, ORB_CELLS, RUN_TICKS, TICK_MS, DIRS, VECTOR, SPAWN,
  cell, walkable, actorPosition, createStardustState, tickStardust,
  type Direction, type StardustState,
} from '../src/arcade/games/stardustRunEngine'

const advance = (s: StardustState, ticks: number, input?: Direction) => {
  const events = []
  for (let i = 0; i < ticks; i++) events.push(...tickStardust(s, i === 0 ? input : undefined))
  return events
}

test('every original orbital lane and pickup is reachable from the spawn', () => {
  const seen = new Set([cell(SPAWN.x, SPAWN.y)]), queue = [...seen]
  for (let i = 0; i < queue.length; i++) {
    const x = queue[i] % COLS, y = Math.floor(queue[i] / COLS)
    for (const d of DIRS) {
      const nx = x + VECTOR[d].x, ny = y + VECTOR[d].y, next = cell(nx, ny)
      if (walkable(nx, ny) && !seen.has(next)) { seen.add(next); queue.push(next) }
    }
  }
  assert.equal(seen.size, FLOOR.length)
  assert.ok(FLOOR.length > 180, 'enough paths for a three minute run')
  const s = createStardustState()
  for (const at of [...s.dust, ...s.orbs]) assert.ok(seen.has(at))
  assert.equal(s.dust.size + s.orbs.size, FLOOR.length - 1)
  assert.deepEqual([...s.orbs], ORB_CELLS)
})

test('the same seed and input ticks reproduce enemy choices, pickups, and collisions', () => {
  const a = createStardustState(3739851986), b = createStardustState(3739851986)
  const inputs: Direction[] = ['left', 'up', 'right', 'down', 'up', 'left', 'down', 'right']
  for (let t = 0; t < 6000; t++) {
    const input = t % 113 === 0 ? inputs[Math.floor(t / 113) % inputs.length] : undefined
    assert.deepEqual(tickStardust(a, input), tickStardust(b, input))
  }
  assert.deepEqual(a, b)
  assert.ok(a.collected > 0)
})

test('queued turns wait for a junction and movement remains inside walkable lanes', () => {
  const s = createStardustState(); s.enemies = []
  advance(s, 3, 'left')
  assert.ok(actorPosition(s.player).x < SPAWN.x)
  advance(s, 9, 'up') // Up is blocked here; continue left toward the bridge at x6.
  assert.equal(s.player.x, 9)
  assert.equal(s.player.dir, 'left')
  advance(s, 36)
  assert.equal(s.player.x, 6)
  advance(s, 12)
  assert.equal(s.player.y, 18, 'queued up turns automatically on reaching the bridge')
  for (let t = 0; t < 500; t++) {
    tickStardust(s, t % 40 === 0 ? DIRS[Math.floor(t / 40) % 4] : undefined)
    assert.ok(walkable(s.player.x, s.player.y))
    if (s.player.dir && s.player.progress > 0) assert.ok(walkable(s.player.x + VECTOR[s.player.dir].x, s.player.y + VECTOR[s.player.dir].y))
  }
})

test('an opposite input reverses smoothly between tile centers', () => {
  const s = createStardustState(); s.enemies = []
  advance(s, 3, 'left')
  const before = actorPosition(s.player)
  tickStardust(s, 'right')
  const after = actorPosition(s.player)
  assert.ok(after.x > before.x)
  assert.ok(Math.abs(after.x - before.x - 5 / 60) < 1e-8)
})

test('stardust scores once; Supernova powers the runner and reverses voidlings', () => {
  const s = createStardustState(); s.enemies = []
  s.player = { x: 2, y: 1, dir: null, progress: 0 }
  advance(s, 12, 'right')
  assert.equal(s.score, 10); assert.equal(s.dust.has(cell(3, 1)), false)
  advance(s, 12, 'left'); advance(s, 12, 'right')
  assert.equal(s.score, 20, 'returning through the same tile does not score again')

  s.player = { x: 1, y: 2, dir: null, progress: 0 }; s.queued = null
  s.enemies = [{ x: 10, y: 1, dir: 'right', progress: 0.5, home: 0, cooldown: 0 }]
  const events = advance(s, 12, 'up')
  assert.ok(events.some(e => e.type === 'power'))
  assert.equal(s.orbs.has(cell(1, 1)), false)
  assert.ok(s.powerTicks > 350)
  assert.equal(s.enemies[0].dir, 'left')
})

test('contact loses one life, grants a safe respawn, and the third hit ends the run', () => {
  const s = createStardustState()
  const hit = () => {
    s.invulnerableTicks = 0
    s.player = { x: 10, y: 19, dir: null, progress: 0 }; s.queued = null
    s.enemies = [{ x: 10, y: 19, dir: null, progress: 0, home: 0, cooldown: 0 }]
    return tickStardust(s)
  }
  assert.ok(hit().some(e => e.type === 'hit')); assert.equal(s.lives, 2)
  advance(s, 20); assert.equal(s.lives, 2, 'collision cannot consume lives during respawn')
  advance(s, 34)
  assert.deepEqual(actorPosition(s.player), SPAWN)
  assert.ok(s.invulnerableTicks > 0)
  assert.ok(hit().some(e => e.type === 'hit')); assert.equal(s.lives, 1)
  advance(s, 54)
  assert.ok(hit().some(e => e.type === 'over')); assert.equal(s.lives, 0); assert.equal(s.over, true)
  const atEnd = structuredClone(s); advance(s, 50); assert.deepEqual(s, atEnd)
})

test('Supernova captures a voidling without losing a life and awards the chain', () => {
  const s = createStardustState(); s.powerTicks = 300; s.invulnerableTicks = 0
  s.enemies = [0, 1].map(home => ({ x: SPAWN.x, y: SPAWN.y, dir: null, progress: 0, home, cooldown: 0 }))
  const events = tickStardust(s)
  assert.equal(events.filter(e => e.type === 'capture').length, 2)
  assert.equal(s.score, 600); assert.equal(s.lives, 3); assert.equal(s.chain, 2)
  assert.ok(s.enemies.every(e => e.cooldown === 180))
})

test('clearing a maze awards a bonus and resets positions without resetting run time', () => {
  const s = createStardustState(); s.enemies = []
  s.player = { x: 2, y: 1, dir: null, progress: 0 }
  s.dust = new Set([cell(3, 1)]); s.orbs.clear()
  const events = advance(s, 12, 'right')
  assert.ok(events.some(e => e.type === 'clear'))
  assert.equal(s.wave, 2); assert.equal(s.score, 510); assert.equal(s.tick, 12)
  assert.ok(s.dust.size > 100); assert.equal(s.orbs.size, 4)
  assert.deepEqual(actorPosition(s.player), SPAWN)
})

test('a run ends exactly at 180 seconds of simulation and restart is fresh', () => {
  const s = createStardustState(42); s.enemies = []
  advance(s, RUN_TICKS - 1)
  assert.equal(s.over, false)
  assert.deepEqual(tickStardust(s), [{ type: 'over' }])
  assert.equal(Math.round(s.tick * TICK_MS), 180000)
  const restarted = createStardustState(42)
  assert.equal(restarted.tick, 0); assert.equal(restarted.score, 0); assert.equal(restarted.lives, 3)
  assert.equal(restarted.powerTicks, 0); assert.deepEqual(restarted, createStardustState(42))
})
