/* ============================================================
   SLINGSHOT, the chain side.
   Everything the page, the keeper and the tests need to talk to the house contract
   (contracts/slingshot/slingshot.py): reading its state, building its transactions and
   working out a result. Plain algosdk only: no browser, no build-time settings.

   How a launch is decided (anyone can check it):
     1. The bet is recorded with the first beacon round at least 2 rounds after the block it
        lands in. The beacon is Algorand's randomness oracle: one VRF output every 8 rounds.
     2. randomness = sha3-256(beacon output | round | bet key)        bet key = address | nonce
     3. roll = 1 + (first 8 bytes of randomness, as a number, mod 1,000,000)        so 1 to 1,000,000
     4. the launch wins if roll × multiplier ≤ 970,000 (a 97% return to player)
   ============================================================ */
import algosdk from 'algosdk'

/** Where a Slingshot lives: its app, its token and the randomness beacon it listens to. */
export interface SlingshotNet { appId: number; assetId: number; beaconAppId: number }

export const BPS = 10_000
/** Every roll is a number from 1 to 1,000,000, whatever the multiplier. */
export const ROLL_RANGE = 1_000_000
/** The beacon posts a value for every round that is a multiple of this. */
export const BEACON_PERIOD = 8
/** The beacon keeps this many values (about 70 minutes of them). */
export const BEACON_SLOTS = 189
/** A bet is decided by a beacon round at least this many rounds after the block it lands in. */
export const LEAD_ROUNDS = 2
/** A bet can be settled for this many rounds after its beacon round. After that the contract refuses,
    and only the admin can close it (the contract's EXPIRY_ROUNDS: keep the two the same). */
export const EXPIRY_ROUNDS = 1_500
/** One-time storage deposit with a wallet's first faucet claim, in microALGO. */
export const FAUCET_BOX_MBR = 18_900
/** The storage deposit a bettor sends with a bet, in microALGO. It comes back when the bet is closed. */
export const BET_BOX_MBR = 2_500 + 400 * (41 + 40)
/** What someone who settles another player's bet keeps of that deposit, toward their network fees, in microALGO. */
export const SETTLE_SHARE = 3_000

const method = (signature: string) => algosdk.ABIMethod.fromSignature(signature)
export const METHODS = {
  create: method('create(uint64,uint64,address)void'),
  bootstrap: method('bootstrap()void'),
  bet: method('bet(pay,axfer,uint64,uint64,uint64)uint64'),
  settle: method('settle(address,uint64)(uint64,uint64,uint64,uint64,uint64)'),
  claim: method('claim()uint64'),
  flushBurn: method('flush_burn()uint64'),
  setTiers: method('set_tiers((uint64,uint64)[])void'),
  setRules: method('set_rules(uint64,uint64,uint64,uint64,uint64,uint64)void'),
  setPaused: method('set_paused(bool)void'),
  setAdmin: method('set_admin(address)void'),
  withdraw: method('withdraw(uint64)void'),
  withdrawAlgo: method('withdraw_algo(uint64)void'),
  resolveExpired: method('resolve_expired(address,uint64,bool)void'),
}

/* ---------------- bytes ---------------- */
const u64 = (n: bigint | number) => algosdk.encodeUint64(n)
const pk = (address: string) => algosdk.decodeAddress(address).publicKey
const readU64 = (b: Uint8Array, at = 0) => new DataView(b.buffer, b.byteOffset, b.byteLength).getBigUint64(at)
export function concat(...parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}
const text = new TextDecoder()

/** A bet's key: the player's address (32 bytes) then the nonce (8 bytes). It also seeds the randomness. */
export const betKey = (player: string, nonce: bigint) => concat(pk(player), u64(nonce))
export const betBox = (player: string, nonce: bigint) => concat(Uint8Array.of(0x62), betKey(player, nonce))   // "b"
export const claimBox = (player: string) => concat(Uint8Array.of(0x66), pk(player))                           // "f"

/** A nonce nobody will guess or reuse. */
export function newNonce(): bigint {
  const b = new Uint8Array(8)
  globalThis.crypto.getRandomValues(b)
  return readU64(b)
}

/* ---------------- the rules, as numbers ---------------- */
/** Does this roll win at this multiplier? The contract's own test. */
export const wins = (roll: number, multiplier: number, rtpBps: number) => roll * multiplier <= rtpBps * (ROLL_RANGE / BPS)
/** The chance a launch at `multiplier` wins, 0 to 1 (the share of rolls that pass `wins`). Rounded down where the
    multiplier doesn't divide evenly, so the return to player is never above rtpBps. */
