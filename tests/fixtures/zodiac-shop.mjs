/* Everything outside the page of the Zodiac sale, for its browser test: the server (/api/zodiac-mint, to the letter of docs/zodiac-sale.md),
   Algorand's node and its indexer over one small ledger, and a wallet. Nothing here is real: the minting wallet's key is made from a fixed
   number, and the buyer's wallet has none (the node takes any signature of theirs, and checks the minting wallet's). What the node refuses it
   says in the words of the real one.

   world(over) is all of it, as plain values that a test may change while the page is open. answer(w, request) gives what comes back. */
import { createPublicKey, verify } from 'node:crypto'
import algosdk from 'algosdk'
import listed from '../../src/holo/artworks.json' with { type: 'json' }
import terms from '../../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { AT, SIGNS, copyName, priceMicro, purchaseGroup } from '../../src/zodiac/purchase.mjs'

/** A valid address, and nobody's. */
export const address = seed => algosdk.encodeAddress(new Uint8Array(32).fill(seed))
const key = seed => algosdk.mnemonicToSecretKey(algosdk.mnemonicFromSeed(new Uint8Array(32).fill(seed)))
const minting = key(3)
export const wallet = address(1), issuer = String(minting.addr), other = address(9)
export const TERMS = { ...terms, issuer: null }, PRICE = priceMicro(TERMS)
export const titleOf = sign => listed.find(a => a.sign === sign).title
const HASH = 'wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='
const at = (w, round) => new Date(w.began + (round - 1000) * 2800).toISOString()

/** shop: on, off (switched off), down (no answer), page (some page comes back instead). only: the one wallet it is open for: for everybody else it is
    paused. others: how many copies of a sign others have bought. send: what the node does with a purchase: ok, held (it waits in the node until
    land()), lost (it goes through, and the answer doesn't come), dropped (no answer, and it never arrives). making: how often the server says that
    the copy is still being made; unseen: how often the node hasn't heard of it yet. behind: how often it still offers a copy that somebody else has just bought. says: what the server says became of an offer, whatever is
    true. claims: its overview as it tells it instead. forge: its offer. error: a refusal for a request. */
export const world = (over = {}) => ({
  network: 'mainnet', shop: 'on', paused: false, only: null, closed: null, session: wallet, signedIn: true, making: 0, unseen: 0, behind: 0, others: { aries: 3, leo: 41, pisces: 100 },
  algo: 45_000_000, round: 1000, minFee: 1000, send: 'ok', indexer: { status: 200, behind: 0 }, chainDown: null,
  error: null, refuseLook: 0, taken: false, forge: null, says: null, claims: null, hang: null, wait: null, began: Date.parse('2027-01-05T12:00:00Z'), ...over,
  copies: [], offers: [], bought: [...over.bought ?? []], ledger: new Map(), pool: [], sent: [], asked: [], asWallet: [], posts: [], refused: [],
})
/** A copy that this wallet bought before. */
export const bought = (sign, copy) => ({ serial: 500 + copy, name: copyName(sign, copy), sign, title: titleOf(sign), copy, supply: TERMS.supply, assetId: 8000 + copy, at: '2027-01-02T10:00:00.000Z', payTxid: `P${copy}`.padEnd(52, 'A'), sendTxid: `S${copy}`.padEnd(52, 'A') })

/* ---------------- the server ---------------- */

const soldOf = (w, sign) => (w.others[sign] ?? 0) + w.bought.filter(c => c.sign === sign).length
const isOpen = (w, o) => o.status === 'open' && w.round <= o.lastValid
/** Sold once its transactions are confirmed, over once its window is past and the copy is still here. */
function look(w, o) {
  const round = w.ledger.get(o.sendTxid)
  if (o.status === 'open' && round) {
    o.status = 'sold'
    w.bought.unshift({ serial: o.copy.serial, name: o.copy.name, sign: o.copy.sign, title: titleOf(o.copy.sign), copy: o.copy.copy, supply: TERMS.supply, assetId: o.copy.assetId, at: at(w, round), payTxid: o.payTxid, sendTxid: o.sendTxid })
  } else if (o.status === 'open' && w.round > o.lastValid) o.status = 'over'
  return o
}
const lookAll = w => { for (const o of w.offers) look(w, o) }
const isPaused = (w, known) => w.paused || (w.only !== null && !(known && w.only === wallet))
const told = (w, o) => ({ ref: o.ref, status: o.status, serial: o.copy.serial, name: o.copy.name, sign: o.copy.sign, title: titleOf(o.copy.sign), copy: o.copy.copy, supply: TERMS.supply, assetId: o.copy.assetId, network: w.network, lastValid: o.lastValid, payTxid: o.payTxid, sendTxid: o.sendTxid })

