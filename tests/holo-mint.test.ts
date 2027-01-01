/* The Holo cards from the Studio (netlify/cozmling/holo-mint.mjs, holo-media.mjs): the terms, the four transactions of a purchase, who may have which card, what a card says of itself and when, and that its
   picture and video are made once. On real PostgreSQL when COZMLING_TEST_DATABASE_URL names one, against a node in memory that keeps the network's own rules (fixtures/sale-chain.ts). */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import algosdk from 'algosdk'
import file from '../netlify/cozmling/holo-mint.json' with { type: 'json' }
import sale from '../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { mediaPath, mediaResponse } from '../netlify/cozmling/holo-media.mjs'
import { createHoloMint, findLook, HOLO_KIND, KEPT_FOR_COPIES, LOOKS_A_DAY, SAME_OFFER_ROUNDS, VALID_ROUNDS } from '../netlify/cozmling/holo-mint.mjs'
import { HOLO_SCHEMA } from '../netlify/cozmling/holo-schema.mjs'
import { createMintService, ISSUER_COST_MICRO } from '../netlify/cozmling/mint.mjs'
import { type Design, startingDesign } from '../src/holo/design.mjs'
import { AT, BUYERS, cardName, priceMicro, purchaseGroup, termsFault } from '../src/holo/purchase.mjs'
import { SIGNS } from '../src/zodiac/purchase.mjs'
import { account, buyNow, origin, real, type Wallet, type World } from './fixtures/zodiac-world'

const says = (code: string, status: number) => (e: any) => { assert.deepEqual([e.message, e.status], [code, status]); return true }
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex'), dec = (n?: Uint8Array) => new TextDecoder().decode(n ?? new Uint8Array())
const TEN = 10_000_000n
const look = (over: Partial<Design> = {}): Design => ({ ...startingDesign(), ...over })

test('the terms are Mark’s: 10 ALGO, all of it to the team’s wallet, from the sale’s minting wallet; approved on 31 Dec 2026', () => {
  assert.equal(termsFault(file), null)
  assert.deepEqual([file.algo, priceMicro(file), file.payTo, file.issuer, file.manager, file.credit], [10, 10_000_000, sale.payTo, sale.issuer, sale.manager, 'SOL'])
  assert.equal(file.approved, true, 'Mark’s “push live”, 31 Dec 2026')
  for (const wrong of [null, {}, { ...file, algo: 0 }, { ...file, algo: '10' }, { ...file, algo: 1e-7 }, { ...file, payTo: 'cozmc.algo' }, { ...file, issuer: file.payTo }, { ...file, issuer: undefined }, { ...file, credit: '' }, { ...file, approved: 1 }]) assert.equal(typeof termsFault(wrong), 'string', JSON.stringify(wrong))
})

test('the four transactions, field by field, in one group: the buyer signs three, the minting wallet the fourth; every name fits', () => {
  const buyer = account().address, issuer = account().address, payTo = account().address, ref = 'b'.repeat(24)
  const txns: any[] = purchaseGroup(algosdk, { ref, buyer, issuer, payTo, assetId: 900, copyId: 800, algoMicro: 10_000_000, fee: 3000, minFee: 1000, firstValid: 50, lastValid: 250, genesisID: 'testnet-v1.0', genesisHash: new Uint8Array(32).fill(4) })
  const plain = (t: any) => [t.type, String(t.sender), String(t.payment?.receiver ?? t.assetTransfer.receiver), t.payment ? 'ALGO' : Number(t.assetTransfer.assetIndex), Number(t.payment?.amount ?? t.assetTransfer.amount), Number(t.fee), dec(t.note)]
  assert.deepEqual(txns.map(plain), [['axfer', buyer, buyer, 900, 0, 3000, ''], ['pay', buyer, payTo, 'ALGO', 10_000_000, 3000, `cozmc:zframe:v1:pay:${ref}`], ['axfer', buyer, buyer, 800, 1, 3000, `cozmc:zframe:v1:hold:${ref}`], ['axfer', issuer, buyer, 900, 1, 1000, `cozmc:zframe:v1:sale:${ref}`]])
  for (const t of txns) assert.deepEqual([t.rekeyTo, t.lease, t.payment?.closeRemainderTo, t.assetTransfer?.closeRemainderTo, t.assetTransfer?.assetSender, t.firstValid, t.lastValid], [undefined, undefined, undefined, undefined, undefined, 50n, 250n])
  assert.deepEqual([AT, BUYERS], [{ accept: 0, pay: 1, hold: 2, send: 3 }, 3])
  const groups = txns.map(t => t.group); for (const t of txns) t.group = undefined
  for (const g of groups) assert.deepEqual(g, algosdk.computeGroupID(txns))
  for (const sign of SIGNS) assert.ok(Buffer.byteLength(cardName(sign, 100)) <= 32)
})

