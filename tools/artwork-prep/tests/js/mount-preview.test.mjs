/** Unit tests of mountHoloPreview (web/holo-adapter.mjs) against the DOM stand-in in fixtures.mjs.
 *  NOT browser tests: there is no layout, no image loading, no real <cozmc-card> and no accessibility tree here.
 *  They test the adapter's own logic: what it builds, in which order, and how it reacts when a stand-in card is
 *  told to finish, fail or misbehave. The real renderer is exercised by the browser tests.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { createPreviewPreset, mountHoloPreview } from '../../web/holo-adapter.mjs'
import { makeCatalog, makeDom } from './fixtures.mjs'

// Any promise the adapter leaves unhandled fails the run, whichever test caused it.
const unhandled = []
process.on('unhandledRejection', reason => unhandled.push(reason))
const settle = () => new Promise(resolve => setTimeout(resolve, 5))
test.afterEach(async () => {
  await settle()
  assert.deepEqual(unhandled, [])
})

const figureOf = dom => dom.host.children[0]
const tags = node => node.children.map(child => child.tagName)
const isHidden = node => node.hasAttribute('hidden') && node.style.display === 'none'
const isShown = node => !node.hasAttribute('hidden') && node.style.display === ''
/** The card while it loads: laid out over the image, not shown. Afterwards: in the flow, with no style left on it. */
const LOADING_STYLE = { position: 'absolute', top: '0', left: '0', width: '100%', maxHeight: '100%', visibility: 'hidden', pointerEvents: 'none' }
const styleOf = card => Object.fromEntries(Object.keys(LOADING_STYLE).map(key => [key, card.style[key]]))
function mount(dom, artworkId = 'test-one', effects = {}, options = {}) {
  return mountHoloPreview(dom.host, makeCatalog(), artworkId, effects, options)
}

test('static first: figure, image and caption are in the host although no renderer is loaded', async () => {
  const dom = makeDom({ renderer: false })
  const handle = mount(dom)
  assert.deepEqual(tags(dom.host), ['FIGURE'])
  const figure = figureOf(dom)
  assert.deepEqual(tags(figure), ['IMG', 'FIGCAPTION'])
  const [image, caption] = figure.children
  assert.equal(handle.image, image)
  assert.equal(image.getAttribute('src'), '/gallery/test-collection/test-one-96.webp')
  assert.equal(image.getAttribute('srcset'), '/gallery/test-collection/test-one-48.webp 48w, /gallery/test-collection/test-one-96.webp 96w')
  assert.equal(image.getAttribute('alt'), 'Synthetic test pattern test-one.')
  assert.equal(image.getAttribute('width'), '96')
  assert.equal(image.getAttribute('height'), '96')
  assert.equal(image.getAttribute('decoding'), 'async')
  assert.ok(!image.hasAttribute('sizes'))
  assert.ok(isShown(image))
  assert.deepEqual(caption.children.map(child => child.textContent), ['First Pattern', 'Art by Test Artist'])
  assert.equal(handle.status(), 'static')
  assert.equal(figure.getAttribute('data-holo-status'), 'static')
  assert.equal(handle.element, null)
  assert.equal(await handle.ready, 'static')
  assert.equal(dom.cards.length, 0)
})

test('the caption carries the FULL title while the card gets the cardLabel', () => {
  const dom = makeDom()
  mount(dom, 'test-three')
  const caption = figureOf(dom).children.at(-1)
  assert.equal(caption.children[0].textContent, 'A third pattern whose full title is longer than a card can show')
  assert.equal(dom.cards[0].configured[0].character, 'Third Pattern')
})

test('catalog text is written as text and attribute values, never as markup', () => {
  const catalog = makeCatalog()
  const hostile = '<img src=x onerror=alert(1)>"\'&'
  catalog.artworks[0].title = hostile
  catalog.artworks[0].image.alt = hostile
  const dom = makeDom()
  // The stand-in throws on innerHTML, outerHTML and insertAdjacentHTML, so reaching the assertions is the first check.
  mountHoloPreview(dom.host, catalog, 'test-one')
  const [image, , caption] = figureOf(dom).children
  assert.equal(image.getAttribute('alt'), hostile)
  assert.equal(caption.children[0].textContent, hostile)
  assert.equal(caption.children[0].children.length, 0)
})

