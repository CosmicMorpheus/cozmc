// Posting a score: the review before the wallet opens. Local component tests in real Chrome.
// No server, account, network request or signing key: the wallet and chain are mocks, and dummy bytes post nothing.
// From the repository root with esbuild, React, Playwright and axe-core available:
//   node tests/post-score.browser.mjs                 (POST_SCORE_SHOTS=<folder> saves screenshots)
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { mkdirSync } from 'node:fs'

const require = createRequire(import.meta.url)
const { chromium } = require('playwright')
const { build } = require('esbuild')
const axePath = require.resolve('axe-core/axe.min.js')
const out = process.env.POST_SCORE_SHOTS
if (out) mkdirSync(out, { recursive: true })

// Mock the wallet, chain, sounds and badges. Run the real PostScore, Modal, cost figures, error wording and site CSS.
const mock = `
  import { createContext, useContext } from 'react'
  export const Context = createContext(null)
  export const useWallet = () => useContext(Context)
  export const useNfd = () => null
  export const sfx = { level() { window.sounds++ } }
  export const unlock = id => { window.unlocked.push(id) }
  const wait = kind => window.pause === kind ? new Promise(resolve => window.resume = () => { window.pause = ''; resolve() }) : Promise.resolve()
  export async function buildScoreGroup(_, owner, game, score, ms, day) {
    window.built.push({ owner, game, score, ms, day: day ?? null })
    await wait('build')
    if (window.buildError) throw new Error(window.buildError)
    const optIn = !!window.optIn
    // what buildBuyAndBurnGroup pays: payment, the swap call with 3 inner transactions and the burn (+ the opt-in)
    const fees = window.quantum ? (optIn ? 0.015 : 0.012) : (optIn ? 0.007 : 0.006)
    const g = { txns: [{ group: window.built.length }], quoted: 1300.123456, burn: 1261.119752, fees, optIn, scoreTxId: 'SCORETX' + window.built.length }
    window.group = g
    return g
  }
  export async function signSendConfirm(_, sign, txns, onSigned) {
    if (txns !== window.group.txns) throw new Error('Only the reviewed group may be signed')
    const signed = (await sign(txns)).filter(Boolean)
    if (signed.length !== txns.length) throw new Error('The wallet did not sign every transaction.')
    if (window.quantumMismatch) throw Object.assign(new Error('Quantum account: each transaction needs a 0.003 ALGO network fee. Nothing was sent. Try again to sign with that fee.'), { name: 'QuantumFeeError' })
    onSigned?.()
    window.sent++
    if (window.refuse) throw Object.assign(new Error('Network request error. Received status 400 (Bad Request): ' + window.refuse), { response: { status: 400 } })
    await wait('send')
    if (window.noConfirmation) throw new Error('timed out')
    return { txid: window.group.scoreTxId, round: 1 }
  }
  export async function signTransactions(txns) {
    window.signs++
    await wait('sign')
    if (window.cancel) throw new Error('User rejected the request')
    return txns.map(() => new Uint8Array([1]))
  }
`
const fixture = `
  import { StrictMode, useState } from 'react'
  import { createRoot } from 'react-dom/client'
  import { Context, signTransactions } from 'post-score-fixture'
  import { PostScore } from './src/arcade/PostScore'
  import { projectRank } from './src/lib/boards'
  import { DAILY_PRIZES } from './src/config'
  Object.assign(window, { built: [], unlocked: [], signs: 0, sent: 0, posted: 0, sounds: 0 })
  const prizeLine = DAILY_PRIZES.prizes.map(n => n.toLocaleString('en-US')).join(' / ')
  function Fixture() {
    const [activeAddress, account] = useState('DEMOPLAYERWALLET234567ADDRESS')
    const [run, setRun] = useState({ score: 12345, ms: 61000, day: null })
    const [key, remount] = useState(0)
    const [board, setBoard] = useState([{ player: 'A', score: 20000 }, { player: 'B', score: 12345 }])
    const rank = board && projectRank(board, run.score, activeAddress)
    Object.assign(window, { account, setRun, remount, setBoard })
    return <Context.Provider value={{ activeAddress, algodClient: {}, signTransactions }}>
      <div className="screen crt" style={{ position: 'relative', aspectRatio: 'auto', minHeight: 320 }}>
        <div className="screen__overlay screen__overlay--over">
          <p className="screen__big">Game over</p>
          <PostScore key={key} game={{ id: 'moon-bounce', title: 'Moon Bounce' }} run={run} rank={rank} where="today’s daily board"
            fine={<> Top three on today’s board at 00:00 UTC win {prizeLine} COZMC.</>}
            prize={'Counts for today’s prize: the top three Daily scores at 00:00 UTC win ' + prizeLine + ' COZMC.'}
            reward={<>, and you’re on <a href="#/arcade/prizes">today’s prize board</a></>}
            onPosted={(player, txid) => { window.posted++; window.lastPost = { player, txid, score: run.score } }} />
        </div>
      </div>
    </Context.Provider>
  }
  createRoot(document.getElementById('root')).render(<StrictMode><Fixture/></StrictMode>)
`
const bundle = await build({
  stdin: { contents: fixture, loader: 'jsx', resolveDir: process.cwd() },
  nodePaths: [require.resolve('react/package.json').replace(/[\\/]react[\\/]package.json$/, '')],
  jsx: 'automatic', write: false, bundle: true,
  define: { 'import.meta.env.DEV': 'false', 'process.env.NODE_ENV': '"production"' },
  plugins: [{ name: 'no-network', setup(b) {
    b.onResolve({ filter: /^(post-score-fixture|@txnlab\/use-wallet-react|\.\.\/lib\/(chain|profile|nfd)|\.\/sfx)$/ },
      () => ({ path: 'post-score-fixture', namespace: 'mock' }))
    b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: mock, loader: 'jsx', resolveDir: process.cwd() }))
  } }],
})

