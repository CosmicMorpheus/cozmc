/* "Mint this look" in the Holo Studio (src/holo/HoloMint.tsx) in real Chrome: the real Studio, with everything outside it simulated. The node, the indexer and the wallet are those of the Zodiac
   sale's test (fixtures/zodiac-shop.mjs); the server is here, to the letter of netlify/cozmling/holo-mint.mjs.
   Run: node tests/holo-mint.browser.mjs (SHOTS=<folder> saves screenshots; ONLY=<word> runs the checks whose name has it; PART=1/3 every third one, from the first). Every other address is refused: nothing reaches Algorand. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import algosdk from 'algosdk'
import artworks from '../netlify/cozmling/holo-artworks.json' with { type: 'json' }
import file from '../netlify/cozmling/holo-mint.json' with { type: 'json' }
import { designText, readDesign, startingDesign } from '../src/holo/design.mjs'
import { AT, cardName, purchaseGroup } from '../src/holo/purchase.mjs'
import { answer, issuer, land, other, plugins, wallet, world } from './fixtures/zodiac-shop.mjs'

const require = createRequire(import.meta.url), { build } = require('esbuild'), { chromium } = require('playwright'), axePath = require.resolve('axe-core/axe.min.js')
const root = fileURLToPath(new URL('..', import.meta.url)), origin = 'https://holo.test', shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })
const TERMS = { ...file, issuer, approved: true }, PRICE = 10_000_000, HASH = 'wGHE2Pwdvd7S12BL5FaOP20EGYesN73ktiC1qzkkit8='
const minting = algosdk.mnemonicToSecretKey(algosdk.mnemonicFromSeed(new Uint8Array(32).fill(3)))
const LEO = { assetId: 7001, name: 'Zodiac Leo #7', sign: 'leo', copy: 7, card: null }

async function bundle(env) {
  const made = await build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import { HoloStudio } from './src/holo/HoloStudio'
      createRoot(document.getElementById('root')).render(<HoloStudio artwork={new URLSearchParams(location.hash.split('?')[1]).get('artwork')} />)`, resolveDir: root, loader: 'tsx', sourcefile: 'holo-entry.tsx' },
    bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true, loader: { '.css': 'css', '.webp': 'file', '.png': 'file', '.woff2': 'file' },
    plugins: [{ name: 'terms', setup: b => b.onLoad({ filter: /holo-mint\.json$/ }, () => ({ contents: JSON.stringify(TERMS), loader: 'json' })) }, ...plugins(root)],
    define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', ...env }) },
  })
  return new Map(made.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
}
const BUILDS = { on: await bundle({ VITE_COZMC_HOLO_MINT: '1', VITE_COZMC_ZODIAC_MINT: '1' }), off: await bundle({ VITE_COZMC_ZODIAC_MINT: '1' }) }
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })
const CSS = Buffer.concat([Buffer.from(process.env.FONTS ? readFileSync(process.env.FONTS) : ''), Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents)])
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.json': 'application/json', '.ttf': 'font/ttf' }
const html = '<!doctype html><html lang="en"><head><title>Holo</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/stdin.css"></head><body><main class="wrap main"><div id="root"></div></main><script type="module" src="/stdin.js"></script></body></html>'

/* ---------------- the server ---------------- */

const lookOf = design => { const a = artworks.find(x => x.sign === 'leo'); return createHash('sha256').update(`${a.id} ${a.art.sha256} ${designText(design)}`).digest('hex').slice(0, 32) }
/** holds: the Zodiac copies of the wallet. drawn: the looks whose pictures are there. forge: changes its offer. */
const start = (over = {}) => ({ ...world({ algo: 45_000_000, others: {} }), holds: [structuredClone(LEO)], drawn: new Set(), paints: [], cardOffers: [], asset: { 'unit-name': 'ZFRAME', url: 'https://cozmc.live/api/holo-meta/301#arc3' }, ...over })
const no = (error, status) => ({ status, json: { error } })
const told = (w, o) => ({ ref: o.ref, status: w.ledger.has(o.sendTxid) ? 'sold' : w.round > o.lastValid ? 'over' : 'open', serial: 301, name: cardName('leo', 7), sign: 'leo', copy: 7, copyId: 7001, look: o.look, assetId: 9301, network: 'mainnet',
  image: `/api/holo-image/${o.look}.png`, video: `/api/holo-video/${o.look}.mp4`, lastValid: o.lastValid, payTxid: o.payTxid, sendTxid: o.sendTxid, ...(w.taken && { taken: true }) })
