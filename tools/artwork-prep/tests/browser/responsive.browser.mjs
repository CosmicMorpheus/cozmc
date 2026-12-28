/** REAL-BROWSER test: the review page at four screen sizes (check 4 of the browser plan).
 *
 *  At 320 x 640, 390 x 844, 768 x 1024 and 1440 x 900: nothing wider than the screen, the card inside it and
 *  really painted there (a screenshot of it against its own canvas), every control reachable and working, with
 *  the Holo card and with the static image (?holo=off), and no overflow with the longest unbroken names a
 *  catalog may carry. One full-page screenshot per width goes to evidence/browser/layout-<width>.png for a
 *  person to look at.
 *
 *  These are Chromium's emulated screens (viewport, pixel ratio, touch), not phones.
 *
 *  Run: node tests/browser/responsive.browser.mjs
 */
import path from 'node:path'
import {
  CATALOG, EVIDENCE, ON_SCREEN_EXPECTED, compositedCard, isOnScreen, mountState, newContext, openPreview, paintedText, plainStill,
  runBrowserTest, unexpectedErrors, watch,
} from './harness.mjs'

const SCREENS = [
  { width: 320, height: 640, deviceScaleFactor: 1, phone: true },
  { width: 390, height: 844, deviceScaleFactor: 2, phone: true },
  { width: 768, height: 1024, deviceScaleFactor: 1, phone: false },
  { width: 1440, height: 900, deviceScaleFactor: 2, phone: false },
]
const CONTROLS = ['artwork', 'foil', 'stars', 'tilt', 'pause', 'save']
const SLIDERS = ['foil', 'stars', 'tilt']
/** The smallest pointer target WCAG 2.2 (2.5.8) accepts, in CSS pixels. */
const MIN_TARGET = 24
/** The longest card text the adapter accepts: 48 UTF-16 units. */
const LONGEST = 48

/** The real catalog with the longest unbroken names it may carry: every title (no cardLabel), the collection
 *  name and the artist name are 48 wide letters without a space. It passes the adapter's checks. The prepared
 *  file is not touched: the browser is answered with this in its place. */
function longTextCatalog() {
  const catalog = structuredClone(CATALOG)
  catalog.collection.name = 'W'.repeat(LONGEST)
  catalog.collection.artist = 'M'.repeat(LONGEST)
  for (const artwork of catalog.artworks) {
    artwork.title = 'W'.repeat(LONGEST)
    delete artwork.cardLabel
    artwork.artist = catalog.collection.artist
  }
  return catalog
}

/** Widths of the page and of everything in it, against the screen. */
const measureWidths = page => page.evaluate(() => {
  const screen = document.documentElement.clientWidth
  let widest = { right: 0, tag: '' }
  for (const node of document.querySelectorAll('body *')) {
    const box = node.getBoundingClientRect()
    if (box.width > 0 && box.right > widest.right) widest = { right: Math.round(box.right * 100) / 100, tag: node.id ? `#${node.id}` : node.tagName.toLowerCase() }
  }
  return { screen, innerWidth: window.innerWidth, documentScrollWidth: document.documentElement.scrollWidth, bodyScrollWidth: document.body.scrollWidth, widest }
})

