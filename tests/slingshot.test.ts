/* Slingshot's sums, without a network: the odds, the limits, the keys, and working a result out
   from a beacon value. (The contract itself is tested for real in tests/slingshot-contract.localnet.ts.) */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import algosdk from 'algosdk'
import {
  BET_BOX_MBR, BPS, LEAD_ROUNDS, METHODS, ROLL_RANGE, betBox, betKey, betTxns, claimBox, decidedAt, flatFees, maxStakeNow, parseOutcome, pullOf, randomnessInput, readBeacon,
  rollOf, settleTxn, winChance, wins, type Tier,
} from '../src/slingshot/core'
import { verdict } from '../src/slingshot/fair'
import { sha3_256 } from '../src/slingshot/sha3'

const WHOLE = 1_000_000n
const TIERS: Tier[] = [{ multiplier: 2, maxStake: 250_000n * WHOLE }, { multiplier: 5, maxStake: 100_000n * WHOLE }, { multiplier: 10, maxStake: 50_000n * WHOLE }, { multiplier: 100, maxStake: 5_000n * WHOLE }]
const RULES = { maxPayoutBps: 200, burnBps: 100, minStake: WHOLE }
const player = algosdk.generateAccount().addr.toString()

test('the site’s own SHA3-256 agrees with Node’s, at every length that matters', () => {
  const node = (b: Uint8Array) => createHash('sha3-256').update(b).digest('hex')
  const hex = (b: Uint8Array) => Buffer.from(b).toString('hex')
  assert.equal(hex(sha3_256(new Uint8Array())), 'a7ffc6f8bf1ed76651c14756a061d662f580ff4de43b49fa82d80a4b80f8434a')
  for (let length = 0; length <= 420; length++) {         // across the 136-byte block edges (135, 136, 137, 271, 272…)
    const message = new Uint8Array(randomBytes(length))
    assert.equal(hex(sha3_256(message)), node(message), `${length} bytes`)
  }
})

test('the odds are a 97% return at every multiplier', () => {
  assert.deepEqual([2, 5, 10, 100].map(m => winChance(m, 9_700)), [0.485, 0.194, 0.097, 0.0097])
  for (const m of [2, 5, 10, 100]) assert.ok(Math.abs(winChance(m, 9_700) * m - 0.97) < 1e-9)
})

test('the stated chance is exactly the share of rolls that win', () => {
  for (const m of [2, 3, 5, 10, 100, 7_777]) {
    let won = 0
    for (let roll = 1; roll <= ROLL_RANGE; roll++) if (wins(roll, m, 9_700)) won++
    assert.equal(won / ROLL_RANGE, winChance(m, 9_700), `${m}×`)
  }
})

test('the return to player is never above the stated one, at any multiplier or setting the contract accepts', () => {
  for (const rtp of [5_000, 9_000, 9_700, 9_941, 9_999, 10_000]) {
    for (let m = 2; m <= 10_000; m++) {
      const winning = Math.round(winChance(m, rtp) * ROLL_RANGE)       // how many of the million rolls win
      assert.ok(winning * m <= rtp * 100, `${m}× at ${rtp / 100}% pays back ${(winning * m) / 10_000}%`)
      assert.ok((winning + 1) * m > rtp * 100, `${m}× at ${rtp / 100}%: one more winning roll would still fit`)
    }
  }
  // the four rings on offer divide 970,000 evenly, so they return exactly 97%
  for (const m of [2, 5, 10, 100]) assert.equal(Math.round(winChance(m, 9_700) * ROLL_RANGE) * m, 970_000)
})

test('a launch escapes exactly when its multiplier is no higher than the pull', () => {
  for (let i = 0; i < 20_000; i++) {
    const roll = 1 + Math.floor(Math.random() * ROLL_RANGE), m = 2 + Math.floor(Math.random() * 200)
    assert.equal(wins(roll, m, 9_700), m <= pullOf(roll, 9_700), `roll ${roll} at ${m}×`)
  }
  assert.equal(pullOf(1, 9_700), 970_000)
  assert.equal(pullOf(ROLL_RANGE, 9_700), 0.97)       // the worst roll: nothing escapes, not even a 1×
  assert.equal(wins(1, 10_000, 9_700), true)
  assert.equal(wins(485_000, 2, 9_700), true)        // right on the line escapes
  assert.equal(wins(485_001, 2, 9_700), false)
  assert.equal(wins(9_700, 100, 9_700), true)
  assert.equal(wins(9_701, 100, 9_700), false)
})

test('a roll is 1 to 1,000,000', () => {
  const of = (n: bigint) => { const b = new Uint8Array(32); new DataView(b.buffer).setBigUint64(0, n); return rollOf(b) }
  assert.deepEqual([of(0n), of(999_999n), of(1_000_000n), of(2n ** 64n - 1n)], [1, 1_000_000, 1, 551_616])
})

