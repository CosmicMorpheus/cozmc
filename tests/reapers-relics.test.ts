import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  CHAIN_MS, FACE_COUNT, HINTS, LAYOUT, MAX_CHAIN, MAX_SCORE, MIN_CLEAR_MS, PAIRS, SHUFFLES, SLOTS, TAP_LOCK_MS, TILES, TRAY, UNDOS,
  advance, blockReason, breakdown, chainBonus, createRelics, deal, freeTwins, hint, inDanger, isStuck, legalPairs, openSlots,
  peelRemoval, replays, score, shuffle, slotAt, solve, tap, undo, type RelicsState,
} from '../src/arcade/games/reapersRelicsEngine'
import { seedFor, utcDay } from '../src/lib/daily'

const full = () => new Array<boolean>(TILES).fill(true)
const at = (x: number, y: number, z: number) => slotAt(x, y, z)
/** Taps stones in order, waiting before each tap; every tap must be taken. */
function play(s: RelicsState, ids: readonly number[], waitMs = TAP_LOCK_MS) {
  for (const id of ids) {
    advance(s, waitMs)
    const r = tap(s, id)
    assert.ok(r.type === 'park' || r.type === 'pair', `tap ${id}: ${r.type}`)
  }
}
/** A deal's own solution, as taps: each pair's two stones one after the other. */
const taps = (seed: number) => deal(seed).solution.flat()
/** Two free stones with different faces that no tray stone matches. */
function freeOdd(s: RelicsState, count: number): number[] {
  const out: number[] = []
  for (const id of openSlots(s.present)) {
    const f = s.faces[id]
    if (s.tray.some(t => s.faces[t] === f) || out.some(o => s.faces[o] === f)) continue
    out.push(id)
    if (out.length === count) break
  }
  return out
}

test('the layout is three layers of one 6 × 6 grid: 32, 12 and 4 stones', () => {
  assert.equal(TILES, 48); assert.equal(PAIRS, 24)
  assert.deepEqual([0, 1, 2].map(z => SLOTS.filter(s => s.z === z).length), [32, 12, 4])
  for (const rows of LAYOUT) { assert.equal(rows.length, 6); for (const r of rows) assert.equal(r.length, 6) }
  // every row of every layer holds an even number of stones (the fallback deal peels them in pairs)
  for (let z = 0; z < 3; z++) for (let y = 0; y < 6; y++) assert.equal(SLOTS.filter(s => s.z === z && s.y === y).length % 2, 0)
})

