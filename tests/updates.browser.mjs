/* How an update reaches a returning visitor, in real Chrome, on the built site in dist (npm run test:browser -- updates).
   The test serves dist itself, with Netlify's caching rules, and replaces a picture under the same file name:
   - the first visit after that shows the new one, with no other file changed;
   - offline, the new one is what was kept; when the server is slow or fails, the kept one shows;
   - a new release name (sw-manifest.js) installs a new worker, which clears the older release's cache.
   Outside requests are blocked. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { extname, join, resolve } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const dist = resolve(import.meta.dirname, '../dist')
const PICTURE = '/assets/cosmic-pool/cover.webp'
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.webmanifest': 'application/manifest+json' }
const replaced = new Map()       // path → the new release's bytes
let picture = 'ok'               // or 'slow' (answers after 8 seconds) or 'broken' (500)
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname, file = join(dist, path === '/' ? 'index.html' : path)
  const body = replaced.get(path) ?? (existsSync(file) && statSync(file).isFile() ? readFileSync(file) : null)
  if (!body) return res.writeHead(404).end()
  if (path === PICTURE && picture === 'broken') return res.writeHead(500).end()
  const etag = `"${createHash('sha1').update(body).digest('hex')}"`
  const headers = { ETag: etag, 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream',
    'Cache-Control': path.startsWith('/static/') ? 'public, max-age=31536000, immutable' : 'public,max-age=0,must-revalidate' }
  const answer = () => (req.headers['if-none-match'] === etag ? res.writeHead(304, headers).end() : res.writeHead(200, headers).end(body))
  path === PICTURE && picture === 'slow' ? setTimeout(answer, 8000) : answer()
})
await new Promise(done => server.listen(0, '127.0.0.1', done))
const SITE = `http://127.0.0.1:${server.address().port}`
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
try {
  const context = await browser.newContext()
  await context.route(u => !u.href.startsWith(SITE), route => route.abort())
  const page = await context.newPage()
  const visit = async () => { await page.goto('about:blank'); await page.goto(`${SITE}/#/home`) }
  const shown = () => page.evaluate(f => fetch(f).then(r => r.text()).then(t => t.length > 100 ? 'original' : t), PICTURE)
  const until = async (what, check) => {
    for (const t0 = Date.now(); !await check(); await page.waitForTimeout(100)) assert.ok(Date.now() - t0 < 15000, what)
  }
  const kept = () => page.evaluate(f => caches.match(f).then(r => r?.text()).then(t => t && t.length > 100 ? 'original' : t), PICTURE)

  await visit()
  await page.evaluate(() => navigator.serviceWorker.ready)
  await until('the worker controls the page', async () => { await visit(); return page.evaluate(() => !!navigator.serviceWorker.controller) })
  assert.equal(await shown(), 'original')
  await until('the worker keeps the picture', async () => await kept() === 'original')

  replaced.set(PICTURE, Buffer.from('second'))
  await visit()
  assert.equal(await shown(), 'second', 'the first visit after a picture is replaced shows the new one')
  await until('the new picture is kept', async () => await kept() === 'second')

  await context.setOffline(true)
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  await visit()
  assert.equal(await shown(), 'second', 'offline, the kept picture shows')
  await context.setOffline(false)

  replaced.set(PICTURE, Buffer.from('third'))
  picture = 'broken'
  assert.equal(await shown(), 'second', 'when the server fails, the kept picture shows')
  picture = 'slow'
  const t0 = Date.now()
  assert.equal(await shown(), 'second', 'when the server is slow, the kept picture shows')
  assert.ok(Date.now() - t0 < 6000, 'without waiting for the server')
  await until('the slow answer is kept for next time', async () => await kept() === 'third')
  picture = 'ok'

  const shells = () => page.evaluate(() => caches.keys().then(names => names.filter(n => n.startsWith('cozmc-shell-'))))
  const [before] = await shells()
  replaced.set('/sw-manifest.js', Buffer.from(readFileSync(join(dist, 'sw-manifest.js'), 'utf8').replace(/"version":"[^"]*"/, '"version":"next-release"')))
  await visit()
  await until('the next release’s worker takes over and clears the older cache', async () => (await shells()).join() === 'cozmc-shell-next-release')
  assert.notEqual(before, 'cozmc-shell-next-release')
  assert.equal(await shown(), 'third')
  console.log('Update checks passed: a replaced picture shows on the first visit, kept offline and when the server is slow or fails; a new release clears the older cache.')
} finally {
  await browser.close()
  server.closeAllConnections(); server.close()
}