export const winChance = (multiplier: number, rtpBps: number) => Math.floor((rtpBps * (ROLL_RANGE / BPS)) / multiplier) / ROLL_RANGE
/** How hard the hole pulled on a launch, as the multiplier it reached: a launch escapes if its own multiplier is no higher than this. */
export const pullOf = (roll: number, rtpBps: number) => (rtpBps * (ROLL_RANGE / BPS)) / roll
/** The beacon round that decides a bet confirmed in `round`: 2 to 9 rounds later. */
export const decidedAt = (round: number) => (Math.floor((round + LEAD_ROUNDS - 1) / BEACON_PERIOD) + 1) * BEACON_PERIOD
/** The roll for a bet, from the beacon's randomness for it. */
export const rollOf = (randomness: Uint8Array) => Number(readU64(randomness) % BigInt(ROLL_RANGE)) + 1
export const UTC_DAY = (unixSeconds: number) => Math.floor(unixSeconds / 86_400)

export interface Tier { multiplier: number; maxStake: bigint }
export interface House {
  admin: string; assetId: number; beaconAppId: number; burnTo: string
  rtpBps: number; burnBps: number; minStake: bigint; maxPayoutBps: number; staleRounds: number; faucetAmount: bigint
  tiers: Tier[]; paused: boolean
  /** held for open bets (each one's payout if it wins, plus its Bonfire share), and owed to the Bonfire from decided bets */
  locked: bigint; burnDue: bigint
  openBets: number; bets: number; wagered: bigint; paid: bigint; burned: bigint; faucetPaid: bigint
  /** the app's COZMC, and the part of it nothing is owed from */
  balance: bigint; free: bigint
  /** the app's ALGO, and what is above its minimum balance (open bets bring their own storage deposit, so it needs none to run) */
  algo: bigint; algoSpare: bigint
}

/**
 * The largest stake the house takes at this multiplier right now. The contract counts the
 * incoming stake as part of the bankroll, so:
 *   stake × m ≤ (free + stake) × maxPayoutBps / 10,000      the house limit
 *   stake × m + burn ≤ free + stake                          the payout is always covered
 * Returns 0 when even the minimum stake doesn't fit.
 */
export function maxStakeNow(house: Pick<House, 'free' | 'maxPayoutBps' | 'burnBps' | 'minStake'>, tier: Tier): bigint {
  const m = BigInt(tier.multiplier), cap = BigInt(house.maxPayoutBps), bps = BigInt(BPS)
  if (house.free <= 0n) return 0n
  const byLimit = (house.free * cap) / (m * bps - cap)
  const byCover = (house.free * bps) / ((m - 1n) * bps + BigInt(house.burnBps))
  let max = tier.maxStake
  if (byLimit < max) max = byLimit
  if (byCover < max) max = byCover
  return max < house.minStake ? 0n : max
}

/* ---------------- reads ---------------- */
type GlobalValue = bigint | Uint8Array
async function globalsOf(algod: algosdk.Algodv2, appId: number) {
  const app = await algod.getApplicationByID(appId).do()
  const out = new Map<string, GlobalValue>()
  const raw = new Map<string, GlobalValue>()
  for (const kv of app.params?.globalState ?? []) {
    const value: GlobalValue = kv.value.type === 2 ? BigInt(kv.value.uint) : kv.value.bytes
    out.set(text.decode(kv.key), value)
    raw.set(algosdk.bytesToHex(kv.key), value)
  }
  return { named: out, raw }
}

