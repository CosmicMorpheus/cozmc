import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { W, H, R, DT, POCKETS, ball, step, strike, type Ball, type Hit } from '../src/arcade/games/pool/physics'

function energy(balls: Ball[]) {
  // Twice the total kinetic energy divided by ball mass, I = 2mR²/5.
  return balls.reduce((sum, b) => sum + b.vx ** 2 + b.vy ** 2
    + 0.4 * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2), 0)
}

function settle(balls: Ball[], check = false) {
  const events: Hit[] = []
  const capture = (hit: Hit) => events.push(hit)
  let previous = energy(balls)
  for (let tick = 1; tick <= 30 / DT; tick++) {
    const moving = step(balls, capture)
    if (check) {
      const next = energy(balls)
      assert.ok(next <= previous + 1e-9, 'passive contacts must dissipate energy')
      previous = next
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i]
        if (a.pocket >= 0) continue
        assert.ok(a.x >= -0.05 && a.x <= W + 0.05 && a.y >= -0.05 && a.y <= H + 0.05)
        for (let j = 0; j < i; j++) {
          const b = balls[j]
          if (b.pocket < 0) assert.ok((a.x - b.x) ** 2 + (a.y - b.y) ** 2 >= (2 * R - 1e-8) ** 2)
        }
      }
    }
    if (!moving) {
      assert.equal(energy(balls), 0)
      return { balls, events, tick }
    }
  }
  throw new Error('Shot did not settle within 30 simulation seconds')
}

test('rolling distance agrees with v²/2a and the resting table stays still', () => {
  const cue = ball(0, 0.5, 0.5)
  strike(cue, 0, 0.35, 0, 1 / 1.2)
  const { events } = settle([cue])
  assert.equal(events.length, 0)
  assert.ok(Math.abs(cue.x - 0.5 - 0.35 ** 2 / (2 * 0.0135 * 9.81)) < 0.00001)
  const frozen = { ...cue }
  assert.equal(step([cue]), false)
  assert.deepEqual(cue, frozen)
})

test('a center strike slides before settling into a no-slip roll', () => {
  const cue = ball(0, 0.5, 0.5)
  strike(cue, 0, 1, 0, 0)
  const transition = 1 / (3.5 * 0.2 * 9.81)
  let tick = 0
  while (cue.vx + R * cue.wy > 1e-9 && tick < 100) {
    step([cue])
    tick++
  }
  assert.ok(Math.abs(tick * DT - transition) <= DT)
  assert.ok(Math.abs(cue.vx - 5 / 7) < 0.001)
})

test('same side-pocket setup yields distinct stop, follow and draw finishes', () => {
  for (const [speed, top, target] of [[2, -0.6, 0.803], [1.4, -0.25, 1.05], [2, -1, 0.525]]) {
    const cue = ball(0, W / 2, H - 0.300), sun = ball(1, W / 2, H - 0.860)
    strike(cue, -Math.PI / 2, speed, 0, top)
    const { events } = settle([cue, sun])
    assert.deepEqual(events.map(e => e.kind), ['ball', 'pocket'])
    assert.equal(sun.pocket, 1)
    assert.equal(cue.pocket, -1)
    assert.ok(Math.abs(H - cue.y - target) < 0.060)
  }
})

test('six shelf entries work at speed, a jaw rejects an off-line shot', () => {
  for (const [index, p] of POCKETS.entries()) {
    const cue = ball(0, W / 2, H / 2)
    strike(cue, Math.atan2(p.y - cue.y, p.x - cue.x), 5.5, 0, 0)
    const { events } = settle([cue])
    assert.deepEqual(events.map(e => [e.kind, e.id, e.other]), [['pocket', 0, index]])
    assert.equal(cue.pocket, index)
  }
  const cue = ball(0, W / 2 + 0.045, 0.6)
  strike(cue, -Math.PI / 2, 1, 0, 0)
  const { events } = settle([cue])
  assert.equal(events[0].kind, 'rail')
  assert.ok(events[0].other >= 6, 'first rebound should be a jaw')
  assert.equal(cue.pocket, -1)
})

test('opposite side offsets give opposite rail deflections', () => {
  for (const side of [-1, 0, 1]) {
    const cue = ball(0, 0.44, 0.6)
    strike(cue, Math.PI, 2, side, 0)
    for (let tick = 0; tick < 120 && cue.vx < 0; tick++) step([cue])
    assert.ok(cue.vx > 0)
    assert.ok(side ? cue.vy * side < -0.1 : Math.abs(cue.vy) < 1e-9)
  }
})

test('maximum-speed breaks conserve bounds and repeat with a frozen 15-ball rack', () => {
  function run(angle: number) {
    const rack = [ball(0, W / 4, H / 2)]
    for (let row = 0; row < 5; row++) {
      for (let n = 0; n <= row; n++) {
        rack.push(ball(rack.length, 3 * W / 4 + Math.sqrt(3) * R * row, H / 2 + (2 * n - row) * R))
      }
    }
    strike(rack[0], angle, 12, 0, 0)
    const result = settle(rack, true)
    assert.ok(result.events.filter(e => e.kind === 'ball').length >= 15)
    return result
  }
  assert.deepEqual(run(0), run(0))
  run(0.021)
  run(-0.015)
})
