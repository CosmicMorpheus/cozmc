/* For the tests of the Zodiac sale (tests/zodiac-sale.test.ts): an Algorand node in memory that keeps the network's rules a purchase relies on:
   - a group goes through whole or not at all, and only as the very group that was signed
   - every transaction is signed by its sender, goes through once, and only in its window
   - nobody sends what they don't hold, nor to somebody who hasn't accepted it
   - everybody keeps their minimum balance after each transaction, and a group pays all of its fees together.
   Blocks are made when told (tick), or when somebody waits for one. The node and the indexer beside it can be silent, behind or
   forgetful, as real ones are (mood). */
import algosdk from 'algosdk'
import { createPublicKey, verify } from 'node:crypto'

const MIN_FEE = 1000n, KEEPS = 100_000n
/** What everybody holds: ALGO, and each asset they have accepted. */
type Account = { algo: bigint; assets: Map<number, bigint> }
type State = Map<string, Account>
/** asset: the one it made; closed: how much more went with it, as it closed an asset out */
type Sent = { id: string; txn: any; group: Sent[]; round?: number; asset?: number; closed?: bigint }
const copyOf = (s: State): State => new Map([...s].map(([who, a]) => [who, { algo: a.algo, assets: new Map(a.assets) }]))
const missing = (what: string) => Object.assign(new Error(what), { status: 404, response: { status: 404 } })
const signedBy = (address: string, bytes: Uint8Array, sig?: Uint8Array) => !!sig && verify(null, bytes, createPublicKey({ format: 'jwk', key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(algosdk.decodeAddress(address).publicKey).toString('base64url') } }), sig)

