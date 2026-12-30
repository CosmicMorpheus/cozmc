/* The security headers in netlify.toml, on the built site served the way Netlify serves it.
   Runs with the others in npm run test:browser, which builds dist with the live switches first. On its own:
   npm run build, then node tests/headers.browser.mjs

   The stand-in for Netlify sends each file with the headers netlify.toml gives its path (tests/netlify-headers.mjs
   reads them with Netlify's own parser), but it ENFORCES the Content-Security-Policy that Netlify only reports for
   now: anything the policy would block fails here before it can block a visitor. The test goes through every page,
   plays music and opens each wallet's connect pop-up, on a computer and on a phone, and expects no report.
   Nothing leaves the machine. The browser checks each request against the policy first; then the test answers
   requests for other addresses with stand-ins (YouTube, Google Fonts, Pera's and Defly's bridge lists) or refuses
   them, and no other address resolves. */
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join, resolve, sep } from 'node:path'
import { createRequire } from 'node:module'
import { netlifyHeaders } from './netlify-headers.mjs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')

const dist = resolve('dist')
if (!existsSync(join(dist, 'index.html'))) { console.error('No dist/index.html: build the site first (npm run build).'); process.exit(2) }

// The types Netlify sends (as cozmc.live does, 19 Dec 2026). It has none for .webmanifest and sends
// application/octet-stream, so here, as on Netlify, the manifest's type comes from netlify.toml alone.
const TYPES = {
  '.html': 'text/html; charset=UTF-8', '.js': 'application/javascript; charset=UTF-8', '.css': 'text/css; charset=UTF-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=UTF-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.webm': 'video/webm', '.ttf': 'font/ttf',
}

// ---- the stand-in for Netlify: the built files, each with its headers
const server = createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  // another site that tries to show COZMC in a frame, with the headers exactly as Netlify sends them (?as-sent)
  if (req.headers.host?.startsWith('framer.test')) {
    res.writeHead(200, { 'content-type': 'text/html; charset=UTF-8' })
    return res.end(`<!doctype html><title>Another site</title><iframe src="${SITE}/?as-sent" width="600" height="400"></iframe>`)
  }
  const path = decodeURIComponent(url.pathname)
  const file = join(dist, path === '/' ? 'index.html' : path)
  if (!file.startsWith(dist + sep) || !existsSync(file) || statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' })
    return res.end('<!doctype html><title>Not found</title>')
  }
  // ?as-sent: exactly what Netlify will send (the policy only reported); otherwise the policy enforced
  res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', ...netlifyHeaders(url.pathname, { enforce: !url.searchParams.has('as-sent') }) })
  res.end(readFileSync(file))
})
await new Promise(r => server.listen(0, '127.0.0.1', r))
const SITE = `http://127.0.0.1:${server.address().port}`
const POLICY = netlifyHeaders('/')['content-security-policy-report-only']

// ---- stand-ins for the other addresses the pages use
const YOUTUBE_PLAYER = `window.YT = { PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 },
  Player: function (el, o) {
    var f = document.createElement('iframe'), p = this, state = -1
    f.src = 'https://www.youtube.com/embed/' + o.videoId + '?enablejsapi=1&origin=' + encodeURIComponent(location.origin)
    f.width = o.width; f.height = o.height; f.title = 'Stand-in video'
    el.replaceWith(f)
    var set = function (s) { state = s; o.events.onStateChange({ data: s }) }
    p.getPlayerState = function () { return state }
    p.playVideo = function () { set(1) }
    p.pauseVideo = function () { set(2) }
    p.unMute = p.setVolume = p.loadVideoById = p.cueVideoById = p.destroy = function () {}
    p.isMuted = function () { return false }
    p.getCurrentTime = function () { return 0 }
    p.getVideoData = function () { return { title: 'Stand-in song' } }
    setTimeout(function () { o.events.onReady({ target: p }) }, 0)
  } }
window.onYouTubeIframeAPIReady && window.onYouTubeIframeAPIReady()`
const json = value => ({ contentType: 'application/json', body: JSON.stringify(value) })
const STUBS = [
  // Google Fonts: a stylesheet naming the font files, so the pages ask for those too (they are refused)
  [/^https:\/\/fonts\.googleapis\.com\/css2\?/, url => ({ contentType: 'text/css', body: url.searchParams.getAll('family').map(f => f.split(':')[0])
    .map(f => `@font-face { font-family: '${f}'; src: url(https://fonts.gstatic.com/s/stand-in/${encodeURIComponent(f)}.woff2) format('woff2'); }`).join('\n') })],
  // YouTube: like the real loader, it loads the player library from YouTube, which puts the video in a frame
  [/^https:\/\/www\.youtube\.com\/iframe_api$/, () => ({ contentType: 'application/javascript',
    body: `var s = document.createElement('script'); s.src = 'https://www.youtube.com/s/player/stand-in/www-widgetapi.vflset/www-widgetapi.js'; document.head.appendChild(s)` })],
  [/^https:\/\/www\.youtube\.com\/s\/player\//, () => ({ contentType: 'application/javascript', body: YOUTUBE_PLAYER })],
  [/^https:\/\/www\.youtube\.com\/embed\//, () => ({ contentType: 'text/html', body: '<!doctype html><title>Stand-in video</title>' })],
  // Pera's and Defly's bridge lists. The real lists name their WalletConnect servers at run time; these name
  // stand-ins on Pera's and Defly's own domains, where the policy expects them. A test deploy checks the real ones.
  [/^https:\/\/wc\.perawallet\.app\/config\.json$/, () => json({ servers: ['https://stand-in-bridge.perawallet.app'], web_wallet: false, use_sound: true, silent: false })],
  [/^https:\/\/static\.defly\.app\/wc-bridge-servers\.json$/, () => json({ servers: ['https://stand-in-bridge.defly.app'], use_sound: true, silent: false })],
]

const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  // nothing reaches the network: no proxy, framer.test is the stand-in, and no other name resolves
  args: ['--proxy-server=direct://', '--host-resolver-rules=MAP framer.test 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'],
})

