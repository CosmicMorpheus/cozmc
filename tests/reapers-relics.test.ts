import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  CHAIN_MS, COLS, FACE_COUNT, FIRST_FACES, HINTS, INFINITY_FACE, LADDER, LAYERS, MAX_RATE, MAX_SCORE, PEAK, ROWS, SHAPES, SHUFFLES,
  SLOTS, TAP_LOCK_MS, TRAY, UNDOS,
  advance, blockReason, boardOf, breakdown, canUndo, chainBonus, createRelics, dealLevel, freeTwins, hint, inDanger, isOpen, isStuck,
  legalPairs, levelMax, levelSeed, levelShape, levelSpec, levelTally, nextLevel, noWayOn, openSlots, peelRemoval, replays, score, shows,
  shuffle, slotAt, solve, speedBonus, stonesIn, tap, undo, type RelicsState,
} from '../src/arcade/games/reapersRelicsEngine'
import { seedFor, utcDay } from '../src/lib/daily'

const at = (x: number, y: number, z: number) => slotAt(x, y, z)
/** Taps stones in order, waiting before each tap; every tap must be taken without ending the run. */
function play(s: RelicsState, ids: readonly number[], waitMs = TAP_LOCK_MS) {
  for (const id of ids) {
    advance(s, waitMs)
    const r = tap(s, id)
    assert.ok(r.type === 'park' || r.type === 'pair', `level ${s.level}, tap ${id}: ${r.type}`)
  }
}
/** The level's own way through, as dealt: the stones in the order they can leave without filling the tray. */
const route = (s: RelicsState) => dealLevel(s.seed, s.level).route
/** Free stones with different faces that no tray stone matches. */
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
const sum = (ns: readonly number[]) => ns.reduce((a, b) => a + b, 0)

