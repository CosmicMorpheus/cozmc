#!/usr/bin/env node
/* After a deploy: does the live site still have the wallet fixes that older copies of the code lack, are Cozmlings
   hidden or shown as COZMLINGS_ON_LIVE in src/config.ts says, does the page's description offer Starprints, and are the
   Zodiac artworks and the Holo Studio's files there?
   npm run check:live            (checks https://cozmc.live)
   npm run check:live -- <url>   (checks another deploy, e.g. a permalink)
   Add --sale open, --sale paused or --sale off for what the sale of the Zodiac editions should be (docs/zodiac-go-live.md). Without it: off, as
   SALE below says. Once the sale is open, change it there: then an older copy that would take the sale away is noticed.
   Exits 1 if anything is missing, which usually means the deploy came from an out-of-date copy. */
import { addressFromPQKey, FALCON_1024_SCHEME } from 'algosdk'
import { generateKey } from 'falcon-1024'
import { readFileSync } from 'node:fs'

/** What the sale of the Zodiac editions is on the live site: 'off', 'paused' (also while it is open for one wallet alone) or 'open'. */
const SALE = 'open'
/** The same for the Holo cards from the Studio (docs/holo-mint.md), with --holo. */
const HOLO = 'open'
const words = process.argv.slice(2), asked = (name, usual) => { const at = words.indexOf(name); return at < 0 ? usual : words.splice(at, 2)[1] }, sale = asked('--sale', SALE), holo = asked('--holo', HOLO)
if (!['off', 'paused', 'open'].includes(sale)) { console.error('Usage: npm run check:live -- [url] [--sale off|paused|open]'); process.exit(1) }
const site = new URL(words[0] ?? 'https://cozmc.live').origin
const results = []
const check = (name, ok, hint) => { results.push({ name, ok, hint }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` — ${hint}`}`) }
const text = async (path) => { const r = await fetch(new URL(path, site)); if (!r.ok) throw new Error(`${path}: HTTP ${r.status}`); return r.text() }

const html = await text('/')
check('Pera shows the name COZMC', html.includes('<meta name="name" content="COZMC"'), 'index.html lacks <meta name="name" content="COZMC" />')

// the wallet set-up lives in the entry bundle; the wallet adapters in a lazily loaded chunk
const entries = [...html.matchAll(/static\/[\w.-]+\.js/g)].map(m => m[0])
const entryCode = (await Promise.all(entries.map(text))).join('\n')
const chunks = [...new Set([...entryCode.matchAll(/static\/wallets-[\w-]+\.js/g)].map(m => m[0]))]
const walletCode = entryCode + (await Promise.all(chunks.map(text))).join('\n')
check('Pera is pinned to MainNet (chainId 416001)', /chainId:416001/.test(walletCode), 'src/lib/wallets.ts should use pera({ chainId: 416001 })')
check('this is not the Slingshot TestNet trial build', !/chainId:416002/.test(walletCode), 'wallets are on TestNet: the site was built with VITE_SLINGSHOT_NETWORK=testnet. Remove it from the project\'s settings and redeploy')
check('the wallet code knows quantum (Falcon) accounts', walletCode.includes('falcon-1024-det'), 'old wallet packages: @perawallet/use-wallet-pera and @txnlab/use-wallet 5.4+ are missing')

// ask the server for a quantum-account sign-in challenge (it only sets a short-lived cookie; nothing is stored)
const address = addressFromPQKey(FALCON_1024_SCHEME, generateKey().publicKey).address.toString()
let scheme = null
try {
  const reply = await fetch(new URL('/api/cozmling-wallet', site), {
    method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'challenge', address, scheme: 'falcon-1024-det' }),
  })
  const { data } = await reply.json()
  scheme = JSON.parse(Buffer.from(data, 'base64').toString()).type
} catch { /* reported below */ }
check('the sign-in server accepts quantum (Falcon) accounts', scheme === 'falcon-1024-det',
  `server answered ${scheme ? `"${scheme}"` : 'nothing usable'}: netlify/cozmling/wallet.mjs lacks Falcon support`)

// the server that carries progress from cozmc.us to cozmc.live (it refuses this request, which is the point:
// a 404 would mean the deploy lacks it, and old-address visitors' progress would have nowhere to go)
let transfer = 0
try { transfer = (await fetch(new URL('/api/save-transfer', site), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status } catch { /* reported below */ }
check('the progress hand-over server (cozmc.us to cozmc.live) is there', transfer === 403, `answered ${transfer || 'nothing'}: netlify/functions/save-transfer.mts is missing`)

// Cozmlings are on the live site only when COZMLINGS_ON_LIVE (src/config.ts) is true: otherwise its builds leave them out
// (vite.config.ts knows the live site's build by Netlify's SITE_ID), which shows in the app manifest and the page's description
const switchedOn = readFileSync(new URL('../src/config.ts', import.meta.url), 'utf8').match(/export const COZMLINGS_ON_LIVE = (true|false)\b/)?.[1]
if (!switchedOn) throw new Error('src/config.ts has no COZMLINGS_ON_LIVE = true or false')
const offered = (await text('/manifest.webmanifest')).includes('/#/cozmling') || /cozmling/i.test(html.match(/<meta name="description"[^>]*>/)?.[0] ?? '')
if (switchedOn === 'true') check('Cozmlings are on the site (COZMLINGS_ON_LIVE is true)', offered, 'the app manifest has no Cozmling shortcut: the deploy came from a copy that still hides them')
else check('Cozmlings are hidden (COZMLINGS_ON_LIVE is false)', !offered,
  'the app manifest or the page\'s description offers Cozmlings: the build didn\'t see the live site\'s SITE_ID (vite.config.ts), or the deploy came from an older copy')
// the page's description speaks of Starprints (index.html, since 24 Dec 2026)
check('the page\'s description offers Starprints', /starprint/i.test(html.match(/<meta name="description"[^>]*>/)?.[0] ?? ''),
  'the page\'s description doesn\'t mention Starprints: the deploy came from a copy older than 24 Dec 2026')

// the security headers netlify.toml sets on every page (an upload from an older copy would drop them without a sound)
const home = await fetch(new URL('/', site))
await home.arrayBuffer()
const missing = [['x-frame-options', 'deny'], ['x-content-type-options', 'nosniff'], ['referrer-policy', 'strict-origin-when-cross-origin']]
  .filter(([name, value]) => home.headers.get(name)?.toLowerCase() !== value).map(([name]) => name)
if (!home.headers.get('content-security-policy') && !home.headers.get('content-security-policy-report-only')) missing.push('content-security-policy')
check('the security headers are sent (framing, file types, referrer, content policy)', missing.length === 0,
  `missing or different: ${missing.join(', ')}: netlify.toml lacks the [[headers]] for "/*"`)

// the Zodiac artworks (Community, Gallery) and the free Holo Studio live from these files, which older copies lack
const needed = ['/gallery/zodiac-starprints/bex-v31-leo-960.webp', '/artists/bex/bex-raven-gold.webp', '/holo/zodiac-starprints/catalog.json',
  ...['cozmc-card.js', 'galaxy.js', 'nebula.js', 'assets/cozmc-logo-seamed.png'].map(f => `/holo/kit/${f}`), '/holo/frame/cozmc-holographic-card.webp', '/holo/fonts/Gelasio-Regular.ttf']
const wrong = (await Promise.all(needed.map(async path => {
  try {
    const answer = await fetch(new URL(path, site), { signal: AbortSignal.timeout(30_000) }), bytes = Buffer.from(await answer.arrayBuffer())
    return answer.ok && bytes.equals(readFileSync(new URL(`../public${path}`, import.meta.url))) ? null : `${path} is missing or different`
  } catch (e) { return `${path} didn't come (${e.name})` }
}))).filter(Boolean)
check('the Zodiac artworks and the Holo Studio have their files', wrong.length === 0, `${wrong.join('; ')}. A file that is missing or different: the deploy came from an older copy. One that didn't come: try again`)

