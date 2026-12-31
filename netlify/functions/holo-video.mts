import { getStore } from '@netlify/blobs'
import type { Config, Context } from '@netlify/functions'
import { drawMoving } from '../cozmling/holo-draw.mjs'
import { blobStore, mediaResponse } from '../cozmling/holo-media.mjs'
import { findLook } from '../cozmling/holo-mint.mjs'
import { response } from '../cozmling/http.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'

export const config: Config = { path: '/api/holo-video/:file' }

/* The video of a Holo look, <look>.mp4: drawn from its artwork and design the first time it is asked for, kept, and never changed (netlify/cozmling/holo-media.mjs). It answers also
   when minting is switched off or paused: sold cards name it. What the drawing needs (the card renderer, the artworks, the fonts and the native canvas) is shipped with this function
   (netlify.toml included_files). */
export default async function holoVideo(request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    // strong: what one function has just kept, the next must find
    const store = blobStore(getStore({ name: 'holo-looks', consistency: 'strong' }))
    return await mediaResponse({ request, file: context.params?.file, kind: 'video', db: await previewPool(accountConfig), store, find: findLook, draw: drawMoving })
  } catch (error) {
    console.error(`A Holo card's video could not be served: ${(error as Error)?.name ?? 'Error'}`)
    return response({ error: 'unavailable' }, 503)
  }
}
