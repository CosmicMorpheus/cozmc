// The site on a bad day: Google's font server doesn't answer, the connection drops while the site starts, one of the services behind the pages is down or
// answers something odd. Nobody may see an empty black page, a page that has stopped, or something that isn't so (nobody played, a holding that is too small).
// Runs the built site from dist in real Chrome. No outside traffic: every other address gets made-up answers (tests/fixtures/chain-pages.mjs) or none.
// From the repository root, after `npm run build`, with Playwright available:
//   node tests/bad-day.browser.mjs                 (ONLY=<words> runs the checks whose name contains them)
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { chain, makeData, people, withWallet, ASA } from './fixtures/chain-pages.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' }
const root = resolve('dist')
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = resolve(root, '.' + (path === '/' ? '/index.html' : path))
  try {
    if (!file.startsWith(root + sep) || !(await stat(file)).isFile()) throw new Error('no')
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(await readFile(file))
  } catch { res.writeHead(404); res.end('no') }
})
await new Promise(ok => server.listen(0, '127.0.0.1', ok))
const site = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--no-proxy-server', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] })
const data = makeData({ holders: 60, scores: 300 })

/** A visitor. change: what a service answers instead (chain-pages.mjs). before(context): more rules for its requests. */
async function visit(hash, { change, me, before, wait = 'load', width = 1366, using = data, zone, asOf = '' } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce', ...(zone && { timezoneId: zone }) })
  await chain(context, site, using, change); if (me) await withWallet(context, me)
  await before?.(context)
  const page = await context.newPage(), stopped = []
  page.on('pageerror', e => stopped.push(e.message)); page.on('console', m => { if (m.text().startsWith('[COZMC]')) stopped.push(m.text()) })
  await page.goto(`${site}/${asOf && `?as-of=${asOf}`}#/${hash}`, { waitUntil: wait }).catch(() => {})
  return { context, page, stopped, words: async (where = 'main') => (await page.locator(where).first().innerText()).replace(/\s+/g, ' ') }
}
const pause = ms => new Promise(done => setTimeout(done, ms))
async function soon(test, what, ms = 8000) { let last; for (const t = Date.now(); Date.now() - t < ms; await pause(80)) { last = await test().catch(e => e.message); if (last === true) return } assert.fail(`${what}: ${last}`) }
const busy = part => p => p === part ? { raw: '{"message":"rate limited"}', status: 429, type: 'application/json' } : undefined

