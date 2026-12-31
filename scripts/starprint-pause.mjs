/* Pause or resume Starprint minting at once, without a redeploy (a Netlify setting only takes effect on the next
   deploy). While paused nothing new is started, signed or sent; anything queued or already paid for is kept and
   carries on when minting resumes. Reading the Starprints, their descriptions and the rest of the site is unaffected.
     DATABASE_URL=… node scripts/starprint-pause.mjs status
     DATABASE_URL=… node scripts/starprint-pause.mjs on      pause
     DATABASE_URL=… node scripts/starprint-pause.mjs off     resume
   Add --cards to pause or resume player card minting instead (card-mint.mjs), or --zodiac for Zodiac sales
   (zodiac-mint.mjs); each has its own switch.
   The URL is never printed. */
import pg from 'pg'

const url = process.env.DATABASE_URL
const action = process.argv[2]
const cards = process.argv.includes('--cards'), zodiac = process.argv.includes('--zodiac')
const flag = zodiac ? 'zodiac_paused' : cards ? 'card_paused' : 'starprint_paused', what = zodiac ? 'Zodiac' : cards ? 'Player card' : 'Starprint'
if (!url || !['status', 'on', 'off'].includes(action)) { console.error('Usage: DATABASE_URL=… node scripts/starprint-pause.mjs status|on|off [--cards | --zodiac]'); process.exit(1) }
const db = new pg.Pool({ connectionString: url, max: 1 })
try {
  if (action !== 'status') {
    await db.query(`INSERT INTO cozmc_runtime_flags (name, value) VALUES ($2, $1)
      ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [action === 'on', flag])
  }
  const { rows: [row] } = await db.query('SELECT value, updated_at FROM cozmc_runtime_flags WHERE name = $1', [flag])
  console.log(row?.value ? `${what} minting is PAUSED (since ${row.updated_at.toISOString()}).` : `${what} minting is running.`)
} catch (error) {
  if (error?.code === '42P01') console.error('This database has no pause table yet: run scripts/db-migrate.mjs --apply first.')
  else throw error
  process.exitCode = 1
} finally {
  await db.end()
}
