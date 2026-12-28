import test from 'node:test'
import assert from 'node:assert/strict'
import { ball, H, R, W, type Ball, type Hit } from '../src/arcade/games/pool/physics'
import { rack } from '../src/arcade/games/pool/drills'
import { legal, respotEight, rule, type Groups } from '../src/arcade/games/pool/eightball'
import { plan, type Level } from '../src/arcade/games/pool/rival'
import { Session, speedFor } from '../src/arcade/games/pool/session'
import { PoolSound } from '../src/arcade/games/pool/sound'
import { rng } from '../src/lib/daily'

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
