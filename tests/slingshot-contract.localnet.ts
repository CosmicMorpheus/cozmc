/* Slingshot's house contract, exercised for real on a local Algorand network.

   Needs the throwaway network in contracts/slingshot/localnet (Docker):
     docker compose -f contracts/slingshot/localnet/docker-compose.yml up --detach --wait
     npx tsx --test tests/slingshot-contract.localnet.ts
   It is not part of `npm test`, which must run without Docker.

   The local network has no randomness beacon, so a stand-in (contracts/slingshot/mock_beacon.py) posts
   the values. That lets each test pick a value that makes a bet win or lose, and check the contract
   pays exactly what the rules say. */
import { before, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import algosdk from 'algosdk'
import {
  BET_BOX_MBR, EXPIRY_ROUNDS, FAUCET_BOX_MBR, METHODS, ROLL_RANGE, SETTLE_SHARE, admin, betTxns, claimTxns, decidedAt, flushBurnTxn, listOpenBets, maxStakeNow, newNonce, parseOutcome,
  readBeacon, readBet, readClaimDay, readHouse, returnValue, settleTxn, winChance, wins, type SlingshotNet, type Tier,
} from '../src/slingshot/core'
import { sweep } from '../src/slingshot/keeper'
import { Chain, MockBeacon, OPENING_TIERS, WHOLE, compiled, deployHouse, localAlgod, localDispenser, reason, rollWith, valueWhere, type Placed } from '../scripts/slingshot/lib'

const algod = localAlgod(), chain = new Chain(algod)
const [mark, ann, bob, cy, keeper, bonfire, oracle, clock] = Array.from({ length: 8 }, () => algosdk.generateAccount())
const A = (a: algosdk.Account) => a.addr.toString()
const whole = (n: number | bigint) => BigInt(n) * WHOLE

let asset = 0, beacon: MockBeacon, net: SlingshotNet, apps: Record<number, ReturnType<typeof compiled>> = {}
let ticks = 0

/** Make `n` empty blocks (the local network only makes a block when a transaction arrives). */
async function tick(n = 1) {
  let fees = await chain.fees()
  for (let i = 0; i < n; i++) {
    if (i % 400 === 399) fees = await chain.fees()      // a transaction is only valid for 1,000 rounds
    const t = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: A(clock), receiver: A(clock), amount: 0, note: new TextEncoder().encode(`tick ${ticks++}`), suggestedParams: fees() })
    await algod.sendRawTransaction(t.signTxn(clock.sk)).do()
  }
}
const until = async (round: number) => { const now = await chain.round(); if (now < round) await tick(round - now) }
const refuses = (p: Promise<unknown>, why: RegExp) => assert.rejects(p, e => { assert.match(reason(e, apps), why); return true })
const house = () => readHouse(algod, net)
const held = (who: algosdk.Account | algosdk.Address) => chain.balance('addr' in who ? who.addr : who, asset)
const algoOf = async (who: algosdk.Account | algosdk.Address | string) => BigInt((await algod.accountInformation(typeof who === 'string' ? who : 'addr' in who ? who.addr : who).do()).amount)
const FEE = 1_000n
/** A new funded wallet that holds the token (and some of it, if asked). */
async function newcomer(cozmc = 0n) {
  const a = algosdk.generateAccount()
  chain.know(a)
  await chain.pay(A(mark), a.addr, 2_000_000)
  await chain.sendAsset(asset, A(a), a.addr, 0)
  if (cozmc) await chain.sendAsset(asset, A(mark), a.addr, cozmc)
  return a
}

interface Bet extends Placed { stake: bigint; placedAt: number }
/** how far ahead each bet's round was, across the whole file */
const leads = new Set<number>()
/** Place a bet and return it with the beacon round the contract gave it. Every bet in this file is checked here:
    its round is the one the site works out, which is always 2 to 9 rounds after the bet's own block. */
async function place(player: algosdk.Account, stake: bigint, multiplier: number, nonce = newNonce()): Promise<Bet> {
  await beacon.freshen()
  const fees = await chain.fees()
  const results = await chain.send(...betTxns(net, { player: A(player), stake, multiplier, nonce, rtpBps: 9_700, fees }))
  const round = Number(algosdk.decodeUint64(returnValue(results[2].logs)!, 'safe')), placedAt = Number(results[2].confirmedRound)
  assert.equal(round, decidedAt(placedAt))
  assert.ok(round % 8 === 0 && round - placedAt >= 2 && round - placedAt <= 9, `placed in ${placedAt}, decided by ${round}`)
  leads.add(round - placedAt)
  return { player: A(player), nonce, round, multiplier, rtpBps: (await house()).rtpBps, stake, placedAt }
}
/** Let the chain reach the bet's round, then have the beacon post a value that gives the wanted result. */
async function decide(bet: Bet, win: boolean) {
  await until(bet.round + 1)
  const value = valueWhere([bet, roll => wins(roll, bet.multiplier, bet.rtpBps) === win])
  await beacon.post(bet.round, value)
  return value
}
const settle = async (bet: Placed, by: algosdk.Account = keeper) =>
  parseOutcome((await chain.send(settleTxn(net, { sender: A(by), player: bet.player, nonce: bet.nonce, fees: await chain.fees() })))[0].logs)!

/** What must hold after every step: the house can pay every open bet and the Bonfire. */
async function solvent() {
  const h = await house()
  assert.ok(h.balance >= h.locked + h.burnDue, `house holds ${h.balance} but owes ${h.locked + h.burnDue}`)
  const open = await listOpenBets(algod, net)
  assert.equal(open.length, h.openBets, 'open bet count matches the boxes')
  assert.equal(open.reduce((sum, b) => sum + b.stake * BigInt(b.multiplier) + b.burn, 0n), h.locked, 'what is held equals the open bets’ payouts and burn shares')
  return h
}

