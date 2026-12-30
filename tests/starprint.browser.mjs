/* The Starprint NFT panel in real Chrome, with a stand-in wallet (tests/starprint-browser/fake-wallet.tsx) and
   a simulated mint service. Run from the COZMC checkout with Playwright installed:
     node tests/starprint.browser.mjs            (PW_CHROMIUM may point at an installed Chrome/Chromium)
   Covers: the fee and privacy wording on TestNet and MainNet, each state (new, paying, minting, ready to
   receive, delivered), that Mint asks the wallet to sign exactly the 0.01 fee with this mint's note, and one a week:
   until then the button says when the next can be minted (one already paid for still finishes); that a paid mint or a
   transfer that was held up goes on by itself, without a press; and that a first answer that fails is asked for again,
   with no word about a network before the server has named it.
   Nothing reaches Algorand: every outside request is answered or blocked here. */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const algosdk = require('algosdk')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://starprint.test'
const wallet = algosdk.generateAccount().addr.toString()
const issuer = algosdk.generateAccount().addr.toString()

const bundle = await build({
  stdin: {
    contents: `import { createRoot } from 'react-dom/client'; import { StarprintMintPanel } from './src/cozmling/account/StarprintMint'
      createRoot(document.getElementById('root')).render(<StarprintMintPanel wallet={window.__wallet} companion={{ companionId: 'c-1', name: 'Orbi', kind: 'adventurer', hatch: { status: 'hatched' } }} />)`,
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
    answer. clock: the page's clock stands still but for pass(). */
async function open({ network = 'testnet', mints = [], onPost, paused = false, nextMintAt = null, postStatus = 200, answer = () => null, clock = false } = {}) {
  const context = await browser.newContext()
  const posts = []
  await context.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.pathname === '/api/starprint-mint') {
      const own = await answer(route.request().method(), route.request().postDataJSON())
      if (own) { if (route.request().method() === 'POST') posts.push(route.request().postDataJSON()); return route.fulfill(own) }
      if (route.request().method() === 'GET') return route.fulfill({ json: { network, issuer, balanceAlgo: 5, dailyCap: 20, feeMicro: 10000, paused, nextMintAt, mints } })
      const body = route.request().postDataJSON(); posts.push(body)
      if (postStatus !== 200) return route.fulfill({ status: postStatus, json: onPost(body) })
      return route.fulfill({ json: { mint: onPost ? onPost(body) : row() } })
    }
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname === '/v2/transactions/params') {
      return route.fulfill({ json: { 'consensus-version': 'v40', fee: 0, 'genesis-hash': 'SGO1GKSzyE7IEPItTxCByw9x8FmnrCDexi9/cOUJOiI=', 'genesis-id': 'testnet-v1.0', 'last-round': 1000, 'min-fee': 1000 } })
    }
    return route.abort()
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  if (process.env.DEBUG) page.on('console', m => console.log('console:', m.text())), page.on('requestfailed', r => console.log('failed:', r.url()))
  if (clock) await page.clock.install()
  await page.goto(origin + '/')
  await page.locator('summary').click()
  return { page, posts, errors, close: () => context.close() }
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
  console.log('Starprint panel browser test passed.')
} finally {
  await browser.close()
}
