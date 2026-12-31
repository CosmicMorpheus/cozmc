/* The people of the demonstration (scripts/demo/zodiac.mjs), each with a real browser window of their own, and their wallet app.

   The page is the built one, unchanged, with the site's own connection to the Lute wallet: it opens the wallet's window at
   lute.app. In these browsers that address answers with the stand-in below, which is not Lute and says so. It shows what it is
   asked to sign, read from the very bytes it will sign, and signs with a throwaway key only when its button is pressed.
   No name resolves in these browsers but the site's own: everything else is answered here or refused. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { promisify } from 'node:util'
import algosdk from 'algosdk'
import { ed25519 } from '@noble/curves/ed25519.js'
import { generateKey, signCompressed } from 'falcon-1024'
import { chromium } from 'playwright'

const WALLET = 'https://lute.app'
const b64 = bytes => Buffer.from(bytes).toString('base64'), bytes = text => new Uint8Array(Buffer.from(text, 'base64')), sha = data => createHash('sha256').update(data).digest()
export const short = address => `${String(address).slice(0, 6)}…${String(address).slice(-4)}`
export const coins = base => (Number(base) / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })

/** The letters of the site, from Google's font service: the only thing that comes from outside, so that the pictures look as the site does. Without them the page takes others. */
const letters = new Map(), letter = (url, agent) => { if (!letters.has(url)) letters.set(url, promisify(execFile)('curl', ['-sfL', '--max-time', '8', '-A', agent, url], { encoding: 'buffer', maxBuffer: 1e7 }).then(r => r.stdout, () => null)); return letters.get(url) }