function holo(w, { method, asWallet, body }) {
  if (w.shop === 'off') return no('disabled', 404)
  if (w.shop === 'down') return null
  const known = asWallet === wallet && w.session === wallet && w.signedIn
  for (const o of w.cardOffers) if (w.ledger.has(o.sendTxid)) w.holds[0].card = { assetId: 9301, name: cardName('leo', 7), image: `/api/holo-image/${o.look}.png` }
  if (method === 'GET') return { status: 200, json: { network: 'mainnet', issuer, payTo: TERMS.payTo, algoMicro: PRICE, closed: null, paused: w.paused, signedIn: known, ...(known && { copies: w.holds }) } }
  w.posts.push(body)
  if (w.error?.(body)) return no(...w.error(body))
  if (!known) return no('wallet_required', 401)
  if (body.ref !== undefined) { const o = w.cardOffers.find(x => x.ref === body.ref); return o ? { status: 200, json: { offer: { ...told(w, o), ...w.says?.() } } } : no('offer_missing', 404) }
  const design = readDesign(body.design); if (!design) return no('design_invalid', 400)
  if (w.holds[0]?.card) return no('already_framed', 409)
  const look = lookOf(design), pictures = { look, image: `/api/holo-image/${look}.png`, video: `/api/holo-video/${look}.mp4` }, ready = { image: w.drawn.has(pictures.image), video: w.drawn.has(pictures.video) }
  if (!ready.image || !ready.video || !body.final) return { status: 200, json: { making: { what: 'pictures', ...pictures, ready } } }
  if (!w.copies.length) { w.copies.push({ serial: 301, name: cardName('leo', 7), sign: 'leo', copy: 7, assetId: 9301, holder: issuer }); return { status: 200, json: { making: { what: 'card', ...pictures } } } }
  const fee = w.minFee * (body.quantum ? 3 : 1); let o = w.cardOffers.find(x => x.look === look && x.fee === fee && x.lastValid - w.round >= 100)
  if (!o) {
    o = { ref: (w.cardOffers.length + 1).toString(16).padStart(24, '0'), look, fee, firstValid: w.round, lastValid: w.round + 200 }
    const txns = purchaseGroup(algosdk, { ref: o.ref, buyer: wallet, issuer, payTo: TERMS.payTo, assetId: 9301, copyId: 7001, algoMicro: PRICE, fee, minFee: w.minFee, firstValid: o.firstValid, lastValid: o.lastValid, genesisID: 'mainnet-v1.0', genesisHash: algosdk.base64ToBytes(HASH), ...w.build })
    Object.assign(o, { signed: algosdk.bytesToBase64(txns[AT.send].signTxn(minting.sk)), payTxid: txns[AT.pay].txID(), sendTxid: txns[AT.send].txID() }); w.cardOffers.push(o)
  }
  const offer = { ...told(w, o), issuer, payTo: TERMS.payTo, algoMicro: PRICE, fee, minFee: w.minFee, firstValid: o.firstValid, genesisId: 'mainnet-v1.0', genesisHash: HASH, signed: o.signed }
  return { status: 200, json: { offer: { ...offer, ...w.forge } } }
}
/** Any picture will do for the checks; the screenshots show the card as the server draws it. */
const PICTURE = shots ? await (await import('../netlify/cozmling/holo-draw.mjs')).drawStill(artworks.find(a => a.sign === 'leo'), { ...startingDesign(), foil: 31 }) : readFileSync(join(root, 'public/holo/frame/cozmc-holographic-card.webp'))

/* ---------------- the page ---------------- */

