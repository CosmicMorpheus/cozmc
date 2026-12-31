import test from 'node:test'
import assert from 'node:assert/strict'
import { ball, H, R, W, type Ball, type Hit } from '../src/arcade/games/pool/physics'
import { rack } from '../src/arcade/games/pool/drills'
import { legal, matchScore, respotEight, rule, type Groups } from '../src/arcade/games/pool/eightball'
import { plan, type Level } from '../src/arcade/games/pool/rival'
import { Session, speedFor } from '../src/arcade/games/pool/session'
import { PoolSound } from '../src/arcade/games/pool/sound'
import { rng, seedFor } from '../src/lib/daily'

const hit = (other: number): Hit => ({ kind: 'ball', id: 0, other, speed: 1 })
const rail: Hit = { kind: 'rail', id: 0, other: 0, speed: 1 }
const drop = (id: number): Hit => ({ kind: 'pocket', id, other: 0, speed: 1 })
const table = (...ids: number[]): Ball[] => [0, ...ids].map((id, i) => ball(id, .3 + i * .1, .6))
/** Rule on a shot from the given balls: whatever drops is off the table afterwards. */
function shot(balls: Ball[], hits: Hit[], groups: Groups = ['solids', 'stripes'], breaking = false, side: 0 | 1 = 0) {
  const gone = hits.filter(h => h.kind === 'pocket').map(h => h.id)
  return rule(balls, balls.map(b => gone.includes(b.id) ? { ...b, pocket: 0 } : b), hits, side, groups, breaking)
}

test('eight-ball: the break leaves the table open, and the first ball potted after it shares out the groups', () => {
  const all = rack()
  assert.deepEqual(shot(all, [hit(1), drop(9)], [null, null], true), { foul: undefined, again: true, groups: [null, null], respot: false })
  assert.equal(shot(all, [hit(1), drop(8)], [null, null], true).respot, true, 'an 8 on the break goes back')
  assert.equal(shot(all, [hit(1), drop(8)], [null, null], true).winner, undefined)
  assert.deepEqual(shot(all, [hit(3), drop(9), drop(2)], [null, null]).groups, ['stripes', 'solids'], 'the first to drop decides')
  assert.deepEqual(shot(all, [hit(3), drop(2)], [null, null], false, 1).groups, ['stripes', 'solids'], 'and the shooter has it')
  assert.equal(shot(all, [hit(8), rail], [null, null]).foul, 'wrong', 'the 8 is never first on an open table')
  assert.deepEqual(shot(all, [hit(2), drop(2), drop(0)], [null, null]).groups, [null, null], 'a foul shares out nothing')
})

test('eight-ball: fouls, turns and the 8', () => {
  const b = table(1, 2, 8, 9)
  assert.equal(shot(b, []).foul, 'nothing')
  assert.equal(shot(b, [hit(9), rail]).foul, 'wrong')
  assert.equal(shot(b, [rail, hit(1)]).foul, 'rail', 'a rail before contact is not enough')
  assert.equal(shot(b, [hit(1), drop(1), drop(0)]).foul, 'scratch')
  assert.deepEqual([shot(b, [hit(1), drop(1)]).again, shot(b, [hit(1), drop(9)]).again, shot(b, [hit(1), rail]).again], [true, false, false])
  assert.equal(shot(b, [hit(1), drop(8)]).winner, 1, 'the 8 too early loses')
  const last = table(8, 9)
  assert.deepEqual(legal(last, 'solids'), [8])
  assert.equal(shot(last, [hit(8), drop(8)]).winner, 0)
  assert.equal(shot(last, [hit(8), drop(8), drop(0)]).winner, 1, 'the 8 with a scratch loses')
  assert.equal(shot(table(1, 8), [hit(1), drop(1), drop(8)]).winner, 1, 'the last ball and the 8 in one shot loses')
})

