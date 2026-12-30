// The visitor's browser translates the site, as Chrome and Edge do: no page may stop working for it (src/lib/translated.ts).
// Runs the built site from dist in real Chrome. No server and no outside traffic: every other address is refused, and the
// translation is done here, the way Google's is (watched on 30 Dec 2026): it puts <font><font>…</font></font> in front of each
// text, then takes the texts out; what is new on the page follows; a text that it has had is passed over.
// Two places broke first, and they are waited for here: the number of wishes in the strip across the top of every page, which comes with the
// burns (made up here: three of them, once the page is translated), and a line about farms on Home.
// From the repository root, after `npm run build`, with Playwright available:
//   node tests/translated.browser.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { local } from './offline.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const site = 'http://127.0.0.1:5264'
const PAGES = ['home', 'starprints', 'arcade', 'arcade/playtest-lab', 'arcade/boards', 'arcade/prizes', 'arcade/card', 'arcade/how-to-play', 'arcade/cosmic-pool', 'community/holders', 'community/bonfire',
  'community/wisdom', 'community/gallery', 'community/gallery/zodiac-starprints', 'community/token', 'event-horizon/slingshot', 'about', 'holo-studio']
const BONFIRE = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'
const BURNS = { transactions: [1, 2, 3].map(n => ({ id: `BURN${n}`, sender: BONFIRE, 'confirmed-round': n, 'round-time': 1_790_000_000 + n, 'asset-transfer-transaction': { receiver: BONFIRE, amount: 1_000_000 } })) }
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})

/** Translated words are marked with a dot in front, so that a test can tell them. */
function translate() {
  const had = new WeakSet()
  const swap = texts => {
    const pairs = texts.filter(t => t.isConnected && !had.has(t) && t.data.trim() && !t.parentElement.closest('font, script, style, textarea, svg, title')).map(t => {
      had.add(t)
      const font = document.createElement('font'); font.append(document.createElement('font')); font.firstChild.textContent = '·' + t.data
      t.parentNode.insertBefore(font, t)
      return t
    })
    pairs.forEach(t => t.remove())
  }
  const textsIn = node => { if (node.nodeType === 3) return [node]; const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT), found = []; while (walk.nextNode()) found.push(walk.currentNode); return found }
  addEventListener('DOMContentLoaded', () => {
    swap(textsIn(document.body))
    new MutationObserver(records => { const fresh = records.flatMap(r => [...r.addedNodes]); setTimeout(() => swap(fresh.flatMap(textsIn))) }).observe(document.body, { childList: true, subtree: true })
  })
}
/** The site as it was before the repair: nothing may change how nodes are put in and taken out. */
function withoutRepair() {
  for (const name of ['removeChild', 'insertBefore', 'appendChild']) { const own = Node.prototype[name]; Object.defineProperty(Node.prototype, name, { get: () => own, set() {} }) }
}

async function open(viewport, ...scripts) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await local(context, site, 'dist')
  await context.route(url => url.pathname === '/v2/transactions' && url.searchParams.get('address') === BONFIRE && url.searchParams.get('address-role') === 'receiver', async route => {
    await new Promise(done => setTimeout(done, 1500))
    await route.fulfill({ json: BURNS, headers: { 'access-control-allow-origin': '*' } }).catch(() => {})
  })
  const page = await context.newPage(), stopped = []
  page.on('pageerror', e => stopped.push(e.message))
  page.on('console', m => { if (m.text().startsWith('[COZMC]')) stopped.push(m.text()) })
  for (const s of [...scripts, translate]) await page.addInitScript(s)
  return { context, page, stopped, down: () => page.locator('.recovery').count() }
}

/** Home, translated, until the wishes and the farms have come. */
async function home(page) {
  await page.goto(site + '/#/home')
  await page.waitForFunction(() => /3\D*wishes/.test(document.querySelector('.burnbar__total')?.textContent ?? '') && document.body.textContent.includes('Pact also runs a COZMC farm') || document.querySelector('.recovery'), null, { timeout: 25_000 })
}
/** Goes to a page and, if asked, presses a few of its buttons. */
async function visit(page, path, press) {
  await page.evaluate(p => { location.hash = '#/' + p }, path)
  await page.waitForTimeout(500)
  if (!press) return
  const buttons = page.locator('main button:visible:not([disabled]), main [role=tab]:visible')
  for (let i = 0, n = Math.min(4, await buttons.count()); i < n; i++) await buttons.nth(i).click({ timeout: 600 }).catch(() => {})
  await page.keyboard.press('Escape'); await page.waitForTimeout(150)
}

try {
  // 1. The test itself: without the repair the site goes down at once
  {
    const { context, page, stopped, down } = await open({ width: 1366, height: 900 }, withoutRepair)
    await home(page)
    assert.ok(await down(), 'translated without the repair, the site stops working (or this test no longer translates as Chrome does)')
    assert.match(stopped.join(), /is not a child of this node/)
    await context.close()
    console.log('ok   without the repair, the translated site stops working: this test notices')
  }
  // 2. Every page, twice, with a few of its buttons pressed: all of them stay up, and are translated
  await Promise.all([{ width: 1366, height: 900 }, { width: 390, height: 844 }].map(async viewport => {
    const { context, page, stopped, down } = await open(viewport)
    await home(page)
    assert.match(await page.locator('.burnbar__total').textContent(), /^\s*·3\D*·\s*wishes$/, `the strip on top has its number, at ${viewport.width} pixels`)
    for (const round of [1, 2]) for (const path of PAGES) {
      await visit(page, path, round === 2)
      assert.equal(await down(), 0, `${path} stays up at ${viewport.width} pixels: ${stopped.join(' | ')}`)
      assert.ok(await page.locator('main font', { hasText: '·' }).count() > 0, `${path} is translated`)
    }
    assert.deepEqual(stopped, [], `nothing stopped at ${viewport.width} pixels`)
    await context.close()
    console.log(`ok   ${PAGES.length} translated pages at ${viewport.width} pixels, twice, with their buttons pressed: all stay up`)
  }))
  // 3. What changes on a translated page is shown as it is now: an old amount would be worse than an untranslated one
  {
    const { context, page, stopped } = await open({ width: 1366, height: 900 })
    await page.goto(site + '/#/holo-studio')
    const row = page.locator('label, div').filter({ has: page.locator('input[type=range]') }).last()
    const slider = row.locator('input[type=range]').first(); await slider.waitFor(); await page.waitForTimeout(700)
    const shown = async () => (await row.locator('output').first().textContent()).replace(/·/g, '').trim()
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End', 'ArrowLeft']) {
      await slider.press(key); await page.waitForTimeout(60)
      assert.equal(await shown(), (await slider.getAttribute('aria-valuetext')).trim(), 'the words beside the slider follow it')
    }
    await page.waitForTimeout(200); assert.match(await row.locator('output').first().textContent(), /·/, 'and are translated again')
    assert.deepEqual(stopped, []); await context.close()
    console.log('ok   what changes on a translated page is shown as it is now, and translated again')
  }
  console.log('All translation checks passed, every outside address refused.')
} finally {
  await browser.close()
}