/** What it says to anyone who asks (known: to the wallet that is signed in). */
export function overview(w, known = false) {
  lookAll(w)
  const sold = Object.fromEntries(SIGNS.map(s => [s, soldOf(w, s)])), all = SIGNS.every(s => sold[s] >= TERMS.supply)
  return { network: w.network, issuer, payTo: TERMS.payTo, algoMicro: PRICE, supply: TERMS.supply, paused: isPaused(w, known), closed: w.closed ?? (all ? 'sold_out' : null), sold, signedIn: known, mine: known ? w.bought : [] }
}
const no = (error, status, more = {}) => ({ status, json: { error, ...more } })
function makeOffer(w, { sign, quantum }) {
  lookAll(w)
  if (!SIGNS.includes(sign)) return no('sign_unknown', 400)
  if (w.bought.some(c => c.sign === sign)) return no('already_yours', 409)
  if (soldOf(w, sign) >= TERMS.supply) return no('sold_out', 409)
  // (an offer of a copy that somebody else has bought meanwhile isn't given again, once the shop knows of that)
  const behind = w.behind > 0 && w.behind-- > 0, mine = w.offers.filter(o => isOpen(w, o) && (o.copy.holder === issuer || behind)), fee = w.minFee * (quantum ? 3 : 1)
  let o = mine.find(o => o.copy.sign === sign && o.fee === fee && o.lastValid - w.round >= 100)
  if (!o) {
    const before = mine.find(o => o.copy.sign === sign)
    if (w.algo < PRICE + 2 * fee + 100_000) return no('not_enough_funds', 402)
    // the copy is made before it is offered: one that waits already, or a new one, which takes a while
    let copy = w.copies.find(c => c.sign === sign && c.holder === issuer)
    if (!copy) {
      const serial = 900 + w.copies.length + 1, n = soldOf(w, sign) + 1
      copy = { serial, name: copyName(sign, n), sign, copy: n, assetId: 9000 + serial, holder: issuer }
      w.copies.push(copy)
    }
    if (w.making > 0) { w.making--; return { status: 200, json: { making: { serial: copy.serial, name: copy.name } } } }
    if (before) before.status = 'over'
    o = { ref: `${sign}-${w.offers.length + 1}`, status: 'open', copy, fee, firstValid: w.round, lastValid: w.round + 200 }
    const txns = purchaseGroup(algosdk, { ref: o.ref, buyer: wallet, issuer, payTo: TERMS.payTo, assetId: copy.assetId, algoMicro: PRICE, fee, minFee: w.minFee, firstValid: o.firstValid, lastValid: o.lastValid, genesisID: `${w.network}-v1.0`, genesisHash: algosdk.base64ToBytes(HASH) })
    Object.assign(o, { signed: algosdk.bytesToBase64(txns[AT.send].signTxn(minting.sk)), payTxid: txns[AT.pay].txID(), sendTxid: txns[AT.send].txID() })
    w.offers.push(o)
  }
  const offer = { ...told(w, o), issuer, payTo: TERMS.payTo, algoMicro: PRICE, fee: o.fee, minFee: w.minFee, firstValid: o.firstValid, genesisId: `${w.network}-v1.0`, genesisHash: HASH, signed: o.signed }
  return { status: 200, json: { offer: w.forge ? w.forge(structuredClone(offer), o) : offer } }
}
function server(w, { method, asWallet, body }) {
  if (w.shop === 'off') return no('disabled', 404)
  if (w.shop === 'page') return { status: 200, type: 'text/html', body: '<!doctype html><title>COZMC</title>' }
  const known = asWallet === wallet && w.session === wallet && w.signedIn
  if (method === 'GET' && w.refuseLook-- > 0) return no('rate_limited', 429)
  if (method === 'GET') return { status: 200, json: w.claims ? w.claims(overview(w, known)) : overview(w, known) }
  w.posts.push(body)
  const wrong = w.error?.(body)
  if (wrong) return no(...wrong)
  // (paused, nobody gets an offer. What was offered before can still go through, and is told about)
  if (body.ref === undefined && isPaused(w, known)) return no('paused', 503)
  if (!known) return no('wallet_required', 401)
  if (body.ref === undefined) return makeOffer(w, body)
  const o = w.offers.find(x => x.ref === body.ref)
  return o ? { status: 200, json: { offer: { ...told(w, look(w, o)), ...(w.says?.() ? { status: w.says() } : {}), ...(w.taken ? { taken: true } : {}) } } } : no('offer_missing', 404)
}

