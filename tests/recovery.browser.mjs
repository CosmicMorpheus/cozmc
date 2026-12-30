// When a page fails to draw: the recovery screen takes its place and the rest of the site keeps working.
// Runs the built site from dist in real Chrome. No server and no outside traffic: every other address is refused.
// From the repository root, after `npm run build`, with Playwright and axe-core available:
//   node tests/recovery.browser.mjs                 (RECOVERY_SHOTS=<folder> saves screenshots)
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'
import { local } from './offline.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')
const out = process.env.RECOVERY_SHOTS
if (out) mkdirSync(out, { recursive: true })
const site = 'http://127.0.0.1:5263'
const prizes = '#/arcade/prizes'
const address = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const counts = { checks: 0, scans: 0 }

// how the Daily prizes page arrives: not at all (offline, or an old copy after an update), or as code that breaks
async function start(width, prizesChunk) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 500 ? 900 : 844 }, reducedMotion: 'reduce', serviceWorkers: 'block' })
  await local(ctx, site, 'dist')
  await ctx.route(/\/static\/Prizes-[\w-]+\.js$/, prizesChunk)   // added last, so it answers before local()
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const reports = [], errors = []
  page.on('console', m => { if (m.text().startsWith('[COZMC]')) reports.push(m.text()) })
  page.on('pageerror', e => errors.push(e.message))
  return { ctx, page, reports, errors }
}
const recovery = p => p.getByRole('alert').filter({ has: p.locator('#recovery-title') })
const sections = p => p.getByRole('navigation', { name: 'Sections' })
// the header's way to a section: its tab on wide screens, the menu at 1280px and below
async function header(p, path) {
  const tab = sections(p).locator(`a[href="#/${path}"]`)
  if (await tab.isVisible()) return tab.click()
  await p.getByRole('button', { name: 'Open menu and site search' }).click()
  await p.locator(`#site-menu-panel a[href="#/${path}"]`).click()
}
// a page has drawn once its heading is there and the recovery screen is gone: the address changes before the page redraws
async function drawn(p, heading) {
  await p.locator('main h1', { hasText: heading }).waitFor()
  await recovery(p).waitFor({ state: 'detached' })
}

async function scan(p, id) {
  await p.addScriptTag({ path: axePath })
  const report = await p.evaluate(async () => {
    await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))
    const result = await axe.run(document, { rules: { region: { enabled: false } } })
    return { violations: result.violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))]), wide: document.documentElement.scrollWidth > innerWidth + 1 }
  })
  if (out) await p.screenshot({ path: `${out}/${id}.png`, animations: 'disabled' })
  console.log('SCAN', id, JSON.stringify(report))
  assert.deepEqual(report.violations, [], id)
  assert.equal(report.wide, false, id + ' is wider than the screen')
  counts.scans++
}

