/* The Zodiac sale on a private Algorand network (a real node, real blocks, test coins from nowhere), with the real tables on PostgreSQL. Not a part of `npm test`; how to run it:
     docker compose -f contracts/slingshot/localnet/docker-compose.yml up --detach --wait
     COZMLING_TEST_DATABASE_URL=postgres://… LOCALNET=http://127.0.0.1:4011 npx tsx --test tests/zodiac-sale.localnet.ts
   No public node is ever asked. The network makes a block when something is sent to it, so time goes on by sending. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { generateKey, signCompressed } from 'falcon-1024'
import file from '../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { createMintService } from '../netlify/cozmling/mint.mjs'
import { ZODIAC_KIND } from '../netlify/cozmling/zodiac-mint.mjs'
import { createZodiacSale, VALID_ROUNDS } from '../netlify/cozmling/zodiac-sale.mjs'
import { BUYERS, purchaseGroup } from '../src/zodiac/purchase.mjs'

const testDb = process.env.COZMLING_TEST_DATABASE_URL, localnet = process.env.LOCALNET, origin = 'https://cozmc-preview.netlify.app', PRICE = 20_000_000n
const enc = (text: string) => new TextEncoder().encode(text)
type Wallet = { address: string; sk: Uint8Array }
const account = (): Wallet => { const a = algosdk.generateAccount(); return { address: a.addr.toString(), sk: a.sk } }

test('buyers at once on a real network: each gets a copy and pays once; what the network refuses; an offer whose time is over; a quantum key', { skip: testDb && localnet ? false : 'set COZMLING_TEST_DATABASE_URL and LOCALNET' }, async () => {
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
  const space = `zodiac_local_${randomUUID().replaceAll('-', '')}`, admin = new pg.Pool({ connectionString: testDb }), url = new URL(testDb!); url.searchParams.set('options', `-csearch_path=${space}`)
  await admin.query(`CREATE SCHEMA ${space}`); const db = new pg.Pool({ connectionString: url.toString(), max: 20 })
  try {
    await transaction(db, migrate)
    const service = () => createMintService({ db, origin, algod, indexer, kind: ZODIAC_KIND }), { issuer } = await service().info(), payTo = account().address, terms = { ...file, payTo, supply: 6 }
    await give(issuer, 5_000_000)
    const sale = () => createZodiacSale({ db, copies: service(), algod, indexer, terms }) as any
    const group = (me: string, o: any, change = {}) => purchaseGroup(algosdk, { ref: o.ref, buyer: me, issuer: o.issuer, payTo: o.payTo, assetId: o.assetId, algoMicro: o.algoMicro, fee: o.fee, minFee: o.minFee, firstValid: o.firstValid, lastValid: o.lastValid, genesisID: o.genesisId, genesisHash: algosdk.base64ToBytes(o.genesisHash), ...change })
    const raw = (me: Wallet, o: any, change = {}) => [...group(me.address, o, change).slice(0, BUYERS).map(t => t.signTxn(me.sk)), algosdk.base64ToBytes(o.signed)]
    const offered = async (who: string, sign: string, more = {}) => { for (let i = 0; i < 40; i++) { const r = await sale().buy(who, sign, more); if (r.offer) return r.offer; await give(bank.address, 0) } throw new Error('no offer') }

    // five at once, for one sign
    const buyers = Array.from({ length: 5 }, account); for (const b of buyers) await give(b.address, 21_000_000)
    const offers = await Promise.all(buyers.map(b => offered(b.address, 'leo')))
    assert.deepEqual(offers.map(o => o.copy).sort(), [1, 2, 3, 4, 5])
    // changed in any way, the network takes nothing of it
    for (const change of [{ algoMicro: 1 }, { payTo: buyers[0].address }]) await assert.rejects(algod.sendRawTransaction(raw(buyers[0], offers[0], change)).do(), /group|incomplete/i)
    await assert.rejects(algod.sendRawTransaction(raw(buyers[0], offers[0]).slice(2)).do(), /group|incomplete/i)
    assert.equal(await algo(payTo).catch(() => 0n), 0n)
    await Promise.all(buyers.map((b, i) => send(raw(b, offers[i]), offers[i].payTxid)))
    for (const [i, b] of buyers.entries()) {
      assert.equal((await sale().ask(b.address, offers[i].ref)).status, 'sold'); assert.deepEqual([await holds(b.address, offers[i].assetId), await holds(issuer, offers[i].assetId), await algo(b.address)], [1n, 0n, 21_000_000n - PRICE - 2000n])
      const { params } = await algod.getAssetByID(offers[i].assetId).do()
      assert.deepEqual([params.name, params.unitName, params.total, String(params.creator), params.url], [`Zodiac Leo #${offers[i].copy}`, 'ZODIAC', 1n, issuer, `${origin}/api/zodiac-meta/${offers[i].serial}#arc3`])
      await assert.rejects(sale().buy(b.address, 'leo'), (e: any) => ['already_yours', 'not_enough_funds'].includes(e.message))
    }
    assert.equal(await algo(payTo), 5n * PRICE)
    await assert.rejects(algod.sendRawTransaction(raw(buyers[0], offers[0])).do(), /already in ledger/i, 'the same purchase again')

    // a quantum key: the network asks three times the fee for each of its two; an offer at the ordinary fee is refused
    const { publicKey, privateKey } = generateKey(), falcon = (algosdk as any).addressWithSignersFromRawFalcon1024Signer({ falcon1024PublicKey: publicKey, falcon1024Signer: async (b: Uint8Array) => signCompressed(privateKey, b) }), quantum = falcon.address.toString()
    const signed = async (o: any) => { const txns = group(quantum, o); return [...await falcon.txnSigner(txns.slice(0, BUYERS), [0, 1]), algosdk.base64ToBytes(o.signed)] }
    await give(quantum, 21_000_000)
    const plain = await offered(quantum, 'virgo'); await assert.rejects(algod.sendRawTransaction(await signed(plain)).do(), /fee .*too small|fees? is less/i)
    const dear = await offered(quantum, 'virgo', { quantum: true }); assert.deepEqual([dear.fee, dear.assetId], [3000, plain.assetId])
    await send(await signed(dear), dear.payTxid); assert.equal((await sale().ask(quantum, dear.ref)).status, 'sold')
    assert.deepEqual([await holds(quantum, dear.assetId), await algo(quantum)], [1n, 21_000_000n - PRICE - 6000n])

    // the last copy: its first buyer lets the time run out, and the next one gets it
    const slow = account(), next = account(); await give(slow.address, 21_000_000); await give(next.address, 21_000_000)
    const last = await offered(slow.address, 'leo'); assert.equal(last.copy, 6)
    const also = await offered(next.address, 'leo'); assert.deepEqual([also.assetId, also.ref === last.ref], [last.assetId, false], 'the last one is offered to the next wallet as well: whoever pays first has it')
    await until(last.lastValid + 1)
    await assert.rejects(algod.sendRawTransaction(raw(slow, last)).do(), /dead|outside/i)
    await until(last.lastValid + 12)
    const again = await offered(next.address, 'leo'); assert.deepEqual([again.assetId, again.ref === last.ref], [last.assetId, false])
    await send(raw(next, again), again.payTxid); assert.equal((await sale().ask(next.address, again.ref)).status, 'sold'); assert.equal((await sale().ask(slow.address, last.ref)).status, 'over')
    const { sold, closed } = await sale().overview(); assert.deepEqual([sold.leo, sold.virgo, closed, await algo(payTo)], [6, 1, null, 7n * PRICE])
    const late = account(); await give(late.address, 21_000_000); await assert.rejects(sale().buy(late.address, 'leo'), (e: any) => e.message === 'sold_out')
    assert.ok(VALID_ROUNDS)
  } finally { await db.end(); await admin.query(`DROP SCHEMA ${space} CASCADE`); await admin.end() }
})
