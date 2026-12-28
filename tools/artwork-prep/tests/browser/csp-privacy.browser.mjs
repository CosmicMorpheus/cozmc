/** REAL-BROWSER test: the review page under the website's content policy, enforced, and what it leaves behind
 *  (check 10 of the browser plan).
 *
 *  tools/serve.py is started with --csp, so the browser enforces the policy the website sends (the website itself
 *  sends it report-only for now). The ordinary flow is run for three artworks, then Save, toPNG, a card with
 *  embedded images and the static page. Nothing may be blocked, stored, or sent with a cookie or a query string.
 *
 *  Run: node tests/browser/csp-privacy.browser.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  CATALOG, OUT, localPath, mountState, newContext, openPreview, runBrowserTest, selectArtwork, tempDir, unexpectedErrors, waitForImage, watch,
} from './harness.mjs'

const SITE_CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; "
  + "connect-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
const CHOSEN = [CATALOG.artworks[0], CATALOG.artworks.find(artwork => artwork.faces > 1) ?? CATALOG.artworks[1], CATALOG.artworks.at(-1)]

/** Everything a page could have kept in this browser profile. */
const stored = page => page.evaluate(async () => ({
  localStorage: localStorage.length, sessionStorage: sessionStorage.length, cookie: document.cookie,
  indexedDB: (await indexedDB.databases()).length, caches: (await caches.keys()).length,
  serviceWorkers: (await navigator.serviceWorker.getRegistrations()).length,
}))
const NOTHING_STORED = { localStorage: 0, sessionStorage: 0, cookie: '', indexedDB: 0, caches: 0, serviceWorkers: 0 }

