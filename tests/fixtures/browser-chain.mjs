/* A stand-in for the public Algorand node and indexer in the mint panels' browser tests (tests/starprint.browser.mjs,
   tests/card-mint.browser.mjs). It takes what a page sends, confirms it in the next block and answers what a page asks;
   the test says when an answer is lost or refused, and how far the indexer has read. Nothing leaves the machine. */
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const algosdk = require('algosdk'), { decodeMulti } = require('algorand-msgpack')
const GENESIS = { testnet: ['testnet-v1.0', 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI='], mainnet: ['mainnet-v1.0', 'wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='] }
const COZMC = 3739851986, SWAP_ANSWER = Buffer.from('151f7c75' + (231_000_000).toString(16).padStart(16, '0'), 'hex')   // the Pact pool: 231 COZMC for the fee

export function browserChain({ round = 5000, holdsCozmc = true } = {}) {
  const chain = {
    round,
    /** each time the page sent something: { txids, how } */
    sent: [],
    /** confirmed transactions: id -> { txn, round } */
    landed: new Map(),
    evicted: new Map(),
    /** how the next sends go, in order: 'lost' (no answer, never arrived), 'dropped' (arrived, no answer), 'refused' (turned
        down), 'rejected' (turned down by a contract) or 'evicted' (taken, then thrown out again); then they are taken */
    next: [],
    /** the indexer: null (up to date), the round it has read, or 'down' */
    indexer: null,
    /** if set, called with each request to the indexer: its answer (worked out now) waits for the promise this returns */
    slow: null,
    /** the wallet's ALGO doesn't cover what it is asked to pay (the MainNet group's dry run says so) */
    broke: false,
    /** accounts that hold (or have accepted) an asset: `${address}:${asset}` */
    accepted: new Set(),
    /** Answers the page's request if it is to the node or the indexer; false if it isn't. */
    async answer(route) {
      const request = route.request(), url = new URL(request.url()), path = url.pathname
      const host = /^(testnet|mainnet)-(api|idx)\.algonode\.cloud$/.exec(url.hostname)
      if (!host) return false
      const [, net, kind] = host
      const json = (body, status = 200) => route.fulfill({ status, json: body }).then(() => true)
      const packed = model => route.fulfill({ contentType: 'application/msgpack', body: Buffer.from(algosdk.encodeMsgpack(model)) }).then(() => true)
      if (kind === 'idx') {
        if (chain.indexer === 'down') return json({ message: 'Daily free API quota exceeded.' }, 403)
        const [, one] = /^\/v2\/transactions\/(\w+)$/.exec(path) ?? []
        const id = one ?? url.searchParams.get('txid') ?? '', read = chain.indexer ?? chain.round, has = chain.landed.get(id)
        await chain.slow?.(request)
        if (one && !(has?.round <= read)) return json({ message: `no transaction found for transaction id: ${one}` }, 404)
        return json(one ? { 'current-round': read, transaction: { id, 'confirmed-round': has.round } } : { 'current-round': read, transactions: has && has.round <= read ? [{ id, 'confirmed-round': has.round }] : [] })
      }
      if (path === '/v2/transactions/params') return json({ 'consensus-version': 'v40', fee: 0, 'genesis-hash': GENESIS[net][1], 'genesis-id': GENESIS[net][0], 'last-round': chain.round, 'min-fee': 1000 })
      if (path === '/v2/status') return json({ 'last-round': chain.round })
      if (path.startsWith('/v2/status/wait-for-block-after/')) return json({ 'last-round': ++chain.round })
      const holding = /^\/v2\/accounts\/(\w+)\/assets\/(\d+)$/.exec(path)
      if (holding) {
        const holds = holding[2] === String(COZMC) ? holdsCozmc : chain.accepted.has(`${holding[1]}:${holding[2]}`)
        return holds ? json({ round: chain.round, 'asset-holding': { amount: 5_000_000, 'asset-id': Number(holding[2]), 'is-frozen': false } }) : json({ message: 'account asset info not found' }, 404)
      }
      if (/^\/v2\/accounts\/\w+$/.test(path)) return json({ address: path.split('/').pop(), amount: 5_000_000, 'min-balance': 200_000 })
      if (path === '/v2/transactions' && request.method() === 'POST') {
        const txns = [...decodeMulti(request.postDataBuffer(), { intMode: 'bigint', useBigInt64: true })].map(t => algosdk.decodeSignedTransaction(algosdk.msgpackRawEncode(t)).txn)
        const how = chain.next.shift() ?? 'taken', txids = txns.map(t => t.txID())
        chain.sent.push({ txids, how })
        if (how === 'refused') return json({ message: `TransactionPool.Remember: transaction ${txids[0]}: overspend` }, 400)
        if (how === 'rejected') return json({ message: `TransactionPool.Remember: transaction ${txids[0]}: transaction rejected by ApprovalProgram` }, 400)
        if (how === 'lost') return route.abort().then(() => true)
        if (how === 'evicted') { for (const [i, txn] of txns.entries()) chain.evicted.set(txids[i], txn); return json({ txId: txids[0] }) }
        if (txids.some(id => chain.landed.has(id))) return json({ message: `TransactionPool.Remember: transaction already in ledger: ${txids[0]}` }, 400)
        chain.round++
        for (const [i, txn] of txns.entries()) {
          chain.landed.set(txids[i], { txn, round: chain.round })
          if (txn.type === 'axfer' && String(txn.sender) === String(txn.assetTransfer.receiver)) chain.accepted.add(`${txn.sender}:${txn.assetTransfer.assetIndex}`)
        }
        return how === 'dropped' ? route.abort().then(() => true) : json({ txId: txids[0] })
      }
      const pending = /^\/v2\/transactions\/pending\/(\w+)$/.exec(path)
      if (pending) {
        const has = chain.landed.get(pending[1]), out = chain.evicted.get(pending[1])
        if (!has && out) return packed(new algosdk.modelsv2.PendingTransactionResponse({ poolError: 'transaction rejected by ApprovalProgram', txn: new algosdk.SignedTransaction({ txn: out }) }))
        return has ? packed(new algosdk.modelsv2.PendingTransactionResponse({ poolError: '', confirmedRound: has.round, txn: new algosdk.SignedTransaction({ txn: has.txn }) })) : json({ message: 'txn not found' }, 404)
      }
      if (path === '/v2/transactions/simulate') {
        // the fee group's dry run: whatever it asks, the swap answers with what the fee buys
        const answer = n => new algosdk.modelsv2.SimulateTransactionResult({ txnResult: new algosdk.modelsv2.PendingTransactionResponse({ poolError: '', logs: [SWAP_ANSWER], txn: new algosdk.SignedTransaction({ txn: chain.blank(net) }) }) })
        return packed(new algosdk.modelsv2.SimulateResponse({ lastRound: chain.round, version: 2, txnGroups: [new algosdk.modelsv2.SimulateTransactionGroupResult({ ...(chain.broke ? { failureMessage: 'transaction X: overspend (account Y, tried to spend {11000})' } : {}), txnResults: [0, 1, 2, 3].map(answer) })] }))
      }
      return json({ message: `the stand-in chain doesn’t know ${path}` }, 501)
    },
    blank: net => algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: algosdk.Address.zeroAddress(), receiver: algosdk.Address.zeroAddress(), amount: 0,
      suggestedParams: { fee: 0n, minFee: 1000n, flatFee: true, firstValid: 1n, lastValid: 2n, genesisID: GENESIS[net][0], genesisHash: algosdk.base64ToBytes(GENESIS[net][1]) } }),
  }
  return chain
}