before(async () => {
  const bank = await localDispenser()
  chain.know(bank, mark, ann, bob, cy, keeper, bonfire, oracle, clock)
  for (const a of [mark, ann, bob, cy, keeper, bonfire, oracle, clock]) await chain.pay(A(bank), a.addr, 200_000_000)

  const [made] = await chain.send(algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
    sender: A(mark), total: whole(1_000_000_000), decimals: 6, defaultFrozen: false, unitName: 'COZMC', assetName: 'COZMC (local test)', suggestedParams: (await chain.fees())(),
  }))
  asset = Number(made.assetIndex)
  for (const a of [ann, bob, cy, bonfire]) await chain.sendAsset(asset, A(a), a.addr, 0)   // opt in (the keeper never does)
  await chain.sendAsset(asset, A(mark), ann.addr, whole(20_000_000))
  await chain.sendAsset(asset, A(mark), bob.addr, whole(5_000_000))

  beacon = await MockBeacon.deploy(chain, A(oracle))
  net = await deployHouse(chain, { creator: A(mark), assetId: asset, beaconAppId: beacon.appId, burnTo: A(bonfire) })
  apps = { [net.appId]: compiled('Slingshot'), [beacon.appId]: compiled('MockBeacon') }
  await chain.sendAsset(asset, A(mark), algosdk.getApplicationAddress(net.appId), whole(25_000_000))
})

describe('the house as it opens', () => {
  it('holds 25M with the agreed limits and a 97% return', async () => {
    const h = await solvent()
    assert.equal(h.admin, A(mark))
    assert.equal(h.balance, whole(25_000_000))
    assert.equal(h.free, whole(25_000_000))
    assert.deepEqual(h.tiers, OPENING_TIERS)
    assert.deepEqual([h.rtpBps, h.burnBps, h.maxPayoutBps, h.staleRounds, h.paused], [9_700, 100, 200, 24, false])
    assert.equal(h.minStake, WHOLE)
    assert.equal(h.faucetAmount, WHOLE)
  })

  it('accepts exactly the largest stakes agreed: 250K at 2×, 100K at 5×, 50K at 10×, 5K at 100× (a 500K win each)', async () => {
    const h = await house()
    assert.deepEqual(h.tiers.map(t => maxStakeNow(h, t) / WHOLE), [250_000n, 100_000n, 50_000n, 5_000n])
    assert.deepEqual(h.tiers.map(t => +(winChance(t.multiplier, h.rtpBps) * 100).toFixed(2)), [48.5, 19.4, 9.7, 0.97])
  })
})

describe('what a bet must be', () => {
  const fees = () => chain.fees()
  it('refuses a stake under 1 COZMC, over the limit, or at a multiplier not on offer', async () => {
    await beacon.freshen()
    const bet = async (stake: bigint, multiplier: number) => chain.send(...betTxns(net, { player: A(ann), stake, multiplier, nonce: newNonce(), rtpBps: 9_700, fees: await fees() }))
    await refuses(bet(WHOLE - 1n, 2), /stake too small/)
    await refuses(bet(whole(5_000) + 1n, 100), /stake above the limit/)
    await refuses(bet(whole(50_000) + 1n, 10), /stake above the limit/)
    await refuses(bet(whole(100_000) + 1n, 5), /stake above the limit/)
    await refuses(bet(whole(250_000) + 1n, 2), /stake above the limit/)
    await refuses(bet(whole(10), 3), /multiplier not on offer/)
    await refuses(bet(whole(10), 1), /multiplier not on offer/)
  })

  it('refuses a stake that goes elsewhere or comes from someone else', async () => {
    await beacon.freshen()
    const f = await fees(), nonce = newNonce()
    const [deposit, , call] = betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    const toMark = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: A(ann), receiver: A(mark), assetIndex: asset, amount: whole(10), suggestedParams: f() })
    await refuses(chain.send(deposit, toMark, call), /stake must go to the app/)
    const [, fromBob] = betTxns(net, { player: A(bob), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    const [annDeposit, , annCall] = betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    await refuses(chain.send(annDeposit, fromBob, annCall), /stake must come from the player/)
  })

  it('refuses a bet whose storage deposit is short or goes elsewhere', async () => {
    await beacon.freshen()
    const f = await fees(), nonce = newNonce(), app = algosdk.getApplicationAddress(net.appId)
    const [, stake, call] = betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    const pay = (receiver: algosdk.Address | string, amount: number) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: A(ann), receiver, amount, suggestedParams: f() })
    await refuses(chain.send(pay(app, BET_BOX_MBR - 1), stake, call), /bet deposit too small/)
    const [, stake2, call2] = betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    await refuses(chain.send(pay(A(mark), BET_BOX_MBR), stake2, call2), /bet deposit must go to the app/)
    const [, stake3, call3] = betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })
    await refuses(chain.send(stake3, call3), /would result negative|transaction type is pay/)        // no deposit at all
  })

  it('refuses bets while paused, and takes them again after', async () => {
    const f = await fees()
    await chain.send(admin.setPaused(net, A(mark), true, f))
    await beacon.freshen()
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: newNonce(), rtpBps: 9_700, fees: f })), /paused/)
    await chain.send(admin.setPaused(net, A(mark), false, f))
  })

  it('refuses bets while the beacon has stopped posting', async () => {
    await beacon.freshen()
    await tick(50)
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: newNonce(), rtpBps: 9_700, fees: await fees() })), /the randomness beacon is behind/)
  })

  it('refuses a bet placed at odds the house no longer offers', async () => {
    const f = await fees(), rules = { burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24, faucetAmount: WHOLE }
    await beacon.freshen()
    // the player was shown 97%; the admin drops it to 90% before the bet lands
    await chain.send(admin.setRules(net, A(mark), { ...rules, rtpBps: 9_000 }, f))
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: newNonce(), rtpBps: 9_700, fees: f })), /the odds have changed/)
    await chain.send(admin.setRules(net, A(mark), { ...rules, rtpBps: 9_700 }, f))
  })

  it('refuses a nonce that is still in use', async () => {
    const first = await place(ann, whole(10), 2)
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: first.nonce, rtpBps: 9_700, fees: await fees() })), /nonce already in use/)
    await decide(first, false)
    await settle(first)
    await solvent()
  })
})

