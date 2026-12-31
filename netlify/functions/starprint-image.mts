import type { Config, Context } from '@netlify/functions'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { initWasm, Resvg } from '@resvg/resvg-wasm'
import { response } from '../cozmling/http.mjs'
import { findPublicRecord } from '../cozmling/mint.mjs'
import { previewPool, readConfig } from '../cozmling/runtime.mjs'
import { findStarprint } from '../cozmling/starprints.mjs'
import { IMAGE_FONT, IMAGE_SIZE, starprintImageSvg } from '../../src/starprints/image'

export const config: Config = { path: '/api/starprint-image/:file' }

/* A minted Starprint's image (its asset's description points here: mint.mjs publicMetadata): its own birth chart
   wheel as a PNG, drawn from the chart saved when it was made (src/starprints/image.tsx). A chart never changes, so
   the picture never does: it is cached for a year. Like the description, it stays readable when minting is off.
   The renderer (WebAssembly) and the font are files shipped with this function (netlify.toml included_files). */
const FILES = {
  wasm: '@resvg/resvg-wasm/index_bg.wasm',
  fonts: ['dejavu-fonts-ttf/ttf/DejaVuSans.ttf', 'dejavu-fonts-ttf/ttf/DejaVuSans-Bold.ttf'],
}
async function load(path: string): Promise<Buffer> {
  const tries = [() => createRequire(import.meta.url).resolve(path), () => join(process.cwd(), 'node_modules', path)]
  for (const where of tries) { try { return await readFile(where()) } catch { /* the next place */ } }
  throw new Error(`missing ${path}`)
}
let ready: Promise<Buffer[]> | null = null
const renderer = () => (ready ??= (async () => {
  await initWasm(await load(FILES.wasm))
  return Promise.all(FILES.fonts.map(load))
})().catch(error => { ready = null; throw error }))

export default async function starprintImage(_request: Request, context: Context) {
  try {
    const accountConfig = readConfig(context.deploy.context, process.env, context.site?.id)
    if (!accountConfig) return response({ error: 'disabled' }, 404)
    const hit = /^(\d{1,15})\.png$/.exec(String(context.params?.file ?? ''))
    const serial = hit ? Number(hit[1]) : NaN
    if (!Number.isSafeInteger(serial) || serial < 1) return response({ error: 'not_found' }, 404)
    const db = await previewPool(accountConfig)
    const row = await findPublicRecord(db, serial)
    const found = row ? await findStarprint(db, row.companion_id) : null
    if (!row || !found?.record?.chart) return response({ error: 'not_found' }, 404)
    const svg = starprintImageSvg(found.record, { serial, publicName: row.public_name ?? null })
    const fontBuffers = await renderer()
    const png = new Resvg(svg, { fitTo: { mode: 'width', value: IMAGE_SIZE }, font: { fontBuffers, defaultFontFamily: IMAGE_FONT, loadSystemFonts: false } }).render().asPng()
    return new Response(png, { status: 200, headers: {
      'Content-Type': 'image/png', 'Access-Control-Allow-Origin': '*',
      'Cache-Control': 'public, max-age=86400', 'Netlify-CDN-Cache-Control': 'public, max-age=31536000, immutable',
    } })
  } catch {
    return response({ error: 'unavailable' }, 503)
  }
}
