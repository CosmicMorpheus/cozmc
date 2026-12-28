/* Player card NFTs (netlify/cozmling/card-mint.mjs): what a snapshot of the card may hold, the asset's fields, its
   public description and picture, and the mint itself on real PostgreSQL against a simulated Algorand node: a new
   edition each time, one a week per wallet (from when it was paid for), one card waiting for its fee per wallet (re-taken with the latest stats until it's paid),
   its own serials, and the same fee and delivery checks as Starprints. The database part runs when
   COZMLING_TEST_DATABASE_URL names a disposable database. `npm test` runs the rest. */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import algosdk from 'algosdk'
import { assetFields, createMintService, findPublicRecord, listPublicRecords, STARPRINT_KIND } from '../netlify/cozmling/mint.mjs'
import { CARD_KIND, CARD_MINT_INTERVAL_DAYS, cardMetadata, cardSnapshot, nextCardMintAt, publicCard } from '../netlify/cozmling/card-mint.mjs'
import { cardNetwork } from '../netlify/cozmling/mint-runtime.mjs'
import { cardImageSvg } from '../src/cards/image'
import { tierOf } from '../src/lib/tiers'
import * as siteConfig from '../src/config'
import { fakeNode, noIndexer } from './fixtures/fake-algod'

const origin = 'https://cozmc-preview.netlify.app'
const addr = () => algosdk.generateAccount().addr.toString()

/** A card as the My player card page sends it (src/tabs/Card.tsx). */
const card = (over: Record<string, unknown> = {}) => ({
  name: 'cozmc.algo', tier: 'blackhole', holding: 227_994_682.5, rank: 3, holders: 412, burned: 7_400_000, streak: 2, bestStreak: 9,
  games: [
    { id: 'moon-bounce', title: 'Moon Bounce', best: 23_100, onChain: true },
    { id: 'nightshift-salvage', title: 'Nightshift Salvage', best: 1745, onChain: false },
    { id: 'belt-breaker', title: 'Belt Breaker', best: 0, onChain: false },
  ],
  badges: { earned: 5, total: 30 }, ...over,
})

test('a snapshot holds everything the card shows, checked, with the tier the holding gives', () => {
  const s = cardSnapshot(card(), new Date('2026-12-24T12:00:00Z'))
  assert.equal(s.tier, 'blackhole'); assert.equal(s.tierName, tierOf(227_994_682.5).name)
  assert.deepEqual([s.rank, s.holders, s.burned, s.streak, s.bestStreak], [3, 412, 7_400_000, 2, 9])
  assert.deepEqual(s.games.map(g => [g.id, g.best, g.onChain]), [['moon-bounce', 23_100, true], ['nightshift-salvage', 1745, false], ['belt-breaker', 0, false]],
    'any game the card lists, not a fixed set')
  assert.deepEqual(s.badges, { earned: 5, total: 30 })
  assert.equal(s.takenAt, '2026-12-24T12:00:00.000Z')
  assert.equal(cardSnapshot(card({ name: '  a\u0000b\n  c ' })).name, 'ab c', 'control characters and runs of space are cleaned')
  assert.equal([...cardSnapshot(card({ name: 'x'.repeat(90) })).name].length, 40)
  assert.equal(cardSnapshot(card({ games: [{ id: 'g', title: 'G', best: 0, onChain: true }] })).games[0].onChain, false, 'no score is never on-chain')
  // characters a picture can't hold are dropped, so a name can never break its NFT's picture
  assert.equal(cardSnapshot(card({ name: 'a\uffffb\ufffe\ud800c\ufdd0' })).name, 'abc')
  assert.equal(cardSnapshot(card({ games: [{ id: 'g', title: 'X\uffff', best: 1, onChain: false }] })).games[0].title, 'X')
  // an LP share can leave the holding a hair under a tier's minimum: the tier is the one the page computed from it
  const edge = cardSnapshot(card({ holding: 9999.9999996, tier: 'stardust' }))
  assert.equal(edge.tier, 'stardust')
})

