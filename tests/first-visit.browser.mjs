// A newcomer's first look: on a phone, a free game shows without scrolling and starts without a wallet; every
// section's sub-tabs are in view and Discord stays at hand; the Community tab is marked in colour, without movement.
// Runs the built site from dist in real Chrome. Outside addresses are refused, except the site's Google Fonts, which
// the layout depends on (as in tests/site.browser.mjs); the chain's indexer answers with an empty board.
// From the repository root, after `npm run build`, with Playwright available:
//   node tests/first-visit.browser.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { local } from './offline.mjs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const site = 'http://127.0.0.1:5264'
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const GOLD = 'rgb(255, 216, 138)', PHOS = 'rgb(141, 255, 106)'
let checks = 0

async function open({ width, height, phone = true }) {
  const ctx = await browser.newContext({ viewport: { width, height }, ...(phone ? { isMobile: true, hasTouch: true } : {}), serviceWorkers: 'block' })
  await local(ctx, site, 'dist')
  await ctx.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.continue())
  await ctx.route(/^https:\/\/mainnet-idx\.algonode\.cloud\//, route => route.fulfill({ json: { transactions: [], balances: [], accounts: [], 'current-round': 1 } }))
  const page = await ctx.newPage()
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  return { ctx, page, errors }
}
const fontsLoaded = page => page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 12px Silkscreen') })

try {
  // 1. The Arcade on a 390 × 844 phone: the first game, whole, before anything else; one tap reaches its Start screen
  {
    const { ctx, page, errors } = await open({ width: 390, height: 844 })
    await page.goto(site + '/#/arcade')
    const screen = page.locator('.cab .cab__screen').first()
    await screen.waitFor()
    const fonts = await fontsLoaded(page)
    const box = await screen.evaluate(e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, scrolled: scrollY } })
    assert.equal(box.scrolled, 0)
    if (fonts) assert.ok(box.top >= 0 && box.bottom <= 845, `the first game's screen is in view: ${JSON.stringify(box)}`)
    else { console.log('  (Google Fonts could not load here: requiring most of the first screen in view)'); assert.ok(box.bottom - Math.max(box.top, 0) > 150 && box.top < 844 - 150, JSON.stringify(box)) }
    // the games come before the daily rules, the prizes and the Lab
    assert.equal(await page.evaluate(() => {
      const [games, ...rest] = ['.cabinets', '.daily-strip', '.sp-invite'].map(s => document.querySelector(s))
      return !!games && rest.every(e => e && games.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING)
    }), true)
    // the cost of posting is still said before anyone plays (tests/site.browser.mjs checks the wording)
    assert.match(await page.locator('main header').first().innerText(), /0\.1 ALGO plus network fees/)
    const title = (await screen.getAttribute('aria-label')).replace(/^Play /, '')
    await screen.tap()
    await page.getByRole('button', { name: 'Start', exact: true }).waitFor()
    assert.ok(await page.getByRole('img', { name: `${title} game screen` }).or(page.locator(`canvas[aria-label="${title} game screen"]`)).first().isVisible())
    assert.equal(await page.getByRole('dialog').count(), 0, 'no wallet prompt')
    assert.deepEqual(errors, [])
    await ctx.close()
    checks++
  }

  // 2. Sub-tabs on 390 and 320 px phones: all of them in view, none scrolled off the edge; Discord under Community's
  for (const [width, height] of [[390, 844], [320, 700]]) {
    const { ctx, page, errors } = await open({ width, height })
    for (const path of ['arcade', 'community/holders']) {
      await page.goto(site + '/#/' + path)
      await page.locator('.subnav__links a').first().waitFor()
      const view = await page.evaluate(() => ({
        tabs: [...document.querySelectorAll('.subnav__links a')].map(a => { const r = a.getBoundingClientRect(); return { name: a.textContent.trim(), left: r.left, right: r.right, height: r.height } }),
        wide: document.documentElement.scrollWidth > innerWidth + 1,
      }))
      assert.equal(view.wide, false, `${path} at ${width}: wider than the screen`)
      for (const tab of view.tabs) {
        assert.ok(tab.left >= 0 && tab.right <= width + 0.5, `${path} at ${width}: ${tab.name} is cut off (${tab.left}–${tab.right})`)
        assert.ok(tab.height >= 44, `${path} at ${width}: ${tab.name} is ${tab.height} px tall`)
      }
      if (path.startsWith('community')) {
        assert.deepEqual(view.tabs.map(t => t.name), ['Holders', 'Wisdom', 'Gallery', 'Token'])
        const discord = page.locator('.subnav__extra a', { hasText: 'Discord' })
        assert.ok(await discord.isVisible(), `Discord at ${width}`)
        const box = await discord.boundingBox()
        assert.ok(box.x >= 0 && box.x + box.width <= width + 0.5)
      }
    }
    assert.deepEqual(errors, [])
    await ctx.close()
    checks++
  }

  // 3. Community in the header and the phone menu: its people icon in gold, steady; the phosphor underline only on its pages
  {
    const { ctx, page, errors } = await open({ width: 1440, height: 900, phone: false })
    await page.goto(site + '/#/home')
    const tab = page.locator('nav.tabs a.tabs__tab--community')
    await tab.waitFor()
    assert.equal(await tab.getAttribute('aria-current'), null)
    assert.equal(await tab.locator('svg').evaluate(s => getComputedStyle(s).color), GOLD)
    assert.equal(await tab.locator('span').evaluate(s => getComputedStyle(s).color), await page.locator('nav.tabs a[href="#/about"] span').evaluate(s => getComputedStyle(s).color), 'its label like every other tab’s')
    assert.equal(await tab.evaluate(t => getComputedStyle(t, '::after').content), 'none', 'no underline away from its pages')
    const moving = () => page.evaluate(() => document.getAnimations().filter(a => a.effect?.target?.closest?.('.tabs__tab--community')).length)
    assert.equal(await moving(), 0, 'nothing moves')
    await tab.click()
    await page.waitForFunction(() => document.querySelector('nav.tabs a.tabs__tab--community')?.getAttribute('aria-current') === 'page')
    await page.getByRole('heading', { level: 1, name: 'Holders' }).waitFor()
    assert.equal(await tab.evaluate(t => getComputedStyle(t, '::after').backgroundColor), PHOS)
    assert.equal(await tab.evaluate(t => getComputedStyle(t, '::after').height), '3px')
    await page.waitForTimeout(300)
    assert.equal(await moving(), 0, 'nothing moves')
    assert.deepEqual(errors, [])
    await ctx.close()

    const phone = await open({ width: 390, height: 844 })
    await phone.page.goto(site + '/#/home')
    await phone.page.getByRole('button', { name: 'Open menu and site search' }).click()
    const item = phone.page.locator('#site-menu-panel a[href="#/community/holders"]')
    await item.waitFor()
    assert.equal(await item.locator('.site-menu__icon').evaluate(s => getComputedStyle(s).color), GOLD)
    assert.deepEqual(phone.errors, [])
    await phone.ctx.close()
    checks++
  }
  console.log(`All first-visit checks passed: ${checks} checks.`)
} finally {
  await browser.close()
}
