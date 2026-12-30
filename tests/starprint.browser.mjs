/* The Starprint NFT panel in real Chrome, with a stand-in wallet (tests/starprint-browser/fake-wallet.tsx) and
   a simulated mint service. Run from the COZMC checkout with Playwright installed:
     node tests/starprint.browser.mjs            (PW_CHROMIUM may point at an installed Chrome/Chromium)
   Covers: the fee and privacy wording on TestNet and MainNet, each state (new, paying, minting, ready to
   receive, delivered), that Mint asks the wallet to sign exactly the 0.01 fee with this mint's note, and one a week:
   until then the button says when the next can be minted (one already paid for still finishes); that a paid mint or a
   transfer that was held up goes on by itself, without a press; that a first answer that fails is asked for again,
   with no word about a network before the server has named it; and that a payment that never arrived is let go once it no
   longer can, and never paid twice, whichever answer is lost; and that a phone which never answers can be asked again after
   a minute, with one payment at most, whatever is approved.
   Nothing reaches Algorand: every outside request is answered or blocked here. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { browserChain, mintService } from './fixtures/browser-chain.mjs'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const algosdk = require('algosdk')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://starprint.test'
const account = algosdk.generateAccount(), wallet = account.addr.toString()      // a throwaway account, empty
const issuer = algosdk.generateAccount().addr.toString()

const bundle = await build({
  stdin: {
    contents: `import { createRoot } from 'react-dom/client'; import algosdk from 'algosdk'; import { StarprintMintPanel } from './src/cozmling/account/StarprintMint'
      window.__algod = new algosdk.Algodv2('', 'https://mainnet-api.algonode.cloud', '')
      const root = createRoot(document.getElementById('root'))
      window.__show = on => root.render(on ? <StarprintMintPanel wallet={window.__wallet} companion={{ companionId: 'c-1', name: 'Orbi', kind: 'adventurer', hatch: { status: 'hatched' } }} /> : null)
      window.__show(true)`,
    resolveDir: root, loader: 'tsx', sourcefile: 'starprint-entry.tsx',
  },
  bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true,
  alias: { '@txnlab/use-wallet-react': './tests/starprint-browser/fake-wallet.tsx' },
  define: { 'import.meta.env.DEV': 'false' },
})
const files = new Map(bundle.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
const html = `<!doctype html><html><body><div id="root"></div><script>window.__wallet=${JSON.stringify(wallet)};window.__signRequests=[]</script><script type="module" src="/stdin.js"></script></body></html>`

const fee = { network: 'testnet', receiver: issuer, amountMicro: 10000, note: 'cozmc:starprint:v1:fee:' + 'a'.repeat(24), burnsCozmc: false }
const row = (over = {}) => ({ companionId: 'c-1', serial: 7, status: 'awaiting_fee', assetId: null, txid: null, explorer: null, publicName: null, feeTxid: null, delivery: null, fee, ...over })

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
/** answer(method, body): { status, json } (or a promise of it) for a request to the mint service, or nothing for the usual
    answer. clock: the page's clock stands still but for pass(). chain: a stand-in chain (tests/fixtures/browser-chain.mjs).
    stored: what the browser's storage holds. signs: the wallet signs, instead of declining. signer: does it in this test, for
    the account `who`. tab: opens in that browser. */
async function open({ network = 'testnet', mints = [], onPost, paused = false, nextMintAt = null, postStatus = 200, answer = () => null, clock = false, chain = null, stored = {}, signs = false, tab = null, who = wallet, signer = null } = {}) {
  const context = tab ?? await browser.newContext()
  const posts = []
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html.replace(wallet, who) })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.pathname === '/api/starprint-mint') {
      const own = await answer(route.request().method(), route.request().postDataJSON(), wallet)
      if (own) { if (route.request().method() === 'POST') posts.push(route.request().postDataJSON()); return route.fulfill(own) }
      if (route.request().method() === 'GET') return route.fulfill({ json: { network, issuer, balanceAlgo: 5, dailyCap: 20, feeMicro: 10000, paused, nextMintAt, mints } })
      const body = route.request().postDataJSON(); posts.push(body)
      if (postStatus !== 200) return route.fulfill({ status: postStatus, json: onPost(body) })
      return route.fulfill({ json: { mint: onPost ? onPost(body) : row() } })
    }
    if (chain && await chain.answer(route)) return
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname === '/v2/transactions/params') {
      return route.fulfill({ json: { 'consensus-version': 'v40', fee: 0, 'genesis-hash': 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'genesis-id': 'testnet-v1.0', 'last-round': 1000, 'min-fee': 1000 } })
    }
    return route.abort()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (process.env.DEBUG) page.on('console', m => console.log('console:', m.text())), page.on('requestfailed', r => console.log('failed:', r.url()))
  if (signer) await page.exposeFunction('__signer', signer)
  if (clock) await page.clock.install()
  await context.addInitScript(([stored, key]) => { for (const [k, v] of Object.entries(stored)) if (!sessionStorage.getItem('put')) localStorage.setItem(k, v); sessionStorage.setItem('put', '1'); if (key) window.__key = key },
    [stored, signs ? [...account.sk] : null])
  await page.goto(origin + '/')
  await page.locator('summary').click()
  return { page, posts, errors, context, close: () => context.close() }
}
const text = page => page.locator('.sl-mint').innerText()
/** That many seconds go by on the page, with time for its requests to be answered. */
const pass = async (page, seconds) => { for (let s = 0; s < seconds; s += 2) { await page.clock.runFor(2000); await new Promise(r => setTimeout(r, 25)) } }
const refused = { status: 503, json: { error: 'temporarily_unavailable' } }

