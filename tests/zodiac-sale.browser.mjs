/* The page of the Zodiac sale (#/zodiac/<sign>; src/zodiac/ZodiacSale.tsx) in real Chrome: the real page, with everything outside it simulated
   (tests/fixtures/zodiac-shop.mjs: the server to the letter of docs/zodiac-sale.md, a node and an indexer over a small ledger, a wallet without a
   key). And the gallery's buttons that lead there, with the switch and without it.
   Run: node tests/zodiac-sale.browser.mjs (or npm run test:browser -- zodiac-sale; SHOTS=<folder> saves screenshots, with the site's letters if
   FONTS=<file> has them as @font-face rules; ONLY=<word> runs the checks whose name has it; PART=1/3 every third one, from the first). Every other address is refused: nothing reaches Algorand. */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SIGNS } from '../src/zodiac/purchase.mjs'
import { PRICE, TERMS, answer, bought, issuer, land, other, plugins, titleOf, wallet, world } from './fixtures/zodiac-shop.mjs'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')
const root = fileURLToPath(new URL('..', import.meta.url)), origin = 'https://zodiac.test', shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

/* ---------------- the page ---------------- */

/** The sale's page, with a route as App.tsx gives it one; or with `gallery` the gallery as #/community/gallery/zodiac-starprints shows it. */
async function bundle(env, { terms = TERMS, gallery = false } = {}) {
  const made = await build({
    stdin: { contents: gallery ? `import { createRoot } from 'react-dom/client'; import { Gallery } from './src/tabs/Gallery'
      createRoot(document.getElementById('root')).render(<Gallery collection="zodiac-starprints" />)` : `import { useEffect, useState } from 'react'; import { createRoot } from 'react-dom/client'; import { ZodiacSale } from './src/zodiac/ZodiacSale'
      const named = () => location.hash.split('/')[2] || null
      function App() { const [sign, go] = useState(named); useEffect(() => { const moved = () => { go(named()); scrollTo(0, 0) }; addEventListener('hashchange', moved); return () => removeEventListener('hashchange', moved) }, []); return <ZodiacSale sign={sign} /> }
      createRoot(document.getElementById('root')).render(<App />)`, resolveDir: root, loader: 'tsx', sourcefile: 'zodiac-entry.tsx' },
    bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true,
    loader: { '.css': 'css', '.webp': 'file', '.png': 'file', '.woff2': 'file' }, plugins: plugins(root, terms),
    define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', ...env }) },
  })
  return new Map(made.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
}
const SALE = { VITE_COZMC_ZODIAC_MINT: '1' }
const BUILDS = { sale: await bundle(SALE), proposed: await bundle(SALE, { terms: { ...TERMS, approved: false } }), gallery: await bundle(SALE, { gallery: true }), plainGallery: await bundle({}, { gallery: true }) }
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })
const CSS = Buffer.concat([Buffer.from(process.env.FONTS ? readFileSync(process.env.FONTS) : ''), Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents)])
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp' }

const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND'],   // no name resolves: only what the test answers
})
/** The page's own waiting passes quickly: its 30 seconds for an answer, the 3 until it asks again, the 10 and the 60 between two looks at the shop,
    and how long all is well with a purchase that has just been sent (30 again; 4 while the node hasn't answered). */
const FAST = `{ const quick = { 30000: 1500, 15000: 700, 10000: 700, 60000: 1500, 3000: 250, 4000: 700 }, { setTimeout: later, setInterval: often } = window
  window.setTimeout = (f, ms, ...rest) => later(f, quick[ms] ?? ms, ...rest); window.setInterval = (f, ms, ...rest) => often(f, quick[ms] ?? ms, ...rest) }`
const html = `<!doctype html><html lang="en"><head><title>Zodiac</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/stdin.css"></head><body><main class="wrap main"><div id="root"></div></main><script type="module" src="/stdin.js"></script></body></html>`
/** Opens the page in a browser of its own, or (context) in another tab of one. build: which of BUILDS. stored: purchases kept in the browser from
    before. slow: in the page's own time. */
async function open(w, { at = 'aries', show = 'sale', connected = wallet, sign = 'ok', stored = [], viewport = { width: 1180, height: 900 }, init = null, slow = false, context = null, scale = 1, touch = false } = {}) {
  w.origin = origin
  const own = BUILDS[show], fresh = !context
  context ??= await browser.newContext({ viewport, deviceScaleFactor: scale, hasTouch: touch })
  if (fresh) {
    await context.addInitScript(([address, how, records]) => {
      window.__wallet = address; window.__sign = how; window.__signRequests = []
      if (sessionStorage.getItem('seeded') || localStorage.getItem('seeded')) return   // a reload, or another tab, keeps what the page itself left
      sessionStorage.setItem('seeded', '1'); localStorage.setItem('seeded', '1')
      for (const r of records) localStorage.setItem(`cozmc-zodiac-offer:${r.ref}`, JSON.stringify(r))
    }, [connected, sign, stored])
    if (!slow) await context.addInitScript(FAST)
    if (init) await context.addInitScript(init)
    await context.route('**/*', async route => {
      const req = route.request(), url = new URL(req.url()), method = req.method()
      if (url.origin === origin) {
        if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
        if (url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: CSS })
        const made = own.get(url.pathname) ?? (url.pathname === '/stdin.css' ? new Uint8Array() : null), kept = join(root, 'public', url.pathname)   // (the gallery has no styles of its own)
        if (w.hang?.test(`${method} ${url.pathname}`)) return
        if (made) return route.fulfill({ contentType: TYPES[extname(url.pathname)], body: Buffer.from(made) })
        if (/^\/(gallery|zodiac-signs)\//.test(url.pathname) && existsSync(kept)) { (w.pictures ??= []).push(url.pathname); return route.fulfill({ contentType: TYPES[extname(kept)], body: readFileSync(kept) }) }
      }
      let body = null
      try { body = method === 'POST' ? req.postDataJSON() : null } catch { /* not JSON: what the node is asked */ }
      const given = await answer(w, { method, url, asWallet: req.headers()['x-cozmc-wallet'], body, raw: req.postDataBuffer() })
      if (given === undefined) w.refused.push(url.href)
      if (!given) return route.abort()
      return route.fulfill({ status: given.status, headers: { 'access-control-allow-origin': '*' }, ...(given.json !== undefined ? { json: given.json } : { contentType: given.type, body: given.body }) }).catch(() => {})
    })
  }
  const page = await context.newPage(), errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(`${origin}/#/zodiac/${at}`)
  const panel = page.locator('.zsale__panel')
  return { w, page, context, errors, panel, signed: () => page.evaluate(() => window.__signRequests), text: () => panel.innerText(), kept: () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cozmc-zodiac-offer:'))),
    async close() { assert.deepEqual(errors, [], 'no page error'); assert.deepEqual(w.refused, [], 'nothing else was asked for'); await context.unrouteAll({ behavior: 'ignoreErrors' }); await context.close() } }
}

const pause = ms => new Promise(done => setTimeout(done, ms))
async function eventually(test, ms = 15_000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pause(50)) if (await test()) return
  assert.fail(`never came true: ${test}`)
}
const button = (page, name) => page.getByRole('button', { name, exact: true }), title = (page, name) => page.getByRole('heading', { name, exact: true })
const buy = page => button(page, 'Buy a copy'), pay = page => button(page, 'Pay 20 ALGO'), note = page => page.locator('.zs-note[role="alert"]'), yours = (page, name = 'Zodiac Aries #4') => title(page, `${name} is yours`)
const choose = (page, sign) => page.locator(`.zs-signs a[href="#/zodiac/${sign}"]`).click()
/** As far as the details, with nothing paid. */
const toCheck = async s => { await buy(s.page).click(); await pay(s.page).waitFor() }
/** Nothing in the panel can start or finish a purchase. */
const nothingToPayWith = async (page, why) => { for (const b of [buy(page), pay(page)]) assert.equal(await b.count(), 0, why) }
/** Nothing was asked of the wallet, sent, or kept. */
const untouched = async (s, why) => assert.deepEqual([await s.signed(), s.w.sent.length, await s.kept()], [[], 0, []], why)
const record = (over = {}) => ({ ref: 'aries-1', txid: 'P'.repeat(52), lastValid: 1200, wallet, net: 'mainnet', serial: 901, name: 'Zodiac Aries #4', sign: 'aries', title: titleOf('aries'), copy: 4, assetId: 9901, ...over })
/** The wallet keeps each request open until approve(page, n) answers it. */
const hold = page => page.evaluate(() => { window.__gates = []; window.__sign = () => new Promise(r => window.__gates.push(r)) }), approve = (page, n = 0) => page.evaluate(n => window.__gates[n](), n)
const switchTo = (page, who) => page.evaluate(who => window.__switch(who), who)
/** The wallet has been asked once, and the answer is waited for. */
const signing = async s => { await toCheck(s); await hold(s.page); await pay(s.page).click(); await eventually(async () => (await s.signed()).length === 1) }
/** Somebody else buys the copy that waits. */
const outrun = (w, sign = 'aries') => { w.copies.find(c => c.sign === sign && c.holder === issuer).holder = other; w.others[sign] = (w.others[sign] ?? 0) + 1 }
/** Whole, on the screen, where the buyer is looking. */
const onScreen = async (page, l, why) => { const box = await l.boundingBox(), { height } = page.viewportSize(); assert.ok(box && box.y >= 0 && box.y + box.height <= height + 1, `${why}: ${JSON.stringify(box)} on ${height}`) }
const hasKeyboard = l => l.evaluate(e => e === document.activeElement)
const NOTHING = 'Nothing was paid.', ON_ITS_WAY = /may be on its way; don’t pay again\./, PHONE = { width: 390, height: 844 }
const shot = (page, name) => shots ? page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) : null

