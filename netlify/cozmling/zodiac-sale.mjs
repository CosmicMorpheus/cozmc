/* The sale of the Zodiac editions: a copy and its payment change hands in one step (Dec 2026; docs/zodiac-sale.md).

   - A purchase is one group of three transactions (src/zodiac/purchase.mjs), which Algorand carries out whole or not at all: the buyer accepts the copy and pays its price
     to the team's wallet, and the minting wallet sends the copy. The server signs that last one before the buyer signs anything: it is worth nothing without
     the buyer's two. So nobody can pay here and get nothing, nor pay twice for a copy, and nothing ever has to be paid back.
   - For that the copy is made first, by the one mint engine (mint.mjs), when a wallet that holds the whole price asks for one. It waits with the
     minting wallet. One that isn't bought is the next one offered of its sign, so no number is lost.
   - An offer (zodiac_offers) is for one copy, one wallet and one price, for VALID_ROUNDS. It is written down before anybody hears of it. It reserves nothing: whoever
     pays first for a copy has it, and every other group with that copy fails whole, so nobody else pays. Each wallet is offered a copy of its own as long as there is one,
     but so many of a sign (MOST_WAITING) never wait at once: then, and for the last ones, the next wallet is offered one of those as well. So nobody can keep copies from
     others, or have the minting wallet spend its ALGO, by asking and not paying.
   - Who is offered which copy is decided for one wallet at a time (lock); nothing is asked of the network meanwhile.
   - What has become of an offer only the chain says (fate). Nothing counts as sold that isn't there.
   - The terms (how many copies, what they cost, who is paid, whether that is approved) are Mark's file, zodiac-sale.json, which the page reads as well. An offer keeps the
     price it was made at, whatever the file says afterwards. A wallet can buy one copy of each sign, whatever it has done with it since. */
import { randomBytes, randomUUID } from 'node:crypto'
import algosdk from 'algosdk'
import { ASSET_DEPOSIT, AT, BUYERS, copyName, priceMicro, purchaseGroup, SIGNS, termsFault } from '../../src/zodiac/purchase.mjs'
import { CozmlingRequestError, lockFor, transaction } from './http.mjs'
import { ISSUER_COST_MICRO, MAINNET, TESTNET } from './mint.mjs'
import { notPinned, traitsOf } from './zodiac-mint.mjs'

/** How long an offer can go through, in rounds (about 9 minutes), and how many must be left for the same one to be given again. */
export const VALID_ROUNDS = 200
export const SAME_OFFER_ROUNDS = 100
/** How many copies of a sign may wait for their buyers at a time: more than press at the same moment, so that each of them gets a copy of their own. (Each costs the minting wallet
    0.1 ALGO, which it has back only once that copy is destroyed. What it has is the other limit: see choose.) */
export const MOST_WAITING = 40
/** And of all signs together (beyond that a sign gets a new one only when it has none): what is made for nobody never costs more than about 10 ALGO, and the rest is there for those who pay. */
export const MOST_WAITING_IN_ALL = 100
/** How long a copy that is being made is left to the wallet that asked for it, from when it last asked: its page asks every three seconds. And from when on one that nobody can say was made is left
    aside, so that the buyer gets another. */
const MAKING_MINUTES = 2, LOST_MINUTES = 10
/** The network's fee for one transaction, as the page reckons it (src/lib/pq.ts): what the node says, and never less than this. A wallet that signs with
    Falcon-1024 pays it three times. */
const MIN_FEE_MICRO = 1000, QUANTUM_FEES = 3
const minFeeOf = params => Math.max(MIN_FEE_MICRO, Number(params.minFee ?? 0))
/** From how many rounds after an offer's window the node is believed that it has none of its transactions, and until when. The machine that says so may be another
    than the one that has just said where the copy is, and a few rounds behind it. And it keeps those of the last 1,000 rounds. */
const NODE_LAGS = 10, NODE_REMEMBERS = 700
/** How long the node or the indexer may take for one answer, in ms. One that comes later is none, as if they had refused. And how long the engine may take to make a copy
    before the buyer's page is told that it is still being made: what has been sent by then is written down, and the next request goes on from there. */