test('1,000 seeded deals: four of each face, at least two opening pairs, and a solution that clears through the tray', () => {
  for (let seed = 0; seed < 1000; seed++) {
    const { faces, solution } = deal(seed)
    const counts = new Array(FACE_COUNT).fill(0); faces.forEach(f => counts[f]++)
    assert.ok(counts.every(c => c === 4), `seed ${seed}: four copies of each face`)
    assert.ok(legalPairs(faces, full()).length >= 2, `seed ${seed}: two different opening matches`)
    assert.ok(replays(faces, solution), `seed ${seed}: solution replays`)
    // and through the game's own taps: the tray never holds more than one stone
    const s = createRelics(seed); play(s, solution.flat())
    assert.ok(s.present.every(p => !p) && s.tray.length === 0 && s.finishedMs !== null, `seed ${seed}: cleared by play`)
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
  assert.equal(blockReason(p, at(2, 2, 2)), null, 'top layer is free')
  assert.equal(blockReason(p, at(2, 2, 1)), 'covered', 'middle under the top is covered')
  assert.equal(blockReason(p, at(1, 2, 1)), null, 'middle row end is free')
  assert.equal(blockReason(p, at(1, 1, 0)), 'sides', 'base inside a row is held on both sides')
  assert.equal(blockReason(p, at(1, 0, 0)), null, 'base row 0 starts at column 1: its left is empty')
  assert.equal(blockReason(p, at(0, 1, 0)), null, 'base row end')
  p[at(0, 1, 0)] = false
  assert.equal(blockReason(p, at(1, 1, 0)), null, 'freed once its left neighbour goes')
})

test('a tap sends a free stone to the tray, its twin clears it there, and a blocked tap changes nothing', () => {
  const s = createRelics(7)
  const blocked = at(2, 2, 1), before = JSON.stringify(s)
  assert.deepEqual(tap(s, blocked), { type: 'blocked', id: blocked, reason: 'covered' })
  assert.equal(JSON.stringify(s), before, 'a blocked tap changes nothing')
  const [a, b] = legalPairs(s.faces, s.present)[0]
  assert.deepEqual(tap(s, a), { type: 'park', id: a, spaces: TRAY - 1 })
  assert.deepEqual(s.tray, [a]); assert.equal(s.present[a], false)
  assert.equal(tap(s, a).type, 'busy', 'nothing taps again inside the lock')
  advance(s, TAP_LOCK_MS)
  assert.equal(tap(s, a).type, 'gone', 'a stone in the tray is no longer on the board')
  assert.deepEqual(tap(s, b), { type: 'pair', id: b, twin: a, at: 0, chain: 1, bonus: 0, won: false })
  assert.deepEqual(s.tray, []); assert.equal(s.pairs, 1); assert.equal(score(s), 100)
})

test('the fourth stone without a twin fills the tray and ends the run, with its pairs still counted', () => {
  const s = createRelics(3)
  const [a, b] = legalPairs(s.faces, s.present)[0]
  play(s, [a, b])
  const odd = freeOdd(s, 3)
  assert.equal(odd.length, 3)
  play(s, odd.slice(0, 2))
  assert.equal(inDanger(s), false)
  play(s, [odd[2]])
  assert.equal(inDanger(s), true, 'one space left')
  const fourth = freeOdd(s, 1)[0]
  advance(s, TAP_LOCK_MS)
  assert.deepEqual(tap(s, fourth), { type: 'full', id: fourth })
  assert.equal(s.lostMs, s.activeMs); assert.equal(s.tray.length, TRAY)
  assert.deepEqual(breakdown(s), { pairs: 100, chain: 0, clear: 0, speed: 0, help: 0, total: 100 })
  const stopped = s.activeMs
  advance(s, 5000)
  assert.equal(s.activeMs, stopped, 'the clock stops when the tray fills')
  assert.equal(tap(s, openSlots(s.present)[0]).type, 'busy'); assert.equal(undo(s), null); assert.equal(shuffle(s), false); assert.equal(hint(s).type, 'stuck')
})

test('rapid taps wait out the 120 ms tap lock, measured in play time', () => {
  const s = createRelics(11)
  const [a, b] = deal(11).solution[0]
  tap(s, a)
  assert.equal(tap(s, b).type, 'busy', 'a tap straight after another is ignored')
  advance(s, TAP_LOCK_MS - 1)
  assert.equal(tap(s, b).type, 'busy')
  advance(s, 1)
  assert.equal(tap(s, b).type, 'pair')
})

test('a clear finishes once, then nothing moves', () => {
  const s = createRelics(3)
  play(s, taps(3))
  assert.equal(s.finishedMs, TILES * TAP_LOCK_MS)
  advance(s, 5000)
  assert.equal(s.finishedMs, TILES * TAP_LOCK_MS, 'the clock stops at the last pair')
  assert.equal(tap(s, 0).type, 'busy'); assert.equal(undo(s), null); assert.equal(hint(s).type, 'stuck'); assert.equal(shuffle(s), false)
})

test('chains: pairs within 4 seconds of each other add 10, 20 … up to 50 a pair; a slow pair starts over', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(chainBonus), [0, 10, 20, 30, 40, 50, 50])
  assert.equal(MAX_CHAIN, 1050)
  const s = createRelics(21), order = taps(21)
  play(s, order.slice(0, 6), 1000)          // three pairs, two seconds apart: chain 3
  assert.equal(s.chain, 3); assert.equal(s.chainPoints, 30)
  advance(s, CHAIN_MS)                       // the next pair comes 5 s after the last: a new chain
  play(s, order.slice(6, 8), 1000)
  assert.equal(s.chain, 1); assert.equal(s.chainPoints, 30)
  assert.equal(score(s), 400 + 30)
})

