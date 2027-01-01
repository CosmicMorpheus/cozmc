/* The Holo cards from the Studio on a private Algorand network (a real node, real blocks, test coins from nowhere), with the real tables on PostgreSQL. Not a part of `npm test`; how to run it:
     docker compose -f contracts/slingshot/localnet/docker-compose.yml up --detach --wait
     COZMLING_TEST_DATABASE_URL=postgres://… LOCALNET=http://127.0.0.1:4011 npx tsx --test tests/holo-mint.localnet.ts
   No public node is ever asked. The network makes a block when something is sent to it, so time goes on by sending. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { generateKey, signCompressed } from 'falcon-1024'
import file from '../netlify/cozmling/holo-mint.json' with { type: 'json' }
import saleFile from '../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { createHoloMint, HOLO_KIND, VALID_ROUNDS } from '../netlify/cozmling/holo-mint.mjs'
import { createMintService } from '../netlify/cozmling/mint.mjs'
import { ZODIAC_KIND } from '../netlify/cozmling/zodiac-mint.mjs'
import { createZodiacSale } from '../netlify/cozmling/zodiac-sale.mjs'
import { startingDesign } from '../src/holo/design.mjs'
import { BUYERS, purchaseGroup } from '../src/holo/purchase.mjs'
import * as zodiac from '../src/zodiac/purchase.mjs'

const testDb = process.env.COZMLING_TEST_DATABASE_URL, localnet = process.env.LOCALNET, origin = 'https://cozmc-preview.netlify.app', PRICE = 10_000_000n
const enc = (text: string) => new TextEncoder().encode(text)
type Wallet = { address: string; sk: Uint8Array }
const account = (): Wallet => { const a = algosdk.generateAccount(); return { address: a.addr.toString(), sk: a.sk } }

test('a copy’s card on a real network: its holder pays once and has it; a wallet without the copy can’t; the copy given away between offer and payment; an offer whose time is over; a quantum key', { skip: testDb && localnet ? false : 'set COZMLING_TEST_DATABASE_URL and LOCALNET' }, async () => {
  const TOKEN = 'a'.repeat(64), at = new URL(localnet!), host = `${at.protocol}//${at.hostname}`, port = Number(at.port), algod: any = new algosdk.Algodv2(TOKEN, host, port), kmd = new algosdk.Kmd(TOKEN, host, port + 1)
  const w: any = (await kmd.listWallets()).wallets.find((x: any) => x.name === 'unencrypted-default-wallet'), h = (await kmd.initWalletHandle(w.id, '')).wallet_handle_token
  let bank = account(), most = -1n
  for (const a of (await kmd.listKeys(h)).addresses) { const n = BigInt((await algod.accountInformation(a).do()).amount); if (n > most) { most = n; bank = { address: a, sk: (await kmd.exportKey(h, '', a)).private_key } } }
  await kmd.releaseWalletHandle(h)
  const round = async () => Number((await algod.status().do()).lastRound), start = await round(), sp = async () => algod.getTransactionParams().do()
  let count = 0
  const send = async (raw: Uint8Array | Uint8Array[], id: string) => { await algod.sendRawTransaction(raw).do(); return algosdk.waitForConfirmation(algod, id, 8) }
  const give = async (to: string, amount: bigint | number) => { const t = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: bank.address, receiver: to, amount, note: enc(`zodiac ${start} ${count++}`), suggestedParams: await sp() }); await send(t.signTxn(bank.sk), t.txID()) }
  const until = async (r: number) => { while (await round() < r) await give(bank.address, 0) }
  const algo = async (who: string) => BigInt((await algod.accountInformation(who).do()).amount), holds = async (who: string, id: number) => { try { return BigInt((await algod.accountAssetInformation(who, id).do()).assetHolding.amount) } catch (e: any) { if (e.status === 404) return null; throw e } }
  // (no indexer stands beside this network: it says nothing, and the node has to do)
  const none = { do: async () => { throw new Error('no indexer here') } }, indexer: any = { searchForTransactions: () => ({ txid: () => none }), lookupTransactionByID: () => none }

  const { default: pg } = await import('pg'), { migrate } = await import('../netlify/cozmling/runtime.mjs'), { transaction } = await import('../netlify/cozmling/http.mjs')
  const space = `holo_local_${randomUUID().replaceAll('-', '')}`, admin = new pg.Pool({ connectionString: testDb }), url = new URL(testDb!); url.searchParams.set('options', `-csearch_path=${space}`)
  await admin.query(`CREATE SCHEMA ${space}`); const db = new pg.Pool({ connectionString: url.toString(), max: 20 })
  try {
    await transaction(db, migrate)
    const engine = (kind: any) => createMintService({ db, origin, algod, indexer, kind }), { issuer } = await engine(ZODIAC_KIND).info(), payTo = account().address
    await give(issuer, 9_000_000)
    const sale: any = createZodiacSale({ db, copies: engine(ZODIAC_KIND), algod, indexer, terms: { ...saleFile, payTo } }), holo = () => createHoloMint({ db, cards: engine(HOLO_KIND), algod, indexer, origin, terms: { ...file, payTo } }) as any
    const params = (o: any) => ({ fee: o.fee, minFee: o.minFee, firstValid: o.firstValid, lastValid: o.lastValid, genesisID: o.genesisId, genesisHash: algosdk.base64ToBytes(o.genesisHash) })
    const group = (me: string, o: any, change = {}) => purchaseGroup(algosdk, { ref: o.ref, buyer: me, issuer: o.issuer, payTo: o.payTo, assetId: o.assetId, copyId: o.copyId, algoMicro: o.algoMicro, ...params(o), ...change })
    const raw = (me: Wallet, o: any, change = {}) => [...group(me.address, o, change).slice(0, BUYERS).map(t => t.signTxn(me.sk)), algosdk.base64ToBytes(o.signed)]
    const { publicKey, privateKey } = generateKey(), falcon = (algosdk as any).addressWithSignersFromRawFalcon1024Signer({ falcon1024PublicKey: publicKey, falcon1024Signer: async (b: Uint8Array) => signCompressed(privateKey, b) }), quantum = falcon.address?.toString() ?? String(falcon.addr)
    const byFalcon = async (txns: any[], mine: number, last: string) => [...await falcon.txnSigner(txns.slice(0, mine), Array.from({ length: mine }, (_, i) => i)), algosdk.base64ToBytes(last)]
    /** Buys a Zodiac copy, as the sale's own tests do. */
    const copyFor = async (who: string, sign: string, sign_: (txns: any[], last: string) => Promise<Uint8Array[]>, more = {}) => {
      let o: any; for (let i = 0; i < 40 && !o; i++) { o = (await sale.buy(who, sign, more)).offer; if (!o) await give(bank.address, 0) }
      await send(await sign_(zodiac.purchaseGroup(algosdk, { ref: o.ref, buyer: who, issuer: o.issuer, payTo: o.payTo, assetId: o.assetId, algoMicro: o.algoMicro, ...params(o) }), o.signed), o.payTxid)
      assert.equal((await sale.ask(who, o.ref)).status, 'sold'); return o.assetId as number
    }
    const byHand = (me: Wallet) => async (txns: any[], last: string) => [...txns.slice(0, 2).map(t => t.signTxn(me.sk)), algosdk.base64ToBytes(last)]
    /** Asks until there is an offer; the pictures are said to be drawn. */
    const offered = async (who: string, copy: number, foil = 66, more = {}) => {
      for (let i = 0; i < 40; i++) {
        const r = await holo().buy(who, { copy, design: { ...startingDesign(), foil }, final: true }, more)
        if (r.offer) return r.offer
        if (r.making.what === 'pictures') for (const kind of ['image', 'video']) await db.query('INSERT INTO holo_media (look, kind, sha256, tries) VALUES ($1, $2, $3, 1)', [r.making.look, kind, 'a'.repeat(64)])
        else await give(bank.address, 0)
      }
      throw new Error('no offer')
    }

    // a holder buys the card of their copy
    const me = account(), other = account(); await give(me.address, 90_000_000); await give(other.address, 60_000_000)
    const copy = await copyFor(me.address, 'leo', byHand(me)), paid = await algo(payTo), had = await algo(me.address), one = await offered(me.address, copy)
    for (const change of [{ algoMicro: 1 }, { payTo: me.address }, { copyId: one.assetId }]) await assert.rejects(algod.sendRawTransaction(raw(me, one, change)).do(), /group|incomplete/i)
    await assert.rejects(algod.sendRawTransaction(raw(me, one).slice(3)).do(), /group|incomplete/i)
    await send(raw(me, one), one.payTxid); assert.equal((await holo().ask(me.address, one.ref)).status, 'sold')
    assert.deepEqual([await algo(payTo) - paid, had - await algo(me.address), await holds(me.address, one.assetId), await holds(me.address, copy), await holds(issuer, one.assetId)], [PRICE, PRICE + 3000n, 1n, 1n, 0n])
    const { params: made } = await algod.getAssetByID(one.assetId).do(); assert.deepEqual([made.name, made.unitName, made.total, String(made.creator), made.url], ['Framed Leo #1', 'ZFRAME', 1n, issuer, `${origin}/api/holo-meta/${one.serial}#arc3`])
    await assert.rejects(holo().buy(me.address, { copy, design: startingDesign() }), (e: any) => e.message === 'already_framed'); await assert.rejects(algod.sendRawTransaction(raw(me, one)).do(), /already in ledger/i)

    // the copy given away between the offer and the payment: the network refuses the whole group, and the new holder has the card
    const second = await copyFor(me.address, 'virgo', byHand(me)), mine = await offered(me.address, second); await assert.rejects(holo().buy(other.address, { copy: second, design: startingDesign() }), (e: any) => e.message === 'copy_not_held')
    const move = async (from: Wallet, to: string, amount: number) => { const t = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: from.address, receiver: to, assetIndex: second, amount, suggestedParams: await sp() }); await send(t.signTxn(from.sk), t.txID()) }
    await move(other, other.address, 0); await move(me, other.address, 1)
    const before = await algo(me.address); await assert.rejects(algod.sendRawTransaction(raw(me, mine)).do(), /underflow/i); assert.equal(await algo(me.address), before)
    const theirs = await offered(other.address, second, 10); assert.equal(theirs.assetId, mine.assetId); await until(theirs.lastValid + 1); await assert.rejects(algod.sendRawTransaction(raw(other, theirs)).do(), /dead|outside/i)
    const again = await offered(other.address, second, 10); await send(raw(other, again), again.payTxid); assert.equal((await holo().ask(other.address, again.ref)).status, 'sold'); assert.equal((await holo().ask(me.address, mine.ref)).status !== 'sold', true)
    assert.match((await holo().cardOf(again.serial)).image, new RegExp(again.look))

    // a quantum key: three times the fee for each of its three
    await give(quantum, 60_000_000); const third = await copyFor(quantum, 'aries', (txns, last) => byFalcon(txns, 2, last), { quantum: true }), cheap = await offered(quantum, third)
    await assert.rejects(algod.sendRawTransaction(await byFalcon(group(quantum, cheap), BUYERS, cheap.signed)).do(), /fee .*too small|fees? is less/i)
    const dear = await offered(quantum, third, 66, { quantum: true }); assert.equal(dear.fee, 3000); await send(await byFalcon(group(quantum, dear), BUYERS, dear.signed), dear.payTxid)
    assert.deepEqual([(await holo().ask(quantum, dear.ref)).status, await holds(quantum, dear.assetId)], ['sold', 1n]); assert.ok(VALID_ROUNDS)
  } finally { await db.end(); await admin.query(`DROP SCHEMA ${space} CASCADE`); await admin.end() }
})