test('six boards on up to four layers of one 6 × 6 grid: every row even, every raised stone resting on one', () => {
  assert.equal(SLOTS.length, COLS * ROWS * LAYERS)
  assert.deepEqual(SHAPES.map(stonesIn), [48, 52, 56, 60, 60, 72])
  assert.deepEqual(SHAPES.map(s => s.name), ['Eclipse', 'Moon Halo', 'Twin Spires', 'Sky Bridge', 'Fortress', 'Stairway'])
  for (const shape of SHAPES) {
    assert.ok(shape.layers.length <= LAYERS)
    for (const rows of shape.layers) { assert.equal(rows.length, ROWS); for (const r of rows) assert.match(r, /^[#.]{6}$/) }
    const board = boardOf(shape)
    for (const s of SLOTS) if (board[s.id] && s.z > 0) assert.ok(board[at(s.x, s.y, s.z - 1)], `${shape.name}: ${s.x},${s.y} on layer ${s.z} rests on a stone`)
    for (let z = 0; z < LAYERS; z++) for (let y = 0; y < ROWS; y++)
      assert.equal(SLOTS.filter(s => s.z === z && s.y === y && board[s.id]).length % 2, 0, `${shape.name}: row ${y} of layer ${z} is even`)
    // the fallback deal peels every board legally, row ends first, from the top down
    const order = peelRemoval(board), faces = new Array<number>(SLOTS.length).fill(0)
    order.forEach(([a, b], i) => { faces[a] = faces[b] = i % FACE_COUNT })
    assert.equal(order.length, stonesIn(shape) / 2)
    assert.ok(replays(faces, board, order.flat()), `${shape.name}: the fallback deal clears`)
  }
})

test('covered stones and stones held on both sides are blocked; an open side frees a stone', () => {
  const p = boardOf(SHAPES[0])                               // Eclipse
  assert.equal(blockReason(p, at(2, 2, 2)), null, 'the top layer is free')
  assert.equal(blockReason(p, at(2, 2, 1)), 'covered', 'the middle under the top is covered')
  assert.equal(blockReason(p, at(1, 2, 1)), null, 'a middle row end is free')
  assert.equal(blockReason(p, at(1, 1, 0)), 'sides', 'the base inside a row is held on both sides')
  assert.equal(blockReason(p, at(1, 0, 0)), null, 'base row 0 starts at column 1: its left is empty')
  assert.equal(blockReason(p, at(0, 1, 0)), null, 'a base row end')
  p[at(0, 1, 0)] = false
  assert.equal(blockReason(p, at(1, 1, 0)), null, 'freed once its left neighbour goes')
})

test('the climb: every level asks as much as the one before, the eclipse seals tray spaces at levels 6 and 11, and the peak repeats', () => {
  assert.deepEqual(Array.from({ length: 14 }, (_, i) => levelSpec(i + 1).tray), [4, 4, 4, 4, 4, 3, 3, 3, 3, 3, 2, 2, 2, 2])
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => levelShape(i + 1).name), SHAPES.map(s => s.name), 'the first six levels show each board once')
  assert.equal(TRAY, 4)
  const first = levelSpec(1)
  assert.equal(first.faces, FIRST_FACES); assert.equal(first.veil, 0); assert.equal(first.hold, 0, 'the first board deals its twins as free pairs')
  for (let level = 1; level <= 40; level++) {
    const now = levelSpec(level), was = levelSpec(Math.max(1, level - 1))
    assert.ok(now.hold <= now.tray - 1, `level ${level}: the deal's own way through never fills the tray`)
    assert.ok(now.tray <= was.tray && now.faces >= was.faces, `level ${level}: never more tray spaces or fewer faces than the level before`)
    assert.ok(now.faces <= FACE_COUNT && now.veil >= 0 && now.veil < 1 && now.spread >= 0 && now.spread <= 1 && SHAPES[now.shape])
  }
  for (let level = LADDER.length + 1; level <= LADDER.length + 12; level++) {
    const { shape, ...rest } = levelSpec(level)
    assert.deepEqual(rest, PEAK, `level ${level} is as hard as the peak`)
    assert.equal(shape, levelSpec(level + SHAPES.length).shape, 'the boards take turns')
  }
  assert.equal(new Set(Array.from({ length: SHAPES.length }, (_, i) => levelSpec(LADDER.length + 1 + i).shape)).size, SHAPES.length)
})

test('deals for levels 1 to 16 on 300 seeds: whole pairs, the Infinity relic in each, a free pair to start, and a way through the level’s tray', () => {
  for (let level = 1; level <= 16; level++) {
    const spec = levelSpec(level), board = boardOf(SHAPES[spec.shape])
    for (let seed = 0; seed < 300; seed++) {
      const d = dealLevel(seed, level), where = `level ${level}, seed ${seed}`
      assert.deepEqual(d.present, board, `${where}: the level's board`)
      const counts = new Array<number>(FACE_COUNT).fill(0)
      d.present.forEach((p, i) => { if (p) counts[d.faces[i]]++ })
      assert.ok(counts.every(c => c % 2 === 0), `${where}: every face comes in twins`)
      assert.ok(counts.filter(Boolean).length <= spec.faces, `${where}: at most ${spec.faces} kinds`)
      assert.ok(counts[INFINITY_FACE] >= 2, `${where}: the Infinity relic is in the deal`)
      if (level === 1) assert.ok(counts.every((c, f) => f < FIRST_FACES || c === 0), `${where}: the first twelve faces only`)
      assert.ok(legalPairs(d.faces, d.present).length >= (level === 1 ? 2 : 1), `${where}: a free pair to start`)
      assert.ok(replays(d.faces, d.present, d.route, spec.tray), `${where}: the deal's way through clears with ${spec.tray} tray spaces`)
      // veils only on stones that start covered or boxed in, as many as the level asks for
      const hidden = SLOTS.filter(s => d.present[s.id] && !isOpen(d.present, s.id)).length
      assert.equal(d.veiled.filter(Boolean).length, Math.round(hidden * spec.veil), `${where}: veils`)
      assert.ok(d.veiled.every((v, i) => !v || (d.present[i] && !isOpen(d.present, i))), `${where}: no free stone starts veiled`)
    }
  }
})

test('a level’s deal depends only on the run’s seed and the level, including seed zero and today’s Daily seed', () => {
  assert.deepEqual(dealLevel(0, 1), dealLevel(0, 1))
  const today = seedFor('reapers-relics', utcDay())
  for (let level = 1; level <= 12; level++) assert.deepEqual(dealLevel(today, level), dealLevel(today, level))
  assert.deepEqual(createRelics(today).faces, dealLevel(today, 1).faces)
  assert.equal(levelSeed(today, 1), today >>> 0)
  assert.equal(new Set(Array.from({ length: 20 }, (_, i) => levelSeed(today, i + 1))).size, 20, 'every level its own deal')
  assert.notDeepEqual(dealLevel(1, 1).faces, dealLevel(2, 1).faces)
  assert.notDeepEqual(dealLevel(today, 2).faces, dealLevel(today + 1, 2).faces)
})

test('a run climbs: each clear opens the next level with a new deal, an empty tray and a fresh chain', () => {
  for (const seed of [0, 7, 123456789]) {
    const s = createRelics(seed), pairs: number[] = []
    for (let level = 1; level <= 13; level++) {
      assert.equal(s.level, level); assert.equal(s.traySize, levelSpec(level).tray)
      assert.equal(s.levelPairs, stonesIn(levelShape(level)) / 2); pairs.push(s.levelPairs)
      assert.equal(nextLevel(s), false, 'not before the board is clear')
      play(s, route(s))
      assert.ok(s.cleared && s.tray.length === 0 && s.present.every(p => !p), `seed ${seed}: level ${level} cleared`)
      assert.equal(s.levelsCleared, level)
      assert.equal(tap(s, 0).type, 'busy', 'a cleared board waits for the next level')
      const clock = s.activeMs
      advance(s, 5000); assert.equal(s.activeMs, clock, 'the clock waits between levels')
      assert.equal(nextLevel(s), true)
      assert.equal(s.chain, 0); assert.deepEqual(s.tray, []); assert.deepEqual(s.moves, []); assert.equal(s.pairs, 0)
    }
    assert.equal(s.pairsTotal, sum(pairs))
    assert.equal(s.level, 14)
  }
})

test('help: two shuffles a run; each new level gives back one hint and one undo, up to three of each', () => {
  const s = createRelics(5), r = route(s)
  assert.deepEqual([s.shuffles, s.hints, s.undos], [SHUFFLES, HINTS, UNDOS])
  hint(s); hint(s)
  for (let i = 0; i < UNDOS; i++) { play(s, [r[0]]); assert.ok(undo(s)) }
  assert.deepEqual([s.hints, s.undos], [1, 0])
  play(s, r); nextLevel(s)
  assert.deepEqual([s.hints, s.undos], [2, 1], 'level 2 brings one of each back')
  play(s, route(s)); nextLevel(s)
  assert.deepEqual([s.hints, s.undos], [3, 2])
  play(s, route(s)); nextLevel(s)
  assert.deepEqual([s.hints, s.undos], [3, 3], 'never more than three')
  assert.equal(shuffle(s), true)
  play(s, solve(s.faces, s.present, [], 400_000, s.traySize)!); nextLevel(s)
  assert.equal(s.shuffles, SHUFFLES - 1, 'shuffles never come back')
  assert.deepEqual([s.hintsUsed, s.undosUsed, s.shufflesUsed], [2, 3, 1])
  assert.equal(breakdown(s).help, 2 * 100 + 3 * 50 + 100)
})

test('veiled relics hide their faces until they come free, and an undo doesn’t hide them again', () => {
  const s = createRelics(11)
  for (let level = 1; level < 3; level++) { play(s, route(s)); nextLevel(s) }
  assert.ok(s.veiled.some(Boolean), 'level 3 deals veiled relics')
  let shown = 0, undone = false
  for (const id of route(s)) {
    advance(s, TAP_LOCK_MS)
    const was = [...s.veiled], r = tap(s, id)
    assert.ok(r.type === 'park' || r.type === 'pair')
    for (const sl of SLOTS) if (s.present[sl.id]) {
      assert.equal(s.veiled[sl.id], was[sl.id] && !isOpen(s.present, sl.id), 'a stone shows its face once it is free')
      assert.equal(shows(s, sl.id), !s.veiled[sl.id])
    }
    if (r.type === 'park' || r.type === 'pair') {
      assert.deepEqual(r.revealed, SLOTS.filter(sl => was[sl.id] && !s.veiled[sl.id]).map(sl => sl.id))
      shown += r.revealed.length
      if (r.revealed.length && !undone) {
        undone = true
        undo(s)
        assert.ok(r.revealed.every(v => !s.veiled[v] && !isOpen(s.present, v)), 'covered again, but its face stays shown')
        advance(s, TAP_LOCK_MS); assert.ok(['park', 'pair'].includes(tap(s, id).type))
      }
    }
  }
  assert.ok(s.cleared && shown > 0 && undone)
})

test('a tap sends a free stone to the tray, its twin clears it there, and a blocked tap changes nothing', () => {
  const s = createRelics(7)
  const blocked = at(2, 2, 1), before = JSON.stringify(s)
  assert.deepEqual(tap(s, blocked), { type: 'blocked', id: blocked, reason: 'covered' })
  assert.equal(JSON.stringify(s), before, 'a blocked tap changes nothing')
  const [a, b] = legalPairs(s.faces, s.present)[0]
  assert.deepEqual(tap(s, a), { type: 'park', id: a, spaces: TRAY - 1, revealed: [] })
  assert.deepEqual(s.tray, [a]); assert.equal(s.present[a], false)
  assert.equal(tap(s, a).type, 'busy', 'nothing taps again inside the lock')
  advance(s, TAP_LOCK_MS)
  assert.equal(tap(s, a).type, 'gone', 'a stone in the tray is no longer on the board')
  assert.deepEqual(tap(s, b), { type: 'pair', id: b, twin: a, at: 0, chain: 1, bonus: 0, cleared: false, revealed: [] })
  assert.deepEqual(s.tray, []); assert.equal(s.pairs, 1); assert.equal(score(s), 100)
})

test('rapid taps wait out the 120 ms tap lock, measured in play time', () => {
  const s = createRelics(11), [a, b] = route(s)
  tap(s, a)
  assert.equal(tap(s, b).type, 'busy', 'a tap straight after another is ignored')
  advance(s, TAP_LOCK_MS - 1)
  assert.equal(tap(s, b).type, 'busy')
  advance(s, 1)
  assert.equal(tap(s, b).type, 'pair')
})

test('the stone that fills the last space without its twin ends the run, and every cleared level’s points stay', () => {
  const s = createRelics(3)
  play(s, route(s), 1000)
  const kept = breakdown(s)
  nextLevel(s)
  const odd = freeOdd(s, TRAY)
  assert.equal(odd.length, TRAY)
  play(s, odd.slice(0, 2))
  assert.equal(inDanger(s), false)
  play(s, [odd[2]])
  assert.equal(inDanger(s), true, 'one space left')
  advance(s, TAP_LOCK_MS)
  assert.deepEqual(tap(s, odd[3]), { type: 'end', id: odd[3], ending: 'full', revealed: [] })
  assert.equal(s.lostMs, s.activeMs); assert.equal(s.ending, 'full'); assert.equal(s.tray.length, TRAY)
  assert.deepEqual(breakdown(s), kept, 'level 1’s points are all kept')
  assert.ok(kept.pairs === 2400 && kept.levels === 1000 && kept.speed > 0)
  const stopped = s.activeMs
  advance(s, 5000)
  assert.equal(s.activeMs, stopped, 'the clock stops when the tray fills')
  assert.equal(tap(s, openSlots(s.present)[0]).type, 'busy'); assert.equal(undo(s), null); assert.equal(shuffle(s), false)
  assert.equal(hint(s).type, 'stuck'); assert.equal(nextLevel(s), false)
})

/** Base row 0: 1 3 6 7 3 9, base row 1: 9 1 5 5, with a 6 and a 7 in the tray. Tapping the 1 at the left end leaves
    one space and no free twin: the 6 and 7 are boxed in, the other 1 too. */
function stuckBoard(): { s: RelicsState; one: number } {
  const s = createRelics(1)
  s.present.fill(false); s.veiled.fill(false)
  ;[1, 3, 6, 7, 3, 9].forEach((f, x) => { const id = at(x, 0, 0); s.present[id] = true; s.faces[id] = f })
  ;[9, 1, 5, 5].forEach((f, x) => { const id = at(x, 1, 0); s.present[id] = true; s.faces[id] = f })
  s.tray = [at(0, 0, 3), at(1, 0, 3)]; s.faces[s.tray[0]] = 6; s.faces[s.tray[1]] = 7
  s.levelPairs = 6
  return { s, one: at(0, 0, 0) }
}

test('stuck: one space left and no free twin; hints are free there, and an undo or a shuffle gets out', () => {
  const { s, one } = stuckBoard()
  play(s, [one])
  assert.ok(inDanger(s)); assert.deepEqual(freeTwins(s), []); assert.ok(isStuck(s))
  assert.equal(noWayOn(s), false, 'undo and shuffle are still there')
  assert.equal(hint(s).type, 'stuck'); assert.equal(s.hintsUsed, 0, 'not charged')
  assert.ok(canUndo(s))
  undo(s); assert.ok(!isStuck(s) && s.tray.length === 2, 'undo takes the 1 back')
  play(s, [one])
  assert.equal(shuffle(s), true)
  assert.ok(!isStuck(s) && freeTwins(s).length > 0, 'the shuffle puts a twin for the tray on top')
  const way = solve(s.faces, s.present, s.tray.map(t => s.faces[t]), 20000, s.traySize)
  assert.ok(way); play(s, way!)
  assert.ok(s.cleared && s.tray.length === 0)
})

test('no moves left: stuck with no undo or shuffle to get out ends the run there', () => {
  const { s, one } = stuckBoard()
  s.undos = 0; s.shuffles = 0
  advance(s, TAP_LOCK_MS)
  assert.deepEqual(tap(s, one), { type: 'end', id: one, ending: 'stuck', revealed: [] })
  assert.equal(s.ending, 'stuck'); assert.equal(s.lostMs, s.activeMs); assert.equal(s.tray.length, 3, 'one space was still open')
  assert.equal(tap(s, openSlots(s.present)[0]).type, 'busy')
})

test('chains: pairs within 4 seconds of each other add 10, 20 … up to 50 a pair; a slow pair or a new level starts over', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(chainBonus), [0, 10, 20, 30, 40, 50, 50])
  const s = createRelics(21), order = route(s)
  play(s, order.slice(0, 6), 1000)          // three pairs, two seconds apart: chain 3
  assert.equal(s.chain, 3); assert.equal(s.chainPoints, 30)
  advance(s, CHAIN_MS)                       // the next pair comes 5 s after the last: a new chain
  play(s, order.slice(6, 8), 1000)
  assert.equal(s.chain, 1); assert.equal(s.chainPoints, 30)
  assert.equal(score(s), 400 + 30)
  play(s, order.slice(8))
  assert.ok(s.cleared && s.chain > 1)
  nextLevel(s)
  let first = null
  for (const id of route(s)) { advance(s, TAP_LOCK_MS); const r = tap(s, id); if (r.type === 'pair') { first = r; break } }
  assert.ok(first && first.type === 'pair' && first.chain === 1, 'the first pair of a level starts a new chain')
})

