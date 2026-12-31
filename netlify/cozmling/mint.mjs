/* Starprint NFTs: one asset per Starprint (starprints.mjs; before Dec 2026, per hatched Cozmling), minted by the COZMC
   issuer. In starprint_mints, companion_id holds the Starprint's id.

   TestNet by default (the rehearsal). MainNet only when the caller passes `mainnet: true` with an issuer key
   from Netlify's secret storage and Mark's separate manager address: the function does that only when
   COZMC_STARPRINT_NETWORK=mainnet and COZMC_STARPRINT_MAINNET=1 are both set, which is Mark's switch.
   - One mint per Starprint and network (a database constraint), whoever asks and however often.
   - The transaction is signed and saved (its id, its validity window, the signed bytes) before it is sent.
     A retry, a timeout or a restarted function re-sends those same bytes, or checks the chain, and only
     signs a new transaction on proof that the old one never confirmed and no longer can (neverConfirmed): a
     missing answer proves nothing. So it never makes a second asset.
   - The asset: supply 1, no decimals, unit name STAR, named "Starprint #<serial>", no freeze or clawback,
     not frozen by default, the manager a separate address from the issuer.
   - Public: the serial, its Sun, Moon and Rising signs, element and archetype, its name only if the player chose
     to include it, and its image: the birth chart wheel (which shows the moment it was cast for: a chosen birthday,
     never the player's). Never its birthplace's name or coordinates, or anything about the player.
   - The player pays a mint fee first (FEE_MICRO: 0.01 ALGO, Mark's price). On TestNet it's a payment of
     0.01 TestNet ALGO to the issuer, with the note cozmc:starprint:v1:fee:<mintRef>, checked on chain
     before anything is minted; each payment pays for one mint. A player who paid on another device isn't asked
     again: the server finds the payment on chain by its note (findFee). On MainNet the same 0.01 ALGO will buy
     COZMC on the Pact pool and burn it in the Bonfire, like a score; that part isn't built or switched on here.
   - The fee on MainNet: the same group as posting a score. 0.01 ALGO paid to the Pact Vault with the fee note,
     swapped for COZMC, and the COZMC sent to the Bonfire in the same group. The server checks all of that.
   - Delivery: once minted, the player opts in to the asset and the issuer sends it. With a supply of 1 it can
     only ever be sent once; a saved transfer is re-sent within its window, never doubled.
   - The issuer's TestNet key is made once by the preview database and never leaves it. The MainNet issuer
     key is only ever read from the environment (Netlify secret storage), never stored in the database. */
import { randomBytes } from 'node:crypto'
import algosdk from 'algosdk'
import { CozmlingRequestError, lockFor, transaction } from './http.mjs'

export const TESTNET = {
  network: 'testnet',
  algod: 'https://testnet-api.algonode.cloud',
  indexer: 'https://testnet-idx.algonode.cloud',
  explorer: id => `https://lora.algokit.io/testnet/asset/${id}`,
}
export const MAINNET = {
  network: 'mainnet',
  algod: 'https://mainnet-api.algonode.cloud',
  indexer: 'https://mainnet-idx.algonode.cloud',
  explorer: id => `https://lora.algokit.io/mainnet/asset/${id}`,
}
/** The address MainNet Starprints point at (their asset URL can never change). cozmc.live since the move; no MainNet
    Starprint was minted at cozmc.us (checked 7 Dec 2026, before minting was switched on). */
export const MAINNET_ORIGIN = 'https://cozmc.live'
/** MainNet COZMC, the Bonfire and the Pact Vault (the same values as src/config.ts; a test checks they match). */
export const COZMC_ASA = 3739851986
export const BONFIRE_ADDRESS = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'
export const PACT_VAULT_APP = 3656084807
const VAULT_ADDRESS = algosdk.getApplicationAddress(PACT_VAULT_APP).toString()
const NAME_BYTES = 32, UNIT_BYTES = 8, URL_BYTES = 96, VALID_ROUNDS = 40
/** How far (in rounds: about a minute) the indexer may be behind the node and still be believed that nothing has been paid.
    It usually keeps up to within a block or two. */
const INDEXER_LAG_ROUNDS = 20
/** The mint fee: 0.01 ALGO. */
export const FEE_MICRO = 10_000
export const feeNote = mintRef => `cozmc:starprint:v1:fee:${mintRef}`


/** Did the node or the indexer answer that there's no such thing (404)? Any other failure is no answer at all. */
const isMissing = error => (error?.status ?? error?.response?.status) === 404

/** UTF-8 bytes, for Algorand's byte limits. */
const bytes = text => Buffer.byteLength(text, 'utf8')

/** The asset's fields. The name is always ASCII and inside 32 bytes; the URL inside 96. assetName: for a kind that names its assets itself (nameOf). mark: what
    the note of its creation says after its reference (markOf). */