test('an artwork with one variant gets no srcset; the sizes option is applied only with a srcset', () => {
  const catalog = makeCatalog()
  catalog.artworks[0].variants = [catalog.artworks[0].variants.at(-1)]
  catalog.artworks[0].image.smaller = []
  const single = makeDom({ renderer: false })
  const one = mountHoloPreview(single.host, catalog, 'test-one', {}, { sizes: '100vw' })
  assert.ok(!one.image.hasAttribute('srcset') && !one.image.hasAttribute('sizes'))
  const many = makeDom({ renderer: false })
  const two = mount(many, 'test-two', {}, { sizes: '(max-width: 700px) 100vw, 440px' })
  assert.equal(two.image.getAttribute('sizes'), '(max-width: 700px) 100vw, 440px')
})

test('rejects options it does not know: no preset, no URL and no markup can come in that way', () => {
  for (const options of [{ preset: {} }, { src: '/x.webp' }, { art: '/x.webp' }, { url: 'https://evil.example' }, { signature: 'x' }, { [Symbol('holo')]: false }]) {
    const dom = makeDom()
    assert.throws(() => mount(dom, 'test-one', {}, options), { message: 'unsupported_option' })
    assert.equal(dom.host.children.length, 0)
  }
  const quiet = makeDom()
  assert.equal(mount(quiet, 'test-one', {}, { holo: undefined, sizes: undefined, onStatus: undefined }).status(), 'loading')
  const bad = [{ holo: 'off' }, { holo: 0 }, { holo: null }, { sizes: '' }, { sizes: null }, { sizes: 'https://evil.example/x 1x' }, { sizes: '"><script>' },
    { sizes: 'x'.repeat(201) }, { sizes: 440 }, { onStatus: 'render' }, { onStatus: null }, { onStatus: {} }, null, 'holo', [false]]
  for (const options of bad) {
    const dom = makeDom()
    assert.throws(() => mount(dom, 'test-one', {}, options), { message: 'invalid_option' })
    assert.equal(dom.host.children.length, 0)
  }
})

test('invalid input throws before anything is added to the host', () => {
  const dom = makeDom()
  const broken = makeCatalog()
  broken.artworks[0].image.src = '//evil.example/x.webp'
  assert.throws(() => mountHoloPreview(dom.host, broken, 'test-one'), { message: 'invalid_image_path' })
  assert.throws(() => mount(dom, 'test-nine'), { message: 'artwork_not_available' })
  assert.throws(() => mount(dom, 'test-one', { foil: 500 }), { message: 'invalid_effect_value' })
  assert.throws(() => mount(dom, 'test-one', { art: 'https://evil.example/x.webp' }), { message: 'unsupported_effect' })
  assert.equal(dom.host.children.length, 0)
  assert.equal(dom.cards.length, 0)
  for (const host of [null, undefined, {}, 'host', { nodeType: 3, ownerDocument: dom.document }, { nodeType: 1 }, { nodeType: 1, ownerDocument: {} }]) {
    assert.throws(() => mountHoloPreview(host, makeCatalog(), 'test-one'), { message: 'invalid_preview_host' })
  }
})

test('a host that is not in a document is refused before anything is built', () => {
  // The renderer loads nothing for a card outside a document, so such a mount could never show or fail honestly.
  const dom = makeDom()
  const detached = dom.document.createElement('div')
  const inDetachedTree = dom.document.createElement('div')
  detached.append(inDetachedTree)
  for (const host of [detached, inDetachedTree]) {
    for (const options of [{}, { holo: false }]) {
      assert.throws(() => mountHoloPreview(host, makeCatalog(), 'test-one', {}, options), { name: 'Error', message: 'host_not_connected' })
    }
    assert.equal(host.children.length, host === detached ? 1 : 0)
  }
  assert.equal(dom.cards.length, 0)
  // The same element is accepted once it is in the page.
  dom.document.body.append(detached)
  assert.equal(mountHoloPreview(inDetachedTree, makeCatalog(), 'test-one').status(), 'loading')
})