/** A browser context that records policy reports, page errors and every request for another address. */
async function visitor(options = {}) {
  const context = await browser.newContext(options)
  const log = { reports: [], errors: [], seen: new Map() }
  const see = (host, how) => { if (!log.seen.has(host)) log.seen.set(host, new Set()); log.seen.get(host).add(how) }
  await context.exposeBinding('__cozmcPolicyReport', ({ frame }, r) => { log.reports.push({ ...r, page: frame.url() }) })
  await context.addInitScript(() => document.addEventListener('securitypolicyviolation', e => window.__cozmcPolicyReport?.({
    directive: e.effectiveDirective, blocked: e.blockedURI, source: e.sourceFile ? `${e.sourceFile}:${e.lineNumber}` : '', sample: e.sample })))
  await context.route('**/*', route => {
    const request = route.request(), url = new URL(request.url())
    if (url.origin === SITE || url.hostname === 'framer.test') return route.continue()
    // only requests the policy let through get here
    see(url.host, request.serviceWorker() ? 'service worker' : request.resourceType())
    const stub = STUBS.find(([pattern]) => pattern.test(url.href))
    return stub ? route.fulfill(stub[1](url)) : route.abort('blockedbyclient')
  })
  context.on('page', page => {
    page.on('pageerror', e => log.errors.push(String(e).split('\n')[0].slice(0, 200)))
    page.on('websocket', ws => see(new URL(ws.url()).host, 'websocket'))
  })
  return { context, log }
}

const results = []
async function check(name, fn) {
  try { await fn(); results.push([name, true]); console.log(`ok   ${name}`) }
  catch (e) { results.push([name, false]); console.log(`FAIL ${name}\n     ${String(e?.stack ?? e).split('\n').slice(0, 12).join('\n     ')}`) }
}
const noReports = log => assert.deepEqual(log.reports, [], 'the policy would block these: add what the site needs to netlify.toml (or stop loading it)')
const expectSeen = (log, hosts) => {
  const missing = hosts.filter(h => !log.seen.has(h))
  assert.deepEqual(missing, [], `never asked for (the flow changed, or the policy blocked it): ${missing.join(', ')}`)
}
const pause = ms => new Promise(r => setTimeout(r, ms))

// ---- the headers themselves
await check('every page and file has the headers, as Netlify will send them', async () => {
  assert.ok(POLICY, 'netlify.toml sets Content-Security-Policy-Report-Only for /*')
  const script = readdirSync(join(dist, 'static')).find(f => f.endsWith('.js'))
  for (const path of ['/', '/sw.js', '/sw-manifest.js', '/manifest.webmanifest', '/robots.txt', `/static/${script}`, '/assets/cozmc-og-v5.jpg']) {
    const r = await fetch(`${SITE}${path}?as-sent`)
    await r.arrayBuffer()
    assert.equal(r.status, 200, `${path} is in the build`)
    const h = r.headers
    assert.equal(h.get('x-frame-options'), 'DENY', path)
    assert.equal(h.get('x-content-type-options'), 'nosniff', path)
    assert.equal(h.get('referrer-policy'), 'strict-origin-when-cross-origin', path)
    assert.equal(h.get('content-security-policy-report-only'), POLICY, path)
    assert.equal(h.get('content-security-policy'), null, `${path}: the policy is only reported for now`)
  }
  const manifest = await fetch(`${SITE}/manifest.webmanifest?as-sent`)
  assert.equal(manifest.headers.get('content-type'), 'application/manifest+json')
  JSON.parse(await manifest.text())
  const cached = await fetch(`${SITE}/static/${script}?as-sent`)
  await cached.arrayBuffer()
  assert.equal(cached.headers.get('cache-control'), 'public, max-age=31536000, immutable', 'the /static/ rule still applies')
})