test('the migration is the code’s text', () => {
  const sql = readFileSync(new URL('../netlify/database/migrations/20270101120000_holo_cards.sql', import.meta.url), 'utf8')
  assert.ok(sql.startsWith(HOLO_SCHEMA.trimStart())); assert.match(sql, /VALUES \(TRUE, 12\)/)
})

/* ---------- on PostgreSQL ---------- */

/** The Holo mint beside the sale, with pictures that are quick to draw. */
function holoOf(w: World) {
  const kept = new Map<string, Buffer>(), drawn: string[] = [], terms = { ...file, payTo: w.payTo, issuer: null as string | null }
  const store = { get: async (key: string) => kept.get(key) ?? null, set: async (key: string, bytes: Buffer) => { kept.set(key, bytes) } }
  const cards = () => createMintService({ db: w.db, origin, algod: w.node as any, indexer: w.indexer as any, kind: HOLO_KIND, dailyCap: 0 })
  const service = (more = {}) => createHoloMint({ db: w.db, cards: cards(), algod: w.node as any, indexer: w.indexer as any, terms, origin, answerMs: 300, ...more })
  const file_ = (look: string, kind: 'image' | 'video', more = {}) => mediaResponse({ request: new Request('https://x/', { headers: (more as any).headers }), file: mediaPath(look, kind).split('/').pop(), kind, db: w.db, store: store as any, find: findLook as any, patience: 50, pause: 5,
    draw: async (artwork: any, design: any) => { drawn.push(`${kind} ${artwork.id}`); return Buffer.from(`${kind} of ${artwork.id} ${JSON.stringify(design)}`) }, ...more })
  /** What the page does: asks, has the pictures drawn, and asks again until there is an offer. */
  async function ask(me: Wallet, copy: number, design: Design = look(), more = {}): Promise<any> {
    let seen = false
    for (let i = 0; i < 8; i++) {
      const got: any = await service().buy(me.address, { copy, design, final: seen }, more)
      if (got.offer) return got.offer
      if (got.making.what === 'pictures' && got.making.ready.image && got.making.ready.video) { assert.equal(seen, false); seen = true }
      else if (got.making.what === 'pictures') for (const kind of ['image', 'video'] as const) assert.equal((await file_(got.making.look, kind)).status, 200)
      else w.node.tick()
    }
    throw new Error('no offer after eight times')
  }
  return { service, file: file_, ask, terms, drawn, kept }
}
const groupOf = (me: Wallet, o: any, change: object = {}) => {
  const txns = purchaseGroup(algosdk, { ref: o.ref, buyer: me.address, issuer: o.issuer, payTo: o.payTo, assetId: o.assetId, copyId: o.copyId, algoMicro: o.algoMicro, fee: o.fee, minFee: o.minFee, firstValid: o.firstValid, lastValid: o.lastValid, genesisID: o.genesisId, genesisHash: new Uint8Array(Buffer.from(o.genesisHash, 'base64')), ...change })
  return [...txns.slice(0, BUYERS).map(t => t.signTxn(me.sk)), new Uint8Array(Buffer.from(o.signed, 'base64'))]
}
const send = async (w: World, me: Wallet, o: any, change?: object) => { await w.node.sendRawTransaction(groupOf(me, o, change)).do(); w.node.tick() }
/** Gives a copy to somebody else, as wallets do. */
async function give(w: World, from: Wallet, to: Wallet, assetId: number) {
  const p: any = { ...await w.node.getTransactionParams().do(), flatFee: true, fee: 1000n }, t = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject
  await w.node.sendRawTransaction(t({ sender: to.address, receiver: to.address, assetIndex: assetId, amount: 0, suggestedParams: p }).signTxn(to.sk)).do(); w.node.tick()
  await w.node.sendRawTransaction(t({ sender: from.address, receiver: to.address, assetIndex: assetId, amount: 1, suggestedParams: p }).signTxn(from.sk)).do(); w.node.tick()
}

