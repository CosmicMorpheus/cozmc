/* A simulated Algorand node for the mint tests (tests/starprint-mint.test.ts, tests/card-mint.test.ts): transactions
   confirm a few rounds after they're sent, with an indexer over the same pool. */
import algosdk from 'algosdk'

let assetBase = 7000
/** A TestNet node in memory: transactions confirm a few rounds after they're sent, unless told otherwise. */
export function fakeNode({ lose = 0, dropAnswer = 0, balance = 25_000_000 } = {}) {
  let round = 1000
  const pool = new Map(), created: number[] = [], holdings = new Map<string, number>()   // `${address}:${asset}` -> amount
  const key = (who: string, asset: number) => `${who}:${asset}`
  let nextAsset = (assetBase += 1000), losing = lose, dropping = dropAnswer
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
      if (!t) throw new Error('not found')
      return { confirmedRound: t.confirmedRound ? BigInt(t.confirmedRound) : undefined, assetIndex: t.assetIndex ? BigInt(t.assetIndex) : undefined, poolError: '', txn: { txn: t.txn } }
    }),
    status: () => call(() => ({ lastRound: BigInt(round) })),
    statusAfterBlock: (r: number | bigint) => call(() => { tick(); return { lastRound: BigInt(Math.max(Number(r) + 1, round)) } }),
    accountInformation: () => call(() => ({ amount: BigInt(balance), minBalance: 100_000n })),
    accountAssetInformation: (who: string, asset: number) => call(() => {
      if (!holdings.has(key(who, asset))) throw new Error('account asset info not found')
      return { assetHolding: { amount: BigInt(holdings.get(key(who, asset))!) } }
    }),
    /** an indexer over the same pool */
    indexer: {
      lookupTransactionByID: () => ({ do: async () => { throw new Error('not found') } }),
      searchForTransactions: () => {
        let who = '', at = 0, type = '', prefix = ''
        const q = { address: (a: string) => { who = a; return q }, round: (r: number) => { at = r; return q }, addressRole: () => q,
          txType: (x: string) => { type = x; return q }, notePrefix: (b: Uint8Array) => { prefix = Buffer.from(b).toString(); return q }, do: async () => ({
          transactions: [...pool.values()].filter(t => t.confirmedRound && (!at || t.confirmedRound === at) && String(t.txn.sender) === who
            && (!type || t.txn.type === type) && Buffer.from(t.txn.note ?? []).toString().startsWith(prefix)).map(t => ({
            id: t.txn.txID(), confirmedRound: BigInt(t.confirmedRound), note: t.txn.note,
            txType: t.txn.type, sender: String(t.txn.sender), group: t.txn.group,
            assetTransferTransaction: t.txn.assetTransfer ? { assetId: t.txn.assetTransfer.assetIndex, receiver: String(t.txn.assetTransfer.receiver), amount: t.txn.assetTransfer.amount } : undefined,
          })) }) }
        return q
      },
    },
  }
}
export const noIndexer = { lookupTransactionByID: () => ({ do: async () => { throw new Error('not found') } }) }