test('a snapshot that doesn’t add up is refused', () => {
  const bad = (over: Record<string, unknown>, why: string) => assert.throws(() => cardSnapshot(card(over)), /card_invalid/, why)
  bad({ tier: 'comet' }, 'a tier the holding doesn’t give')
  bad({ holding: -1 }, 'a negative holding'); bad({ holding: Number.NaN }, 'not a number')
  bad({ rank: 500 }, 'ranked past the number of holders'); bad({ rank: 1.5 }, 'a fractional rank')
  bad({ name: '   ' }, 'no name'); bad({ name: 7 }, 'a name that isn’t text')
  bad({ badges: { earned: 31, total: 30 } }, 'more badges than there are')
  bad({ games: [{ id: 'Bad Id', title: 'x', best: 1, onChain: false }] }, 'a malformed game id')
  bad({ games: [{ id: 'g', title: 'G', best: 1, onChain: true }, { id: 'g', title: 'G', best: 2, onChain: true }] }, 'the same game twice')
  bad({ games: Array.from({ length: 17 }, (_, i) => ({ id: `g${i}`, title: 'G', best: 1, onChain: false })) }, 'too many games')
  bad({ streak: -2 }, 'a negative streak')
  assert.throws(() => cardSnapshot(null), /card_invalid/)
})

test('the asset: Player Card #<serial>, COZCARD, supply 1, its own description and notes', () => {
  const manager = addr(), issuer = addr()
  const f = assetFields({ serial: 999999999, origin: 'https://cozmc.live', manager, issuer, mintRef: 'a'.repeat(24), kind: CARD_KIND })
  assert.deepEqual([f.total, f.decimals, f.defaultFrozen, f.unitName, f.freeze, f.clawback], [1, 0, false, 'COZCARD', undefined, undefined])
  assert.equal(f.assetName, 'Player Card #999999999')
  assert.ok(Buffer.byteLength(f.assetName) <= 32 && Buffer.byteLength(f.assetURL) <= 96)
  assert.equal(f.assetURL, 'https://cozmc.live/api/card-meta/999999999#arc3')
  assert.equal(new TextDecoder().decode(f.note), `cozmc:card:v1:${'a'.repeat(24)}`)
  assert.equal(assetFields({ serial: 1, origin, manager, issuer, mintRef: 'a'.repeat(24) }).unitName, 'STAR', 'Starprints are unchanged')
  assert.ok(`${CARD_KIND.note}:fee:`.startsWith(siteConfig.NOTE_CARD_FEE), 'the page and the server agree on the fee note')
  assert.equal(siteConfig.CARD_FEE_ALGO, 0.01)
})

test('the public description and picture show the card as it stood', () => {
  const traits = cardSnapshot(card(), new Date('2026-12-24T12:00:00Z'))
  const meta = cardMetadata({ serial: '12', network: 'mainnet', traits }, 'https://cozmc.live')
  assert.equal(meta.name, 'Player Card #12')
  assert.equal(meta.image, 'https://cozmc.live/api/card-image/12.png')
  assert.equal(meta.external_url, 'https://cozmc.live/#/arcade/card')
  assert.match(meta.description, /cozmc\.algo, Black Hole tier, as it stood on 2026-12-24/)
  assert.deepEqual([meta.properties.player, meta.properties.tier, meta.properties.holder_rank, meta.properties.badges], ['cozmc.algo', 'Black Hole', 3, '5/30'])
  assert.deepEqual(meta.properties.bests['Moon Bounce'], { score: 23_100, source: 'on-chain' })
  assert.deepEqual(meta.properties.bests['Nightshift Salvage'], { score: 1745, source: 'this browser' })
  assert.match(cardMetadata({ serial: '1', network: 'testnet', traits }, origin).description, /TestNet/)
  assert.ok(!cardImageSvg({ ...traits, name: 'a\uffffb\ud800' }, { serial: 1 }).includes('\uffff'), 'the picture never holds a character XML forbids')
  const svg = cardImageSvg({ ...traits, name: '<b>&"' }, { serial: 12 })
  assert.ok(svg.startsWith('<svg') && svg.includes('PLAYER CARD') && svg.includes('BLACK HOLE') && svg.includes('NIGHTSHIFT SALVAGE'))
  assert.ok(svg.includes('&lt;B&gt;&amp;&quot;') && !svg.includes('<b>'), 'the name is escaped')
  assert.ok(!svg.includes('TESTNET') && cardImageSvg(traits, { serial: 12, network: 'testnet' }).includes('TESTNET'))
})