test('undo takes back one tap, pairs and chain included, three to start at 50 each, and never into an earlier level', () => {
  const s = createRelics(5), order = route(s)
  play(s, order.slice(0, 3), 1000)           // a pair, then a stone in the tray
  const snap = () => JSON.stringify({ present: s.present, tray: s.tray, pairs: s.pairs, total: s.pairsTotal, chain: s.chain, points: s.chainPoints })
  const before = snap()
  play(s, [order[3]], 1000)                  // its twin: a second pair, chain 2
  assert.equal(s.chain, 2)
  const m = undo(s)!
  assert.equal(m.id, order[3]); assert.equal(m.twin, order[2])
  assert.equal(snap(), before, 'exactly as before the pair')
  assert.equal(undo(s)!.id, order[2]); assert.deepEqual(s.tray, [])
  assert.equal(undo(s)!.id, order[1])
  assert.equal(s.undosUsed, UNDOS)
  assert.equal(undo(s), null, 'none left')
  assert.equal(breakdown(s).help, 150)
  assert.equal(undo(createRelics(5)), null, 'nothing to undo at the start')
  const t = createRelics(5)
  play(t, order); nextLevel(t)
  assert.equal(canUndo(t), false); assert.equal(undo(t), null, 'a new level starts with nothing to undo')
})

