/** REAL-BROWSER test: a tampered catalog (check 11 of the browser plan).
 *
 *  The browser is given a changed /catalog.json (Playwright answers the request; the prepared file is not touched).
 *  The page must refuse it with a status message that names a short code and nothing from the catalog, show no
 *  artwork, and ask for no address the catalog named. One catalog that IS valid but carries markup in its text
 *  must be shown as text.
 *
 *  Run: node tests/browser/hostile-catalog.browser.mjs
 */
import { CATALOG, localPath, mountState, newContext, runBrowserTest, unexpectedErrors, waitForState, watch } from './harness.mjs'

const REMOTE = 'https://evil.example'
const fresh = () => structuredClone(CATALOG)
const refusal = code => `The catalog could not be loaded or did not pass its checks (${code}). Serve a prepared public folder with tools/serve.py.`

/** Each case changes a copy of the real catalog (or answers with something else) and names the code expected. */
const CASES = [
  ['remote-art', 'the first artwork\'s image is at a remote address', 'invalid_image_path', catalog => {
    const artwork = catalog.artworks[0]
    artwork.image.src = `${REMOTE}/gallery/${catalog.collection.id}/${artwork.id}-1600.webp`
    artwork.variants.at(-1).src = artwork.image.src
  }],
  ['remote-smaller', 'a smaller copy in the srcset list is at a remote address', 'invalid_image_path', catalog => {
    catalog.artworks[3].image.smaller[0].src = `${REMOTE}/small-480.webp`
  }],
  ['protocol-relative-art', 'an image address starts with two slashes', 'invalid_image_path', catalog => {
    const artwork = catalog.artworks[0]
    artwork.image.src = `//evil.example/gallery/${catalog.collection.id}/${artwork.id}-1600.webp`
    artwork.variants.at(-1).src = artwork.image.src
  }],
  ['traversal-art', 'an image address climbs out of the gallery folder', 'invalid_image_path', catalog => {
    const artwork = catalog.artworks[0]
    artwork.image.src = `/gallery/${catalog.collection.id}/../../kit/assets/${artwork.id}-1600.webp`
    artwork.variants.at(-1).src = artwork.image.src
  }],
  ['data-art', 'an image address is a data: address', 'invalid_image_path', catalog => {
    const artwork = catalog.artworks[0]
    artwork.image.src = 'data:image/webp;base64,AAAA'
    artwork.variants.at(-1).src = artwork.image.src
  }],
  ['remote-signature', 'the signature is at a remote address', 'invalid_signature_path', catalog => {
    catalog.signature.src = `${REMOTE}${catalog.signature.src}`
  }],
  ['script-signature', 'the signature address is a javascript: address', 'invalid_signature_path', catalog => {
    catalog.signature.src = 'javascript:alert(1)//.webp'
  }],
  ['extra-field-top', 'an extra field customerName at the top', 'catalog_unknown_key', catalog => { catalog.customerName = 'Test Person' }],
  ['extra-field-artwork', 'an extra field customerName in an artwork', 'catalog_unknown_key', catalog => { catalog.artworks[2].customerName = 'Test Person' }],
  ['changed-artist', 'one artwork credits another artist than the collection', 'artist_mismatch', catalog => { catalog.artworks[1].artist = 'Somebody Else' }],
  ['duplicate-id', 'two artworks with the same id', 'duplicate_artwork_id', catalog => { catalog.artworks[1] = structuredClone(catalog.artworks[0]) }],
  ['duplicate-sign', 'two artworks with the same sign', 'duplicate_sign', catalog => { catalog.artworks[1].sign = catalog.artworks[0].sign }],
  ['wrong-schema', 'another schema name', 'invalid_catalog', catalog => { catalog.schema = 'cozmc-public-catalog/2' }],
  ['hidden-character', 'a title with an invisible direction-override character', 'invalid_text', catalog => { catalog.artworks[0].title = 'The \u202eLamplighter' }],
  ['long-title', 'a title longer than the card can show, without a card label', 'title_exceeds_renderer_limit', catalog => { catalog.artworks[0].title = 'T'.repeat(49) }],
  ['proto-key', 'a "__proto__" key', 'catalog_unknown_key', null, '{"__proto__":{"schema":"cozmc-public-catalog/1"},"schema":"cozmc-public-catalog/1"}'],
  ['not-json', 'a body that is not JSON', 'unexpected_error', null, '<!doctype html><title>not a catalog</title>'],
  ['missing', 'no catalog at all (404)', 'catalog_not_found', null, null, { status: 404, body: 'Not Found\n', contentType: 'text/plain' }],
  ['redirect', 'a catalog address that redirects elsewhere', 'unexpected_error', null, null, { status: 302, headers: { location: `${REMOTE}/catalog.json` } }],
]