export async function readHouse(algod: algosdk.Algodv2, net: SlingshotNet): Promise<House> {
  const address = algosdk.getApplicationAddress(net.appId)
  const [{ named: g }, account] = await Promise.all([globalsOf(algod, net.appId), algod.accountInformation(address).do()])
  const int = (k: string) => (g.get(k) as bigint | undefined) ?? 0n
  const bytes = (k: string) => (g.get(k) as Uint8Array | undefined) ?? new Uint8Array()
  const packed = bytes('tiers'), tiers: Tier[] = []
  for (let at = 0; at + 16 <= packed.length; at += 16) tiers.push({ multiplier: Number(readU64(packed, at)), maxStake: readU64(packed, at + 8) })
  const assetId = Number(int('asset'))
  const balance = BigInt(account.assets?.find(a => Number(a.assetId) === assetId)?.amount ?? 0)
  const locked = int('locked'), burnDue = int('burn_due')
  const algo = BigInt(account.amount), minBalance = BigInt(account.minBalance)
  return {
    admin: algosdk.encodeAddress(bytes('admin')), assetId, beaconAppId: Number(int('beacon')), burnTo: algosdk.encodeAddress(bytes('burn_to')),
    rtpBps: Number(int('rtp_bps')), burnBps: Number(int('burn_bps')), minStake: int('min_stake'), maxPayoutBps: Number(int('max_payout_bps')),
    staleRounds: Number(int('stale_rounds')), faucetAmount: int('faucet_amount'),
    tiers: tiers.sort((a, b) => a.multiplier - b.multiplier), paused: int('paused') !== 0n,
    locked, burnDue,
    openBets: Number(int('open_bets')), bets: Number(int('bets')), wagered: int('wagered'), paid: int('paid'), burned: int('burned'), faucetPaid: int('faucet_paid'),
    balance, free: balance - locked - burnDue,
    algo, algoSpare: algo > minBalance ? algo - minBalance : 0n,
  }
}

const notFound = (e: unknown) => {
  const x = e as { status?: number; response?: { status?: number }; message?: string }
  return x?.status === 404 || x?.response?.status === 404 || /\b404\b|box not found|no boxes found/i.test(x?.message ?? '')
}

export interface OpenBet { player: string; nonce: bigint; stake: bigint; multiplier: number; round: number; rtpBps: number; burn: bigint }
const decodeBet = (player: string, nonce: bigint, v: Uint8Array): OpenBet => ({
  player, nonce, stake: readU64(v, 0), multiplier: Number(readU64(v, 8)), round: Number(readU64(v, 16)), rtpBps: Number(readU64(v, 24)), burn: readU64(v, 32),
})

/** An open bet, or null once it has been settled (or never existed). */
export async function readBet(algod: algosdk.Algodv2, net: SlingshotNet, player: string, nonce: bigint): Promise<OpenBet | null> {
  try {
    const box = await algod.getApplicationBoxByName(net.appId, betBox(player, nonce)).do()
    return decodeBet(player, nonce, box.value)
  } catch (e) {
    if (notFound(e)) return null
    throw e
  }
}

/** Open bets (the keeper sweeps these). Faucet claims share the app's boxes and outnumber bets by far,
    so the node is asked for names starting with "b" only, a page at a time. If there are more than `most`,
    a random share of them is read: which ones can't be arranged by whoever opened them. */
export async function listOpenBets(algod: algosdk.Algodv2, net: SlingshotNet, most = 500): Promise<OpenBet[]> {
  let names: Uint8Array[] = []
  let next: string | undefined
  do {
    const page = await algod.getApplicationBoxes(net.appId).prefix(Uint8Array.of(0x62)).limit(1000).next(next).do()
    for (const box of page.boxes) if (box.name.length === 41 && box.name[0] === 0x62) names.push(box.name)   // (a node too old to filter sends every name)
    next = page.nextToken || undefined
  } while (next && names.length < 10_000)
  if (names.length > most) {
    for (let i = names.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [names[i], names[j]] = [names[j], names[i]] }
    names = names.slice(0, most)
  }
  const out: OpenBet[] = []
  for (let at = 0; at < names.length; at += 25) {       // 25 at a time: hundreds of open bets still read in a few seconds
    const bets = await Promise.all(names.slice(at, at + 25).map(name => readBet(algod, net, algosdk.encodeAddress(name.subarray(1, 33)), readU64(name, 33))))
    for (const bet of bets) if (bet) out.push(bet)
  }
  return out
}

/** The UTC day of this wallet's last faucet claim, or null if it has never claimed. */
export async function readClaimDay(algod: algosdk.Algodv2, net: SlingshotNet, player: string): Promise<number | null> {
  try {
    const box = await algod.getApplicationBoxByName(net.appId, claimBox(player)).do()
    return Number(readU64(box.value))
  } catch (e) {
    if (notFound(e)) return null
    throw e
  }
}

