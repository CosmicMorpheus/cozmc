/* Belt Breaker (working title), the asteroid shooter being built (docs/asteroid-game/PLAN.md): its rules engine,
   its score limits, and the switch that keeps it out of ordinary builds. `npm test`. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  W, H, HEADINGS, UP, COS, SIN, ZONES, WAVES_PER_ZONE, LOOP_CAP, SPEED_CAP, ROCK_POINTS, ROCK_RADIUS, HUNTERS, HOLE, HOLE_GRACE_TICKS,
  START_LIVES, MAX_LIVES, EXTRA_LIFE_EVERY, RESPAWN_TICKS, SAFE_TICKS, OVER_TICKS, START_CELLS, SHIELD_TICKS, WIDE_TICKS,
  INTRO_TICKS, CLEAR_TICKS, CLEAR_BONUS, ZONE_BONUS, CHAIN_TICKS, CHAIN_STEP, MAX_MULT, STALL_TICKS, PICKUP_AT, MAX_RATE, TICK_MS,
  createBeltState, draw, headingTo, hunterAt, maxWavePoints, minWaveTicks, mix, multiplierFor, rockHp, rockPieces, rockTree,
  spawnPoint, tickBelt, waveProgress, waveSpec,
  type BeltEvent, type BeltState, type Input, type Pickup, type PickupKind, type Rock, type RockKind, type RockSize,
} from '../src/arcade/games/beltBreakerEngine'
import { beltBreaker, MAX_PER_SECOND } from '../src/arcade/games/beltBreaker'
import { GAMES, IN_THE_WORKS } from '../src/arcade/games'
import { plausible } from '../src/arcade/types'
import { DAILY_PRIZES } from '../src/config'
import { rng } from '../src/lib/daily'
import { gamesInTheWorks, LIVE_SITE_ID } from '../vite.config'
import { botInput } from './beltBot'

const run = (s: BeltState, ticks: number, input: Input | ((s: BeltState) => Input) = {}) => {
  const events: BeltEvent[] = []
  for (let i = 0; i < ticks && !s.over; i++) events.push(...tickBelt(s, typeof input === 'function' ? input(s) : input))
  return events
}
let serial = 1
const rock = (kind: RockKind, size: RockSize, x: number, y: number, vx = 0, vy = 0): Rock =>
  ({ id: 10_000 + serial, seed: mix(99, serial++), kind, size, hp: rockHp(kind, size), x, y, vx, vy })
/** A wave in play (its opening over) holding just these rocks, the ship still at the middle and pointing up. */
function field(rocks: Rock[], seed = 7): BeltState {
  const s = createBeltState(seed)
  s.intro = 0; s.ship.safe = 0
  s.rocks = rocks
  s.waveRocks = rocks.reduce((sum, r) => sum + rockTree(r.kind, r.size).rocks, 0)
  return s
}
/** A rock far from the ship that stays put, so a wave stays open. */
const parked = () => rock('rock', 1, 40, 40)
const ofType = <T extends BeltEvent['type']>(events: BeltEvent[], type: T) => events.filter((e): e is Extract<BeltEvent, { type: T }> => e.type === type)
const pickup = (kind: PickupKind, x: number, y: number): Pickup => ({ id: 20_000 + serial++, kind, x, y, vx: 0, vy: 0, life: 600 })

/* ---------- the same on every device ---------- */

test('256 headings from a rounded table: heading 0 points right, UP points up the screen', () => {
  assert.equal(COS.length, HEADINGS); assert.equal(SIN.length, HEADINGS)
  assert.equal(COS[0], 1); assert.equal(SIN[0], 0); assert.equal(SIN[UP], -1); assert.equal(Math.abs(COS[UP]), 0)
  for (let i = 0; i < HEADINGS; i++) {
    assert.ok(Math.abs(COS[i] * COS[i] + SIN[i] * SIN[i] - 1) < 1e-5)
    assert.ok(Math.abs(COS[i] * 1e6 - Math.round(COS[i] * 1e6)) < 1e-6, 'rounded to six places, so every browser holds the same table')
  }
  for (const h of [0, 13, 64, 100, 128, 191, 192, 255]) assert.equal(headingTo(COS[h] * 50, SIN[h] * 50), h)
})

