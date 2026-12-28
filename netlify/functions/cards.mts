import type { Config, Context } from '@netlify/functions'
import { response } from '../cozmling/http.mjs'
import { listPublicRecords } from '../cozmling/mint.mjs'
import { CARD_KIND, publicCard } from '../cozmling/card-mint.mjs'
import { cardNetwork } from '../cozmling/mint-runtime.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

export const config: Config = { path: '/api/cards' }

const PAGE = 24

/* Every minted player card, newest first, for the Minted cards gallery (src/cards/MintedCards.tsx). Public and
   read-only: no wallet needed, and only what each card's NFT already shows (card-mint.mjs publicCard). Answers where
   player card minting is switched on (COZMC_CARD_MINT=1), for the network cards are minted on; it doesn't need the
   issuer's key, so it keeps answering when minting is paused.
   GET /api/cards              the newest 24
   GET /api/cards?before=<n>   the 24 before serial n */
export default async function cards(request: Request, context: Context) {
  try {
    if (request.method !== 'GET') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET' })
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig || !accountConfig.switches.cardMint) return response({ error: 'disabled' }, 404)
    const raw = new URL(request.url).searchParams.get('before')
    const before = raw == null ? null : Number(raw)
    if (before != null && !(/^\d{1,15}$/.test(raw ?? '') && Number.isSafeInteger(before) && before > 0)) return response({ error: 'invalid_request' }, 400)
    const network = cardNetwork(process.env)
    const db = await previewPool(accountConfig)
    const { rows, more } = await listPublicRecords(db, network, CARD_KIND, { before, limit: PAGE })
    const list = rows.map(publicCard)
    return response({ network, cards: list, next: more && list.length ? list[list.length - 1].serial : null }, 200,
      { 'Cache-Control': 'public, max-age=60', 'CDN-Cache-Control': 'public, max-age=60', Vary: 'Accept-Encoding' })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
