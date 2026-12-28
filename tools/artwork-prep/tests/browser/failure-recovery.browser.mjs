/** REAL-BROWSER test: what the review page does when files fail, arrive late or the visitor is quick
 *  (check 7 of the browser plan, parts a to h), and when a card fails after it was shown, never starts, or is
 *  asked for outside a document (parts i to k).
 *
 *  Nothing in the prepared folder or the kit is edited. A failure is made by stopping or delaying the browser's
 *  own request (Playwright interception) and is lifted the same way, so "Retry" really fetches the file again.
 *
 *  Run: node tests/browser/failure-recovery.browser.mjs
 */
import path from 'node:path'
import {
  CATALOG, EVIDENCE, KIT_IMAGES, localPath, mountState, newContext, openPreview, primaryOf, runBrowserTest, sleep,
  unexpectedErrors, waitForImage, waitForState, watch,
} from './harness.mjs'

const FIRST = CATALOG.artworks[0]
const ART = primaryOf(FIRST).src
const SIGNATURE = CATALOG.signature.src
const [FRAME, LOGO] = KIT_IMAGES
const KIT_SCRIPTS = ['/kit/galaxy.js', '/kit/nebula.js', '/kit/cozmc-card.js']
/** What the status line says after a failed card: one text when the plain image is there, another when it is not.
 *  (Rewritten with the page: it used to say "The artwork image is shown instead." in both cases, and the
 *  same-file case below expected that text beside an image that had not loaded.) */
const FAILED_TEXT = 'The Holo preview could not load. The plain artwork is shown instead. Check the local files, then retry.'
const FAILED_TEXT_NO_IMAGE = 'The Holo preview could not load. The artwork could not be loaded either. Check the local files, then retry.'
/** Waits until the static image has either arrived or failed: the status line speaks of it only then. */
const imageSettled = page => page.waitForFunction(() => document.querySelector('#mount img')?.complete === true, null, { polling: 50, timeout: 15000 })

/** Stops requests for one path while `on` is true (at most `times` of them), and counts every request for it. */
async function failRequests(page, pathname, times = Infinity) {
  const control = { on: true, attempts: 0, stopped: 0 }
  await page.route(url => url.pathname === pathname, route => {
    control.attempts++
    if (control.on && control.stopped < times) {
      control.stopped++
      return route.abort('failed')
    }
    return route.continue()
  })
  return control
}

/** Waits until a counter in this process reaches `wanted`. */
async function until(read, wanted, timeout = 15000) {
  const end = Date.now() + timeout
  while (read() < wanted) {
    if (Date.now() > end) throw new Error('timed out waiting for a request')
    await sleep(25)
  }
}

/** The parts of the mount state every failed attempt must show. */
const failedView = state => ({
  statusState: state.statusState, statusText: state.statusText, holoStatus: state.holoStatus, figures: state.figures, cards: state.cards,
  imageVisible: state.imageVisible, imageAlt: state.imageAlt, title: state.title, titleVisible: state.titleVisible,
  credit: state.credit, creditVisible: state.creditVisible, retryVisible: state.retryVisible,
})
const EXPECTED_FAILED = {
  statusState: 'failed', statusText: FAILED_TEXT, holoStatus: 'failed', figures: 1, cards: 0,
  imageVisible: true, imageAlt: FIRST.image.alt, title: FIRST.title, titleVisible: true,
  credit: `Art by ${CATALOG.collection.artist}`, creditVisible: true, retryVisible: true,
}
const holoView = state => ({
  statusState: state.statusState, holoStatus: state.holoStatus, figures: state.figures, cards: state.cards, cardVisible: state.cardVisible,
  cardError: state.cardError, imageVisible: state.imageVisible, title: state.title, retryVisible: state.retryVisible,
})
const EXPECTED_HOLO = {
  statusState: 'holo', holoStatus: 'holo', figures: 1, cards: 1, cardVisible: true, cardError: false, imageVisible: false, title: FIRST.title, retryVisible: false,
}
const quiet = async (page, log, stopped) => ({ console: unexpectedErrors(log, stopped), page: log.pageErrors, unhandled: await page.evaluate(() => window.__t.unhandled) })
const QUIET = { console: [], page: [], unhandled: 0 }