test('a shuffle deals the board new faces that still clear from the tray as it stands; two a run', () => {
  for (let seed = 0; seed < 120; seed++) {
    const s = createRelics(seed)
    if (seed % 2) { play(s, route(s)); nextLevel(s); play(s, route(s)); nextLevel(s) }   // level 3, with veils
    play(s, legalPairs(s.faces, s.present)[0])
    play(s, freeOdd(s, 2))
    const tray = [...s.tray], trayFaces = tray.map(t => s.faces[t]), veiled = [...s.veiled]
    const before = s.faces.filter((_, i) => s.present[i]).sort((a, b) => a - b)
    assert.equal(shuffle(s), true)
    assert.deepEqual(s.tray, tray, 'the tray keeps its stones'); assert.deepEqual(tray.map(t => s.faces[t]), trayFaces)
    assert.deepEqual(s.faces.filter((_, i) => s.present[i]).sort((a, b) => a - b), before, 'the board keeps the same faces, moved around')
    assert.deepEqual(s.veiled, veiled, 'veiled relics stay veiled')
    assert.deepEqual(s.moves, [], 'undo can’t reach back across a shuffle')
    const way = solve(s.faces, s.present, trayFaces, 200_000, s.traySize)
    assert.ok(way, `seed ${seed}: the shuffled board can be cleared`)
    play(s, way!)
    assert.ok(s.cleared, `seed ${seed}: and its way through plays out`)
  }
  const s = createRelics(9)
  assert.equal(shuffle(s), true); assert.equal(shuffle(s), true); assert.equal(s.shufflesUsed, SHUFFLES)
  assert.equal(shuffle(s), false, 'two per run'); assert.equal(breakdown(s).help, 200)
})

