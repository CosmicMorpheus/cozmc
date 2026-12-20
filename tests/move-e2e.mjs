/* End-to-end test of the move from cozmc.us to cozmc.live, in a real browser on the built site.
   Both addresses are pointed at a local HTTPS server, so each keeps its own browser storage, as it will live.

     node tests/move-e2e.mjs <before-dist> <after-dist>

   <before-dist>: a normal build (SITE_URL cozmc.us). <after-dist>: a build with SITE_URL = 'https://cozmc.live'.
   Not part of npm test: it needs the two builds and Playwright's Chromium.

   The pages come with the security headers netlify.toml gives them (read by tests/netlify-headers.mjs), and the
   Content-Security-Policy that Netlify only reports for now is ENFORCED here: if it would block any part of the move,
   the move fails here first. Every page also records what the policy objects to, and the last check expects nothing. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:https'
import { tmpdir } from 'node:os'
import { extname, join, resolve } from 'node:path'
import { createRequire } from 'node:module'
import { transferHandler } from '../netlify/move/transfer.mjs'
import { netlifyHeaders } from './netlify-headers.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')     // a project install, or a global one (NODE_PATH)

const [beforeDist, afterDist] = process.argv.slice(2).map(p => resolve(p))
if (!afterDist) { console.error('usage: node tests/move-e2e.mjs <before-dist> <after-dist>'); process.exit(2) }
const OLD = 'https://cozmc.us', NEW = 'https://cozmc.live', PORT = 8443

// ---- a stand-in for Netlify: the built files, the SPA fallback, and the real hand-over logic over a memory store
const dir = mkdtempSync(join(tmpdir(), 'move-e2e-'))
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=cozmc.test',
  '-keyout', join(dir, 'key.pem'), '-out', join(dir, 'cert.pem')], { stdio: 'ignore' })
const blobs = new Map()
const stats = { deposits: 0, collects: 0 }
let dist = beforeDist, failDeposits = false
const handle = transferHandler({
  store: { get: async k => blobs.get(k) ?? null, set: async (k, v) => void blobs.set(k, v), delete: async k => void blobs.delete(k), keys: async () => [...blobs.keys()] },
  siteOrigin: NEW, formerOrigins: [OLD, 'https://www.cozmc.us'],
})
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.mp4': 'video/mp4' }
const server = createServer({ key: readFileSync(join(dir, 'key.pem')), cert: readFileSync(join(dir, 'cert.pem')) }, async (req, res) => {
  const url = new URL(req.url, `https://${req.headers.host}`)
  if (url.pathname === '/api/save-transfer') {
    let body = ''
    for await (const c of req) body += c
    const action = (() => { try { return JSON.parse(body).action } catch { return null } })()
    if (action === 'deposit' && failDeposits) { res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":"unavailable"}') }
    const out = await handle(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? body : undefined }))
    if (out.ok) stats[action === 'deposit' ? 'deposits' : 'collects']++
    res.writeHead(out.status, { 'content-type': 'application/json' })
    return res.end(await out.text())
  }
  if (url.pathname.startsWith('/api/')) { res.writeHead(404); return res.end('{}') }
  let file = join(dist, decodeURIComponent(url.pathname))
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) file = join(dist, 'index.html')
  // the functions above answer with their own headers; the files get netlify.toml's, the policy enforced
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...netlifyHeaders(url.pathname, { enforce: true }) })
  res.end(readFileSync(file))
})
await new Promise(r => server.listen(PORT, '127.0.0.1', r))

// direct://: with a proxy configured, the browser would otherwise reach the real sites instead of this server
const browser = await chromium.launch({ args: ['--proxy-server=direct://', `--host-resolver-rules=MAP cozmc.us 127.0.0.1:${PORT}, MAP www.cozmc.us 127.0.0.1:${PORT}, MAP cozmc.live 127.0.0.1:${PORT}, MAP www.cozmc.live 127.0.0.1:${PORT}`] })
const results = []
async function check(name, fn) {
  try { await fn(); results.push([name, true]); console.log(`ok   ${name}`) }
  catch (e) { results.push([name, false]); console.log(`FAIL ${name}\n     ${String(e?.message ?? e).split('\n').slice(0, 6).join('\n     ')}`) }
}
const reports = []     // what the security policy objected to, on any page of any check
async function fresh(opts = {}) {
  const context = await browser.newContext({ ignoreHTTPSErrors: true, serviceWorkers: 'block', ...opts })
  await context.exposeBinding('__cozmcPolicyReport', ({ frame }, r) => { reports.push({ ...r, page: frame.url() }) })
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__cozmcPolicyReport?.({
    directive: e.effectiveDirective, blocked: e.blockedURI, source: e.sourceFile ? `${e.sourceFile}:${e.lineNumber}` : '' })))
  // keep the test to our two addresses: chain data, fonts, music etc. are not part of the move
  await context.route('**/*', route => /^https:\/\/(www\.)?cozmc\.(us|live)\//.test(route.request().url()) ? route.continue() : route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(String(e)))
  return { context, page, errors }
}
/** A page at `origin` that doesn't run the site, for writing or reading that address's storage directly. */
async function raw(page, origin) {
  await page.route(`${origin}/__raw`, r => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>raw</title>' }))
  await page.goto(`${origin}/__raw`)
}
const readStorage = page => page.evaluate(async () => {
  const local = Object.fromEntries(Object.keys(localStorage).map(k => [k, localStorage.getItem(k)]))
  const names = (await indexedDB.databases()).map(d => d.name)
  const dump = async (name, stores) => {
    if (!names.includes(name)) return null
    const db = await new Promise((res, rej) => { const r = indexedDB.open(name); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })
    const out = {}
    for (const s of stores) {
      if (!db.objectStoreNames.contains(s)) continue
      const tx = db.transaction(s), st = tx.objectStore(s)
      out[s] = await new Promise(res => { const k = st.getAllKeys(), v = st.getAll(); v.onsuccess = () => res(k.result.map((key, i) => [key, v.result[i]])) })
    }
    db.close()
    return out
  }
  return { local, cozmling: await dump('cozmc-cozmling-v2', ['companions', 'sources', 'events', 'meta']), backup: await dump('cozmc-move-backup', ['bundles']) }
})
const seed = (page, data) => page.evaluate(async ({ local, idb }) => {
  for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v)
  if (!idb) return
  const db = await new Promise((res, rej) => {
    const r = indexedDB.open('cozmc-cozmling-v2', 1)
    r.onupgradeneeded = () => {
      const d = r.result
      d.createObjectStore('companions', { keyPath: 'companionId' }); d.createObjectStore('sources', { keyPath: 'sourceKey' })
      d.createObjectStore('events', { keyPath: 'eventId' }).createIndex('companionId', 'companionId'); d.createObjectStore('meta')
    }
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error)
  })
  const tx = db.transaction(['companions', 'sources', 'events', 'meta'], 'readwrite')
  for (const c of idb.companions) tx.objectStore('companions').put(c)
  for (const e of idb.events) tx.objectStore('events').put(e)
  for (const [k, v] of idb.meta) tx.objectStore('meta').put(v, k)
  await new Promise(r => { tx.oncomplete = r })
  db.close()
}, data)
const landed = page => page.waitForURL(u => u.origin === NEW && !u.searchParams.has('cozmc-move') && !u.searchParams.has('cozmc-hop'), { timeout: 15_000 })
const appUp = page => page.waitForFunction(() => (document.getElementById('root')?.children.length ?? 0) > 0 && !document.title.includes('raw'), null, { timeout: 15_000 })

