/** REAL-BROWSER test: motion and input (checks 5 and 6 of the browser plan).
 *
 *  5  reduced motion: one frame, no animation, no tilt; with motion allowed: frames while shimmer is on, none when
 *     paused, none when nothing moves, none while the card is scrolled off screen.
 *  6  input: the mouse tilts and leaving recentres; a touch drag tilts and lifting recentres; a vertical touch drag
 *     over the card scrolls the page; arrow keys tilt and Escape recentres.
 *
 *  "Frames" are requestAnimationFrame callbacks counted by a wrapper added before the page's scripts; that is what
 *  the card asks the browser for, not a measurement of processor use. Touch is Chromium's emulated touch screen,
 *  driven through the DevTools protocol, not a finger on a phone.
 *
 *  Run: node tests/browser/motion-input.browser.mjs
 */
import { CATALOG, mountState, newContext, openPreview, runBrowserTest, setSlider, sleep, unexpectedErrors, watch } from './harness.mjs'

const TILT = CATALOG.holo.effects.tilt
/** Time for the card's easing to arrive (it closes 1 - e^-15t of the gap: under a thousandth is left after 0.5 s). */
const SETTLE = 700

/** Two copies of the canvas half a second apart, and the animation frames asked for in between. */
const observe = (page, ms = 500) => page.evaluate(async wait => {
  const t = window.__t
  const before = { hash: t.hash(t.shown()), requests: t.frameRequests }
  await new Promise(resolve => setTimeout(resolve, wait))
  return { changed: t.hash(t.shown()) !== before.hash, frameRequests: t.frameRequests - before.requests, tilt: t.tilt().transform }
}, ms)

const tilt = page => page.evaluate(() => window.__t.tilt())
const cardBox = page => page.evaluate(() => {
  const box = window.__t.card().getBoundingClientRect()
  return { x: box.left, y: box.top, w: box.width, h: box.height }
})
const near = (value, wanted, slack = 0.35) => Math.abs(value - wanted) <= slack