test('a bet is three transactions (deposit, stake, call) and a settlement pays for the transactions it sets off', () => {
  const net = { appId: 1234, assetId: 99, beaconAppId: 77 }, other = algosdk.generateAccount().addr.toString()
  const sp = { fee: 1000n, minFee: 1000n, firstValid: 1n, lastValid: 1000n, genesisID: 'x', genesisHash: new Uint8Array(32), flatFee: true } as algosdk.SuggestedParams
  const fees = flatFees(sp)
  const [deposit, stake, call] = betTxns(net, { player, stake: 5n * WHOLE, multiplier: 10, nonce: 7n, rtpBps: 9_700, fees })
  const app = algosdk.getApplicationAddress(net.appId).toString()
  assert.deepEqual([deposit.type, deposit.payment?.receiver.toString(), deposit.payment?.amount], ['pay', app, BigInt(BET_BOX_MBR)])
  assert.equal(BET_BOX_MBR, 34_900)
  assert.deepEqual([stake.type, stake.assetTransfer?.receiver.toString(), stake.assetTransfer?.amount, stake.assetTransfer?.assetIndex], ['axfer', app, 5n * WHOLE, 99n])
  assert.deepEqual([...call.applicationCall!.appArgs![0]], [...METHODS.bet.getSelector()])
  assert.equal(METHODS.bet.getSignature(), 'bet(pay,axfer,uint64,uint64,uint64)uint64')
  const fee = (a: Parameters<typeof settleTxn>[1]) => settleTxn(net, a).fee
  // the beacon read, the payout, the deposit going back; a settler who isn't the player also gets a share
  assert.equal(fee({ sender: player, player, nonce: 7n, fees }), 4_000n)
  assert.equal(fee({ sender: player, player, nonce: 7n, fees, won: false }), 3_000n)
  assert.equal(fee({ sender: other, player, nonce: 7n, fees, won: true }), 5_000n)
  assert.equal(fee({ sender: other, player, nonce: 7n, fees, won: false }), 4_000n)
})

test('with 25M in the house the limits are the ones agreed, and every one of them wins 500K at most', () => {
  const house = { ...RULES, free: 25_000_000n * WHOLE }
  assert.deepEqual(TIERS.map(t => maxStakeNow(house, t) / WHOLE), [250_000n, 100_000n, 50_000n, 5_000n])
  for (const t of TIERS) assert.equal(maxStakeNow(house, t) * BigInt(t.multiplier), 500_000n * WHOLE)
})

test('the limits follow the bankroll down, and stop at the agreed ones on the way up', () => {
  const at = (free: bigint) => TIERS.map(t => maxStakeNow({ ...RULES, free: free * WHOLE }, t) / WHOLE)
  assert.deepEqual(at(12_500_000n), [126_262n, 50_200n, 25_050n, 2_500n])      // half the bankroll, about half the limits
  assert.deepEqual(at(100_000_000n), [250_000n, 100_000n, 50_000n, 5_000n])
  // no win is ever more than 2% of what the house holds once the stake is in
  for (const free of [25_000_000n, 12_500_000n, 1_000_000n, 777n]) for (const t of TIERS) {
    const stake = maxStakeNow({ ...RULES, free: free * WHOLE }, t)
    assert.ok(stake * BigInt(t.multiplier) * 50n <= free * WHOLE + stake, `${t.multiplier}× with ${free} free`)
  }
})

test('the limit shown is the most the contract accepts, to the unit', () => {
  // the contract's two checks, with the stake already counted in the bankroll
  const accepts = (free: bigint, stake: bigint, m: bigint) =>
    stake * m * BigInt(BPS) <= (free + stake) * BigInt(RULES.maxPayoutBps) && stake * m + (stake * BigInt(RULES.burnBps)) / BigInt(BPS) <= free + stake
  for (const free of [25_000_000n * WHOLE, 15_100_000n * WHOLE, 3_333_333_333_333n, 250n * WHOLE, 1_234_567n]) {
    for (const tier of TIERS) {
      const max = maxStakeNow({ ...RULES, free }, tier), m = BigInt(tier.multiplier)
      if (max === 0n) { assert.ok(!accepts(free, RULES.minStake, m) || tier.maxStake < RULES.minStake); continue }
      assert.ok(accepts(free, max, m), `${max} at ${m}× with ${free} free`)
      if (max < tier.maxStake) assert.ok(!accepts(free, max + 1n, m), `${max + 1n} at ${m}× should be refused`)
    }
  }
  assert.equal(maxStakeNow({ ...RULES, free: 0n }, TIERS[0]), 0n)
})

test('a bet is decided by a beacon round at least 2 rounds after its block, and at most 9', () => {
  assert.equal(LEAD_ROUNDS, 2)
  assert.deepEqual([0, 1, 5, 6, 7, 8, 9, 14, 15, 16].map(decidedAt), [8, 8, 8, 8, 16, 16, 16, 16, 24, 24])
  for (let r = 0; r < 500; r++) { const d = decidedAt(r); assert.ok(d - r >= 2 && d - r <= 9 && d % 8 === 0, `round ${r} → ${d}`) }
})