let chains = 0
export const START = 5000
export function saleChain() {
  const genesisID = 'testnet-v1.0', genesisHash = new Uint8Array(32).fill(9), began = Math.floor(Date.now() / 1000) - 3600
  let round = START, asset = (++chains) * 100_000, now: State = new Map(), next: State = new Map()
  const past = new Map<number, State>([[START, new Map()]]), sent = new Map<string, Sent>(), blocks = new Map<number, Sent[]>(), waiting: Sent[][] = []
  const mood = {
    /** calls of the node that give no answer at all: 'pending', 'holding', 'account', 'params', 'status', 'send', 'block', 'simulate', or 'all' */
    silent: new Set<string>(),
    /** calls that are answered by a machine this many rounds behind */
    behind: {} as Record<string, number>,
    /** what is sent waits, and no block takes it */
    stuck: false,
    /** so many sends never arrive; of so many the answer is lost */
    lose: 0, unheard: 0,
    /** the node has no transaction in its memory any more */
    forgets: false,
  }
  const asked: string[] = []
  const call = (name: string, run: (as: number) => any) => ({ do: async () => {
    asked.push(name); await null
    if (mood.silent.has(name) || mood.silent.has('all')) throw Object.assign(new Error('no answer'), { status: 502 })
    return run(Math.max(START, round - (mood.behind[name] ?? 0)))
  } })
  const refuse = (why: string): never => { throw new Error(`TransactionPool.Remember: ${why}`) }
  const of = (state: State, who: string) => { if (!state.has(who)) state.set(who, { algo: 0n, assets: new Map() }); return state.get(who)! }

  /** What a group does to what everybody holds; throws, with nothing changed, if any part of it can't be: then at says which one. */
  function apply(state: State, group: Sent[]) {
    const s = copyOf(state), asked = BigInt(group.length), paid = group.reduce((n, t) => n + t.txn.fee, 0n)
    if (paid < asked * MIN_FEE) refuse(`txgroup with ${paid} fees is less than ${asked * MIN_FEE}`)
    for (const [i, t] of group.entries()) try { one(s, t) } catch (e) { throw Object.assign(e as Error, { at: i }) }
    return s
  }
  function one(s: State, t: Sent) {
    const x = t.txn, who = String(x.sender), touched = new Set([who]), refuse = (why: string): never => { throw new Error(`TransactionPool.Remember: transaction ${t.id}: ${why}`) }
    const take = (who: string, n: bigint) => { const a = of(s, who); touched.add(who); if (a.algo < n) refuse(`overspend (account ${who}, tried to spend {${n}})`); a.algo -= n }
    const give = (from: string, to: string, id: number, amount: bigint) => {
      const a = of(s, from).assets, b = of(s, to).assets
      if (!a.has(id)) refuse(`asset ${id} missing from ${from}`)
      if (a.get(id)! < amount) refuse(`underflow on subtracting ${amount} from sender amount ${a.get(id)}`)
      if (!b.has(id)) refuse(`receiver error: must optin, asset ${id} missing from ${to}`)
      a.set(id, a.get(id)! - amount); b.set(id, b.get(id)! + amount)
    }
    take(who, x.fee)
    if (x.type === 'pay') { const to = String(x.payment.receiver); take(who, x.payment.amount); of(s, to).algo += x.payment.amount; touched.add(to) }
    else if (x.type === 'acfg') { t.asset ??= ++asset; of(s, who).assets.set(t.asset, x.assetConfig.total) }
    else if (x.type === 'axfer') {
      const { assetIndex, amount, receiver, closeRemainderTo } = x.assetTransfer, id = Number(assetIndex), to = String(receiver), mine = of(s, who).assets
      if (amount === 0n && to === who && !closeRemainderTo) { if (!mine.has(id)) mine.set(id, 0n) }       // accepting it
      else give(who, to, id, amount)
      if (closeRemainderTo) { t.closed = mine.get(id)!; give(who, String(closeRemainderTo), id, t.closed); mine.delete(id) }
    } else refuse(`a ${x.type} here?`)
    for (const who of touched) { const a = of(s, who), least = KEEPS * BigInt(1 + a.assets.size); if (a.algo < least && (a.algo || a.assets.size)) refuse(`account ${who} balance ${a.algo} below min ${least} (${a.assets.size} assets)`) }
  }
  function send(raw: Uint8Array | Uint8Array[]) {
    const group = check([raw].flat().map(b => algosdk.decodeSignedTransaction(b)))
    next = apply(next, group)
    for (const t of group) { t.group = group; sent.set(t.id, t) }
    waiting.push(group)
    return { txid: group[0].id }
  }
  /** The group as the network takes it, before it looks at what it does. dry: a dry run, where a signature may be missing. */
  function check(signed: algosdk.SignedTransaction[], dry = false) {
    const group: Sent[] = signed.map(s => ({ id: s.txn.txID(), txn: s.txn, group: [] }))
    for (const [i, { txn, id }] of group.entries()) {
      if (!(dry && !signed[i].sig) && !signedBy(String(txn.sender), txn.bytesToSign(), signed[i].sig)) refuse(`transaction ${id}: at least one signature didn't pass verification`)
      if (sent.has(id)) refuse(`transaction already in ledger: ${id}`)
      if (round + 1 < Number(txn.firstValid) || round + 1 > Number(txn.lastValid)) refuse(`txn dead: round ${round + 1} outside of ${txn.firstValid}--${txn.lastValid}`)
    }
    const alone = group.map(({ txn }) => { const t: any = algosdk.decodeUnsignedTransaction(algosdk.encodeUnsignedTransaction(txn)); t.group = undefined; return t })
    const id = group.length > 1 ? Buffer.from(algosdk.computeGroupID(alone)).toString('hex') : ''
    for (const { txn } of group) if ((txn.group ? Buffer.from(txn.group).toString('hex') : '') !== id) refuse('transactionGroup: incomplete group')
    return group
  }
  function tick(n = 1) {
    for (let i = 0; i < n; i++) {
      round++
      if (!mood.stuck) {
        const made = waiting.splice(0); now = next; next = copyOf(now)
        for (const t of made.flat()) t.round = round
        blocks.set(round, made.flat())
      } else {
        // what has waited past its window is gone
        for (const g of waiting.filter(g => g.some(t => Number(t.txn.lastValid) <= round))) { waiting.splice(waiting.indexOf(g), 1); for (const t of g) sent.delete(t.id) }
        next = waiting.reduce(apply, copyOf(now))
      }
      past.set(round, now)
    }
  }
  const timeOf = (r: number) => began + (r - START) * 3

  const node = {
    asked, tick, round: () => round,
    /** Gives somebody ALGO, or an asset (which they have then accepted). */
    fund(who: string, { algo, asset: id, amount }: { algo?: bigint; asset?: number; amount?: bigint }) { for (const s of [now, next]) { const a = of(s, who); if (algo != null) a.algo = algo; if (id != null) a.assets.set(id, amount!) } past.set(round, now) },
    holds: (who: string, id: number) => now.get(who)?.assets.get(id) ?? null,
    algo: (who: string) => now.get(who)?.algo ?? 0n,
    /** Every transaction that went through, in order. */
    ledger: () => [...blocks.values()].flat().map(t => t.txn),
    getTransactionParams: () => call('params', as => ({ fee: 0n, minFee: MIN_FEE, flatFee: false, firstValid: BigInt(as), lastValid: BigInt(as + 1000), genesisID, genesisHash })),
    status: () => call('status', as => ({ lastRound: BigInt(as) })),
    statusAfterBlock: (r: number | bigint) => call('status', () => { if (Number(r) >= round) tick(); return { lastRound: BigInt(round) } }),
    sendRawTransaction: (raw: Uint8Array | Uint8Array[]) => call('send', () => {
      if (mood.lose > 0) { mood.lose--; throw new Error('network timeout') }
      const answer = send(raw)
      if (mood.unheard > 0) { mood.unheard--; throw new Error('socket hang up') }
      return answer
    }),
    pendingTransactionInformation: (id: string) => call('pending', as => {
      const t = sent.get(id)
      if (!t || mood.forgets || (t.round && (t.round > as || as - t.round > 1000))) throw missing('could not find the transaction in the transaction pool or in the last 1000 confirmed rounds')
      return { confirmedRound: t.round ? BigInt(t.round) : undefined, assetIndex: t.asset ? BigInt(t.asset) : undefined, ...(t.round && t.closed != null ? { assetClosingAmount: t.closed } : {}), poolError: '', txn: { txn: t.txn } }
    }),
    accountInformation: (who: string) => { const q = { exclude: () => q, ...call('account', as => { const a = past.get(as)?.get(who); return { amount: a?.algo ?? 0n, minBalance: KEEPS * BigInt(1 + (a?.assets.size ?? 0)), round: BigInt(as) } }) }; return q },
    /** A dry run: nothing is sent, and it goes by the last block. */
    simulateTransactions: ({ txnGroups: [{ txns }] }: algosdk.modelsv2.SimulateRequest) => call('simulate', as => {
      let group: Sent[] = [], failure: { failureMessage?: string; failedAt?: number[] } = {}
      try { group = check(txns, true); apply(past.get(as) ?? now, group) } catch (e: any) { failure = { failureMessage: e.message.replace('TransactionPool.Remember: ', ''), failedAt: [e.at ?? 0] } }
      return { lastRound: BigInt(as), version: 2, txnGroups: [{ ...failure, groupUsage: BigInt(txns.length) * 1_000_000n, txnResults: group.map(t => ({ txnResult: { txn: { txn: t.txn } } })) }] }
    }),
    getAssetByID: (id: number) => call('asset', () => {
      const made = [...blocks.values()].flat().find(t => t.asset === Number(id))
      if (!made) throw missing('asset does not exist')
      const { total, decimals, unitName, assetName, assetURL, manager, freeze, clawback, defaultFrozen } = made.txn.assetConfig
      return { index: BigInt(id), params: { creator: String(made.txn.sender), total, decimals: Number(decimals ?? 0), unitName, name: assetName, url: assetURL, manager: manager && String(manager), freeze: freeze && String(freeze), clawback: clawback && String(clawback), defaultFrozen } }
    }),
    accountAssetInformation: (who: string, id: number) => call('holding', as => {
      const amount = past.get(as)?.get(who)?.assets.get(Number(id))
      if (amount == null) throw missing('account asset info not found')
      return { round: BigInt(as), assetHolding: { amount, assetId: BigInt(id), isFrozen: false } }
    }),
    block: (r: number) => { const q = { headerOnly: () => q, ...call('block', () => ({ block: { header: { round: BigInt(r), timestamp: BigInt(timeOf(Number(r))) } } })) }; return q },
  }
  /** What an indexer beside it says. behind: so many rounds; silent: nothing. */
  const reads = { silent: false, behind: 0 }
  const indexed = (t: Sent) => ({ id: t.id, txType: t.txn.type, sender: String(t.txn.sender), confirmedRound: BigInt(t.round!), roundTime: timeOf(t.round!), createdAssetIndex: t.asset ? BigInt(t.asset) : undefined, note: t.txn.note,
    ...(t.txn.payment && { paymentTransaction: { receiver: String(t.txn.payment.receiver), amount: t.txn.payment.amount } }) })
  const read = (keep: (t: Sent) => boolean) => ({ do: async () => {
    await null
    if (reads.silent) throw new Error('timeout')
    const to = round - reads.behind
    return { currentRound: BigInt(to), transactions: [...blocks.values()].flat().filter(t => t.round! <= to && keep(t)).map(indexed) }
  } })
  /** What a wallet holds, as the indexer lists it: `limit` at a time. */
  const lookupAccountAssets = (who: string) => {
    let most = 100, from = 0
    const q: any = { limit: (n: number) => { most = n; return q }, nextToken: (t: string) => { from = Number(t); return q }, do: async () => {
      await null
      if (reads.silent) throw new Error('timeout')
      const account = past.get(round - reads.behind)?.get(who)
      if (!account) throw missing('no accounts found')
      const all = [...account.assets].map(([assetId, amount]) => ({ assetId: BigInt(assetId), amount })), assets = all.slice(from, from + most)
      return { assets, currentRound: BigInt(round - reads.behind), ...(from + most < all.length && { nextToken: String(from + most) }) }
    } }
    return q
  }
  const indexer = { reads, lookupAccountAssets, searchForTransactions: () => ({ txid: (id: string) => read(t => t.id === id) }), lookupTransactionByID: (id: string) => ({ do: async () => {
    const { transactions: [transaction] } = await read(t => t.id === id).do()
    if (!transaction) throw missing('no transaction found')
    return { transaction }
  } }) }
  return { node, mood, indexer }
}
