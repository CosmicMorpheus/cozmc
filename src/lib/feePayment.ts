/* What the two mint panels share about the fee payments they send (a Starprint's, src/cozmling/account/StarprintMint.tsx, and a
   player card's, src/cards/CardMint.tsx). Each panel remembers a payment's id just before it is sent, and keeps it until the
   server has taken it, so nobody is asked to pay twice: not when the answer to the sending is lost, nor after a reload. It
   lets go of one in two cases only: the network turned it down (refusedByNetwork, errors.ts), or it can never arrive. */
import type algosdk from 'algosdk'
import { INDEXER } from '../config'

const INDEXERS = { testnet: 'https://testnet-idx.algonode.cloud', mainnet: INDEXER }
/** The longest a transaction can wait to be confirmed, in rounds: the network takes none with a longer window (about 47 minutes). */
export const LONGEST_WINDOW = 1000

/** A payment the server can't find: can it never arrive any more? Only when its window has closed (its last valid round is
    past) AND an indexer that has read past that window doesn't have it. Anything less (still in its window; the node or the
    indexer down, refusing or behind) is no: then it is waited for, never paid again. */
export async function neverArrives(algod: algosdk.Algodv2, net: 'testnet' | 'mainnet', { txid, lastValid }: { txid: string; lastValid: number }) {
  try {
    if (!(Number((await algod.status().do()).lastRound) > lastValid)) return false
    const answer = await fetch(`${INDEXERS[net]}/v2/transactions?txid=${txid}`, { cache: 'no-store' })
    const found = answer.ok ? await answer.json() as { 'current-round'?: number; transactions?: unknown[] } : null
    return Array.isArray(found?.transactions) && !found.transactions.length && Number(found['current-round']) > lastValid
  } catch { return false }
}

/* Only what was asked of the wallet last counts. A phone may answer a request much later, when the page has started again, or
   when the visitor has left the panel, come back and pressed its button again: what is approved then is never sent, so
   approving both can't pay twice. Every press takes a turn, on whichever panel; the newest one counts. */
let newest = 0
export const takeTurn = () => ++newest
export const isNewest = (turn: number) => turn === newest
/** Did the wallet sign what it was asked to? One approval can answer two open requests (Lute has one window for both), with the
    older one's transactions: those aren't sent. (A signature that can't be read here is left to the network to judge.) */
export const asAsked = (sdk: typeof algosdk, signed: Uint8Array[], txns: algosdk.Transaction[]) =>
  signed.every((s, i) => { try { return sdk.decodeSignedTransaction(s).txn.txID() === txns[i].txID() } catch { return true } })

/** Runs `task` while no other tab of this browser runs one for the same mint. Tabs share what is remembered, but one may read it
    a moment before another's change arrives: so whoever looks whether something has been paid, and then remembers and sends a
    payment, does all of it in here. (Without the browser's locks, or if it won't give one, it runs all the same.) */
export async function oneTabAtATime<T>(mint: string, task: () => Promise<T>): Promise<T> {
  let running: Promise<T> | null = null
  const run = () => (running ??= task())
  try { return await (navigator.locks ? navigator.locks.request(`cozmc-fee:${mint}`, run) : run()) } catch (error) {
    if (running) throw error
    return run()
  }
}

/** What the wallet signed for a payment, kept beside its id for as long as that is (null: no longer). All it can do is make
    that one payment. */
const signedKey = (txid: string) => `cozmc-fee-signed:${txid}`
export function keepSigned(txid: string, txns: Uint8Array[] | null) {
  try {
    if (txns) localStorage.setItem(signedKey(txid), JSON.stringify(txns.map(t => btoa(String.fromCharCode(...t)))))
    else localStorage.removeItem(signedKey(txid))
  } catch { /* private window */ }
}
/** Sends a payment again that may never have reached the network: the very same transactions, which it takes once at most. */
export async function sendAgain(algod: algosdk.Algodv2, txid: string) {
  try {
    const txns: string[] = JSON.parse(localStorage.getItem(signedKey(txid)) ?? '[]')
    if (txns.length) await algod.sendRawTransaction(txns.map(t => Uint8Array.from(atob(t), c => c.charCodeAt(0)))).do()
  } catch { /* it has them already, or can't take them any more */ }
}
