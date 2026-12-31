/* The two halves of the Zodiac sale together (docs/zodiac-sale.md): what the server really offers (netlify/cozmling/zodiac-sale.mjs) is what the page
   takes (src/lib/zodiacSale.ts), and what the page has a wallet sign goes through and is counted. On real PostgreSQL when COZMLING_TEST_DATABASE_URL
   names one, against a node in memory that keeps the network's own rules (fixtures/sale-chain.ts). */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import algosdk from 'algosdk'
import file from '../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { createMintService } from '../netlify/cozmling/mint.mjs'
import { ZODIAC_KIND } from '../netlify/cozmling/zodiac-mint.mjs'
import { createZodiacSale } from '../netlify/cozmling/zodiac-sale.mjs'
import { isQuantum, setQuantum } from '../src/lib/pq'
import { buildPurchase, signedPurchase, type Offer } from '../src/lib/zodiacSale'
import { BUYERS, SIGNS, type Terms } from '../src/zodiac/purchase.mjs'
import { saleChain } from './fixtures/sale-chain'

const origin = 'https://cozmc-preview.netlify.app', testDb = process.env.COZMLING_TEST_DATABASE_URL
;(globalThis as { location?: unknown }).location ??= { origin }
/** As it comes over the line. */
const sent = <T>(value: T): T => JSON.parse(JSON.stringify(value))

test('what the server offers the page takes, for every sign, and what the wallet signs goes through; for a quantum account at its own fee', { skip: testDb ? false : 'set COZMLING_TEST_DATABASE_URL to run on PostgreSQL' }, async () => {
  const pg = (await import('pg')).default, { SCHEMA } = await import('../netlify/cozmling/schema.mjs'), schema = `join_${randomUUID().replaceAll('-', '')}`, admin = new pg.Client({ connectionString: testDb })
  await admin.connect(); await admin.query(`CREATE SCHEMA ${schema}`)
  const db = new pg.Pool({ connectionString: testDb, options: `-c search_path=${schema}`, max: 4 })
  try {
    await db.query(SCHEMA)
    const { node, indexer } = saleChain(), algod = node as unknown as algosdk.Algodv2, payTo = algosdk.generateAccount().addr.toString(), terms: Terms = { ...file, payTo, issuer: null }
    const copies = createMintService({ db, origin, algod: node as any, indexer: indexer as any, kind: ZODIAC_KIND, dailyCap: 0 }), { issuer } = await copies.info(); node.fund(issuer, { algo: 1_000_000_000n })
    const sale = createZodiacSale({ db, copies, algod: node as any, indexer: indexer as any, terms, answerMs: 1000 } as any), me = algosdk.generateAccount(), wallet = me.addr.toString(); node.fund(wallet, { algo: 1_000_000_000n })
    /** The page's own fields of the overview, by their kind: all there, whoever asks. */
    const shop = sent(await sale.overview()); assert.deepEqual([shop.network, shop.issuer, shop.payTo, shop.algoMicro, shop.supply, shop.closed, Object.keys(shop.sold), shop.mine], ['testnet', issuer, payTo, 20_000_000, 100, null, [...SIGNS], []])
    for (const [i, sign] of SIGNS.entries()) {
      const { title } = (await import('../src/holo/artworks.json', { with: { type: 'json' } })).default.find(a => a.sign === sign)!, known = { wallet, net: 'testnet' as const, sign, title, issuer: shop.issuer, payTo: shop.payTo }
      const ask = async () => { for (;;) { const said = sent(await sale.buy(wallet, sign, { quantum: isQuantum(wallet) }) as { offer?: Offer }); if (said.offer) return said.offer; node.tick() } }
      if (i === 1) {                                                      // the same wallet, now quantum: another fee, another offer, for the same copy
        const cheap = await ask(); setQuantum(wallet, true, { sch: algosdk.FALCON_1024_SCHEME, slt: 0, pk: new Uint8Array(1793).fill(2) }); await assert.rejects(buildPurchase(algod, cheap, known, terms), /the network fee/)
        const dear = await ask(); assert.deepEqual([dear.fee, dear.assetId, dear.ref === cheap.ref], [3000, cheap.assetId, false]); setQuantum(wallet, false)
      }
      const offer = await ask(), purchase = (await buildPurchase(algod, offer, known, terms))!
      assert.equal(purchase.networkFeeMicro, 2000); assert.ok(purchase.lastValid - purchase.round >= 100, 'time enough to sign it')
      await node.sendRawTransaction(signedPurchase(purchase, purchase.txns.slice(0, BUYERS).map(t => t.signTxn(me.sk)))).do(); node.tick()
      assert.deepEqual([(await sale.ask(wallet, offer.ref)).status, node.holds(wallet, offer.assetId)], ['sold', 1n])
      await assert.rejects(buildPurchase(algod, offer, known, terms), { name: 'OfferTakenError' }, 'and it is never taken for one that could still be paid')
    }
    const after = sent(await sale.overview(wallet)); assert.deepEqual([Object.values(after.sold), after.mine.map((c: { sign: string }) => c.sign)], [SIGNS.map(() => 1), [...SIGNS].reverse()]); assert.equal(node.algo(payTo), 240_000_000n)
    for (const c of after.mine) assert.deepEqual([c.serial, c.copy, c.assetId].every(Number.isSafeInteger) && [c.name, c.title, c.payTxid].every((x: unknown) => typeof x === 'string' && x !== ''), true)
  } finally { await db.end(); await admin.query(`DROP SCHEMA ${schema} CASCADE`); await admin.end() }
})