await runBrowserTest('csp-privacy', 'the website\'s content policy enforced; storage, cookies and request addresses', async ({ report, browser, origin }) => {
  const temp = tempDir('cozmc-browser-csp-')
  try {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    const headers = {}
    page.on('response', response => { headers[localPath(response.url(), origin)] = response.headers()['content-security-policy'] ?? null })
    await openPreview(page, origin)
    report.equal('10.policy-sent', 'the server sends the website\'s policy, enforced, with the page and with its scripts',
      { '/web/preview/': SITE_CSP, '/kit/cozmc-card.js': SITE_CSP, '/catalog.json': SITE_CSP },
      { '/web/preview/': headers['/web/preview/'], '/kit/cozmc-card.js': headers['/kit/cozmc-card.js'], '/catalog.json': headers['/catalog.json'] })

    for (const artwork of CHOSEN) {
      if (artwork !== CATALOG.artworks[0]) await selectArtwork(page, artwork.id)
      const state = await mountState(page)
      const painted = await page.evaluate(() => window.__t.variety(window.__t.artWindow(window.__t.shown())))
      report.check(`10.${artwork.id}.holo`, 'under the enforced policy the Holo card is shown and painted',
        { statusState: 'holo', cards: 1, cardError: false, title: artwork.title, coloursAtLeast: 64 },
        { statusState: state.statusState, cards: state.cards, cardError: state.cardError, title: state.title, colours: painted.colours },
        state.statusState === 'holo' && state.cards === 1 && state.cardError === false && state.title === artwork.title && painted.colours >= 64)
    }

    // The rest of what the page and the kit can do, under the same policy.
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#save')])
    const file = path.join(temp, 'saved.json')
    await download.saveAs(file)
    const last = CHOSEN.at(-1)
    const saved = fs.readFileSync(file)
    report.equal('10.save', 'Save Studio preset works under the policy (same-origin fetches, a download from a Blob) and gives the prepared Studio preset',
      { name: `${last.id}-studio-preset.json`, sameBytesAsPrepared: true },
      { name: download.suggestedFilename(), sameBytesAsPrepared: saved.equals(fs.readFileSync(path.join(OUT, 'studio', 'presets', `${last.id}.json`))) })
    const more = await page.evaluate(async studioCard => {
      const t = window.__t
      const still = await t.still(t.card(), 600, 1)
      const host = document.createElement('div')
      host.style.width = '300px'
      document.body.append(host)
      const card = document.createElement('cozmc-card')
      const outcome = new Promise(resolve => {
        card.addEventListener('cardready', () => resolve('cardready'), { once: true })
        card.addEventListener('carderror', () => resolve('carderror'), { once: true })
      })
      card.configure({ ...studioCard, paused: true })
      host.append(card)
      const event = await outcome
      host.remove()
      return { png: [still.width, still.height], embeddedImagesCard: event }
    }, JSON.parse(saved.toString('utf8')).card)
    report.equal('10.png-and-embedded', 'toPNG works under the policy, and a card given embedded (data:) images loads',
      { png: [600, 840], embeddedImagesCard: 'cardready' }, more)

    const violations = await page.evaluate(() => window.__t.cspViolations)
    const policyLines = [...log.errors, ...log.warnings].filter(entry => /content security policy|refused to/i.test(entry.text)).map(entry => entry.text.slice(0, 200))
    report.equal('10.no-violations', 'no securitypolicyviolation event and no policy message on the console',
      { violations: [], consolePolicyLines: [], consoleErrors: [], pageErrors: [] },
      { violations, consolePolicyLines: policyLines, consoleErrors: unexpectedErrors(log), pageErrors: log.pageErrors })

    report.equal('10.nothing-stored', 'localStorage, sessionStorage, cookies, IndexedDB, the Cache API and service workers are all empty afterwards',
      { ...NOTHING_STORED, contextCookies: 0 }, { ...await stored(page), contextCookies: (await context.cookies()).length })

    // Every request of the whole flow: where it went, how, and what it carried.
    const carried = []
    for (const entry of log.requests) {
      const all = await entry.request.allHeaders().catch(() => ({}))
      carried.push({
        path: localPath(entry.url, origin), method: entry.method, local: entry.url.startsWith(`${origin}/`) || /^(data|blob):/.test(entry.url),
        query: new URL(entry.url).search !== '', cookie: 'cookie' in all, authorization: 'authorization' in all,
      })
    }
    const bad = carried.filter(request => !request.local || request.query || request.cookie || request.authorization || request.method !== 'GET')
    report.check('10.requests', 'every request is a GET to the local server with no cookie, no authorization header and no query string',
      { offending: [] }, { requests: carried.length, offending: bad, remoteAttempts: context.remoteAttempts },
      carried.length > 10 && bad.length === 0 && context.remoteAttempts.length === 0)

    // Control: the policy really is enforced here and the counter really sees a violation. An inline script, the
    // thing the policy exists to stop, is added on purpose. This must be the last step on this page.
    const control = await page.evaluate(async () => {
      const script = document.createElement('script')
      script.textContent = 'window.__inlineRan = true'
      document.head.append(script)
      await new Promise(resolve => setTimeout(resolve, 200))
      return { inlineRan: window.__inlineRan === true, violations: window.__t.cspViolations.map(v => v.directive) }
    })
    report.equal('10.control', 'control: an inline script added on purpose is blocked and counted (the policy is enforced and the counter works)',
      { inlineRan: false, violations: ['script-src-elem'] }, control)
    await context.close()

    // The static page under the policy.
    const second = await newContext(browser)
    const staticPage = await second.newPage()
    const staticLog = watch(staticPage)
    await openPreview(staticPage, origin, { query: '?holo=off', state: 'static' })
    await waitForImage(staticPage)
    const state = await mountState(staticPage)
    report.equal('10.static', 'the static page (?holo=off) works under the policy: image shown, nothing blocked, nothing stored',
      { statusState: 'static', imageLoaded: true, violations: [], consoleErrors: [], ...NOTHING_STORED },
      { statusState: state.statusState, imageLoaded: state.imageLoaded, violations: await staticPage.evaluate(() => window.__t.cspViolations),
        consoleErrors: unexpectedErrors(staticLog), ...await stored(staticPage) })
    await second.close()
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
  report.note('The website sends this policy report-only today (its netlify.toml); here it is enforced. The website\'s own pages, fonts and other scripts were not part of this test.')
}, { csp: true })
