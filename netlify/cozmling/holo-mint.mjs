/* The Holo cards from the Studio (docs/holo-mint.md): whoever holds a copy of the Zodiac editions can have it as a Holo card in the look they made in the
   Holo Studio, as an NFT of its own, "Framed Aries #7". It works as the Zodiac sale does (zodiac-sale.mjs), with these differences:

   - Each copy has one card, ever. The card's asset is made the first time its picture and video are ready, and waits with the minting wallet. It is the same asset
     whatever look is asked for afterwards: the offer that is paid says in which look it is sold, and that one it keeps. So asking again and again costs the minting wallet nothing more.
   - The buyer must hold the copy. The network itself checks that, in the purchase's own group (src/holo/purchase.mjs); here it is asked before, only to say so kindly.
   - A look's picture and video are drawn before anything is offered (holo-media.mjs), and never change.
   - What a card says of itself (cardOf) is there from the moment it is made, in the look it is made for: wallets ask within seconds, and remember for long that they found nothing (Pera,
     with the first card, 31 Dec 2026). So it is made only once the buyer has seen the finished pictures and wants them (final). If they change their mind afterwards it says the newest look
     that is offered; and once it is paid, by the chain's word, the look that was paid for, for good.
   The same minting wallet makes the copies and the cards. Copies go first: it always keeps KEPT_FOR_COPIES for them. */
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import algosdk from 'algosdk'
import { designText, readDesign } from '../../src/holo/design.mjs'
import { ASSET_DEPOSIT, AT, BUYERS, cardName, NOTE, priceMicro, purchaseGroup, termsFault, UNIT } from '../../src/holo/purchase.mjs'
import { copyName, signName } from '../../src/zodiac/purchase.mjs'
import artworks from './holo-artworks.json' with { type: 'json' }
import { mediaHashes, mediaPath } from './holo-media.mjs'
import { CozmlingRequestError, lockFor, transaction } from './http.mjs'
import { ISSUER_COST_MICRO, MAINNET, TESTNET } from './mint.mjs'

/** How long an offer can go through, in rounds (about 9 minutes), and how many must be left for the same one to be given again. */
export const VALID_ROUNDS = 200
export const SAME_OFFER_ROUNDS = 100
/** So many new looks a wallet may have drawn in a day: each takes the server some 20 seconds. */
export const LOOKS_A_DAY = 30
/** What the minting wallet keeps for the copies of the sale, in microALGO: no new card is made with it. */
export const KEPT_FOR_COPIES = 2_000_000
const MIN_FEE_MICRO = 1000, QUANTUM_FEES = 3
const minFeeOf = params => Math.max(MIN_FEE_MICRO, Number(params.minFee ?? 0))
/** As in the sale: from when on, and until when, the node is believed that it has none of an offer's transactions. */
const NODE_LAGS = 10, NODE_REMEMBERS = 700
const ANSWER_MS = 5_000, MAKING_MS = 20_000
const WATCH_MOST = 100, WATCH_AT_ONCE = 6, WATCH_MS = 8_000
/** How many pages of a thousand assets of a wallet are looked through for its copies. */
const ASSET_PAGES = 5

const LATE = 'no answer in time'
const refuse = (code, status = 409, fields = {}) => { throw new CozmlingRequestError(code, status, fields) }
const notKnown = () => new CozmlingRequestError('temporarily_unavailable', 503)
const setupError = (message, code) => Object.assign(new Error(message), { code })
const isMissing = error => (error?.status ?? error?.response?.status) === 404
const isAddress = text => algosdk.isValidAddress(text ?? '') && algosdk.Address.fromString(text).toString() === text
const sha256 = text => createHash('sha256').update(text).digest('hex')

const BY_SIGN = new Map(artworks.filter(a => a.sign).map(a => [a.sign, a])), BY_ID = new Map(artworks.map(a => [a.id, a]))
/** The fingerprint of an artwork in a look: the same artwork file with the same design always gives the same one. */
export const lookOf = (artwork, design) => sha256(`${artwork.id} ${artwork.art.sha256} ${designText(design)}`).slice(0, 32)
/** A look with its artwork, for the drawing (holo-image.mts, holo-video.mts), or null. */
export async function findLook(db, look) {
  const { rows: [row] } = await db.query('SELECT artwork_id, design FROM holo_looks WHERE look = $1', [look]), artwork = row && BY_ID.get(row.artwork_id)
  return artwork && lookOf(artwork, row.design) === look ? { look, artwork, design: row.design } : null
}