test('the 8 goes back on its spot, or behind whatever is sitting there', () => {
  const b = [ball(0, .3, .3), ball(8, 0, 0), ball(3, .75 * W, H / 2)]
  b[1].pocket = 2
  respotEight(b)
  assert.equal(b[1].pocket, -1); assert.equal(b[1].y, H / 2)
  assert.ok(b[1].x - b[2].x >= 2 * R && b[1].x < .75 * W + .1)
})

const decide = (balls: Ball[], level: Level, inHand = false, seed = 1) => {
  const g = plan({ balls, side: 0, groups: ['solids', 'stripes'], breaking: false, inHand, level, speed: p => speedFor(p) }, rng(seed))
  for (;;) { const r = g.next(); if (r.done) return r.value }
}
test('the computer leaves the table it is thinking about alone, and the same luck gives the same shot', () => {
  const b = [ball(0, 1, .7), ball(1, 1.8, .4), ball(8, .5, .3), ball(9, 2.2, .9)], was = structuredClone(b)
  assert.deepEqual(decide(b, 2), decide(b, 2))
  assert.deepEqual(b, was)
  const { spot } = decide(b, 2, true)
  assert.ok(spot && spot.x > R && spot.x < W - R && spot.y > R && spot.y < H - R, 'in hand it picks a spot on the table')
})

/** Play whole matches through the session, the player's side guided by a planner of its own. */
function match(level: Level, mine: Level, seed: number) {
  const r = rng(seed), was = Math.random
  Math.random = r
  try {
    let over = 0, events = 0, won: boolean | undefined
    const scores = new Set<number>()
    const g = new Session({ onHud: h => { scores.add(h.level) }, onOver: () => { over++ }, onEvent: () => { events++ } }, new PoolSound())
    g.onMatch = (_, w) => { won = w }
    g.startMatch(level)
    let turns = 0
    for (; g.phase !== 'result' && turns < 400; turns++) {
      if (g.phase === 'rolling') { g.finishRoll(); continue }
      if (g.phase === 'think') { assert.equal(g.turn, 1); assert.equal(g.canReplay, false); g.actionPress(); continue }
      assert.equal(g.turn, 0)
      const hand = g.phase === 'place'
      const it = plan({ balls: g.frame.balls, side: 0, groups: g.groups, breaking: g.breaking, inHand: hand, level: mine, speed: p => speedFor(p, g.breaking) }, r)
      let step = it.next(); while (!step.done) step = it.next()
      if (hand) assert.ok(g.place(step.value.spot!.x, step.value.spot!.y))
      Object.assign(g.shot, step.value.shot)
      g.actionPress()
    }
    assert.equal(g.phase, 'result', 'the match ends')
    assert.equal(won, g.winner === 0)
    assert.deepEqual([over, events], [0, 0], 'a match never reports a score')
    g.actionPress()
    assert.equal(g.phase, 'think', 'the breaks alternate: the computer breaks the rematch')
    assert.equal(g.frame.balls.length, 16)
    return won!
  } finally { Math.random = was }
}
test('whole matches play out by the rules, and a stronger hand wins more of them', () => {
  const strong = [1, 2, 3, 4, 5].filter(s => match(0, 2, s)).length, weak = [1, 2, 3, 4, 5].filter(s => match(2, 0, s)).length
  assert.ok(strong > weak, `a Pro's hand beat the Rookie ${strong} times of 5, a Rookie's beat the Pro ${weak}`)
})

test('a replay in a match changes neither the table nor whose turn it is', () => {
  const g = new Session({ onHud() {}, onOver() {} }, new PoolSound())
  g.startMatch(0)
  g.actionPress(); g.finishRoll()
  for (let i = 0; i < 40 && (g.phase === 'think' || g.phase === 'rolling'); i++) g.phase === 'think' ? g.actionPress() : g.finishRoll()
  const was = structuredClone({ balls: g.frame.balls, turn: g.turn, phase: g.phase, groups: g.groups })
  if (g.phase === 'result') return
  g.replay(); assert.equal(g.replaying, true); g.finishRoll()
  assert.deepEqual({ balls: g.frame.balls, turn: g.turn, phase: g.phase, groups: g.groups }, was)
})

