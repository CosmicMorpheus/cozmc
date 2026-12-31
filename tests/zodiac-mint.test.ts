/* Zodiac limited editions (netlify/cozmling/zodiac-mint.mjs; docs/zodiac-editions-plan.md): 100 numbered copies of
   each sign, 20 ALGO each to the team's wallet, one of each sign per wallet, their own issuer, and each copy's details.
   The database part runs when COZMLING_TEST_DATABASE_URL names a disposable database. */
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { assetFields, createMintService, findPublicRecord } from '../netlify/cozmling/mint.mjs'
import { HOLD_MINUTES, ZODIAC_CREDIT, ZODIAC_KIND, ZODIAC_PRICE_MICRO, ZODIAC_SIGNS, ZODIAC_SUPPLY, signName, zodiacIpfsMissing, zodiacMetadata, zodiacSold } from '../netlify/cozmling/zodiac-mint.mjs'
import { zodiacMintServiceFor, zodiacNetwork } from '../netlify/cozmling/mint-runtime.mjs'
import { fakeNode } from './fixtures/fake-algod'

const addr = () => algosdk.generateAccount().addr.toString()
const origin = 'https://cozmc.live'
const sha256 = (path: string) => createHash('sha256').update(readFileSync(new URL(`../public${path}`, import.meta.url))).digest('hex')

test('the twelve signs, in order, each with its picture under a neutral address: the same bytes as the gallery\'s', () => {
  assert.deepEqual(ZODIAC_SIGNS.map(s => s.sign), ['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'])
  for (const s of ZODIAC_SIGNS) {
    assert.equal(s.image, `/nft/zodiac/${s.sign}.webp`)
    assert.ok(!/bex/i.test(s.image), 'no artist\'s name in the address')
    assert.equal(sha256(s.image), s.sha256, `${s.sign}: the copy is byte for byte the gallery's picture`)
    assert.equal(sha256(s.galleryImage), s.sha256, `${s.sign}: the gallery's picture is the catalog's`)
  }
  assert.equal(ZODIAC_SUPPLY, 100); assert.equal(ZODIAC_PRICE_MICRO, 20_000_000); assert.equal(ZODIAC_CREDIT, 'Art From SOL')
})

test('each copy\'s asset and details', () => {
  for (const s of ZODIAC_SIGNS) {
    const name = ZODIAC_KIND.assetName({ traits: { sign: s.sign, edition: 100 } })
    assert.equal(name, `Zodiac ${signName(s.sign)} #100`)
    const f = assetFields({ serial: 1200, origin, manager: addr(), issuer: addr(), mintRef: 'a'.repeat(24), kind: ZODIAC_KIND, name })
    assert.ok(Buffer.byteLength(f.assetName) <= 32 && f.unitName === 'ZODIAC' && f.total === 1 && f.decimals === 0, s.sign)
    assert.equal(f.assetURL, `${origin}/api/zodiac-meta/1200#arc3`)
  }
  const row = { serial: 9, network: 'mainnet', traits: { sign: 'aries', title: 'The Pathfinder', artworkId: 'bex-v31-aries', supply: 100, edition: 7 } }
  const m = zodiacMetadata(row, origin)
  assert.equal(m.name, 'Zodiac Aries #7')
  assert.match(m.description, /^The Pathfinder, the Aries artwork of the COZMC Zodiac - Starprints collection: copy 7 of 100\. Art From SOL\./)
  assert.match(m.description, /the copyright in the artwork stays with the artist/)
  assert.equal(m.image, `${origin}/nft/zodiac/aries.webp`, 'no IPFS CID yet: the site\'s copy')
  assert.equal(m.image_integrity, `sha256-${Buffer.from(ZODIAC_SIGNS[0].sha256, 'hex').toString('base64')}`)
  assert.deepEqual(m.properties.traits, { Sign: 'Aries', Edition: '7 of 100', Supply: 100, Artist: 'Art From SOL' })
  assert.ok(!/bex/i.test(JSON.stringify(m)), 'the details never name BEX\'s files')
  assert.match(zodiacMetadata({ ...row, network: 'testnet' }, origin).description, /^Minted on Algorand TestNet as a rehearsal/)
})

