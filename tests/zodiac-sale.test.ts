/* The sale of the Zodiac editions (netlify/cozmling/zodiac-sale.mjs, zodiac-mint.mjs; docs/zodiac-sale.md): the terms, the three transactions of a purchase, who gets which copy, also when many ask at once,
   what has become of an offer, and what a copy says of itself. The parts with a database run on real PostgreSQL when COZMLING_TEST_DATABASE_URL names one, against a node in memory that keeps the
   network's own rules (fixtures/sale-chain.ts). */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import algosdk from 'algosdk'
import file from '../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { createMintService, ISSUER_COST_MICRO } from '../netlify/cozmling/mint.mjs'
import { zodiacSaleFor } from '../netlify/cozmling/mint-runtime.mjs'
import { openFor, readConfig } from '../netlify/cozmling/runtime.mjs'
import { ARTWORKS, copyMetadata, findCopy, notPinned, traitsOf, ZODIAC_KIND } from '../netlify/cozmling/zodiac-mint.mjs'
import { createZodiacSale, MOST_WAITING, SAME_OFFER_ROUNDS, VALID_ROUNDS } from '../netlify/cozmling/zodiac-sale.mjs'
import { AT, BUYERS, copyName, priceMicro, purchaseGroup, SIGNS, termsFault } from '../src/zodiac/purchase.mjs'
import { account, buyNow, group, origin, pay, PRICE, real, testDb } from './fixtures/zodiac-world'

const LIVE = 'https://cozmc.live'
type Wallet = ReturnType<typeof account>
const dec = (note?: Uint8Array) => new TextDecoder().decode(note ?? new Uint8Array())
/** The refusal that is wanted, by its code and status. */
const says = (code: string, status: number) => (e: any) => { assert.deepEqual([e.message, e.status], [code, status]); return true }

/* ---------- without a database ---------- */

test('the terms are Mark’s: 100 of each of the twelve, 20 ALGO, paid to the team’s wallet, credited to SOL', () => {
  assert.equal(termsFault(file), null)
  assert.deepEqual([file.supply, file.algo, priceMicro(file), file.payTo, file.credit, SIGNS.length], [100, 20, 20_000_000, '32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M', 'SOL', 12])
  assert.equal(file.issuer, 'R2OM4YWUGXVNNPE5NSNULJ3GKMWAFUUC4JVS5BBLVZ2C5VKLIZL5IUYS6U', 'the minting wallet that Mark made for it')
  for (const wallet of [file.payTo, file.issuer]) assert.equal(algosdk.Address.fromString(wallet).toString(), wallet)
  for (const wrong of [null, {}, { ...file, supply: 0 }, { ...file, supply: 1.5 }, { ...file, supply: '100' }, { ...file, algo: 0 }, { ...file, algo: -1 }, { ...file, algo: 0.0000001 }, { ...file, algo: '20' }, { ...file, payTo: 'cozmc.algo' },
    { ...file, issuer: undefined }, { ...file, issuer: file.payTo }, { ...file, credit: ' ' }, { ...file, approved: 'yes' }]) assert.equal(typeof termsFault(wrong), 'string', JSON.stringify(wrong))
})

test('the three transactions of a purchase, field by field, in one group: the buyer signs two, the minting wallet the third', () => {
  const buyer = account().address, issuer = account().address, payTo = account().address, genesisHash = new Uint8Array(32).fill(4), ref = 'a'.repeat(24)
  const txns: any[] = purchaseGroup(algosdk, { ref, buyer, issuer, payTo, assetId: 900, algoMicro: 20_000_000, fee: 3000, minFee: 1000, firstValid: 50, lastValid: 250, genesisID: 'testnet-v1.0', genesisHash })
  const plain = (t: any) => ({ type: t.type, from: String(t.sender), fee: t.fee, first: t.firstValid, last: t.lastValid, net: [t.genesisID, t.genesisHash], note: dec(t.note), lease: t.lease, rekey: t.rekeyTo,
    ...(t.payment && { to: String(t.payment.receiver), amount: t.payment.amount, close: t.payment.closeRemainderTo }), ...(t.assetTransfer && { to: String(t.assetTransfer.receiver), asset: t.assetTransfer.assetIndex, amount: t.assetTransfer.amount, close: t.assetTransfer.closeRemainderTo, takenFrom: t.assetTransfer.assetSender }) })
  const all = { first: 50n, last: 250n, net: ['testnet-v1.0', genesisHash], lease: undefined, rekey: undefined, close: undefined, note: '' }, asset = { ...all, type: 'axfer', takenFrom: undefined }
  assert.deepEqual(txns.map(plain), [
    { ...asset, from: buyer, to: buyer, asset: 900n, amount: 0n, fee: 3000n },
    { ...all, type: 'pay', from: buyer, to: payTo, amount: 20_000_000n, fee: 3000n, note: `cozmc:zodiac:v1:pay:${ref}` },
    { ...asset, from: issuer, to: buyer, asset: 900n, amount: 1n, fee: 1000n, note: `cozmc:zodiac:v1:sale:${ref}` },
  ])
  assert.deepEqual([AT, BUYERS], [{ accept: 0, pay: 1, send: 2 }, 2])
  const groups = txns.map(t => t.group); for (const t of txns) t.group = undefined
  for (const g of groups) assert.deepEqual(g, algosdk.computeGroupID(txns))
})

test('the pictures are the ones that were sold from the first day on (if this fails, put the file back, never change the fingerprint); what a copy says of itself is what Mark approved', () => {
  for (const sign of SIGNS) {
    const { picture, sha256 } = ARTWORKS[sign], bytes = readFileSync(`public${picture}`)
    assert.equal(createHash('sha256').update(bytes).digest('hex'), sha256, sign)
  }
  const row = { network: 'mainnet', sign: 'aries', copy_number: 7, traits: traitsOf('aries', 7, file) }, picture = `${LIVE}/nft/zodiac/aries.webp`
  const said = {
    name: 'Zodiac Aries #7',
    description: 'The Pathfinder, the Aries artwork of the COZMC Zodiac - Starprints collection: copy 7 of 100. Art by SOL. This NFT is a numbered collectible copy of the artwork; the copyright in the artwork stays with the artist.',
    image: picture, image_integrity: `sha256-${createHash('sha256').update(readFileSync('public/nft/zodiac/aries.webp')).digest('base64')}`, image_mimetype: 'image/webp', external_url: `${LIVE}/#/community/gallery/zodiac-starprints`,
    properties: { traits: { Sign: 'Aries', Edition: '7 of 100', Supply: 100, Artist: 'SOL' }, collection: 'Zodiac - Starprints', series: 'The Zodiac Reapers', sign: 'Aries', title: 'The Pathfinder', edition: 7, supply: 100, artist: 'SOL', network: 'mainnet' },
  }
  assert.deepEqual(copyMetadata(row, LIVE, {} as any), said)
  // on IPFS: the picture is named from there, and the site's copy of it beside it
  const cid = `bafybei${'a'.repeat(52)}`
  assert.deepEqual(copyMetadata(row, LIVE, { aries: cid } as any), { ...said, image: `ipfs://${cid}`, properties: { ...said.properties, image_https: picture } })
  assert.equal(copyMetadata({ ...row, network: 'testnet' }, LIVE, {} as any).description.startsWith('Minted on Algorand TestNet as a rehearsal; it has no value. '), true)
  // it keeps the credit and the number of copies that it was sold with, whatever the file says later
  assert.equal(copyMetadata({ ...row, traits: traitsOf('aries', 7, { ...file, credit: 'BEX', supply: 50 }) }, LIVE, {} as any).properties.traits.Artist, 'BEX')
  assert.deepEqual([notPinned({} as any).length, notPinned(Object.fromEntries(SIGNS.map(s => [s, cid])) as any), notPinned({ ...Object.fromEntries(SIGNS.map(s => [s, cid])), leo: 'soon' } as any)], [12, [], ['leo']])
})