await check('the policy: one line; no inline or eval scripts; no plugins; no other site may frame the pages', () => {
  assert.doesNotMatch(POLICY, /[\r\n]/)
  const d = Object.fromEntries(POLICY.split(';').map(x => x.trim().split(/\s+/)).map(([name, ...values]) => [name, values]))
  assert.deepEqual(d['default-src'], ["'self'"])
  for (const name of ['script-src', 'style-src', 'connect-src', 'frame-src', 'worker-src', 'img-src', 'font-src', 'media-src']) assert.ok(d[name], `${name} is set`)
  assert.ok(!d['script-src'].some(v => /^'unsafe-|^\*$|^(https?|data|blob):$/.test(v)), `script-src: ${d['script-src'].join(' ')}`)
  assert.ok(!d['worker-src'].some(v => /^'unsafe-|^\*$|^(https?|data):$/.test(v)), `worker-src: ${d['worker-src'].join(' ')}`)
  assert.ok(!d['connect-src'].some(v => /^\*$|^(https?|wss?):$/.test(v)), `connect-src names its addresses: ${d['connect-src'].join(' ')}`)
  for (const [name, value] of [['object-src', "'none'"], ['base-uri', "'self'"], ['form-action', "'self'"], ['frame-ancestors', "'none'"]]) assert.deepEqual(d[name], [value], name)
})

await check('the stand-in knows the type Netlify sends for every kind of file in the build', () => {
  const kinds = new Set()
  const walk = dir => readdirSync(dir, { withFileTypes: true }).forEach(e => e.isDirectory() ? walk(join(dir, e.name)) : kinds.add(extname(e.name)))
  walk(dist)
  kinds.delete('.webmanifest')     // its type comes from netlify.toml (checked above)
  assert.deepEqual([...kinds].filter(k => !TYPES[k]), [], 'add the type Netlify sends for these to TYPES (curl -I one of them on cozmc.live)')
})

await check('another site can\'t show the pages in a frame', async () => {
  const { context } = await visitor()
  const page = await context.newPage()
  const refused = page.waitForEvent('console', m => /Refused to display .* in a frame because it set 'X-Frame-Options' to 'deny'/i.test(m.text()))
  await page.goto(`http://framer.test:${server.address().port}/`)
  await refused
  const frame = page.frames().find(f => f !== page.mainFrame())
  assert.ok(frame, 'the frame is there')
  assert.ok(!frame.url().startsWith(SITE), `the frame shows an error page, not the site (${frame.url()})`)
  await context.close()
})

// ---- the site under the policy
const ROUTES = ['', 'cozmling', 'arcade', 'arcade/stardust-run', 'arcade/nightshift-salvage', 'arcade/adrift', 'arcade/playtest-lab', 'arcade/boards', 'arcade/prizes',
  'arcade/giveaway', 'arcade/card', 'arcade/how-to-play', 'community/holders', 'community/bonfire', 'community/wisdom',
  'community/gallery', 'community/token', 'about',
  'community/gallery/zodiac-starprints/bex-v31-leo', 'holo-studio']

async function throughEveryPage(page) {
  for (const route of ROUTES) {
    await page.evaluate(r => { location.hash = `#/${r}` }, route)
    await pause(500)
    // the Holo Studio, until its card is drawn: only then has it asked for everything it needs
    if (route === 'holo-studio') await page.locator('[data-holo-status="holo"]').waitFor({ timeout: 20_000 })
    // to the bottom and back, so whatever loads when it comes into view does
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 700) { scrollTo(0, y); await new Promise(r => setTimeout(r, 120)) }
      scrollTo(0, 0)
    })
  }
}

/** Opens the wallet picker and tries each wallet: Pera's and Defly's pop-ups are left a moment to load their fonts,
    animation, sound and bridge connection, then closed; Lute's window (at lute.app, refused here) is closed;
    Exodus, a browser extension, isn't installed. `launch` presses Pera's "Launch Pera Wallet" (on a phone). */
async function eachWallet(page, context, { launch = false } = {}) {
  await page.evaluate(() => { location.hash = '#/' })
  await page.getByRole('button', { name: 'Connect', exact: true }).click()
  const picker = page.getByRole('dialog', { name: 'Connect a wallet' })
  await picker.waitFor()
  for (const name of ['Pera', 'Defly']) {
    await picker.getByRole('button', { name }).click()
    const id = `#${name.toLowerCase()}-wallet-connect-modal-wrapper`
    await page.locator(id).waitFor({ state: 'attached', timeout: 20_000 })
    if (launch && name === 'Pera') {
      const opened = context.waitForEvent('page', { timeout: 5_000 }).catch(() => null)
      await page.locator(`${id} >> text=Launch Pera Wallet`).first().click()
      const tab = await opened
      await tab?.close()
    }
    await pause(3000)
    await page.evaluate(sel => document.querySelector(sel)?.remove(), id)       // as if closed by the visitor
    await picker.getByText(`${name} closed before the connection finished`).waitFor({ timeout: 15_000 })
  }
  const popup = context.waitForEvent('page')
  await picker.getByRole('button', { name: 'Lute' }).click()
  await (await popup).close()
  await picker.getByRole('button', { name: 'Lute' }).and(page.locator(':enabled')).waitFor({ timeout: 15_000 })
  await picker.getByRole('button', { name: 'Exodus' }).click()
  await picker.getByText("Couldn't connect to Exodus").waitFor({ timeout: 15_000 })
  await page.keyboard.press('Escape')
}

const computer = await visitor({ viewport: { width: 1280, height: 900 } })
await check('on a computer: every page, the music and each wallet\'s pop-up, with nothing the policy would block', async () => {
  const { context, log } = computer
  const page = await context.newPage()
  await page.goto(`${SITE}/`)
  await page.locator('iframe[src^="https://www.youtube.com/embed/"]').waitFor({ state: 'attached', timeout: 20_000 })
  await throughEveryPage(page)
  await eachWallet(page, context)
  await pause(1000)
  noReports(log)
  expectSeen(log, ['fonts.googleapis.com', 'fonts.gstatic.com', 'mainnet-api.algonode.cloud', 'mainnet-idx.algonode.cloud', 'www.youtube.com',
    'wc.perawallet.app', 'stand-in-bridge.perawallet.app', 'static.defly.app', 'stand-in-bridge.defly.app'])
})

await check('the offline service worker\'s own requests follow the policy too (it fetches the fonts for the pages)', async () => {
  const { context, log } = computer
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 20_000 })
  assert.match(worker.url(), /\/sw\.js$/)
  const page = context.pages()[0]
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()                      // now the worker answers the page's requests, fonts included
  await page.waitForLoadState('load')
  await pause(1500)
  assert.ok([...log.seen.entries()].some(([host, how]) => host === 'fonts.googleapis.com' && how.has('service worker')),
    `the service worker fetched Google Fonts (seen: ${[...log.seen].map(([h, how]) => `${h} ${[...how]}`).join('; ')})`)
  noReports(log)
})