const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}), args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND'] })
const FAST = `{ const quick = { 30000: 2500, 15000: 700, 10000: 700, 3000: 250 }, { setTimeout: later, setInterval: often } = window
  window.setTimeout = (f, ms, ...rest) => later(f, quick[ms] ?? ms, ...rest); window.setInterval = (f, ms, ...rest) => often(f, quick[ms] ?? ms, ...rest) }`
async function open(w, { artwork = 'bex-v31-leo', show = 'on', connected = wallet, sign = 'ok', viewport = { width: 1280, height: 900 }, scale = 1 } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' }), files = BUILDS[show]
  await context.addInitScript(([address, how]) => { window.__wallet = address; window.__sign = how; window.__signRequests = [] }, [connected, sign]); await context.addInitScript(FAST)
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), method = req.method(), { pathname } = url
    if (url.origin === origin) {
      if (pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
      if (pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: CSS })
      const made = files.get(pathname), kept = join(root, 'public', pathname)
      if (made) return route.fulfill({ contentType: TYPES[extname(pathname)], body: Buffer.from(made) })
      if (/^\/(gallery|holo|artists|zodiac-signs|assets|fonts)\//.test(pathname) && existsSync(kept)) return route.fulfill({ contentType: TYPES[extname(kept)], body: readFileSync(kept) })
      if (/^\/api\/holo-(image|video)\//.test(pathname)) { w.paints.push(pathname); if (w.paint && !w.paint(pathname)) return route.fulfill({ status: 503, json: { error: 'not_ready' } }); w.drawn.add(pathname); return route.fulfill({ contentType: 'image/webp', body: PICTURE }) }
    }
    let body = null; try { body = method === 'POST' ? req.postDataJSON() : null } catch { /* what the node is asked */ }
    const request = { method, url, asWallet: req.headers()['x-cozmc-wallet'], body, raw: req.postDataBuffer() }, given = pathname === '/api/holo-mint' ? holo(w, request) : await answer(w, request)
    if (given === undefined) w.refused.push(url.href)
    if (!given) return route.abort()
    return route.fulfill({ status: given.status, headers: { 'access-control-allow-origin': '*' }, ...(given.json !== undefined ? { json: given.json } : { contentType: given.type, body: given.body }) }).catch(() => {})
  })
  const page = await context.newPage(), errors = []; page.on('pageerror', e => errors.push(e.message)); await page.goto(`${origin}/#/holo-studio?artwork=${artwork}`)
  const panel = page.locator('.holo-mint')
  return { w, page, panel, signed: () => page.evaluate(() => window.__signRequests), kept: () => page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('cozmc-holo-offer:'))),
    async close() { assert.deepEqual(errors, []); assert.deepEqual(w.refused, []); await context.unrouteAll({ behavior: 'ignoreErrors' }); await context.close() } }
}
const eventually = async (test, ms = 15_000) => { for (const t0 = Date.now(); Date.now() - t0 < ms; await new Promise(done => setTimeout(done, 50))) if (await test()) return; assert.fail(`never came true: ${test}`) }
const mint = s => s.panel.getByRole('button', { name: 'Mint this look on Zodiac Leo #7', exact: true }), pay = s => s.panel.getByRole('button', { name: 'Pay 10 ALGO', exact: true }), note = s => s.panel.locator('.zs-note[role="alert"]')
const yes = s => s.panel.getByRole('button', { name: 'Yes, make this card', exact: true })
/** The finished pictures, and then every detail, with nothing paid. */
const toCheck = async s => { await mint(s).click(); await yes(s).click(); await pay(s).waitFor() }
const untouched = async (s, why) => assert.deepEqual([await s.signed(), s.w.sent.length, await s.kept()], [[], 0, []], why)
const shot = (s, name) => shots ? s.page.screenshot({ path: join(shots, `${name}.png`), fullPage: true }) : null
const results = [], [part, parts] = (process.env.PART ?? '1/1').split('/').map(Number); let seen = 0
async function check(name, run) {
  if (seen++ % parts !== part - 1) return
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return
  try { await run(); results.push(true); console.log(`ok   ${name}`) } catch (error) { results.push(false); console.log(`FAIL ${name}\n     ${String(error?.stack ?? error).split('\n').slice(0, 14).join('\n     ')}`) }
}

