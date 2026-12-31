/* The community burn goals: the 10M milestone (19 Dec 2026), its celebration window, and the next goal. `npm test`. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { BURN_GOAL, BURN_MILESTONES } from '../src/config'
import { celebrating, lastMilestone, reachedOn, type BurnMilestone } from '../src/lib/milestones'

test('10M was reached on Dec 19, 2026, and 25M (in total, a milestone with no promise) is next', () => {
  const ten = BURN_MILESTONES.find(m => m.amount === 10_000_000)
  assert.ok(ten)
  assert.equal(reachedOn(ten), 'December 19, 2026')
  assert.equal(ten.unlocked, 'the next arcade game', 'what the site promised for 10M stays on record')
  assert.deepEqual(BURN_GOAL, { amount: 25_000_000 }, 'the next goal counts the total burned and promises nothing yet')
  assert.ok(BURN_MILESTONES.every(m => m.amount < BURN_GOAL.amount), 'the next goal is above every goal reached')
  assert.deepEqual(BURN_MILESTONES.map(m => m.amount), [...BURN_MILESTONES.map(m => m.amount)].sort((a, b) => a - b), 'oldest first')
  assert.equal(lastMilestone(), BURN_MILESTONES.at(-1))
})

test('the banner runs from the moment of the milestone for the seven days after launch (19 Dec), then stops by itself', () => {
  const ten = BURN_MILESTONES[0]
  assert.equal(celebrating(Date.parse('2026-12-19T12:51:59Z')), null, 'not before it happened')
  assert.equal(celebrating(Date.parse('2026-12-19T12:52:00Z')), ten)
  assert.equal(celebrating(Date.parse('2026-12-26T23:59:59Z')), ten, 'through Dec 26 (UTC)')
  assert.equal(celebrating(Date.parse('2026-12-27T00:00:00Z')), null, 'gone at celebrateUntil')
  assert.ok(Date.parse(ten.celebrateUntil!) - Date.parse('2026-12-20T00:00:00Z') === 7 * 86_400_000, 'seven whole days after launch day')
})

test('with two milestones on, the newer one is celebrated; one without celebrateUntil never is', () => {
  const list: BurnMilestone[] = [
    { amount: 10, reached: '2027-01-01T00:00:00Z', celebrateUntil: '2027-03-01T00:00:00Z' },
    { amount: 25, reached: '2027-02-01T00:00:00Z', celebrateUntil: '2027-02-15T00:00:00Z' },
    { amount: 50, reached: '2027-02-02T00:00:00Z' },
  ]
  assert.equal(celebrating(Date.parse('2027-01-15T00:00:00Z'), list)?.amount, 10)
  assert.equal(celebrating(Date.parse('2027-02-10T00:00:00Z'), list)?.amount, 25)
  assert.equal(celebrating(Date.parse('2027-02-20T00:00:00Z'), list)?.amount, 10)
  assert.equal(celebrating(Date.parse('2027-03-02T00:00:00Z'), list), null)
  assert.equal(lastMilestone([]), null)
})