test('draw() is the arcade’s generator, the same numbers as rng() in src/lib/daily.ts', () => {
  for (const seed of [0, 1, 3739851986, 0xffffffff]) {
    const o = { seed }, r = rng(seed)
    for (let i = 0; i < 50; i++) assert.equal(draw(o), r())
  }
})

test('gameplay code keeps to + - * / and sqrt: no sin, cos, atan2, hypot or Math.random after the table', () => {
  const code = readFileSync(new URL('../src/arcade/games/beltBreakerEngine.ts', import.meta.url), 'utf8')
  const afterTable = code.slice(code.indexOf('export function headingTo'))
  assert.doesNotMatch(afterTable.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, ''), /Math\.(sin|cos|tan|atan2?|hypot|pow|exp|log|random)\b|Date\.|performance\./)
})

test('the same seed and the same inputs replay the same run; another seed is another run', () => {
  const play = (seed: number) => { const s = createBeltState(seed); run(s, 4000, botInput); return s }
  const a = play(2026), b = play(2026), c = play(2027)
  assert.ok(a.tick > 1000 && a.score > 0, 'the bot played and scored')
  assert.equal(JSON.stringify(a), JSON.stringify(b))
  assert.notEqual(JSON.stringify(a.rocks), JSON.stringify(c.rocks))
})

test('a wave holds the same rocks however the player got there', () => {
  const opening = (s: BeltState) => s.rocks.map(({ id: _, ...r }) => r)
  const reach = (wave: number, input: (s: BeltState) => Input) => {
    const s = createBeltState(424242); s.lives = 99
    for (let i = 0; i < 400_000 && s.wave < wave; i++) { tickBelt(s, input(s)); s.lives = 99 }
    assert.equal(s.wave, wave)
    return opening(s)
  }
  const careful = reach(3, botInput)
  const reckless = reach(3, s => ({ ...botInput(s), thrust: s.tick % 90 < 30, shield: false }))
  assert.deepEqual(careful, reckless)
  assert.equal(careful.length, waveSpec(3).kinds.length)
  assert.deepEqual(careful.map(r => r.kind), waveSpec(3).kinds)
})

/* ---------- zones and waves ---------- */

test('six zones named after the holder tiers, each three waves of rocks and then its warden', async () => {
  const { TIERS } = await import('../src/lib/tiers')
  assert.deepEqual(ZONES.map(z => z.id), TIERS.map(t => t.id))
  assert.deepEqual(ZONES.map(z => z.name), TIERS.map(t => t.name))
  for (let w = 1; w <= 60; w++) {
    const spec = waveSpec(w)
    assert.equal(spec.zone, Math.floor((w - 1) / WAVES_PER_ZONE) % 6)
    assert.equal(spec.boss, w % WAVES_PER_ZONE === 0)
    assert.equal(spec.loop, Math.floor((w - 1) / 24))
    if (spec.boss) { assert.ok(spec.bossHp > 0 && spec.bossPoints > 0); assert.equal(spec.hunters.length, 0) }
    else { assert.equal(spec.bossHp, 0); assert.ok(spec.kinds.length >= 3 && spec.kinds.length <= 9) }
    assert.ok(spec.hunters.length <= 4)
    assert.ok(spec.speed >= 1 && spec.speed <= SPEED_CAP)
  }
  assert.deepEqual(waveSpec(1).kinds, ['rock', 'rock', 'rock'])
  assert.equal(waveSpec(1).hunters.length, 0, 'the first wave is rocks alone')
  assert.ok(waveSpec(5).kinds.includes('ice') && waveSpec(9).kinds.includes('ore') && waveSpec(13).kinds.includes('ember'))
})

