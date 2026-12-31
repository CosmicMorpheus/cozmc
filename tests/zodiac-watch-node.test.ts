/* The watch over the Zodiac sale (netlify/functions/starprint-watch.mts) with a node that takes ten questions at a time, never answers one, or refuses all. A file of its own: the function keeps its first
   connection to the database. */
import assert from 'node:assert/strict'
import { VALID_ROUNDS } from '../netlify/cozmling/zodiac-sale.mjs'
import { SIGNS } from '../src/zodiac/purchase.mjs'
import { origin, real, testDb } from './fixtures/zodiac-world'

real('the watch never asks more than ten things at once, one unanswered question doesn’t keep it from the offers, and it says so when the node refuses', async w => {
  const { default: watch } = await import('../netlify/functions/starprint-watch.mts'), [{ s: space }] = await w.rows('SELECT current_schema() AS s'), url = new URL(testDb!); url.searchParams.set('options', `-csearch_path=${space}`)
  const json = (o: object, status = 200) => new Response(JSON.stringify(o), { status }), isAccount = (path: string) => /\/accounts\/[A-Z2-7]{58}$/.test(path)
  const says = (path: string) => /\/assets\//.test(path) ? json({ round: w.node.round(), 'asset-holding': { amount: 1, 'asset-id': 1, 'is-frozen': false } }) : !isAccount(path) ? json({ message: 'none' }, 404)
    : json({ address: path.split('/').pop(), amount: 50_000_000, 'amount-without-pending-rewards': 50_000_000, 'min-balance': 100_000, 'pending-rewards': 0, rewards: 0, round: w.node.round(), status: 'Offline', 'total-apps-opted-in': 0, 'total-assets-opted-in': 0, 'total-created-apps': 0, 'total-created-assets': 0 })
  const run = async (node: (path: string) => Response | null, ms = 20_000) => {
    const was = { ...process.env }, fetched = globalThis.fetch, minutes = Date.prototype.getUTCMinutes, quiet = console.error, posted: string[] = []; let out = 0, most = 0
    Object.assign(process.env, { CONTEXT: 'deploy-preview', DATABASE_URL: url.toString(), COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: origin, COZMC_ZODIAC_MINT: '1', COZMC_ALERT_WEBHOOK_URL: 'https://hook.test/x' }); console.error = () => {}
    globalThis.fetch = (async (input: any, init: any) => {
      const to = new URL(String(input?.url ?? input)); if (to.host === 'hook.test') { posted.push(JSON.parse(init.body).content); return new Response('') }
      most = Math.max(most, ++out); await new Promise(done => setTimeout(done, 60)); const said = node(to.pathname); if (!said) await new Promise(() => {}); out--; return said
    }) as any
    try { Date.prototype.getUTCMinutes = () => 1; await Promise.race([watch(), new Promise(done => setTimeout(done, ms))]) } finally { Date.prototype.getUTCMinutes = minutes; globalThis.fetch = fetched; console.error = quiet; for (const k of Object.keys(process.env)) if (!(k in was)) delete process.env[k]; Object.assign(process.env, was) }
    return { posted, most, open: (await w.rows("SELECT count(*)::int AS n FROM zodiac_offers WHERE status = 'open'"))[0].n }
  }
  // the free node takes ten questions at a time from one address and refuses the eleventh (429): that would look as if it answered nobody
  for (let i = 0; i < 24; i++) await w.sale().buy(w.wallet().address, SIGNS[i % 12]); w.node.tick(VALID_ROUNDS + 20)
  const { most, ...all } = await run(says); assert.ok(most <= 10, `${most} at once`); assert.deepEqual(all, { posted: [], open: 0 })
  await w.sale().buy(w.wallet().address, 'leo'); w.node.tick(VALID_ROUNDS + 20); assert.equal((await run(path => isAccount(path) ? null : says(path), 4000)).open, 0, 'the account is never answered')
  const refused = await run(() => new Response('Daily free API quota exceeded', { status: 403 })); assert.equal(refused.posted.length, 1); assert.match(refused.posted[0], /Zodiac/)
})
