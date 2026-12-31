/* Carries a browser's saved progress from a former address of the site (cozmc.us) to the current one (cozmc.live).
   Browser storage belongs to one address, so the page on the old address packs it up (src/move/move.ts), leaves
   it here under a one-time code, and forwards to the new address with that code; the page there collects it.

   - deposit: only from a former address, at most MAX_BYTES, kept for LIFETIME_MS.
   - collect: only from the current address, once; the bundle is deleted as it is handed out.
   Only a hash of the secret part of the code is stored, so the stored keys can't be turned back into codes.
   Nothing here is a credential: game progress, settings and scores. Wallet connections are never sent. */
import { createHash, randomBytes } from 'node:crypto'

export const MAX_BYTES = 2 * 1024 * 1024
export const LIFETIME_MS = 30 * 60 * 1000
const TOKEN = /^(\d{13})\.([A-Za-z0-9_-]{32})$/
const STORES = ['companions', 'sources', 'events']

const json = (payload, status = 200) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } })
const keyFor = (expires, secret) => `${expires}.${createHash('sha256').update(secret).digest('hex')}`

/** A bundle as src/move/move.ts makes it: { version: 1, local: {key: text}, idb: {companions, sources, events, meta} }. */
export function validBundle(b) {
  if (!b || typeof b !== 'object' || b.version !== 1) return false
  if (!b.local || typeof b.local !== 'object' || Array.isArray(b.local)) return false
  if (!Object.entries(b.local).every(([k, v]) => k.startsWith('cozmc') && typeof v === 'string')) return false
  if (b.idb === null) return true
  if (!b.idb || typeof b.idb !== 'object') return false
  return STORES.every(s => Array.isArray(b.idb[s]) && b.idb[s].every(r => r && typeof r === 'object' && !Array.isArray(r))) &&
    Array.isArray(b.idb.meta) && b.idb.meta.every(e => Array.isArray(e) && e.length === 2 && typeof e[0] === 'string')
}

/** Netlify Blobs (or anything with the same four calls) as the store. */
export const blobStore = (store) => ({
  get: key => store.get(key),
  set: (key, text) => store.set(key, text),
  delete: key => store.delete(key),
  keys: async () => (await store.list()).blobs.map(b => b.key),
})

export function transferHandler({ store, siteOrigin, formerOrigins, now = Date.now }) {
  return async function handle(request) {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)
    const origin = request.headers.get('origin')
    if (!origin || origin !== new URL(request.url).origin) return json({ error: 'origin_not_allowed' }, 403)
    if ((request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') return json({ error: 'invalid_request' }, 400)
    const raw = await request.text()
    if (Buffer.byteLength(raw) > MAX_BYTES) return json({ error: 'too_large' }, 413)
    let body
    try { body = JSON.parse(raw) } catch { return json({ error: 'invalid_request' }, 400) }

    if (body?.action === 'deposit') {
      if (!formerOrigins.includes(origin)) return json({ error: 'origin_not_allowed' }, 403)
      if (!validBundle(body.bundle)) return json({ error: 'invalid_bundle' }, 400)
      // tidy up codes nobody collected (best effort: a failure here never blocks a move)
      try { await Promise.all((await store.keys()).filter(k => Number(k.split('.')[0]) < now()).map(k => store.delete(k))) } catch { /* next time */ }
      const secret = randomBytes(24).toString('base64url'), expires = now() + LIFETIME_MS
      await store.set(keyFor(expires, secret), JSON.stringify(body.bundle))
      return json({ token: `${expires}.${secret}` })
    }

    if (body?.action === 'collect') {
      if (origin !== siteOrigin) return json({ error: 'origin_not_allowed' }, 403)
      const m = TOKEN.exec(typeof body.token === 'string' ? body.token : '')
      if (!m) return json({ error: 'not_found' }, 404)
      const key = keyFor(m[1], m[2])
      if (Number(m[1]) < now()) { await store.delete(key).catch(() => {}); return json({ error: 'expired' }, 410) }
      const text = await store.get(key)
      if (text == null) return json({ error: 'not_found' }, 404)
      await store.delete(key)
      return json({ bundle: JSON.parse(text) })
    }

    return json({ error: 'invalid_request' }, 400)
  }
}
