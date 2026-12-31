/* Slingshot's live history, from indexer-shaped transactions: results, the burn share in force when
   each bet went in, free launches, launches still in flight, and the transfers to the Bonfire. */
import test from 'node:test'
import assert from 'node:assert/strict'
import algosdk from 'algosdk'
import { METHODS } from '../src/slingshot/core'
import { buildFeed, burnTimeline } from '../src/slingshot/feed'

const W = 1_000_000n
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64')
const sel = (m: algosdk.ABIMethod) => b64(m.getSelector())
const u64 = (n: bigint | number) => b64(algosdk.encodeUint64(n))
const pk = (a: string) => b64(algosdk.decodeAddress(a).publicKey)
const alice = algosdk.generateAccount().addr.toString(), keeper = algosdk.generateAccount().addr.toString(), admin = algosdk.generateAccount().addr.toString()
let id = 0
const appl = (round: number, sender: string, args: string[], extra: Record<string, unknown> = {}) =>
  ({ id: `T${++id}`, 'tx-type': 'appl', 'confirmed-round': round, 'intra-round-offset': 0, 'round-time': 1_800_000_000 + round, sender, 'application-transaction': { 'application-args': args }, ...extra })
const outcomeLog = (stake: bigint, m: number, round: number, roll: number, payout: bigint) =>
  b64(Uint8Array.from([0x15, 0x1f, 0x7c, 0x75, ...[stake, m, round, roll, payout].flatMap(v => [...algosdk.encodeUint64(v)])]))
const bet = (round: number, m: number, nonce: number, group?: string) => appl(round, alice, [sel(METHODS.bet), u64(m), u64(nonce), u64(9500)], group ? { group } : {})
const settle = (round: number, by: string, nonce: number, stake: bigint, m: number, payout: bigint) =>
  appl(round, by, [sel(METHODS.settle), pk(alice), u64(nonce)], { logs: [outcomeLog(stake, m, round, 1, payout)] })

test('each launch burns the share in force when its bet went in, not when it settled', () => {
  const timeline = burnTimeline([appl(105, admin, [sel(METHODS.setRules), u64(9500), u64(200), u64(W), u64(200), u64(24), u64(W)])])
  const txns = [
    settle(106, alice, 1, 10_000n * W, 2, 0n), bet(104, 2, 1),               // bet before the change: 1%
    settle(110, alice, 2, 10_000n * W, 5, 50_000n * W), bet(108, 5, 2),      // bet after it: 2%
  ].sort((a, b) => b['confirmed-round'] - a['confirmed-round'])
  const feed = buildFeed(txns, timeline)
  assert.deepEqual(feed.map(f => f.kind === 'launch' && [f.multiplier, f.won, f.burn]), [[5, true, 200n * W], [2, false, 100n * W]])
})

test('free launches, launches settled by the keeper, and transfers to the Bonfire', () => {
  const claim = appl(200, alice, [sel(METHODS.claim)], { group: 'G1' })
  const free = bet(200, 2, 7, 'G1')
  const done = settle(203, keeper, 7, W, 2, 2n * W)
  const flush = appl(204, keeper, [sel(METHODS.flushBurn)], { 'inner-txns': [{ 'asset-transfer-transaction': { amount: 1_234_560_000 } }] })
  const feed = buildFeed([flush, done, free, claim], [])
  assert.equal(feed.length, 2)
  assert.deepEqual(feed[0], { kind: 'bonfire', at: 1_800_000_204, round: 204, txid: flush.id, amount: 1_234_560_000n })
  const l = feed[1]
  assert.ok(l.kind === 'launch' && l.free && l.byKeeper && l.burn === W / 100n)
})

test('a bet with no result yet is in flight, with its stake from the transfer in its group', () => {
  const open = bet(300, 10, 9, 'G2')
  const feed = buildFeed([open], [], new Map([['G2', 5_000n * W]]))
  assert.equal(feed.length, 1)
  assert.ok(feed[0].kind === 'flight' && feed[0].multiplier === 10 && feed[0].stake === 5_000n * W && feed[0].burn === 50n * W)
})

test('a nonce used again is matched to the bet just before its result', () => {
  const timeline = burnTimeline([appl(402, admin, [sel(METHODS.setRules), u64(9500), u64(200), u64(W), u64(200), u64(24), u64(W)])])
  const feed = buildFeed([settle(405, alice, 3, 100n * W, 2, 0n), bet(403, 2, 3), settle(401, alice, 3, 100n * W, 2, 0n), bet(400, 2, 3)], timeline)
  assert.deepEqual(feed.map(f => f.kind === 'launch' && f.burn), [2n * W, 1n * W])
})
