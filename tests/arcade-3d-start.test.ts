import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ON_KEY, TIER_KEY, heed, resting, startIn3D, tooSlow } from '../src/arcade/gfx/choice'

const browser = (kept: Record<string, string> = {}) => ({ kept, get: (k: string) => kept[k] ?? null, set: (k: string, v: string) => { kept[k] = v } })
const DAY = 86_400_000, NOW = Date.UTC(2026, 11, 30, 12)

test('an old "off" or "too slow" is forgotten once, so the games start in 3D', () => {
  const b = browser({ [ON_KEY]: 'off', [TIER_KEY]: 'classic' })
  startIn3D(b.get, b.set)
  assert.equal(b.kept[ON_KEY], 'on')
  assert.equal(b.kept[TIER_KEY], 'low')
})

test('a choice of the original graphics made since then is kept', () => {
  const b = browser()
  startIn3D(b.get, b.set)
  b.set(ON_KEY, 'off')
  startIn3D(b.get, b.set)
  assert.equal(b.kept[ON_KEY], 'off')
})

test('a quality learned earlier is kept', () => {
  const b = browser({ [TIER_KEY]: 'high' })
  startIn3D(b.get, b.set)
  assert.equal(b.kept[TIER_KEY], 'high')
})

test('too slow even at Low: the original graphics for a week, then 3D is tried again', () => {
  const kept = tooSlow(NOW)
  assert.equal(resting(kept, NOW), true)
  assert.equal(resting(kept, NOW + 6 * DAY), true)
  assert.equal(resting(kept, NOW + 7 * DAY), false)
  assert.equal(resting(kept, NOW - 2 * DAY), false, 'a clock set back does not hold it for longer')
  for (const other of [null, 'low', 'medium', 'classic', 'classic@x']) assert.equal(resting(other, NOW), false)
})

test('a start that finds the note of a try that ended badly goes one tier lower, and from Low to the original picture until the day is over', () => {
  const today = `off@${Math.floor(NOW / DAY)}`
  assert.deepEqual(heed(null, 'medium', NOW), { tier: 'medium', note: null }, 'no note: as it was')
  assert.deepEqual(heed('high', 'high', NOW), { tier: 'medium', note: null })
  assert.deepEqual(heed('medium', 'medium', NOW), { tier: 'low', note: null })
  assert.deepEqual(heed('high', 'medium', NOW), { tier: 'medium', note: null }, 'a better tier was being tried: back to the usual one')
  assert.deepEqual(heed('medium', 'low', NOW), { tier: 'low', note: null })
  assert.deepEqual(heed('low', 'low', NOW), { tier: null, note: today })
  assert.deepEqual(heed(today, 'low', NOW + DAY / 3), { tier: null, note: today }, 'for the rest of the day')
  assert.deepEqual(heed(today, 'low', NOW + DAY), { tier: 'low', note: null }, 'and no longer')
  assert.deepEqual(heed('rubbish', 'medium', NOW), { tier: 'medium', note: null })
})
