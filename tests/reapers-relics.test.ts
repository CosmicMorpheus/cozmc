import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  FACE_COUNT, HINTS, LAYOUT, MATCH_LOCK_MS, MAX_SCORE, MIN_CLEAR_MS, PAIRS, SLOTS, TILES,
  advance, blockReason, breakdown, createRelics, deal, hint, isStuck, legalPairs, peelRemoval, replays,
  score, slotAt, solve, tap, undo, type RelicsState,
} from '../src/arcade/games/reapersRelicsEngine'
import { seedFor, utcDay } from '../src/lib/daily'

const full = () => new Array<boolean>(TILES).fill(true)
/** Plays a removal order with a fixed wait before each pair. */
function play(s: RelicsState, order: readonly (readonly [number, number])[], waitMs = MATCH_LOCK_MS) {
  for (const [a, b] of order) {
    advance(s, waitMs)
    assert.equal(tap(s, a).type, 'select')
    const r = tap(s, b)
    assert.equal(r.type, 'match')
  }
}
const at = (x: number, y: number, z: number) => slotAt(x, y, z)

test('the layout is three layers of one 6 × 6 grid: 32, 12 and 4 stones', () => {
  assert.equal(TILES, 48); assert.equal(PAIRS, 24)
  assert.deepEqual([0, 1, 2].map(z => SLOTS.filter(s => s.z === z).length), [32, 12, 4])
  for (const rows of LAYOUT) { assert.equal(rows.length, 6); for (const r of rows) assert.equal(r.length, 6) }
  // every row of every layer holds an even number of stones (the fallback deal peels them in pairs)
  for (let z = 0; z < 3; z++) for (let y = 0; y < 6; y++) assert.equal(SLOTS.filter(s => s.z === z && s.y === y).length % 2, 0)
})

test('1,000 seeded deals: four of each face, at least two opening pairs, and a solution that replays to an empty board', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const { faces, solution } = deal(seed)
    const counts = new Array(FACE_COUNT).fill(0); faces.forEach(f => counts[f]++)
    assert.ok(counts.every(c => c === 4), `seed ${seed}: four copies of each face`)
    assert.ok(legalPairs(faces, full()).length >= 2, `seed ${seed}: two different opening matches`)
    assert.ok(replays(faces, solution), `seed ${seed}: solution replays`)
    // and through the game's own moves
    const s = createRelics(seed); play(s, solution)
    assert.ok(s.present.every(p => !p) && s.finishedMs !== null, `seed ${seed}: cleared by play`)
  }
})

test('deals depend only on the seed, including seed zero and today’s Daily seed', () => {
  assert.deepEqual(deal(0), deal(0))
  const today = seedFor('reapers-relics', utcDay())
  assert.deepEqual(createRelics(today).faces, createRelics(today).faces)
  assert.notDeepEqual(deal(1).faces, deal(2).faces)
})

test('the fallback deal peels row ends from the top layer down and is always legal', () => {
  const order = peelRemoval()
  assert.equal(order.length, PAIRS)
  const faces = new Array<number>(TILES).fill(0)
  order.forEach(([a, b], i) => { faces[a] = faces[b] = Math.floor(i / 2) % FACE_COUNT })
  assert.ok(replays(faces, order))
})

test('covered stones and stones with both sides held are blocked; an open side frees a stone', () => {
  const p = full()
  assert.equal(blockReason(p, at(2, 2, 2)), null, 'top layer is open')
  assert.equal(blockReason(p, at(2, 2, 1)), 'covered', 'middle under the top is covered')
  assert.equal(blockReason(p, at(1, 2, 1)), null, 'middle row end is open')
  assert.equal(blockReason(p, at(1, 1, 0)), 'sides', 'base inside a row is held on both sides')
  assert.equal(blockReason(p, at(1, 0, 0)), null, 'base row 0 starts at column 1: its left is empty')
  assert.equal(blockReason(p, at(0, 1, 0)), null, 'base row end')
  p[at(0, 1, 0)] = false
  assert.equal(blockReason(p, at(1, 1, 0)), null, 'freed once its left neighbour goes')
})