real('a whole purchase: the pictures are drawn, the card is made, the holder signs once, the team’s wallet gets exactly 10 ALGO; the copy stays where it is', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'leo'), before = w.node.algo(w.payTo), mine = w.node.algo(me.address)
  assert.deepEqual((await h.service().overview()), { network: 'testnet', issuer: w.issuer, payTo: w.payTo, algoMicro: 10_000_000, closed: null })
  assert.deepEqual((await h.service().overview(me.address)).copies, [{ assetId: copy.assetId, name: 'Zodiac Leo #1', sign: 'leo', copy: 1, title: 'The Radiant Heart', card: null }])
  const first: any = await h.service().buy(me.address, { copy: copy.assetId, design: look({ foil: 10 }) })
  assert.deepEqual([first.making.what, first.making.ready], ['pictures', { image: false, video: false }]); assert.equal((await w.rows('SELECT count(*)::int AS n FROM holo_mints'))[0].n, 0, 'nothing is made on the chain before')
  const o = await h.ask(me, copy.assetId, look({ foil: 10 }))
  assert.deepEqual([o.name, o.algoMicro, o.fee, o.payTo, o.look, o.copyId, o.lastValid - o.firstValid], ['Framed Leo #1', 10_000_000, 1000, w.payTo, first.making.look, copy.assetId, VALID_ROUNDS])
  await send(w, me, o)
  assert.deepEqual([w.node.algo(w.payTo) - before, mine - w.node.algo(me.address), w.node.holds(me.address, o.assetId), w.node.holds(me.address, copy.assetId), w.node.holds(w.issuer, o.assetId)], [TEN, TEN + 3000n, 1n, 1n, 0n])
  assert.equal((await h.service().ask(me.address, o.ref)).status, 'sold')
  const asset = (await w.node.getAssetByID(o.assetId).do()).params
  assert.deepEqual([asset.name, asset.unitName, asset.total, asset.decimals, asset.freeze, asset.clawback, asset.url], ['Framed Leo #1', 'ZFRAME', 1n, 0, undefined, undefined, `${origin}/api/holo-meta/${o.serial}#arc3`])
  assert.deepEqual((await h.service().overview(me.address)).copies![0].card, { assetId: o.assetId, name: 'Framed Leo #1', image: `/api/holo-image/${o.look}.png` })
  await assert.rejects(h.service().buy(me.address, { copy: copy.assetId, design: look() }), says('already_framed', 409))
  assert.deepEqual(h.drawn, ['image bex-v31-leo', 'video bex-v31-leo'])
})

real('only who holds the copy: not a stranger, not who has given it away, and not with somebody else’s offer; the new holder may. The network itself says so too', async w => {
  const h = holoOf(w), me = w.wallet(), other = w.wallet(), copy = await buyNow(w, me, 'aries')
  await assert.rejects(h.service().buy(other.address, { copy: copy.assetId, design: look() }), says('copy_not_held', 403))
  const mine = await h.ask(me, copy.assetId)
  await give(w, me, other, copy.assetId)
  await assert.rejects(h.service().buy(me.address, { copy: copy.assetId, design: look() }), says('copy_not_held', 403))
  const algo = w.node.algo(me.address); await assert.rejects(w.node.sendRawTransaction(groupOf(me, mine)).do(), /underflow/, 'an offer from before is worth nothing without the copy'); assert.equal(w.node.algo(me.address), algo, 'and nothing is paid')
  await assert.rejects(w.node.sendRawTransaction(groupOf(other, mine)).do(), /incomplete group|signature/)
  await assert.rejects(h.service().ask(other.address, mine.ref), says('offer_missing', 404))
  const theirs = await h.ask(other, copy.assetId, look({ foil: 1 })); assert.equal(theirs.assetId, mine.assetId, 'the same card, whoever has it'); await send(w, other, theirs)
  assert.equal((await h.service().ask(me.address, mine.ref)).taken, true)
  for (const wrong of [undefined, 0, 1.5, '7', 123456789, theirs.assetId]) await assert.rejects(h.service().buy(other.address, { copy: wrong as any, design: look() }), says('copy_unknown', 404))
})

