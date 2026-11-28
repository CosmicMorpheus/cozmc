/* Post-quantum ("quantum") accounts.

   Pera's Quantum Accounts sign with Falcon-1024 instead of ed25519: either a new Falcon account, or an
   old address rekeyed to a Falcon key (same address, new signer). Since consensus v42 the network
   charges a Falcon-signed transaction the base fee plus 2 × the base fee (0.003 ALGO today, against
   0.001 for ed25519), so a transaction built with the usual minimum fee is rejected.

   The wallet tells us which accounts are quantum: on connect, Pera (and Lute) hand use-wallet each
   account's "empty signature", whose shape (sig / msig / lsig / pqsig) is the account type.
   wallets.ts feeds that in here. Wallets that don't say yet (older Pera, Pera Web) are caught after
   signing instead: if a signature comes back as Falcon for an account we thought was ed25519, nothing
   is sent, the account is remembered, and the player taps once more to sign with the right fee. */
import algosdk from 'algosdk'

/** A Falcon-1024 transaction pays 3 minimum fees: the base fee plus a 2 × base-fee signature contribution. */
export const FALCON_FEE_FACTOR = 3n
/** Under congestion the network charges per byte. A Falcon signature (~1.2 KB) plus its public key
    (1,793 bytes) and the transaction itself come to about 3.3 KB. */
const FALCON_TXN_BYTES = 3300n

const KEY = 'cozmc:quantum-accounts'
const quantum = new Set<string>(load())

function load(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((a): a is string => typeof a === 'string') : []
  } catch { return [] }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify([...quantum])) } catch { /* this visit still knows */ }
}

export const isQuantum = (address: string | null | undefined) => !!address && quantum.has(address)

/** Record what a wallet (or a signature) says about an account. */
export function setQuantum(address: string, yes: boolean) {
  if (quantum.has(address) === yes) return
  if (yes) quantum.add(address); else quantum.delete(address)
  save()
}

/** The network's minimum fee per transaction, never below 0.001 ALGO. */
export const minFeeOf = (sp: algosdk.SuggestedParams) => {
  const min = BigInt(sp.minFee ?? 0)
  return min > 1000n ? min : 1000n
}

/** What one transaction from `address` costs at the minimum, in microALGO. */
export const txnFeeMicro = (address: string | null | undefined, sp?: algosdk.SuggestedParams) =>
  Number((sp ? minFeeOf(sp) : 1000n) * (isQuantum(address) ? FALCON_FEE_FACTOR : 1n))

/** The network fee for `n` transactions from `address` that trigger `inner` inner transactions, as shown to
    people ("0.001", "0.003"). Inner transactions are signed by apps, so they cost the plain minimum. */
export const feeText = (address: string | null | undefined, n = 1, inner = 0) =>
  ((txnFeeMicro(address) * n + 1000 * inner) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })

/**
 * Suggested params for a transaction `sender` signs: enough fee for itself plus `inner` inner
 * transactions it triggers, including the Falcon surcharge when `sender` is a quantum account.
 * A plain ed25519 transaction with no inner transactions keeps the network's own fee rules.
 */
export function feeParams(sp: algosdk.SuggestedParams, sender: string, inner = 0): algosdk.SuggestedParams {
  const pq = isQuantum(sender)
  if (!pq && inner === 0) return sp
  const min = minFeeOf(sp)
  let fee = min * ((pq ? FALCON_FEE_FACTOR : 1n) + BigInt(inner))
  const perByte = sp.flatFee ? 0n : BigInt(sp.fee ?? 0)
  if (pq && perByte > 0n) {
    const congested = perByte * FALCON_TXN_BYTES + min * BigInt(inner)
    if (congested > fee) fee = congested
  }
  return { ...sp, fee, flatFee: true }
}

export class QuantumFeeError extends Error {
  constructor() {
    super(`Quantum account: each transaction needs a ${Number(FALCON_FEE_FACTOR) / 1000} ALGO network fee. Nothing was sent. Try again to sign with that fee.`)
    this.name = 'QuantumFeeError'
  }
}

/**
 * Run on what the wallet signed, before sending it. Learns each sender's account type from its
 * signature. If an account turns out to be quantum and the group was built without the Falcon fee,
 * throws QuantumFeeError (the network would reject the group anyway), so the caller can rebuild.
 */
export function checkQuantumSignatures(signed: Uint8Array[]) {
  let underpaid = false
  for (const bytes of signed) {
    let stxn: algosdk.SignedTransaction
    try { stxn = algosdk.decodeSignedTransaction(bytes) } catch { continue }
    const sender = stxn.txn.sender.toString()
    if (stxn.pqsig) {
      if (!isQuantum(sender)) underpaid = true
      setQuantum(sender, true)
    } else if (stxn.sig || stxn.msig) {   // a logic sig says nothing about the account's key
      setQuantum(sender, false)
    }
  }
  if (underpaid) throw new QuantumFeeError()
}