test('hints: a free twin for the tray first, then a free pair; charged only when shown', () => {
  const s = createRelics(9)
  const r = hint(s)
  assert.equal(r.type, 'hint')
  if (r.type === 'hint') {
    assert.equal(r.tray, -1)
    assert.ok(r.ids.every(id => openSlots(s.present).includes(id)), 'hinted stones are free')
    if (r.ids.length === 2) assert.equal(s.faces[r.ids[0]], s.faces[r.ids[1]])
    play(s, [r.ids[0]])
    if (freeTwins(s).length) {
      const next = hint(s)
      assert.ok(next.type === 'hint' && next.tray === 0 && s.faces[next.ids[0]] === s.faces[s.tray[0]], 'the tray stone’s free twin')
    }
  }
  while (s.hints > 0) assert.equal(hint(s).type, 'hint')
  assert.equal(hint(s).type, 'none-left')
  assert.equal(s.hintsUsed, HINTS, 'a refused hint is free')
  assert.equal(breakdown(s).help, 300)
})

test('scoring: level 1 in one fast chain is 5,650; a slow level 2 adds its pairs and level bonus; help costs what it says', () => {
  const s = createRelics(21)
  play(s, route(s), 1250)                    // 48 taps 1.25 s apart: pairs 2.5 s apart, one unbroken chain, a minute in all
  assert.equal(s.clearMs, 60_000)
  assert.deepEqual(levelTally(s), { pairs: 2400, chain: 1050, bonus: 1000, speed: 1200, help: 0, total: 5650 })
  assert.deepEqual(breakdown(s), { pairs: 2400, chain: 1050, levels: 1000, speed: 1200, help: 0, total: 5650 })
  nextLevel(s)
  play(s, route(s), 4100)                    // taps more than 4 s apart: no chain; over three minutes: no speed bonus
  assert.deepEqual(levelTally(s), { pairs: 2600, chain: 0, bonus: 1000, speed: 0, help: 0, total: 3600 })
  assert.deepEqual(breakdown(s), { pairs: 5000, chain: 1050, levels: 2000, speed: 1200, help: 0, total: 9250 })
  nextLevel(s)
  hint(s); hint(s)
  assert.equal(levelTally(s).help, 200, 'help shows in the level it was used on'); assert.equal(score(s), 9250 - 200)
  assert.deepEqual([0, 60_000, 179_999, 180_000, 600_000].map(speedBonus), [1800, 1200, 1, 0, 0])
})