test('each zone is harder than the last, and each time round is harder, until waves stop growing', () => {
  for (let w = 1; w < 96; w++) assert.ok(waveSpec(w + 1).speed >= waveSpec(w).speed)
  for (let slot = 0; slot < 3; slot++) for (let z = 0; z < 5; z++) {
    assert.ok(waveSpec((z + 1) * 4 + slot + 1).kinds.length >= waveSpec(z * 4 + slot + 1).kinds.length)
  }
  assert.ok(waveSpec(25).kinds.length > waveSpec(1).kinds.length, 'second time round')
  assert.ok(waveSpec(28).bossHp > waveSpec(4).bossHp)
  // after LOOP_CAP times round, a wave is the same shape as the one a loop earlier (only its seed differs)
  const shape = (w: number) => { const { wave: _w, loop: _l, ...rest } = waveSpec(w); return rest }
  const perLoop = WAVES_PER_ZONE * ZONES.length
  for (let i = 1; i <= perLoop; i++) assert.deepEqual(shape(perLoop * (LOOP_CAP + 2) + i), shape(perLoop * (LOOP_CAP + 3) + i))
})

test('a wave opens with its rocks on the field’s edges, and nothing can touch for the opening', () => {
  const s = createBeltState(5)
  assert.equal(s.wave, 1); assert.equal(s.intro, INTRO_TICKS); assert.equal(s.rocks.length, 3)
  for (const r of s.rocks) assert.ok(r.x === 0 || r.x === W - 1 || r.y === 0 || r.y === H - 1, 'on an edge')
  // a rock on top of the ship, and a shot into it, do nothing until the opening is over
  s.ship.safe = 0
  s.rocks = [rock('rock', 3, s.ship.x, s.ship.y)]
  const events = run(s, INTRO_TICKS - 1, { fire: true })
  assert.equal(s.intro, 1); assert.ok(s.ship.alive); assert.equal(s.rocks.length, 1); assert.equal(s.score, 0)
  assert.equal(ofType(events, 'rock').length, 0)
  run(s, 3)
  assert.ok(!s.ship.alive || s.rocks.length !== 1 || s.score > 0, 'then it is in play')
})

/* ---------- rocks ---------- */

test('a rock breaks into smaller rocks: two pieces, or three from a big ember rock; ore takes a hit per size', () => {
  assert.deepEqual(rockTree('rock', 3), { rocks: 7, hits: 7, points: 25 + 2 * 50 + 4 * 100 })
  assert.deepEqual(rockTree('ember', 3), { rocks: 10, hits: 10, points: 25 + 3 * 50 + 6 * 100 })
  assert.deepEqual(rockTree('ore', 3), { rocks: 7, hits: 3 + 2 * 2 + 4 * 1, points: 525 })
  assert.equal(rockPieces('ember', 2), 2); assert.equal(rockPieces('ice', 1), 0)

  const s = field([rock('rock', 3, 320, 150), parked()])
  const events = run(s, 20, { fire: true })
  const broken = ofType(events, 'rock')
  assert.equal(broken[0].size, 3); assert.equal(broken[0].points, ROCK_POINTS[3]); assert.equal(broken[0].by, 'shot')
  assert.ok(s.rocks.filter(r => r.size === 2).length >= 1, 'it left medium pieces')
})

test('ore chips before it breaks', () => {
  const s = field([rock('ore', 3, 320, 150), parked()])
  const events = run(s, 14, { fire: true })
  assert.equal(ofType(events, 'chip').length, 1, 'the first hit only chips it')
  assert.equal(s.rocks.find(r => r.kind === 'ore')!.hp, 2); assert.equal(s.score, 0)
  run(s, 30, { fire: true })
  assert.ok(s.score >= ROCK_POINTS[3], 'three hits break it')
})

test('rocks, shots and the ship wrap round the field’s edges; a shot reaches across an edge', () => {
  const s = field([rock('rock', 1, 2, 100, -1.5, 0), parked()])
  run(s, 4)
  assert.ok(s.rocks[0].x > W - 10, 'the rock came round on the right')
  const t = field([rock('rock', 2, 320, H - 20), parked()])
  t.ship.y = 30   // pointing up: the shot leaves the top and arrives at the bottom
  const events = run(t, 8, { fire: true })
  assert.equal(ofType(events, 'rock')[0]?.size, 2)
})

/* ---------- scoring ---------- */

