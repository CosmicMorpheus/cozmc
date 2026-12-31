/* Site-wide keyboard and layout checks in real Chrome, against a running build:
     npm run dev -- --port 5199        (or vite preview of a build)
     SITE=http://localhost:5199 node tests/site.browser.mjs
   Covers: games never take keys typed into the site search (and only take keys during a run), Reaper Relics'
   keyboard play with its tray, undo, hint, shuffle and pause bar, its wide screen on a computer and its tall one
   on a phone, the skip link stays on the current page, focus lands on a new
   page after navigation, Home leads with the introduction,
   the wallet picker explains Cozmling sign-in when opened from the Grove, and the Arcade states the cost of
   posting a score, My player card has its own header tab and menu entry right after the Gallery, and the header
   fits beside Connect at every desktop width. Outside requests are blocked;
   nothing touches Algorand. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const { chromium } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5199'
// PW_PROXY: an outbound proxy, for checking a deployed site from behind one
const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  ...(process.env.PW_PROXY ? { proxy: { server: process.env.PW_PROXY, bypass: 'localhost,127.0.0.1' } } : {}),
})
// a visitor outside UTC, so event times show both their own time and UTC
const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'America/New_York' })
// outside requests are blocked, except the site's Google Fonts, which the header's widths depend on
await context.route(u => !u.href.startsWith(SITE) && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), route => route.abort())
// a simulated Grove event (open, one of three lanterns lit) and no signed-in wallet, so builds with the
// Community Hatch show it whether or not their server runs the event
await context.route('**/api/community-hatch', route => route.fulfill({ json: {
  eventId: 'site-test', title: 'Light the Grove', phase: 'open', total: 1, goal: 3,
  opensAt: '2026-11-15T08:00:00Z', endsAt: '2026-11-17T00:00:00Z', claimUntil: '2026-11-24T00:00:00Z',
  eligible: false, contributedToday: false, lanternEligible: false, receipt: null, authenticatedWallet: null,
} }))
await context.route('**/api/cozmling-wallet*', route => route.fulfill({ json: { address: null } }))
await context.route('**/api/cozmling-account', route => route.fulfill({ status: 401, json: { error: 'wallet_required' } }))
const page = await context.newPage()
const errors = []
page.on('pageerror', e => errors.push(e.message))
const go = async hash => { await page.goto(`${SITE}/#/${hash}`); await page.waitForTimeout(1200) }
const active = () => page.evaluate(() => {
  const a = document.activeElement
  return { tag: a?.tagName, text: a?.textContent?.replace(/\s+/g, ' ').trim().slice(0, 40), inMain: !!a?.closest('main') }
})
// whether a key press on the page would be taken (default prevented) by the game
const taken = key => page.evaluate(k => { const e = new KeyboardEvent('keydown', { key: k, cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return e.defaultPrevented }, key)

try {
  for (const game of ['brick-by-brick', 'moon-bounce', 'moonshot', 'stardust-run', 'reapers-relics', 'nightshift-salvage', 'cosmic-pool']) {
    await go(`arcade/${game}`)
    // before a run, the page keeps its keys (Space and the arrows scroll)
    assert.equal(await taken('ArrowDown'), false, `${game}: no run, no keys taken`)
    // the site search gets every letter, and Space typed there doesn't start a run
    await page.locator('.site-menu__toggle').click()
    await page.locator('#site-search').focus()
    for (const ch of 'wisdom') await page.keyboard.press(ch)
    assert.equal(await page.locator('#site-search').inputValue(), 'wisdom', `${game}: search keeps every letter`)
    await page.keyboard.press(' ')
    assert.equal(await page.locator('.cabinet.is-playing').count(), 0, `${game}: Space in the search doesn't start a run`)
    await page.keyboard.press('Escape')
    // during a run the game has its keys
    if (await page.locator('.intro__skip').count()) await page.locator('.intro__skip').click()   // a game with an introduction opens on it the first time
    await page.locator('.cabinet').getByRole('button', { name: 'Start', exact: true }).click()
    await page.waitForTimeout(400)
    const key = game === 'moonshot' ? ' ' : 'ArrowLeft'
    assert.equal(await taken(key), true, `${game}: a run takes its keys`)
    // …but still not the ones typed into the search
    await page.locator('.site-menu__toggle').click()
    await page.locator('#site-search').focus()
    await page.keyboard.press('a'); await page.keyboard.press('d')
    assert.equal(await page.locator('#site-search').inputValue(), 'ad', `${game}: typing during a run reaches the search`)
    await page.keyboard.press('Escape')
  }

  // Reaper Relics: the keyboard plays the board, and the bar under it tells the player what happened
  await go('arcade')                                 // leave the run the loop above started, for a fresh cabinet
  await go('arcade/reapers-relics')
  const relicsStatus = page.locator('.relics-bar__status')
  const relicsButton = name => page.locator('.relics-bar').getByRole('button', { name })
  assert.match(await relicsStatus.textContent(), /^Tap free relics into the tray\./, 'relics: the rule shows before a run')
  const screen = await page.locator('.cabinet .screen').boundingBox()
  assert.ok(Math.abs(screen.width / screen.height - 4 / 3) < .02 && screen.width > 800, `relics: a computer gets the wide screen, as big as the other cabinets (${Math.round(screen.width)} × ${Math.round(screen.height)})`)
  await page.locator('.cabinet').getByRole('button', { name: 'Start', exact: true }).click()
  await page.waitForTimeout(400)
  await page.evaluate(() => document.activeElement?.blur?.())
  assert.equal(await relicsStatus.textContent(), 'Level 1: Eclipse. Tap free relics into the tray. Two of a kind clear.', 'relics: the first level is named while it is dealt')
  assert.equal(await relicsButton(/^Undo/).isDisabled(), true, 'relics: nothing to undo yet')
  assert.equal(await taken('ArrowRight'), true, 'relics: the arrows stay with the game while the stones are dealt')
  await page.keyboard.press('Enter')                 // Enter skips the deal
  await page.waitForTimeout(250)
  await page.keyboard.press('ArrowRight')            // the first arrow only shows the cursor, on the top stones
  await page.waitForTimeout(150)
  assert.match(await relicsStatus.textContent(), /^[A-Z][\w ]+, free\.$/, 'relics: the cursor names its relic')
  await page.keyboard.press('Enter')
  await page.waitForTimeout(250)
  assert.match(await relicsStatus.textContent(), / to the tray\. 3 spaces left\.$/, 'relics: Enter sends the relic to the tray')
  assert.equal(await relicsButton(/^Undo/).isDisabled(), false, 'relics: the tap can be undone')
  await page.keyboard.press('u')
  await page.waitForTimeout(250)
  assert.match(await relicsStatus.textContent(), /^Undone: the .+ is back on the board\. 2 undos left\.$/, 'relics: U takes it back')
  assert.match(await relicsButton(/^Undo/).textContent(), /2 left/, 'relics: the Undo button counts down')
  await page.keyboard.press('h')
  await page.waitForTimeout(250)
  assert.match(await relicsStatus.textContent(), /^Hint: .+\. 2 hints left\.$/, 'relics: H shows a hint')
  assert.match(await relicsButton(/^Hint/).textContent(), /2 left/, 'relics: the Hint button counts down')
  await page.keyboard.press('s')
  await page.waitForTimeout(250)
  assert.equal(await relicsStatus.textContent(), 'Shuffled: the relics on the board traded faces. 1 shuffle left.', 'relics: S shuffles')
  assert.match(await relicsButton(/^Shuffle/).textContent(), /1 left/, 'relics: the Shuffle button counts down')
  await relicsButton(/^Pause/).click()
  await page.waitForTimeout(150)
  assert.equal(await relicsStatus.textContent(), 'Paused. The board stays covered until you resume.', 'relics: Pause covers the board')
  assert.equal(await relicsButton(/^Hint/).isDisabled(), true, 'relics: no hints while paused')
  await page.keyboard.press('p')
  await page.waitForTimeout(150)
  assert.equal(await relicsStatus.textContent(), 'Back to the relics.', 'relics: P resumes')
  assert.equal(await relicsButton(/^Pause/).getAttribute('aria-pressed'), 'false', 'relics: the button shows Pause again')
  {
    // a phone held upright: the tall board fills the width, and the tray, the board and the buttons fit on one screen
    const phone = await browser.newContext({ viewport: { width: 393, height: 727 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true })
    await phone.route(u => !u.href.startsWith(SITE) && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), route => route.abort())
    const p = await phone.newPage()
    p.on('pageerror', e => errors.push(e.message))
    await p.goto(`${SITE}/#/arcade/reapers-relics`); await p.waitForTimeout(1200)
    await p.locator('.cabinet').getByRole('button', { name: 'Start', exact: true }).click()
    await p.waitForTimeout(500)
    const s = await p.locator('.cabinet .screen').boundingBox(), bar = await p.locator('.relics-bar__buttons').boundingBox()
    assert.ok(s.height > s.width && s.width >= 380, `relics: a phone gets the tall screen, edge to edge (${Math.round(s.width)} × ${Math.round(s.height)})`)
    assert.ok(bar.y + bar.height <= 727, `relics: the buttons fit on the phone's screen (bottom at ${Math.round(bar.y + bar.height)})`)
    await phone.close()
  }

  // Skip to content: focus moves into the page, the address doesn't change (a fresh load, as a visitor arrives)
  await go('community/wisdom')
  await page.reload(); await page.waitForTimeout(1200)
  await page.keyboard.press('Tab')
  assert.equal((await active()).text, 'Skip to content')
  await page.keyboard.press('Enter'); await page.waitForTimeout(400)
  assert.ok(page.url().endsWith('#/community/wisdom'), `still on Wisdom (${page.url()})`)
  const skipped = await active()
  assert.ok(skipped.inMain && skipped.tag === 'H1', `focus is on the page heading (${JSON.stringify(skipped)})`)

  // After moving to another page by keyboard, focus is on that page, not left in the header
  await page.locator('header.top .tabs a[href="#/about"], header.top .tabs a[href*="about"]').first().focus()
  await page.keyboard.press('Enter'); await page.waitForTimeout(800)
  const landed = await active()
  assert.ok(landed.inMain, `focus moved to the About page (${JSON.stringify(landed)})`)

  // Home leads with the introduction; today's prizes follow in one line
  await go('home')
  const order = await page.evaluate(() => [...document.querySelectorAll('main .hero, main .gw-strip')].map(e => e.classList.contains('hero') ? 'intro' : 'strip'))
  assert.equal(order[0], 'intro', `the introduction comes first (${order.join(', ')})`)
  // two buttons in the welcome; Haystack and Discord as a quiet line of links under them
  assert.equal(await page.locator('.hero__actions').locator('a, button').count(), 2, 'the hero has exactly two buttons')
  for (const name of ['Play free', 'Meet the Cozmlings']) {
    assert.equal(await page.locator('.hero__actions').getByText(name, { exact: false }).count(), 1, `the hero offers "${name}"`)
  }
  for (const name of ['Get COZMC on Haystack', 'Join the Discord']) {
    assert.equal(await page.locator('.hero__links').getByText(name, { exact: false }).count(), 1, `the hero links to "${name}"`)
  }

  // The wallet picker: the general wording from the header, Cozmling sign-in from the Grove (when it's built in)
  await page.locator('header.top').getByRole('button', { name: /connect/i }).first().click()
  assert.match(await page.getByRole('dialog').innerText(), /post scores and burn COZMC/)
  await page.keyboard.press('Escape')
  await go('cozmling')
  const groveConnect = page.locator('.community-hatch').getByRole('button', { name: 'Connect wallet' })
  await groveConnect.waitFor({ timeout: 10000 }).catch(() => {})    // the Cozmling page loads on demand
  if (await groveConnect.count()) {
    // the Grove counts contributions and glowing signs separately, and gives the whole egg schedule
    const grove = (await page.locator('.community-hatch').innerText()).replace(/\u00a0/g, ' ')
    assert.match(grove, /1 of 3\s*lanterns lit by the community/)
    assert.match(grove, /4 of 12 zodiac signs glowing/)
    assert.match(grove, /Light one lantern a day until Nov 16, 7:00 PM EST \(Nov 17, 00:00 UTC\)/)
    assert.match(grove, /Claim it after the lanterns close, until Nov 23, 7:00 PM EST \(Nov 24, 00:00 UTC\)/)
    assert.match(grove, /Once claimed, adopt it any time/)
    await groveConnect.click()
    const text = await page.getByRole('dialog').innerText()
    assert.match(text, /sign in to your Cozmlings/)
    assert.match(text, /costs nothing and sends no transaction/)
    await page.keyboard.press('Escape')
  } else console.log('  (this build has no Community Hatch: Grove wallet wording not checked)')

  // The Arcade says what posting a score costs before anyone plays
  await go('arcade')
  assert.match(await page.locator('main header').first().innerText(), /0\.1 ALGO plus network fees/)

  // My player card has its own tab in the header, right after the Gallery (the founder's call, 24 Dec 2026), lit on its
  // page in place of the Arcade's; the site menu lists it right after the Gallery too
  await page.setViewportSize({ width: 1600, height: 860 })
  await go('home')
  const tabs = await page.locator('nav.tabs .tabs__tab').evaluateAll(els => els.map(a => [a.textContent.trim(), a.getAttribute('href')]))
  const gallery = tabs.findIndex(([, href]) => href === '#/community/gallery')
  assert.ok(gallery >= 0, 'the header has a Gallery tab')
  assert.deepEqual(tabs[gallery + 1], ['My player card', '#/arcade/card'], `My player card comes right after Gallery (${tabs.map(t => t[0]).join(' · ')})`)
  await page.locator('nav.tabs .tabs__tab[href="#/arcade/card"]').click()
  await page.getByRole('heading', { name: 'My player card', level: 1 }).waitFor()
  assert.equal((await page.locator('nav.tabs [aria-current="page"]').allTextContents()).join(), 'My player card', 'on its page its own tab is lit, not the Arcade’s')
  assert.equal(await page.locator('.subnav [aria-current="page"]').textContent(), 'My player card', 'the Arcade’s row of pages calls it the same')
  assert.equal(await page.title(), 'My player card | COZMC')
  await page.locator('.site-menu__toggle').click()
  const menu = await page.locator('#site-menu-panel .site-menu__link').evaluateAll(els => els.map(a => a.getAttribute('href')))
  assert.equal(menu[menu.indexOf('#/community/gallery') + 1], '#/arcade/card', 'the site menu lists My player card right after Gallery')
  await page.keyboard.press('Escape')

  // The header fits at every desktop width: Connect (or a connected wallet's wider button) stays on screen.
  // Measured in the site's own pixel font: a narrower fallback font would hide an overflow.
  const fonts = await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check('700 12px Silkscreen') })
  if (!fonts) console.log('  (Google Fonts could not load here: header widths measured in a fallback font)')
  for (const width of [1201, 1280, 1281, 1300, 1340, 1366, 1400, 1440, 1501, 1520, 1559, 1561, 1600, 1680, 1801, 1920]) {
    await page.setViewportSize({ width, height: 860 })
    await go('home')
    const fit = await page.evaluate(() => {
      const btn = [...document.querySelectorAll('header.top button')].find(b => /connect/i.test(b.textContent))
      const plain = Math.round(btn.getBoundingClientRect().right)
      const label = btn.textContent
      btn.textContent = 'G6YFT…T5ZMA ▾'
      const connected = Math.round(btn.getBoundingClientRect().right)
      btn.textContent = label
      return { plain, connected, page: document.documentElement.scrollWidth }
    })
    assert.ok(fit.plain <= width && fit.connected <= width && fit.page <= width, `the header fits at ${width}px (${JSON.stringify(fit)})`)
  }

  assert.deepEqual(errors, [])
  console.log('Site keyboard and layout checks passed.')
} finally {
  await browser.close()
}
