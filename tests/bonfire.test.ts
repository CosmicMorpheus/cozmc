import assert from 'node:assert/strict'
import { test } from 'node:test'
import { burnProgress, burnTotalLabel } from '../src/lib/bonfire'
import { BURN_GOAL } from '../src/config'
import { commaReadings, formatAmount, parseAmount, toBase, toWhole } from '../src/lib/format'

test('burn rejects ambiguous amounts instead of deleting their separators', () => {
  for (const s of ['', '   ', '10,50', '0,1', '1,5', '1,000', '1 5', '1_5', '1\u00a05', '1,,000.00', '10,00.2',
    '01,000.9', ',1', '1,2.00', '1.000,00', '-1', '1e3', '.', '1.', '∞', '0.0000001', '12.0000000']) {
    assert.equal(parseAmount(s), null, s)
  }
})

test('valid amounts retain all six decimals and correct grouping', () => {
  for (const [s, base, display] of [
    ['0.000001', 1n, '0.000001'], [' 10.50 ', 10_500_000n, '10.5'],
    ['1000', 1_000_000_000n, '1,000'], ['12,345.678901', 12_345_678_901n, '12,345.678901'],
    ['12345.678901', 12_345_678_901n, '12,345.678901'], ['1,234,567.000001', 1_234_567_000_001n, '1,234,567.000001'],
  ] as const) {
    assert.equal(parseAmount(s), base, s)
    assert.equal(formatAmount(base), display)
    assert.equal(parseAmount(String(toWhole(base))), base)
  }
})

test('spendable balance and Max round-trip across the entire supply range', () => {
  const max = 1_000_000_000_000_000n
  for (const units of [0n, 1n, 9n, 999999n, 1000000n, max - 1n, max]) {
    assert.equal(toBase(toWhole(units)), units)
    assert.equal(parseAmount(String(toWhole(units))), units)
  }
  for (let i = 1n; i < max; i += 123456789017n) assert.equal(toBase(toWhole(i)), i)
})

test('the final base unit decides completion, even when compact formatting would round up', () => {
  // the goal moved on to 25M when the community passed 10M on 19 Dec 2026 (BURN_GOAL in config.ts)
  assert.equal(BURN_GOAL.amount, 25_000_000)
  for (const [n, left, percent] of [
    [0, '25,000,000', '0%'], [0.000001, '24,999,999.999999', '<0.1%'],
    [10000901.015384, '14,999,098.984616', '40%'], [24950000, '50,000', '99.8%'],
    [24999999, '1', '99.9%'], [24999999.999999, '0.000001', '99.9%'],
    [25000000, '0', '100%'], [25000001, '0', '100%'],
  ] as const) {
    const progress = burnProgress(n)
    assert.equal(progress.done, left === '0')
    assert.equal(progress.percent, percent)
    assert.equal(progress.left, left)
    if (!progress.done) assert.notEqual(burnTotalLabel(n), '25M')
  }
  assert.equal(burnTotalLabel(0.000001), '0.000001')
  assert.equal(burnTotalLabel(24999999), '<25M')
  assert.equal(burnTotalLabel(25000000), '25M')
  assert.equal(burnProgress(25000001).exact, '25,000,001')
})

test('a comma entry offers its readings and never picks one', () => {
  for (const [s, readings] of [
    ['10,50', ['10.50']], ['1,5', ['1.5']], ['0,5', ['0.5']], ['1,500', ['1.500', '1500']], ['1,000,000', ['1000000']],
    ['1,0000000', []], ['0,0', []], [',5', []], ['1.000,50', []], ['1 5', []], ['12,345.678901', []], ['1000', []],
  ] as const) {
    assert.deepEqual(commaReadings(s), readings, s)
    for (const r of readings) assert.notEqual(parseAmount(r), null, r)
  }
})
