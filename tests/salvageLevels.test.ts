import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CARGO_RADIUS, DAILY_RIG, LATCH, latchFar, EXTRA_AT, HAZARD_RADIUS, HULL, LANE, LEVELS, MAX_CHAIN, MAX_RATE, MAX_SCORE, MIN_FINISH_TICKS, MODULES, POINTS, TUG_RADIUS,
  createSalvageState, extras, layout, levelTicks, recorder, replay, rigFor, tickSalvage, timeLeft, upgraded, verify, type Rig, type SalvageEvent, type SalvageState,
} from '../src/arcade/games/salvageEngine'
import { verifyDaily } from '../src/arcade/games/salvageDaily'
import { SALVAGE_ID } from '../src/arcade/games/salvageDaily'
import { gameBoard } from '../src/lib/boards'
import type { ScoreTx } from '../src/lib/chain'
import { salvage } from '../src/arcade/games/salvage'
import { seedFor } from '../src/lib/daily'
import { gunner, slowHands } from './salvageBot'

/** Fly a Free Play run, noting each level as it begins. */
function chain(seed: number, pilot = gunner(60), rig: Rig = rigFor(0), until = LEVELS + 1) {
  const s = createSalvageState(seed, rig, true), rec = recorder(seed), levels: { tick: number; e: Extract<SalvageEvent, { type: 'level' }>; s: SalvageState }[] = []
  while (!s.over && s.level < until) { const i = pilot(s); rec.note(s, i); for (const e of tickSalvage(s, i)) if (e.type === 'level') levels.push({ tick: s.tick, e, s: structuredClone(s) }) }
  return { s, levels, run: rec.finish(s) }
}

test('each ferry across opens the next level, with the score, the hull and one more upgrade carried on', () => {
  const { s, levels } = chain(1, gunner(60), rigFor(0), 5)
  assert.deepEqual(levels.map(l => l.e.level), [2, 3, 4, 5])
  let paid = 0, began = 0
  for (const { tick, e, s: at } of levels) {
    paid += e.points; assert.equal(at.score, paid); assert.equal(at.banked, paid); assert.ok(e.points <= MAX_SCORE && e.points >= POINTS.ferry + MODULES * POINTS.module)
    assert.deepEqual({ tier: at.tier, fast: at.fast }, rigFor(e.level - 1))
    assert.equal(at.began, tick); assert.equal(timeLeft(at), levelTicks(e.level)); assert.ok(tick - began >= MIN_FINISH_TICKS); began = tick
    assert.equal(at.delivered, 0); assert.equal(at.towing, -1); assert.equal(at.ferry, 0); assert.equal(at.tug.z, 0); assert.ok(at.hull <= HULL)
    assert.ok(at.modules.every(m => m.state === 'adrift')); assert.equal(at.shots.length, 0)
  }
  assert.ok(s.score / (s.tick / 60) <= MAX_RATE)
})

test('an upgrade earned on the way is the one the next run starts with', () => {
  for (let n = 0; n < 5; n++) assert.deepEqual(upgraded(rigFor(n)), rigFor(n + 1))
})

test('a crossing patches one hit to the hull, and the bonus for an unhurt tug counts that level alone', () => {
  const s = createSalvageState(3, rigFor(0), true); s.hull = 1; s.hurt = 2; s.delivered = MODULES; s.score = 600; s.ferry = 299
  const [e] = tickSalvage(s) as Extract<SalvageEvent, { type: 'level' }>[]
  assert.deepEqual(e, { type: 'level', level: 2, points: 600 + POINTS.ferry, patched: true }); assert.equal(s.hull, 2); assert.equal(s.hurt, 0)
  s.delivered = MODULES; s.ferry = 299
  assert.equal((tickSalvage(s)[0] as { points: number }).points, POINTS.ferry + POINTS.clean, 'a level flown unhurt pays it in full'); assert.equal(s.hull, HULL)
})

test('level 1 is the Daily’s mission, and every later level is harder', () => {
  assert.deepEqual(layout(9, 1), layout(9))
  for (let l = 2; l <= LEVELS; l++) {
    assert.ok(levelTicks(l) <= levelTicks(l - 1) && levelTicks(l) >= 130 * 60); assert.ok(extras(l) > extras(l - 1) || extras(l) === 2 * EXTRA_AT.length * MODULES)
    for (let i = 0; i < 40; i++) {
      const lane = layout(i * 7919 + l, l), plain = lane.hazards.length - extras(l)
      assert.equal(lane.modules.length, MODULES); assert.equal(plain, 14, 'the same wreckage as always, less the practice rock')
      for (const h of lane.hazards.slice(plain)) {
        assert.ok(Math.abs(h.x) <= LANE.halfWidth && Math.abs(h.y) <= LANE.halfHeight + 5); assert.ok(h.z >= 0 && h.z < LANE.lap)
        // never on top of a satellite, or across a ring
        for (const m of lane.modules) assert.ok(Math.abs(m.z - h.z) > HAZARD_RADIUS[h.kind] + CARGO_RADIUS); for (const g of lane.gates) assert.ok(Math.abs(g.z - h.z) > 40)
      }
      // wreckage abreast always leaves room for the tug between, over, under or round it: never a wall across the lane
      for (const at of new Set(lane.hazards.slice(plain).map(h => h.z))) {
        const wall = lane.hazards.filter(h => h.z === at); let open = false
        for (let x = -32; x <= 32 && !open; x += 2) for (let y = -20; y <= 20 && !open; y += 2) open = wall.every(h => (h.x - x) ** 2 + (h.y - y) ** 2 > (HAZARD_RADIUS[h.kind] + TUG_RADIUS + CARGO_RADIUS) ** 2)
        assert.ok(open)
      }
    }
  }
})

