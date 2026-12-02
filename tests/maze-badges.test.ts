import test from 'node:test'
import assert from 'node:assert/strict'
import { ACHIEVEMENTS, gameEvent, getProfile } from '../src/lib/profile'

const has = (id: string) => !!getProfile().achievements[id]

test('every badge id is unique and there are 30', () => {
  assert.equal(new Set(ACHIEVEMENTS.map(a => a.id)).size, ACHIEVEMENTS.length)
  assert.equal(ACHIEVEMENTS.length, 30)
})

test('Infinity Maze events unlock its badges at the right moments', () => {
  gameEvent('maze-catch', 1)
  assert.ok(has('turn-the-chase')); assert.ok(!has('supernova-sweep'))
  gameEvent('maze-catch', 3)
  assert.ok(has('supernova-sweep'))

  gameEvent('maze-orbit', 2)          // the orbit number after the first clear
  assert.ok(has('first-orbit')); assert.ok(!has('star-sweeper'))
  gameEvent('maze-orbit', 3)          // cleared twice in one run
  assert.ok(has('star-sweeper'))

  gameEvent('maze-stars', 600)
  assert.ok(!has('stargazer'))
  gameEvent('maze-stars', 400)        // stardust adds up across runs
  assert.ok(has('stargazer'))
})

test('maze events do not unlock other games’ badges', () => {
  for (const id of ['first-stomp', 'chain-5', 'first-line', 'quad', 'slingshot', 'chain-reaction']) assert.ok(!has(id), id)
})
