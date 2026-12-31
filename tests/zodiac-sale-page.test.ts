/* The purchase of a Zodiac copy as the page builds it (src/lib/zodiacSale.ts; docs/zodiac-sale.md, "What the page does by itself"): three
   transactions in one group, which the page makes itself from what it knows, and the server's offer only has to match. Here the server lies: in
   every single field of its answer and of the transaction that it signs, at first in that field alone, then with everything else made to fit, so
   that the lie is signed and consistent. Each time the page must refuse before there is anything for a wallet to sign. The node is simulated:
   nothing is sent. */
import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import algosdk from 'algosdk'
import file from '../netlify/cozmling/zodiac-sale.json'   // (written as the page writes it: so this is the page's own copy)
import listed from '../src/holo/artworks.json' with { type: 'json' }
import { SITE_URL } from '../src/config'
import { setQuantum } from '../src/lib/pq'
import { buildPurchase, needed, signedPurchase, type Known, type Offer } from '../src/lib/zodiacSale'
import { AT, SIGNS, copyName, priceMicro, purchaseGroup, termsFault, type Terms } from '../src/zodiac/purchase.mjs'

const key = (seed: number) => algosdk.mnemonicToSecretKey(algosdk.mnemonicFromSeed(new Uint8Array(32).fill(seed)))
/** Any valid address, with no key behind it. */
const address = (seed: number) => algosdk.encodeAddress(new Uint8Array(32).fill(seed))
const minting = key(3), stranger = key(4), issuer = String(minting.addr), buyer = address(1), team = address(2), other = address(9), COPY = 9007, ZERO = algosdk.encodeAddress(new Uint8Array(32))
const titleOf = (sign: string) => listed.find(a => a.sign === sign)!.title, HASH = { mainnet: 'wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8=', testnet: 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=' }
/** What the page goes by: a sample of the terms, with changes for one test. */
const terms = (over: Partial<Terms> = {}): Terms => ({ supply: 100, algo: 20, payTo: team, issuer: null, credit: 'Somebody', approved: true, ...over })
const text = (note: Uint8Array) => new TextDecoder().decode(note), enc = (t: string) => new TextEncoder().encode(t), copyOf = (t: algosdk.Transaction) => algosdk.decodeUnsignedTransaction(algosdk.encodeUnsignedTransaction(t))
;(globalThis as { location?: unknown }).location ??= { origin: 'https://practice.test' }
afterEach(() => setQuantum(buyer, false))

type Net = 'mainnet' | 'testnet'
const known = (over: Partial<Known> = {}): Known => ({ wallet: buyer, net: 'mainnet', sign: 'leo', title: titleOf('leo'), issuer, payTo: team, ...over })
/** What an offer says, before it is signed. */
type Facts = Omit<Offer, 'signed' | 'payTxid' | 'sendTxid'>
const facts = (over: Partial<Facts> = {}): Facts => ({ ref: 'ab12'.repeat(6), status: 'open', serial: 12, name: 'Zodiac Leo #3', sign: 'leo', title: titleOf('leo'), copy: 3, supply: 100, assetId: COPY, network: 'mainnet', issuer, payTo: team, algoMicro: 20_000_000,
  fee: 1000, minFee: 1000, firstValid: 1000, lastValid: 1200, genesisId: 'mainnet-v1.0', genesisHash: HASH.mainnet, ...over })
const onTestnet = (over: Partial<Facts> = {}) => facts({ network: 'testnet', genesisId: 'testnet-v1.0', genesisHash: HASH.testnet, ...over })
/** The server's part: the three transactions, and its own signed. made: what is changed in them before they become a group. */
function offer(f: Facts, { sign = minting.sk, made }: { sign?: Uint8Array; made?: (t: algosdk.Transaction[]) => void } = {}): Offer {
  const txns = purchaseGroup(algosdk, { ref: f.ref, buyer, issuer: f.issuer, payTo: f.payTo, assetId: f.assetId, algoMicro: f.algoMicro, fee: f.fee, minFee: f.minFee, firstValid: f.firstValid, lastValid: f.lastValid, genesisID: f.genesisId, genesisHash: algosdk.base64ToBytes(f.genesisHash) })
  if (made) { for (const t of txns) t.group = undefined; made(txns); algosdk.assignGroupID(txns) }
  return { ...structuredClone(f), signed: algosdk.bytesToBase64((txns[AT.send] ?? txns.at(-1)!).signTxn(sign)), payTxid: (txns[AT.pay] ?? txns[0]).txID(), sendTxid: (txns[AT.send] ?? txns.at(-1)!).txID() }
}

/** The simulated node: the copy as it is there, what the dry run says and at which transaction, and which key signs for the buyer. */
function node({ net = 'mainnet' as Net, asset = {} as object | null, failure = '', at = 0, authAddr = '', minFee = 1000n, round = 1010n } = {}) {
  const tried: algosdk.SignedTransaction[][] = [], call = <T>(give: () => T) => () => { const q: any = { exclude: (what: string) => { assert.equal(what, 'all'); return q }, do: async () => give() }; return q }
  const params = { creator: issuer, total: 1n, decimals: 0, defaultFrozen: false, unitName: 'ZODIAC', name: 'Zodiac Leo #3', url: `${net === 'mainnet' ? SITE_URL : 'https://practice.test'}/api/zodiac-meta/12#arc3`, manager: address(4), ...asset }
  const algod = {
    getTransactionParams: call(() => ({ fee: 0n, minFee, flatFee: false, firstValid: round, lastValid: round + 1000n, genesisID: `${net}-v1.0`, genesisHash: algosdk.base64ToBytes(HASH[net]) })),
    accountInformation: call(() => ({ amount: 25_000_000n, minBalance: 200_000n, ...(authAddr ? { authAddr: algosdk.Address.fromString(authAddr) } : {}) })),
    getAssetByID: call(() => { if (!asset) throw Object.assign(new Error('asset does not exist'), { response: { status: 404 } }); return { index: BigInt(COPY), params } }),
    simulateTransactions: (r: algosdk.modelsv2.SimulateRequest) => ({ do: async () => { tried.push(r.txnGroups[0].txns); return { txnGroups: [failure ? { failureMessage: failure, failedAt: [at] } : {}] } } }),
  } as unknown as algosdk.Algodv2
  return { algod, tried }
}
const never = new Proxy({}, { get: () => { throw new Error('the node isn’t asked for this') } }) as algosdk.Algodv2
const build = (o: Offer, { on = node(), as = known(), by = terms() } = {}) => buildPurchase(on.algod, o, as, by)
const REFUSED = { name: 'OfferError', message: /isn’t what this page sells .*your wallet wasn’t asked for anything/ }
/** Refused, and without the node having tried it: nothing gets that far. */
async function refuses(what: string, o: Offer, { on = node(), as = known(), by = terms() } = {}, error: object = REFUSED) {
  await assert.rejects(build(o, { on, as, by }), error, what)
  assert.equal(on.tried.length, 0, `${what}: tried on the node all the same`)
}

test('the three transactions, as the rules have them, in one group: the buyer signs two and pays once, and the third is the shop’s', async () => {
  const on = node(), o = offer(facts()), p = (await build(o, { on }))!, [accept, pay, send] = p.txns
  assert.deepEqual(p.txns.map(t => [t.type, String(t.sender) === buyer ? 'buyer' : String(t.sender) === issuer ? 'shop' : '?', t.fee, t.firstValid, t.lastValid, t.genesisID, t.lease, t.rekeyTo]),
    [['axfer', 'buyer'], ['pay', 'buyer'], ['axfer', 'shop']].map(x => [...x, 1000n, 1000n, 1200n, 'mainnet-v1.0', undefined, undefined]))
  const x = (t: algosdk.Transaction) => [String(t.assetTransfer!.receiver), t.assetTransfer!.assetIndex, t.assetTransfer!.amount, t.assetTransfer!.closeRemainderTo, t.assetTransfer!.assetSender, text(t.note)]
  assert.deepEqual(x(accept), [buyer, BigInt(COPY), 0n, undefined, undefined, '']); assert.deepEqual(x(send), [buyer, BigInt(COPY), 1n, undefined, undefined, `cozmc:zodiac:v1:sale:${o.ref}`])
  assert.deepEqual([String(pay.payment!.receiver), pay.payment!.amount, pay.payment!.closeRemainderTo, text(pay.note)], [team, 20_000_000n, undefined, `cozmc:zodiac:v1:pay:${o.ref}`])
  assert.ok(accept.group); for (const t of p.txns) assert.deepEqual(t.group, accept.group)
  assert.deepEqual([p.networkFeeMicro, p.lastValid, p.round], [2000, 1200, 1010])
  // tried on the node once, whole, with the server's own signature on the third
  assert.equal(on.tried.length, 1); assert.deepEqual(on.tried[0].map(s => s.txn.txID()), p.txns.map(t => t.txID())); assert.deepEqual(on.tried[0].map(s => !!s.sig), [false, false, true])
  assert.equal(algosdk.bytesToBase64(p.theirs), o.signed, 'and what is sent is what the server signed')
})

test('every field of the server’s answer, changed on its own: refused, whichever it is', async () => {
  const good = offer(facts()), another = offer(facts({ ref: 'cd34'.repeat(6) }))
  const wrong: Record<string, unknown[]> = {
    ref: ['', 'cd34'.repeat(6), 'ab 12', null], status: ['sold', 'over', undefined], serial: [13, 0, '12'], name: ['Zodiac Leo #4', 'Zodiac Leo 3', 'Zodiac Aries #3', ''], sign: ['aries', 'Leo', null], title: [titleOf('aries'), null],
    copy: [0, 4, 101, 2.5, '3', null], supply: [50, 1000, null], assetId: [9008, 0, '9007'], network: ['testnet', 'betanet'], issuer: [other, '', ZERO], payTo: [other, issuer, buyer, '', null, ZERO], algoMicro: [20_000_001, 19_999_999, 1, '20000000', null],
    fee: [999, 1001, 3000, 0, '1000'], minFee: [999, 1001, 0], firstValid: [999, 1001, 0], lastValid: [1199, 1201, 2000, 1000], genesisId: ['testnet-v1.0', ''], genesisHash: [HASH.testnet, ''],
    signed: [null, '', 'AAAA', [], another.signed], payTxid: [good.sendTxid, '', null], sendTxid: [good.payTxid, '', null],
  }
  assert.deepEqual(Object.keys(wrong).sort(), Object.keys(good).sort(), 'every one of them')
  for (const [field, values] of Object.entries(wrong)) for (const value of values) await refuses(`${field}: ${JSON.stringify(value)}`, { ...good, [field]: value } as Offer)
  await refuses('nothing', null as unknown as Offer); await refuses('nothing in it', {} as Offer)
  assert.ok(await build(good), 'and as it was it is taken')
})

test('the same lies, signed and made to fit in all three transactions: the page’s own knowledge refuses them', async () => {
  const lies: Record<string, Partial<Facts>> = {
    'more ALGO': { algoMicro: 100_000_000 }, 'a little more': { algoMicro: 20_000_001 }, 'less': { algoMicro: 10_000_000 }, 'the money to somebody else': { payTo: other }, 'the money to the minting wallet': { payTo: issuer },
    'a network fee of 5 ALGO': { fee: 5_000_000 }, 'a window of an hour': { lastValid: 2000 }, 'a window that never opened': { firstValid: 1200, lastValid: 1200 }, 'another asset': { assetId: 9008, serial: 13 }, 'another number': { copy: 4, name: 'Zodiac Leo #4' },
    'another sign': { sign: 'aries', title: titleOf('aries'), name: 'Zodiac Aries #3' }, 'a copy of somebody else’s': { issuer: String(stranger.addr) }, 'another network': { genesisId: 'testnet-v1.0', genesisHash: HASH.testnet, network: 'testnet' }, 'more copies than there are': { supply: 1000, copy: 101, name: 'Zodiac Leo #101' },
  }
  for (const [what, over] of Object.entries(lies)) await refuses(what, offer(facts(over), over.issuer ? { sign: stranger.sk } : {}))
  // and if the page has been told the same lie before, when the shop opened: who is paid on MainNet it knows without the server
  await refuses('the money to somebody else, all along', offer(facts({ payTo: other })), { as: known({ payTo: other }) })
  const strange = offer(facts({ issuer: String(stranger.addr) }), { sign: stranger.sk }), theirs = { on: node({ asset: { creator: String(stranger.addr) } }), as: known({ issuer: String(stranger.addr) }) }
  await refuses('another minting wallet, all along, once the terms name the right one', strange, { ...theirs, by: terms({ issuer }) })
  assert.ok(await build(strange, theirs), 'until then the page goes by the one the server names')
})

test('every field of the transaction that the server signs, changed and signed: refused; and so is anything of its own in the buyer’s two, or one more or less', async () => {
  const bend = (i: number, how: (t: any) => void) => offer(facts(), { made: t => { const x = copyOf(t[i]); how(x); t[i] = x } }), to = algosdk.Address.fromString(other)
  const all: Record<string, (t: any) => void> = { 'from somebody else': t => { t.sender = to }, 'another fee': t => { t.fee += 1n }, 'handing the account over': t => { t.rekeyTo = to }, 'a lease': t => { t.lease = new Uint8Array(32).fill(7) }, 'another note': t => { t.note = enc('hello') },
    'a shorter window': t => { t.lastValid = 1100n }, 'a later window': t => { t.firstValid = 1001n }, 'another network’s name': t => { t.genesisID = 'testnet-v1.0' }, 'another network': t => { t.genesisHash = algosdk.base64ToBytes(HASH.testnet) } }
  const pays: typeof all = { 'to somebody else': t => { t.payment.receiver = to }, more: t => { t.payment.amount += 1n }, nothing: t => { t.payment.amount = 0n }, 'the account closed': t => { t.payment.closeRemainderTo = to } }
  const moves: typeof all = { 'to somebody else': t => { t.assetTransfer.receiver = to }, 'another asset': t => { t.assetTransfer.assetIndex = 9008n }, 'one more': t => { t.assetTransfer.amount += 1n }, 'closed out to somebody': t => { t.assetTransfer.closeRemainderTo = to }, 'taken from somebody': t => { t.assetTransfer.assetSender = to } }
  const at = Object.fromEntries(Object.entries(AT).map(([name, i]) => [i, name]))
  for (const [i, more] of [moves, pays, moves].entries()) for (const [what, how] of Object.entries({ ...all, ...more })) await refuses(`${at[i]}: ${what}`, bend(i, how))
  for (const i of [0, 1, 2]) await refuses(`without ${at[i]}`, offer(facts(), { made: t => { t.splice(i, 1) } })); await refuses('in another order', offer(facts(), { made: t => { [t[0], t[1]] = [t[1], t[0]] } }))
  const extra = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: buyer, receiver: other, amount: 5_000_000, suggestedParams: { flatFee: true, fee: 1000n, minFee: 1000n, firstValid: 1000n, lastValid: 1200n, genesisID: 'mainnet-v1.0', genesisHash: algosdk.base64ToBytes(HASH.mainnet) } })
  await refuses('one more payment of the buyer’s, last', offer(facts(), { made: t => { t.push(extra) } })); await refuses('and first', offer(facts(), { made: t => { t.unshift(extra) } }))
  // signed for no group, for another one, or not at all
  const good = offer(facts()), again = (how: (t: algosdk.Transaction) => Uint8Array) => ({ ...good, signed: algosdk.bytesToBase64(how(copyOf(algosdk.decodeSignedTransaction(algosdk.base64ToBytes(good.signed)).txn))) })
  await refuses('no group', again(t => { t.group = undefined; return t.signTxn(minting.sk) })); await refuses('another group', again(t => { t.group = new Uint8Array(32).fill(5); return t.signTxn(minting.sk) })); await refuses('not signed', again(t => algosdk.encodeMsgpack(new algosdk.SignedTransaction({ txn: t }))))
  // under a crowded network's higher fee its own costs more, and that is the minting wallet's affair
  assert.ok(await build(offer(facts({ minFee: 2000 }))))
})