await runBrowserTest('failure-recovery', 'failed, late and missing files, quick selection, repeated mounting', async ({ report, browser, origin }) => {
  /** One failure case in a fresh page: the first request(s) for `pathname` fail, the card must fall back to the
   *  static figure, and Retry must work without a reload once the file can be fetched again. */
  async function failThenRetry(id, what, pathname, { contextOptions = {}, times = 1, staticBroken = false, screenshot = null } = {}) {
    const context = await newContext(browser, contextOptions)
    const page = await context.newPage()
    const log = watch(page)
    const control = await failRequests(page, pathname, times)
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'failed')
    await imageSettled(page)
    await page.evaluate(() => { window.__sameDocument = true })
    const failed = await mountState(page)
    const expected = { ...EXPECTED_FAILED, statusText: staticBroken ? FAILED_TEXT_NO_IMAGE : FAILED_TEXT, imageLoaded: !staticBroken }
    report.equal(`${id}.falls-back`, staticBroken
      ? `${what} fails: the figure stays with its alt text, full title and credit, the status line says the artwork could not be loaded either, and Retry appears`
      : `${what} fails: the static figure stays, with its image, alt text, full title and credit, the status line says the plain artwork is shown, and Retry appears`,
      expected, { ...failedView(failed), imageLoaded: failed.imageLoaded })
    if (screenshot) await page.screenshot({ path: path.join(EVIDENCE, screenshot), fullPage: true })

    // Retry while the file is still missing: one more attempt, the same fallback, nothing piles up.
    if (times === 1) {
      control.stopped = 0
      await page.click('#retry')
      await until(() => control.stopped, 1)
      await waitForState(page, 'failed')
      await imageSettled(page)
      report.equal(`${id}.retry-still-failing`, `${what} still fails on Retry: the same fallback again, one figure, no card left behind`,
        expected, { ...failedView(await mountState(page)), imageLoaded: (await mountState(page)).imageLoaded })
    }
    control.on = false
    const before = control.attempts
    await page.click('#retry')
    await waitForState(page, 'holo')
    const state = await mountState(page)
    const sameDocument = await page.evaluate(() => window.__sameDocument === true)
    report.equal(`${id}.retry-recovers`, `once ${what} can be fetched, Retry shows the Holo card without a page reload`,
      { ...EXPECTED_HOLO, sameDocument: true, fetchedAgain: true },
      { ...holoView(state), sameDocument, fetchedAgain: control.attempts > before })
    report.equal(`${id}.errors`, `${what} failure: no uncaught error or unhandled rejection; the console holds only the stopped requests`,
      QUIET, await quiet(page, log, [pathname]))
    const result = { requests: control.attempts, state }
    await context.close()
    return result
  }

  // ---- 7a: the artwork image the card asks for ----
  // At a pixel ratio of 1 the static image takes a smaller copy (srcset), so only the card's request is stopped.
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    await openPreview(page, origin)
    const picked = (await mountState(page)).imageCurrentSrc
    report.check('7a.precondition', 'at pixel ratio 1 the static image uses a smaller copy than the card\'s primary image',
      { not: ART }, picked, picked !== ART && FIRST.variants.some(variant => variant.src === picked))
    await context.close()
  }
  await failThenRetry('7a', 'the card\'s artwork image', ART, { screenshot: 'failed-state.png' })
  // At a high pixel ratio the static image and the card ask for the same file: both requests fail. The visitor
  // then sees the image's alt text with the title and credit; after Retry the card shows.
  {
    const context = await newContext(browser, { deviceScaleFactor: 4 })
    const page = await context.newPage()
    await openPreview(page, origin)
    const picked = (await mountState(page)).imageCurrentSrc
    report.equal('7a.same-file.precondition', 'at pixel ratio 4 the static image and the card use the same file', ART, picked)
    await context.close()
  }
  await failThenRetry('7a.same-file', 'the artwork image, for the static image and the card alike,', ART,
    { contextOptions: { deviceScaleFactor: 4 }, times: 2, staticBroken: true, screenshot: 'failed-state-image-missing.png' })

  // ---- 7b: the signature ----
  await failThenRetry('7b', 'the signature', SIGNATURE)

  // ---- 7c: the kit's frame and logo: the renderer keeps these for every card, so a failed load must not be kept ----
  for (const [id, what, pathname] of [['7c.frame', 'the kit frame (cozmc-holographic-card.png)', FRAME], ['7c.logo', 'the kit logo', LOGO]]) {
    const result = await failThenRetry(id, what, pathname)
    report.check(`${id}.refetched`, `${what} was requested again after each failed attempt (the retry repair in kit/cozmc-card.js)`,
      { requests: 3 }, { requests: result.requests }, result.requests === 3)
  }
  // The same failure, then another artwork is chosen instead of Retry: its new card must load too.
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const control = await failRequests(page, FRAME, 1)
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'failed')
    const other = CATALOG.artworks[4]
    await page.selectOption('#artwork', other.id)
    await waitForState(page, 'holo')
    const state = await mountState(page)
    report.equal('7c.frame.next-artwork', 'after a failed kit frame, choosing another artwork loads its card (a new element, no reload)',
      { ...EXPECTED_HOLO, title: other.title, frameRequests: 2 }, { ...holoView(state), frameRequests: control.attempts })
    await context.close()
  }
  // Control: the same test must FAIL against the renderer as it was before the repair. The script is changed in
  // the browser's copy only (the four ".catch(error=>{…=null;throw error})" are taken out of the response).
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    let removed = 0
    await page.route(url => url.pathname === '/kit/cozmc-card.js', async route => {
      const response = await route.fetch()
      const body = (await response.text()).replace(/\.catch\(error=>\{(frame|logo|sample|sky)=null;throw error\}\)/g, () => { removed++; return '' })
      await route.fulfill({ response, body })
    })
    const control = await failRequests(page, FRAME, 1)
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'failed')
    await page.click('#retry')
    await sleep(1500)
    const state = await mountState(page)
    report.equal('7c.control', 'control: with the repair taken out of the browser\'s copy of the renderer, Retry does NOT recover (so 7c.frame can tell)',
      { repairsRemoved: 4, statusState: 'failed', frameRequests: 1 }, { repairsRemoved: removed, statusState: state.statusState, frameRequests: control.attempts })
    await context.close()
  }

  // ---- 7d: the renderer scripts do not arrive ----
  const blockScripts = async (id, what, blocked, expectedState) => {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await page.route(url => blocked.includes(url.pathname), route => route.abort('failed'))
    await openPreview(page, origin, { state: expectedState })
    await waitForImage(page)
    const state = await mountState(page)
    const view = { statusState: state.statusState, figures: state.figures, cards: state.cards, imageVisible: state.imageVisible, imageLoaded: state.imageLoaded,
      imageAlt: state.imageAlt, title: state.title, titleVisible: state.titleVisible, credit: state.credit, creditVisible: state.creditVisible, retryVisible: state.retryVisible }
    const expected = expectedState === 'static'
      ? { statusState: 'static', figures: 1, cards: 0, imageVisible: true, imageLoaded: true, imageAlt: FIRST.image.alt, title: FIRST.title, titleVisible: true,
        credit: `Art by ${CATALOG.collection.artist}`, creditVisible: true, retryVisible: false }
      : { statusState: 'holo', figures: 1, cards: 1, imageVisible: false, imageLoaded: true, imageAlt: FIRST.image.alt, title: FIRST.title, titleVisible: true,
        credit: `Art by ${CATALOG.collection.artist}`, creditVisible: true, retryVisible: false }
    report.equal(`${id}.page`, `${what}: the page shows the artwork, its full title and credit (${expectedState})`, expected, view)
    if (expectedState === 'static') {
      report.equal(`${id}.says-so`, `${what}: the status line says the renderer is not loaded`,
        'Static image shown. The Holo renderer is not loaded.', state.statusText)
      // The page still works as a plain gallery: another artwork can be chosen.
      const other = CATALOG.artworks[2]
      await page.selectOption('#artwork', other.id)
      await waitForImage(page)
      const next = await mountState(page)
      report.equal(`${id}.select`, `${what}: another artwork can still be chosen and its image, title and alt text are shown`,
        { title: other.title, imageAlt: other.image.alt, imageVisible: true, imageLoaded: true, figures: 1, statusState: 'static' },
        { title: next.title, imageAlt: next.imageAlt, imageVisible: next.imageVisible, imageLoaded: next.imageLoaded, figures: next.figures, statusState: next.statusState })
    }
    report.equal(`${id}.errors`, `${what}: no uncaught error or unhandled rejection; the console holds only the stopped scripts`, QUIET, await quiet(page, log, blocked))
    await context.close()
  }
  await blockScripts('7d.all', 'all three kit scripts blocked', KIT_SCRIPTS, 'static')
  await blockScripts('7d.galaxy', 'galaxy.js alone blocked', ['/kit/galaxy.js'], 'static')
  await blockScripts('7d.card', 'cozmc-card.js alone blocked', ['/kit/cozmc-card.js'], 'static')
  await blockScripts('7d.nebula', 'nebula.js alone blocked (the nebula is off in every preset, so the card does not need it)', ['/kit/nebula.js'], 'holo')

  // ---- 7e: ?holo=off ----
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin, { query: '?holo=off', state: 'static' })
    await waitForImage(page)
    await sleep(300) // time for a request that should not happen to show up
    const state = await mountState(page)
    const images = log.requests.filter(request => request.type === 'image').map(request => localPath(request.url, origin))
    report.equal('7e.static', '?holo=off shows the static image with title and credit, no card, and says why',
      { statusState: 'static', statusText: 'Static image shown. The Holo effect is switched off (?holo=off).', figures: 1, cards: 0, imageVisible: true, imageLoaded: true,
        title: FIRST.title, credit: `Art by ${CATALOG.collection.artist}`, retryVisible: false, pauseDisabled: true, saveDisabled: false },
      { statusState: state.statusState, statusText: state.statusText, figures: state.figures, cards: state.cards, imageVisible: state.imageVisible, imageLoaded: state.imageLoaded,
        title: state.title, credit: state.credit, retryVisible: state.retryVisible, pauseDisabled: await page.isDisabled('#pause'), saveDisabled: await page.isDisabled('#save') })
    report.check('7e.requests', '?holo=off fetches only this artwork\'s own image copies: no kit frame, logo or signature',
      'only variants of the first artwork', images, images.length > 0 && images.every(src => FIRST.variants.some(variant => variant.src === src)))
    await page.screenshot({ path: path.join(EVIDENCE, 'static-state.png'), fullPage: true })
    report.equal('7e.errors', '?holo=off: no console error, uncaught error or unhandled rejection', QUIET, await quiet(page, log, []))
    await context.close()
  }

  // ---- 7f: twelve selections in a row, without waiting ----
  for (const [id, what, choose] of [
    ['7f.script', 'twelve change events in one task', async (page, ids) => page.evaluate(order => {
      const select = document.getElementById('artwork')
      for (const value of order) { select.value = value; select.dispatchEvent(new Event('change', { bubbles: true })) }
    }, ids)],
    ['7f.user', 'twelve selections as fast as the browser takes them', async (page, ids) => { for (const value of ids) await page.selectOption('#artwork', value) }],
  ]) {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    // Every artwork once, ending on one from the middle of the list.
    const final = CATALOG.artworks[5]
    const order = [...CATALOG.artworks.filter(artwork => artwork !== final && artwork !== FIRST).map(artwork => artwork.id), FIRST.id, final.id]
    await choose(page, order)
    await waitForState(page, 'holo')
    await sleep(800)
    const state = await mountState(page)
    const shown = await page.evaluate(async sources => {
      const t = window.__t
      const art = t.pixels(t.artWindow(t.shown()), 88, 88)
      const distances = {}
      for (const [key, src] of Object.entries(sources)) distances[key] = t.mad(art, t.pixels(await t.fetchBitmap(src), 88, 88))
      const before = t.frameRequests
      await new Promise(resolve => setTimeout(resolve, 500))
      return { nearest: Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0], cardsInDocument: document.querySelectorAll('cozmc-card').length, frameRequests: t.frameRequests - before }
    }, Object.fromEntries(CATALOG.artworks.map(artwork => [artwork.id, artwork.variants[0].src])))
    report.check(`${id}`, `${what}: the card that remains is the last one chosen, alone in the mount, with one animation loop`,
      { selections: order.length, selected: final.id, title: final.title, cardArt: primaryOf(final).src, paintedArtwork: final.id, statusState: 'holo', children: 1, figures: 1, cards: 1, cardsInDocument: 1, frameRequestsIn500msAtMost: 40 },
      { selections: order.length, selected: state.selected, title: state.title, cardArt: state.cardArt, paintedArtwork: shown.nearest, statusState: state.statusState, children: state.children,
        figures: state.figures, cards: state.cards, cardsInDocument: shown.cardsInDocument, frameRequestsIn500ms: shown.frameRequests },
      state.selected === final.id && state.title === final.title && state.cardArt === primaryOf(final).src && shown.nearest === final.id && state.statusState === 'holo'
        && state.children === 1 && state.figures === 1 && state.cards === 1 && shown.cardsInDocument === 1 && shown.frameRequests > 0 && shown.frameRequests <= 40)
    report.equal(`${id}.errors`, `${what}: no console error, uncaught error or unhandled rejection`, QUIET, await quiet(page, log, []))
    await context.close()
  }

  // ---- 7g: slow files ----
  {
    const DELAY = 1500
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    const slow = [ART, SIGNATURE, FRAME, LOGO] // everything the card waits for; the static image's smaller copy is not delayed
    await page.route(url => slow.includes(url.pathname), async route => { await sleep(DELAY); await route.continue() })
    const from = Date.now()
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'loading')
    await waitForImage(page)
    const during = await mountState(page)
    const duringMs = Date.now() - from
    const captionDuring = await page.evaluate(() => Math.round(document.querySelector('.holo-preview-caption').getBoundingClientRect().top * 10) / 10)
    await page.screenshot({ path: path.join(EVIDENCE, 'loading-state.png'), fullPage: true })
    report.check('7g.static-while-loading', `with the card's files ${DELAY} ms late, the static image, title and credit are on screen while it loads`,
      { seenBeforeMs: DELAY, statusState: 'loading', imageVisible: true, imageLoaded: true, titleVisible: true, creditVisible: true, cards: 1, cardVisible: false, retryVisible: false },
      { seenAtMs: duringMs, statusState: during.statusState, statusText: during.statusText, imageVisible: during.imageVisible, imageLoaded: during.imageLoaded, titleVisible: during.titleVisible,
        creditVisible: during.creditVisible, cards: during.cards, cardVisible: during.cardVisible, retryVisible: during.retryVisible },
      duringMs < DELAY && during.statusState === 'loading' && during.imageVisible && during.imageLoaded && during.titleVisible && during.creditVisible
        && during.cards === 1 && !during.cardVisible && !during.retryVisible)
    await waitForState(page, 'holo')
    const holoMs = Date.now() - from
    const after = await mountState(page)
    const captionAfter = await page.evaluate(() => Math.round(document.querySelector('.holo-preview-caption').getBoundingClientRect().top * 10) / 10)
    report.check('7g.then-holo', 'when the late files arrive the card takes the image\'s place and the caption does not move',
      { holoAfterMsAtLeast: DELAY, ...EXPECTED_HOLO, captionMovedByAtMost: 1 },
      { holoAfterMs: holoMs, ...holoView(after), captionTopWhileLoading: captionDuring, captionTopWithCard: captionAfter },
      holoMs >= DELAY && JSON.stringify(holoView(after)) === JSON.stringify(EXPECTED_HOLO) && Math.abs(captionAfter - captionDuring) <= 1)
    report.equal('7g.errors', 'slow files: no console error, uncaught error or unhandled rejection', QUIET, await quiet(page, log, []))
    await context.close()
  }
  // Every image late, the static one too: the words are there at once.
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    await page.route(url => /\.(webp|png)$/.test(url.pathname), async route => { await sleep(1500); await route.continue() })
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'loading')
    const state = await mountState(page)
    report.equal('7g.words-first', 'with every image late, the full title, credit and alt text are in the page before any image arrives',
      { imageLoaded: false, title: FIRST.title, titleVisible: true, credit: `Art by ${CATALOG.collection.artist}`, creditVisible: true, imageAlt: FIRST.image.alt },
      { imageLoaded: state.imageLoaded, title: state.title, titleVisible: state.titleVisible, credit: state.credit, creditVisible: state.creditVisible, imageAlt: state.imageAlt })
    await waitForState(page, 'holo')
    await context.close()
  }

  // ---- 7h: mount and unmount twenty times, through the adapter itself ----
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    // The static page: no card of the page's own, so every card and animation frame counted here is the test's.
    await openPreview(page, origin, { query: '?holo=off', state: 'static' })
    const cycles = await page.evaluate(async () => {
      const t = window.__t
      const { mountHoloPreview } = await import('/web/holo-adapter.mjs')
      const catalog = await (await fetch('/catalog.json')).json()
      const host = document.createElement('div')
      host.style.width = '300px'
      document.body.append(host)
      const count = () => ({ figures: host.querySelectorAll('figure').length, cards: host.querySelectorAll('cozmc-card').length, children: host.children.length })
      const shown = []
      const emptied = []
      const statuses = []
      for (let i = 0; i < 20; i++) {
        const handle = mountHoloPreview(host, catalog, catalog.artworks[i % catalog.artworks.length].id)
        statuses.push(await handle.ready)
        shown.push(count())
        handle.destroy()
        emptied.push(count())
      }
      // And twenty more that are destroyed while they are still loading.
      const early = []
      const pending = []
      for (let i = 0; i < 20; i++) {
        const handle = mountHoloPreview(host, catalog, catalog.artworks[i % catalog.artworks.length].id)
        pending.push(handle.ready)
        handle.destroy()
        early.push(count())
      }
      const earlyStatuses = await Promise.all(pending)
      await new Promise(resolve => setTimeout(resolve, 600)) // let the abandoned image loads finish
      const before = t.frameRequests
      await new Promise(resolve => setTimeout(resolve, 500))
      const same = (list, wanted) => list.every(item => JSON.stringify(item) === JSON.stringify(wanted))
      const result = {
        statuses: [...new Set(statuses)], eachShownOneFigureOneCard: same(shown, { figures: 1, cards: 1, children: 1 }),
        eachEmptied: same(emptied, { figures: 0, cards: 0, children: 0 }), earlyStatuses: [...new Set(earlyStatuses)],
        eachEarlyEmptied: same(early, { figures: 0, cards: 0, children: 0 }), hostChildrenAtEnd: host.children.length,
        cardsInDocument: document.querySelectorAll('cozmc-card').length, figuresInDocument: document.querySelectorAll('figure').length,
        frameRequestsAfterwards: t.frameRequests - before,
      }
      host.remove()
      return result
    })
    report.equal('7h.mount-unmount', 'twenty mounts shown and destroyed, and twenty destroyed while loading: the host is empty each time, nothing is left animating',
      { statuses: ['holo'], eachShownOneFigureOneCard: true, eachEmptied: true, earlyStatuses: ['static'], eachEarlyEmptied: true, hostChildrenAtEnd: 0,
        cardsInDocument: 0, figuresInDocument: 1, frameRequestsAfterwards: 0 }, cycles)
    report.equal('7h.errors', 'mounting and unmounting: no console error, uncaught error or unhandled rejection', QUIET, await quiet(page, log, []))
    await context.close()
  }

  // ---- 7i: a host that is not in a document ----
  // The real card loads nothing outside a document and its `ready` is then already resolved, so the adapter
  // used to report 'holo' and hide the image for a card that had never started. It refuses such a host now.
  await report.section('7i', async () => {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin, { query: '?holo=off', state: 'static' })
    const result = await page.evaluate(async () => {
      const { mountHoloPreview } = await import('/web/holo-adapter.mjs')
      const catalog = await (await fetch('/catalog.json')).json()
      const cardsMade = () => window.__cardsMade ?? 0
      const NativeCard = customElements.get('cozmc-card')
      const create = document.createElement.bind(document)
      document.createElement = (name, ...rest) => { if (name === 'cozmc-card') window.__cardsMade = cardsMade() + 1; return create(name, ...rest) }
      const host = document.createElement('div')
      let thrown = null
      let handle = null
      try {
        handle = mountHoloPreview(host, catalog, catalog.artworks[0].id)
      } catch (error) {
        thrown = error.message
      }
      const detached = { thrown, hostChildren: host.children.length, cardsMade: cardsMade(), rendererLoaded: typeof NativeCard === 'function' }
      handle?.destroy()
      // The same host, once it is in the page, is accepted and the card is shown.
      host.style.width = '300px'
      document.body.append(host)
      const mounted = mountHoloPreview(host, catalog, catalog.artworks[0].id)
      const attached = { ready: await mounted.ready, status: mounted.status(), imageHidden: mounted.image.hidden, cardConnected: mounted.element?.isConnected ?? null,
        canvasWidth: mounted.element?.shadowRoot.querySelector('canvas').width ?? 0 }
      mounted.destroy()
      host.remove()
      document.createElement = create
      return { detached, attached: { ...attached, canvasPainted: attached.canvasWidth > 300 } }
    })
    delete result.attached.canvasWidth
    report.equal('7i.detached-host', 'a host outside the document is refused (host_not_connected) before a figure or a card is made; in the page the same host shows the card',
      { detached: { thrown: 'host_not_connected', hostChildren: 0, cardsMade: 0, rendererLoaded: true },
        attached: { ready: 'holo', status: 'holo', imageHidden: true, cardConnected: true, canvasPainted: true } }, result)
    report.equal('7i.errors', 'a detached host: no console error, uncaught error or unhandled rejection', QUIET, await quiet(page, log, []))
    await context.close()
  })

  // ---- 7j: a card that was shown and then reports an error ----
  // Nothing on the page makes the real card fail after it loaded (the page only changes foil, shimmer, tilt and
  // pause), so the test sends the card's own signal: the data-error mark and the carderror event, as the card does.
  await report.section('7j', async () => {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    await page.evaluate(() => { window.__sameDocument = true })
    const before = holoView(await mountState(page))
    await page.evaluate(() => {
      const card = window.__t.card()
      card.setAttribute('data-error', '')
      card.dispatchEvent(new CustomEvent('carderror', { detail: new Error('sent by the test') }))
    })
    await waitForState(page, 'failed')
    await imageSettled(page)
    const failed = await mountState(page)
    report.equal('7j.late-error', 'a carderror after the card was shown: the page goes back to the static image, says so, and offers Retry',
      { before: EXPECTED_HOLO, after: { ...EXPECTED_FAILED, imageLoaded: true, pauseDisabled: true } },
      { before, after: { ...failedView(failed), imageLoaded: failed.imageLoaded, pauseDisabled: await page.isDisabled('#pause') } })
    await page.click('#retry')
    await waitForState(page, 'holo')
    const state = await mountState(page)
    report.equal('7j.retry', 'Retry after the late error shows a new Holo card without a page reload',
      { ...EXPECTED_HOLO, sameDocument: true }, { ...holoView(state), sameDocument: await page.evaluate(() => window.__sameDocument === true) })
    report.equal('7j.errors', 'a late card error: no console error, uncaught error or unhandled rejection', QUIET, await quiet(page, log, []))
    await context.close()
  })

  // ---- 7k: a card that never starts loading ----
  // The browser is given a galaxy.js whose factory throws (the supplied one does not; a browser without a 2D
  // canvas would). The card's start-up then throws, the browser only reports it, and the card's `ready` is its
  // already-resolved default with no `cardready`. That must not count as shown.
  await report.section('7k', async () => {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await page.route(url => url.pathname === '/kit/galaxy.js', route => route.fulfill({ status: 200, contentType: 'text/javascript; charset=utf-8',
      body: 'window.CozmcGalaxy = function () { throw new Error(\'test: the galaxy factory failed\') }' }))
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'failed')
    await imageSettled(page)
    await sleep(500) // time for a late switch to 'holo' to show up
    const state = await mountState(page)
    report.equal('7k.never-started', 'a card whose start-up throws is not reported as shown: the static image stays, the status line says the Holo preview could not load, Retry is offered',
      { ...EXPECTED_FAILED, imageLoaded: true }, { ...failedView(state), imageLoaded: state.imageLoaded })
    // Two reports are expected, both the renderer's own: the start-up exception, and a second one when the
    // adapter takes the card out again (the card's clean-up stops listeners its failed start-up never made).
    const known = ['test: the galaxy factory failed', 'Cannot read properties of undefined (reading \'abort\')']
    const unhandled = await page.evaluate(() => window.__t.unhandled)
    report.check('7k.reported', 'the card\'s start-up exception reaches the page\'s error log (the adapter does not swallow it); the only other report is the card\'s own clean-up error',
      { pageErrorsInclude: known[0], pageErrorsOnlyFrom: known, unhandled: 0 }, { pageErrors: log.pageErrors, unhandled },
      log.pageErrors.includes(known[0]) && log.pageErrors.every(text => known.includes(text)) && unhandled === 0)
    report.note('7k: when a card\'s start-up throws, taking the card out of the page makes the renderer report a second error '
      + '("Cannot read properties of undefined (reading \'abort\')", from its disconnectedCallback). The page carries on; the kit is not edited here.')
    await context.close()
  })
})
