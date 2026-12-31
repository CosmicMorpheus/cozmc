import test from 'node:test'
import assert from 'node:assert/strict'

// a tiny localStorage for the stats helpers
const store = new Map<string, string>()
;(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k), clear: () => store.clear(),
}

const { advance, canHint, createSession, hint, missesOf, stageOf, STAGES, valid, wordFor, WORDS, CONFIG } = await import('../src/adrift/engine')
const { createRun, currentIndex, guessRun, hintRun, MAX_SCORE, pickWords, RUN, scoreRun, tickRun, validRun } = await import('../src/adrift/run')
const { RUN_WORDS } = await import('../src/adrift/words')
const { readStats, recordDaily, recordRun, streaks, STATS_KEY } = await import('../src/adrift/storage')
const { rng } = await import('../src/lib/daily')

const EPOCH = Math.floor(Date.UTC(2026, 10, 9) / 86_400_000)
const T0 = Date.UTC(2026, 11, 20, 12)

test('the daily words never change: days already played keep their word', () => {
  assert.equal(WORDS.length, 86)
  assert.deepEqual([0, 1, 41, 100, 500].map(i => wordFor(EPOCH + i)), ['SUNNY', 'TOAST', 'PILLOW', 'ROCKET', 'STONE'])
})

test('a daily mission still plays as before: six misses lose, every letter wins', () => {
  const s = createSession(T0), word = wordFor(s.day)
  const wrong = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c => !word.includes(c)).slice(0, 6)
  let lost = s
  for (const c of wrong) lost = advance(lost, T0 + 1000, c)
  assert.equal(lost.status, 'lost')
  let won = s
  for (const c of new Set(word)) won = advance(won, T0 + 1000, c)
  assert.equal(won.status, 'won'); assert.equal(missesOf(won, word), 0)
})

test('a saved mission from before hints is still valid', () => {
  const s = createSession(T0)
  const old = { version: 1, day: s.day, started: s.started, deadline: s.deadline, guesses: [], status: 'playing', ended: null }
  assert.ok(valid(old))
  assert.ok(!valid({ ...old, hint: 'Q', guesses: ['Q'] }), 'a hint must be a letter of the word')
})

test('the daily hint: one hidden letter for one miss, once, never on the last miss or the last letter', () => {
  const s = createSession(T0), word = wordFor(s.day)
  const h = hint(s, T0 + 1000)
  assert.ok(h.hint && word.includes(h.hint)); assert.equal(missesOf(h, word), 1); assert.ok(valid(h))
  assert.deepEqual(hint(h, T0 + 2000), h, 'only one hint a word')
  // five misses: the hint would end the rescue, so it's refused
  const wrong = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c => !word.includes(c)).slice(0, 5)
  let five = s
  for (const c of wrong) five = advance(five, T0 + 1000, c)
  assert.equal(canHint(five, word), false)
  // one letter left: the hint would win it, so it's refused
  const letters = [...new Set(word)]
  let one = s
  for (const c of letters.slice(0, -1)) one = advance(one, T0 + 1000, c)
  assert.equal(canHint(one, word), false)
})

test('seven rescue stages, from a secure tether to a snapped one', () => {
  assert.equal(STAGES.length, 7)
  assert.equal(stageOf(0).title, 'Tether secure')
  assert.equal(stageOf(3).title, 'Oxygen low')
  assert.equal(stageOf(5).title, 'Emergency: last chance')
  assert.equal(stageOf(6, 'lost').title, 'Tether snapped')
  assert.equal(stageOf(2, 'won').title, 'Explorer rescued')
})

test('Rescue Run words are 4 to 7 letters, A to Z, with no repeats, and there are enough for variety', () => {
  for (const w of RUN_WORDS) assert.match(w, /^[A-Z]{4,7}$/, w)
  assert.equal(new Set(RUN_WORDS).size, RUN_WORDS.length)
  assert.ok(RUN_WORDS.length >= 100, `only ${RUN_WORDS.length} words`)
})

test('a run picks five different words, avoiding recent ones while it can', () => {
  const r = rng(7), words = pickWords(5, [], r)
  assert.equal(new Set(words).size, 5)
  const recent = RUN_WORDS.slice(0, RUN_WORDS.length - 5)
  assert.deepEqual(new Set(pickWords(5, recent, r)), new Set(RUN_WORDS.slice(-5)))
  assert.equal(new Set(pickWords(5, RUN_WORDS, r)).size, 5, 'every word recent: picks from them all')
})