export function assetFields({ serial, origin, manager, issuer, mintRef, kind = STARPRINT_KIND, assetName = `${kind.label} #${serial}`, mark = '' }) {
  const assetURL = `${origin}/api/${kind.metaPath}/${serial}#arc3`
  if (bytes(assetName) > NAME_BYTES || bytes(assetURL) > URL_BYTES || bytes(kind.unit) > UNIT_BYTES) throw new Error(`${kind.id}_fields_too_long`)
  return {
    sender: issuer, total: 1, decimals: 0, defaultFrozen: false, unitName: kind.unit, assetName, assetURL,
    manager, reserve: undefined, freeze: undefined, clawback: undefined,
    note: new TextEncoder().encode(`${kind.note}:${mintRef}${mark}`),
  }
}

/** A minted (or minting) asset's row by its serial, on either network: serials are unique across both (per kind). */
export async function findPublicRecord(db, serial, kind = STARPRINT_KIND) {
  const { rows: [row] } = await db.query(`SELECT * FROM ${kind.table} WHERE serial = $1 AND status IN ('submitted', 'confirmed')`, [serial])
  return row ?? null
}

/** The public description (ARC-3 JSON) of a minted Starprint: nothing private, nothing about the player. */
export function publicMetadata(row, origin) {
  const traits = row.traits ?? {}
  const main = row.network === 'mainnet'
  return {
    name: `Starprint #${row.serial}`,
    description: main ? 'A COZMC Starprint: a one-of-one birth chart, cast from real astronomy for a chosen birthday.'
      : 'A COZMC Starprint, minted on Algorand TestNet as a rehearsal for the MainNet launch. It has no value.',
    // its own birth chart, drawn by the server (netlify/functions/starprint-image.mts)
    image: `${origin}/api/starprint-image/${row.serial}.png`,
    image_mimetype: 'image/png',
    external_url: `${origin}/#/starprints`,
    properties: {
      serial: Number(row.serial),
      edition: main ? 'MainNet' : 'TestNet rehearsal',   // Genesis naming waits on Mark's Genesis policy
      network: main ? 'mainnet' : 'testnet',
      ...(row.public_name ? { public_name: row.public_name } : {}),
      star_chart: { sun_sign: traits.sunSign ?? null, moon_sign: traits.moonSign ?? null, rising_sign: traits.risingSign ?? null, element: traits.element ?? null, archetype: traits.archetype ?? null },
    },
  }
}

const SIGNS = new Set(['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'])

/** The public Star Chart traits of a Starprint, read from its saved record (src/starprints/model.ts): its Sun, Moon and
    Rising signs (no Rising when the time of birth isn't known), element and archetype. Never its birthplace or name. */
export function publicTraits(record) {
  const sign = s => (SIGNS.has(s) ? s : null)
  return {
    sunSign: sign(record?.sun), moonSign: sign(record?.moon), risingSign: sign(record?.rising),
    element: typeof record?.element === 'string' ? record.element : null,
    archetype: typeof record?.archetype === 'string' ? record.archetype : null,
  }
}

/** One mint a week per wallet, for a kind with weekly: true (Starprints and player cards; the founder's call, 24 Dec
    2026): 7 days from its last paid one, on each network. */
export const MINT_INTERVAL_DAYS = 7
const INTERVAL_MS = MINT_INTERVAL_DAYS * 24 * 60 * 60 * 1000

/** When this wallet may next mint, from its mints (rows of a kind's table), or null if it may now. Only paid mints
    count (anything but awaiting_fee), each from when its fee was handed in (created_at, set then for a weekly kind). */
export function nextMintAt(rows, now = new Date()) {
  const last = Math.max(-Infinity, ...rows.filter(r => r.status !== 'awaiting_fee').map(r => new Date(r.created_at).getTime()))
  const next = last + INTERVAL_MS
  return Number.isFinite(next) && next > now.getTime() ? new Date(next).toISOString() : null
}

/** Throws <kind>_weekly (429, with nextMintAt) if this wallet minted one of this kind in the last 7 days. */
async function mustBeAWeekSinceLast(client, kind, wallet, network) {
  const { rows } = await client.query(`SELECT status, created_at FROM ${kind.table} WHERE network = $1 AND wallet_address = $2
    AND status <> 'awaiting_fee' AND created_at > now() - make_interval(days => $3)`, [network, wallet, MINT_INTERVAL_DAYS])
  const next = nextMintAt(rows)
  if (next) throw new CozmlingRequestError(`${kind.id}_weekly`, 429, { nextMintAt: next })
}

/** What one Starprint costs the issuer: the 0.1 ALGO it keeps for each asset it created, plus creating and sending it. */
export const ISSUER_COST_MICRO = 100_000 + 2 * 1000

/* What is minted. Starprints are the first kind; player cards (card-mint.mjs) the second. A kind names its own table
   (the same columns as starprint_mints, its own serials), its asset's name, unit and notes, and how a new mint starts:
   prepare(client, wallet, id, options) checks the wallet may mint it, inside the mint's transaction, and returns its
   public traits (and a public name, or null). refresh(client, row, options), if a kind has it, may update a mint that
   is still waiting for its fee. weekly: true allows a wallet one mint a week (MINT_INTERVAL_DAYS): checked when a mint
   starts and again each time an unpaid one is about to be offered for payment, never once a fee is found or handed in
   (a paid fee is always honoured); its created_at is set when the fee is handed in, so the week runs from the payment;
   and a wallet's list says when it may mint next (nextMintAt). On TestNet every kind uses the preview database's issuer (starprint_issuer); on MainNet
   the key a service is given (mint-runtime.mjs).
   Optional: nameOf(row) is the asset's whole name, and markOf(row) what the note of its creation says after its reference: for the copies of the Zodiac
   sale (zodiac-mint.mjs), which are written down by the sale itself and made here without a fee. */