await runBrowserTest('responsive', 'layout at four screen sizes', async ({ report, browser, origin }) => {
  for (const screen of SCREENS) {
    const w = screen.width
    const context = await newContext(browser, {
      viewport: { width: screen.width, height: screen.height }, deviceScaleFactor: screen.deviceScaleFactor,
      isMobile: screen.phone, hasTouch: screen.phone,
    })
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)

    const widths = await measureWidths(page)
    report.check(`4.${w}.no-overflow`, `at ${w} px nothing is wider than the screen (Holo card shown)`,
      { documentScrollWidthAtMost: w, widestElementRightAtMost: w }, widths,
      widths.screen === w && widths.documentScrollWidth <= widths.screen && widths.bodyScrollWidth <= widths.screen && widths.widest.right <= w + 0.5)

    const card = await page.evaluate(() => {
      const node = window.__t.card()
      const box = node.getBoundingClientRect()
      const canvas = window.__t.cardCanvas()
      const caption = document.querySelector('.holo-preview-caption').getBoundingClientRect()
      return { left: box.left, right: box.right, width: box.width, height: box.height, canvas: [canvas.width, canvas.height],
        captionLeft: caption.left, captionRight: caption.right, pixelRatio: window.devicePixelRatio }
    })
    report.check(`4.${w}.card`, `at ${w} px the card lies wholly inside the screen width, in its 5:7 shape, and so does its caption`,
      { leftAtLeast: 0, rightAtMost: w, heightOverWidth: 1.4 }, card,
      card.left >= 0 && card.right <= w + 0.5 && card.width > 100 && Math.abs(card.height / card.width - 1.4) < 0.01
        && card.captionLeft >= 0 && card.captionRight <= w + 0.5)

    // The caption under the card must be painted in its own colours: the card's drop shadow reaches down over it.
    const caption = { title: await paintedText(page, '.holo-preview-title'), credit: await paintedText(page, '.holo-preview-credit') }
    const asStyled = part => part.text.every((value, i) => Math.abs(value - part.styled[i]) <= 6)
    report.check(`4.${w}.caption-painted`, `at ${w} px the title and credit under the Holo card are painted in their own colour (not dimmed by the card's shadow), contrast at least 4.5`,
      { textEqualsStyledWithin: 6, contrastAtLeast: 4.5 }, caption,
      asStyled(caption.title) && asStyled(caption.credit) && caption.title.contrast >= 4.5 && caption.credit.contrast >= 4.5)
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.screenshot({ path: path.join(EVIDENCE, `layout-${w}.png`), fullPage: true })

    // Every control: scroll to it, see that it is on screen, enabled, not covered, and big enough to hit.
    const controls = {}
    for (const id of CONTROLS) {
      await page.locator(`#${id}`).scrollIntoViewIfNeeded()
      controls[id] = await page.evaluate(key => {
        const node = document.getElementById(key)
        const box = node.getBoundingClientRect()
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
        return {
          onScreen: box.left >= 0 && box.right <= window.innerWidth + 0.5 && box.top >= 0 && box.bottom <= window.innerHeight + 0.5,
          hit: top === node, enabled: !node.disabled, width: Math.round(box.width), height: Math.round(box.height),
        }
      }, id)
    }
    // The three sliders keep the browser's own height (16 px here), which the size rule allows for a control the
    // page has not restyled when the targets are far enough apart; so for them the distance is what is checked.
    const sliderGaps = await page.evaluate(() => {
      const tops = ['foil', 'stars', 'tilt'].map(id => document.getElementById(id).getBoundingClientRect())
      return [Math.round(tops[1].top - tops[0].bottom), Math.round(tops[2].top - tops[1].bottom)]
    })
    const bigEnough = (id, c) => c.width >= MIN_TARGET && (SLIDERS.includes(id) || c.height >= MIN_TARGET)
    report.check(`4.${w}.controls-reachable`, `at ${w} px every control can be scrolled to, is enabled and uncovered; select and buttons are at least ${MIN_TARGET} px high, sliders at least ${MIN_TARGET} px apart`,
      { each: { onScreen: true, hit: true, enabled: true }, sliderGapsAtLeast: MIN_TARGET }, { ...controls, sliderGaps },
      Object.entries(controls).every(([id, c]) => c.onScreen && c.hit && c.enabled && bigEnough(id, c)) && sliderGaps.every(gap => gap >= MIN_TARGET))

    // And they work at this size: choose another artwork, pause, resume.
    const second = CATALOG.artworks[1]
    await page.selectOption('#artwork', second.id)
    await page.waitForFunction(() => document.getElementById('status').dataset.state === 'holo', null, { polling: 50 })
    if (screen.phone) await page.tap('#pause')
    else await page.click('#pause')
    const paused = await page.evaluate(() => ({ pressed: document.getElementById('pause').getAttribute('aria-pressed'), cardPaused: window.__t.card().settings.paused }))
    if (screen.phone) await page.tap('#pause')
    else await page.click('#pause')
    const resumed = await page.evaluate(() => ({ pressed: document.getElementById('pause').getAttribute('aria-pressed'), cardPaused: window.__t.card().settings.paused }))
    const state = await mountState(page)
    report.equal(`4.${w}.controls-work`, `at ${w} px the artwork select and the pause button do their work`,
      { title: second.title, statusState: 'holo', paused: { pressed: 'true', cardPaused: true }, resumed: { pressed: 'false', cardPaused: false } },
      { title: state.title, statusState: state.statusState, paused, resumed })
    const after = await measureWidths(page)
    report.check(`4.${w}.no-overflow-after-use`, `at ${w} px still nothing is wider than the screen after using the controls`,
      { documentScrollWidthAtMost: w }, after, after.documentScrollWidth <= after.screen && after.widest.right <= w + 0.5)

    // Is the card really painted at this size? Its box, canvas and styles above say nothing about what a person sees.
    await report.section(`4.${w}.card-on-screen`, async () => {
      await plainStill(page)
      const seen = await compositedCard(page)
      report.check(`4.${w}.card-on-screen`, `at ${w} px the card a person sees is the card's own canvas: a screenshot of its box matches the canvas pixels, and no style hides it`,
        ON_SCREEN_EXPECTED, seen, isOnScreen(seen))
    })

    // The longest unbroken title, collection name and artist name a valid catalog can carry.
    await report.section(`4.${w}.long-text`, async () => {
      const long = await context.newPage()
      const longLog = watch(long)
      const catalog = longTextCatalog()
      await long.route(url => url.pathname === '/catalog.json', route => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(catalog) }))
      await openPreview(long, origin)
      const state = await mountState(long)
      const wide = await measureWidths(long)
      const boxes = await long.evaluate(() => Object.fromEntries(['.holo-preview-title', '.holo-preview-credit', '#heading'].map(selector => {
        const box = document.querySelector(selector).getBoundingClientRect()
        const node = document.querySelector(selector)
        return [selector, { left: Math.round(box.left * 10) / 10, right: Math.round(box.right * 10) / 10, scrollWidth: node.scrollWidth, clientWidth: node.clientWidth }]
      })))
      report.check(`4.${w}.long-text`, `at ${w} px a catalog whose titles, collection name and artist name are ${LONGEST} unbroken letters is shown without anything wider than the screen`,
        { title: catalog.artworks[0].title, credit: `Art by ${catalog.collection.artist}`, statusState: 'holo', documentScrollWidthAtMost: w, widestElementRightAtMost: w, pageErrors: [] },
        { title: state.title, credit: state.credit, statusState: state.statusState, ...wide, boxes, pageErrors: longLog.pageErrors },
        state.title === catalog.artworks[0].title && state.credit === `Art by ${catalog.collection.artist}` && state.statusState === 'holo'
          && state.titleVisible && state.creditVisible && longLog.pageErrors.length === 0
          && wide.screen === w && wide.documentScrollWidth <= wide.screen && wide.bodyScrollWidth <= wide.screen && wide.widest.right <= w + 0.5
          && Object.values(boxes).every(box => box.left >= 0 && box.right <= w + 0.5 && box.scrollWidth <= box.clientWidth + 1))
      await long.close()
    })

    // The static path has the plain image in the card's place.
    await openPreview(page, origin, { query: '?holo=off', state: 'static' })
    const off = await measureWidths(page)
    const image = await page.evaluate(() => {
      const box = document.querySelector('#mount img').getBoundingClientRect()
      return { left: box.left, right: box.right, width: box.width, height: box.height }
    })
    report.check(`4.${w}.static-no-overflow`, `at ${w} px the static page (?holo=off) is no wider than the screen and its image lies inside it`,
      { documentScrollWidthAtMost: w, imageRightAtMost: w }, { ...off, image },
      off.documentScrollWidth <= off.screen && off.widest.right <= w + 0.5 && image.left >= 0 && image.right <= w + 0.5 && image.width > 100)

    report.equal(`4.${w}.errors`, `at ${w} px no console error, uncaught error or request off the local server`,
      { console: [], page: [], remote: [] }, { console: unexpectedErrors(log), page: log.pageErrors, remote: context.remoteAttempts })
    await context.close()
  }
  report.note('The three sliders are 16 px high, the browser\'s default for a range input (the page does not restyle them). '
    + 'They are 24 px or more apart, so the target-size rule is met, but a taller slider would be easier to use by touch.')
  report.skip('4.devices', 'real phones and tablets', 'only Chromium\'s emulated screens were available')
})
