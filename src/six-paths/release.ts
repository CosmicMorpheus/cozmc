/* The Six Paths Guardian NFTs (SIX-PATHS.md, "Guardian NFT release").

   Six Algorand assets, one per Guardian, each with 100 interchangeable copies and no decimals. The COZMC team
   sends them by hand from the creator wallet. NFT Pal gives each asset's holders a Discord role, and any of the
   six roles opens the Guardian Lounge. A Guardian never opens the Lab's private channels: only the hand-given
   Lab Member role does.

   Until every asset ID below is filled in, the site keeps saying the NFTs are planned. Fill them in only after
   `npx tsx scripts/guardians.ts mint --network mainnet` has created them, from its output. */
import { SITE_URL } from '../config'
import m001 from './metadata/001.json'
import m002 from './metadata/002.json'
import m003 from './metadata/003.json'
import m004 from './metadata/004.json'
import m005 from './metadata/005.json'
import m006 from './metadata/006.json'
import { paths, slugs, type Guardian, type PathId } from './paths'

/** Each Guardian's MainNet asset ID, from the mint script's output. null until it's minted.
    Minted on MainNet 21 Dec 2026 by the creator wallet COZMC_NFTS (INPYEDP6NKE6T5ZO64FG2R3LSRXOD3BVJMHW4M5EVFIK7SRZEXDB64WLUE). */
export const guardianAssets: Readonly<Record<PathId, number | null>> = {
  starrunner: 3819248661,
  skywatcher: 3819248662,
  starsmith: 3819248663,
  'nebula-warden': 3819248664,
  beaconcaller: 3819248665,
  glitchbreaker: 3819248666,
}

/** All six are minted and their IDs filled in: the site describes the release instead of the plan. */
export const released = slugs.every(id => guardianAssets[id] != null)

/** Copies of each Guardian. Fixed for good once its asset exists. */
export const COPIES = 100
/** Where the metadata (ARC-3 JSON) and the original PNGs are served from: public/nft/six-paths/ in this repo.
    The asset's URL can never change, so cozmc.live must keep serving these files for as long as it exists. */
export const NFT_PATH = '/nft/six-paths/'
export const NFT_BASE = SITE_URL + NFT_PATH
export const COLLECTION = 'COZMC - The Six Paths'
export const assetLink = (id: number) => `https://allo.info/asset/${id}`

const originals: Record<string, typeof m001> = { '001': m001, '002': m002, '003': m003, '004': m004, '005': m005, '006': m006 }
/** The approved artwork's own metadata (original names), for its image and that image's integrity value. */
export const original = (p: Guardian) => originals[p.number]

/** The Guardian's ARC-3 metadata: the site's name in place of the original one, the same picture and integrity. */
export function guardianMetadata(p: Guardian) {
  const art = original(p)
  return {
    name: assetName(p),
    description: p.story,
    image: NFT_BASE + art.image,
    image_integrity: art.image_integrity,
    image_mimetype: art.image_mimetype,
    external_url: SITE_URL + '/' + p.lab,
    decimals: 0,
    unitName: unitName(p),
    properties: {
      Collection: COLLECTION,
      Guardian: p.title,
      Path: art.properties.Path,
      Accent: art.properties.Accent,
      Motif: art.properties.Motif,
      Copies: COPIES,
    },
  }
}

/** The metadata file's exact text. Its SHA-256 goes into the asset as the metadata hash, so never reformat it. */
export const metadataText = (p: Guardian) => JSON.stringify(guardianMetadata(p), null, 2) + '\n'
export const metadataFile = (p: Guardian) => p.number + '.json'

export const unitName = (p: Guardian) => 'COZMC' + p.number
export const assetName = (p: Guardian) => `COZMC ${p.number} - ${p.title}`
export const assetUrl = (p: Guardian) => NFT_BASE + metadataFile(p) + '#arc3'

/** Algorand's byte limits for an asset's unit name, name and URL. */
export const LIMITS = { unitName: 8, assetName: 32, url: 96 } as const

/** Everything the creator wallet's asset-creation transaction says, apart from the sender and the metadata hash. */
export function assetParams(p: Guardian) {
  return { total: COPIES, decimals: 0, defaultFrozen: false, unitName: unitName(p), assetName: assetName(p), assetURL: assetUrl(p) }
}

/** The released Guardians, with their asset IDs, in the site's order. Empty until the release. */
export const releasedGuardians = () => released ? paths.map(p => ({ guardian: p, assetId: guardianAssets[p.id] as number })) : []
