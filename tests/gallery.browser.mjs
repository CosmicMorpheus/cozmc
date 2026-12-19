/* The Community gallery in real Chrome, against a running build:
     npm run build:gallery-demo && npx vite preview --port 5199        (the demonstration content)
     SITE=http://localhost:5199 node tests/gallery.browser.mjs
     npm run build && npx vite preview --port 5199                     (production: approved content only)
     SITE=http://localhost:5199 GALLERY=production node tests/gallery.browser.mjs
   Demo build: navigation and direct links, Back, the enlarged view by keyboard (Escape, focus back to the artwork,
   arrows, focus kept inside), refresh on an artwork link, hidden content through direct links, missing images,
   the loading state, empty states, optional fields, and desktop and phone layouts (screenshots in SHOTS, if set).
   Production build: the approved content (or "Gallery coming soon." without any) and no demonstration content anywhere. Outside requests are blocked. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5199'
const PRODUCTION = process.env.GALLERY === 'production'
const SHOTS = process.env.SHOTS
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const errors = []
let passed = 0
const check = async (name, fn) => { await fn(); passed++; console.log(`ok ${passed} - ${name}`) }

async function open(options) {
  const context = await browser.newContext(options)
  await context.route(u => !u.href.startsWith(SITE) && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), route => route.abort())
  await context.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'disabled' } }))
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  return { context, page }
}
const settle = page => page.waitForTimeout(700)
const go = async (page, hash, search = '') => { await page.goto(`${SITE}/${search}#/${hash}`); await page.locator('main h1').first().waitFor(); await settle(page) }
const h1 = page => page.locator('main h1').first().innerText()
const focused = page => page.evaluate(() => {
  const a = document.activeElement
  return { artwork: a?.getAttribute('data-artwork') ?? null, id: a?.id ?? null, inDialog: !!a?.closest('[role="dialog"]') }
})
const hash = page => page.evaluate(() => location.hash)
const dialog = page => page.locator('[role="dialog"]')
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)
// the approved content (src/gallery/content.ts): either "Gallery coming soon." or its collections, never a demo
async function approvedOnlyShown(page) {
  const names = await page.locator('.gal-card__name').allInnerTexts()
  if (names.length === 0) assert.ok(await page.getByText('Gallery coming soon.').isVisible(), 'empty: coming soon')
  else assert.equal(await page.getByText('Gallery coming soon.').count(), 0, 'content: no coming soon')
  for (const n of names) assert.doesNotMatch(n, /^demo:/i, n)
  return names
}

try {
  if (PRODUCTION) {
    const { page } = await open({ viewport: { width: 1280, height: 860 } })
    await check('production: the gallery shows the approved content, or "Gallery coming soon." when there is none', async () => {
      await go(page, 'community/gallery')
      assert.equal((await h1(page)).toLowerCase(), 'gallery')
      console.log('   approved collections:', JSON.stringify(await approvedOnlyShown(page)))
    })
    await check('production: no demonstration content, notice or placeholder, even through demo links', async () => {
      for (const target of ['community/gallery', 'community/gallery/demo-nebula-studies', 'community/gallery/demo-nebula-studies/demo-nebula-1']) {
        await go(page, target)
        const text = await page.locator('main').innerText()
        assert.doesNotMatch(text, /\bdemo\b|placeholder|demonstration/i, target)
        assert.equal(await dialog(page).count(), 0, `${target}: nothing opens`)
      }
      await go(page, 'community/gallery', '?gallery=approved')
      assert.doesNotMatch(await page.locator('main').innerText(), /demo|approved content only/i, 'the preview switch does nothing in production')
    })
    await check('production: Gallery is in the Community pages, the site menu and the footer', async () => {
      await go(page, 'community/holders')
      assert.equal(await page.locator('.subnav').getByRole('link', { name: 'Gallery' }).count(), 1)
      assert.equal(await page.locator('.foot__nav').getByRole('link', { name: 'Gallery' }).count(), 1)
      await page.locator('.site-menu__toggle').click()
      assert.equal(await page.locator('#site-menu-panel').getByRole('link', { name: /Gallery/ }).count(), 1)
    })
  } else {
    const { context, page } = await open({ viewport: { width: 1280, height: 860 } })
    // the empty collection's cover is a missing file: hold it back a moment to see the loading state, then let it fail
    let releaseCover
    const coverHeld = new Promise(r => { releaseCover = r })
    await context.route('**/gallery/demo/missing-cover.webp', async route => { await coverHeld; route.fulfill({ status: 404, body: '' }) })

    await check('Community › Gallery opens from the sub-menu; the demo is labelled; hidden collections are left out', async () => {
      await go(page, 'community/holders')
      await page.locator('.subnav').getByRole('link', { name: 'Gallery' }).click()
      await settle(page)
      assert.equal(await hash(page), '#/community/gallery')
      assert.equal(await page.title(), 'Gallery | COZMC')
      assert.match(await page.locator('.gal-demo').innerText(), /Demonstration content/)
      const names = await page.locator('.gal-card__name').allInnerTexts()
      assert.deepEqual(names.map(n => n.toLowerCase()), ['demo: nebula studies', 'demo: pixel relics', 'demo: empty collection'])
      assert.doesNotMatch(await page.locator('main').innerText(), /hidden collection/i)
      assert.equal(await page.locator('.subnav a[aria-current=page]').innerText().then(t => t.toLowerCase()), 'gallery')
    })

    await check('loading state holds the picture\'s space; a missing picture says "Image unavailable"', async () => {
      const cover = page.locator('.gal-card').nth(2).locator('.gal-pic')
      assert.ok(await cover.evaluate(el => el.classList.contains('is-loading')), 'still loading')
      assert.ok((await cover.boundingBox()).height > 100, 'space kept while loading')
      releaseCover()
      await page.waitForTimeout(400)
      assert.ok(await cover.evaluate(el => el.classList.contains('is-failed')))
      assert.match(await cover.getByRole('img').getAttribute('aria-label'), /^Image unavailable: /)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/gallery-desktop-overview.png`, fullPage: true })
    })

    await check('a collection: grid, the first picture at once and the rest lazy, space kept, collection navigation, title', async () => {
      await page.locator('.gal-card').first().click()
      await settle(page)
      assert.equal(await hash(page), '#/community/gallery/demo-nebula-studies')
      assert.equal((await h1(page)).toLowerCase(), 'demo: nebula studies')
      assert.equal(await page.title(), 'Demo: Nebula Studies | COZMC Gallery')
      assert.equal(await page.locator('.gal-tile').count(), 6)
      assert.equal(await page.locator('.gal-tile img[loading="lazy"]').count(), 5, 'all but the first wait until near the screen')
      const first = page.locator('.gal-tile img').first()
      assert.deepEqual([await first.getAttribute('loading'), await first.getAttribute('fetchpriority')], ['eager', 'high'], 'the first loads at once')
      const box = await page.locator('.gal-tile .gal-pic').first().boundingBox()
      assert.ok(Math.abs(box.width - box.height) < 2, 'square tiles')
      assert.equal((await page.locator('.gal-nav a[aria-current=page]').innerText()).toLowerCase(), 'demo: nebula studies')
      assert.equal(await page.locator('.gal__link a').getAttribute('target'), '_blank')
      assert.equal(await page.locator('h1').evaluate(el => el === document.activeElement), true, 'focus starts at the new page')
    })

    await check('the enlarged view by keyboard: opens on Enter, arrows step, Tab stays inside, Escape returns focus', async () => {
      await page.locator('[data-artwork="demo-nebula-2"]').focus()
      await page.keyboard.press('Enter')
      await settle(page)
      assert.equal(await dialog(page).count(), 1)
      assert.deepEqual(await focused(page), { artwork: null, id: 'gal-view-title', inDialog: true })
      assert.equal(await hash(page), '#/community/gallery/demo-nebula-studies/demo-nebula-2')
      assert.equal((await page.locator('.gal-view__count').innerText()).toLowerCase(), '2 of 6')
      assert.equal(await page.locator('.gal-view__desc').count(), 0, 'no description: none shown')
      await page.keyboard.press('ArrowRight')
      assert.equal((await page.locator('#gal-view-title').innerText()).toLowerCase(), 'demo: green signal')
      assert.match(await page.locator('.gal-view__desc').innerText(), /demonstration description/)
      assert.equal(await page.locator('.gal-view__facts').count(), 0, 'no ASA ID or explorer link in the demo')
      assert.equal(await hash(page), '#/community/gallery/demo-nebula-studies/demo-nebula-3')
      await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft')
      assert.equal((await page.locator('#gal-view-title').innerText()).toLowerCase(), 'demo: ember field', 'wraps around')
      for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); assert.equal((await focused(page)).inDialog, true, `Tab ${i + 1} stays in the dialog`) }
      await page.keyboard.press('Escape')
      await settle(page)
      assert.equal(await dialog(page).count(), 0)
      assert.equal((await focused(page)).artwork, 'demo-nebula-2', 'focus back on the artwork that opened it')
      assert.equal(await hash(page), '#/community/gallery/demo-nebula-studies')
    })

    await check('the Close button and the backdrop close it too', async () => {
      await page.locator('[data-artwork="demo-nebula-4"]').click()
      await settle(page)
      await page.locator('.modal__x').click()
      assert.equal(await dialog(page).count(), 0)
      assert.equal((await focused(page)).artwork, 'demo-nebula-4')
      await page.locator('[data-artwork="demo-nebula-5"]').click()
      await settle(page)
      await page.mouse.click(5, 5)
      assert.equal(await dialog(page).count(), 0)
    })

    await check('Back and Forward move between gallery pages as everywhere else', async () => {
      await page.goBack(); await settle(page)
      assert.equal(await hash(page), '#/community/gallery')
      assert.equal(await page.locator('.gal-card').count(), 3)
      await page.goForward(); await settle(page)
      assert.equal(await hash(page), '#/community/gallery/demo-nebula-studies')
      assert.equal(await page.locator('.gal-tile').count(), 6)
      await page.goBack(); await page.goBack(); await settle(page)
      assert.equal(await hash(page), '#/community/holders')
    })

    await check('a direct link to an artwork (and a refresh) opens it; Escape lands on its tile', async () => {
      await go(page, 'community/gallery/demo-nebula-studies/demo-nebula-3')
      assert.equal((await page.locator('#gal-view-title').innerText()).toLowerCase(), 'demo: green signal')
      await page.reload(); await page.locator('#gal-view-title').waitFor(); await settle(page)
      assert.equal((await page.locator('#gal-view-title').innerText()).toLowerCase(), 'demo: green signal')
      assert.equal((await focused(page)).inDialog, true)
      await page.keyboard.press('Escape'); await settle(page)
      assert.equal((await focused(page)).artwork, 'demo-nebula-3')
      await page.reload(); await settle(page)
      assert.equal(await dialog(page).count(), 0, 'closed stays closed after a refresh')
    })

    await check('hidden collections and artwork stay hidden through direct links', async () => {
      for (const target of ['community/gallery/demo-hidden-collection', 'community/gallery/demo-hidden-collection/demo-hidden-art', 'community/gallery/no-such-collection']) {
        await go(page, target)
        assert.equal((await h1(page)).toLowerCase(), 'collection not available', target)
        assert.doesNotMatch(await page.locator('body').innerText(), /hidden collection|artwork in a hidden/i, target)
        assert.equal(await dialog(page).count(), 0)
      }
      await go(page, 'community/gallery/demo-pixel-relics/demo-relic-hidden')
      assert.equal(await dialog(page).count(), 0)
      assert.match(await page.locator('.gal-note').innerText(), /isn’t available/)
      assert.doesNotMatch(await page.locator('main').innerText(), /Demo: Hidden Artwork/i)
      assert.equal(await page.locator('.gal-tile').count(), 3)
    })

    await check('a missing artwork picture in the grid and in the enlarged view', async () => {
      const tile = page.locator('[data-artwork="demo-relic-missing"] .gal-pic')
      await tile.scrollIntoViewIfNeeded(); await page.waitForTimeout(500)
      assert.ok(await tile.evaluate(el => el.classList.contains('is-failed')))
      await page.locator('[data-artwork="demo-relic-missing"]').click(); await settle(page)
      assert.match(await page.locator('.gal-view__img [role=img]').getAttribute('aria-label'), /Image unavailable: Placeholder whose image file is missing/)
      await page.keyboard.press('Escape')
    })

    await check('an empty collection says so', async () => {
      await go(page, 'community/gallery/demo-empty-collection')
      assert.ok(await page.getByText('No artwork in this collection yet.').isVisible())
      assert.equal(await page.locator('.gal-tile').count(), 0)
    })

    await check('?gallery=approved shows what production would: the approved content only', async () => {
      await go(page, 'community/gallery', '?gallery=approved')
      await approvedOnlyShown(page)
      assert.match(await page.locator('.gal-demo').innerText(), /Approved content only/)
      if (SHOTS) await page.screenshot({ path: `${SHOTS}/gallery-desktop-coming-soon.png` })
    })

    await check('the site menu search finds the gallery', async () => {
      await go(page, 'home')
      await page.locator('.site-menu__toggle').click()
      await page.locator('#site-search').fill('artwork')
      await page.locator('#site-menu-panel').getByRole('link', { name: /Gallery/ }).click()
      await settle(page)
      assert.equal(await hash(page), '#/community/gallery')
    })

    if (SHOTS) {
      await go(page, 'community/gallery/demo-nebula-studies')
      await page.screenshot({ path: `${SHOTS}/gallery-desktop-collection.png`, fullPage: true })
      await page.locator('[data-artwork="demo-nebula-1"]').click(); await settle(page)
      await page.screenshot({ path: `${SHOTS}/gallery-desktop-enlarged.png` })
    }
    await context.close()

    // phones
    const phone = await open({ ...devices['iPhone 13'] })
    await check('phone: two-column grid, nothing wider than the screen, the enlarged view fits', async () => {
      const p = phone.page
      await go(p, 'community/gallery')
      assert.equal(await noOverflow(p), true, 'overview fits')
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/gallery-phone-overview.png`, fullPage: true })
      await go(p, 'community/gallery/demo-nebula-studies')
      assert.equal(await noOverflow(p), true, 'collection fits')
      const tops = await p.locator('.gal-tile').evaluateAll(els => els.slice(0, 3).map(e => Math.round(e.getBoundingClientRect().top)))
      assert.equal(tops[0], tops[1], 'two side by side'); assert.ok(tops[2] > tops[0], 'third on the next row')
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/gallery-phone-collection.png`, fullPage: true })
      await p.locator('[data-artwork="demo-nebula-3"]').tap(); await settle(p)
      const img = await p.locator('.gal-view__img').boundingBox()
      const vp = p.viewportSize()
      assert.ok(img.width <= vp.width && img.x >= 0, 'picture fits the screen width')
      assert.ok(await p.locator('.modal__x').isVisible())
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/gallery-phone-enlarged.png` })
      await p.locator('.modal__x').tap()
      assert.equal(await dialog(p).count(), 0)
    })
    await phone.context.close()
  }
  assert.deepEqual(errors, [], 'no page errors')
  console.log(`\nall ${passed} gallery checks passed (${PRODUCTION ? 'production' : 'demo'} build)`)
} finally {
  await browser.close()
}