test('the settings: off unless switched on; TestNet unless both MainNet switches are set; MainNet only from cozmc.live, with a minting wallet of its own', () => {
  const words = (w: Wallet) => algosdk.secretKeyToMnemonic(w.sk), env: Record<string, string> = { COZMC_ZODIAC_NETWORK: 'mainnet', COZMC_ZODIAC_MAINNET: '1', COZMC_ZODIAC_ISSUER_MNEMONIC: words(account()), COZMC_ZODIAC_MANAGER: account().address }
  const at = (over = {}, where = LIVE) => zodiacSaleFor({ origin: where }, null, { ...env, ...over } as any)
  assert.deepEqual([at().network, at({ COZMC_ZODIAC_MAINNET: '' }).network, at({ COZMC_ZODIAC_NETWORK: '' }).network, at({ COZMC_ZODIAC_MAINNET: 'yes' }).network], ['mainnet', 'testnet', 'testnet', 'testnet'])
  // the Starprints' or the cards' wallet never takes its place
  const others = { COZMC_ZODIAC_ISSUER_MNEMONIC: '', COZMC_STARPRINT_ISSUER_MNEMONIC: words(account()), COZMC_CARD_ISSUER_MNEMONIC: words(account()), COZMC_STARPRINT_MANAGER: account().address }
  for (const [over, code] of [[others, 'mint_setup_no_issuer_key'], [{ COZMC_ZODIAC_MANAGER: 'cozmc.algo' }, 'mint_setup_bad_manager'], [{ COZMC_ZODIAC_ISSUER_ADDRESS: account().address }, 'mint_setup_issuer_key_not_this_address']] as [object, string][]) assert.throws(() => at(over), (e: any) => e.code === code, code)
  assert.throws(() => at({}, origin), (e: any) => e.code === 'mint_setup_wrong_origin')
  const switches = (over = {}) => readConfig('deploy-preview', { COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: origin, ...over } as any)!.switches
  assert.deepEqual([switches().zodiacSale, switches().zodiacSalePaused, switches({ COZMC_ZODIAC_MINT: '1', COZMC_ZODIAC_PAUSED: '1' }).zodiacSale, switches({ COZMC_ZODIAC_PAUSED: '1' }).zodiacSalePaused, switches({ COZMC_ZODIAC_MINT: 'yes' }).zodiacSale], [false, false, true, true, false])
  // a word for "paused" that isn't the expected one pauses all the same; only nothing and 0 don't
  for (const [word, paused] of [['', false], ['0', false], [' 0 ', false], ['1', true], ['1 ', true], ['true', true], ['yes', true], ['on', true]] as [string, boolean][]) assert.equal(switches({ COZMC_ZODIAC_PAUSED: word }).zodiacSalePaused, paused, `"${word}"`)
  // open for whom the setting names, and for nobody without it or with a slip in it
  const me = account().address, open = (wallet: string | null, whom?: string) => openFor(wallet, 'FOR', { ...(whom !== undefined && { FOR: whom }) } as any)
  for (const whom of [undefined, '', '   ', 'everyone', 'Everybody', '1', me.slice(1), account().address]) assert.deepEqual([open(me, whom), open(null, whom)], [false, false], `"${whom}"`)
  assert.deepEqual([open(me, me), open(me, ` ${me} `), open(null, me), open(me, 'everybody'), open(null, 'everybody')], [true, true, false, true, true])
})

/* ---------- on real PostgreSQL ---------- */

real('a whole purchase: the copy is made, the buyer signs once, the team’s wallet gets exactly 20 ALGO and the buyer copy #1; then it counts', async w => {
  const me = w.wallet(), { offer } = await w.sale().buy(me.address, 'aries') as any, { txns } = group(me, offer)
  assert.deepEqual({ ...offer, ref: 0, assetId: 0, signed: 0, payTxid: 0, sendTxid: 0, genesisHash: 0 }, { ref: 0, status: 'open', serial: 1, name: 'Zodiac Aries #1', sign: 'aries', title: 'The Pathfinder', copy: 1, supply: 100, assetId: 0, network: 'testnet', lastValid: offer.firstValid + VALID_ROUNDS, payTxid: 0, sendTxid: 0,
    issuer: w.issuer, payTo: w.payTo, algoMicro: 20_000_000, fee: 1000, minFee: 1000, firstValid: offer.firstValid, genesisId: 'testnet-v1.0', genesisHash: 0, signed: 0 })
  assert.deepEqual([txns[AT.pay].txID(), txns[AT.send].txID()], [offer.payTxid, offer.sendTxid], 'the page builds the very same group')
  const { params } = await w.node.getAssetByID(offer.assetId).do()
  assert.deepEqual([params.creator, params.total, params.decimals, params.unitName, params.name, params.url, params.freeze ?? '', params.clawback ?? '', params.defaultFrozen ?? false], [w.issuer, 1n, 0, 'ZODIAC', 'Zodiac Aries #1', `${origin}/api/zodiac-meta/1#arc3`, '', '', false])
  assert.match(dec(w.node.ledger()[0].note), /^cozmc:zodiac:v1:[a-f0-9]{24}:aries:1$/)
  assert.deepEqual([(await w.sale().overview(me.address)).sold.aries, (await w.sale().overview(me.address)).mine], [0, []], 'offered is not sold')
  await pay(w, me, offer)
  assert.deepEqual([w.node.algo(w.payTo), w.node.holds(me.address, offer.assetId), w.node.holds(w.issuer, offer.assetId), w.node.algo(me.address)], [PRICE, 1n, 0n, 100_000_000n - PRICE - 2000n])
  const { sold, mine, closed, ...more } = await w.sale().overview(me.address)
  assert.deepEqual([sold, closed, more], [{ ...Object.fromEntries(SIGNS.map(s => [s, 0])), aries: 1 }, null, { network: 'testnet', issuer: w.issuer, payTo: w.payTo, algoMicro: 20_000_000, supply: 100 }])
  assert.deepEqual(mine.map(({ at, ...m }: any) => [Number.isFinite(Date.parse(at)), m]), [[true, { serial: 1, name: 'Zodiac Aries #1', sign: 'aries', title: 'The Pathfinder', copy: 1, supply: 100, assetId: offer.assetId, payTxid: offer.payTxid, sendTxid: offer.sendTxid }]])
  assert.deepEqual((await w.sale().overview()).mine, [], 'nobody else is told whose it is')
  assert.equal(copyMetadata(await findCopy(w.db, 1), origin, {} as any).name, 'Zodiac Aries #1'); assert.equal(await findCopy(w.db, 2), null)
})