test('MainNet player cards: their own switch, the Starprints\' issuer unless they have their own', async () => {
  const { cardMintServiceFor } = await import('../netlify/cozmling/mint-runtime.mjs')
  const live = { origin: 'https://cozmc.live' }
  const key = () => algosdk.secretKeyToMnemonic(algosdk.generateAccount().sk)
  assert.equal(cardMintServiceFor(live, null, { COZMC_CARD_NETWORK: 'mainnet' }).network, 'testnet', 'both MainNet settings are needed')
  assert.throws(() => cardMintServiceFor(live, null, { COZMC_CARD_NETWORK: 'mainnet', COZMC_CARD_MAINNET: '1' }), /needs its issuer key/)
  const on = { COZMC_CARD_NETWORK: 'mainnet', COZMC_CARD_MAINNET: '1', COZMC_STARPRINT_ISSUER_MNEMONIC: key(), COZMC_STARPRINT_MANAGER: addr() }
  assert.equal(cardMintServiceFor(live, null, on).network, 'mainnet', 'the Starprints\' issuer and manager')
  assert.throws(() => cardMintServiceFor(live, null, { ...on, COZMC_CARD_ISSUER_MNEMONIC: key() }), /needs its manager address/, 'its own issuer needs its own manager')
  assert.equal(cardMintServiceFor(live, null, { ...on, COZMC_CARD_ISSUER_MNEMONIC: key(), COZMC_CARD_MANAGER: addr() }).network, 'mainnet')
})

test('MainNet player cards point at the live site, like Starprints', () => {
  const issuer = algosdk.generateAccount(), mnemonic = algosdk.secretKeyToMnemonic(issuer.sk)
  assert.throws(() => createMintService({ db: null, origin, algod: {}, indexer: {}, mainnet: true, issuerMnemonic: mnemonic, managerAddress: addr(), kind: CARD_KIND }),
    /MainNet Player Cards can only be minted from https:\/\/cozmc\.live/)
  assert.equal(createMintService({ db: null, origin: 'https://cozmc.live', algod: {}, indexer: {}, mainnet: true, issuerMnemonic: mnemonic, managerAddress: addr(), kind: CARD_KIND }).network, 'mainnet')
})

