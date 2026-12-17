/* The development-only Guardian Lounge preview (fictional data), against the Vite dev server on loopback:
     npx vite --host 127.0.0.1 --port 5288
     node tests/six-paths-lounge.browser.mjs                 (SITE to use another origin, SHOTS for screenshots)
   Checks: no simulation without ?lounge=preview, every closed state names a next step and keeps the public Lab open,
   a collection-only role reveals no perks, several paths allow one choice, all six offer six, no overflow at 1366/390/320.
   A normal build has no Lounge at all: see the production checks in tests/six-paths.browser.mjs and SIX-PATHS.md. */
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const { chromium } = createRequire(import.meta.url)('playwright')
const out = process.env.SHOTS, base = (process.env.SITE || 'http://127.0.0.1:5288').replace(/\/?$/, '/')
if (out) mkdirSync(out, { recursive: true })
const b = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const res = []
for (const width of [1366, 390, 320]) {
  const ctx = await b.newContext({ viewport: { width, height: 900 }, serviceWorkers: 'block', reducedMotion: 'reduce' })
  await ctx.route(url => !url.href.startsWith(base), r => r.abort())
  const p = await ctx.newPage(); p.setDefaultTimeout(20000)
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  // without the flag: no simulation button
  await p.goto(base + '?gallery=approved#/arcade/playtest-lab'); await p.locator('#sp-heading').waitFor()
  assert.equal(await p.getByRole('button', { name: /local simulation/ }).count(), 0, 'no button without flag')
  await p.goto(base + '?gallery=approved&lounge=preview#/arcade/playtest-lab'); await p.locator('#sp-heading').waitFor()
  await p.getByRole('button', { name: 'Show local simulation' }).click()
  const sel = p.locator('#sp-example-select'); await sel.waitFor()
  const states = await sel.locator('option').evaluateAll(o => o.map(x => x.value))
  for (const s of states) {
    await sel.selectOption(s)
    const box = p.locator('.sp-preview [aria-live]')
    const text = await box.innerText(); const radios = await box.locator('input[type=radio]').count()
    if (width === 1366) res.push(`${s.padEnd(12)} radios=${radios} ${text.replace(/\s+/g, ' ').slice(0, 110)}`)
    if (!['shared', 'starrunner', 'starsmith', 'both', 'all'].includes(s)) { assert.match(text, /^Lounge closed\. \S.+ The public Lab stays open\.$/s, s); assert.doesNotMatch(text, /undefined/) }
    if (s === 'shared') assert.equal(radios, 0)
    if (s === 'all') { assert.equal(radios, 6); await box.locator('input[type=radio]').nth(0).check(); await box.locator('input[type=radio]').nth(2).check(); assert.equal(await box.locator('input:checked').count(), 1) }
  }
  await sel.selectOption('both')
  const w = await p.evaluate(() => document.documentElement.scrollWidth); assert.ok(w <= width + 1, 'overflow ' + w)
  if (out) await p.locator('.sp-preview').screenshot({ path: `${out}/Lounge-${width}.jpg`, type: 'jpeg', quality: 85 })
  assert.deepEqual(errs, [])
  await ctx.close()
}
console.log(res.join('\n')); console.log('PASS lounge at 1366, 390, 320')
await b.close()
