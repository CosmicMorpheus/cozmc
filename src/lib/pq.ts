/* Post-quantum ("quantum") accounts.

   Pera's Quantum Accounts sign with Falcon-1024 instead of ed25519: either a new Falcon account, or an
   old address rekeyed to a Falcon key (same address, new signer). Since consensus v42 the network
   charges a Falcon-signed transaction the base fee plus 2 × the base fee (0.003 ALGO today, against
   0.001 for ed25519), so a transaction built with the usual minimum fee is rejected.

   The wallet tells us which accounts are quantum: on connect, Pera (and Lute) hand use-wallet each
   account's "empty signature", whose shape (sig / msig / lsig / pqsig) is the account type.
   wallets.ts feeds that in here, and fitQuantumFees asks the network (by simulation) what a group from
   such an account must pay, so the fee follows the network's rules. Wallets that don't say yet (older Pera, Pera Web) are caught after
   signing instead: if a signature comes back as Falcon for an account we thought was ed25519, nothing
   is sent, the account is remembered, and the player taps once more to sign with the right fee. */
import algosdk from 'algosdk'

/** A Falcon-1024 transaction pays 3 minimum fees: the base fee plus a 2 × base-fee signature contribution. */
export const FALCON_FEE_FACTOR = 3n
/** Under congestion the network charges per byte. A Falcon signature (~1.2 KB) plus its public key
    (1,793 bytes) and the transaction itself come to about 3.3 KB. */
const FALCON_TXN_BYTES = 3300n

/** What a quantum account signs with, minus the signature itself: enough for the network to price a
    transaction from it in a simulation (an "empty signature", in use-wallet's words). */
export interface PQEnvelope { sch: Uint8Array; slt: number; pk: Uint8Array; sgnr?: string }
type Stored = { sch: string; slt: number; pk: string; sgnr?: string } | null

const KEY = 'cozmc:quantum-accounts'
/** Quantum accounts we know of, with their envelope when we have it. */
const quantum = new Map<string, PQEnvelope | null>(load())

function load(): [string, PQEnvelope | null][] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (Array.isArray(v)) return v.filter((a): a is string => typeof a === 'string').map(a => [a, null])
    if (!v || typeof v !== 'object') return []
    return Object.entries(v as Record<string, Stored>).map(([address, e]) => [address, e && typeof e.pk === 'string' && typeof e.sch === 'string'
      ? { sch: algosdk.base64ToBytes(e.sch), slt: Number(e.slt), pk: algosdk.base64ToBytes(e.pk), ...(e.sgnr ? { sgnr: e.sgnr } : {}) }
      : null])
  } catch { return [] }
}
function save() {
  const out: Record<string, Stored> = {}
  for (const [address, e] of quantum) {
    out[address] = e ? { sch: algosdk.bytesToBase64(e.sch), slt: e.slt, pk: algosdk.bytesToBase64(e.pk), ...(e.sgnr ? { sgnr: e.sgnr } : {}) } : null
  }
  try { localStorage.setItem(KEY, JSON.stringify(out)) } catch { /* this visit still knows */ }
}

export const isQuantum = (address: string | null | undefined) => !!address && quantum.has(address)

/** Record what a wallet (or a signature) says about an account, with its envelope when known. */
export function setQuantum(address: string, yes: boolean, envelope?: PQEnvelope) {
  if (!yes) {
    if (quantum.delete(address)) save()
    return
  }
  const known = quantum.get(address)
  if (quantum.has(address) && (!envelope || (known && algosdk.bytesToBase64(known.pk) === algosdk.bytesToBase64(envelope.pk) && known.sgnr === envelope.sgnr))) return
  quantum.set(address, envelope ?? known ?? null)
  save()
}

/** The envelope to simulate a quantum account's transaction with, from a signed or empty pqsig. */
export function envelopeOf(pqsig: { sch: Uint8Array; slt: number; pk: Uint8Array }, sgnr?: algosdk.Address | string): PQEnvelope {
  return { sch: pqsig.sch, slt: pqsig.slt, pk: pqsig.pk, ...(sgnr ? { sgnr: sgnr.toString() } : {}) }
}

/* The address a Falcon key controls. For an old address rekeyed to a Falcon key it differs from the
   sender, and the transaction must name it as its signer ("sgnr"): the simulator won't fill it in. */
function keyAddress(e: PQEnvelope) {
  try { return algosdk.addressFromPQKey(e.sch, e.pk).address.toString() } catch { return e.sgnr }
}

