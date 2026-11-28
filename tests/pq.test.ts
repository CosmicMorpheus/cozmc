/* Post-quantum (Pera Quantum) accounts: fees and learning an account's type from its signature. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import algosdk from 'algosdk'
import { generateKey, signCompressed } from 'falcon-1024'
import { QuantumFeeError, checkQuantumSignatures, envelopeOf, feeParams, feeText, fitQuantumFees, isQuantum, raiseToRequired, setQuantum, simulateWithFees, simulationTxn, txnFeeMicro } from '../src/lib/pq'

const sp: algosdk.SuggestedParams = {
  flatFee: false, fee: 0n, minFee: 1000n, firstValid: 1000n, lastValid: 2000n,
  genesisID: 'mainnet-v1.0', genesisHash: algosdk.base64ToBytes('wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='),
}
const ed = algosdk.generateAccount()

function falconAccount(sendingAddress?: algosdk.Address) {
  const { publicKey, privateKey } = generateKey()
  return Object.assign(algosdk.addressWithSignersFromRawFalcon1024Signer({
    falcon1024PublicKey: publicKey,
    falcon1024Signer: async (bytes: Uint8Array) => signCompressed(privateKey, bytes),
  }, sendingAddress), { publicKey })
}

/** A quantum account the wallet has described (its empty signature): known type and Falcon key. */
function knownQuantum(sendingAddress?: algosdk.Address) {
  const falcon = falconAccount(sendingAddress)
  const { salt } = algosdk.addressFromPQKey(algosdk.FALCON_1024_SCHEME, falcon.publicKey)
  const who = (sendingAddress ?? falcon.address).toString()
  setQuantum(who, true, envelopeOf({ sch: algosdk.FALCON_1024_SCHEME, slt: salt, pk: falcon.publicKey }))
  return { falcon, who }
}

/** A stand-in algod whose simulation reports `usage` (millionths of a minimum fee) for any group. */
function fakeAlgod(usage: (txns: algosdk.SignedTransaction[]) => number | undefined) {
  const calls: algosdk.SignedTransaction[][] = []
  const algod = {
    getTransactionParams: () => ({ do: async () => sp }),
    simulateTransactions: (req: algosdk.modelsv2.SimulateRequest) => ({
      do: async () => {
        const txns = req.txnGroups[0].txns
        calls.push(txns)
        return { txnGroups: [{ groupUsage: usage(txns), txnResults: [] }] }
      },
    }),
  } as unknown as algosdk.Algodv2
  return { algod, calls }
}
const note = (sender: string, params = sp) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender, receiver: sender, amount: 0, suggestedParams: params })

test('ordinary accounts keep the network’s own fee; app calls cover their inner transactions', () => {
  const who = ed.addr.toString()
  assert.equal(feeParams(sp, who), sp)
  assert.equal(note(who, feeParams(sp, who)).fee, 1000n)
  assert.equal(feeParams(sp, who, 3).fee, 4000n)
  assert.equal(feeText(who), '0.001')
})

test('a quantum account pays 3 minimum fees per transaction (consensus v42), plus any inner transactions', () => {
  const who = falconAccount().address.toString()
  setQuantum(who, true)
  assert.ok(isQuantum(who))
  assert.equal(note(who, feeParams(sp, who)).fee, 3000n)
  assert.equal(feeParams(sp, who, 3).fee, 6000n)
  assert.equal(feeParams({ ...sp, minFee: 2000n }, who).fee, 6000n, 'follows a raised minimum fee')
  assert.equal(txnFeeMicro(who), 3000)
  assert.equal(feeText(who), '0.003')
  assert.equal(feeText(who, 3, 3), '0.012')
  // under congestion the network charges per byte, and a Falcon transaction is about 3.3 KB
  assert.ok(Number(feeParams({ ...sp, fee: 10n }, who).fee) >= 33_000)
  setQuantum(who, false)
  assert.equal(feeParams(sp, who), sp)
})

test('a Falcon signature from an account not known to be quantum is caught before sending, then the rebuilt group passes', async () => {
  const falcon = falconAccount()
  const who = falcon.address.toString()
  assert.ok(!isQuantum(who))
  const [first] = await falcon.txnSigner([note(who)], [0])
  assert.ok(algosdk.decodeSignedTransaction(first).pqsig, 'algosdk signs with a pqsig')
  assert.throws(() => checkQuantumSignatures([first]), QuantumFeeError)
  assert.ok(isQuantum(who), 'the account is remembered')

  const rebuilt = note(who, feeParams(sp, who))
  assert.equal(rebuilt.fee, 3000n)
  const second = await falcon.txnSigner([rebuilt], [0])
  assert.doesNotThrow(() => checkQuantumSignatures(second))
})

test('an ed25519 signature marks the account ordinary again (rekeyed back, say)', () => {
  const who = ed.addr.toString()
  setQuantum(who, true)
  checkQuantumSignatures([note(who).signTxn(ed.sk)])
  assert.ok(!isQuantum(who))
})

