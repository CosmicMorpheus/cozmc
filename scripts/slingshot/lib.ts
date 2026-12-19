/* Node-side helpers for Slingshot: the compiled contract, a tiny transaction sender, and the
   throwaway local network (contracts/slingshot/localnet). Used by the contract tests, the local
   play environment and the deploy script. Nothing here is loaded by the site. */
import algosdk from 'algosdk'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BEACON_PERIOD, METHODS, admin, betKey, flatFees, randomnessInput, rollOf, type SlingshotNet, type Tier } from '../../src/slingshot/core'

const TOKEN = 'a'.repeat(64)
export const LOCALNET = { algod: 'http://localhost', algodPort: 4011, kmdPort: 4012, token: TOKEN }
export const localAlgod = () => new algosdk.Algodv2(TOKEN, LOCALNET.algod, LOCALNET.algodPort)

/* ---------------- the compiled contracts ---------------- */
export interface Compiled {
  approval: Uint8Array; clear: Uint8Array
  schema: { globalInts: number; globalBytes: number }
  /** the contract's own words for a failed check, by program counter */
  errors: Map<number, string>
}
export function compiled(name: 'Slingshot' | 'MockBeacon'): Compiled {
  const spec = JSON.parse(readFileSync(fileURLToPath(new URL(`../../contracts/slingshot/artifacts/${name}.arc56.json`, import.meta.url)), 'utf8'))
  const errors = new Map<number, string>()
  for (const e of spec.sourceInfo.approval.sourceInfo) if (e.errorMessage) for (const pc of e.pc) errors.set(pc, e.errorMessage)
  return {
    approval: algosdk.base64ToBytes(spec.byteCode.approval), clear: algosdk.base64ToBytes(spec.byteCode.clear),
    schema: { globalInts: spec.state.schema.global.ints, globalBytes: spec.state.schema.global.bytes }, errors,
  }
}

/** Why a transaction was refused, in the contract's own words when it has any ("stake too small"), else the node's.
    `apps` says which compiled contract each app id is, so a failure inside the beacon isn't read as the house's. */
export function reason(e: unknown, apps: Record<number, Compiled> = {}): string {
  const message = String((e as { message?: unknown })?.message ?? e)
  const at = /app=(\d+), pc=(\d+)/.exec(message)
  return (at && apps[Number(at[1])]?.errors.get(Number(at[2]))) || message
}

/* ---------------- sending ---------------- */
export class Chain {
  private keys = new Map<string, Uint8Array>()
  constructor(readonly algod: algosdk.Algodv2) {}

  know(...accounts: algosdk.Account[]) { for (const a of accounts) this.keys.set(a.addr.toString(), a.sk); return this }
  fees = async () => flatFees(await this.algod.getTransactionParams().do())
  round = async () => Number((await this.algod.status().do()).lastRound)

  /** Sign (each transaction by its own sender), send as one group and wait. Returns each transaction's result. */
  async send(...txns: algosdk.Transaction[]) {
    if (txns.length > 1) algosdk.assignGroupID(txns)
    const signed = txns.map(t => {
      const sk = this.keys.get(t.sender.toString())
      if (!sk) throw new Error(`no key for ${t.sender}`)
      return t.signTxn(sk)
    })
    await this.algod.sendRawTransaction(signed).do()
    await algosdk.waitForConfirmation(this.algod, txns[txns.length - 1].txID(), 6)
    return Promise.all(txns.map(t => this.algod.pendingTransactionInformation(t.txID()).do()))
  }

  async create(creator: string, spec: Compiled, args: Uint8Array[]): Promise<number> {
    const fees = await this.fees()
    const [r] = await this.send(algosdk.makeApplicationCreateTxnFromObject({
      sender: creator, approvalProgram: spec.approval, clearProgram: spec.clear, onComplete: algosdk.OnApplicationComplete.NoOpOC,
      numGlobalInts: spec.schema.globalInts, numGlobalByteSlices: spec.schema.globalBytes, numLocalInts: 0, numLocalByteSlices: 0,
      extraPages: Math.max(0, Math.ceil((spec.approval.length + spec.clear.length) / 2048) - 1),
      appArgs: args, suggestedParams: fees(),
    }))
    return Number(r.applicationIndex)
  }

  pay = async (from: string, to: string | algosdk.Address, microAlgo: number | bigint, note?: string) =>
    this.send(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from, receiver: to, amount: microAlgo, note: note ? new TextEncoder().encode(note) : undefined, suggestedParams: (await this.fees())() }))

  sendAsset = async (asset: number, from: string, to: string | algosdk.Address, amount: bigint | number) =>
    this.send(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: from, receiver: to, assetIndex: asset, amount, suggestedParams: (await this.fees())() }))

  async balance(address: string | algosdk.Address, asset: number): Promise<bigint> {
    try { return BigInt((await this.algod.accountAssetInformation(address, asset).do()).assetHolding?.amount ?? 0) } catch { return 0n }
  }
}

