/* The Community gallery in real Chrome, against a running build:
     npm run build:gallery-demo && npx vite preview --port 5199        (the demonstration content)
     SITE=http://localhost:5199 node tests/gallery.browser.mjs
     npm run build && npx vite preview --port 5199                     (production: approved content only)
     SITE=http://localhost:5199 GALLERY=production node tests/gallery.browser.mjs
   Demo build: navigation and direct links, Back, the enlarged view by keyboard (Escape, focus back to the artwork,
   arrows, focus kept inside), refresh on an artwork link, hidden content through direct links, missing images,
   the loading state, empty states, optional fields, and desktop and phone layouts (screenshots in SHOTS, if set).
   Production build: the approved content (or "Gallery coming soon." without any) and no demonstration content anywhere, on a
   computer and on a phone; BEX's meanings below the twelve Zodiac artworks: each its own, fetched only when one is opened,
   nothing moves meanwhile, reading them on a computer and on phones, by keyboard, with axe; and the way to the Holo Studio and
   back. Outside requests are blocked. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url), { chromium, devices } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')
const SITE = process.env.SITE || 'http://localhost:5199'
const PRODUCTION = process.env.GALLERY === 'production'
const SHOTS = process.env.SHOTS
const LAUNCH = process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}
const browser = await chromium.launch(LAUNCH)
const errors = []
let passed = 0
const check = async (name, fn) => { await fn(); passed++; console.log(`ok ${passed} - ${name}`) }

async function open(options, chrome = browser) {
  const context = await chrome.newContext(options)
  await context.route(u => !u.href.startsWith(SITE) && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), route => route.abort())
  await context.route('**/api/**', route => route.fulfill({ status: 404, json: { error: 'disabled' } }))
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  return { context, page }
}
const settle = page => page.waitForTimeout(700)
const go = async (page, hash, search = '') => { await page.goto(`${SITE}/${search}#/${hash}`); await page.locator('main h1').first().waitFor(); await settle(page); assert.equal(await page.locator('.recovery').count(), 0, `#/${hash} stopped working`) }
const h1 = page => page.locator('main h1').first().innerText()
const focused = page => page.evaluate(() => {
  const a = document.activeElement
  return { artwork: a?.getAttribute('data-artwork') ?? null, id: a?.id ?? null, inDialog: !!a?.closest('[role="dialog"]') }
})
const hash = page => page.evaluate(() => location.hash)
const dialog = page => page.locator('[role="dialog"]')
// (the page cuts off what sticks out, so <html> never gets wider than the screen: <body> does, or a dialog's box)
const noOverflow = page => page.evaluate(() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) <= innerWidth + 1
  && [...document.querySelectorAll('.modal__box')].every(box => box.scrollWidth <= box.clientWidth + 1))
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
      const found = async word => { await page.locator('#site-search').fill(word); return page.locator('#site-menu-panel a').evaluateAll(all => all.map(a => a.getAttribute('href'))) }
      assert.deepEqual(await found('leo'), ['#/community/gallery/zodiac-starprints']); assert.deepEqual(await found('holo studio'), ['#/holo-studio'])
    })

    /* BEX's meanings of the twelve Zodiac artworks (src/gallery/additions/zodiac-symbolism.ts; every word: tests/gallery.test.ts) */
    const ZODIAC = 'community/gallery/zodiac-starprints', TEXT = /\/zodiac-symbolism-[\w-]+\.js$/, text = p => p.locator('.gal-view__text')
    const visit = (options, chrome) => open({ viewport: { width: 1280, height: 860 }, serviceWorkers: 'block', ...options }, chrome)   // (a service worker in between would hide requests)
    const SIGNS = ['Aries', 'Taurus', 'Gemini', 'Cancer', 'Leo', 'Virgo', 'Libra', 'Scorpio', 'Sagittarius', 'Capricorn', 'Aquarius', 'Pisces']
    const sign = (p, name) => p.locator('.gal-view__glance').getByText(new RegExp(`^${name}\\s·`)).waitFor()
    const scrolled = p => p.locator('.modal').evaluate(m => m.scrollTop), scroll = (p, y) => p.locator('.modal').evaluate((m, y) => m.scrollTo(0, y), y)
    const underTheButtons = async p => { const steps = await p.locator('.gal-view__steps').boundingBox(), it = await text(p).boundingBox(); return it.y >= steps.y + steps.height }
    const nothingFound = async (p, where) => {
      await p.addScriptTag({ path: axePath })
      assert.deepEqual(await p.evaluate(async () => (await axe.run('.modal')).violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))])), [], where)
    }

    await check('production: each Zodiac artwork has its own meaning below it, fetched once, and only when one is opened; other artwork has none', async () => {
      const { context, page: p } = await visit(), asked = []
      p.on('request', r => { if (TEXT.test(r.url())) asked.push(r.url()) })
      for (const other of ['six-paths/starrunner', 'cozmc-originals/cozmc-og']) {
        await go(p, `community/gallery/${other}`)
        assert.equal(await dialog(p).count(), 1, other)
        assert.equal(await dialog(p).locator('h3, section, .modal__box--long').count(), 0, `${other}: as it was`)
      }
      await go(p, ZODIAC)
      assert.deepEqual(asked, [], 'not for other artwork, nor for the collection')
      assert.doesNotMatch(await p.evaluate(() => fetch('/sw-manifest.js').then(r => r.text())), /zodiac-symbolism/, 'nor does the service worker store it for everybody')
      const titles = await p.locator('.gal-tile__title').allTextContents()
      await p.locator('.gal-tile').first().click()
      for (const [i, name] of SIGNS.entries()) {
        await sign(p, name)
        assert.deepEqual(await dialog(p).locator('h1, h2, h3, h4').evaluateAll(all => all.map(h => `${h.tagName} ${h.textContent}`)), [`H2 ${titles[i]}`, 'H3 Symbolism & Character'], name)
        const labels = await text(p).locator('p > b:first-child').allTextContents()
        assert.ok(['Why this sign:', 'Look closely:', 'Character reading:'].every(l => labels.includes(l)), `${name}: ${labels}`)
        await p.getByRole('button', { name: 'Next' }).click()
      }
      await sign(p, 'Aries')
      assert.equal(asked.length, 1, 'fetched once')
      await context.close()
    })

    await check('production: while the text is on its way nothing above it moves; without it the view has nothing in its place and no error, and the next artwork asks again', async () => {
      const bars = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: ['--hide-scrollbars'] })   // with scroll bars that take room, as on Windows
      const above = p => p.evaluate(() => ['.gal-view__figure', '#gal-view-title', '.gal-view__desc', '.gal-view__steps', '.modal__x'].map(s => { const { x, y, width, height } = document.querySelector(s).getBoundingClientRect(); return [s, x, y, width, height].join(' ') }))
      for (const viewport of [{ width: 1280, height: 860 }, { width: 390, height: 844 }]) {
        const { context, page: p } = await visit({ viewport }, bars)
        let answer, asked = 0
        await context.route(u => TEXT.test(u.pathname), async route => { asked++; await new Promise(r => { answer = r }) === 'refuse' ? route.abort() : route.continue() })
        await go(p, `${ZODIAC}/bex-v31-leo`)
        await p.locator('.gal-view__img.is-ready').waitFor()
        const first = await above(p)
        answer('refuse'); await settle(p)
        assert.deepEqual(await above(p), first)
        assert.equal(await dialog(p).locator('h3, section').count(), 0, 'nothing in its place')
        await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft'); await settle(p)
        assert.ok(asked > 1, 'asked again')
        assert.deepEqual(await above(p), first)
        answer(); await sign(p, 'Leo')
        assert.deepEqual(await above(p), first, 'the text has come: nothing above it has moved')
        assert.ok(await p.locator('.modal').evaluate(m => m.scrollHeight > m.clientHeight && m.offsetWidth > m.clientWidth), 'though the scroll bar has come with it')
        await context.close()
      }
      await bars.close()
    })

    await check('production, on a computer: the picture stays beside the text; ← and → from the middle of it bring the next from its beginning; Tab stays inside, also after a click into the text; words can be selected with Shift; Escape; axe', async () => {
      const { context, page: p } = await visit()
      await go(p, ZODIAC); await p.locator('[data-artwork="bex-v31-scorpio"]').focus(); await p.keyboard.press('Enter'); await sign(p, 'Scorpio')
      assert.equal((await focused(p)).id, 'gal-view-title')
      assert.ok(await underTheButtons(p)); await nothingFound(p, 'a computer')
      await p.keyboard.press('End'); await p.waitForFunction(() => { const m = document.querySelector('.modal'); return m.scrollTop > 400 && m.scrollTop + m.clientHeight > m.scrollHeight - 2 })
      const seen = await p.locator('.gal-view__figure').boundingBox(); assert.ok(seen.y >= 0 && seen.y + seen.height <= 860, `at the end of the text the whole picture is in view: ${JSON.stringify(seen)}`)
      await p.keyboard.press('ArrowRight'); await sign(p, 'Sagittarius'); assert.equal(await scrolled(p), 0)
      await scroll(p, 600); await p.keyboard.press('ArrowLeft'); await sign(p, 'Scorpio'); assert.equal(await scrolled(p), 0)
      await scroll(p, 60); await p.getByRole('button', { name: 'Next' }).click(); await sign(p, 'Sagittarius'); assert.equal(await scrolled(p), 60, 'whoever hasn’t begun to read stays where they are')
      await text(p).locator('p').nth(2).click()
      const round = await dialog(p).locator('button, a').evaluateAll(all => all.map(e => e.getAttribute('aria-label') ?? e.textContent))
      assert.deepEqual([round[0], ...round.slice(-2)], ['Close', '← Previous', 'Next →'], 'between them only the way to the Holo Studio, where there is one')
      for (const next of [...round, 'Close']) { await p.keyboard.press('Tab'); assert.equal(await p.evaluate(() => document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent), next) }
      const selected = () => p.evaluate(() => String(getSelection())); await text(p).getByText('Violet', { exact: true }).dblclick(); const word = await selected(); assert.equal(word.trim(), 'Violet')
      await p.keyboard.press('Shift+ArrowRight'); assert.ok((await selected()).length > word.length, 'Shift+→ selects more of the text'); await sign(p, 'Sagittarius')
      await p.keyboard.press('Escape'); await settle(p)
      assert.equal(await dialog(p).count(), 0)
      assert.equal((await focused(p)).artwork, 'bex-v31-scorpio')
      await context.close()
    })

    await check('production, on phones: the text is of normal size, no wider than the screen, and scrolls to its end; the next one starts at its beginning; axe', async () => {
      for (const [width, height] of [[390, 664], [320, 568]]) {
        const { context, page: p } = await visit({ ...devices['iPhone 13'], viewport: { width, height } })
        await go(p, ZODIAC); await p.locator('[data-artwork="bex-v31-aquarius"]').tap(); await sign(p, 'Aquarius'); await settle(p)
        assert.ok(await p.locator('.modal').evaluate(m => m.scrollWidth <= m.clientWidth) && await noOverflow(p), `${width}: nothing wider than the screen`)
        const wide = await text(p).locator('h3, p').evaluateAll(all => all.map(e => [e.getBoundingClientRect(), parseFloat(getComputedStyle(e).fontSize), e.scrollWidth <= e.clientWidth]).filter(([r, size, fits]) => r.left < 16 || r.right > innerWidth - 16 || size < 16 || !fits))
        assert.deepEqual(wide, [], `${width}: every line inside, at least 16 pixels`)
        assert.ok(await underTheButtons(p)); await nothingFound(p, `${width} pixels`)
        if (SHOTS) await p.screenshot({ path: `${SHOTS}/gallery-phone-meaning-${width}.png` })
        await scroll(p, 99999)
        const last = await text(p).locator('p').last().boundingBox(); assert.ok(last.y > 0 && last.y + last.height < height, `${width}: the last words can be read`)
        const there = await scrolled(p); await text(p).locator('p').last().tap(); assert.equal(await scrolled(p), there, 'a tap into the text moves nothing')
        await p.keyboard.press('ArrowRight'); await sign(p, 'Pisces'); assert.equal(await scrolled(p), 0)
        await p.getByRole('button', { name: 'Next' }).tap(); await sign(p, 'Aries')
        await p.locator('.modal__x').tap(); assert.equal(await dialog(p).count(), 0)
        await context.close()
      }
    })

    const zodiac = 'community/gallery/zodiac-starprints', leo = 'bex-v31-leo', cardDrawn = page => page.locator('[data-holo-status="holo"]').waitFor()
    await check('production: on the Zodiac page an arrow right of the Holo Studio’s button points at it, green head first; not in the larger view, nor in the other collections', async () => {
      for (const other of ['cozmc-originals', 'six-paths']) { await go(page, `community/gallery/${other}`); await page.getByRole('link', { name: 'Try the Holo Studio' }).waitFor(); assert.equal(await page.locator('.gal-ways__arrow').count(), 0, other) }
      await go(page, zodiac); const arrow = page.locator('.gal-ways__arrow'); await arrow.waitFor(); assert.equal(await arrow.count(), 1)
      const [button, points] = await page.locator('.gal__head .gal-ways').evaluate(w => { const r = w.querySelector('a').getBoundingClientRect(), a = w.querySelector('svg'), b = a.getBoundingClientRect(), of = c => { const xs = [...a.querySelectorAll('path')].filter(e => e.getAttribute('fill') === `var(--${c})`).flatMap(e => [...e.getAttribute('d').matchAll(/M(\d+) /g)].map(m => Number(m[1]))); return Math.max(...xs) }; return [{ right: r.right, top: r.top, bottom: r.bottom }, { left: b.left, middle: b.top + b.height / 2, green: of('phos'), orange: of('fire'), hidden: a.getAttribute('aria-hidden'), moves: getComputedStyle(a).animationName }] })
      assert.ok(points.left > button.right && points.left < button.right + 30 && points.middle > button.top && points.middle < button.bottom, JSON.stringify([button, points]))
      assert.ok(points.green < points.orange, 'the green head comes first'); assert.deepEqual([points.hidden, points.moves], ['true', 'gal-point'])
      await page.emulateMedia({ reducedMotion: 'reduce' }); assert.equal(await arrow.evaluate(e => getComputedStyle(e).animationName), 'none', 'still for whoever wants less motion'); await page.emulateMedia({ reducedMotion: 'no-preference' })
      await go(page, `${zodiac}/${leo}`); assert.deepEqual([await dialog(page).locator('.gal-ways a').count(), await dialog(page).locator('.gal-ways__arrow').count()], [1, 0])
    })
    await check('production: while the Zodiac editions aren’t for sale, the address of their sale opens the same artworks here, and nothing the site has says a word of a sale', async () => {
      for (const at of ['zodiac', 'zodiac/leo', 'zodiac/nonsense']) { await go(page, at); assert.deepEqual([await hash(page), await page.locator('.gal-tile').count(), await page.locator('.gal-grid a').count(), await dialog(page).count()], [`#/${zodiac}`, 12, 0, 0], at) }
      const scripts = await page.evaluate(() => fetch('/sw-manifest.js').then(r => r.text())).then(t => [...new Set(t.match(/\/static\/[\w.-]+\.js/g))]); assert.ok(scripts.length > 20)
      const telling = await page.evaluate(async all => { const found = []; for (const src of all) if (/zodiac-mint|Buy a copy|Zodiac sale|Zodiac editions/.test(await fetch(src).then(r => r.text()))) found.push(src); return found }, scripts); assert.deepEqual(telling, [])
    })
    await check('production: the Zodiac collection and an artwork lead to the free Holo Studio, which opens with that artwork; Back returns to it', async () => {
      await go(page, `${zodiac}/${leo}`)
      assert.equal(await dialog(page).count(), 1)
      assert.deepEqual(await page.locator('.gal-ways a').evaluateAll(all => all.map(a => `${a.textContent} ${a.getAttribute('href')}`)),
        ['Try the Holo Studio #/holo-studio?artwork=bex-v31-aries', `Try it in the Holo Studio #/holo-studio?artwork=${leo}`])
      assert.equal(await dialog(page).locator('.kicker').innerText().then(t => t.toLowerCase()), 'zodiac - starprints · leo')
      assert.equal(await page.locator(`[data-artwork="${leo}"]`).getAttribute('aria-label'), 'The Radiant Heart, Leo: open larger view')
      assert.equal(await page.locator('.gal-tile__sign').count(), 12, 'each tile names its sign')
      await go(page, 'community/gallery')
      assert.match(await page.locator('.gal-card[href$="zodiac-starprints"] img').evaluate(i => getComputedStyle(i).objectPosition), /^50% 0(px|%)$/, 'its cover is cropped from the top: horns and halos stay whole')
      await go(page, `${zodiac}/${leo}`)
      await dialog(page).getByRole('link', { name: 'Try it in the Holo Studio' }).click()
      await cardDrawn(page)
      assert.deepEqual([await page.title(), await page.locator('#holo-page-artwork').inputValue(), await dialog(page).count()], ['Holo Studio | COZMC', leo, 0])
      await page.goBack(); await dialog(page).waitFor()
      assert.equal(await hash(page), `#/${zodiac}/${leo}`)
      // whoever leaves while the card is large finds the next page at its top, and able to scroll
      await page.goForward(); await cardDrawn(page); await page.evaluate(() => scrollTo(0, 150))
      await page.getByRole('button', { name: 'Show the card large' }).click(); await go(page, 'about')
      assert.deepEqual(await page.evaluate(() => [scrollY, document.documentElement.style.overflow, document.querySelectorAll('[inert]').length]), [0, '', 0])
    })
    await check('production: from each collection the Holo Studio opens with an artwork of that collection: the one last chosen there, or its first', async () => {
      const own = await open(), { page } = own, chosen = page.locator('#holo-page-artwork'), firsts = { [zodiac]: 'bex-v31-aries' }
      const enter = async at => { await go(page, at); await page.getByRole('link', { name: 'Try the Holo Studio' }).click(); await cardDrawn(page); return chosen.inputValue() }
      for (const at of ['six-paths', 'cozmc-originals', 'zodiac-starprints'].map(id => `community/gallery/${id}`)) {
        await go(page, at); await page.locator('.gal-tile').first().waitFor(); const ids = await page.locator('.gal-tile').evaluateAll(all => all.map(e => e.dataset.artwork))
        const first = await enter(at); assert.equal(first, firsts[at] ?? ids[0], at)
        const another = ids.at(-1); await chosen.selectOption(another); assert.equal(await enter(at), another, `${at}: chosen last`)
      }
      await own.context.close()
    })
    await check(`production, on a phone: nothing is wider than the screen in the gallery and the Studio`, async () => {
      for (const width of [390, 360, 320]) {
        const phone = await open({ ...devices['iPhone 13'], viewport: { width, height: 664 } })
        for (const at of ['community/gallery', zodiac, `${zodiac}/${leo}`, 'holo-studio']) {
          await go(phone.page, at)
          if (at === 'holo-studio') await cardDrawn(phone.page)
          assert.equal(await noOverflow(phone.page), true, `${at} at ${width}`)
          if (at === zodiac) {   // the row of collections shows the one that is open
            const [left, right] = await phone.page.locator('.gal-nav [aria-current]').evaluate(e => { const r = e.getBoundingClientRect(); return [r.left, r.right] })
            assert.ok(left >= 0 && right <= width, `${left} to ${right} of ${width}`)
          }
          if (at.endsWith(leo)) {   // at the end of the text the way out is still in sight
            await phone.page.getByText('Symbolism & Character').waitFor(); await phone.page.evaluate(() => { const m = document.querySelector('.modal'); m.scrollTo(0, m.scrollHeight) }); await phone.page.waitForTimeout(200)
            const x = await phone.page.locator('.modal__x').boundingBox(); assert.ok(x.y >= 0 && x.y < 60 && x.x + x.width <= width, JSON.stringify(x))
            await phone.page.locator('.modal__x').tap(); assert.equal(await dialog(phone.page).count(), 0)
          }
        }
        await phone.context.close()
      }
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