// the sale of the Zodiac editions: off, neither its server nor its page may be there. Otherwise it must sell what Mark's file says, for MainNet ALGO, to the team's wallet
const terms = JSON.parse(readFileSync(new URL('../netlify/cozmling/zodiac-sale.json', import.meta.url), 'utf8'))
const shop = await fetch(new URL('/api/zodiac-mint', site), { signal: AbortSignal.timeout(30_000) }).then(async r => ({ status: r.status, ...(r.ok ? await r.json().catch(() => ({})) : {}) }), () => ({ status: 0 }))
const withPage = [...entryCode.matchAll(/static\/ZodiacSale-[\w-]+\.js/g)].length > 0
if (sale === 'off') check('the sale of the Zodiac editions is off, and nothing of it shows', shop.status === 404 && !withPage, `its server answers ${shop.status}${withPage ? ', and its page is in the build' : ''}`)
else {
  const should = { network: 'mainnet', issuer: terms.issuer, payTo: terms.payTo, algoMicro: Math.round(terms.algo * 1e6), supply: terms.supply, closed: null, paused: sale === 'paused' }
  const other = Object.keys(should).filter(k => shop[k] !== should[k]).map(k => `${k} is ${JSON.stringify(shop[k])}, not ${JSON.stringify(should[k])}`)
  check(`the sale of the Zodiac editions is ${sale}: ${terms.algo} ALGO a copy to the team's wallet, ${terms.supply} of each`, shop.status === 200 && terms.issuer !== null && !other.length && withPage,
    `${shop.status !== 200 ? `its server answers ${shop.status}` : other.join('; ')}${withPage ? '' : '; its page isn\'t in the build (VITE_COZMC_ZODIAC_MINT=1)'}`)
  const pictures = (await Promise.all(Object.keys(JSON.parse(readFileSync(new URL('../netlify/cozmling/zodiac-ipfs.json', import.meta.url), 'utf8'))).map(async sign => {
    const answer = await fetch(new URL(`/nft/zodiac/${sign}.webp`, site), { signal: AbortSignal.timeout(30_000) }).catch(() => null)
    return answer?.ok && Buffer.from(await answer.arrayBuffer()).equals(readFileSync(new URL(`../public/nft/zodiac/${sign}.webp`, import.meta.url))) ? null : sign
  }))).filter(Boolean)
  check('the pictures of the twelve NFTs are there, byte for byte', !pictures.length, `missing or different: ${pictures.join(', ')}`)
}

