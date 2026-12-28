import test from 'node:test'
import assert from 'node:assert/strict'
import { drills, evaluate, rack, type Drill } from '../src/arcade/games/pool/drills'
import { R, H, W, DT, strike, step, type Hit } from '../src/arcade/games/pool/physics'

// Use the same power, 0.05 degree fine aim and tip steps as the cabinet.
// Drive the live solver all the way to rest, even after the object ball drops.
function play(d: Drill, power: number, top = 0, degrees = 0, side = 0) {
  const balls = d.balls.map(b => ({ ...b }))
  const hits: Hit[] = []
  strike(balls[0], d.angle + degrees*Math.PI/180, .30 + .05*power, side, top)
  let ticks = 0
  while (step(balls, e => hits.push(e))) {
    if (++ticks*DT > 25) assert.fail('Shot did not settle')
  }
  return { ...evaluate(d, balls, hits), balls, hits }
}

test('The same 1-ball setup permits stop, follow and draw through tip and power alone', () => {
  const [stop, follow, draw] = drills()
  assert.deepEqual(stop.balls, follow.balls)
  assert.deepEqual(stop.balls, draw.balls)
  const shots = [play(stop, 34, -.60), play(follow, 12, .85), play(draw, 44, -.70)]
  for (const result of shots) {
    assert.equal(result.cleared, true, result.message)
    assert.equal(result.balls[1].pocket, 1)
    assert.equal(result.balls[0].pocket, -1)
  }
  assert.ok(shots[1].balls[0].y < shots[0].balls[0].y)
  assert.ok(shots[2].balls[0].y > shots[0].balls[0].y)
  assert.match(play(follow, 34, -.60).message, /Short.*cm/)
  assert.match(play(stop, 12, .85).message, /Long.*cm/)
  assert.match(play(draw, 34, -.60).message, /Short.*cm/)
  assert.match(play(stop, 34, .85).message, /Scratch/)
  assert.match(play(stop, 0, -.6).message, /No contact/)
  assert.deepEqual([stop, follow, draw], drills().slice(0, 3))
})

test('Every cut and kick layout is reachable, including mirrored layouts and seed zero', () => {
  const cuts = new Set<string>()
  const kicks = new Set<string>()
  assert.notDeepEqual(drills(), drills(0))
  for (const seed of [undefined, 0, 1, 2, 3, 4, 5, 6, 7, 9, 0xffffffff]) {
    const all = drills(seed)
    assert.deepEqual(all, drills(seed))
    for (const d of all) {
      assert.ok(d.title.length <= 16 && d.goal.length <= 50 && d.hint.length <= 58)
    }
    const [cut, kick] = all.slice(3)
    cuts.add(JSON.stringify(cut.balls))
    kicks.add(JSON.stringify(kick.balls))
    const c = cut.pocket === 2 ? 1 : -1
    const k = kick.pocket === 5 ? 1 : -1
    const result = play(cut, 34, 0, 1.25*c)
    assert.ok(result.cleared, result.message)
    const english = play(kick, 34, 0, 0, .25*k)
    assert.ok(english.cleared, english.message)
    assert.equal(english.hits[0].kind, 'rail')
    assert.equal(english.hits[1].kind, 'ball')
    const straightTip = play(kick, 34, 0, 2.25*k)
    assert.ok(straightTip.cleared, straightTip.message)
  }
  assert.equal(cuts.size, 8)
  assert.equal(kicks.size, 8)
})

test('A pot alone cannot bypass the called pocket, kick or scratch conditions', () => {
  const d = drills()[4]
  const { balls, hits } = play(d, 34, 0, 0, .25)
  assert.match(evaluate(d, balls, hits.slice(1)).message, /top cushion/)
  assert.match(evaluate(d, balls, [hits[0], ...hits]).message, /only one cushion/)
  assert.match(evaluate(d, balls, [{ ...hits[0], other: 2 }, ...hits.slice(1)]).message, /top cushion/)
  balls[1].pocket = 3
  assert.match(evaluate(d, balls, hits).message, /Wrong pocket/)
  balls[0].pocket = 5
  assert.match(evaluate(d, balls, hits).message, /Scratch/)
})

test('Full practice rack uses all 16 balls, grazing contact spacing and a centered 8', () => {
  const balls = rack()
  assert.deepEqual(balls.map(b => b.id).sort((a,b) => a-b), Array.from({length:16}, (_,i) => i))
  assert.equal(balls[0].id, 0)
  assert.equal(balls[1].x, .75*W)
  assert.equal(balls[5].id, 8)
  assert.equal(balls[5].y, H/2)
  assert.ok(balls[11].id < 8 && balls[15].id > 8)
  let neighbors = 0
  for (let i = 0; i < balls.length; i++) {
    for (let j = i+1; j < balls.length; j++) {
      const gap = Math.hypot(balls[i].x - balls[j].x, balls[i].y - balls[j].y) - 2*R
      assert.ok(gap >= 0)
      if (gap < 1e-5) neighbors++
    }
  }
  assert.equal(neighbors, 30)
})