await check('trying looks stays free and needs no wallet; the panel is only there for the Zodiac artworks, and only in a build made for it', async () => {
  const s = await open(start(), { connected: null }); await s.panel.getByRole('button', { name: 'Connect wallet' }).waitFor()
  const said = (await s.panel.innerText()).replace(/\s+/g, ' '); for (const words of [/10 ALGO in one payment/i, /If you hold the Leo Zodiac NFT/, /Your Zodiac NFT stays in your wallet/, /Connect the wallet that holds your Zodiac NFT/]) assert.match(said, words)
  await s.page.getByRole('slider', { name: 'Foil intensity', exact: true }).fill('20'); assert.equal(s.w.posts.length, 0); await shot(s, 'visitor')
  const originals = await s.page.locator('#holo-page-artwork option').evaluateAll(o => o.map(x => x.value).filter(v => !v.startsWith('bex-v31'))); assert.ok(originals.length > 5)
  await s.page.locator('#holo-page-artwork').selectOption(originals[0]); await s.panel.waitFor({ state: 'detached' }); await s.close()
  const plain = await open(start(), { show: 'off' }); await plain.page.locator('#holo-page-artwork').waitFor(); await plain.page.waitForTimeout(500); assert.equal(await plain.panel.count(), 0); await plain.close()
  const off = await open(start({ shop: 'off' })); await off.page.locator('#holo-page-artwork').waitFor(); await off.panel.waitFor({ state: 'detached' }); await off.close()
})

