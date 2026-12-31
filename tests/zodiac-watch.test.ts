/* The watch over the minting accounts and the Zodiac sale (netlify/functions/starprint-watch.mts), as Netlify starts it: with the site's settings, its tables, and a node that doesn't answer. */
import assert from 'node:assert/strict'
import { origin, real, testDb } from './fixtures/zodiac-world'

real('the watch: every half hour it writes down what was sold, first and beside everything else; once an hour it looks at the accounts, and says so if the node doesn’t answer', async w => {
  const { default: watch, config } = await import('../netlify/functions/starprint-watch.mts'); assert.equal(config.schedule, '*/30 * * * *')
  const [{ s: space }] = await w.rows('SELECT current_schema() AS s'), url = new URL(testDb!); url.searchParams.set('options', `-csearch_path=${space}`)
  await w.sale().buy(w.wallet().address, 'leo')
  const was = { ...process.env }, real = globalThis.fetch, minutes = Date.prototype.getUTCMinutes, quiet = console.error, posted: string[] = [], hosts = new Set<string>(); let node: 'refuses' | 'hangs' = 'refuses'
  Object.assign(process.env, { CONTEXT: 'deploy-preview', DATABASE_URL: url.toString(), COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: origin, COZMC_ZODIAC_MINT: '1', COZMC_ALERT_WEBHOOK_URL: 'https://hook.test/x' }); console.error = () => {}
  globalThis.fetch = (async (input: any, init: any) => {
    const to = new URL(input instanceof Request ? input.url : String(input)); hosts.add(to.host)
    if (to.host === 'hook.test') { posted.push(JSON.parse(init.body).content); return new Response('') }
    return node === 'hangs' ? new Promise(() => {}) : new Response('{"message":"Daily free API quota exceeded"}', { status: 403 })
  }) as any
  try {
    Date.prototype.getUTCMinutes = () => 1; await watch(); assert.equal(posted.length, 1); assert.match(posted[0], /public node doesn't answer the site just now, so nobody can buy/)
    Date.prototype.getUTCMinutes = () => 31; await watch(); assert.equal(posted.length, 1, 'at half past only the offers are looked at')
    node = 'hangs'; Date.prototype.getUTCMinutes = () => 1; const began = Date.now(); await watch(); assert.ok(Date.now() - began < 29_000, `it ended after ${Date.now() - began} ms`); assert.equal(posted.length, 2)
    assert.deepEqual([...hosts].sort(), ['hook.test', 'testnet-api.algonode.cloud', 'testnet-idx.algonode.cloud'])
  } finally { Date.prototype.getUTCMinutes = minutes; globalThis.fetch = real; console.error = quiet; for (const k of Object.keys(process.env)) if (!(k in was)) delete process.env[k]; Object.assign(process.env, was) }
})
