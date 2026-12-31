/* The Starprints page (src/starprints/) in real Chrome, with a stand-in wallet (tests/starprints-browser/fake-wallet.tsx)
   and a stand-in server that casts charts with the real code (src/starprints/cast.ts). Run from the COZMC checkout:
     node tests/starprints.browser.mjs            (PW_CHROMIUM may point at an installed Chrome/Chromium; SHOTS=dir saves pictures)
   Covers: the front page for a visitor with no wallet (the maker and its sky are there for anyone, and keeping asks for a
   wallet), for a connected wallet that hasn't verified, and signed in; a wallet connecting halfway keeps what's chosen;
   making a Starprint on the front page (the live preview, an unknown time, the default birthplace, a postcode and a city
   found by its own name), and from its old address #/starprints/new; its birth chart and the mint panel; removing; the
   limit; making paused; the Weekly Star Chart, locked until the wallet holds the Starprint's NFT and then the next
   seven days; a sign-in that runs out while a page is open; signing in with a phone that doesn't answer; who is named
   when signing in fails (the wallet only when it was the wallet); going back from one Starprint straight to another; and
   trying again after a lost answer, with and without a change. Nothing reaches Algorand or a database. */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const algosdk = require('algosdk')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://starprints.test'
const wallet = algosdk.generateAccount().addr.toString()
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

const page = await build({
  stdin: {
    contents: `import { createRoot } from 'react-dom/client'; import { useEffect, useState } from 'react'; import { StarprintsPage } from './src/starprints/StarprintsPage'
      const route = () => { const [, , sub = null, extra = null] = location.hash.split('/'); return { sub, extra } }
      function App() { const [r, setR] = useState(route); useEffect(() => { const on = () => setR(route()); addEventListener('hashchange', on); return () => removeEventListener('hashchange', on) }, []); return <StarprintsPage sub={r.sub} extra={r.extra} /> }
      createRoot(document.getElementById('root')).render(<App />)`,
    resolveDir: root, loader: 'tsx', sourcefile: 'starprints-entry.tsx',
  },
  bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true,
  loader: { '.css': 'css', '.webp': 'file', '.png': 'file', '.mp4': 'file', '.webm': 'file', '.jpg': 'file', '.woff2': 'file' },
  alias: { '@txnlab/use-wallet-react': './tests/starprints-browser/fake-wallet.tsx' },
  define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production', VITE_COZMC_STARPRINT_MINT: '1', VITE_COZMLING_WALLET_ACCOUNT: '1' }) },
})
const files = new Map(page.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
const css = [...files.keys()].filter(f => f.endsWith('.css'))
const htmlFor = connected => `<!doctype html><html><head>${css.map(f => `<link rel="stylesheet" href="${f}">`).join('')}
  <link rel="stylesheet" href="/site.css"></head><body><main class="wrap main"><div id="root"></div></main>
  <script>window.__wallet=${JSON.stringify(connected)};window.__signRequests=[]</script><script type="module" src="/stdin.js"></script></body></html>`
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })

