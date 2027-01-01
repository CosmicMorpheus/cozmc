import type { Config, Context } from '@netlify/functions'
import { response } from '../cozmling/http.mjs'
import { holoMintFor } from '../cozmling/mint-runtime.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

export const config: Config = { path: '/api/holo-meta/:serial' }

/** The public description of a Holo card (ARC-3 JSON), as its asset's URL points to: from when it is made, and once it is sold in the look that was paid for. It stays readable when minting is switched off
    or paused: an asset's URL is fixed forever. */
export default async function holoMeta(_request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const serial = Number(context.params?.serial), card = Number.isSafeInteger(serial) && serial > 0 ? await holoMintFor(accountConfig, await previewPool(accountConfig)).cardOf(serial) : null
    if (!card) return response({ error: 'not_found' }, 404)
    return response(card, 200, { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=300' })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
