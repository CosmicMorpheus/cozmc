import type { Config, Context } from '@netlify/functions'
import { response } from '../cozmling/http.mjs'
import { findPublicRecord } from '../cozmling/mint.mjs'
import { CARD_KIND, cardMetadata } from '../cozmling/card-mint.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

export const config: Config = { path: '/api/card-meta/:serial' }

/** A minted player card's public description (ARC-3 JSON), as its asset's URL points to. Like a Starprint's, it stays
    readable when minting is switched off or paused: an asset's URL is fixed forever. */
export default async function cardMeta(_request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const serial = Number(context.params?.serial)
    if (!Number.isSafeInteger(serial) || serial < 1) return response({ error: 'not_found' }, 404)
    const db = await previewPool(accountConfig)
    const row = await findPublicRecord(db, serial, CARD_KIND)
    if (!row) return response({ error: 'not_found' }, 404)
    return response(cardMetadata(row, accountConfig.origin), 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
