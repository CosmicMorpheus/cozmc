/* A simulated Algorand node for the mint tests (tests/starprint-mint.test.ts, tests/card-mint.test.ts): transactions
   confirm a few rounds after they're sent, with an indexer over the same pool. */
import algosdk from 'algosdk'

let assetBase = 7000
/** "There is no such thing", as the real node and indexer say it: HTTP 404. Any other failure is no answer at all. */
export const notFound = (what: string) => Object.assign(new Error(`Network request error. Received status 404 (Not Found): ${what}`), { status: 404 })
/** A TestNet node in memory: transactions confirm a few rounds after they're sent, unless told otherwise. */
export function fakeNode({ lose = 0, dropAnswer = 0, balance = 25_000_000 } = {}) {
  let round = 1000
  const pool = new Map(), created: number[] = [], holdings = new Map<string, number>()   // `${address}:${asset}` -> amount
  const forgotten = new Set<string>()                       // ids the node no longer remembers: only the indexer has them
  const key = (who: string, asset: number) => `${who}:${asset}`
  let nextAsset = (assetBase += 1000), losing = lose, dropping = dropAnswer, behind = 0
  const read = () => round - behind                         // how far the indexer has read
  const call = (fn: () => any) => ({ do: async () => fn() })
  const tick = () => {
    round++
    for (const [, t] of pool) if (!t.confirmedRound && round >= t.sentAt + 2 && round <= t.lastValid) { t.confirmedRound = round; if (t.txn.type === 'acfg') { t.assetIndex = nextAsset++; created.push(t.assetIndex); holdings.set(key(String(t.txn.sender), t.assetIndex), 1) }
      if (t.txn.type === 'axfer') {
        const x = t.txn.assetTransfer, asset = Number(x.assetIndex), from = String(t.txn.sender), to = String(x.receiver), n = Number(x.amount)
        if (n === 0 && from === to) { if (!holdings.has(key(to, asset))) holdings.set(key(to, asset), 0) }
        else if ((holdings.get(key(from, asset)) ?? 0) >= n && holdings.has(key(to, asset))) { holdings.set(key(from, asset), holdings.get(key(from, asset))! - n); holdings.set(key(to, asset), holdings.get(key(to, asset))! + n) }
      }
    }
  }
  return {
    created, pool,
    advance: (n: number) => { for (let i = 0; i < n; i++) tick() },
    /** the node drops what it has seen so far from its memory, as a real one does after about 1,000 rounds */
    forget: () => { for (const id of pool.keys()) forgotten.add(id) },
    /** the indexer falls this many blocks behind the node: what confirmed since then it doesn't have yet */
    lag: (blocks: number) => { behind = blocks },
    fund: (who: string, asset: number, amount: number) => holdings.set(key(who, asset), amount),
    getTransactionParams: () => call(() => ({ fee: 0n, minFee: 1000n, flatFee: false, firstValid: BigInt(round), lastValid: BigInt(round + 1000), genesisID: 'testnet-v1.0', genesisHash: new Uint8Array(32) })),
    sendRawTransaction: (raw: Uint8Array) => call(() => {
      if (losing > 0) { losing--; throw new Error('network timeout') }               // never reached the node
      const s = algosdk.decodeSignedTransaction(raw), id = s.txn.txID()
      if (!pool.has(id)) pool.set(id, { sentAt: round, lastValid: Number(s.txn.lastValid), txn: s.txn })
      if (dropping > 0) { dropping--; throw new Error('socket hang up') }            // reached it; the answer was lost
      return { txid: id }
    }),
    pendingTransactionInformation: (id: string) => call(() => {
      const t = pool.get(id)
      if (!t || forgotten.has(id)) throw notFound('txn not found')
      return { confirmedRound: t.confirmedRound ? BigInt(t.confirmedRound) : undefined, assetIndex: t.assetIndex ? BigInt(t.assetIndex) : undefined, poolError: '', txn: { txn: t.txn } }
    }),
    status: () => call(() => ({ lastRound: BigInt(round) })),
    statusAfterBlock: (r: number | bigint) => call(() => { tick(); return { lastRound: BigInt(Math.max(Number(r) + 1, round)) } }),
    accountInformation: () => { const q = { exclude: () => q, ...call(() => ({ amount: BigInt(balance), minBalance: 100_000n })) }; return q },
    accountAssetInformation: (who: string, asset: number) => call(() => {
      if (!holdings.has(key(who, asset))) throw notFound('account asset info not found')
      return { assetHolding: { amount: BigInt(holdings.get(key(who, asset))!) } }
    }),
    /** an indexer over the same pool; each answer says how far it had read (currentRound): as far as the node, or less (lag) */
    indexer: {
      lookupTransactionByID: (id: string) => ({ do: async () => {
        const t = pool.get(id)
        if (!t?.confirmedRound || t.confirmedRound > read()) throw notFound(`no transaction found for transaction id: ${id}`)
        return { currentRound: BigInt(read()), transaction: indexed(t) }
      } }),
      searchForTransactions: () => {
        let who = '', at = 0, type = '', prefix = '', only = ''
        const q = { address: (a: string) => { who = a; return q }, round: (r: number) => { at = r; return q }, addressRole: () => q, txid: (id: string) => { only = id; return q },
          txType: (x: string) => { type = x; return q }, notePrefix: (b: Uint8Array) => { prefix = Buffer.from(b).toString(); return q }, do: async () => ({
          currentRound: BigInt(read()),
          transactions: [...pool.values()].filter(t => t.confirmedRound && t.confirmedRound <= read() && (!at || t.confirmedRound === at) && (only ? t.txn.txID() === only : String(t.txn.sender) === who)
            && (!type || t.txn.type === type) && Buffer.from(t.txn.note ?? []).toString().startsWith(prefix)).map(indexed) }) }
        return q
      },
    },
  }
}
/** A confirmed transaction as the indexer tells it. */
const indexed = (t: any) => ({
  id: t.txn.txID(), confirmedRound: BigInt(t.confirmedRound), note: t.txn.note, txType: t.txn.type, sender: String(t.txn.sender), group: t.txn.group,
  ...(t.assetIndex ? { createdAssetIndex: BigInt(t.assetIndex) } : {}),
  paymentTransaction: t.txn.payment ? { receiver: String(t.txn.payment.receiver), amount: t.txn.payment.amount } : undefined,
  assetTransferTransaction: t.txn.assetTransfer ? { assetId: t.txn.assetTransfer.assetIndex, receiver: String(t.txn.assetTransfer.receiver), amount: t.txn.assetTransfer.amount } : undefined,
})
/** An indexer that has nothing and doesn't say how far it has read: it can't prove that any transaction never happened. */
export const noIndexer = {
  lookupTransactionByID: (id = '') => ({ do: async () => { throw notFound(`no transaction found for transaction id: ${id}`) } }),
  searchForTransactions: () => { const q: any = { do: async () => ({ transactions: [] }) }; for (const by of ['address', 'round', 'addressRole', 'txid', 'txType', 'notePrefix']) q[by] = () => q; return q },
}