await check('a whole purchase: the look on the screen is drawn and shown, the wallet signs three of four, the network has it, and it is theirs', async () => {
  const s = await open(start()); await mint(s).waitFor(); await s.page.getByRole('slider', { name: 'Foil intensity', exact: true }).fill('31'); await shot(s, 'holder'); await mint(s).click(); await yes(s).waitFor(); assert.equal(s.w.copies.length, 0, 'no card is made before the buyer has seen it'); await shot(s, 'drawn'); await s.panel.getByRole('button', { name: 'Go back' }).click(); await toCheck(s); await untouched(s, 'nothing is asked before'); await shot(s, 'check')
  const [asked] = s.w.posts, look = lookOf(asked.design); assert.deepEqual([asked.copy, asked.design.foil, asked.quantum], [7001, 31, false]); assert.deepEqual([...new Set(s.w.paints)].sort(), [`/api/holo-image/${look}.png`, `/api/holo-video/${look}.mp4`])
  assert.equal(await s.panel.locator('.holo-mint__card').getAttribute('src'), `/api/holo-image/${look}.png`)
  const said = (await s.panel.innerText()).replace(/\s+/g, ' '); for (const words of [/Framed Leo #7, a new collectible NFT of your Zodiac Leo #7/, /You pay 10 ALGO/i, new RegExp(TERMS.payTo), /Zodiac Leo #7 stays yours/, /0\.003 ALGO/, /0\.1 ALGO/, /name “SOL” as the artist/]) assert.match(said, words)
  await pay(s).click(); await s.panel.getByRole('heading', { name: 'Framed Leo #7 is yours' }).waitFor()
  const [r, ...more] = await s.signed(); assert.deepEqual([r.which, more.length], [[0, 1, 2], 0])
  assert.deepEqual(r.txns.map(t => [t.type, t.sender, t.to, t.asset, t.amount, t.fee]), [['axfer', wallet, wallet, 9301, '0', 1000], ['pay', wallet, TERMS.payTo, null, '10000000', 1000], ['axfer', wallet, wallet, 7001, '1', 1000], ['axfer', issuer, wallet, 9301, '1', 1000]])
  assert.ok(r.txns.every(t => !t.close && !t.rekey)); assert.deepEqual([s.w.sent.length, await s.kept()], [1, []]); await shot(s, 'yours')
  await s.page.reload(); await s.panel.getByText('Zodiac Leo #7 is framed').waitFor(); assert.equal(await mint(s).count(), 0); await s.close()
})

await check('a wallet without this sign is told so, and shown where to get one', async () => {
  const s = await open(start({ holds: [{ ...LEO, sign: 'aries', name: 'Zodiac Aries #1', copy: 1 }] })); await s.panel.getByText('This wallet doesn’t hold a Leo Zodiac NFT').waitFor(); assert.equal(await s.panel.getByRole('link', { name: 'See the Leo NFT' }).getAttribute('href'), '#/zodiac/leo'); assert.equal(await mint(s).count(), 0); await untouched(s); await s.close()
})

await check('a server that lies about anything can’t get the wallet asked', async () => {
  for (const [what, forge] of Object.entries({ price: { algoMicro: 11_000_000 }, payee: { payTo: other }, look: { look: 'a'.repeat(32) }, copy: { copyId: 7002 }, number: { copy: 8, name: 'Framed Leo #8' }, card: { assetId: 9302 }, fee: { fee: 2000 }, window: { lastValid: 9000 }, maker: { issuer: other }, network: { network: 'testnet' }, own: { signed: 'AAAA' }, ids: { payTxid: 'A'.repeat(52) } })) {
    const s = await open(start({ forge })); await mint(s).click(); await yes(s).click(); await note(s).waitFor(); assert.match(await note(s).innerText(), /Nothing was paid\.$/, what); await untouched(s, what); assert.equal(await pay(s).count(), 0, what); await s.close()
  }
  for (const [what, build_] of Object.entries({ price: { algoMicro: 20_000_000 }, copy: { copyId: 7002 }, payee: { payTo: other } })) { const s = await open(start({ build: build_ })); await mint(s).click(); await yes(s).click(); await note(s).waitFor(); assert.match(await note(s).innerText(), /the shop’s own part of it/); await untouched(s, what); await s.close() }
  for (const asset of [{ total: 2 }, { clawback: other }, { freeze: other }, { creator: other }, { name: 'Framed Leo #8' }]) { const w = start(); Object.assign(w.asset, asset); const s = await open(w); await mint(s).click(); await yes(s).click(); await note(s).waitFor(); await untouched(s, JSON.stringify(asset)); await s.close() }
})

await check('cancelled, blocked or changed by the wallet: nothing is sent, and it can be tried again', async () => {
  for (const sign of ['reject', 'blocked', 'altered', 'fewer', 'short', 'swapped']) { const s = await open(start(), { sign }); await toCheck(s); await pay(s).click(); await note(s).waitFor(); assert.match(await note(s).innerText(), /Nothing was paid\.$/); assert.deepEqual([s.w.sent.length, await s.kept()], [0, []], sign); await pay(s).waitFor(); await s.close() }
})

await check('sent, and the answer is lost: the page says not to pay again, also after a reload, and finds out by itself', async () => {
  const s = await open(start({ send: 'held' })); await toCheck(s); await pay(s).click(); await s.panel.getByText('may be on its way; don’t pay again').waitFor(); assert.equal((await s.kept()).length, 1); assert.equal(await pay(s).count() + await mint(s).count(), 0)
  await s.page.reload(); await s.panel.getByText('may be on its way; don’t pay again').waitFor(); assert.equal(await mint(s).count(), 0); land(s.w); await s.panel.getByRole('heading', { name: 'Framed Leo #7 is yours' }).waitFor(); assert.equal((await s.kept()).length, 0); await s.close()
  const lost = await open(start({ send: 'dropped' })); await toCheck(lost); await pay(lost).click(); await lost.panel.getByText('don’t pay again').waitFor(); lost.w.round += 400; await note(lost).filter({ hasText: 'didn’t go through' }).waitFor(); assert.match(await note(lost).innerText(), /Nothing was paid\./); await mint(lost).waitFor(); await lost.close()
})

await check('the look or the artwork changes while the details are shown: they go, for they are for another card. While the wallet is asked they stay', async () => {
  const s = await open(start()); await toCheck(s); await s.page.getByRole('slider', { name: 'Foil intensity', exact: true }).fill('12'); await mint(s).waitFor(); assert.equal(await pay(s).count(), 0)
  await toCheck(s); await s.page.evaluate(() => { window.__sign = () => new Promise(done => { window.__go = done }) }); await pay(s).click(); await eventually(async () => (await s.signed()).length === 1); await s.page.getByRole('slider', { name: 'Foil intensity', exact: true }).fill('44'); await s.panel.getByText('Approve in your wallet…').first().waitFor()
  await s.page.evaluate(() => window.__go()); await s.panel.getByRole('heading', { name: 'Framed Leo #7 is yours' }).waitFor(); assert.equal(s.w.cardOffers.find(o => s.w.ledger.has(o.sendTxid)).look, lookOf(readDesign(s.w.posts.filter(p => p.design).at(-1).design))); await s.close()
})

await check('gone back while the wallet is asked: what is approved there afterwards isn’t sent', async () => {
  const s = await open(start()); await toCheck(s); await s.page.evaluate(() => { window.__sign = () => new Promise(done => { window.__go = done }) }); await pay(s).click(); await eventually(async () => (await s.signed()).length === 1)
  await s.panel.getByRole('button', { name: 'Go back' }).click(); await mint(s).waitFor(); assert.equal(await yes(s).count(), 0); await s.page.evaluate(() => window.__go()); await note(s).waitFor(); assert.match(await note(s).innerText(), /wasn’t sent/); assert.deepEqual([s.w.sent.length, await s.kept()], [0, []]); await s.close()
})

await check('every refusal of the server is said in words; a picture that isn’t ready is asked for again; paused and unreachable', async () => {
  for (const [code, status, words] of [['copy_not_held', 403, /doesn’t hold this Zodiac NFT any more/], ['already_framed', 409, /has its Holo card already/], ['not_enough_funds', 402, /This needs 10\.103 ALGO free/], ['too_many_looks', 429, /tomorrow/], ['daily_cap_reached', 429, /tomorrow/], ['issuer_low', 503, /top-up/], ['temporarily_unavailable', 503, /Try again in a moment/]]) {
    const s = await open(start({ error: b => b.design ? [code, status] : null })); await mint(s).click(); await note(s).waitFor(); assert.match(await note(s).innerText(), words); assert.match(await note(s).innerText(), /Nothing was paid\.$/); await untouched(s, code); await s.close()
  }
  let tries = 0; const slow = await open(start({ paint: path => !path.includes('video') || ++tries > 2 })); await toCheck(slow); assert.equal(tries, 3); await slow.close()
  const paused = await open(start({ paused: true })); await paused.panel.getByText('Minting isn’t open right now.').first().waitFor(); assert.equal(await mint(paused).count(), 0); await paused.close()
  const down = await open(start({ shop: 'down' })); await down.panel.getByText('The server isn’t answering just now').waitFor(); down.w.shop = 'on'; await mint(down).waitFor(); await down.close()
})

await check('on a phone nothing is wider than the screen; and every state passes the accessibility check', async () => {
  const s = await open(start(), { viewport: { width: 360, height: 800 }, scale: shots ? 2 : 1 }), wide = () => s.page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  const audit = async name => { await s.page.addScriptTag({ path: axePath }); const { violations } = await s.page.evaluate(() => window.axe.run('.holo-mint', { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })); assert.deepEqual(violations.map(v => [v.id, v.nodes[0].html.slice(0, 120)]), [], name); assert.ok(await wide() <= 0, name) }
  await mint(s).waitFor(); await audit('start'); await toCheck(s); await audit('check'); await shot(s, 'phone-check'); await pay(s).click(); await s.panel.getByRole('heading', { name: 'Framed Leo #7 is yours' }).waitFor(); await audit('yours'); await s.close()
})

await browser.close()
console.log(`${results.filter(Boolean).length} of ${results.length} passed`)
if (results.some(ok => !ok) || !results.length) process.exit(1)