test('the copy is what it says, by the node: one of one, made by the minting wallet, its name, its address on this site, no freeze, no clawback', async () => {
  for (const [what, asset] of Object.entries({ 'made by somebody else': { creator: other }, 'two of it': { total: 2n }, 'in parts': { decimals: 1 }, 'another unit': { unitName: 'STAR' }, 'another name': { name: 'Zodiac Leo #4' }, 'another site': { url: 'https://cozmc.example/api/zodiac-meta/12#arc3' }, 'another copy’s details': { url: `${SITE_URL}/api/zodiac-meta/13#arc3` },
    'no address': { url: undefined }, 'it can be frozen': { freeze: other }, 'it can be taken back': { clawback: other }, 'frozen from the start': { defaultFrozen: true } })) await refuses(what, offer(facts()), { on: node({ asset }) })
  assert.equal(await build(offer(facts()), { on: node({ asset: null }) }), null, 'made a moment ago, and this node hasn’t heard of it: the page asks again')
})

test('the terms decide: nothing on MainNet before they are approved, only at their price, to their wallet, by their minting wallet, and nothing by terms that can’t be right', async () => {
  const good = offer(facts())
  await refuses('not approved', good, { by: terms({ approved: false }) }, { name: 'OfferError', message: /isn’t approved yet/ })
  for (const [what, over] of Object.entries({ 'another price since': { algo: 25 }, 'another wallet since': { payTo: other }, 'another minting wallet': { issuer: other }, 'fewer copies': { supply: 2 }, 'no price': { algo: 0 }, 'the minting wallet is paid': { issuer: team }, 'nobody is paid': { payTo: '' } }) as [string, Partial<Terms>][]) await refuses(what, good, { by: terms(over) })
  assert.ok(await build(good, { by: terms({ issuer }) }))
  // the page's own copy: it can be right, it names every sign's copies as the server does, and with nothing said the page goes by it
  assert.equal(termsFault(file), null); assert.deepEqual([priceMicro(file as Terms), file.supply, copyName('sagittarius', 100)], [20_000_000, 100, 'Zodiac Sagittarius #100']); assert.equal(SIGNS.length, 12)
  if (file.approved && !file.issuer) assert.ok(await buildPurchase(node().algod, offer(facts({ payTo: file.payTo })), known({ payTo: file.payTo })))
  await assert.rejects(buildPurchase(node().algod, good, known()), /who is paid/)
})