const results = [], [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number); let seen = 0
async function check(name, run) {
  if (seen++ % parts !== part - 1) return
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return
  try { await run(); results.push(true); console.log(`ok   ${name}`) } catch (error) { results.push(false); console.log(`FAIL ${name}\n     ${String(error?.stack ?? error).split('\n').slice(0, 14).join('\n     ')}`) }
}

/* ---------------- what is for sale ---------------- */

await check('what a copy costs, how many are left, what one gets and whom the NFT names; and how many of all are sold', async () => {
  const w = world(), s = await open(w, { connected: null })
  await s.page.locator('.zs-progress').getByText('144 of 1,200 sold, 1,056 left').waitFor()
  assert.match((await s.page.locator('.zsale__head').innerText()).replace(/\s+/g, ' '), /^Zodiac - Starprints · Aries The Pathfinder Art by BEX\. 100 numbered copies, 20 ALGO each\. Its meaning, in the gallery$/i); assert.equal(await s.page.getByRole('link', { name: 'Its meaning, in the gallery' }).getAttribute('href'), '#/community/gallery/zodiac-starprints/bex-v31-aries')
  const said = (await s.text()).replace(/\s+/g, ' ')
  for (const words of [/20 ALGO in one payment, plus network fees/i, /This artwork 97 of 100 left/i, /Each wallet one of each sign/i, /“Zodiac Aries #7”/, new RegExp(`The NFT’s own details name “${TERMS.credit}” as the artist\\.`), /It’s a collectible copy: the artwork’s copyright stays with the artist\./]) assert.match(said, words)
  assert.deepEqual(await s.page.locator('.zs-bars li p').allInnerTexts().then(all => all.map(t => t.replace(/\s+/g, ' '))), SIGNS.map(sign => `${sign[0].toUpperCase()}${sign.slice(1)} ${w.others[sign] ?? 0} of 100`))
  assert.equal(await s.page.title(), 'The Pathfinder, Aries | COZMC')
  // another sign: its own address, artwork and numbers; one that is sold out says so before it is opened
  assert.deepEqual(await s.page.locator('.zs-signs a').evaluateAll(all => all.map(a => a.innerText.replace(/\s+/g, ' ').toLowerCase())), SIGNS.map(x => x === 'pisces' ? 'pisces sold out' : x))
  await choose(s.page, 'pisces'); await title(s.page, 'The Dreamer').waitFor(); await s.panel.getByText('All 100 copies of this artwork are sold. You can choose another sign.').waitFor(); await nothingToPayWith(s.page); assert.match(await s.text(), /0 of 100 left/); assert.match(s.page.url(), /#\/zodiac\/pisces$/)
  await s.page.goBack(); await title(s.page, 'The Pathfinder').waitFor(); assert.deepEqual(w.posts, [], 'nothing was asked for'); await s.close()
  for (const at of ['', 'nonsense']) { const t = await open(world(), { at }); await title(t.page, 'The Pathfinder').waitFor(); await t.close() }
})
await check('the sale is switched off, or something else answers, or an answer isn’t whole: said so, every artwork can be looked at, no number of sales, and it isn’t asked again', async () => {
  const without = field => o => { const { [field]: _, ...rest } = o; return rest }
  for (const [what, over] of Object.entries({ off: { shop: 'off' }, page: { shop: 'page' }, 'no numbers': { claims: without('sold') }, 'one sign missing': { claims: o => ({ ...o, sold: { ...o.sold, leo: undefined } }) }, 'no price': { claims: without('algoMicro') }, 'nobody is paid': { claims: without('payTo') }, 'another network': { claims: o => ({ ...o, network: 'betanet' }) } })) {
    const w = world(over), s = await open(w); await s.panel.getByText('The sale isn’t open right now. You can look at every artwork.').waitFor(); await nothingToPayWith(s.page, what)
    assert.equal(await s.page.locator('.zs-progress').count(), 0); assert.equal(await s.page.locator('.zs-signs a').count(), 12); const asked = w.asked.length; await pause(1800); assert.equal(w.asked.length, asked, what); await s.close()
  }
})
await check('the shop doesn’t answer: said in the panel and below, with no number of its, never a zero; it asks again by itself, and then all is there', async () => {
  const w = world({ shop: 'down' }), s = await open(w), below = s.page.locator('.zs-progress'), silent = 'The shop isn’t answering just now. This page asks again by itself.'
  await s.panel.getByText(silent).waitFor(); await below.getByText('how many copies are sold can’t be shown').waitFor(); assert.doesNotMatch(await below.innerText(), /\d/); await nothingToPayWith(s.page)
  w.shop = 'on'; await buy(s.page).waitFor(); await below.getByText('144 of 1,200 sold').waitFor()
  // and gone again, with everything on the page: the numbers go, the panel stays and says so
  w.shop = 'down'; await note(s.page).filter({ hasText: silent }).waitFor(); assert.doesNotMatch(await below.innerText(), /\d/); assert.doesNotMatch(await s.text(), /of 100 left/); w.shop = 'on'; await s.panel.getByText('97 of 100 left').waitFor(); await s.close()
})
await check('paused, not open, all sold, other terms than the page’s, or terms that aren’t approved: said so, and nothing to buy with', async () => {
  const all = Object.fromEntries(SIGNS.map(x => [x, 100]))
  for (const [what, over, words, show] of [['paused', { paused: true }, 'The sale isn’t open right now. This page shows it by itself as soon as it is.'], ['not open', { closed: 'not_open' }, 'The sale isn’t open yet.'], ['all sold', { others: all }, 'All 1,200 copies are sold.'], ['not approved', {}, 'The sale isn’t open yet.', 'proposed'],
    ...[['another price', { algoMicro: 25_000_000 }], ['another wallet is paid', { payTo: other }], ['another supply', { supply: 50 }]].map(([what, more]) => [what, { claims: o => ({ ...o, ...more }) }, 'The shop’s terms aren’t the ones this page knows, so nothing can be bought here. Reload the page.'])]) {
    for (const connected of [wallet, null]) { const s = await open(world(over), { show, connected }); await s.panel.getByText(words).waitFor(); await pause(300); await nothingToPayWith(s.page, what); await untouched(s, what); await s.close() }
  }
})
await check('paused for everybody but one wallet: a visitor can still sign in, that wallet buys as usual, and any other one is told that it is paused', async () => {
  const w = world({ only: wallet, session: null }), s = await open(w, { init: 'window.__signIn = true' }); await s.panel.getByText('The sale isn’t open right now.').waitFor(); await button(s.page, 'Verify wallet').click(); await toCheck(s); await pay(s.page).click(); await yours(s.page).waitFor(); await s.close()
  const t = await open(world({ only: other })); await s.page.context().close().catch(() => {}); await t.panel.getByText('The sale isn’t open right now.').waitFor(); await pause(600); await nothingToPayWith(t.page); await t.close()
})
await check('no wallet: connect; a wallet not verified yet, or whose session ended: verify. Neither pays anything', async () => {
  const w = world(), s = await open(w, { connected: null }); await s.panel.getByText('Connecting never pays anything.').waitFor(); await button(s.page, 'Connect wallet').waitFor(); await nothingToPayWith(s.page)
  await switchTo(s.page, wallet); await buy(s.page).waitFor(); await pause(1200); assert.deepEqual(w.posts, [], 'whatever the page does by itself'); await untouched(s); await s.close()
  for (const over of [{ session: null }, { signedIn: false }]) { const t = await open(world(over)); await button(t.page, 'Verify wallet').waitFor(); await t.panel.getByText('costs nothing and never pays anything').waitFor(); await nothingToPayWith(t.page); await t.close() }
})
await check('too little ALGO: says what is missing and how much there is, before anything is made; looks again after a top-up', async () => {
  const w = world({ algo: 4_500_000 }), s = await open(w)
  await s.panel.getByText('Not enough ALGO: a copy takes 20.102 ALGO free (20 ALGO to pay, the rest for network fees and what is held back for the NFT), and this wallet has 4.5 ALGO free.').waitFor(); assert.ok(await buy(s.page).isDisabled())
  w.algo = 20_102_000; await button(s.page, 'Check my balance again').click(); await eventually(() => buy(s.page).isEnabled()); assert.deepEqual(w.posts, [], 'no copy was made'); assert.ok(!w.asked.some(a => /accounts\/\w+\/assets/.test(a)), 'what else the wallet holds is nobody’s business'); await s.close()
})
await check('one of each sign: a sign that the wallet has bought says so in place of the button, the row marks it, and the others can be bought', async () => {
  const w = world({ bought: [bought('leo', 17), bought('aries', 4)] }), s = await open(w)
  await s.panel.getByText('This wallet has bought its copy of this artwork: Zodiac Aries #4. Each wallet can buy one of each sign, so choose another one if you like.').waitFor(); await nothingToPayWith(s.page)
  assert.deepEqual(await s.page.locator('.zs-signs a:has(.is-yours)').evaluateAll(all => all.map(a => a.innerText.replace(/\s+/g, ' ').toLowerCase())), ['aries yours', 'leo yours'])
  assert.deepEqual(await s.panel.locator('a').evaluateAll(all => all.map(a => [a.textContent, a.getAttribute('href')])), [['Zodiac Aries #4', 'https://allo.info/asset/8004'], ['Zodiac Leo #17', 'https://allo.info/asset/8017']])
  await choose(s.page, 'virgo'); await toCheck(s); assert.match(await s.text(), /Zodiac Virgo #1/i); await button(s.page, 'Go back').click(); await s.panel.getByText('Bought with this wallet: Zodiac Leo #17, Zodiac Aries #4.').waitFor(); assert.deepEqual(w.sent, []); await s.close()
})

/* ---------------- an offer ---------------- */

await check('the copy is made first: said so with its name, asked for again until it is there, and nothing can be pressed twice meanwhile', async () => {
  const w = world({ making: 4 }), s = await open(w); await buy(s.page).click()
  await s.panel.getByText('Zodiac Aries #4 is being made for you. This takes a few seconds.').waitFor(); assert.equal(await button(s.page, 'Getting your copy…').getAttribute('aria-disabled'), 'true'); await button(s.page, 'Getting your copy…').dispatchEvent('click')
  await pay(s.page).waitFor(); assert.equal(w.posts.length, 5); for (const p of w.posts) assert.deepEqual(p, { sign: 'aries', quantum: false }, 'the page names a sign, never a price or a copy'); await untouched(s); await s.close()
  // a node that hasn't heard of the new copy yet: the same; and one that is never done
  const v = world({ unseen: 2 }), t = await open(v); await toCheck(t); assert.equal(v.posts.length, 3); await t.close()
  const x = world({ making: 1000 }), u = await open(x, { init: `{ const later = window.setTimeout; window.setTimeout = (f, ms, ...r) => later(f, ms === 3000 ? 5 : ms, ...r) }` }); await buy(u.page).click()
  await note(u.page).filter({ hasText: `Making the copy takes longer than usual. Press the button again in a moment. ${NOTHING}` }).waitFor(); await untouched(u); x.making = 0; await toCheck(u); await u.close()
})
await check('asked again, by going back or in another tab, it is the same offer, to the last byte; another sign is another copy, and it can look at as many as it likes', async () => {
  const w = world(), s = await open(w, { sign: 'reject' })
  await toCheck(s); await pay(s.page).click(); await note(s.page).waitFor(); await button(s.page, 'Go back').click(); await toCheck(s); await pay(s.page).click(); await note(s.page).waitFor()
  const two = await open(w, { context: s.context }); await two.page.evaluate(() => { window.__sign = 'reject' }); await toCheck(two); await pay(two.page).click(); await note(two.page).waitFor()
  const asked = [...await s.signed(), ...await two.signed()].map(r => r.txns.map(t => t.id).join()); assert.equal(asked.length, 3); assert.equal(new Set(asked).size, 1); assert.equal(w.offers.length, 1)
  await choose(two.page, 'leo'); await toCheck(two); assert.match(await two.text(), /Zodiac Leo #42/i); await choose(two.page, 'virgo'); await toCheck(two); assert.match(await two.text(), /Zodiac Virgo #1/i); assert.deepEqual(w.sent, []); await s.close()
})
await check('an offer with fewer than 100 rounds left is asked for anew before the wallet is asked; and if the new one is for another copy, it is shown first', async () => {
  const w = world(), s = await open(w); w.forge = (offer, o) => { w.round = o.lastValid - 99; return offer }   // the server's node is a little behind
  await buy(s.page).click(); await eventually(() => w.posts.length >= 2); w.forge = null; await pay(s.page).waitFor(); const o = w.offers.at(-1); w.round = o.lastValid - 99
  await pay(s.page).click(); await yours(s.page).waitFor(); const [{ txns }] = await s.signed(); assert.ok(txns[0].lastValid > o.lastValid && txns[0].lastValid - txns[0].firstValid === 200, 'a new window, for the same copy, without another question'); assert.equal(w.sent.length, 1); await s.close()
  const x = world(), u = await open(x); await toCheck(u); x.round += 101; x.copies[0].holder = other; await pay(u.page).click(); await note(u.page).filter({ hasText: `The details have changed since you looked. Check them and confirm again. ${NOTHING}` }).waitFor(); assert.match(await u.text(), /Copy 4 of 100/); await untouched(u); await u.close()
})
await check('somebody else is faster, seen before the wallet is asked: the next copy is shown to be looked at, and the wallet isn’t opened', async () => {
  const w = world(), s = await open(w)
  await toCheck(s); outrun(w); await pay(s.page).click(); await note(s.page).filter({ hasText: `Zodiac Aries #4 can’t be offered to you any more. This is the next copy: check it and confirm again. ${NOTHING}` }).waitFor()
  assert.match(await s.text(), /Zodiac Aries #5/i); await untouched(s)
  await pay(s.page).click(); await yours(s.page, 'Zodiac Aries #5').waitFor(); assert.equal(w.bought.length, 1); await s.close()
})
await check('somebody else is faster while the wallet is open: the network refuses, that is said at once, and the next copy is there by itself, also if the shop knows of the sale only a moment later', async () => {
  const w = world(), s = await open(w)
  await signing(s); outrun(w); w.behind = 1; const before = w.posts.length; await approve(s.page)
  await note(s.page).filter({ hasText: /^Somebody else was faster and has just bought Zodiac Aries #4\. Nothing was paid\.$/ }).waitFor()
  assert.equal(await s.page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cozmc-zodiac-offer:')).length), 0, 'nothing of it is waited for')
  await note(s.page).filter({ hasText: `Somebody else was faster and has just bought Zodiac Aries #4. This is the next copy: check it and confirm again. ${NOTHING}` }).waitFor()
  assert.match(await s.text(), /Zodiac Aries #5/i); assert.equal(w.posts.slice(before).filter(p => p.sign === 'aries').length, 2, 'the copy that has gone wasn’t shown again'); assert.deepEqual([w.bought.length, w.algo], [0, 45_000_000])
  await onScreen(s.page, note(s.page), 'what went wrong'); await s.page.evaluate(() => { window.__sign = undefined }); await pay(s.page).click(); await yours(s.page, 'Zodiac Aries #5').waitFor(); assert.equal(w.bought.length, 1); await s.close()
})
await check('somebody else is faster with the very last copy, or the shop doesn’t answer after that, or another sign was chosen meanwhile: each says what is true', async () => {
  const w = world({ others: { aries: 99 } }), s = await open(w)
  await signing(s); outrun(w); await approve(s.page); await s.page.getByText('All 100 copies of this artwork are sold').waitFor()
  assert.match(await note(s.page).innerText(), /^Somebody else was faster and has just bought Zodiac Aries #100\. Nothing was paid\.$/); await nothingToPayWith(s.page, 'sold out'); assert.equal(w.bought.length, 0); await s.close()
  const x = world(), t = await open(x); await signing(t); outrun(x); x.error = body => body.sign ? ['temporarily_unavailable', 503] : null; await approve(t.page)
  await note(t.page).filter({ hasText: `Somebody else was faster and has just bought Zodiac Aries #4. Press the button again for the next copy. ${NOTHING}` }).waitFor(); x.error = null
  await t.page.evaluate(() => { window.__sign = undefined }); await toCheck(t); assert.match(await t.text(), /Zodiac Aries #5/i); await t.close()
  const y = world(), u = await open(y); await signing(u); outrun(y); y.behind = 1; await approve(u.page); await note(u.page).filter({ hasText: 'Somebody else was faster' }).waitFor(); await choose(u.page, 'virgo')
  await pause(4000); assert.equal(await note(u.page).count(), 0, 'nothing is said of Aries on the page of Virgo'); assert.equal(await pay(u.page).count(), 0); await buy(u.page).waitFor(); await u.close()
})
await check('two nodes each took a payment for the same copy: once the shop says that somebody else has it, the buyer can go on at once', async () => {
  const w = world({ send: 'held' }), s = await open(w); await toCheck(s); await pay(s.page).click(); await s.page.getByText('is on its way').first().waitFor()
  w.pool.length = 0; outrun(w); w.taken = true
  await note(s.page).filter({ hasText: `Somebody else was faster and has just bought Zodiac Aries #4. ${NOTHING} Press the button again for the next copy.` }).waitFor(); assert.deepEqual(await s.kept(), [])
  w.taken = false; w.send = 'ok'; await toCheck(s); assert.match(await s.text(), /Zodiac Aries #5/i); await s.close()
})
await check('another sign chosen while the wallet was open: what became of the first is still said, and of which it is', async () => {
  const w = world(), s = await open(w); await signing(s); await choose(s.page, 'virgo'); w.round += 190; await approve(s.page)
  await note(s.page).filter({ hasText: `Your purchase of Aries: Approving took too long` }).waitFor(); await pause(500); assert.equal(await note(s.page).count(), 1); assert.equal(w.bought.length, 0); await s.close()
})
await check('gone back and approved both: beside a purchase that is on its way nothing says that nothing was paid', async () => {
  const w = world({ send: 'held' }), s = await open(w); await signing(s); await button(s.page, 'Go back').click(); await toCheck(s); await pay(s.page).click(); await eventually(async () => (await s.signed()).length === 2)
  await approve(s.page, 0); await note(s.page).filter({ hasText: 'Nothing was paid for that one.' }).waitFor(); await approve(s.page, 1); await s.page.getByText('is on its way').first().waitFor(); assert.equal(await note(s.page).count(), 0); await s.close()
})
await check('one refused look isn’t “switched off”: the page goes on asking; and a sign is known however it is written', async () => {
  const w = world(), s = await open(w); await buy(s.page).waitFor(); w.refuseLook = 1; await s.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await s.page.getByText('The shop isn’t answering just now').first().waitFor(); assert.equal(await s.page.getByText('switched off').count(), 0); await s.page.getByText('The shop isn’t answering just now').first().waitFor({ state: 'detached' })
  await s.page.evaluate(() => { location.hash = '#/zodiac/Leo' }); await s.page.getByRole('heading', { level: 1, name: titleOf('leo') }).waitFor(); await s.close()
})
await check('a server that asks for anything else never gets a wallet to open: another price, receiver, copy or network, a bad signature, or nonsense', async () => {
  const lies = { 'more ALGO': o => ({ ...o, algoMicro: 30_000_000 }), 'somebody else is paid': o => ({ ...o, payTo: other }), 'another sign': o => ({ ...o, sign: 'leo', title: titleOf('leo') }), 'another copy': o => ({ ...o, copy: 5, name: 'Zodiac Aries #5' }), 'another network': o => ({ ...o, network: 'testnet' }), 'a high fee': o => ({ ...o, fee: 1_000_000 }),
    'another signature': o => ({ ...o, signed: o.signed.replace(/^(.{40})(.)/, (_, a, b) => a + (b === 'A' ? 'B' : 'A')) }), 'no signature': o => ({ ...o, signed: 'gqNzaWc' }), 'somebody else’s asset': o => ({ ...o, issuer: other }), nothing: () => ({}) }
  for (const [what, forge] of Object.entries(lies)) {
    const s = await open(world({ forge })); await buy(s.page).click(); await note(s.page).filter({ hasText: NOTHING }).waitFor()
    assert.match(await note(s.page).innerText(), what === 'another signature' ? /^That couldn’t be finished just now\./ : /isn’t what this page sells .*Reload the page and try again\./, what); assert.equal(await pay(s.page).count(), 0, what); await untouched(s, what); await s.close()
  }
  for (const asset of [{ creator: other }, { total: 2 }, { freeze: other }, { clawback: other }, { name: 'Zodiac Aries #9' }, { url: 'https://cozmc.example/api/zodiac-meta/901#arc3' }]) { const s = await open(world({ asset })); await buy(s.page).click(); await note(s.page).filter({ hasText: 'isn’t what this page sells' }).waitFor(); await untouched(s, JSON.stringify(asset)); await s.close() }
  const odd = await open(world()); await odd.page.route('**/api/zodiac-mint', r => r.request().method() === 'POST' ? r.fulfill({ json: { hello: 1 } }) : r.fallback()); await buy(odd.page).click(); await note(odd.page).filter({ hasText: `The shop’s answer can’t be read. Reload the page and try again. ${NOTHING}` }).waitFor(); await untouched(odd); await odd.close()
})
await check('every refusal of the shop has its own sentence, on a phone’s screen where the buyer is looking, and says that nothing was paid: when the copy is asked for, and at the last check', async () => {
  const said = {
    sign_unknown: [400, /This artwork isn’t for sale\./], already_yours: [409, /This wallet has bought its copy of this artwork already\. Each wallet can buy one of each sign\./], sold_out: [409, /All 100 copies of this artwork are sold\. You can choose another sign\./],
    not_open: [409, /The sale isn’t open yet\./], daily_cap_reached: [429, /Today’s copies are all sold\. The next ones can be bought tomorrow, from 00:00 UTC on\./], issuer_low: [503, /waiting for a top-up/],
    temporarily_unavailable: [503, /The shop can’t reach the network just now\. Try again in a moment\./], offer_missing: [404, /The shop doesn’t know this offer any more\. Press the button again for a new one\./], own_wallet: [403, /This wallet belongs to the sale itself, so it can’t buy a copy\./], not_enough_funds: [402, /This wallet doesn’t have what a copy takes: 20\.102 ALGO free \(20 ALGO to pay, the rest for network fees and what is held back for the NFT\)\./],
    paused: [503, /The sale isn’t open right now\./], disabled: [404, /The sale is switched off right now\./], something_new: [500, /The shop or the network didn’t answer\. Try again in a moment\./],
  }
  for (const [error, [status, words, more = {}]] of Object.entries(said)) for (const when of ['asked', 'last check']) {
    const w = world(), s = await open(w, { viewport: PHONE }), refuse = () => { w.error = () => [error, status, more] }
    if (when === 'asked') { await buy(s.page).waitFor(); refuse(); await buy(s.page).click() } else { await toCheck(s); refuse(); await pay(s.page).click() }
    await note(s.page).filter({ hasText: words }).filter({ hasText: NOTHING }).waitFor(); await onScreen(s.page, note(s.page), `${error}, ${when}`); assert.equal(await pay(s.page).count(), 0, `${error}, ${when}`); await untouched(s, error); w.error = null; await toCheck(s); await s.close()
  }
  // where the shop as it is now says the same, the reason stands there once
  const w = world(), s = await open(w); await buy(s.page).waitFor(); w.paused = true; await buy(s.page).click(); await s.panel.getByText('The sale isn’t open right now. This page shows it by itself as soon as it is.').waitFor(); assert.equal((await note(s.page).innerText()).trim(), NOTHING); assert.equal((await s.text()).match(/isn’t open right now/g).length, 1); await s.close()
  // what the shop has offered before the pause still goes through
  const p = world(), t = await open(p); await toCheck(t); p.paused = true; await pay(t.page).click(); await yours(t.page).waitFor(); await t.close()
})

/* ---------------- buying ---------------- */

await check('the whole way by keyboard: buy, check every detail, pay, on its way, yours; two of three signed, kept before it is sent', async () => {
  const w = world({ send: 'held', bought: [bought('leo', 17)] }), s = await open(w), { page } = s
  await buy(page).focus(); await page.keyboard.press('Enter'); await title(page, 'Check before you pay').waitFor(); assert.ok(await hasKeyboard(title(page, 'Check before you pay')), 'the keyboard is taken to the details'); assert.deepEqual(await s.signed(), [], 'the wallet hasn’t been asked yet')
  assert.match((await s.panel.locator('.zs-copy').innerText()).replace(/\s+/g, ' '), /^Zodiac Aries #4 “The Pathfinder”, Aries Copy 4 of 100$/i); await s.panel.getByText(`The NFT’s own details name “${TERMS.credit}” as the artist.`).waitFor()
  const lines = await page.locator('.zs-details > div').evaluateAll(all => all.map(d => d.innerText.replace(/\s+/g, ' ').trim())); assert.equal(lines.length, 5)
  assert.match(lines[0], new RegExp(`^You pay 20 ALGO once, to COZMC’s team wallet: ${TERMS.payTo}$`, 'i')); assert.match(lines[1], /^Network fees 0\.002 ALGO for your two steps: you accept the NFT, and you pay\.$/i)
  assert.match(lines[2], /^Held back 0\.1 ALGO of your balance while you keep the NFT\. It comes back once the NFT has left your wallet and is removed from its list \(“opt out”\)\.$/i)
  // (a time of day: it stays true however long the details lie there)
  assert.match(lines[4], /^All or nothing The NFT comes to your wallet in the same step as the payment: either both happen, or neither does\. Afterwards neither can be undone\.$/i)
  const until = /^Good until about (\d+):(\d\d).([AP]M) The first payment for this copy gets it\. If somebody else is faster, yours doesn’t go through and you pay nothing\.$/i.exec(lines[3]), now = new Date(), end = until && new Date(now).setHours(until[1] % 12 + (/p/i.test(until[3]) ? 12 : 0), +until[2], 0, 0)
  assert.ok(until, lines[3]); assert.ok(Math.abs(((end - now) / 60_000 + 1440) % 1440 - 9.3) < 2, `about nine minutes from now: ${lines[3]}`)
  while (!await hasKeyboard(pay(page))) await page.keyboard.press('Tab')
  await page.evaluate(() => { window.__sign = async () => { window.__keptWhenAsked = Object.keys(localStorage).filter(k => k.startsWith('cozmc-zodiac-offer:')) } }); await page.keyboard.press('Enter')
  await s.panel.getByText('Your purchase of Zodiac Aries #4 is on its way.').waitFor(); await nothingToPayWith(page, 'on its way'); assert.ok(await hasKeyboard(title(page, 'On its way'))); assert.deepEqual(await page.evaluate(() => window.__keptWhenAsked), [], 'not before it is signed')
  // the group: exactly three, and the wallet signs two of them: it accepts the copy, and pays once
  const [{ which, txns }] = await s.signed(), is = t => [t.type, t.sender, t.to, t.amount, t.asset, t.note, t.close, t.rekey, t.fee, t.group]; assert.deepEqual(which, [0, 1]); const { group } = txns[0]; assert.ok(group)
  assert.deepEqual(txns.map(is), [['axfer', wallet, wallet, '0', 9901, '', '', '', 1000, group], ['pay', wallet, TERMS.payTo, String(PRICE), null, 'cozmc:zodiac:v1:pay:aries-1', '', '', 1000, group], ['axfer', issuer, wallet, '1', 9901, 'cozmc:zodiac:v1:sale:aries-1', '', '', 1000, group]])
  // in this browser, and with the node: once each
  assert.equal(w.sent.length, 1); assert.deepEqual(w.sent[0].map(t => t.txID()), txns.map(t => t.id)); const mine = await page.evaluate(() => JSON.parse(localStorage.getItem('cozmc-zodiac-offer:aries-1'))); assert.deepEqual([mine.txid, mine.lastValid, mine.wallet, mine.net, mine.serial, mine.assetId], [txns[1].id, 1200, wallet, 'mainnet', 901, 9901])
  await eventually(() => w.posts.filter(p => p.ref).length >= 4); assert.ok(w.posts.filter(p => p.ref).every(p => JSON.stringify(p) === '{"ref":"aries-1"}')); await nothingToPayWith(page, 'still'); land(w); await yours(page).waitFor()
  assert.ok(await hasKeyboard(yours(page))); assert.deepEqual(await s.kept(), []); assert.equal((await s.signed()).length, 1); assert.doesNotMatch(await s.text(), /nothing was paid/i)
  assert.deepEqual(await s.panel.locator('.zs-box--yours a').evaluateAll(all => all.map(a => [a.textContent, a.getAttribute('href')])), [['Try it in the Holo Studio', '#/holo-studio?artwork=bex-v31-aries'], ['See the NFT on the explorer', 'https://allo.info/asset/9901'], ['See the payment', `https://allo.info/tx/${txns[1].id}`], ['Zodiac Leo #17', 'https://allo.info/asset/8017']])
  // counted at once; and another sign can be bought, but not this one again
  await page.locator('.zs-progress').getByText('146 of 1,200 sold').waitFor(); await page.locator('.zs-signs a:has(.is-yours)', { hasText: 'Aries' }).waitFor(); w.algo = 45_000_000; w.send = 'ok'; await choose(page, 'virgo'); await toCheck(s); await pay(page).click(); await yours(page, 'Zodiac Virgo #1').waitFor()
  await choose(page, 'aries'); await s.panel.getByText('This wallet has bought its copy of this artwork').waitFor(); await nothingToPayWith(page); assert.equal(w.sent.length, 2); await s.close()
})
await check('what comes next is on the screen each time, and never under the site’s own header; on a small phone and on a computer', async () => {
  for (const viewport of [{ width: 320, height: 568 }, PHONE, { width: 1280, height: 720 }]) {
    const w = world({ send: 'held' }), s = await open(w, { viewport }), at = async name => { await title(s.page, name).waitFor(); await pause(200); await onScreen(s.page, title(s.page, name), `${name} at ${viewport.width}`); assert.ok((await title(s.page, name).boundingBox()).y >= 80, `${name} at ${viewport.width}: under the header`) }   // (html's scroll-padding-top keeps 90)
    await buy(s.page).scrollIntoViewIfNeeded(); await toCheck(s); await at('Check before you pay'); await pay(s.page).scrollIntoViewIfNeeded(); await pay(s.page).click(); await at('On its way'); await eventually(() => w.sent.length === 1); land(w); await at('Zodiac Aries #4 is yours'); await s.close()
  }
})
await check('cancelled in the wallet, or its window blocked by the browser: nothing is sent or kept, and the details stay', async () => {
  const w = world(), s = await open(w, { sign: 'reject', viewport: PHONE }); await toCheck(s); await pay(s.page).click(); await note(s.page).filter({ hasText: `You cancelled in your wallet, so nothing was sent. ${NOTHING}` }).waitFor(); await onScreen(s.page, note(s.page), 'cancelled'); assert.deepEqual([w.sent.length, await s.kept(), await pay(s.page).isEnabled()], [0, [], true])
  await s.page.evaluate(() => { window.__sign = 'blocked' }); await pay(s.page).click(); await note(s.page).filter({ hasText: `Your browser blocked the wallet’s window, so nothing was sent. Allow pop-ups for this site and press the button again. ${NOTHING}` }).waitFor()
  await s.page.evaluate(() => { window.__sign = 'ok' }); await pay(s.page).click(); await yours(s.page).waitFor(); assert.equal(w.sent.length, 1); await s.close()
})
const LATE = `An earlier request that you approved in your wallet wasn’t sent, because you had left the page that asked for it. Nothing was paid for that one.`
await check('a wallet that never answers: what to do stands there, and one can go back and buy as usual; what is approved for the one that was left isn’t sent, and that is said', async () => {
  const w = world(), s = await open(w, { viewport: PHONE }), { page } = s; await signing(s); await onScreen(page, s.panel.getByText('Nothing is sent until you approve it in your wallet. If it doesn’t open, go back and try again.'), 'what to do')
  await button(page, 'Go back').focus(); await page.keyboard.press('Enter'); await buy(page).waitFor(); assert.ok(await hasKeyboard(title(page, 'Buy a copy')), 'the keyboard goes along'); assert.deepEqual([w.sent.length, await s.kept()], [0, []])
  // asked again: the same purchase. The first answer comes in the middle of it, and only the second one is sent
  await toCheck(s); assert.equal(w.offers.length, 1); await pay(page).click(); await eventually(async () => (await s.signed()).length === 2); await approve(page, 0); await s.panel.getByText(LATE).waitFor(); assert.deepEqual([w.sent.length, await s.kept()], [0, []]); await approve(page, 1); await yours(page).waitFor(); assert.equal(w.sent.length, 1); await s.close()
})
await check('approved after the wallet was switched away and back: nothing is sent for a panel that has gone, and the one now shown says so; then it can be bought as usual', async () => {
  const w = world(), s = await open(w); await signing(s); await switchTo(s.page, other); await button(s.page, 'Verify wallet').waitFor(); await switchTo(s.page, wallet); await buy(s.page).waitFor(); await approve(s.page); await s.panel.getByText(LATE).waitFor(); assert.deepEqual([w.sent.length, await s.kept()], [0, []])
  await s.page.evaluate(() => { window.__sign = 'ok' }); await toCheck(s); assert.equal(await s.panel.getByText(LATE).count(), 0); await pay(s.page).click(); await yours(s.page).waitFor(); assert.equal(w.sent.length, 1); await s.close()
})
await check('the wallet is switched while the copy is being got, looked at or signed for: neither the old account nor the new one is asked for anything more', async () => {
  const w = world({ making: 1000 }), s = await open(w); await buy(s.page).click(); await s.panel.getByText('is being made for you').waitFor(); await switchTo(s.page, other); await button(s.page, 'Verify wallet').waitFor(); const n = w.posts.length; await pause(900); assert.ok(w.posts.length <= n + 1); await untouched(s); await s.close()
  // the account has changed, and this panel is the first to notice
  const v = world(), t = await open(v); await toCheck(t); await t.page.evaluate(who => { window.__wallet = who }, other); await pay(t.page).click(); await pause(800); assert.deepEqual([await t.signed(), v.sent.length], [[], 0]); assert.ok(!v.asWallet.includes(other), 'and the shop is never asked as an account that isn’t verified'); await t.context.close()
  // while the last check is on its way
  const x = world(), u = await open(x); await toCheck(u); let release; x.wait = { on: /^POST \/api\/zodiac-mint/, until: new Promise(go => { release = go }) }; await pay(u.page).click(); await switchTo(u.page, other); await button(u.page, 'Verify wallet').waitFor(); release(); x.wait = null; await pause(700); assert.deepEqual([await u.signed(), x.sent.length], [[], 0]); await u.close()
})
await check('the page is reloaded while the wallet is asked, as phones do with one that was left for the wallet’s app: it says that nothing was sent, on the screen, until something is pressed', async () => {
  const said = s => s.panel.getByText(`An earlier request to your wallet wasn’t sent, even if you approved it, because this page was reloaded meanwhile. Nothing was paid for that one.`)
  for (const approved of [false, true]) {
    const w = world(), s = await open(w, { viewport: PHONE }); await signing(s)
    if (approved) { w.hang = /^POST \/api\/zodiac-mint/; const last = s.page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/zodiac-mint')); await approve(s.page); await last }   // in the middle of the last check
    await s.page.reload(); w.hang = null; await buy(s.page).waitFor(); await said(s).waitFor(); await pause(400); await onScreen(s.page, said(s), `reloaded, approved ${approved}`); assert.deepEqual([w.sent.length, await s.kept()], [0, []])
    await toCheck(s); assert.equal(await said(s).count(), 0); await pay(s.page).click(); await yours(s.page).waitFor(); await s.page.reload(); await s.panel.getByText('This wallet has bought its copy').waitFor(); await pause(300); assert.equal(await said(s).count(), 0); assert.equal(w.sent.length, 1); await s.close()
  }
})
await check('a browser that can’t keep a record, or silently drops it: found out before the wallet is asked, or before anything is sent', async () => {
  for (const [drops, words, asked] of [['', 'This browser won’t let the page keep a record of your purchase.', 0], ['probe', 'This browser wouldn’t keep a record of your purchase, so it wasn’t sent.', 1]]) {
    const w = world(), s = await open(w, { init: `{ const real = Storage.prototype.setItem; Storage.prototype.setItem = function (k, v) { if (!k.startsWith('cozmc-zodiac-offer:') || (${JSON.stringify(drops)} && k.endsWith(${JSON.stringify(drops)}))) real.call(this, k, v) } }` })
    await toCheck(s); await pay(s.page).click(); await note(s.page).filter({ hasText: words }).filter({ hasText: NOTHING }).waitFor(); assert.deepEqual([(await s.signed()).length, w.sent.length], [asked, 0]); await s.close()
  }
})
await check('a wallet that signs anything else than was asked: nothing is sent; one that leaves out the place of the third is fine', async () => {
  for (const sign of ['altered', 'fewer', 'swapped']) { const w = world(), s = await open(w, { sign }); await toCheck(s); await pay(s.page).click(); await note(s.page).filter({ hasText: `Your wallet didn’t sign exactly what was asked, so nothing was sent. ${NOTHING}` }).waitFor(); assert.deepEqual([(await s.signed()).length, w.sent.length, await s.kept()], [1, 0, []], sign); await s.close() }
  const t = await open(world(), { sign: 'short' }); await toCheck(t); await pay(t.page).click(); await yours(t.page).waitFor(); await t.close()
})
await check('an account that turns out to be quantum: nothing is sent at the ordinary fee, and the details made with it are gone; the server is told, and the next try has the Falcon fee', async () => {
  const w = world(), s = await open(w, { sign: 'falcon', viewport: PHONE }); await toCheck(s); await pay(s.page).click(); await note(s.page).filter({ hasText: `Quantum account: each transaction needs a 0.003 ALGO network fee. Nothing was sent. Try again to sign with that fee. ${NOTHING}` }).waitFor(); await onScreen(s.page, note(s.page), 'why'); assert.deepEqual([w.sent.length, await s.kept(), await pay(s.page).count()], [0, [], 0], 'the old details can’t be paid with')
  await toCheck(s); assert.deepEqual(w.posts.at(-1), { sign: 'aries', quantum: true }); assert.match(await s.panel.locator('.zs-details').innerText(), /0\.006 ALGO.*This is a quantum account: the network charges three times the usual fee/s)
  await pay(s.page).click(); await yours(s.page).waitFor(); assert.deepEqual((await s.signed()).map(r => r.txns.map(t => t.fee)), [[1000, 1000, 1000], [3000, 3000, 1000]]); assert.equal(w.sent.length, 1); await s.close()
})
await check('signed, but with too few rounds left, or the shop can’t be asked again, or says that the offer is over, or the sign-in has ended: nothing is sent, and it says so', async () => {
  const cases = { late: [(w, asked) => { w.round = asked.lastValid - 19 }, 'Approving took too long, so nothing was sent. To have your wallet asked again, press the button again.'], 'no answer': [w => { w.shop = 'down' }, 'The shop or the network didn’t answer. Try again in a moment.'], over: [w => { w.offers[0].status = 'over' }, 'The offer ended while your wallet was open, so nothing was sent.'],
    gone: [w => { w.offers.length = 0 }, 'The shop doesn’t know this offer any more.'], 'signed out': [w => { w.session = null }, 'Your sign-in ended while your wallet was open, so what you approved wasn’t sent.'] }
  for (const [why, [change, words]] of Object.entries(cases)) { const w = world(), s = await open(w); await signing(s); const [{ txns: [asked] }] = await s.signed(); change(w, asked); await approve(s.page); await note(s.page).filter({ hasText: words }).filter({ hasText: NOTHING }).first().waitFor(); assert.deepEqual([w.sent.length, await s.kept()], [0, []], why); await s.close() }
  // with twenty it is good enough; and before the wallet is asked, an ended sign-in says to verify again
  const w = world(), s = await open(w); await signing(s); w.round = (await s.signed())[0].txns[0].lastValid - 20; await approve(s.page); await yours(s.page).waitFor(); await s.close()
  const v = world(), t = await open(v, { init: 'window.__signIn = true' }); await buy(t.page).waitFor(); v.signedIn = false; await buy(t.page).click(); await note(t.page).filter({ hasText: `Your sign-in has ended. Verify your wallet again. ${NOTHING}` }).waitFor(); await button(t.page, 'Verify wallet').click(); await buy(t.page).waitFor(); assert.equal(await note(t.page).count(), 0); await t.close()
})
await check('the network refuses what was sent: said at once, nothing is left on its way, and why is found out at the next try', async () => {
  const w = world(), s = await open(w); await signing(s); w.algo = 5; await approve(s.page); await note(s.page).filter({ hasText: `The network refused the purchase. ${NOTHING}` }).waitFor(); assert.deepEqual([w.sent.length, await s.kept(), w.bought.length], [1, [], 0]); await s.panel.getByText('and this wallet has 0.000005 ALGO free.').waitFor(); await s.close()
  // the ALGO went between the shop's look and the node's
  const v = world(), t = await open(v); await toCheck(t); await button(t.page, 'Go back').click(); v.algo = 5; await buy(t.page).click(); await note(t.page).filter({ hasText: `This wallet needs about 20.102 ALGO free for this. ${NOTHING}` }).waitFor(); await untouched(t); await t.close()
})
await check('another sign is chosen while the copy is being made, looked at or paid for: the page buys what it shows, keeps showing what the wallet was asked for, and says nothing of one about the other', async () => {
  const w = world({ making: 3 }), s = await open(w, { at: 'leo' }); await buy(s.page).click(); await s.panel.getByText('is being made for you').waitFor(); await choose(s.page, 'aries'); await buy(s.page).waitFor(); await pause(500); assert.equal(await pay(s.page).count(), 0)
  await toCheck(s); assert.match(await s.panel.locator('.zs-copy').innerText(), /The Pathfinder/); await choose(s.page, 'leo'); await buy(s.page).waitFor(); assert.equal(await pay(s.page).count(), 0, 'the details of another copy are gone'); await untouched(s); await s.close()
  const v = world(), t = await open(v, { at: 'leo' }); await signing(t); await choose(t.page, 'aries'); await title(t.page, 'The Pathfinder').waitFor(); await pause(300); assert.match(await t.panel.locator('.zs-copy').innerText(), /The Radiant Heart/); assert.equal(await buy(t.page).count(), 0); await approve(t.page); await yours(t.page, 'Zodiac Leo #42').waitFor(); await pause(500); assert.match(await t.text(), /The Radiant Heart/); await t.close()
  // a refusal of one sign isn't said of another
  const x = world({ error: body => body.sign === 'leo' ? ['issuer_low', 503, {}] : null }), u = await open(x, { at: 'leo' }); await buy(u.page).click(); await note(u.page).filter({ hasText: 'waiting for a top-up' }).waitFor(); await choose(u.page, 'aries'); await eventually(async () => await note(u.page).count() === 0); await toCheck(u); await u.close()
  let go; const y = world({ error: body => body.sign === 'leo' ? ['issuer_low', 503, {}] : null, wait: { on: /^POST \/api\/zodiac-mint/, until: new Promise(r => { go = r }) } }), z = await open(y, { at: 'leo' }), asked = z.page.waitForRequest(r => r.method() === 'POST' && r.url().endsWith('/api/zodiac-mint')); await buy(z.page).click(); await asked; await choose(z.page, 'aries'); y.wait = null; go(); await buy(z.page).waitFor(); await pause(500); assert.equal(await note(z.page).count(), 0); await z.close()
})

/* ---------------- on its way ---------------- */

await check('the moment after paying is calm: it is being sent, then on its way. That it may be on its way, and not to pay again, is said where the page can’t know: no answer, no word for a while, after a reload, in another tab', async () => {
  const calm = s => s.panel.locator('.zs-sent--calm'), only = async (s, why) => { await s.panel.getByText('Your purchase of Zodiac Aries #4 may be on its way; don’t pay again.').waitFor(); assert.equal(await calm(s).count(), 0, why); await nothingToPayWith(s.page, why) }
  const w = world({ send: 'held' }), s = await open(w); await toCheck(s); await pay(s.page).click(); await calm(s).getByText('Your purchase of Zodiac Aries #4 is on its way.').waitFor(); assert.doesNotMatch(await s.text(), /pay again/i); await nothingToPayWith(s.page, 'the node has it')
  const two = await open(w, { context: s.context, at: 'virgo' }); await only(two, 'another tab, another sign'); await only(s, 'no word for a while'); await s.page.reload(); await only(s, 'after a reload'); land(w); await yours(s.page).waitFor(); await yours(two.page).waitFor(); assert.deepEqual(await s.kept(), []); assert.equal(w.sent.length, 1); await s.close()
  const h = world({ hang: /^POST \/v2\/transactions$/ }), t = await open(h); await toCheck(t); await pay(t.page).click(); await calm(t).getByText('Your purchase of Zodiac Aries #4 is being sent.').waitFor(); await only(t, 'it still hasn’t answered'); await t.close()
})
await check('no answer from the node: if it went through, it is yours; if it never arrived, it is waited for until the offer’s window has closed, and only then said that nothing was paid', async () => {
  const v = world({ send: 'lost' }), t = await open(v); await toCheck(t); await pay(t.page).click(); await yours(t.page).waitFor(); assert.equal((await t.signed()).length, 1); await t.close()
  const w = world({ send: 'dropped' }), s = await open(w, { viewport: PHONE }); await toCheck(s); await pay(s.page).click(); await s.panel.getByText(ON_ITS_WAY).waitFor(); w.round = 1200; await pause(1200); assert.match(await s.text(), ON_ITS_WAY); await nothingToPayWith(s.page, 'its last round isn’t over'); assert.equal((await s.kept()).length, 1)
  w.round = 1201; await note(s.page).filter({ hasText: `Your purchase of Zodiac Aries #4 didn’t go through. ${NOTHING} You can start again.` }).waitFor(); await onScreen(s.page, note(s.page), 'over'); assert.deepEqual(await s.kept(), []); assert.doesNotMatch(await s.text(), ON_ITS_WAY); w.send = 'ok'; await toCheck(s); await pay(s.page).click(); await yours(s.page).waitFor(); assert.equal((await s.signed()).length, 2); await s.close()
})
await check('what became of a purchase only the network says: it is let go only when its window has closed and an indexer that has read past it doesn’t have it; whatever the shop claims, never “yours” for one that didn’t go through', async () => {
  const mine = record(), lost = { error: body => body.ref ? ['offer_missing', 404] : null }
  for (const [why, over] of Object.entries({ 'still in its window': { round: 1200 }, 'the indexer fails': { round: 5000, indexer: { status: 500, behind: 0 } }, 'the indexer is behind': { round: 5000, indexer: { status: 200, behind: 3801 } }, 'no node': { round: 5000, chainDown: /-api/ }, 'the shop is silent, too': { round: 1100, shop: 'down' } })) {
    const s = await open(world({ ...lost, ...over }), { stored: [mine] }); await s.panel.getByText(ON_ITS_WAY).waitFor(); if (over.indexer) await eventually(() => s.w.asked.filter(x => x.startsWith('idx ')).length > 1); await pause(900); assert.match(await s.text(), ON_ITS_WAY, why); await nothingToPayWith(s.page, why); assert.equal((await s.kept()).length, 1); await s.close()
  }
  for (const round of [1012, 5000]) { const has = world({ ...lost, round }); has.ledger.set(mine.txid, 1010); const h = await open(has, { stored: [mine] }); await yours(h.page).waitFor(); assert.deepEqual(await h.kept(), [], round < 2000 ? 'the node has it' : 'the indexer has it'); await h.close() }
  const w = world({ ...lost, round: 5000 }), s = await open(w, { stored: [mine] }); await note(s.page).filter({ hasText: `Your purchase of Zodiac Aries #4 didn’t go through. ${NOTHING}` }).waitFor(); assert.ok(w.posts.some(p => p.ref === 'aries-1'), 'the shop was asked first'); assert.deepEqual(await s.kept(), []); await s.close()
  // it still waits in the node, and the shop calls it over; nothing was signed, and the shop calls it sold
  const h = world({ send: 'held' }), t = await open(h); h.says = () => h.sent.length && 'over'; await toCheck(t); await pay(t.page).click(); await t.panel.getByText(ON_ITS_WAY).waitFor(); await pause(1200); await nothingToPayWith(t.page, 'it waits in the node'); land(h); await yours(t.page).waitFor(); await t.close()
  const n = world({ says: () => 'sold' }), u = await open(n); await toCheck(u); await pay(u.page).click(); await u.panel.getByText(ON_ITS_WAY).waitFor(); await pause(1200); assert.doesNotMatch(await u.text(), /is yours/i); n.round = 1201; await note(u.page).filter({ hasText: `didn’t go through. ${NOTHING}` }).waitFor(); await untouched(u); await u.close()
})
await check('on its way, and paused, signed out, no wallet, another wallet, the sale off or silent: each one says so, and what to do; with the wallet connected later it is found out', async () => {
  for (const [why, over, options, words] of [['paused', { paused: true }, {}, ON_ITS_WAY], ['signed out', { session: null }, {}, 'Verify your wallet to see what became of it.'], ['no wallet', {}, { connected: null }, /Connect the wallet you bought it with \(.{3,}…\w{4}\) to see what became of it\./], ['off', { shop: 'off' }, {}, 'The shop isn’t answering right now.'], ['silent', { shop: 'down' }, {}, 'The shop isn’t answering right now.']]) {
    const s = await open(world(over), { stored: [record()], ...options }); await s.panel.getByText(ON_ITS_WAY).waitFor(); await s.panel.getByText(words).first().waitFor(); await nothingToPayWith(s.page, why); await s.close()
  }
  const theirs = await open(world(), { stored: [record({ wallet: other })] }); await buy(theirs.page).waitFor(); assert.doesNotMatch(await theirs.text(), ON_ITS_WAY, 'another wallet’s is not this one’s business'); await pause(500); assert.ok(!theirs.w.posts.some(p => p.ref)); await theirs.close()
  const w = world({ send: 'held' }), s = await open(w); await toCheck(s); await pay(s.page).click(); await s.panel.getByText(ON_ITS_WAY).waitFor(); await switchTo(s.page, null); await s.panel.getByText('Connect the wallet you bought it with').waitFor(); await eventually(() => w.sent.length === 1); land(w); await switchTo(s.page, wallet); await yours(s.page).waitFor(); await s.close()
})
await check('two tabs, or two devices: one buys while the other waits for the wallet, shows the details, or slept; nothing is sent twice, and it says so', async () => {
  const w = world(), s = await open(w), two = await open(w, { context: s.context }); await signing(s); await toCheck(two); await pay(two.page).click(); await yours(two.page).waitFor(); await approve(s.page); await yours(s.page).waitFor()
  await s.panel.getByText('This copy was bought from another tab or device while your wallet was open, so what you approved here wasn’t sent.').waitFor(); assert.doesNotMatch(await s.text(), /nothing was paid/i); assert.equal(w.sent.length, 1); await s.close()
  // the details lie open in the other tab: they close
  const x = world({ send: 'held' }), a = await open(x), b = await open(x, { context: a.context }); await toCheck(b); await toCheck(a); await pay(a.page).click(); await b.panel.getByText(ON_ITS_WAY).waitFor(); await nothingToPayWith(b.page); await eventually(() => x.sent.length === 1); land(x); await yours(a.page).waitFor(); await yours(b.page).waitFor(); assert.deepEqual([(await b.signed()).length, x.sent.length], [0, 1]); await a.close()
  // on another device: found at the last check, or before a copy is asked for
  const v = world(), t = await open(v); await toCheck(t); const o = v.offers[0]; for (const id of [o.payTxid, o.sendTxid]) v.ledger.set(id, 1005); v.round = 1006; await pay(t.page).click(); await yours(t.page).waitFor(); assert.deepEqual([(await t.signed()).length, v.sent.length], [0, 0]); await t.close()
  const y = world(), u = await open(y); await buy(u.page).waitFor(); await pause(300); y.bought.push(bought('aries', 4)); await buy(u.page).click(); await yours(u.page).waitFor(); await u.panel.getByText('This wallet had bought it already, and nothing more was paid now.').waitFor(); assert.deepEqual(y.posts, []); await untouched(u); await u.close()
  // the network has it already, and the shop hasn't seen it: never offered again
  const q = world(), r = await open(q); await toCheck(r); await button(r.page, 'Go back').click(); const p = q.offers[0]; q.error = body => { if (body.ref) p.status = 'open'; return null }; q.ledger.set(p.payTxid, 1005); q.claims = z => ({ ...z, mine: [] }); q.ledger.set('x', 1); await buy(r.page).click(); await yours(r.page).waitFor(); assert.equal(await pay(r.page).count(), 0); assert.deepEqual([await r.signed(), q.sent.length], [[], 0]); await r.close()
})
await check('a request that is never answered counts as unanswered after a while: the page goes on, and nothing is sent on its account', async () => {
  const POST = /^POST \/api\/zodiac-mint$/, silence = `The shop or the network didn’t answer. Try again in a moment. ${NOTHING}`
  const cases = {
    'the first look': async () => { const w = world({ hang: /^GET \/api\/zodiac-mint$/ }), s = await open(w); await s.panel.getByText('isn’t answering just now').waitFor(); w.hang = null; await buy(s.page).waitFor(); return s },
    'the copy': async () => { const w = world(), s = await open(w); await buy(s.page).waitFor(); w.hang = POST; await buy(s.page).click(); await note(s.page).filter({ hasText: silence }).waitFor(); w.hang = null; await toCheck(s); return s },
    'the network, before the details': async () => { const w = world(), s = await open(w); await buy(s.page).waitFor(); w.hang = /simulate/; await buy(s.page).click(); await note(s.page).filter({ hasText: silence }).waitFor(); return s },
    ...Object.fromEntries([['the shop, once signed', POST], ['the network, once signed', /^GET \/v2\/status$/]].map(([why, hang]) => [why, async () => { const w = world(), s = await open(w); await signing(s); w.hang = hang; await approve(s.page); await note(s.page).filter({ hasText: silence }).waitFor(); assert.deepEqual(await s.kept(), []); return s }])),
    sending: async () => { const w = world({ hang: /^POST \/v2\/transactions$/ }), s = await open(w); await toCheck(s); await pay(s.page).click(); await s.panel.getByText(ON_ITS_WAY).waitFor(); await pause(1800); await nothingToPayWith(s.page, 'it may have arrived'); assert.equal((await s.kept()).length, 1); return s },
  }
  for (const [why, run] of Object.entries(cases)) try { const s = await run(); assert.equal(s.w.sent.length, 0); await s.close() } catch (e) { e.stack = `${why}: ${e.stack}`; throw e }
})
await check('a page that was open while the site was updated can’t load the part that builds a purchase any more: it says to reload, not to try again', async () => {
  const s = await open(world()); await buy(s.page).waitFor(); await pause(500); await s.page.route(url => url.origin === origin && url.pathname.endsWith('.js'), r => r.fulfill({ status: 404, contentType: 'text/html', body: 'gone' })); await buy(s.page).click(); await note(s.page).filter({ hasText: `A part of this page couldn’t be loaded. Reload the page and try again. ${NOTHING}` }).waitFor(); await untouched(s); await s.context.close()
})

/* ---------------- the gallery, and how it looks ---------------- */

// (that the real build has no word of the sale without the switch: tests/gallery.browser.mjs)
await check('the gallery: each Zodiac artwork leads to its sale, from its card and from its larger view; without the switch it has no such link', async () => {
  const s = await open(world(), { show: 'gallery' }), links = s.page.locator('.gal-grid a'); await s.page.locator('.gal-tile').first().waitFor()
  assert.deepEqual(await links.evaluateAll(all => all.map(a => a.getAttribute('href'))), SIGNS.map(x => `#/zodiac/${x}`)); assert.equal((await links.first().textContent()), 'Buy a copy · 20 ALGO: The Pathfinder, Aries')
  await s.page.locator('[data-artwork="bex-v31-leo"]').click(); const view = s.page.getByRole('dialog'); assert.equal(await view.getByRole('link', { name: /^Buy a copy · 20 ALGO/ }).getAttribute('href'), '#/zodiac/leo'); await view.getByRole('link', { name: 'Try it in the Holo Studio' }).waitFor(); await s.context.close()
  const t = await open(world(), { show: 'plainGallery' }); await t.page.locator('.gal-tile').first().waitFor(); assert.equal(await t.page.locator('.gal-grid a').count(), 0); await t.page.locator('[data-artwork="bex-v31-leo"]').click(); await t.page.getByRole('dialog').getByRole('link', { name: 'Try it in the Holo Studio' }).waitFor(); assert.equal(await t.page.getByRole('link', { name: /Buy/ }).count(), 0); await t.context.close()
})
await check('at 320, 390, 768 and 1280 pixels every state fits, everything to press is large enough for a finger, and axe finds nothing wrong', async () => {
  const states = {
    visitor: { options: { connected: null }, to: s => button(s.page, 'Connect wallet').waitFor() }, verify: { over: { session: null }, to: s => button(s.page, 'Verify wallet').waitFor() }, shop: { to: s => buy(s.page).waitFor() }, 'too little': { over: { algo: 5 }, to: s => s.panel.getByText('Not enough ALGO').waitFor() },
    details: { to: toCheck }, cancelled: { options: { sign: 'reject' }, to: async s => { await toCheck(s); await pay(s.page).click(); await note(s.page).waitFor() } }, 'on its way': { over: { send: 'held' }, to: async s => { await toCheck(s); await pay(s.page).click(); await s.panel.getByText(ON_ITS_WAY).waitFor() } },
    yours: { over: { bought: [bought('leo', 17)] }, to: async s => { await toCheck(s); await pay(s.page).click(); await yours(s.page).waitFor() } }, already: { over: { bought: [bought('aries', 4), bought('leo', 17)] }, to: s => s.panel.getByText('This wallet has bought its copy').waitFor() }, silent: { over: { shop: 'down' }, to: s => s.panel.getByText('isn’t answering').waitFor() },
  }
  for (const [name, { over = {}, options = {}, to }] of Object.entries(states)) {
    const s = await open(world(over), options); await to(s)
    for (const width of [320, 390, 768, 1280]) {
      await s.page.setViewportSize({ width, height: 800 }); await pause(60)
      const [page, widest] = await s.page.evaluate(() => [document.documentElement.scrollWidth, Math.max(...[...document.querySelectorAll('.zsale *')].filter(e => !e.closest('.sr-only, .zs-signs')).map(e => e.getBoundingClientRect().right))]); assert.ok(page <= width && widest <= width, `${name} at ${width}: ${page}, ${widest}`)
      const small = await s.page.evaluate(() => [...document.querySelectorAll('.zsale button:not(.link), .zsale .btn, .zs-signs a')].map(e => [e.innerText, e.getBoundingClientRect()]).filter(([, b]) => b.width < 44 || b.height < 44).map(([t, b]) => `${t}: ${b.width} × ${b.height}`)); assert.deepEqual(small, [], `${name} at ${width}`)
      const cut = await s.page.evaluate(() => [...document.querySelectorAll('.zs-signs span')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.innerText)); assert.deepEqual(cut, [], `names cut off at ${width}`)
      if (width === 320 || width === 1280) { if (!await s.page.evaluate(() => !!window.axe)) await s.page.addScriptTag({ path: axePath }); assert.deepEqual(await s.page.evaluate(async () => (await axe.run('.zsale')).violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))])), [], `${name} at ${width}`) }
    }
    await s.close()
  }
})
await check('on a phone the row of signs shows the chosen one in its middle, and only small pictures are loaded for it', async () => {
  const w = world(), s = await open(w, { at: 'scorpio', viewport: PHONE, scale: 3 }); await buy(s.page).waitFor(); await pause(400)
  const box = await s.page.locator('.zs-signs a[aria-current]').boundingBox(); assert.ok(Math.abs(box.x + box.width / 2 - 195) < 30, JSON.stringify(box)); await choose(s.page, 'sagittarius'); await title(s.page, 'The Wanderer').waitFor(); await pause(400)
  const now = await s.page.locator('.zs-signs a[aria-current]').boundingBox(); assert.ok(Math.abs(now.x + now.width / 2 - 195) < 30, JSON.stringify(now)); assert.ok(w.pictures.filter(p => p.startsWith('/gallery/')).every(p => /-(720|960)\.webp$/.test(p)), w.pictures.join()); await s.close()
})

/* ---------------- pictures, to look at ---------------- */

if (shots) for (const [size, viewport, scale] of [['wide', { width: 1180, height: 900 }, 1], ['phone', { width: 390, height: 844 }, 2]]) {
  const picture = async (name, w, options, go = async () => {}) => { const s = await open(w, { viewport, scale, ...options }); await s.page.locator('.zs-progress').waitFor(); await pause(900); await go(s); await pause(400); await shot(s.page, `${name}-${size}`); await s.context.close() }
  await picture('visitor', world(), { connected: null })
  await picture('shop', world(), {})
  await picture('check', world(), {}, toCheck)
  await picture('yours', world({ bought: [bought('leo', 17)] }), {}, async s => { await toCheck(s); await pay(s.page).click(); await yours(s.page).waitFor() })
  await picture('sold-out', world(), { at: 'pisces' })
  await picture('already', world({ bought: [bought('aries', 4), bought('leo', 17), bought('virgo', 2)] }), {})
  { const s = await open(world(), { show: 'gallery', viewport, scale }); await s.page.locator('.gal-grid').waitFor(); await pause(1500); await shot(s.page, `gallery-${size}`); await s.page.locator('[data-artwork="bex-v31-leo"]').click(); await pause(900); await s.page.screenshot({ path: join(shots, `gallery-one-${size}.png`) }); await s.context.close() }
}

await browser.close()
console.log(`\n${results.filter(Boolean).length} of ${results.length} passed`)
if (results.includes(false) || (!results.length && !shots)) process.exit(1)