real('nothing of an offer can be changed: another price, receiver, copy or card, or the proof left out, and the whole group is refused', async w => {
  const h = holoOf(w), me = w.wallet(), a = await buyNow(w, me, 'aries'), b = await buyNow(w, me, 'taurus'), o = await h.ask(me, a.assetId), paid = w.node.algo(w.payTo)
  for (const change of [{ algoMicro: 1 }, { payTo: me.address }, { copyId: b.assetId }, { assetId: b.assetId }, { fee: 2000 }]) await assert.rejects(w.node.sendRawTransaction(groupOf(me, o, change)).do(), /incomplete group/, JSON.stringify(change))
  const raw = groupOf(me, o); await assert.rejects(w.node.sendRawTransaction([raw[0], raw[1], raw[3]]).do(), /incomplete group/); await assert.rejects(w.node.sendRawTransaction(raw.slice(3)).do(), /incomplete group/)
  assert.deepEqual([w.node.algo(w.payTo), w.node.holds(w.issuer, o.assetId)], [paid, 1n])
})

real('two looks of one copy are offered, and only one can be paid: the card has the look that was paid for, whichever was asked for last', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'virgo'), one = await h.ask(me, copy.assetId, look({ foil: 1 })), two = await h.ask(me, copy.assetId, look({ foil: 2 }))
  assert.deepEqual([one.assetId === two.assetId, one.look === two.look, (await w.rows('SELECT count(*)::int AS n FROM holo_mints'))[0].n], [true, false, 1], 'one asset for both')
  assert.match((await h.service().cardOf(one.serial) as any).image, new RegExp(two.look), 'not sold: the newest look that is offered'); assert.equal(await h.service().cardOf(999), null)
  await send(w, me, one); await assert.rejects(w.node.sendRawTransaction(groupOf(me, two)).do(), /underflow/)
  // a wallet asks at once, before the page has told the server anything
  const said: any = await h.service().cardOf(one.serial)
  assert.deepEqual([said.name, said.image, said.animation_url, said.properties.copy_asset_id, said.properties.traits], ['Framed Virgo #1', `${origin}/api/holo-image/${one.look}.png`, `${origin}/api/holo-video/${one.look}.mp4`, copy.assetId, { Sign: 'Virgo', Copy: '1 of 100', Frame: 'COZMC Holo Frame', Artist: 'SOL' }])
  const bytes = Buffer.from(await (await h.file(one.look, 'image')).arrayBuffer()); assert.equal(said.image_integrity, `sha256-${createHash('sha256').update(bytes).digest('base64')}`)
  assert.deepEqual([(await h.service().ask(me.address, one.ref)).status, (await h.service().ask(me.address, two.ref)).taken], ['sold', true])
})

real('a card that has left while nobody can say by which offer: it says nothing, rather than something wrong; and nobody is offered it', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'pisces'), one = await h.ask(me, copy.assetId, look({ foil: 1 })); await h.ask(me, copy.assetId, look({ foil: 2 }))
  await send(w, me, one); w.mood.silent.add('pending'); w.indexer.reads.silent = true
  await assert.rejects(h.service().cardOf(one.serial), says('temporarily_unavailable', 503)); await assert.rejects(h.service().buy(me.address, { copy: copy.assetId, design: look() }), says('temporarily_unavailable', 503))
  w.mood.silent.clear(); w.indexer.reads.silent = false; await h.service().review()
  assert.deepEqual((await w.rows("SELECT status, count(*)::int AS n FROM holo_offers GROUP BY status ORDER BY status")), [{ status: 'open', n: 1 }, { status: 'sold', n: 1 }]); assert.match((await h.service().cardOf(one.serial) as any).image, new RegExp(one.look))
})