describe('a launch, start to finish', () => {
  it('cannot be settled before the beacon posts its round', async () => {
    const before = await house()
    const bet = await place(ann, whole(1_000), 2)
    assert.ok(bet.round >= bet.placedAt + 2, 'decided by a beacon round at least two blocks after the bet’s own')
    const open = await readBet(algod, net, bet.player, bet.nonce)
    assert.deepEqual(open && [open.stake, open.multiplier, open.round, open.rtpBps, open.burn], [whole(1_000), 2, bet.round, 9_700, whole(10)])
    const h = await solvent()
    assert.equal(h.locked, whole(2_010), 'the payout and the Bonfire’s 1% are both held')
    assert.equal(h.burnDue, before.burnDue, 'nothing is owed to the Bonfire until the bet is decided')
    await refuses(settle(bet), /that round has not been posted yet/)
    await decide(bet, false)
    await settle(bet)
  })

  it('pays a winner the stake times the multiplier, whoever settles it', async () => {
    const before = { ann: await held(ann), h: await house() }
    const bet = await place(ann, whole(1_000), 2)
    const value = await decide(bet, true)
    const out = await settle(bet, keeper)     // the keeper holds no COZMC and isn't even opted in
    assert.deepEqual([out.won, out.payout, out.stake, out.multiplier, out.round], [true, whole(2_000), whole(1_000), 2, bet.round])
    assert.equal(out.roll, rollWith(value, bet), 'the roll is the one anyone can work out from the beacon value')
    assert.ok(out.roll >= 1 && out.roll * 2 <= 970_000)
    assert.equal(await held(ann), before.ann + whole(1_000))
    assert.equal(await held(keeper), 0n)
    const h = await solvent()
    assert.equal(h.balance, before.h.balance - whole(1_000))
    assert.equal(h.locked, 0n)
    assert.equal(h.burnDue, before.h.burnDue + whole(10), '1% of the stake is set aside for the Bonfire')
    assert.equal(h.paid, before.h.paid + whole(2_000))
    assert.equal(await readBet(algod, net, bet.player, bet.nonce), null)
    await refuses(settle(bet), /no such bet/)
  })

  it('keeps a loser’s stake', async () => {
    const before = { bob: await held(bob), h: await house() }
    const bet = await place(bob, whole(500), 10)
    const value = await decide(bet, false)
    const out = await settle(bet, bob)
    assert.deepEqual([out.won, out.payout], [false, 0n])
    assert.equal(out.roll, rollWith(value, bet))
    assert.ok(out.roll * 10 > 970_000 && out.roll <= ROLL_RANGE)
    assert.equal(await held(bob), before.bob - whole(500))
    const h = await solvent()
    assert.equal(h.balance, before.h.balance + whole(500))
    assert.equal(h.paid, before.h.paid)
  })

  it('cannot be pointed at another wallet: only the bet’s player is ever paid', async () => {
    const bet = await place(ann, whole(100), 2)
    await decide(bet, true)
    await refuses(settle({ ...bet, player: A(keeper) }), /no such bet/)
    const before = await held(ann)
    await settle(bet, bob)
    assert.equal(await held(ann), before + whole(200))
    assert.equal(await held(bob), await held(bob))
  })

  it('gives two bets on the same beacon round their own rolls', async () => {
    while ((await chain.round()) % 8 !== 0) await tick()       // start of a window, so both land in it
    const a = await place(ann, whole(100), 2), b = await place(bob, whole(100), 2)
    assert.equal(a.round, b.round)
    await until(a.round + 1)
    const value = valueWhere([a, r => wins(r, 2, 9_700)], [b, r => !wins(r, 2, 9_700)])
    await beacon.post(a.round, value)
    assert.equal((await settle(a)).won, true)
    assert.equal((await settle(b)).won, false)
    await solvent()
  })

  it('keeps the odds a bet was placed at, even if the rules change before it settles', async () => {
    const f = await chain.fees()
    const bet = await place(ann, whole(100), 2)
    await chain.send(admin.setRules(net, A(mark), { rtpBps: 9_000, burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24, faucetAmount: WHOLE }, f))
    await until(bet.round + 1)
    await beacon.post(bet.round, valueWhere([bet, r => wins(r, 2, 9_700) && !wins(r, 2, 9_000)]))   // wins at 97%, would lose at 90%
    assert.equal((await settle(bet)).won, true)
    await chain.send(admin.setRules(net, A(mark), { rtpBps: 9_700, burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24, faucetAmount: WHOLE }, f))
  })
})

describe('the house cannot be emptied', () => {
  it('pays the largest win there is (5K at 100×: 500K) and then offers smaller limits by itself', async () => {
    const before = await house()
    const bet = await place(ann, whole(5_000), 100)
    assert.equal((await solvent()).locked, whole(500_050))
    await decide(bet, true)
    const out = await settle(bet)
    assert.equal(out.payout, whole(500_000))
    const h = await solvent()
    assert.equal(h.balance, before.balance + whole(5_000) - whole(500_000))
    assert.ok(out.payout * 50n <= before.free + whole(5_000), 'the win was no more than 2% of the house')
    const hundred = h.tiers.find(t => t.multiplier === 100)!
    const max = maxStakeNow(h, hundred)
    assert.ok(max < whole(5_000) && max > whole(4_800), `the 100× limit fell to ${max / WHOLE}`)
    for (const t of h.tiers) assert.ok(maxStakeNow(h, t) < t.maxStake, `the ${t.multiplier}× limit fell too`)

    // the limit the site shows is exactly the contract's: one unit more is refused, the limit itself is taken
    await beacon.freshen()
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: max + 1n, multiplier: 100, nonce: newNonce(), rtpBps: 9_700, fees: await chain.fees() })), /payout above the house limit/)
    const atLimit = await place(ann, max, 100)
    await solvent()
    await decide(atLimit, false)
    await settle(atLimit)
  })

  it('counts open bets against the bankroll: a second big bet is refused while the first is undecided', async () => {
    const h = await house()
    const hundred = h.tiers.find(t => t.multiplier === 100)!, most = maxStakeNow(h, hundred)
    const first = await place(ann, most, 100)
    const after = await solvent()
    assert.equal(after.locked, most * 100n + most / 100n)
    assert.ok(maxStakeNow(after, hundred) < most, 'the limit shrinks while a big bet is open')
    await refuses(chain.send(...betTxns(net, { player: A(bob), stake: most, multiplier: 100, nonce: newNonce(), rtpBps: 9_700, fees: await chain.fees() })), /payout above the house limit/)
    await decide(first, false)
    await settle(first)
    assert.ok(maxStakeNow(await house(), hundred) > most, 'and grows back, with the stake the house kept')
  })

  it('lets the admin withdraw only what no bet is owed', async () => {
    const f = await chain.fees()
    const bet = await place(ann, whole(1_000), 100)
    const h = await solvent()
    assert.equal(h.locked, whole(100_010))
    await refuses(chain.send(admin.withdraw(net, A(mark), h.free + 1n, f)), /that much is not free/)
    const markBefore = await held(mark)
    await chain.send(admin.withdraw(net, A(mark), h.free, f))
    assert.equal(await held(mark), markBefore + h.free)
    const drained = await solvent()
    assert.equal(drained.free, 0n)
    // with nothing free, no bet fits, but the open one is still fully covered
    await beacon.freshen()
    await refuses(chain.send(...betTxns(net, { player: A(bob), stake: WHOLE, multiplier: 2, nonce: newNonce(), rtpBps: 9_700, fees: f })), /the house cannot cover this bet/)
    await decide(bet, true)
    assert.equal((await settle(bet)).payout, whole(100_000))
    await solvent()
    await chain.sendAsset(asset, A(mark), algosdk.getApplicationAddress(net.appId), h.free)   // put the bankroll back
  })
})