test('MainNet setup: the key as a wallet app pastes it, and a named reason for each problem', async () => {
  const issuer = algosdk.generateAccount(), mnemonic = algosdk.secretKeyToMnemonic(issuer.sk), words = mnemonic.split(' ')
  const make = (issuerMnemonic, managerAddress = addr()) => createMintService({ db: null, origin: 'https://cozmc.live', algod: {}, indexer: {}, mainnet: true, issuerMnemonic, managerAddress, kind: CARD_KIND })
  const pasted = [
    words.map((w, i) => `${i + 1}. ${w}`).join('\n'),        // numbered, one per line
    `  ${words.join('  ')}\n`,                                 // extra spaces and a newline
    words.join(', ').toUpperCase(),                            // commas, capitals
    words.join('\r\n'),
  ]
  for (const text of pasted) assert.equal(make(text).network, 'mainnet', JSON.stringify(text.slice(0, 20)))
  const code = fn => { try { fn(); return null } catch (e) { return e.code } }
  assert.equal(code(() => make('')), 'mint_setup_no_issuer_key')
  assert.equal(code(() => make(mnemonic, 'cozmc.algo')), 'mint_setup_bad_manager', 'a name is not an address')
  assert.equal(code(() => make(words.slice(0, 23).join(' '))), 'mint_setup_issuer_key_not_25_words')
  assert.equal(code(() => make(words.slice(0, 24).join(' '))), 'mint_setup_24_words_need_issuer_address')
  assert.equal(code(() => make([...words.slice(0, 24), words[24] === 'abandon' ? 'ability' : 'abandon'].join(' '))), 'mint_setup_issuer_key_unreadable', 'a wrong checksum word')
  assert.equal(code(() => make(mnemonic, issuer.addr.toString())), 'mint_setup_manager_is_issuer')
  assert.equal(make(mnemonic, ` ${addr()} `).network, 'mainnet', 'spaces around the manager address')
  // the 503 names the setup code, and nothing else of the error
  const { requestError } = await import('../netlify/cozmling/http.mjs')
  const err = (() => { try { make(mnemonic, 'cozmc.algo') } catch (e) { return e } })()
  const quiet = console.error; console.error = () => {}
  try {
    assert.deepEqual(await requestError(err).json(), { error: 'temporarily_unavailable', reason: 'mint_setup_bad_manager' })
    const short = (() => { try { make('****************ruck') } catch (e) { return e } })()
    assert.deepEqual(await requestError(short).json(), { error: 'temporarily_unavailable', reason: 'mint_setup_issuer_key_not_25_words', words: 1 }, 'a saved placeholder reads as one word')
    assert.deepEqual(await requestError(Object.assign(new Error(mnemonic), { code: 'ECONNREFUSED' })).json(), { error: 'temporarily_unavailable' })
  } finally { console.error = quiet }
})

test('MainNet setup: a newer wallet\'s 24-word key, read only for the issuer address it names', async () => {
  // the Algorand Foundation's public ARC-52 test phrase and its first account (tests/phrase.test.ts); never a real wallet
  const OFFICIAL = 'salon zoo engage submit smile frost later decide wing sight chaos renew lizard rely canal coral scene hobby scare step bus leaf tobacco slice'
  const OFFICIAL_ADDR = 'ML7IGK322ECUJPUDG6THAQ26KBSK4STG4555PCIJOZNUNNLWU3Z3ZFXITA'
  const offline = { accountInformation: () => ({ do: async () => { throw new Error('offline') } }) }
  const make = (issuerMnemonic, issuerAddress, managerAddress = addr()) => createMintService({ db: null, origin: 'https://cozmc.live', algod: offline, indexer: {},
    mainnet: true, issuerMnemonic, issuerAddress, managerAddress, kind: CARD_KIND })
  const code = async fn => { try { await fn(); return null } catch (e) { return e.code } }
  const numbered = OFFICIAL.split(' ').map((w, i) => `${i + 1}. ${w}`).join('\n')
  assert.equal((await make(numbered, OFFICIAL_ADDR).info()).issuer, OFFICIAL_ADDR, 'the 24 words give the named wallet')
  assert.equal(await code(() => make(OFFICIAL, null)), 'mint_setup_24_words_need_issuer_address', 'never a guess at which account')
  assert.equal(await code(() => make(OFFICIAL, addr()).info()), 'mint_setup_issuer_key_not_this_address', 'a phrase for another wallet is refused')
  const w = OFFICIAL.split(' ')
  assert.equal(await code(() => make([...w.slice(0, 23), 'notaword'].join(' '), OFFICIAL_ADDR).info()), 'mint_setup_issuer_key_unknown_word', 'a typo')
  assert.equal(await code(() => make([w[1], w[0], ...w.slice(2)].join(' '), OFFICIAL_ADDR).info()), 'mint_setup_issuer_key_checksum', 'two words swapped')
  assert.equal(await code(() => make(OFFICIAL, 'cozmc.algo')), 'mint_setup_bad_issuer_address')
  assert.equal(await code(() => make(OFFICIAL, OFFICIAL_ADDR, OFFICIAL_ADDR)), 'mint_setup_manager_is_issuer')
  // a 25-word key with an issuer address: the address is checked
  const other = algosdk.generateAccount(), mn = algosdk.secretKeyToMnemonic(other.sk)
  assert.equal((await make(mn, other.addr.toString()).info()).issuer, other.addr.toString())
  assert.equal(await code(() => make(mn, addr())), 'mint_setup_issuer_key_not_this_address')
  assert.equal(await code(() => make(OFFICIAL.split(' ').slice(0, 23).join(' '), OFFICIAL_ADDR)), 'mint_setup_issuer_key_not_25_words')
  // pasted into a one-line box, line breaks dropped: words that ran together are split back, and only the named wallet is taken
  const joined = [w.slice(0, 2).join(''), ...w.slice(2, 10), w.slice(10, 12).join(''), ...w.slice(12)].join(' ')
  assert.equal(joined.split(' ').length, 22)
  assert.equal((await make(joined, OFFICIAL_ADDR).info()).issuer, OFFICIAL_ADDR, 'runs-together 24 words')
  assert.equal(await code(() => make(joined, addr()).info()), 'mint_setup_issuer_key_not_25_words', 'never another wallet')
  assert.equal(await code(() => make(joined, null)), 'mint_setup_issuer_key_not_25_words', 'not without the issuer address')
  const m25 = mn.split(' '), joined25 = [m25.slice(0, 3).join(''), ...m25.slice(3)].join(' ')
  assert.equal((await make(joined25, other.addr.toString()).info()).issuer, other.addr.toString(), 'runs-together 25 words')
  assert.equal(await code(() => make(joined25, null)), 'mint_setup_issuer_key_not_25_words')
  assert.equal(await code(() => make('abandon'.repeat(5000), OFFICIAL_ADDR)), 'mint_setup_issuer_key_not_25_words', 'a huge token is refused, not a crash')
})