// the server's casting, the real code
const server = await build({ entryPoints: [`${root}/src/starprints/cast.ts`], bundle: true, write: false, platform: 'node', format: 'esm', outdir: 'out' })
const { castStarprint } = await import(`data:text/javascript;base64,${Buffer.from(server.outputFiles[0].contents).toString('base64')}`)

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
let last = null
const state = { starprints: [], limit: 10, open: true, session: true, mints: [], holds: false, minting: 200, signIns: [], lose: 0 }
/** The sign-in server: a message to sign, and the session once it has come back signed. */
const signIn = body => {
  state.signIns.push(body.action === 'verify' ? `verify ${body.token}` : body.action)
  if (body.action === 'verify') state.session = true
  return { json: body.action === 'verify' ? { address: wallet } : { data: 'e30=', token: `message ${state.signIns.filter(a => a === 'challenge').length}` } }
}
/** A fresh page at `hash`: with this test's wallet connected (and signed in while state.session), or none (visitor). */
async function open(hash, { visitor = false, width = 1280, clock = false, init = null, server = signIn } = {}) {
  const context = await browser.newContext({ viewport: { width, height: 900 } })
  const html = htmlFor(visitor ? null : wallet)
  const api = []
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.pathname.startsWith('/api/')) api.push(`${req.method()} ${url.pathname}`)
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.origin === origin && url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents) })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.origin === origin && url.pathname.startsWith('/places/')) {                  // the real place files, as public/ has them
      const file = `${root}/public${decodeURIComponent(url.pathname)}`
      return existsSync(file) ? route.fulfill({ contentType: 'application/json', body: readFileSync(file) }) : route.fulfill({ contentType: 'text/html', body: html })
    }
    if (url.pathname === '/api/cozmling-wallet' && req.method() === 'POST') { const a = server(req.postDataJSON()); return a ? route.fulfill(a) : route.abort() }
    if (url.pathname === '/api/cozmling-wallet') return route.fulfill({ json: { address: state.session ? wallet : null } })     // signed in already, or not
    if (url.pathname === '/api/starprints') {
      assert.equal(req.headers()['x-cozmc-wallet'], wallet)
      if (!state.session) return route.fulfill({ status: 401, json: { error: 'wallet_required' } })
      if (req.method() === 'GET') return route.fulfill({ json: { starprints: state.starprints, limit: state.limit, open: state.open } })
      const body = req.postDataJSON()
      if (body.action === 'create') {
        if (state.starprints.length >= state.limit) return route.fulfill({ status: 409, json: { error: 'starprint_limit' } })
        const made = state.starprints.find(s => s.starprintId === body.starprint.starprintId) ?? castStarprint(body.starprint, Date.now())   // a repeat of a request gets the same one back
        assert.ok(made, 'the page sends what the server can cast')
        if (!state.starprints.includes(made)) state.starprints.push(made)
        return state.lose-- > 0 ? route.fulfill({ status: 504, body: '' }) : route.fulfill({ json: { starprint: made } })
      }
      if (body.action === 'remove') { state.starprints = state.starprints.filter(s => s.starprintId !== body.starprintId); return route.fulfill({ json: { removed: body.starprintId } }) }
    }
    if (url.pathname === '/api/starprint-mint' && state.minting !== 200) return route.fulfill({ status: state.minting, json: { error: state.minting === 404 ? 'disabled' : 'temporarily_unavailable' } })
    if (url.pathname === '/api/starprint-mint' && req.method() === 'POST' && !state.session) return route.fulfill({ status: 401, json: { error: 'wallet_required' } })
    if (url.pathname === '/api/starprint-mint') return route.fulfill({ json: { network: 'testnet', issuer: wallet, balanceAlgo: 5, dailyCap: 20, feeMicro: 10000, paused: false, signedIn: state.session, mints: state.session ? state.mints : [] } })
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname.startsWith(`/v2/accounts/${wallet}/assets/`)) {
      return state.holds ? route.fulfill({ json: { 'asset-holding': { amount: 1, 'asset-id': 4242 } } }) : route.fulfill({ status: 404, json: { message: 'not found' } })
    }
    return route.abort()
  })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  if (clock) await p.clock.install()
  if (init) await p.addInitScript(init)
  await p.goto(`${origin}/${hash}`)
  last = { p, errors }
  return { p, errors, api, close: () => context.close() }
}
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