test('the fastest possible level stays inside what plausible() allows, and the leaderboard ceiling is a million', async () => {
  const { reapersRelics } = await import('../src/arcade/games/reapersRelics')
  const { plausible } = await import('../src/arcade/types')
  const s = createRelics(42), [first, ...rest] = route(s)
  play(s, [first], 0)                        // the first tap can come at once
  play(s, rest)                              // then 47 waits of 120 ms
  assert.equal(s.clearMs, 47 * TAP_LOCK_MS)
  assert.equal(score(s), levelMax(24)); assert.equal(levelMax(24), 6194)
  assert.ok(MAX_RATE <= reapersRelics.maxPerSecond, `the fastest level scores ${MAX_RATE.toFixed(1)} a second`)
  assert.ok(plausible(reapersRelics, score(s), s.activeMs), 'the fastest real level is believable')
  for (let level = 2; level <= 6; level++) { nextLevel(s); play(s, route(s)) }
  assert.ok(plausible(reapersRelics, score(s), s.activeMs), `six levels at the fastest pace: ${score(s)} in ${s.activeMs} ms`)
  assert.equal(MAX_SCORE, 1_000_000); assert.equal(reapersRelics.maxScore, MAX_SCORE)
  assert.ok(!plausible(reapersRelics, MAX_SCORE + 1, 1e9), 'above the ceiling is not')
  assert.ok(!plausible(reapersRelics, 6194, 4000), 'a level faster than the tap lock allows is not')
})

