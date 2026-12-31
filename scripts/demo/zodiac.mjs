/* The demonstration of the Zodiac sale (docs/zodiac-demo.md): the real built page in a real browser, the site's own functions in a process of their own, a PostgreSQL with every
   migration, and a private Algorand network with real blocks.
     npm run demo:zodiac                        all steps; the report is report.html in the folder that is named at the end
     npm run demo:zodiac -- --only 1,2          some of them
     npm run demo:zodiac -- --out <folder>      where the report goes        --dist <folder>: a page that is built already (npm run demo:zodiac built it before)
   It exits with 1 if anything isn't as it must be. Nothing real is touched: every account, coin and network is made for it and thrown away. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs, promisify } from 'node:util'
import algosdk from 'algosdk'
import terms from '../../netlify/cozmling/zodiac-sale.json' with { type: 'json' }
import { ARTWORKS, copyMetadata } from '../../netlify/cozmling/zodiac-mint.mjs'
import { cidsOf } from '../zodiac-cids.mjs'
import { VALID_ROUNDS } from '../../netlify/cozmling/zodiac-sale.mjs'
import { copyName, priceMicro, SIGNS } from '../../src/zodiac/purchase.mjs'
import { Books, Chain, gateway as openGateway, startNetwork } from './chain.mjs'
import { coins, openBrowser, Person, quantumAccount } from './people.mjs'
import { revision, writeReport } from './report.mjs'
import { buildFunctions, buildPage, root, startDatabase, startSite, SWITCHES } from './site.mjs'

const TEAM = terms.payTo, PRICE = BigInt(priceMicro(terms)), FEE = 1000n, HELD = 100_000n, ALL = SIGNS.length * terms.supply, money = coins(PRICE)
const { values: options } = parseArgs({ options: { only: { type: 'string' }, out: { type: 'string' }, dist: { type: 'string' } } })
const only = options.only?.split(',').map(Number), started = Date.now(), pause = ms => new Promise(done => setTimeout(done, ms))
let stopped = false
const say = text => { if (!stopped) console.log(text) }

/* ---------------- what a step writes down ---------------- */

/** A check that didn't hold, or something that never came. */
class Wrong extends Error {}
class Step {
  constructor(id, title, about) { Object.assign(this, { id, title, about, ok: false, checks: [], txns: [], pictures: [], error: null }) }
  /** words: what must be so, for a person to read. detail: for the details alone. small: all of it is. */
  check(words, ok, detail = '', small = false) {
    this.checks.push({ words, ok: !!ok, detail: String(detail), small })
    say(`    ${ok ? 'yes ' : 'NO  '} ${words}${detail ? ` (${detail})` : ''}`)
    if (!ok) throw new Wrong(`This wasn’t so: ${words}${detail ? ` (${detail})` : ''}`)
  }
  small(words, ok, detail) { this.check(words, ok, detail, true) }
  txn(what, id) { this.txns.push({ what, id }) }
  async picture(of, words) {
    const file = `step-${this.id}-${this.pictures.length + 1}.jpg`
    await of.screenshot({ path: join(out, file), type: 'jpeg', quality: 82, animations: 'disabled', style: '.top { position: static !important } .mp, .music-hint, .skip { visibility: hidden !important }' })
    this.pictures.push({ file, words })
  }
}
async function until(what, test, ms = 45_000) {
  let why
  for (const end = Date.now() + ms; Date.now() < end; await pause(150)) try { const found = await test(); if (found) return found } catch (e) { why = e }
  throw new Wrong(`This never came: ${what}${why ? ` (${why.message})` : ''}`)
}

/* ---------------- the world ---------------- */