const ANSWER_MS = 5_000, MAKING_MS = 20_000
/** How many offers of others of the same copies one buyer's request looks up at most, and how many that are at their end, just to have them written down; and the watch in one
    run, how many of them at once (the free node answers ten questions at a time, and the watch has others beside these), and for how long it begins with more, in ms. */
const OTHERS_MOST = 20, ENDED_MOST = 3, WATCH_MOST = 200, WATCH_AT_ONCE = 6, WATCH_MS = 10_000

const LATE = 'no answer in time'
const refuse = (code, status = 409, fields = {}) => { throw new CozmlingRequestError(code, status, fields) }
const notKnown = () => new CozmlingRequestError('temporarily_unavailable', 503)
const setupError = (message, code) => Object.assign(new Error(message), { code })
/** Did the node answer that there's no such thing (404)? Any other failure is no answer at all. */
const isMissing = error => (error?.status ?? error?.response?.status) === 404
/** Is this a whole address, letter for letter? (algosdk also takes some with a slip in the last letter: they stand for the same wallet, and would pass for
    another one where two are compared.) */
const isAddress = text => algosdk.isValidAddress(text ?? '') && algosdk.Address.fromString(text).toString() === text

/* The sale as mint-runtime.mjs describes it (zodiacSaleFor). copies: the engine's service that makes them (ZODIAC_KIND). terms: Mark's file. missing: the signs whose
   picture isn't on IPFS yet. */