real('asked again: the same offer while it has time, then a new one for the same card. An offer that ran out is over, and nothing was paid', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'libra'), one = await h.ask(me, copy.assetId)
  assert.equal((await h.ask(me, copy.assetId)).ref, one.ref); w.node.tick(VALID_ROUNDS - SAME_OFFER_ROUNDS + 1)
  const two = await h.ask(me, copy.assetId); assert.deepEqual([two.ref === one.ref, two.assetId === one.assetId], [false, true])
  w.node.tick(VALID_ROUNDS + 20); assert.deepEqual([(await h.service().ask(me.address, one.ref)).status, (await h.service().ask(me.address, two.ref)).status], ['over', 'over'])
  await send(w, me, await h.ask(me, copy.assetId)); assert.equal(w.node.holds(me.address, one.assetId), 1n)
})

real('twenty requests at once for one copy: one card, one row, one of each picture', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'gemini'), first: any = await h.service().buy(me.address, { copy: copy.assetId, design: look() })
  await Promise.all(Array.from({ length: 20 }, (_, i) => h.file(first.making.look, i % 2 ? 'image' : 'video'))); assert.deepEqual(h.drawn.sort(), ['image bex-v31-gemini', 'video bex-v31-gemini'])
  const got = await Promise.all(Array.from({ length: 20 }, () => h.service().buy(me.address, { copy: copy.assetId, design: look(), final: true }).catch(e => ({ error: e.message })))) as any[]
  w.node.tick(); const o = await h.ask(me, copy.assetId)
  assert.deepEqual([got.filter(g => g.error).map(g => g.error), new Set([...got.filter(g => g.offer).map(g => g.offer.assetId), o.assetId]).size], [[], 1])
  assert.equal(w.node.ledger().filter((t: any) => t.type === 'acfg' && t.assetConfig.unitName === 'ZFRAME').length, 1)
})

real('refused kindly, and nothing is made: too little ALGO, a design that isn’t one, the sale’s own wallets, too many looks, a day’s limit, and a minting wallet that is nearly empty', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'cancer'), buy = (design: any = look(), more = {}) => h.service(more).buy(me.address, { copy: copy.assetId, design })
  for (const wrong of [null, {}, { ...look(), foil: 101 }, { ...look(), text: 'x' }, 'look']) await assert.rejects(buy(wrong), says('design_invalid', 400))
  await assert.rejects(h.service().buy(w.payTo, { copy: copy.assetId, design: look() }), says('own_wallet', 403)); await assert.rejects(h.service().buy(w.issuer, { copy: copy.assetId, design: look() }), says('own_wallet', 403))
  const keeps = 200_000n, needed = TEN + 3000n + 100_000n; w.node.fund(me.address, { algo: keeps + needed - 1n }); await assert.rejects(buy(), says('not_enough_funds', 402))
  w.node.fund(me.address, { algo: keeps + needed + 6000n }); await h.ask(me, copy.assetId, look(), { quantum: true })
  w.node.fund(me.address, { algo: keeps + needed + 5999n }); await assert.rejects(h.service().buy(me.address, { copy: copy.assetId, design: look() }, { quantum: true }), says('not_enough_funds', 402)); w.node.fund(me.address, { algo: 1_000_000_000n })
  for (let i = 1; i < LOOKS_A_DAY; i++) await buy(look({ foil: i })); await assert.rejects(buy(look({ foil: 99 })), says('too_many_looks', 429)); assert.ok(await buy(look({ foil: 3 })), 'one that is there already can still be had')
  const next = await buyNow(w, me, 'leo'), again = (more = {}) => h.service(more).buy(me.address, { copy: next.assetId, design: look(), final: true })
  await w.rows("UPDATE holo_looks SET created_at = now() - interval '2 days'"); const m: any = await again(); await h.file(m.making.look, 'image'); await h.file(m.making.look, 'video')
  await assert.rejects(again({ dailyCap: 1 }), says('daily_cap_reached', 429))
  const { spendableAlgo } = await w.sale().info(); w.node.fund(w.issuer, { algo: w.node.algo(w.issuer) - BigInt(Math.round(spendableAlgo! * 1e6)) + BigInt(KEPT_FOR_COPIES + ISSUER_COST_MICRO - 1) }); await assert.rejects(again(), says('issuer_low', 503))
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM holo_mints'))[0].n, 1)
})