try {
  // 1. TestNet, nothing minted yet: live minting is coming shortly, the fee (same 0.01 as MainNet), what goes public, the name opt-in
  {
    const { page, posts, errors, close } = await open({ onPost: () => row() })
    await page.getByRole('button', { name: 'Mint for 0.01 TestNet ALGO' }).waitFor()
    const t = await text(page)
    assert.match(t, /Starprint NFT \(TestNet\)/)
    assert.match(t, /Live minting on Algorand MainNet is in the works and coming shortly\. For now Starprints are minted on TestNet only\./)
    assert.match(t, /Mint fee: 0\.01 TestNet ALGO plus a 0\.001 network fee, the same 0\.01 as on MainNet/)
    assert.match(t, /its Sun, Moon and Rising signs, element and archetype, and a picture of its birth chart\. Never its birthplace or anything about you/)
    await page.getByLabel('Include the name “Orbi”').check()
    await page.getByRole('button', { name: 'Mint for 0.01 TestNet ALGO' }).click()
    await page.getByRole('alert').waitFor()
    assert.deepEqual(posts[0], { companionId: 'c-1', publicName: 'Orbi' })
    // the wallet was asked to sign exactly one payment: 0.01 to the issuer, with this mint's note
    const asked = await page.evaluate(() => window.__signRequests.map(g => g.map(t => ({ type: t.type, to: t.payment?.receiver?.toString(), amount: Number(t.payment?.amount), note: new TextDecoder().decode(t.note) }))))
    assert.deepEqual(asked, [[{ type: 'pay', to: issuer, amount: 10000, note: fee.note }]])
    assert.equal(await page.getByRole('alert').innerText(), 'Nothing was signed, so nothing happened.')
    assert.equal(await page.getByRole('button', { name: 'Pay 0.01 TestNet ALGO and mint' }).count(), 1, 'can try again')
    assert.deepEqual(errors, [])
    await close()
  }

  // 2. MainNet wording: no rehearsal, the fee buys and burns COZMC, no faucet
  {
    const { page, errors, close } = await open({ network: 'mainnet' })
    await page.getByRole('button', { name: 'Mint for 0.01 ALGO' }).waitFor()
    const t = await text(page)
    assert.doesNotMatch(t, /TestNet|rehearsal|faucet|coming shortly/)
    assert.match(t, /Mint fee: 0\.01 ALGO, which buys COZMC and burns it, plus about 0\.006 ALGO in network fees/)
    assert.deepEqual(errors, [])
    await close()
  }

  // 3. minted, not yet received: the asset link, what accepting it holds back, and the Receive button
  {
    const { page, errors, close } = await open({ mints: [row({ status: 'confirmed', assetId: 7123, explorer: 'https://lora.algokit.io/testnet/asset/7123', delivery: { status: 'awaiting_optin', txid: null }, fee: undefined })] })
    await page.getByRole('button', { name: 'Receive in my wallet' }).waitFor()
    const t = await text(page)
    assert.match(t, /Orbi is Starprint #7 on Algorand TestNet, asset 7123\. It’s ready to send to your wallet\./)
    assert.match(t, /holds back 0\.1 TestNet ALGO of your balance while you keep it/)
    assert.equal(await page.getByRole('link', { name: '7123' }).getAttribute('href'), 'https://lora.algokit.io/testnet/asset/7123')
    assert.deepEqual(errors, [])
    await close()
  }

  // 4. delivered
  {
    const { page, errors, close } = await open({ mints: [row({ status: 'confirmed', assetId: 7123, delivery: { status: 'delivered', txid: 'X' }, fee: undefined })] })
    await page.getByText('It’s in your wallet.').waitFor()
    assert.equal(await page.getByRole('button').count(), 0)
    assert.deepEqual(errors, [])
    await close()
  }
  // 5. paused: the button stays labelled but can't be pressed, and the page says why
  {
    const { page, errors, close } = await open({ paused: true })
    const button = page.getByRole('button', { name: 'Mint for 0.01 TestNet ALGO' })
    await button.waitFor()
    assert.equal(await button.isDisabled(), true)
    assert.match(await text(page), /paused for a moment\. Anything already paid for is kept/)
    assert.deepEqual(errors, [])
    await close()
  }
  // 6. one a week: minted another this week, the button waits and says when; one whose fee is already paid finishes
  {
    const next = new Date(Date.now() + 3 * 864e5).toISOString()
    const { page, posts, errors, close } = await open({ nextMintAt: next })
    const button = page.getByRole('button', { name: /^Next Starprint from / })
    await button.waitFor()
    assert.equal(await button.isDisabled(), true)
    assert.match(await text(page), /You can mint one Starprint a week\. Your next one can be minted from /)
    if (process.env.SHOTS) await page.locator('.sl-mint').screenshot({ path: `${process.env.SHOTS}/starprint-weekly.png` })
    assert.equal(posts.length, 0)
    assert.deepEqual(errors, [])
    await close()
    const paid = await open({ nextMintAt: next, mints: [row({ feeFound: 'F'.repeat(52) })] })
    assert.equal(await paid.page.getByRole('button', { name: 'Finish minting (already paid)' }).isEnabled(), true)
    await paid.close()
  }
  // 7. the server refuses with starprint_weekly (the page didn't know yet): it says when, and the button waits
  {
    const next = new Date(Date.now() + 2 * 864e5).toISOString()
    const { page, close } = await open({ postStatus: 429, onPost: () => ({ error: 'starprint_weekly', nextMintAt: next }) })
    await page.getByRole('button', { name: 'Mint for 0.01 TestNet ALGO' }).click()
    await page.getByRole('alert').waitFor()
    assert.match(await page.getByRole('alert').innerText(), /^You can mint one Starprint a week\. Your next one can be minted from /)
    assert.equal(await page.getByRole('button', { name: /^Next Starprint from / }).isDisabled(), true)
    await close()
  }
  // 8. paid for, then held up by a refused request: the page itself asks for it again until it has gone on, with no press
  //    and no payment, even when the service fails in between
  {
    const minted = row({ status: 'confirmed', assetId: 7123, delivery: { status: 'awaiting_optin', txid: null }, fee: undefined })
    const sending = { ...minted, delivery: { status: 'sending', txid: 'X' } }, delivered = { ...minted, delivery: { status: 'delivered', txid: 'X' } }
    const queued = row({ status: 'queued', fee: undefined, feeTxid: 'F'.repeat(52) })
    for (const [held, answers, asks, says] of [
      [queued, [refused, minted], { companionId: 'c-1' }, 'It’s ready to send to your wallet.'],
      [sending, [refused, sending, delivered], { companionId: 'c-1', action: 'deliver' }, 'It’s in your wallet.'],
    ]) {
      let looked = 0, asked = 0
      const { page, posts, errors, close } = await open({ clock: true, network: 'mainnet',
        // looking (GET) never moves it on; one look fails as well
        answer: method => method === 'GET' ? (++looked === 2 ? refused : { json: { network: 'mainnet', issuer, feeMicro: 10000, paused: false, nextMintAt: null, mints: [held] } })
          : (a => a === refused ? a : { json: { mint: a } })(answers[asked++] ?? answers.at(-1)) })
      await pass(page, 40)
      assert.match(await text(page), new RegExp(says.replace('.', '\\.')), `${held.status}, ${held.delivery?.status}: went on by itself`)
      assert.deepEqual(posts, answers.map(() => asks), 'asked for again until it went on, and then no more')
      assert.equal(await page.evaluate(() => window.__signRequests.length), 0, 'the wallet isn’t asked for anything')
      assert.deepEqual(errors, [])
      await close()
    }
    // the wallet has given the asset up before it arrived: it can accept it again
    const { page, close } = await open({ clock: true, mints: [sending], postStatus: 409, onPost: () => ({ error: 'not_opted_in' }) })
    await pass(page, 6)
    assert.equal(await page.getByRole('button', { name: 'Receive in my wallet' }).isEnabled(), true)
    await close()
  }
  // 9. the first answer fails: nothing is said of a network or a price, and nothing can be pressed but Try again. Then the
  //    panel is the one it would have been. Before any answer it names no network either
  {
    let looks = 0, first = null
    const { page, errors, close } = await open({ network: 'mainnet', answer: method => { if (method === 'GET' && ++looks === 1) return new Promise(r => { first = r }) } })
    await page.getByText('Checking…').waitFor()
    assert.doesNotMatch(await text(page), /TestNet|MainNet|ALGO/, 'no answer yet: no network')
    first(refused)
    await page.getByRole('alert').waitFor()
    assert.match(await page.getByRole('alert').innerText(), /^Minting couldn’t be checked just now\. Anything already paid for is kept\. Try again$/i)
    assert.doesNotMatch(await text(page), /TestNet|MainNet|ALGO/, 'a failed answer: no network, no price')
    assert.equal(await page.getByRole('button').count(), 1, 'nothing to press but Try again')
    await page.getByRole('button', { name: 'Try again' }).click()
    await page.getByRole('button', { name: 'Mint for 0.01 ALGO' }).waitFor()
    assert.doesNotMatch(await text(page), /TestNet|coming shortly/)
    assert.equal(looks, 2, 'and no more looks than that')
    assert.deepEqual(errors, [])
    await close()
    // only a 404 says that minting is switched off
    const off = await open({ answer: () => ({ status: 404, json: { error: 'disabled' } }) })
    await off.page.getByText('Starprint minting is switched off right now.').waitFor()
    assert.doesNotMatch(await text(off.page), /TestNet|MainNet|ALGO/)
    assert.equal(await off.page.getByRole('button').count(), 0)
    await off.close()
    // the server has moved to another network since the page was opened: nothing is paid on one the page didn't speak of
    const moved = await open({ network: 'mainnet', onPost: () => row() })
    await moved.page.getByRole('button', { name: 'Mint for 0.01 ALGO' }).click()
    await moved.page.getByRole('alert').waitFor()
    assert.equal(await moved.page.getByRole('alert').innerText(), 'This page is out of date, so nothing was paid. Reload it and try again.')
    assert.equal(await moved.page.evaluate(() => window.__signRequests.length), 0)
    await moved.close()
  }
  // 10. a payment that was sent from this device and never arrived. It is let go, and paid again, only once it can't arrive
  //     any more: its window has closed and an indexer that has read past it doesn't have it
  const dead = 'D'.repeat(52), kept = 'cozmc-starprint-fee:c-1', until = `cozmc-starprint-fee-until:${dead}`
  const waitingFor = (chain, network) => mintService(chain, { companionId: 'c-1', network, receiver: network === 'mainnet' ? algosdk.getApplicationAddress(3656084807).toString() : issuer, note: fee.note })
  const pressed = page => page.locator('.sl-mint button').last().click()
  const opened = page => page.locator('summary').click()
  const requests = page => page.evaluate(() => window.__signRequests.length)
  /** Presses the button and lets time pass until the panel has said how it went. */
  const press = async page => { await pressed(page); for (let i = 0; i < 40 && !await page.getByRole('alert').count(); i++) await pass(page, 2) }
  for (const [what, lastValid, indexer, again] of [
    ['its window has closed, and the indexer doesn’t have it', 1040, null, 1], ['still in its window', 5300, null, 0], ['the indexer refuses to answer', 1040, 'down', 0],
    ['the indexer has only read up to that window', 1040, 1040, 0], ['kept by an earlier version, without its last round', null, null, 0]]) {
    const chain = Object.assign(browserChain(), { indexer }), service = waitingFor(chain)
    const { page, errors, close } = await open({ clock: true, chain, answer: service.answer, stored: { [kept]: dead, ...(lastValid ? { [until]: String(lastValid) } : {}) } })
    await press(page)
    assert.equal(await requests(page), again, `${what}: ${again ? 'paid again' : 'waited for, not paid again'}`)
    assert.equal(await page.evaluate(k => localStorage.getItem(k), kept), again ? null : dead)
    assert.equal(await page.getByRole('alert').innerText(), again ? 'Nothing was signed, so nothing happened.' : 'That couldn’t be finished just now. Try again: you won’t be charged twice.')
    if (lastValid === null) {
      // nothing sent before now can still arrive 1,000 rounds from now: then that one is let go too
      assert.equal(await page.evaluate(k => localStorage.getItem(k), until), '6000')
      chain.round = 6001
      await press(page)
      assert.equal(await requests(page), 1, 'and later it is let go')
    }
    assert.deepEqual(errors, [])
    await close()
  }

  // 11. the answer to sending the payment is lost, whether it arrived or not: the wallet isn't asked for another, and the
  //     mint is finished with that one. The same on both networks (on MainNet the fee is a group of three)
  for (const network of ['testnet', 'mainnet']) for (const how of ['dropped', 'lost']) {
    const chain = Object.assign(browserChain(), { next: [how] }), service = Object.assign(waitingFor(chain, network), { blind: true })
    const { page, errors, close } = await open({ clock: true, chain, signs: true, answer: service.answer })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), 'That couldn’t be finished just now. Try again: you won’t be charged twice.')
    const first = chain.sent[0].txids
    if (network === 'mainnet') { await page.reload(); await opened(page) }       // the same after a reload
    await pressed(page)
    for (let i = 0; i < 30 && service.mint.delivery?.status !== 'delivered'; i++) await pass(page, 2)
    await page.getByText('It’s in your wallet.').waitFor()
    assert.deepEqual(await page.evaluate(() => window.__signRequests.map(g => g.map(t => t.type))), network === 'mainnet' ? [['axfer']] : [['pay'], ['axfer']], 'one payment (on MainNet it was before the reload), then accepting the asset')
    assert.equal(service.payments().length, 1, `${network}, ${how}: paid once`)
    assert.deepEqual(chain.sent.slice(1, -1).map(s => s.txids), how === 'lost' ? [first] : [], 'one that never arrived is sent again, the very same one; one that did isn’t')
    assert.ok(first.includes(service.payments()[0]))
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
  //     still on its way or the mint is long finished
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
    assert.equal(service.payments().length, 1, `${finished ? 'the mint was finished' : 'the first payment was on its way'}: paid once`)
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
    const pay = ['pay', `10000 to ${service.mint.fee.receiver}, ${fee.note}`, own, 1000]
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
    assert.equal(await page.locator('.sl-mint .btn').isDisabled(), true)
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

  // 18. the visitor leaves the panel with a request open, comes back and presses again: the newest request counts, here too
  {
    const { chain, service, page, close } = await silent('testnet')
    await pressed(page); await asked(page, 1)
    await page.evaluate(() => window.__show(false)); await page.evaluate(() => window.__show(true)); await opened(page)
    chain.round += 20
    await pressed(page); await asked(page, 2)
    await approve(page, 1); for (let i = 0; i < 20 && service.mint.status !== 'confirmed'; i++) await pass(page, 2)
    await approve(page, 0); await pass(page, 6)
    assert.deepEqual([service.payments().length, service.mint.status], [1, 'confirmed'])
    await close()
  }
  // 19. who is named when something fails. "Rejected" is also what the network says of a payment that was signed and sent: then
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
  // 20. a wallet short of ALGO on MainNet: how much it needs to mint, and the mint's price (not a score's)
  for (const [quantum, needs] of [[false, '0.017'], [true, '0.025']]) {
    const chain = Object.assign(browserChain(), { broke: true }), service = waitingFor(chain, 'mainnet')
    const { page, close } = await open({ clock: true, chain, answer: service.answer, stored: quantum ? { 'cozmc:quantum-accounts': JSON.stringify([wallet]) } : {} })
    await press(page)
    assert.equal(await page.getByRole('alert').innerText(), `This wallet needs about ${needs} ALGO free to mint (0.01 to burn plus network fees).`)
    assert.equal(await requests(page), 0)
    await close()
  }
  // 21. two tabs, both with that same dead payment. One is still looking it up while the other has let it go, paid again and
  //     sent that: what the first one learns of the old payment never makes it forget the new one
  {
    const chain = browserChain(), service = Object.assign(waitingFor(chain), { blind: true })
    let hold = null, release = null
    const answer = (method, body, who) => body?.feeTxid && body.feeTxid !== dead && hold ? { status: 409, json: { error: 'fee_pending' } } : service.answer(method, body, who)
    const one = await open({ clock: true, chain, signs: true, answer, stored: { [kept]: dead, [until]: '1040' } }), two = await open({ clock: true, chain, signs: true, answer, tab: one.context })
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
  // 22. two tabs, both approved in the same instant: both ask the server whether anything has been paid, both hear no at the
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

  // 23. a quantum account, with real Falcon signatures. The page doesn't know yet that it is one: the first request has an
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
  console.log('Starprint panel browser test passed.')
} finally {
  await browser.close()
}