test('the route search clears starting boards on every level, through each level’s own tray', () => {
  for (let level = 1; level <= 12; level++) for (let seed = 0; seed < 12; seed++) {
    if (level === 11) continue                 // the first peak board can take more search than a hint spends; its own way is checked above
    const d = dealLevel(seed, level), size = levelSpec(level).tray
    const way = solve(d.faces, d.present, [], 200_000, size)
    assert.ok(way && replays(d.faces, d.present, way, size), `level ${level}, seed ${seed}`)
  }
})

test('the hidden relic: a level whose last pair is the Infinity relic, which some first boards end on', () => {
  const seed = Array.from({ length: 400 }, (_, i) => i).find(i => { const d = dealLevel(i, 1); return d.faces[d.route[d.route.length - 1]] === INFINITY_FACE })
  assert.ok(seed !== undefined, 'a first board that ends on the Infinity pair')
  const s = createRelics(seed!)
  play(s, route(s))
  assert.ok(s.cleared); assert.equal(s.lastFace, INFINITY_FACE)
})

test('the games registry and featuredGame() load in Node, with Reaper Relics registered once in two shapes', async () => {
  const { GAMES, gameById } = await import('../src/arcade/games')
  const { featuredGame } = await import('../src/lib/dailyPrize')
  assert.equal(GAMES.filter(g => g.id === 'reapers-relics').length, 1)
  const g = gameById('reapers-relics')!
  assert.equal(g.title, 'Reaper Relics'); assert.equal(g.subtitle, 'The Eclipse Gate')
  assert.equal(g.maxLives, 0); assert.equal(g.levelLabel, 'Level')
  assert.ok(!/mahjong/i.test(JSON.stringify({ title: g.title, subtitle: g.subtitle, tagline: g.tagline, controls: g.controls })))
  assert.equal(g.width / g.height, 4 / 3, 'wide by default, like the other cabinets')
  assert.deepEqual(g.sizeFor!({ width: 1440, height: 900 }), { width: g.width, height: g.height }, 'a computer gets the wide board')
  const phone = g.sizeFor!({ width: 393, height: 727 })
  assert.ok(phone.height > phone.width, 'a phone held upright gets the tall one')
  assert.deepEqual(g.sizeFor!({ width: 851, height: 393 }), { width: g.width, height: g.height }, 'and the wide one on its side')
  assert.ok(featuredGame(utcDay()))
})

/** A WebP picture's size, from its header: simple lossy (VP8), lossless (VP8L) or extended (VP8X). */
function webpSize(b: Buffer) {
  const kind = b.toString('latin1', 12, 16)
  if (kind === 'VP8X') return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) }
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { width: 1 + (v & 0x3fff), height: 1 + ((v >>> 14) & 0x3fff) } }
  return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff }
}

test('the cover is 4:3 like the arcade’s game screens, so no card cuts any of it off', async () => {
  const { gameById } = await import('../src/arcade/games')
  const file = readFileSync(new URL(`../public${gameById('reapers-relics')!.coverArt}`, import.meta.url))
  assert.equal(file.toString('latin1', 0, 4), 'RIFF'); assert.equal(file.toString('latin1', 8, 12), 'WEBP')
  const { width, height } = webpSize(file)
  assert.equal(width * 3, height * 4, `the cover is ${width} × ${height}`)
  assert.ok(width >= 960, 'and sharp on a high-resolution screen')
})