// the Holo cards from the Studio: the same
const holoTerms = JSON.parse(readFileSync(new URL('../netlify/cozmling/holo-mint.json', import.meta.url), 'utf8')), mint = await fetch(new URL('/api/holo-mint', site), { signal: AbortSignal.timeout(30_000) }).then(async r => ({ status: r.status, ...(r.ok ? await r.json().catch(() => ({})) : {}) }), () => ({ status: 0 }))
const should = { status: holo === 'off' ? 404 : 200, ...(holo !== 'off' && { network: 'mainnet', issuer: holoTerms.issuer, payTo: holoTerms.payTo, algoMicro: Math.round(holoTerms.algo * 1e6), closed: null, paused: holo === 'paused' }) }
const differs = Object.keys(should).filter(k => mint[k] !== should[k]).map(k => `${k} is ${JSON.stringify(mint[k])}, not ${JSON.stringify(should[k])}`)
check(holo === 'off' ? 'the minting of Holo cards is off' : `the minting of Holo cards is ${holo}: ${holoTerms.algo} ALGO a card to the team's wallet`, !differs.length, differs.join('; '))

const failed = results.filter(r => !r.ok).length
console.log(failed ? `\n${failed} check(s) failed on ${site}. Redeploy from the latest main.` : `\nAll checks passed on ${site}.`)
process.exit(failed ? 1 : 0)