const out = resolve(options.out ?? join(tmpdir(), 'cozmc-zodiac-demo', new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-')))
/** What has to be put away, the last thing first, however this ends. Each thing is on it from the moment it is begun. */
const stops = []
let ending
const stopAll = () => ending ??= (async () => { while (stops.length) try { await Promise.race([stops.pop()(), pause(10_000)]) } catch { /* it had stopped */ } })()
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => { say(`\nStopped (${signal}).`); stopped = true; void stopAll().then(() => process.exit(130)) })
for (const trouble of ['uncaughtException', 'unhandledRejection']) process.on(trouble, e => { if (!stopped) console.error('FAILED: the demonstration itself broke:', e); void stopAll().then(() => process.exit(1)) })

let network, chain, books, gateway, database, db, site, issuer
/** The people, by name, and what each had at the start. */
const people = {}, had = {}
async function start(software) {
  const folder = mkdtempSync(join(tmpdir(), 'cozmc-demo-')), begun = Date.now()
  chmodSync(folder, 0o755)   // (PostgreSQL runs as another user when this runs as the administrator)
  stops.push(() => rmSync(folder, { recursive: true, force: true }))
  say(`Getting ready: the private network, the database${options.dist ? '' : ', the page'} and the server…`)
  const dist = options.dist ? resolve(options.dist) : join(folder, 'dist')
  if (options.dist && !existsSync(join(dist, 'index.html'))) throw new Error(`there is no built page in ${dist}`)
  if (!options.dist) await buildPage(dist)
  const functions = await buildFunctions(join(folder, 'functions'))
  network = await startNetwork(stops); database = await startDatabase(folder, stops); db = database.db
  const { browser, about } = await openBrowser(stops)
  Object.assign(software, { Network: `${network.about.software}, a private network of its own (fingerprint ${network.about.genesisHash})`, Database: `${database.about.software}, all ${database.about.migrations} migrations (version ${database.about.schema})`, Browser: about, Server: `Node ${process.version}`,
    Page: options.dist ? `built before this run, in ${dist}` : `built for this run with ${Object.entries(SWITCHES).map(([k, v]) => `${k}=${v}`).join(' ')}` })
  chain = new Chain(network.algod, network.bank); books = new Books(network.algod); gateway = await openGateway(network, books); stops.push(gateway.stop)
  site = await startSite({ folder, dist, functions, database, gateway, env: { COZMC_ZODIAC_MINT: '1', COZMC_ZODIAC_OPEN_FOR: 'everybody' } }); stops.push(site.stop)
  // on a test network the server makes the minting wallet itself; it only needs ALGO
  issuer = (await api('/api/zodiac-mint')).issuer
  const world = { browser, origin: site.origin, gateway, chain, issuer, team: TEAM }
  for (const [name, algo, account] of [['Ana', 200], ['Ben', 200], ['Cara', 200], ['Dora', 20.1], ['Eve', 100, quantumAccount()]]) {
    const person = people[name] = new Person(name, account ?? chain.account(), world); had[name] = BigInt(Math.round(algo * 1e6)); await chain.pay(network.bank, person.address, had[name])
  }
  people.stranger = new Person('A stranger', null, world)
  had.issuer = 15_000_000n; await chain.pay(network.bank, issuer, had.issuer)          // as much as Mark is asked to put on the real one
  // the network's clock goes on when nobody does anything
  const beat = setInterval(() => { void chain.pay(network.bank, network.bank.addr, 0).catch(() => {}) }, 4000)
  stops.push(() => clearInterval(beat))
  say(`Ready after ${((Date.now() - begun) / 1000).toFixed(0)} s: ${site.origin}\n`)
}
const api = async path => (await fetch(site.origin + path)).json()

/* ---------------- what people do on the page ---------------- */

const buyButton = panel => panel.getByRole('button', { name: 'Buy a copy', exact: true }), payButton = panel => panel.getByRole('button', { name: `Pay ${money} TestNet ALGO`, exact: true })
const heading = (panel, name) => panel.getByRole('heading', { name }), words = async locator => (await locator.innerText()).replace(/\s+/g, ' ').trim()
/** Is all of this in it? (Some of the page's words are shown in capitals.) */
const has = (text, ...all) => all.every(w => text.toLowerCase().includes(w.toLowerCase()))
/** Opens an artwork's page, with the wallet connected and verified. */
async function toSale(who, sign) {
  const page = await who.goTo(`#/zodiac/${sign}`), panel = page.locator('.zsale__panel')
  await who.signIn(panel, panel.locator('.zs-body'))
  return { page, panel }
}
/** Asks for a copy, up to where every cost is shown. */
async function askFor(panel) { await buyButton(panel).click(); await heading(panel, 'Check before you pay').waitFor() }
/** Presses the button to pay, approves in the wallet, and waits until the copy is there. */
async function payFor(who, panel, name, look) { await who.approve(() => payButton(panel).click(), look); await heading(panel, `${name} is yours`).waitFor() }
/** The whole way. */
async function buy(who, sign, name) { const { page, panel } = await toSale(who, sign); await askFor(panel); await payFor(who, panel, name); return { page, panel } }
const note = panel => panel.locator('.zs-note').last()

/* ---------------- what the chain and the database say ---------------- */

const rows = async (sql, ...values) => (await db.query(sql, values)).rows
const offersOf = (who, sign) => rows('SELECT o.*, m.sign, m.copy_number, m.asset_id FROM zodiac_offers o JOIN zodiac_mints m ON m.serial = o.serial WHERE o.wallet_address = $1 AND ($2::text IS NULL OR m.sign = $2) ORDER BY o.created_at', who.address, sign ?? null)
/** The sales by the chain alone: every payment to the team's wallet, with what stands beside it in its group; and every copy that was made. Neither the site nor its database is asked. */
async function chainSays() {
  const all = await books.all(), move = t => t['asset-transfer-transaction'], text = t => Buffer.from(t.note ?? '', 'base64').toString()
  const made = all.filter(t => t.sender === issuer && t['created-asset-index']).map(t => { const [, , , , sign, copy] = text(t).split(':'); return { asset: t['created-asset-index'], sign, copy: Number(copy), name: copyName(sign, Number(copy)) } })
  const sales = all.filter(t => t['payment-transaction']?.receiver === TEAM).map(t => {
    const group = t.group ? all.filter(x => x.group === t.group) : [t], sent = group.find(x => x.sender === issuer && move(x)?.amount === 1)
    return { id: t.id, buyer: t.sender, paid: BigInt(t['payment-transaction'].amount), copy: made.find(m => m.asset === move(sent ?? {})?.['asset-id']) ?? null, to: move(sent ?? {})?.receiver, parts: group.length, fees: group.filter(x => x.sender === t.sender).reduce((n, x) => n + BigInt(x.fee), 0n), round: t['confirmed-round'] }
  })
  return { made, sales, sentByIssuer: all.filter(t => t.sender === issuer && move(t)?.amount === 1).length }
}
const salesOf = async who => (await chainSays()).sales.filter(s => s.buyer === who.address)
/** What this person must have now, by what the chain shows of their purchases. */
const mustHave = async who => had[who.name] - (await salesOf(who)).reduce((n, s) => n + s.paid + s.fees, 0n)
/** One sale for this name, paid once, and the money is right to the last microALGO. */
async function paidOnce(step, who, name) {
  const mine = (await salesOf(who)).filter(s => s.copy?.name === name)
  step.check(`${who.name} paid ${money} ALGO once for ${name}, and has it`, mine.length === 1 && mine[0].paid === PRICE && mine[0].to === who.address && mine[0].parts === 3 && await chain.holds(who.address, mine[0].copy.asset) === 1n, mine.map(s => s.id).join())
  step.small(`${who.name}’s balance is right to the last microALGO`, await chain.algo(who.address) === await mustHave(who), `${coins(await chain.algo(who.address))} ALGO`)
  step.txn(`${name}: the payment`, mine[0].id)
  return mine[0]
}
/** What this person's page may never have: an error of its own, or a question to somebody unknown. */
const HOSTS = /^(pact\.fi|api\.nf\.domains|www\.youtube\.com|i\.ytimg\.com|mainnet-(api|idx)\.algonode\.cloud|wc\.perawallet\.app|config\.perawallet\.app)$/

/* ---------------- the steps ---------------- */

const STEPS = [
  [1, 'Somebody looks around', 'A visitor without a wallet opens the gallery and one of the artworks. Everything can be seen: the price, how many are left, and what one gets.', async step => {
    const who = people.stranger, page = await who.goTo('#/community/gallery/zodiac-starprints'), links = page.getByRole('link', { name: /^Buy a copy/ })
    await links.nth(11).waitFor()
    step.check(`Each of the twelve artworks in the gallery has its button “Buy a copy · ${money} ALGO”`, await links.count() === 12 && (await links.allInnerTexts()).every(t => t.toLowerCase().includes(`${money} algo`)))
    await step.picture(page.locator('.gal-grid').first(), 'The gallery, with a button below each artwork')
    await page.getByRole('link', { name: /Buy a copy.*The Pathfinder/ }).click()
    const panel = page.locator('.zsale__panel')
    await until('the price and the numbers', async () => /100 of 100 left/i.test(await words(panel)))
    step.check('The page says the price, that all 100 copies are left, and that each wallet can have one of each sign', new RegExp(`${money} TestNet ALGO.*one of each sign`, 'is').test(await words(panel)))
    step.check('It says that nothing is sold yet: 0 of 1,200', (await words(page.locator('.zs-progress'))).includes('0 of 1,200 sold, 1,200 left'))
    step.check('Nobody’s wallet is asked for anything', who.asked === 0)
    await step.picture(page.locator('.zsale'), 'The page of an artwork, for a visitor without a wallet')
  }],
  [2, 'Ana buys the first one', `Ana connects a wallet, presses “Buy a copy”, sees every cost, and approves once. In that one step ${money} ALGO go to the team’s wallet and the NFT comes to Ana.`, async step => {
    const { Ana } = people, name = copyName('aries', 1), before = await chain.algo(TEAM), { page, panel } = await toSale(Ana, 'aries'), signedBefore = Ana.signed.length
    await askFor(panel)
    const costs = await words(panel)
    step.check('Before the wallet is asked, the page names the price, who gets it, the network’s fees and what is held back', has(costs, `${money} TestNet ALGO`, TEAM, '0.002 TestNet ALGO', '0.1 TestNet ALGO', name))
    step.check('It says whom the NFT names as the artist', costs.includes(`“${terms.credit}”`), terms.credit)
    await step.picture(panel, 'Every cost, before the wallet is asked')
    await payFor(Ana, panel, name, wallet => step.picture(wallet, 'What the wallet is asked, once. (A stand-in for a wallet app: Pera will show the same in its own way)'))
    await step.picture(panel, `${name} is Ana’s`)
    const [group] = Ana.signed.slice(signedBefore)
    step.check('Ana’s wallet was asked for exactly one approval, of two steps that belong together', Ana.signed.length === signedBefore + 1 && group.length === 2 && group[0].amount === 0n && group[1].amount === PRICE && group[1].to === TEAM)
    step.check(`The team’s wallet has exactly ${money} ALGO more`, await chain.algo(TEAM) - before === PRICE, `${coins(before)} → ${coins(await chain.algo(TEAM))} ALGO`)
    const sale = await paidOnce(step, Ana, name), asset = await chain.asset(sale.copy.asset), [offer] = await offersOf(Ana, 'aries')
    step.check('The NFT is one of one, and nobody can freeze it or take it back', asset.total === 1n && Number(asset.decimals) === 0 && !asset.freeze && !asset.clawback && !asset.reserve && !asset.defaultFrozen)
    step.small('Its name, unit, maker and address are as promised', asset.name === name && asset.unitName === 'ZODIAC' && String(asset.creator) === issuer && asset.url === `${site.origin}/api/zodiac-meta/1#arc3` && String(asset.manager) !== issuer, `${asset.name}, ${asset.unitName}, ${asset.url}`)
    const said = await api('/api/zodiac-meta/1'), picture = Buffer.from(await (await fetch(said.properties.image_https)).arrayBuffer())   // (nothing outside is asked: the same picture on the site)
    step.check(`What the NFT says of itself is what Mark approved: copy 1 of 100, art by ${terms.credit}, the copyright stays with the artist`, said.description.includes(`copy 1 of 100. Art by ${terms.credit}. `) && said.description.endsWith('the copyright in the artwork stays with the artist.') && said.properties.traits.Artist === terms.credit, said.description)
    step.small('Word for word as the server’s own function makes it, and its picture has the fingerprint that it names', JSON.stringify(said) === JSON.stringify(copyMetadata({ network: 'testnet', sign: 'aries', copy_number: 1, traits: { title: ARTWORKS.aries.title, supply: terms.supply, artist: terms.credit } }, site.origin)) && said.image_integrity === `sha256-${createHash('sha256').update(picture).digest('base64')}`)
    step.small('The picture is named by its address on IPFS, and that is worked out from the very same file', cidsOf(picture).includes(said.image.replace('ipfs://', '')), said.image)
    step.small('The database has written it down as sold, in the round of the chain', offer.status === 'sold' && Number(offer.sold_round) === sale.round && Number(offer.price_micro) === Number(PRICE))
    await until('the new numbers on the page', async () => (await words(page.locator('.zs-progress'))).includes('1 of 1,200 sold, 1,199 left'))
    step.check('The page counts it: 1 of 1,200 sold', true)
  }],
  [3, 'One of each sign per wallet', 'Ana tries to buy a second Aries: on the page, past the page straight at the server, in a second tab, and after giving the first one to Ben. Ben, who now has Ana’s, can still buy another one.', async step => {
    const { Ana, Ben } = people, first = (await chainSays()).made.find(m => m.name === copyName('aries', 1)), { page, panel } = await toSale(Ana, 'aries')
    await panel.getByText('This wallet has bought its copy of this artwork').waitFor()
    step.check('The page shows Ana’s copy instead of a button', await buyButton(panel).count() === 0)
    await step.picture(page.locator('.zsale'), 'Ana’s own copy, and no button to buy another')
    const no = async () => { const [status, said] = await Ana.past({ sign: 'aries', quantum: false }); return status === 409 && said.error === 'already_yours' }
    step.check('Asked past the page, the server refuses too', await no())
    const tab = await Ana.context.newPage(); await tab.goto(`${site.origin}/#/zodiac/aries`); await tab.getByText('This wallet has bought its copy of this artwork').waitFor()
    step.check('A second tab says the same', await buyButton(tab.locator('.zsale__panel')).count() === 0); await tab.close()
    const from = who => ({ addr: who.address })
    await chain.give(from(Ben), Ben.address, first.asset, 0); step.txn('Ana gives the first one to Ben', await chain.give(from(Ana), Ben.address, first.asset, 1)); had.Ben -= FEE; had.Ana -= FEE   // (sent from their wallets, not by the site)
    step.check('After giving it away, Ana still can’t buy a second one', await no())
    await buy(Ben, 'aries', copyName('aries', 2))
    await paidOnce(step, Ben, copyName('aries', 2))
    step.check('Ben has two now: the one from Ana, and the one just bought', await chain.holds(Ben.address, first.asset) === 1n)
  }],
  [4, 'Things go wrong at the worst moments', 'The server is switched off without warning at three bad moments, and twice Ana closes the window right after approving. Nobody may pay twice, or pay and get nothing.', async step => {
    const { Ana } = people
    // the server dies while the copy is being made
    let { page, panel } = await toSale(Ana, 'taurus'), name = copyName('taurus', 1)
    gateway.hooks.before = (sent, who) => { if (who === 'server' && sent[0].type === 'acfg') { gateway.hooks.before = null; void site.kill() } }
    await buyButton(panel).click(); await note(panel).waitFor()
    step.check('The server dies while the copy is being made: the page says that nothing was paid', /Nothing was paid\./.test(await words(note(panel))), await words(note(panel)))
    await step.picture(panel, 'The server has just died')
    await site.start(); await askFor(panel); await payFor(Ana, panel, name)
    step.check('Once it is back, the same copy is offered, and it was made only once', (await chainSays()).made.filter(m => m.sign === 'taurus').length === 1); await paidOnce(step, Ana, name)

    // the server dies when it has written the offer down, and before anybody hears of it
    ;({ page, panel } = await toSale(Ana, 'gemini')); name = copyName('gemini', 1)
    site.hooks.answer = async (_path, _asked, said) => { if (said?.offer?.signed) { site.hooks.answer = null; await site.kill(); return false } }
    await buyButton(panel).click(); await note(panel).waitFor(); await site.start()
    const [lost] = await offersOf(Ana, 'gemini'); await askFor(panel); await payFor(Ana, panel, name)
    step.check('The server dies after writing an offer down: the very same offer is given again', lost?.status === 'open' && (await offersOf(Ana, 'gemini')).length === 1); await paidOnce(step, Ana, name)

    // the server dies when the payment has just been sent
    ;({ page, panel } = await toSale(Ana, 'cancer')); name = copyName('cancer', 1)
    gateway.hooks.after = async (sent, who) => { if (who === 'page' && sent.some(t => t.type === 'pay')) { gateway.hooks.after = null; await site.kill() } }
    await askFor(panel); await payFor(Ana, panel, name)
    step.check('The server dies right after the payment: the page finds out from the network itself that the copy is Ana’s', (await offersOf(Ana, 'cancer'))[0].status === 'open')
    await step.picture(panel, 'The server is still off, and the page knows all the same')
    await paidOnce(step, Ana, name); await site.start(); await site.watch()
    step.check('Back again, its half-hourly check writes the sale down', (await offersOf(Ana, 'cancer'))[0].status === 'sold')

    // the window is closed when the payment has just left
    ;({ page, panel } = await toSale(Ana, 'leo')); name = copyName('leo', 1); await askFor(panel)
    let closed; const gone = new Promise(done => { closed = done })
    gateway.hooks.after = async (sent, who) => { if (who === 'page' && sent.some(t => t.type === 'pay')) { gateway.hooks.after = null; await Ana.leave(); closed() } }
    await Ana.approve(() => payButton(panel).click()).catch(() => {}); await gone
    await paidOnce(step, Ana, name); await site.watch()
    step.check('Ana closes the window right after paying: the copy is there, and its half-hourly check writes it down', (await offersOf(Ana, 'leo'))[0].status === 'sold')
    ;({ page, panel } = await toSale(Ana, 'leo')); await panel.getByText('This wallet has bought its copy of this artwork').waitFor()
    step.check('When Ana comes back, the page knows it', has(await words(panel), name))

    // the window is closed after approving, when nothing has left yet
    ;({ page, panel } = await toSale(Ana, 'virgo')); name = copyName('virgo', 1); await askFor(panel)
    const approvals = Ana.signed.length, left = new Promise(done => { closed = done })
    site.hooks.answer = async (_path, asked) => { if (asked?.ref && Ana.signed.length > approvals) { site.hooks.answer = null; await Ana.leave(); closed(); return false } }
    await Ana.approve(() => payButton(panel).click()).catch(() => {}); await left; await pause(500)
    step.check('Ana closes the window after approving, before anything was sent: nothing is paid', (await salesOf(Ana)).every(s => s.copy.sign !== 'virgo') && await chain.algo(Ana.address) === await mustHave(Ana))
    await buy(Ana, 'virgo', name); await paidOnce(step, Ana, name)
    step.check('No copy was made twice in all this', new Set((await chainSays()).made.map(m => m.name)).size === (await chainSays()).made.length)
  }],
  [5, 'The very last copy', 'To save time, 99 of the 100 Pisces were marked as sold in the test database beforehand. So one is left, and Ben and Cara press the button at the same moment. Both may look at it, but only one can have it: whoever pays first.', async step => {
    await presold('pisces', terms.supply - 1)
    const both = [people.Ben, people.Cara], name = copyName('pisces', terms.supply), views = []
    for (const who of both) views.push({ who, ...await toSale(who, 'pisces') })
    for (const { panel } of views) await until('one left', async () => /\b1 of 100 left/i.test(await words(panel)))
    await Promise.all(views.map(v => buyButton(v.panel).click()))
    for (const { panel } of views) await heading(panel, 'Check before you pay').waitFor()
    const [first, second] = views
    step.check(`Both are offered ${name}, and the page says that the first payment gets it`, (await Promise.all(views.map(({ panel }) => words(panel)))).every(w => has(w, name, 'The first payment for this copy gets it.')))
    await step.picture(first.panel, 'Both see the last copy, and that the first payment gets it')
    // Cara presses first, and while her wallet is still open Ben pays
    await second.who.approve(() => payButton(second.panel).click(), async () => { await payFor(first.who, first.panel, name); await paidOnce(step, first.who, name) }); await note(second.panel).waitFor()
    step.check(`${second.who.name} approves a moment later: the network refuses it, and the page says that somebody else was faster and that nothing was paid`, has(await words(note(second.panel)), `Somebody else was faster and has just bought ${name}.`, 'Nothing was paid.'), await words(note(second.panel)))
    await second.panel.getByText('All 100 copies of this artwork are sold').waitFor(); const other = second
    await step.picture(second.panel, `${second.who.name} was a moment too late, and has paid nothing`)
    step.check(`Then it is sold out, and ${other.who.name} has paid nothing for it`, (await salesOf(other.who)).every(s => s.copy.sign !== 'pisces') && await chain.algo(other.who.address) === await mustHave(other.who))
    step.check('The server says so as well', JSON.stringify(await other.who.past({ sign: 'pisces' })) === '[409,{"error":"sold_out"}]')
    const page = await people.stranger.goTo('#/zodiac/pisces'); await page.locator('.zs-signs a[aria-current]').getByText('Sold out').waitFor()
    step.check('Every other visitor sees “Sold out”', /All 100 copies of this artwork are sold/.test(await words(page.locator('.zsale__panel')))); await step.picture(page.locator('.zsale'), 'What everybody sees afterwards')
  }],
  [6, 'Too late, too little, paused, or refused', 'Ben waits too long in the wallet. Dora has a little too little ALGO. The sale is paused while Cara is on the page. And Cara’s wallet says no.', async step => {
    const { Ben, Cara, Dora } = people
    // the offer runs out while the wallet is open
    let { panel } = await toSale(Ben, 'libra'); await askFor(panel); const [old] = await offersOf(Ben, 'libra')
    await Ben.approve(() => payButton(panel).click(), () => chain.until(Number(old.last_valid) + 1)); await note(panel).waitFor()
    step.check('Ben approves only after ten minutes: nothing is sent, and the page says that nothing was paid', /took too long.*Nothing was paid\./.test(await words(note(panel))) && !(await salesOf(Ben)).some(s => s.copy.sign === 'libra'), await words(note(panel)))
    await step.picture(panel, 'Too late: nothing was sent')
    const refused = await network.algod.sendRawTransaction([...Ben.approved, new Uint8Array(old.signed)]).do().then(() => null, e => String(e.response?.body?.message ?? e.message))
    step.small('Even somebody who had kept that approval couldn’t use it: the network refuses it', /txn dead/.test(refused ?? ''), refused)
    await payFor(Ben, panel, copyName('libra', 1)); await paidOnce(step, Ben, copyName('libra', 1))
    // too little
    ;({ panel } = await toSale(Dora, 'libra')); await panel.getByText(/Not enough TestNet ALGO/).waitFor()
    step.check('Dora has 20.1 ALGO, and a copy takes a little more: the page says how much, and the button can’t be pressed', await buyButton(panel).isDisabled(), await words(note(panel))); await step.picture(panel, 'Dora’s wallet has too little')
    step.check('The server refuses Dora too, and makes no copy for it', JSON.stringify(await Dora.past({ sign: 'libra' })) === '[402,{"error":"not_enough_funds"}]' && !(await chainSays()).made.some(m => m.sign === 'libra' && m.copy > 1))
    // paused
    const pausing = on => promisify(execFile)(process.execPath, ['scripts/starprint-pause.mjs', on, '--zodiac'], { cwd: root, env: { PATH: process.env.PATH, DATABASE_URL: database.url } })
    ;({ panel } = await toSale(Cara, 'scorpio')); await pausing('on'); await buyButton(panel).click(); await panel.getByText(/The sale isn’t open right now/).first().waitFor(); await note(panel).waitFor()
    step.check('The sale is paused while Cara is on the page: the next press says so, and nothing is paid', /Nothing was paid\./.test(await words(panel)) && (await offersOf(Cara, 'scorpio')).length === 0); await step.picture(panel, 'Paused')
    await pausing('off'); await until('the button again', () => buyButton(panel).count(), 30_000)
    // the wallet says no
    await askFor(panel); await Cara.approve(() => payButton(panel).click(), null, '#no'); await note(panel).waitFor()
    step.check('The sale goes on, and Cara’s wallet says no: nothing is sent, and the page says so', /cancelled in your wallet.*Nothing was paid\./.test(await words(note(panel))) && !(await salesOf(Cara)).some(s => s.copy.sign === 'scorpio'), await words(note(panel)))
  }],
  [7, 'A quantum account buys', 'Eve’s account is one of Pera’s new quantum accounts. The network charges those three times the usual fee.', async step => {
    const { Eve } = people, { panel } = await toSale(Eve, 'aquarius'); await askFor(panel)
    step.check('The page names the higher fee before Eve pays, and why', /0\.006 TestNet ALGO.*quantum account/is.test(await words(panel))); await step.picture(panel, 'The costs for a quantum account')
    await payFor(Eve, panel, copyName('aquarius', 1))
    const sale = await paidOnce(step, Eve, copyName('aquarius', 1)); step.small('Its fees on the chain', sale.fees === 6n * FEE, `${coins(sale.fees)} ALGO`)
  }],
  [8, 'The books at the end', 'All of it is added up from the blockchain itself, and compared with what the site has written down.', async step => {
    for (const p of Object.values(people)) await p.leave()
    const open = (await rows("SELECT max(last_valid) AS last FROM zodiac_offers WHERE status = 'open'"))[0].last
    if (open) await chain.until(Number(open) + 12)
    await site.watch()
    const { made, sales, sentByIssuer } = await chainSays(), books = await rows("SELECT o.*, m.sign, m.copy_number, m.asset_id FROM zodiac_offers o JOIN zodiac_mints m ON m.serial = o.serial WHERE o.sold_round IS DISTINCT FROM 1"), sold = books.filter(o => o.status === 'sold')
    step.check(`${sales.length} ${sales.length === 1 ? 'copy was' : 'copies were'} sold here, each for exactly ${money} ALGO, and each buyer got theirs in the same step`, sales.length > 0 && sales.every(s => s.paid === PRICE && s.copy && s.to === s.buyer && s.parts === 3))
    step.check(`The team’s wallet has exactly ${coins(PRICE * BigInt(sales.length))} ALGO`, await chain.algo(TEAM) === PRICE * BigInt(sales.length))
    step.check('What the site has written down is what the chain shows, sale by sale', sold.length === sales.length && sales.every(s => sold.some(o => Number(o.asset_id) === s.copy.asset && o.wallet_address === s.buyer && Number(o.sold_round) === s.round)))
    step.check('No offer is left open that could still go through', books.every(o => o.status !== 'open'), `${books.length} offers: ${sold.length} sold, ${books.length - sold.length} over`)
    for (const who of Object.values(people)) if (who.address) step.small(`${who.name}’s ALGO is right to the last microALGO`, await chain.algo(who.address) === await mustHave(who), `${coins(await chain.algo(who.address))} ALGO`)
    step.check(`The minting wallet made ${made.length} and sent ${sentByIssuer}: that cost it ${coins(FEE * BigInt(made.length + sentByIssuer))} ALGO in fees, and ${coins(HELD * BigInt(made.length))} ALGO stay locked in it`, await chain.algo(issuer) === had.issuer - FEE * BigInt(made.length + sentByIssuer) && Number((await network.algod.accountInformation(issuer).do()).minBalance) === Number(HELD) * (made.length + 1))
    const unsold = made.filter(m => !sales.some(s => s.copy.asset === m.asset)), kept = await Promise.all(unsold.map(m => chain.holds(issuer, m.asset)))
    step.check('Copies that were made and not bought wait in the minting wallet for the next buyer', kept.every(n => n === 1n), unsold.map(m => m.name).join(', ') || 'none')
    for (const p of Object.values(people)) { step.small(`No error in ${p.name}’s browser`, p.errors.length === 0, p.errors.join('; ')); const odd = [...p.refused].filter(h => !HOSTS.test(h)); step.small(`${p.name}’s page asked nobody unknown`, !odd.length, odd.join(', ')) }
  }],
]
/** Marks copies as sold in the database alone (round 1, yesterday), so that few are left: nobody bought these, and the chain knows nothing of them. */
async function presold(sign, count) {
  const id = text => algosdk.encodeAddress(createHash('sha256').update(text).digest()).slice(0, 52)
  for (let n = 1; n <= count; n++) {
    const ref = createHash('sha256').update(`presold ${sign} ${n}`).digest('hex').slice(0, 24), wallet = algosdk.encodeAddress(createHash('sha256').update(`${ref} wallet`).digest())
    const [{ serial }] = await rows(`INSERT INTO zodiac_mints (network, companion_id, wallet_address, mint_ref, status, traits, sign, copy_number, asset_id, confirmed_round) VALUES ('testnet', $1, $2, $3, 'confirmed', '{}', $4, $5, $6, 1) RETURNING serial`,
      `${ref.slice(0, 8)}-${ref.slice(8, 12)}-4${ref.slice(12, 15)}-8${ref.slice(15, 18)}-${ref.slice(0, 12)}`, wallet, ref, sign, n, 9_000_000_000 + n)
    await rows(`INSERT INTO zodiac_offers (ref, network, serial, wallet_address, price_micro, price_receiver, fee_micro, first_valid, last_valid, pay_txid, send_txid, signed, status, sold_round, sold_at)
      VALUES ($1, 'testnet', $2, $3, $4, $5, 1000, 1, 2, $6, $7, '', 'sold', 1, now() - interval '1 day')`, ref, serial, wallet, Number(PRICE), TEAM, id(`${ref} pay`), id(`${ref} send`))
    await rows('UPDATE zodiac_mints SET offer_ref = $1 WHERE serial = $2', ref, serial)
  }
}

/* ---------------- the run ---------------- */

mkdirSync(out, { recursive: true })
const results = { ok: false, partial: !!only, date: new Date().toISOString(), seconds: 0, revision: revision(root), software: {}, error: null, steps: [] }
try {
  await start(results.software)
  for (const [id, title, about, run] of STEPS) {
    if (only && !only.includes(id)) continue
    const step = new Step(id, title, about), begun = Date.now(); results.steps.push(step)
    say(`Step ${id}. ${title}`)
    try { await run(step); step.ok = true } catch (e) {
      step.error = e instanceof Wrong ? e.message : String(e.stack ?? e).split('\n').slice(0, 6).join('\n'); say(`    FAILED: ${step.error}`)
      for (const p of Object.values(people)) if (p.page && !p.page.isClosed()) await step.picture(p.page, `${p.name}’s window when it went wrong`).catch(() => {})
    }
    step.seconds = (Date.now() - begun) / 1000
    gateway.hooks.before = gateway.hooks.after = site.hooks.answer = null
    if (!step.ok) break                                                 // what follows builds on it
  }
  results.ok = results.steps.every(s => s.ok)
} catch (e) { results.error = String(e?.stack ?? e).slice(0, 2000); say(`FAILED: ${results.error}`) }
results.seconds = (Date.now() - started) / 1000
writeReport(out, results)
if (site) writeFileSync(join(out, 'server.log'), site.log.join('') || 'The server had nothing to say.\n')
await stopAll()
say(`\n${results.ok ? 'EVERYTHING WORKED' : 'FAILED'}: ${results.steps.filter(s => s.ok).length} of ${only?.length ?? STEPS.length} steps, ${results.seconds.toFixed(0)} s. The report: ${join(out, 'report.html')}`)
process.exit(results.ok ? 0 : 1)