test('undo takes back one tap, pairs and chain included, three times a run at 50 each', () => {
  const s = createRelics(5), order = taps(5)
  play(s, order.slice(0, 3), 1000)           // a pair, then a stone in the tray
  const snapshot = JSON.stringify({ present: s.present, tray: s.tray, pairs: s.pairs, chain: s.chain, chainPoints: s.chainPoints })
  play(s, [order[3]], 1000)                  // its twin: a second pair, chain 2
  assert.equal(s.chain, 2)
  const m = undo(s)!
  assert.equal(m.id, order[3]); assert.equal(m.twin, order[2])
  assert.equal(JSON.stringify({ present: s.present, tray: s.tray, pairs: s.pairs, chain: s.chain, chainPoints: s.chainPoints }), snapshot, 'exactly as before the pair')
  assert.equal(undo(s)!.id, order[2]); assert.deepEqual(s.tray, [])
  assert.equal(undo(s)!.id, order[1])
  assert.equal(s.undosUsed, UNDOS)
  assert.equal(undo(s), null, 'three per run')
  assert.equal(breakdown(s).help, 150)
  assert.equal(undo(createRelics(5)), null, 'nothing to undo at the start')
})

test('a shuffle deals the board new faces that still clear from the tray as it stands; two per run', () => {
  for (let seed = 0; seed < 150; seed++) {
    const s = createRelics(seed)
    play(s, legalPairs(s.faces, s.present)[0])
    play(s, freeOdd(s, 2))
    const tray = [...s.tray], trayFaces = tray.map(t => s.faces[t])
    const before = s.faces.filter((_, i) => s.present[i]).sort((a, b) => a - b)
    assert.equal(shuffle(s), true)
    assert.deepEqual(s.tray, tray, 'the tray keeps its stones'); assert.deepEqual(tray.map(t => s.faces[t]), trayFaces)
    assert.deepEqual(s.faces.filter((_, i) => s.present[i]).sort((a, b) => a - b), before, 'the board keeps the same faces, moved around')
    assert.deepEqual(s.moves, [], 'undo can’t reach back across a shuffle')
    const route = solve(s.faces, s.present, trayFaces, 200_000)
    assert.ok(route, `seed ${seed}: the shuffled board can be cleared`)
    play(s, route!)
    assert.ok(s.finishedMs !== null, `seed ${seed}: and its route plays out`)
  }
  const s = createRelics(9)
  assert.equal(shuffle(s), true); assert.equal(shuffle(s), true); assert.equal(s.shufflesUsed, SHUFFLES)
  assert.equal(shuffle(s), false, 'two per run'); assert.equal(breakdown(s).help, 200)
})

test('hints: a free twin for the tray first, then a free pair; three per run, charged only when shown', () => {
  const s = createRelics(9)
  const r = hint(s)
  assert.equal(r.type, 'hint')
  if (r.type === 'hint') {
    assert.equal(r.tray, -1)
    assert.ok(r.ids.every(id => openSlots(s.present).includes(id)), 'hinted stones are free')
    if (r.ids.length === 2) assert.equal(s.faces[r.ids[0]], s.faces[r.ids[1]])
    play(s, [r.ids[0]])
    const twin = freeTwins(s)
    if (twin.length) {
      const next = hint(s)
      assert.ok(next.type === 'hint' && next.tray === 0 && s.faces[next.ids[0]] === s.faces[s.tray[0]], 'the tray stone’s free twin')
    }
  }
  while (s.hintsUsed < HINTS) assert.equal(hint(s).type, 'hint')
  assert.equal(hint(s).type, 'none-left')
  assert.equal(s.hintsUsed, HINTS, 'a refused hint is free')
  assert.equal(breakdown(s).help, 300)
})