test('one card a week: the next may be minted 7 days after the last paid one', () => {
  const now = new Date('2026-12-24T12:00:00Z'), day = 24 * 3600 * 1000
  const at = (daysAgo: number, status = 'confirmed') => ({ status, created_at: new Date(now.getTime() - daysAgo * day) })
  assert.equal(CARD_MINT_INTERVAL_DAYS, 7)
  assert.equal(nextCardMintAt([], now), null, 'never minted: now')
  assert.equal(nextCardMintAt([at(2)], now), '2026-12-29T12:00:00.000Z')
  assert.equal(nextCardMintAt([at(9), at(3, 'submitted'), at(8)], now), '2026-12-28T12:00:00.000Z', 'from the latest one, whatever its state')
  assert.equal(nextCardMintAt([at(7)], now), null, 'a week to the minute')
  assert.equal(nextCardMintAt([at(0, 'awaiting_fee')], now), null, 'a card not yet paid for doesn’t count')
})

test('the Minted cards gallery shows what each NFT shows, and never the wallet', () => {
  const owner = addr()
  const row = { serial: '7', network: 'mainnet', public_name: 'cozmc.algo', wallet_address: owner, asset_id: '3800000001', status: 'confirmed',
    traits: { name: 'cozmc.algo', tier: 'comet', tierName: 'Comet', takenAt: '2026-12-24T10:00:00.000Z' }, fee_txid: 'X'.repeat(52) }
  const shown = publicCard(row)
  assert.deepEqual(shown, { serial: 7, name: 'cozmc.algo', tier: 'comet', tierName: 'Comet', takenAt: '2026-12-24T10:00:00.000Z',
    assetId: 3800000001, explorer: 'https://lora.algokit.io/mainnet/asset/3800000001', image: '/api/card-image/7.png' })
  assert.ok(!JSON.stringify(shown).includes(owner), 'no wallet address')
  assert.equal(publicCard({ ...row, network: 'testnet', asset_id: null, status: 'submitted' }).explorer, null, 'still minting: no asset yet')
  assert.equal(cardNetwork({ COZMC_CARD_NETWORK: 'mainnet', COZMC_CARD_MAINNET: '1' }), 'mainnet')
  assert.equal(cardNetwork({ COZMC_CARD_NETWORK: 'mainnet' }), 'testnet', 'both switches, or TestNet')
  assert.equal(cardNetwork({}), 'testnet')
})

