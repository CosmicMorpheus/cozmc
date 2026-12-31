/* The copies of the Zodiac editions (docs/zodiac-sale.md): what a copy is, how the shared engine (mint.mjs) makes it, and
   what its public description says. Each of the twelve artworks has 100 numbered copies, and each copy is an NFT of its own, "Zodiac Aries #7". The sale
   (zodiac-sale.mjs) writes a copy down with its sign and number; the engine then makes it, once, and it waits with the minting wallet for its buyer.

   The picture is the gallery's largest file of the artwork as it was on 31 Dec 2026, at an address of its own: /nft/zodiac/<sign>.webp. It never changes again, whatever becomes of the gallery's: buyers have paid for
   this one. Its fingerprint stands in zodiac-pictures.json. Once it is pinned on IPFS its CID stands in zodiac-ipfs.json, and the description names it from there; on MainNet nothing is sold before all twelve are. */
import catalog from '../../public/holo/zodiac-starprints/catalog.json' with { type: 'json' }
import { copyName, NOTE, signName, SIGNS, UNIT } from '../../src/zodiac/purchase.mjs'
import { CozmlingRequestError } from './http.mjs'
import ipfs from './zodiac-ipfs.json' with { type: 'json' }
import pictures from './zodiac-pictures.json' with { type: 'json' }

/** The twelve artworks by sign, from the Holo Studio's list: the same pictures and titles as in the gallery. */
export const ARTWORKS = Object.fromEntries(SIGNS.map(sign => {
  const a = catalog.artworks.find(x => x.sign === sign)
  return [sign, { sign, title: a.title, artworkId: a.id, picture: `/nft/zodiac/${sign}.webp`, sha256: pictures[sign] }]
}))
/** An address on IPFS: version 0 or 1, as pinning services give them. */
const isCid = text => typeof text === 'string' && /^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{58,})$/.test(text)
/** The signs whose picture has no address on IPFS yet. */
export const notPinned = (pins = ipfs) => SIGNS.filter(sign => !isCid(pins[sign]))

/** What a copy keeps for good, from when it is written down. */
export const traitsOf = (sign, copy, { supply, credit }) => ({ sign, title: ARTWORKS[sign].title, artworkId: ARTWORKS[sign].artworkId, copy, supply, artist: credit })

/** The copies as the engine makes them. None is started from outside: the sale writes them down. */
export const ZODIAC_KIND = {
  id: 'zodiac', table: 'zodiac_mints', unit: UNIT, label: 'Zodiac', note: NOTE, metaPath: 'zodiac-meta', weekly: false,
  prepare() { throw new CozmlingRequestError('companion_missing', 404) },
  nameOf: row => copyName(row.sign, row.copy_number),
  markOf: row => `:${row.sign}:${row.copy_number}`,
}

/** A copy's record by its serial, on either network, or null. */
export async function findCopy(db, serial) {
  const { rows: [row] } = await db.query('SELECT serial, network, status, sign, copy_number, traits, asset_id FROM zodiac_mints WHERE serial = $1', [serial])
  return row ?? null
}

/** The public description of a copy (ARC-3), as Mark approved it on 31 Dec 2026: https://github.com/algorandfoundation/ARCs. */
export function copyMetadata({ network, sign, copy_number: copy, traits: { title, supply, artist } }, origin, pins = ipfs) {
  const art = ARTWORKS[sign], picture = `${origin}${art.picture}`, main = network === 'mainnet', pinned = isCid(pins[sign])
  return {
    name: copyName(sign, copy),
    description: `${main ? '' : 'Minted on Algorand TestNet as a rehearsal; it has no value. '}${title}, the ${signName(sign)} artwork of the COZMC Zodiac - Starprints collection: `
      + `copy ${copy} of ${supply}. Art by ${artist}. This NFT is a numbered collectible copy of the artwork; the copyright in the artwork stays with the artist.`,
    image: pinned ? `ipfs://${pins[sign]}` : picture,
    image_integrity: `sha256-${Buffer.from(art.sha256, 'hex').toString('base64')}`,
    image_mimetype: 'image/webp',
    external_url: `${origin}/#/community/gallery/zodiac-starprints`,
    properties: {
      // (as wallets and marketplaces list them: ARC-16)
      traits: { Sign: signName(sign), Edition: `${copy} of ${supply}`, Supply: supply, Artist: artist },
      collection: catalog.collection.name, series: catalog.collection.series, sign: signName(sign), title, edition: copy, supply, artist,
      ...(pinned && { image_https: picture }), network,
    },
  }
}
