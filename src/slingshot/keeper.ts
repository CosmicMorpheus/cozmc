/* The keeper: settles launches nobody else has. A player's own page settles its launch within
   seconds, so this only matters when someone closes the tab mid-flight. Without it an abandoned
   launch would stay open (holding part of the bankroll) until it could no longer be decided.

   It needs an account with a little ALGO for fees and nothing else: settling is open to anyone
   and always pays the bet's own player, so this key can't take or redirect a single COZMC. Each
   launch it settles gives it SETTLE_SHARE of that launch's storage deposit back, which covers
   most of the fee.
   Runs from netlify/functions/slingshot-keeper.mts, the local play script and the tests. */
import algosdk from 'algosdk'
import { EXPIRY_ROUNDS, flatFees, flushBurnTxn, listOpenBets, parseOutcome, readBeacon, readHouse, settleTxn, type OpenBet, type Outcome, type SlingshotNet } from './core'
import { verdict } from './fair'

export interface Sweep {
  settled: (Outcome & { player: string; nonce: bigint; txid: string })[]
  /** still waiting for the beacon */
  waiting: number
  /** past the time to settle, or on a round the beacon skipped or no longer keeps: only the admin can close these */
  expired: OpenBet[]
  /** sent to the Bonfire this run */
  burned: bigint
  failed: { player: string; nonce: bigint; why: string }[]
  /** the keeper account's spendable ALGO afterwards, in microALGO */
  spare: bigint
}

export async function sweep(algod: algosdk.Algodv2, net: SlingshotNet, keeper: { address: string; sk: Uint8Array }, opts: { flushAbove?: bigint; most?: number; budgetMs?: number } = {}): Promise<Sweep> {
  const out: Sweep = { settled: [], waiting: 0, expired: [], burned: 0n, failed: [], spare: 0n }
  const started = Date.now()
  const house = await readHouse(algod, net)
  const flush = opts.flushAbove != null && house.burnDue >= opts.flushAbove && house.burnDue > 0n
  if (house.openBets > 0 || flush) {
    const params = await algod.getTransactionParams().do()
    const fees = flatFees(params), now = Number(params.firstValid)
    const sent: { bet: OpenBet; txid: string }[] = []
    if (house.openBets > 0) {
      const [bets, beacon] = await Promise.all([listOpenBets(algod, net), readBeacon(algod, net.beaconAppId)])
      // oldest first: when there are more than one run can settle, nobody can keep a launch waiting (until it
      // expires) by opening newer ones ahead of it
      bets.sort((a, b) => a.round - b.round)
      for (const bet of bets) {
        // a settlement sent now lands in the next round at the earliest, and the contract refuses it after round + EXPIRY_ROUNDS
        if (now >= bet.round + EXPIRY_ROUNDS) { out.expired.push(bet); continue }
        const result = verdict(beacon, bet)
        if (!result) { if (bet.round > beacon.last) out.waiting++; else out.expired.push(bet); continue }
        // the rest wait for the next run: a scheduled function only has so long
        if (sent.length >= (opts.most ?? 40) || Date.now() - started > (opts.budgetMs ?? 15_000)) { out.waiting++; continue }
        const txn = settleTxn(net, { sender: keeper.address, player: bet.player, nonce: bet.nonce, fees, won: result.won })
        try {
          await algod.sendRawTransaction(txn.signTxn(keeper.sk)).do()
          sent.push({ bet, txid: txn.txID() })
        } catch (e) {
          // most often: the player's own page settled it a moment ago, or a winner has opted out of the token
          out.failed.push({ player: bet.player, nonce: bet.nonce, why: String((e as Error)?.message ?? e).slice(0, 200) })
        }
      }
    }
    for (const { bet, txid } of sent) {
      try {
        const done = await algosdk.waitForConfirmation(algod, txid, 8)
        const outcome = parseOutcome(done.logs)
        if (outcome) out.settled.push({ ...outcome, player: bet.player, nonce: bet.nonce, txid })
      } catch (e) {
        out.failed.push({ player: bet.player, nonce: bet.nonce, why: String((e as Error)?.message ?? e).slice(0, 200) })
      }
    }
    if (flush) {
      try {
        const txn = flushBurnTxn(net, { sender: keeper.address, burnTo: house.burnTo, fees })
        await algod.sendRawTransaction(txn.signTxn(keeper.sk)).do()
        await algosdk.waitForConfirmation(algod, txn.txID(), 8)
        out.burned = house.burnDue
      } catch { /* next run tries again */ }
    }
  }
  const account = await algod.accountInformation(keeper.address).do()
  out.spare = BigInt(account.amount) > BigInt(account.minBalance) ? BigInt(account.amount) - BigInt(account.minBalance) : 0n
  return out
}
