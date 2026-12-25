import test from 'node:test'
import assert from 'node:assert/strict'
import { DAILY_PRIZES } from '../src/config'
import { nextRotationUpdate, prizeGameId, prizeRotationAt, type PrizeRotationSchedule } from '../src/lib/prizeRotation'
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

/* ---------- Reaper Relics joins the prize games: Monday 21 Dec 2026, 00:00 UTC ---------- */

const RELICS_START = '2026-12-21'
const RELICS_ROTATION = ['reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run']
const relicsDay = dayOf(RELICS_START)
/** The schedule as it was before Reaper Relics was added, to prove no earlier day moves. */
const before: PrizeRotationSchedule = { ...DAILY_PRIZES, rotationUpdates: DAILY_PRIZES.rotationUpdates.filter(u => u.start !== RELICS_START) }

test('Reaper Relics joins at 00:00 UTC on Monday 21 Dec 2026, after every earlier rotation', () => {
  assert.equal(new Date(relicsDay * 86_400_000).getUTCDay(), 1, 'a Monday')
  assert.deepEqual(DAILY_PRIZES.rotationUpdates.map(u => u.start), ['2026-12-04', RELICS_START], 'the earlier entry stays, in date order')
  assert.deepEqual([...DAILY_PRIZES.rotationUpdates.at(-1)!.rotation], RELICS_ROTATION)
  assert.equal(before.rotationUpdates!.length, 1)
})

/** Released, but not a prize game until the founder picks a day (RELEASE-NIGHTSHIFT-SALVAGE.md). */
const NOT_YET_PRIZED = ['nightshift-salvage']

test('the five-game rotation holds every cabinet exactly once, but for the ones not yet in the prizes', () => {
  assert.deepEqual([...RELICS_ROTATION, ...NOT_YET_PRIZED].sort(), GAMES.map(g => g.id).sort())
})

test('adding Reaper Relics changes no earlier prize day, then cycles from Reaper Relics', () => {
  for (let day = originalStart - 365; day < relicsDay; day++) assert.equal(prizeGameId(day, DAILY_PRIZES), prizeGameId(day, before), `UTC day ${day}`)
  for (let offset = 0; offset < 15; offset++) assert.equal(prizeGameId(relicsDay + offset, DAILY_PRIZES), RELICS_ROTATION[offset % 5], `three full cycles, day ${offset}`)
  // the days around the change, as the Prizes page shows them
  const on = (date: string) => featuredGame(dayOf(date)).id
  assert.deepEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'].map(on),
    ['brick-by-brick', 'stardust-run', 'reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run', 'reapers-relics'])
})

test('across the change no game comes round again sooner than it did before', () => {
  const last = new Map<string, number>()
  for (let day = launch; day < relicsDay + 30; day++) {
    const id = prizeGameId(day, DAILY_PRIZES)
    if (last.has(id)) assert.ok(day - last.get(id)! >= 4, `${id} again after ${day - last.get(id)!} days, on UTC day ${day}`)
    last.set(id, day)
  }
})

test('the Prizes page announces the change until it starts, then the rules list the new rotation', () => {
  assert.equal(nextRotationUpdate(dayOf('2026-12-19'), DAILY_PRIZES)?.start, RELICS_START)
  assert.equal(nextRotationUpdate(relicsDay - 1, DAILY_PRIZES)?.start, RELICS_START, 'still on Sunday')
  assert.equal(nextRotationUpdate(relicsDay, DAILY_PRIZES), undefined, 'gone at 00:00 UTC on the day')
  assert.equal(nextRotationUpdate(launch - 1, DAILY_PRIZES)?.start, '2026-12-04', 'the earliest change to come is the one announced')
  assert.deepEqual([...prizeRotationAt(relicsDay - 1, DAILY_PRIZES).rotation], ['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick'])
  assert.deepEqual([...prizeRotationAt(relicsDay, DAILY_PRIZES).rotation], RELICS_ROTATION)
})

test('standings on a Reaper Relics prize day count only valid paid Daily runs on that game', () => {
  const day = relicsDay, t0 = day * 86_400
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
    run(W(9), 4300, { day: day - 1, time: t0 - 60 }),        // Sunday's run, on Infinity Maze's day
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
    assert.equal(featuredGame(day - 1).id, 'stardust-run', 'Sunday stays Infinity Maze, so a Reaper Relics run posted then wins nothing')
    assert.deepEqual(standings(day - 1, scores), [])
    assert.equal(featuredGame(day + 1).id, 'moon-bounce', 'the next day features the next game, so its runs wait for their own day')
  } finally {
    delete DAILY_PRIZES.voidScores[voided]
  }
})