test('box names: "b" + address + nonce for a bet, "f" + address for a faucet claim', () => {
  const key = betKey(player, 0x0102030405060708n), pk = algosdk.decodeAddress(player).publicKey
  assert.equal(key.length, 40)
  assert.deepEqual([...key.subarray(0, 32)], [...pk])
  assert.deepEqual([...key.subarray(32)], [1, 2, 3, 4, 5, 6, 7, 8])
  assert.deepEqual([betBox(player, 1n).length, betBox(player, 1n)[0], claimBox(player).length, claimBox(player)[0]], [41, 0x62, 33, 0x66])
})

test('a settlement’s return value reads back as an outcome', () => {
  const u64 = (n: number | bigint) => algosdk.encodeUint64(n)
  const log = (payout: bigint) => new Uint8Array([0x15, 0x1f, 0x7c, 0x75, ...u64(5_000_000_000n), ...u64(10), ...u64(1_234_568), ...u64(42_000), ...u64(payout)])
  assert.deepEqual(parseOutcome([new Uint8Array([1, 2, 3]), log(50_000_000_000n)]), { stake: 5_000_000_000n, multiplier: 10, round: 1_234_568, roll: 42_000, payout: 50_000_000_000n, won: true })
  assert.equal(parseOutcome([log(0n)])?.won, false)
  assert.equal(parseOutcome([new Uint8Array([1, 2, 3])]), null)
  assert.equal(parseOutcome(undefined), null)
})

/* A stand-in for the node: just enough of an algod client to hand readBeacon a beacon's global state. */
function fakeBeacon(last: number, first: number, values: Map<number, Uint8Array>) {
  const u64 = (n: number) => algosdk.encodeUint64(n)
  const slots = new Map<number, Uint8Array>()
  for (const [round, value] of values) {
    const index = (round / 8) % 189, key = Math.floor(index / 3)
    const slot = slots.get(key) ?? new Uint8Array(96)
    slot.set(value, (index % 3) * 32); slots.set(key, slot)
  }
  const globalState = [
    { key: new Uint8Array(), value: { type: 1, bytes: new Uint8Array([...u64(last), ...u64(first), ...new Uint8Array(64)]), uint: 0n } },
    ...[...slots].map(([k, bytes]) => ({ key: u64(k), value: { type: 1, bytes, uint: 0n } })),
  ]
  return { getApplicationByID: () => ({ do: async () => ({ params: { globalState } }) }) } as unknown as algosdk.Algodv2
}

test('a result worked out here is the beacon’s own sum: sha3-256(value | round | bet key)', async () => {
  const value = new Uint8Array(32).map((_, i) => (i * 37 + 11) & 255), nonce = 99n
  const beacon = await readBeacon(fakeBeacon(4_000, 2_496, new Map([[3_208, value]])), 1)
  for (const round of [3_208, 3_201, 3_207]) {          // any round rounds up to the beacon's round, but hashes as itself
    const bet = { player, nonce, round, multiplier: 10, rtpBps: 9_700, stake: 2_500n * WHOLE }
    const v = verdict(beacon, bet)!
    const expected = createHash('sha3-256').update(randomnessInput(value, round, betKey(player, nonce))).digest()
    assert.equal(v.randomness, expected.toString('hex'))
    assert.equal(v.roll, rollOf(new Uint8Array(expected)))
    assert.equal(v.won, wins(v.roll, 10, 9_700))
    assert.equal(v.payout, v.won ? 25_000n * WHOLE : 0n)
    assert.equal(v.pull, pullOf(v.roll, 9_700))
  }
  assert.notEqual(verdict(beacon, { player, nonce, round: 3_208, multiplier: 10, rtpBps: 9_700, stake: WHOLE })!.roll,
    verdict(beacon, { player, nonce: 100n, round: 3_208, multiplier: 10, rtpBps: 9_700, stake: WHOLE })!.roll, 'another nonce, another roll')
})

test('no result before the beacon posts a round, or after it lets it go', async () => {
  const beacon = await readBeacon(fakeBeacon(4_000, 2_496, new Map([[4_000, new Uint8Array(32).fill(7)], [2_496, new Uint8Array(32).fill(9)]])), 1)
  const bet = (round: number) => ({ player, nonce: 1n, round, multiplier: 2, rtpBps: 9_700, stake: WHOLE })
  assert.deepEqual([beacon.last, beacon.first], [4_000, 2_496])
  assert.ok(verdict(beacon, bet(4_000)))
  assert.ok(verdict(beacon, bet(3_993)))                // rounds up to 4,000
  assert.equal(verdict(beacon, bet(4_001)), null)        // rounds up to 4,008: not posted yet
  assert.ok(verdict(beacon, bet(2_496)))
  assert.equal(verdict(beacon, bet(2_488)), null)        // older than the beacon keeps
})