real('one of each sign per wallet, also once it has been given away; another sign and another wallet get theirs', async w => {
  const me = w.wallet(), friend = w.wallet(), offer = await buyNow(w, me, 'leo')
  await assert.rejects(w.sale().buy(me.address, 'leo'), says('already_yours', 409))
  const sp = await w.node.getTransactionParams().do(), give = algosdk.assignGroupID([algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: friend.address, receiver: friend.address, assetIndex: offer.assetId, amount: 0, suggestedParams: sp }),
    algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: me.address, receiver: friend.address, assetIndex: offer.assetId, amount: 1, suggestedParams: sp })])
  await w.node.sendRawTransaction([give[0].signTxn(friend.sk), give[1].signTxn(me.sk)]).do(); w.node.tick()
  await assert.rejects(w.sale().buy(me.address, 'leo'), says('already_yours', 409))
  assert.equal((await buyNow(w, friend, 'leo')).name, 'Zodiac Leo #2', 'who was given one can still buy one')
  assert.equal((await buyNow(w, me, 'virgo')).name, 'Zodiac Virgo #1')
  assert.deepEqual((await w.sale().overview(me.address)).mine.map((m: any) => m.name), ['Zodiac Virgo #1', 'Zodiac Leo #1'])
})

real('asked again, the same offer comes as long as it has time; then a new one for the same copy, and only one of them can go through', async w => {
  const me = w.wallet(), one = (await w.sale().buy(me.address, 'libra') as any).offer
  assert.deepEqual((await w.sale().buy(me.address, 'libra') as any).offer, one)
  w.node.tick(VALID_ROUNDS - SAME_OFFER_ROUNDS - 1); assert.equal((await w.sale().buy(me.address, 'libra') as any).offer.ref, one.ref)
  w.node.tick(5); const two = (await w.sale().buy(me.address, 'libra') as any).offer
  assert.deepEqual([two.ref === one.ref, two.assetId === one.assetId, two.copy], [false, true, 1])
  await pay(w, me, one)
  await assert.rejects(w.node.sendRawTransaction(group(me, two).raw).do(), /underflow/)
  assert.equal(w.node.algo(w.payTo), PRICE, 'paid once')
  assert.deepEqual([(await w.sale().ask(me.address, two.ref)).status, (await w.sale().ask(me.address, one.ref)).status], ['open', 'sold'])
  w.node.tick(VALID_ROUNDS + 12); assert.equal((await w.sale().ask(me.address, two.ref)).status, 'over')
  assert.equal((await w.sale().overview()).sold.libra, 1)
})

real('a copy that isn’t bought is the next one offered of its sign; no number is lost', async w => {
  const a = w.wallet(), b = w.wallet(), one = (await w.sale().buy(a.address, 'pisces') as any).offer
  assert.equal((await w.sale().buy(b.address, 'pisces') as any).offer.name, 'Zodiac Pisces #2', 'while the first may still be bought, the other gets the next number')
  w.node.tick(VALID_ROUNDS + 12)
  await assert.rejects(w.node.sendRawTransaction(group(a, one).raw).do(), /txn dead/)
  const c = w.wallet(), next = (await w.sale().buy(c.address, 'pisces') as any).offer
  assert.deepEqual([next.name, next.assetId], ['Zodiac Pisces #1', one.assetId])
  await pay(w, c, next); assert.equal(w.node.holds(c.address, one.assetId), 1n)
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 2, 'nothing was made anew')
})

real('the last copies: thirty buyers at once for five. Everybody is offered one, whoever pays first has it, the others pay nothing and are told that all are sold', async w => {
  w.terms.supply = 5
  const buyers = Array.from({ length: 30 }, () => w.wallet()), got: any[] = await Promise.all(buyers.map(b => w.sale().buy(b.address, 'gemini')))
  // (a copy may still have been on its way for some of them: their pages ask again)
  for (let i = 0; i < 9; i++) for (const [n, r] of got.entries()) if (r.making) got[n] = await w.sale().buy(buyers[n].address, 'gemini')
  assert.ok(got.every(r => r.offer)); assert.deepEqual([...new Set(got.map(r => r.offer.copy))].sort(), [1, 2, 3, 4, 5])
  const paid = await Promise.all(got.map(({ offer }, n) => w.node.sendRawTransaction(group(buyers[n], offer).raw).do().then(() => true, e => { assert.match(e.message, /underflow/); return false }))); w.node.tick()
  assert.equal(paid.filter(Boolean).length, 5); assert.equal(w.node.algo(w.payTo), 5n * PRICE)
  for (const [n, b] of buyers.entries()) { assert.equal(w.node.algo(b.address), 100_000_000n - (paid[n] ? PRICE + 2000n : 0n)); assert.equal((await w.sale().ask(b.address, got[n].offer.ref)).status, paid[n] ? 'sold' : 'open') }
  for (const [n, b] of buyers.entries()) await assert.rejects(w.sale().buy(b.address, 'gemini'), says(paid[n] ? 'already_yours' : 'sold_out', 409))
  assert.deepEqual([(await w.sale().overview()).sold.gemini, (await w.sale().overview()).closed], [5, null], 'the other signs go on')
  w.node.tick(VALID_ROUNDS + 12); await w.sale().review(); assert.deepEqual(await w.rows('SELECT status, count(*)::int AS n FROM zodiac_offers GROUP BY status ORDER BY status'), [{ status: 'over', n: 25 }, { status: 'sold', n: 5 }])
})

