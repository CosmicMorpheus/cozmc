import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GAMES, gameById } from '../src/arcade/games'
import { DAILY_PRIZES } from '../src/config'
import { plausible } from '../src/arcade/types'
import { DAILY_MATCH_FROM } from '../src/arcade/games/cosmicPool'

const root = join(import.meta.dirname, '..')

test('COZMC Billiards is the last released cabinet, under its permanent id, and tops out at 5,000', () => {
  assert.deepEqual(GAMES.map(g => g.id), ['moon-bounce', 'brick-by-brick', 'moonshot', 'stardust-run', 'reapers-relics', 'nightshift-salvage', 'cosmic-pool'])
  const pool = gameById('cosmic-pool')!
  assert.equal(pool.title, 'COZMC Billiards')
  assert.equal(pool.maxScore, 5000)
  assert.ok(plausible(pool, 5000, 20_000) && !plausible(pool, 5001, 600_000))
})

test('it is a prize game only from its own dated entry, 6 Jan 2027', () => {
  assert.deepEqual(DAILY_PRIZES.rotationUpdates.filter(u => (u.rotation as readonly string[]).includes('cosmic-pool')).map(u => u.start), ['2027-01-06'])
  assert.ok(!(DAILY_PRIZES.rotation as readonly string[]).includes('cosmic-pool'))
})

test('the five-shot Dailies keep the limits they were played under; a Daily match has to last', () => {
  const pool = gameById('cosmic-pool')!, change = Date.parse(`${DAILY_MATCH_FROM}T00:00:00Z`) / 1000, day = change / 86_400
  assert.ok(plausible(pool, 5000, 20_000, change - 60, day - 1) && plausible(pool, 5000, 20_000, change + 600, day - 1), 'also when posted just after midnight')
  assert.ok(!plausible(pool, 5000, 20_000, change + 86_400, day + 1) && plausible(pool, 5000, 60_000, change + 86_400, day + 1))
  assert.ok(plausible(pool, 5000, 20_000, change + 86_400), 'Free Play’s five shots stay quick')
})

test('no game picture is imported up front: the daily payout job loads the registry in Node, which cannot import one', () => {
  for (const f of ['cosmicPool.ts', 'pool/spheres.ts', 'pool/table.ts', 'pool/ui.ts', 'pool/session.ts'])
    assert.doesNotMatch(readFileSync(join(root, 'src/arcade/games', f), 'utf8'), /^import .*\.(png|webp|jpe?g)'/m, f)
})