const STAND_IN = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Practice wallet</title><style>
  body{margin:0;font:16px/1.45 system-ui,"DejaVu Sans",sans-serif;background:#f3f1ea;color:#1d1b16}header{background:#1d1b16;color:#fff;padding:16px 22px}header b{font-size:19px;display:block}header span{opacity:.75;font-size:13px}
  main{padding:18px 22px}h1{font-size:20px;margin:0 0 4px}li{background:#fff;border:1px solid #d6d1c2;border-radius:10px;padding:12px 14px;margin:0 0 10px}ol{list-style:none;padding:0;margin:14px 0}
  li p{margin:0 0 6px;overflow-wrap:anywhere}small{color:#5c574a;display:block;overflow-wrap:anywhere}button{font:inherit;font-weight:600;padding:12px 20px;border-radius:10px;border:1px solid #1d1b16;background:#fff;cursor:pointer}button#yes{background:#1d6b3c;border-color:#1d6b3c;color:#fff;margin-right:10px}</style></head>
  <body><header><b>Practice wallet</b><span id="who"></span></header><main><h1 id="title">One moment…</h1><p id="lede"></p><ol id="list"></ol><div id="buttons" hidden><button id="yes">Approve</button><button id="no">Refuse</button></div></main><script>
  const page = window.opener, site = document.referrer ? new URL(document.referrer).origin : '*', at = id => document.getElementById(id)
  addEventListener('message', async e => {
    if (e.source !== page || !e.data?.action) return
    const asked = await window.__practiceWallet('show', e.data)
    at('who').textContent = asked.who; at('title').textContent = asked.title; at('lede').textContent = asked.lede
    for (const { words, facts } of asked.list) { const li = document.createElement('li'), p = document.createElement('p'); p.textContent = words; li.append(p, ...facts.map(f => { const s = document.createElement('small'); s.textContent = f; return s })); at('list').append(li) }
    at('yes').onclick = async () => { at('buttons').hidden = true
      const r = await window.__practiceWallet('sign', e.data), un = t => Uint8Array.from(atob(t), c => c.charCodeAt(0))
      page.postMessage(r.addrs ? { action: 'connect', addrs: r.addrs, emptySignatures: r.empty } : r.txns ? { action: 'signed', txns: r.txns.map(t => t && un(t)) } : { action: 'signed', signerResponse: Object.fromEntries(Object.entries(r.data).map(([k, v]) => [k, v.bytes ? un(v.bytes) : v])) }, '*'); close() }
    at('no').onclick = () => { page.postMessage({ action: 'close' }, '*'); close() }
    at('buttons').hidden = false
  })
  page?.postMessage({ action: 'ready' }, '*')</script></body></html>`

/** stops: what to put away at the end (zodiac.mjs). Playwright's own answer to a signal would end everything before the rest is put away. */
export async function openBrowser(stops) {
  const browser = await chromium.launch({ ...(process.env.PW_CHROMIUM && { executablePath: process.env.PW_CHROMIUM }), args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost'], handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false })
  stops.push(() => browser.close())
  return { browser, about: `Chromium ${browser.version()}` }
}

/** The form of an account's signature without the signature, as a wallet names it when it connects: that tells the page what kind of account it is. */
function emptySignature(pqsig) {
  const txn = algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: algosdk.ALGORAND_ZERO_ADDRESS_STRING, receiver: algosdk.ALGORAND_ZERO_ADDRESS_STRING, amount: 0, suggestedParams: { fee: 0, minFee: 0, firstValid: 0, lastValid: 0, genesisHash: new Uint8Array(32), flatFee: true } })
  const all = algosdk.msgpackRawDecodeAsMap(algosdk.encodeMsgpack(new algosdk.SignedTransaction({ txn, pqsig })))
  all.delete('txn')
  return b64(algosdk.msgpackRawEncode(all))
}
/** A quantum account: its key signs by Falcon-1024. */
export function quantumAccount() {
  const { publicKey, privateKey } = generateKey(), sign = async data => signCompressed(privateKey, data), { address, txnSigner } = algosdk.addressWithSignersFromRawFalcon1024Signer({ falcon1024PublicKey: publicKey, falcon1024Signer: sign })
  const { salt } = algosdk.addressFromPQKey(algosdk.FALCON_1024_SCHEME, publicKey)
  return { addr: address, scheme: 'falcon-1024-det', publicKey, signData: sign, signTxn: async t => (await txnSigner([t], [0]))[0], empty: emptySignature({ sch: algosdk.FALCON_1024_SCHEME, slt: salt, pk: publicKey, sig: new Uint8Array() }) }
}
/** The same for an ordinary account, from its secret key. */
const ordinary = ({ addr, sk }) => ({ addr, publicKey: sk.slice(32), signData: async data => ed25519.sign(data, sk.slice(0, 32)), signTxn: async t => t.signTxn(sk), empty: emptySignature() })

export class Person {
  /** account: throwaway keys (an ordinary account's, or quantumAccount()), or null for a visitor without a wallet. world: { browser, origin, gateway, chain, issuer, team } */
  constructor(name, account, world) { Object.assign(this, { name, world, account: account && (account.sk ? ordinary(account) : account), address: account && account.addr.toString(), signed: [], errors: [], asked: 0, refused: new Set() }) }

  async window() {
    if (this.context) return this.context
    // sharp enough to read
    const context = this.context = await this.world.browser.newContext({ viewport: { width: 1180, height: 900 }, deviceScaleFactor: 1.5, reducedMotion: 'reduce', serviceWorkers: 'block', locale: 'en-GB' })
    context.setDefaultTimeout(60_000)
    await context.exposeBinding('__practiceWallet', (_page, what, asked) => what === 'show' ? this.#show(asked) : this.#sign(asked))
    await context.route(url => url.origin !== this.world.origin, async route => {
      const req = route.request(), url = new URL(req.url()), cors = { 'access-control-allow-origin': '*' }
      if (url.protocol === 'data:' || url.protocol === 'blob:') return route.continue()
      if (url.origin === WALLET && req.isNavigationRequest()) return route.fulfill({ contentType: 'text/html', body: STAND_IN })
      if (/^fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) { const body = await letter(req.url(), await req.headerValue('user-agent')); return body ? route.fulfill({ body, headers: cors, contentType: url.hostname === 'fonts.googleapis.com' ? 'text/css' : 'font/woff2' }) : route.abort() }
      const kind = { 'testnet-api.algonode.cloud': 'node', 'testnet-idx.algonode.cloud': 'indexer' }[url.hostname]
      if (!kind) { this.refused.add(url.hostname); return route.abort() }
      try {
        const a = await this.world.gateway.answer(kind, req.method(), url.pathname + url.search, req.postDataBuffer(), 'page')
        await route.fulfill({ status: a.status, contentType: a.type, body: a.body, headers: cors })
      } catch { await route.abort().catch(() => {}) }     // the window has closed meanwhile
    })
    return context
  }
  /** Goes to a part of the site, in this person's one tab. */
  async goTo(hash) {
    const context = await this.window()
    if (this.page && !this.page.isClosed()) await this.page.close()     // a new visit, not a step inside the page that is open
    const page = this.page = await context.newPage()
    page.on('pageerror', e => this.errors.push(e.message))
    await page.goto(`${this.world.origin}/${hash}`)
    return page
  }
  /** Closes the window with everything in it; the next visit is in a new one. */
  async leave() { await this.context?.close(); this.context = this.page = null }

  /** Asks the server what the page asks, in this person's name (with the page's own session), but past the page. */
  past = body => this.page.evaluate(async ([body, wallet]) => { const r = await fetch('/api/zodiac-mint', { method: 'POST', headers: { 'content-type': 'application/json', 'x-cozmc-wallet': wallet }, body: JSON.stringify(body) }); return [r.status, await r.json()] }, [body, this.address])

  /* ---- the wallet ---- */

  async #show({ action, txns, network, genesisID }) {
    this.asked++
    const who = `${this.name}’s throwaway account ${short(this.address)}. A stand-in for a real wallet app.`, from = `The site ${new URL(this.world.origin).host} asks:`
    if (action === 'network') return { who, title: 'Connect this wallet?', lede: `${from} which account is yours? Connecting pays nothing.`, list: [{ words: `Account ${this.address}`, facts: [`Network: ${genesisID ?? network}`] }] }
    if (action === 'data') return { who, title: 'Sign a message?', lede: `${from} show that this account is yours. It is a message, not a payment, and costs nothing.`, list: [] }
    const list = await Promise.all(txns.map(({ txn }) => this.#read(algosdk.decodeUnsignedTransaction(bytes(txn)))))
    return { who, title: `Approve these ${list.length} together?`, lede: `${from} all of them go through, or none.`, list }
  }
  /** What a transaction does, in words, from its own bytes. */
  async #read(t) {
    const { issuer, team, chain } = this.world, a = t.assetTransfer, to = String((a ?? t.payment)?.receiver), note = t.note?.length ? [`Note: ${Buffer.from(t.note)}`] : []
    const nft = a && await chain.asset(Number(a.assetIndex)).then(p => `${p.name} (asset ${a.assetIndex})`, () => `asset ${a.assetIndex}`)
    // (somebody else's: this wallet signs nothing here)
    if (String(t.sender) !== this.address) return { words: `${String(t.sender) === issuer ? 'The site’s minting wallet' : short(t.sender)} ${a?.amount === 1n && to === this.address ? `sends you ${nft}` : `does something else (${t.type})`}.`, facts: ['Not yours to sign: the site has signed it already.', ...note] }
    const words = t.payment ? `Pay ${coins(t.payment.amount)} ALGO to ${to === team ? 'the COZMC team’s wallet' : 'somebody'}, ${to}.` : a?.amount === 0n && to === this.address ? `Accept the NFT ${nft} in this wallet. While it is here, 0.1 ALGO is held back.` : `Something else (${t.type}).`
    const odd = [t.rekeyTo && 'hands the account to another key', (a ?? t.payment)?.closeRemainderTo && 'sends everything away', a?.assetSender && 'takes from somebody else'].filter(Boolean)
    return { words: odd.length ? `Careful: this ${odd.join(' and ')}. ${words}` : words, facts: [`Network fee ${coins(t.fee)} ALGO`, ...note] }
  }
  async #sign({ action, txns, stdSignData: d }) {
    if (action === 'network') return { addrs: [this.address], empty: { [this.address]: this.account.empty } }
    if (action === 'data') {
      const domain = Buffer.from(Object.values(d.authenticatorData)), signature = await this.account.signData(Buffer.concat([sha(Buffer.from(d.data, 'base64')), sha(domain)]))
      return { data: { data: d.data, domain: d.domain, signer: { bytes: b64(this.account.publicKey) }, authenticatorData: { bytes: b64(domain) }, signature: { bytes: b64(signature) }, ...(this.account.scheme && { scheme: this.account.scheme }) } }
    }
    // (signers: [] means that this one isn't this wallet's to sign; it gives null for it, as a wallet app does)
    const list = txns.map(({ txn, signers }) => ({ t: algosdk.decodeUnsignedTransaction(bytes(txn)), mine: !signers || signers.length > 0 }))
    this.signed.push(list.filter(x => x.mine).map(({ t }) => ({ id: t.txID(), type: t.type, amount: (t.assetTransfer ?? t.payment)?.amount ?? 0n, to: String((t.assetTransfer ?? t.payment)?.receiver), fee: t.fee })))
    const raw = await Promise.all(list.map(async ({ t, mine }) => mine ? await this.account.signTxn(t) : null))
    this.approved = raw.filter(Boolean)       // (what was approved last, for a check that nobody can use it later)
    return { txns: raw.map(x => x && b64(x)) }
  }
  /** Presses something that opens the wallet, and approves there (or refuses). look: gets the wallet's window while it is open. */
  async approve(press, look, button = '#yes') {
    const [wallet] = await Promise.all([this.page.waitForEvent('popup'), press()])
    await wallet.locator('#yes').waitFor()
    await look?.(wallet)
    await Promise.all([wallet.waitForEvent('close'), wallet.locator(button).click()])
  }
  /** Connects and verifies the wallet on the page that is open, where it isn't yet. panel: the part of the page that asks. */
  async signIn(panel, ready) {
    const { page } = this, connect = panel.getByRole('button', { name: 'Connect wallet' }), verify = panel.getByRole('button', { name: 'Verify wallet' })   // (it has another name while a wallet is looked up)
    for (let step = 0; step < 3; step++) {
      await connect.or(verify).or(ready).first().waitFor()
      if (await ready.isVisible()) return
      if (await verify.isVisible()) await this.approve(() => verify.click())
      else { await connect.click(); await this.approve(() => page.getByRole('dialog').getByRole('button', { name: /Lute/ }).click()) }
      await page.waitForTimeout(300)
    }
    await ready.waitFor()
  }
}