test('quick kills build a chain: every fourth link raises the multiplier, to ×4; a pause drops it', () => {
  assert.equal(multiplierFor(0), 1); assert.equal(multiplierFor(CHAIN_STEP), 1); assert.equal(multiplierFor(CHAIN_STEP + 1), 2)
  assert.equal(multiplierFor(1000), MAX_MULT)
  const s = field([parked()])
  s.chain = CHAIN_STEP; s.chainTicks = CHAIN_TICKS   // four links already
  s.rocks.push(rock('rock', 1, 320, 180))
  run(s, 12, { fire: true })
  assert.equal(s.chain, CHAIN_STEP + 1); assert.equal(s.score, ROCK_POINTS[1] * 2)
  run(s, CHAIN_TICKS + 1)
  assert.equal(s.chain, 0, 'the chain runs out')
})

test('an extra life every 30,000 points, up to five', () => {
  const s = field([rock('rock', 1, 320, 180), parked()])
  s.score = EXTRA_LIFE_EVERY - 50
  const events = run(s, 12, { fire: true })
  assert.equal(s.lives, START_LIVES + 1); assert.equal(ofType(events, 'life').length, 1)
  const full = field([rock('rock', 1, 320, 180), parked()])
  full.lives = MAX_LIVES; full.score = EXTRA_LIFE_EVERY - 50
  run(full, 12, { fire: true })
  assert.equal(full.lives, MAX_LIVES)
})

test('clearing a wave pays its bonus and deals the next; a warden’s wave pays the zone bonus too', () => {
  const s = field([rock('rock', 1, 320, 180)])
  const events = run(s, 12, { fire: true })
  const clear = ofType(events, 'clear')[0]
  assert.deepEqual(clear, { type: 'clear', wave: 1, bonus: CLEAR_BONUS, zone: false })
  assert.equal(s.score, ROCK_POINTS[1] + CLEAR_BONUS); assert.equal(s.wavesCleared, 1)
  assert.ok(s.gap > 0 && s.gap <= CLEAR_TICKS, 'a pause before the next wave')
  const next = run(s, s.gap)
  assert.equal(s.wave, 2); assert.equal(ofType(next, 'wave')[0].wave, 2); assert.equal(s.intro, INTRO_TICKS)

  const b = createBeltState(3)
  while (b.wave < 4) { b.rocks = []; b.hunters = []; b.huntersIn = b.spec.hunters.length; tickBelt(b) }
  assert.ok(b.boss, 'wave 4 brings the warden')
  run(b, INTRO_TICKS)
  b.rocks = []; b.ship.safe = 10_000
  const before = b.score, hp = b.boss!.hp
  assert.equal(hp, waveSpec(4).bossHp)
  b.boss!.hp = 1; b.boss!.vx = 0; b.boss!.vy = 0; b.boss!.x = 320; b.boss!.y = 150
  const end = run(b, 14, { fire: true })
  assert.equal(ofType(end, 'boss')[0].points, waveSpec(4).bossPoints)
  assert.deepEqual(ofType(end, 'clear')[0], { type: 'clear', wave: 4, bonus: CLEAR_BONUS + ZONE_BONUS, zone: true })
  assert.equal(b.score - before, waveSpec(4).bossPoints + CLEAR_BONUS + ZONE_BONUS); assert.equal(b.wardens, 1)
})

/* ---------- the ship ---------- */

test('a rock costs a ship; it comes back safe for a moment; the last one ends the run', () => {
  const s = field([rock('rock', 3, 320, 240), parked()])
  const events = run(s, 1)
  assert.equal(ofType(events, 'hit').length, 1); assert.equal(s.lives, START_LIVES - 1); assert.ok(!s.ship.alive)
  s.rocks = [parked()]
  run(s, RESPAWN_TICKS)
  assert.ok(s.ship.alive); assert.ok(s.ship.safe > SAFE_TICKS - 5); assert.deepEqual({ x: s.ship.x, y: s.ship.y }, spawnPoint(0))
  s.rocks.push(rock('rock', 3, 320, 240))
  run(s, SAFE_TICKS - 5)
  assert.ok(s.ship.alive, 'nothing hurts it while it blinks')

  const last = field([rock('rock', 3, 320, 240), parked()])
  last.lives = 1; last.score = 1234
  const end = run(last, OVER_TICKS + 5)
  assert.ok(last.over); assert.equal(last.lives, 0); assert.equal(ofType(end, 'over').length, 1)
  const tick = last.tick
  assert.deepEqual(tickBelt(last, { fire: true }), []); assert.equal(last.tick, tick, 'nothing moves after the end')
})

