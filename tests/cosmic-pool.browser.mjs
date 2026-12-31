/* COZMC Billiards played in its real cabinet, in real Chrome, against a running build:
     npm run test:browser -- cosmic-pool
   or by hand: SITE=http://localhost:5199 node tests/cosmic-pool.browser.mjs     (SHOTS=<folder> keeps pictures)
   With a mouse, then with touch on an upright phone: all five shots for 5,000 points, a replay that changes nothing,
   the results and Play again. A game against the computer, which takes its own
   turns and never scores. With the keyboard: a scratch, a retry worth 800, the free rack (never scored) and the way
   back, sound, and leaving while the balls roll. The Daily's layout is the same on every load. The arcade floor and Home
   never fetch the game's two big pictures. Outside requests are blocked; nothing touches Algorand. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const { chromium } = createRequire(import.meta.url)('playwright')
const SITE = process.env.SITE || 'http://localhost:5199', SHOTS = process.env.SHOTS
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const errors = []
async function open(options) {
  const context = await browser.newContext({ serviceWorkers: 'block', ...options })
  await context.route(u => !u.href.startsWith(SITE) && !/^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname), route => route.abort())
  const page = await context.newPage()
  page.setDefaultTimeout(15000)
  page.on('pageerror', e => errors.push(e.message))
  const shot = async name => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }) }
  const says = text => page.waitForFunction(t => document.querySelector('.screen > [role="status"]')?.textContent.includes(t), text)
    .catch(async () => assert.fail(`expected "${text}", the table says "${await status()}"`))
  const status = () => page.locator('.screen > [role="status"]').first().textContent()
  // the cabinet repaints its score a moment after the table
  const scoreIs = (n, why) => page.waitForFunction(v => Number(document.querySelector('.hud b')?.textContent) === v, n)
    .catch(async () => assert.fail(`${why}: expected a score of ${n}, not ${await page.locator('.hud b').first().textContent()}`))
  const start = async (route = 'arcade/cosmic-pool') => {
    await page.goto('about:blank'); await page.goto(`${SITE}/#/${route}`)
    await page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }).click()
    await says('Shot 1 of 5'); await says('Shoot.')               // Start starts: no menu to get past
    assert.equal(/play the computer/.test(await status()), !route.endsWith('daily'), 'only Free Play offers the computer on the table')
  }
  const best = () => page.evaluate(() => Object.values(localStorage).map(v => { try { return JSON.parse(v)?.best?.['cosmic-pool'] } catch { return null } }).find(v => v != null) ?? 0)
  return { context, page, shot, says, status, scoreIs, start, best }
}

try {
  /* the floor and Home show the cover, not the big pictures */
  {
    const { context, page, shot } = await open({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })
    const big = []
    page.on('request', r => { if (/celestial|observatory/.test(r.url())) big.push(r.url()) })
    await page.goto(`${SITE}/#/home`); await page.locator('.shelf__game').last().scrollIntoViewIfNeeded()
    await page.goto(`${SITE}/#/arcade`)
    const card = page.locator('.cab', { has: page.getByRole('heading', { name: 'COZMC Billiards', exact: true }) })
    await card.scrollIntoViewIfNeeded()
    await page.waitForFunction(() => [...document.images].some(i => /\/cosmic-pool\/cover(-clean)?(-640)?\.webp$/.test(i.currentSrc) && i.complete && i.naturalWidth > 0))   // loaded: the 640px copy on most screens (GameThumb's srcset), the full one on sharp, wide ones (with srcset, naturalWidth is the slot's width)
    const titles = await page.locator('.cab__screen').evaluateAll(els => els.map(e => e.getAttribute('aria-label')))
    assert.deepEqual(titles.slice(0, 7), ['Moon Bounce', 'Brick by Brick', 'Moonshot', 'Infinity Maze', 'Reaper Relics', 'Nightshift Salvage', 'COZMC Billiards'].map(t => `Play ${t}`), 'the cabinets keep their order, with COZMC Billiards last')
    await page.waitForTimeout(500)
    assert.deepEqual(big, [], 'Home and the arcade floor never fetch the game’s big pictures')
    await shot('floor')
    if (SHOTS) await card.screenshot({ path: join(SHOTS, 'cabinet-card.png') })
    await card.getByRole('button', { name: /^Daily/ }).click()
    await page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }).waitFor()
    assert.ok(page.url().endsWith('#/arcade/cosmic-pool/daily'), 'the card’s Daily button opens the Daily')
    await page.waitForTimeout(1500); await shot('desktop-ready')
    await context.close()
  }

  /* all five shots, with a mouse and with a thumb */
  for (const touch of [false, true]) {
    const who = touch ? 'touch' : 'mouse', { context, page, shot, says, status, scoreIs, start, best } = await open(touch
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1 })
    await start()
    await page.waitForTimeout(600)
    const canvas = page.locator('.screen canvas')
    const b = await canvas.boundingBox(), view = page.viewportSize()
    assert.ok(b.y >= -1 && b.y + b.height <= view.height + 1, `${who}: the whole table fits on the screen (${Math.round(b.y)} to ${Math.round(b.y + b.height)} of ${view.height})`)
    assert.ok(await canvas.evaluate(c => c.width >= 1.4 * c.clientWidth), `${who}: the table is drawn finer than the page's pixels`)
    const tap = async (x, y) => {
      const r = await canvas.boundingBox(), at = [r.x + x * r.width / (touch ? 768 : 1200), r.y + y * r.height / (touch ? 1570 : 900)]
      await (touch ? page.touchscreen.tap(...at) : page.mouse.click(...at))
    }
    const action = () => touch ? tap(634, 1470) : tap(1055, 820)
    // the button on the table opens the menu, and closing it goes back to the same shot
    await (touch ? tap(384, 344) : tap(908, 594)); await says('Choose a game.'); await says('Regular selected'); await shot(`${who}-menu`)
    await (touch ? tap(690, 420) : tap(960, 157)); await says('Shot 1 of 5')
    const spin = (side, top) => touch ? tap(91 + side * 56.8, 1468 - top * 56.8) : tap(86 + side * 44, 824 - top * 44)
    const power = v => touch ? tap(200 + v * 2.71, 1451) : tap(292 + v * 3.57, 844)
    for (let i = 0; i < 5; i++) {
      await says(`Shot ${i + 1} of 5`); await says('Shoot.')
      await shot(`${who}-shot-${i + 1}`)
      if (i === 1) await spin(0, .85)
      if (i === 2) { await spin(0, -.70); await power(44) }
      if (i === 3) { await power(34); for (let k = 0; k < 5; k++) await (touch ? tap(450, 1523) : tap(873, 842)) }
      if (i === 4) await spin(.25, 0)
      await action()
      if (i === 3) { await page.waitForTimeout(500); await shot(`${who}-rolling`) }
      await says(i === 4 ? 'Results.' : 'Next shot.')
      assert.doesNotMatch(await status(), /play the computer/, 'the offer goes with the first stroke')
      await scoreIs(1000 * (i + 1), `${who}: shot ${i + 1} scores 1,000`)
      if (i === 0) {
        await shot(`${who}-made`)
        await tap(touch ? 620 : 1053, 50); await says('End replay.')
        await page.waitForTimeout(300); await action(); await says('Next shot.')
        await scoreIs(1000, `${who}: a replay changes nothing`)
      }
      await action()
    }
    const over = page.locator('.screen__overlay--over')
    await over.waitFor(); await page.waitForTimeout(300); await shot(`${who}-results`)
    const said = await over.innerText()
    assert.match(said, /table cleared/i); assert.match(said, /5,000/); assert.match(said, /5 of 5 shots made · 5 strokes/i)
    assert.match(said, /Connect to post score/i)
    assert.equal(await best(), 5000)
    await over.getByRole('button', { name: 'Play again' }).click()
    await says('Shot 1 of 5')
    await scoreIs(0, `${who}: Play again starts at zero`)
    await tap(touch ? 713 : 1145, 50); await says('Help.'); await shot(`${who}-help`)
    await (touch ? tap(384, 1100) : tap(400, 715)); await says('Choose a game.')
    await (touch ? tap(384, 1058) : tap(600, 670)); await says('Free rack.')
    await page.waitForTimeout(200); await shot(`${who}-rack`)
    await action(); await page.waitForTimeout(700); await shot(`${who}-break`)
    // the computer: the player breaks, then it thinks, lines up and shoots by itself
    await tap(touch ? 713 : 1145, 50); await says('Help.'); await (touch ? tap(384, 1100) : tap(400, 715)); await says('Choose a game.')
    await (touch ? tap(384, 790) : tap(600, 470)); await says('Eight-ball against Regular. Your turn.')
    await shot(`${who}-match`)
    for (let i = 0; i < 12 && !/is thinking/.test(await status()); i++) { await action(); await page.waitForTimeout(150) }
    await says('Regular is thinking.'); await page.waitForTimeout(900); await shot(`${who}-computer`)
    for (let i = 0; i < 30 && !/Your turn|Rematch/.test(await status()); i++) { if (/Finish roll/.test(await status())) await action(); await page.waitForTimeout(300) }
    await says('Regular'); await shot(`${who}-match-later`)
    await scoreIs(0, `${who}: a match is not a score`)
    assert.equal(await over.count(), 0); assert.equal(await best(), 5000, `${who}: nor a new best`)
    await context.close()
  }

  /* the keyboard: scratch, retry, practice, sound, leaving mid-roll */
  {
    const { context, page, says, status, scoreIs, start, best } = await open({ viewport: { width: 1280, height: 860 } })
    await start()
    await page.evaluate(() => document.activeElement?.blur?.())     // the run keeps its keys wherever focus is
    const key = async (k, n = 1) => { for (let i = 0; i < n; i++) await page.keyboard.press(k) }
    await key('w', 29); await key('Space'); await key('Space')      // lots of follow: the Moon goes in after the Sun
    await says('Scratch.'); await says('Retry.')
    await scoreIs(0, 'the score')
    await key('Space'); await says('Shoot.')
    await key('0'); await key('s', 12); await key('Space'); await key('Space')
    await says('Next shot.')
    await scoreIs(800, 'made at the second attempt: 800')
    // the free rack is never scored, and leads back to a fresh five
    await key('f'); assert.match(await status(), /Shot 1 of 5/, 'F alone does nothing')
    await key('?'); await says('F changes the game'); await key('f'); await says('Choose a game.'); await key('ArrowUp'); await says('Free rack selected'); await key('Enter'); await says('Free rack. 0 of 15')
    await scoreIs(0, 'the score')
    for (let i = 0; i < 6; i++) { await key('Space'); await key('Space'); if (/Place cue/.test(await status())) await key('Space') }
    assert.doesNotMatch(await status(), /Free rack\. 0 of 15/, 'balls drop in practice')
    await scoreIs(0, 'balls potted in practice are not a score')
    assert.equal(await page.locator('.screen__overlay--over').count(), 0, 'practice never ends in a result')
    assert.equal(await best(), 0, 'practice records nothing')
    await key('h'); await says('F changes'); await key('f'); await key('1'); await says('Shot 1 of 5')
    await scoreIs(0, 'the score')
    // Space on a button presses the button; the choice is kept, shared with the other games
    const sound = page.locator('.cabinet__bar').getByRole('button', { name: /^Sound/ })
    await sound.focus(); await key('Space')
    assert.equal(await sound.textContent(), 'Sound off'); assert.match(await status(), /Shoot\./, 'and does not shoot')
    assert.equal(await page.evaluate(() => localStorage.getItem('cozmc-sfx')), 'off')
    await sound.click(); assert.equal(await page.evaluate(() => localStorage.getItem('cozmc-sfx')), 'on')
    // leave while the balls roll: nothing keeps running, and the next game opens
    await page.evaluate(() => document.activeElement?.blur?.())
    await key('Space'); await says('Finish roll.')
    await page.getByRole('button', { name: '← Arcade' }).click()
    await page.locator('.cabinets').waitFor()
    const frames = await page.evaluate(() => new Promise(done => {
      let n = 0; const fill = CanvasRenderingContext2D.prototype.fillText
      CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { if (t === 'In motion') n++; return fill.call(this, t, ...a) }
      setTimeout(() => { CanvasRenderingContext2D.prototype.fillText = fill; done(n) }, 500)
    }))
    assert.equal(frames, 0, 'the table stops drawing once left')
    await page.locator('.cab__screen').last().waitFor()
    await page.getByRole('button', { name: 'Play COZMC Billiards' }).click()
    await page.locator('.screen__overlay').getByRole('button', { name: 'Start', exact: true }).click()
    await says('Shot 1 of 5'); await key('f'); await says('Choose a game.'); await key('Escape'); await says('Shot 1 of 5')
    await context.close()
  }

  /* until 2 Jan 2027 the Daily is the five shots, one layout for everyone; Free Play is the fixed five */
  {
    const layouts = []
    for (const route of ['arcade/cosmic-pool/daily', 'arcade/cosmic-pool/daily', 'arcade/cosmic-pool']) {
      const { context, page, says, status, start } = await open({ viewport: { width: 1280, height: 860 } })
      await page.clock.setFixedTime(new Date('2026-12-31T12:00:00Z')); await start(route)
      const seen = []
      for (let i = 0; i < 5; i++) {
        await says(`Shot ${i + 1} of 5`); seen.push((await status()).replace(' Press F to play the computer instead.', ''))
        if (i < 4) { await page.keyboard.press('ArrowLeft'); for (let k = 0; k < 12; k++) await page.keyboard.press('Shift+ArrowDown')
          for (let k = 0; k < 3; k++) { await page.keyboard.press('Space'); await page.keyboard.press('Space'); await page.keyboard.press('Space') } }
      }
      layouts.push(seen); await context.close()
    }
    assert.deepEqual(layouts[0], layouts[1], 'the Daily is the same on every load')
    assert.deepEqual(layouts[0].slice(0, 3), layouts[2].slice(0, 3))
    assert.notDeepEqual(layouts[0].slice(3), layouts[2].slice(3), 'the Daily moves the last two shots')
  }

  /* from 2 Jan 2027 the Daily is a scored match against Regular, on a prize day too */
  await Promise.all([false, true].map(async touch => {
    const who = touch ? 'touch' : 'mouse'
    const { context, page, shot, says, status, scoreIs, best } = await open(touch
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1440, height: 900 } })
    const today = () => page.evaluate(() => { const d = Object.values(localStorage).map(v => { try { return JSON.parse(v) } catch { return null } }).find(v => v?.best); return d ? JSON.stringify(d) : '' })
    await page.clock.setFixedTime(new Date('2027-01-06T12:00:00Z'))
    await page.goto(`${SITE}/#/arcade/cosmic-pool/daily`)
    const overlay = page.locator('.screen__overlay')
    await overlay.getByRole('button', { name: 'Start', exact: true }).waitFor()
    assert.match(await overlay.innerText(), /one game of eight-ball against regular/i, 'the start screen says what the Daily is')
    assert.match(await page.locator('.cabinet__mode').innerText(), /Today’s prize game/, '6 Jan is its first prize day')
    await shot(`${who}-daily-ready`)
    await overlay.getByRole('button', { name: 'Start', exact: true }).click()
    await says('Today’s match. Eight-ball against Regular. Your turn.'); await shot(`${who}-daily-start`)
    const key = k => page.keyboard.press(k)
    const play = async () => { for (let i = 0; i < 1500 && !/Results\./.test(await status()); i++) await key('Space'); await says('Results.') }
    if (!touch) {      // the casual games are a menu away, and never score, even here
      await key('?'); await says('Replays never score'); await shot('daily-help'); await key('f'); await says('1, Today’s match, ranked'); await shot('daily-menu')
      await key('2'); await says('Eight-ball against Rookie'); assert.doesNotMatch(await status(), /Today’s match/)
      for (let i = 0; i < 1500 && !/Rematch\./.test(await status()); i++) await key('Space')
      await says('Rematch.'); await scoreIs(0, 'a casual match shows no score')
      assert.equal(await page.locator('.screen__overlay--over').count(), 0); assert.equal(await best(), 0); assert.equal(await today(), '')
      await key('?'); await key('f'); await key('1'); await says('Today’s match')
    }
    await play(); await page.waitForTimeout(150); await shot(`${who}-daily-end`); await key('Space')
    const over = page.locator('.screen__overlay--over'); await over.waitFor(); await page.waitForTimeout(200); await shot(`${who}-daily-results`)
    const said = (await over.innerText()).replace(/\s+/g, ' ')
    assert.match(said, /(you win|regular wins)/i); assert.match(said, /stroke/i); assert.match(said, /your balls/i); assert.match(said, /control/i)
    const parts = (await over.locator('.screen__breakdown dd').allInnerTexts()).map(t => Number(t.split('/')[0].replace(/\D/g, '')))
    const total = Number((await over.locator('.screen__score').innerText()).match(/[\d,]+/)[0].replace(/,/g, ''))
    assert.equal(parts.length, 3); assert.equal(parts.reduce((a, b) => a + b, 0), total, `${who}: the parts add up (${parts} = ${total})`)
    await scoreIs(total, `${who}: the cabinet shows the same score`)
    await over.getByRole('button', { name: 'Play again' }).click()
    await says('Today’s match. Eight-ball against Regular. Your turn.'); await scoreIs(0, `${who}: Play again starts over`)
    await context.close()
  }))
  assert.deepEqual(errors, [])
  console.log('COZMC Billiards checks passed: five shots by mouse and touch, scratch and retry, replay, free rack, both Dailies, sound, leaving mid-roll.')
} finally {
  await browser.close()
}