test('a preset object in place of the artwork id is refused', () => {
  const dom = makeDom()
  const preset = createPreviewPreset(makeCatalog(), 'test-one')
  preset.card.art = 'https://evil.example/x.webp'
  assert.throws(() => mountHoloPreview(dom.host, makeCatalog(), preset), { message: 'invalid_artwork_id' })
  assert.throws(() => mountHoloPreview(dom.host, preset), { message: 'catalog_unknown_key' })
  assert.equal(dom.cards.length, 0)
})

test('holo: false, a missing renderer and a missing galaxy script all stay static without touching a card', async () => {
  for (const dom of [makeDom({ renderer: false }), makeDom({ galaxy: false }), makeDom()]) {
    const handle = mount(dom, 'test-one', {}, dom.window.CozmcGalaxy && dom.window.customElements.get('cozmc-card') ? { holo: false } : {})
    assert.equal(handle.status(), 'static')
    assert.equal(await handle.ready, 'static')
    assert.equal(await handle.retry(), 'static')
    assert.equal(dom.cards.length, 0)
    assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'])
    assert.ok(isShown(handle.image))
  }
})

test('loading: the card is configured with exactly the website preset, sits between image and caption, out of sight', async () => {
  const dom = makeDom()
  const handle = mount(dom, 'test-two', { tilt: 4 })
  assert.equal(handle.status(), 'loading')
  assert.equal(dom.cards.length, 1)
  const [card] = dom.cards
  assert.equal(handle.element, card)
  assert.deepEqual(card.configured, [createPreviewPreset(makeCatalog(), 'test-two', { tilt: 4 }).card])
  const figure = figureOf(dom)
  assert.deepEqual(tags(figure), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
  assert.equal(figure.getAttribute('data-holo-status'), 'loading')
  assert.deepEqual(styleOf(card), LOADING_STYLE)
  assert.equal(card.style.display, '') // in layout, or the renderer would not draw it
  assert.equal(figure.style.position, 'relative')
  assert.ok(isShown(handle.image))
  assert.equal(card.loads, 1)
  assert.equal(card.getAttribute('aria-describedby'), handle.image.getAttribute('id'))
  assert.match(handle.image.getAttribute('id'), /^cozmc-holo-preview-\d+-image$/)
  handle.destroy()
})

test('ready card: the image is hidden but kept, the caption stays, status is holo', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  dom.cards[0].finishLoad()
  assert.equal(await handle.ready, 'holo')
  assert.equal(handle.status(), 'holo')
  const figure = figureOf(dom)
  assert.deepEqual(tags(figure), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
  assert.equal(figure.getAttribute('data-holo-status'), 'holo')
  assert.ok(isHidden(handle.image))
  assert.ok(isShown(dom.cards[0]))
  assert.deepEqual(Object.values(styleOf(dom.cards[0])), ['', '', '', '', '', '', ''])
  assert.equal(handle.image.getAttribute('alt'), 'Synthetic test pattern test-one.')
  assert.deepEqual(figure.children[2].children.map(child => child.textContent), ['First Pattern', 'Art by Test Artist'])
  assert.equal(handle.element, dom.cards[0])
})

// Rewritten when success came to be counted on the card's own event only: this test used to expect 'holo' from a
// ready promise that resolved without `cardready`. That is what a card that never loaded looks like.
test('success is counted from the cardready event alone; a ready promise that resolves without it is a failure', async () => {
  const byEvent = makeDom()
  const one = mount(byEvent)
  byEvent.cards[0].dispatchEvent(new Event('cardready')) // its ready promise never settles
  assert.equal(one.status(), 'holo')
  assert.equal(await one.ready, 'holo')

  const byPromise = makeDom()
  const two = mount(byPromise)
  byPromise.cards[0].finishLoad({ event: false })
  assert.equal(await two.ready, 'failed')
  assert.equal(two.status(), 'failed')
  assert.ok(isShown(two.image))
  assert.deepEqual(tags(figureOf(byPromise)), ['IMG', 'FIGCAPTION'])

  // The event first, the promise after it, as the real card does it: shown, and the promise changes nothing.
  const both = makeDom()
  const three = mount(both)
  both.cards[0].finishLoad()
  await settle()
  assert.equal(three.status(), 'holo')
  assert.equal(await three.ready, 'holo')
  assert.ok(isHidden(three.image))
})

test('a card that never starts loading is a failure: the static image stays and retry is offered', async () => {
  // In a browser a card whose start-up throws is only reported; its `ready` is then the already-resolved default.
  const dom = makeDom({ behaviour: { neverStarts: true } })
  const handle = mount(dom)
  assert.equal(handle.status(), 'loading')
  assert.equal(await handle.ready, 'failed')
  assert.equal(handle.status(), 'failed')
  assert.equal(dom.cards[0].loads, 0)
  assert.equal(figureOf(dom).getAttribute('data-holo-status'), 'failed')
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'])
  assert.ok(isShown(handle.image))
  assert.equal(handle.element, null)
  assert.equal(dom.cards[0].listenerCount, 0)
  dom.behaviour.neverStarts = false
  const again = handle.retry()
  assert.equal(dom.cards.length, 2)
  dom.cards[1].finishLoad()
  assert.equal(await again, 'holo')
})

test('failed card: it is removed, the image and caption stay, status is failed, ready resolves and never rejects', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  dom.cards[0].failLoad()
  assert.equal(await handle.ready, 'failed')
  assert.equal(handle.status(), 'failed')
  const figure = figureOf(dom)
  assert.deepEqual(tags(figure), ['IMG', 'FIGCAPTION'])
  assert.equal(figure.getAttribute('data-holo-status'), 'failed')
  assert.ok(isShown(handle.image))
  assert.equal(handle.element, null)
  assert.equal(dom.cards[0].parentNode, null)
  assert.equal(dom.cards[0].listenerCount, 0)
})