test('a shield is one press: it holds for a moment, breaks what it rams for no points, and uses a cell', () => {
  const s = field([rock('rock', 2, 320, 220), parked()])
  assert.equal(s.ship.cells, START_CELLS)
  const events = run(s, 3, { shield: true })
  assert.equal(s.ship.cells, START_CELLS - 1, 'holding the key spends one cell, not one a tick')
  assert.ok(s.ship.alive); assert.equal(s.score, 0)
  const rammed = ofType(events, 'rock')
  assert.ok(rammed.length >= 1 && rammed.every(e => e.by === 'ram' && e.points === 0))
  run(s, SHIELD_TICKS)
  assert.equal(s.ship.shield, 0)
  const empty = field([parked()]); empty.ship.cells = 0
  run(empty, 2, { shield: true })
  assert.equal(empty.ship.shield, 0, 'no cell, no shield')
})

test('pickups drop on a wave’s 6th and 16th kill; each does its job; a Nova clears for no points', () => {
  assert.deepEqual([...PICKUP_AT], [6, 16])
  const s = field([parked()])
  s.pickups = [pickup('wide', s.ship.x, s.ship.y)]
  run(s, 1)
  assert.equal(s.ship.wide, WIDE_TICKS)
  run(s, 2, { fire: true })
  assert.equal(s.shots.length, 3, 'three shots at once')

  const c = field([parked()]); c.pickups = [pickup('cell', c.ship.x, c.ship.y)]
  run(c, 1); assert.equal(c.ship.cells, START_CELLS + 1)

  const d = field([rock('rock', 3, 420, 240), parked()]); d.pickups = [pickup('drone', d.ship.x, d.ship.y)]
  const fought = run(d, 240)
  assert.ok(ofType(fought, 'rock').some(e => e.by === 'shot'), 'the drone shoots without the player')
  assert.ok(d.score > 0, 'and its kills score')

  const n = field([rock('rock', 3, 380, 240), rock('rock', 2, 300, 300), parked()])
  n.pickups = [pickup('nova', n.ship.x, n.ship.y)]
  const cleared = run(n, 1)
  assert.equal(n.rocks.length, 1, 'only the far rock is left: no pieces either')
  assert.equal(n.score, 0); assert.ok(ofType(cleared, 'rock').every(e => e.by === 'nova' && e.points === 0))
})

/* ---------- voidlings ---------- */

test('voidlings with a bounty arrive as the wave’s rock goes, not as time passes', () => {
  const spec = waveSpec(3)
  assert.equal(spec.hunters.length, 1)
  const s = createBeltState(11); s.lives = 99
  while (s.wave < 3) { s.rocks = []; s.hunters = []; s.huntersIn = s.spec.hunters.length; tickBelt(s) }
  run(s, INTRO_TICKS); s.ship.safe = 100_000
  run(s, 600)
  assert.equal(s.huntersIn, 0, 'ten seconds of waiting brings none')
  const due = hunterAt(spec, s.waveRocks, 0)
  while (waveProgress(s) < due) s.rocks.pop()
  const events = run(s, 1)
  assert.deepEqual(ofType(events, 'hunter-in')[0], { type: 'hunter-in', kind: spec.hunters[0], bounty: true })
  assert.equal(s.hunters[0].bounty, HUNTERS[spec.hunters[0]].points)
})

test('stalling pays nothing: a wave left unfinished draws stalkers that carry no bounty', () => {
  const s = field([parked()]); s.ship.safe = 1_000_000
  const events = run(s, STALL_TICKS + 2)
  const sent = ofType(events, 'hunter-in')
  assert.equal(sent.length, 1); assert.equal(sent[0].bounty, false)
  const h = s.hunters[0]
  s.ship.x = 320; s.ship.y = 240; s.ship.vx = 0; s.ship.vy = 0; s.ship.heading = UP
  h.x = 320; h.y = 160; h.vx = 0.0001; h.vy = 0; h.tick = 1
  const before = s.score
  const shot = run(s, 14, { fire: true })
  assert.equal(ofType(shot, 'hunter')[0].points, 0); assert.equal(s.score, before)
})