await runBrowserTest('motion-input', 'reduced motion, animation frames, mouse, touch and keyboard', async ({ report, browser, origin }) => {
  // ---- 5: reduced motion ----
  {
    const context = await newContext(browser, { reducedMotion: 'reduce' })
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    await sleep(300)
    const first = await page.evaluate(() => {
      const t = window.__t
      return { matches: matchMedia('(prefers-reduced-motion: reduce)').matches, art: t.variety(t.artWindow(t.shown())), frameRequestsSinceLoad: t.frameRequests }
    })
    report.check('5.reduced.one-frame', 'with reduced motion the card is still painted (a still picture)',
      { matches: true, coloursAtLeast: 64 }, first, first.matches && first.art.colours >= 64)
    const still = await observe(page)
    report.check('5.reduced.no-animation', 'with reduced motion the canvas does not change and the card asks for no animation frames',
      { changed: false, frameRequestsAtMost: 1 }, still, !still.changed && still.frameRequests <= 1)

    const box = await cardBox(page)
    await page.mouse.move(box.x + box.w * 0.8, box.y + box.h * 0.5, { steps: 8 })
    await page.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.2, { steps: 8 })
    await sleep(SETTLE)
    const afterMouse = await observe(page, 200)
    await page.focus('#mount cozmc-card')
    await page.keyboard.press('ArrowRight')
    await sleep(SETTLE)
    const afterKey = await observe(page, 200)
    report.equal('5.reduced.no-tilt', 'with reduced motion neither the pointer nor the arrow keys tilt the card',
      { mouse: { changed: false, tilt: 'none' }, key: { changed: false, tilt: 'none' } },
      { mouse: { changed: afterMouse.changed, tilt: afterMouse.tilt }, key: { changed: afterKey.changed, tilt: afterKey.tilt } })
    await page.mouse.move(2, 2)

    // The setting can change while the page is open.
    await page.emulateMedia({ reducedMotion: 'no-preference' })
    await sleep(200)
    const allowed = await observe(page)
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await sleep(200)
    const reducedAgain = await observe(page)
    report.check('5.reduced.follows-setting', 'the card follows the setting when it changes: it animates when motion is allowed and stops when it is reduced again',
      { allowed: { changed: true, frameRequestsAtLeast: 10 }, reducedAgain: { changed: false, frameRequestsAtMost: 1 } }, { allowed, reducedAgain },
      allowed.changed && allowed.frameRequests >= 10 && !reducedAgain.changed && reducedAgain.frameRequests <= 1)
    report.equal('5.reduced.errors', 'no console error or uncaught error with reduced motion', { console: [], page: [] }, { console: unexpectedErrors(log), page: log.pageErrors })
    await context.close()
  }

  // ---- 5: motion allowed ----
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    await page.mouse.move(2, 2)
    await sleep(300)
    const running = await observe(page)
    report.check('5.motion.animates', `with motion allowed and shimmer at ${CATALOG.holo.effects.stars} the canvas changes over time`,
      { changed: true, frameRequestsAtLeast: 10 }, running, running.changed && running.frameRequests >= 10)

    await page.click('#pause')
    await page.mouse.move(2, 2)
    await sleep(300)
    const paused = await observe(page)
    report.check('5.motion.pause', 'Pause stops the animation: the canvas holds still and no animation frames are asked for',
      { changed: false, frameRequestsAtMost: 1, pressed: 'true' }, { ...paused, pressed: await page.getAttribute('#pause', 'aria-pressed') },
      !paused.changed && paused.frameRequests <= 1 && await page.getAttribute('#pause', 'aria-pressed') === 'true')
    await page.click('#pause')
    await page.mouse.move(2, 2)
    await sleep(300)
    const resumed = await observe(page)
    report.check('5.motion.resume', 'Resume starts it again', { changed: true, frameRequestsAtLeast: 10 }, resumed, resumed.changed && resumed.frameRequests >= 10)

    // Foil alone does not move unless the card is tilted, so with shimmer at 0 the card should rest.
    await setSlider(page, 'stars', 0)
    await sleep(400)
    const resting = await observe(page)
    report.check('5.motion.rests', 'with shimmer at 0 and no pointer on the card nothing animates: no frames are asked for',
      { changed: false, frameRequestsAtMost: 1 }, resting, !resting.changed && resting.frameRequests <= 1)
    await setSlider(page, 'stars', CATALOG.holo.effects.stars)
    report.equal('5.motion.errors', 'no console error or uncaught error', { console: [], page: [] }, { console: unexpectedErrors(log), page: log.pageErrors })
    await context.close()
  }

  // ---- 5: off screen (a small screen, so the page scrolls) ----
  {
    const context = await newContext(browser, { viewport: { width: 320, height: 640 } })
    const page = await context.newPage()
    await openPreview(page, origin)
    await sleep(300)
    const onScreen = await observe(page)
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await sleep(400)
    const position = await page.evaluate(() => ({ cardBottom: Math.round(window.__t.card().getBoundingClientRect().bottom), scrollY: Math.round(window.scrollY) }))
    const offScreen = await page.evaluate(async () => {
      const t = window.__t
      const before = t.frameRequests
      await new Promise(resolve => setTimeout(resolve, 500))
      return { frameRequests: t.frameRequests - before }
    })
    await page.evaluate(() => window.scrollTo(0, 0))
    await sleep(400)
    const back = await observe(page)
    report.check('5.offscreen', 'a card scrolled wholly off screen asks for no animation frames, and animates again when it is back',
      { onScreen: { changed: true }, cardBottomBelowZero: true, offScreen: { frameRequestsAtMost: 1 }, back: { changed: true, frameRequestsAtLeast: 10 } },
      { onScreen, position, offScreen, back },
      onScreen.changed && position.cardBottom < 0 && offScreen.frameRequests <= 1 && back.changed && back.frameRequests >= 10)
    await context.close()
  }
  report.skip('5.background-tab', 'a card in a background tab (document.hidden)', 'headless Chromium does not hide a page; the renderer\'s visibilitychange path was not exercised')
  report.skip('5.cpu', 'processor and battery use, on or off screen', 'only the animation frames the card asks for were counted')

  // ---- 6: mouse ----
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    const box = await cardBox(page)
    const start = await tilt(page)
    await page.mouse.move(box.x + box.w * 0.8, box.y + box.h * 0.5, { steps: 10 })
    await sleep(SETTLE)
    const right = await tilt(page)
    await page.mouse.move(box.x + box.w * 0.2, box.y + box.h * 0.2, { steps: 10 })
    await sleep(SETTLE)
    const topLeft = await tilt(page)
    await page.mouse.move(box.x + box.w + 200, box.y + box.h * 0.5, { steps: 10 })
    await sleep(SETTLE)
    const left = await tilt(page)
    // aim = position * 2 - 1; rotateY = aim.x * tilt; rotateX = -aim.y * tilt * 0.82 (kit/cozmc-card.js)
    report.check('6.mouse', 'moving the mouse over the card turns the canvas toward it; leaving recentres',
      { start: 'none', right: { rotateX: 0, rotateY: 0.6 * TILT }, topLeft: { rotateX: 0.6 * TILT * 0.82, rotateY: -0.6 * TILT }, afterLeaving: 'none' },
      { start: start.transform, right, topLeft, afterLeaving: left.transform },
      start.transform === 'none' && near(right.rotateY, 0.6 * TILT) && near(right.rotateX, 0)
        && near(topLeft.rotateY, -0.6 * TILT) && near(topLeft.rotateX, 0.6 * TILT * 0.82) && left.transform === 'none')

    await setSlider(page, 'tilt', 0)
    await page.mouse.move(box.x + box.w * 0.8, box.y + box.h * 0.5, { steps: 10 })
    await sleep(SETTLE)
    const flat = await tilt(page)
    await setSlider(page, 'tilt', 18)
    await page.mouse.move(box.x + box.w * 0.82, box.y + box.h * 0.5, { steps: 4 })
    await page.mouse.move(box.x + box.w * 0.8, box.y + box.h * 0.5, { steps: 4 })
    await sleep(SETTLE)
    const steep = await tilt(page)
    report.check('6.mouse.tilt-slider', 'the Tilt slider sets how far the card turns: 0 keeps it flat, 18 turns it furthest',
      { tilt0: 'none', tilt18: { rotateY: 0.6 * 18 } }, { tilt0: flat.transform, tilt18: steep },
      flat.transform === 'none' && near(steep.rotateY, 0.6 * 18))
    await setSlider(page, 'tilt', TILT)
    await page.mouse.move(2, 2)

    // ---- 6: keyboard ----
    await page.evaluate(() => document.activeElement?.blur())
    await page.keyboard.press('Tab')
    const focus = await page.evaluate(() => {
      const card = window.__t.card()
      return { onCard: document.activeElement === card, outline: getComputedStyle(card).outlineStyle, focusVisible: card.matches(':focus-visible') }
    })
    report.equal('6.keys.focus', 'the card is the first Tab stop and shows a focus outline', { onCard: true, outline: 'solid', focusVisible: true }, focus)
    const keys = {}
    for (const key of ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown', 'Escape']) {
      await page.keyboard.press(key)
      await sleep(SETTLE)
      keys[key] = await tilt(page)
    }
    // An arrow key aims at 0.8 of the way: rotateY = +-0.8 * tilt, rotateX = -+0.8 * tilt * 0.82.
    report.check('6.keys.tilt', 'with the card focused the arrow keys tilt it and Escape recentres',
      { ArrowRight: { rotateY: 0.8 * TILT }, ArrowLeft: { rotateY: -0.8 * TILT }, ArrowUp: { rotateX: 0.8 * TILT * 0.82 }, ArrowDown: { rotateX: -0.8 * TILT * 0.82 }, Escape: 'none' },
      keys,
      near(keys.ArrowRight.rotateY, 0.8 * TILT) && near(keys.ArrowRight.rotateX, 0) && near(keys.ArrowLeft.rotateY, -0.8 * TILT)
        && near(keys.ArrowUp.rotateX, 0.8 * TILT * 0.82) && near(keys.ArrowUp.rotateY, 0) && near(keys.ArrowDown.rotateX, -0.8 * TILT * 0.82)
        && keys.Escape.transform === 'none')
    await page.keyboard.press('ArrowRight')
    await sleep(SETTLE)
    const beforeBlur = await tilt(page)
    await page.keyboard.press('Tab')
    await sleep(SETTLE)
    const afterBlur = await page.evaluate(() => ({ transform: window.__t.tilt().transform, focusId: document.activeElement?.id || '' }))
    report.check('6.keys.blur', 'tabbing on from a tilted card recentres it and reaches the artwork select',
      { tiltedBefore: true, after: { transform: 'none', focusId: 'artwork' } }, { before: beforeBlur.transform, after: afterBlur },
      beforeBlur.rotateY > 1 && afterBlur.transform === 'none' && afterBlur.focusId === 'artwork')
    report.equal('6.mouse-keys.errors', 'no console error or uncaught error', { console: [], page: [] }, { console: unexpectedErrors(log), page: log.pageErrors })
    await context.close()
  }

  // ---- 6: touch, on a phone-sized emulated touch screen ----
  {
    const context = await newContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)
    const devtools = await context.newCDPSession(page)
    const touch = (type, x, y) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: Math.round(x), y: Math.round(y) }] })
    // The page records which pointer events reach the card, to tell a tilt from a scroll the browser took over.
    await page.evaluate(() => {
      const seen = window.__t.pointerEvents = []
      for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) {
        window.__t.card().addEventListener(type, event => seen.push(`${type}:${event.pointerType}`))
      }
    })
    const touchAction = await page.evaluate(() => getComputedStyle(window.__t.card()).touchAction)
    const box = await cardBox(page)
    const midY = box.y + box.h * 0.5

    // A horizontal drag from the middle to the right side.
    await touch('touchStart', box.x + box.w * 0.5, midY)
    for (let step = 1; step <= 10; step++) {
      await touch('touchMove', box.x + box.w * (0.5 + 0.035 * step), midY)
      await sleep(16)
    }
    await sleep(SETTLE)
    const held = await tilt(page)
    const scrolledDuringDrag = await page.evaluate(() => Math.round(window.scrollY))
    await touch('touchEnd')
    await sleep(SETTLE)
    const released = await tilt(page)
    const horizontalEvents = await page.evaluate(() => window.__t.pointerEvents.splice(0))
    report.check('6.touch.drag', 'a horizontal touch drag tilts the card toward the finger and lifting the finger recentres it',
      { touchAction: 'pan-y pinch-zoom', held: { rotateY: 0.7 * TILT }, scrolledDuringDrag: 0, released: 'none', pointerType: 'touch' },
      { touchAction, held, scrolledDuringDrag, released: released.transform,
        events: { down: horizontalEvents.filter(e => e === 'pointerdown:touch').length, move: horizontalEvents.filter(e => e === 'pointermove:touch').length,
          up: horizontalEvents.filter(e => e === 'pointerup:touch').length, cancel: horizontalEvents.filter(e => e.startsWith('pointercancel')).length } },
      touchAction === 'pan-y pinch-zoom' && near(held.rotateY, 0.7 * TILT, 0.6) && scrolledDuringDrag === 0 && released.transform === 'none'
        && horizontalEvents.includes('pointerdown:touch') && horizontalEvents.includes('pointerup:touch'))

    // A vertical drag that starts on the card must scroll the page (touch-action: pan-y), not be swallowed.
    const scrollable = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)
    const startY = box.y + box.h * 0.75
    await touch('touchStart', box.x + box.w * 0.5, startY)
    for (let step = 1; step <= 12; step++) {
      await touch('touchMove', box.x + box.w * 0.5, startY - 20 * step)
      await sleep(16)
    }
    await sleep(100)
    await touch('touchEnd')
    await sleep(SETTLE)
    const scrolled = await page.evaluate(() => Math.round(window.scrollY))
    const verticalEvents = await page.evaluate(() => window.__t.pointerEvents.splice(0))
    const afterScroll = await tilt(page)
    if (scrollable < 100) {
      report.skip('6.touch.scroll', 'a vertical touch drag over the card scrolls the page', `the page is only ${scrollable} px taller than this screen`)
    } else {
      report.check('6.touch.scroll', 'a vertical touch drag that starts on the card scrolls the page, and the card ends flat',
        { scrolledAtLeast: 100, cardTransform: 'none', pointercancel: true },
        { dragged: 240, scrolled, pageTallerThanScreenBy: scrollable, cardTransform: afterScroll.transform, cancel: verticalEvents.filter(e => e.startsWith('pointercancel')).length },
        scrolled >= 100 && afterScroll.transform === 'none' && verticalEvents.some(e => e.startsWith('pointercancel')))
    }

    await page.evaluate(() => window.scrollTo(0, 0))
    await page.tap('#mount cozmc-card')
    await sleep(SETTLE)
    const state = await mountState(page)
    report.equal('6.touch.tap', 'a tap on the card leaves it flat and the page as it was',
      { transform: 'none', statusState: 'holo' }, { transform: (await tilt(page)).transform, statusState: state.statusState })
    report.equal('6.touch.errors', 'no console error or uncaught error', { console: [], page: [] }, { console: unexpectedErrors(log), page: log.pageErrors })
    await context.close()
  }
  report.skip('6.touch.devices', 'touch on real phones and tablets, pinch zoom over the card', 'emulated touch in desktop Chromium only')
})