real('nobody can keep copies from others, or have the minting wallet make them for nothing: a crowd that asks and never pays costs it forty copies of a sign at the most, and a buyer is served at once', async w => {
  for (let i = 0; i < 2 * MOST_WAITING; i++) { const { offer, making } = await w.sale().buy(w.wallet().address, 'aries') as any; if (making) w.node.tick(); else assert.ok(offer.copy <= MOST_WAITING) }
  assert.deepEqual(await w.rows('SELECT count(*)::int AS n, max(copy_number) AS last FROM zodiac_mints'), [{ n: MOST_WAITING, last: MOST_WAITING }])
  const me = w.wallet(), offer = await buyNow(w, me, 'aries'); assert.equal(w.node.holds(me.address, offer.assetId), 1n)
  // one copy is gone, so one may be made again; the number that a buyer gets is still among the lowest
  const next = (await w.sale().buy(w.wallet().address, 'aries') as any).offer; assert.equal(next.copy, MOST_WAITING + 1)
  // the last copy of a sign, watched by somebody who never pays, for as long as they like
  w.terms.supply = 1; const watcher = w.wallet(); await w.sale().buy(watcher.address, 'leo'); await buyNow(w, w.wallet(), 'leo'); await assert.rejects(w.sale().buy(watcher.address, 'leo'), says('sold_out', 409))
})

real('the opening: thirty buyers press for the same sign at the same moment. Each gets a copy of their own, and every purchase goes through', async w => {
  const buyers = Array.from({ length: 30 }, () => w.wallet()), got: any[] = await Promise.all(buyers.map(b => w.sale().buy(b.address, 'leo')))
  for (let i = 0; i < 9 && got.some(r => !r.offer); i++) { w.node.tick(); await Promise.all(got.map(async (r, n) => { if (!r.offer) got[n] = await w.sale().buy(buyers[n].address, 'leo') })) }
  assert.equal(new Set(got.map(r => r.offer.copy)).size, 30)
  await Promise.all(got.map(({ offer }, n) => w.node.sendRawTransaction(group(buyers[n], offer).raw).do())); w.node.tick()
  assert.equal(w.node.algo(w.payTo), 30n * PRICE); assert.equal((await Promise.all(buyers.map((b, n) => w.sale().ask(b.address, got[n].offer.ref)))).filter(o => o.status === 'sold').length, 30)
})

/** Leaves the minting wallet enough for so many copies, made and sent. */
const leave = async (w: any, copies: number) => { const { spendableAlgo } = await w.sale().info(); w.node.fund(w.issuer, { algo: w.node.algo(w.issuer) - BigInt(Math.round(spendableAlgo * 1e6)) + BigInt(copies * ISSUER_COST_MICRO) }) }
real('the minting wallet has little left: a crowd that wants one sign and never pays can’t use it up, for one copy of every other sign is always paid for', async w => {
  await leave(w, 15); for (let i = 0; i < 25; i++) if ((await w.sale().buy(w.wallet().address, 'aries') as any).making) w.node.tick()
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 4, 'fifteen, less one for each of the eleven others')
  const me = w.wallet(1_000_000_000n); for (const sign of SIGNS) await buyNow(w, me, sign)
  assert.equal(w.node.algo(w.payTo), 12n * PRICE); await assert.rejects(w.sale().buy(w.wallet().address, 'leo'), says('issuer_low', 503)); assert.ok((await w.sale().buy(w.wallet().address, 'aries') as any).offer, 'what is made already can still be bought')
})
real('… and nothing is kept back for a sign that is sold out', async w => {
  w.terms.supply = 2; const [a, b] = [w.wallet(1_000_000_000n), w.wallet(1_000_000_000n)]; for (const sign of SIGNS.slice(2)) for (const who of [a, b]) await buyNow(w, who, sign)
  await leave(w, 3); const got = []; for (const sign of [SIGNS[0], SIGNS[0], SIGNS[1]]) got.push((await w.sale().buy(w.wallet().address, sign) as any).offer.name); assert.deepEqual(got, ['Zodiac Aries #1', 'Zodiac Aries #2', 'Zodiac Taurus #1'])
})

real('of two buyers of one copy the first has it. The other’s payment fails whole, and they are offered the next copy at once, not when the old offer runs out', async w => {
  w.terms.supply = 2; const [a, b, c] = [w.wallet(), w.wallet(), w.wallet()], one = (await w.sale().buy(a.address, 'libra') as any).offer, two = (await w.sale().buy(b.address, 'libra') as any).offer, three = (await w.sale().buy(c.address, 'libra') as any).offer
  assert.deepEqual([one.copy, two.copy, three.copy, three.ref === one.ref], [1, 2, 1, false], 'the third is offered the one that was offered first')
  await pay(w, c, three); await assert.rejects(w.node.sendRawTransaction(group(a, one).raw).do(), /underflow/); assert.equal(w.node.algo(a.address), 100_000_000n)
  const again = (await w.sale().buy(a.address, 'libra') as any).offer; assert.equal(again.copy, 2); await pay(w, a, again); assert.equal((await w.sale().ask(a.address, again.ref)).status, 'sold')
  assert.deepEqual([w.node.holds(a.address, two.assetId), (await w.sale().overview()).sold.libra], [1n, 2]); await assert.rejects(w.sale().buy(b.address, 'libra'), says('sold_out', 409))
})

real('all twelve sold out: the sale says so', async w => {
  w.terms.supply = 1; const me = w.wallet(1_000_000_000n)
  for (const sign of SIGNS) await buyNow(w, me, sign)
  const { closed, sold, mine } = await w.sale().overview(me.address)
  assert.deepEqual([closed, Object.values(sold), mine.length, w.node.algo(w.payTo)], ['sold_out', Array(12).fill(1), 12, 12n * PRICE])
})

real('nothing of an offer can be changed: another price, another receiver, another buyer or another copy, and the network refuses the whole group', async w => {
  const me = w.wallet(), thief = w.wallet(), { offer } = await w.sale().buy(me.address, 'taurus') as any, other = (await w.sale().buy(thief.address, 'taurus') as any).offer
  for (const change of [{ algoMicro: 1 }, { payTo: thief.address }, { assetId: other.assetId }, { fee: 1500 }]) await assert.rejects(w.node.sendRawTransaction(group(me, offer, change).raw).do(), /incomplete group/, JSON.stringify(change))
  await assert.rejects(w.node.sendRawTransaction(group(thief, offer).raw).do(), /incomplete group|signature/)
  await assert.rejects(w.node.sendRawTransaction(group(me, offer).raw.slice(2)).do(), /incomplete group/, 'the minting wallet’s part alone is worth nothing')
  assert.deepEqual([w.node.algo(w.payTo), w.node.holds(w.issuer, offer.assetId)], [0n, 1n])
  await assert.rejects(w.sale().ask(thief.address, offer.ref), says('offer_missing', 404)); await assert.rejects(w.sale().ask(me.address, 'x'), says('offer_missing', 404))
})

