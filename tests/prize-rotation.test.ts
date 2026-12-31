import test from 'node:test'
import assert from 'node:assert/strict'
import { DAILY_PRIZES } from '../src/config'
import { firstPrizeDay, nextRotationUpdate, prizeGameId, prizeRotationAt, type PrizeRotationSchedule } from '../src/lib/prizeRotation'
import { GAMES } from '../src/arcade/games'
import { DAILY_MATCH_FROM } from '../src/arcade/games/cosmicPool'
import { featuredGame, localStart, standings, winners } from '../src/lib/dailyPrize'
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
const before: PrizeRotationSchedule = { ...DAILY_PRIZES, rotationUpdates: DAILY_PRIZES.rotationUpdates.filter(u => u.start < RELICS_START) }
/** When Nightshift Salvage joined, ending the five-game rotation (its own tests are below). */
const NIGHTSHIFT_START = '2026-12-31'
const nightshiftDay = dayOf(NIGHTSHIFT_START)
/** When COZMC Billiards joined, ending the six-game rotation (its own tests are at the end). */
const BILLIARDS_START = '2027-01-06'
const billiardsDay = dayOf(BILLIARDS_START)
const nightshiftEntry = DAILY_PRIZES.rotationUpdates.find(u => u.start === NIGHTSHIFT_START)!

test('Reaper Relics joins at 00:00 UTC on Monday 21 Dec 2026, after every earlier rotation', () => {
  assert.equal(new Date(relicsDay * 86_400_000).getUTCDay(), 1, 'a Monday')
  assert.deepEqual(DAILY_PRIZES.rotationUpdates.map(u => u.start), ['2026-12-04', RELICS_START, NIGHTSHIFT_START, BILLIARDS_START], 'every entry stays, in date order')
  assert.deepEqual([...DAILY_PRIZES.rotationUpdates[1].rotation], RELICS_ROTATION)
  assert.equal(before.rotationUpdates!.length, 1)
})

