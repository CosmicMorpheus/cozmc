import { test } from 'node:test'
import assert from 'node:assert/strict'
import { seedFor } from '../src/lib/daily'
import { SALVAGE_ID, verifyDaily } from '../src/arcade/games/salvageDaily'
import { createSalvageState, FERRY_TICKS, LIMIT_TICKS, MAX_SCORE, recorder, RULES, STEPS, tickSalvage, verify } from '../src/arcade/games/salvageEngine'
import { gunner } from './salvageBot'

const day = 20811
const seed = seedFor(SALVAGE_ID, day)
function fly() {
  const s = createSalvageState(seed), rec = recorder(seed, day), pilot = gunner(70)
  while (!s.over) {
    const input = pilot(s)
    rec.note(s, input)
    tickSalvage(s, input)
  }
  return rec.finish(s)
}
const run = fly()

test('a saved Daily replays under the expected rules on its original day', () => {
  assert.equal(SALVAGE_ID, 'nightshift-salvage')
  const cached = JSON.parse(JSON.stringify(run))
  assert.deepEqual(verifyDaily(cached, day), { ok: true, score: run.score, ticks: run.ticks, why: '' })
  assert.deepEqual(cached, run)
})

test('a valid replay with a relabelled day cannot pass as today’s Daily', () => {
  const relabelled = { ...run, day: day + 1 }
  assert.ok(verify(relabelled).ok)
  assert.equal(verifyDaily(relabelled, day + 1).ok, false)
  assert.equal(verifyDaily(run, day + 1).ok, false)
  for (const expected of [NaN, -1, 1.25, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(verifyDaily({ ...run, day: expected, seed: seedFor(SALVAGE_ID, expected) }, expected).ok, false)
  }
})

test('missing or invalid Daily identity, equipment and result fields are rejected before replay', () => {
  for (const patch of [
    { day: undefined }, { day: String(day) }, { seed: undefined }, { seed: seed + 2 ** 32 },
    { rules: RULES - 1 }, { rules: undefined }, { rules: { toString: 0 } },
    { tier: 1 }, { tier: undefined }, { fast: true }, { fast: 0 },
    { score: -1 }, { score: 3.5 }, { score: MAX_SCORE + 1 }, { ticks: 0 }, { ticks: LIMIT_TICKS + FERRY_TICKS },
  ]) {
    const result = verifyDaily({ ...run, ...patch }, day)
    assert.ok(!result.ok && result.ticks === 0 && result.score === 0 && result.why)
  }
})

test('malformed cache entries and invalid input changes are rejected before replay', () => {
  for (const value of [null, undefined, 0, false, 'bad cache', [], {}]) assert.equal(verifyDaily(value, day).ok, false)
  for (const changes of [
    null, {}, new Array(run.ticks + 1), [null], [[0, 0, 0]], [[0, 0, 0, 1, 0]],
    [[-1, 0, 0, 0]], [[run.ticks, 0, 0, 0]], [[1, 0, 0, 0], [1, 1, 0, 0]], [[2, 0, 0, 1], [1, 0, 0, 2]],
    [[0, -STEPS - 1, 0, 0]], [[0, 0, STEPS + 1, 0]], [[0, 0, 1.5, 0]], [[0, 0, 0, 4]], [[0, 0, 0, '1']],
  ]) {
    const result = verifyDaily({ ...run, changes }, day)
    assert.ok(!result.ok && result.ticks === 0 && result.why)
  }
})

test('a plausible but incorrect score or finish tick is caught by replay', () => {
  for (const altered of [{ ...run, score: run.score - 1 }, { ...run, ticks: run.ticks + 1 }]) {
    const result = verifyDaily(altered, day)
    assert.equal(result.ok, false)
    assert.deepEqual(result, verify(altered))
    assert.equal(result.score, run.score)
    assert.equal(result.ticks, run.ticks)
  }
})