test('the Daily’s score: balls, the win and control, 5,000 at most, and never from the clock', () => {
  assert.equal(matchScore({ won: true, mine: 0, theirs: 7, strokes: 8, fouls: 0 }).score, 5000)
  assert.equal(matchScore({ won: true, mine: 0, theirs: 7, strokes: 3, fouls: 0 }).score, 5000, 'never more')
  assert.equal(matchScore({ won: true, mine: 0, theirs: 2, strokes: 12, fouls: 1 }).score, 1400 + 1800 + 1000)
  assert.equal(matchScore({ won: true, mine: 0, theirs: 0, strokes: 99, fouls: 9 }).score, 3000, 'the worst win beats the best loss')
  assert.equal(matchScore({ won: false, mine: 0, theirs: 1, strokes: 9, fouls: 0 }).score, 1400)
  const { score, breakdown } = matchScore({ won: true, mine: 0, theirs: 3, strokes: 10, fouls: 0 })
  assert.equal(breakdown.reduce((sum, b) => sum + b.points, 0), score)
  assert.equal(breakdown.reduce((sum, b) => sum + b.max, 0), 5000)
})

test('the Daily’s rack: every ball once, the 8 in the middle, a solid and a stripe behind, none touching wrongly, the same all day', () => {
  const orders = new Set<string>()
  for (let day = 20820; day < 20850; day++) {
    const seed = seedFor('cosmic-pool', day), b = rack(seed), back = [b[11].id, b[15].id]
    assert.deepEqual(b, rack(seed))
    assert.deepEqual(b.map(x => x.id).sort((x, y) => x - y), Array.from({ length: 16 }, (_, i) => i))
    assert.equal(b[5].id, 8); assert.ok(Math.min(...back) < 8 && Math.max(...back) > 8)
    for (let i = 0; i < 16; i++) for (let j = 0; j < i; j++) assert.ok(Math.hypot(b[i].x - b[j].x, b[i].y - b[j].y) >= 2 * R)
    orders.add(b.map(x => x.id).join())
  }
  assert.ok(orders.size > 25)
})

/** Play a Daily match with a fixed way of shooting; replays and waits must not matter. */
function today(seed: number, fuss: boolean) {
  const over: { score: number, breakdown?: { points: number }[] }[] = [], g = new Session({ onHud() {}, onOver: r => over.push(r) }, new PoolSound())
  let kept = 0
  g.onMatch = () => { kept++ }
  g.startToday(seed)
  // (how often the computer has to go on thinking depends on how busy the machine is: that doesn't count as a step)
  for (let i = 0, thought = 0; !over.length && i < 3000; i++) {
    if (fuss && g.canReplay && i % 5 === 0) { g.replay(); g.tick(); g.finishRoll() }
    if (g.phase === 'think' && fuss) { g.think(.1, .2); if (thought++ < 1e6) i--; continue }
    if (g.phase === 'rolling' && fuss) { for (let k = 0; k < 90; k++) g.tick(); continue }
    if (g.phase === 'aim' && !g.breaking) g.shot.power = 40
    g.actionPress()
  }
  assert.equal(over.length, 1); assert.equal(kept, 0, 'it is not one of the casual matches')
  g.actionPress(); g.replay()
  assert.equal(over.length, 1, 'one result per run')
  assert.equal(over[0].score, g.score); assert.equal(over[0].breakdown!.reduce((s, b) => s + b.points, 0), g.score)
  return { score: over[0].score, balls: g.frame.balls }
}
test('the Daily match is the same for everyone: the same shots give the same game, however slowly they are watched', () => {
  for (const seed of [11, 12]) assert.deepEqual(today(seed, false), today(seed, true))
  assert.notDeepEqual(today(11, false).balls, today(12, false).balls)
})
