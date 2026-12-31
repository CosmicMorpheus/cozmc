import type { Config, Context } from '@netlify/functions'
import { response } from '../cozmling/http.mjs'
import { findPublicRecord } from '../cozmling/mint.mjs'
import { ZODIAC_KIND, zodiacMetadata } from '../cozmling/zodiac-mint.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

export const config: Config = { path: '/api/zodiac-meta/:serial' }

/** A Zodiac copy's public description (ARC-3 JSON), as its asset's URL points to. Like a Starprint's, it stays
    readable when selling is switched off or paused: an asset's URL is fixed forever. */
export default async function zodiacMeta(_request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const serial = Number(context.params?.serial)
    if (!Number.isSafeInteger(serial) || serial < 1) return response({ error: 'not_found' }, 404)
    const db = await previewPool(accountConfig)
    const row = await findPublicRecord(db, serial, ZODIAC_KIND)
    if (!row?.traits?.edition) return response({ error: 'not_found' }, 404)
    return response(zodiacMetadata(row, accountConfig.origin), 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
