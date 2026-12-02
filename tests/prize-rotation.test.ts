import test from 'node:test'
import assert from 'node:assert/strict'
import { DAILY_PRIZES } from '../src/config'
import { prizeGameId, type PrizeRotationSchedule } from '../src/lib/prizeRotation'

const dayOf = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
const launch = dayOf('2026-12-04')
const originalStart = dayOf(DAILY_PRIZES.start)

test('all pre-launch prize days retain the original three-game schedule', () => {
  const original = ['moon-bounce', 'moonshot', 'brick-by-brick']
  // Includes pre-start dates supported by the old positive-modulo calculation.
  for (let day = originalStart - 365; day < launch; day++) {
    const index = ((day - originalStart) % original.length + original.length) % original.length
    assert.equal(prizeGameId(day, DAILY_PRIZES), original[index], `UTC day ${day}`)
  }
})

test('Stardust Run starts at the configured UTC day boundary and repeats every four days', () => {
  assert.equal(DAILY_PRIZES.rotationUpdates[0].start, '2026-12-04')
  assert.equal(prizeGameId(launch - 1, DAILY_PRIZES), 'moon-bounce')
  const expected = ['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick']
  for (let offset = 0; offset < 12; offset++) {
    assert.equal(prizeGameId(launch + offset, DAILY_PRIZES), expected[offset % 4])
  }
})

test('the newest effective rotation wins without changing older epochs', () => {
  const schedule: PrizeRotationSchedule = {
    start: '2026-11-09', rotation: ['old-a', 'old-b'],
    rotationUpdates: [
      { start: '2027-01-01', rotation: ['newest'] },
      { start: '2026-12-04', rotation: ['new-a', 'new-b', 'new-c'] },
    ],
  }
  assert.equal(prizeGameId(dayOf('2026-11-10'), schedule), 'old-b')
  assert.equal(prizeGameId(dayOf('2026-12-04'), schedule), 'new-a')
  assert.equal(prizeGameId(dayOf('2026-12-05'), schedule), 'new-b')
  assert.equal(prizeGameId(dayOf('2027-01-01'), schedule), 'newest')
  assert.equal(prizeGameId(dayOf('2027-01-05'), schedule), 'newest')
})

test('the existing top-three prize amounts remain unchanged', () => {
  assert.deepEqual(DAILY_PRIZES.prizes, [5_000, 3_000, 1_000])
})
