/* The site offline, in real Chrome, against a production build (the service worker only runs in one).
     npm run test:browser -- offline     on a build with the rebuilt Cozmling page, then on one with Cozmlings hidden
                                         (as the live site is built while COZMLINGS_ON_LIVE in src/config.ts is false)
   or by hand, on any build (`npm run build` alone makes the first-version Cozmling page):
     npm run build && npx vite preview --port 5200
     SITE=http://localhost:5200 node tests/offline-arcade.browser.mjs        (PW_CHROMIUM may point at an installed Chrome/Chromium)
   One visit online installs the service worker. Then, offline, with only what it precached (the browser's ordinary
   cache emptied, and whatever the worker stored along the way dropped):
   - every cabinet opens from the arcade floor and straight from its own address, shows its Cozmling panel, and Start
     begins a run; Home shows its Cozmling band;
   - the Cozmling page opens. On the rebuilt one a Cozmling is adopted (choosing a real birthplace says the list of
     places can't load; the COZMC default works) and hatched or, with wallet accounts (the live site's switch: adopting
     needs a wallet sign-in), a first-version Cozmling the browser has shows in the Star Loft and its sky is read. Then the
     observatory shows its birth sky and today's sky (both need the sky engine), and it is still there after a reload;
   - last, as for a browser still on an older worker that never stored the panels: each page goes on without its panel
     instead of going black.
   With Cozmlings hidden instead: the cabinets and Home have no Cozmling panel, none of the Cozmling code is precached,
   and #/cozmling goes on to the Starprints page, whose maker draws a sky offline.
   Also: the precache holds no video but the motto's. Outside requests are blocked; nothing touches Algorand. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5200'
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await context.route(u => !u.href.startsWith(SITE), route => route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const seen = (locator, what, timeout = 8000) => locator.first().waitFor({ timeout }).catch(() => assert.fail(`offline, ${what}`))
  const shows = (selector, what) => seen(page.locator(selector), what)
  const button = name => page.getByRole('button', { name, exact: true })
  const fresh = async hash => { await page.goto('about:blank'); await page.goto(`${SITE}/#/${hash}`) }   // a new page load, not a hash change

  // online, once: the service worker installs (precaching the app) and then controls the page
  await page.goto(`${SITE}/#/arcade`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker controls the page (is this a production build?)')
  await shows('button.cab__screen', 'the arcade floor lists its games')
  const games = await page.locator('button.cab__screen').count()
  // Cozmlings hidden (the live site while COZMLINGS_ON_LIVE is false): no Cozmling tab, panels or page
  const hidden = await page.locator('nav.tabs a[href="#/cozmling"]').count() === 0

  // offline, only what the worker precached can load: nothing it stored along the way may cover for a gap
  const precached = await context.serviceWorkers()[0].evaluate(() => PRECACHE)
  assert.deepEqual(precached.filter(f => /\.(mp4|webm)$/.test(f) && !/\/brick-by-brick-/.test(f)), [], 'the precache holds no video but the motto’s (every visitor would download it)')
  if (hidden) assert.deepEqual(precached.filter(f => /\/(Buddy|Spotlight|Companion|CozmlingApp|ObservatoryScreen)-[\w-]+\.js$/.test(f)), [], 'with Cozmlings hidden, none of their code is precached')
  await page.evaluate(async keep => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) if (!keep.includes(new URL(req.url).pathname)) await cache.delete(req)
    }
  }, precached)
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  await context.setOffline(true)

  async function cabinetWorks(game, how, panel = !hidden) {
    await shows('.cabinet', `${game} opens ${how}`)
    if (panel) await shows('.cabinet__side .buddy', `${game} shows its Cozmling panel ${how}`)
    else if (hidden) assert.equal(await page.locator('.buddy').count(), 0, `${game} has no Cozmling panel ${how}`)
    const intro = page.locator('.intro__skip'), start = page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true })
    await seen(intro.or(start), `${game} is ready to start ${how}`)
    if (await intro.count()) await intro.click()   // a game with an introduction opens on it the first time
    await start.click()
    await shows('.cabinet.is-playing', `Start begins a run of ${game} ${how}`)
  }

  for (let i = 0; i < games; i++) {
    await fresh('arcade')
    const play = page.locator('button.cab__screen').nth(i)
    const game = (await play.getAttribute('aria-label')).replace(/^Play /, '')
    await play.click()
    await cabinetWorks(game, 'from the arcade floor')
    await page.reload()
    await cabinetWorks(game, 'from its own address')
  }

  // Nightshift Salvage draws in 3D with code loaded when it opens: that too comes from the precache. The scene is its own
  // file, and the 3D library is another (three-…js), shared with the 3D pictures of Moonshot, Moon Bounce and Brick by Brick
  await fresh('arcade/nightshift-salvage')
  await page.waitForFunction(() => {
    const got = (name, least) => performance.getEntriesByType('resource').some(r => name.test(r.name) && r.decodedBodySize > least)
    return got(/\/salvageScene-[\w-]+\.js$/, 10_000) && got(/\/three-[\w-]+\.js$/, 100_000)
  }, null, { timeout: 8000 }).catch(() => assert.fail('offline, Nightshift Salvage gets its 3D scene and the 3D library'))

  await fresh('home')
  if (hidden) {
    await shows('.shelf__game', 'Home opens')
    assert.equal(await page.locator('section.spot, .spot--wait').count(), 0, 'with Cozmlings hidden, Home has no Cozmling band')
    await fresh('cozmling')
    await seen(page.getByRole('heading', { name: 'Starprints', level: 1 }), 'the Cozmling address opens the Starprints page')
    await fresh('cozmling/sky')
    await seen(page.getByRole('heading', { name: 'Starprints', level: 1 }), 'the observatory’s address opens it too')
    await page.getByLabel('Birthday').fill('1994-08-01')                                   // the sky engine was precached
    await seen(page.locator('.sp-preview__three', { hasText: /^Sun in Leo/ }), 'offline, the Starprints maker draws the sky of a birthday')
    assert.deepEqual(errors, [])
    console.log(`Offline checks passed: ${games} cabinets, Home, and Cozmling addresses opening Starprints, with Cozmlings hidden (as on the live site).`)
  } else {
    await shows('section.spot', 'Home shows its Cozmling band')

    // the Cozmling page: the first version; the rebuilt one, where a visitor adopts in the browser; or the rebuilt one
    // with wallet accounts (the live site's switch), where adopting needs a wallet sign-in (so the network)
    await fresh('cozmling')
    const birthday = page.locator('#sl-bday'), signIn = page.getByText('Connect your Algorand wallet to adopt a Cozmling')
    await seen(page.getByText('A little alien that lives on the site.').or(birthday).or(signIn), 'the Cozmling page opens')
    const loft = name => page.locator('.sl-hero h1', { hasText: new RegExp(name, 'i') })
    let name = null, kind = 'first-version'
    if (await birthday.count()) {
      kind = 'rebuilt'; name = 'Orbi'
      await page.getByRole('radio', { name: /Choose a Place/ }).check()
      await shows('.sl-bp__problem', 'choosing a real birthplace says the list of places can’t be loaded')
      await page.getByRole('radio', { name: /Use COZMC Default/ }).check()
      await birthday.fill('2026-11-05')
      await button('Next').click()
      await button('Next').click()
      await page.locator('#sl-name').fill(name)
      await button('Create the Star Egg').click()
      await seen(button('Warm the egg'), 'a Cozmling is adopted')
      for (let i = 0; i < 4; i++) await button('Warm the egg').click()
      await seen(button('Play'), 'the egg hatches', 15000)
    } else if (await signIn.count()) {
      // a first-version Cozmling this browser already has: the page takes it in, and its player can read its sky
      kind = 'rebuilt (wallet accounts)'
      const { storageKey, raw } = JSON.parse(readFileSync(new URL('./fixtures/legacy-local-v1.json', import.meta.url), 'utf8')).fixtures.find(f => f.id === 'wallet-cadet')
      name = JSON.parse(raw).name
      await page.evaluate(([key, value]) => localStorage.setItem(key, value), [storageKey, raw])
      await fresh('cozmling')
      await seen(loft(name), 'a first-version Cozmling shows in the Star Loft')
      await button(`Read ${name}’s sky`).click()
      await seen(page.locator('.sl-print').getByRole('link', { name: 'Birth sky', exact: true }), 'its sky is read (the sky engine loads)')
    }
    if (name) {
      await fresh('cozmling/sky')
      await seen(page.getByRole('heading', { name: `${name}’s birth sky` }), 'the observatory shows the birth sky')
      await fresh('cozmling/sky/today')
      await shows('.sk-live[data-state="live"]', 'the observatory reads today’s sky')
      await fresh('cozmling')
      await seen(loft(name), `${name} is still in the Star Loft after a reload`)
    }

    // a browser still on an older worker, which never stored the panels: the pages go on without them
    const dropped = await page.evaluate(async () => {
      let n = 0
      for (const name of await caches.keys()) {
        const cache = await caches.open(name)
        for (const req of await cache.keys()) if (/\/(Buddy|Spotlight)-[\w-]+\.js$/.test(new URL(req.url).pathname) && await cache.delete(req)) n++
      }
      return n
    })
    assert.equal(dropped, 2, 'the precache held both Cozmling panels (Buddy and Spotlight)')
    await fresh('home')
    await shows('.shelf__game', 'Home appears without its Cozmling band')
    await page.locator('.spot--wait').waitFor({ state: 'detached', timeout: 8000 })    // the band's code has failed to load
    assert.equal(await page.locator('section.spot').count(), 0, 'the band whose code is missing is left out')
    await shows('.shelf__game', 'Home goes on without its Cozmling band')
    await fresh('arcade')
    const first = page.locator('button.cab__screen').first()
    const game = (await first.getAttribute('aria-label')).replace(/^Play /, '')
    const failed = page.waitForEvent('console', { predicate: m => m.type() === 'error' && /Buddy-[\w-]+\.js/.test(m.text()), timeout: 8000 })
    await first.click()
    await failed.catch(() => assert.fail(`offline, ${game} tried to load its missing Cozmling panel`))
    await cabinetWorks(game, 'without its Cozmling panel', false)
    assert.equal(await page.locator('.buddy').count(), 0, 'the panel whose code is missing is left out')

    assert.deepEqual(errors, [])
    console.log(`Offline checks passed: ${games} cabinets, Home and the ${kind} Cozmling page, with and without the Cozmling panels.`)
  }
} finally {
  await browser.close()
}