test('stuck: one space left and no free twin; hints are free there, and a shuffle gets out', () => {
  // late in a run: three stones in the tray whose twins are all buried under two free pairs
  const s = createRelics(1)
  s.present.fill(false)
  const top = [at(2, 2, 2), at(3, 2, 2), at(2, 3, 2), at(3, 3, 2)], under = [at(2, 2, 1), at(3, 2, 1), at(2, 3, 1)]
  ;[...top, ...under].forEach(id => { s.present[id] = true })
  ;[0, 0, 1, 1].forEach((f, i) => { s.faces[top[i]] = f })
  ;[6, 7, 8].forEach((f, i) => { s.faces[under[i]] = f })
  s.tray = [at(0, 1, 0), at(5, 1, 0), at(0, 2, 0)]
  ;[6, 7, 8].forEach((f, i) => { s.faces[s.tray[i]] = f })
  s.pairs = 19                               // 7 on the board + 3 in the tray + 38 cleared = 48
  assert.ok(inDanger(s)); assert.deepEqual(freeTwins(s), []); assert.ok(isStuck(s), 'even a free pair would fill the tray first')
  assert.equal(hint(s).type, 'stuck'); assert.equal(s.hintsUsed, 0, 'not charged')
  assert.equal(shuffle(s), true)
  assert.ok(!isStuck(s) && freeTwins(s).length > 0, 'the shuffle puts a twin for the tray on top')
  const route = solve(s.faces, s.present, s.tray.map(t => s.faces[t]))
  assert.ok(route); play(s, route!)
  assert.ok(s.finishedMs !== null && s.tray.length === 0)
})

test('scoring: a clean one-minute clear in one chain is 5,650; a three-minute clear 3,400; help costs what it says', () => {
  const quick = createRelics(21), order = taps(21)
  play(quick, order, 1250)                   // 48 taps, 1.25 s apart: pairs 2.5 s apart, one unbroken chain
  assert.equal(quick.finishedMs, 60_000)
  assert.deepEqual(breakdown(quick), { pairs: 2400, chain: 1050, clear: 1000, speed: 1200, help: 0, total: 5650 })
  const slow = createRelics(21); play(slow, order, 3750)   // pairs 7.5 s apart: no chains, and no speed bonus
  assert.equal(slow.finishedMs, 180_000)
  assert.deepEqual(breakdown(slow), { pairs: 2400, chain: 0, clear: 1000, speed: 0, help: 0, total: 3400 })
  const helped = createRelics(21); helped.hintsUsed = 1; helped.undosUsed = 1; helped.shufflesUsed = 1; play(helped, order, 1250)
  assert.equal(score(helped), 5650 - 250)
})

test('the fastest legal clear scores exactly the cabinet’s maxScore and passes plausible()', async () => {
  const { reapersRelics } = await import('../src/arcade/games/reapersRelics')
  const { plausible } = await import('../src/arcade/types')
  const s = createRelics(42), [first, ...rest] = taps(42)
  play(s, [first], 0)                        // the first tap can come at once
  play(s, rest)                              // then 47 waits of 120 ms
  assert.equal(s.finishedMs, MIN_CLEAR_MS)
  assert.equal(score(s), MAX_SCORE); assert.equal(MAX_SCORE, 6194)
  assert.equal(reapersRelics.maxScore, MAX_SCORE)
  assert.ok(plausible(reapersRelics, score(s), s.finishedMs!), 'the fastest real run is believable')
  assert.ok(!plausible(reapersRelics, MAX_SCORE + 1, 60_000), 'above the best possible score is not')
  assert.ok(!plausible(reapersRelics, 6000, 4000), 'a full clear faster than the lock allows is not')
})