export const STARPRINT_KIND = {
  id: 'starprint', table: 'starprint_mints', unit: 'STAR', label: 'Starprint', note: 'cozmc:starprint:v1', metaPath: 'starprint-meta', weekly: true,
  async prepare(client, wallet, id, { publicName }) {
    // a Starprint this wallet keeps (starprints.mjs; Cozmlings aren't minted since Starprints became their own thing).
    // FOR UPDATE: the same row lock a removal takes, so a Starprint can't be removed while its mint is starting
    const { rows: [owned] } = await client.query('SELECT record FROM starprints WHERE wallet_address = $1 AND starprint_id = $2 FOR UPDATE', [wallet, id])
    const record = owned?.record
    if (!record?.chart) throw new CozmlingRequestError('companion_missing', 404)
    // the player may put the Starprint's own name on the NFT, and nothing else
    const name = publicName ? (typeof record.name === 'string' && record.name.trim() ? record.name.trim().slice(0, 40) : null) : null
    return { traits: publicTraits(record), publicName: name }
  },
}

/** A 25-word key as it may be pasted from a wallet app: any case, numbered ("1. word"), split over lines or with
    extra spaces or commas. Only the words are kept, one space apart. */
export function cleanMnemonic(text) {
  return String(text).toLowerCase().replace(/[^a-z]+/g, ' ').trim()
}

/* The standard word list (the same one algosdk checks with), read back out of algosdk: seed bytes (k & 255, k >> 8) make word k. */
let WORDS = null
const wordSet = () => WORDS ??= new Set(Array.from({ length: 2048 }, (_, k) => {
  const seed = new Uint8Array(32); seed[0] = k & 255; seed[1] = k >> 8
  return algosdk.mnemonicFromSeed(seed).split(' ')[0]
}))

/**
 * Words that ran together when a phrase was pasted (a browser's one-line box drops line breaks, so "apple⏎banana" is saved
 * as "applebanana"; a phrase whose words all stood on lines of their own becomes one long run of letters): every way to read
 * them as list words that gives 25 or 24 of them, at most `cap`. A word that is in the list as it stands isn't taken apart.
 * These are only guesses: each is used only if it gives exactly the issuer address named beside it. (There is hardly ever
 * more than one: 3,000 phrases of 25 words had one way each, and of 24 words at most four.)
 */
export function unjoinedPhrases(words, cap = 32) {
  const list = wordSet(), tokens = words.split(' ').filter(Boolean), known = new Map(), found = []
  if (tokens.length > 25 || tokens.join('').length > 25 * 8) return []     // longer than any phrase
  /** Where a word of the list can end that begins at letter i of a token. */
  const ends = (token, i) => list.has(token) ? [token.length] : [3, 4, 5, 6, 7, 8].map(n => i + n).filter(j => j <= token.length && list.has(token.slice(i, j)))
  const after = (t, j) => j === tokens[t].length ? [t + 1, 0] : [t, j]
  /** Can the rest, from letter i of token t on, be read as exactly n words? */
  const can = (t, i, n) => {
    if (t === tokens.length || !n) return t === tokens.length && !n
    const key = (t * 256 + i) * 32 + n
    if (!known.has(key)) known.set(key, ends(tokens[t], i).some(j => can(...after(t, j), n - 1)))
    return known.get(key)
  }
  const read = (t, i, n, so) => {
    if (t === tokens.length) found.push(so.join(' '))
    else for (const j of ends(tokens[t], i)) if (found.length < cap && can(...after(t, j), n - 1)) read(...after(t, j), n - 1, [...so, tokens[t].slice(i, j)])
  }
  for (const n of [25, 24]) if (can(0, 0, n)) read(0, 0, n, [])
  return found
}

function setupError(message, code) { return Object.assign(new Error(message), { code }) }