/** The mint service as the panels see it, over that chain, for one mint that waits for its fee. It is minted once a payment
    with its note has landed and is handed in, or is found by its note (unless the service is `blind`, as while the indexer
    is behind), and delivered once the wallet has accepted the asset (and the service has seen it: `late`, that many asks later). */
export function mintService(chain, { companionId, network = 'testnet', receiver, note, assetId = 7123 }) {
  const paidWith = txid => { const t = chain.landed.get(txid)?.txn; return t?.type === 'pay' && Buffer.from(t.note).toString() === note && Number(t.payment.amount) === 10000 }
  const service = {
    blind: false,
    late: 0,
    /** what the page has asked for (POST), in order */
    asked: [],
    /** every payment for this mint that has landed: never more than one */
    payments: () => [...chain.landed.keys()].filter(paidWith),
    mint: { companionId, serial: 7, status: 'awaiting_fee', assetId: null, txid: null, explorer: null, publicName: null, feeTxid: null, delivery: null,
      fee: { network, receiver, amountMicro: 10000, note, burnsCozmc: network === 'mainnet' } },
    list: () => ({ json: { network, issuer: receiver, balanceAlgo: 5, dailyCap: 20, feeMicro: 10000, paused: false, signedIn: true, nextMintAt: null, mints: [service.mint] } }),
    answer(method, body, wallet) {
      if (method === 'GET') return service.list()
      service.asked.push(body)
      if (service.mint.status === 'awaiting_fee') {
        const paid = body.feeTxid ?? (service.blind ? null : service.payments()[0])
        if (body.feeTxid && !paidWith(body.feeTxid)) return { status: 409, json: { error: 'fee_pending' } }
        if (paid) { const { fee, ...rest } = service.mint; service.mint = { ...rest, status: 'confirmed', assetId, feeTxid: paid, delivery: { status: 'awaiting_optin', txid: null } } }
      }
      if (body.action === 'deliver') {
        if (!chain.accepted.has(`${wallet}:${assetId}`) || service.late-- > 0) return { status: 409, json: { error: 'not_opted_in' } }
        service.mint = { ...service.mint, delivery: { status: 'delivered', txid: 'X' } }
      }
      return { json: { mint: service.mint } }
    },
  }
  return service
}