const PROGRESS = {
  local: {
    'cozmc-profile-v1': JSON.stringify({ name: 'Test Player', best: { adrift: 7, 'stardust-run': 4200 }, badges: ['first-light'] }),
    'cozmc:adrift:v2': JSON.stringify({ day: 400, status: 'won', guesses: ['ORBIT'] }),
    'cozmc-sfx': 'off',
    'cozmc-starprint-fee:abc': 'TXID123',
    'cozmc:cozmling-signout:WALLETADDR': 'pending',          // belongs to the old address: not carried
    '@txnlab/use-wallet:v5': '{"state":{"activeWallet":"pera"}}', // a wallet connection: not carried
  },
  idb: {
    companions: [{ companionId: 'adv-test-1', kind: 'adventurer', name: 'Orbi', revision: 3 }],
    events: [{ eventId: 'ev-1', companionId: 'adv-test-1', at: 1, type: 'fed' }, { eventId: 'ev-2', companionId: 'adv-test-1', at: 2, type: 'played' }],
    meta: [['active', 'adv-test-1'], ['owner:adv-test-1', { wallet: null, serverRevision: 0 }]],
  },
}

// ---- before the move: the current site at cozmc.us is unchanged
await check('before the move: cozmc.us runs the site as today (no forwarding)', async () => {
  dist = beforeDist
  const { context, page, errors } = await fresh()
  await page.goto(`${OLD}/#/arcade`)
  await appUp(page)
  assert.equal(new URL(page.url()).origin, OLD)
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), `${OLD}/`)
  assert.deepEqual(errors, [])
  await context.close()
})