test('the last level ends the run as a win, and no run pays more than the board allows', () => {
  const s = createSalvageState(3, rigFor(3), true); s.level = LEVELS; s.banked = s.score = (LEVELS - 1) * MAX_SCORE; s.delivered = MODULES; s.handling = MODULES * 150; s.score += MODULES * 300; s.ferry = 299
  const [e] = tickSalvage(s); assert.equal(e.type, 'over'); assert.equal(s.reason, 'ferry'); assert.equal(s.score, MAX_CHAIN)
})

test('a level’s clock ends the run on what it has earned', () => {
  const s = createSalvageState(5, rigFor(3), true); s.level = 4; s.banked = s.score = 5000; s.tick = 9000; s.began = 9001 - levelTicks(4)
  assert.equal(tickSalvage(s).at(-1)?.type, 'over'); assert.equal(s.reason, 'time'); assert.equal(s.score, 5000)
})

test('a whole Free Play run replays from its recording to the same end, whatever it started with', () => {
  for (const [seed, pilot, rig] of [[1, slowHands(24), rigFor(0)], [2, slowHands(20), rigFor(1)], [3, slowHands(20), rigFor(3)]] as const) {
    const { s, run } = chain(seed, pilot, rig)
    assert.equal(run.chain, true); assert.deepEqual({ tier: run.tier, fast: run.fast }, rig); assert.deepEqual(replay(run), s)
    assert.equal(verify(JSON.parse(JSON.stringify(run))).ok, true); assert.equal(verify({ ...run, score: run.score + 1 }).ok, false)
  }
})

test('a Free Play run can’t pass as a Daily one', () => {
  const day = 20811, seed = seedFor(SALVAGE_ID, day), s = createSalvageState(seed, DAILY_RIG, true), rec = recorder(seed, day), fly = gunner(60)
  while (s.level === 1) { const i = fly(s); rec.note(s, i); tickSalvage(s, i) }
  while (!s.over) { rec.note(s, {}); tickSalvage(s, {}) }
  const run = rec.finish(s); assert.equal(verifyDaily(run, day).ok, false); assert.equal(verify(run).ok, false)
  // nor is its score taken on the Daily's board, though the all-time board has it
  const post = (player: string, score: number, d?: number) => ({ txid: player, player, game: salvage.id, score, ms: 15 * 60_000, round: 1, time: 1, day: d, legacy: false }) as ScoreTx
  const posts = [post('A', 9000, day), post('B', 1700, day), post('C', 9000)]
  assert.deepEqual(gameBoard(salvage, posts, day).map(r => r.player), ['B']); assert.deepEqual(gameBoard(salvage, posts).map(r => r.player), ['C', 'B'])
})

test('latching at the prompt, then splitting the first leg’s rock, doesn’t throw the pieces into the load', () => {
  assert.equal(latchFar(0), 54); assert.equal(latchFar(0, 3), LATCH.far)
  for (const at of [45, 60, 85]) {
    let hits = 0
    for (let i = 0; i < 20; i++) {
      const s = createSalvageState(i * 7919 + 5, rigFor(3), true), lane = layout(s.seed, 4), fly = gunner(at)
      Object.assign(s, { level: 4, hazards: lane.hazards, gates: lane.gates }); s.modules.forEach((m, k) => Object.assign(m, lane.modules[k]))
      while (!s.over && s.delivered === 0 && s.tick < 3000) for (const e of tickSalvage(s, fly(s))) if (e.type === 'bump' && e.who === 'cargo' && e.kind === 'half') hits++
    }
    assert.ok(hits <= 1, `${hits} of 20 at ${at}`)
  }
})

test('no level opens on a hit: there are two seconds clear dead ahead', () => {
  for (const l of [2, 9, 12, 16, 20]) for (let i = 0; i < 300; i++) {
    const s = createSalvageState(i * 104729 + l, rigFor(3), true); s.hazards = layout(s.seed, l).hazards; s.level = l
    while (s.tick < 150) assert.ok(!tickSalvage(s).some(e => e.type === 'bump'), `level ${l}, lane ${i}, tick ${s.tick}`)
  }
})