/** Play a run: `plan` gives, for each explorer, how many wrong letters to make before solving (6 = lose them). */
function play(plan: number[], at = (i: number) => T0 + 1000 * (i + 1)) {
  let r = createRun(T0, [], rng(3))
  plan.forEach((misses, i) => {
    const word = r.rescues[i].word
    const wrong = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].filter(c => !word.includes(c)).slice(0, misses)
    for (const c of wrong) r = guessRun(r, at(i), c)
    if (misses < RUN.misses) for (const c of new Set(word)) r = guessRun(r, at(i), c)
    assert.ok(validRun(r))
  })
  return r
}

test('Rescue Run: explorers come one after another and the run ends after the fifth', () => {
  const r = play([0, 6, 2])
  assert.deepEqual(r.rescues.map(x => x.status), ['won', 'lost', 'won', 'playing', 'waiting'])
  assert.equal(currentIndex(r), 3)
  const done = play([0, 0, 0, 0, 6])
  assert.equal(done.status, 'over'); assert.equal(currentIndex(done), -1)
})

test('Rescue Run scoring: rescues first, then signal bars, then seconds once all five are home', () => {
  const perfect = play([0, 0, 0, 0, 0], () => T0 + 60_000)
  assert.deepEqual(scoreRun(perfect), { rescued: 5, bars: 30, seconds: 540, total: 530_540 })
  const four = play([0, 0, 0, 0, 6])
  assert.equal(scoreRun(four).seconds, 0, 'no time bonus unless all five are home')
  assert.equal(scoreRun(four).total, 424_000)
  assert.ok(scoreRun(play([5, 5, 5, 5, 5], () => T0 + 599_000)).total > scoreRun(four).total, 'five scrappy rescues beat four perfect ones')
  assert.equal(MAX_SCORE, 530_600)
})

test('Rescue Run: time running out loses the explorer on the line and ends the run', () => {
  let r = play([0, 0])
  r = tickRun(r, r.deadline + 5)
  assert.equal(r.status, 'over')
  assert.deepEqual(r.rescues.map(x => x.status), ['won', 'won', 'lost', 'waiting', 'waiting'])
  assert.equal(scoreRun(r).total, 212_000)
  assert.deepEqual(guessRun(r, r.deadline + 10, 'A'), r, 'nothing changes once it is over')
})

test('Rescue Run hint costs a bar and follows the same limits', () => {
  const r = createRun(T0, [], rng(9)), word = r.rescues[0].word
  const h = hintRun(r, T0 + 10)
  assert.ok(h.rescues[0].hint && word.includes(h.rescues[0].hint))
  assert.equal(missesOf(h.rescues[0], word), 1)
  assert.deepEqual(hintRun(h, T0 + 20), h)
})

test('stats: daily streaks and the Rescue Run best score', () => {
  store.clear()
  const d = 20_000
  assert.deepEqual(streaks({ [d - 3]: 'won', [d - 2]: 'won', [d - 1]: 'won' }, d), { current: 3, best: 3, rescued: 3, played: 3 }, 'today not played yet: the streak still stands')
  assert.equal(streaks({ [d - 3]: 'won', [d - 2]: 'lost', [d - 1]: 'won', [d]: 'won' }, d).current, 2)
  assert.equal(streaks({ [d - 2]: 'won', [d]: 'won' }, d).current, 1, 'a missed day breaks it')
  assert.equal(streaks({ [d - 1]: 'won', [d]: 'lost' }, d).current, 0)

  const s = createSession(T0), word = wordFor(s.day)
  let won = s
  for (const c of new Set(word)) won = advance(won, T0 + 1000, c)
  recordDaily(won); recordDaily({ ...won, status: 'lost' })
  assert.equal(readStats().daily[s.day], 'won', 'a day is recorded once')

  const good = play([0, 0, 0, 0, 0]), worse = play([6, 6, 6, 6, 6])
  assert.equal(recordRun(good), true); assert.equal(recordRun(good), false, 'a run counts once')
  assert.equal(recordRun({ ...worse, started: worse.started + 1, deadline: worse.deadline + 1 }), false)
  const st = readStats()
  assert.equal(st.runs, 2); assert.equal(st.best, scoreRun(good).total); assert.equal(st.recent.length, 10)
  store.set(STATS_KEY, '{broken'); assert.equal(readStats().best, 0, 'damaged stats start fresh')
})

test('a damaged run in storage is ignored', () => {
  const r = createRun(T0, [], rng(1))
  assert.ok(validRun(r))
  assert.ok(!validRun({ ...r, deadline: r.deadline + 60_000 }), 'no extra time')
  assert.ok(!validRun({ ...r, rescues: r.rescues.slice(0, 4) }))
  assert.equal(CONFIG.misses, RUN.misses)
})