real('who can’t buy: too little ALGO, the sale’s own two wallets, no such sign, the day’s copies gone, a minting wallet that is empty', async w => {
  const need = PRICE + 2000n + 100_000n + 100_000n
  await assert.rejects(w.sale().buy(w.wallet(need - 1n).address, 'aries'), says('not_enough_funds', 402)); assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 0, 'nothing is made for it')
  const just = w.wallet(need); assert.equal((await buyNow(w, just, 'aries')).copy, 1)
  for (const own of [w.issuer, w.payTo]) await assert.rejects(w.sale().buy(own, 'aries'), says('own_wallet', 403))
  for (const sign of ['Aries', 'ophiuchus', undefined, 7]) await assert.rejects(w.sale().buy(w.wallet().address, sign as any), says('sign_unknown', 400))
  // the day's copies: only what is sold counts, never what somebody only looks at
  for (const sign of ['leo', 'virgo', 'libra']) await w.sale().buy(w.wallet().address, sign)
  assert.equal((await w.sale({ dailyCap: 2 }).buy(w.wallet().address, 'pisces') as any).offer.copy, 1); await assert.rejects(w.sale({ dailyCap: 1 }).buy(w.wallet().address, 'pisces'), says('daily_cap_reached', 429))
  // the minting wallet: enough for one more copy, and then for none. What is made already can still be bought
  const { spendableAlgo } = await w.sale().info(), waits = BigInt((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints WHERE offer_ref IS NULL'))[0].n)
  w.node.fund(w.issuer, { algo: w.node.algo(w.issuer) - BigInt(Math.round(spendableAlgo! * 1e6)) + BigInt(ISSUER_COST_MICRO) + waits * 1000n })
  assert.equal((await w.sale().buy(w.wallet().address, 'scorpio') as any).offer.copy, 1); await assert.rejects(w.sale().buy(w.wallet().address, 'capricorn'), says('issuer_low', 503))
  assert.equal((await buyNow(w, w.wallet(), 'scorpio')).copy, 1, 'offered to a second buyer, who pays first')
})

real('a quantum account pays three times the network fee for each of its two, and an offer made for it is not one for an ordinary wallet', async w => {
  const me = w.wallet(), { offer } = await w.sale().buy(me.address, 'aquarius', { quantum: true }) as any
  assert.deepEqual([offer.fee, offer.minFee], [3000, 1000])
  const plain = (await w.sale().buy(me.address, 'aquarius') as any).offer
  assert.deepEqual([plain.fee, plain.ref === offer.ref, plain.assetId === offer.assetId], [1000, false, true])
  assert.equal((await w.sale().buy(me.address, 'aquarius', { quantum: true }) as any).offer.ref, offer.ref)
})

real('MainNet’s conditions: Mark’s approval, the minting wallet that the page knows, every picture on IPFS; and a payee that can be one', async w => {
  const { manager } = await createMintService({ db: w.db, origin, algod: w.node as any, indexer: w.indexer as any, kind: ZODIAC_KIND }).signer() as any
  const me = w.wallet(), named = { ...w.terms, issuer: w.issuer, manager: String(manager) }, main = (terms: object, missing: string[] = []) => w.sale({ mainnet: true, terms, missing })
  const quiet = console.error; console.error = () => {}
  try {
    await assert.rejects(main({ ...named, approved: false }).buy(me.address, 'leo'), says('not_open', 409))
    for (const [terms, missing, code] of [[w.terms, [], 'mint_setup_other_issuer'], [{ ...named, issuer: account().address }, [], 'mint_setup_other_issuer'], [{ ...named, manager: account().address }, [], 'mint_setup_other_manager'], [named, ['leo'], 'mint_setup_pictures_not_pinned'], [{ ...named, payTo: 'A'.repeat(58) }, [], 'mint_setup_bad_pay_to'], [{ ...named, supply: 0 }, [], 'mint_setup_bad_terms']] as [any, string[], string][]) {
      await assert.rejects(main(terms, missing).buy(me.address, 'leo'), (e: any) => { assert.equal(e.code, code); return true }); assert.equal((await main(terms, missing).overview()).closed, 'not_open', code)
    }
    await assert.rejects(w.sale({ terms: { ...w.terms, payTo: w.issuer } }).buy(me.address, 'leo'), (e: any) => e.code === 'mint_setup_bad_pay_to')
    assert.equal((await main(named).overview()).closed, null)
  } finally { console.error = quiet }
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 0)
})

real('only the chain says what has become of an offer: a silent, slow or forgetful node or indexer never makes a sale of nothing, nor frees a copy that may be sold', async w => {
  const a = w.wallet(), { offer } = await w.sale().buy(a.address, 'cancer') as any, status = async () => (await w.sale().ask(a.address, offer.ref)).status
  w.mood.silent.add('all'); w.indexer.reads.silent = true; assert.equal(await status(), 'open'); await assert.rejects(w.sale().buy(a.address, 'cancer'), says('temporarily_unavailable', 503)); w.mood.silent.clear()
  // its window has closed, unpaid. The node says it has nothing, but it may be behind; the indexer says nothing
  w.node.tick(VALID_ROUNDS + 3); assert.equal(await status(), 'open')
  w.indexer.reads.silent = false; w.indexer.reads.behind = 20; assert.equal(await status(), 'open', 'an indexer from before the end doesn’t know')
  w.indexer.reads.behind = 0; assert.equal(await status(), 'over')
  // paid, and its page was closed: the node forgets it, the indexer is silent at first. The copy isn't offered to anybody else meanwhile
  const b = w.wallet(), two = (await w.sale().buy(b.address, 'cancer') as any).offer; assert.equal(two.assetId, offer.assetId)
  await pay(w, b, two); w.mood.forgets = true; w.indexer.reads.silent = true; w.node.tick(VALID_ROUNDS + 50)
  await w.sale().review(); assert.deepEqual([(await w.sale().overview()).sold.cancer, (await w.sale().ask(b.address, two.ref)).status], [0, 'open'], 'nobody can say yet')
  w.indexer.reads.silent = false
  await w.sale().review(); assert.equal((await w.sale().overview()).sold.cancer, 1, 'the watch writes it down')
  assert.deepEqual((await w.sale().overview(b.address)).mine.map((m: any) => m.copy), [1])
})