await check('on a phone: every page, the music and each wallet (Pera launched), with nothing the policy would block', async () => {
  const { context, log } = await visitor({ ...devices['iPhone 13'] })
  const page = await context.newPage()
  await page.goto(`${SITE}/`)
  await page.locator('iframe[src^="https://www.youtube.com/embed/"]').waitFor({ state: 'attached', timeout: 20_000 })
  await throughEveryPage(page)
  await eachWallet(page, context, { launch: true })
  await pause(1000)
  noReports(log)
  // Pera's waiting screen: its animation (fetched inside a worker) and its sound
  expectSeen(log, ['www.youtube.com', 'wc.perawallet.app', 'stand-in-bridge.perawallet.app', 's3.amazonaws.com', 'static.defly.app', 'stand-in-bridge.defly.app'])
  await context.close()
})

const hosts = [...computer.log.seen].map(([host, how]) => `${host} (${[...how].join(', ')})`)
console.log(`\nother addresses asked for, all within the policy: ${hosts.join('; ')}`)
if (computer.log.errors.length) console.log(`page errors (stand-ins refuse most requests, so some are expected):\n  ${[...new Set(computer.log.errors)].join('\n  ')}`)
await computer.context.close()
await browser.close()
server.close()
const failed = results.filter(([, ok]) => !ok)
console.log(`\n${results.length - failed.length} of ${results.length} passed`)
process.exit(failed.length ? 1 : 0)
