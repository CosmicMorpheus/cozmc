import type { Config, Context } from '@netlify/functions'
import { response } from '../cozmling/http.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'
import { copyMetadata, findCopy } from '../cozmling/zodiac-mint.mjs'

export const config: Config = { path: '/api/zodiac-meta/:serial' }

/** The public description of a copy of the Zodiac editions (ARC-3 JSON), as its asset's URL points to: from when the copy is written down, so that a wallet that looks at once finds it. It
    stays readable when the sale is switched off or paused: an asset's URL is fixed forever. */
export default async function zodiacMeta(_request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const serial = Number(context.params?.serial)
    if (!Number.isSafeInteger(serial) || serial < 1) return response({ error: 'not_found' }, 404)
    const copy = await findCopy(await previewPool(accountConfig), serial)
    if (!copy) return response({ error: 'not_found' }, 404)
    return response(copyMetadata(copy, accountConfig.origin), 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