real('a copy that was sent away by hand isn’t offered any more: the sale goes on with the next', async w => {
  const a = w.wallet(), { offer } = await w.sale().buy(a.address, 'capricorn') as any; w.node.tick(VALID_ROUNDS + 12); await w.sale().review()
  w.node.fund(w.issuer, { asset: offer.assetId, amount: 0n })
  const quiet = console.error; let told = ''; console.error = (text: string) => { told = text }
  try { assert.equal((await w.sale().buy(w.wallet().address, 'capricorn') as any).offer.copy, 2) } finally { console.error = quiet }
  assert.match(told, /Zodiac Capricorn #1 isn't in the minting wallet/)
})

real('a mint that is lost on its way is made once, and the buyer’s page is told that it takes a moment', async w => {
  const me = w.wallet(); w.mood.stuck = true
  const first = await w.sale().buy(me.address, 'sagittarius') as any; assert.deepEqual(first, { making: { serial: 1, name: 'Zodiac Sagittarius #1' } })
  assert.deepEqual(await w.sale().buy(me.address, 'sagittarius'), first)
  w.mood.stuck = false; w.node.tick()
  const { offer } = await w.sale().buy(me.address, 'sagittarius') as any
  assert.deepEqual([offer.copy, w.node.ledger().filter((t: any) => t.type === 'acfg').length], [1, 1])
})

real('one of each sign per wallet also holds when two requests of one wallet cross: the first is still waiting for the node while the second is paid', async w => {
  const me = w.wallet(), real = w.node.accountAssetInformation; let hold: (() => void) | null = null, held = new Promise<void>(go => { hold = go }), reached: () => void, there = new Promise<void>(go => { reached = go }), first = true
  await w.sale().buy(w.wallet().address, 'aries'); w.node.tick(VALID_ROUNDS + 12); await w.sale().review()   // (#1 is made, and nobody wants it)
  const slow = { ...w.node, accountAssetInformation: (who: string, id: number) => { const q = real(who, id); return !first ? q : { do: async () => { first = false; const r = await q.do(); reached(); await held; return r } } } }
  const crossing = w.sale({ algod: slow, answerMs: 20_000 }).buy(me.address, 'aries').then((r: any) => r, e => e); await there
  const { offer } = await w.sale().buy(me.address, 'aries') as any; assert.equal(offer.copy, 1); await pay(w, me, offer); hold!()
  const late = await crossing; assert.ok(late.message || late.offer?.copy === 1, JSON.stringify(late.offer ?? late.message))
  await assert.rejects(w.sale().buy(me.address, 'aries'), (e: any) => ['already_yours', 'temporarily_unavailable'].includes(e.message)); assert.equal((await w.sale().overview(me.address)).mine.length, 1)
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_offers o JOIN zodiac_mints m ON m.serial = o.serial WHERE o.wallet_address = $1 AND m.copy_number <> 1', me.address))[0].n, 0, 'never offered another one')
})

real('a machine of the node that is far behind: one request writes down one new number at most, nobody is told that all are sold, and the number is made once it can be', async w => {
  const me = w.wallet(), real = w.node.getTransactionParams; w.node.tick(600)
  // (the sale's own questions go to a machine that is up to date, the engine's to one that is 450 rounds behind: what it signs is dead before it is sent)
  const old = { ...w.node, getTransactionParams: () => { const q = real(); return { do: async () => { const p = await q.do(); return { ...p, firstValid: p.firstValid - 450n, lastValid: p.lastValid - 450n } } } } }
  const service = createMintService({ db: w.db, origin, algod: old as any, indexer: w.indexer as any, kind: ZODIAC_KIND }), sale = createZodiacSale({ db: w.db, copies: service, algod: w.node as any, indexer: w.indexer as any, terms: w.terms, answerMs: 300 })
  w.indexer.reads.silent = true   // (nobody can say that those never went through)
  for (let i = 1; i < 5; i++) { const r: any = await sale.buy(me.address, 'leo').catch(e => e); assert.ok(r.making || r.message === 'temporarily_unavailable', JSON.stringify(r.message ?? r)); assert.ok((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n <= i) }
  assert.equal(w.node.ledger().length, 0); w.indexer.reads.silent = false
  let r: any; for (let i = 0; i < 4 && !r?.offer; i++) { r = await w.sale().buy(me.address, 'leo'); w.node.tick() }
  await pay(w, me, r.offer); assert.equal((await w.sale().ask(me.address, r.offer.ref)).status, 'sold')
})

real('a node that takes a question and never answers it: the buyer hears that the copy is being made, and the next request goes on from there', async w => {
  const me = w.wallet(), hangs = { ...w.node, statusAfterBlock: () => ({ do: () => new Promise(() => {}) }) }
  const service = createMintService({ db: w.db, origin, algod: hangs as any, indexer: w.indexer as any, kind: ZODIAC_KIND }), sale = createZodiacSale({ db: w.db, copies: service, algod: hangs as any, indexer: w.indexer as any, terms: w.terms, answerMs: 300, makingMs: 400 })
  const began = Date.now(), first: any = await sale.buy(me.address, 'virgo'); assert.deepEqual(first, { making: { serial: 1, name: 'Zodiac Virgo #1' } }); assert.ok(Date.now() - began < 3000)
  w.node.tick(); const { offer } = await w.sale().buy(me.address, 'virgo') as any; assert.deepEqual([offer.copy, w.node.ledger().filter((t: any) => t.type === 'acfg').length], [1, 1])
})

real('a server that stands still with the sale’s lock in its hand: the database takes it back after five seconds and the others go on; that one request fails, and nothing of it is left', async w => {
  const a = w.wallet(), b = w.wallet(), service = createMintService({ db: w.db, origin, algod: w.node as any, indexer: w.indexer as any, kind: ZODIAC_KIND }); let wake = () => {}
  const still = w.sale({ copies: { ...service, signer: async () => ({ ...await service.signer(), sign: () => new Promise<never>((_, no) => { wake = () => no(new Error('awake again')) }) }) } })
  const stuck = still.buy(a.address, 'leo').then(() => 'an offer', (e: any) => String(e.message)); while (!(await w.rows("SELECT 1 FROM pg_stat_activity WHERE state = 'idle in transaction' AND query LIKE '%zodiac_offers%'")).length) await new Promise(r => setTimeout(r, 20))
  const began = Date.now(), { offer } = await w.sale().buy(b.address, 'virgo') as any, took = Date.now() - began
  assert.ok(took > 3000 && took < 9000, `the next buyer had to wait ${took} ms`); assert.equal(offer.name, 'Zodiac Virgo #1')
  wake(); assert.notEqual(await stuck, 'an offer'); assert.deepEqual(await w.rows('SELECT wallet_address FROM zodiac_offers'), [{ wallet_address: b.address }])
  const { offer: mine } = await w.sale().buy(a.address, 'leo') as any; await pay(w, a, mine); assert.equal((await w.sale().ask(a.address, mine.ref)).status, 'sold')
})

real('a look at the sale asks nothing of the network, and the minting wallet is asked for without the list of all it ever made', async w => {
  w.node.asked.length = 0; await w.sale().overview(); assert.deepEqual(w.node.asked, [])
  // (a node refuses to list an account with too many assets: 400 "Result limit exceeded". Without the list it answers)
  const node = { ...w.node, accountInformation: (who: string) => ({ exclude: () => w.node.accountInformation(who), do: async () => { throw Object.assign(new Error('Result limit exceeded'), { status: 400 }) } }) } as any
  const copies = createMintService({ db: w.db, origin, algod: node, indexer: w.indexer as any, kind: ZODIAC_KIND, dailyCap: 0 })
  assert.notEqual((await copies.info()).spendableAlgo, null); assert.equal((await w.sale({ algod: node, copies }).buy(w.wallet().address, 'leo') as any).offer.copy, 1)
})

real('the engine’s question goes to a machine that is 300 rounds behind: a page that asks forty times has one number written down, and nothing is called sold out', async w => {
  w.node.tick(500); const me = w.wallet()
  for (let i = 0; i < 40; i++) {
    let n = 0; const node = { ...w.node, getTransactionParams: () => { w.mood.behind.params = n++ ? 300 : 0; return w.node.getTransactionParams() } } as any, copies = createMintService({ db: w.db, origin, algod: node, indexer: w.indexer as any, kind: ZODIAC_KIND, dailyCap: 0 })
    assert.deepEqual(await w.sale({ algod: node, copies }).buy(me.address, 'leo').catch((e: any) => e.message), { making: { serial: 1, name: 'Zodiac Leo #1' } }); w.node.tick()
  }
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 1); w.mood.behind.params = 0
  assert.equal((await w.sale().buy(me.address, 'leo') as any).offer.copy, 1)
})

real('the last copy: made, but nobody can say so now: that is not sold out. Sent away by hand it is', async w => {
  const me = w.wallet(); w.terms.supply = 1; w.mood.stuck = true; await w.sale().buy(me.address, 'leo'); w.mood.stuck = false; w.node.tick(1300); await w.rows("UPDATE zodiac_mints SET created_at = now() - interval '1 hour'")
  w.indexer.reads.silent = true; await assert.rejects(w.sale().buy(me.address, 'leo'), says('temporarily_unavailable', 503))
  w.indexer.reads.silent = false; const { offer } = await w.sale().buy(me.address, 'leo') as any; assert.equal(offer.copy, 1)
  w.node.tick(VALID_ROUNDS + 12); await w.sale().review(); w.node.fund(w.issuer, { asset: offer.assetId, amount: 0n })
  const quiet = console.error; console.error = () => {}; try { await assert.rejects(w.sale().buy(w.wallet().address, 'leo'), says('sold_out', 409)) } finally { console.error = quiet }
})

real('on a day without the indexer the watch learns of every offer while the node still remembers it, whenever that was made', async w => {
  const { config } = await import('../netlify/functions/starprint-watch.mts'), at = String(config.schedule), every = Math.round((at === '@hourly' ? 60 : Number(/^\*\/(\d+) \* \* \* \*$/.exec(at)![1])) * 60 / 2.8)
  w.indexer.reads.silent = true
  for (const first of [.05, .25, .45, .65, .85]) {
    const me = w.wallet(), { offer } = await w.sale().buy(me.address, 'leo') as any; if (first > .3) await pay(w, me, offer)        // (some are bought, and the page is closed at once)
    w.node.tick(Math.round(first * every)); for (let t = 0; t < 1500; t += every) { await w.sale().review(); w.node.tick(every) }
    assert.equal((await w.rows('SELECT status FROM zodiac_offers WHERE ref = $1', offer.ref))[0].status, first > .3 ? 'sold' : 'over', `${at}: first looked at ${Math.round(first * every)} rounds after`)
  }
})

real('a machine that takes a question and never answers it: the buyer hears that the copy is being made', async w => {
  const never = () => ({ do: () => new Promise(() => {}) })
  for (const [silent, sign] of [['sendRawTransaction', 'aries'], ['status', 'leo'], ['pendingTransactionInformation', 'virgo']]) {
    const node = { ...w.node, [silent]: never } as any, copies = createMintService({ db: w.db, origin, algod: node, indexer: w.indexer as any, kind: ZODIAC_KIND, dailyCap: 0 })
    const said: any = await Promise.race([w.sale({ algod: node, copies, makingMs: 400 }).buy(w.wallet().address, sign), new Promise(done => setTimeout(done, 3000, 'no answer'))]); assert.ok(said.making, `${silent}: ${JSON.stringify(said)}`)
  }
})

real('more rivals for one copy than one request looks up, and a winner who closes the page: every loser gets the next copy, and is told at once that this one is taken', async w => {
  w.terms.supply = 2; const holder = w.wallet(); const two = (await w.sale().buy(holder.address, 'leo') as any).offer; const first = w.wallet(), mine = (await w.sale().buy(first.address, 'leo') as any).offer; assert.notEqual(mine.copy, two.copy)
  const rivals = Array.from({ length: 50 }, () => w.wallet()), got: any[] = []; for (const r of rivals) got.push((await w.sale().buy(r.address, 'leo') as any).offer)
  await pay(w, first, mine); const losers = rivals.filter((_, i) => got[i].copy === mine.copy); assert.ok(losers.length > 20)
  for (const l of losers) assert.equal((await w.sale().buy(l.address, 'leo') as any).offer.copy, two.copy)
  const said: any = await w.sale().ask(losers[0].address, got[rivals.indexOf(losers[0])].ref); assert.deepEqual([said.status, said.taken], ['open', true])
})
real('a crowd that asks at the same moment can’t use up what the other signs need, nor what sending takes: copies on their way count as well', async w => {
  await leave(w, 15); const crowd = Array.from({ length: 25 }, () => w.wallet()); for (let i = 0; i < 4; i++) { await Promise.all(crowd.map(b => w.sale().buy(b.address, 'aries').catch(() => null))); w.node.tick() }
  assert.ok((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n <= 4); const me = w.wallet(1_000_000_000n); for (const sign of SIGNS) await buyNow(w, me, sign); assert.equal(w.node.algo(w.payTo), 12n * PRICE)
})
real('one hundred may wait in all; beyond that a sign gets a new copy only when it has none', async w => {
  const ask = async (sign: string) => { const r: any = await w.sale().buy(w.wallet().address, sign); if (r.making) w.node.tick() }
  for (const sign of ['aries', 'taurus', 'gemini']) for (let i = 0; i < 45; i++) await ask(sign)
  assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 100); await ask('leo'); await ask('leo'); assert.equal((await w.rows('SELECT count(*)::int AS n FROM zodiac_mints'))[0].n, 101)
})
real('a copy that was sent away by hand while it was offered: once that offer’s time is over its wallet gets the next one', async w => {
  const me = w.wallet(), { offer } = await w.sale().buy(me.address, 'leo') as any; w.node.fund(w.issuer, { asset: offer.assetId, amount: 0n }); w.node.tick(VALID_ROUNDS + 20)
  const quiet = console.error; console.error = () => {}; try { assert.equal((await w.sale().buy(me.address, 'leo') as any).offer.copy, 2) } finally { console.error = quiet }
})

real('many buyers, many signs, all at once, with a node that loses answers: nobody pays twice, nobody pays for nothing, and the books agree with the chain', async w => {
  const buyers = Array.from({ length: 16 }, () => w.wallet()), wishes = buyers.flatMap(b => [0, 1].map(i => ({ b, sign: SIGNS[(buyers.indexOf(b) + i) % 4] })))
  w.mood.unheard = 6; w.mood.lose = 3
  await Promise.all(wishes.map(async ({ b, sign }) => {
    for (let i = 0; i < 40; i++) {
      const r: any = await w.sale().buy(b.address, sign).catch(e => e)
      if (r.offer) { await w.node.sendRawTransaction(group(b, r.offer).raw).do().catch(() => {}); w.node.tick(); if ((await w.sale().ask(b.address, r.offer.ref)).status === 'sold') return }
      else if (r.making) w.node.tick()
      else if (r.message === 'already_yours') return
      else if (r.status !== 503) throw r
    }
    assert.fail(`${sign}: no end`)
  }))
  w.node.tick(VALID_ROUNDS + 12); await w.sale().review()
  const { sold } = await w.sale().overview(), offers = await w.rows("SELECT status, count(*)::int AS n FROM zodiac_offers GROUP BY status")
  assert.equal(Object.values(sold).reduce((a: number, b: any) => a + b, 0), wishes.length); assert.equal(w.node.algo(w.payTo), BigInt(wishes.length) * PRICE)
  for (const b of buyers) { const { mine } = await w.sale().overview(b.address); assert.equal(mine.length, 2); for (const m of mine) assert.equal(w.node.holds(b.address, m.assetId), 1n); assert.equal(w.node.algo(b.address), 100_000_000n - 2n * (PRICE + 2000n)) }
  assert.equal(offers.find(o => o.status === 'open'), undefined)
  const numbers = await w.rows('SELECT sign, array_agg(copy_number ORDER BY copy_number) AS copies FROM zodiac_mints WHERE offer_ref IS NOT NULL GROUP BY sign')
  for (const { sign, copies } of numbers) assert.deepEqual(copies, copies.map((_: number, i: number) => i + 1), `${sign}: the numbers sold are the lowest`)
})

real('the endpoint: off unless switched on, says the sale to anyone, sells only to a verified wallet, and holds when paused or open for one wallet alone', async w => {
  // (the same tables, as the function reaches them: by DATABASE_URL)
  const [{ s: space }] = await w.rows('SELECT current_schema() AS s'), url = new URL(testDb!); url.searchParams.set('options', `-csearch_path=${space}`)
  const { sessionHash, walletScope } = await import('../netlify/cozmling/wallet.mjs'), { default: endpoint } = await import('../netlify/functions/zodiac-mint.mts'), { default: meta } = await import('../netlify/functions/zodiac-meta.mts')
  const was = { ...process.env }, me = w.wallet(), token = Buffer.alloc(32, 7).toString('base64url'), site = { deploy: { context: 'deploy-preview' }, site: {}, params: {} } as any
  await w.db.query("INSERT INTO cozmc_wallet_session (origin_scope, token_digest, wallet_address, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')", [walletScope({ origin } as any), sessionHash(token), me.address])
  const ask = async (method: string, body?: object, signedIn = true) => {
    const r = await endpoint(new Request(`${origin}/api/zodiac-mint`, { method, headers: { ...(body && { 'content-type': 'application/json', origin }), ...(signedIn && { cookie: `__Host-cozmc-wallet-v1-session=${token}`, 'x-cozmc-wallet': me.address }) }, ...(body && { body: JSON.stringify(body) }) }), site)
    return [r.status, await r.json()] as [number, any]
  }
  Object.assign(process.env, { DATABASE_URL: url.toString(), COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: origin }); delete process.env.COZMC_ZODIAC_MINT
  try {
    assert.deepEqual(await ask('GET'), [404, { error: 'disabled' }]); assert.deepEqual(await ask('POST', { sign: 'leo' }), [404, { error: 'disabled' }])
    process.env.COZMC_ZODIAC_MINT = '1'
    assert.deepEqual(await ask('POST', { sign: 'leo' }), [503, { error: 'paused' }], 'switched on, and nothing says for whom: open for nobody')
    process.env.COZMC_ZODIAC_OPEN_FOR = 'everybody'
    const pause = (on: boolean) => w.db.query("INSERT INTO cozmc_runtime_flags (name, value) VALUES ('zodiac_paused', $1) ON CONFLICT (name) DO UPDATE SET value = $1", [on])
    // (nothing is asked of the real TestNet here: paused, or not signed in, it is refused before)
    assert.deepEqual(await ask('POST', { sign: 'leo' }, false), [401, { error: 'wallet_required' }])
    await pause(true); assert.deepEqual(await ask('POST', { sign: 'leo' }), [503, { error: 'paused' }]); await pause(false)
    process.env.COZMC_ZODIAC_PAUSED = '1'; assert.deepEqual(await ask('POST', { sign: 'leo' }), [503, { error: 'paused' }]); delete process.env.COZMC_ZODIAC_PAUSED
    process.env.COZMC_ZODIAC_OPEN_FOR = w.wallet().address; assert.deepEqual(await ask('POST', { sign: 'leo' }), [503, { error: 'paused' }], 'open for somebody else')
    // (a visitor is told that it's paused, and the wallet it is open for that it isn't)
    process.env.COZMC_ZODIAC_OPEN_FOR = me.address; const looks = async (signedIn: boolean) => { const [status, r] = await ask('GET', undefined, signedIn); return [status, r.paused, r.signedIn, r.supply, r.closed] }
    assert.deepEqual([await looks(false), await looks(true)], [[200, true, false, 100, null], [200, false, true, 100, null]])
    process.env.COZMC_ZODIAC_OPEN_FOR = 'everybody'; assert.deepEqual(await looks(false), [200, false, false, 100, null])
    assert.deepEqual(await ask('POST', { ref: 'nothing' }), [404, { error: 'offer_missing' }]); assert.deepEqual(await ask('POST', { ref: '' }), [404, { error: 'offer_missing' }])
    // a copy's description, from when it is written down
    await w.sale().buy(me.address, 'leo'); const copy = async (serial: string) => { const r = await meta(new Request(`${origin}/api/zodiac-meta/${serial}`), { ...site, params: { serial } }); return [r.status, r.headers.get('access-control-allow-origin'), (await r.json()).name] }
    assert.deepEqual([await copy('1'), await copy('2'), await copy('x')], [[200, '*', 'Zodiac Leo #1'], [404, null, undefined], [404, null, undefined]])
  } finally { for (const k of Object.keys(process.env)) if (!(k in was)) delete process.env[k]; Object.assign(process.env, was) }
})