test('failure is seen from every signal on its own', async () => {
  const cases = {
    'carderror event only': card => card.dispatchEvent(new CustomEvent('carderror')),
    'ready rejects, no event': card => { card._reject(new Error('stand-in')) },
    'ready resolves with data-error set': card => card.failLoad({ event: false, reject: false }),
  }
  for (const [name, fail] of Object.entries(cases)) {
    const dom = makeDom()
    const handle = mount(dom)
    fail(dom.cards[0])
    assert.equal(await handle.ready, 'failed', name)
    assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'], name)
    assert.ok(isShown(handle.image), name)
  }
})

test('a renderer that throws while the card is made, configured or asked for ready fails cleanly', async () => {
  for (const flag of ['createThrows', 'configureThrows', 'readyThrows']) {
    const dom = makeDom({ behaviour: { [flag]: true } })
    const handle = mount(dom)
    assert.equal(handle.status(), 'failed', flag)
    assert.equal(await handle.ready, 'failed', flag)
    assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'], flag)
    assert.equal(handle.element, null, flag)
    assert.ok(isShown(handle.image), flag)
  }
})

test('a card that loaded and later reports an error goes back to the static image', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  dom.cards[0].finishLoad()
  await handle.ready
  dom.cards[0].setAttribute('data-error', '')
  dom.cards[0].dispatchEvent(new CustomEvent('carderror'))
  assert.equal(handle.status(), 'failed')
  assert.equal(figureOf(dom).getAttribute('data-holo-status'), 'failed')
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'])
  assert.ok(isShown(handle.image))
  assert.equal(handle.element, null)
  assert.equal(await handle.ready, 'holo') // `ready` is the attempt's first outcome; status() is the current one
  // Retry is available after a late failure too.
  const again = handle.retry()
  assert.notEqual(again, undefined)
  assert.equal(handle.status(), 'loading')
  assert.equal(dom.cards.length, 2)
  assert.equal(handle.ready, again)
  dom.cards[1].finishLoad()
  assert.equal(await again, 'holo')
  assert.ok(isHidden(handle.image))
})