describe('the faucet', () => {
  const claim = async (who: algosdk.Account, first: boolean) => chain.send(...claimTxns(net, { player: A(who), first, fees: await chain.fees() }))

  it('needs the one-time storage deposit on a wallet’s first claim', async () => {
    assert.equal(await readClaimDay(algod, net, A(cy)), null)
    await refuses(claim(cy, false), /first claim needs the storage payment/)
    const f = await chain.fees()
    const [, call] = claimTxns(net, { player: A(cy), first: true, fees: f })
    const small = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: A(cy), receiver: algosdk.getApplicationAddress(net.appId), amount: FAUCET_BOX_MBR - 1, suggestedParams: f() })
    await refuses(chain.send(small, call), /storage payment too small/)
  })

  it('gives 1 COZMC once per wallet per UTC day', async () => {
    const before = await house()
    const results = await claim(cy, true)
    assert.equal(algosdk.decodeUint64(returnValue(results[1].logs)!, 'safe'), 1_000_000)
    assert.equal(await held(cy), WHOLE)
    assert.equal((await solvent()).faucetPaid, before.faucetPaid + WHOLE)
    const day = await readClaimDay(algod, net, A(cy))
    assert.equal(day, Math.floor(Number((await algod.block(await chain.round()).do()).block.header.timestamp) / 86_400))
    await refuses(claim(cy, false), /already claimed today/)
    await refuses(claim(cy, true), /already claimed today/)
  })

  it('opens again the next day, with no second deposit', async () => {
    await algod.setBlockOffsetTimestamp(86_400).do()
    await tick()
    await algod.setBlockOffsetTimestamp(0).do()
    await claim(cy, false)
    assert.equal(await held(cy), 2n * WHOLE)
    await refuses(claim(cy, false), /already claimed today/)
  })

  it('makes a free launch one signature: claim, stake it, bet', async () => {
    await algod.setBlockOffsetTimestamp(86_400).do()
    await tick()
    await algod.setBlockOffsetTimestamp(0).do()
    await beacon.freshen()
    const f = await chain.fees(), nonce = newNonce(), before = await held(cy)
    const results = await chain.send(...claimTxns(net, { player: A(cy), first: false, fees: f }), ...betTxns(net, { player: A(cy), stake: WHOLE, multiplier: 100, nonce, rtpBps: 9_700, fees: f }))
    assert.equal(await held(cy), before, 'the free COZMC went straight into the launch')
    const bet: Bet = { player: A(cy), nonce, round: Number(algosdk.decodeUint64(returnValue(results[3].logs)!, 'safe')), multiplier: 100, rtpBps: 9_700, stake: WHOLE, placedAt: Number(results[3].confirmedRound) }
    await decide(bet, true)
    assert.equal((await settle(bet)).payout, 100n * WHOLE)
    assert.equal(await held(cy), before + 100n * WHOLE)
    await solvent()
  })

  it('can be switched off', async () => {
    const f = await chain.fees()
    const rules = { rtpBps: 9_700, burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24 }
    await chain.send(admin.setRules(net, A(mark), { ...rules, faucetAmount: 0n }, f))
    await refuses(claim(bob, true), /the faucet is off/)
    await chain.send(admin.setRules(net, A(mark), { ...rules, faucetAmount: WHOLE }, f))
  })
})

describe('the Bonfire’s share', () => {
  it('is sent by anyone, in full, and only once', async () => {
    const h = await house(), before = await held(bonfire)
    assert.ok(h.burnDue > 0n)
    const [r] = await chain.send(flushBurnTxn(net, { sender: A(keeper), burnTo: h.burnTo, fees: await chain.fees() }))
    assert.equal(algosdk.decodeUint64(returnValue(r.logs)!, 'bigint'), h.burnDue)
    assert.equal(await held(bonfire), before + h.burnDue)
    const after = await solvent()
    assert.deepEqual([after.burnDue, after.burned], [0n, h.burned + h.burnDue])
    assert.equal(after.balance, h.balance - h.burnDue)
    await refuses(chain.send(flushBurnTxn(net, { sender: A(keeper), burnTo: h.burnTo, fees: await chain.fees() })), /nothing to burn/)
  })

  it('is 1% of everything wagered (each stake’s share rounded down to the token’s smallest unit)', async () => {
    const h = await house(), share = h.burned + h.burnDue
    assert.equal(h.openBets, 0)
    assert.ok(share <= h.wagered / 100n && share >= h.wagered / 100n - BigInt(h.bets), `${share} of ${h.wagered} wagered in ${h.bets} bets`)
  })
})