try {
  // 0. a visitor with no wallet: the maker and its sky are there for anyone (the founder's call, 24 Dec 2026);
  //    keeping one asks for a wallet, and the page asks the server nothing
  let t = await open('#/starprints', { visitor: true })
  await t.p.getByRole('heading', { name: 'Starprints', level: 1 }).waitFor()
  await t.p.getByRole('heading', { name: 'Make a Starprint' }).waitFor()
  await t.p.getByLabel('Birthday').fill('1994-08-01')
  await t.p.getByLabel('Time of birth').fill('14:05')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Leo, Moon in \w+, \w+ rising$/ }).waitFor()
  assert.equal(await t.p.locator('.sp-preview .sk-wheel').count(), 1, 'a visitor sees the chart wheel of the moment chosen')
  await t.p.getByText('To keep it, connect your wallet just below. It’s free.').waitFor()
  await t.p.getByRole('button', { name: 'Connect wallet' }).waitFor()
  assert.equal(await t.p.getByRole('button', { name: 'Make this Starprint' }).count(), 0, 'nothing is kept without a verified wallet')
  assert.equal(await t.p.getByRole('heading', { name: 'Your Starprints' }).count(), 0, 'a visitor has no list')
  assert.deepEqual(t.api, [], 'a visitor’s page asks the server nothing')
  await shot(t.p, '0-visitor')
  await t.p.getByRole('radio', { name: /Find a place/ }).check()                           // a place of their own, as a visitor
  await t.p.getByLabel('Town, city or postal code').fill('Lisbon')
  await t.p.getByRole('button', { name: /^Lisbon, .*Portugal/ }).first().click()
  await t.p.locator('.sl-bp__facts', { hasText: 'Europe/Lisbon' }).waitFor()
  await t.p.getByLabel('Name').fill('Wanderer')

  //    the wallet connects halfway (and is already signed in): what was chosen stays, and now it can be kept
  await t.p.evaluate(w => { window.__wallet = w; dispatchEvent(new Event('fake-wallet')) }, wallet)
  await t.p.getByRole('button', { name: 'Sign out of Starprints' }).waitFor()
  assert.equal(await t.p.getByLabel('Birthday').inputValue(), '1994-08-01', 'the birthday stays when the wallet connects')
  assert.equal(await t.p.getByLabel('Time of birth').inputValue(), '14:05', 'so does the time')
  assert.equal(await t.p.getByLabel('Name').inputValue(), 'Wanderer', 'and the name')
  await t.p.locator('.sl-bp__facts', { hasText: 'Europe/Lisbon' }).waitFor()
  await t.p.getByRole('button', { name: 'Make this Starprint' }).waitFor()
  assert.ok(await t.p.getByRole('button', { name: 'Make this Starprint' }).isEnabled(), 'it can be kept now')
  assert.deepEqual(t.errors, [])
  await t.close()

  // 0b. a connected wallet that hasn't verified: the maker works; keeping asks to verify
  state.session = false
  t = await open('#/starprints')
  await t.p.getByRole('button', { name: 'Verify wallet' }).waitFor()
  await t.p.getByText('Verify your wallet to keep a Starprint.').waitFor()
  await t.p.getByText('To keep it, verify your wallet just below. It’s free.').waitFor()
  await t.p.getByLabel('Birthday').fill('2001-03-09')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Pisces/ }).waitFor()
  assert.ok(!t.api.some(c => c.endsWith('/api/starprints')), 'no Starprints are asked for before the wallet is verified')
  await t.close()
  state.session = true

  // 1. the front page, signed in, with no Starprints yet: the maker, the wallet panel and the empty list
  t = await open('#/starprints')
  await t.p.getByRole('heading', { name: 'Starprints', level: 1 }).waitFor()
  await t.p.getByText('No Starprints yet').waitFor()
  assert.ok(await t.p.getByRole('button', { name: 'Sign out of Starprints' }).isVisible(), 'the wallet panel speaks of Starprints')
  await shot(t.p, '1-front')

  // 2. making one: the preview appears once there's a birthday; nothing can be made without a name
  await t.p.getByRole('heading', { name: 'Make a Starprint' }).waitFor()
  const make = t.p.getByRole('button', { name: 'Make this Starprint' })
  await t.p.getByLabel('Birthday').fill('1994-08-01')
  await t.p.getByLabel('Time of birth').fill('14:05')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Leo, Moon in/ }).waitFor()
  assert.ok(await make.isDisabled(), 'no name yet')
  await t.p.getByLabel('Name').fill('Orbi')
  assert.ok(await t.p.getByRole('radio', { name: /Use COZMC Default/ }).isChecked(), 'the default birthplace is chosen to start with')
  await shot(t.p, '2-make')
  await make.click()

  // 3. its chart, and the mint panel, open
  await t.p.getByRole('heading', { name: 'Orbi’s birth sky' }).waitFor()
  assert.equal(state.starprints.length, 1)
  assert.equal(state.starprints[0].birthTime, '14:05'); assert.equal(state.starprints[0].birthplace.id, 'origin-observatory')
  assert.match(await t.p.locator('.sp-when').textContent(), /August 1, 1994, 2:05 pm/)
  await t.p.getByText(/mint Orbi as a one-of-one Algorand TestNet asset/).waitFor()
  assert.ok(await t.p.getByText('Public on the asset: a serial number, its Sun, Moon and Rising signs').isVisible())
  await t.p.getByRole('button', { name: 'Remove Orbi' }).waitFor()
  await shot(t.p, '3-chart')

  // 4. the Weekly Star Chart is locked until the wallet holds the NFT
  await t.p.getByRole('link', { name: 'Weekly Star Chart' }).click()
  await t.p.getByText('The Weekly Star Chart is for the holder of this Starprint’s NFT.').waitFor()
  await t.close()
  const id = state.starprints[0].starprintId
  state.mints = [{ companionId: id, serial: 7, status: 'confirmed', assetId: 4242, txid: 'T', explorer: null, publicName: null, feeTxid: 'F', delivery: { status: 'awaiting_optin', txid: null } }]
  t = await open(`#/starprints/${id}/week`)
  await t.p.getByText(/minted as asset 4242, but it isn’t in this wallet yet/).waitFor()
  await t.close()
  state.holds = true
  t = await open(`#/starprints/${id}/week`)
  await t.p.getByRole('heading', { name: 'Orbi’s week' }).waitFor()
  await t.p.getByRole('heading', { name: /^Today/ }).waitFor()
  assert.equal(await t.p.locator('.sp-day').count(), 7, 'seven days')
  await t.p.locator('.sp-day button').first().click()                                   // a moment in the week, on the wheel
  await t.p.locator('.sk-legend', { hasText: /exact at|Today|Tomorrow|,/ }).waitFor()
  await shot(t.p, '4-week')
  await t.close()

  // 5. from its old address (#/starprints/new): an unknown time, no Rising sign; then removing it
  t = await open('#/starprints/new')
  await t.p.getByRole('heading', { name: 'Starprints', level: 1 }).waitFor()
  await t.p.getByLabel('Name').fill('Nova')
  await t.p.getByLabel('Birthday').fill('2001-03-09')
  await t.p.getByText('I don’t know the time').click()
  await t.p.getByText(/no Rising sign or houses/).waitFor()
  await t.p.getByRole('radio', { name: /Find a place/ }).check()                           // a full UK postcode
  await t.p.getByLabel('Town, city or postal code').fill('SW1A 1AA')
  await t.p.getByRole('button', { name: /^SW1 .*England, United Kingdom/ }).first().click()
  await t.p.locator('.sl-bp__facts', { hasText: 'Europe/London' }).waitFor()
  await t.p.getByLabel('Town, city or postal code').fill('münchen')                         // a city by its own name
  await t.p.getByRole('button', { name: /^Munich, Bavaria, Germany/ }).waitFor()
  await t.p.getByLabel('Town, city or postal code').fill('')
  await t.p.getByRole('button', { name: 'Make this Starprint' }).click()
  await t.p.getByRole('heading', { name: 'Nova’s birth sky' }).waitFor()
  const nova = state.starprints.find(s => s.name === 'Nova')
  assert.equal(nova.birthTime, null); assert.equal(nova.rising, null)
  assert.equal(nova.birthplace.timeZone, 'Europe/London'); assert.match(nova.birthplace.source, /GeoNames/)
  t.p.once('dialog', d => d.accept())
  await t.p.getByRole('button', { name: 'Remove Nova' }).click()
  await t.p.getByRole('heading', { name: 'Your Starprints' }).waitFor()
  assert.ok(!state.starprints.some(s => s.name === 'Nova'), 'removed')
  assert.equal(await t.p.locator('.sp-card').count(), 1)
  assert.equal(await t.p.getByLabel('Name').inputValue(), '', 'the maker starts afresh after a Starprint is made')
  assert.equal(await t.p.getByLabel('Birthday').inputValue(), '', 'its birthday too')
  await shot(t.p, '5-list')
  assert.deepEqual(t.errors, [])
  await t.close()

  // 6. a full wallet can't make more, but can still look at any moment's sky
  state.limit = 1
  t = await open('#/starprints')
  await t.p.getByText('This wallet keeps its full set of 1 Starprints.').waitFor()
  await t.p.getByLabel('Birthday').fill('1969-07-20')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Cancer/ }).waitFor()
  assert.equal(await t.p.getByRole('button', { name: 'Make this Starprint' }).count(), 0)
  await t.close()

  // 7. making paused on the server: the sky still shows; the page says so
  state.limit = 10; state.open = false
  t = await open('#/starprints')
  await t.p.getByText('Making new Starprints is paused for a moment. Your Starprints are safe.').waitFor()
  await t.p.getByLabel('Birthday').fill('1994-08-01')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Leo/ }).waitFor()
  assert.equal(await t.p.getByRole('button', { name: 'Make this Starprint' }).count(), 0)
  await t.close()
  state.open = true

  // 8. a phone: the visitor's page fits the screen
  t = await open('#/starprints', { visitor: true, width: 360 })
  await t.p.getByLabel('Birthday').fill('1994-08-01')
  await t.p.locator('.sp-preview__three', { hasText: /^Sun in Leo/ }).waitFor()
  assert.ok(await t.p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'nothing runs off the side of a 360 px screen')
  await shot(t.p, '8-visitor-phone')
  assert.deepEqual(t.errors, [])
  await t.close()

  // 9. a Starprint can be removed until it's minted. While the server can't say whether it is, that isn't offered; where
  //    minting is switched off, it is
  state.minting = 503
  t = await open(`#/starprints/${id}`)
  await t.p.getByText('Minting couldn’t be checked just now.').waitFor()
  assert.equal(await t.p.getByRole('button', { name: 'Remove Orbi' }).count(), 0, 'nobody knows whether it is minted')
  state.minting = 404
  await t.p.getByRole('button', { name: 'Try again' }).click()
  await t.p.getByText('Starprint minting is switched off right now.').waitFor()
  await t.p.getByRole('button', { name: 'Remove Orbi' }).waitFor()
  assert.deepEqual(t.errors, [])
  await t.close()
  state.minting = 200

  // 10. the sign-in runs out (after a day) while a page is open. Wherever the page learns of it, it asks to verify the wallet
  //     again: a minted Starprint never looks as if it could be minted, and nothing says "verify" without a button for it
  const verify = () => t.p.getByRole('button', { name: 'Verify wallet' })
  const go = async hash => { await t.p.evaluate(h => { location.hash = h }, hash); await new Promise(r => setTimeout(r, 200)) }
  const minted = [{ companionId: id, serial: 7, status: 'confirmed', assetId: 4242, txid: 'T', explorer: null, publicName: null, feeTxid: 'F', delivery: { status: 'delivered', txid: 'D' } }]
  for (const [where, mints] of [['a minted Starprint’s page', minted], ['its week', minted], ['minting', []], ['removing one', []], ['making one', minted]]) {
    state.session = true; state.mints = mints
    t = await open('#/starprints')
    await t.p.getByRole('heading', { name: 'Your Starprints' }).waitFor()
    if (where === 'minting' || where === 'removing one') {
      await go(`#/starprints/${id}`)
      const button = t.p.getByRole('button', { name: where === 'minting' ? /^Mint for / : 'Remove Orbi' })
      await button.waitFor()
      state.session = false
      if (where === 'removing one') t.p.once('dialog', d => d.accept())
      await button.click()
    } else if (where === 'making one') {
      await t.p.getByLabel('Name').fill('Later'); await t.p.getByLabel('Birthday').fill('1994-08-01')
      state.session = false
      await t.p.getByRole('button', { name: 'Make this Starprint' }).click()
    } else {
      state.session = false
      await go(`#/starprints/${id}${where === 'its week' ? '/week' : ''}`)
    }
    await verify().waitFor()
    assert.equal(await t.p.getByRole('button', { name: /^Mint/ }).count() + await t.p.getByRole('link', { name: /^Mint/ }).count(), 0, `${where}: nothing to mint is offered`)
    if (where === 'making one') assert.equal(await t.p.getByLabel('Name').inputValue(), 'Later', 'what was chosen stays')
    assert.deepEqual(t.errors, [])
    await t.close()
  }

  // 11. signing in while the phone keeps silent: after a minute the page offers to start again. Then there are two requests in
  //     the wallet, and only what it says to the newer one counts
  state.session = false; state.signIns = []
  t = await open('#/starprints', { clock: true, init: () => { window.__silent = true; window.__scheme = 'ed25519' } })
  const signed = n => t.p.waitForFunction(n => window.__signed === n, n), quiet = t.p.getByText('Your wallet hasn’t answered yet.')
  await verify().click(); await signed(1)
  await t.p.clock.runFor(58_000)
  assert.equal(await quiet.count(), 0, 'not before a minute has passed')
  await t.p.clock.runFor(4000)
  await quiet.waitFor()
  assert.equal(await t.p.getByRole('button', { name: 'Checking wallet…' }).isDisabled(), true)
  await t.p.getByRole('button', { name: 'Start again' }).click(); await signed(2)
  assert.equal(await quiet.count(), 0)
  await t.p.evaluate(() => window.__approve[0]()); await t.p.clock.runFor(2000); await new Promise(r => setTimeout(r, 100))
  assert.deepEqual(state.signIns, ['challenge', 'challenge'], 'what is signed of the older request isn’t handed in')
  assert.equal(await t.p.getByRole('button', { name: 'Checking wallet…' }).count(), 1)
  await t.p.evaluate(() => window.__approve[1]())
  await t.p.getByRole('button', { name: 'Sign out of Starprints' }).waitFor()
  assert.deepEqual(state.signIns, ['challenge', 'challenge', 'verify message 2'])
  assert.deepEqual(t.errors, [])
  await t.close()

  // 12. signing in fails: the site's own trouble is never put down to the wallet, least of all when it has signed
  const SITE = 'The site could not check your wallet just now. Nothing is wrong with your wallet. Try again in a few minutes.'
  const QUANTUM = 'Your quantum account did not sign the message. Update your wallet app (older versions cannot sign in with quantum accounts) and try again.'
  const ORDINARY = 'The message was not verified. Check the account in your wallet and try again.'
  const at = (action, status, error) => body => body.action === action ? { status, json: { error } } : signIn(body)
  for (const [what, server, wallets, says] of [
    ['the server can’t look the wallet up', at('verify', 503, 'wallet_lookup_unavailable'), {}, [SITE, SITE]],
    ['the server is in trouble before the wallet is asked', at('challenge', 500, 'temporarily_unavailable'), {}, [SITE, SITE]],
    ['its answer never comes', body => body.action === 'verify' ? null : signIn(body), {}, [SITE, SITE]],
    ['the signature doesn’t fit', at('verify', 401, 'invalid_signature'), {}, [ORDINARY, QUANTUM]],
    ['the wallet took too long', at('verify', 401, 'invalid_challenge'), {}, Array(2).fill('That message is no longer valid (it lasts five minutes). Try again and sign the new one.')],
    ['the wallet declines', signIn, { __signInError: 'User rejected the request' }, [ORDINARY, QUANTUM]],
    ['Pera Web, which can’t sign one', signIn, { __signInError: 'ARC-60 signing is only supported via the Pera mobile wallet or the Pera extension.' }, Array(2).fill('Pera Web cannot sign in here. Connect with the Pera app on your phone, the Pera extension or Lute instead.')],
  ]) for (const [i, scheme] of ['ed25519', 'falcon-1024-det'].entries()) {
    state.session = false
    t = await open('#/starprints', { server, init: `Object.assign(window, ${JSON.stringify({ __scheme: scheme, ...wallets })})` })
    await verify().click()
    await t.p.getByRole('alert').waitFor()
    assert.equal(await t.p.getByRole('alert').innerText(), says[i], `${what} (${scheme})`)
    assert.equal(await verify().isEnabled(), true, 'and it can be tried again')
    assert.deepEqual(t.errors, [])
    await t.close()
  }
  state.session = true

  // 13. Back, held down, goes from one Starprint straight to another. What was chosen on the first chart (its last shape) may
  //     not be on the second: the page shows the second chart from its start
  const cast = (n, name, birthday) => castStarprint({ starprintId: `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`, name, birthday, birthTime: '14:05', birthplace: state.starprints[0].birthplace }, Date.now())
  const shapes = s => s.chart.patterns.length
  const skies = Array.from({ length: 40 }, (_, i) => cast(1, 'Plain', `${1960 + i}-03-09`)).sort((a, b) => shapes(a) - shapes(b))
  const plain = skies[0], rich = cast(2, 'Rich', skies.at(-1).birthday), before = state.starprints
  assert.ok(shapes(plain) < shapes(rich), 'two charts, one with more shapes than the other')
  state.starprints = [plain, rich]; state.mints = []
  t = await open('#/starprints')
  for (const [name, next] of [['Plain', '← Your Starprints'], ['Rich', null]]) {
    await t.p.locator('a.sp-card', { hasText: name }).click()
    await t.p.getByRole('heading', { name: `${name}’s birth sky` }).waitFor()
    if (next) await t.p.getByRole('link', { name: next }).click()
  }
  await t.p.locator('.sk-o5 li button').nth(shapes(rich) - 1).click()
  await t.p.evaluate(() => history.go(-2))
  await t.p.getByRole('heading', { name: 'Plain’s birth sky' }).waitFor()
  await new Promise(r => setTimeout(r, 300))
  assert.equal(await t.p.getByRole('heading', { name: 'Plain’s birth sky' }).count(), 1, 'the page still stands')
  assert.deepEqual(t.errors, [])
  await t.close()

  // 14. the answer to making one is lost. Pressing again makes the same one, never two; with the birthday corrected first, it
  //     makes the corrected one, not the first version again
  for (const corrected of [false, true]) {
    state.starprints = []; state.lose = 1
    t = await open('#/starprints')
    await t.p.getByLabel('Name').fill('Mum'); await t.p.getByLabel('Birthday').fill('1994-08-01')
    const again = t.p.getByRole('button', { name: 'Make this Starprint' })
    await again.click()
    await t.p.locator('.sp-form [role=alert]').waitFor()
    if (corrected) await t.p.getByLabel('Birthday').fill('1964-08-01')
    await again.click()
    await t.p.getByRole('heading', { name: 'Mum’s birth sky' }).waitFor()
    assert.match(await t.p.locator('.sp-when').textContent(), corrected ? /August 1, 1964/ : /August 1, 1994/)
    assert.deepEqual(state.starprints.map(s => s.birthday), corrected ? ['1994-08-01', '1964-08-01'] : ['1994-08-01'])
    assert.deepEqual(t.errors, [])
    await t.close()
  }
  state.starprints = before
  console.log('Starprints page: all checks passed')
} catch (e) {
  if (last) {
    console.error('page errors:', last.errors)
    console.error((await last.p.locator('body').innerText().catch(() => '')).slice(0, 3000))
    if (shots) await last.p.screenshot({ path: `${shots}/failed.png`, fullPage: true }).catch(() => {})
  }
  throw e
} finally {
  await browser.close()
}
