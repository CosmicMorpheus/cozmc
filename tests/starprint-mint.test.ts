/* Starprint NFTs on TestNet: the asset's fields and public description, and the mint itself against a
   simulated Algorand node on real PostgreSQL (one asset per Starprint, however often or at once it's asked,
   through timeouts and closed windows). The database part runs when COZMLING_TEST_DATABASE_URL names a
   disposable database, as in tests/cozmling-wallet-postgres.test.ts. `npm test` runs the rest. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { assetFields, BONFIRE_ADDRESS, COZMC_ASA, createMintService, feeNote, MAINNET_ORIGIN, PACT_VAULT_APP, publicMetadata, publicTraits } from '../netlify/cozmling/mint.mjs'
import * as siteConfig from '../src/config'
import { fakeNode, noIndexer } from './fixtures/fake-algod'

const origin = 'https://cozmc-preview.netlify.app'
const addr = () => algosdk.generateAccount().addr.toString()

test('the asset: supply 1, no decimals, STAR, an ASCII name in 32 bytes, no freeze or clawback', () => {
  const manager = addr(), issuer = addr()
  const f = assetFields({ serial: 999999999, origin, manager, issuer, mintRef: 'a'.repeat(24) })
  assert.deepEqual([f.total, f.decimals, f.defaultFrozen, f.unitName, f.freeze, f.clawback], [1, 0, false, 'STAR', undefined, undefined])
  assert.equal(f.assetName, 'Starprint #999999999')
  assert.ok(Buffer.byteLength(f.assetName) <= 32 && Buffer.byteLength(f.assetURL) <= 96)
  assert.match(f.assetURL, /\/api\/starprint-meta\/999999999#arc3$/)
  assert.notEqual(f.manager, f.sender, 'the manager is not the issuer')
  assert.equal(new TextDecoder().decode(f.note), `cozmc:starprint:v1:${'a'.repeat(24)}`)
  const txn = algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({ ...f, suggestedParams: { fee: 1000n, minFee: 1000n, firstValid: 1n, lastValid: 41n, genesisID: 'testnet-v1.0', genesisHash: new Uint8Array(32), flatFee: true } })
  assert.equal(txn.assetConfig.total, 1n)
})

test('the public description: serial, Star Chart traits and its chart image only, never the birthplace or the player', () => {
  const record = { starprintId: 'x', name: 'Orbi', birthday: '1994-08-01', birthTime: '14:05', sun: 'leo', moon: 'pisces', rising: 'virgo', element: 'fire', archetype: 'Radiant Heart',
    birthplace: { name: 'Lima', place: 'Lima, Peru', latitude: -12.04, longitude: -77.03, timeZone: 'America/Lima' }, chart: { bodies: {} } }
  const traits = publicTraits(record)
  assert.deepEqual(traits, { sunSign: 'leo', moonSign: 'pisces', risingSign: 'virgo', element: 'fire', archetype: 'Radiant Heart' })
  assert.equal(publicTraits({ ...record, rising: null }).risingSign, null, 'no Rising sign when the time of birth isn’t known')
  const meta = publicMetadata({ serial: '7', traits, public_name: null }, origin)
  const json = JSON.stringify(meta)
  for (const secret of ['Lima', 'Peru', '-12', '-77', '1994', '14:05', 'latitude', 'Orbi', 'wallet']) assert.ok(!json.includes(secret), secret)
  assert.equal(meta.image, `${origin}/api/starprint-image/7.png`, 'its own birth chart, drawn by the server')
  assert.equal(meta.image_mimetype, 'image/png')
  assert.equal(meta.external_url, `${origin}/#/starprints`)
  assert.equal(publicMetadata({ serial: '7', traits, public_name: 'Orbi' }, origin).properties.public_name, 'Orbi', 'a name only when the player chose to include it')
})

test('MainNet constants match the site', () => {
  assert.equal(COZMC_ASA, siteConfig.ASA_ID)
  assert.equal(BONFIRE_ADDRESS, siteConfig.BONFIRE_ADDRESS)
  assert.equal(PACT_VAULT_APP, siteConfig.PACT_VAULT_APP)
  assert.equal(siteConfig.STARPRINT_FEE_ALGO, 0.01)
  assert.ok(feeNote('a'.repeat(24)).startsWith(siteConfig.NOTE_STARPRINT_FEE))
})

test('MainNet needs its key from secret storage and a separate manager', () => {
  const issuer = algosdk.generateAccount(), mnemonic = algosdk.secretKeyToMnemonic(issuer.sk)
  const base = { db: null, origin: 'https://cozmc.live', algod: {}, indexer: {}, mainnet: true }
  assert.throws(() => createMintService({ ...base, origin, issuerMnemonic: mnemonic, managerAddress: addr() }), /only be minted from https:\/\/cozmc\.live/, 'never a preview address baked into a MainNet asset')
  assert.throws(() => createMintService({ ...base, origin: 'https://cozmc.us', issuerMnemonic: mnemonic, managerAddress: addr() }), /only be minted from https:\/\/cozmc\.live/, 'nor the old address')
  assert.equal(MAINNET_ORIGIN, siteConfig.SITE_URL, 'MainNet Starprints point at the site\'s own address')
  assert.throws(() => createMintService({ ...base }), /needs its issuer key/)
  assert.throws(() => createMintService({ ...base, issuerMnemonic: mnemonic, managerAddress: issuer.addr.toString() }), /different account/)
  const svc = createMintService({ ...base, issuerMnemonic: mnemonic, managerAddress: addr() })
  assert.equal(svc.network, 'mainnet')
  assert.equal(createMintService({ ...base, mainnet: false }).network, 'testnet', 'TestNet unless asked')
})


const testDb = process.env.COZMLING_TEST_DATABASE_URL
test('real PostgreSQL: one asset per Starprint through repeats, races, timeouts and a closed window', { skip: !testDb }, async () => {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const namespace = `starprint_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  try {
    await db.query(SCHEMA)
    const owner = addr(), other = addr()
    // a Starprint (src/starprints/), or, for the refusal, a hatched Cozmling: Cozmlings aren't minted any more
    const companion = async (wallet: string, kind: 'starprint' | 'cozmling' = 'starprint') => {
      const id = randomUUID()
      if (kind === 'cozmling') {
        const record = { kind: 'adventurer', companionId: id, hatch: { status: 'hatched' }, starprint: { coreSign: 'aries', element: 'fire', archetype: 'The Pioneer' } }
        await db.query(`INSERT INTO cozmling_account_companions (wallet_address, companion_id, source, snapshot) VALUES ($1, $2, 'ordinary', $3)`, [wallet, id, { record, events: [] }])
        return id
      }
      const record = { starprintId: id, name: 'Orbi', chart: { companionId: id }, sun: 'aries', moon: 'leo', rising: null, element: 'fire', archetype: 'Pathfinder' }
      await db.query('INSERT INTO starprints (starprint_id, wallet_address, record) VALUES ($1, $2, $3)', [id, wallet, record])
      return id
    }
    const ownerOf = async (id: string) => (await db.query('SELECT wallet_address FROM starprints WHERE starprint_id = $1', [id])).rows[0].wallet_address

    // 1. a mint, and the same mint asked for again: one asset
    const node = fakeNode()
    const svc = createMintService({ db, origin, algod: node, indexer: noIndexer, dailyCap: 10, feeMicro: 0 })
    const first = await companion(owner)
    const a = await svc.mint(owner, first, { publicName: 'Orbi' })
    assert.equal(a.status, 'confirmed'); assert.ok(a.assetId)
    assert.deepEqual(await svc.mint(owner, first), a, 'asking again changes nothing')
    assert.equal(node.created.length, 1)
    const info = await svc.info()
    assert.match(info.issuer, /^[A-Z2-7]{58}$/); assert.notEqual(info.issuer, info.manager)

    // 2. two requests at the same moment for another wallet's Starprint: still one asset
    const second = await companion(other)
    const [x, y] = await Promise.all([svc.mint(other, second), svc.mint(other, second)])
    assert.equal(node.created.length, 2)
    assert.equal(x.serial, y.serial)

    // 3. a timeout after sending (the node got it, the answer was lost): the retry re-sends the same bytes
    const n3 = fakeNode({ dropAnswer: 1 })
    const s3 = createMintService({ db, origin, algod: n3, indexer: noIndexer, dailyCap: 10, feeMicro: 0 })
    const third = await companion(addr())
    const thirdOwner = await ownerOf(third)
    const pending = await s3.mint(thirdOwner, third)
    assert.equal(pending.status, 'submitted', 'not reported as minted before the chain says so')
    n3.advance(3)
    const settled = await s3.mint(thirdOwner, third)
    assert.equal(settled.status, 'confirmed'); assert.equal(settled.txid, pending.txid, 'the same transaction, not a new one')
    assert.equal(n3.created.length, 1)

    // 4. the send never arrives and its window closes: a fresh transaction is signed only once an indexer that has read
    // past that window says it isn't there (noIndexer has read nothing, so it proves nothing)
    const n4 = fakeNode({ lose: 1 })
    const s4 = createMintService({ db, origin, algod: n4, indexer: n4.indexer, dailyCap: 10, feeMicro: 0 })
    const fourth = await companion(addr())
    const fourthOwner = await ownerOf(fourth)
    const lost = await s4.mint(fourthOwner, fourth)
    assert.equal(lost.status, 'submitted')
    n4.pool.clear()                              // nothing reached the node
    n4.advance(45)                               // past its 40-round window
    const unproven = await createMintService({ db, origin, algod: n4, indexer: noIndexer, dailyCap: 10, feeMicro: 0 }).mint(fourthOwner, fourth)
    assert.deepEqual([unproven.status, unproven.txid], ['submitted', lost.txid], 'no proof: not signed again')
    const again = await s4.mint(fourthOwner, fourth)
    assert.notEqual(again.txid, lost.txid)
    n4.advance(3)
    const done = await s4.mint(fourthOwner, fourth)
    assert.equal(done.status, 'confirmed'); assert.equal(n4.created.length, 1, 'still one asset')

    // 5. refusals: someone else's Starprint, a Cozmling (not a Starprint), and the daily cap
    await assert.rejects(svc.mint(other, first), /companion_missing/)
    await assert.rejects(svc.mint(owner, await companion(addr())), /companion_missing/)
    const pet = addr()
    await assert.rejects(svc.mint(pet, await companion(pet, 'cozmling')), /companion_missing/, 'a hatched Cozmling is never minted')
    const capped = createMintService({ db, origin, algod: fakeNode(), indexer: noIndexer, dailyCap: 4, feeMicro: 0 })
    const fifth = await companion(addr())
    const fifthOwner = await ownerOf(fifth)
    await assert.rejects(capped.mint(fifthOwner, fifth), /daily_cap_reached/)

    // 6. the 0.01 ALGO fee: nothing is minted until the player's payment has confirmed, with this mint's note
    const n6 = fakeNode()
    const s6 = createMintService({ db, origin, algod: n6, indexer: noIndexer, dailyCap: 100 })
    const payer = algosdk.generateAccount(), payerAddr = payer.addr.toString()
    const sixth = await companion(payerAddr)
    const asked = await s6.mint(payerAddr, sixth)
    assert.equal(asked.status, 'awaiting_fee')
    assert.deepEqual([asked.fee.amountMicro, asked.fee.network], [10_000, 'testnet'])
    assert.equal(asked.fee.receiver, (await s6.info()).issuer)
    const pay = async (amount: number, note: string, receiver = asked.fee.receiver) => {
      const sp = await n6.getTransactionParams().do()
      const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: payerAddr, receiver, amount, note: new TextEncoder().encode(note), suggestedParams: sp })
      await n6.sendRawTransaction(txn.signTxn(payer.sk)).do()
      return txn.txID()
    }
    const cheap = await pay(9_999, asked.fee.note)
    await assert.rejects(s6.mint(payerAddr, sixth, { feeTxid: cheap }), /fee_pending/, 'not confirmed yet')
    n6.advance(3)
    await assert.rejects(s6.mint(payerAddr, sixth, { feeTxid: cheap }), /fee_invalid/, 'too little')
    const wrongNote = await pay(10_000, feeNote('b'.repeat(24))); n6.advance(3)
    await assert.rejects(s6.mint(payerAddr, sixth, { feeTxid: wrongNote }), /fee_invalid/, 'paid for another mint')
    const elsewhere = await pay(10_000, asked.fee.note, addr()); n6.advance(3)
    await assert.rejects(s6.mint(payerAddr, sixth, { feeTxid: elsewhere }), /fee_invalid/, 'not paid to the issuer')
    assert.equal(n6.created.length, 0, 'no asset without a valid fee')
    const good = await pay(10_000, asked.fee.note); n6.advance(3)
    const paidMint = await s6.mint(payerAddr, sixth, { feeTxid: good })
    assert.equal(paidMint.status, 'confirmed'); assert.equal(paidMint.feeTxid, good); assert.equal(n6.created.length, 1)
    // one Starprint a week per wallet, from when it was paid for: the next is refused and says when, the list too
    const seventh = await companion(payerAddr)
    const early = await s6.mint(payerAddr, seventh).catch(e => e)
    assert.deepEqual([early.message, early.status], ['starprint_weekly', 429])
    assert.ok(Math.abs(Date.parse(early.fields.nextMintAt) - (Date.now() + 7 * 864e5)) < 60_000, 'a week from the payment')
    assert.equal((await s6.list(payerAddr)).nextMintAt, early.fields.nextMintAt)
    assert.equal((await db.query('SELECT count(*)::int AS n FROM starprint_mints WHERE companion_id = $1', [seventh])).rows[0].n, 0, 'nothing started')
    const weekAgo = (id: string, days = 7) => db.query(`UPDATE starprint_mints SET created_at = now() - make_interval(days => $2) WHERE companion_id = $1`, [id, days])
    await weekAgo(sixth, 6)
    await assert.rejects(s6.mint(payerAddr, seventh), /starprint_weekly/, 'six days on: still not')
    await weekAgo(sixth)
    assert.equal((await s6.list(payerAddr)).nextMintAt, null)
    // the same payment can't pay for a second Starprint
    await s6.mint(payerAddr, seventh)
    await assert.rejects(s6.mint(payerAddr, seventh, { feeTxid: good }), /fee_invalid/)
    assert.equal(n6.created.length, 1)

    // 6b. paid on one device, finishing on another: the server finds the payment on chain by its note, so the
    // player is never asked to pay twice; a payment that doesn't pass the checks is never picked up
    const s6b = createMintService({ db, origin, algod: n6, indexer: n6.indexer, dailyCap: 100 })
    const otherDevice = await companion(payerAddr)
    const askB = await s6b.mint(payerAddr, otherDevice)
    assert.equal(askB.status, 'awaiting_fee')
    assert.equal(askB.feeFound, undefined, 'nothing paid yet')
    await pay(9_999, askB.fee.note); n6.advance(3)                                   // too little: never counts
    assert.equal((await s6b.mint(payerAddr, otherDevice)).status, 'awaiting_fee')
    const paidElsewhere = await pay(10_000, askB.fee.note)
    assert.equal((await s6b.mint(payerAddr, otherDevice)).status, 'awaiting_fee', 'not confirmed yet: still waiting')
    n6.advance(3)
    const listed = (await s6b.list(payerAddr)).mints.find((m: any) => m.companionId === otherDevice)
    assert.deepEqual([listed.status, listed.feeFound], ['awaiting_fee', paidElsewhere], 'the other device sees the payment, and list changes nothing')
    const before = n6.created.length
    const finished = await s6b.mint(payerAddr, otherDevice)                                // no feeTxid: the other device doesn't know it
    assert.equal(finished.status, 'confirmed'); assert.equal(finished.feeTxid, paidElsewhere)
    assert.equal(n6.created.length, before + 1, 'one asset, one payment')
    assert.equal((await s6b.mint(payerAddr, otherDevice)).assetId, finished.assetId, 'asking again changes nothing')
    // a wallet can leave several Starprints waiting for their fee. Once one is paid for, the others are refused when next
    // offered for payment (seventh, waiting since before), but one already paid for is always minted
    await assert.rejects(s6.mint(payerAddr, seventh), /starprint_weekly/, 'not offered for payment the same week')
    const seventhFee = (await s6.list(payerAddr)).mints.find((m: any) => m.companionId === seventh).fee
    const paidLate = await pay(10_000, seventhFee.note); n6.advance(3)
    assert.equal((await s6.mint(payerAddr, seventh, { feeTxid: paidLate })).status, 'confirmed', 'already paid for: minted')

    // 7. delivery: only after the player opts in, exactly once, and the issuer no longer holds it
    const optIn = async (who: algosdk.Account, asset: number) => {
      const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: who.addr, receiver: who.addr, assetIndex: asset, amount: 0, suggestedParams: await n6.getTransactionParams().do() })
      await n6.sendRawTransaction(txn.signTxn(who.sk)).do(); n6.advance(3)
    }
    assert.equal(paidMint.delivery.status, 'awaiting_optin')
    await assert.rejects(s6.deliver(payerAddr, sixth), /not_opted_in/)
    await assert.rejects(s6.deliver(addr(), sixth), /companion_missing/)
    await optIn(payer, paidMint.assetId)
    const sent = await s6.deliver(payerAddr, sixth)
    assert.equal(sent.delivery.status, 'delivered')
    assert.equal(Number((await n6.accountAssetInformation(payerAddr, paidMint.assetId).do()).assetHolding.amount), 1)
    assert.equal(Number((await n6.accountAssetInformation((await s6.info()).issuer, paidMint.assetId).do()).assetHolding.amount), 0)
    assert.equal((await s6.deliver(payerAddr, sixth)).delivery.status, 'delivered', 'asking again sends nothing')

    // 8. MainNet: the fee must be paid to the Pact Vault in a group that burns COZMC in the Bonfire
    const nm = fakeNode()
    const issuerM = algosdk.generateAccount()
    const sm = createMintService({ db, origin: 'https://cozmc.live', algod: nm, indexer: nm.indexer, dailyCap: 100, mainnet: true,
      issuerMnemonic: algosdk.secretKeyToMnemonic(issuerM.sk), managerAddress: addr() })
    const player = algosdk.generateAccount(), playerAddr = player.addr.toString()
    const eighth = await companion(playerAddr)
    const askM = await sm.mint(playerAddr, eighth)
    const vault = algosdk.getApplicationAddress(PACT_VAULT_APP).toString()
    assert.deepEqual([askM.fee.network, askM.fee.receiver, askM.fee.burnsCozmc, askM.fee.amountMicro], ['mainnet', vault, true, 10_000])
    nm.fund(playerAddr, COZMC_ASA, 500); nm.fund(BONFIRE_ADDRESS, COZMC_ASA, 0)
    const feeGroup = async (burn: number) => {
      const sp = await nm.getTransactionParams().do()
      const txns = [algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: playerAddr, receiver: vault, amount: 10_000, note: new TextEncoder().encode(askM.fee.note), suggestedParams: sp })]
      if (burn) txns.push(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: playerAddr, receiver: BONFIRE_ADDRESS, assetIndex: COZMC_ASA, amount: burn, suggestedParams: sp }))
      else txns.push(algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: playerAddr, receiver: playerAddr, amount: 0, suggestedParams: sp }))
      algosdk.assignGroupID(txns)
      for (const t of txns) await nm.sendRawTransaction(t.signTxn(player.sk)).do()
      nm.advance(3)
      return txns[0].txID()
    }
    const noBurn = await feeGroup(0)
    await assert.rejects(sm.mint(playerAddr, eighth, { feeTxid: noBurn }), /fee_invalid/, 'paid but nothing burned')
    const burned = await feeGroup(231)
    const mainMint = await sm.mint(playerAddr, eighth, { feeTxid: burned })
    assert.equal(mainMint.status, 'confirmed'); assert.match(mainMint.explorer, /lora\.algokit\.io\/mainnet\//)
    assert.equal(publicMetadata(await sm.publicRecord(mainMint.serial), origin).properties.network, 'mainnet')
    assert.equal((await db.query('SELECT count(*)::int AS n FROM starprint_issuer WHERE network = $1', ['mainnet'])).rows[0].n, 0, 'the MainNet key is never stored')

    // 9. budget and balance limits, all checked before the player is asked to pay
    const poor = createMintService({ db, origin, algod: fakeNode({ balance: 150_000 }), indexer: noIndexer, dailyCap: 100 })
    const ninth = await companion(addr())
    const ninthOwner = await ownerOf(ninth)
    await assert.rejects(poor.mint(ninthOwner, ninth), /issuer_low/, 'an issuer that cannot afford the mint never asks the player for a fee')
    assert.equal((await db.query('SELECT count(*)::int AS n FROM starprint_mints WHERE companion_id = $1', [ninth])).rows[0].n, 0)
    const low = await createMintService({ db, origin, algod: fakeNode({ balance: 1_500_000 }), indexer: noIndexer, lowBalanceAlgo: 2 }).info()
    assert.deepEqual([low.spendableAlgo, low.lowBalance], [1.4, true], 'flags a low balance')
    const { rows: [{ month }] } = await db.query(`SELECT count(*)::int AS month FROM starprint_mints WHERE network = 'testnet' AND status <> 'awaiting_fee'
      AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`)
    const budgeted = createMintService({ db, origin, algod: fakeNode(), indexer: noIndexer, dailyCap: 100, monthlyBudgetAlgo: month * 0.102 + 0.05 })
    await assert.rejects(budgeted.mint(ninthOwner, ninth), /monthly_budget_reached/, 'the next mint would pass the month’s budget')

    // the public record: confirmed mints only, with nothing private
    const meta = await svc.publicRecord(a.serial)
    assert.equal(publicMetadata(meta, origin).properties.public_name, 'Orbi')
  } finally {
    await db.end()
    await admin.query(`DROP SCHEMA ${namespace} CASCADE`)
    await admin.end()
  }
})

/** A schema of its own with the site's tables, for one test. keep(wallet): the id of a new Starprint that wallet keeps. */
async function onDatabase(run: (db: any, keep: (wallet: string) => Promise<string>) => Promise<void>) {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const namespace = `starprint_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  try {
    await db.query(SCHEMA)
    await run(db, async wallet => {
      const id = randomUUID()
      await db.query('INSERT INTO starprints (starprint_id, wallet_address, record) VALUES ($1, $2, $3)', [id, wallet,
        { starprintId: id, name: 'Orbi', chart: { companionId: id }, sun: 'aries', moon: 'leo', rising: null, element: 'fire', archetype: 'Pathfinder' }])
      return id
    })
  } finally {
    await db.end()
    await admin.query(`DROP SCHEMA ${namespace} CASCADE`)
    await admin.end()
  }
}
/** A request that is refused, as the public service refuses them once its daily quota is used up. */
const refusal: any = new Proxy({}, { get: (_, name) => name === 'do'
  ? async () => { throw Object.assign(new Error('Network request error. Received status 403 (Forbidden)'), { status: 403 }) } : () => refusal })
/** A node or an indexer that refuses the calls named in `refuse`. */
function moody(client: any) {
  const refuse = new Set<string>()
  return { refuse, client: new Proxy(client, { get: (c, name) => typeof name === 'string' && refuse.has(name) ? () => refusal : c[name] }) }
}
const send = async (node: any, who: algosdk.Account, txn: algosdk.Transaction) => { await node.sendRawTransaction(txn.signTxn(who.sk)).do(); node.advance(3); return txn.txID() }
const payFee = async (node: any, from: algosdk.Account, fee: any) => send(node, from, algosdk.makePaymentTxnWithSuggestedParamsFromObject({
  sender: from.addr, receiver: fee.receiver, amount: fee.amountMicro, note: new TextEncoder().encode(fee.note), suggestedParams: await node.getTransactionParams().do() }))
const transfer = async (node: any, from: algosdk.Account, to: string, asset: number, amount: number) => send(node, from, algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({
  sender: from.addr, receiver: to, assetIndex: asset, amount, suggestedParams: await node.getTransactionParams().do() }))

test('real PostgreSQL: one fee makes one asset, whatever the node and the indexer fail to answer', { skip: !testDb }, () => onDatabase(async (db, keep) => {
  // minted, but nobody heard: the function was cut off while it waited for the block. Then the node forgets it.
  const player = algosdk.generateAccount(), wallet = player.addr.toString()
  const node = fakeNode(), algod = moody(node), indexer = moody(node.indexer)
  const mints = createMintService({ db, origin, algod: algod.client, indexer: indexer.client, dailyCap: 100 })
  const id = await keep(wallet)
  const paid = await payFee(node, player, (await mints.mint(wallet, id)).fee)
  algod.refuse.add('statusAfterBlock')
  const unheard = await mints.mint(wallet, id, { feeTxid: paid })
  algod.refuse.clear(); node.advance(3)
  assert.deepEqual([unheard.status, node.created.length], ['submitted', 1], 'on the chain, and the server doesn’t know')
  node.advance(1200); node.forget()

  const asIs = async (why: string) => {
    assert.equal((await mints.list(wallet)).mints[0].status, 'submitted', `${why}: the list leaves it as it is`)
    assert.equal((await mints.mint(wallet, id)).status, 'submitted', `${why}: so does asking to mint`)
    assert.equal(node.created.length, 1, `${why}: no second asset`)
  }
  indexer.refuse.add('lookupTransactionByID').add('searchForTransactions')
  await asIs('the indexer refuses to answer')
  indexer.refuse.clear(); node.lag(1230)
  await asIs('the indexer is far behind and has never heard of it')
  node.lag(0); algod.refuse.add('status').add('pendingTransactionInformation'); indexer.refuse.add('lookupTransactionByID')
  await asIs('the node refuses')
  algod.refuse.clear(); indexer.refuse.clear()
  const found = await mints.mint(wallet, id)
  assert.deepEqual([found.status, found.assetId], ['confirmed', node.created[0]], 'found again: the asset that was made first')
  assert.equal(node.created.length, 1)
}))

test('real PostgreSQL: a paid Starprint held up by one refused request goes on when it is asked for again', { skip: !testDb }, () => onDatabase(async (db, keep) => {
  const player = algosdk.generateAccount(), wallet = player.addr.toString()
  const node = fakeNode(), algod = moody(node)
  const mints = createMintService({ db, origin, algod: algod.client, indexer: node.indexer, dailyCap: 100 })
  const id = await keep(wallet)
  const paid = await payFee(node, player, (await mints.mint(wallet, id)).fee)
  // the fee is taken, then the node refuses: queued, and no look at the list moves it on
  algod.refuse.add('getTransactionParams')
  await assert.rejects(mints.mint(wallet, id, { feeTxid: paid }))
  algod.refuse.clear()
  assert.equal((await mints.list(wallet)).mints[0].status, 'queued')
  const minted = await mints.mint(wallet, id)
  assert.deepEqual([minted.status, node.created.length], ['confirmed', 1], 'asked for again, without its payment: minted')

  // the delivery. A node that doesn't answer is never taken for a wallet that hasn't accepted the asset
  await assert.rejects(mints.deliver(wallet, id), /not_opted_in/)
  algod.refuse.add('accountAssetInformation')
  await assert.rejects(mints.deliver(wallet, id), /temporarily_unavailable/)
  algod.refuse.clear()
  await transfer(node, player, wallet, minted.assetId, 0)
  algod.refuse.add('sendRawTransaction')
  assert.equal((await mints.deliver(wallet, id)).delivery.status, 'sending', 'the transfer was refused once')
  algod.refuse.clear(); algod.refuse.add('accountAssetInformation')
  assert.equal((await mints.deliver(wallet, id)).delivery.status, 'sending', 'on its way as far as anybody knows')
  algod.refuse.clear()
  assert.equal((await mints.list(wallet)).mints[0].delivery.status, 'sending', 'a look at the list doesn’t send it')
  await mints.deliver(wallet, id); node.advance(3)                                     // sent again, the same transfer
  // it arrived, and its owner passed it on before anybody asked: it still counts as delivered, not as on its way for good
  const friend = algosdk.generateAccount(); await transfer(node, friend, friend.addr.toString(), minted.assetId, 0)
  await transfer(node, player, friend.addr.toString(), minted.assetId, 1)
  assert.equal((await mints.deliver(wallet, id)).delivery.status, 'delivered')
  assert.equal(node.created.length, 1)
}))

test('real PostgreSQL: a price is offered only while the server can tell that nothing has been paid yet', { skip: !testDb }, () => onDatabase(async (db, keep) => {
  const player = algosdk.generateAccount(), wallet = player.addr.toString()
  const node = fakeNode(), indexer = moody(node.indexer)
  const mints = createMintService({ db, origin, algod: node, indexer: indexer.client, dailyCap: 100 })
  const id = await keep(wallet)
  const asked = await mints.mint(wallet, id)
  const paid = await payFee(node, player, asked.fee)                                   // from another device: this one names no payment
  indexer.refuse.add('searchForTransactions')
  await assert.rejects(mints.mint(wallet, id), /fee_pending/, 'the indexer can’t be asked: nobody is told to pay')
  assert.equal((await mints.list(wallet)).mints[0].status, 'awaiting_fee', 'and the list still answers')
  indexer.refuse.clear()
  assert.deepEqual((({ status, feeTxid }) => [status, feeTxid])(await mints.mint(wallet, id)), ['confirmed', paid], 'found: minted with that payment')

  // MainNet: the payment is there, but whether its group burned COZMC can't be asked just now
  const main = fakeNode(), key = algosdk.generateAccount(), burner = algosdk.generateAccount(), burnerWallet = burner.addr.toString()
  let half = true
  const halfIndexer = { ...main.indexer, searchForTransactions: () => { const q: any = main.indexer.searchForTransactions(), round = q.round; q.round = (r: number) => half ? refusal : round(r); return q } }
  const live = createMintService({ db, origin: 'https://cozmc.live', algod: main, indexer: halfIndexer, dailyCap: 100, mainnet: true,
    issuerMnemonic: algosdk.secretKeyToMnemonic(key.sk), managerAddress: addr() })
  const star = await keep(burnerWallet), fee = (await live.mint(burnerWallet, star)).fee
  main.fund(burnerWallet, COZMC_ASA, 500); main.fund(BONFIRE_ADDRESS, COZMC_ASA, 0)
  const sp = await main.getTransactionParams().do()
  const group = [algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: burnerWallet, receiver: fee.receiver, amount: 10_000, note: new TextEncoder().encode(fee.note), suggestedParams: sp }),
    algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: burnerWallet, receiver: BONFIRE_ADDRESS, assetIndex: COZMC_ASA, amount: 231, suggestedParams: sp })]
  algosdk.assignGroupID(group)
  for (const t of group) await main.sendRawTransaction(t.signTxn(burner.sk)).do()
  main.advance(3)
  await assert.rejects(live.mint(burnerWallet, star), /fee_pending/, 'paid, as far as anybody can tell: nobody is told to pay again')
  half = false
  assert.equal((await live.mint(burnerWallet, star)).feeTxid, group[0].txID())
}))

test('real PostgreSQL: a correct MainNet fee isn’t refused while the indexer is behind the node', { skip: !testDb }, () => onDatabase(async (db, keep) => {
  const key = algosdk.generateAccount(), player = algosdk.generateAccount(), wallet = player.addr.toString(), node = fakeNode()
  const mints = createMintService({ db, origin: 'https://cozmc.live', algod: node, indexer: node.indexer, dailyCap: 100, mainnet: true,
    issuerMnemonic: algosdk.secretKeyToMnemonic(key.sk), managerAddress: addr() })
  node.fund(wallet, COZMC_ASA, 500); node.fund(BONFIRE_ADDRESS, COZMC_ASA, 0)
  const id = await keep(wallet), { fee } = await mints.mint(wallet, id)
  /** The fee's group, confirmed in the node's newest block: with its burn, or with something else in its place. */
  const pay = async (burn: boolean) => {
    const sp = await node.getTransactionParams().do()
    const txns = [algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: fee.receiver, amount: 10_000, note: new TextEncoder().encode(fee.note), suggestedParams: sp }),
      burn ? algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: BONFIRE_ADDRESS, assetIndex: COZMC_ASA, amount: 231, suggestedParams: sp })
        : algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: wallet, amount: 0, suggestedParams: sp })]
    algosdk.assignGroupID(txns)
    for (const t of txns) await node.sendRawTransaction(t.signTxn(player.sk)).do()
    node.advance(2)
    return txns[0].txID()
  }
  for (const [burn, once] of [[false, /fee_invalid/], [true, null]] as const) {
    node.lag(1)
    const paid = await pay(burn)
    await assert.rejects(mints.mint(wallet, id, { feeTxid: paid }), /fee_pending/, 'the indexer doesn’t have that block yet: ask again, never "invalid"')
    node.lag(0)
    if (once) await assert.rejects(mints.mint(wallet, id, { feeTxid: paid }), once, 'and once it has it, a payment that burned nothing is refused as before')
    else assert.deepEqual((({ status, feeTxid }) => [status, feeTxid])(await mints.mint(wallet, id, { feeTxid: paid })), ['confirmed', paid], 'or minted')
  }
  assert.equal(node.created.length, 1)

  // far behind, it can't say that nothing has been paid (from another device, say): then no price is offered
  const second = await keep(addr()), owner = (await db.query('SELECT wallet_address FROM starprints WHERE starprint_id = $1', [second])).rows[0].wallet_address
  node.lag(30); node.advance(1)
  await assert.rejects(mints.mint(owner, second), /fee_pending/)
  node.lag(2)
  assert.equal((await mints.mint(owner, second)).status, 'awaiting_fee', 'a block or two behind, as usual: offered')
}))

test('real PostgreSQL: the list says whether the wallet is still signed in, so an empty one isn’t taken for "nothing minted"', { skip: !testDb }, () => onDatabase(async (db, keep) => {
  const { default: starprintMint } = await import('../netlify/functions/starprint-mint.mts')
  const { newSessionToken, sessionHash, walletScope } = await import('../netlify/cozmling/wallet.mjs')
  const site = 'https://preview.example', wallet = addr(), token = newSessionToken(), id = await keep(wallet)
  await db.query(`INSERT INTO starprint_mints (network, companion_id, wallet_address, mint_ref, status, traits, asset_id, delivery_status) VALUES ('testnet', $1, $2, $3, 'confirmed', '{}', 4242, 'delivered')`, [id, wallet, 'c'.repeat(24)])
  await db.query("INSERT INTO cozmc_wallet_session (origin_scope, token_digest, wallet_address, expires_at) VALUES ($1, $2, $3, now() + interval '1 minute')", [walletScope({ origin: site }), sessionHash(token), wallet])
  const env = { COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: site, COZMC_STARPRINT_MINT: '1', DATABASE_URL: db.options.connectionString }, before = { ...process.env }, realFetch = globalThis.fetch
  Object.assign(process.env, env); globalThis.fetch = async () => { throw new TypeError('fetch failed') }          // the function asks the node for balances: not here
  try {
    const ask = async () => (await starprintMint(new Request(`${site}/api/starprint-mint`, { headers: { cookie: `__Host-cozmc-wallet-v1-session=${token}`, 'X-COZMC-Wallet': wallet } }), { deploy: { context: 'deploy-preview' }, site: {} } as never)).json()
    assert.deepEqual((({ signedIn, mints }) => [signedIn, mints.map((m: any) => m.assetId)])(await ask()), [true, [4242]])
    await db.query("UPDATE cozmc_wallet_session SET expires_at = now() - interval '1 second'")
    assert.deepEqual((({ signedIn, mints }) => [signedIn, mints])(await ask()), [false, []])
  } finally {
    globalThis.fetch = realFetch
    for (const name of Object.keys(env)) if (name in before) process.env[name] = before[name]; else delete process.env[name]
  }
}))

test('the report script uses the same MainNet addresses as the site', async () => {
  const { readFile } = await import('node:fs/promises')
  const script = await readFile(new URL('../scripts/starprint-report.mjs', import.meta.url), 'utf8')
  assert.ok(script.includes(`'${algosdk.getApplicationAddress(siteConfig.PACT_VAULT_APP).toString()}'`), 'Pact Vault')
  assert.ok(script.includes(`'${siteConfig.BONFIRE_ADDRESS}'`) && script.includes(String(siteConfig.ASA_ID)), 'Bonfire and COZMC')
  assert.ok(script.includes(`'${siteConfig.NOTE_STARPRINT_FEE}'`), 'fee note')
})

test('the site and the server agree on 10 Starprints per wallet', async () => {
  const { STARPRINTS_PER_WALLET, ordinaryLimitFrom } = await import('../netlify/cozmling/account.mjs')
  assert.equal(siteConfig.STARPRINTS_PER_WALLET, 10)
  assert.equal(STARPRINTS_PER_WALLET, siteConfig.STARPRINTS_PER_WALLET)
  assert.equal(ordinaryLimitFrom({}), 10)
})