await runBrowserTest('hostile-catalog', 'tampered catalogs are refused; text is never markup', async ({ report, browser, origin }) => {
  for (const [id, what, code, change, rawBody, rawResponse] of CASES) {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    let body = rawBody
    if (change) {
      const catalog = fresh()
      change(catalog)
      body = JSON.stringify(catalog)
    }
    await page.route(url => url.pathname === '/catalog.json', route => route.fulfill(rawResponse ?? { status: 200, contentType: 'application/json; charset=utf-8', body }))
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'error')
    await page.waitForTimeout(300) // time for a request that should not happen to show up
    const view = await page.evaluate(() => ({
      status: document.getElementById('status').textContent, mountChildren: document.getElementById('mount').children.length,
      options: document.getElementById('artwork').options.length, selectDisabled: document.getElementById('artwork').disabled,
      saveDisabled: document.getElementById('save').disabled, cards: document.querySelectorAll('cozmc-card').length, images: document.images.length,
      heading: document.getElementById('heading').textContent,
    }))
    report.equal(`11.${id}.refused`, `${what}: the page refuses the catalog with a short code and shows no artwork`,
      { status: refusal(code), mountChildren: 0, options: 0, selectDisabled: true, saveDisabled: true, cards: 0, images: 0, heading: 'Artwork review' }, view)
    const requests = log.requests.map(request => `${request.type} ${localPath(request.url, origin)}`)
    const offOrigin = log.requests.filter(request => !request.url.startsWith(`${origin}/`)).map(request => request.url)
    // A redirect the page must refuse is still asked of the browser once; it is stopped before it leaves (redirect: 'error').
    report.equal(`11.${id}.no-load`, `${what}: no image is requested and nothing is asked of any other address`,
      { imageRequests: [], offOrigin: [], remoteAttempts: [], dialogs: 0, pageErrors: [] },
      { imageRequests: requests.filter(line => line.startsWith('image ')), offOrigin, remoteAttempts: context.remoteAttempts, dialogs: log.dialogs, pageErrors: log.pageErrors })
    report.check(`11.${id}.no-echo`, `${what}: the message repeats nothing from the catalog`,
      'no "evil", "customer", "Test Person" or "Somebody" in the status line', view.status,
      !/evil|customer|test person|somebody/i.test(view.status))
    await context.close()
  }

  // A catalog that passes the checks but carries markup in its text: it must be shown as text, everywhere.
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    const markup = '<img src=x onerror="window.__ran=1">'
    const catalog = fresh()
    catalog.artworks[0].title = markup
    catalog.artworks[0].image.alt = `"><script>window.__ran=1</script>${markup}`
    catalog.collection.name = '<b onclick=1>Name</b>'
    await page.route(url => url.pathname === '/catalog.json', route => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(catalog) }))
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'holo')
    await page.waitForTimeout(300)
    const state = await mountState(page)
    const seen = await page.evaluate(() => ({
      ran: window.__ran === 1, scripts: document.querySelectorAll('body script').length, images: document.images.length,
      captionElements: document.querySelector('.holo-preview-title').children.length, headingElements: document.getElementById('heading').children.length,
      optionText: document.getElementById('artwork').options[0].textContent, optionElements: document.getElementById('artwork').options[0].children.length,
      heading: document.getElementById('heading').textContent, documentTitle: document.title,
    }))
    report.equal('11.markup-as-text', 'markup in a title, alt text and collection name is shown as plain text: nothing runs, no element is made from it',
      { ran: false, scripts: 0, images: 1, captionElements: 0, headingElements: 0, title: markup, imageAlt: catalog.artworks[0].image.alt,
        optionText: `Aries — ${markup}`, optionElements: 0, heading: '<b onclick=1>Name</b> · BEX', dialogs: 0, pageErrors: [], requestsForX: 0, remoteAttempts: [] },
      { ran: seen.ran, scripts: seen.scripts, images: seen.images, captionElements: seen.captionElements, headingElements: seen.headingElements, title: state.title,
        imageAlt: state.imageAlt, optionText: seen.optionText, optionElements: seen.optionElements, heading: seen.heading, dialogs: log.dialogs, pageErrors: log.pageErrors,
        requestsForX: log.requests.filter(request => /\/x$/.test(new URL(request.url).pathname)).length, remoteAttempts: context.remoteAttempts })
    report.equal('11.markup-as-text.errors', 'the markup catalog causes no console error', [], unexpectedErrors(log))
    await context.close()
  }

  // What the page cannot refuse: a catalog changed consistently. Recorded as an observation, not a check.
  {
    const context = await newContext(browser)
    const page = await context.newPage()
    const catalog = fresh()
    catalog.collection.artist = 'Somebody Else'
    for (const artwork of catalog.artworks) artwork.artist = 'Somebody Else'
    await page.route(url => url.pathname === '/catalog.json', route => route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(catalog) }))
    await page.goto(`${origin}/web/preview/`)
    await waitForState(page, 'holo')
    const state = await mountState(page)
    report.note(`Limit of these checks: a catalog whose collection AND every artwork name another artist passes the adapter's checks (the page showed "${state.credit}"). `
      + 'The adapter checks that a catalog is well formed and stays on its own folder; it cannot know who the artist is. That rests on who can write catalog.json and on the hash record of the prepared output.')
    await context.close()
  }
})
