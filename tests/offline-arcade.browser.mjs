/* The site offline, in real Chrome, against a production build (the service worker only runs in one):
     npm run build && npx vite preview --port 5200
     SITE=http://localhost:5200 node tests/offline-arcade.browser.mjs        (PW_CHROMIUM may point at an installed Chrome/Chromium)
   Run it on the live site's build too, which has the rebuilt Cozmling page: VITE_COZMLING_V2=1 npm run build.
   One visit online installs the service worker. Then, offline, with only what it precached (the browser's ordinary
   cache emptied, and whatever the worker stored along the way dropped):
   - every cabinet opens from the arcade floor and straight from its own address, shows its Cozmling panel, and Start
     begins a run; Home shows its Cozmling band;
   - the Cozmling page opens. The rebuilt one also adopts a Cozmling (choosing a real birthplace says the list of places
     can't load; the COZMC default works), hatches it, shows its birth sky and today's sky in the observatory (both
     need the sky engine), and still has it after a reload;
   - last, as for a browser still on an older worker that never stored the panels: each page goes on without its panel
     instead of going black.
   Also: the precache holds no video but the motto's. Outside requests are blocked; nothing touches Algorand. */
import assert from 'node:assert/strict'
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

  // offline, only what the worker precached can load: nothing it stored along the way may cover for a gap
  const precached = await context.serviceWorkers()[0].evaluate(() => PRECACHE)
  assert.deepEqual(precached.filter(f => /\.(mp4|webm)$/.test(f) && !/\/brick-by-brick-/.test(f)), [], 'the precache holds no video but the motto’s (every visitor would download it)')
  await page.evaluate(async keep => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const req of await cache.keys()) if (!keep.includes(new URL(req.url).pathname)) await cache.delete(req)
    }
  }, precached)
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  await context.setOffline(true)

  async function cabinetWorks(game, how, panel = true) {
    await shows('.cabinet', `${game} opens ${how}`)
    if (panel) await shows('.cabinet__side .buddy', `${game} shows its Cozmling panel ${how}`)
    await page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }).click()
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

  await fresh('home')
  await shows('section.spot', 'Home shows its Cozmling band')

  // the Cozmling page: the first version, or the rebuilt one (a black page, or a store that can't open, is neither)
  await fresh('cozmling')
  const birthday = page.locator('#sl-bday')
  await seen(page.getByText('A little alien that lives on the site.').or(birthday), 'the Cozmling page opens')
  const rebuilt = await birthday.count() > 0
  if (rebuilt) {
    await page.getByRole('radio', { name: /Choose a Place/ }).check()
    await shows('.sl-bp__problem', 'choosing a real birthplace says the list of places can’t be loaded')
    await page.getByRole('radio', { name: /Use COZMC Default/ }).check()
    await birthday.fill('2026-11-05')
    await button('Next').click()
    await button('Next').click()
    await page.locator('#sl-name').fill('Orbi')
    await button('Create the Star Egg').click()
    await seen(button('Warm the egg'), 'a Cozmling is adopted')
    for (let i = 0; i < 4; i++) await button('Warm the egg').click()
    await seen(button('Play'), 'the egg hatches', 15000)
    await fresh('cozmling/sky')
    await seen(page.getByRole('heading', { name: 'Orbi’s birth sky' }), 'the observatory shows the birth sky (the sky engine loads)')
    await fresh('cozmling/sky/today')
    await shows('.sk-live[data-state="live"]', 'the observatory reads today’s sky')
    await fresh('cozmling')
    await seen(button('Play'), 'the hatched Cozmling is still there after a reload')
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
  console.log(`Offline checks passed: ${games} cabinets, Home and the ${rebuilt ? 'rebuilt' : 'first-version'} Cozmling page, with and without the Cozmling panels.`)
} finally {
  await browser.close()
}