const results = []
async function check(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return
  try { await fn(); results.push(true); console.log(`ok   ${name}`) } catch (e) { results.push(false); console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n     ')}`) }
}

await check('Google’s font server never answers: the page is there all the same, in other letters', async () => {
  const { context, page } = await visit('home', { wait: 'commit', before: c => c.route(/fonts\.googleapis\.com/, () => { /* never */ }) })
  await page.getByRole('heading', { level: 1 }).waitFor({ timeout: 8000 })
  await soon(async () => await page.evaluate(() => performance.getEntriesByName('first-contentful-paint').length > 0), 'something is painted'); await context.close()
  // and when it does answer, its letters are used
  const { context: c2, page: p2 } = await visit('home', { before: c => c.route(/fonts\.googleapis\.com/, r => r.fulfill({ contentType: 'text/css', body: ':root { --fonts-came: 1 }' })) })
  await soon(async () => await p2.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--fonts-came').trim() === '1'), 'the letters are used'); await c2.close()
})
await check('the connection drops while the site starts: after a moment it says so, with a way to try again; a site that starts never shows it', async () => {
  let down = true
  const { context, page } = await visit('community/gallery', { before: c => c.route(/\/static\/index-[\w-]+\.js$/, r => down ? r.abort() : r.fallback()) })
  const says = page.getByText('COZMC is taking a while to load.'); await says.waitFor({ state: 'attached' })
  assert.equal(await says.evaluate(e => getComputedStyle(e).opacity), '0', 'not at once'); await soon(async () => await says.evaluate(e => getComputedStyle(e).opacity) === '1', 'then it can be read', 9000)
  down = false; await page.getByRole('link', { name: 'load it again' }).click(); await page.locator('main h1').waitFor(); assert.equal(await says.count(), 0); await context.close()
})
await check('only the burns can’t be read: no board and no prize says that nobody played, and Try again reads them too', async () => {
  let bad = true
  const { context, page, stopped, words } = await visit('arcade/prizes', { change: p => bad && p === 'burns' ? { raw: 'busy', status: 503 } : undefined }); await pause(1500)
  for (const where of ['arcade/prizes', 'arcade/boards', 'arcade']) { await page.evaluate(h => { location.hash = '#/' + h }, where); await pause(900); assert.doesNotMatch(await words(), /Nobody posted a run that day|Nobody yet\. Take the crown|No scores yet today/i, where) }
  bad = false; await page.evaluate(() => { location.hash = '#/arcade/boards' }); await pause(400); await page.getByRole('button', { name: /try again/i }).first().click()
  await soon(async () => /\.algo|[A-Z2-7]{4,5}…/.test(await words()), 'the board is there'); assert.deepEqual(stopped, []); await context.close()
})
await check('which game is the prize game on which date: said with the order and the visitor’s own time, also while no score can be read', async () => {
  for (const [zone, says] of [['America/New_York', /Each day begins at 00:00 UTC, which is 7:00\sPM your time the day before\./], ['Europe/Berlin', /Each day begins at 00:00 UTC, which is 1:00\sAM your time\./], ['UTC', /Each day begins at 00:00 UTC\./]]) {
    const { context, page, stopped, words } = await visit('arcade/prizes', { zone, asOf: '2026-12-31T12:00', change: busy('scores') }); await page.locator('.dp-sched').waitFor(); await soon(async () => /try again/i.test(await words()), 'after asking a few times it says so')
    assert.deepEqual(await page.locator('.dp-sched li').evaluateAll(all => all.map(li => li.innerText.replace(/\s+/g, ' ').trim())), ['Today, Dec 31 Nightshift Salvage New 9,000', 'Tomorrow, Jan 1 Reaper Relics 9,000', 'Sat, Jan 2 Moon Bounce 9,000', 'Sun, Jan 3 Moonshot 9,000', 'Mon, Jan 4 Brick by Brick 9,000', 'Tue, Jan 5 Infinity Maze 9,000', 'Wed, Jan 6 COZMC Billiards New 9,000'].map(t => t.replace(' New ', ' NEW ')))
    const text = await words(); assert.match(text, /The prize games take turns, one a day, in this order\. After the last one it starts over\./); assert.match(text, says); assert.match(text, /COZMC Billiards joins the daily prizes on Wednesday, Jan 6 at 00:00 UTC/); assert.match(text, /try again/i); assert.match(text, /The competition\./i)
    assert.doesNotMatch(text, /Nobody posted a run that day|No scores yet today/); assert.deepEqual(stopped, []); await context.close()
  }
})
await check('one of the services behind the holdings is down: nobody is shown less than they have', async () => {
  const me = people(12)[8], own = structuredClone({ balances: data.balances }), mine = { ...data, balances: own.balances, farmAccounts: id => { const f = structuredClone(data.farmAccounts(id)), u = Buffer.alloc(10); u.writeBigUInt64BE(30_000_000n * 1_000_000n, 2); f.accounts.find(a => a.address === me)['apps-local-state'][0]['key-value'][0].value.bytes = u.toString('base64'); return f } }
  own.balances.balances.find(b => b.address === me).amount = 4_000_000_000   // 4,000 in the wallet, 30 million staked
  const well = await visit('community/holders', { me, using: mine }); await soon(async () => /YOUR RANK/i.test(await well.words()) && /3\d,\d{3},\d{3}/.test(await well.words()), 'with everything there, what is staked counts'); await well.context.close()
  for (const part of ['farmAccounts', 'app', 'lp']) {
    const s = await visit('community/holders', { me, using: mine, change: busy(part) }), less = async () => assert.doesNotMatch(await s.words(), /YOUR RANK[^.]{0,160}\b4,000\b/i, part); await pause(1800); await less()   // (while it is still asking again, too)
    await soon(async () => /couldn.t|try again/i.test(await s.words()), `${part}: it says so instead`); await less(); assert.match(await s.words(), /couldn.t|try again/i, `${part}: it says so instead`); assert.deepEqual(s.stopped, []); await s.context.close()
  }
})
await check('a farm that pays in something without a name: Home, About and How to play stay up', async () => {
  for (const odd of [{ assetId: 1 }, { symbol: null }, { symbol: 7 }, null]) {
    const farms = b => ({ data: b.data.map(f => ({ ...f, outputs: [odd, ...f.outputs] })) })
    const { context, page, stopped } = await visit('home', { change: (p, body) => p === 'farms' ? farms(body) : undefined }); await pause(1200)
    for (const where of ['home', 'about', 'arcade/how-to-play']) { await page.evaluate(h => { location.hash = '#/' + h }, where); await pause(600); assert.equal(await page.locator('.recovery').count(), 0, `${where}, ${JSON.stringify(odd)}: ${stopped.join(' | ')}`) }
    assert.deepEqual(stopped, []); await context.close()
  }
})
await check('COZMC bought while the page was open: the burn dialog sees it when it opens again', async () => {
  const me = people(500)[400]; let bought = false
  const using = { ...data, holding: a => a !== me ? data.holding(a) : bought ? { 'asset-holding': { amount: 250_000_000_000, 'asset-id': ASA, 'is-frozen': false }, round: 1 } : null }
  const { context, page, stopped } = await visit('home', { me, using }), open = () => page.locator('.burnbar').getByRole('button', { name: 'Burn', exact: true }).click(), dialog = page.getByRole('dialog').first()
  await pause(1200); await open(); await soon(async () => /doesn.t hold COZMC yet/i.test(await dialog.innerText()), 'none yet'); await page.keyboard.press('Escape')
  bought = true; await open(); await soon(async () => /250,000/.test(await dialog.innerText()) && !/doesn.t hold COZMC yet/i.test(await dialog.innerText()), 'now there is some'); assert.deepEqual(stopped, []); await context.close()
})
await check('the wallet’s own code can’t be downloaded once: the visitor stays connected, now and on the next visit', async () => {
  const me = people(12)[3], plain = new Set(), js = u => /^\/static\/[\w.-]+\.js$/.test(u.pathname)
  const without = await visit('about', { before: c => c.on('request', r => plain.add(new URL(r.url()).pathname)) }); await pause(1500); await without.context.close()
  for (const which of ['lute', 'pera']) {
    let fail = true; const refused = new Set(), came = new Set(), account = { name: 'Account 1', address: me }
    const { context, page, stopped } = await visit('about', { before: async c => {
      await c.addInitScript(s => { if (!localStorage.getItem('@txnlab/use-wallet:v5')) localStorage.setItem('@txnlab/use-wallet:v5', s) }, JSON.stringify({ wallets: { [which]: { accounts: [account], activeAccount: account } }, activeWallet: which, activeNetwork: 'mainnet', customNetworkConfigs: {} }))
      await c.route(u => js(u) && !plain.has(u.pathname), r => { const { pathname } = new URL(r.request().url()); if (fail) { refused.add(pathname); return r.abort() } came.add(pathname); return r.fallback() })
    } })
    const signedIn = () => page.locator('.top .acct__btn').isVisible(), kept = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('@txnlab/use-wallet:v5')); return `${s.activeWallet} ${Object.keys(s.wallets)}` })
    await soon(async () => refused.size > 0, `${which}: its code was asked for`); await pause(500)
    assert.equal(await signedIn(), true, `${which}: still connected`); assert.equal(await kept(), `${which} ${which}`); assert.deepEqual(stopped, [])
    fail = false; await page.evaluate(() => dispatchEvent(new Event('online')))
    if (which === 'lute') {   // (Pera then looks for the session in its own memory, and there is none in this browser)
      await soon(async () => came.size > 0, 'asked for again as soon as the browser is online'); await page.reload(); await soon(signedIn, 'and connected on the next visit')
    }
    await context.close()
  }
})
await check('an open page asks the chain only for what is new, every 45 seconds', async () => {
  const asked = [], { context, page, stopped } = await visit('home', { before: c => c.clock.install(), change: (part, _body, _arg, url) => { if (part === 'burns' || part === 'scores') asked.push([part, Number(url.searchParams.get('min-round'))]) } })
  await page.clock.runFor(8000); await soon(async () => asked.length === 2, 'the whole history once'); const [first] = asked; assert.ok(first[1] < 70_000_000)
  await page.clock.runFor(60_000); await soon(async () => asked.length === 4, 'and again')
  assert.deepEqual(asked.slice(2).map(([, from]) => from), [data.status['last-round'] - 100, data.status['last-round'] - 100], 'from where it had read to'); assert.deepEqual(stopped, []); await context.close()
})
await browser.close(); server.close()
console.log(`\n${results.filter(Boolean).length} of ${results.length} passed`)
if (results.includes(false)) process.exit(1)