test('the status line speaks for every move, names each level, and keeps veiled faces hidden', async () => {
  const { RELICS_RULES, RELICS_STATUS: S, VEILED, relicsCode, relicsMessage, relicsTools } = await import('../src/arcade/games/reapersRelics')
  const { FACES } = await import('../src/arcade/games/reapersRelicsArt')
  const comet = FACES.findIndex(f => f.name === 'Comet')
  const say = (code: number, a = 0, b = 0, c = 0) => relicsMessage(relicsCode(code, a, b, c))
  assert.equal(say(S.start), RELICS_RULES)
  assert.equal(say(S.park, comet, 2), 'Comet to the tray. 2 spaces left.')
  assert.equal(say(S.lastSpace, comet, 1), 'Comet to the tray. Last space: only a twin of a tray relic is safe.')
  assert.equal(say(S.chain, comet, 20, 3), 'Comet pair cleared, chain ×3. 20 pairs left.')
  assert.equal(say(S.pair, comet, 1), 'Comet pair cleared. 1 pair left.')
  assert.equal(say(S.level, 3, 2), 'Level 3: Twin Spires. Veiled relics hide their faces until they come free.')
  assert.equal(say(S.cleared, 1), 'Level 1 cleared! Tap or press Enter for level 2.')
  assert.equal(say(S.secret, 4), 'Level 4 cleared, and the hidden relic with it. Tap or press Enter for level 5.')
  assert.equal(say(S.full, 3, 2), 'The tray is full. The run ends on level 3, with 2 levels cleared.')
  assert.equal(say(S.full, 2, 1), 'The tray is full. The run ends on level 2, with 1 level cleared.')
  assert.equal(say(S.noMoves, 12, 11), 'No moves left: no free twin for the last space, and no undo or shuffle. The run ends on level 12, with 11 levels cleared.')
  assert.equal(say(S.noHints), 'No hints left. Each new level brings one back.')
  assert.equal(say(S.focus, comet, 1), 'Comet, covered.')
  assert.equal(say(S.focus, VEILED, 2), 'Veiled relic, boxed in.')
  assert.equal(say(S.covered, VEILED), 'That veiled relic is covered. Clear the stone on top of it first.')
  for (const code of Object.values(S)) assert.ok(say(code, comet, 2, 2).length > 0, `code ${code}`)
  assert.deepEqual(relicsTools(2311), { shuffles: 2, hints: 3, undos: 1, canUndo: true })
})

test('each level says what is new as it is dealt', async () => {
  const { levelNote } = await import('../src/arcade/games/reapersRelics')
  const more = 'New relics join the deal, and twins lie further apart.', apart = 'Twins lie further apart, and more relics hide their faces.'
  const peak = 'The eclipse holds: every level from here is this hard.'
  assert.deepEqual(Array.from({ length: 14 }, (_, i) => levelNote(i + 1)), [
    'Tap free relics into the tray. Two of a kind clear.', more, 'Veiled relics hide their faces until they come free.', more, more,
    'The eclipse seals a tray space: three are left.', apart, apart, apart, apart,
    'The eclipse seals another space: two are left.', peak, peak, peak,
  ])
})

test('nineteen relic faces, each its own, with the Infinity relic where the engine expects it', async () => {
  const { FACES, INFINITY } = await import('../src/arcade/games/reapersRelicsArt')
  assert.equal(FACES.length, FACE_COUNT)
  assert.equal(INFINITY, INFINITY_FACE); assert.equal(FACES[INFINITY_FACE].id, 'infinity')
  assert.equal(new Set(FACES.map(f => f.id)).size, FACE_COUNT)
  assert.equal(new Set(FACES.map(f => f.name)).size, FACE_COUNT)
})

test('the hidden relic carries the dedication word for word, and the level card’s line is one of its own', async () => {
  const { SECRET } = await import('../src/arcade/games/reapersRelicsArt')
  assert.equal(SECRET.heading, '💚 Dedicated to My Mother')
  assert.deepEqual(SECRET.paragraphs, [
    'Before I ever built a world of my own, you helped shape mine.',
    'Thank you for believing in me, encouraging my imagination, and being part of this journey. A piece of your creativity will forever live within the COZMC universe.',
    'Every time someone plays this game, a little piece of you shines among the stars.',
    'I love you, Mom. This one’s for you.',
    'Across every universe, in every lifetime. ♾️',
  ])
  assert.ok(SECRET.paragraphs.includes(SECRET.line), 'the card quotes the dedication, word for word')
})