test('a quantum account is simulated with its Falcon envelope and empty signature bytes, naming its key when rekeyed', () => {
  const { falcon, who } = knownQuantum()
  const stxn = simulationTxn(note(who))
  assert.deepEqual(stxn.pqsig?.pk, falcon.publicKey)
  assert.equal(stxn.pqsig?.sig.length, 0, 'no real signature is made or needed')
  assert.equal(stxn.sgnr, undefined)

  const old = algosdk.generateAccount().addr
  const rekeyed = knownQuantum(old)
  const signedBy = simulationTxn(note(rekeyed.who)).sgnr?.toString()
  assert.equal(rekeyed.falcon.address.toString(), old.toString(), 'the account keeps its old address')
  const keyAddress = algosdk.addressFromPQKey(algosdk.FALCON_1024_SCHEME, rekeyed.falcon.publicKey).address.toString()
  assert.equal(signedBy, keyAddress, 'the simulator needs the Falcon key’s own address as signer')

  // ordinary accounts are simulated as before
  assert.equal(simulationTxn(note(ed.addr.toString())).pqsig, undefined)
})

test('fees rise to what the network asks for, and never go below the 0.003 floor', () => {
  const { who } = knownQuantum()
  const one = [note(who, feeParams(sp, who))]
  assert.equal(raiseToRequired(one, { groupUsage: 3_000_000 }, sp), false)
  assert.equal(one[0].fee, 3000n)
  assert.equal(raiseToRequired(one, { groupUsage: 1_400_000 }, sp), false, 'a cheaper future rule never lowers the fee')
  assert.equal(one[0].fee, 3000n)
  assert.equal(raiseToRequired(one, { groupUsage: 4_500_000 }, sp), true, 'a dearer rule raises it')
  assert.equal(one[0].fee, 4500n)
  assert.equal(raiseToRequired(one, {}, sp), false, 'a node that doesn’t report usage leaves it alone')

  // in a group the difference goes on the last transaction the quantum account signs, and the group id follows
  const group = [note(who, feeParams(sp, who)), note(ed.addr.toString())]
  algosdk.assignGroupID(group)
  const before = algosdk.bytesToBase64(group[0].group!)
  assert.equal(raiseToRequired(group, { groupUsage: 5_000_000 }, sp), true)
  assert.deepEqual(group.map(t => t.fee), [4000n, 1000n])
  assert.notEqual(algosdk.bytesToBase64(group[0].group!), before)
  assert.deepEqual(group[0].group, group[1].group)
})

test('fitQuantumFees asks the network only for quantum accounts, and a failed check keeps the static fee', async () => {
  const { who } = knownQuantum()
  const dear = fakeAlgod(() => 6_000_000)
  const [t] = await fitQuantumFees(dear.algod, [note(who, feeParams(sp, who))])
  assert.equal(t.fee, 6000n)
  assert.equal(dear.calls.length, 1)
  assert.ok(dear.calls[0][0].pqsig, 'simulated with the Falcon envelope')

  const ordinary = fakeAlgod(() => { throw new Error('should not be asked') })
  const [plain] = await fitQuantumFees(ordinary.algod, [note(ed.addr.toString())])
  assert.equal(plain.fee, 1000n)
  assert.equal(ordinary.calls.length, 0)

  const down = { getTransactionParams: () => ({ do: async () => sp }), simulateTransactions: () => ({ do: async () => { throw new Error('node down') } }) } as unknown as algosdk.Algodv2
  const [kept] = await fitQuantumFees(down, [note(who, feeParams(sp, who))])
  assert.equal(kept.fee, 3000n)
})

test('simulateWithFees re-checks a group after raising its fees; ordinary groups are simulated once', async () => {
  const { who } = knownQuantum()
  let paidInLastCall = 0n
  const net = fakeAlgod(txns => { paidInLastCall = txns.reduce((s, t) => s + t.txn.fee, 0n); return 7_000_000 })
  const group = [note(who, feeParams(sp, who)), note(who, feeParams(sp, who))]
  algosdk.assignGroupID(group)
  await simulateWithFees(net.algod, group, sp)
  assert.equal(net.calls.length, 2)
  assert.equal(paidInLastCall, 7000n, 'the second simulation sees the raised fees')

  const plain = fakeAlgod(() => 1_000_000)
  await simulateWithFees(plain.algod, [note(ed.addr.toString())], sp)
  assert.equal(plain.calls.length, 1)
})

test('a Falcon signature teaches the site the account’s key, so its next group can be checked against the network', async () => {
  const falcon = falconAccount()
  const who = falcon.address.toString()
  const [signed] = await falcon.txnSigner([note(who)], [0])
  assert.throws(() => checkQuantumSignatures([signed]), QuantumFeeError)
  assert.deepEqual(simulationTxn(note(who)).pqsig?.pk, falcon.publicKey)
})
