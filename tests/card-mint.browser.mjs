/* The player card mint panel (src/cards/CardMint.tsx) in real Chrome, with a stand-in wallet already signed in
   (tests/starprints-browser/fake-wallet.tsx) and a simulated /api/card-mint. Run: node tests/card-mint.browser.mjs
   (or npm run test:browser -- card-mint; SHOTS=<folder> saves screenshots).
   Covers: nothing shows where card minting is off; the TestNet and MainNet wording; Mint sends the card as the page
   shows it and asks the wallet to sign exactly the 0.01 fee with this card's note; a card waiting for its fee is carried
   on, not doubled; minted editions are listed with their state; one card a week: until then the button says when the
   next can be minted, and a refusal says so too; a paid card or a transfer that was held up goes on by itself; an answer
   that fails is asked for again, instead of leaving the panel (or a paid card) out. Nothing reaches Algorand. */
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const algosdk = require('algosdk')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://card.test'
const wallet = algosdk.generateAccount().addr.toString()
const issuer = algosdk.generateAccount().addr.toString()
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

const card = {
  name: 'cozmc.algo', tier: 'blackhole', holding: 227994682, rank: 3, holders: 412, burned: 7400000, streak: 0, bestStreak: 4,
  games: [{ id: 'moon-bounce', title: 'Moon Bounce', best: 23100, onChain: true }], badges: { earned: 5, total: 30 },
}
const bundle = await build({
  stdin: {
    contents: `import { createRoot } from 'react-dom/client'; import { CardMintPanel } from './src/cards/CardMint'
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
/** answer(method, body): { status, json } for a request to the mint service, or nothing for the usual answer. clock: the
    page's clock stands still but for pass(). */
async function open({ enabled = true, network = 'testnet', mints = [], onPost, signedIn = true, indexerStatus = 404, stored = null, nextMintAt = null, postStatus = 200, answer = () => null, clock = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 640, height: 900 } })
  const posts = []
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.origin === origin && url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents) })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.pathname === '/api/cozmling-wallet') return route.fulfill({ json: { address: wallet } })     // already signed in
    if (url.pathname === '/api/card-mint') {
      const own = answer(req.method(), req.postDataJSON())
      if (own) { if (req.method() === 'POST') posts.push(req.postDataJSON()); return route.fulfill(own) }
      if (!enabled) return route.fulfill({ status: 404, json: { error: 'disabled' } })
      if (req.method() === 'GET') return route.fulfill({ json: { network, issuer, balanceAlgo: 5, dailyCap: 50, feeMicro: 10000, paused: false, signedIn, nextMintAt, mints: signedIn ? mints : [] } })
      const body = req.postDataJSON(); posts.push(body)
      if (postStatus !== 200) return route.fulfill({ status: postStatus, json: onPost(body) })
      return route.fulfill({ json: { mint: onPost ? onPost(body) : row({ companionId: body.cardId }) } })
    }
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname === '/v2/status') return route.fulfill({ json: { 'last-round': 5000 } })
    if (url.hostname === 'testnet-idx.algonode.cloud' && url.pathname.startsWith('/v2/transactions/')) return route.fulfill({ status: indexerStatus, json: { message: 'no transaction found' } })
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname === '/v2/transactions/params') {
      return route.fulfill({ json: { 'consensus-version': 'v40', fee: 0, 'genesis-hash': 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'genesis-id': 'testnet-v1.0', 'last-round': 1000, 'min-fee': 1000 } })
    }
    return route.abort()
  })
  if (stored) await context.addInitScript(([k, v]) => localStorage.setItem(k, v), stored)
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (clock) await page.clock.install()
  await page.goto(origin + '/')
  return { page, posts, errors, close: () => context.close() }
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
  // 6. a payment sent from this device that never landed (its window closed at round 1040, the chain is at 5000):
  //    let go and paid again only when the indexer says it has no such transaction; never while the indexer is failing
  for (const [indexerStatus, paysAgain] of [[404, true], [500, false]]) {
    const waiting = row({ companionId: '55555555-5555-4555-8555-555555555555', serial: 11 })
    const dead = 'D'.repeat(52)
    const { page, close } = await open({
      mints: [waiting], indexerStatus, stored: [`cozmc-card-fee:${waiting.companionId}`, JSON.stringify({ txid: dead, lastValid: 1040 })],
      onPost: body => { if (body.feeTxid) throw Object.assign(new Error('fee_pending'), { pending: true }); return waiting },
    })
    // the server keeps answering fee_pending for the dead payment
    await page.route('**/api/card-mint', route => route.request().method() === 'POST' && route.request().postDataJSON().feeTxid
      ? route.fulfill({ status: 409, json: { error: 'fee_pending' } }) : route.fallback())
    await page.getByRole('button', { name: 'Mint my card for 0.01 TestNet ALGO' }).click()
    await page.getByRole('alert').waitFor({ timeout: 60_000 })
    const asked = await page.evaluate(() => window.__signRequests.length)
    assert.equal(asked, paysAgain ? 1 : 0, paysAgain ? 'a dead payment is let go and paid again' : 'no second payment while the indexer is failing')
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
  console.log('Player card mint panel browser test passed.')
} finally {
  await browser.close()
}