test('taps: blocked taps cost nothing, a second tap deselects, a mismatch selects the new stone, a match needs both open', () => {
  const s = createRelics(7)
  const blocked = at(2, 2, 1)
  const before = JSON.stringify(s)
  assert.deepEqual(tap(s, blocked), { type: 'blocked', id: blocked, reason: 'covered' })
  assert.equal(JSON.stringify(s), before, 'a blocked tap changes nothing')
  assert.equal(score(s), 0)
  const [a, b] = legalPairs(s.faces, s.present)[0]
  assert.equal(tap(s, a).type, 'select')
  assert.equal(tap(s, a).type, 'deselect')
  const other = SLOTS.find(t => blockReason(s.present, t.id) === null && s.faces[t.id] !== s.faces[a])!.id
  tap(s, a)
  assert.deepEqual(tap(s, other), { type: 'mismatch', id: other, previous: a })
  assert.equal(s.selected, other)
  tap(s, other); tap(s, a)
  assert.deepEqual(tap(s, b), { type: 'match', a, b, won: false })
  assert.equal(s.present[a] || s.present[b], false)
  assert.equal(score(s), 100)
})

test('rapid taps wait out the 250 ms match lock, measured in play time', () => {
  const s = createRelics(11)
  const [[a, b], [c, d]] = deal(11).solution
  tap(s, a); tap(s, b)
  assert.equal(tap(s, c).type, 'busy', 'a tap straight after a match is ignored')
  advance(s, MATCH_LOCK_MS - 1)
  assert.equal(tap(s, c).type, 'busy')
  advance(s, 1)
  assert.equal(tap(s, c).type, 'select'); assert.equal(tap(s, d).type, 'match')
})

test('a clear finishes once, then nothing moves', () => {
  const s = createRelics(3)
  play(s, deal(3).solution)
  const finished = s.finishedMs
  assert.equal(finished, PAIRS * MATCH_LOCK_MS)
  advance(s, 5000)
  assert.equal(s.finishedMs, finished, 'the clock stops at the last pair')
  assert.equal(tap(s, 0).type, 'busy'); assert.equal(undo(s), null); assert.equal(hint(s).type, 'stuck')
})

test('undo puts both stones back, costs 50 every time, and never refunds hints or time', () => {
  const s = createRelics(5), [first, second] = deal(5).solution
  play(s, [first])
  assert.equal(hint(s).type, 'hint')
  advance(s, 1000)
  const before = s.activeMs
  assert.deepEqual(undo(s), first)
  assert.ok(s.present[first[0]] && s.present[first[1]])
  assert.equal(s.selected, null)
  assert.deepEqual([s.hintsUsed, s.undosUsed, s.activeMs], [1, 1, before])
  assert.equal(score(s), 0, '0 pairs, 150 help, floored at zero')
  play(s, [first, second])
  assert.equal(score(s), 200 - 150)
  assert.equal(undo(createRelics(5)), null, 'nothing to undo at the start')
})

test('three hints per run, each a pair that can be taken now', () => {
  const s = createRelics(9)
  for (let i = 0; i < HINTS; i++) {
    const r = hint(s)
    assert.equal(r.type, 'hint')
    if (r.type === 'hint') { const [a, b] = r.pair; assert.ok(legalPairs(s.faces, s.present).some(([x, y]) => x === a && y === b)) }
  }
  assert.equal(hint(s).type, 'none-left')
  assert.equal(s.hintsUsed, HINTS, 'a refused hint is free')
  assert.equal(breakdown(s).help, 300)
})