test('TestNet can be tried before that, with who the shop names there, and never becomes MainNet', async () => {
  const by = terms({ approved: false, payTo: other }), there = () => ({ on: node({ net: 'testnet' }), as: known({ net: 'testnet' }), by }), p = (await build(offer(onTestnet()), there()))!
  assert.deepEqual([String(p.txns[AT.pay].payment!.receiver), p.txns[0].genesisID], [team, 'testnet-v1.0'])
  await refuses('a node of MainNet', offer(onTestnet()), { ...there(), on: node() }); await refuses('a MainNet offer', offer(facts()), there()); await refuses('a TestNet offer', offer(onTestnet()), { on: node({ net: 'testnet' }) })
  await refuses('another price than the terms’', offer(onTestnet({ algoMicro: 21_000_000 })), there()); await refuses('the money to somebody else than the shop named', offer(onTestnet({ payTo: address(7) })), there())
  // a private network may call itself TestNet: then its own fingerprint counts, and it must be the node's
  await refuses('another network of that name', offer(onTestnet({ genesisHash: HASH.mainnet })), there())
})

test('what the offer says is refused before the node is asked anything; only then the node is', async () => {
  await refuses('a wrong price', offer(facts({ algoMicro: 30_000_000 })), { on: { algod: never, tried: [] } })
  await assert.rejects(build(offer(facts()), { on: { algod: never, tried: [] } }), /the node isn’t asked for this/)
})

