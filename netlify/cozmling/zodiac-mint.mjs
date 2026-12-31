/* Zodiac limited editions (Dec 2026; docs/zodiac-editions-plan.md): the twelve Zodiac artworks of the gallery's
   Zodiac - Starprints collection, sold as numbered copies. Mark's calls, 31 Dec 2026:
   - 100 copies of each sign, each its own one-of-one asset, "Zodiac Aries #7" (unit ZODIAC).
   - 20 ALGO a copy, paid straight to the team's wallet (the service's payTo, mint-runtime.mjs), not burned.
   - One copy of each sign per wallet.
   - The NFTs credit "Art From SOL". Their own issuer wallet, apart from Starprints and player cards.

   How a sale runs, on the shared engine (mint.mjs):
   1. The buyer picks a sign: prepare() checks the wallet has none of that sign yet and that copies are left, counting
      sold copies and copies held for a payment in the last HOLD_MINUTES, under the sign's own lock (so two buyers of
      the last copy can't both be offered it). The buyer pays 20 ALGO with the mint's note.
   2. The payment is accepted: claim() gives the copy the sign's next number, again under the sign's lock. A payment
      that arrives once the sign has sold out (its hold ran out and others bought the rest), or for a sign the wallet
      already has, is kept as 'refund_due': nothing is minted and the team refunds it by hand. The database itself
      allows each number once per sign, numbers 1 to 100 only, and one paid copy of each sign per wallet.
   3. The engine mints the copy and sends it once the wallet has opted in, as for Starprints.
   The picture is the gallery's own largest file of the artwork (never changed: GALLERY.md), served for the NFTs under a
   neutral address, /nft/zodiac/<sign>.webp (an identical copy: tests check the bytes), with its SHA-256 in the
   metadata. Once a sign's picture is pinned on IPFS, its CID in zodiac-ipfs.json makes the metadata's image
   ipfs://<CID>; MainNet sales don't start until all twelve are there (zodiac-ipfs.json, zodiacIpfsMissing). */
import { CozmlingRequestError } from './http.mjs'
import catalog from '../../public/holo/zodiac-starprints/catalog.json'
import ipfs from './zodiac-ipfs.json'

export const ZODIAC_SUPPLY = 100
export const ZODIAC_PRICE_MICRO = 20_000_000
export const ZODIAC_CREDIT = 'Art From SOL'
/** How long a buyer who was offered a copy has to pay for it before it may be offered to someone else. */
export const HOLD_MINUTES = 60   // longer than a payment can wait to confirm (about 1000 rounds, some 47 minutes)
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const SOLD = "('queued', 'submitted', 'confirmed')"

/** The twelve artworks, Aries to Pisces, from the Holo Studio's catalog (the same pictures, titles and order as the gallery). */
export const ZODIAC_SIGNS = catalog.artworks.map(a => {
  const largest = [...a.variants].sort((x, y) => y.width - x.width)[0]
  return { sign: a.sign, title: a.title, artworkId: a.id, image: `/nft/zodiac/${a.sign}.webp`, galleryImage: largest.src, width: largest.width,
    sha256: largest.sha256, cid: typeof ipfs[a.sign] === 'string' && ipfs[a.sign] ? ipfs[a.sign] : null }
})
/** The signs whose picture has no IPFS CID yet (MainNet sales need none missing). */
export const zodiacIpfsMissing = () => ZODIAC_SIGNS.filter(s => !s.cid).map(s => s.sign)
const BY_SIGN = new Map(ZODIAC_SIGNS.map(s => [s.sign, s]))
/** "Aries" */
export const signName = sign => sign.charAt(0).toUpperCase() + sign.slice(1)

/** How many copies of each sign are sold (or being minted) on this network: { aries: 3, ... }, every sign named. */
export async function zodiacSold(db, network) {
  const { rows } = await db.query(`SELECT traits->>'sign' AS sign, count(*)::int AS n FROM zodiac_mints
    WHERE network = $1 AND status IN ${SOLD} GROUP BY 1`, [network])
  const sold = Object.fromEntries(ZODIAC_SIGNS.map(s => [s.sign, 0]))
  for (const r of rows) if (r.sign in sold) sold[r.sign] = r.n
  return sold
}

const lockSign = (client, network, sign) => client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`zodiac-sign:${network}:${sign}`])

/** Copies of this sign sold, plus those held for a payment right now (other than `except`). */
async function taken(client, network, sign, except = null) {
  const { rows: [{ n }] } = await client.query(`SELECT count(*)::int AS n FROM zodiac_mints WHERE network = $1 AND traits->>'sign' = $2
    AND (status IN ${SOLD} OR (status = 'awaiting_fee' AND updated_at > now() - make_interval(mins => $3)))
    AND companion_id IS DISTINCT FROM $4`, [network, sign, HOLD_MINUTES, except])
  return n
}

async function ownsSign(client, network, wallet, sign) {
  const { rows } = await client.query(`SELECT 1 FROM zodiac_mints WHERE network = $1 AND wallet_address = $2 AND traits->>'sign' = $3
    AND status IN ${SOLD} LIMIT 1`, [network, wallet, sign])
  return rows.length > 0
}