export function createZodiacSale({ db, copies, algod, indexer, terms, mainnet = false, dailyCap = 200, missing = notPinned(), answerMs = ANSWER_MS, makingMs = MAKING_MS }) {
  const { network } = mainnet ? MAINNET : TESTNET, lock = client => lockFor(client, `zodiac-sale:${network}`)

  /* ---------- what is sold, and for what ---------- */

  /** Throws unless a copy can be sold at all: by terms that can be right, and on MainNet only once Mark has approved them, the minting wallet is the one that they (and so the
      page) name, and every picture is on IPFS. */
  function mustSell({ address: issuer, manager }) {
    const fault = termsFault(terms)
    if (fault) throw setupError(`zodiac-sale.json can't be right: ${fault}.`, 'mint_setup_bad_terms')
    if (!isAddress(terms.payTo) || terms.payTo === issuer) throw setupError('The Zodiac sale needs the wallet that is paid: a full address, and not the minting wallet\'s.', 'mint_setup_bad_pay_to')
    if (!mainnet) return
    if (!terms.approved) refuse('not_open')
    if (terms.issuer !== issuer) throw setupError('On MainNet the minting wallet must be the one that zodiac-sale.json names (issuer).', 'mint_setup_other_issuer')
    if (terms.manager !== String(manager)) throw setupError('On MainNet the manager of the NFTs must be the one that zodiac-sale.json names (manager).', 'mint_setup_other_manager')
    if (missing.length) throw setupError(`On MainNet every picture must be on IPFS first (zodiac-ipfs.json): ${missing.join(', ')}.`, 'mint_setup_pictures_not_pinned')
  }
  /** What a wallet needs for a copy, in microALGO: the price, its two fees, and what is held back for the copy. */
  const needed = fee => BigInt(priceMicro(terms) + BUYERS * fee + ASSET_DEPOSIT)
  /** How many copies of each sign are sold, by what the chain has shown: every sign named. */
  async function soldOf(client) {
    const { rows } = await client.query('SELECT sign, count(*)::int AS n FROM zodiac_mints WHERE network = $1 AND offer_ref IS NOT NULL GROUP BY sign', [network])
    return Object.fromEntries(SIGNS.map(sign => [sign, rows.find(r => r.sign === sign)?.n ?? 0]))
  }
  /** The copies of a sign that wait with the minting wallet, the lowest numbers first, as a wallet sees them. own: an offer of it is out to this wallet; making: it is being made
      for this wallet. busy: somebody else is about to buy it: an offer to them has time left (until the round last_valid), or it is being made for them. */
  async function waiting(client, { wallet, sign, issuer, round }) {
    return (await client.query(`SELECT m.serial, m.companion_id, m.copy_number, m.status, m.asset_id, m.confirmed_round, m.updated_at, coalesce(m.making_until > now(), FALSE) AND m.making_for = $2 AS making,
        coalesce(bool_or(o.wallet_address = $2), FALSE) AS own, max(o.last_valid) FILTER (WHERE o.wallet_address <> $2 AND o.last_valid >= $5) AS last_valid,
        coalesce(bool_or(o.wallet_address <> $2 AND o.last_valid >= $5), FALSE) OR (coalesce(m.making_until > now(), FALSE) AND m.making_for <> $2) AS busy
      FROM zodiac_mints m LEFT JOIN zodiac_offers o ON o.serial = m.serial AND o.status = 'open'
      WHERE m.network = $1 AND m.sign = $3 AND m.wallet_address = $4 AND m.offer_ref IS NULL GROUP BY m.network, m.companion_id ORDER BY m.copy_number`, [network, wallet, sign, issuer, round])).rows
  }

  /* ---------- what the chain says ---------- */

  /** What comes of something within a time. It throws (LATE) if that takes too long. */
  async function within(ms, work) {
    let timer
    try { return await Promise.race([work, new Promise((_, no) => { timer = setTimeout(no, ms, new Error(LATE)) })]) } finally { clearTimeout(timer) }
  }
  /** What the node or the indexer answers to a question. */
  const answer = question => within(answerMs, question.do())
  /** How many of an asset a wallet holds, and as of which round; null if the node that answered knows of no such holding. Throws without an answer. (The minting wallet
      made its copies, so it keeps an entry for each: of 0, once the copy has left.) */
  async function holding(who, assetId) {
    try {
      const { round, assetHolding } = await answer(algod.accountAssetInformation(who, Number(assetId)))
      return { amount: BigInt(assetHolding?.amount ?? 0), round: Number(round ?? 0) }
    } catch (error) { if (isMissing(error)) return null; throw notKnown() }
  }
  /** The round in which a transaction went through, by the node: 0 if the node has none; null if it doesn't say. */
  async function onNode(txid) {
    try { return Number((await answer(algod.pendingTransactionInformation(txid))).confirmedRound ?? 0) } catch (error) { return isMissing(error) ? 0 : null }
  }
  /** The same by the indexer, with when that was: { round, at }. 0 if it has read past the last round it could go through in, and has none. */
  async function onIndexer(txid, last) {
    try {
      const { transactions = [], currentRound, nextToken } = await answer(indexer.searchForTransactions().txid(txid)), t = transactions.find(x => x.id === txid && x.confirmedRound)
      return t ? { round: Number(t.confirmedRound), at: t.roundTime } : !transactions.length && !nextToken && Number(currentRound ?? 0) > last ? 0 : null
    } catch { return null }
  }
  /** When a round's block was made, in seconds, or null: that never keeps a sale from being written down. */
  async function timeOf(round) {
    try { return Number((await answer(algod.block(round).headerOnly(true))).block.header.timestamp) || null } catch { return null }
  }

  /** What has become of an offer that is out, as its state:
      - sold: the copy's transaction has gone through, and so the whole group (with when that was: at)
      - over: the minting wallet still holds the copy in a round after the last one the group could go through in, and the network doesn't have the copy's transaction. If
        another offer of the same copy was the one that sold it, the end of the window is enough: the copy is gone
      - open: neither is known, or it can still go through. stayed: as of which round the copy was still there; gone: it isn't there any more, so somebody has it.
      left: what the minting wallet holds of the copy (holding), or null if nobody could say. */
  async function fate(o, left) {
    const last = Number(o.last_valid)
    const there = left != null && left.amount > 0n, after = left != null && left.round > last, free = after && (there || (o.offer_ref != null && o.offer_ref !== o.ref))
    if (there && !after) return { ...o, state: 'open', stayed: left.round }
    const round = await onNode(o.send_txid)
    if (round) return { ...o, state: 'sold', round, at: await timeOf(round) }
    if (round === 0 && free && left.round > last + NODE_LAGS && left.round <= last + NODE_REMEMBERS) return { ...o, state: 'over' }
    // the node doesn't say, or its window has only just closed, or all this is so long ago that it may have forgotten: then the indexer knows, and it says how far it has read
    const found = await onIndexer(o.send_txid, last)
    if (found) return { ...o, state: 'sold', ...found }
    return { ...o, state: found === 0 ? 'over' : 'open', stayed: there ? left.round : 0, gone: left != null && !there }
  }
  /** Writes down what has become of some offers. A sale is written once and never taken back. */
  const record = fates => transaction(db, async client => {
    await lock(client)
    for (const f of fates) {
      const sold = f.state === 'sold'
      const { rowCount } = await client.query(`UPDATE zodiac_offers SET status = $2, sold_round = $3, sold_at = CASE WHEN $3::bigint IS NOT NULL THEN coalesce(to_timestamp($4), now()) END WHERE ref = $1 AND status = 'open'`,
        [f.ref, f.state, sold ? f.round : null, sold ? f.at ?? null : null])
      if (rowCount && sold) await client.query('UPDATE zodiac_mints SET offer_ref = $2, wallet_address = $3, making_for = NULL, making_until = NULL, updated_at = now() WHERE serial = $1 AND offer_ref IS NULL', [f.serial, f.ref, f.wallet_address])   // (otherwise another request was first)
    }
  })
  /** Looks some offers up, writes down what is known, and gives what it found. (Many offers can be of one copy: that is looked for once.) */
  async function settle(offers) {
    const at = new Map(), left = o => at.get(o.asset_id) ?? at.set(o.asset_id, holding(o.issuer, o.asset_id).catch(() => null)).get(o.asset_id)
    const fates = await Promise.all(offers.map(async o => fate(o, await left(o)))), known = fates.filter(f => f.state !== 'open')
    if (known.length) await record(known)
    return fates
  }

  /** Offers with their copies. where: SQL about them, its values from $2 on. sent: the last transaction of the group, as it was signed; issuer: who sends the copy, by that. */
  async function offersWhere(where, values = [], client = db) {
    const { rows } = await client.query(`SELECT o.*, m.sign, m.copy_number, m.asset_id, m.offer_ref, m.traits FROM zodiac_offers o JOIN zodiac_mints m ON m.serial = o.serial WHERE o.network = $1 AND ${where}`, [network, ...values])
    return rows.map(o => { const sent = algosdk.decodeSignedTransaction(new Uint8Array(o.signed)).txn; return { ...o, sent, issuer: sent.sender.toString() } })
  }
  /** This wallet's offer of a copy, which is given again while it has time left, or undefined: the same one, whatever Mark's file says by now. fee: for each of the buyer's
      transactions; one made for a wallet of another kind is of no use to this one. */
  const sameOffer = async (client, { wallet, serial, fee, round }) =>
    (await offersWhere("o.status = 'open' AND o.wallet_address = $2 AND o.serial = $3 AND o.fee_micro = $4 AND o.last_valid >= $5 ORDER BY o.last_valid DESC LIMIT 1", [wallet, serial, fee, round + SAME_OFFER_ROUNDS], client))[0]

  /* ---------- how the page is told ---------- */

  /** What has become of an offer. */
  const fateView = o => ({ ref: o.ref, status: o.status, serial: Number(o.serial), name: copyName(o.sign, o.copy_number), sign: o.sign, title: o.traits.title, copy: o.copy_number, supply: o.traits.supply,
    assetId: Number(o.asset_id), network, lastValid: Number(o.last_valid), payTxid: o.pay_txid, sendTxid: o.send_txid })
  /** An offer that is out, with all that its buyer's page needs to build the whole group. signed: the minting wallet's transaction. */
  const offerView = o => ({ ...fateView(o), issuer: o.issuer, payTo: o.price_receiver, algoMicro: Number(o.price_micro), fee: o.fee_micro, minFee: Number(o.sent.fee), firstValid: Number(o.first_valid),
    genesisId: o.sent.genesisID, genesisHash: Buffer.from(o.sent.genesisHash).toString('base64'), signed: Buffer.from(o.signed).toString('base64') })

  /** The sale as it is now, for anyone; with a wallet, also what this one has bought. Its numbers count what the chain has confirmed, and nothing that is only offered. (For
      somebody who only looks nothing is asked of the network.) */
  async function overview(wallet = null) {
    const signer = await copies.signer(), issuer = signer.address
    // (what this wallet has bought is there also if its page was closed before it heard of it)
    if (wallet) await settle(await offersWhere("o.status = 'open' AND o.wallet_address = $2", [wallet]))
    const sold = await soldOf(db), right = !termsFault(terms)
    let closed = null
    try { mustSell(signer) } catch (error) {
      closed = 'not_open'
      if (!(error instanceof CozmlingRequestError)) console.error(`The Zodiac sale sells nothing: ${error.message}`)
    }
    if (right && SIGNS.every(sign => sold[sign] >= terms.supply)) closed = 'sold_out'
    const mine = wallet ? await offersWhere("o.status = 'sold' AND o.wallet_address = $2 ORDER BY o.sold_at DESC, o.serial DESC", [wallet]) : []
    return { network, issuer, payTo: right ? terms.payTo : null, algoMicro: right ? priceMicro(terms) : null, supply: right ? terms.supply : null, closed, sold,
      mine: mine.map(o => { const { ref: _ref, status: _status, network: _network, lastValid: _last, ...copy } = fateView(o); return { ...copy, at: o.sold_at.toISOString() } }) }
  }

  /* ---------- buying ---------- */

  /** What the node says of a wallet now: the ALGO above what it must keep, and as of which round. (Without its assets: a node doesn't list those of a collector, who may have thousands,
      and the minting wallet has every copy it ever made on its list.) */
  async function pocket(wallet) {
    try {
      const account = await answer(algod.accountInformation(wallet).exclude('all'))
      return { free: BigInt(account.amount) - BigInt(account.minBalance ?? 0), round: Number(account.round ?? 0) }
    } catch { throw notKnown() }
  }
  /** Throws if this wallet has its copy of a sign, or could still get one by an offer that is out: one of each sign (what has been bought counts, whatever became of it). but: a copy that it may be
      offered all the same. An offer of a copy that somebody else has bought meanwhile can't go through any more. */
  async function mustHaveNone(client, wallet, sign, but = null) {
    const { rows } = await client.query(`SELECT o.status FROM zodiac_offers o JOIN zodiac_mints m ON m.serial = o.serial WHERE o.network = $1 AND o.wallet_address = $2 AND m.sign = $3
      AND (o.status = 'sold' OR (o.status = 'open' AND m.offer_ref IS NULL AND o.serial IS DISTINCT FROM $4))`, [network, wallet, sign, but])
    if (rows.some(r => r.status === 'sold')) refuse('already_yours')
    if (but !== null && rows.length) throw notKnown()
  }

  /** Decides which copy a wallet is offered, for one wallet at a time: { offer }, one it has already and that has time left; or { copy }: its own, otherwise the lowest number that nobody else is about to
      buy, otherwise a new one that is still to be made, otherwise one that others are offered as well: the one that was chosen longest ago, so that those who press at the same moment spread. Whatever the network was asked for this was asked before: the node's last
      round, the buyer's fee, what the two wallets hold (purse, till), and stayed and gone (fate). without: copies that can't be had just now (buy); unsure: of one of them it isn't known what became
      of it. mayMake: a new one may be made. Throws if there is none for it; then nothing has changed. */
  const choose = (wallet, sign, { issuer, round, fee, purse, till, stayed, gone, without, unsure, mayMake }) => transaction(db, async client => {
    await lock(client)
    const all = (await waiting(client, { wallet, sign, issuer, round })).filter(c => !without.includes(c.serial)), own = all.find(c => c.own) ?? all.find(c => c.making)
    if (own && gone.has(own.serial)) return { copy: { ...own, sign } }   // (somebody has bought it a moment ago, perhaps this very wallet: buy() finds out who)
    const same = own && await sameOffer(client, { wallet, serial: own.serial, fee, round })
    if (same) return { offer: same }
    await mustHaveNone(client, wallet, sign)
    const { rows: [{ today }] } = await client.query("SELECT count(*)::int AS today FROM zodiac_offers WHERE network = $1 AND status = 'sold' AND sold_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'", [network])
    if (today >= dailyCap) refuse('daily_cap_reached', 429)
    if (purse.free < needed(fee)) {
      // (an earlier offer of this very copy may have gone through a moment ago: then it isn't too little, it is paid)
      if (own?.own && !(stayed.get(own.serial) >= purse.round)) throw notKnown()
      refuse('not_enough_funds', 402)
    }

    const made = c => c.status === 'confirmed', free = all.filter(c => !c.busy)
    let copy = own ?? free.find(made) ?? free[0], mine = !!copy, fresh = false   // mine: nobody else is about to buy it
    if (!copy) {
      // unpaid: what the minting wallet's ALGO (till) doesn't show yet: written down, on its way, or made after the round it was read in.
      // (one whose time is over and of which nobody has heard is either never made, or shows in the ALGO by now)
      const { rows } = await client.query(`SELECT sign, max(copy_number)::int AS last, count(*) FILTER (WHERE offer_ref IS NULL)::int AS waiting, count(*) FILTER (WHERE status = 'queued' OR (status = 'submitted' AND last_valid >= $2) OR confirmed_round > $2)::int AS unpaid
        FROM zodiac_mints WHERE network = $1 GROUP BY sign`, [network, till.round])
      const of = s => rows.find(r => r.sign === s) ?? { last: 0, waiting: 0, unpaid: 0 }, sum = what => rows.reduce((n, r) => n + r[what], 0), { last } = of(sign)
      // the minting wallet pays for each new copy, and for sending those that wait. From a sign's second waiting copy on, enough is left for one of every other sign that has none: so
      // however many are asked for and not bought, every sign stays on sale
      const bare = all.length ? SIGNS.filter(s => s !== sign && !of(s).waiting && of(s).last < terms.supply).length : 0
      const canPay = till.free >= BigInt(ISSUER_COST_MICRO * (sum('unpaid') + 1 + bare) + MIN_FEE_MICRO * sum('waiting'))
      if (mayMake && last < terms.supply && (!all.length || (all.length < MOST_WAITING && sum('waiting') < MOST_WAITING_IN_ALL)) && canPay) {
        ({ rows: [copy] } = await client.query(`INSERT INTO zodiac_mints (network, companion_id, wallet_address, mint_ref, status, traits, sign, copy_number) VALUES ($1, $2, $3, $4, 'queued', $5, $6, $7) RETURNING serial`,
          [network, randomUUID(), issuer, randomBytes(12).toString('hex'), traitsOf(sign, last + 1, terms), sign, last + 1]))
        mine = fresh = true
      } else copy = all.filter(made).sort((a, b) => a.updated_at - b.updated_at)[0] ?? all[0]
      if (!copy) { if (unsure) throw notKnown(); refuse(...last >= terms.supply ? ['sold_out'] : ['issuer_low', 503]) }
    }
    if (till.free < BigInt(MIN_FEE_MICRO)) refuse('issuer_low', 503)
    const { rows: [now] } = await client.query(`UPDATE zodiac_mints SET making_for = CASE WHEN $3 THEN $2 ELSE making_for END, making_until = CASE WHEN $3 THEN now() + make_interval(mins => ${MAKING_MINUTES}) ELSE making_until END, updated_at = now()
      WHERE serial = $1 RETURNING serial, companion_id, status, asset_id, confirmed_round, sign, copy_number`, [copy.serial, wallet, mine])
    return { copy: now, fresh }
  })

  /** Makes this wallet's offer of a copy: the minting wallet's transaction is signed, and written down with the rest. null: the copy has been sold meanwhile. */
  const offer = (wallet, { serial, sign }, { issuer, sign: signs, fee, params }) => transaction(db, async client => {
    await lock(client)
    const firstValid = Number(params.firstValid), copy = (await waiting(client, { wallet, sign, issuer, round: firstValid })).find(c => c.serial === serial)
    if (!copy) return null
    const same = await sameOffer(client, { wallet, serial, fee, round: firstValid })   // (its other tab may have been a moment faster)
    if (same) return same
    await mustHaveNone(client, wallet, sign, serial)
    const ref = randomBytes(12).toString('hex'), lastValid = firstValid + VALID_ROUNDS, algoMicro = priceMicro(terms), { payTo } = terms
    const txns = purchaseGroup(algosdk, { ref, buyer: wallet, issuer, payTo, assetId: Number(copy.asset_id), algoMicro, fee, minFee: minFeeOf(params), firstValid, lastValid, genesisID: params.genesisID, genesisHash: params.genesisHash })
    await client.query(`INSERT INTO zodiac_offers (ref, network, serial, wallet_address, price_micro, price_receiver, fee_micro, first_valid, last_valid, pay_txid, send_txid, signed)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`, [ref, network, serial, wallet, algoMicro, payTo, fee, firstValid, lastValid, txns[AT.pay].txID(), txns[AT.send].txID(), Buffer.from(await signs(txns[AT.send]))])
    await client.query('UPDATE zodiac_mints SET making_for = NULL, making_until = NULL, updated_at = now() WHERE serial = $1', [serial])   // (from here on the offer says who is about to buy it)
    return (await offersWhere('o.ref = $2', [ref], client))[0]
  })

  /** A wallet asks for a copy of a sign: { offer }, or { making } while the copy is still being made (its page then asks again). quantum: the wallet signs with Falcon-1024. Asked again
      it gives the same offer while that has time left, and after that a new one for the same copy. Only one of all offers of a copy can ever go through: it leaves the minting wallet once. */
  async function buy(wallet, sign, { quantum = false } = {}) {
    if (!SIGNS.includes(sign)) refuse('sign_unknown', 400)
    const signer = await copies.signer(), { address: issuer, sign: signs } = signer
    mustSell(signer)
    if (wallet === issuer || wallet === terms.payTo) refuse('own_wallet', 403)   // (neither can buy from the sale: one would send the copy, the other the price, to itself)
    const paramsNow = async () => { try { return await answer(algod.getTransactionParams()) } catch { throw notKnown() } }
    let [params, purse, till] = await Promise.all([paramsNow(), pocket(wallet), pocket(issuer)])
    const round = Number(params.firstValid), fee = minFeeOf(params) * (quantum ? QUANTUM_FEES : 1)
    // first what the chain says: of this wallet's own offers, of others' of the same copies, and of some whose time is over
    const own = await offersWhere("o.status = 'open' AND o.wallet_address = $2", [wallet]), others = (which, ...values) => offersWhere(`o.status = 'open' AND o.wallet_address <> $2 AND ${which}`, [wallet, ...values])
    const fates = await settle([...own, ...own.length ? await others(`o.last_valid >= $3 AND o.serial = ANY($4) ORDER BY o.last_valid DESC LIMIT ${OTHERS_MOST}`, round, own.map(o => o.serial)) : [], ...await others(`o.last_valid < $3 ORDER BY random() LIMIT ${ENDED_MOST}`, round)])
    const mine = fates.filter(f => f.state === 'open' && f.wallet_address === wallet), stayed = new Map(mine.map(f => [f.serial, f.stayed]))
    // (a copy of its own that is gone may have been sold to one of the others, which is written down by now)
    const gone = new Set(mine.filter(f => f.gone && !fates.some(x => x.serial === f.serial && x.state === 'sold')).map(f => f.serial))

    // (copies that can't be had use up no try: however many they are, the next one is had. But no request ever writes down more than one new number)
    for (let tries = 0, without = [], unsure = false, mayMake = true; tries < 6 + without.length; tries++) {
      const { offer: same, copy, fresh } = await choose(wallet, sign, { issuer, round, fee, purse, till, stayed, gone, without, unsure, mayMake })
      if (same) return { offer: offerView(same) }
      if (fresh) mayMake = false
      const making = { making: { serial: Number(copy.serial), name: copyName(copy.sign, copy.copy_number) } }
      if (copy.status !== 'confirmed') {
        const made = await within(makingMs, copies.mint(issuer, copy.companion_id)).catch(error => {
          if (error?.message === 'issuer_unfunded') throw new CozmlingRequestError('issuer_low', 503)
          if (error?.message === LATE) return { status: copy.status }   // what has been sent by now is written down
          throw error
        })
        if (made.status !== 'confirmed') {
          // sent long ago, and nobody can say now whether it was made: this wallet gets another one, and that one waits until it is known
          const { rows: [{ last, old }] } = await db.query('SELECT last_valid AS last, created_at < now() - make_interval(mins => $2) AS old FROM zodiac_mints WHERE serial = $1', [copy.serial, LOST_MINUTES])
          if (made.status === 'submitted' && old && Number(last) + VALID_ROUNDS < round) { without.push(copy.serial); unsure = true; continue }
          return making
        }
        copy.asset_id = made.assetId
        params = await paramsNow()                                      // (that took a while, and the offer's time begins now)
      }
      const there = await holding(issuer, copy.asset_id)
      // the node that answered hasn't heard of the copy yet, unless that was made long ago
      if (!there && !(Number(copy.confirmed_round ?? Infinity) + VALID_ROUNDS < round)) return making
      if (!there?.amount) {
        // it has just been sold: to whom? If to this wallet, by its other tab or an earlier offer, it may not be offered another one, even if that isn't known yet
        const all = await offersWhere("o.status = 'open' AND o.serial = $2 ORDER BY o.wallet_address <> $3, o.first_valid", [copy.serial, wallet]), out = []
        while (all.length && !out.some(f => f.state === 'sold')) out.push(...await settle(all.splice(0, WATCH_AT_ONCE)))   // (its own first, then the oldest)
        if (out.some(f => f.state === 'sold')) continue
        if (out.some(f => f.wallet_address === wallet)) throw notKnown()
        // or somebody has sent it away by hand, or destroyed it: the sale goes on with another one
        if (!out.length && !(await db.query('SELECT offer_ref FROM zodiac_mints WHERE serial = $1', [copy.serial])).rows[0].offer_ref) console.error(`The Zodiac sale: ${copyName(copy.sign, copy.copy_number)} isn't in the minting wallet any more, so it can't be sold.`)
        without.push(copy.serial); continue
      }
      const made = await offer(wallet, copy, { issuer, sign: signs, fee, params })
      if (made) return { offer: offerView(made) }
    }
    throw notKnown()
  }

  /** What has become of an offer of this wallet's, by the chain as it is now. */
  async function ask(wallet, ref) {
    const find = async () => typeof ref === 'string' && /^[a-f0-9]{24}$/.test(ref) ? (await offersWhere('o.ref = $2 AND o.wallet_address = $3', [ref, wallet]))[0] : undefined
    let it = await find()
    if (!it) refuse('offer_missing', 404)
    if (it.status === 'open') { await settle([it]); it = await find() }
    // taken: somebody else has bought the copy, so that this offer can't go through any more, though its time isn't over
    return { ...fateView(it), ...(it.status === 'open' && it.offer_ref && it.offer_ref !== it.ref && { taken: true }) }
  }

  /** For the watch (starprint-watch.mts, every half hour): looks up the offers that are out, so that a purchase whose page was closed is written down. It signs and sends
      nothing. ms: after that it begins with no more of them, and what isn't known by then is looked at the next time. When it ends, nothing of it goes on: the server may be put to sleep
      then, and must not hold the sale's lock meanwhile. */
  async function review({ ms = WATCH_MS } = {}) {
    const until = Date.now() + ms, offers = await offersWhere(`o.status = 'open' ORDER BY random() LIMIT ${WATCH_MOST}`)
    while (offers.length && Date.now() < until) await settle(offers.splice(0, WATCH_AT_ONCE))
  }

  return { network, info: copies.info, overview, buy, ask, review }
}