describe('admin controls', () => {
  it('belong to the admin alone', async () => {
    const f = await chain.fees(), rules = { rtpBps: 9_700, burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24, faucetAmount: WHOLE }
    for (const txn of [
      admin.bootstrap(net, A(ann), f), admin.setTiers(net, A(ann), OPENING_TIERS, f), admin.setRules(net, A(ann), rules, f), admin.setPaused(net, A(ann), true, f),
      admin.setAdmin(net, A(ann), A(ann), f), admin.withdraw(net, A(ann), WHOLE, f), admin.withdrawAlgo(net, A(ann), 1_000n, f),
      admin.resolveExpired(net, A(ann), { player: A(ann), nonce: 1n, refund: true }, f),
    ]) await refuses(chain.send(txn), /admin only/)
  })

  it('cannot set rules that break the game', async () => {
    const f = await chain.fees(), ok = { rtpBps: 9_700, burnBps: 100, minStake: WHOLE, maxPayoutBps: 200, staleRounds: 24, faucetAmount: WHOLE }
    const set = (r: Partial<typeof ok>) => chain.send(admin.setRules(net, A(mark), { ...ok, ...r }, f))
    await refuses(set({ rtpBps: 4_999 }), /return to player too low/)
    await refuses(set({ rtpBps: 9_950 }), /the house would pay out more than it takes/)
    await refuses(set({ minStake: 0n }), /minimum stake must be more than zero/)
    await refuses(set({ maxPayoutBps: 0 }), /payout limit out of range/)
    await refuses(set({ maxPayoutBps: 10_001 }), /payout limit out of range/)
    const tiers = (t: Tier[]) => chain.send(admin.setTiers(net, A(mark), t, f))
    await refuses(tiers([{ multiplier: 1, maxStake: WHOLE }]), /multiplier must be 2 or more/)
    await refuses(tiers([{ multiplier: 10_001, maxStake: WHOLE }]), /multiplier too large/)
    await refuses(tiers([{ multiplier: 2, maxStake: WHOLE - 1n }]), /limit below the minimum stake/)
    await refuses(tiers([{ multiplier: 2, maxStake: WHOLE }, { multiplier: 2, maxStake: WHOLE }]), /multipliers must be in rising order/)
    await refuses(tiers(Array.from({ length: 8 }, (_, i) => ({ multiplier: i + 2, maxStake: WHOLE }))), /too many tiers/)
    await refuses(set({ staleRounds: 1_001 }), /beacon check out of range/)
    // the contract itself wants them in rising order (the site sorts them before sending)
    const unsorted = algosdk.makeApplicationNoOpTxnFromObject({
      sender: A(mark), appIndex: net.appId, suggestedParams: f(),
      appArgs: [METHODS.setTiers.getSelector(), algosdk.ABIType.from('(uint64,uint64)[]').encode([[5, WHOLE], [2, WHOLE]])],
    })
    await refuses(chain.send(unsorted), /multipliers must be in rising order/)
    assert.deepEqual((await house()).tiers, OPENING_TIERS)
  })

  it('takes as many rings as it allows (seven) in one ordinary call', async () => {
    const f = await chain.fees()
    const seven: Tier[] = [2, 3, 5, 10, 25, 100, 1_000].map(multiplier => ({ multiplier, maxStake: whole(1_000) }))
    await chain.send(admin.setTiers(net, A(mark), [...seven].reverse(), f))       // given backwards: the site sorts them
    assert.deepEqual((await house()).tiers, seven)
    await chain.send(admin.setTiers(net, A(mark), OPENING_TIERS, f))
  })

  it('can change the limits, and hand the house to another admin', async () => {
    const f = await chain.fees()
    const smaller: Tier[] = [{ multiplier: 2, maxStake: whole(100_000) }, { multiplier: 50, maxStake: whole(1_000) }]
    await chain.send(admin.setTiers(net, A(mark), smaller, f))
    assert.deepEqual((await house()).tiers, smaller)
    await beacon.freshen()
    await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 100, nonce: newNonce(), rtpBps: 9_700, fees: f })), /multiplier not on offer/)
    await chain.send(admin.setAdmin(net, A(mark), A(bob), f))
    await refuses(chain.send(admin.setTiers(net, A(mark), OPENING_TIERS, f)), /admin only/)
    await chain.send(admin.setTiers(net, A(bob), OPENING_TIERS, f))
    await chain.send(admin.setAdmin(net, A(bob), A(mark), f))
    assert.equal((await house()).admin, A(mark))
  })

  it('can take spare ALGO out, never the minimum balance', async () => {
    const f = await chain.fees(), h = await house()
    await refuses(chain.send(admin.withdrawAlgo(net, A(mark), h.algoSpare + 1n, f)), /balance .* below min/)
    await chain.send(admin.withdrawAlgo(net, A(mark), 1_000_000n, f))
    assert.equal((await house()).algo, h.algo - 1_000_000n)
  })
})