/* ---------------- the node and the indexer ---------------- */

const RAW = Buffer.from('302a300506032b6570032100', 'hex')
const isSigned = s => s.sig && verify(null, Buffer.concat([Buffer.from('TX'), algosdk.encodeUnsignedTransaction(s.txn)]), createPublicKey({ key: Buffer.concat([RAW, s.txn.sender.publicKey]), format: 'der', type: 'spki' }), s.sig)
/** What the network says of a purchase: '' if it would go through, or why not and at which. The minting wallet has what its part takes. */
function verdict(w, group) {
  const ids = group.map(s => s.txn.txID()), [first] = group
  const plain = group.map(s => { const t = algosdk.decodeUnsignedTransaction(algosdk.encodeUnsignedTransaction(s.txn)); t.group = undefined; return t })
  if (!first.txn.group || !group.every(s => Buffer.from(s.txn.group ?? []).equals(Buffer.from(algosdk.computeGroupID(plain))))) return ['transactionGroup: incomplete group', 0]
  if (group.reduce((n, s) => n + s.txn.fee, 0n) < group.reduce((n, s) => n + BigInt(w.minFee) * (s.pqsig ? 3n : 1n), 0n)) return ['txgroup had fees less than what the group must pay', 0]
  let algo = w.algo
  for (const [i, { txn, ...s }] of group.entries()) {
    const at = `transaction ${ids[i]}: `, pay = txn.payment, x = txn.assetTransfer
    if (BigInt(w.round) < txn.firstValid || BigInt(w.round) > txn.lastValid) return [`txn dead: round ${w.round} outside of ${txn.firstValid}--${txn.lastValid}`, i]
    if (w.ledger.has(ids[i])) return [`transaction already in ledger: ${ids[i]}`, i]
    if (String(txn.sender) === issuer) {
      if (!isSigned({ txn, ...s })) return ['At least one signature didn\'t pass verification', i]
      if (w.copies.some(c => c.assetId === Number(x.assetIndex) && c.holder !== issuer)) return [`${at}underflow on subtracting 1 from sender amount 0`, i]
      continue
    }
    algo -= Number(txn.fee) + Number(pay?.amount ?? 0) + (x ? 100_000 : 0)
    if (algo < 0) return [`${at}${pay ? `overspend (account ${wallet}, data {}), tried to spend ${pay.amount})` : `account ${wallet} balance 1 below min 200000 (2 assets)`}`, i]
  }
  return ['', 0]
}
/** A group that goes through: the round it is confirmed in, for each of its transactions. */
function confirm(w, group) {
  w.round++
  for (const { txn } of group) w.ledger.set(txn.txID(), w.round)
  const [accept, pay] = group.map(s => s.txn)
  w.algo -= Number(accept.fee + pay.fee + pay.payment.amount) + 100_000
  w.copies.find(c => c.assetId === Number(accept.assetTransfer.assetIndex)).holder = wallet
}
/** What waits in the node goes through now. */
export const land = w => { for (const group of w.pool.splice(0)) confirm(w, group) }
/** (the node gives a transaction with what it says of one; the page doesn't look at it) */
const ANY = new algosdk.SignedTransaction({ txn: algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: wallet, amount: 0, suggestedParams: { flatFee: true, fee: 0n, minFee: 0n, firstValid: 1n, lastValid: 2n, genesisHash: algosdk.base64ToBytes(HASH) } }) })
const group = (bytes, Type = algosdk.modelsv2.SimulateRequestTransactionGroup) => {
  for (let n = 1; n < 17; n++) try { return algosdk.decodeMsgpack(Buffer.concat([Buffer.from([0x81, 0xa4]), Buffer.from('txns'), Buffer.from([0x90 + n]), bytes]), Type).txns } catch { /* another number of them */ }
  throw new Error('that isn’t a group')
}
function node(w, { method, url, raw }) {
  const path = url.pathname, m = algosdk.modelsv2, pack = answer => ({ status: 200, type: 'application/msgpack', body: Buffer.from(algosdk.encodeMsgpack(answer)) })
  if (path === '/v2/status') return { status: 200, json: { 'last-round': w.round } }
  if (path === '/v2/transactions/params') return { status: 200, json: { 'consensus-version': 'v42', fee: 0, 'genesis-hash': HASH, 'genesis-id': `${w.network}-v1.0`, 'last-round': w.round, 'min-fee': w.minFee } }
  if (path === '/v2/transactions/simulate') {
    const { txns } = algosdk.decodeMsgpack(raw, m.SimulateRequest).txnGroups[0], [why, i] = verdict(w, txns)
    if (/signature/.test(why)) return { status: 400, json: { message: why } }
    return pack(new m.SimulateResponse({ lastRound: w.round, version: 2, txnGroups: [new m.SimulateTransactionGroupResult({ txnResults: why ? [] : txns.map(() => new m.SimulateTransactionResult({ txnResult: new m.PendingTransactionResponse({ txn: ANY, poolError: '' }) })), ...(why ? { failureMessage: why, failedAt: [i] } : {}) })] }))
  }
  if (path === '/v2/transactions' && method === 'POST') {
    const sent = group(raw), [why] = verdict(w, sent)
    w.sent.push(sent.map(s => s.txn))
    if (w.send === 'dropped') return null
    if (why) return { status: 400, json: { message: `TransactionPool.Remember: ${why}` } }
    w.pool.push(sent)
    if (w.send !== 'held') land(w)
    return w.send === 'lost' ? null : { status: 200, json: { txId: sent[0].txn.txID() } }
  }
  // what waits in it, and what went through in the last thousand rounds; it knows of nothing else
  const one = /^\/v2\/transactions\/pending\/([A-Z2-7]{52})$/.exec(path)?.[1]
  if (one) {
    const went = w.ledger.get(one), known = went ? went > w.round - 1000 : w.pool.flat().some(s => s.txn.txID() === one)
    return known ? pack(new m.PendingTransactionResponse({ txn: ANY, poolError: '', ...(went ? { confirmedRound: went } : {}) })) : { status: 404, json: { message: 'could not find the transaction in the transaction pool or in the last 1000 confirmed rounds' } }
  }
  const asset = /^\/v2\/assets\/(\d+)$/.exec(path)
  if (asset) {
    const copy = w.unseen-- > 0 ? null : w.copies.find(c => c.assetId === Number(asset[1])), site = w.network === 'mainnet' ? 'https://cozmc.live' : w.origin
    return copy ? { status: 200, json: { index: copy.assetId, params: { creator: issuer, total: 1, decimals: 0, 'default-frozen': false, 'unit-name': 'ZODIAC', name: copy.name, url: `${site}/api/zodiac-meta/${copy.serial}#arc3`, manager: address(4), ...w.asset } } } : { status: 404, json: { message: 'asset does not exist' } }
  }
  if (path.startsWith('/v2/accounts/')) return { status: 200, json: JSON.parse(algosdk.encodeJSON(new m.Account({ address: path.split('/')[3], amount: w.algo + 200_000, minBalance: 200_000, amountWithoutPendingRewards: 0, pendingRewards: 0, rewards: 0, round: w.round, status: 'Offline', totalAppsOptedIn: 0, totalAssetsOptedIn: 0, totalCreatedApps: 0, totalCreatedAssets: 0 }))) }
  return undefined
}
function indexer(w, { url }) {
  const id = url.searchParams.get('txid'), round = w.round - w.indexer.behind, found = w.ledger.get(id)
  return { status: w.indexer.status, json: { 'current-round': round, transactions: found && found <= round ? [{ id }] : [] } }
}

