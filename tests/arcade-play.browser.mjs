// What a player does that isn't in the book: a key still held when the run ends, the window left with a key down, a tab put away in the middle of a run,
// two tabs of the site at once, and a 3D game on a line too slow for its pictures. None of it may cost a result, a run or saved progress.
// Runs the built site from dist in real Chrome. No server and no outside traffic: every other address is refused.
// From the repository root, after `npm run build`, with Playwright available:
//   node tests/arcade-play.browser.mjs                 (ONLY=<words> runs the checks whose name contains them)
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { local } from './offline.mjs'

const { chromium } = createRequire(import.meta.url)('playwright')
const site = 'http://127.0.0.1:5265', KEY = 'cozmc-profile-v1'
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const pause = ms => new Promise(done => setTimeout(done, ms))

/** A page of the site. init: runs in it before anything of the site does. */
async function open(hash, { init, context } = {}) {
  const own = !context
  context ??= await browser.newContext({ viewport: { width: 900, height: 900 }, serviceWorkers: 'block' })
  if (own) await local(context, site, 'dist')
  const page = await context.newPage(), errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (init) await page.addInitScript(init)
  await page.goto(`${site}/#/${hash}`)
  return { page, context, errors }
}
const start = async page => { await page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }).click(); await page.locator('.cabinet.is-playing').waitFor() }
const state = page => page.evaluate(() => document.querySelector('.is-playing') ? 'playing' : document.querySelector('.screen__score') ? 'over' : 'ready')
const until = async (page, what, ms) => { for (const t = Date.now(); Date.now() - t < ms; await pause(60)) if (await state(page) === what) return true; return false }
const best = page => page.evaluate(k => JSON.parse(localStorage.getItem(k) ?? '{}').best ?? {}, KEY)

const results = []
async function check(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return
  try { await fn(); results.push(true); console.log(`ok   ${name}`) } catch (e) { results.push(false); console.log(`FAIL ${name}\n     ${String(e.stack ?? e).split('\n').slice(0, 6).join('\n     ')}`) }
}

await Promise.all([
  check('Moon Bounce: Space is still held when the run ends; the result stays, and Space pressed anew starts the next run', async () => {
    const { page, context, errors } = await open('arcade/moon-bounce'); await start(page)
    // a keyboard's own repeat: down once, then again and again, and never let go
    let over = false
    for (const t = Date.now(); Date.now() - t < 75_000 && !over; await pause(33)) { await page.keyboard.down(' '); over = await state(page) === 'over' }
    assert.ok(over, 'the run ended')
    const score = await page.locator('.screen__score').textContent()
    for (const t = Date.now(); Date.now() - t < 2500; await pause(33)) await page.keyboard.down(' ')
    assert.equal(await state(page), 'over', 'the next run doesn’t begin by itself'); assert.equal(await page.locator('.screen__score').textContent(), score)
    await page.keyboard.up(' '); await page.locator('.screen').hover(); await page.evaluate(() => document.activeElement?.blur?.()); await page.keyboard.press(' ')
    assert.ok(await until(page, 'playing', 3000), 'pressed anew it does'); assert.deepEqual(errors, []); await context.close()
  }),
  check('Moon Bounce: the tab is put away for a while; the waves wait with the game', async () => {
    const { page, context } = await open('arcade/moon-bounce', { init: `(() => { const raf = requestAnimationFrame.bind(window), wait = []; let hidden = false, ahead = 0
      const now = performance.now.bind(performance); performance.now = () => now() + ahead
      window.requestAnimationFrame = f => hidden ? (wait.push(f), 1e6 + wait.length) : raf(t => f(t + ahead))
      window.__away = s => { hidden = true; setTimeout(() => { ahead += s * 1000; hidden = false; wait.splice(0).forEach(f => raf(t => f(t + ahead))) }, 300) } })()` })
    await start(page); await pause(1200)
    const wave = () => page.locator('.hud').textContent()
    const before = /(?:Wave|Lvl|Level)\D*(\d+)/i.exec(await wave())?.[1]; assert.equal(before, '1', await wave())
    await page.evaluate(() => window.__away(62)); await pause(900)
    assert.equal(/(?:Wave|Lvl|Level)\D*(\d+)/i.exec(await wave())?.[1], '1', `62 seconds away, back in the wave it was in: ${await wave()}`); await context.close()
  }),
  check('Brick by Brick: the window is left with Down held; back again, the bricks fall as they should', async () => {
    const { page, context } = await open('arcade/brick-by-brick'); await start(page); await pause(400)
    await page.keyboard.down('ArrowDown'); await pause(250); await page.evaluate(() => { dispatchEvent(new Event('blur')); dispatchEvent(new Event('focus')) })
    await pause(13_000); assert.equal(await state(page), 'playing', 'untouched for 13 seconds, the well isn’t full'); await context.close()
  }),
  check('two tabs: what one has saved, the other keeps', async () => {
    const a = await open('home'), b = await open('community/wisdom', { context: a.context }); await a.page.locator('.shelf__game').first().waitFor(); await pause(500)
    // the second tab finishes a run (as src/lib/profile.ts saves it)
    await b.page.evaluate(k => { const p = JSON.parse(localStorage.getItem(k) ?? '{}'); localStorage.setItem(k, JSON.stringify({ ...p, best: { ...p.best, 'moon-bounce': 2312 } })) }, KEY)
    await pause(300); await a.page.evaluate(() => { location.hash = '#/community/wisdom' }); await pause(1500)     // the first one saves something of its own: a line that was read
    assert.equal((await best(a.page))['moon-bounce'], 2312, 'the best score made in the other tab is still there'); await a.context.close()
  }),
  check('a 3D game whose pictures don’t come: the original picture stays, and the graphics card is never asked to draw them', async () => {
    const { page, context, errors } = await open('arcade/moonshot', { init: `window.__heavy = []; for (const C of [window.WebGL2RenderingContext]) if (C) { const f = C.prototype.shaderSource; C.prototype.shaderSource = function (s, t) { if (/Skin (suit|shell)\\(|NAMES|relief/.test(t) && t.length > 6000) window.__heavy.push(t.length); return f.call(this, s, t) } }` })
    await page.locator('.cabinet').waitFor(); await pause(2500); assert.deepEqual(await page.evaluate(() => window.__heavy), []); assert.equal(await state(page), 'ready'); await start(page); assert.deepEqual(errors, []); await context.close()
  }),
])
await browser.close()
console.log(`\n${results.filter(Boolean).length} of ${results.length} passed`)
if (results.includes(false)) process.exit(1)