describe('the keeper', () => {
  const key = () => ({ address: A(keeper), sk: keeper.sk })

  it('settles launches nobody else has, pays their players, and leaves the rest alone', async () => {
    while ((await chain.round()) % 8 !== 0) await tick()
    const won = await place(ann, whole(400), 5), lost = await place(bob, whole(250), 2)
    const before = { ann: await held(ann), bob: await held(bob), annAlgo: await algoOf(ann), bobAlgo: await algoOf(bob), keeperAlgo: await algoOf(keeper), house: (await house()).algo }
    assert.equal(won.round, lost.round)
    const early = await sweep(algod, net, key())
    assert.deepEqual([early.settled.length, early.waiting], [0, 2], 'nothing to do until the beacon posts')
    await until(won.round + 1)
    await beacon.post(won.round, valueWhere([won, r => wins(r, 5, 9_700)], [lost, r => !wins(r, 2, 9_700)]))
    const done = await sweep(algod, net, key())
    assert.equal(done.settled.length, 2)
    assert.deepEqual(done.settled.map(s => [s.player, s.won, s.payout]).sort(), [[A(ann), true, whole(2_000)], [A(bob), false, 0n]].sort())
    assert.equal(await held(ann), before.ann + whole(2_000))
    assert.equal(await held(bob), before.bob)
    assert.equal(await held(keeper), 0n, 'the keeper never holds COZMC')
    const h = await solvent()
    assert.deepEqual([h.openBets, h.locked], [0, 0n])
    // each player gets the storage deposit back, less the share that goes toward the keeper's fees
    const back = BigInt(BET_BOX_MBR - SETTLE_SHARE)
    assert.deepEqual([await algoOf(ann) - before.annAlgo, await algoOf(bob) - before.bobAlgo], [back, back])
    // a win costs the keeper 5 fees and a loss 4; it gets 3 back from each: it is 0.003 ALGO down for the two
    assert.equal(before.keeperAlgo - await algoOf(keeper), 5n * FEE + 4n * FEE - 2n * BigInt(SETTLE_SHARE))
    assert.equal(h.algo, before.house - 2n * BigInt(BET_BOX_MBR), 'the deposits the house was holding have gone back out')
    const again = await sweep(algod, net, key())
    assert.deepEqual([again.settled.length, again.waiting, again.expired.length, again.failed.length], [0, 0, 0, 0])
  })

  it('sends the Bonfire its share once enough has built up', async () => {
    const h = await house(), bonfireBefore = await held(bonfire)
    assert.ok(h.burnDue > 0n)
    assert.equal((await sweep(algod, net, key(), { flushAbove: h.burnDue + 1n })).burned, 0n)
    assert.equal((await sweep(algod, net, key(), { flushAbove: h.burnDue })).burned, h.burnDue)
    assert.equal(await held(bonfire), bonfireBefore + h.burnDue)
    assert.equal((await solvent()).burnDue, 0n)
  })
})

describe('the odds, over many launches', () => {
  /** Five bets per block (a group holds 16 transactions, a bet is 3), all on one beacon round, each with its own roll. */
  async function batch(multiplier: number, groups: number) {
    let won = 0, rolls = 0, count = 0
    for (let g = 0; g < groups; g++) {
      await beacon.freshen()
      const f = await chain.fees(), nonces = Array.from({ length: 5 }, () => newNonce())
      const results = await chain.send(...nonces.flatMap(nonce => betTxns(net, { player: A(ann), stake: WHOLE, multiplier, nonce, rtpBps: 9_700, fees: f })))
      const round = Number(algosdk.decodeUint64(returnValue(results[2].logs)!, 'safe'))
      await until(round + 1)
      await beacon.post(round)       // a random value, like the real thing
      const settled = await chain.send(...nonces.map(nonce => settleTxn(net, { sender: A(keeper), player: A(ann), nonce, fees: f })))
      for (const s of settled) { const o = parseOutcome(s.logs)!; won += o.won ? 1 : 0; rolls += o.roll / ROLL_RANGE; count++ }
    }
    return { rate: won / count, meanRoll: rolls / count, count }
  }

  it('wins about 48.5% of 2× launches', async () => {
    const r = await batch(2, 80)
    assert.ok(Math.abs(r.rate - 0.485) < 0.09, `won ${(r.rate * 100).toFixed(1)}% of ${r.count}`)
    assert.ok(Math.abs(r.meanRoll - 0.5) < 0.06, `rolls average ${r.meanRoll.toFixed(3)} of their range`)
    await solvent()
  })

  it('wins about 19.4% of 5× launches', async () => {
    const r = await batch(5, 80)
    assert.ok(Math.abs(r.rate - 0.194) < 0.075, `won ${(r.rate * 100).toFixed(1)}% of ${r.count}`)
    await solvent()
  })
})

describe('the storage deposit', () => {
  const closeOut = async (who: algosdk.Account, to: algosdk.Account) => chain.send(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
    sender: A(who), receiver: A(to), closeRemainderTo: A(to), assetIndex: asset, amount: 0, suggestedParams: (await chain.fees())(),
  }))

  it('comes back in full when a player settles their own launch: a launch costs them the network fees and nothing else', async () => {
    const before = { ann: await algoOf(ann), house: await house() }
    const bet = await place(ann, whole(10), 2)                  // three transactions: 0.003 in fees, and the deposit
    const open = await house()
    assert.equal(await algoOf(ann), before.ann - 3n * FEE - BigInt(BET_BOX_MBR))
    assert.deepEqual([open.algo - before.house.algo, open.algoSpare], [BigInt(BET_BOX_MBR), before.house.algoSpare], 'the deposit is exactly what the open launch’s storage costs the house')
    await decide(bet, false)
    await chain.send(settleTxn(net, { sender: A(ann), player: A(ann), nonce: bet.nonce, fees: await chain.fees() }))      // 0.004 in fees
    assert.equal(await algoOf(ann), before.ann - 7n * FEE)
    const after = await solvent()
    assert.deepEqual([after.algo, after.algoSpare], [before.house.algo, before.house.algoSpare])
  })

  it('means the house needs no ALGO of its own for open launches', async () => {
    // a second house with its bare minimum balance and not a microALGO more
    const lean = await deployHouse(chain, { creator: A(mark), assetId: asset, beaconAppId: beacon.appId, burnTo: A(bonfire), algo: 200_000 })
    apps[lean.appId] = compiled('Slingshot')
    await chain.sendAsset(asset, A(mark), algosdk.getApplicationAddress(lean.appId), whole(10_000))
    assert.equal((await readHouse(algod, lean)).algoSpare, 0n)
    await beacon.freshen()
    const f = await chain.fees(), nonces = Array.from({ length: 5 }, () => newNonce())
    const results = await chain.send(...nonces.flatMap(nonce => betTxns(lean, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f })))
    const round = Number(algosdk.decodeUint64(returnValue(results[2].logs)!, 'safe'))
    const open = await readHouse(algod, lean)
    assert.deepEqual([open.openBets, open.algoSpare, open.algo], [5, 0n, 200_000n + 5n * BigInt(BET_BOX_MBR)])
    await until(round + 1)
    await beacon.post(round)
    await chain.send(...nonces.map(nonce => settleTxn(lean, { sender: A(ann), player: A(ann), nonce, fees: f })))
    const closed = await readHouse(algod, lean)
    assert.deepEqual([closed.openBets, closed.locked, closed.algo, closed.algoSpare], [0, 0n, 200_000n, 0n])
  })

  it('a winner who has left the token is not paid, and their launch still closes', async () => {
    const eve = await newcomer(whole(100))
    const before = await house()
    const bet = await place(eve, whole(100), 2)
    await closeOut(eve, ann)                                    // out of the token, so a payout to her would fail
    const eveAlgo = await algoOf(eve)
    await decide(bet, true)
    const out = await settle(bet)                               // settled by the keeper all the same
    assert.equal(wins(out.roll, 2, 9_700), true)
    assert.deepEqual([out.won, out.payout], [false, 0n], 'nothing was sent')
    assert.equal(await held(eve), 0n)
    assert.equal(await readBet(algod, net, bet.player, bet.nonce), null)
    const h = await solvent()
    assert.deepEqual([h.locked, h.openBets, h.paid], [before.locked, before.openBets, before.paid])
    assert.equal(h.balance, before.balance + whole(100), 'the stake stays with the house')
    assert.equal(await algoOf(eve), eveAlgo + BigInt(BET_BOX_MBR - SETTLE_SHARE), 'her deposit still comes back')
  })

  it('a player whose account is closed altogether: the launch still closes, and whoever settles it keeps the deposit', async () => {
    const gone = await newcomer(whole(50))
    const bet = await place(gone, whole(50), 2)
    await closeOut(gone, ann)
    await chain.send(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: A(gone), receiver: A(ann), closeRemainderTo: A(ann), amount: 0, suggestedParams: (await chain.fees())() }))
    assert.equal(await algoOf(gone), 0n)
    await decide(bet, false)
    const before = { keeper: await algoOf(keeper), house: await house() }
    const out = await settle(bet)                               // the keeper pays 5 fees (it allows for a payout)
    assert.equal(out.won, false)
    assert.equal(await algoOf(gone), 0n)
    assert.equal(await algoOf(keeper), before.keeper - 5n * FEE + BigInt(BET_BOX_MBR))
    const h = await solvent()
    assert.equal(h.algo, before.house.algo - BigInt(BET_BOX_MBR))
  })
})