/** The beacon's state: the newest and oldest rounds it holds, and its raw output for a round. */
export interface Beacon { last: number; first: number; output(round: number): Uint8Array | null }
export async function readBeacon(algod: algosdk.Algodv2, beaconAppId: number): Promise<Beacon> {
  const { raw } = await globalsOf(algod, beaconAppId)
  const meta = raw.get('') as Uint8Array | undefined
  const last = meta ? Number(readU64(meta, 0)) : 0, first = meta ? Number(readU64(meta, 8)) : 0
  return {
    last, first,
    output(round) {
      const posted = Math.ceil(round / BEACON_PERIOD) * BEACON_PERIOD
      if (posted > last || posted < first) return null
      const index = (posted / BEACON_PERIOD) % BEACON_SLOTS
      const slot = raw.get(algosdk.bytesToHex(u64(Math.floor(index / 3)))) as Uint8Array | undefined
      return slot && slot.length === 96 ? slot.subarray((index % 3) * 32, (index % 3) * 32 + 32) : null
    },
  }
}
/** What the beacon hashes to make a bet's randomness: output | round | bet key. Hash it with sha3-256. */
export const randomnessInput = (output: Uint8Array, round: number, key: Uint8Array) => concat(output, u64(round), key)

/* ---------------- writes ---------------- */
/** Suggested params for one transaction that triggers `inner` inner transactions (the site passes pq.ts feeParams). */
export type Fees = (inner?: number) => algosdk.SuggestedParams
/** Plain fees for scripts and tests: the minimum fee per transaction, flat. */
export const flatFees = (sp: algosdk.SuggestedParams): Fees => (inner = 0) =>
  ({ ...sp, flatFee: true, fee: (BigInt(sp.minFee ?? 1000) > 1000n ? BigInt(sp.minFee) : 1000n) * BigInt(1 + inner) })

const call = (net: SlingshotNet, sender: string, args: Uint8Array[], fees: algosdk.SuggestedParams, refs: { accounts?: string[]; apps?: number[]; boxes?: Uint8Array[]; asset?: boolean } = {}) =>
  algosdk.makeApplicationNoOpTxnFromObject({
    sender, appIndex: net.appId, appArgs: args, suggestedParams: fees,
    accounts: refs.accounts, foreignApps: refs.apps, foreignAssets: refs.asset === false ? undefined : [net.assetId],
    boxes: refs.boxes?.map(name => ({ appIndex: 0, name })),
  })

/** Stake transfers carry this note, then the multiplier and the nonce: "cozmc:slingshot:v1:100x:1f0c…". */
export const NOTE_LAUNCH = 'cozmc:slingshot:v1:'

/** A bet: its storage deposit (ALGO, returned when the bet is closed), the stake transfer, then the call that
    records it. Group them (with anything else) before signing. `rtpBps` is the return to player the bettor was
    shown; the contract refuses the bet if it has changed since. */
export function betTxns(net: SlingshotNet, a: { player: string; stake: bigint; multiplier: number; nonce: bigint; rtpBps: number; fees: Fees }) {
  return [
    algosdk.makePaymentTxnWithSuggestedParamsFromObject({
      sender: a.player, receiver: algosdk.getApplicationAddress(net.appId), amount: BET_BOX_MBR, suggestedParams: a.fees(),
      note: new TextEncoder().encode(`${NOTE_LAUNCH}deposit:${a.nonce.toString(16)}`),
    }),
    algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
      sender: a.player, receiver: algosdk.getApplicationAddress(net.appId), assetIndex: net.assetId, amount: a.stake, suggestedParams: a.fees(),
      note: new TextEncoder().encode(`${NOTE_LAUNCH}${a.multiplier}x:${a.nonce.toString(16)}`),
    }),
    call(net, a.player, [METHODS.bet.getSelector(), u64(a.multiplier), u64(a.nonce), u64(a.rtpBps)], a.fees(), { apps: [net.beaconAppId], boxes: [betBox(a.player, a.nonce)] }),
  ]
}

/** Decide a bet. Anyone can send it; winnings and the storage deposit always go to the bet's player (someone else
    who settles it keeps SETTLE_SHARE of the deposit). The fee covers the inner transactions: the beacon read, a
    payout unless the bet is known to have lost (`won: false`), the deposit going back, and the settler's share. */
export function settleTxn(net: SlingshotNet, a: { sender: string; player: string; nonce: bigint; fees: Fees; won?: boolean }) {
  const inner = 1 + (a.won === false ? 0 : 1) + (a.sender === a.player ? 1 : 2)
  return call(net, a.sender, [METHODS.settle.getSelector(), pk(a.player), u64(a.nonce)], a.fees(inner),
    { accounts: [a.player], apps: [net.beaconAppId], boxes: [betBox(a.player, a.nonce)] })
}