test('a voidling’s shot costs a ship, and a shield stops it', () => {
  const s = field([parked()])
  s.enemyShots = [{ x: s.ship.x - 20, y: s.ship.y, vx: 4, vy: 0, life: 60 }]
  run(s, 6); assert.ok(!s.ship.alive)
  const t = field([parked()])
  t.enemyShots = [{ x: t.ship.x - 20, y: t.ship.y, vx: 4, vy: 0, life: 60 }]
  run(t, 6, { shield: true }); assert.ok(t.ship.alive); assert.equal(t.enemyShots.length, 0)
})

/* ---------- the black hole ---------- */

test('only the Black Hole zone pulls; its core takes a ship even behind a shield', () => {
  const calm = field([parked()]); calm.ship.x = 400
  run(calm, 120); assert.equal(calm.ship.x, 400, 'no pull in Stardust')

  const s = createBeltState(9); s.lives = 99
  while (s.spec.zone < 5) { s.rocks = []; s.hunters = []; s.boss = null; s.huntersIn = s.spec.hunters.length; tickBelt(s) }
  assert.equal(s.wave, 21)
  assert.deepEqual({ x: s.ship.x, y: s.ship.y }, { x: HOLE.x, y: HOLE.y }, 'the ship sat in the middle, where the hole opens')
  assert.ok(s.ship.safe >= INTRO_TICKS + HOLE_GRACE_TICKS - 1, 'so it gets time to fly clear')
  run(s, INTRO_TICKS); s.rocks = [parked()]; s.waveRocks = 1; s.huntersIn = s.spec.hunters.length
  assert.ok(s.ship.alive, 'the opening alone costs nothing')
  const out = run(s, HOLE_GRACE_TICKS - 1, { thrust: true })
  assert.ok(s.ship.alive && ofType(out, 'hit').length === 0 && s.ship.y < HOLE.y - 40, 'thrusting through the grace gets it out of the core')
  s.ship.safe = 0; s.ship.x = HOLE.x + 150; s.ship.y = HOLE.y; s.ship.vx = 0; s.ship.vy = 0
  run(s, 60)
  assert.ok(s.ship.x < HOLE.x + 150 && s.ship.vx < 0, 'it draws the ship in')
  s.ship.x = HOLE.x + 150; s.ship.vx = 0; s.ship.heading = 0
  run(s, 30, { thrust: true })
  assert.ok(s.ship.x > HOLE.x + 150 && s.ship.vx > 0, 'thrust beats the pull')
  s.ship.x = HOLE.x + 4; s.ship.y = HOLE.y; s.ship.vx = 0; s.ship.vy = 0; s.ship.safe = 0; s.ship.cells = 3
  const lives = s.lives
  run(s, 2, { shield: true })
  assert.equal(s.lives, lives - 1)
  assert.deepEqual(spawnPoint(5), { x: Math.round(W * 0.18), y: H / 2 }, 'a new ship starts well clear of it')
  assert.ok(Math.abs(spawnPoint(5).x - HOLE.x) > 200)
})

/* ---------- every wave can be cleared; score limits ---------- */

test('the bot clears every kind of wave, all six zones and their wardens, on several seeds', () => {
  for (const seed of [1, 20261223, 3739851986]) {
    const s = createBeltState(seed)
    for (let i = 0; i < 1_500_000 && s.wave <= 24; i++) { tickBelt(s, botInput(s)); if (s.lives < 3) s.lives = 3 }
    assert.ok(s.wave > 24, `seed ${seed}: reached wave ${s.wave}`)
    assert.equal(s.wardens, 6)
  }
})

