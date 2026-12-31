/* Starprints for a verified wallet: a birth chart for a chosen birthday, cast here, once, when it is made.

   - The page sends what the player chose (an id it made, a name, a birthday, a time or null, a birthplace).
     The server checks it, casts the chart itself (the copy that is kept, and the one an NFT shows) and saves it.
   - A repeat of the same request (same id, same wallet) gets the same Starprint back. An id that belongs to
     another wallet is refused.
   - Each wallet may keep up to `limit` Starprints (COZMC_STARPRINTS_PER_WALLET, 10 by default), checked under a
     per-wallet lock so two devices can't both slip under it.
   - A Starprint never changes. It can be removed only while it has never been sent to minting (no row in
     starprint_mints), so a minted Starprint's chart, which its NFT's image is drawn from, is kept for good. */
import { CozmlingRequestError, transaction } from './http.mjs'

const fail = (code, status = 400) => { throw new CozmlingRequestError(code, status) }
const view = (row) => row.record

/** cast(input, now): the Starprint record, or null (src/starprints/cast.ts castStarprint). problem(input): src/starprints/model.ts inputProblem. */
export function createStarprintService({ db, cast, problem, limit = 10 }) {
  return {
    limit,
    async list(wallet) {
      if (!wallet) fail('wallet_required', 401)
      const { rows } = await db.query('SELECT record FROM starprints WHERE wallet_address = $1 ORDER BY created_at, starprint_id', [wallet])
      return { starprints: rows.map(view), limit }
    },

    async create(wallet, input) {
      if (!wallet) fail('wallet_required', 401)
      const why = problem(input)
      if (why) fail(why)
      const clean = { starprintId: input.starprintId, name: input.name, birthday: input.birthday, birthTime: input.birthTime, birthplace: input.birthplace }
      return transaction(db, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`starprints:${wallet}`])
        const { rows: [same] } = await client.query('SELECT wallet_address, record FROM starprints WHERE starprint_id = $1', [clean.starprintId])
        if (same) {
          if (same.wallet_address !== wallet) fail('starprint_conflict', 409)
          return { starprint: view(same) }                                    // a repeat of this request
        }
        const { rows: [{ n }] } = await client.query('SELECT count(*)::int AS n FROM starprints WHERE wallet_address = $1', [wallet])
        if (n >= limit) fail('starprint_limit', 409)
        const record = cast(clean, Date.now())
        if (!record || record.chart?.companionId !== clean.starprintId) fail('sky_unavailable', 503)
        const { rows: [made] } = await client.query(`INSERT INTO starprints (starprint_id, wallet_address, record) VALUES ($1, $2, $3)
          ON CONFLICT (starprint_id) DO NOTHING RETURNING record`, [clean.starprintId, wallet, JSON.stringify(record)])
        if (!made) fail('starprint_conflict', 409)
        return { starprint: view(made) }
      })
    },

    async remove(wallet, starprintId) {
      if (!wallet) fail('wallet_required', 401)
      if (typeof starprintId !== 'string' || !starprintId) fail('invalid_id')
      return transaction(db, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`starprints:${wallet}`])
        // the row lock a mint also takes (mint.mjs), so a mint starting now waits for this, or this for it
        const { rows: [mine] } = await client.query('SELECT 1 FROM starprints WHERE wallet_address = $1 AND starprint_id = $2 FOR UPDATE', [wallet, starprintId])
        if (!mine) fail('starprint_missing', 404)
        const { rows: [mint] } = await client.query('SELECT 1 FROM starprint_mints WHERE companion_id = $1 LIMIT 1', [starprintId])
        if (mint) fail('starprint_minted', 409)
        const { rowCount } = await client.query('DELETE FROM starprints WHERE wallet_address = $1 AND starprint_id = $2', [wallet, starprintId])
        if (!rowCount) fail('starprint_missing', 404)
        return { removed: starprintId }
      })
    },
  }
}

/** A Starprint by its id, for minting and for its NFT's image: { wallet, record } or null. */
export async function findStarprint(db, starprintId) {
  const { rows: [row] } = await db.query('SELECT wallet_address, record FROM starprints WHERE starprint_id = $1', [starprintId])
  return row ? { wallet: row.wallet_address, record: row.record } : null
}
