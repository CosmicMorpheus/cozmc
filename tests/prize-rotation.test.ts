import test from 'node:test'
import assert from 'node:assert/strict'
import { DAILY_PRIZES } from '../src/config'
import { prizeGameId, type PrizeRotation, type PrizeRotationSchedule } from '../src/lib/prizeRotation'
import { GAMES } from '../src/arcade/games'
import { featuredGame, standings, winners } from '../src/lib/dailyPrize'
import { joinScoresAndBurns } from '../src/lib/boards'
import type { Burn, ScoreTx } from '../src/lib/chain'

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

/* ---------- Reaper Relics: a future five-game rotation (fixture only; no launch day is approved) ---------- */

const FIXTURE_START = '2027-02-01'   // stands in for the approved date; see RELEASE-REAPER-RELICS.md
const RELEASE_ROTATION = ['reapers-relics', 'stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick']
const withRelease: PrizeRotationSchedule = { ...DAILY_PRIZES, rotationUpdates: [...DAILY_PRIZES.rotationUpdates, { start: FIXTURE_START, rotation: RELEASE_ROTATION }] }

test('production keeps the current rotation until a Reaper Relics launch day is approved', () => {
  assert.equal(DAILY_PRIZES.rotationUpdates.length, 1)
  assert.ok(![DAILY_PRIZES.rotation, ...DAILY_PRIZES.rotationUpdates.map(u => u.rotation)].some(r => r.includes('reapers-relics')))
})

test('the proposed five-game rotation holds every cabinet exactly once', () => {
  assert.deepEqual([...RELEASE_ROTATION].sort(), GAMES.map(g => g.id).sort())
})

test('a dated five-game update changes no earlier prize day, then cycles from Reaper Relics', () => {
  const release = dayOf(FIXTURE_START)
  for (let day = originalStart - 365; day < release; day++) assert.equal(prizeGameId(day, withRelease), prizeGameId(day, DAILY_PRIZES), `UTC day ${day}`)
  assert.equal(prizeGameId(release - 1, withRelease), prizeGameId(release - 1, DAILY_PRIZES), 'the day before is untouched')
  for (let offset = 0; offset < 10; offset++) assert.equal(prizeGameId(release + offset, withRelease), RELEASE_ROTATION[offset % 5], `two full cycles, day ${offset}`)
})

test('standings on a Reaper Relics prize day count only valid paid Daily runs on that game', () => {
  const updates = DAILY_PRIZES.rotationUpdates as unknown as PrizeRotation[]
  updates.push({ start: FIXTURE_START, rotation: RELEASE_ROTATION })
  const day = dayOf(FIXTURE_START), t0 = day * 86_400
  const W = (n: number) => `WALLET${n}`.padEnd(58, 'Q')
  const RELICS_MAX = GAMES.find(g => g.id === 'reapers-relics')!.maxScore
  let n = 0
  const run = (player: string, score: number, o: Partial<ScoreTx> = {}): ScoreTx =>
    ({ txid: `T${++n}`, player, game: 'reapers-relics', score, ms: 60_000, round: 1000 + n, time: t0 + n * 60, day, group: `G${n}`, legacy: false, ...o })
  const raw: ScoreTx[] = [
    run(W(1), 4200), run(W(1), 4600),                        // the same wallet twice: its best counts
    run(W(2), 4450), run(W(3), 4450),                        // a tie: the earlier post ranks first
    run(W(4), 5000, { game: 'stardust-run' }),               // another game's Daily that day
    run(W(5), 4700, { day: undefined }),                     // a free-play post
    run(W(6), 4800, { group: 'NO-BURN' }),                   // its burn never landed
    run(DAILY_PRIZES.payer, 5100),                           // the prize wallet can't win
    run(W(7), 4900),                                         // voided below
    run(W(8), RELICS_MAX + 1),                               // above the best possible score
    run(W(9), 4300, { day: day - 1, time: t0 - 60 }),        // yesterday's run
    run(W(10), 3000, { time: t0 + 86_400 + 5 * 60 }),        // posted at 00:05 the next day for this day (the grace window)
    run(W(11), 3100, { day: day + 1, time: t0 + 86_400 + 20 * 60 }),  // tomorrow's Daily
  ]
  const voided = raw.find(r => r.player === W(7))!.txid
  DAILY_PRIZES.voidScores[voided] = 'test'
  try {
    const burns = raw.filter(r => r.group !== 'NO-BURN').map((r, i) => ({ txid: `B${i}`, sender: r.player, amount: 10, round: r.round, time: r.time, wish: '', group: r.group } as Burn))
    const { scores } = joinScoresAndBurns(raw, burns)
    assert.equal(featuredGame(day).id, 'reapers-relics')
    assert.deepEqual(standings(day, scores).map(s => [s.player, s.score, s.prize]), [
      [W(1), 4600, 5000], [W(2), 4450, 3000], [W(3), 4450, 1000], [W(10), 3000, 0],
    ])
    assert.deepEqual(winners(day, scores).map(s => [s.rank, s.player, s.prize]), [[1, W(1), 5000], [2, W(2), 3000], [3, W(3), 1000]], 'the payout job pays these three')
    assert.equal(featuredGame(day + 1).id, 'stardust-run', 'the next day features the next game, so its runs wait for their own day')
  } finally {
    updates.pop(); delete DAILY_PRIZES.voidScores[voided]
  }
  assert.equal(DAILY_PRIZES.rotationUpdates.length, 1, 'the fixture is removed again')
})
