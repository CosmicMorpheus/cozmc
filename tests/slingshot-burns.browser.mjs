// Local component test of the Live burns panel on the Slingshot page (src/slingshot/BurnFeed.tsx): HumbleShaman's burn
// banner behind the total and his pixel flame in place of the emoji. No server, wallet, chain or network: the feed is
// mocked and the art is served from public/. From the repository root:
//   node tests/slingshot-burns.browser.mjs
// SLINGSHOT_SCREENSHOTS=<folder> saves screenshots of each case. WEB_FONTS=1 lets the page load the site's Google Fonts
// for them; without it the browser's own fonts stand in (wider than Saira, so text that fits here fits on the site).
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { extname, join, resolve, sep } from 'node:path'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { build } = require('esbuild')
const axePath = require.resolve('axe-core/axe.min.js')
const root = resolve(import.meta.dirname, '..')
const out = process.env.SLINGSHOT_SCREENSHOTS
if (out) mkdirSync(out, { recursive: true })
const webFonts = process.env.WEB_FONTS === '1'

// The feed, the links and the names are mocked; BurnFeed, the formatter and the site's CSS are the real ones.
const mock = `
  export const INDEXER_URL = 'https://indexer.test', APP_ADDRESS = 'SLINGSHOTAPP', NET = { appId: 1, assetId: 2 }
  export const txLink = id => 'https://explorer.test/tx/' + id
  export const accountLink = a => 'https://explorer.test/account/' + a
  export const useNfd = a => a.startsWith('ALICE') ? 'alice.algo' : null
  export function loadFeed() {
    window.loads++
    if (window.feed === 'pending') return new Promise(() => {})
    if (window.feed === 'down') return Promise.reject(new Error('indexer down'))
    return Promise.resolve(window.feed === 'empty' ? [] : window.items)
  }
`
const fixture = `
  import { StrictMode, useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { BurnFeed } from './src/slingshot/BurnFeed'
  const c = n => BigInt(Math.round(n * 1e6))
  const [A, B, C, D, E] = ['ALICE', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO'].map(p => p.padEnd(58, 'Q'))
  const t = Math.floor(Date.now() / 1000)
  const launch = (i, player, stake, multiplier, won, burn, more = {}) => ({ kind: 'launch', at: t - 60 * i, round: 900 - i, txid: 'TX' + i, player,
    stake: c(stake), multiplier, won, payout: won ? c(stake * multiplier) : 0n, burn: c(burn), free: false, byKeeper: false, ...more })
  window.items = [
    { kind: 'flight', at: t - 20, round: 901, txid: 'TXFLIGHT', player: A, stake: c(250), multiplier: 2, burn: c(2.5), free: false },
    launch(1, B, 1000, 3, true, 10),
    { kind: 'bonfire', at: t - 120, round: 898, txid: 'TXBONFIRE', amount: c(1250) },
    launch(3, C, 50, 5, false, 0.5, { free: true }),
    launch(4, D, 12345.678, 1.5, true, 123.46, { byKeeper: true }),
    { kind: 'expired', at: t - 300, round: 895, txid: 'TXEXPIRED', player: E, refund: true },
    ...[6, 7, 8, 9, 10, 11, 12, 13].map(i => launch(i, [A, B, C, D][i % 4], 40 * i, [1.5, 2, 3, 5, 10][i % 5], i % 3 === 0, 0.4 * i)),
  ]
  window.houses = {
    sample: { admin: 'ADMIN', burned: c(24525.64), burnDue: c(312.5), bets: 1287, wagered: c(2483814), burnBps: 100 },
    long: { admin: 'ADMIN', burned: c(1234567890.12), burnDue: 0n, bets: 98765432, wagered: c(123456789012), burnBps: 100 },
    zero: { admin: 'ADMIN', burned: 0n, burnDue: 0n, bets: 0, wagered: 0n, burnBps: 100 },
  }
  function Fixture() {
    const [house, setHouse] = useState(window.houses[window.house])
    window.setHouse = name => setHouse(window.houses[name])
    return <main id="main" className="wrap main"><div className="page"><div className="sling"><div className="sling__below">
      <BurnFeed house={house} />
    </div></div></div></main>
  }
  createRoot(document.getElementById('root')).render(<StrictMode><Fixture /></StrictMode>)
`
const bundle = (await build({
  stdin: { contents: fixture, loader: 'jsx', resolveDir: root },
  nodePaths: [require.resolve('react/package.json').replace(/[\\/]react[\\/]package.json$/, '')],
  jsx: 'automatic', write: false, bundle: true,
  define: { 'import.meta.env.DEV': 'false', 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'mocked', setup(b) {
    b.onResolve({ filter: /^\.\/(feed|config)$|^\.\.\/lib\/nfd$/ }, a => a.importer.endsWith(join('src', 'slingshot', 'BurnFeed.tsx')) ? { path: 'slingshot-fixture', namespace: 'mock' } : undefined)
    b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: mock, loader: 'js' }))
  } }],
})).outputFiles[0].text