/** The cards as the engine makes them (mint.mjs). None is started from outside: createHoloMint writes them down. */
export const HOLO_KIND = {
  id: 'holo', table: 'holo_mints', unit: UNIT, label: 'Holo card', note: NOTE, metaPath: 'holo-meta', weekly: false,
  prepare() { throw new CozmlingRequestError('companion_missing', 404) },
  nameOf: row => cardName(row.traits.sign, row.traits.copy),
  markOf: row => `:${row.copy_asset_id}`,
}

/** The public description of a sold card (ARC-3). hashes: of its picture and its video. */
export function cardMetadata({ network, look, copy_asset_id: copyId, traits: { sign, title, copy, supply, artist } }, hashes, origin) {
  const main = network === 'mainnet', integrity = hash => `sha256-${Buffer.from(hash, 'hex').toString('base64')}`
  return {
    name: cardName(sign, copy),
    description: `${main ? '' : 'Minted on Algorand TestNet as a rehearsal; it has no value. '}The Holo card of ${copyName(sign, copy)}, ${title}, in the look its holder made in the COZMC Holo Studio. `
      + `Art by ${artist}. This NFT is a collectible; the copyright in the artwork stays with the artist.`,
    image: `${origin}${mediaPath(look, 'image')}`, image_integrity: integrity(hashes.image), image_mimetype: 'image/png',
    animation_url: `${origin}${mediaPath(look, 'video')}`, animation_url_integrity: integrity(hashes.video), animation_url_mimetype: 'video/mp4',
    external_url: `${origin}/#/holo-studio`,
    properties: {
      traits: { Sign: signName(sign), Copy: `${copy} of ${supply}`, Frame: 'COZMC Holo Frame', Artist: artist },
      collection: 'Zodiac - Starprints', title, sign: signName(sign), copy, copy_asset_id: Number(copyId), frame: 'COZMC Holo Frame', look, artist, network,
    },
  }
}