/** The local network's pre-funded account, from its key manager. */
export async function localDispenser(): Promise<algosdk.Account> {
  const kmd = new algosdk.Kmd(TOKEN, LOCALNET.algod, LOCALNET.kmdPort)
  const wallet = (await kmd.listWallets()).wallets.find((w: { name: string }) => w.name === 'unencrypted-default-wallet')
  const handle = (await kmd.initWalletHandle(wallet.id, '')).wallet_handle_token
  const algod = localAlgod()
  let best: algosdk.Account | null = null, most = -1n
  for (const address of (await kmd.listKeys(handle)).addresses as string[]) {
    const amount = BigInt((await algod.accountInformation(address).do()).amount)
    if (amount > most) { most = amount; best = { addr: algosdk.Address.fromString(address), sk: (await kmd.exportKey(handle, '', address)).private_key } }
  }
  await kmd.releaseWalletHandle(handle)
  if (!best) throw new Error('The local network has no funded account.')
  return best
}

/* ---------------- a stand-in beacon ---------------- */
const MOCK = {
  create: algosdk.ABIMethod.fromSignature('create()void'),
  submit: algosdk.ABIMethod.fromSignature('submit(uint64,byte[])void'),
}
export const sha3 = (b: Uint8Array) => new Uint8Array(createHash('sha3-256').update(b).digest())

/** Drives contracts/slingshot/mock_beacon.py: posts values for beacon rounds, random or chosen. */
export class MockBeacon {
  last = 0
  constructor(readonly chain: Chain, readonly operator: string, readonly appId: number) {}

  static async deploy(chain: Chain, operator: string) {
    return new MockBeacon(chain, operator, await chain.create(operator, compiled('MockBeacon'), [MOCK.create.getSelector()]))
  }

  async post(round: number, value: Uint8Array = randomBytes(32)) {
    if (round % BEACON_PERIOD) throw new Error('beacon rounds are multiples of 8')
    await this.chain.send(algosdk.makeApplicationNoOpTxnFromObject({
      sender: this.operator, appIndex: this.appId, suggestedParams: (await this.chain.fees())(),
      appArgs: [MOCK.submit.getSelector(), algosdk.encodeUint64(round), algosdk.ABIType.from('byte[]').encode(value)],
    }))
    this.last = round
  }

  /** Post the newest round the chain has passed, if it isn't posted yet (so the beacon counts as live). */
  async freshen() {
    const due = Math.floor((await this.chain.round()) / BEACON_PERIOD) * BEACON_PERIOD
    if (due > this.last) await this.post(due)
  }
}

export interface Placed { player: string; nonce: bigint; round: number; multiplier: number; rtpBps: number }
/** The roll a beacon value gives a bet. */
export const rollWith = (value: Uint8Array, bet: Placed) => rollOf(sha3(randomnessInput(value, bet.round, betKey(bet.player, bet.nonce))))
/** A beacon value under which every listed bet gets the roll its test asks for (all the bets share one round). */
export function valueWhere(...wants: [Placed, (roll: number) => boolean][]): Uint8Array {
  for (;;) {
    const value = new Uint8Array(randomBytes(32))
    if (wants.every(([bet, ok]) => ok(rollWith(value, bet)))) return value
  }
}

/* ---------------- deploying a house ---------------- */
export const WHOLE = 1_000_000n
/** The limits the house opens with: the largest stake at each multiplier, in whole tokens. Each one's win is
    500K: 2% of a 25M bankroll, which is also the contract's cap on any single win (max_payout_bps = 200). */
export const OPENING_TIERS: Tier[] = [
  { multiplier: 2, maxStake: 250_000n * WHOLE },
  { multiplier: 5, maxStake: 100_000n * WHOLE },
  { multiplier: 10, maxStake: 50_000n * WHOLE },
  { multiplier: 100, maxStake: 5_000n * WHOLE },
]

/** Create the house app, give it ALGO for its minimum balance and open bets, opt it into the token, set the limits. */
export async function deployHouse(chain: Chain, a: { creator: string; assetId: number; beaconAppId: number; burnTo: string; tiers?: Tier[]; algo?: number }): Promise<SlingshotNet> {
  const appId = await chain.create(a.creator, compiled('Slingshot'), [
    METHODS.create.getSelector(), algosdk.encodeUint64(a.assetId), algosdk.encodeUint64(a.beaconAppId), algosdk.decodeAddress(a.burnTo).publicKey,
  ])
  const net: SlingshotNet = { appId, assetId: a.assetId, beaconAppId: a.beaconAppId }
  await chain.pay(a.creator, algosdk.getApplicationAddress(appId), a.algo ?? 5_000_000)
  const fees = await chain.fees()
  await chain.send(admin.bootstrap(net, a.creator, fees))
  await chain.send(admin.setTiers(net, a.creator, a.tiers ?? OPENING_TIERS, fees))
  return net
}