const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {})
const errors = []
const counts = { checks: 0, scans: 0 }
const check = name => { counts.checks++; console.log('PASS', name) }
async function start({ width = 390, height = 844, clock = false, flags = {} } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
  page.setDefaultTimeout(4000)
  await page.route('**/*', route => { errors.push('request ' + route.request().url()); return route.abort() })
  page.on('pageerror', e => errors.push(e.message))
  if (clock) await page.clock.install()
  await page.setContent('<!doctype html><html lang="en"><head><title>Offline score post test</title></head><body><main id="root"></main></body></html>')
  await page.evaluate(f => Object.assign(window, f), flags)
  await page.addStyleTag({ path: 'src/styles.css' })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  await page.addScriptTag({ path: axePath })
  await postButton(page).waitFor()
  return page
}
const postButton = p => p.getByRole('button', { name: /^Post score · 0\.1 ALGO$/ })
const approveButton = p => p.getByRole('dialog').getByRole('button', { name: /^Approve in wallet · / })
const dialog = p => p.getByRole('dialog', { name: 'Review score post' })
const exactly = t => typeof t === 'string' ? new RegExp('^' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$') : t
const value = (p, term) => p.locator('.post-receipt div').filter({ has: p.locator('dt', { hasText: exactly(term) }) }).locator('dd').innerText()
const counters = p => p.evaluate(() => ({ built: window.built.length, signs: window.signs, sent: window.sent, posted: window.posted, sounds: window.sounds, unlocked: window.unlocked }))
const focused = p => p.evaluate(() => document.activeElement?.id || document.activeElement?.textContent?.trim().slice(0, 40))
async function review(p) {
  await postButton(p).click()
  await dialog(p).waitFor()
}
async function scan(p, id) {
  const report = await p.evaluate(async () => {
    await Promise.all(document.getAnimations().map(a => a.finished.catch(() => {})))   // a button changing colour is checked once it has
    const result = await axe.run(document.querySelector('.modal') ?? document.querySelector('.screen__overlay'))
    const box = (document.querySelector('.modal__box') ?? document.querySelector('.screen__overlay')).getBoundingClientRect()
    const clipped = [...document.querySelectorAll('.modal__box, .modal .btn, .post-receipt dd, .post-receipt dt')].filter(e => e.scrollWidth > e.clientWidth + 1).map(e => e.className || e.tagName)
    return { violations: result.violations.map(v => [v.id, v.nodes.map(n => n.target.join(' '))]), fits: box.left >= 0 && box.right <= innerWidth + 1, clipped }
  })
  if (out) await p.screenshot({ path: join(out, id + '.png'), fullPage: true, animations: 'disabled' })
  console.log('SCAN', id, JSON.stringify(report))
  if (report.violations.length || !report.fits || report.clipped.length) errors.push('scan ' + id)
  counts.scans++
}

try {
  // 1. A standard account that holds COZMC: the review comes first, the wallet only after one approval
  for (const [width, height] of [[320, 720], [390, 844], [1366, 900]]) {
    const p = await start({ width, height })
    assert.match(await p.locator('.screen__fine').innerText(), /Projected #3 on today’s daily board\. Your 0\.1 ALGO buys COZMC on Pact and burns it in the Bonfire, in one signature you review first\./)
    await review(p)
    assert.equal(await focused(p), 'post-review-title')
    assert.deepEqual((await counters(p)).signs, 0)
    assert.equal(await value(p, 'Account'), 'Algorand MainNet · DEMOPL…DDRESS')
    assert.equal(await value(p, 'Run'), 'Moon Bounce · 12,345 · Free play')
    assert.equal(await value(p, 'Post payment'), '0.1 ALGO, not refundable')
    assert.equal(await value(p, 'Pact quote now'), '≈ 1,300 COZMC')
    assert.equal(await value(p, /^Burns$/), '1,261.11 COZMC')
    assert.equal(await value(p, 'Network fees'), '0.006 ALGO')
    assert.equal(await value(p, 'Total cost'), '0.106 ALGO')
    assert.equal(await value(p, 'Free ALGO needed'), '0.106 ALGO')
    assert.equal(await p.locator('.post-receipt dt', { hasText: 'Held while it runs' }).count(), 0)
    const text = await dialog(p).innerText()
    assert.match(text, /Playing stays free, and your best is already saved in this browser\./)
    assert.match(text, /exactly that is burned\. If it buys more, the rest stays in your wallet\./)
    assert.match(text, /Public on Algorand for good: this account, the game, the score, the run time and the burn\./)
    assert.match(text, /Counts for today’s prize: the top three Daily scores at 00:00 UTC win/)
    await scan(p, 'review-standard-' + width)
    await p.evaluate(() => { const b = [...document.querySelectorAll('.modal button')].find(x => x.textContent.startsWith('Approve in wallet')); b.click(); b.click(); b.click() })
    await p.locator('.state--ok').waitFor()
    assert.deepEqual(await counters(p), { built: 1, signs: 1, sent: 1, posted: 1, sounds: 1, unlocked: ['posted', 'burner'] })
    assert.match(await p.locator('.state--ok').innerText(), /^Posted\. Check the board for your rank\. Your post burned 1,261\.11 COZMC, and you’re on today’s prize board\. View ↗$/)
    assert.deepEqual(await p.evaluate(() => window.lastPost), { player: 'DEMOPLAYERWALLET234567ADDRESS', txid: 'SCORETX1', score: 12345 })
    // A competing post arrived during the review. Only the refreshed position can be claimed.
    await p.evaluate(() => window.setBoard(rows => [{ player: 'C', score: 30000 }, ...rows, window.lastPost]))
    await p.locator('.state--ok').filter({ hasText: 'You’re #4 on today’s daily board.' }).waitFor()
    assert.equal(await p.locator('.state--ok a', { hasText: 'View' }).getAttribute('href'), 'https://allo.info/tx/SCORETX1')
    assert.equal(await p.evaluate(() => document.activeElement?.classList.contains('state--ok')), true)
    assert.equal(await dialog(p).count(), 0)
    await scan(p, 'posted-' + width)
    await p.close()
  }
  check('review before the wallet: account, run, payment, quote and minimum, fees, total, funds needed, what goes public; three fast clicks ask the wallet once')

  // 2. Quantum (Falcon) account without COZMC: 0.015 ALGO in fees, the 0.1 ALGO hold shown but kept out of the cost; a Daily run
  for (const [width, height] of [[320, 720], [390, 844], [1366, 900]]) {
    const p = await start({ width, height, flags: { quantum: true, optIn: true } })
    await p.evaluate(() => window.setRun({ score: 987654, ms: 125000, day: Math.floor(Date.now() / 86_400_000) }))
    await review(p)
    assert.match(await value(p, 'Run'), /^Moon Bounce · 987,654 · Daily #\d+$/)
    assert.equal(await value(p, 'Burns all it buys, at least'), '1,261.11 COZMC')
    assert.equal(await value(p, 'Network fees'), '0.015 ALGO')
    assert.equal(await value(p, 'Held while it runs'), '0.1 ALGO, released in the same step')
    assert.equal(await value(p, 'Total cost'), '0.115 ALGO')
    assert.equal(await value(p, 'Free ALGO needed'), '0.215 ALGO')
    assert.match(await dialog(p).innerText(), /adds it, burns everything it buys and removes it again[\s\S]*the run time, the daily number and the burn\./)
    assert.equal(await approveButton(p).textContent(), 'Approve in wallet · 0.115 ALGO')
    assert.deepEqual(await p.evaluate(() => window.built.at(-1)), { owner: 'DEMOPLAYERWALLET234567ADDRESS', game: 'moon-bounce', score: 987654, ms: 125000, day: Math.floor(Date.now() / 86_400_000) })
    await scan(p, 'review-falcon-optin-' + width)
    await approveButton(p).click()
    await p.locator('.state--ok').waitFor()
    assert.match(await p.locator('.state--ok').innerText(), /Your post burned at least 1,261\.11 COZMC/)
    await p.close()
  }
  check('quantum account with an opt-in: 0.015 ALGO fees, 0.115 total, 0.215 free ALGO needed, the hold out of the cost; a Daily run says so')

  {
    const p = await start()
    await p.evaluate(() => window.setBoard(undefined))
    await p.getByText('Rank unavailable.', { exact: false }).waitFor()
    await p.evaluate(() => window.setBoard([{ player: 'DEMOPLAYERWALLET234567ADDRESS', score: 15000, txid: 'OLD' }]))
    const message = 'Your best, 15,000, stays #1 on today’s daily board.'
    await p.locator('.screen__fine').filter({ hasText: message }).waitFor()
    await review(p)
    assert.ok((await dialog(p).innerText()).includes(message))
    await approveButton(p).click()
    await p.locator('.state--ok').filter({ hasText: 'Your best of 15,000 is #1' }).waitFor()
    await p.evaluate(() => {
      window.account('OTHERWALLET7654321ADDRESS')
      window.setBoard([{ player: 'OTHERWALLET7654321ADDRESS', score: 50000, txid: 'OTHER' }])
    })
    await p.locator('.state--ok').filter({ hasText: 'Check the board for your rank.' }).waitFor()
    assert.doesNotMatch(await p.locator('.state--ok').innerText(), /#\d+/)
    await p.close()
  }
  check('a missing board, an existing better score and a switched wallet never claim a rank for this run')

  // 3. Leaving the review before signing: Escape, the Cancel button, a changed account. Nothing reaches the wallet.
  {
    const p = await start()
    await review(p)
    await p.keyboard.press('Escape')
    await postButton(p).waitFor()
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Post score · 0.1 ALGO')
    await review(p)
    await dialog(p).getByRole('button', { name: 'Cancel' }).click()
    await postButton(p).waitFor()
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Post score · 0.1 ALGO')
    await review(p)
    await p.evaluate(() => window.account('OTHERWALLET7654321ADDRESS'))
    await p.getByText('Your wallet switched accounts. Post again to review it for this account.').waitFor()
    assert.equal(await dialog(p).count(), 0)
    assert.deepEqual(await counters(p), { built: 3, signs: 0, sent: 0, posted: 0, sounds: 0, unlocked: [] })
    await scan(p, 'account-changed-390')
    // the next review is for the account now connected
    await review(p)
    assert.equal(await value(p, 'Account'), 'Algorand MainNet · OTHERW…DDRESS')
    await p.close()
  }
  check('Escape, Cancel and an account switch close the review without asking the wallet; focus returns to Post')

  // 4. A quote is good for a minute: after that, approving needs a new quote
  {
    const p = await start({ clock: true })
    await review(p)
    await p.clock.fastForward(59_000)
    assert.equal(await approveButton(p).isEnabled(), true)
    await p.clock.fastForward(2_000)
    await p.getByText('This quote is more than a minute old. Get a new one before you approve.').waitFor()
    assert.equal(await approveButton(p).count(), 0)
    await scan(p, 'expired-390')
    await dialog(p).getByRole('button', { name: 'Get a new quote' }).click()
    await approveButton(p).waitFor()
    assert.deepEqual((await counters(p)).built, 2)
    assert.equal(await p.getByText('This quote is more than a minute old').count(), 0)
    await approveButton(p).click()
    await p.locator('.state--ok').waitFor()
    assert.equal(await p.locator('.state--ok a', { hasText: 'View' }).getAttribute('href'), 'https://allo.info/tx/SCORETX2')
    assert.deepEqual((await counters(p)).signs, 1)
    await p.close()
  }
  check('an expired quote cannot be approved; a new quote builds a new group and only that one is signed')

  // 5. While the wallet is open: closing the review or switching accounts sends nothing, even if the wallet then signs
  for (const leave of ['Escape', 'account']) {
    const p = await start({ flags: { pause: 'sign' } })
    await review(p)
    await approveButton(p).click()
    await p.waitForFunction(() => window.signs === 1)
    assert.match(await dialog(p).innerText(), /Nothing is sent until you approve it there\./)
    if (leave === 'Escape') await p.keyboard.press('Escape')
    else await p.evaluate(() => window.account('OTHERWALLET7654321ADDRESS'))
    await postButton(p).waitFor()
    await p.evaluate(() => window.resume())
    await p.waitForTimeout(100)
    assert.deepEqual(await counters(p), { built: 1, signs: 1, sent: 0, posted: 0, sounds: 0, unlocked: [] })
    await p.close()
  }
  check('closing or switching accounts while the wallet is open discards its signatures: nothing is sent')

  // 6. Failures say what happened, and whether anything was spent
  const cases = [
    ['wallet cancel', { cancel: true }, 'You cancelled in your wallet. Nothing was posted or spent.', 0],
    ['quantum fee found after signing', { quantumMismatch: true }, 'Quantum account: each transaction needs a 0.003 ALGO network fee. Nothing was sent. Try again to sign with that fee.', 0],
    ['refused for low ALGO', { refuse: 'TransactionPool.Remember: transaction SCORETX1: overspend' }, 'The network refused the post: this wallet needs 0.106 ALGO free. Nothing was posted or spent.', 1],
    ['quote failed', { buildError: 'This wallet needs about 0.107 ALGO free to post (0.1 to burn plus network fees).' }, 'This wallet needs about 0.107 ALGO free to post (0.1 to burn plus network fees).', 0],
  ]
  for (const [name, flags, message, sent] of cases) {
    const p = await start({ flags })
    await postButton(p).click()
    if (!flags.buildError) { await dialog(p).waitFor(); await approveButton(p).click() }
    await p.getByText(message, { exact: true }).waitFor()
    assert.equal(await dialog(p).count(), 0, name)
    const c = await counters(p)
    assert.deepEqual([c.sent, c.posted, c.unlocked.length], [sent, 0, 0], name)
    assert.equal(await p.evaluate(() => document.activeElement?.textContent), 'Post score · 0.1 ALGO', name)
    if (name === 'refused for low ALGO') await scan(p, 'refused-390')
    await p.close()
  }
  check('wallet cancel, a quantum fee found after signing, a refusal and a failed quote: plain words, nothing spent, Post ready again')

  // 7. Sent but not confirmed: don't invite a second payment without checking first
  {
    const p = await start({ flags: { noConfirmation: true } })
    await review(p)
    await approveButton(p).click()
    const alert = p.getByRole('alert').filter({ hasText: 'Confirmation unavailable.' })
    await alert.waitFor()
    assert.equal(await alert.locator('a').getAttribute('href'), 'https://allo.info/tx/SCORETX1')
    assert.equal(await p.evaluate(() => document.activeElement?.getAttribute('role')), 'alert')
    assert.deepEqual(await counters(p), { built: 1, signs: 1, sent: 1, posted: 0, sounds: 0, unlocked: [] })
    assert.equal(await postButton(p).count(), 0)
    await scan(p, 'unknown-390')
    await p.getByRole('button', { name: 'Post again' }).click()
    await dialog(p).waitFor()
    assert.equal((await counters(p)).built, 2)
    await p.close()
  }
  check('sent without confirmation: a link to check the post, no Post button, and "Post again" starts a fresh review')

  // 8. After signing, closing only hides the dialog; a new run while it confirms still records the post, without its sound
  {
    const p = await start({ flags: { pause: 'send' } })
    await review(p)
    await approveButton(p).click()
    await p.waitForFunction(() => window.sent === 1)
    assert.match(await dialog(p).innerText(), /Sent\. Waiting for Algorand to confirm\./)
    assert.equal(await dialog(p).getByRole('button', { name: 'Cancel' }).isDisabled(), true)
    await p.keyboard.press('Escape')
    await p.getByText('Buying, burning and posting…').waitFor()
    assert.equal(await dialog(p).count(), 0)
    await p.evaluate(() => window.resume())
    await p.locator('.state--ok').waitFor()
    assert.deepEqual(await counters(p), { built: 1, signs: 1, sent: 1, posted: 1, sounds: 1, unlocked: ['posted', 'burner'] })

    await p.evaluate(() => { window.pause = 'send'; window.remount(1) })
    await review(p)
    await approveButton(p).click()
    await p.waitForFunction(() => window.sent === 2)
    await p.evaluate(() => window.remount(2))
    await postButton(p).waitFor()                      // the run that sent it has gone; now the network answers
    await p.evaluate(() => window.resume())
    await p.waitForFunction(() => window.posted === 2)
    assert.deepEqual(await counters(p), { built: 2, signs: 2, sent: 2, posted: 2, sounds: 1, unlocked: ['posted', 'burner', 'posted', 'burner'] })
    await p.close()
  }
  check('closing after signing keeps waiting and shows the result; a new run during confirmation still counts the post')

  assert.deepEqual(errors, [])
  console.log(`All score posting checks passed: ${counts.checks} checks, ${counts.scans} scans, no outside requests.`)
} finally {
  await browser.close()
}