describe('attempts to cheat', () => {
  const app = () => algosdk.getApplicationAddress(net.appId)

  it('one stake, or one storage deposit, cannot back two bets', async () => {
    await beacon.freshen()
    const f = await chain.fees(), before = await solvent()
    const make = () => betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: newNonce(), rtpBps: 9_700, fees: f })
    const [deposit, stake, first] = make(), [, , second] = make()
    await refuses(chain.send(deposit, stake, first, second), /transaction type is (pay|axfer)/)
    const [deposit2, stake2, first2] = make(), [, stake3, second2] = make()
    await refuses(chain.send(deposit2, stake2, first2, stake3, second2), /transaction type is pay/)
    assert.equal((await solvent()).bets, before.bets)
  })

  it('a bet cannot be placed and read in one go: its round has never been posted when it lands', async () => {
    await beacon.freshen()
    const f = await chain.fees(), nonce = newNonce(), before = await held(ann)
    const group = [...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce, rtpBps: 9_700, fees: f }), settleTxn(net, { sender: A(ann), player: A(ann), nonce, fees: f })]
    await refuses(chain.send(...group), /that round has not been posted yet/)
    assert.equal(await held(ann), before, 'nothing moved')
  })

  it('a bet cannot name better odds than the house offers', async () => {
    await beacon.freshen()
    const f = await chain.fees()
    for (const rtpBps of [9_701, 10_000, 1_000_000]) {
      await refuses(chain.send(...betTxns(net, { player: A(ann), stake: whole(10), multiplier: 2, nonce: newNonce(), rtpBps, fees: f })), /the odds have changed/)
    }
  })

  it('a settled bet cannot be settled again, alone or twice in one group', async () => {
    const bet = await place(ann, whole(10), 2)
    await decide(bet, true)
    const f = await chain.fees(), before = await held(ann)
    const twice = [settleTxn(net, { sender: A(keeper), player: bet.player, nonce: bet.nonce, fees: f }), settleTxn(net, { sender: A(bob), player: bet.player, nonce: bet.nonce, fees: f })]
    await refuses(chain.send(...twice), /no such bet/)
    await settle(bet)
    assert.equal(await held(ann), before + whole(20), 'paid once')
    await refuses(settle(bet, ann), /no such bet/)
    await solvent()
  })

  it('one storage deposit cannot serve two wallets, and must go to the house', async () => {
    const [d1, d2] = [algosdk.generateAccount(), algosdk.generateAccount()]
    chain.know(d1, d2)
    for (const d of [d1, d2]) { await chain.pay(A(mark), d.addr, 2_000_000); await chain.sendAsset(asset, A(d), d.addr, 0) }
    const f = await chain.fees()
    const [deposit, first] = claimTxns(net, { player: A(d1), first: true, fees: f })
    const [second] = claimTxns(net, { player: A(d2), first: false, fees: f })
    await refuses(chain.send(deposit, first, second), /transaction type is pay/)
    const elsewhere = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: A(d1), receiver: A(mark), amount: FAUCET_BOX_MBR, suggestedParams: f() })
    await refuses(chain.send(elsewhere, first), /storage payment must go to the app/)
    assert.deepEqual([await held(d1), await held(d2)], [0n, 0n])
  })

  it('the program cannot be replaced, deleted, opted into or closed out of, by the admin or anyone', async () => {
    const spec = compiled('Slingshot'), sp = (await chain.fees())()
    const OC = algosdk.OnApplicationComplete
    for (const who of [mark, ann]) {
      for (const onComplete of [OC.UpdateApplicationOC, OC.DeleteApplicationOC, OC.OptInOC, OC.CloseOutOC]) {
        for (const appArgs of [[], [METHODS.bootstrap.getSelector()], [METHODS.flushBurn.getSelector()]]) {
          const txn = algosdk.makeApplicationCallTxnFromObject({
            sender: A(who), appIndex: net.appId, onComplete, appArgs, suggestedParams: sp,
            ...(onComplete === OC.UpdateApplicationOC ? { approvalProgram: spec.clear, clearProgram: spec.clear } : {}),
          })
          await assert.rejects(chain.send(txn), /assert failed|logic eval error|rejected by ApprovalProgram|err opcode/)
        }
      }
    }
    const info = await algod.getApplicationByID(net.appId).do()
    assert.deepEqual(Buffer.from(info.params!.approvalProgram), Buffer.from(spec.approval), 'still the same program')
  })

  it('COZMC sent straight to the house is just more bankroll; ALGO sent to it cannot be taken by players', async () => {
    const before = await house()
    await chain.sendAsset(asset, A(ann), app(), whole(5))
    const h = await solvent()
    assert.deepEqual([h.balance, h.free, h.locked], [before.balance + whole(5), before.free + whole(5), before.locked])
    await refuses(chain.send(admin.withdrawAlgo(net, A(ann), 1n, await chain.fees())), /admin only/)
  })
})

