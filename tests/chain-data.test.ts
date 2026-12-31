/* The shared chain data cache (src/lib/data.tsx): each part loads only when something on screen asks for it, once
   however many ask, stays fresh only while it is shown, and a reload fetches what's shown now and marks the rest.
   Fake fetchers stand in for the indexer: nothing here goes to the network. */
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { createChainLoader, emptySlots, EVERY, SLOT_KEYS, type SlotKey, type Slots } from '../src/lib/data'

function harness() {
  const calls: SlotKey[] = []
  let rounds = 0
  const answers = new Map<SlotKey, ((v: unknown) => void)[]>()
  const fetchers = Object.fromEntries(SLOT_KEYS.map(k => [k, () => {
    calls.push(k)
    return new Promise(resolve => { answers.set(k, [...(answers.get(k) ?? []), resolve]) })
  }])) as { [K in SlotKey]: () => Promise<unknown> }
  let slots: Slots = emptySlots()
  let round: number | null = null
  const loader = createChainLoader(update => { slots = update(slots) }, r => { round = r }, { fetchers, roundFetcher: async () => ++rounds })
  /** Answer the oldest waiting request for `key`. */
  const answer = async (key: SlotKey, value: unknown) => { const [first, ...rest] = answers.get(key) ?? []; answers.set(key, rest); first?.(value); await new Promise(r => setImmediate(r)) }
  return { loader, calls, answer, slots: () => slots, round: () => round, rounds: () => rounds }
}

test('a part loads only when something asks for it, once however many ask', () => {
  const h = harness()
  const stop = h.loader.subscribe(['holders'])
  h.loader.subscribe(['holders', 'asset'])
  assert.deepEqual(h.calls.sort(), ['asset', 'holders'])
  stop()
  assert.deepEqual(h.calls.sort(), ['asset', 'holders'], 'nothing else, and no second fetch')
})

test('scores and burns always load together (a paid score counts only once its burn is found)', () => {
  const h = harness()
  h.loader.subscribe(['scores'])
  assert.deepEqual(h.calls.sort(), ['burns', 'scores'])
  const g = harness()
  g.loader.subscribe(['burns'])
  assert.deepEqual(g.calls.sort(), ['burns', 'scores'])
})

test('a page that shows no chain data fetches none', () => {
  const h = harness()
  h.loader.subscribe([])
  h.loader.refresh()
  assert.deepEqual(h.calls, [])
})

test('what is on screen is fetched again after its rhythm, quietly; what is not, is not', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const h = harness()
    const stop = h.loader.subscribe(['burned'])
    await h.answer('burned', 5)
    assert.deepEqual(h.slots().burned, { data: 5, error: null, loading: false })
    h.loader.refresh()
    assert.equal(h.calls.length, 1, 'still fresh')
    mock.timers.tick(EVERY.burned)
    h.loader.refresh()
    assert.equal(h.calls.length, 2, 'fetched again')
    assert.equal(h.slots().burned.loading, false, 'quietly: the old number stays on screen')
    await h.answer('burned', 6)
    assert.equal(h.slots().burned.data, 6)
    stop()
    mock.timers.tick(EVERY.burned)
    h.loader.refresh()
    assert.equal(h.calls.length, 2, 'not on screen any more: left alone')
    h.loader.subscribe(['burned'])
    assert.equal(h.calls.length, 3, 'shown again after its rhythm: fetched again')
  } finally { mock.timers.reset() }
})

test('the very same data again changes nothing, so nothing is worked out or drawn again', async () => {
  mock.timers.enable({ apis: ['Date'], now: 1_000_000 })
  try {
    const h = harness(), list = [1, 2]
    h.loader.subscribe(['tickets']); await h.answer('tickets', list); const before = h.slots()
    mock.timers.tick(EVERY.tickets); h.loader.refresh(); await h.answer('tickets', list)
    assert.equal(h.slots(), before)
    mock.timers.tick(EVERY.tickets); h.loader.refresh(); await h.answer('tickets', [1, 2, 3])
    assert.deepEqual(h.slots().tickets.data, [1, 2, 3])
  } finally { mock.timers.reset() }
})

test('reload fetches what is on screen now and marks the rest for when it is next shown', async () => {
  const h = harness()
  h.loader.subscribe(['burned'])
  await h.answer('burned', 1)
  h.loader.reload('burns')            // after a burn: burns, the total and the holders change
  assert.deepEqual(h.calls, ['burned', 'burned'], 'only the total is on screen')
  assert.equal(h.slots().burned.loading, true, 'shown as reloading')
  h.loader.subscribe(['holders'])
  assert.deepEqual(h.calls, ['burned', 'burned', 'holders'], 'the holders load when next shown')
})

test('an older answer never replaces a newer one', async () => {
  const h = harness()
  h.loader.subscribe(['burned'])
  h.loader.reload('burns')            // a second request while the first is out
  await h.answer('burned', 'newer?')  // the first request answers last-but-one…
  assert.notEqual(h.slots().burned.data, 'newer?', 'the first request was superseded')
  await h.answer('burned', 'newest')
  assert.equal(h.slots().burned.data, 'newest')
})

test('a failed part says why, and keeps what it had', async () => {
  let slots = emptySlots()
  let fail = false
  const fetchers = { ...Object.fromEntries(SLOT_KEYS.map(k => [k, () => new Promise(() => {})])), holders: () => (fail ? Promise.reject(new Error('indexer down')) : Promise.resolve(['a holder'])) }
  const loader = createChainLoader(u => { slots = u(slots) }, () => {}, { fetchers: fetchers as never })
  loader.subscribe(['holders'])
  await new Promise(r => setImmediate(r))
  assert.deepEqual(slots.holders, { data: ['a holder'], error: null, loading: false })
  fail = true
  loader.reload('holders')
  await new Promise(r => setImmediate(r))
  assert.deepEqual(slots.holders, { data: ['a holder'], error: 'indexer down', loading: false })
})

test('the round is polled only while something shows it', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    const h = harness()
    const stop = h.loader.subscribe(['round'])
    await new Promise(r => setImmediate(r))
    assert.equal(h.rounds(), 1)
    mock.timers.tick(12_000); await new Promise(r => setImmediate(r))
    assert.equal(h.rounds(), 2)
    stop()
    mock.timers.tick(20_000); await new Promise(r => setImmediate(r))
    assert.equal(h.rounds(), 2, 'stopped')
    assert.equal(h.round(), 2)
  } finally { mock.timers.reset() }
})