test('MainNet sales need the team\'s wallet, their own issuer and every picture on IPFS; TestNet needs none', () => {
  const issuer = algosdk.generateAccount(), mnemonic = algosdk.secretKeyToMnemonic(issuer.sk)
  const config = { origin } as any
  const main = { COZMC_ZODIAC_NETWORK: 'mainnet', COZMC_ZODIAC_MAINNET: '1', COZMC_ZODIAC_ISSUER_MNEMONIC: mnemonic, COZMC_ZODIAC_MANAGER: addr() }
  const code = (fn: () => unknown) => { try { fn(); return null } catch (e: any) { return e.code } }
  assert.equal(code(() => zodiacMintServiceFor(config, null, main)), 'mint_setup_no_pay_to')
  assert.equal(code(() => zodiacMintServiceFor(config, null, { ...main, COZMC_ZODIAC_PAY_TO: 'cozmc.algo' })), zodiacIpfsMissing().length ? 'mint_setup_zodiac_ipfs_missing' : 'mint_setup_bad_pay_to')
  assert.equal(zodiacIpfsMissing().length, 12, 'no picture is pinned yet: MainNet sales stay shut')
  // never the Starprints' or the cards' key
  const starprintsOnly = { COZMC_ZODIAC_NETWORK: 'mainnet', COZMC_ZODIAC_MAINNET: '1', COZMC_ZODIAC_PAY_TO: addr(), COZMC_STARPRINT_ISSUER_MNEMONIC: mnemonic, COZMC_STARPRINT_MANAGER: addr() }
  assert.ok(['mint_setup_zodiac_ipfs_missing', 'mint_setup_no_issuer_key'].includes(code(() => zodiacMintServiceFor(config, null, starprintsOnly))))
  assert.equal(zodiacMintServiceFor(config, null, {}).network, 'testnet')
  assert.equal(zodiacNetwork({ COZMC_ZODIAC_NETWORK: 'mainnet' }), 'testnet', 'both switches, or TestNet')
  assert.equal(code(() => createMintService({ db: null, origin, algod: {}, indexer: {}, kind: ZODIAC_KIND, payTo: 'not an address' })), 'mint_setup_bad_pay_to')
})