test('the route search clears every starting board, and helps from boards with stones in the tray', () => {
  for (let seed = 0; seed < 200; seed++) {
    const { faces } = deal(seed), route = solve(faces, full())
    assert.ok(route, `seed ${seed}`)
    const s = createRelics(seed); play(s, route!)
    assert.ok(s.finishedMs !== null, `seed ${seed}: the route plays out`)
  }
  const s = createRelics(77)
  play(s, freeOdd(s, 3))                     // three stones in the tray, one space left
  const route = solve(s.faces, s.present, s.tray.map(t => s.faces[t]))
  if (route) { play(s, route); assert.ok(s.finishedMs !== null) }
})

test('the games registry and featuredGame() load in Node, with Reaper Relics registered once in two shapes', async () => {
  const { GAMES, gameById } = await import('../src/arcade/games')
  const { featuredGame } = await import('../src/lib/dailyPrize')
  assert.equal(GAMES.filter(g => g.id === 'reapers-relics').length, 1)
  const g = gameById('reapers-relics')!
  assert.equal(g.title, 'Reaper Relics'); assert.equal(g.maxLives, 0)
  assert.equal(g.width / g.height, 4 / 3, 'wide by default, like the other cabinets')
  assert.deepEqual(g.sizeFor!({ width: 1440, height: 900 }), { width: g.width, height: g.height }, 'a computer gets the wide board')
  const phone = g.sizeFor!({ width: 393, height: 727 })
  assert.ok(phone.height > phone.width, 'a phone held upright gets the tall one')
  assert.deepEqual(g.sizeFor!({ width: 851, height: 393 }), { width: g.width, height: g.height }, 'and the wide one on its side')
  assert.ok(featuredGame(utcDay()))
})

test('the status line speaks for every move', async () => {
  const { relicsMessage, relicsCode, RELICS_STATUS: S, relicsTools } = await import('../src/arcade/games/reapersRelics')
  const { FACES } = await import('../src/arcade/games/reapersRelicsArt')
  const comet = FACES.findIndex(f => f.name === 'Comet')
  assert.equal(relicsMessage(relicsCode(S.park, comet, 2)), 'Comet to the tray. 2 spaces left.')
  assert.equal(relicsMessage(relicsCode(S.lastSpace, comet, 1)), 'Comet to the tray. Last space: only a twin of a tray relic is safe.')
  assert.equal(relicsMessage(relicsCode(S.chain, comet, 20, 3)), 'Comet pair cleared, chain ×3. 20 pairs left.')
  assert.equal(relicsMessage(relicsCode(S.pair, comet, 1)), 'Comet pair cleared. 1 pair left.')
  assert.equal(relicsMessage(relicsCode(S.full, 0, 12)), 'The tray is full. The run ends with 12 pairs found.')
  assert.equal(relicsMessage(relicsCode(S.focus, comet, 1)), 'Comet, covered.')
  for (const code of Object.values(S)) assert.ok(relicsMessage(relicsCode(code, comet, 2, 2)).length > 0, `code ${code}`)
  assert.deepEqual(relicsTools(2311), { shuffles: 2, hints: 3, undos: 1, canUndo: true })
})

test('the hidden relic carries the dedication in full, and the win picture’s line is one of its own', async () => {
  const { SECRET } = await import('../src/arcade/games/reapersRelicsArt')
  assert.equal(SECRET.heading, '💚 Dedicated to My Mother')
  assert.equal(SECRET.paragraphs.length, 5)
  assert.equal(SECRET.paragraphs.at(-1), 'Across every universe, in every lifetime. ♾️')
  assert.ok(SECRET.paragraphs.includes(SECRET.line), 'the win picture quotes the dedication, word for word')
})