real('a quantum account pays three fees for each of its three transactions', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'scorpio'), o = await h.ask(me, copy.assetId, look(), { quantum: true }); assert.deepEqual([o.fee, o.minFee], [3000, 1000]); await send(w, me, o); assert.equal(w.node.holds(me.address, o.assetId), 1n)
})

real('on MainNet nothing is sold before Mark approves it, nor from or for another wallet than the file names', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'taurus'), signer = { address: w.issuer, manager: 'M', sign: async () => new Uint8Array() }, cards = { signer: async () => signer, info: async () => ({}) }
  const main = (terms: any) => createHoloMint({ db: w.db, cards: cards as any, algod: w.node as any, indexer: w.indexer as any, origin, mainnet: true, terms }).buy(me.address, { copy: copy.assetId, design: look() }), good = { ...h.terms, issuer: w.issuer, manager: 'M', approved: true }
  await assert.rejects(main({ ...good, approved: false }), says('not_open', 409))
  for (const [change, code] of [[{ issuer: account().address }, 'mint_setup_other_issuer'], [{ manager: 'N' }, 'mint_setup_other_manager'], [{ algo: 0 }, 'mint_setup_bad_terms'], [{ payTo: w.issuer, issuer: null }, 'mint_setup_bad_pay_to']] as const) await assert.rejects(main({ ...good, ...change }), (e: any) => e.code === code)
  await assert.rejects(main(good), says('copy_unknown', 404), 'a TestNet copy is none on MainNet')
})

real('the pictures: made once and kept; a failure waits; a lost one that comes out different is never put in its place; a player may ask for a part', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'leo'), { making: { look: it } }: any = await h.service().buy(me.address, { copy: copy.assetId, design: look() })
  assert.equal((await h.file('f'.repeat(32), 'image')).status, 404)
  const failed = await h.file(it, 'image', { draw: async () => { throw new Error('no canvas') } }); assert.equal(failed.status, 503); assert.equal((await h.file(it, 'image')).status, 503, 'not at once again')
  await w.rows("UPDATE holo_media SET last_try_at = now() - interval '1 hour'"); const good = await h.file(it, 'image'); assert.deepEqual([good.status, good.headers.get('content-type'), good.headers.get('cache-control')], [200, 'image/png', 'public, max-age=31536000, immutable'])
  const bytes = Buffer.from(await good.arrayBuffer()), part = await h.file(it, 'image', { headers: { range: 'bytes=2-5' } }); assert.deepEqual([part.status, part.headers.get('content-range'), await part.text()], [206, `bytes 2-5/${bytes.length}`, bytes.subarray(2, 6).toString()])
  h.kept.clear(); await w.rows("UPDATE holo_media SET last_try_at = now() - interval '1 hour'"); assert.equal((await h.file(it, 'image', { draw: async () => Buffer.from('another') })).status, 503)
  await w.rows("UPDATE holo_media SET last_try_at = now() - interval '1 day'"); assert.equal(sha(Buffer.from(await (await h.file(it, 'image')).arrayBuffer())), sha(bytes))
})

real('the card is made only once the buyer has seen the finished pictures; and from the moment it is written down it says what it is, before anybody pays: wallets ask within seconds', async w => {
  const h = holoOf(w), me = w.wallet(), copy = await buyNow(w, me, 'capricorn'), buy = (final: boolean): Promise<any> => h.service().buy(me.address, { copy: copy.assetId, design: look({ foil: 7 }), final })
  const { making } = await buy(true); assert.equal(making.what, 'pictures', 'not even if it is asked for before they are there'); await h.file(making.look, 'image'); await h.file(making.look, 'video')
  assert.deepEqual((await buy(false)).making.ready, { image: true, video: true }); assert.equal((await w.rows('SELECT count(*)::int AS n FROM holo_mints'))[0].n, 0)
  w.mood.lose = 1; await buy(true); const [{ serial, status }] = await w.rows('SELECT serial, status FROM holo_mints'); assert.notEqual(status, 'confirmed')
  const said: any = await h.service().cardOf(Number(serial)); assert.deepEqual([said.name, said.image, said.properties.look], ['Framed Capricorn #1', `${origin}/api/holo-image/${making.look}.png`, making.look]); assert.match(said.image_integrity, /^sha256-/)
})
