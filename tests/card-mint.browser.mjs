/* The player card mint panel (src/cards/CardMint.tsx) in real Chrome, with a stand-in wallet already signed in
   (tests/starprints-browser/fake-wallet.tsx) and a simulated /api/card-mint. Run: node tests/card-mint.browser.mjs
   (or npm run test:browser -- card-mint; SHOTS=<folder> saves screenshots).
   Covers: nothing shows where card minting is off; the TestNet and MainNet wording; Mint sends the card as the page
   shows it and asks the wallet to sign exactly the 0.01 fee with this card's note; a card waiting for its fee is carried
   on, not doubled; minted editions are listed with their state; one card a week: until then the button says when the
   next can be minted, and a refusal says so too; a paid card or a transfer that was held up goes on by itself; an answer
   that fails is asked for again, instead of leaving the panel (or a paid card) out; and a payment is never made twice,
   whichever answer is lost, nor when a phone that never answered is asked again after a minute. Nothing reaches Algorand. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { browserChain, mintService } from './fixtures/browser-chain.mjs'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const algosdk = require('algosdk')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://card.test'
const account = algosdk.generateAccount(), wallet = account.addr.toString()      // a throwaway account, empty
const issuer = algosdk.generateAccount().addr.toString()
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

const card = {
  name: 'cozmc.algo', tier: 'blackhole', holding: 227994682, rank: 3, holders: 412, burned: 7400000, streak: 0, bestStreak: 4,
  games: [{ id: 'moon-bounce', title: 'Moon Bounce', best: 23100, onChain: true }], badges: { earned: 5, total: 30 },
}
const bundle = await build({
  stdin: {
    contents: `import { createRoot } from 'react-dom/client'; import algosdk from 'algosdk'; import { CardMintPanel } from './src/cards/CardMint'
      window.__algod = new algosdk.Algodv2('', 'https://mainnet-api.algonode.cloud', '')
      createRoot(document.getElementById('root')).render(<div className="pcard-side"><CardMintPanel card={${JSON.stringify(card)}} onNextMint={at => { window.__nextMint = at }} /></div>)`,
    resolveDir: root, loader: 'tsx', sourcefile: 'card-entry.tsx',
  },
  bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true,
  loader: { '.css': 'css', '.webp': 'file', '.png': 'file', '.woff2': 'file' },
  alias: { '@txnlab/use-wallet-react': './tests/starprints-browser/fake-wallet.tsx' },
  define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production' }) },
})
const files = new Map(bundle.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })
const html = `<!doctype html><html><head><link rel="stylesheet" href="/site.css"></head><body><main class="wrap main" style="max-width:560px"><div id="root"></div></main>
  <script>window.__wallet=${JSON.stringify(wallet)};window.__signRequests=[]</script><script type="module" src="/stdin.js"></script></body></html>`

const fee = (ref = 'a') => ({ network: 'testnet', receiver: issuer, amountMicro: 10000, note: 'cozmc:card:v1:fee:' + ref.repeat(24), burnsCozmc: false })
const row = (over = {}) => ({ companionId: '11111111-1111-4111-8111-111111111111', serial: 7, status: 'awaiting_fee', assetId: null, txid: null, explorer: null, publicName: 'cozmc.algo', feeTxid: null, delivery: null, fee: fee(), ...over })

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
/** answer(method, body): { status, json } (or a promise of it) for a request to the mint service, or nothing for the usual answer. clock: the
    page's clock stands still but for pass(). chain: a stand-in chain (tests/fixtures/browser-chain.mjs). stored: what the
    browser's storage holds. signs: the wallet signs, instead of declining. signer: does it in this test, for the account
    `who`. tab: opens in that browser. */
async function open({ enabled = true, network = 'testnet', mints = [], onPost, signedIn = true, stored = {}, nextMintAt = null, postStatus = 200, answer = () => null, clock = false, chain = null, signs = false, tab = null, who = wallet, signer = null } = {}) {
  const context = tab ?? await browser.newContext({ viewport: { width: 640, height: 900 } })
  const posts = []
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html.replace(wallet, who) })
    if (url.origin === origin && url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents) })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.pathname === '/api/cozmling-wallet') return route.fulfill({ json: { address: who } })     // already signed in
    if (url.pathname === '/api/card-mint') {
      const own = await answer(req.method(), req.postDataJSON(), wallet)
      if (own) { if (req.method() === 'POST') posts.push(req.postDataJSON()); return route.fulfill(own) }
      if (!enabled) return route.fulfill({ status: 404, json: { error: 'disabled' } })
      if (req.method() === 'GET') return route.fulfill({ json: { network, issuer, balanceAlgo: 5, dailyCap: 50, feeMicro: 10000, paused: false, signedIn, nextMintAt, mints: signedIn ? mints : [] } })
      const body = req.postDataJSON(); posts.push(body)
      if (postStatus !== 200) return route.fulfill({ status: postStatus, json: onPost(body) })
      return route.fulfill({ json: { mint: onPost ? onPost(body) : row({ companionId: body.cardId }) } })
    }
    if (chain && await chain.answer(route)) return
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname === '/v2/transactions/params') {
      return route.fulfill({ json: { 'consensus-version': 'v40', fee: 0, 'genesis-hash': 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'genesis-id': 'testnet-v1.0', 'last-round': 1000, 'min-fee': 1000 } })
    }
    return route.abort()
  })
  await context.addInitScript(([stored, key]) => { for (const [k, v] of Object.entries(stored)) if (!sessionStorage.getItem('put')) localStorage.setItem(k, v); sessionStorage.setItem('put', '1'); if (key) window.__key = key },
    [stored, signs ? [...account.sk] : null])
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (signer) await page.exposeFunction('__signer', signer)
  if (clock) await page.clock.install()
  await page.goto(origin + '/')
  return { page, posts, errors, context, close: () => context.close() }
}
const text = page => page.locator('.pcard-mint').innerText()
/** That many seconds go by on the page, with time for its requests to be answered. */
const pass = async (page, seconds) => { for (let s = 0; s < seconds; s += 2) { await page.clock.runFor(2000); await new Promise(r => setTimeout(r, 25)) } }
const refused = { status: 503, json: { error: 'temporarily_unavailable' } }