test('a dead end is reported, hints are free there, and undo reaches back to the start', () => {
  // two Comets and two Moons stacked so neither pair can ever be open together
  const s = createRelics(1)
  s.present.fill(false)
  const ids = [at(2, 2, 0), at(2, 2, 1), at(3, 2, 0), at(3, 2, 1)]
  ids.forEach(id => { s.present[id] = true })
  s.faces[ids[0]] = 4; s.faces[ids[2]] = 4; s.faces[ids[1]] = 5; s.faces[ids[3]] = 6
  assert.ok(isStuck(s))
  assert.equal(hint(s).type, 'stuck'); assert.equal(s.hintsUsed, 0)
  const t = createRelics(13), order = deal(13).solution.slice(0, 6)
  play(t, order)
  for (let i = 0; i < 6; i++) assert.ok(undo(t))
  assert.ok(t.present.every(Boolean), 'back to the full board')
})

test('scoring: 4,600 for a clean one-minute clear, 4,450 with a hint and an undo, 3,400 from three minutes on', () => {
  const at60 = createRelics(21); play(at60, deal(21).solution, 2500)
  assert.equal(at60.finishedMs, 60_000)
  assert.deepEqual(breakdown(at60), { pairs: 2400, clear: 1000, speed: 1200, help: 0, total: 4600 })
  const helped = createRelics(21); helped.hintsUsed = 1; helped.undosUsed = 1; play(helped, deal(21).solution, 2500)
  assert.equal(score(helped), 4450)
  const slow = createRelics(21); play(slow, deal(21).solution, 7500)
  assert.equal(slow.finishedMs, 180_000); assert.equal(score(slow), 3400)
  const capped = createRelics(21); capped.hintsUsed = 3; capped.undosUsed = 40; play(capped, deal(21).solution, 2500)
  assert.equal(breakdown(capped).help, 800, 'help costs stop at 800')
})

test('the fastest legal clear scores exactly the cabinet’s maxScore and passes plausible()', async () => {
  const { reapersRelics } = await import('../src/arcade/games/reapersRelics')
  const { plausible } = await import('../src/arcade/types')
  const s = createRelics(42)
  const [first, ...rest] = deal(42).solution
  play(s, [first], 0)                 // the first pair can come at once
  play(s, rest)                       // then 23 waits of 250 ms
  assert.equal(s.finishedMs, MIN_CLEAR_MS)
  assert.equal(score(s), MAX_SCORE); assert.equal(MAX_SCORE, 5143)
  assert.equal(reapersRelics.maxScore, MAX_SCORE)
  assert.ok(plausible(reapersRelics, score(s), s.finishedMs!), 'the fastest real run is believable')
  assert.ok(!plausible(reapersRelics, MAX_SCORE + 1, 60_000), 'above the best possible score is not')
  assert.ok(!plausible(reapersRelics, 5000, 4000), 'a full clear faster than the lock allows is not')
})

test('the hint search finds a full route from most starting boards within its budget', () => {
  let found = 0
  for (let seed = 0; seed < 200; seed++) {
    const { faces } = deal(seed), route = solve(faces, full())
    if (route) { found++; assert.ok(replays(faces, route)) }
  }
  assert.ok(found >= 180, `${found} / 200`)
})

test('the games registry and featuredGame() load in Node, with Reaper Relics registered once', async () => {
  const { GAMES, gameById } = await import('../src/arcade/games')
  const { featuredGame } = await import('../src/lib/dailyPrize')
  assert.equal(GAMES.filter(g => g.id === 'reapers-relics').length, 1)
  const g = gameById('reapers-relics')!
  assert.equal(g.title, 'Reaper Relics'); assert.equal(g.maxLives, 0); assert.equal(g.width, g.height)
  assert.ok(featuredGame(utcDay()))
})

test('the hidden relic carries the dedication in full, and the win picture’s line is one of its own', async () => {
  const { SECRET } = await import('../src/arcade/games/reapersRelicsArt')
  assert.equal(SECRET.heading, '💚 Dedicated to My Mother')
  assert.equal(SECRET.paragraphs.length, 5)
  assert.equal(SECRET.paragraphs.at(-1), 'Across every universe, in every lifetime. ♾️')
  assert.ok(SECRET.paragraphs.includes(SECRET.line), 'the win picture quotes the dedication, word for word')
})
