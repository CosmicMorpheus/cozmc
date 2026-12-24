/* Player card NFTs (Dec 2026): a snapshot of a player's card (src/tabs/Card.tsx) minted as a one-of-one Algorand asset
   by the COZMC issuer, the same way as Starprints (mint.mjs, which does all the signing, fees and delivery; the issuer
   is the Starprints' unless the card settings name their own, mint-runtime.mjs).

   - A card keeps changing (tier, scores, badges); an NFT never does. So each mint freezes the card as it stood at that
     moment, and a player can mint again later (after a new tier, say) to collect another edition: "Player Card #<serial>".
   - What's on it: everything the card shows (the founder's call, 24 Dec 2026): the name on the card (NFD or short
     address), tier, holding, holder rank, burned, daily streak, each game's best (marked on-chain or this browser) and
     badges earned. The page sends what it shows, once its chain data has loaded; the server checks its shape, that the
     tier matches the holding and the rank fits the holders, but doesn't read the chain itself, so the public
     description calls the stats a snapshot of the card, not independently verified.
   - One card waiting for its fee per wallet: pressing Mint again before paying refreshes that same card with the
     latest stats, rather than starting another. Once its payment is handed in, the snapshot is fixed.
   - One mint a week per wallet (the founder's call, 24 Dec 2026): a wallet can start a new card only 7 days after its
     last paid one. A card's created_at is set to the moment its fee is handed in (stampPaid), so the week runs from
     the payment, whenever the card was first taken. The check runs before the player is asked to pay (a new card, or
     an unpaid one that is pressed again); a fee already paid is always honoured, never refused.
   - Its own table (playercard_mints, the same columns as starprint_mints) and serials, unit COZCARD, notes
     cozmc:card:v1:..., its description at /api/card-meta/<serial> and picture at /api/card-image/<serial>.png. */
import { CozmlingRequestError } from './http.mjs'
import { TIERS, tierOf } from '../../src/lib/tiers'

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const GAME_ID = /^[a-z0-9-]{1,32}$/
export const MAX_GAMES = 16
const LIMIT = 1e15
/** A wallet may mint one player card a week: 7 days from its last paid one. */
export const CARD_MINT_INTERVAL_DAYS = 7
const INTERVAL_MS = CARD_MINT_INTERVAL_DAYS * 24 * 60 * 60 * 1000

/** When this wallet may next mint a card, from its mints (rows of playercard_mints), or null if it may now. Only paid
    mints count (anything but awaiting_fee), each from when its fee was handed in (created_at). */
export function nextCardMintAt(rows, now = new Date()) {
  const last = Math.max(-Infinity, ...rows.filter(r => r.status !== 'awaiting_fee').map(r => new Date(r.created_at).getTime()))
  const next = last + INTERVAL_MS
  return Number.isFinite(next) && next > now.getTime() ? new Date(next).toISOString() : null
}

/** Throws card_weekly (429, with nextMintAt) if this wallet minted a card in the last 7 days. */
async function mustBeAWeekSinceLast(client, wallet, network) {
  const { rows } = await client.query(`SELECT status, created_at FROM playercard_mints WHERE network = $1 AND wallet_address = $2
    AND status <> 'awaiting_fee' AND created_at > now() - make_interval(days => $3)`, [network, wallet, CARD_MINT_INTERVAL_DAYS])
  const nextMintAt = nextCardMintAt(rows)
  if (nextMintAt) throw new CozmlingRequestError('card_weekly', 429, { nextMintAt })
}

/** Characters a picture (an SVG, src/cards/image.ts) can't hold or shouldn't show: controls, line and paragraph
    separators, noncharacters and lone surrogates. A card name with one would break its NFT's picture for good. */
// eslint-disable-next-line no-control-regex
const UNSHOWABLE = /[\u0000-\u001f\u007f-\u009f\u2028\u2029\ufdd0-\ufdef\ufffe\uffff]|\p{Cs}|[\u{1fffe}\u{1ffff}\u{2fffe}\u{2ffff}\u{3fffe}\u{3ffff}\u{4fffe}\u{4ffff}\u{5fffe}\u{5ffff}\u{6fffe}\u{6ffff}\u{7fffe}\u{7ffff}\u{8fffe}\u{8ffff}\u{9fffe}\u{9ffff}\u{afffe}\u{affff}\u{bfffe}\u{bffff}\u{cfffe}\u{cffff}\u{dfffe}\u{dffff}\u{efffe}\u{effff}\u{ffffe}\u{fffff}\u{10fffe}\u{10ffff}]/gu

/** Printable text, trimmed and cut to `max` characters; null if nothing is left. */
function text(value, max) {
  if (typeof value !== 'string') return null
  const clean = value.replace(UNSHOWABLE, '').replace(/\s+/g, ' ').trim()
  return clean ? [...clean].slice(0, max).join('') : null
}
const count = (value, max = LIMIT) => (Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null)
const amount = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= LIMIT ? Math.round(value * 1e6) / 1e6 : null)