export function createMintService({ db, origin, algod, indexer, dailyCap = 20, monthlyBudgetAlgo = null, lowBalanceAlgo = 2,
  feeMicro = FEE_MICRO, mainnet = false, issuerMnemonic, issuerAddress: expectedIssuer = null, managerAddress, kind = STARPRINT_KIND }) {
  const net = mainnet ? MAINNET : TESTNET
  const T = kind.table
  const kindFeeNote = mintRef => `${kind.note}:fee:${mintRef}`
  let fixedIssuer = null
  if (mainnet) {
    // MainNet: the key comes from secret storage only, and the manager is a different (offline) account
    // each problem has its own code, which the server's log names (never the key or the message)
    if (typeof issuerMnemonic !== 'string' || !issuerMnemonic.trim()) throw setupError('MainNet minting needs its issuer key.', 'mint_setup_no_issuer_key')
    if (!algosdk.isValidAddress(String(managerAddress ?? '').trim())) throw setupError('MainNet minting needs its manager address (a full wallet address, not a name).', 'mint_setup_bad_manager')
    managerAddress = String(managerAddress).trim()
    // an asset's URL is fixed forever when it's minted: MainNet Starprints always point at the site's address
    if (origin !== MAINNET_ORIGIN) throw setupError(`MainNet ${kind.label}s can only be minted from ${MAINNET_ORIGIN}.`, 'mint_setup_wrong_origin')
    const words = cleanMnemonic(issuerMnemonic), count = words.split(' ').length
    if (expectedIssuer != null) {
      expectedIssuer = String(expectedIssuer).trim()
      if (!algosdk.isValidAddress(expectedIssuer)) throw setupError('The issuer address must be a full wallet address.', 'mint_setup_bad_issuer_address')
      if (expectedIssuer === managerAddress) throw setupError('The manager must be a different account from the issuer.', 'mint_setup_manager_is_issuer')
    }
    // words that ran together: tried only against the issuer address, so a wrong split can never mint from another wallet
    let tries = [words]
    if (expectedIssuer && (count !== 24 && count !== 25 || words.split(' ').some(w => !wordSet().has(w)))) {
      const guesses = unjoinedPhrases(words)
      const exact = guesses.filter(g => g.split(' ').length === 25).map(g => { try { return algosdk.mnemonicToSecretKey(g) } catch { return null } })
        .find(a => a && a.addr.toString() === expectedIssuer)
      if (exact) {
        fixedIssuer = { address: expectedIssuer, sign: txn => txn.signTxn(exact.sk), manager: managerAddress }
        tries = null
      } else {
        const twentyFours = guesses.filter(g => g.split(' ').length === 24)
        if (twentyFours.length && count !== 24) tries = twentyFours.slice(0, 4)   // each miss costs ~1 s
        else if (twentyFours.length) tries = [words, ...twentyFours.filter(g => g !== words).slice(0, 3)]
      }
    }
    const firstCount = tries ? tries[0].split(' ').length : 0
    if (!tries) {
      // read from words that had run together
    } else if (count === 25) {
      let account
      try { account = algosdk.mnemonicToSecretKey(words) } catch { throw setupError('The issuer key could not be read.', 'mint_setup_issuer_key_unreadable') }
      const address = account.addr.toString()
      if (address === managerAddress) throw setupError('The manager must be a different account from the issuer.', 'mint_setup_manager_is_issuer')
      if (expectedIssuer && address !== expectedIssuer) throw setupError('The issuer key is for a different wallet than the issuer address.', 'mint_setup_issuer_key_not_this_address')
      fixedIssuer = { address, sign: txn => txn.signTxn(account.sk), manager: managerAddress }
    } else if (firstCount === 24) {
      // a newer wallet's 24-word phrase (BIP-39): it's read only for the wallet named by its address, so a phrase
      // can never quietly mint from some other account it happens to give
      if (!expectedIssuer) throw setupError('A 24-word issuer key needs the issuer wallet\'s address too.', 'mint_setup_24_words_need_issuer_address')
      const target = expectedIssuer
      let reading = null
      fixedIssuer = async () => {
        reading ??= (async () => {
          let signer = null, problem = null
          try {
            const phrase = await import('../../scripts/phrase.ts')
            for (const t of tries) if ((signer = await phrase.fromTwentyFour(t, target))) break
            // why not, by name only: a typo, words that fail their own check, or a valid phrase for another wallet
            if (!signer && count === 24 && !phrase.seedFromTwentyFour(words)) problem = phrase.twentyFourProblem(words)
          } catch { signer = null }
          if (!signer || signer.addr !== target) {
            reading = null
            if (count !== 24) throw Object.assign(setupError('The issuer key must be 25 words (or 24 for a newer wallet).', 'mint_setup_issuer_key_not_25_words'), { wordCount: count })
            if (problem === 'unknown_word') throw setupError('A word of the 24 is not in the standard word list.', 'mint_setup_issuer_key_unknown_word')
            if (problem === 'checksum') throw setupError('The 24 words fail their own check (a word is wrong or out of place).', 'mint_setup_issuer_key_checksum')
            throw setupError('The 24 words don\'t give the issuer address.', 'mint_setup_issuer_key_not_this_address')
          }
          return { address: target, sign: txn => signer.sign(txn), manager: managerAddress }
        })()
        return reading
      }
    } else {
      throw Object.assign(setupError('The issuer key must be 25 words (or 24 for a newer wallet).', 'mint_setup_issuer_key_not_25_words'), { wordCount: words ? count : 0 })
    }
  }

  async function issuer() {
    if (typeof fixedIssuer === 'function') fixedIssuer = await fixedIssuer()
    if (fixedIssuer) { issuerAddress = fixedIssuer.address; return fixedIssuer }
    const fresh = algosdk.generateAccount(), manager = algosdk.generateAccount()
    // the manager is a separate address (on MainNet, Mark's offline key); here its key is simply not kept
    await db.query(`INSERT INTO starprint_issuer (network, secret, manager_address) VALUES ($1, $2, $3)
      ON CONFLICT (network) DO NOTHING`, [net.network, Buffer.from(fresh.sk), manager.addr.toString()])
    const { rows: [row] } = await db.query('SELECT secret, manager_address FROM starprint_issuer WHERE network = $1', [net.network])
    const sk = new Uint8Array(row.secret)
    issuerAddress = algosdk.encodeAddress(sk.slice(32))
    return { address: issuerAddress, sign: txn => txn.signTxn(sk), manager: row.manager_address }
  }

  /** Where the issuer stands: its address (to fund from the TestNet faucet) and balance. */
  /** The issuer's ALGO beyond what it must keep (its minimum balance), in microALGO; null if the node didn't answer. */
  async function spendable(address) { return (await purse(address))?.free ?? null }
  /** The same with all it has. (Without its assets: everything it ever made is on that list, which grows with each mint.) */
  async function purse(address) {
    try {
      const a = await algod.accountInformation(address).exclude('all').do()
      return { all: Number(a.amount), free: Number(a.amount) - Number(a.minBalance ?? 0) }
    } catch { return null }
  }

  async function info() {
    const { address, manager } = await issuer()
    const { all = null, free = null } = await purse(address) ?? {}       // (null: the node didn't answer)
    return { network: net.network, issuer: address, manager, balanceAlgo: all == null ? null : all / 1e6, spendableAlgo: free == null ? null : free / 1e6,
      lowBalance: free == null ? null : free / 1e6 < lowBalanceAlgo, dailyCap, monthlyBudgetAlgo }
  }

  const view = row => row && ({
    companionId: row.companion_id, serial: Number(row.serial), status: row.status,
    assetId: row.asset_id == null ? null : Number(row.asset_id), txid: row.txid,
    explorer: row.asset_id == null ? null : net.explorer(row.asset_id), publicName: row.public_name,
    ...(row.status === 'awaiting_fee' ? { fee: { network: net.network, receiver: mainnet ? VAULT_ADDRESS : issuerAddress, burnsCozmc: mainnet, amountMicro: feeMicro, note: kindFeeNote(row.mint_ref) } } : {}),
    feeTxid: row.fee_txid ?? null,
    ...(row.status === 'awaiting_fee' && row.found_fee ? { feeFound: row.found_fee } : {}),
    delivery: row.status !== 'confirmed' ? null : { status: row.delivery_status ?? 'awaiting_optin', txid: row.delivery_txid ?? null },
  })
  let issuerAddress = null

  async function list(wallet) {
    await issuer()
    const { rows } = await db.query(`SELECT * FROM ${T} WHERE network = $1 AND wallet_address = $2 ORDER BY serial`, [net.network, wallet])
    // awaiting its fee: has the player already paid it, perhaps on another device? Then the page finishes the mint
    // with that payment instead of asking for a second one
    const look = async r => r.status === 'submitted' ? settle(r) : r.status === 'awaiting_fee' ? { ...r, found_fee: await findFee(r, issuerAddress) } : r
    return { network: net.network, ...(kind.weekly ? { nextMintAt: nextMintAt(rows) } : {}), mints: await Promise.all(rows.map(async r => view(await look(r)))) }
  }

  /** Has this transaction confirmed? From the node while it remembers it, otherwise from the indexer. null: not that they
      know; unknown: the indexer was asked and didn't answer. */
  async function confirmation(txid) {
    try {
      const p = await algod.pendingTransactionInformation(txid).do()
      if (Number(p.confirmedRound ?? 0) > 0) return { round: Number(p.confirmedRound), assetId: Number(p.assetIndex) }
      if (p.poolError) return { failed: p.poolError }
      return null
    } catch { /* gone from the node's memory: ask the indexer */ }
    try {
      const t = (await indexer.lookupTransactionByID(txid).do()).transaction
      if (t?.confirmedRound) return { round: Number(t.confirmedRound), assetId: Number(t.createdAssetIndex) }
    } catch (error) { if (!isMissing(error)) return { unknown: true } }
    return null
  }

  /** A transaction whose window (up to its last valid round) has closed: did it ever confirm? Only the indexer can say, and
      only in an answer from past that window (each answer says how far the indexer had read):
      - confirmed: it has the transaction (with round and assetId)
      - never: it has read past the window and doesn't have it, so it can't confirm any more
      - unknown: no answer, a refusal, or an indexer that is still behind. Never taken for "never". */
  async function neverConfirmed(txid, lastValid) {
    let page
    try { page = await indexer.searchForTransactions().txid(txid).do() } catch { return { state: 'unknown' } }
    const t = (page?.transactions ?? []).find(x => x.id === txid)
    if (t?.confirmedRound) return { state: 'confirmed', round: Number(t.confirmedRound), assetId: Number(t.createdAssetIndex) }
    return { state: !t && Number(page?.currentRound) > Number(lastValid) ? 'never' : 'unknown' }
  }

  /** The node's last round, or null if it didn't answer. */
  async function lastRound() {
    try { return Number((await algod.status().do()).lastRound) } catch { return null }
  }

  /** The fee payment, as the chain records it: confirmed, from this wallet, enough, with this mint's note, to
      the issuer (TestNet) or to the Pact Vault in a group that burns COZMC in the Bonfire (MainNet).
      null: not found yet, or not known yet. From the node while it remembers it, otherwise the indexer. */
  async function feePaid(txid, row, receiver) {
    let t = null
    try {
      const p = await algod.pendingTransactionInformation(txid).do()
      if (Number(p.confirmedRound ?? 0) > 0) {
        const x = p.txn.txn
        t = { id: txid, type: x.type, sender: String(x.sender), receiver: String(x.payment?.receiver ?? ''), amount: Number(x.payment?.amount ?? 0), note: x.note,
          group: x.group ? Buffer.from(x.group).toString('base64') : null, round: Number(p.confirmedRound) }
      }
    } catch { /* gone from the node's memory: ask the indexer */ }
    if (!t) {
      try {
        const x = (await indexer.lookupTransactionByID(txid).do()).transaction
        if (x?.confirmedRound) t = { id: txid, type: x.txType, sender: String(x.sender), receiver: String(x.paymentTransaction?.receiver ?? ''), amount: Number(x.paymentTransaction?.amount ?? 0), note: x.note,
          group: x.group ? Buffer.from(x.group).toString('base64') : null, round: Number(x.confirmedRound) }
      } catch { /* not found yet */ }
    }
    if (!t) return null
    const note = t.note ? new TextDecoder().decode(t.note) : ''
    const paid = t.type === 'pay' && t.sender === row.wallet_address && t.receiver === (mainnet ? VAULT_ADDRESS : receiver)
      && t.amount >= feeMicro && note === kindFeeNote(row.mint_ref)
    if (!paid || !mainnet) return paid
    return burnedInGroup(t, row.wallet_address)
  }

  /** The fee for this mint, found on chain by its note, for a player who paid on another device (or whose page
      lost the payment's id): the first confirmed payment from this wallet with this mint's note that passes every
      check feePaid makes. null if there's none yet; undefined if nobody can say (the indexer didn't answer, or not enough
      to check a payment that is there; or, asked before a price is offered, it has fallen far behind). Only reads. */
  async function findFee(row, receiver, { offering = false } = {}) {
    let page
    try {
      page = await indexer.searchForTransactions().address(row.wallet_address).addressRole('sender').txType('pay')
        .notePrefix(new TextEncoder().encode(kindFeeNote(row.mint_ref))).do()
    } catch { return undefined }
    let none = null
    for (const x of page?.transactions ?? []) {
      const id = x?.id
      if (typeof id !== 'string' || !x.confirmedRound) continue
      const paid = await feePaid(id, row, receiver)
      if (paid) return id
      if (paid === null) none = undefined
    }
    if (offering && page?.currentRound != null && (await lastRound() ?? 0) - Number(page.currentRound) > INDEXER_LAG_ROUNDS) none = undefined
    return none
  }

  /** MainNet: the fee's group also sent COZMC from the player to the Bonfire. null: not known. The indexer is often a block
      behind the node, so its answer says that there's no burn only if it has that block: if it holds the payment itself. */
  async function burnedInGroup(t, wallet) {
    if (!t.group) return false
    let page
    try { page = await indexer.searchForTransactions().address(wallet).round(t.round).do() } catch { return null }
    const inBlock = page?.transactions ?? []
    const burned = inBlock.some(x => x.group && Buffer.from(x.group).toString('base64') === t.group
      && x.txType === 'axfer' && String(x.sender) === wallet && Number(x.assetTransferTransaction?.assetId) === COZMC_ASA
      && String(x.assetTransferTransaction?.receiver) === BONFIRE_ADDRESS && Number(x.assetTransferTransaction?.amount ?? 0) > 0)
    return burned || (inBlock.some(x => x.id === t.id) ? false : null)
  }

  async function markConfirmed(row, c) {
    const { rows: [done] } = await db.query(`UPDATE ${T} SET status = 'confirmed', asset_id = $3, confirmed_round = $4,
      signed_txn = NULL, updated_at = now() WHERE network = $1 AND companion_id = $2 RETURNING *`, [net.network, row.companion_id, c.assetId, c.round])
    return done
  }

  /** A submitted mint: confirmed, still pending, or proved never to have confirmed (then it may be signed again). While
      nothing can say which, it stays as it is: signing again on a missing answer could make a second asset. */
  async function settle(row) {
    const c = await confirmation(row.txid)
    if (c?.assetId) return markConfirmed(row, c)
    const round = await lastRound()
    if (round == null) return row                                 // no answer: nothing is known
    if (round <= Number(row.last_valid)) {
      if (row.signed_txn) { try { await algod.sendRawTransaction(new Uint8Array(row.signed_txn)).do() } catch { /* already in the pool, or confirmed */ } }
      return row
    }
    if (c?.unknown) return row
    const past = await neverConfirmed(row.txid, row.last_valid)
    if (past.state === 'confirmed' && past.assetId) return markConfirmed(row, past)
    if (past.state !== 'never') return row
    // its window has closed and it isn't on chain: it never can be now, so a fresh one is safe
    const { rows: [back] } = await db.query(`UPDATE ${T} SET status = 'queued', txid = NULL, signed_txn = NULL,
      updated_at = now() WHERE network = $1 AND companion_id = $2 AND status = 'submitted' AND txid = $3 RETURNING *`, [net.network, row.companion_id, row.txid])
    return back ?? row
  }

  /** Mint (or keep minting) this wallet's Starprint (or, for player cards, its card snapshot). Safe to call any number of times, at once. */
  async function mint(wallet, companionId, { publicName = null, feeTxid = null, ...extra } = {}) {
    if (typeof companionId !== 'string' || !companionId) throw new CozmlingRequestError('invalid_companion', 400)
    const { address, sign, manager } = await issuer()
    let row = await transaction(db, async client => {
      await lockFor(client, `${kind.id}-mint:${net.network}:${companionId}`, { idle: 15_000 })   // (longer: for a new one it asks the node what the account has)
      const { rows: [existing] } = await client.query(`SELECT * FROM ${T} WHERE network = $1 AND companion_id = $2 FOR UPDATE`, [net.network, companionId])
      if (existing) {
        if (existing.wallet_address !== wallet) throw new CozmlingRequestError('companion_missing', 404)
        // still waiting for its fee, and no payment handed in with this request: a kind may update it (a card's stats)
        if (existing.status === 'awaiting_fee' && kind.refresh && !feeTxid) return (await kind.refresh(client, existing, { publicName, ...extra })) ?? existing
        return existing
      }
      const prepared = await kind.prepare(client, wallet, companionId, { publicName, ...extra, network: net.network })
      if (kind.weekly) await mustBeAWeekSinceLast(client, kind, wallet, net.network)
      const { rows: [{ today }] } = await client.query(`SELECT count(*)::int AS today FROM ${T}
        WHERE network = $1 AND status <> 'awaiting_fee' AND created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`, [net.network])
      if (today >= dailyCap) throw new CozmlingRequestError('daily_cap_reached', 429)
      if (monthlyBudgetAlgo != null) {
        const { rows: [{ month }] } = await client.query(`SELECT count(*)::int AS month FROM ${T}
          WHERE network = $1 AND status <> 'awaiting_fee' AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`, [net.network])
        if ((month + 1) * ISSUER_COST_MICRO / 1e6 > monthlyBudgetAlgo) throw new CozmlingRequestError('monthly_budget_reached', 429)
      }
      // before the player is asked to pay: can the issuer afford this mint and its delivery right now?
      const free = await spendable(address)
      if (free == null || free < ISSUER_COST_MICRO) throw new CozmlingRequestError('issuer_low', 503)
      const { rows: [made] } = await client.query(`INSERT INTO ${T} (network, companion_id, wallet_address, mint_ref, status, public_name, traits)
        VALUES ($1, $2, $3, $4, $7, $5, $6) RETURNING *`, [net.network, companionId, wallet, randomBytes(12).toString('hex'), prepared.publicName ?? null, prepared.traits, feeMicro > 0 ? 'awaiting_fee' : 'queued'])
      return made
    })

    if (row.status === 'awaiting_fee') {
      // no payment named: it may already be on chain (paid on another device), found by this mint's note
      if (typeof feeTxid !== 'string' || !/^[A-Z2-7]{52}$/.test(feeTxid)) feeTxid = await findFee(row, address, { offering: true })
      if (feeTxid === undefined) throw new CozmlingRequestError('fee_pending', 409)     // nobody can say whether it's paid: never ask for a payment then
      if (!feeTxid) {
        if (kind.weekly) await mustBeAWeekSinceLast(db, kind, row.wallet_address, row.network)   // the last check before the player is asked to pay
        return view(row)
      }
      const paid = await feePaid(feeTxid, row, address)
      if (paid === null) throw new CozmlingRequestError('fee_pending', 409)
      if (!paid) throw new CozmlingRequestError('fee_invalid', 402)
      try {
        const { rows: [next] } = await db.query(`UPDATE ${T} SET status = 'queued', fee_txid = $3, updated_at = now()${kind.weekly ? ', created_at = now()' : ''}
          WHERE network = $1 AND companion_id = $2 AND status = 'awaiting_fee' RETURNING *`, [net.network, companionId, feeTxid])
        row = next ?? (await db.query(`SELECT * FROM ${T} WHERE network = $1 AND companion_id = $2`, [net.network, companionId])).rows[0]
      } catch (error) {
        if (error?.code === '23505') throw new CozmlingRequestError('fee_invalid', 402)   // that payment already paid for a mint
        throw error
      }
    }
    if (row.status === 'submitted') row = await settle(row)
    if (row.status !== 'queued') return view(row)

    // sign, and save the signed transaction before sending it
    const params = await algod.getTransactionParams().do()
    params.lastValid = BigInt(params.firstValid) + BigInt(VALID_ROUNDS)
    const txn = algosdk.makeAssetCreateTxnWithSuggestedParamsFromObject({
      ...assetFields({ serial: row.serial, origin, manager, issuer: address, mintRef: row.mint_ref, kind, ...(kind.nameOf && { assetName: kind.nameOf(row) }), ...(kind.markOf && { mark: kind.markOf(row) }) }), suggestedParams: params,
    })
    const signed = await sign(txn), txid = txn.txID()
    const { rows: [claimed] } = await db.query(`UPDATE ${T} SET status = 'submitted', txid = $3, first_valid = $4, last_valid = $5,
      signed_txn = $6, updated_at = now() WHERE network = $1 AND companion_id = $2 AND status = 'queued' RETURNING *`,
      [net.network, companionId, txid, Number(params.firstValid), Number(params.lastValid), Buffer.from(signed)])
    if (!claimed) return view((await db.query(`SELECT * FROM ${T} WHERE network = $1 AND companion_id = $2`, [net.network, companionId])).rows[0])
    try {
      await algod.sendRawTransaction(signed).do()
    } catch (error) {
      const text = String(error?.message ?? error)
      if (/overspend|balance .* below min/i.test(text)) throw new CozmlingRequestError('issuer_unfunded', 503)
      return view(claimed)                    // a timeout or a dropped answer: the next call checks the chain
    }
    try {
      const done = await algosdk.waitForConfirmation(algod, txid, 6)
      return view(await markConfirmed(claimed, { round: Number(done.confirmedRound), assetId: Number(done.assetIndex) }))
    } catch {
      return view(claimed)                    // still on its way: the page asks again
    }
  }

  /** Send a minted asset to the wallet that owns it, once that wallet has opted in to the asset. Safe to call any number of
      times: while a transfer is on its way, the page keeps calling it until the asset has arrived. */
  async function deliver(wallet, companionId) {
    const { address, sign } = await issuer()
    const { rows: [row] } = await db.query(`SELECT * FROM ${T} WHERE network = $1 AND companion_id = $2`, [net.network, companionId])
    if (!row || row.wallet_address !== wallet) throw new CozmlingRequestError('companion_missing', 404)
    if (row.status !== 'confirmed') throw new CozmlingRequestError('not_minted', 409)
    const assetId = Number(row.asset_id)
    /** How many of it a wallet holds. null: it hasn't opted in; undefined: the node didn't answer, so it isn't known. */
    const holding = async who => { try { return Number((await algod.accountAssetInformation(who, assetId).do()).assetHolding?.amount ?? 0) } catch (error) { return isMissing(error) ? null : undefined } }
    const arrived = async () => view((await db.query(`UPDATE ${T} SET delivery_status = 'delivered', delivery_signed = NULL, updated_at = now() WHERE network = $1 AND companion_id = $2 RETURNING *`,
      [net.network, companionId])).rows[0])
    const sending = row.delivery_status === 'sending'
    // a transfer already sent: once it has confirmed the asset has arrived, wherever its owner has taken it since
    if (sending && (await confirmation(row.delivery_txid))?.round) return arrived()
    const held = await holding(wallet)
    if (held === 1) return row.delivery_status === 'delivered' ? view(row) : arrived()
    if (held === null) throw new CozmlingRequestError('not_opted_in', 409)            // the wallet hasn't opted in yet
    if (held === undefined) {                                                         // nor is it known whether it has
      if (sending) return view(row)
      throw new CozmlingRequestError('temporarily_unavailable', 503)
    }
    const round = Number((await algod.status().do()).lastRound)
    if (row.delivery_signed && round <= Number(row.delivery_last_valid)) {
      try { await algod.sendRawTransaction(new Uint8Array(row.delivery_signed)).do() } catch { /* already sent */ }
      return view(row)
    }
    if ((await holding(address)) !== 1) return view(row)                              // already on its way or gone
    const params = await algod.getTransactionParams().do()
    params.lastValid = BigInt(params.firstValid) + BigInt(VALID_ROUNDS)
    const txn = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: address, receiver: wallet, assetIndex: assetId, amount: 1, suggestedParams: params,
      note: new TextEncoder().encode(`${kind.note}:deliver:${row.mint_ref}`) })
    const signed = await sign(txn)
    // two requests at once (two tabs asking again): only the first one's transfer is saved and sent
    const { rows: [saved] } = await db.query(`UPDATE ${T} SET delivery_status = 'sending', delivery_txid = $3, delivery_last_valid = $4, delivery_signed = $5, updated_at = now()
      WHERE network = $1 AND companion_id = $2 AND delivery_txid IS NOT DISTINCT FROM $6 RETURNING *`, [net.network, companionId, txn.txID(), Number(params.lastValid), Buffer.from(signed), row.delivery_txid])
    if (!saved) return view((await db.query(`SELECT * FROM ${T} WHERE network = $1 AND companion_id = $2`, [net.network, companionId])).rows[0])
    try { await algod.sendRawTransaction(signed).do() } catch (error) {
      if (/overspend|balance .* below min/i.test(String(error?.message ?? error))) throw new CozmlingRequestError('issuer_unfunded', 503)
      return view(saved)
    }
    try { await algosdk.waitForConfirmation(algod, txn.txID(), 6) } catch { return view(saved) }
    return arrived()
  }

  const publicRecord = serial => findPublicRecord(db, serial, kind)
  /** The minting account and what signs for it, for the sale that sends what this service has made (zodiac-sale.mjs). */
  const signer = async () => { const { address, sign, manager } = await issuer(); return { address, sign, manager } }

  return { info, list, mint, deliver, publicRecord, signer, network: net.network }
}