const testDb = process.env.COZMLING_TEST_DATABASE_URL
test('real PostgreSQL: 20 ALGO to the team, numbered copies, one of each sign per wallet, sold out at 100', { skip: !testDb }, async () => {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const namespace = `zodiac_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  try {
    await db.query(SCHEMA)
    const node = fakeNode(), team = addr()
    const sales = createMintService({ db, origin, algod: node, indexer: node.indexer, kind: ZODIAC_KIND, feeMicro: ZODIAC_PRICE_MICRO, payTo: team, dailyCap: 500 })
    const buyer = algosdk.generateAccount(), wallet = buyer.addr.toString()
    const pay = async (fee: any, amount = fee.amountMicro, receiver = fee.receiver, from = buyer) => {
      const t = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: from.addr.toString(), receiver, amount, note: new TextEncoder().encode(fee.note), suggestedParams: await node.getTransactionParams().do() })
      await node.sendRawTransaction(t.signTxn(from.sk)).do(); node.advance(3)
      return t.txID()
    }

    // 1. a sale: offered for 20 ALGO to the team's wallet, no burn; paid; numbered 1; minted; received
    const id = randomUUID()
    const offer = await sales.mint(wallet, id, { sign: 'aries' })
    assert.equal(offer.status, 'awaiting_fee')
    assert.deepEqual([offer.fee.receiver, offer.fee.amountMicro, offer.fee.burnsCozmc], [team, 20_000_000, false])
    assert.match(offer.fee.note, /^cozmc:zodiac:v1:fee:[a-f0-9]{24}$/)
    assert.deepEqual(offer.details, { sign: 'aries', title: 'The Pathfinder', edition: null, offer: null })
    await assert.rejects(sales.mint(wallet, id, { feeTxid: await pay(offer.fee, 19_999_999) }), /fee_invalid/, 'less than 20 ALGO')
    await assert.rejects(sales.mint(wallet, id, { feeTxid: await pay(offer.fee, ZODIAC_PRICE_MICRO, addr()) }), /fee_invalid/, 'to another wallet')
    const done = await sales.mint(wallet, id, { feeTxid: await pay(offer.fee) })
    assert.equal(done.status, 'confirmed')
    assert.equal(done.details.edition, 1)
    const acfg = [...node.pool.values()].find((t: any) => t.txn.type === 'acfg')
    assert.equal(acfg.txn.assetConfig.assetName, 'Zodiac Aries #1')
    const opt = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: wallet, assetIndex: done.assetId, amount: 0, suggestedParams: await node.getTransactionParams().do() })
    await node.sendRawTransaction(opt.signTxn(buyer.sk)).do(); node.advance(3)
    assert.equal((await sales.deliver(wallet, id)).delivery.status, 'delivered')
    assert.equal((await findPublicRecord(db, done.serial, ZODIAC_KIND)).traits.edition, 1)

    // 2. one of each sign per wallet; another sign is fine, and numbered on its own
    await assert.rejects(sales.mint(wallet, randomUUID(), { sign: 'aries' }), /zodiac_owned/)
    await assert.rejects(sales.mint(wallet, randomUUID(), { sign: 'ophiuchus' }), /invalid_sign/)
    const t2 = await sales.mint(wallet, randomUUID(), { sign: 'taurus' })
    await assert.rejects(sales.mint(wallet, randomUUID(), { sign: 'taurus' }), /zodiac_pending/, 'one waiting copy of a sign at a time')
    assert.equal((await sales.mint(wallet, t2.companionId, { feeTxid: await pay(t2.fee) })).details.edition, 1, 'Taurus counts from 1 too')
    const other = algosdk.generateAccount()
    const o = await sales.mint(other.addr.toString(), randomUUID(), { sign: 'aries' })
    assert.equal((await sales.mint(other.addr.toString(), o.companionId, { feeTxid: await pay(o.fee, ZODIAC_PRICE_MICRO, o.fee.receiver, other) })).details.edition, 2)
    const g = await sales.mint(wallet, randomUUID(), { sign: 'gemini' })
    await assert.rejects(sales.mint(wallet, g.companionId, { feeTxid: await pay(offer.fee) }), /fee_invalid/, 'a payment made for another copy')
    assert.deepEqual(await sales.mint(wallet, t2.companionId, { feeTxid: await pay(g.fee) }), await sales.mint(wallet, t2.companionId), 'a copy already minted takes no second payment')

    // 3. sold out: 100 sold (simulated), then nothing more is offered; a held copy counts until its hold runs out
    // sold copies, each to its own wallet
    const fill = (sign: string, from: number, to: number) => {
      const editions = Array.from({ length: to - from + 1 }, (_, i) => from + i)
      return db.query(`INSERT INTO zodiac_mints (network, companion_id, wallet_address, mint_ref, status, traits)
        SELECT 'testnet', gen_random_uuid()::text, w, substr(md5(random()::text), 1, 24), 'confirmed', jsonb_build_object('sign', $1::text, 'edition', e)
        FROM unnest($2::text[], $3::int[]) AS x(w, e)`, [sign, editions.map(() => addr()), editions])
    }
    await fill('leo', 1, 99)
    const late = algosdk.generateAccount(), lateWallet = late.addr.toString()
    const held = await sales.mint(lateWallet, randomUUID(), { sign: 'leo' })       // the last copy, held for its buyer
    await assert.rejects(sales.mint(addr(), randomUUID(), { sign: 'leo' }), /sold_out/, 'held for someone else')
    assert.equal((await zodiacSold(db, 'testnet')).leo, 99, 'a held copy isn\'t sold')
    await db.query(`UPDATE zodiac_mints SET updated_at = now() - make_interval(mins => $2) WHERE companion_id = $1`, [held.companionId, HOLD_MINUTES + 1])
    const quick = algosdk.generateAccount()
    const q = await sales.mint(quick.addr.toString(), randomUUID(), { sign: 'leo' })   // the hold ran out: offered again
    assert.equal((await sales.mint(quick.addr.toString(), q.companionId, { feeTxid: await pay(q.fee, ZODIAC_PRICE_MICRO, q.fee.receiver, quick) })).details.edition, 100)
    await assert.rejects(sales.mint(addr(), randomUUID(), { sign: 'leo' }), /sold_out/)
    // the late buyer comes back: told it's gone, not asked to pay; and if they had paid anyway, kept for a refund
    assert.equal((await sales.mint(lateWallet, held.companionId)).details.offer, 'sold_out')
    const refund = await sales.mint(lateWallet, held.companionId, { feeTxid: await pay(held.fee, ZODIAC_PRICE_MICRO, held.fee.receiver, late) })
    assert.equal(refund.status, 'refund_due'); assert.equal(refund.details.edition, null)
    assert.equal((await sales.mint(lateWallet, held.companionId)).status, 'refund_due', 'and stays so: nothing is minted for it')
    assert.equal((await zodiacSold(db, 'testnet')).leo, 100)

    // 4. the database itself: a number once per sign, 1 to 100 only, one paid copy of each sign per wallet
    await assert.rejects(fill('leo', 100, 100), /zodiac_mints_edition/)
    await assert.rejects(fill('virgo', 101, 101), /check/)
    await assert.rejects(db.query(`INSERT INTO zodiac_mints (network, companion_id, wallet_address, mint_ref, status, traits)
      VALUES ('testnet', $1, $2, $3, 'queued', '{"sign":"aries"}')`, [randomUUID(), wallet, 'c'.repeat(24)]), /zodiac_mints_one_per_sign/)
  } finally {
    await db.end()
    await admin.query(`DROP SCHEMA ${namespace} CASCADE`)
    await admin.end()
  }
})
