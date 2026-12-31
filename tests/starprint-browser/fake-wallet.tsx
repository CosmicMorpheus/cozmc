// A stand-in for @txnlab/use-wallet-react in the Starprint panel's browser test: one connected wallet. What it is asked to
// sign is recorded and then declined. If the test gives it the key of a throwaway, empty account (window.__key) it signs
// instead: at once, or, when window.__silent is set, only once the test calls the window.__approve of that request, like a
// phone nobody has looked at yet. With window.__answers set, what it signs is that request's transactions, whatever was
// asked for now (one window for two requests, as Lute has). window.__signer signs in the test itself, for the kinds of
// account this one can't (quantum). Nothing is ever sent anywhere: the test answers every request itself.
type Signable = { signTxn(key: Uint8Array): Uint8Array; toByte(): Uint8Array }
declare global { interface Window { __wallet: string | null; __signRequests: unknown[][]; __key?: number[]; __silent?: boolean; __approve?: (() => void)[]; __answers?: number; __signer?: (txns: number[][]) => Promise<number[][]>; __algod?: unknown } }
export async function signTransactions(txns: unknown[]): Promise<Uint8Array[]> {
  window.__signRequests.push(txns)
  if (window.__silent) await new Promise<void>(approve => { (window.__approve ??= []).push(approve) })
  if (window.__signer) return (await window.__signer((txns as Signable[]).map(t => [...t.toByte()]))).map(b => new Uint8Array(b))
  if (!window.__key) throw new Error('User rejected the request')
  return ((window.__answers === undefined ? txns : window.__signRequests[window.__answers]) as Signable[]).map(t => t.signTxn(new Uint8Array(window.__key!)))
}
export function useWallet() {
  return { activeAddress: window.__wallet, algodClient: window.__algod ?? null, signTransactions }
}
