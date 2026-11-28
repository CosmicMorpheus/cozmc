/* Post-quantum (Pera Quantum) accounts: fees and learning an account's type from its signature. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import algosdk from 'algosdk'
import { generateKey, signCompressed } from 'falcon-1024'
import { QuantumFeeError, checkQuantumSignatures, feeParams, feeText, isQuantum, setQuantum, txnFeeMicro } from '../src/lib/pq'

const sp: algosdk.SuggestedParams = {
  flatFee: false, fee: 0n, minFee: 1000n, firstValid: 1000n, lastValid: 2000n,
  genesisID: 'mainnet-v1.0', genesisHash: algosdk.base64ToBytes('wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='),
}
const ed = algosdk.generateAccount()

function falconAccount() {
  const { publicKey, privateKey } = generateKey()
  return algosdk.addressWithSignersFromRawFalcon1024Signer({
    falcon1024PublicKey: publicKey,
    falcon1024Signer: async (bytes: Uint8Array) => signCompressed(privateKey, bytes),
  })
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