const testDb = process.env.COZMLING_TEST_DATABASE_URL
test('real PostgreSQL: a new edition each time, one waiting card per wallet, its own serials, fee and delivery', { skip: !testDb }, async () => {
  const { default: pg } = await import('pg')
  const { SCHEMA } = await import('../netlify/cozmling/schema.mjs')
  const namespace = `card_${randomUUID().replaceAll('-', '')}`
  const admin = new pg.Pool({ connectionString: testDb })
  await admin.query(`CREATE SCHEMA ${namespace}`)
  const url = new URL(testDb!); url.searchParams.set('options', `-c search_path=${namespace}`)
  const db = new pg.Pool({ connectionString: url.toString() })
  // a mint's time moved back, as if it had been paid for that many days ago
  const ago = (companionId: string, days: number) => db.query(`UPDATE playercard_mints SET created_at = now() - make_interval(days => $2) WHERE companion_id = $1`, [companionId, days])
  try {
    await db.query(SCHEMA)
    // 1. free mints (fee 0): each mint is a new edition with its own serial, starting at 1
    const node = fakeNode()
    const free = createMintService({ db, origin, algod: node, indexer: noIndexer, dailyCap: 10, feeMicro: 0, kind: CARD_KIND })
    const owner = addr()
    const a = await free.mint(owner, randomUUID(), { card: card() })
    assert.equal(a.status, 'confirmed'); assert.equal(a.serial, 1); assert.equal(a.publicName, 'cozmc.algo')
    // one a week: the next edition is refused until 7 days after the last, and says when
    const early = await free.mint(owner, randomUUID(), { card: card() }).catch(e => e)
    assert.equal(early.message, 'card_weekly'); assert.equal(early.status, 429)
    assert.ok(Math.abs(Date.parse(early.fields.nextMintAt) - (Date.now() + 7 * 864e5)) < 60_000, 'a week from now')
    assert.equal((await free.list(owner)).nextMintAt, early.fields.nextMintAt, 'the list says when, too')
    await ago(a.companionId, 6)
    await assert.rejects(free.mint(owner, randomUUID(), { card: card() }), /card_weekly/, 'six days on: still not')
    await ago(a.companionId, 7)
    assert.equal((await free.list(owner)).nextMintAt, null)
    const b = await free.mint(owner, randomUUID(), { card: card({ holding: 12_000, tier: 'comet' }) })
    assert.equal(b.serial, 2); assert.notEqual(b.assetId, a.assetId)
    assert.equal(node.created.length, 2, 'two editions, two assets')
    assert.deepEqual(await free.mint(owner, a.companionId), a, 'asking again for the same card changes nothing')
    assert.equal((await findPublicRecord(db, 2, CARD_KIND)).traits.tier, 'comet', 'the snapshot is kept as it was taken')
    assert.equal(await findPublicRecord(db, 1, STARPRINT_KIND), null, 'card serials are not Starprint serials')
    await assert.rejects(free.mint(addr(), a.companionId, { card: card() }), /companion_missing/, 'someone else’s card')
    await assert.rejects(free.mint(owner, 'not-a-uuid', { card: card() }), /invalid_companion/)
    await assert.rejects(free.mint(owner, randomUUID(), { card: card({ tier: 'stardust' }) }), /card_invalid/)
    assert.deepEqual((await free.list(owner)).mints.map((m: any) => m.serial), [1, 2])
    // the public gallery: newest first, a page at a time, only this network, never the wallet
    const page = await listPublicRecords(db, 'testnet', CARD_KIND, { limit: 1 })
    assert.deepEqual(page.rows.map((r: any) => Number(r.serial)), [2]); assert.equal(page.more, true)
    const older = await listPublicRecords(db, 'testnet', CARD_KIND, { before: 2, limit: 1 })
    assert.deepEqual(older.rows.map((r: any) => Number(r.serial)), [1]); assert.equal(older.more, false)
    assert.ok(page.rows.every((r: any) => !('wallet_address' in r)), 'the wallet is not even read')
    assert.deepEqual((await listPublicRecords(db, 'mainnet', CARD_KIND)).rows, [], 'TestNet cards are not MainNet cards')

    // 2. with the 0.01 ALGO fee: one card waits per wallet, re-taken with the latest stats until it's paid
    const n2 = fakeNode()
    const paid = createMintService({ db, origin, algod: n2, indexer: noIndexer, dailyCap: 10, kind: CARD_KIND })
    const payer = algosdk.generateAccount(), payerAddr = payer.addr.toString()
    const id = randomUUID()
    const ask = await paid.mint(payerAddr, id, { card: card({ streak: 1 }) })
    await ago(id, 10)   // taken ten days ago, paid for today: the week runs from today
    assert.equal(ask.status, 'awaiting_fee'); assert.match(ask.fee.note, /^cozmc:card:v1:fee:[a-f0-9]{24}$/)
    await assert.rejects(paid.mint(payerAddr, randomUUID(), { card: card() }), /card_pending/, 'not a second waiting card')
    const again = await paid.mint(payerAddr, id, { card: card({ streak: 4 }) })
    assert.equal(again.serial, ask.serial)
    const waiting = (await db.query('SELECT traits FROM playercard_mints WHERE companion_id = $1', [id])).rows[0].traits
    assert.equal(waiting.streak, 4, 're-taken with the latest stats')
    assert.ok(!(await listPublicRecords(db, 'testnet', CARD_KIND)).rows.some((r: any) => Number(r.serial) === Number(ask.serial)), 'a card waiting for its fee is not in the gallery')
    const sp = await n2.getTransactionParams().do()
    const pay = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: payerAddr, receiver: ask.fee.receiver, amount: 10_000, note: new TextEncoder().encode(ask.fee.note), suggestedParams: sp })
    await n2.sendRawTransaction(pay.signTxn(payer.sk)).do(); n2.advance(3)
    const minted = await paid.mint(payerAddr, id, { feeTxid: pay.txID(), card: card({ streak: 99 }) })
    assert.equal(minted.status, 'confirmed'); assert.equal(n2.created.length, 1)
    assert.equal((await db.query('SELECT traits FROM playercard_mints WHERE companion_id = $1', [id])).rows[0].traits.streak, 4, 'once paid for, the snapshot is fixed')
    assert.ok(Date.parse((await paid.list(payerAddr)).nextMintAt) > Date.now() + 6.9 * 864e5, 'the week runs from the payment, not from when the card was taken')
    // one waiting card per wallet holds even when two first presses arrive at once (two tabs)
    const racer = addr()
    const raced = await Promise.allSettled([paid.mint(racer, randomUUID(), { card: card() }), paid.mint(racer, randomUUID(), { card: card() })])
    assert.equal(raced.filter(r => r.status === 'fulfilled').length, 1)
    assert.match(String((raced.find(r => r.status === 'rejected') as PromiseRejectedResult).reason), /card_pending/)
    // a card left waiting on TestNet doesn't block the same wallet on MainNet (each network's list shows only its own)
    const issuerM = algosdk.generateAccount()
    const mainSvc = createMintService({ db, origin: 'https://cozmc.live', algod: fakeNode(), indexer: noIndexer, dailyCap: 10, kind: CARD_KIND,
      mainnet: true, issuerMnemonic: algosdk.secretKeyToMnemonic(issuerM.sk), managerAddress: addr() })
    assert.equal((await mainSvc.mint(racer, randomUUID(), { card: card() })).status, 'awaiting_fee')

    // a Starprint fee note never pays for a card
    await assert.rejects(paid.mint(payerAddr, randomUUID(), { card: card() }), /card_weekly/, 'not a second card the same week')
    await ago(id, 7)
    const next = await paid.mint(payerAddr, randomUUID(), { card: card() })
    assert.equal(next.status, 'awaiting_fee', 'the next edition can start a week after the last one was paid for')
    await assert.rejects(paid.mint(payerAddr, next.companionId, { feeTxid: pay.txID() }), /fee_invalid/, 'one payment, one card')

    // 3. delivery, once the player has opted in
    await assert.rejects(paid.deliver(payerAddr, id), /not_opted_in/)
    const optIn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: payerAddr, receiver: payerAddr, assetIndex: minted.assetId, amount: 0, suggestedParams: await n2.getTransactionParams().do() })
    await n2.sendRawTransaction(optIn.signTxn(payer.sk)).do(); n2.advance(3)
    assert.equal((await paid.deliver(payerAddr, id)).delivery.status, 'delivered')
    assert.equal(Number((await n2.accountAssetInformation(payerAddr, minted.assetId).do()).assetHolding.amount), 1)

    // a card left unpaid from before the weekly limit, while the wallet has minted another this week: refused before
    // the player is asked to pay, but a fee already paid for it is honoured
    const n3 = fakeNode()
    const legacy = createMintService({ db, origin, algod: n3, indexer: noIndexer, dailyCap: 10, kind: CARD_KIND })
    const old = algosdk.generateAccount(), oldAddr = old.addr.toString()
    const done = await free.mint(oldAddr, randomUUID(), { card: card() })
    const stale = randomUUID()
    await db.query(`INSERT INTO playercard_mints (network, companion_id, wallet_address, mint_ref, status, traits) VALUES ('testnet', $1, $2, $3, 'awaiting_fee', $4)`,
      [stale, oldAddr, 'b'.repeat(24), cardSnapshot(card())])
    await assert.rejects(legacy.mint(oldAddr, stale, { card: card() }), /card_weekly/, 'not offered for payment this week')
    const staleFee = (await legacy.list(oldAddr)).mints.find((m: any) => m.companionId === stale).fee
    const pay3 = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: oldAddr, receiver: staleFee.receiver, amount: 10_000, note: new TextEncoder().encode(staleFee.note), suggestedParams: await n3.getTransactionParams().do() })
    await n3.sendRawTransaction(pay3.signTxn(old.sk)).do(); n3.advance(3)
    assert.equal((await legacy.mint(oldAddr, stale, { feeTxid: pay3.txID() })).status, 'confirmed', 'already paid for: minted')
    assert.equal(done.status, 'confirmed')

    // 4. the daily cap counts cards, not Starprints
    const { rows: [{ today }] } = await db.query(`SELECT count(*)::int AS today FROM playercard_mints WHERE network = 'testnet' AND status <> 'awaiting_fee'
      AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`)
    assert.ok(today >= 1)
    const capped = createMintService({ db, origin, algod: fakeNode(), indexer: noIndexer, dailyCap: today, feeMicro: 0, kind: CARD_KIND })
    await assert.rejects(capped.mint(addr(), randomUUID(), { card: card() }), /daily_cap_reached/)
    assert.equal((await createMintService({ db, origin, algod: fakeNode(), indexer: noIndexer, kind: CARD_KIND }).info()).issuer,
      (await createMintService({ db, origin, algod: fakeNode(), indexer: noIndexer }).info()).issuer, 'the same issuer as Starprints')
  } finally {
    await db.end()
    await admin.query(`DROP SCHEMA ${namespace} CASCADE`)
    await admin.end()
  }
})
