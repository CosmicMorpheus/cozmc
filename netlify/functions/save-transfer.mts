import type { Config } from '@netlify/functions'
import { getStore } from '@netlify/blobs'
import { FORMER_SITE_URLS, SITE_URL } from '../../src/config'
import { blobStore, transferHandler } from '../move/transfer.mjs'

export const config: Config = { path: '/api/save-transfer' }

/** Hands a browser's progress from cozmc.us to cozmc.live when the site moves (see netlify/move/transfer.mjs).
    Until SITE_URL is cozmc.live there is no former address, so every deposit is refused. */
let handle: ((request: Request) => Promise<Response>) | undefined
export default async function saveTransfer(request: Request) {
  try {
    handle ??= transferHandler({ store: blobStore(getStore('cozmc-move')), siteOrigin: SITE_URL, formerOrigins: FORMER_SITE_URLS })
    return await handle(request)
  } catch {
    return Response.json({ error: 'unavailable' }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
