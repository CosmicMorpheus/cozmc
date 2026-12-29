import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { GAMES, gameById } from '../src/arcade/games'
import { DAILY_PRIZES } from '../src/config'
import { plausible } from '../src/arcade/types'

const root = join(import.meta.dirname, '..')

test('COZMC Billiards is the last released cabinet, under its permanent id, and tops out at 5,000', () => {
  assert.deepEqual(GAMES.map(g => g.id), ['moon-bounce', 'brick-by-brick', 'moonshot', 'stardust-run', 'reapers-relics', 'nightshift-salvage', 'cosmic-pool'])
  const pool = gameById('cosmic-pool')!
  assert.equal(pool.title, 'COZMC Billiards')
  assert.equal(pool.maxScore, 5000)
  assert.ok(plausible(pool, 5000, 20_000) && !plausible(pool, 5001, 600_000))
})

test('it is not a prize game: that takes a dated entry on a day the founder picks', () => {
  for (const r of [DAILY_PRIZES.rotation, ...DAILY_PRIZES.rotationUpdates.map(u => u.rotation)]) assert.ok(!r.includes('cosmic-pool'))
})

test('no game picture is imported up front: the daily payout job loads the registry in Node, which cannot import one', () => {
  for (const f of ['cosmicPool.ts', 'pool/spheres.ts', 'pool/table.ts', 'pool/ui.ts', 'pool/session.ts'])
    assert.doesNotMatch(readFileSync(join(root, 'src/arcade/games', f), 'utf8'), /^import .*\.(png|webp|jpe?g)'/m, f)
})