/** The card as the page sent it, checked and cut down to what goes on the NFT; throws card_invalid (400) otherwise. */
export function cardSnapshot(card, takenAt = new Date()) {
  const bad = () => { throw new CozmlingRequestError('card_invalid', 400) }
  if (!card || typeof card !== 'object' || Array.isArray(card)) bad()
  const name = text(card.name, 40) ?? bad()
  const holding = amount(card.holding) ?? bad()
  // the tier is the holding's, as everywhere on the site: from the holding the page used (an LP share can leave it a
  // hair under a tier's minimum, which rounding would push over)
  const tier = tierOf(card.holding)
  if (card.tier !== tier.id) bad()
  const rank = count(card.rank) ?? bad(), holders = count(card.holders) ?? bad()
  if (rank > holders) bad()
  const burned = amount(card.burned) ?? bad()
  const streak = count(card.streak, 100_000) ?? bad()
  const bestStreak = count(card.bestStreak ?? card.streak, 100_000) ?? bad()
  if (!Array.isArray(card.games) || card.games.length > MAX_GAMES) bad()
  const seen = new Set()
  const games = card.games.map(g => {
    if (!g || typeof g !== 'object' || typeof g.id !== 'string' || !GAME_ID.test(g.id) || seen.has(g.id)) bad()
    seen.add(g.id)
    return { id: g.id, title: text(g.title, 32) ?? bad(), best: count(g.best) ?? bad(), onChain: g.onChain === true && g.best > 0 }
  })
  const badges = card.badges && typeof card.badges === 'object' ? card.badges : bad()
  const total = count(badges.total, 1000) ?? bad(), earned = count(badges.earned, 1000) ?? bad()
  if (earned > total) bad()
  return { name, tier: tier.id, tierName: tier.name, tierNo: TIERS.indexOf(tier), holding, rank, holders, burned, streak, bestStreak,
    games, badges: { earned, total }, takenAt: takenAt.toISOString() }
}

export const CARD_KIND = {
  id: 'card', table: 'playercard_mints', unit: 'COZCARD', label: 'Player Card', note: 'cozmc:card:v1', metaPath: 'card-meta',
  async prepare(client, wallet, id, { card, network }) {
    if (typeof id !== 'string' || !UUID.test(id)) throw new CozmlingRequestError('invalid_companion', 400)
    const traits = cardSnapshot(card)
    // one card waiting for its fee per wallet and network (the page finds it in its list and carries on with it).
    // The wallet's own lock, so two first presses at once (two tabs) can't both start one
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`card-waiting:${network}:${wallet}`])
    const { rows: [waiting] } = await client.query(`SELECT companion_id FROM playercard_mints WHERE network = $1 AND wallet_address = $2
      AND status = 'awaiting_fee' LIMIT 1`, [network, wallet])
    if (waiting) throw new CozmlingRequestError('card_pending', 409)
    await mustBeAWeekSinceLast(client, wallet, network)
    return { traits, publicName: traits.name }
  },
  /** A card's week runs from when its fee is handed in: its created_at is set then (mint.mjs). */
  stampPaid: true,
  /** An unpaid card, about to be offered for payment: refused if the wallet minted another this week (one taken before
      the weekly limit, say). Never called once a fee is found or handed in. */
  async beforeFee(db, row) { await mustBeAWeekSinceLast(db, row.wallet_address, row.network) },
  /** For the page: when this wallet may mint its next card (null: now). */
  listed(rows) { return { nextMintAt: nextCardMintAt(rows) } },
  /** Still waiting for its fee: the card is taken again, with the stats the page shows now. */
  async refresh(client, row, { card }) {
    if (!card) return row
    const traits = cardSnapshot(card)
    const { rows: [next] } = await client.query(`UPDATE playercard_mints SET traits = $3, public_name = $4, updated_at = now()
      WHERE network = $1 AND companion_id = $2 AND status = 'awaiting_fee' RETURNING *`, [row.network, row.companion_id, traits, traits.name])
    return next ?? row
  },
}

/** The public description (ARC-3 JSON) of a minted player card: the card as it stood when it was taken. */
export function cardMetadata(row, origin) {
  const c = row.traits ?? {}
  const main = row.network === 'mainnet'
  const day = typeof c.takenAt === 'string' ? c.takenAt.slice(0, 10) : null
  return {
    name: `Player Card #${row.serial}`,
    description: `${main ? '' : 'Minted on Algorand TestNet as a rehearsal; it has no value. '}The COZMC player card of ${c.name ?? 'a player'}`
      + `, ${c.tierName ?? 'Stardust'} tier, as it stood${day ? ` on ${day}` : ''}. The stats are as the player's card showed them`
      + ' when it was minted: the site reads holding, rank and burns from Algorand, and badges, the streak and "this browser"'
      + ' bests from the player\'s browser. They are a snapshot, not independently verified.',
    image: `${origin}/api/card-image/${row.serial}.png`,
    image_mimetype: 'image/png',
    external_url: `${origin}/#/arcade/card`,
    properties: {
      serial: Number(row.serial),
      network: main ? 'mainnet' : 'testnet',
      edition: main ? 'MainNet' : 'TestNet rehearsal',
      player: c.name ?? null,
      tier: c.tierName ?? null,
      holding: c.holding ?? null,
      holder_rank: c.rank || null,
      holders: c.holders ?? null,
      burned: c.burned ?? null,
      daily_streak: c.streak ?? null,
      best_streak: c.bestStreak ?? null,
      badges: c.badges ? `${c.badges.earned}/${c.badges.total}` : null,
      bests: Object.fromEntries((c.games ?? []).map(g => [g.title, { score: g.best, source: g.best ? (g.onChain ? 'on-chain' : 'this browser') : null }])),
      taken_at: c.takenAt ?? null,
    },
  }
}