/* cards: the engine's service that makes them (HOLO_KIND), with the Zodiac sale's minting wallet. terms: Mark's file, holo-mint.json. */
export function createHoloMint({ db, cards, algod, indexer, terms, origin, mainnet = false, dailyCap = 100, answerMs = ANSWER_MS, makingMs = MAKING_MS }) {
  const { network } = mainnet ? MAINNET : TESTNET, lock = client => lockFor(client, `holo-mint:${network}`)

  /** Throws unless a card can be sold at all. */
  function mustSell({ address: issuer, manager }) {
    const fault = termsFault(terms)
    if (fault) throw setupError(`holo-mint.json can't be right: ${fault}.`, 'mint_setup_bad_terms')
    if (!isAddress(terms.payTo) || terms.payTo === issuer) throw setupError('The Holo cards need the wallet that is paid: a full address, and not the minting wallet\'s.', 'mint_setup_bad_pay_to')
    if (!mainnet) return
    if (!terms.approved) refuse('not_open')
    if (terms.issuer !== issuer) throw setupError('On MainNet the minting wallet must be the one that holo-mint.json names (issuer).', 'mint_setup_other_issuer')
    if (terms.manager !== String(manager)) throw setupError('On MainNet the manager of the NFTs must be the one that holo-mint.json names (manager).', 'mint_setup_other_manager')
  }

  /* ---------- what the chain says (as in zodiac-sale.mjs) ---------- */

  async function within(ms, work) {
    let timer
    try { return await Promise.race([work, new Promise((_, no) => { timer = setTimeout(no, ms, new Error(LATE)) })]) } finally { clearTimeout(timer) }
  }
  const answer = question => within(answerMs, question.do())
  /** How many of an asset a wallet holds, and as of which round; null if the node knows of no such holding. Throws without an answer. */
  async function holding(who, assetId) {
    try {
      const { round, assetHolding } = await answer(algod.accountAssetInformation(who, Number(assetId)))
      return { amount: BigInt(assetHolding?.amount ?? 0), round: Number(round ?? 0) }
    } catch (error) { if (isMissing(error)) return null; throw notKnown() }
  }
  /** The ALGO of a wallet above what it must keep. */
  async function free(wallet) {
    try { const a = await answer(algod.accountInformation(wallet).exclude('all')); return BigInt(a.amount) - BigInt(a.minBalance ?? 0) } catch { throw notKnown() }
  }
  const paramsNow = async () => { try { return await answer(algod.getTransactionParams()) } catch { throw notKnown() } }
  async function onNode(txid) {
    try { return Number((await answer(algod.pendingTransactionInformation(txid))).confirmedRound ?? 0) } catch (error) { return isMissing(error) ? 0 : null }
  }
  async function onIndexer(txid, last) {
    try {
      const { transactions = [], currentRound, nextToken } = await answer(indexer.searchForTransactions().txid(txid)), t = transactions.find(x => x.id === txid && x.confirmedRound)
      return t ? { round: Number(t.confirmedRound), at: t.roundTime } : !transactions.length && !nextToken && Number(currentRound ?? 0) > last ? 0 : null
    } catch { return null }
  }
  async function timeOf(round) {
    try { return Number((await answer(algod.block(round).headerOnly(true))).block.header.timestamp) || null } catch { return null }
  }
  /** What has become of an offer that is out, as its state: sold, over, or open (not known, or it can still go through). gone: the card has left the minting wallet. left: what the
      minting wallet holds of the card, or null if nobody could say. */
  async function fate(o, left) {
    const last = Number(o.last_valid), there = left != null && left.amount > 0n, after = left != null && left.round > last, ended = after && (there || (o.offer_ref != null && o.offer_ref !== o.ref))
    if (there && !after) return { ...o, state: 'open' }
    const round = await onNode(o.send_txid)
    if (round) return { ...o, state: 'sold', round, at: await timeOf(round) }
    if (round === 0 && ended && left.round > last + NODE_LAGS && left.round <= last + NODE_REMEMBERS) return { ...o, state: 'over' }
    const found = await onIndexer(o.send_txid, last)
    if (found) return { ...o, state: 'sold', ...found }
    return { ...o, state: found === 0 ? 'over' : 'open', gone: left != null && !there }
  }
  /** Writes down what has become of some offers. A sale is written once and never taken back. */
  const record = fates => transaction(db, async client => {
    await lock(client)
    for (const f of fates) {
      const sold = f.state === 'sold'
      const { rowCount } = await client.query(`UPDATE holo_offers SET status = $2, sold_round = $3, sold_at = CASE WHEN $3::bigint IS NOT NULL THEN coalesce(to_timestamp($4), now()) END WHERE ref = $1 AND status = 'open'`,
        [f.ref, f.state, sold ? f.round : null, sold ? f.at ?? null : null])
      if (rowCount && sold) await client.query('UPDATE holo_mints SET offer_ref = $2, wallet_address = $3, updated_at = now() WHERE serial = $1 AND offer_ref IS NULL', [f.serial, f.ref, f.wallet_address])
    }
  })
  async function settle(offers) {
    const at = new Map(), left = o => at.get(o.asset_id) ?? at.set(o.asset_id, holding(o.issuer, o.asset_id).catch(() => null)).get(o.asset_id)
    const fates = await Promise.all(offers.map(async o => fate(o, await left(o)))), known = fates.filter(f => f.state !== 'open')
    if (known.length) await record(known)
    return fates
  }
  /** Offers with their cards. where: SQL about them, its values from $2 on. */
  async function offersWhere(where, values = [], client = db) {
    const { rows } = await client.query(`SELECT o.*, m.asset_id, m.copy_asset_id, m.offer_ref, m.traits FROM holo_offers o JOIN holo_mints m ON m.serial = o.serial WHERE o.network = $1 AND ${where}`, [network, ...values])
    return rows.map(o => { const sent = algosdk.decodeSignedTransaction(new Uint8Array(o.signed)).txn; return { ...o, sent, issuer: sent.sender.toString() } })
  }

  /* ---------- how the page is told ---------- */

  const fateView = o => ({ ref: o.ref, status: o.status, serial: Number(o.serial), name: cardName(o.traits.sign, o.traits.copy), sign: o.traits.sign, copy: o.traits.copy, copyId: Number(o.copy_asset_id), look: o.look,
    assetId: Number(o.asset_id), network, image: mediaPath(o.look, 'image'), video: mediaPath(o.look, 'video'), lastValid: Number(o.last_valid), payTxid: o.pay_txid, sendTxid: o.send_txid })
  const offerView = o => ({ ...fateView(o), issuer: o.issuer, payTo: o.price_receiver, algoMicro: Number(o.price_micro), fee: o.fee_micro, minFee: Number(o.sent.fee), firstValid: Number(o.first_valid),
    genesisId: o.sent.genesisID, genesisHash: Buffer.from(o.sent.genesisHash).toString('base64'), signed: Buffer.from(o.signed).toString('base64') })

  /** The Zodiac copies that a wallet holds now, whoever bought them, each with its card if it has one already. */
  async function copiesOf(wallet) {
    const held = []
    try {
      for (let page = 0, next; page < ASSET_PAGES; page++) {
        let question = indexer.lookupAccountAssets(wallet).limit(1000)
        if (next) question = question.nextToken(next)
        const { assets = [], nextToken } = await answer(question)
        held.push(...assets.filter(a => BigInt(a.amount) > 0n && !a.deleted).map(a => String(a.assetId)))
        if (!(next = nextToken) || !assets.length) break
      }
    } catch (error) { if (!isMissing(error)) throw notKnown() }    // (404: a wallet that has never had anything)
    if (!held.length) return []
    const { rows } = await db.query(`SELECT z.asset_id, z.sign, z.copy_number, z.traits->>'title' AS title, m.asset_id AS card_id, o.look FROM zodiac_mints z
      LEFT JOIN holo_mints m ON m.network = z.network AND m.copy_asset_id = z.asset_id AND m.offer_ref IS NOT NULL LEFT JOIN holo_offers o ON o.ref = m.offer_ref
      WHERE z.network = $1 AND z.offer_ref IS NOT NULL AND z.asset_id = ANY($2::bigint[]) ORDER BY z.serial`, [network, held])
    return rows.map(r => ({ assetId: Number(r.asset_id), name: copyName(r.sign, r.copy_number), sign: r.sign, copy: r.copy_number, title: r.title,
      card: r.card_id == null ? null : { assetId: Number(r.card_id), name: cardName(r.sign, r.copy_number), image: mediaPath(r.look, 'image') } }))
  }

  /** What a card costs and who is paid, for anyone; with a wallet, also the copies it holds. */
  async function overview(wallet = null) {
    const signer = await cards.signer(), right = !termsFault(terms)
    if (wallet) await settle(await offersWhere("o.status = 'open' AND o.wallet_address = $2", [wallet]))
    let closed = null
    try { mustSell(signer) } catch (error) {
      closed = 'not_open'
      if (!(error instanceof CozmlingRequestError)) console.error(`No Holo card can be minted: ${error.message}`)
    }
    return { network, issuer: signer.address, payTo: right ? terms.payTo : null, algoMicro: right ? priceMicro(terms) : null, closed, ...(wallet && { copies: await copiesOf(wallet) }) }
  }

  /* ---------- buying ---------- */

  /** The copy's record, if it is one of the sale's that has been sold, or it is refused. */
  async function soldCopy(assetId) {
    const { rows: [copy] } = Number.isSafeInteger(assetId) && assetId > 0 ? await db.query('SELECT asset_id, sign, copy_number, traits FROM zodiac_mints WHERE network = $1 AND asset_id = $2 AND offer_ref IS NOT NULL', [network, assetId]) : { rows: [] }
    return copy ?? refuse('copy_unknown', 404)
  }
  /** The card of a copy, or undefined. */
  const cardOfCopy = async (copyId, client = db) => (await client.query('SELECT * FROM holo_mints WHERE network = $1 AND copy_asset_id = $2', [network, copyId])).rows[0]
  /** Throws if a copy's card is sold. */
  const mustBeFree = card => { if (card?.offer_ref) refuse('already_framed', 409, { assetId: Number(card.asset_id) }) }

  /** Writes a look down, so that its picture and its video can be drawn. */
  const keepLook = (wallet, artwork, look, design) => transaction(db, async client => {
    if ((await client.query('SELECT 1 FROM holo_looks WHERE look = $1', [look])).rowCount) return
    await lockFor(client, `holo-looks:${wallet}`)
    const { rows: [{ today }] } = await client.query("SELECT count(*)::int AS today FROM holo_looks WHERE wallet_address = $1 AND created_at > now() - interval '1 day'", [wallet])
    if (today >= LOOKS_A_DAY) refuse('too_many_looks', 429)
    await client.query('INSERT INTO holo_looks (look, artwork_id, design, wallet_address) VALUES ($1, $2, $3, $4) ON CONFLICT (look) DO NOTHING', [look, artwork.id, JSON.stringify(design), wallet])
  })
  /** Writes a copy's card down, made for a look, unless it is there. */
  const keepCard = (copy, look, issuer) => transaction(db, async client => {
    await lock(client)
    const there = await cardOfCopy(copy.asset_id, client)
    if (there) return there
    const { rows: [{ today, unpaid }] } = await client.query(`SELECT count(*) FILTER (WHERE created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')::int AS today, count(*) FILTER (WHERE status <> 'confirmed')::int AS unpaid
      FROM holo_mints WHERE network = $1`, [network])
    if (today >= dailyCap) refuse('daily_cap_reached', 429)
    // (the minting wallet's ALGO is asked before the lock is taken: see buy)
    if (issuer.free < BigInt(ISSUER_COST_MICRO * (unpaid + 1) + KEPT_FOR_COPIES)) refuse('issuer_low', 503)
    const { sign, copy_number: number, traits: { title, supply } } = copy
    return (await client.query(`INSERT INTO holo_mints (network, companion_id, wallet_address, mint_ref, status, traits, copy_asset_id) VALUES ($1, $2, $3, $4, 'queued', $5, $6) RETURNING *`,
      [network, randomUUID(), issuer.address, randomBytes(12).toString('hex'), { sign, title, copy: number, supply, artist: terms.credit, look }, copy.asset_id])).rows[0]
  })

  /** Makes this wallet's offer of a card in a look: the minting wallet's transaction is signed, and written down with the rest. */
  const offer = (wallet, { serial, copyId, look }, { issuer, sign, fee, params }) => transaction(db, async client => {
    await lock(client)
    const firstValid = Number(params.firstValid), card = await cardOfCopy(copyId, client)
    mustBeFree(card)
    const [same] = await offersWhere("o.status = 'open' AND o.wallet_address = $2 AND o.serial = $3 AND o.look = $4 AND o.fee_micro = $5 AND o.last_valid >= $6 ORDER BY o.last_valid DESC LIMIT 1", [wallet, serial, look, fee, firstValid + SAME_OFFER_ROUNDS], client)
    if (same) return same
    const ref = randomBytes(12).toString('hex'), lastValid = firstValid + VALID_ROUNDS, algoMicro = priceMicro(terms), { payTo } = terms
    const txns = purchaseGroup(algosdk, { ref, buyer: wallet, issuer, payTo, assetId: Number(card.asset_id), copyId: Number(copyId), algoMicro, fee, minFee: minFeeOf(params), firstValid, lastValid, genesisID: params.genesisID, genesisHash: params.genesisHash })
    await client.query(`INSERT INTO holo_offers (ref, network, serial, look, wallet_address, price_micro, price_receiver, fee_micro, first_valid, last_valid, pay_txid, send_txid, signed)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`, [ref, network, serial, look, wallet, algoMicro, payTo, fee, firstValid, lastValid, txns[AT.pay].txID(), txns[AT.send].txID(), Buffer.from(await sign(txns[AT.send]))])
    await client.query("UPDATE holo_mints SET traits = traits || jsonb_build_object('look', $2::text) WHERE serial = $1", [serial, look])   // (what it says of itself until it is sold)
    return (await offersWhere('o.ref = $2', [ref], client))[0]
  })

  /** A wallet asks for the card of a copy it holds, in a look: { offer }, or { making } while its picture and video ('pictures': the page asks for both, which draws them) or the
      asset ('card') are still being made: the page then asks again. final: the buyer has seen both and wants this card. Before that it isn't made ('pictures', both ready). */
  async function buy(wallet, { copy: copyId, design: given, final = false }, { quantum = false } = {}) {
    const design = readDesign(given)
    if (!design) refuse('design_invalid', 400)
    const signer = await cards.signer(), { address: issuer, sign } = signer
    mustSell(signer)
    if (wallet === issuer || wallet === terms.payTo) refuse('own_wallet', 403)
    const copy = await soldCopy(copyId), artwork = BY_SIGN.get(copy.sign), look = lookOf(artwork, design)

    // what the chain says of everything that is out for this copy, whoever it was offered to
    const out = await settle(await offersWhere("o.status = 'open' AND m.copy_asset_id = $2 ORDER BY o.last_valid DESC LIMIT 20", [copy.asset_id]))
    mustBeFree(await cardOfCopy(copy.asset_id))
    if (out.some(f => f.gone)) throw notKnown()            // somebody has it, and it isn't known yet by which offer
    let [params, held, purse, till] = await Promise.all([paramsNow(), holding(wallet, copy.asset_id), free(wallet), free(issuer)])
    if (!held?.amount) refuse('copy_not_held', 403)
    const fee = minFeeOf(params) * (quantum ? QUANTUM_FEES : 1)
    if (purse < BigInt(priceMicro(terms) + BUYERS * fee + ASSET_DEPOSIT)) refuse('not_enough_funds', 402)

    await keepLook(wallet, artwork, look, design)
    const drawn = await mediaHashes(db, look), pictures = { look, image: mediaPath(look, 'image'), video: mediaPath(look, 'video') }
    if (!drawn.image || !drawn.video || !final) return { making: { what: 'pictures', ...pictures, ready: { image: !!drawn.image, video: !!drawn.video } } }

    const card = await keepCard(copy, look, { address: issuer, free: till })
    mustBeFree(card)
    if (card.status !== 'confirmed') {
      const made = await within(makingMs, cards.mint(issuer, card.companion_id)).catch(error => {
        if (error?.message === 'issuer_unfunded') refuse('issuer_low', 503)
        if (error?.message === LATE) return { status: card.status }
        throw error
      })
      if (made.status !== 'confirmed') return { making: { what: 'card', ...pictures } }
      card.asset_id = made.assetId
      params = await paramsNow()
    }
    const there = await holding(issuer, card.asset_id)
    if (!there) return { making: { what: 'card', ...pictures } }          // the node that answered hasn't heard of it yet
    if (!there.amount) throw notKnown()                                   // sold a moment ago: the next request finds out to whom
    return { offer: offerView(await offer(wallet, { serial: card.serial, copyId: copy.asset_id, look }, { issuer, sign, fee, params })) }
  }

  /** What has become of an offer of this wallet's, by the chain as it is now. taken: another offer of the same card went through. */
  async function ask(wallet, ref) {
    const find = async () => typeof ref === 'string' && /^[a-f0-9]{24}$/.test(ref) ? (await offersWhere('o.ref = $2 AND o.wallet_address = $3', [ref, wallet]))[0] : undefined
    let it = await find()
    if (!it) refuse('offer_missing', 404)
    // (with everything else that is out of the same card: if that is what was paid, this one can't be any more)
    if (it.status === 'open') { await settle(await offersWhere("o.status = 'open' AND o.serial = $2 ORDER BY o.ref <> $3 LIMIT 20", [it.serial, ref])); it = await find() }
    return { ...fateView(it), ...(it.status === 'open' && it.offer_ref && it.offer_ref !== it.ref && { taken: true }) }
  }

  /** What a card says of itself, by its serial, from when it is written down. Wallets ask for it the moment they see it, before anybody has told the server that it is paid: then the
      chain is asked here. Throws if it has left the minting wallet and nobody can say just now by which offer: a sold card never names another look than the one paid for. */
  async function cardOf(serial) {
    const find = async () => (await db.query('SELECT m.*, o.look FROM holo_mints m LEFT JOIN holo_offers o ON o.ref = m.offer_ref WHERE m.network = $1 AND m.serial = $2', [network, serial])).rows[0]
    let card = await find()
    if (!card) return null
    if (!card.offer_ref) {
      const fates = await settle(await offersWhere("o.status = 'open' AND o.serial = $2", [serial]))
      card = await find()
      if (!card.offer_ref && fates.some(f => f.gone)) throw notKnown()
    }
    const look = card.offer_ref ? card.look : card.traits.look
    return look ? cardMetadata({ ...card, look }, await mediaHashes(db, look), origin) : null
  }

  /** For the watch: looks up the offers that are out, as the sale's does. */
  async function review({ ms = WATCH_MS } = {}) {
    const until = Date.now() + ms, offers = await offersWhere(`o.status = 'open' ORDER BY random() LIMIT ${WATCH_MOST}`)
    while (offers.length && Date.now() < until) await settle(offers.splice(0, WATCH_AT_ONCE))
  }

  return { network, info: cards.info, overview, buy, ask, cardOf, review }
}