test('a quantum account: three times the network fee for each of its two, and tried with its own kind of signature; any other fee is refused', async () => {
  const cheap = offer(facts()), dear = offer(facts({ fee: 3000 }))
  setQuantum(buyer, true, { sch: algosdk.FALCON_1024_SCHEME, slt: 0, pk: new Uint8Array(1793).fill(2) })
  const on = node(), q = (await build(dear, { on }))!
  assert.deepEqual([q.networkFeeMicro, q.txns.map(t => t.fee), needed(20_000_000, buyer)], [6000, [3000n, 3000n, 1000n], 20_106_000])
  assert.deepEqual(on.tried[0].map(s => [!!s.pqsig, !!s.sig]), [[true, false], [true, false], [false, true]])
  await refuses('an ordinary fee from a quantum account', cheap); setQuantum(buyer, false); await refuses('a quantum fee from an ordinary account', dear)
  await refuses('yesterday’s fee, when the network asks for more', cheap, { on: node({ minFee: 2000n }) })
})

test('a rekeyed wallet is tried with the key that really signs for it', async () => {
  const on = node({ authAddr: other }); await build(offer(facts()), { on })
  assert.deepEqual(on.tried[0].map(s => s.sgnr?.toString()), [other, other, undefined])
})

test('what the network says beforehand, in words: too little, gone, over; and “already there” is never “try again”', async () => {
  // the messages are the real node's (tried on a private network, 30 Dec 2026)
  const says = (failure: string, at: number) => build(offer(facts()), { on: node({ failure, at }) }), X = 'transaction SYWAAG3ZREIKIPOVF4DTPKJZC2ZUB3POVNTAVTDCRDD6W6SUNZLA: '
  await assert.rejects(says(`${X}overspend (account ${buyer}, data {}), tried to spend 20A)`, AT.pay), { name: 'OfferError', message: 'This wallet needs about 20.102 ALGO free for this.' })
  await assert.rejects(says(`${X}account ${buyer} balance 247000 below min 300000 (2 assets)`, AT.pay), /needs about 20\.102 ALGO free/); await assert.rejects(says(`${X}account ${buyer} balance 100 below min 200000 (1 assets)`, AT.accept), /needs about 20\.102 ALGO free/)
  await assert.rejects(says(`${X}underflow on subtracting 1 from sender amount 0`, AT.send), /This copy isn’t for sale any more/)
  await assert.rejects(says(`${X}overspend (account ${issuer}, data {}), tried to spend 1000)`, AT.send), { name: 'OfferError', message: 'The shop couldn’t finish this purchase just now. Try again in a few minutes.' })
  await assert.rejects(says('txn dead: round 1225 outside of 1000--1200', 0), /This offer has ended/); await assert.rejects(says('something else', 0), { name: 'OfferError', message: 'The network wouldn’t take it (something else).' })
  await assert.rejects(says('transaction already in ledger: QU4QTCEVKLNMXNZWQKHM55Q7EXBXRDQ6LUNN7MZTLOGTFLKNMK6Q', 0), { name: 'OfferTakenError' })
  const down = node(); down.algod.simulateTransactions = (() => ({ do: async () => { throw new Error('node down') } })) as unknown as typeof down.algod.simulateTransactions
  await assert.rejects(build(offer(facts()), { on: down }), /node down/, 'if it can’t be tried, nothing is offered')
})

