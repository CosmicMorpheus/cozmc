export class CozmlingRequestError extends Error {
  constructor(code, status, fields = {}) {
    super(code)
    this.status = status
    this.fields = fields
  }
}

export function response(payload, status = 200, headers = {}) {
  return Response.json(payload, { status, headers: {
    'Cache-Control': 'private, no-store',
    'CDN-Cache-Control': 'no-store',
    Vary: 'Cookie, X-COZMC-Wallet',
    ...headers,
  } })
}

export function validateRequest(request, origin) {
  const method = request.method
  if (method !== 'GET' && method !== 'POST') {
    return response({ error: 'method_not_allowed' }, 405, { Allow: 'GET, POST' })
  }
  if (new URL(request.url).origin !== origin || (method === 'POST' && request.headers.get('origin') !== origin)) {
    return response({ error: 'origin_not_allowed' }, 403)
  }
  return null
}

const MAX_BODY_BYTES = 512 * 1024

export async function readBody(request) {
  const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') throw new CozmlingRequestError('invalid_request', 400)
  const body = await request.arrayBuffer()
  if (body.byteLength > MAX_BODY_BYTES) throw new CozmlingRequestError('snapshot_too_large', 413)
  try {
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    // Malformed JSON and malformed UTF-8 share the same response.
  }
  throw new CozmlingRequestError('invalid_request', 400)
}

export function requestError(error) {
  if (error instanceof CozmlingRequestError) return response({ error: error.message, ...error.fields }, error.status)
  // The error's name and code only (never its message, which can carry connection details).
  console.error('Cozmling wallet preview could not serve the request. Check preview configuration and storage.', error?.name ?? 'Error', error?.code ?? '')
  // a minting setup problem says which one (a fixed code such as mint_setup_bad_manager, never a key or a message)
  const setup = typeof error?.code === 'string' && /^mint_setup_[a-z0-9_]+$/.test(error.code) ? { reason: error.code } : {}
  // how many words a mis-pasted key has (a count only)
  if (setup.reason && Number.isInteger(error.wordCount) && error.wordCount >= 0 && error.wordCount < 1000) setup.words = error.wordCount
  return response({ error: 'temporarily_unavailable', ...setup }, 503)
}

export async function bindPreviewOrigin(db, origin) {
  await db.query(`INSERT INTO cozmling_preview_scope (singleton, origin) VALUES (TRUE, $1)
    ON CONFLICT (singleton) DO NOTHING`, [origin])
  // Issue a separate statement so a racing initializer is visible after it commits.
  const { rows: [scope] } = await db.query('SELECT origin FROM cozmling_preview_scope WHERE singleton = TRUE')
  if (scope?.origin !== origin) throw new CozmlingRequestError('preview_database_mismatch', 503)
}

/** Takes a lock of the database until the transaction ends, with limits on both sides of it, in ms: a server that vanishes with the lock in its hand loses it, and its transaction, after `idle`
    without a word (otherwise the database would keep both for hours, and everybody else would wait); and nobody waits for it, or for a row that somebody else is changing, longer than `wait`. */
export const lockFor = (client, name, { idle = 5_000, wait = 20_000 } = {}) => client.query(`SELECT set_config('idle_in_transaction_session_timeout', $2, TRUE), set_config('lock_timeout', $3, TRUE),
  pg_advisory_xact_lock(hashtext($1))`, [name, String(idle), String(wait)])

export async function transaction(pool, run) {
  const client = await pool.connect()
  // if the database closes this connection meanwhile, the next query on it fails, and with it this request alone. (While
  // a connection is lent out the pool doesn't listen to it, and an error nobody listens to would end the whole function)
  const lost = () => {}
  client.on?.('error', lost)
  let broken
  try {
    await client.query('BEGIN')
    const result = await run(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    try { await client.query('ROLLBACK') } catch (rollbackError) { broken = rollbackError }
    throw error
  } finally {
    client.off?.('error', lost)
    client.release(broken)
  }
}