/* ---------------- everybody's address ---------------- */

/** What comes back for a request of the page: { status, json | body, type }; null: no answer; undefined: nobody is there. w.hang: requests that are
    never answered. w.wait: { on, until }: those that wait for a promise. */
export async function answer(w, request) {
  const { method, url } = request, what = `${method} ${url.pathname}${url.search}`, net = /^(mainnet|testnet)-(api|idx)\.algonode\.cloud$/.exec(url.hostname)
  if (w.hang?.test(what)) { w.hung = (w.hung ?? 0) + 1; await new Promise(() => {}) }
  if (w.wait?.on.test(what)) await w.wait.until
  if (net) {
    w.asked.push(`${net[2]} ${url.pathname}`)
    if (w.chainDown?.test(`${url.hostname}${url.pathname}`)) return null
    return net[1] !== w.network ? undefined : net[2] === 'idx' ? indexer(w, request) : node(w, request)
  }
  if (url.pathname === '/api/zodiac-mint') { w.asked.push(what); w.asWallet.push(request.asWallet); return w.shop === 'down' ? null : server(w, request) }
  if (url.pathname === '/api/cozmling-wallet') {
    // signing in: a message for the wallet to sign, and then the session is there (again)
    if (request.body?.action === 'challenge') return { status: 200, json: { data: 'bWVzc2FnZQ==', token: 'token' } }
    if (request.body?.action === 'verify') { w.session = wallet; w.signedIn = true }
    return { status: 200, json: { address: w.session } }
  }
  return undefined
}

