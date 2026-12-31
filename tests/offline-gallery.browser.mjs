/* Gallery images offline, in real Chrome, against a production build (the service worker only runs in one):
     npm run build && npx vite preview --port 5200
     SITE=http://localhost:5200 node tests/offline-gallery.browser.mjs        (PW_CHROMIUM may point at an installed Chrome/Chromium)
   The images under /gallery/ are not precached (they are megabytes). The service worker keeps each one that a page it
   controls has shown, and fetches it again on every visit, since their names carry no hash. One visit online to the
   arcade floor (the Six Paths thumbnail), the Playtest Lab (the six Guardians), the Gallery's COZMC Originals and its front
   page (where the Zodiac cover is another one on each visit), then:
   - a deploy: the worker's cache becomes an older version's, a new worker takes over, clears it out, and keeps the
     gallery images;
   - offline, with the browser's own cache emptied, each of those pages shows every image again, from the worker;
   - online again, with an image replaced under the same name: the next visit shows the kept copy while the worker
     stores the new one, and the visit after shows the new one;
   - only whole images are kept: a range request goes to the server, the worker leaves video alone, and a page served
     under an image's name is not kept.
   Separate from tests/offline-arcade.browser.mjs, which drops everything the worker stored along the way, to test the
   precache alone. Outside requests are blocked; nothing touches Algorand. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5200'
const FRONT = 'community/gallery', PAGES = ['arcade', 'arcade/playtest-lab', 'community/gallery/cozmc-originals', FRONT]
const UNSEEN = '/gallery/six-paths/COZMC-001-The-Wanderer.webp'      // a Guardian's full portrait: none of PAGES shows it
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 } })
  await context.route(u => !u.href.startsWith(SITE), route => route.abort())
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  const fresh = async hash => { await page.goto('about:blank'); await page.goto(`${SITE}/#/${hash}`) }   // a new page load, not a hash change

  /** Each gallery image on the page, brought into view (most load lazily) and given time to load or fail: the file the
      browser chose (a srcset can pick a smaller copy than src) and its width, 0 if it is broken. */
  async function shown(where) {
    const imgs = page.locator('img[src^="/gallery/"]:visible')
    await imgs.first().waitFor({ timeout: 8000 }).catch(() => assert.fail(`${where}, the page shows a gallery image`))
    await page.waitForFunction(() => ![...document.querySelectorAll('.gal-pic')].some(p => p.matches('.is-loading, .is-failed') && p.getBoundingClientRect().top < innerHeight), null, { timeout: 4000 }).catch(() => {})   // a cover that can't load gives way to another
    const found = []
    for (const img of await imgs.all()) {
      await img.scrollIntoViewIfNeeded()
      found.push(await img.evaluate(i => new Promise((done, fail) => {
        const report = () => done({ src: new URL(i.currentSrc || i.src).pathname, width: i.naturalWidth })
        if (i.complete) return report()
        i.addEventListener('load', report, { once: true })
        i.addEventListener('error', report, { once: true })
        setTimeout(() => fail(new Error(`${i.getAttribute('src')} never finished loading`)), 8000)
      })))
    }
    return found
  }
  /** The files the worker hasn't kept (it stores its copy just after answering, so this waits up to `wait` ms). */
  async function notKept(files, wait = 8000) {
    for (const t0 = Date.now(); ; await page.waitForTimeout(200)) {
      const missing = await page.evaluate(async files => {
        const have = await Promise.all(files.map(f => caches.match(f, { ignoreVary: true })))
        return files.filter((f, i) => !have[i])
      }, files)
      if (!missing.length || Date.now() - t0 >= wait) return missing
    }
  }
  /** Registers the worker from `script` and waits until it has taken over, as a deploy's new worker does. */
  const install = script => page.evaluate(async script => {
    const reg = await navigator.serviceWorker.register(script)
    const url = new URL(script, location.href).href
    for (const t0 = Date.now(); !(reg.active?.scriptURL === url && reg.active.state === 'activated' && !reg.installing && !reg.waiting); ) {
      if (Date.now() - t0 > 15000) throw new Error(`the worker from ${script} did not take over`)
      await new Promise(r => setTimeout(r, 50))
    }
  }, script)

  // online: the service worker installs, then controls the page; each page shows its gallery images, and the worker keeps them
  await page.goto(`${SITE}/#/${PAGES[0]}`)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'the service worker controls the page (is this a production build?)')
  const online = {}
  for (const hash of PAGES) {
    if (hash !== PAGES[0]) await fresh(hash)
    online[hash] = await shown(`online, #/${hash}`)
    for (const { src, width } of online[hash]) assert.ok(width > 0, `online, #/${hash} shows ${src}`)
  }
  const seen = [...new Set(Object.values(online).flat().map(i => i.src))]
  assert.ok(!seen.includes(UNSEEN), `${UNSEEN} must be an image none of the pages shows`)
  assert.deepEqual(await notKept(seen), [], 'the worker keeps each gallery image a page showed')

  // a deploy: what the worker stored under its build's name (SHELL) becomes an older version's cache, as a new build
  // makes it, and a new worker takes over: it clears that out, and keeps the gallery images
  const shell = await context.serviceWorkers().at(-1).evaluate(() => SHELL)
  await page.evaluate(async shell => {
    const older = await caches.open('cozmc-shell-an-older-deploy'), current = await caches.open(shell)
    for (const req of await current.keys()) await older.put(req, await current.match(req))
    await caches.delete(shell)
  }, shell)
  await install('/sw.js?next-deploy')      // a new script address installs as an update
  await install('/sw.js')                  // and back to the one the site registers
  assert.ok(!(await page.evaluate(() => caches.keys())).includes('cozmc-shell-an-older-deploy'), 'the next deploy’s worker clears out the older version’s cache')
  assert.deepEqual(await notKept(seen, 0), [], 'the next deploy’s worker keeps the gallery images')

  // offline, with the browser's own cache emptied: only the worker can show them
  await context.setOffline(true)
  await (await context.newCDPSession(page)).send('Network.clearBrowserCache')
  for (const hash of [...PAGES, FRONT, FRONT, FRONT, FRONT]) {
    await fresh(hash)
    const offline = await shown(`offline, #/${hash}`)
    for (const { src, width } of offline) assert.ok(width > 0, `offline, #/${hash} shows ${src}`)
    assert.equal(offline.length, online[hash].length, `offline, #/${hash} shows as many gallery images as online`)
  }
  assert.equal(await page.evaluate(f => fetch(f).then(() => 'loaded', () => 'failed'), UNSEEN), 'failed',
    'offline, an image no page showed is missing (so the ones above came from the worker’s copies)')

  // online again, the arcade's thumbnail replaced under the same name (here by the full portrait, which is wider)
  await context.setOffline(false)
  const { src: thumb, width } = online[PAGES[0]][0]
  const replaced = u => u.pathname === thumb
  await context.route(replaced, async route => route.fulfill({ response: await route.fetch({ url: SITE + UNSEEN }) }))
  const size = (await (await context.request.get(SITE + UNSEEN)).body()).length
  const keptSize = () => page.evaluate(async f => { const r = await caches.match(f, { ignoreVary: true }); return r ? (await r.arrayBuffer()).byteLength : 0 }, thumb)
  await fresh(PAGES[0])
  assert.equal((await shown('the visit after the image was replaced')).find(i => i.src === thumb)?.width, width, 'the next visit still shows the kept copy')
  for (const t0 = Date.now(); await keptSize() !== size; await page.waitForTimeout(200)) {
    assert.ok(Date.now() - t0 < 8000, 'meanwhile, the worker stores the replaced image')
  }
  await fresh(PAGES[0])
  const now = (await shown('the visit after that')).find(i => i.src === thumb)?.width
  assert.ok(now > 0 && now !== width, `the visit after that shows the replaced image (${now} pixels wide; the kept copy was ${width})`)
  await context.unroute(replaced)

  // only whole images are kept
  assert.equal(await page.evaluate(f => fetch(f, { headers: { Range: 'bytes=0-99' } }).then(r => r.status), thumb), 206,
    'a range request for a gallery image goes to the server (206), not to the kept copy')
  const video = '/gallery/six-paths/clip.mp4', notImage = '/gallery/six-paths/not-an-image.webp'
  await context.route(u => u.pathname === video, route => route.fulfill({ status: 200, contentType: 'video/mp4', body: Buffer.alloc(64) }))
  await context.route(u => u.pathname === notImage, route => route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Not an image</title>' }))
  const [answer] = await Promise.all([
    page.waitForResponse(r => new URL(r.url()).pathname === video && !r.request().serviceWorker()),
    page.evaluate(f => fetch(f).then(r => r.arrayBuffer()), video),
  ])
  assert.equal(answer.fromServiceWorker(), false, 'the worker leaves video under /gallery/ to the network')
  assert.equal(await page.evaluate(f => fetch(f).then(r => r.text()), notImage), '<!doctype html><title>Not an image</title>')
  await page.waitForTimeout(500)                                        // time enough for a copy to be stored, were one taken
  assert.deepEqual(await notKept([video, notImage], 0), [video, notImage], 'neither a video nor a page served under an image’s name is kept')

  assert.deepEqual(errors, [])
  console.log(`Gallery offline checks passed: ${seen.length} images on ${PAGES.length} pages kept, through a deploy, shown offline; a replaced one picked up; only whole images kept.`)
} finally {
  await browser.close()
}