/**
 * How to present `txn` to the simulator. A quantum sender gets its Falcon envelope with empty signature
 * bytes, so the network charges the post-quantum fee just as it will for the signed transaction. Anyone
 * else gets no signature; `signer` is a rekeyed account's real signer.
 */
export function simulationTxn(txn: algosdk.Transaction, signer: string | null = null) {
  const sender = txn.sender.toString()
  const e = quantum.get(sender)
  if (e) {
    const authorizer = keyAddress(e) ?? sender
    return new algosdk.SignedTransaction({
      txn, pqsig: { sch: e.sch, slt: e.slt, pk: e.pk, sig: new Uint8Array() },
      sgnr: authorizer !== sender ? algosdk.Address.fromString(authorizer) : undefined,
    })
  }
  return new algosdk.SignedTransaction({ txn, sgnr: signer ? algosdk.Address.fromString(signer) : undefined })
}

/** Simulate a group the way it will be signed (see simulationTxn); unsigned, nothing is sent. signed: the transactions at its end that
    somebody else has signed already, as they are. */
export async function simulateGroup(algod: algosdk.Algodv2, txns: algosdk.Transaction[], signer: string | null = null, signed: algosdk.SignedTransaction[] = []) {
  const req = new algosdk.modelsv2.SimulateRequest({
    txnGroups: [new algosdk.modelsv2.SimulateRequestTransactionGroup({ txns: [...txns.map(t => simulationTxn(t, signer)), ...signed] })],
    allowEmptySignatures: true, fixSigners: true,
  })
  return (await algod.simulateTransactions(req).do()).txnGroups[0]
}

/**
 * Raise a group's fees to what the network says it needs, if that is more than it pays. Simulation
 * reports the group's fee usage in millionths of a minimum fee, counting the Falcon surcharge for each
 * quantum signature and every inner transaction. So if the network ever prices Falcon signatures higher
 * than FALCON_FEE_FACTOR, transactions still go through. Fees are pooled across a group, so the
 * difference goes on the last transaction the quantum account signs. Fees are never lowered: the
 * static estimate stays the floor. Returns true if any fee changed (and the group id with it).
 */
export function raiseToRequired(txns: algosdk.Transaction[], result: { groupUsage?: number | bigint }, sp: algosdk.SuggestedParams) {
  // a group that pays too little still reports its usage (with "fees ... less than ..." as its failure)
  if (result.groupUsage == null) return false
  const min = minFeeOf(sp)
  const required = (BigInt(result.groupUsage) * min + 999_999n) / 1_000_000n
  const paid = txns.reduce((sum, t) => sum + t.fee, 0n)
  const payer = [...txns].reverse().find(t => isQuantum(t.sender.toString()))
  if (required <= paid || !payer) return false
  payer.fee += required - paid
  if (txns.length > 1) {
    for (const t of txns) t.group = undefined
    algosdk.assignGroupID(txns)
  }
  return true
}

/**
 * Simulate a group, and if a quantum account signs it, first bring its fees up to what the network
 * asks for (then simulate again, so the result describes the group as it will be signed). Ordinary
 * accounts get exactly one simulation, as before.
 */
export async function simulateWithFees(algod: algosdk.Algodv2, txns: algosdk.Transaction[], sp: algosdk.SuggestedParams, signer: string | null = null) {
  const result = await simulateGroup(algod, txns, signer)
  if (!txns.some(t => isQuantum(t.sender.toString())) || !raiseToRequired(txns, result, sp)) return result
  return simulateGroup(algod, txns, signer)
}

/**
 * For groups a quantum account signs: check the fees against the network before the wallet sees them.
 * Ordinary accounts skip this (no extra request). If the simulation can't be run, the static Falcon fee
 * from feeParams stands.
 */
export async function fitQuantumFees(algod: algosdk.Algodv2, txns: algosdk.Transaction[], sp?: algosdk.SuggestedParams) {
  if (!txns.some(t => isQuantum(t.sender.toString()))) return txns
  try {
    const [params, result] = await Promise.all([sp ?? algod.getTransactionParams().do(), simulateGroup(algod, txns)])
    raiseToRequired(txns, result, params)
  } catch { /* the static fee stands */ }
  return txns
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
      setQuantum(sender, true, envelopeOf(stxn.pqsig, stxn.sgnr))
    } else if (stxn.sig || stxn.msig) {   // a logic sig says nothing about the account's key
      setQuantum(sender, false)
    }
  }
  if (underpaid) throw new QuantumFeeError()
}