test('onStatus reports every change after the mount call: shown, failed later, retrying, shown; never the mount or destroy', async () => {
  const dom = makeDom()
  const seen = []
  let handle = null
  // What a page does in its callback: read the handle. It must already be the mount's own.
  handle = mount(dom, 'test-one', {}, { onStatus: status => seen.push([status, handle.status(), figureOf(dom).getAttribute('data-holo-status')]) })
  assert.deepEqual(seen, []) // 'loading' was set inside the mount call: the caller reads status() for that
  dom.cards[0].finishLoad()
  await settle()
  assert.deepEqual(seen, [['holo', 'holo', 'holo']])
  dom.cards[0].failLoad({ reject: false }) // the late carderror
  assert.deepEqual(seen, [['holo', 'holo', 'holo'], ['failed', 'failed', 'failed']])
  handle.retry()
  assert.deepEqual(seen.map(entry => entry[0]), ['holo', 'failed', 'loading'])
  handle.retry() // ignored while loading: no second report
  dom.cards[1].finishLoad()
  await settle()
  assert.deepEqual(seen.map(entry => entry[0]), ['holo', 'failed', 'loading', 'holo'])
  handle.destroy()
  await settle()
  assert.equal(seen.length, 4)

  // A first failure is reported as well, and a mount that stays static reports nothing.
  const failing = makeDom()
  const failures = []
  mount(failing, 'test-one', {}, { onStatus: status => failures.push(status) })
  failing.cards[0].failLoad()
  await settle()
  assert.deepEqual(failures, ['failed'])
  const still = makeDom({ renderer: false })
  const nothing = []
  const quiet = mount(still, 'test-one', {}, { onStatus: status => nothing.push(status) })
  await quiet.ready
  quiet.destroy()
  assert.deepEqual(nothing, [])
})

test('an onStatus callback that throws is reported and does not stop the preview', async () => {
  const dom = makeDom()
  const reported = []
  dom.window.reportError = error => reported.push(error.message)
  const handle = mount(dom, 'test-one', {}, { onStatus: status => { throw new Error(`listener failed at ${status}`) } })
  dom.cards[0].finishLoad()
  assert.equal(await handle.ready, 'holo')
  assert.equal(handle.status(), 'holo')
  assert.ok(isHidden(handle.image))
  dom.cards[0].failLoad({ reject: false })
  assert.equal(handle.status(), 'failed')
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'])
  assert.deepEqual(reported, ['listener failed at holo', 'listener failed at failed'])
})

test('retry after a failure makes a new card and can succeed', async () => {
  const dom = makeDom()
  const handle = mount(dom, 'test-one', { foil: 9 })
  dom.cards[0].failLoad()
  await handle.ready
  const again = handle.retry()
  assert.equal(handle.status(), 'loading')
  assert.equal(dom.cards.length, 2)
  assert.notEqual(dom.cards[1], dom.cards[0])
  assert.equal(handle.element, dom.cards[1])
  assert.equal(handle.ready, again)
  assert.deepEqual(dom.cards[1].configured, [createPreviewPreset(makeCatalog(), 'test-one', { foil: 9 }).card])
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
  dom.cards[1].finishLoad()
  assert.equal(await again, 'holo')
  assert.ok(isHidden(handle.image))
  // The card that failed earlier is deaf: nothing it does now changes the new attempt.
  dom.cards[0].dispatchEvent(new CustomEvent('carderror'))
  dom.cards[0].dispatchEvent(new Event('cardready'))
  assert.equal(handle.status(), 'holo')
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
})

test('a late rejection from a card that already failed does not touch the new attempt', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  dom.cards[0].dispatchEvent(new CustomEvent('carderror')) // failed by its event; its ready promise is still open
  assert.equal(await handle.ready, 'failed')
  const again = handle.retry()
  dom.cards[0]._reject(new Error('stand-in: late'))
  await settle()
  assert.equal(handle.status(), 'loading')
  assert.equal(handle.element, dom.cards[1])
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
  dom.cards[1].finishLoad()
  assert.equal(await again, 'holo')
})

