/* Posting a score: the review's figures, and telling a refused post from one whose result is unknown. And what a wallet
   short of ALGO is told, for a score and for the mint fees paid by the same group. */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import algosdk from 'algosdk'
import { algoSum, atLeast, postCosts } from '../src/lib/postCost'
import { declined, refusedByNetwork } from '../src/lib/errors'
import { feeParams, setQuantum } from '../src/lib/pq'

test('the review adds the payment and fees exactly, and keeps the opt-in hold out of the cost', () => {
  assert.deepEqual(postCosts({ fees: 0.006, optIn: false }), { fees: '0.006', total: '0.106', needed: '0.106' })
  assert.deepEqual(postCosts({ fees: 0.007, optIn: true }), { fees: '0.007', total: '0.107', needed: '0.207' })
  assert.deepEqual(postCosts({ fees: 0.012, optIn: false }), { fees: '0.012', total: '0.112', needed: '0.112' })
  assert.deepEqual(postCosts({ fees: 0.015, optIn: true }), { fees: '0.015', total: '0.115', needed: '0.215' })
  assert.equal(algoSum(0.1, 0.2), '0.3')                        // not 0.30000000000000004
  assert.equal(atLeast(1234.5699), '1,234.56')                  // a guaranteed minimum never rounds up
  assert.equal(atLeast(0.29), '0.29')
})

test('How to Play states the fees the score group really pays', () => {
  const sp: algosdk.SuggestedParams = {
    flatFee: false, fee: 0n, minFee: 1000n, firstValid: 1000n, lastValid: 2000n,
    genesisID: 'mainnet-v1.0', genesisHash: algosdk.base64ToBytes('wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='),
  }
  // the same transactions, in the same order and with the same fee parameters, as buildBuyAndBurnGroup
  const groupFees = (sender: string, optIn: boolean) => {
    const pay = (extra: object) => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender, receiver: sender, amount: 0, suggestedParams: feeParams(sp, sender), ...extra })
    const txns = [
      ...(optIn ? [pay({})] : []),
      pay({}),
      algosdk.makeApplicationNoOpTxnFromObject({ sender, appIndex: 1, suggestedParams: feeParams(sp, sender, 3) }),
      pay({}),
    ]
    return Number(txns.reduce((s, t) => s + t.fee, 0n)) / 1e6
  }
  const standard = algosdk.generateAccount().addr.toString()
  const falcon = algosdk.generateAccount().addr.toString()
  setQuantum(falcon, true)
  assert.deepEqual([groupFees(standard, false), groupFees(standard, true)], [0.006, 0.007])
  assert.deepEqual([groupFees(falcon, false), groupFees(falcon, true)], [0.012, 0.015])
  const guide = readFileSync('src/tabs/HowToPlay.tsx', 'utf8')
  assert.match(guide, /usually 0\.006 ALGO \(0\.007 if your wallet doesn’t hold COZMC yet\), or 0\.012 to 0\.015 ALGO from a quantum \(Falcon\) account/)
  assert.doesNotMatch(guide, /0\.01 ALGO or less/)
})

test('only a refusal from the node counts as nothing sent', () => {
  const http = (status: number, text: string) => Object.assign(new Error(`Network request error. Received status ${status} (Bad Request): ${text}`), { response: { status } })
  assert.equal(refusedByNetwork(http(400, 'TransactionPool.Remember: transaction X: overspend')), true)
  assert.equal(refusedByNetwork(http(400, 'transaction already in ledger')), false)
  assert.equal(refusedByNetwork(new Error('Transaction X was rejected with pool error: fee too small')), true)
  assert.equal(refusedByNetwork(http(429, 'too many requests')), true)      // turned away before it reached the pool
  // no answer, or a server error: the group may still confirm, so the player is sent to check first
  for (const unknown of [new Error('timed out'), new Error('Failed to fetch'), http(503, 'unavailable'), 'oops'])
    assert.equal(refusedByNetwork(unknown), false, String(unknown))
})

test('"rejected" counts as the visitor declining only when the wallet says it', () => {
  for (const wallet of ['User rejected the request', 'Transaction signing is cancelled by user.', 'User Rejected Request', 'The wallet didn’t sign everything (rejected).']) assert.equal(declined(wallet), true, wallet)
  // the network's own words about a transaction that was signed and sent
  for (const network of ['Transaction Rejected: transaction rejected by ApprovalProgram', 'Transaction Rejected: fee too small',
    'Network request error. Received status 400 (Bad Request): TransactionPool.Remember: transaction X: transaction rejected by ApprovalProgram', 'Failed to fetch']) assert.equal(declined(network), false, network)
})

test('a wallet short of ALGO reads the price of what it is paying for: a score, a Starprint or a card', async () => {
  const { buildCardFeeGroup, buildScoreGroup, buildStarprintFeeGroup } = await import('../src/lib/chain')
  const wallet = algosdk.generateAccount().addr.toString(), realFetch = globalThis.fetch
  // a stand-in node: the wallet holds COZMC, and the dry run says that its ALGO doesn't cover the group
  globalThis.fetch = (async (url: unknown) => Response.json(String(url).includes('/assets/') ? { 'asset-holding': { amount: 5 } } : {})) as typeof fetch
  const algod = {
    getTransactionParams: () => ({ do: async () => ({ fee: 0n, minFee: 1000n, flatFee: false, firstValid: 1n, lastValid: 1001n, genesisID: 'mainnet-v1.0', genesisHash: new Uint8Array(32) }) }),
    simulateTransactions: () => ({ do: async () => ({ txnGroups: [{ failureMessage: 'transaction X: overspend (account Y, tried to spend {11000})', txnResults: [] }] }) }),
  } as unknown as algosdk.Algodv2
  try {
    const ref = 'a'.repeat(24), says = (group: Promise<unknown>) => group.then(() => 'built', e => e.message)
    assert.equal(await says(buildStarprintFeeGroup(algod, wallet, 'cozmc:starprint:v1:fee:' + ref)), 'This wallet needs about 0.017 ALGO free to mint (0.01 to burn plus network fees).')
    assert.equal(await says(buildCardFeeGroup(algod, wallet, 'cozmc:card:v1:fee:' + ref)), 'This wallet needs about 0.017 ALGO free to mint (0.01 to burn plus network fees).')
    assert.equal(await says(buildScoreGroup(algod, wallet, 'moonshot', 1, 1)), 'This wallet needs about 0.107 ALGO free to post (0.1 to burn plus network fees).', 'a score as before')
  } finally { globalThis.fetch = realFetch }
})
