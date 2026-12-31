/* The pictures and videos of Holo looks (holo-mint.mjs): made once, the first time anyone asks for them, then kept in Netlify Blobs and never changed. They come from the artwork
   and the look alone (holo-draw.mjs); their address is the look's fingerprint.

   The table holo_media has a row for each file: its SHA-256 once it is made (a card's description gives it to wallets), and before that, when it was last tried. One request makes a file:
   the one that wrote last_try_at. The others wait for it, or are told to come back. No transaction is open while a card is drawn. A row that says "being made" after the longest a function
   may run belongs to one that died, and the next request takes over. After a failure the next try waits, longer each time, so that nobody can keep the server drawing.

   A kept file is stored under its own SHA-256, so one never replaces another. If one is ever lost it is drawn again, and used only if it comes out exactly the same: nothing else takes
   its place. */
import { createHash } from 'node:crypto'
import { response } from './http.mjs'

export const MEDIA = Object.freeze({
  image: Object.freeze({ ext: 'png', mime: 'image/png', path: '/api/holo-image', patience: 10_000 }),
  video: Object.freeze({ ext: 'mp4', mime: 'video/mp4', path: '/api/holo-video', patience: 25_000 }),
})
/** A function may run for 60 seconds: whoever has been drawing for longer than this has died. */
const DEAD_AFTER_SECONDS = 75
/** Seconds after which a file may be tried again: 30 after the first failure, twice as long after each, at most 50
    minutes, so that the hourly watch always may. */
const WAIT = `greatest(CASE WHEN holo_media.last_error IS NULL THEN ${DEAD_AFTER_SECONDS} ELSE 0 END, least(3000, 15 * 2 ^ least(holo_media.tries, 10)))`
const MAY_TRY = `(holo_media.last_try_at IS NULL OR holo_media.last_try_at < now() - make_interval(secs => ${WAIT}))`
/** What last_error says when a lost file came out different: only a person can decide what to do. */
const CHANGED = 'drawn again, it is not the picture it was'

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex')

/** Netlify Blobs (or anything with these two calls) as the place where the files are kept. */
export const blobStore = store => ({
  async get(key) { const bytes = await store.get(key, { type: 'arrayBuffer' }); return bytes ? Buffer.from(bytes) : null },
  set: (key, bytes) => store.set(key, bytes),
})
/** The address of a look's file: for good. */
export const mediaPath = (look, kind) => `${MEDIA[kind].path}/${look}.${MEDIA[kind].ext}`
/** Where a file is kept: under its look and its own checksum. */
export const mediaKey = (look, kind, hash) => `${look}/${hash}.${MEDIA[kind].ext}`

const rowOf = async (db, look, kind) => (await db.query('SELECT * FROM holo_media WHERE look = $1 AND kind = $2', [look, kind])).rows[0]
/** The checksums of the picture and the video of a look, as far as they have been made: { image, video }. */
export async function mediaHashes(db, look) {
  const { rows } = await db.query('SELECT kind, sha256 FROM holo_media WHERE look = $1 AND sha256 IS NOT NULL', [look])
  return Object.fromEntries(rows.map(r => [r.kind, r.sha256]))
}

/** The file as it was first made, or null if it isn't there (or isn't that file any more). */
async function kept(store, look, kind, row) {
  if (!row?.sha256) return null
  const bytes = await store.get(mediaKey(look, kind, row.sha256))
  return bytes && sha256(bytes) === row.sha256 ? bytes : null
}

/** Takes the making of a file on: its row, or null while another request is at it or the last failure is too recent. */
async function takeOn(db, look, kind) {
  const { rows: [row] } = await db.query(`INSERT INTO holo_media (look, kind, tries, last_try_at) VALUES ($1, $2, 1, now())
    ON CONFLICT (look, kind) DO UPDATE SET tries = holo_media.tries + 1, last_try_at = now(), last_error = NULL WHERE ${MAY_TRY} RETURNING *`, [look, kind])
  return row ?? null
}