const SITE = 'https://slingshot.test'
const fontLink = webFonts ? readFileSync(join(root, 'index.html'), 'utf8').match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)[0] : ''
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Live burns test</title>${fontLink}</head><body><div id="root"></div></body></html>`
const TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' }
const ASSETS = join(root, 'public', 'assets') + sep
const errors = []
let hold = null   // a promise that holds back the art, to look at the panel before it arrives

async function serve(route, served) {
  const url = new URL(route.request().url())
  if (url.origin === SITE && url.pathname === '/') return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html })
  const file = join(root, 'public', decodeURIComponent(url.pathname))
  if (url.origin === SITE && file.startsWith(ASSETS) && existsSync(file)) {
    served.push(url.pathname)
    if (hold) await hold
    return route.fulfill({ contentType: TYPES[extname(file)] ?? 'application/octet-stream', body: readFileSync(file) })
  }
  if (webFonts && /^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) return route.continue()
  errors.push('unexpected request: ' + url.href)
  return route.abort()
}

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const contexts = []
async function start({ width, height = 900, motion = 'reduce', scale = 2, feed = 'sample', house = 'sample', wait = true }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: motion })
  contexts.push(context)
  const served = []
  await context.route('**/*', route => serve(route, served))
  const page = await context.newPage()
  page.setDefaultTimeout(5000)
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(SITE + '/')
  await page.evaluate(([feed, house]) => Object.assign(window, { feed, house, loads: 0 }), [feed, house])
  await page.addStyleTag({ path: join(root, 'src/styles.css') })
  await page.addStyleTag({ path: join(root, 'src/slingshot/slingshot.css') })
  await page.addScriptTag({ content: bundle })
  await page.addScriptTag({ path: axePath })
  await page.locator('.sling__burned').waitFor()
  if (webFonts) await page.evaluate(() => document.fonts.ready)
  if (wait) await artLoaded(page, motion)
  return { page, served }
}
/** Waits until the panel's art has arrived and been decoded. */
async function artLoaded(page, motion) {
  const art = ['burn-banner.webp', 'flame.png', ...(motion === 'reduce' ? [] : ['flame-4frames.png'])]
  await page.evaluate(names => Promise.all(names.map(n => { const i = new Image(); i.src = '/assets/slingshot/' + n; return i.decode() })), art)
  await frames(page)
}
const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))))

/** Where the total sits on the banner. The art is drawn along the bottom at the full width, 2/15 as tall as wide, and
    its left 40% (480 of its 1200 pixels) is plain dark: nothing may sit right of that line and level with the art. */
const banner = page => page.evaluate(() => {
  const dl = document.querySelector('.sling__burned'), box = dl.getBoundingClientRect(), panel = dl.closest('.sling__feed').getBoundingClientRect()
  const artHeight = box.width * 160 / 1200, artTop = box.bottom - artHeight, dark = box.left + box.width * .4
  const lines = n => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()] }
  const texts = [], walk = document.createTreeWalker(dl, NodeFilter.SHOW_TEXT)
  for (let n; (n = walk.nextNode());) if (n.textContent.trim()) texts.push(n)
  const flame = dl.querySelector('.burn-flame').getBoundingClientRect()
  const boxes = [...texts.flatMap(n => lines(n).map(r => ({ what: n.textContent, r }))), { what: 'flame', r: flame }]
  const firstDigits = lines(dl.querySelector('.exact').firstChild)[0]
  const css = getComputedStyle(dl)
  return {
    layout: boxes.some(b => b.r.bottom > artTop + .5) ? 'beside' : 'above',
    onArt: boxes.filter(b => b.r.right > dark + .5 && b.r.bottom > artTop + .5).map(b => b.what),
    // the page clips what is wider than the screen (overflow-x: clip), so every digit must sit inside the banner
    outside: boxes.filter(b => b.r.left < box.left - .5 || b.r.right > box.right + .5).map(b => b.what),
    // at large text sizes a total may wrap after a thousands comma, never inside a group of digits
    split: [...dl.querySelector('.exact').childNodes].filter(n => n.nodeType === 3 && lines(n).length > 1).map(n => n.textContent),
    flameWithDigits: flame.right <= firstDigits.left + .5 && flame.top < firstDigits.bottom && flame.bottom > firstDigits.top,
    total: dl.querySelector('dd').textContent.replace(/\s/g, ''), size: getComputedStyle(dl.querySelector('dd')).fontSize,
    label: dl.querySelector('dt').textContent,
    height: box.height, artHeight, textHeight: dl.firstElementChild.getBoundingClientRect().height,
    inset: [box.left - panel.left, panel.right - box.right].map(x => Math.round(x * 100) / 100),
    background: [css.backgroundColor, css.backgroundImage.replace(/^url\("?[^"]*\/assets\//, '/assets/').replace(/"?\)$/, ''), css.backgroundPosition, css.backgroundSize, css.backgroundRepeat],
    statsBelow: document.querySelector('.sling__feed-stats').getBoundingClientRect().top >= box.bottom - .5,
    overflow: [dl, dl.closest('.sling__feed'), document.documentElement].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName),
  }
})
const icons = page => page.evaluate(() => [...document.querySelectorAll('.sling__feed .burn-flame')].map(e => {
  const s = getComputedStyle(e), r = e.getBoundingClientRect()
  return { total: e.classList.contains('burn-flame--total'), hidden: e.getAttribute('aria-hidden'), empty: !e.childNodes.length, size: [r.width, r.height],
    image: s.backgroundImage.replace(/^url\("?[^"]*\/assets\//, '/assets/').replace(/"?\)$/, ''), rendering: s.imageRendering,
    animations: e.getAnimations().map(a => [a.animationName, a.effect.getTiming().duration, a.effect.getTiming().iterations]) }
}))
const rows = page => page.evaluate(() => [...document.querySelectorAll('.sling__feed-list li')].map(li => {
  const burn = li.querySelector('.sling__feed-burn'), flame = burn.querySelector('.burn-flame'), when = li.querySelector(':scope > a')
  const amount = [...burn.childNodes].find(n => n.nodeType === 3 && n.textContent.trim()), range = document.createRange()
  range.selectNodeContents(amount)
  const a = range.getBoundingClientRect(), f = flame?.getBoundingClientRect(), w = when.getBoundingClientRect(), b = burn.getBoundingClientRect()
  const about = li.children[1].getBoundingClientRect()
  return { text: burn.textContent.trim(), left: b.left, right: b.right, bottom: b.bottom, aboutLeft: about.left, aboutTop: about.top,
    flame: f && { left: f.left, right: f.right, size: [f.width, f.height], middle: (f.top + f.bottom) / 2 },
    amount: { left: a.left, top: a.top, bottom: a.bottom, middle: (a.top + a.bottom) / 2 },
    when: { top: w.top, bottom: w.bottom, href: when.getAttribute('href'), target: when.target } }
}))
async function scan(page, id) {
  const violations = await page.evaluate(async () => (await axe.run('.sling__feed')).violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))]))
  if (violations.length) errors.push(id + ' accessibility: ' + JSON.stringify(violations))
}
async function shot(page, id) {
  if (out) await page.locator('.sling__feed').screenshot({ path: join(out, id + '.png'), animations: 'disabled' })
}
/** Whether the icon on screen is crisp. Every pixel must be one of the sprite's colours or the background's: smoothing
    blends them along every edge. Where each pixel of the 16×16 sprite takes a whole number of screen pixels, the icon
    must also be the sprite itself (flame.png is that sprite drawn at 4×). The file being 4× the sprite, smoothing only
    shows at the other sizes: the total's 24 px at device scale 1 or 3, or any flame at a scale such as 1.5. */
async function crisp(page, selector) {
  const icon = page.locator(selector).first()
  await icon.scrollIntoViewIfNeeded()
  const box = await icon.boundingBox(), dpr = await page.evaluate(() => devicePixelRatio)
  const glow = await page.addStyleTag({ content: '.sling__feed-total { text-shadow: none !important }' })   // the digits' glow reaches the icon
  await frames(page)
  const pad = 2, png = await page.screenshot({ clip: { x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }, animations: 'disabled' })
  await glow.evaluate(e => e.remove())
  return page.evaluate(async ({ b64, scale, reach }) => {
    const pixels = async src => {
      const i = new Image(); i.src = src; await i.decode()
      const g = new OffscreenCanvas(i.width, i.height).getContext('2d'); g.drawImage(i, 0, 0)
      return g.getImageData(0, 0, i.width, i.height)
    }
    const sprite = await pixels('/assets/slingshot/flame.png'), shot = await pixels('data:image/png;base64,' + b64)
    const rgb = (img, i) => [img.data[i], img.data[i + 1], img.data[i + 2]], near = (a, b) => a.every((v, k) => Math.abs(v - b[k]) <= 3)
    const colours = new Set()
    for (let i = 0; i < sprite.data.length; i += 4) if (sprite.data[i + 3] === 255) colours.add(rgb(sprite, i).join())
    for (let y = 0; y < shot.height; y++) for (let x = 0; x < shot.width; x++)   // the background: the edge of the shot, around the icon
      if (!x || !y || x === shot.width - 1 || y === shot.height - 1) colours.add(rgb(shot, (y * shot.width + x) * 4).join())
    const palette = [...colours].map(c => c.split(',').map(Number))
    let own = 0
    for (let i = 0; i < shot.data.length; i += 4) if (palette.some(c => near(c, rgb(shot, i)))) own++
    const result = { palette: own / (shot.data.length / 4), exact: null }
    if (!Number.isInteger(scale)) return result
    for (let oy = 0; oy <= reach; oy++) for (let ox = 0; ox <= reach; ox++) {   // the icon may sit a pixel or so off the clip's grid
      let opaque = 0, same = 0
      for (let y = 0; y < 16 * scale; y++) for (let x = 0; x < 16 * scale; x++) {
        const s = ((Math.floor(y / scale) * 4 + 2) * 64 + Math.floor(x / scale) * 4 + 2) * 4
        if (sprite.data[s + 3] < 255) continue
        opaque++
        const d = ((oy + y) * shot.width + ox + x) * 4
        if (oy + y < shot.height && ox + x < shot.width && near(rgb(shot, d), rgb(sprite, s))) same++
      }
      result.exact = Math.max(result.exact ?? 0, same / opaque)
    }
    return result
  }, { b64: png.toString('base64'), scale: box.width * dpr / 16, reach: 2 * pad * dpr })
}
async function assertCrisp(page, id) {
  for (const sel of ['.sling__feed-list .burn-flame', '.burn-flame--total']) {
    const { palette, exact } = await crisp(page, sel)
    assert.equal(palette, 1, `${id}: ${sel} is blurred (${palette} of its pixels are the sprite's or the background's colours)`)
    if (exact !== null) assert.equal(exact, 1, `${id}: ${sel} is not the sprite`)
  }
}
const check = name => console.log('PASS', name)

try {
  for (const width of [320, 360, 768, 1280]) for (const motion of ['reduce', 'no-preference']) {
    const id = `${width}-${motion === 'reduce' ? 'still' : 'flicker'}`
    const { page, served } = await start({ width, motion })
    await page.locator('.sling__feed-list li').nth(11).waitFor()

    // the total: real text, read from the house, all its digits, on the dark part of the banner
    const b = await banner(page)
    assert.equal(b.label, 'Burned by Slingshot')
    assert.equal(b.total, '24,838.14COZMC', 'burned + set aside, with the existing formatter')
    assert.deepEqual(b.onArt, [], `${id}: text over the bright part of the banner`)
    assert.deepEqual(b.outside, [], `${id}: text outside the banner`)
    assert.ok(b.flameWithDigits, `${id}: the flame left the first digits`)
    assert.deepEqual(b.split, [])
    assert.deepEqual(b.overflow, [], `${id}: something is wider than its box`)
    assert.deepEqual(b.inset, [1, 1], 'the banner spans the panel inside its border')
    assert.deepEqual(b.background, ['rgb(10, 8, 6)', '/assets/slingshot/burn-banner.webp', '100% 100%', '100% auto', 'no-repeat'])
    assert.ok(b.statsBelow, 'launches, staked and burn per launch sit below the banner')
    if (width === 320) assert.equal(b.layout, 'above')
    if (width >= 768) assert.equal(b.layout, 'beside')
    if (b.layout === 'beside') assert.ok(Math.abs(b.height - Math.max(b.artHeight, b.textHeight)) < 1, `${id}: banner ${b.height} tall, art ${b.artHeight}`)
    else assert.ok(Math.abs(b.height - (b.textHeight + b.artHeight)) < 1, `${id}: the art goes below the text`)
    assert.match(await page.locator('.sling__feed-stats').innerText(), /Launches\s+1,287\s+Staked\s+2\.5M\s+Burn per launch\s+1%/i)
    assert.match(await page.locator('.sling__feed').innerText(), /312\.5 COZMC of that is set aside/)

    // the flames: decorative, crisp, sized, and only the total's flickers, only when motion is allowed
    const all = await icons(page)
    assert.equal(all.length, 1 + 11, 'the total and every row with a burn (12 rows shown, one expired)')
    assert.ok(all.every(i => i.hidden === 'true' && i.empty && i.rendering === 'pixelated'))
    assert.doesNotMatch(await page.locator('.sling__feed').innerText(), /🔥/u)
    const big = width > 480 ? 24 : 16
    assert.deepEqual(all.filter(i => i.total).map(i => i.size), [[big, big]])
    assert.ok(all.filter(i => !i.total).every(i => i.size[0] === 16 && i.size[1] === 16 && i.image === '/assets/slingshot/flame.png' && !i.animations.length))
    const total = all.find(i => i.total)
    if (motion === 'reduce') {
      assert.equal(total.image, '/assets/slingshot/flame.png')
      assert.deepEqual(total.animations, [])
      assert.ok(!served.includes('/assets/slingshot/flame-4frames.png'), 'the frames are not even loaded when motion is reduced')
    } else {
      assert.equal(total.image, '/assets/slingshot/flame-4frames.png')
      assert.deepEqual(total.animations, [['burn-flicker', 640, Infinity]])
      const steps = await page.evaluate(() => {
        const e = document.querySelector('.burn-flame--total'), [a] = e.getAnimations()
        a.pause()
        const at = [0, 159, 160, 320, 480, 639].map(t => { a.currentTime = t; return getComputedStyle(e).backgroundPositionX })
        a.play()
        return at
      })
      assert.deepEqual(steps, ['0px', '0px', `-${big}px`, `-${2 * big}px`, `-${3 * big}px`, `-${3 * big}px`], 'four frames, 160 ms each')
    }
    await assertCrisp(page, id)

    // the rows: one column of flames and amounts, each on the line of its time link, links intact
    const list = await rows(page)
    assert.equal(list.length, 12)
    assert.ok(list.every(r => Math.abs(r.left - list[0].left) < .5), 'every burn starts in the same column')
    for (const r of list) {
      assert.ok(r.amount.top < r.when.bottom && r.amount.bottom > r.when.top, `${id}: ${r.text} is not on the line of its time`)
      assert.match(r.when.href, /^https:\/\/explorer\.test\/tx\/TX/)
      assert.equal(r.when.target, '_blank')
      if (width > 560) assert.ok(r.aboutLeft >= r.right, 'the description is in the next column')
      else assert.ok(r.aboutTop >= r.bottom - 1, 'the description is on the next line')
      if (!r.flame) { assert.equal(r.text, '–'); continue }
      assert.deepEqual(r.flame.size, [16, 16])
      assert.ok(Math.abs(r.flame.left - r.left) < .5 && r.amount.left >= r.flame.right, `${id}: ${r.text}: the flame comes first`)
      assert.ok(Math.abs(r.flame.middle - r.amount.middle) <= 3, `${id}: ${r.text}: the flame is ${r.flame.middle - r.amount.middle}px off the amount's middle`)
    }
    assert.deepEqual(list.slice(0, 6).map(r => r.text), ['2.5', '10', '1,250', '0.5', '123.46', '–'])
    const links = await page.locator('.sling__feed-list a').evaluateAll(as => as.map(a => [a.textContent, a.getAttribute('href')]))
    assert.ok(links.some(([t, h]) => t === 'alice.algo' && h === 'https://explorer.test/account/' + 'ALICE'.padEnd(58, 'Q')), 'a wallet with a name')
    assert.ok(links.some(([t, h]) => t === 'BRAV…QQQQ' && h.endsWith('BRAVO'.padEnd(58, 'Q'))), 'a wallet without one')
    assert.ok(links.some(([t, h]) => t === 'Bonfire' && h === '#/community/bonfire'))
    await scan(page, id)
    await shot(page, id)

    // the expand control
    await page.getByRole('button', { name: 'Show the last 14' }).click()
    assert.equal(await page.locator('.sling__feed-list li').count(), 14)
    assert.equal(await page.locator('.sling__feed .burn-flame').count(), 1 + 13)
    await page.getByRole('button', { name: 'Show fewer' }).click()
    assert.equal(await page.locator('.sling__feed-list li').count(), 12)
    check(`banner, flames, rows, links and expand control at ${width}px, motion ${motion === 'reduce' ? 'reduced' : 'allowed'}`)

    // a long total, and (at the narrow widths) twice the text size: every digit kept, still clear of the art
    await page.evaluate(() => window.setHouse('long'))
    await page.locator('.sling__burned dd', { hasText: '890.12' }).waitFor()
    const long = await banner(page)
    assert.equal(long.total, '1,234,567,890.12COZMC')
    assert.deepEqual([long.onArt, long.outside, long.split, long.overflow, long.flameWithDigits], [[], [], [], [], true], `${id}: long total ${JSON.stringify(long)}`)
    if (motion === 'reduce') await shot(page, `${width}-long-total`)
    if (width <= 360 && motion === 'reduce') {
      await page.locator('.sling__burned').scrollIntoViewIfNeeded()
      await page.addStyleTag({ content: `.sling__feed dt { font-size: 22px } .sling__feed .sling__feed-total { font-size: 48px }
        .sling__feed-total small { font-size: 24px } .sling__feed .burn-flame--total { font-size: 32px }` })
      await frames(page)   // measured at once, the total could still report its old size
      const large = await banner(page)
      assert.equal(large.size, '48px')
      assert.deepEqual([large.layout, large.onArt, large.outside, large.split, large.overflow, large.flameWithDigits], ['above', [], [], [], [], true], `${id}: large text ${JSON.stringify(large)}`)
      await shot(page, `${width}-long-total-large-text`)
      check(`long total at ${width}px, also at twice the text size`)
    } else check(`long total at ${width}px`)
  }

  // the sizes where smoothing would show: 24 px at device scale 1 or 3, 16 px at 1.5
  for (const [width, scale] of [[1280, 1], [1280, 3], [360, 1.5], [360, 3]]) {
    const { page } = await start({ width, scale })
    await assertCrisp(page, `${width}px at device scale ${scale}`)
  }
  check('flames crisp at device scales 1, 1.5 and 3')

  // reading the chain: the total is there from the house's numbers, and nothing moves when the art arrives
  {
    let release
    hold = new Promise(r => { release = r })
    const { page } = await start({ width: 360, feed: 'pending', wait: false })
    await page.getByText('Reading the chain…').waitFor()
    const before = await page.evaluate(() => [...document.querySelectorAll('.sling__burned dd, .sling__burned dt, .sling__feed-stats')].map(e => JSON.stringify(e.getBoundingClientRect())))
    assert.equal((await banner(page)).total, '24,838.14COZMC')
    release(); hold = null
    await artLoaded(page, 'reduce')
    const after = await page.evaluate(() => [...document.querySelectorAll('.sling__burned dd, .sling__burned dt, .sling__feed-stats')].map(e => JSON.stringify(e.getBoundingClientRect())))
    assert.deepEqual(after, before, 'the art arriving moved the text')
    await scan(page, 'loading')
    await shot(page, '360-loading')
    check('loading: the total shows at once, and the art moves nothing when it arrives')
  }
  // no launches yet
  {
    const { page } = await start({ width: 360, feed: 'empty', house: 'zero' })
    await page.getByText('No launches yet. The first one shows up here within seconds.').waitFor()
    const b = await banner(page)
    assert.deepEqual([b.total, b.onArt, b.outside, b.overflow], ['0COZMC', [], [], []])
    assert.equal(await page.locator('.sling__feed-list').count(), 0)
    assert.doesNotMatch(await page.locator('.sling__feed').innerText(), /set aside/)
    await scan(page, 'empty')
    await shot(page, '360-empty')
    check('empty: no launches yet, a total of 0')
  }
  // the indexer is down, then back
  {
    const { page } = await start({ width: 1280, feed: 'down' })
    await page.getByText('Couldn’t read the history just now.').waitFor()
    await scan(page, 'down')
    await shot(page, '1280-down')
    await page.evaluate(() => { window.feed = 'sample' })
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.locator('.sling__feed-list li').nth(11).waitFor()
    check('indexer down: Try again reads the history')
  }
} finally {
  await Promise.all(contexts.map(c => c.close().catch(() => {})))
  await browser.close()
}
assert.deepEqual(errors, [])
console.log('Live burns: all checks passed' + (out ? `; screenshots in ${out}` : ''))