test('adding Reaper Relics changes no earlier prize day, then cycles from Reaper Relics', () => {
  for (let day = originalStart - 365; day < relicsDay; day++) assert.equal(prizeGameId(day, DAILY_PRIZES), prizeGameId(day, before), `UTC day ${day}`)
  assert.equal(nightshiftDay - relicsDay, 10)
  for (let offset = 0; offset < 10; offset++) assert.equal(prizeGameId(relicsDay + offset, DAILY_PRIZES), RELICS_ROTATION[offset % 5], `two full cycles, day ${offset}`)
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
  assert.equal(nextRotationUpdate(relicsDay, DAILY_PRIZES)?.start, NIGHTSHIFT_START, 'gone at 00:00 UTC on the day: the next change is the one announced')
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

/* ---------- Nightshift Salvage joins the prize games: Thursday 31 Dec 2026, 00:00 UTC ---------- */

const NIGHTSHIFT_ROTATION = ['nightshift-salvage', 'reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run']
const beforeNightshift: PrizeRotationSchedule = { ...DAILY_PRIZES, rotationUpdates: DAILY_PRIZES.rotationUpdates.filter(u => u.start < NIGHTSHIFT_START) }

test('Nightshift Salvage joins on Thursday 31 Dec 2026, and the six-game rotation holds every prize cabinet exactly once', () => {
  assert.equal(new Date(nightshiftDay * 86_400_000).getUTCDay(), 4, 'a Thursday')
  assert.deepEqual([...nightshiftEntry.rotation], NIGHTSHIFT_ROTATION)
  // COZMC Billiards came later and is not a prize game (the founder's call, 27 Dec 2026)
  assert.deepEqual([...NIGHTSHIFT_ROTATION].sort(), GAMES.map(g => g.id).filter(id => id !== 'cosmic-pool').sort())
})

test('adding Nightshift Salvage changes no earlier prize day, then cycles from Nightshift Salvage', () => {
  for (let day = originalStart - 365; day < nightshiftDay; day++) assert.equal(prizeGameId(day, DAILY_PRIZES), prizeGameId(day, beforeNightshift), `UTC day ${day}`)
  assert.equal(billiardsDay - nightshiftDay, 6, 'one full cycle, until COZMC Billiards joins')
  for (let offset = 0; offset < 6; offset++) assert.equal(prizeGameId(nightshiftDay + offset, DAILY_PRIZES), NIGHTSHIFT_ROTATION[offset], `day ${offset}`)
  assert.equal(prizeGameId(nightshiftDay, beforeNightshift), 'reapers-relics', 'it takes a day that was Reaper Relics\u2019 turn')
  assert.deepEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-05', '2027-01-06'].map(d => featuredGame(dayOf(d)).id),
    ['stardust-run', 'nightshift-salvage', 'reapers-relics', 'moon-bounce', 'stardust-run', 'cosmic-pool'])
  const last = new Map<string, number>()
  for (let day = relicsDay; day < nightshiftDay + 30; day++) {
    const id = prizeGameId(day, DAILY_PRIZES)
    if (last.has(id)) assert.ok(day - last.get(id)! >= 5, `${id} again after ${day - last.get(id)!} days`)
    last.set(id, day)
  }
})

test('the Prizes page announces Nightshift Salvage until 00:00 UTC on the day', () => {
  assert.equal(nextRotationUpdate(nightshiftDay - 1, DAILY_PRIZES)?.start, NIGHTSHIFT_START)
  assert.equal(nextRotationUpdate(nightshiftDay, DAILY_PRIZES)?.start, BILLIARDS_START, 'gone at 00:00 UTC on the day: the next change is the one announced')
  assert.deepEqual([...prizeRotationAt(nightshiftDay, DAILY_PRIZES).rotation], NIGHTSHIFT_ROTATION)
})

test('a Nightshift Salvage prize day counts Daily runs up to 1,850, and never a longer Free Play score', () => {
  const day = nightshiftDay, t0 = day * 86_400
  const W = (n: number) => `PILOT${n}`.padEnd(58, 'Q')
  let n = 0
  const run = (player: string, score: number, o: Partial<ScoreTx> = {}): ScoreTx =>
    ({ txid: `N${++n}`, player, game: 'nightshift-salvage', score, ms: 240_000, round: 1000 + n, time: t0 + n * 60, day, group: `NG${n}`, legacy: false, ...o })
  const raw = [
    run(W(1), 1700), run(W(2), 1850), run(W(3), 1850),        // a tie at the top: the earlier post ranks first
    run(W(4), 1851),                                          // more than one Daily run can be worth
    run(W(5), 9000, { day: undefined }),                      // a Free Play climb
    run(W(6), 1600),
  ]
  const burns = raw.map((r, i) => ({ txid: `NB${i}`, sender: r.player, amount: 10, round: r.round, time: r.time, wish: '', group: r.group } as Burn))
  const { scores } = joinScoresAndBurns(raw, burns)
  assert.deepEqual(winners(day, scores).map(s => [s.rank, s.player, s.score, s.prize]), [[1, W(2), 1850, 5000], [2, W(3), 1850, 3000], [3, W(1), 1700, 1000]])
})

/* ---------- COZMC Billiards joins the prize games: Wednesday 6 Jan 2027, 00:00 UTC ---------- */

const BILLIARDS_ROTATION = ['cosmic-pool', ...NIGHTSHIFT_ROTATION]
const beforeBilliards: PrizeRotationSchedule = { ...DAILY_PRIZES, rotationUpdates: DAILY_PRIZES.rotationUpdates.filter(u => u.start < BILLIARDS_START) }

test('COZMC Billiards joins on Wednesday 6 Jan 2027, and the seven-game rotation holds every cabinet exactly once', () => {
  assert.equal(new Date(billiardsDay * 86_400_000).getUTCDay(), 3, 'a Wednesday')
  assert.equal(DAILY_PRIZES.rotationUpdates.at(-1)!.start, BILLIARDS_START)
  assert.deepEqual([...DAILY_PRIZES.rotationUpdates.at(-1)!.rotation], BILLIARDS_ROTATION)
  assert.deepEqual([...BILLIARDS_ROTATION].sort(), GAMES.map(g => g.id).sort())
})

test('adding COZMC Billiards changes no earlier prize day, takes Nightshift Salvage’s turn, and brings no game back sooner', () => {
  for (let day = originalStart - 365; day < billiardsDay; day++) assert.equal(prizeGameId(day, DAILY_PRIZES), prizeGameId(day, beforeBilliards), `UTC day ${day}`)
  for (let offset = 0; offset < 21; offset++) assert.equal(prizeGameId(billiardsDay + offset, DAILY_PRIZES), BILLIARDS_ROTATION[offset % 7], `three full cycles, day ${offset}`)
  assert.equal(prizeGameId(billiardsDay, beforeBilliards), 'nightshift-salvage')
  const last = new Map<string, number>()
  for (let day = nightshiftDay; day < billiardsDay + 30; day++) {
    const id = prizeGameId(day, DAILY_PRIZES)
    if (last.has(id)) assert.ok(day - last.get(id)! >= 6, `${id} again after ${day - last.get(id)!} days`)
    last.set(id, day)
  }
})

test('the Prizes page announces COZMC Billiards until 00:00 UTC on the day, and its Daily match has begun before then', () => {
  assert.equal(nextRotationUpdate(billiardsDay - 1, DAILY_PRIZES)?.start, BILLIARDS_START)
  assert.equal(nextRotationUpdate(billiardsDay, DAILY_PRIZES), undefined)
  assert.ok(dayOf(DAILY_MATCH_FROM) < billiardsDay, 'no prize day has the five-shot Daily')
})

test('a COZMC Billiards prize day counts believable Daily matches only, the earlier of two equal scores first', () => {
  const t0 = billiardsDay * 86_400, id = (n: number) => `PLAYER${n}`
  const run = (n: number, score: number, ms: number, at: number, day: number | null = billiardsDay): ScoreTx =>
    ({ txid: `b${n}-${at}`, player: id(n), game: 'cosmic-pool', score, ms, day: day ?? undefined, time: t0 + at } as ScoreTx)
  const rows = standings(billiardsDay, [
    run(1, 4200, 300_000, 900), run(2, 4200, 300_000, 600), run(3, 3900, 200_000, 100), run(4, 1400, 200_000, 50),
    run(5, 5001, 900_000, 60), run(6, 5000, 20_000, 70), run(7, 5000, 300_000, 80, null), run(8, 5000, 300_000, 90, billiardsDay - 1),
  ])
  assert.deepEqual(rows.map(r => [r.player, r.prize]), [[id(2), 5000], [id(1), 3000], [id(3), 1000], [id(4), 0]])
})

test('a game is marked as new on its first prize day only', () => {
  const day = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)
  const marked = Array.from({ length: day('2027-01-31') - originalStart }, (_, i) => originalStart + i).filter(d => firstPrizeDay(d, DAILY_PRIZES))
  assert.deepEqual(marked.map(d => [new Date(d * 86_400_000).toISOString().slice(0, 10), prizeGameId(d, DAILY_PRIZES)]),
    [['2026-12-04', 'stardust-run'], ['2026-12-21', 'reapers-relics'], ['2026-12-31', 'nightshift-salvage'], ['2027-01-06', 'cosmic-pool']])
})

test('when a prize day begins on the visitor’s own clock', () => {
  const zone = process.env.TZ, day = Math.floor(Date.UTC(2027, 0, 1) / 86_400_000)
  try {
    for (const [tz, says] of [['America/New_York', { time: '7:00 PM', before: true }], ['America/Los_Angeles', { time: '4:00 PM', before: true }], ['Europe/Berlin', { time: '1:00 AM', before: false }],
      ['Asia/Kolkata', { time: '5:30 AM', before: false }], ['Pacific/Kiritimati', { time: '2:00 PM', before: false }], ['UTC', null]] as const) {
      process.env.TZ = tz; const start = localStart(day)
      assert.deepEqual(start && { ...start, time: start.time.replace(/\s/g, ' ') }, says, tz)
    }
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone }
})