try {
  // 1. off here: nothing at all
  {
    const { page, errors, close } = await open({ enabled: false })
    await page.waitForLoadState('networkidle')
    assert.equal(await page.locator('.pcard-mint').count(), 0)
    assert.deepEqual(errors, [])
    await close()
    // nor where the service isn't there at all and the server sends the site's own page instead
    const none = await open({ answer: () => ({ contentType: 'text/html', body: '<!doctype html><title>COZMC</title>' }) })
    await none.page.waitForLoadState('networkidle')
    assert.equal(await none.page.locator('.pcard-mint').count(), 0)
    await none.close()
  }

  // 2. TestNet: the wording, then Mint sends the card and asks for exactly the 0.01 fee with this card's note
  {
    const { page, posts, errors, close } = await open()
    const button = page.getByRole('button', { name: 'Mint my card for 0.01 TestNet ALGO' })
    await button.waitFor()
    const t = await text(page)
    assert.match(t, /Freeze your card as it stands today/)
    assert.match(t, /mint again after your next tier or best to collect another edition/)
    assert.match(t, /TestNet rehearsal: TestNet assets have no value/)
    assert.match(t, /Tier, rank and burns come from the chain; badges, your streak and “this browser” bests from this browser/)
    if (shots) await page.locator('.pcard-mint').screenshot({ path: `${shots}/card-mint-testnet.png` })
    await button.click()
    await page.getByRole('alert').waitFor()
    assert.equal(posts.length, 1)
    assert.match(posts[0].cardId, /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
    assert.deepEqual(posts[0].card, card, 'the card as the page shows it')
    const asked = await page.evaluate(() => window.__signRequests.map(g => g.map(t => ({ type: t.type, to: t.payment?.receiver?.toString(), amount: Number(t.payment?.amount), note: new TextDecoder().decode(t.note) }))))
    assert.deepEqual(asked, [[{ type: 'pay', to: issuer, amount: 10000, note: fee().note }]])
    assert.equal(await page.getByRole('alert').innerText(), 'Nothing was signed, so nothing happened.')
    assert.deepEqual(errors, [])
    await close()
  }

  // 3. a card already waiting for its fee: Mint carries on with it (re-taken with today's stats), not a second one
  {
    const waiting = row({ companionId: '22222222-2222-4222-8222-222222222222', serial: 9 })
    const { page, posts, close } = await open({ mints: [waiting], onPost: () => waiting })
    await page.getByRole('button', { name: 'Mint my card for 0.01 TestNet ALGO' }).click()
    await page.getByRole('alert').waitFor()
    assert.equal(posts[0].cardId, waiting.companionId)
    assert.deepEqual(posts[0].card, card)
    await close()
  }

  // 4. MainNet, with editions minted: listed with their state; the fee buys and burns COZMC; no TestNet wording
  {
    const mints = [
      row({ companionId: '33333333-3333-4333-8333-333333333333', serial: 3, status: 'confirmed', assetId: 9001, explorer: 'https://lora.algokit.io/mainnet/asset/9001', delivery: { status: 'delivered', txid: 'X' }, fee: undefined }),
      row({ companionId: '44444444-4444-4444-8444-444444444444', serial: 5, status: 'confirmed', assetId: 9002, explorer: 'https://lora.algokit.io/mainnet/asset/9002', delivery: { status: 'awaiting_optin', txid: null }, fee: undefined }),
    ]
    const { page, errors, close } = await open({ network: 'mainnet', mints })
    await page.getByRole('button', { name: 'Mint today’s card for 0.01 ALGO' }).waitFor()
    const t = await text(page)
    assert.doesNotMatch(t, /TestNet|rehearsal|faucet/)
    assert.match(t, /0\.01 ALGO a card, which buys COZMC and burns it in the Bonfire/)
    assert.match(t, /Player Card #3 asset 9001\s+In your wallet/i)
    assert.equal(await page.getByRole('button', { name: 'Receive in my wallet' }).count(), 1, 'only the one not yet received')
    assert.equal(await page.getByRole('link', { name: 'asset 9002' }).getAttribute('href'), 'https://lora.algokit.io/mainnet/asset/9002')
    if (shots) await page.locator('.pcard-mint').screenshot({ path: `${shots}/card-mint-mainnet.png` })
    assert.deepEqual(errors, [])
    await close()
  }
  // 5. the wallet session has ended while the page was open: the panel asks to verify again, rather than showing nothing
  {
    const { page, errors, close } = await open({ signedIn: false })
    await page.getByRole('button', { name: 'Verify wallet' }).waitFor()
    assert.equal(await page.getByRole('button', { name: /Mint my card/ }).count(), 0)
    assert.deepEqual(errors, [])
    await close()
  }
  // 6. a payment sent from this device that never landed: let go, and paid again, only once it can't land any more, its
  //    window closed (the chain is at 5000) and an indexer that has read past it without having it
  const waitingId = '55555555-5555-4555-8555-555555555555', dead = 'D'.repeat(52), kept = `cozmc-card-fee:${waitingId}`
  const waitingFor = (chain, network) => mintService(chain, { companionId: waitingId, network, receiver: network === 'mainnet' ? algosdk.getApplicationAddress(3656084807).toString() : issuer, note: fee().note })
  const requests = page => page.evaluate(() => window.__signRequests.length)
  const opened = page => page.locator('.pcard-mint .row button').waitFor()
  const pressed = async page => { await opened(page); await page.locator('.pcard-mint .row button').click() }
  /** Presses the button and lets time pass until the panel has said how it went. */
  const press = async page => { await pressed(page); for (let i = 0; i < 40 && !await page.getByRole('alert').count(); i++) await pass(page, 2) }
  for (const [what, record, indexer, again] of [
    ['its window has closed, and the indexer doesn’t have it', { txid: dead, lastValid: 1040 }, null, 1], ['still in its window', { txid: dead, lastValid: 5300 }, null, 0],
    ['the indexer refuses to answer', { txid: dead, lastValid: 1040 }, 'down', 0], ['the indexer has only read up to that window', { txid: dead, lastValid: 1040 }, 1040, 0],
    ['kept by an earlier version, without its last round', dead, null, 0]]) {
    const chain = Object.assign(browserChain(), { indexer }), service = waitingFor(chain)
    const { page, errors, close } = await open({ clock: true, chain, answer: service.answer, stored: { [kept]: typeof record === 'string' ? record : JSON.stringify(record) } })
    await press(page)
    assert.equal(await requests(page), again, `${what}: ${again ? 'paid again' : 'waited for, not paid again'}`)
    const left = await page.evaluate(k => JSON.parse(localStorage.getItem(k)), kept)
    assert.equal(left?.txid ?? null, again ? null : dead)
    if (record === dead) {
      // nothing sent before now can still land 1,000 rounds from now: then that one is let go too
      assert.equal(left.lastValid, 6000)
      chain.round = 6001
      await press(page)
      assert.equal(await requests(page), 1, 'and later it is let go')
    }
    assert.deepEqual(errors, [])
    await close()
  }
  // 7. one card a week: minted this week, the button waits and says when; a card already paid for still finishes
  {
    const next = new Date(Date.now() + 3 * 864e5).toISOString()
    const minted = row({ companionId: '66666666-6666-4666-8666-666666666666', serial: 12, status: 'confirmed', assetId: 9003, delivery: { status: 'delivered', txid: 'X' }, fee: undefined })
    const { page, posts, errors, close } = await open({ mints: [minted], nextMintAt: next })
    const button = page.getByRole('button', { name: /^Next card from / })
    await button.waitFor()
    assert.ok(await button.isDisabled())
    assert.match(await text(page), /You can mint one card a week\. Your next card can be minted from /)
    if (shots) await page.locator('.pcard-mint').screenshot({ path: `${shots}/card-mint-weekly.png` })
    assert.equal(posts.length, 0)
    assert.equal(await page.evaluate(() => window.__nextMint), next, 'the card itself is told the date (src/tabs/Card.tsx)')
    assert.deepEqual(errors, [])
    await close()
    const paidAlready = row({ companionId: '77777777-7777-4777-8777-777777777777', serial: 13, feeFound: 'F'.repeat(52) })
    const second = await open({ mints: [minted, paidAlready], nextMintAt: next })
    assert.ok(await second.page.getByRole('button', { name: 'Finish minting (already paid)' }).isEnabled())
    assert.equal(await second.page.evaluate(() => window.__nextMint), null, 'nothing to wait for while a paid card can finish')
    await second.close()
  }
  // 8. the server refuses with card_weekly (the page didn't know yet): it says when, and the button waits
  {
    const next = new Date(Date.now() + 2 * 864e5).toISOString()
    const { page, close } = await open({ postStatus: 429, onPost: () => ({ error: 'card_weekly', nextMintAt: next }) })
    await page.getByRole('button', { name: 'Mint my card for 0.01 TestNet ALGO' }).click()
    await page.getByRole('alert').waitFor()
    assert.match(await page.getByRole('alert').innerText(), /^You can mint one card a week\. Your next card can be minted from /)
    assert.ok(await page.getByRole('button', { name: /^Next card from / }).isDisabled())
    await close()
  }
  // 9. paid for, then held up by a refused request (one card in the mint, another in its delivery): the page itself asks for
  //    both again until they have gone on, with no press and no payment, even when the service fails in between
  {
    const queued = row({ companionId: '88888888-8888-4888-8888-888888888888', serial: 20, status: 'queued', fee: undefined, feeTxid: 'F'.repeat(52) })
    const sending = row({ companionId: '99999999-9999-4999-8999-999999999999', serial: 21, status: 'confirmed', assetId: 9005, delivery: { status: 'sending', txid: 'X' }, fee: undefined })
    let looked = 0, asked = 0, cards = [queued, sending]
    const { page, posts, errors, close } = await open({ clock: true, network: 'mainnet', answer: (method, body) => {
      // looking (GET) never moves them on; one look fails as well
      if (method === 'GET') return ++looked === 3 ? refused : { json: { network: 'mainnet', issuer, feeMicro: 10000, paused: false, signedIn: true, nextMintAt: null, mints: cards } }
      if (body.action !== 'deliver' && ++asked < 3) return refused
      const mint = body.action === 'deliver' ? { ...sending, delivery: { status: 'delivered', txid: 'X' } } : { ...queued, status: 'confirmed', assetId: 9004, delivery: { status: 'awaiting_optin', txid: null } }
      cards = cards.map(m => m.companionId === mint.companionId ? mint : m)
      return { json: { mint } }
    } })
    await pass(page, 40)
    assert.match(await text(page), /Player Card #20 asset 9004\s+Receive in my wallet/i)
    assert.match(await text(page), /Player Card #21 asset 9005\s+In your wallet/i)
    const again = { cardId: queued.companionId }
    assert.deepEqual(posts, [again, { cardId: sending.companionId, action: 'deliver' }, again, again], 'asked for again until they went on, and then no more; one doesn’t hold up the other')
    assert.equal(await page.evaluate(() => window.__signRequests.length), 0, 'the wallet isn’t asked for anything')
    assert.deepEqual(errors, [])
    await close()
  }
  // 10. an answer that fails: the page says so and offers to ask again, first about minting, then about the wallet's cards.
  //     Until the cards are known none can be minted, and a card paid for isn't left out as if it weren't there
  {
    const mine = row({ companionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', serial: 22, status: 'confirmed', assetId: 9006, delivery: { status: 'awaiting_optin', txid: null }, fee: undefined })
    let looks = 0
    const { page, posts, errors, close } = await open({ network: 'mainnet', mints: [mine], answer: method => method === 'GET' && [1, 3].includes(++looks) ? refused : null })
    const again = page.getByRole('button', { name: 'Try again' })
    await page.getByText('Minting couldn’t be checked just now. Anything already paid for is kept.').waitFor()
    assert.equal(await page.locator('.pcard-mint button').count(), 1)
    await again.click()
    await page.getByText('Your cards couldn’t be checked just now. Anything already paid for is kept.').waitFor()
    assert.equal(await page.getByRole('button', { name: /^Mint my card/ }).isDisabled(), true)
    await again.click()
    await page.getByRole('button', { name: 'Receive in my wallet' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Mint today’s card for 0.01 ALGO' }).isEnabled(), true)
    assert.equal(await again.count(), 0)
    assert.equal(posts.length, 0)
    assert.deepEqual(errors, [])
    await close()
    // the server has moved to another network since the page was opened: nothing is paid on one the page didn't speak of
    const moved = await open({ network: 'mainnet' })
    await moved.page.getByRole('button', { name: 'Mint my card for 0.01 ALGO' }).click()
    await moved.page.getByRole('alert').waitFor()
    assert.equal(await moved.page.getByRole('alert').innerText(), 'This page is out of date, so nothing was paid. Reload it and try again.')
    assert.equal(await moved.page.evaluate(() => window.__signRequests.length), 0)
    await moved.close()
  }
  // 11. the answer to sending the payment is lost, whether it arrived or not: the wallet isn't asked for another, and the
  //     card is finished with that one. The same on both networks (on MainNet the fee is a group of three)
  for (const network of ['testnet', 'mainnet']) for (const how of ['dropped', 'lost']) {
    const chain = Object.assign(browserChain(), { next: [how] }), service = Object.assign(waitingFor(chain, network), { blind: true })
    const { page, errors, close } = await open({ clock: true, chain, signs: true, answer: service.answer })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), 'That couldn’t be finished just now. Try again: you won’t be charged twice.')
    const first = chain.sent[0].txids
    if (network === 'mainnet') { await page.reload(); await opened(page) }       // the same after a reload
    await pressed(page)
    for (let i = 0; i < 30 && service.mint.delivery?.status !== 'delivered'; i++) await pass(page, 2)
    await page.getByText('In your wallet', { exact: true }).waitFor()
    assert.deepEqual(await page.evaluate(() => window.__signRequests.map(g => g.map(t => t.type))), network === 'mainnet' ? [['axfer']] : [['pay'], ['axfer']], 'one payment (on MainNet it was before the reload), then accepting the asset')
    assert.equal(service.payments().length, 1, `${network}, ${how}: paid once`)
    assert.deepEqual(chain.sent.slice(1, -1).map(s => s.txids), how === 'lost' ? [first] : [], 'one that never arrived is sent again, the very same one; one that did isn’t')
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('fee'))), [], 'and nothing of it is kept')
    assert.deepEqual(errors, [])
    await close()
  }

  // 12. a payment the network turns down was never on its way: the next press asks for a new one at once
  {
    const chain = Object.assign(browserChain(), { next: ['refused'] }), service = waitingFor(chain)
    const { page, close } = await open({ clock: true, chain, signs: true, answer: service.answer })
    await press(page)
    assert.equal(await page.evaluate(k => localStorage.getItem(k), kept), null)
    await pressed(page)
    for (let i = 0; i < 30 && service.mint.status !== 'confirmed'; i++) await pass(page, 2)
    assert.deepEqual([service.payments().length, chain.sent[0].how, chain.sent[1].how], [1, 'refused', 'taken'])
    await close()
  }

  // 13. two tabs, each with a request in the wallet: whichever is approved second is never sent, whether the first payment is
  //     still on its way or the card is long finished
  for (const finished of [false, true]) {
    const chain = browserChain(), service = waitingFor(chain)
    let hold = false
    const answer = (method, body, who) => hold && body?.feeTxid ? { status: 409, json: { error: 'fee_pending' } } : service.answer(method, body, who)
    const one = await open({ clock: true, chain, signs: true, answer }), two = await open({ clock: true, chain, signs: true, answer, tab: one.context })
    for (const t of [one, two]) { await t.page.evaluate(() => { window.__silent = true }); await pressed(t.page); await t.page.waitForFunction(() => window.__signRequests.length === 1); chain.round += 5 }
    hold = !finished; service.blind = !finished
    const approve = page => page.evaluate(() => { window.__silent = false; window.__approve.shift()() })
    await approve(one.page)
    for (let i = 0; i < 20 && !(finished ? service.mint.status === 'confirmed' : chain.sent.length); i++) await pass(one.page, 2)
    await approve(two.page); await pass(two.page, 6)
    hold = false; service.blind = false
    for (let i = 0; i < 20 && service.mint.status !== 'confirmed'; i++) { await pass(one.page, 2); await pass(two.page, 2) }
    await pass(two.page, 6)
    assert.equal(service.mint.status, 'confirmed')
    assert.equal(service.payments().length, 1, `${finished ? 'the card was finished' : 'the first payment was on its way'}: paid once`)
    await one.close()
  }
  // 14. what the wallet is asked to sign, to the microALGO: 0.01 to the right place with this mint's note, and the network's
  //     fees, which are higher for a quantum (Falcon) account
  for (const network of ['testnet', 'mainnet']) for (const quantum of [false, true]) {
    const chain = browserChain(), service = waitingFor(chain, network)
    const { page, close } = await open({ clock: true, chain, answer: service.answer, stored: quantum ? { 'cozmc:quantum-accounts': JSON.stringify([wallet]) } : {} })
    await press(page)
    const asked = await page.evaluate(() => window.__signRequests[0].map(t => [t.type, t.payment ? `${Number(t.payment.amount)} to ${t.payment.receiver}, ${new TextDecoder().decode(t.note)}` : '', Number(t.fee), Number(t.lastValid - t.firstValid)]))
    const own = quantum ? 3000 : 1000
    const pay = ['pay', `10000 to ${service.mint.fee.receiver}, ${fee().note}`, own, 1000]
    assert.deepEqual(asked, network === 'testnet' ? [pay] : [pay, ['appl', '', own + 3000, 1000], ['axfer', '', own, 1000]], `${network}, ${quantum ? 'quantum' : 'ordinary'}`)
    await close()
  }
  // 15. a phone that never answers: after a minute, not before, the panel offers to start again. The server is asked first; then
  //     the wallet has two requests, and whichever is approved in whatever order, one payment is made
  const offer = page => page.getByText('Your wallet hasn’t answered yet.')
  const approve = (page, n) => page.evaluate(n => window.__approve[n](), n)
  const silent = async (network, more = {}) => {
    const chain = browserChain(), service = waitingFor(chain, network)
    const t = await open({ clock: true, chain, signs: true, answer: service.answer, ...more })
    await t.page.evaluate(() => { window.__silent = true })
    return { chain, service, ...t }
  }
  const asked = async (page, n) => { for (let i = 0; i < 20 && await requests(page) < n; i++) await pass(page, 1); assert.equal(await requests(page), n) }
  for (const network of ['testnet', 'mainnet']) for (const order of [[0, 1], [1, 0], [0], ['early', 1]]) {
    const { chain, service, page, errors, close } = await silent(network)
    await pressed(page); await asked(page, 1)
    await pass(page, 56)
    assert.equal(await offer(page).count(), 0, 'not before a minute has passed')
    await pass(page, 8)
    await offer(page).waitFor()
    assert.equal(await page.locator('.pcard-mint .row button').isDisabled(), true)
    chain.round += 20
    const before = service.asked.length
    await page.getByRole('button', { name: 'Start again' }).click()
    if (order[0] === 'early') await approve(page, 0)                                   // the older one is approved before the wallet has the new one
    await asked(page, 2)
    assert.ok(service.asked.length > before, 'the server is asked before the wallet is')
    assert.equal(await offer(page).count(), 0)
    for (const n of order) if (n !== 'early') { await approve(page, n); await pass(page, 4) }
    if (order.length === 1) {
      await pass(page, 20)
      assert.deepEqual([chain.sent.length, service.mint.status], [0, 'awaiting_fee'], 'what is approved of the older request is never sent')
      await approve(page, 1)
    }
    await asked(page, 3)                                                              // paid for: now the wallet is asked to accept the asset
    assert.deepEqual([service.payments().length, chain.sent.length, service.mint.status], [1, 1, 'confirmed'], `${network}, approved in this order: ${order}: paid once`)
    // that one isn't answered either: starting again asks for the same, and nothing is paid
    await pass(page, 62)
    await page.getByRole('button', { name: 'Start again' }).click()
    await asked(page, 4)
    assert.deepEqual(await page.evaluate(() => window.__signRequests.slice(2).map(g => g.map(t => t.type))), [['axfer'], ['axfer']])
    await approve(page, 3)
    for (let i = 0; i < 20 && service.mint.delivery?.status !== 'delivered'; i++) await pass(page, 2)
    await approve(page, 2); await pass(page, 4)
    assert.deepEqual([service.mint.delivery?.status, service.payments().length, chain.sent.length], ['delivered', 1, 2])
    assert.deepEqual(errors, [])
    await close()
  }

  // 16. paid from another device while this phone kept silent: starting again finds that payment and asks for none
  {
    const { chain, service, page, close } = await silent('testnet')
    await pressed(page); await asked(page, 1); await pass(page, 64)
    const elsewhere = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: issuer, amount: 10000, note: new TextEncoder().encode(service.mint.fee.note),
      suggestedParams: { fee: 1000n, minFee: 1000n, flatFee: true, firstValid: 4000n, lastValid: 5000n, genesisID: 'testnet-v1.0', genesisHash: algosdk.base64ToBytes('SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=') } })
    chain.landed.set(elsewhere.txID(), { txn: elsewhere, round: chain.round })
    await page.getByRole('button', { name: 'Start again' }).click()
    await asked(page, 2)
    assert.deepEqual(await page.evaluate(() => window.__signRequests[1].map(t => t.type)), ['axfer'], 'the wallet is only asked to accept the asset')
    await approve(page, 0); await pass(page, 4)
    assert.deepEqual([service.mint.feeTxid, service.payments().length], [elsewhere.txID(), 1])
    await close()
  }

  // 17. one approval that answers both open requests with the older one's transactions: nothing is sent that wasn't asked for now
  {
    const { chain, service, page, close } = await silent('testnet')
    await pressed(page); await asked(page, 1); await pass(page, 64); chain.round += 20
    await page.getByRole('button', { name: 'Start again' }).click(); await asked(page, 2)
    await page.evaluate(() => { window.__answers = 0 })
    await approve(page, 1); await approve(page, 0); await pass(page, 4)
    assert.equal(await page.getByRole('alert').innerText(), 'Your wallet answered an earlier request, so nothing was sent. Try again.')
    assert.equal(chain.sent.length, 0)
    await page.evaluate(() => { window.__answers = undefined; window.__silent = false })
    await pressed(page)
    for (let i = 0; i < 30 && service.mint.delivery?.status !== 'delivered'; i++) await pass(page, 2)
    assert.equal(service.payments().length, 1)
    await close()
  }
  // 18. who is named when something fails. "Rejected" is also what the network says of a payment that was signed and sent: then
  //     the page never says that nothing was signed, and the same payment is finished with. And a wallet that has accepted
  //     the asset isn't told that it hasn't, because the server's node is a block behind
  for (const how of ['rejected', 'evicted']) {
    const chain = Object.assign(browserChain(), { next: [how] }), service = Object.assign(waitingFor(chain), { late: 2 })
    const { page, close } = await open({ clock: true, chain, signs: true, answer: service.answer })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), 'That couldn’t be finished just now. Try again: you won’t be charged twice.', how)
    await pressed(page)
    for (let i = 0; i < 40 && service.mint.delivery?.status !== 'delivered'; i++) { await pass(page, 2); assert.equal(await page.getByRole('alert').count(), 0) }
    assert.deepEqual([service.mint.delivery?.status, service.payments().length], ['delivered', 1])
    await close()
  }
  // 19. a wallet short of ALGO on MainNet: how much it needs to mint, and the mint's price (not a score's)
  for (const [quantum, needs] of [[false, '0.017'], [true, '0.025']]) {
    const chain = Object.assign(browserChain(), { broke: true }), service = waitingFor(chain, 'mainnet')
    const { page, close } = await open({ clock: true, chain, answer: service.answer, stored: quantum ? { 'cozmc:quantum-accounts': JSON.stringify([wallet]) } : {} })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), `This wallet needs about ${needs} ALGO free to mint (0.01 to burn plus network fees).`)
    assert.equal(await requests(page), 0)
    await close()
  }
  // 20. two tabs, both with that same dead payment. One is still looking it up while the other has let it go, paid again and
  //     sent that: what the first one learns of the old payment never makes it forget the new one
  {
    const chain = browserChain(), service = Object.assign(waitingFor(chain), { blind: true })
    let hold = null, release = null
    const answer = (method, body, who) => body?.feeTxid && body.feeTxid !== dead && hold ? { status: 409, json: { error: 'fee_pending' } } : service.answer(method, body, who)
    const one = await open({ clock: true, chain, signs: true, answer, stored: { [kept]: JSON.stringify({ txid: dead, lastValid: 1040 }) } }), two = await open({ clock: true, chain, signs: true, answer, tab: one.context })
    chain.slow = request => { if (!hold && request.frame().page() === one.page) hold = new Promise(r => { release = r }); return request.frame().page() === one.page ? hold : null }
    await one.page.evaluate(() => { window.__silent = true })
    await pressed(one.page); for (let i = 0; i < 30 && !hold; i++) await pass(one.page, 2)
    assert.ok(hold, 'the first tab asks the indexer about the old payment, and waits')
    await pressed(two.page); for (let i = 0; i < 40 && !chain.sent.length; i++) await pass(two.page, 2)
    const paid = chain.sent[0].txids[0]
    release(); await pass(one.page, 6)
    assert.ok((await one.page.evaluate(k => localStorage.getItem(k), kept) ?? '').includes(paid), 'the new payment is still remembered')
    chain.round += 5; hold = null; service.blind = false; chain.slow = null
    for (let i = 0; i < 20; i++) { if (await requests(one.page) && await one.page.evaluate(() => window.__approve?.length)) await one.page.evaluate(() => window.__approve.splice(0).forEach(f => f())); await pass(one.page, 2); await pass(two.page, 2) }
    assert.equal(service.payments().length, 1, 'paid once')
    await one.close()
  }
  // 21. two tabs, both approved in the same instant: both ask the server whether anything has been paid, both hear no at the
  //     same moment, and still only one of the two payments is sent. (A race, so it is run several times)
  for (let round = 0; round < 6; round++) {
    const chain = browserChain(), service = Object.assign(waitingFor(chain), { blind: true })
    let together = false, waiting = 0
    const answer = async (method, body, who) => {
      const a = service.answer(method, body, who)
      // the server's answers to both come together, if both have asked
      if (together && method === 'POST' && !body.feeTxid) { waiting++; for (let i = 0; i < 30 && waiting < 2; i++) await new Promise(r => setTimeout(r, 10)) }
      return a
    }
    const one = await open({ clock: true, chain, signs: true, answer }), two = await open({ clock: true, chain, signs: true, answer, tab: one.context })
    for (const t of [one, two]) { await t.page.evaluate(() => { window.__silent = true }); await pressed(t.page); await t.page.waitForFunction(() => window.__signRequests.length === 1); chain.round += 5 }
    together = true
    await Promise.all([one, two].map(t => t.page.evaluate(() => { window.__silent = false; window.__approve.shift()() })))
    await new Promise(r => setTimeout(r, 700)); together = false
    for (let i = 0; i < 20 && service.mint.status !== 'confirmed'; i++) { await pass(one.page, 2); await pass(two.page, 2) }
    await pass(one.page, 6); await pass(two.page, 6)
    assert.deepEqual([service.mint.status, service.payments().length], ['confirmed', 1], 'paid once')
    await one.close()
  }

  // 22. a quantum account, with real Falcon signatures. The page doesn't know yet that it is one: the first request has an
  //    ordinary account's fees, which the signature gives away, so nothing is sent and nothing is kept; the next press asks for
  //    the right fees and goes through, down to accepting the asset
  for (const network of ['testnet', 'mainnet']) {
    const { generateKey, signCompressed } = await import('falcon-1024'), key = generateKey()
    const falcon = algosdk.addressWithSignersFromRawFalcon1024Signer({ falcon1024PublicKey: key.publicKey, falcon1024Signer: async bytes => signCompressed(key.privateKey, bytes) })
    const chain = browserChain(), service = waitingFor(chain, network), who = falcon.address.toString()
    const { page, errors, close } = await open({ clock: true, chain, who, answer: (method, body) => service.answer(method, body, who),
      signer: async txns => (await falcon.txnSigner(txns.map(b => algosdk.decodeUnsignedTransaction(new Uint8Array(b))), txns.map((_, i) => i))).map(b => [...b]) })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), 'That couldn’t be finished just now. Try again: you won’t be charged twice.')
    assert.deepEqual([chain.sent.length, await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('fee')))], [0, []])
    await pressed(page)
    for (let i = 0; i < 40 && service.mint.delivery?.status !== 'delivered'; i++) await pass(page, 2)
    const ordinary = network === 'mainnet' ? [1000, 4000, 1000] : [1000], quantum = network === 'mainnet' ? [3000, 6000, 3000] : [3000]
    assert.deepEqual(await page.evaluate(() => window.__signRequests.map(g => g.map(t => Number(t.fee)))), [ordinary, quantum, [3000]], network)
    assert.deepEqual([service.mint.delivery?.status, service.payments().length, chain.sent.length], ['delivered', 1, 2])
    assert.deepEqual(errors, [])
    await close()
  }
  // 23. paid for from this device, but the answer was lost, and then the server offers nothing: another card of the wallet's was
  //     paid for elsewhere, so it has to wait out its week, or the server can't look for a payment just now. The card paid for
  //     from here still finishes; one whose payment never arrived waits like any other, and the wallet isn't asked for anything
  for (const [refusal, arrived] of [['card_weekly', true], ['card_weekly', false], ['fee_pending', true]]) {
    const next = new Date(Date.now() + 3 * 864e5).toISOString()
    const chain = Object.assign(browserChain(), { next: arrived ? ['dropped'] : ['lost', 'lost'] }), service = Object.assign(waitingFor(chain), { blind: true })
    let refusing = false
    const answer = (method, body, who) => !refusing ? service.answer(method, body, who)
      : method === 'GET' ? { json: { ...service.list().json, nextMintAt: refusal === 'card_weekly' ? next : null } }
      : service.mint.status === 'awaiting_fee' && !body.feeTxid ? { status: refusal === 'card_weekly' ? 429 : 409, json: { error: refusal, nextMintAt: next } } : service.answer(method, body, who)
    const { page, errors, close } = await open({ clock: true, chain, signs: true, answer })
    await press(page)
    assert.equal(chain.sent.length, 1)
    refusing = true
    if (!arrived) chain.round += 1100
    await page.reload(); await opened(page); await page.getByText('Checking your cards…').waitFor({ state: 'hidden' })
    assert.equal(await page.locator('.pcard-mint .row button').isEnabled(), true, 'what was sent from here isn’t held back')
    await pressed(page)
    for (let i = 0; i < 40 && service.mint.delivery?.status !== 'delivered' && !await page.getByRole('alert').count(); i++) await pass(page, 2)
    assert.deepEqual(await page.evaluate(() => window.__signRequests.map(g => g.map(t => t.type))), arrived ? [['axfer']] : [], 'no other payment is asked for')
    if (arrived) assert.deepEqual([service.mint.delivery?.status, service.payments().length], ['delivered', 1])
    else {
      assert.match(await page.getByRole('alert').innerText(), /^You can mint one card a week\. Your next card can be minted from /)
      assert.equal(await page.getByRole('button', { name: /^Next card from / }).isDisabled(), true)
    }
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => k.includes('fee'))), [])
    assert.deepEqual(errors, [])
    await close()
  }
  // 24. a card was minted in another tab (or on another device) since this one looked: a press here is refused, as only one a
  //     week can be minted, and that card is shown, as it may still be waiting to be received. If the cards can't be read just
  //     then, the page says so and offers to try again, until they can
  for (const failing of [0, 2]) {
    const next = new Date(Date.now() + 6 * 864e5).toISOString()
    let elsewhere = false, fails = 0
    const mints = () => elsewhere ? [row({ companionId: '99999999-9999-4999-8999-999999999999', serial: 30, status: 'confirmed', assetId: 9030, fee: undefined, feeTxid: 'F'.repeat(52), delivery: { status: 'awaiting_optin', txid: null } })] : []
    const { page, errors, close } = await open({ answer: method => method === 'GET'
      ? fails-- > 0 ? refused : { json: { network: 'testnet', issuer, balanceAlgo: 5, dailyCap: 50, feeMicro: 10000, paused: false, signedIn: true, nextMintAt: elsewhere ? next : null, mints: mints() } }
      : { status: 429, json: { error: 'card_weekly', nextMintAt: next } } })
    const button = page.getByRole('button', { name: 'Mint my card for 0.01 TestNet ALGO' })
    await button.waitFor()
    elsewhere = true; fails = failing
    await button.click()
    await page.getByRole('alert').filter({ hasText: /^You can mint one card a week\. Your next card can be minted from / }).waitFor()
    for (let i = 0; i < failing; i++) {
      await page.getByText('Your cards couldn’t be checked just now. Anything already paid for is kept.').waitFor()
      assert.equal(await page.getByRole('button', { name: 'Receive in my wallet' }).count(), 0)
      await page.getByRole('button', { name: 'Try again' }).click()
    }
    await page.getByRole('button', { name: 'Receive in my wallet' }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Try again' }).count(), 0)
    assert.match(await text(page), /Player Card #30 asset 9030/i)
    assert.equal(await page.getByRole('button', { name: 'Receive in my wallet' }).isEnabled(), true, 'the card that is waiting can be received')
    assert.equal(await page.getByRole('button', { name: /^Next card from / }).isDisabled(), true)
    assert.deepEqual(errors, [])
    await close()
  }
  console.log('Player card mint panel browser test passed.')
} finally {
  await browser.close()
}