dist = afterDist
const player = await fresh()   // one browser that played on cozmc.us before the move

await check('switch day: a visitor with nothing saved goes straight to the same place on cozmc.live', async () => {
  const { context, page, errors } = await fresh()
  await page.goto(`${OLD}/?ref=discord&x=1#/arcade/adrift`)
  await landed(page)
  const u = new URL(page.url())
  assert.equal(u.pathname + u.search + u.hash, '/?ref=discord&x=1#/arcade/adrift', 'path, query and hash kept')
  await appUp(page)
  assert.equal(stats.deposits, 0, 'nothing to hand over')
  assert.equal(await page.locator('link[rel=canonical]').getAttribute('href'), `${NEW}/`)
  assert.equal(await page.locator('meta[property="og:url"]').getAttribute('content'), `${NEW}/`)
  assert.deepEqual(errors, [])
  await context.close()
})

await check('www.cozmc.us forwards too', async () => {
  const { context, page } = await fresh()
  await page.goto('https://www.cozmc.us/#/about')
  await landed(page)
  assert.equal(new URL(page.url()).hash, '#/about')
  await context.close()
})

await check('a player with progress on cozmc.us arrives on cozmc.live with all of it', async () => {
  const { page, errors } = player
  await raw(page, OLD)
  await seed(page, PROGRESS)
  const before = await readStorage(page)
  await page.goto(`${OLD}/#/cozmling`)
  await landed(page)
  assert.equal(new URL(page.url()).hash, '#/cozmling')
  assert.equal(new URL(page.url()).search, '', 'the one-time code is taken out of the address bar')
  await appUp(page)
  await page.getByRole('status').filter({ hasText: 'Your progress came with you' }).waitFor({ timeout: 5000 })
  assert.ok(await page.getByRole('status').filter({ hasText: 'Connect your wallet once more' }).count(), 'tells them to reconnect the wallet')
  assert.equal(stats.deposits, 1); assert.equal(stats.collects, 1); assert.equal(blobs.size, 0, 'the server copy is gone once collected')
  await raw(page, NEW)
  const after = await readStorage(page)
  for (const k of ['cozmc-profile-v1', 'cozmc:adrift:v2', 'cozmc-sfx', 'cozmc-starprint-fee:abc']) assert.equal(after.local[k], before.local[k], k)
  assert.equal(after.local['cozmc:cozmling-signout:WALLETADDR'], undefined, 'wallet sign-out mark not carried')
  assert.notEqual(JSON.parse(after.local['@txnlab/use-wallet:v5'] ?? '{}').activeWallet, 'pera', 'wallet connection not carried')
  for (const store of ['companions', 'events', 'meta']) {
    for (const [key, value] of before.cozmling[store]) {
      const there = after.cozmling[store].find(([k]) => k === key)
      assert.ok(there, `${store} ${key} arrived`)
      if (store !== 'meta') assert.deepEqual(there[1], value, `${store} ${key} unchanged`)
    }
  }
  assert.equal(after.backup, null, 'nothing conflicted, so no backup')
  assert.deepEqual(errors, [])
})

await check('the old address keeps its copy, and a second visit forwards without handing over again', async () => {
  const { page } = player
  await raw(page, OLD)
  const old = await readStorage(page)
  assert.equal(old.local['cozmc-profile-v1'], PROGRESS.local['cozmc-profile-v1'], 'nothing deleted on cozmc.us')
  await page.goto(`${OLD}/#/arcade`)
  await landed(page)
  assert.equal(stats.deposits, 1, 'unchanged progress is not sent twice')
})

await check('newer progress on cozmc.live is never overwritten; the incoming copy is kept aside', async () => {
  const { page } = player
  await raw(page, NEW)
  const newer = JSON.stringify({ name: 'Test Player', best: { adrift: 9 }, badges: ['first-light', 'second'] })
  await page.evaluate(v => localStorage.setItem('cozmc-profile-v1', v), newer)
  await raw(page, OLD)
  await page.evaluate(() => localStorage.setItem('cozmc-best-tetra', '120'))   // something new on the old address
  await page.goto(`${OLD}/#/arcade`)
  await landed(page)
  await appUp(page)
  await page.getByRole('status').filter({ hasText: 'already had progress here' }).waitFor({ timeout: 5000 })
  await raw(page, NEW)
  const after = await readStorage(page)
  assert.equal(after.local['cozmc-profile-v1'], newer, 'cozmc.live copy kept')
  assert.equal(after.local['cozmc-best-tetra'], '120', 'the new item still arrived')
  assert.equal(after.backup.bundles.length, 1, 'the incoming bundle is kept whole')
  assert.equal(after.backup.bundles[0][1].local['cozmc-profile-v1'], PROGRESS.local['cozmc-profile-v1'])
})