/** The faucet claim. A wallet's first claim is preceded by its one-time storage deposit. */
export function claimTxns(net: SlingshotNet, a: { player: string; first: boolean; fees: Fees }) {
  const txns: algosdk.Transaction[] = []
  if (a.first) txns.push(algosdk.makePaymentTxnWithSuggestedParamsFromObject({
    sender: a.player, receiver: algosdk.getApplicationAddress(net.appId), amount: FAUCET_BOX_MBR, suggestedParams: a.fees(),
  }))
  txns.push(call(net, a.player, [METHODS.claim.getSelector()], a.fees(1), { boxes: [claimBox(a.player)] }))
  return txns
}

export const flushBurnTxn = (net: SlingshotNet, a: { sender: string; burnTo: string; fees: Fees }) =>
  call(net, a.sender, [METHODS.flushBurn.getSelector()], a.fees(1), { accounts: [a.burnTo] })

/* admin */
const boolArg = (v: boolean) => Uint8Array.of(v ? 0x80 : 0)
export const admin = {
  bootstrap: (net: SlingshotNet, sender: string, fees: Fees) => call(net, sender, [METHODS.bootstrap.getSelector()], fees(1)),
  /** The contract wants the multipliers in rising order, so they are sorted here. */
  setTiers: (net: SlingshotNet, sender: string, tiers: Tier[], fees: Fees) =>
    call(net, sender, [METHODS.setTiers.getSelector(), algosdk.ABIType.from('(uint64,uint64)[]').encode([...tiers].sort((a, b) => a.multiplier - b.multiplier).map(t => [t.multiplier, t.maxStake]))], fees(), { asset: false }),
  setRules: (net: SlingshotNet, sender: string, r: { rtpBps: number; burnBps: number; minStake: bigint; maxPayoutBps: number; staleRounds: number; faucetAmount: bigint }, fees: Fees) =>
    call(net, sender, [METHODS.setRules.getSelector(), u64(r.rtpBps), u64(r.burnBps), u64(r.minStake), u64(r.maxPayoutBps), u64(r.staleRounds), u64(r.faucetAmount)], fees(), { asset: false }),
  setPaused: (net: SlingshotNet, sender: string, paused: boolean, fees: Fees) => call(net, sender, [METHODS.setPaused.getSelector(), boolArg(paused)], fees(), { asset: false }),
  setAdmin: (net: SlingshotNet, sender: string, next: string, fees: Fees) => call(net, sender, [METHODS.setAdmin.getSelector(), pk(next)], fees(), { asset: false }),
  withdraw: (net: SlingshotNet, sender: string, amount: bigint, fees: Fees) => call(net, sender, [METHODS.withdraw.getSelector(), u64(amount)], fees(1)),
  withdrawAlgo: (net: SlingshotNet, sender: string, amount: bigint, fees: Fees) => call(net, sender, [METHODS.withdrawAlgo.getSelector(), u64(amount)], fees(1), { asset: false }),
  resolveExpired: (net: SlingshotNet, sender: string, a: { player: string; nonce: bigint; refund: boolean }, fees: Fees) =>
    call(net, sender, [METHODS.resolveExpired.getSelector(), pk(a.player), u64(a.nonce), boolArg(a.refund)], fees(a.refund ? 2 : 1),      // the deposit going back, and the stake if refunded
      { accounts: [a.player], boxes: [betBox(a.player, a.nonce)] }),
}

/* ---------------- results ---------------- */
export interface Outcome { stake: bigint; multiplier: number; round: number; roll: number; payout: bigint; won: boolean }
const RETURN = Uint8Array.of(0x15, 0x1f, 0x7c, 0x75)
/** An ABI method's return value from a confirmed (or simulated) call's logs. */
export function returnValue(logs: Uint8Array[] | undefined): Uint8Array | null {
  const last = logs?.[logs.length - 1]
  return last && last.length >= 4 && RETURN.every((b, i) => last[i] === b) ? last.subarray(4) : null
}
/** What `settle` returned. */
export function parseOutcome(logs: Uint8Array[] | undefined): Outcome | null {
  const v = returnValue(logs)
  if (!v || v.length !== 40) return null
  const payout = readU64(v, 32)
  return { stake: readU64(v, 0), multiplier: Number(readU64(v, 8)), round: Number(readU64(v, 16)), roll: Number(readU64(v, 24)), payout, won: payout > 0n }
}
