// Local component tests. No server, account, network requests or signing keys.
// From the repository root with esbuild, React, Playwright and axe-core available:
//   node tests/bonfire.browser.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { build } = require('esbuild')
const axePath = require.resolve('axe-core/axe.min.js')
const out = process.env.BONFIRE_SCREENSHOTS
if (out) mkdirSync(out, { recursive: true })

// Mock the wallet, chain and external effects. Run the real MeProvider, BurnModal, GoalMeter,
// HoldButton, share payload formatter and site CSS. Returning dummy bytes cannot post a burn.
const mock = `
  import { createContext, useContext } from 'react'
  export const Context = createContext(null)
  export const useWallet = () => useContext(Context)
  export const useChain = () => ({ burned: { data: useContext(Context).burned }, holders: {}, reload() {} })
  export const useChainIf = (_, ...keys) => useChain(...keys), useChainWhenSettled = useChain
  export const useNfd = () => null, nfdName = () => null
  export const GAMES = [], prewarmWallets = () => {}, sfx = { tone() {} }
  export const unlock = id => { window.unlocked.push(id) }
  export const ShareBtn = ({make}) => <button onClick={()=>window.sharePreview = make()}>Preview share</button>
  const wait = kind => window.pause === kind ? new Promise(resolve => window.resume = resolve) : Promise.resolve()
  export async function fetchCozmcBalance(owner) {
    await wait('balance:' + owner)
    return owner === 'BRAVO' ? 2 : 999999999.999999
  }
  export async function buildBurnGroup(_, owner, base, wish) {
    const g = { txns: [{}], burnTxId: 'DUMMY', needsOptIn: window.setup, extraAlgo: window.setup ? 0.1 : 0, fees: 0.003 }
    window.prepared.push({owner, base: String(base), wish})
    window.group = g
    await wait('build')
    if (window.offline) throw new Error('failed to fetch')
    return g
  }
  export async function signSendConfirm(_, sign, txns, onSigned) {
    if (txns !== window.group.txns) throw new Error('Wrong group')
    await sign(txns)
    // the real one checks the signatures here: a quantum account signing a group built without its fee is stopped unsent
    if (window.quantumMismatch) throw Object.assign(new Error('Quantum account: each transaction needs a 0.003 ALGO network fee. Nothing was sent. Try again to sign with that fee.'), { name: 'QuantumFeeError' })
    onSigned?.()
    if (window.refuse) throw Object.assign(new Error('Network request error. Received status 400 (Bad Request): ' + window.refuse), { response: { status: 400 } })
    window.sent++
    await wait('send')
    if (window.noConfirmation) throw new Error('timed out')
    return { txid: 'DUMMY', round: 1 }
  }
  export async function signTransactions() {
    window.signs++
    await wait('sign')
    if (window.cancel) throw new Error('cancelled')
    return [new Uint8Array([1])]
  }
`
const fixture = `
  import { StrictMode, useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { Context, signTransactions } from 'bonfire-fixture'
  import { BurnModal, GoalMeter } from './src/components/Burn'
  import { MeProvider } from './src/components/Wallet'
  window.prepared = []
  window.signs = window.sent = 0
  window.unlocked = []
  function Fixture() {
    const [activeAddress, account] = useState('DEMO1234567890WALLET')
    const [burned, total] = useState(24999999.999999)   // one base unit short of BURN_GOAL (25M since 19 Dec 2026)
    const [open, show] = useState(true)
    const [bar, showBar] = useState(false)
    Object.assign(window, { account, total, show, showBar })
    return <Context.Provider value={{activeAddress, burned, signTransactions, wallets: []}}>
      <MeProvider>{bar && <GoalMeter burned={burned} />}<BurnModal open={open} onClose={() => show(false)}/></MeProvider>
    </Context.Provider>
  }
  createRoot(document.getElementById('root')).render(<StrictMode><Fixture/></StrictMode>)
`
const bundle = await build({
  stdin: { contents: fixture, loader: 'jsx', resolveDir: process.cwd() },
  nodePaths: [require.resolve('react/package.json').replace(/[\\/]react[\\/]package.json$/, '')],
  jsx: 'automatic', write: false, bundle: true,
  define: { 'import.meta.env.DEV': 'false', 'import.meta.env.VITE_COZMC_ZODIAC_MINT': 'undefined', 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'no-network', setup(b) {
    b.onResolve({ filter: /^(bonfire-fixture|@txnlab\/use-wallet-react|\.\.\/(lib\/(data|chain|nfd|profile|wallets)|arcade\/(sfx|games))|\.\/Share)$/ },
      () => ({ path: 'bonfire-fixture', namespace: 'mock' }))
    b.onLoad({filter: /.*/, namespace: 'mock'}, () => ({contents: mock, loader: 'jsx', resolveDir: process.cwd()}))
  } }],
})
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const errors = []
const counts = { checks: 0, scans: 0 }
async function start(width = 390, height = 844) {
  const page = await browser.newPage({ viewport: {width,height}, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  await page.route('**/*', route => { errors.push(route.request().url()); return route.abort() })
  page.on('pageerror', e => errors.push(e.message))
  await page.setContent('<!doctype html><html lang="en"><head><title>Offline Bonfire test</title></head><body><main id="root"></main></body></html>')
  await page.addStyleTag({path:'src/styles.css'})
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.addScriptTag({path:axePath})
  await page.getByRole('button', { name: /^Max /i }).waitFor()
  return page
}
const check = name => { counts.checks++; console.log('PASS', name) }
const reviewBtn = p => p.getByRole('button', {name:/^Review burn$/i})
const hold = p => p.getByRole('button', {name:/^Hold to burn/i})
const input = p => p.locator('#burn-amount')
async function prepare(p, amount) {
  await input(p).fill(amount)
  await reviewBtn(p).click()
  await hold(p).waitFor()
}
async function approve(p) {
  await hold(p).focus()
  await p.keyboard.down('Space')
  await p.waitForFunction(() => window.signs > 0)
  await p.keyboard.up('Space')
}
async function scan(p, id) {
  const report = await p.evaluate(async () => {
    const result = await axe.run('.modal')
    const box = document.querySelector('.modal__box').getBoundingClientRect()
    const clipped = [...document.querySelectorAll('.modal__box, .btn, .receipt dd, .field, .goal, .legend__amt')].filter(e => e.scrollWidth > e.clientWidth+1).map(e => e.className)
    return { violations: result.violations.map(v => [v.id, v.nodes.map(n=>[n.target.join(' '),n.failureSummary])]), fits: box.left >= 0 && box.right <= innerWidth+1, clipped }
  })
  if (out) await p.screenshot({path:join(out,id+'.png'),animations:'disabled'})
  console.log('SCAN',id,JSON.stringify(report))
  if (report.violations.length || !report.fits || report.clipped.length) errors.push(id)
  counts.scans++
}
try {
  for (const [width,height] of [[320,720],[390,844],[1366,900]]) {
    const p = await start(width,height)
    const meter = p.getByRole('meter')
    assert.match(await meter.innerText(),/0\.000001 COZMC remaining/i)
    assert.match(await meter.getAttribute('aria-valuetext'), /0\.000001 remaining/)
    for (const s of ['10,50','1_5','1 5','1,000','0','1000000000','0.0000001']) {
      await input(p).fill(s)
      assert.equal(await reviewBtn(p).isDisabled(),true,s)
    }
    await input(p).fill('10,50')
    await scan(p,'invalid-'+width)
    assert.equal(await p.evaluate(()=>window.prepared.length),0)
    await p.getByRole('button',{name:/^Max /i}).click()
    assert.equal(await input(p).inputValue(),'999999999.999999')
    await reviewBtn(p).click()
    assert.match(await hold(p).innerText(),/999,999,999\.999999/)
    await scan(p,'max-'+width)
    await p.getByRole('button',{name:/edit burn/i}).click()
    await p.locator('textarea').fill('  For the next game night.  ')
    await p.evaluate(()=>{ window.setup=true })
    await prepare(p,'12,345.678901')
    assert.match(await hold(p).innerText(),/12,345\.678901/)
    assert.match(await p.locator('.receipt').innerText(),/0\.103 ALGO/)
    assert.deepEqual(await p.evaluate(()=>window.prepared.at(-1)),{owner:'DEMO1234567890WALLET',base:'12345678901',wish:'For the next game night.'})
    assert.equal(await input(p).count(),0)
    assert.equal(await p.evaluate(()=>window.signs),0)
    await scan(p,'review-'+width)
    if(width === 320) {
      await p.addStyleTag({content:'.modal__box * { font-size: 200% !important } .modal__box * * {font-size:inherit!important}'})
      await scan(p,'large-text-'+width)
      const split = await p.evaluate(() => [...document.querySelectorAll('.modal .exact')].flatMap(el => [...el.childNodes]
        .filter(n => n.nodeType === 3).map(n => { const r = document.createRange(); r.selectNodeContents(n); return [n.textContent, r.getClientRects().length] }))
        .filter(([, lines]) => lines > 1))
      assert.deepEqual(split, [], 'an exact amount broke inside a group of digits')
      await hold(p).scrollIntoViewIfNeeded()
      if (out) await p.screenshot({path:join(out,'large-text-'+width+'-hold.png'),animations:'disabled'})
    }
    await p.close()
    check('invalid input, Max, exact review, setup and layout at '+width)
  }
  {
    const p=await start(320,720)
    await p.evaluate(()=>window.total(25000000))
    await p.getByText('Goal reached',{exact:true}).waitFor()
    assert.match(await p.getByRole('meter').innerText(),/100%/)
    assert.doesNotMatch(await p.locator('.goal--full .goal__txt').innerText(),/Arcade/)
    assert.equal(await p.getByRole('button',{name:/\bplay\b/i}).count(),0)
    await scan(p,'goal-reached')
    await prepare(p,'0.000001')
    assert.equal(await p.evaluate(()=>window.prepared[0].base),'1')
    assert.match(await hold(p).innerText(),/0\.000001/)
    await hold(p).press('Space',{delay:120})
    await hold(p).focus()
    await p.keyboard.down('Space')
    await p.keyboard.press('Tab')
    await p.keyboard.up('Space')
    await p.waitForTimeout(1100)
    assert.equal(await p.evaluate(()=>window.signs),0)
    await approve(p)
    await p.locator('.legend__amt').waitFor()
    assert.match(await p.locator('.legend__amt').innerText(),/0\.000001/)
    await p.getByRole('button',{name:/preview share/i}).click()
    assert.equal(await p.evaluate(()=>window.sharePreview.card.amount),'0.000001')
    assert.deepEqual(await p.evaluate(()=>[window.signs,window.sent]),[1,1])
    await scan(p,'receipt')
    await p.close()
    check('reached goal, short hold, focus change, one base unit and receipt')
  }
  {
    const p=await start()
    await p.evaluate(()=> { window.pause='build' })
    await input(p).fill('333')
    await reviewBtn(p).evaluate(b => { b.click(); b.click() })
    await p.waitForFunction(()=>!!window.resume)
    assert.equal(await input(p).isDisabled(),true)
    assert.equal(await p.evaluate(()=>window.prepared.length),1)
    await p.keyboard.press('Escape')
    await p.evaluate(()=>window.show(true))
    await input(p).waitFor()
    await p.evaluate(()=>window.resume())
    await p.waitForTimeout(120)
    assert.equal(await hold(p).count(),0)
    assert.equal(await input(p).inputValue(),'')
    await p.close()
    check('double submission prevention and late build after closing')
  }
  {
    const p=await start()
    await p.evaluate(()=>{window.pause='sign'})
    await prepare(p,'20')
    await approve(p)
    await p.evaluate(()=>window.account('BRAVO'))
    await p.getByRole('button',{name:/^Max 2$/i}).waitFor()
    await p.evaluate(()=>window.resume())
    await p.waitForTimeout(120)
    assert.equal(await p.evaluate(()=>window.sent),0)
    assert.equal(await reviewBtn(p).isDisabled(),true)
    await p.close()
    check('changed wallet invalidates late signature')
  }
  {
    const p=await start()
    await p.evaluate(()=>{window.pause='balance:SLOW'; window.account('SLOW')})
    await p.waitForFunction(()=>!!window.resume)
    await p.evaluate(()=>window.account('BRAVO'))
    await p.getByRole('button',{name:/^Max 2$/i}).waitFor()
    await p.evaluate(()=>window.resume())
    await p.waitForTimeout(100)
    await p.getByRole('button',{name:/^Max 2$/i}).click()
    assert.equal(await input(p).inputValue(),'2')
    await p.close()
    check('old balance response cannot replace the new wallet balance')
  }
  for (const kind of ['cancel','quantumMismatch','noConfirmation','send','refused','alreadyInLedger']) {
    const p=await start()
    await p.evaluate(k => {
      if(k==='send') window.pause=k
      else if(k==='refused') window.refuse='TransactionPool.Remember: transaction DUMMY: overspend'
      else if(k==='alreadyInLedger') window.refuse='TransactionPool.Remember: transaction already in ledger: DUMMY'
      else window[k]=true
    },kind)
    await prepare(p,'12.25')
    await approve(p)
    if(kind==='quantumMismatch'){
      // found after signing but before sending: nothing went out, so no "check the transaction" alert
      await p.getByText('Could not sign the burn. Quantum account: each transaction needs a 0.003 ALGO network fee. Nothing was sent. Try again to sign with that fee.').waitFor()
      assert.equal(await p.getByRole('alert').count(),0)
      assert.equal(await input(p).inputValue(),'12.25')
      assert.deepEqual(await p.evaluate(()=>[window.signs,window.sent,window.unlocked.length]),[1,0,0])
    } else if(kind==='cancel'){
      await p.getByText(/cancelled the signature/i).waitFor()
      assert.equal(await input(p).inputValue(),'12.25')
      assert.equal(await p.evaluate(()=>window.sent),0)
      assert.deepEqual(await p.evaluate(()=>window.unlocked),[])
    } else if(kind==='noConfirmation' || kind==='alreadyInLedger'){
      await p.getByRole('alert').waitFor()
      assert.equal(await hold(p).count(),0)
      assert.equal(await reviewBtn(p).count(),0)
      assert.deepEqual(await p.evaluate(()=>window.unlocked),[])
    } else if(kind==='refused'){
      await p.getByText(/Not enough ALGO to cover this burn\. Nothing was burned\./).waitFor()
      assert.equal(await input(p).inputValue(),'12.25')
      assert.equal(await p.getByRole('alert').count(),0)
      assert.deepEqual(await p.evaluate(()=>[window.signs,window.sent,window.unlocked.length]),[1,0,0])
      await p.evaluate(()=>{ window.refuse='' })
      await reviewBtn(p).click()
      await hold(p).waitFor()
    } else {
      await p.waitForFunction(()=>!!window.resume)
      await p.keyboard.press('Escape')
      await p.evaluate(()=>window.show(true))
      await p.getByText(/previous transaction/).waitFor()
      await p.evaluate(()=>window.resume())
      await input(p).waitFor()
      assert.equal(await p.locator('.legend').count(),0)
      assert.deepEqual(await p.evaluate(()=>window.unlocked),['burner'])
    }
    await p.close()
    check(kind)
  }
  {
    const p=await start()
    await p.clock.install()
    await prepare(p,'1.5')
    await p.clock.fastForward(61000)
    await p.getByText(/review expired/i).waitFor()
    assert.equal(await p.evaluate(()=>window.signs),0)
    assert.equal(await input(p).inputValue(),'1.5')
    await p.close()
    check('expired review cannot be signed')
  }
  {
    const p=await start()
    await p.evaluate(()=>{ window.offline=true })
    await input(p).fill('12345.678901')
    await p.locator('textarea').fill('For the next game night.')
    await reviewBtn(p).click()
    await p.getByText(/reach the Algorand network/i).waitFor()
    assert.equal(await input(p).inputValue(),'12345.678901')
    assert.equal(await p.evaluate(()=>window.signs),0)
    await p.evaluate(()=>{ window.offline=false })
    await reviewBtn(p).click()
    await hold(p).waitFor()
    assert.doesNotMatch(await p.locator('.receipt').innerText(), /first burn setup/i)
    await scan(p,'ordinary-review')
    await approve(p)
    await p.locator('.legend__amt').waitFor()
    assert.match(await p.locator('.legend__amt').innerText(),/12,345\.678901/)
    await p.getByRole('button',{name:/preview share/i}).click()
    assert.match(await p.evaluate(()=>window.sharePreview.text),/12,345\.678901/)
    assert.equal(await p.evaluate(()=>window.sharePreview.card.amount),'12,345.678901')
    await p.close()
    check('failed fee lookup, retry, exact receipt and share')
  }
  {
    // A comma entry offers its readings. Nothing is built until the player picks one.
    const p=await start()
    await input(p).fill('10,50')
    assert.deepEqual(await p.locator('.burn__readings button').allInnerTexts(),['10.5 COZMC'])
    assert.equal(await p.evaluate(()=>window.prepared.length),0)
    await p.getByRole('button',{name:'10.5 COZMC'}).click()
    assert.equal(await input(p).inputValue(),'10.50')
    await reviewBtn(p).click(); await hold(p).waitFor()
    await p.getByRole('button',{name:/edit burn/i}).click()
    await input(p).fill('1,500')
    assert.deepEqual(await p.locator('.burn__readings button').allInnerTexts(),['1.5 COZMC','1,500 COZMC'])
    await scan(p,'comma-readings-390')
    await p.getByRole('button',{name:'1,500 COZMC'}).click()
    await reviewBtn(p).click(); await hold(p).waitFor()
    await p.getByRole('button',{name:/edit burn/i}).click()
    await input(p).fill('-1')
    assert.match(await p.locator('#burn-help').innerText(),/Enter an amount above zero/)
    const built=await p.evaluate(()=>window.prepared.map(x=>x.base+'n'))
    console.log('COMMA '+JSON.stringify(built))
    assert.deepEqual(built,['10500000n','1500000000n'])
    assert.equal(await p.evaluate(()=>window.signs),0)
    await p.close()
    check('comma entries offer readings and build only the one chosen')
  }
  {
    // What the local builder and the wallet received for each typed amount. Balance: 999,999,999.999999.
    const p=await start()
    const rows=[]
    for (const typed of ['', '0', '-1', '1e3', '0.0000001', '12.0000000', '10,50', '1,5', '1 5', '1_5', '1,000', '01,000.9',
      '0.000001', '12345.678901', '12,345.678901', '999999999.999999', '1000000000']) {
      await input(p).fill(typed)
      const before=await p.evaluate(()=>window.prepared.length)
      const review=!(await reviewBtn(p).isDisabled())
      const message=(await p.locator('#burn-help').innerText()).trim()
      if(review){ await reviewBtn(p).click(); await hold(p).waitFor() }
      const builder=await p.evaluate(n=>window.prepared.slice(n).map(x=>x.base+'n').join(' '),before)
      rows.push({typed, review, message, builder: builder || 'not called', walletCalls: await p.evaluate(()=>window.signs)})
      if(review) await p.getByRole('button',{name:/edit burn/i}).click()
    }
    console.log('TABLE-A '+JSON.stringify(rows))
    assert.deepEqual(Object.fromEntries(rows.filter(r=>r.review).map(r=>[r.typed,r.builder])),
      {'0.000001':'1n','12345.678901':'12345678901n','12,345.678901':'12345678901n','999999999.999999':'999999999999999n'})
    assert.equal(rows.every(r=>r.walletCalls===0),true)
    assert.match(rows.at(-1).message,/You only hold 999,999,999\.999999 COZMC/)
    await prepare(p,'12,345.678901')
    await approve(p)
    await p.locator('.legend__amt').waitFor()
    const wallet=await p.evaluate(()=>({builder:window.prepared.at(-1).base+'n',walletCalls:window.signs,submitted:window.sent,receipt:document.querySelector('.legend__amt').innerText}))
    console.log('WALLET '+JSON.stringify(wallet))
    assert.deepEqual([wallet.builder,wallet.walletCalls,wallet.submitted],['12345678901n',1,1])
    await p.close()
    check('builder and wallet calls for every typed amount')
  }
  for (const [width,height] of [[390,844],[1366,900]]) {
    // Full meter (dialog) and compact meter (header) agree in text, screen reader value and segments.
    const p=await start(width,height)
    await p.evaluate(()=>window.showBar(true))
    const full=p.locator('.goal--full'), bar=p.locator('.goal:not(.goal--full)')
    const rows=[]
    for (const n of [24852901.015384, 24950000, 24999999, 24999999.999999, 25000000, 25000001]) {
      await p.evaluate(n=>window.total(n),n)
      await p.waitForFunction(s=>document.querySelector('.goal--full .goal__txt')?.innerText.startsWith(s),n.toLocaleString('en-US',{maximumFractionDigits:6}))
      rows.push({total:n, head:(await full.locator('.goal__head').innerText()).replace(/\s+/g,' ').toLowerCase(), text:await full.locator('.goal__txt').innerText(),
        valuetext:await full.getAttribute('aria-valuetext'), bar:(await bar.locator('.goal__txt').innerText()).trim(),
        barValuetext:await bar.getAttribute('aria-valuetext'), lit:await full.locator('.goal__segs i.on').count()})
      if (out && (n===24999999.999999 || n===25000000)) await p.screenshot({path:join(out,(n<25e6?'goal-below-':'goal-reached-')+width+'.png'),animations:'disabled'})
    }
    console.log('TABLE-B '+width+' '+JSON.stringify(rows))
    const [snapshot,near,one,last,goal,over]=rows
    // 25M has no reward (BURN_GOAL in config.ts), so it's the "next goal" and the meter recalls the 10M milestone
    assert.match(snapshot.valuetext,/147,098\.984616 remaining/); assert.equal(snapshot.head,'next goal 99.4%')
    assert.match(snapshot.text,/ COZMC remaining\. The community passed 10M on Dec 19, 2026\./)
    assert.match(near.valuetext,/50,000 remaining/); assert.equal(near.head,'next goal 99.8%')
    assert.match(one.valuetext,/ 1 remaining/); assert.match(one.bar,/^<25M/)
    assert.match(last.valuetext,/0\.000001 remaining/); assert.equal(last.head,'next goal 99.9%'); assert.match(last.bar,/^<25M/); assert.equal(last.lit,29)
    assert.equal(goal.head,'goal reached 100%'); assert.match(goal.valuetext,/Goal reached/); assert.equal(goal.lit,30); assert.match(goal.bar,/^25M/)
    assert.match(over.text,/^25,000,001 COZMC burned together\.$/); assert.equal(over.barValuetext,over.valuetext)
    for (const r of rows) assert.doesNotMatch(r.text,/undefined/)
    for (const r of rows) assert.equal(r.barValuetext,r.valuetext)
    await p.close()
    check('goal meter boundary at '+width)
  }
  assert.deepEqual(errors,[])
  console.log('PASS', counts, 'No outbound requests or browser errors.')
} finally {
  await browser.close()
}