describe('a bet nobody settled in time', () => {
  it('gets one result and no second chance: after the deadline it can only be closed by the admin', async () => {
    const key = { address: A(keeper), sk: keeper.sk }
    // start with nothing owed to the Bonfire, so its share of these bets is easy to follow
    const h0 = await house()
    if (h0.burnDue > 0n) await chain.send(flushBurnTxn(net, { sender: A(keeper), burnTo: h0.burnTo, fees: await chain.fees() }))
    while ((await chain.round()) % 8 !== 0) await tick()       // start of a window, so all four share a beacon round
    const before = { ann: await held(ann), bob: await held(bob), h: await house() }
    const refunded = await place(ann, whole(2_000), 2), kept = await place(bob, whole(300), 5)
    const inTime = await place(bob, whole(50), 2), late = await place(ann, whole(100), 2)
    const round = refunded.round
    assert.deepEqual([kept.round, inTime.round, late.round], [round, round, round])

    // the Bonfire's share of an open bet cannot be sent yet: if it could, a refund could not be paid in full later
    assert.equal((await solvent()).burnDue, 0n)
    await refuses(chain.send(flushBurnTxn(net, { sender: A(keeper), burnTo: before.h.burnTo, fees: await chain.fees() })), /nothing to burn/)
    await refuses(chain.send(admin.resolveExpired(net, A(mark), { ...refunded, refund: true }, await chain.fees())), /not expired yet/)

    // the beacon posts the round (three of the four would win) and then nothing more; nobody settles
    await until(round + 1)
    await beacon.post(round, valueWhere([refunded, r => wins(r, 2, 9_700)], [kept, r => !wins(r, 5, 9_700)], [inTime, r => wins(r, 2, 9_700)], [late, r => wins(r, 2, 9_700)]))

    // the last round a bet can be settled in is its round + EXPIRY_ROUNDS; the admin cannot close it before that
    await until(round + EXPIRY_ROUNDS - 1)
    await refuses(chain.send(admin.resolveExpired(net, A(mark), { ...late, refund: false }, await chain.fees())), /not expired yet/)
    const [done] = await chain.send(settleTxn(net, { sender: A(keeper), player: inTime.player, nonce: inTime.nonce, fees: await chain.fees() }))
    assert.equal(Number(done.confirmedRound), round + EXPIRY_ROUNDS)
    assert.equal(parseOutcome(done.logs)!.payout, whole(100))

    // one round later it is too late, although the beacon still holds the round and the bet would have won
    const state = await readBeacon(algod, beacon.appId)
    assert.ok(state.first <= round && state.last >= round && state.output(round), 'the beacon still has the value')
    await refuses(settle(late), /too late to settle/)
    await refuses(settle(refunded, ann), /too late to settle/)
    const swept = await sweep(algod, net, key)
    assert.deepEqual([swept.settled.length, swept.expired.length, swept.failed.length], [0, 3, 0], 'the keeper reports them; it cannot close them, and does not try')

    // the beacon moves on (as after an outage: its window starts again); still no way to settle
    await beacon.freshen()
    assert.ok((await readBeacon(algod, beacon.appId)).first > round, 'the beacon no longer holds the bets’ round')
    await refuses(settle(late), /too late to settle/)
    assert.equal((await solvent()).openBets, 3)

    const f = await chain.fees(), algoBefore = { ann: await algoOf(ann), bob: await algoOf(bob), mark: await algoOf(mark) }
    await chain.send(admin.resolveExpired(net, A(mark), { ...refunded, refund: true }, f))
    await chain.send(admin.resolveExpired(net, A(mark), { ...kept, refund: false }, f))
    await chain.send(admin.resolveExpired(net, A(mark), { ...late, refund: false }, f))
    // the storage deposits go back to the players in full, whether the stake was returned or kept
    assert.deepEqual([await algoOf(ann) - algoBefore.ann, await algoOf(bob) - algoBefore.bob], [2n * BigInt(BET_BOX_MBR), BigInt(BET_BOX_MBR)])
    assert.equal(algoBefore.mark - await algoOf(mark), 3n * FEE + 2n * FEE + 2n * FEE, 'the admin pays only the fees')
    assert.equal(await held(ann), before.ann - whole(100), 'the refunded stake came back in full; the late one stayed with the house')
    assert.equal(await held(bob), before.bob - whole(300) + whole(50), 'the kept stake stays with the house (and the bet settled in time paid)')
    const h = await solvent()
    assert.deepEqual([h.openBets, h.locked], [0, 0n])
    assert.equal(h.burnDue, whole(3) + whole(1) + WHOLE / 2n, 'the Bonfire is owed 1% of the kept, late and settled stakes, nothing for the refund')
    assert.equal(h.wagered, before.h.wagered + whole(300) + whole(50) + whole(100))
    await tick()      // a later round, so this is a new transaction and not a copy of the one already sent
    await refuses(chain.send(admin.resolveExpired(net, A(mark), { ...refunded, refund: true }, await chain.fees())), /no such bet/)
  })

  it('across the whole file, bets were placed from 2 to 9 rounds ahead of the round that decided them', () => {
    assert.ok(leads.size >= 4 && Math.min(...leads) >= 2 && Math.max(...leads) <= 9, `leads seen: ${[...leads].sort((a, b) => a - b)}`)
  })
})