export const ZODIAC_KIND = {
  id: 'zodiac', table: 'zodiac_mints', unit: 'ZODIAC', label: 'Zodiac', note: 'cozmc:zodiac:v1', metaPath: 'zodiac-meta', weekly: false,
  async prepare(client, wallet, id, { sign, network }) {
    if (typeof id !== 'string' || !UUID.test(id)) throw new CozmlingRequestError('invalid_companion', 400)
    const art = typeof sign === 'string' ? BY_SIGN.get(sign) : null
    if (!art) throw new CozmlingRequestError('invalid_sign', 400)
    await lockSign(client, network, art.sign)
    if (await ownsSign(client, network, wallet, art.sign)) throw new CozmlingRequestError('zodiac_owned', 409)
    // one copy of a sign waiting for its payment per wallet: the page carries on with it
    const { rows: waiting } = await client.query(`SELECT 1 FROM zodiac_mints WHERE network = $1 AND wallet_address = $2
      AND traits->>'sign' = $3 AND status = 'awaiting_fee' LIMIT 1`, [network, wallet, art.sign])
    if (waiting.length) throw new CozmlingRequestError('zodiac_pending', 409)
    if (await taken(client, network, art.sign) >= ZODIAC_SUPPLY) throw new CozmlingRequestError('sold_out', 409)
    return { traits: { sign: art.sign, title: art.title, artworkId: art.artworkId, supply: ZODIAC_SUPPLY }, publicName: null }
  },
  /** Still waiting for its payment, and asked for again: its hold starts over if a copy is still free for it. Never
      refuses: the buyer may already have paid (the engine looks for the payment next), so it only says whether a
      payment may still be asked for (offer: 'ok', 'sold_out' or 'owned'); the page doesn't ask for one otherwise. */
  async refresh(client, row) {
    const sign = row.traits?.sign
    await lockSign(client, row.network, sign)
    if (await ownsSign(client, row.network, row.wallet_address, sign)) return { ...row, offer: 'owned' }
    if (await taken(client, row.network, sign, row.companion_id) >= ZODIAC_SUPPLY) return { ...row, offer: 'sold_out' }
    const { rows: [next] } = await client.query(`UPDATE zodiac_mints SET updated_at = now() WHERE network = $1 AND companion_id = $2
      AND status = 'awaiting_fee' RETURNING *`, [row.network, row.companion_id])
    return { ...(next ?? row), offer: 'ok' }
  },
  /** Its payment is accepted: the sign's next number, or refund_due if none is left for it. */
  async claim(client, row) {
    const sign = row.traits?.sign
    await lockSign(client, row.network, sign)
    if (await ownsSign(client, row.network, row.wallet_address, sign)) return { status: 'refund_due' }
    const { rows: [{ last }] } = await client.query(`SELECT COALESCE(max((traits->>'edition')::int), 0) AS last FROM zodiac_mints
      WHERE network = $1 AND traits->>'sign' = $2 AND traits ? 'edition'`, [row.network, sign])
    if (last >= ZODIAC_SUPPLY) return { status: 'refund_due' }
    return { traits: { ...row.traits, edition: last + 1 } }
  },
  assetName: row => `Zodiac ${signName(row.traits.sign)} #${row.traits.edition}`,
  details: row => ({ sign: row.traits?.sign ?? null, title: row.traits?.title ?? null, edition: row.traits?.edition ?? null, offer: row.offer ?? null }),
}

/** The public description (ARC-3 JSON) of a Zodiac copy. */
export function zodiacMetadata(row, origin) {
  const t = row.traits ?? {}
  const art = BY_SIGN.get(t.sign)
  const main = row.network === 'mainnet'
  const name = `Zodiac ${signName(t.sign)} #${t.edition}`
  const supply = t.supply ?? ZODIAC_SUPPLY
  return {
    name,
    description: `${main ? '' : 'Minted on Algorand TestNet as a rehearsal; it has no value. '}${art.title}, the ${signName(t.sign)} artwork of`
      + ` the COZMC Zodiac - Starprints collection: copy ${t.edition} of ${supply}. ${ZODIAC_CREDIT}.`
      + ' This NFT is a numbered collectible copy of the artwork; the copyright in the artwork stays with the artist.',
    image: art.cid ? `ipfs://${art.cid}` : `${origin}${art.image}`,
    image_integrity: `sha256-${Buffer.from(art.sha256, 'hex').toString('base64')}`,
    image_mimetype: 'image/webp',
    external_url: `${origin}/#/community/gallery/zodiac-starprints`,
    properties: {
      // the traits wallets and marketplaces show as a list (ARC-16)
      traits: { Sign: signName(t.sign), Edition: `${t.edition} of ${supply}`, Supply: supply, Artist: ZODIAC_CREDIT },
      collection: 'Zodiac - Starprints',
      series: catalog.collection.series,
      sign: signName(t.sign),
      title: art.title,
      edition: t.edition,
      supply,
      artist: ZODIAC_CREDIT,
      ...(art.cid ? { image_https: `${origin}${art.image}` } : {}),
      network: main ? 'mainnet' : 'testnet',
    },
  }
}