/** Draws a file and keeps it. The first one ever made decides its checksum for good. */
async function make({ db, store, draw, found: { look, artwork, design }, kind, row }) {
  try {
    const bytes = await draw(artwork, design), hash = sha256(bytes)
    if (row.sha256 && row.sha256 !== hash) throw Error(CHANGED)
    await store.set(mediaKey(look, kind, hash), bytes)
    const { rows: [saved] } = await db.query(`UPDATE holo_media SET sha256 = $3, bytes = $4, made_at = coalesce(made_at, now()), last_error = NULL
      WHERE look = $1 AND kind = $2 AND (sha256 IS NULL OR sha256 = $3) RETURNING sha256`, [look, kind, hash, bytes.length])
    if (!saved) throw Error(CHANGED)                       // one that took over was faster, and got another picture
    return { bytes, sha256: hash }
  } catch (error) {
    const why = String(error?.message ?? error).slice(0, 200)
    console.error(`The ${kind} of the Holo look ${look} could not be made: ${why}`)
    await db.query('UPDATE holo_media SET last_error = $3 WHERE look = $1 AND kind = $2', [look, kind, why])
    return null
  }
}

const FOREVER = { 'Cache-Control': 'public, max-age=31536000, immutable', 'Netlify-CDN-Cache-Control': 'public, durable, max-age=31536000, immutable' }
const later = seconds => response({ error: 'not_ready' }, 503, { 'Retry-After': String(Math.max(1, Math.ceil(seconds))), 'Access-Control-Allow-Origin': '*' })

/** The part of a file a "Range" header asks for, as [from, to]; null for all of it; false if there is no such part. */
export function rangeOf(header, size) {
  const m = /^bytes=(\d{0,15})-(\d{0,15})$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const from = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), to = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1
  if (m[1] && m[2] && Number(m[2]) < from) return null     // not a range at all
  return from >= size || (!m[1] && Number(m[2]) === 0) ? false : [from, to]
}

/** A file, or the part of it that a player asked for (Safari plays a video only from a server that can do that). It is
    streamed: a reply sent whole may hold only 4.5 MB. */
function fileReply(request, kind, { bytes, sha256: hash }) {
  const etag = `"${hash}"`, headers = { ...FOREVER, 'Content-Type': MEDIA[kind].mime, 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes', 'X-Content-Type-Options': 'nosniff', ETag: etag }
  if (request.headers.get('if-none-match')?.split(',').some(t => t.trim().replace(/^W\//, '') === etag)) return new Response(null, { status: 304, headers })
  const ifRange = request.headers.get('if-range')
  const range = ifRange && ifRange !== etag ? null : rangeOf(request.headers.get('range'), bytes.length)
  // a part must never be kept by the network in the whole file's place
  const own = { 'Netlify-CDN-Cache-Control': 'no-store' }
  if (range === false) return new Response(null, { status: 416, headers: { ...headers, ...own, 'Cache-Control': 'no-store', 'Content-Range': `bytes */${bytes.length}` } })
  const [from, to] = range ?? [0, bytes.length - 1]
  if (range) Object.assign(headers, own, { 'Content-Range': `bytes ${from}-${to}/${bytes.length}` })
  headers['Content-Length'] = String(to - from + 1)
  let at = from
  const body = request.method === 'HEAD' ? null : new ReadableStream({ pull(out) {
    const next = Math.min(at + 64 * 1024, to + 1)
    out.enqueue(new Uint8Array(bytes.subarray(at, next)))
    if ((at = next) > to) out.close()
  } })
  return new Response(body, { status: range ? 206 : 200, headers })
}

/** Answers GET /api/holo-image/<look>.png or /api/holo-video/<look>.mp4. `file` is the last part of the address, `find` gives the look, if somebody
    has asked for it (findLook, holo-mint.mjs), `draw` is drawStill or drawMoving. */
export async function mediaResponse({ request, file, kind, db, store, find, draw, patience = MEDIA[kind].patience, pause = 1000 }) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET, HEAD' })
  const hit = /^([a-f0-9]{32})\.(png|mp4)$/.exec(String(file ?? ''))
  const found = hit?.[2] === MEDIA[kind].ext ? await find(db, hit[1]) : null
  if (!found) return response({ error: 'not_found' }, 404)
  const { look } = found
  for (const until = Date.now() + patience; ;) {
    const row = await rowOf(db, look, kind), bytes = await kept(store, look, kind, row)
    if (bytes) return fileReply(request, kind, { bytes, sha256: row.sha256 })
    const mine = await takeOn(db, look, kind)
    if (mine) {
      const made = await make({ db, store, draw, found, kind, row: mine })
      return made ? fileReply(request, kind, made) : later(30)
    }
    const now = await rowOf(db, look, kind)
    if (now?.last_error) return later(60)                  // it failed a moment ago: waiting here doesn't help
    if (Date.now() >= until) return later(10)
    await new Promise(done => setTimeout(done, pause))
  }
}