try {
  for (const width of [1366, 390, 320]) {
    // 1. The page couldn't be downloaded: say so, keep the header, report it without the address it came from
    {
      const { ctx, page, reports, errors } = await start(width, route => route.abort())
      await page.goto(site + '/' + prizes)
      await recovery(page).waitFor()
      assert.equal(await page.locator('#recovery-title').textContent(), 'This page couldn’t be downloaded')
      assert.match(await recovery(page).textContent(), /Check your connection, then reload\..*Your saves in this browser and anything on Algorand aren’t affected\./)
      assert.equal(await page.getByRole('heading', { level: 1 }).count(), 1, 'one main heading')
      assert.ok(await recovery(page).getByRole('button', { name: 'Reload the page' }).isVisible())
      assert.equal(await page.locator('main .recovery').count(), 1, 'inside the page, below the header')
      assert.equal(reports.length, 1, 'reported once: ' + reports.join(' | '))
      assert.match(reports[0], /^\[COZMC\] arcade\/prizes stopped working: TypeError: Failed to fetch dynamically imported module: \[url\]$/)
      if (width !== 320) await scan(page, `download-${width}`)
      assert.equal(await page.evaluate(() => performance.getEntriesByType('navigation').length + ' ' + sessionStorage.getItem('cozmc-fetched-again')), '1 null', 'the site is the same as before: nothing is loaded again')
      // the header still works, and the other pages still draw
      await header(page, 'arcade')
      await drawn(page, /^Arcade$/)
      // going back to the page that failed says so again (a reload is what fetches it), and Go to Home leaves it
      await page.goto(site + '/' + prizes)
      await recovery(page).waitFor()
      await recovery(page).getByRole('link', { name: 'Go to Home' }).click()
      await drawn(page, 'Find your people.')
      assert.deepEqual(errors, [], 'no uncaught errors')
      await ctx.close()
      counts.checks++
    }
    // 2. The page broke while drawing: the same way out, and the report keeps the error but not the account
    {
      const body = `export function Prizes() { throw new Error('No score for ${address} in https://example.com/p?w=${address} after 123456789 tries') }`
      const { ctx, page, reports, errors } = await start(width, route => route.fulfill({ contentType: 'text/javascript', body }))
      await page.goto(site + '/#/home')
      await drawn(page, 'Find your people.')
      await header(page, 'arcade')
      await drawn(page, /^Arcade$/)
      await page.getByRole('navigation', { name: 'Arcade pages' }).getByRole('link', { name: 'Daily prizes' }).click()
      await recovery(page).waitFor()
      assert.equal(await page.locator('#recovery-title').textContent(), 'This page stopped working')
      assert.match(await recovery(page).textContent(), /Something on this page went wrong\. Reloading usually fixes it\./)
      assert.ok(await page.getByRole('link', { name: 'COZMC home' }).isVisible(), 'the header stays')
      assert.ok(reports.length >= 1)
      for (const r of reports) {
        assert.equal(r, '[COZMC] arcade/prizes stopped working: Error: No score for [id] in [url] after [number] tries')
        assert.ok(!r.includes(address) && !r.includes('example.com'))
      }
      if (width !== 320) await scan(page, `broken-${width}`)
      await recovery(page).getByRole('link', { name: 'Go to Home' }).click()
      await drawn(page, 'Find your people.')
      // Reload fetches the page again: here it is still broken, so the screen comes back
      await page.goto(site + '/' + prizes)
      await recovery(page).waitFor()
      await Promise.all([page.waitForEvent('load'), recovery(page).getByRole('button', { name: 'Reload the page' }).click()])
      await recovery(page).waitFor()
      assert.equal(errors.filter(e => !/No score for/.test(e)).length, 0, 'no other uncaught errors: ' + errors.join(' | '))
      await ctx.close()
      counts.checks++
    }
  }
  // 3. The site was updated while the page was open, and the files it still asks for are gone: it gets the new version by itself.
  //    `mended`: whether the page is there in the new version; if it isn't, the screen stays, and nothing goes round in circles
  for (const mended of [true, false]) {
    const old = readFileSync('dist/index.html', 'utf8'), entry = /src="(\/static\/[\w-]+\.js)"/.exec(old)[1], next = entry.replace('.js', '-next.js')
    let updated = false, loads = 0
    const { ctx, page, reports, errors } = await start(1366, route => updated && loads > 1 && mended ? route.fallback() : route.fulfill({ status: 404, body: '' }))
    await ctx.route(site + '/', route => { if (route.request().isNavigationRequest()) loads++; return route.fulfill({ contentType: 'text/html', body: updated ? old.replaceAll(entry, next) : old }) })
    await ctx.route(site + next, route => route.fulfill({ path: 'dist' + entry }))
    await page.goto(site + '/#/arcade')
    await drawn(page, /^Arcade$/)
    updated = true
    await page.getByRole('navigation', { name: 'Arcade pages' }).getByRole('link', { name: 'Daily prizes' }).click()
    if (mended) await drawn(page, /prizes/i)
    else {
      await page.waitForEvent('load')
      await recovery(page).waitFor()
      await page.waitForTimeout(1500)
      assert.equal(await page.locator('#recovery-title').textContent(), 'This page couldn’t be downloaded')
    }
    assert.equal(loads, 2, 'the page was loaded again, once')
    assert.equal(page.url(), site + '/' + prizes, 'and is where the visitor was going')
    assert.equal(reports.length, mended ? 1 : 2, reports.join(' | '))
    assert.deepEqual(errors, [])
    await ctx.close()
    counts.checks++
  }
  console.log(`All recovery checks passed: ${counts.checks} checks, ${counts.scans} scans, every outside address refused.`)
} finally {
  await browser.close()
}
