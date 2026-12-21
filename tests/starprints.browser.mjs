/* The Starprints page (src/starprints/) in real Chrome, with a stand-in wallet (tests/starprints-browser/fake-wallet.tsx)
   and a stand-in server that casts charts with the real code (src/starprints/cast.ts). Run from the COZMC checkout:
     node tests/starprints.browser.mjs            (PW_CHROMIUM may point at an installed Chrome/Chromium; SHOTS=dir saves pictures)
   Covers: the front page before and after signing in; making a Starprint (the live preview, an unknown time, the
   default birthplace, a postcode and a city found by its own name); its birth chart and the mint panel; removing; the limit; and the Weekly Star Chart, locked
   until the wallet holds the Starprint's NFT and then the next seven days. Nothing reaches Algorand or a database. */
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
const html = `<!doctype html><html><head>${css.map(f => `<link rel="stylesheet" href="${f}">`).join('')}
  <link rel="stylesheet" href="/site.css"></head><body><main class="wrap main"><div id="root"></div></main>
  <script>window.__wallet=${JSON.stringify(wallet)};window.__signRequests=[]</script><script type="module" src="/stdin.js"></script></body></html>`
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })

// the server's casting, the real code
const server = await build({ entryPoints: [`${root}/src/starprints/cast.ts`], bundle: true, write: false, platform: 'node', format: 'esm', outdir: 'out' })
const { castStarprint } = await import(`data:text/javascript;base64,${Buffer.from(server.outputFiles[0].contents).toString('base64')}`)

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
let last = null
const state = { starprints: [], limit: 10, mints: [], holds: false }
async function open(hash) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } })
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin === origin && url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.origin === origin && url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents) })
    if (url.origin === origin && files.has(url.pathname)) return route.fulfill({ contentType: url.pathname.endsWith('.css') ? 'text/css' : 'text/javascript', body: Buffer.from(files.get(url.pathname)) })
    if (url.origin === origin && url.pathname.startsWith('/places/')) {                  // the real place files, as public/ has them
      const file = `${root}/public${decodeURIComponent(url.pathname)}`
      return existsSync(file) ? route.fulfill({ contentType: 'application/json', body: readFileSync(file) }) : route.fulfill({ contentType: 'text/html', body: html })
    }
    if (url.pathname === '/api/cozmling-wallet') return route.fulfill({ json: { address: wallet } })     // already signed in
    if (url.pathname === '/api/starprints') {
      assert.equal(req.headers()['x-cozmc-wallet'], wallet)
      if (req.method() === 'GET') return route.fulfill({ json: { starprints: state.starprints, limit: state.limit, open: true } })
      const body = req.postDataJSON()
      if (body.action === 'create') {
        if (state.starprints.length >= state.limit) return route.fulfill({ status: 409, json: { error: 'starprint_limit' } })
        const made = castStarprint(body.starprint, Date.now())
        assert.ok(made, 'the page sends what the server can cast')
        state.starprints.push(made)
        return route.fulfill({ json: { starprint: made } })
      }
      if (body.action === 'remove') { state.starprints = state.starprints.filter(s => s.starprintId !== body.starprintId); return route.fulfill({ json: { removed: body.starprintId } }) }
    }
    if (url.pathname === '/api/starprint-mint') return route.fulfill({ json: { network: 'testnet', issuer: wallet, balanceAlgo: 5, dailyCap: 20, feeMicro: 10000, paused: false, mints: state.mints } })
    if (url.hostname === 'testnet-api.algonode.cloud' && url.pathname.startsWith(`/v2/accounts/${wallet}/assets/`)) {
      return state.holds ? route.fulfill({ json: { 'asset-holding': { amount: 1, 'asset-id': 4242 } } }) : route.fulfill({ status: 404, json: { message: 'not found' } })
    }
    return route.abort()
  })
  const p = await context.newPage()
  const errors = []
  p.on('pageerror', e => errors.push(e.message))
  await p.goto(`${origin}/${hash}`)
  last = { p, errors }
  return { p, errors, close: () => context.close() }
}
const shot = async (p, name) => { if (shots) await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true }) }

try {
  // 1. the front page, signed in, with no Starprints yet
  let t = await open('#/starprints')
  await t.p.getByRole('heading', { name: 'Starprints', level: 1 }).waitFor()
  await t.p.getByText('No Starprints yet').waitFor()
  assert.ok(await t.p.getByRole('button', { name: 'Sign out of Starprints' }).isVisible(), 'the wallet panel speaks of Starprints')
  await shot(t.p, '1-front')
  await t.p.getByRole('link', { name: 'Make your Starprint' }).click()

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

  // 5. an unknown time: no Rising sign; then removing it
  t = await open('#/starprints/new')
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
  await shot(t.p, '5-list')
  assert.deepEqual(t.errors, [])
  await t.close()

  // 6. a full wallet can't make more
  state.limit = 1
  t = await open('#/starprints/new')
  await t.p.getByText('This wallet keeps its full set of 1 Starprints.').waitFor()
  await t.close()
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
