/* What an open page asks the chain for again and again (src/lib/chain.ts, history): everything once, and after that only what came since. The indexer
   here is made up; it answers like the real one: a search from a round on, page by page, and it says how far it has read. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { fetchBurns, fetchDailyPayouts, history } from '../src/lib/chain'
import { ASA_ID, BONFIRE_ADDRESS } from '../src/config'

type Tx = { id: string; 'confirmed-round': number }
const real = globalThis.fetch
afterEach(() => { globalThis.fetch = real })
/** An indexer that holds these transactions. behind: how many rounds the machine that answers is behind; perPage: how many it gives at a time. */
function indexer(all: Tx[], at: { round: number; behind?: number; perPage?: number; status?: number }) {
  const asked: { from: number; gave: number }[] = []
  globalThis.fetch = (async (address: string) => {
    const q = new URL(address).searchParams, from = Number(q.get('min-round')), upTo = at.round - (at.behind ?? 0), skip = Number(q.get('next') ?? 0), size = at.perPage ?? 1000
    if (at.status) return new Response('{}', { status: at.status })
    const found = all.filter(t => t['confirmed-round'] >= from && t['confirmed-round'] <= upTo), part = found.slice(skip, skip + size)
    asked.push({ from, gave: part.length })
    return Response.json({ 'current-round': upTo, transactions: part, ...(skip + size < found.length && { 'next-token': String(skip + size) }) })
  }) as typeof fetch
  return asked
}
const tx = (n: number, round: number): Tx => ({ id: `T${n}`, 'confirmed-round': round })
const read = (t: Tx) => ({ txid: t.id, round: t['confirmed-round'] })
const names = (list: { txid: string }[]) => list.map(t => t.txid).join(' ')

test('the whole history is read once, and after that only what came since', async () => {
  const all = [tx(1, 1000), tx(2, 2000), tx(3, 90_000)], at = { round: 100_000 }, asked = indexer(all, at), look = history('/v2/transactions?x=1', 500, read)
  const first = await look()
  assert.equal(names(first), 'T1 T2 T3'); assert.deepEqual(asked, [{ from: 500, gave: 3 }])
  at.round = 100_020
  assert.equal(await look(), first, 'nothing new: the very same list'); assert.deepEqual(asked[1], { from: 99_900, gave: 0 }, 'and next to nothing was sent')
  all.push(tx(4, 100_025)); at.round = 100_030
  const more = await look()
  assert.equal(names(more), 'T1 T2 T3 T4'); assert.equal(names(first), 'T1 T2 T3', 'a list that was given out never changes')
  assert.equal(await look(), more); assert.deepEqual(asked[3], { from: 99_930, gave: 1 }, 'what was there already doesn’t come twice')
})
test('a machine that is behind neither loses anything nor doubles it', async () => {
  const all = [tx(1, 1000), tx(2, 99_990)], at: { round: number; behind?: number } = { round: 100_000 }, look = history('/v2/transactions?x=1', 0, read)
  indexer(all, at); assert.equal(names(await look()), 'T1 T2')
  all.push(tx(3, 100_004)); at.round = 100_010; at.behind = 60          // the next answer comes from one that hasn't got there yet
  assert.equal(names(await look()), 'T1 T2')
  at.behind = 0; assert.equal(names(await look()), 'T1 T2 T3')
})
test('page by page, the newest first where that is wanted; and a history longer than its pages is read whole again each time, as before', async () => {
  const all = Array.from({ length: 7 }, (_, i) => tx(i + 1, 1000 + i)), at = { round: 100_000, perPage: 3 }, asked = indexer(all, at)
  const look = history('/v2/transactions?x=1', 0, read, { newestFirst: true })
  assert.equal(names(await look()), 'T7 T6 T5 T4 T3 T2 T1'); assert.equal(asked.length, 3)
  const short = history('/v2/transactions?x=1', 0, read, { maxPages: 2 })
  assert.equal(names(await short()), 'T1 T2 T3 T4 T5 T6'); await short(); assert.equal(asked.at(-2)!.from, 0)
})
test('a failed look says so and loses nothing, and two looks at once double nothing', async () => {
  const all = [tx(1, 1000)], at: { round: number; status?: number } = { round: 100_000 }, look = history('/v2/transactions?x=1', 0, read)
  indexer(all, at); await look()
  at.status = 403; await assert.rejects(look, (e: { status?: number }) => e.status === 403)
  at.status = undefined; all.push(tx(2, 100_000)); await Promise.all([look(), look()])
  assert.equal(names(await look()), 'T1 T2')
})
test('burns: only those that reached the Bonfire, the newest first, with their wishes; and a prize wallet that was never used has paid nothing', async () => {
  const burn = (n: number, round: number, more: object = {}) => ({ ...tx(n, round), sender: 'A', 'round-time': round, note: btoa('cozmc:burn:v1: a wish '), 'asset-transfer-transaction': { receiver: BONFIRE_ADDRESS, amount: 5_000_000, 'asset-id': ASA_ID }, ...more })
  const at: { round: number; status?: number } = { round: 90_000_000 }
  indexer([burn(1, 80_000_000), burn(2, 80_000_001, { 'asset-transfer-transaction': { receiver: BONFIRE_ADDRESS, amount: 0 } }), burn(3, 80_000_002)], at)
  const burns = await fetchBurns()
  assert.deepEqual(burns.map(b => [b.txid, b.amount, b.wish]), [['T3', 5, 'a wish'], ['T1', 5, 'a wish']])
  at.status = 404; assert.deepEqual(await fetchDailyPayouts(), [])
  at.status = 500; await assert.rejects(fetchDailyPayouts)
})