test('retry can fail again, and again', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  dom.cards[0].failLoad()
  await handle.ready
  for (let round = 1; round <= 3; round++) {
    const again = handle.retry()
    dom.cards[round].failLoad()
    assert.equal(await again, 'failed')
    assert.deepEqual(tags(figureOf(dom)), ['IMG', 'FIGCAPTION'])
  }
  assert.equal(dom.cards.length, 4)
})

test('retry while loading, while shown, or twice in a row is ignored: no second card', async () => {
  const dom = makeDom()
  const handle = mount(dom)
  const first = handle.ready
  assert.equal(handle.retry(), first)
  assert.equal(handle.retry(), first)
  assert.equal(dom.cards.length, 1)
  assert.equal(handle.status(), 'loading')
  dom.cards[0].finishLoad()
  await first
  assert.equal(handle.retry(), first)
  assert.equal(dom.cards.length, 1)
  assert.equal(handle.status(), 'holo')

  const failing = makeDom()
  const other = mount(failing)
  failing.cards[0].failLoad()
  await other.ready
  const second = other.retry()
  assert.equal(other.retry(), second)
  assert.equal(failing.cards.length, 2)
  other.destroy()
})

test('destroy during loading: nothing is left in the host, ready resolves, late card signals are ignored', async () => {
  for (const late of [card => card.finishLoad(), card => card.failLoad(), card => card.failLoad({ event: false })]) {
    const dom = makeDom()
    const handle = mount(dom)
    const [card] = dom.cards
    handle.destroy()
    assert.equal(dom.host.children.length, 0)
    assert.equal(card.parentNode, null)
    assert.equal(card.disconnects, 1)
    assert.equal(card.listenerCount, 0)
    assert.equal(handle.element, null)
    assert.equal(await handle.ready, 'static')
    late(card)
    await settle()
    assert.equal(handle.status(), 'static')
    assert.equal(dom.host.children.length, 0)
    assert.equal(await handle.retry(), 'static')
    assert.equal(dom.cards.length, 1)
  }
})

test('destroy after the card is shown, after a failure, and twice', async () => {
  const shown = makeDom()
  const one = mount(shown)
  shown.cards[0].finishLoad()
  await one.ready
  one.destroy()
  one.destroy()
  assert.equal(shown.host.children.length, 0)
  assert.equal(shown.cards[0].disconnects, 1)

  const failed = makeDom()
  const two = mount(failed)
  failed.cards[0].failLoad()
  await two.ready
  two.destroy()
  assert.equal(failed.host.children.length, 0)
  assert.equal(await two.retry(), 'failed') // the settled promise; no new card after destroy
  assert.equal(failed.cards.length, 1)
})

test('mount, destroy, mount again in the same host (React StrictMode) leaves exactly one figure', async () => {
  const dom = makeDom()
  mount(dom).destroy()
  const handle = mount(dom)
  assert.deepEqual(tags(dom.host), ['FIGURE'])
  assert.equal(dom.cards.length, 2)
  assert.equal(dom.cards[0].parentNode, null)
  dom.cards[0].finishLoad()
  dom.cards[1].finishLoad()
  assert.equal(await handle.ready, 'holo')
  assert.deepEqual(tags(figureOf(dom)), ['IMG', 'COZMC-CARD', 'FIGCAPTION'])
})

test('destroy leaves the rest of the host alone, and two mounts have different image ids', () => {
  const dom = makeDom({ renderer: false })
  const neighbour = dom.document.createElement('p')
  dom.host.append(neighbour)
  const one = mount(dom, 'test-one')
  const two = mount(dom, 'test-two')
  assert.notEqual(one.image.getAttribute('id'), two.image.getAttribute('id'))
  one.destroy()
  assert.deepEqual(tags(dom.host), ['P', 'FIGURE'])
  two.destroy()
  assert.deepEqual(dom.host.children, [neighbour])
})