await check('if the hand-over fails, progress stays safe on cozmc.us and the player chooses', async () => {
  const { context, page } = await fresh()
  await raw(page, OLD)
  await seed(page, { local: { 'cozmc-profile-v1': '{"best":{"adrift":2}}' } })
  failDeposits = true
  await page.goto(`${OLD}/#/arcade`)
  await page.getByText('Your progress is still safe here').waitFor({ timeout: 10_000 })
  assert.equal(new URL(page.url()).origin, OLD, 'did not leave without it')
  failDeposits = false
  await page.getByRole('button', { name: 'Try again' }).click()
  await landed(page)
  await appUp(page)
  await page.getByRole('status').filter({ hasText: 'Your progress came with you' }).waitFor({ timeout: 5000 })
  await context.close()
})

await check('a used or bad code never breaks the site: it opens, and says how to try again', async () => {
  const { context, page, errors } = await fresh()
  await page.goto(`${NEW}/?cozmc-move=1800000000000.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA#/arcade`)
  await appUp(page)
  await page.getByRole('status').filter({ hasText: 'cozmc.us/?cozmc-move-again=1' }).waitFor({ timeout: 5000 })
  assert.equal(new URL(page.url()).search, '')
  assert.deepEqual(errors, [])
  await context.close()
})

await check('cozmc-move-again hands over again even when nothing changed', async () => {
  const { page } = player
  const before = stats.deposits
  await page.goto(`${OLD}/?cozmc-move-again=1#/arcade`)
  await landed(page)
  assert.equal(stats.deposits, before + 1)
  assert.equal(new URL(page.url()).search, '', 'neither parameter is left behind')
})

await check('a redirect loop stops with a link instead of bouncing forever', async () => {
  const { context, page } = await fresh()
  // what a misconfigured cozmc.live -> cozmc.us redirect would do: send the visitor straight back, query and all
  await context.route(/^https:\/\/cozmc\.live\/\?.*cozmc-hop/, r => { const u = new URL(r.request().url()); return r.fulfill({ status: 302, headers: { location: `${OLD}/${u.search}${u.hash}` } }) })
  await page.goto(`${OLD}/#/arcade`)
  await page.getByText('COZMC has moved').waitFor({ timeout: 10_000 })
  assert.equal(new URL(page.url()).origin, OLD)
  assert.equal(await page.getByRole('link', { name: 'Go to cozmc.live' }).getAttribute('href'), `${NEW}/#/arcade`)
  await context.close()
})

await check('on a phone-sized screen the arrival works the same', async () => {
  const { context, page } = await fresh({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })
  await raw(page, OLD)
  await seed(page, { local: { 'cozmc-sfx': 'off' } })
  await page.goto(`${OLD}/#/home`)
  await landed(page)
  await appUp(page)
  const box = await page.getByRole('status').filter({ hasText: 'Your progress came with you' }).boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= 390, 'the notice fits the screen')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 390), true, 'no sideways scroll')
  await context.close()
})

await check('all of the above ran under netlify.toml\'s security headers, policy enforced, and nothing was blocked', async () => {
  const { context, page } = await fresh()
  for (const origin of [NEW, OLD]) {      // the headers as the page arrives: cozmc.us forwards the visitor straight after
    const headers = (await page.goto(`${origin}/#/about`, { waitUntil: 'commit' })).headers()
    assert.equal(headers['x-frame-options'], 'DENY', origin)
    assert.equal(headers['x-content-type-options'], 'nosniff', origin)
    assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin', origin)
    assert.equal(headers['content-security-policy'], netlifyHeaders('/')['content-security-policy-report-only'], `${origin}: the policy, enforced`)
  }
  await context.close()
  assert.deepEqual(reports, [], 'the policy would block these: add what the site needs to netlify.toml (or stop loading it)')
})

await player.context.close()
await browser.close()
server.close()
const failed = results.filter(([, ok]) => !ok).length
console.log(`\n${results.length - failed}/${results.length} passed`)
process.exit(failed ? 1 : 0)