/* ---------------- the wallet ---------------- */

/** In place of use-wallet: one wallet, already connected. window.__sign says what it does when it is asked to sign, window.__signIn whether it signs
    the message of a sign-in, and window.__switch(address) connects another account (window.__wallet alone tells nobody yet). It signs with nothing,
    and signs only what it is asked to. */
export const WALLET = `
  import algosdk from 'algosdk'
  import { useSyncExternalStore } from 'react'
  export * from './node_modules/@txnlab/use-wallet-react/dist/index.js'
  export const ScopeType = { AUTH: 1 }
  export const getSignDataScheme = () => 'ed25519'
  const algodClient = new algosdk.Algodv2('', 'https://mainnet-api.algonode.cloud', '')
  const signTransactions = async (txns, which = txns.map((_, i) => i)) => {
    window.__signRequests.push({ which, txns: txns.map(t => ({
      type: t.type, sender: String(t.sender), note: new TextDecoder().decode(t.note), fee: Number(t.fee), group: t.group ? algosdk.bytesToBase64(t.group) : null, id: t.txID(),
      to: String(t.payment?.receiver ?? t.assetTransfer?.receiver ?? ''), amount: String(t.payment?.amount ?? t.assetTransfer?.amount ?? ''), asset: t.assetTransfer ? Number(t.assetTransfer.assetIndex) : null,
      genesis: t.genesisID, firstValid: Number(t.firstValid), lastValid: Number(t.lastValid), close: String(t.assetTransfer?.closeRemainderTo ?? t.payment?.closeRemainderTo ?? ''), rekey: String(t.rekeyTo ?? ''),
    })) })
    if (window.__sign === 'reject') throw new Error('User rejected the request')
    if (window.__sign === 'blocked') throw new Error('Please allow popups for this site')
    if (typeof window.__sign === 'function') await window.__sign()
    const signed = txns.map((txn, i) => {
      if (!which.includes(i)) return null
      if (window.__sign === 'altered' && i === 1) { txn = algosdk.decodeUnsignedTransaction(algosdk.encodeUnsignedTransaction(txn)); txn.fee += 1n }
      return algosdk.encodeMsgpack(new algosdk.SignedTransaction({ txn, ...(window.__sign === 'falcon' ? { pqsig: { sch: algosdk.FALCON_1024_SCHEME, slt: 0, pk: new Uint8Array(1793).fill(2), sig: new Uint8Array(1200).fill(3) } } : { sig: new Uint8Array(64).fill(1) }) }))
    })
    return window.__sign === 'fewer' ? signed.slice(0, 1) : window.__sign === 'swapped' ? [signed[1], signed[0]] : window.__sign === 'short' ? signed.slice(0, 2) : signed
  }
  const heard = new Set()
  window.__switch = address => { window.__wallet = address; for (const tell of heard) tell() }
  const listen = tell => { heard.add(tell); return () => heard.delete(tell) }
  const signData = async () => { if (!window.__signIn) throw new Error('User rejected the request'); return { signature: new Uint8Array(64), authenticatorData: new Uint8Array(37) } }
  export function useWallet() {
    const on = window.__wallet
    useSyncExternalStore(listen, () => window.__wallet)
    return { isReady: true, activeAddress: on, activeWallet: on ? { walletKey: 'pera', canSignData: true, isActive: true } : null, activeAccount: on ? { address: on } : null, wallets: [], algodClient, signData, signTransactions }
  }`
/** For esbuild: that wallet in the real one's place, and the terms of the sale without a minting wallet, for here it is another one. */
export const plugins = (root, terms = TERMS) => [{ name: 'outside', setup(b) {
  b.onLoad({ filter: /zodiac-sale\.json$/ }, () => ({ contents: JSON.stringify(terms), loader: 'json' }))
  b.onResolve({ filter: /^@txnlab\/use-wallet-react$/ }, () => ({ path: 'wallet', namespace: 'outside' }))
  b.onLoad({ filter: /.*/, namespace: 'outside' }, () => ({ contents: WALLET, resolveDir: root, loader: 'js' }))
} }]