test('no wave pays more than maxWavePoints, or ends sooner than minWaveTicks', () => {
  const s = createBeltState(777)
  let startScore = 0, startTick = 0
  for (let i = 0; i < 1_500_000 && s.wave <= 24; i++) {
    const wave = s.wave
    const events = tickBelt(s, botInput(s)); if (s.lives < 3) s.lives = 3
    if (ofType(events, 'clear').length) {
      assert.ok(s.score - startScore <= maxWavePoints(wave), `wave ${wave} paid ${s.score - startScore}, more than ${maxWavePoints(wave)}`)
      assert.ok(s.tick - startTick >= minWaveTicks(wave), `wave ${wave} took ${s.tick - startTick} ticks`)
    }
    if (ofType(events, 'wave').length) { startScore = s.score; startTick = s.tick }
  }
  assert.ok(s.wave > 24)
})

test('no wave can score faster than the game’s maxPerSecond, and real runs pass plausible()', () => {
  assert.ok(MAX_RATE <= beltBreaker.maxPerSecond, `MAX_RATE ${MAX_RATE.toFixed(0)}`)
  assert.equal(beltBreaker.maxPerSecond, MAX_PER_SECOND)
  assert.ok(MAX_PER_SECOND < 6000, `the limit is ${MAX_PER_SECOND} a second`)
  for (let w = 1; w <= 96; w++) assert.ok(maxWavePoints(w) / (minWaveTicks(w) * TICK_MS / 1000) <= MAX_PER_SECOND)
  let best = 0
  for (const seed of [5, 6, 7, 8]) {
    const s = createBeltState(seed)
    for (let t = 0; t < 400_000 && !s.over; t++) {
      tickBelt(s, botInput(s))
      if (t % 600 === 0) assert.ok(plausible(beltBreaker, s.score, s.tick * TICK_MS), `score ${s.score} at ${s.tick} ticks`)
    }
    assert.ok(s.over, 'the bot’s run ends')
    assert.ok(plausible(beltBreaker, s.score, s.tick * TICK_MS))
    best = Math.max(best, s.score / (s.tick * TICK_MS / 1000))
  }
  assert.ok(best < MAX_PER_SECOND / 4, `a real run scores far below the limit: ${best.toFixed(0)} a second`)
  assert.ok(!plausible(beltBreaker, beltBreaker.maxScore + 1, 1e9))
  assert.ok(!plausible(beltBreaker, 200_000, 20_000), 'a score no run could reach that fast is left off the board')
})

/* ---------- not released yet ---------- */

test('Belt Breaker is in the works: no ordinary build, and never the live site’s, shows it', () => {
  assert.deepEqual(IN_THE_WORKS.map(g => g.id), ['belt-breaker'])
  assert.ok(!GAMES.some(g => g.id === 'belt-breaker'), 'not among the released games')
  assert.equal(gamesInTheWorks({}, 'build'), false)
  assert.equal(gamesInTheWorks({ VITE_GAMES_IN_THE_WORKS: '1' }, 'build'), true, 'a test site’s build can ask for it')
  assert.equal(gamesInTheWorks({}, 'serve'), true, 'npm run dev shows it')
  assert.equal(gamesInTheWorks({ VITE_GAMES_IN_THE_WORKS: '1', SITE_ID: LIVE_SITE_ID }, 'build'), false, 'the live site never does')
  assert.equal(gamesInTheWorks({ SITE_ID: LIVE_SITE_ID }, 'serve'), false)
  for (const r of [DAILY_PRIZES.rotation, ...DAILY_PRIZES.rotationUpdates.map(u => u.rotation)]) {
    assert.ok(!(r as readonly string[]).includes('belt-breaker'), 'and it is not a prize game')
  }
})

test('the cabinet: a 4:3 screen, flight buttons for phones, the six tier skins', () => {
  assert.equal(beltBreaker.width * 3, beltBreaker.height * 4)
  assert.deepEqual(beltBreaker.touch, ['left', 'right', 'shield', 'thrust', 'fire'])
  assert.equal(beltBreaker.skins?.length, 6)
  assert.equal(beltBreaker.maxLives, MAX_LIVES)
  assert.ok(ROCK_RADIUS[3] * 2 < H / 4, 'even the biggest rock leaves room to fly')
})
