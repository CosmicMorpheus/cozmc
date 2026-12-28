import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { Session } from '../src/arcade/games/pool/session'
import { PoolSound } from '../src/arcade/games/pool/sound'
import type { GameHud } from '../src/arcade/types'

function cabinet() {
  const hud: GameHud[] = []
  const events: [string, number][] = []
  const ended: { score: number, ms: number }[] = []
  const game = new Session({
    onHud: value => hud.push(value),
    onEvent: (kind, value) => events.push([kind, value]),
    onOver: result => ended.push(result),
  }, new PoolSound()) // No unlock gesture, so this never creates an audio context.
  return { game, hud, events, ended }
}

// Real player inputs. No ball positions, goals, or solver results are mocked.
function clearShot(game: Session) {
  const direction = [2, 5].includes(game.card.pocket) ? 1 : -1
  game.shot.power = [34, 12, 44, 34, 34][game.level]
  game.shot.angle = game.card.angle
  if (game.level === 3) game.shot.angle += direction * 1.25 * Math.PI / 180
  game.setSpin(game.level === 4 ? direction * .25 : 0, [-.60, .85, -.70, 0, 0][game.level])
  game.actionPress()
  game.finishRoll()
  assert.equal(game.phase, 'result')
  assert.equal(game.cleared, true, game.card.title + ' / ' + game.feedback)
}

test('replay restores the settled frame and never commits a second score or HUD event', () => {
  const { game, events, hud, ended } = cabinet()
  game.start('challenges')
  clearShot(game)
  const frame = structuredClone(game.frame)
  const count = hud.length
  game.replay()
  assert.equal(game.replaying, true)
  game.tick()
  game.actionPress() // End replay via the same control used on screen.
  assert.equal(game.replaying, false)
  assert.equal(game.phase, 'result')
  assert.deepEqual(game.frame, frame)
  assert.equal(game.totalShots, 1)
  assert.deepEqual(game.results, [1000])
  assert.equal(game.score, 1000)
  assert.deepEqual(events, [['pool-shot', 1000]])
  assert.equal(hud.length, count)
  assert.equal(ended.length, 0)
})

test('three misses spend one stage, and a fresh stage starts at full value', () => {
  const { game, events, ended } = cabinet()
  game.start('challenges')
  for (let i = 1; i <= 3; i++) {
    game.shot.angle = 0
    game.shot.power = 2
    game.actionPress()
    game.finishRoll()
    assert.equal(game.attempts, i)
    assert.equal(game.cleared, false)
    assert.equal(game.action, i < 3 ? 'Retry' : 'Next shot')
    assert.equal(events.length, i < 3 ? 0 : 1)
    game.actionPress()
  }
  assert.equal(game.level, 1)
  assert.equal(game.attempts, 0)
  clearShot(game)
  assert.deepEqual(game.results, [0, 1000])
  assert.equal(game.totalShots, 4)
  assert.equal(ended.length, 0)
})

test('a miss followed by a replay and a successful retry yields 800 points', () => {
  const { game, events } = cabinet()
  game.start('challenges')
  game.shot.power = 2
  game.actionPress()
  game.finishRoll()
  game.actionPress()
  game.replay()
  game.finishRoll()
  assert.equal(game.phase, 'aim')
  assert.equal(game.attempts, 1)
  clearShot(game)
  assert.deepEqual(events, [['pool-shot', 800]])
  assert.equal(game.score, 800)
})

test('all five shots are solvable for free play and mirrored daily layouts, with one finish per run', () => {
  const { game, events, ended, hud } = cabinet()
  // Seeds 0 through 9 cover all eight cue placements in each corner drill.
  for (const seed of [undefined, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    const before = ended.length
    game.start('challenges', seed)
    assert.equal(game.totalShots, 0)
    assert.equal(game.last, undefined)
    assert.deepEqual(game.results, [])
    assert.deepEqual(hud.at(-1), { score: 0, level: 1, lives: 0 })
    if (seed === 0) assert.equal(game.cards[3].pocket, 0)
    if (seed === undefined) assert.equal(game.cards[3].pocket, 2)
    for (let index = 0; index < 5; index++) {
      assert.equal(game.level, index)
      clearShot(game)
      assert.equal(game.score, 1000 * (index + 1))
      assert.equal(ended.length, before)
      game.actionPress()
    }
    assert.equal(game.phase, 'over')
    game.replay()
    game.actionPress()
    game.tick()
    assert.equal(ended.length, before + 1)
    assert.equal(ended[before].score, 5000)
    assert.ok(ended[before].ms > 0)
    assert.equal(events.length, 5 * ended.length)
  }
})

test('a practice scratch requires a legal placement and cannot post a challenge run', () => {
  const { game, ended, events } = cabinet()
  game.start('rack')
  assert.equal(game.frame.balls.length, 16)
  game.shot.angle = -3 * Math.PI / 4
  game.actionPress()
  game.finishRoll()
  assert.equal(game.phase, 'place')
  assert.equal(game.cue.pocket, 0)
  const object = game.frame.balls[1]
  assert.equal(game.place(object.x, object.y), false)
  assert.equal(game.place(-1, -1), false)
  assert.equal(game.place(.5, .5), true)
  assert.equal(game.phase, 'aim')
  assert.equal(game.cue.pocket, -1)
  assert.equal(game.place(.6, .6), false)
  assert.equal(ended.length, 0)
  assert.equal(events.length, 0)
})
