/* For the tests of the Zodiac sale (tests/zodiac-sale.test.ts, tests/zodiac-watch.test.ts): the site's tables on real PostgreSQL, in a schema of their own, a chain in memory (sale-chain.ts), the sale over
   both, and what a buyer's page does. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import test from 'node:test'
import algosdk from 'algosdk'
import file from '../../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { createMintService } from '../../netlify/cozmling/mint.mjs'
import { ZODIAC_KIND } from '../../netlify/cozmling/zodiac-mint.mjs'
import { createZodiacSale } from '../../netlify/cozmling/zodiac-sale.mjs'
import { BUYERS, purchaseGroup } from '../../src/zodiac/purchase.mjs'
import { saleChain } from './sale-chain'

export const origin = 'https://cozmc-preview.netlify.app', testDb = process.env.COZMLING_TEST_DATABASE_URL, PRICE = 20_000_000n
export type Wallet = { address: string; sk: Uint8Array }
export const account = (): Wallet => { const a = algosdk.generateAccount(); return { address: a.addr.toString(), sk: a.sk } }

/** The site's tables in a schema of their own, dropped afterwards. */
export async function withDb(run: (db: any) => Promise<void>) {
  const { default: pg } = await import('pg'), { migrate } = await import('../../netlify/cozmling/runtime.mjs'), { transaction } = await import('../../netlify/cozmling/http.mjs')
  const namespace = `zodiac_sale_${randomUUID().replaceAll('-', '')}`, admin = new pg.Pool({ connectionString: testDb }), url = new URL(testDb!)
  url.searchParams.set('options', `-csearch_path=${namespace}`)
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString(), max: 40 })
  try { await transaction(db, migrate); await run(db) } finally { await db.end(); await admin.query(`DROP SCHEMA ${namespace} CASCADE`); await admin.end() }
}
/** One test: the sale on a chain and a database of its own. sale(more): the service, as a request makes it anew each time. */
export type World = ReturnType<typeof saleChain> & { db: any; payTo: string; issuer: string; wallet: (algo?: bigint) => Wallet; sale: (more?: object) => ReturnType<typeof createZodiacSale>; rows: (sql: string, ...values: unknown[]) => Promise<any[]>; terms: any }
export const real = (name: string, run: (w: World) => Promise<void>) => test(name, { skip: testDb ? false : 'set COZMLING_TEST_DATABASE_URL to run on PostgreSQL' }, () => withDb(async db => {
  const chain = saleChain(), payTo = account().address, terms = { ...file, payTo, issuer: null }
  const service = () => createMintService({ db, origin, algod: chain.node as any, indexer: chain.indexer as any, kind: ZODIAC_KIND, dailyCap: 0 })   // (the engine's own limits are not the sale's)
  const { issuer } = await service().info(); chain.node.fund(issuer, { algo: 1_000_000_000n })
  const w: World = { ...chain, db, payTo, issuer, terms, wallet: (algo = 100_000_000n) => { const a = account(); chain.node.fund(a.address, { algo }); return a },
    sale: (more = {}) => createZodiacSale({ db, copies: service(), algod: chain.node as any, indexer: chain.indexer as any, terms, answerMs: 300, ...more }), rows: async (sql, ...values) => (await db.query(sql, values)).rows }
  await run(w)
}))
/** What the buyer's page sends: the group built anew from the offer, the buyer's two signed, and the minting wallet's one as it came. change: what a cheat would alter first. */
export function group(me: Wallet, offer: any, change: object = {}) {
  const txns = purchaseGroup(algosdk, { ref: offer.ref, buyer: me.address, issuer: offer.issuer, payTo: offer.payTo, assetId: offer.assetId, algoMicro: offer.algoMicro, fee: offer.fee, minFee: offer.minFee, firstValid: offer.firstValid, lastValid: offer.lastValid, genesisID: offer.genesisId, genesisHash: Buffer.from(offer.genesisHash, 'base64'), ...change })
  return { txns, raw: [...txns.slice(0, BUYERS).map(t => t.signTxn(me.sk)), new Uint8Array(Buffer.from(offer.signed, 'base64'))] }
}
export const pay = async ({ node }: World, me: Wallet, offer: any, change?: object) => { await node.sendRawTransaction(group(me, offer, change).raw).do(); node.tick() }
export const buyNow = async (w: World, me: Wallet, sign: string, more?: object) => { const { offer } = await w.sale(more).buy(me.address, sign) as any; await pay(w, me, offer); assert.equal((await w.sale(more).ask(me.address, offer.ref)).status, 'sold'); return offer }
