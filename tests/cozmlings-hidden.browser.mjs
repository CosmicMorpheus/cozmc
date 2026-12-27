/* Cozmlings hidden, as the live site is built while COZMLINGS_ON_LIVE (src/config.ts) is false.
     npm run test:browser -- hidden      on a production build made with the live site's switches and VITE_COZMLINGS_HIDDEN=1
   or by hand:
     VITE_COZMLINGS_HIDDEN=1 VITE_COZMLING_V2=1 VITE_COZMLING_WALLET_ACCOUNT=1 npx vite build && npx vite preview --port 5200
     SITE=http://localhost:5200 node tests/cozmlings-hidden.browser.mjs        (PW_CHROMIUM may point at an installed Chrome/Chromium)
   Nothing on the site offers Cozmlings: no tab, menu entry, footer link, Home button or band, or cabinet panel, and the
   app manifest and the page's descriptions don't mention them (they speak of Starprints). None of their code is in the
   build, not even the Cozmling tab's message that VITE_COZMLING_WALLET_ACCOUNT=1 would bring back. Every #/cozmling
   address goes on to the Starprints page, replacing itself in the history.
   Nothing anyone saved is touched: a Cozmling saved in this browser is still there afterwards, and the Cozmling store
   is never opened. Outside requests are refused; nothing touches Algorand. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5200'
const COZMLING_CODE = /\/(Buddy|Spotlight|Companion|CozmlingApp|ObservatoryScreen)-[\w-]+\.js$/
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await context.route(u => !u.href.startsWith(SITE), route => route.abort())
  const page = await context.newPage()
  const errors = [], requested = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('request', r => requested.push(new URL(r.url()).pathname))
  const seen = (locator, what, timeout = 8000) => locator.first().waitFor({ timeout }).catch(() => assert.fail(what))
  const fresh = async hash => { await page.goto('about:blank'); await page.goto(`${SITE}/#/${hash}`) }   // a new page load
  const toCozmling = () => page.locator('a[href^="#/cozmling"]')

  // a first-version Cozmling this browser saved before they were hidden (as in tests/fixtures)
  const { storageKey, raw } = JSON.parse(readFileSync(new URL('./fixtures/legacy-local-v1.json', import.meta.url), 'utf8')).fixtures.find(f => f.id === 'wallet-cadet')
  await page.goto(`${SITE}/#/home`)
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [storageKey, raw])

  // Home: no tab, button, band or footer link
  await fresh('home')
  await seen(page.locator('.shelf__game'), 'Home opens')
  assert.equal(await page.locator('nav.tabs .tabs__tab').filter({ hasText: /^Cozmling$/ }).count(), 0, 'the header has no Cozmling tab')
  assert.equal(await toCozmling().count(), 0, 'nothing on Home (header, page or footer) links to the Cozmling page')
  assert.equal(await page.locator('section.spot, .spot--wait').count(), 0, 'Home has no Cozmling band')
  // Starprints have their own tab, and Home's welcome offers them
  assert.equal(await page.locator('nav.tabs .tabs__tab[href="#/starprints"]').filter({ hasText: /^Starprints$/ }).count(), 1, 'the header has a Starprints tab')
  assert.equal(await page.locator('.hero__actions a[href="#/starprints"]').filter({ hasText: 'Make your Starprint' }).count(), 1, 'Home’s welcome offers Make your Starprint')
  // the header, with Starprints and My player card in it (ten tabs), fits beside Connect (or a connected wallet's wider
  // button) at every desktop width
  for (const width of [1281, 1300, 1340, 1366, 1400, 1440, 1501, 1559, 1561, 1600, 1680, 1801, 1920]) {
    await page.setViewportSize({ width, height: 860 })
    await fresh('home')
    await seen(page.locator('nav.tabs .tabs__tab[href="#/starprints"]'), `the Starprints tab shows at ${width}px`)
    await seen(page.locator('nav.tabs .tabs__tab[href="#/arcade/card"]').filter({ hasText: /^My player card$/ }), `the My player card tab shows at ${width}px`)
    const fit = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('header.top button')].find(b => /connect/i.test(b.textContent))
      const plain = Math.round(btn.getBoundingClientRect().right), label = btn.textContent
      btn.textContent = 'G6YFT…T5ZMA ▾'
      const connected = Math.round(btn.getBoundingClientRect().right)
      btn.textContent = label
      return { plain, connected, page: document.documentElement.scrollWidth }
    })
    assert.ok(fit.plain <= width && fit.connected <= width && fit.page <= width, `the header fits at ${width}px (${JSON.stringify(fit)})`)
  }
  await page.setViewportSize({ width: 1280, height: 860 })
  await fresh('home')

  // the site menu: no Cozmling entry, and its search doesn't suggest one
  await page.locator('.site-menu__toggle').click()
  await seen(page.locator('#site-menu-panel .site-menu__link'), 'the site menu opens')
  assert.equal(await page.locator('#site-menu-panel a[href^="#/cozmling"]').count(), 0, 'the site menu lists no Cozmling page')
  await page.locator('#site-search').fill('cozmling')
  assert.equal(await page.locator('#site-menu-panel a[href^="#/cozmling"]').count(), 0, 'searching “cozmling” finds no Cozmling page')
  await page.locator('#site-search').fill('qqqqzz')
  await seen(page.locator('.site-menu__empty'), 'a search with no matches says so')
  assert.doesNotMatch(await page.locator('.site-menu__empty').innerText(), /cozmling/i, 'the search hint doesn’t suggest Cozmlings')
  await page.keyboard.press('Escape')

  // a cabinet: no Cozmling panel beside it
  await fresh('arcade')
  await seen(page.locator('button.cab__screen'), 'the arcade floor lists its games')
  await page.locator('button.cab__screen').first().click()
  await seen(page.locator('.cabinet'), 'a cabinet opens')
  await seen(page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }), 'the cabinet is ready to start')
  assert.equal(await page.locator('.buddy').count(), 0, 'the cabinet has no Cozmling panel')

  // every Cozmling address goes on to Starprints (the founder's call, 24 Dec 2026), in place of itself in the history
  for (const hash of ['cozmling', 'cozmling/sky', 'cozmling/sky/today', 'cozmling/dev']) {
    await fresh(hash)
    await seen(page.getByRole('heading', { name: 'Starprints', level: 1 }), `#/${hash} opens the Starprints page`)
    assert.equal(await page.evaluate(() => location.hash), '#/starprints', `#/${hash} becomes #/starprints`)
    assert.equal(await page.locator('.sl-hero, #sl-bday').count(), 0, `#/${hash} shows no Cozmling`)
    await seen(page.getByLabel('Birthday'), `#/${hash}: the Starprints page offers its maker`)
  }
  await page.goto(`${SITE}/#/arcade`)
  await seen(page.locator('button.cab__screen'), 'the arcade opens')
  await page.evaluate(() => { location.hash = '#/cozmling' })                          // an old link, followed on the site
  await seen(page.getByRole('heading', { name: 'Starprints', level: 1 }), 'an old Cozmling link followed on the site opens Starprints')
  await page.goBack()
  await seen(page.locator('button.cab__screen'), 'Back returns to the page before, not to the Cozmling address')

  // the app manifest and the page's descriptions (what link previews, search results and installed apps show)
  const manifest = await (await page.request.get(`${SITE}/manifest.webmanifest`)).json()
  assert.ok(manifest.shortcuts.length > 0 && manifest.shortcuts.every(s => !s.url.includes('cozmling')), 'the app has no Cozmling shortcut')
  assert.doesNotMatch(JSON.stringify(manifest), /cozmling/i, 'the app manifest doesn’t mention Cozmlings')
  const html = await (await page.request.get(`${SITE}/`)).text()
  const descriptions = html.match(/<meta [^>]*description[^>]*>/g) ?? []
  assert.equal(descriptions.length, 3, 'the page has its description, og:description and twitter:description')
  for (const d of descriptions) assert.doesNotMatch(d, /cozmling/i, `the page's description doesn't mention Cozmlings: ${d}`)

  // none of their code is in the build, so none of it is precached or loaded
  const build = await (await page.request.get(`${SITE}/sw-manifest.js`)).text()
  const files = JSON.parse(build.replace(/^self\.__BUILD = /, '')).files
  assert.ok(files.length > 10, 'the build lists the files it precaches')
  assert.deepEqual(files.filter(f => COZMLING_CODE.test(f)), [], 'no Cozmling code is in the build')
  assert.deepEqual(requested.filter(p => COZMLING_CODE.test(p)), [], 'no Cozmling code was requested')
  // nor is the Cozmling tab's own markup in the page's scripts, though this build has VITE_COZMLING_WALLET_ACCOUNT=1 (the
  // live project sets it too): a hidden build is then the same whichever VITE_COZMLING_* switches it was made with
  const scripts = [...new Set(html.match(/\/static\/[\w.-]+\.js/g) ?? [])]
  const code = (await Promise.all(scripts.map(async p => (await page.request.get(`${SITE}${p}`)).text()))).join('\n')
  assert.ok(scripts.length > 0, 'the page loads its scripts from /static/')
  assert.ok(!code.includes('wallet-account preview'), 'the page’s scripts hold no Cozmling tab (no “wallet-account preview” message)')

  // nothing saved was touched, and the Cozmling store was never opened
  assert.equal(await page.evaluate(key => localStorage.getItem(key), storageKey), raw, 'the Cozmling saved in this browser is still there, unchanged')
  const databases = await page.evaluate(async () => (await indexedDB.databases()).map(d => d.name))
  assert.ok(!databases.includes('cozmc-cozmling-v2'), `the Cozmling store was not opened (databases: ${databases.join(', ') || 'none'})`)

  assert.deepEqual(errors, [])
  console.log('Cozmlings hidden: no tab, menu entry, links, panels or code; every Cozmling address opens Starprints; saves untouched.')
} finally {
  await browser.close()
}