test('only exactly what was asked for counts as signed; the shop’s own goes with it, last', async () => {
  const p = (await build(offer(facts())))!, sign = (txn: algosdk.Transaction, how: object = { sig: new Uint8Array(64).fill(1) }) => algosdk.encodeMsgpack(new algosdk.SignedTransaction({ txn, ...how })), two = p.txns.slice(0, 2).map(t => sign(t))
  for (const given of [[...two, null], two]) assert.deepEqual(signedPurchase(p, given), [...two, p.theirs], 'null for the other, or nothing')
  const altered = copyOf(p.txns[1]); altered.fee += 1n
  const wrong: Record<string, (Uint8Array | null)[]> = { 'one missing': [two[0], null], 'one altered': [two[0], sign(altered)], 'in another order': [two[1], two[0]], 'one more': [...two, sign(p.txns[2])], 'not signed': [two[0], sign(p.txns[1], {})], nothing: [], 'something else': [two[0], enc('hello')] }
  for (const [what, given] of Object.entries(wrong)) assert.throws(() => signedPurchase(p, given), /didn’t sign exactly what was asked, so nothing was sent/, what)
  const falcon = { pqsig: { sch: algosdk.FALCON_1024_SCHEME, slt: 0, pk: new Uint8Array(1793).fill(2), sig: new Uint8Array(1200).fill(3) } }
  assert.throws(() => signedPurchase(p, p.txns.slice(0, 2).map(t => sign(t, falcon))), { name: 'QuantumFeeError' }, 'an account that turns out to be quantum has paid too little')
})
