/* The Holo Studio (src/holo/HoloStudio.tsx) in real Chrome, with the site's own card renderer, artworks, signature and
   lettering. The page calls no server: a look stays in this browser.
   Run: node tests/holo-studio.browser.mjs (or npm run test:browser -- holo-studio; SHOTS=<folder> saves screenshots;
   ONLY=<word> runs the checks whose name has it).
   Covers: the sliders, the glows and the starting look reach the card, with its second layer of sparkles; the first glow turns
   the pulse on and says so; the lettering is the card's own; the look being tried is kept for each
   artwork, checked when it is read and never sent; everything by keyboard, by touch, at 320 pixels and with less
   motion; pause and the large view; another collection, by its catalog alone; and what is shown where a file is missing.
   Every other address is refused. */
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const { build } = require('esbuild')
const { chromium } = require('playwright')
const axePath = require.resolve('axe-core/axe.min.js')
const root = fileURLToPath(new URL('..', import.meta.url))
const origin = 'https://holo.test'
const CATALOG = JSON.parse(readFileSync(join(root, 'public/holo/zodiac-starprints/catalog.json'), 'utf8'))
const { artworks } = CATALOG, [first, second] = artworks
const NO_SKY = { nebula: 0, currents: 0, starlight: 0, aurora: 0, stardust: 0, comets: 0 }
const START = { foil: 66, sparkle: 200, pulse: 0, tilt: 6, ...NO_SKY, glows: [] }
const seedOf = a => Number.parseInt(a.masterSha256.slice(0, 8), 16)
/** The list of what is on the cards, as the page has it built in: with second seeds of the test's own, and another line for the third. */
const LISTED = JSON.parse(readFileSync(join(root, 'src/holo/artworks.json'), 'utf8')).map((a, i) => ({ ...a, seed2: 5000 + i, ...(i === 2 && { cardLine: 'Another line' }) }))
const shots = process.env.SHOTS
if (shots) mkdirSync(shots, { recursive: true })

async function bundle(catalogs, more = []) {
  const made = await build({
    stdin: { contents: `import { createRoot } from 'react-dom/client'; import { HoloStudio } from './src/holo/HoloStudio'
      window.root = createRoot(document.getElementById('root')); window.root.render(<HoloStudio />)`, resolveDir: root, loader: 'tsx', sourcefile: 'holo-entry.tsx' },
    bundle: true, write: false, format: 'esm', target: 'es2022', jsx: 'automatic', outdir: 'out', splitting: true,
    loader: { '.css': 'css', '.webp': 'file', '.png': 'file', '.woff2': 'file' },
    plugins: [{ name: 'stand-ins', setup(b) {
      b.onLoad({ filter: /holo\/artworks\.json$/ }, () => ({ contents: JSON.stringify([...LISTED, ...more]), loader: 'json' }))
      if (catalogs) b.onLoad({ filter: /src\/config\.ts$/ }, ({ path }) => {
        const contents = readFileSync(path, 'utf8').replace(/HOLO_CATALOGS = \[.*\]/, `HOLO_CATALOGS = ${JSON.stringify(catalogs)}`)
        assert.ok(contents.includes(catalogs[1]))
        return { contents, loader: 'ts' }
      })
    } }],
    define: { 'import.meta.env': JSON.stringify({ DEV: false, PROD: true, MODE: 'production' }) },
  })
  return new Map(made.outputFiles.map(f => ['/' + f.path.split('/out/').pop(), f.contents]))
}
const SECOND = '/holo/another/catalog.json'
const BUILDS = { one: await bundle(), two: await bundle(['/holo/zodiac-starprints/catalog.json', SECOND], [{ id: 'one-more', title: 'One More', artist: 'Another Artist', cardLine: 'Another line', seed: 77, seed2: 78 }]) }
const siteCss = await build({ entryPoints: [`${root}/src/styles.css`], bundle: true, external: ['/assets/*', '/fonts/*'], write: false, loader: { '.woff2': 'empty', '.webp': 'empty', '.png': 'empty', '.svg': 'empty' }, outdir: 'out' })
const CSS = Buffer.from(siteCss.outputFiles.find(f => f.path.endsWith('.css')).contents)
const TYPES = { '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.ttf': 'font/ttf' }

const browser = await chromium.launch({
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
  args: ['--proxy-server=direct://', '--host-resolver-rules=MAP * ~NOTFOUND'],
})
/** The Studio. kept: what the browser has in its storage; files(path): an answer of the test's own for a file, or nothing. */
async function open({ which = 'one', kept = {}, files = () => null, viewport = { width: 1280, height: 860 }, reduced = false, ready = true, ...options } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: reduced ? 'reduce' : 'no-preference', ...options })
  const html = '<!doctype html><html lang="en"><head><title>Holo</title><meta name="viewport" content="width=device-width"><link rel="stylesheet" href="/site.css"><link rel="stylesheet" href="/stdin.css"></head><body><header id="site-header"><a href="#x">Site</a></header><main class="wrap main"><div id="root"></div></main><script type="module" src="/stdin.js"></script></body></html>'
  await context.addInitScript(kept => {
    window.__layers = []   // every galaxy the renderer asks for, by seed, and how strongly each was last drawn
    let make; Object.defineProperty(window, 'CozmcGalaxy', { configurable: true, get: () => make, set(real) {
      make = make ? real : seed => { const g = real(seed), layer = { seed, stars: null, foil: null }; window.__layers.push(layer); return { draw(c, o) { layer.stars = o.stars; layer.foil = o.foil; g.draw(c, o) }, destroy() { layer.gone = true; g.destroy() } } }
    } })
    if (sessionStorage.getItem('seeded')) return
    sessionStorage.setItem('seeded', '1')
    for (const [k, v] of Object.entries(kept)) localStorage.setItem(k, v)
  }, kept)
  const refused = [], asked = [], errors = [], got = []
  await context.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url())
    if (url.origin !== origin) { refused.push(url.href); return route.abort() }
    got.push(`${req.method()} ${url.pathname}${url.search}`)
    if (url.pathname === '/') return route.fulfill({ contentType: 'text/html', body: html })
    if (url.pathname === '/site.css') return route.fulfill({ contentType: 'text/css', body: CSS })
    const own = BUILDS[which].get(url.pathname)
    if (own) return route.fulfill({ contentType: TYPES[extname(url.pathname)], body: Buffer.from(own) })
    if (url.pathname.startsWith('/api/')) {
      asked.push([req.method(), url.pathname, req.postData()])
      return route.fulfill({ status: 404, json: { error: 'disabled' } })
    }
    const answer = files(url.pathname)
    if (answer) return answer === 'missing' ? route.abort() : route.fulfill(answer)
    const file = join(root, 'public', url.pathname)
    return existsSync(file) ? route.fulfill({ contentType: TYPES[extname(file)], body: readFileSync(file) }) : route.fulfill({ status: 404, body: '' })
  })
  const page = await context.newPage()
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(origin + '/#/holo-studio')
  if (ready) await figure(page).waitFor({ timeout: 45_000 })
  return { page, context, asked, got, errors, refused, async close() { assert.deepEqual([errors, refused], [[], []], 'no page error, and nothing else asked for'); await context.close() } }
}
const figure = page => page.locator('figure[data-holo-status="holo"]')
const card = page => page.locator('.holo-studio__stage cozmc-card')
/** What is on the card. While a glow is changed its glows are a layer over it (LiveGlows), read here the same way. */
const settings = async page => { const [it, live] = await Promise.all([page.locator('.holo-studio__card').evaluate(e => { const l = e.querySelector('.holo-studio__live'); return l && [...l.children].map(g => ({ x: parseFloat(g.style.left) / 100, y: parseFloat(g.style.top) / 100, radius: Math.round(parseFloat(g.style.width) * 50) / 10000, color: g.style.getPropertyValue('--glow') })) }), onCard(page)].reverse()); return live ? { ...it, points: live, paused: false } : it }
const onCard = page => card(page).evaluate(c => { const { foil, stars, pulse, tilt, points, paused, nebula, twinkle, energy, flow, character, collection, seed } = c.settings; return { foil, stars, pulse, tilt, points, paused, sky: nebula + twinkle + energy + flow, character, collection, seed } })
const slider = (page, name) => page.getByRole('slider', { name })
const tab = (page, name) => page.getByRole('tab', { name })
const button = (page, name) => page.getByRole('button', { name, exact: true })
const marks = page => page.getByRole('button', { name: /^Glow \d/ })
const status = page => page.locator('.holo-page__status')
const kept = page => page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('cozmc-holo'))))
const design = async (page, id = first.id) => JSON.parse((await kept(page))[`cozmc-holo-design:${id}`] ?? 'null')
/** The layers of the card on the stage, as last drawn: [seed, sparkle, foil]. */
const layers = page => page.evaluate(() => window.__layers.filter(l => !l.gone).map(l => [l.seed, l.stars, l.foil]))
/** The card's own pixels, to see whether something about it changed. */
const pixels = page => card(page).evaluate(c => c._canvas.toDataURL().length + ':' + c._canvas.toDataURL().slice(-4000))
const pause = ms => new Promise(done => setTimeout(done, ms))
async function soon(test, ms = 8000) {
  for (const t0 = Date.now(); Date.now() - t0 < ms; await pause(80)) if (await test()) return
  assert.fail(`never came true: ${test}`)
}
const shot = async (page, name, fullPage = true) => { if (shots) await page.screenshot({ path: `${shots}/holo-studio-${name}.png`, fullPage }) }

const results = []
async function check(name, fn) {
  if (process.env.ONLY && !name.includes(process.env.ONLY)) return
  try { await fn(); results.push(true); console.log(`ok   ${name}`) }
  catch (e) { results.push(false); console.log(`FAIL ${name}\n     ${String(e?.stack ?? e).split('\n').slice(0, 14).join('\n     ')}`) }
}

/* ---------------- the design and the card ---------------- */

await check('the Studio opens on the starting look, under its own title, in its own words, and leaves out what isn’t the visitor’s to change', async () => {
  const s = await open(), { page } = s
  assert.equal(await page.title(), 'Holo Studio | COZMC')
  assert.deepEqual(await settings(page), { foil: 66, stars: 100, pulse: 0, tilt: 6, points: [], paused: false, sky: 0, character: first.title, collection: 'Zodiac - Starprints', seed: seedOf(first) })
  assert.deepEqual(await page.getByRole('slider').evaluateAll(all => all.map(e => [e.getAttribute('aria-label'), e.min, e.max, e.value, e.getAttribute('aria-valuetext')])),
    [['Foil intensity', '0', '100', '66', '66%'], ['Foil sparkle', '0', '200', '200', '200%'], ['Portrait pulse', '0', '100', '0', '0%'], ['Tilt range', '0', '18', '6', '6°']])
  assert.equal(await page.locator('.holo-studio input:not([type=range]), .holo-studio textarea').count(), 0, 'nothing to type or upload')
  assert.doesNotMatch(await page.locator('.holo-studio').innerText(), /upload|signature|export|preset/i)
  assert.match(await page.locator('.holo-studio__head').innerText(), /holo studio\s+try a holo look for free\. no wallet needed\./i)
  assert.match(await page.locator('.holo-studio__intro').innerText(), /^Your look\s+Change it as you like\. It stays in this browser\.$/i)
  await shot(page, '1280')
  await s.close()
})
await check('each slider changes the card at once; sparkle over 100 is a second layer with the artwork’s own seed for it, and none up to 100', async () => {
  const s = await open(), { page } = s
  await soon(async () => JSON.stringify(await layers(page)) === JSON.stringify([[seedOf(first), 1, .66], [5000, 1, 0]]))
  await slider(page, 'Foil sparkle').fill('150')
  await slider(page, 'Foil intensity').fill('10')
  await slider(page, 'Portrait pulse').fill('30')
  await slider(page, 'Tilt range').fill('18')
  const now = await settings(page)
  assert.deepEqual([now.foil, now.stars, now.pulse, now.tilt], [10, 100, 30, 18])
  await soon(async () => JSON.stringify(await layers(page)) === JSON.stringify([[seedOf(first), 1, .1], [5000, .5, 0]]))
  assert.equal(await page.locator('.holo-studio__sliders output').first().innerText(), '10%')
  await slider(page, 'Foil sparkle').fill('80')
  await button(page, 'Pause the card').click()
  await page.evaluate(() => { for (const l of window.__layers) l.stars = l.foil = null })
  await slider(page, 'Foil intensity').fill('11')
  assert.deepEqual(await layers(page), [[seedOf(first), .8, .11], [5000, null, null]], 'the second layer isn’t drawn')
  await s.close()
})
await check('the words on a card and both its seeds are those of the list, and every artwork starts from the same look', async () => {
  const s = await open(), { page } = s, third = artworks[2]
  assert.deepEqual((await layers(page)).map(l => l[0]), [seedOf(first), 5000])
  await page.selectOption('#holo-page-artwork', third.id)
  await soon(async () => await card(page).count() && (await settings(page)).character === third.title)
  const now = await settings(page)
  assert.deepEqual([now.foil, now.stars, now.pulse, now.tilt, now.points.length, now.collection, now.seed], [66, 100, 0, 6, 0, 'Another line', seedOf(third)])
  await soon(async () => JSON.stringify((await layers(page)).map(l => l[0])) === JSON.stringify([seedOf(third), 5002]))
  await s.close()
})
await check('the lettering is the card’s own file, on this page only; without it the preview goes on in the browser’s own letters', async () => {
  const letters = () => [...document.fonts].filter(f => f.family.replace(/"/g, '') === 'Georgia').map(f => f.status)
  const s = await open(), none = await open({ files: path => path.endsWith('.ttf') ? 'missing' : null })
  assert.deepEqual([await s.page.evaluate(letters), await none.page.evaluate(letters)], [['loaded'], []])
  await s.page.evaluate(() => window.root.unmount())
  await soon(async () => !(await s.page.evaluate(letters)).length)
  await none.close(); await s.close()
})

/* ---------------- glows ---------------- */

await check('glows by mouse: tap to add, choose, colour, size, drag, remove, undo, clear; they are on the card at once', async () => {
  const s = await open(), { page } = s
  await tab(page, 'Glows').click()
  const map = page.locator('.holo-studio__map'), img = map.locator('img')
  await img.evaluate(i => i.decode())
  assert.equal(await img.getAttribute('alt'), first.image.alt)
  await map.scrollIntoViewIfNeeded()
  const { width, height } = await map.boundingBox()
  await map.click({ position: { x: width * .25, y: height * .5 } })
  const [one] = (await settings(page)).points
  assert.ok(Math.abs(one.x - .25) < .005 && Math.abs(one.y - .5) < .005, JSON.stringify(one))
  assert.deepEqual([one.color, one.radius], ['#149aff', .05])
  // glows light only with the pulse: the first one turns it on, and that is said
  await page.getByText('Glows light with the portrait pulse, so the pulse was set to 60%.').waitFor()
  assert.equal((await settings(page)).pulse, 60)
  await button(page, 'Undo').click()
  assert.deepEqual([(await settings(page)).points, (await settings(page)).pulse], [[], 0], 'and Undo takes both back')
  await map.click({ position: { x: width * .25, y: height * .5 } })
  await tab(page, 'Effects').click(); await slider(page, 'Portrait pulse').fill('0')
  await page.getByText('Glows breathe with the portrait pulse, and that is off, so they can’t be seen.').waitFor()
  await button(page, 'Turn the pulse on').click()
  assert.equal((await settings(page)).pulse, 60)
  await tab(page, 'Glows (1)').click(); await marks(page).nth(0).click()
  assert.equal(await page.getByText('that is off').count(), 0)
  // the glow just added is the chosen one
  await page.getByLabel('Color of glow 1').fill('#ff8800')
  await slider(page, 'Size of glow 1').fill('12')
  assert.deepEqual((await settings(page)).points.map(p => [p.color, p.radius]), [['#ff8800', .12]])
  await map.click({ position: { x: width * .75, y: height * .5 } })
  assert.deepEqual((await settings(page)).points[1].color, '#ff8800', 'the next one starts like the last')
  await tab(page, 'Glows (2)').waitFor()
  // choosing one changes nothing by itself
  await marks(page).nth(0).click()
  assert.equal((await settings(page)).points.length, 2)
  assert.equal(await marks(page).nth(0).getAttribute('aria-pressed'), 'true')
  // dragged: one step for Undo, however many moves
  const from = await marks(page).nth(0).boundingBox()
  await page.mouse.move(from.x + 16, from.y + 16); await page.mouse.down()
  for (let i = 1; i <= 5; i++) await page.mouse.move(from.x + 16 + i * 10, from.y + 16 - i * 8)
  await page.mouse.up()
  let points = (await settings(page)).points
  assert.equal(points.length, 2, 'letting go adds none')
  assert.ok(Math.abs(points[0].x - (.25 + 50 / width)) < .01 && Math.abs(points[0].y - (.5 - 40 / height)) < .01, JSON.stringify(points[0]))
  await shot(page, '1280-glows')
  // dragged once more: a step of its own
  await page.mouse.move(from.x + 66, from.y - 24); await page.mouse.down(); await page.mouse.move(from.x + 96, from.y + 6, { steps: 4 }); await page.mouse.up()
  assert.ok((await settings(page)).points[0].x > points[0].x + .05)
  await button(page, 'Undo').click()
  assert.deepEqual((await settings(page)).points[0], points[0], 'only the last drag is taken back')
  await button(page, 'Undo').click()
  points = (await settings(page)).points
  assert.ok(Math.abs(points[0].x - .25) < .005)
  await marks(page).nth(1).click()
  await button(page, 'Remove').click()
  assert.deepEqual((await settings(page)).points.map(p => p.radius), [.12])
  await button(page, 'Undo').click()
  assert.equal((await settings(page)).points.length, 2)
  await button(page, 'Clear').click()
  assert.deepEqual((await settings(page)).points, [])
  await button(page, 'Undo').click()
  assert.equal((await settings(page)).points.length, 2)
  // seen on the card: at the pulse's height the card isn't what it is without them
  const at = () => card(page).evaluate(c => { c.poseAt(2); const x = c._canvas.width, d = c._ctx.getImageData(x * (.059 + .882 * .75) | 0, x * (.228 + .882 * .5) | 0, 1, 1).data; return [...d].slice(0, 3) })
  const own = () => soon(async () => !await page.locator('.holo-studio__live').count())   // the glows are the card's own again
  await own(); const lit = await at()
  await button(page, 'Clear').click()
  await own(); const dark = await at()
  assert.ok(lit[0] - dark[0] > 25, `${lit} against ${dark}`)
  await s.close()
})
await check('the Cosmos tab: six kinds of light over the picture, each off at the start; one that is raised is drawn, kept, counted on its tab, and moves even without sparkles', async () => {
  const old = { foil: 0, sparkle: 0, pulse: 0, tilt: 6, glows: [] }   // a look kept before the sky was added
  const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: JSON.stringify(old) } }), { page } = s
  assert.deepEqual([(await onCard(page)).stars, (await onCard(page)).sky], [0, 0])
  assert.equal(await tab(page, 'Cosmos').innerText(), 'Cosmos')
  await tab(page, 'Cosmos').click()
  assert.deepEqual(await page.getByRole('slider').evaluateAll(all => all.map(e => [e.getAttribute('aria-label'), e.min, e.max, e.value, e.getAttribute('aria-valuetext')])),
    ['Nebula clouds', 'Energy currents', 'Starlight', 'Aurora', 'Stardust', 'Comets'].map(name => [name, '0', '100', '0', '0%']))
  const still = async at => { await card(page).evaluate((c, at) => c.poseAt(at), at); return pixels(page) }
  const plain = await still(0)
  let last = plain
  for (const [name, key] of [['Nebula clouds', 'nebula'], ['Energy currents', 'currents'], ['Starlight', 'starlight'], ['Aurora', 'aurora'], ['Stardust', 'stardust'], ['Comets', 'comets']]) {
    await slider(page, name).fill('80')
    await soon(async () => (await design(page))?.[key] === 80)
    // the renderer's own nebula stays off; it is told of one sparkle so that it draws and moves, and draws none
    const on = await onCard(page); assert.deepEqual([on.stars, on.sky], [1, 0], name)
    const now = await still(0); assert.notEqual(now, last, `${name} is drawn`); last = now
    if (key !== 'comets') assert.notEqual(await still(1), now, `${name} moves`)
  }
  assert.deepEqual(await design(page), { ...START, ...old, nebula: 80, currents: 80, starlight: 80, aurora: 80, stardust: 80, comets: 80 })
  assert.deepEqual((await layers(page)).map(l => l[1]), [0, null], 'no sparkle is drawn: the first layer at nothing, the second never')
  assert.equal(await tab(page, 'Cosmos').innerText(), 'Cosmos (6)')
  assert.equal(await still(0), last, 'a still card is the same picture each time')
  await card(page).evaluate(c => c.configure({ paused: false }))
  const before = await card(page).evaluate(c => c._time); await pause(900); assert.notEqual(await card(page).evaluate(c => c._time), before, 'the card keeps moving')
  await shot(page, 'cosmos')
  await button(page, 'Reset to the starting look').click()
  await soon(async () => (await onCard(page)).stars === 100)
  assert.equal(await tab(page, 'Cosmos').innerText(), 'Cosmos'); assert.equal(await design(page), null)
  await s.close()
})
await check('glows by keyboard: add, move with the arrow keys, remove; the keyboard’s place is never lost; twelve at most', async () => {
  const s = await open(), { page } = s, active = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent)
  await tab(page, 'Effects').focus()
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'holo-tab-cosmos')
  await page.keyboard.press('ArrowRight')
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'holo-tab-glows')
  assert.equal(await tab(page, 'Glows').getAttribute('aria-selected'), 'true')
  await button(page, 'Add a glow').focus()
  await page.keyboard.press('Enter')
  await soon(async () => await active() === 'Glow 1: 50% across, 50% down')
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowUp'); await page.keyboard.press('Shift+ArrowUp')
  assert.deepEqual((await settings(page)).points.map(p => [p.x, p.y]), [[.49, .44]])
  assert.equal(await active(), 'Glow 1: 49% across, 44% down')
  for (let i = 0; i < 12; i++) await page.keyboard.press('Shift+ArrowLeft')
  assert.equal((await settings(page)).points[0].x, 0, 'it stops at the edge')
  await page.keyboard.press('Delete')
  await soon(async () => await active() === 'Add a glow')
  assert.deepEqual((await settings(page)).points, [])
  await button(page, 'Undo').focus(); await page.keyboard.press('Enter')
  assert.equal((await settings(page)).points[0].x, 0)
  for (let i = 0; i < 14; i++) { await button(page, 'Add a glow').focus(); await page.keyboard.press('Enter') }
  assert.equal((await settings(page)).points.length, 12)
  await page.getByText('12 glows: a card takes no more.').waitFor()
  await page.locator('.holo-studio__map').click({ position: { x: 20, y: 20 } })
  assert.equal((await settings(page)).points.length, 12)
  assert.equal(new Set((await settings(page)).points.map(p => `${p.x},${p.y}`)).size, 12, 'each in a place of its own')
  await marks(page).nth(3).focus()
  await page.keyboard.press('Backspace')
  await soon(async () => /^Glow 4:/.test(await active()))
  assert.equal((await settings(page)).points.length, 11)
  await s.close()
})

/* ---------------- kept in this browser ---------------- */

await check('the design in progress is kept for each artwork, survives a reload, and nothing of it is ever sent', async () => {
  const s = await open(), { page } = s
  assert.deepEqual(await kept(page), {}, 'nothing until something is changed')
  await slider(page, 'Foil intensity').fill('12')
  await page.selectOption('#holo-page-artwork', second.id)
  await figure(page).waitFor()
  assert.equal((await settings(page)).foil, 66, 'another artwork, another design')
  await slider(page, 'Tilt range').fill('9')
  assert.deepEqual([await design(page), await design(page, second.id)], [{ ...START, foil: 12 }, { ...START, tilt: 9 }])
  await page.selectOption('#holo-page-artwork', first.id)
  await figure(page).waitFor()
  assert.deepEqual([(await settings(page)).foil, (await settings(page)).tilt], [12, 6])
  await page.selectOption('#holo-page-artwork', second.id)
  await page.reload()
  await figure(page).waitFor()
  assert.equal(await page.locator('#holo-page-artwork').inputValue(), second.id, 'the artwork too')
  assert.equal((await settings(page)).tilt, 9)
  await page.selectOption('#holo-page-artwork', first.id)
  await soon(async () => (await settings(page)).foil === 12)
  assert.deepEqual(s.asked, [], 'the site’s API is never asked')
  const files = /^GET \/($|site\.css$|[\w-]+\.(js|css)$|holo\/(kit|frame|fonts|zodiac-starprints|cozmc-originals|six-paths)\/[\w./-]+$|gallery\/zodiac-starprints\/[\w-]+\.webp$|artists\/bex\/[\w-]+\.webp$)/
  assert.deepEqual(s.got.filter(g => !files.test(g)), [], 'and nothing but this page’s own files, without a word added to an address')
  await s.close()
})
await check('a link that names an artwork opens the Studio with it, also while the Studio is open; one it doesn’t know changes nothing; choosing another takes it out of the address', async () => {
  const s = await open({ kept: { 'cozmc-holo-artwork': first.id } }), { page } = s, chosen = () => page.locator('#holo-page-artwork').inputValue(), go = to => page.evaluate(h => { location.hash = h }, to), link = id => `#/holo-studio?artwork=${id}`
  await figure(page).waitFor(); assert.equal(await chosen(), first.id)
  await go(link(second.id)); await soon(async () => await chosen() === second.id)
  await page.reload(); await figure(page).waitFor(); assert.equal(await chosen(), second.id, 'after a reload too')
  for (const bad of ['nothing-like-it', '%3Cb%3E', `${first.id}&x=1`, '']) { await go(link(bad)); await pause(150); assert.equal(await chosen(), second.id, bad) }
  await go(link(second.id)); await page.selectOption('#holo-page-artwork', first.id); await figure(page).waitFor()
  assert.deepEqual([await chosen(), await page.evaluate(() => location.hash)], [first.id, '#/holo-studio'])
  await go(link('nothing-like-it')); await page.reload(); await figure(page).waitFor(); assert.equal(await chosen(), first.id, 'the one chosen last')
  await s.close()
})
await check('what is kept is checked like anything from outside, and a browser that keeps nothing loses nothing else', async () => {
  for (const bad of ['{', 'null', JSON.stringify({ ...START, foil: 101 }), JSON.stringify({ ...START, title: 'mine' }), JSON.stringify({ ...START, glows: [{ x: 2, y: 0, radius: .1, color: 'red' }] })]) {
    const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: bad, 'cozmc-holo-artwork': 'no-such-artwork' } })
    const now = await settings(s.page)
    assert.deepEqual([now.foil, now.points], [66, []], bad)
    await s.close()
  }
  const s = await open({ ready: false })
  await s.context.addInitScript(() => { for (const f of ['getItem', 'setItem', 'removeItem']) Storage.prototype[f] = () => { throw new Error('SecurityError') } })
  await s.page.reload()
  await figure(s.page).waitFor({ timeout: 45_000 })
  await slider(s.page, 'Foil intensity').fill('12')
  assert.equal((await settings(s.page)).foil, 12)
  await s.close()
})
await check('back to the starting look, and back again', async () => {
  const mine = { ...START, foil: 5, pulse: 40, glows: [{ x: .5, y: .5, radius: .05, color: '#149aff' }] }
  const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: JSON.stringify(mine) } }), { page } = s
  assert.equal((await settings(page)).foil, 5)
  await button(page, 'Reset to the starting look').click()
  const now = await settings(page)
  assert.deepEqual([now.foil, now.pulse, now.points], [66, 0, []])
  assert.equal(await design(page), null)
  await button(page, 'Bring my look back').click()
  assert.deepEqual([(await settings(page)).foil, await design(page)], [5, mine])
  await s.close()
})

/* ---------------- the stage ---------------- */

await check('the card tilts under the pointer and with the arrow keys as far as it is set to; with tilt off it says so', async () => {
  const s = await open(), { page } = s, turned = () => card(page).evaluate(c => c._canvas.style.transform)
  await slider(page, 'Tilt range').fill('18')
  await card(page).focus(); await page.keyboard.press('ArrowRight')
  await soon(async () => /rotateY\(1[0-4]/.test(await turned()))
  await page.keyboard.press('Escape')
  await slider(page, 'Tilt range').fill('0')
  assert.equal(await status(page).innerText(), 'Tilt is off.')
  await soon(async () => await turned() === 'none')
  await s.close()
})
await check('pause and resume; a glow placed while the card is paused is seen', async () => {
  const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: JSON.stringify({ ...START, pulse: 100 }) } }), { page } = s
  await button(page, 'Pause the card').click()
  assert.equal((await settings(page)).paused, true)
  const still = await pixels(page)
  await pause(500)
  assert.equal(await pixels(page), still, 'nothing moves')
  await tab(page, 'Glows').click()
  await button(page, 'Add a glow').click()
  assert.equal(await card(page).evaluate(c => c._time), 2, 'shown at the pulse’s height')
  assert.notEqual(await pixels(page), still)
  await button(page, 'Resume the card').click()
  assert.equal((await settings(page)).paused, false)
  const before = await pixels(page)
  await soon(async () => await pixels(page) !== before)
  await s.close()
})
await check('the large view: the same card, over everything, with nothing else to reach; Escape or its button closes it, and the page is where it was', async () => {
  const s = await open(), { page } = s
  await page.evaluate(() => { document.querySelector('cozmc-card').mine = true; scrollTo(0, 120) })
  const small = (await card(page).boundingBox()).width, y = await page.evaluate(() => scrollY)
  await button(page, 'Show the card large').click()
  await soon(async () => (await card(page).boundingBox()).width > small + 40)
  assert.equal(await card(page).evaluate(c => c.mine), true, 'the card wasn’t made again')
  const box = await card(page).boundingBox()
  assert.ok(box.x >= 0 && box.y >= 0 && box.y + box.height <= 860)
  assert.deepEqual(await page.evaluate(() => { const seen = new Set(); for (const e of document.querySelectorAll('a, button, input, select, [tabindex="0"]')) if (!e.closest('[inert]') && !e.disabled) seen.add(e.getAttribute('aria-label') ?? e.textContent); return [...seen] }).then(all => all.filter(x => !/^Zodiac|Holographic/.test(x))), ['Pause the card', 'Close the large view'])
  await shot(page, '1280-large', false)
  await page.keyboard.press('Escape')
  await button(page, 'Show the card large').waitFor()
  assert.deepEqual(await page.evaluate(() => [scrollY, document.querySelectorAll('[inert]').length, document.documentElement.style.overflow]), [y, 0, ''])
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Show the card large')
  await s.close()
})
await check('with less motion the card stays still and the page says so; a pulse and its glows are shown at their height', async () => {
  const s = await open({ reduced: true }), { page } = s
  assert.equal(await status(page).innerText(), 'The card stays still, because this device asks for less motion.')
  assert.ok(await button(page, 'Pause the card').isDisabled())
  const still = await pixels(page)
  await card(page).hover(); await pause(400)
  assert.equal(await pixels(page), still)
  await tab(page, 'Glows').click()
  await button(page, 'Add a glow').click()
  assert.equal(await card(page).evaluate(c => c._time), 2)
  assert.notEqual(await pixels(page), still)
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await soon(async () => (await settings(page)).paused === false)
  await s.close()
})

/* ---------------- artworks, files, screens ---------------- */

await check('another collection needs its catalog and its place in the list: other artist, no signs, any number; the list is joined by id', async () => {
  const { width, bytes, sha256 } = first.variants.at(-1), hash = n => String(n).repeat(64)
  const piece = (id, title, n) => ({ id, title, artist: 'Another Artist', masterSha256: hash(n), faces: 1,
    image: { src: `/gallery/another/${id}-${width}.webp`, width, alt: `A test picture, ${title}.`, smaller: [] }, variants: [{ src: `/gallery/another/${id}-${width}.webp`, width, height: width, bytes, sha256: hash(n + 4) }] })
  const catalog = { ...CATALOG, collection: { ...CATALOG.collection, id: 'another', name: 'Another Collection', series: 'Tests', kind: 'open', artist: 'Another Artist', artistId: 'another' },
    signature: { ...CATALOG.signature, id: 'another-signature', src: '/artists/another/name.webp' }, artworks: [piece('one-more', 'One More', 1), piece('and-another', 'And Another', 2)] }
  const files = path => path === SECOND ? { json: catalog } : path.startsWith('/gallery/another/') ? { contentType: 'image/webp', body: readFileSync(join(root, 'public', first.image.src)) }
    : path.startsWith('/artists/another/') ? { contentType: 'image/webp', body: readFileSync(join(root, 'public', CATALOG.signature.src)) } : null
  const s = await open({ which: 'two', files }), { page } = s
  assert.deepEqual(await page.locator('#holo-page-artwork optgroup').evaluateAll(all => all.map(g => [g.label, g.children.length])), [['Zodiac - Starprints', 12], ['Another Collection', 2]])
  await page.selectOption('#holo-page-artwork', 'one-more')
  await soon(async () => (await card(page).count()) && (await settings(page)).character === 'One More')
  await figure(page).waitFor()
  const now = await settings(page)
  assert.deepEqual([now.collection, now.seed], ['Another line', 77])
  assert.deepEqual((await layers(page)).map(l => l[0]), [77, 78])
  assert.doesNotMatch(await page.locator('#holo-page-artwork option:checked').innerText(), /·/)
  await s.close()
  // an artwork that isn't in the list can be tried too
  const t0 = await open({ which: 'two', files, kept: { 'cozmc-holo-artwork': 'and-another' } })
  assert.deepEqual([(await settings(t0.page)).character, (await layers(t0.page))[1][0]], ['And Another', (await settings(t0.page)).seed + 1])
  await t0.close()
  // one catalog that can't be read doesn't take the others with it
  const t = await open({ which: 'two', files: path => path === SECOND ? { json: { artworks: 'x' } } : null })
  assert.equal(await t.page.locator('#holo-page-artwork option').count(), 12)
  await t.close()
})
await check('the COZMC Originals and the Guardians: each one opens as a card with its own title, crediting COZMC, with no signature', async () => {
  const s = await open(), { page } = s
  assert.deepEqual(await page.locator('#holo-page-artwork optgroup').evaluateAll(all => all.map(g => g.label)), ['Zodiac - Starprints', 'COZMC Originals', 'The Six Paths'])
  for (const of of ['cozmc-originals', 'six-paths']) {
    const { collection, artworks } = JSON.parse(readFileSync(join(root, `public/holo/${of}/catalog.json`), 'utf8'))
    for (const a of artworks) {
      await page.selectOption('#holo-page-artwork', a.id)
      await soon(async () => await card(page).count() === 1 && (await settings(page)).character === a.title)
      await figure(page).waitFor()
      assert.deepEqual(await card(page).evaluate(c => [c.settings.collection, c.settings.artist, c.settings.signature, c.settings.art]), [collection.name, 'COZMC', '', a.image.src], a.id)
    }
  }
  await s.close()
})
await check('no catalog, no renderer, a card file that fails: said plainly, and Try again brings the card with its design', async () => {
  const none = await open({ ready: false, files: path => path.endsWith('catalog.json') ? 'missing' : null })
  await none.page.getByText('The Studio isn’t available right now. Reloading the page tries again.').waitFor()
  assert.equal(await none.page.locator('.holo-studio button').count(), 0, 'and there is nothing to press')
  await none.close()
  const bare = await open({ ready: false, files: path => path.endsWith('galaxy.js') ? 'missing' : null })
  await bare.page.getByText('The Holo effect couldn’t load, so this is the picture on its own. Reloading the page tries again.').waitFor()
  await slider(bare.page, 'Foil intensity').fill('5')
  assert.equal((await design(bare.page)).foil, 5, 'trying looks goes on')
  await bare.close()
  let broken = true
  const s = await open({ ready: false, files: path => broken && path.endsWith('cozmc-logo-seamed.png') ? 'missing' : null })
  await s.page.getByText('The Holo card couldn’t load').waitFor({ timeout: 45_000 })
  broken = false
  await slider(s.page, 'Foil intensity').fill('5')
  await button(s.page, 'Try again').click()
  await figure(s.page).waitFor({ timeout: 45_000 })
  assert.equal((await settings(s.page)).foil, 5)
  assert.deepEqual((await layers(s.page)).map(l => l[0]), [seedOf(first), 5000])
  await s.close()
})
await check('the way back to the gallery; the frame comes as the lighter picture; and with a pulse but no glow the page says what is missing', async () => {
  const asked = [], s = await open({ files: path => { asked.push(path); return null } }), { page } = s
  assert.equal(await page.getByRole('link', { name: 'Back to the gallery' }).getAttribute('href'), '#/community/gallery/zodiac-starprints')
  assert.deepEqual(asked.filter(p => /holographic-card/.test(p)), ['/holo/frame/cozmc-holographic-card.webp'])
  const missing = page.getByText('The pulse lights the glows you place on the picture, and there are none yet.')
  assert.equal(await missing.count(), 0)
  await slider(page, 'Portrait pulse').fill('40'); await missing.waitFor()
  await button(page, 'Place a glow').click()
  assert.equal(await tab(page, 'Glows').getAttribute('aria-selected'), 'true'); assert.equal(await missing.count(), 0)
  await s.close()
})
await check('in a window as wide as a tablet, what the keyboard goes to is never behind the card', async () => {
  for (const viewport of [{ width: 700, height: 800 }, { width: 853, height: 573 }]) {
    const s = await open({ viewport }), { page } = s
    await page.evaluate(() => { document.body.style.paddingTop = '110px' })   // (the site's header stands there)
    await page.locator('#holo-page-artwork').focus(); await page.evaluate(() => { document.activeElement.blur(); scrollTo(0, 9999) }); await button(page, 'Show the card large').focus()
    for (const name of ['holo-page-artwork', 'holo-tab-effects', 'Foil intensity', 'Foil sparkle', 'Portrait pulse', 'Tilt range', 'Reset']) {
      await page.keyboard.press('Tab')
      const [at, top, bottom, card, high] = await page.evaluate(() => { const e = document.activeElement, r = e.getBoundingClientRect(); return [e.id || e.getAttribute('aria-label') || e.textContent, r.top, r.bottom, document.querySelector('.holo-studio__stage').getBoundingClientRect().bottom, innerHeight] })
      assert.ok(at.startsWith(name), `${at}, not ${name}`)
      assert.ok(top >= card - 1 && bottom <= high + 1, `${viewport.width}: ${name} from ${top} to ${bottom}, the card ends at ${card}, the window at ${high}`)
    }
    await s.close()
  }
})
await check('on a phone nothing moves when another artwork’s card arrives, and a finger that scrolls the page over a slider leaves it as it was', async () => {
  const s = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }), { page } = s
  const tops = await page.evaluate(async id => {
    const list = document.querySelector('#holo-page-artwork'), tops = new Set()
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(list, id); list.dispatchEvent(new Event('change', { bubbles: true }))
    let drawn = 0
    for (const t0 = Date.now(); Date.now() - t0 < 12_000 && drawn < 20; ) { await new Promise(requestAnimationFrame); tops.add(Math.round(list.getBoundingClientRect().top)); if (document.querySelector('[data-holo-status="holo"]') && Date.now() - t0 > 400) drawn++ }
    return [...tops]
  }, second.id)
  await figure(page).waitFor(); assert.equal((await settings(page)).character, second.title); assert.equal(tops.length, 1, `the list stood at ${tops}`)
  const cdp = await s.context.newCDPSession(page), knob = slider(page, 'Foil sparkle')
  await knob.evaluate(e => e.scrollIntoView({ block: 'center' })); await pause(200)
  const touch = async (dx, dy) => {
    const box = await knob.boundingBox(), x = box.x + box.width * .3, y = box.y + box.height / 2
    assert.equal(await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('aria-label'), [x, y]), 'Foil sparkle', 'the finger is on the slider')
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + dx * i / 8, y: y + dy * i / 8 }] }); await pause(16) }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pause(300)
  }
  const before = await page.evaluate(() => scrollY)
  await touch(0, -90)
  assert.ok(await page.evaluate(() => scrollY) > before + 30, 'the page scrolled'); assert.equal(await knob.inputValue(), '200')
  await touch(80, 0)
  assert.ok(Math.abs(Number(await knob.inputValue()) - 200) > 20, 'and a finger that moves along the slider still sets it')
  await s.close()
})
await check('Undo takes back one step at a time, also after a look at the other tab or another artwork, and leaves a pulse set by hand', async () => {
  const s = await open(), { page } = s, count = async () => (await settings(page)).points.length, pulse = async () => (await settings(page)).pulse
  await tab(page, 'Glows').click()
  for (let n = 1; n <= 4; n++) { await button(page, 'Add a glow').click(); assert.equal(await count(), n); await tab(page, 'Effects').click(); await tab(page, 'Glows').click() }
  await page.selectOption('#holo-page-artwork', second.id); await figure(page).waitFor(); await page.selectOption('#holo-page-artwork', first.id); await figure(page).waitFor()
  await button(page, 'Add a glow').click(); assert.equal(await count(), 5)
  for (let n = 4; n >= 1; n--) { await button(page, 'Undo').click(); assert.deepEqual([await count(), await pulse()], [n, 60]) }
  await button(page, 'Undo').click(); assert.deepEqual([await count(), await pulse()], [0, 0], 'the first one had turned the pulse on')
  await tab(page, 'Effects').click(); await slider(page, 'Portrait pulse').fill('30'); await tab(page, 'Glows').click()
  await button(page, 'Add a glow').click(); await tab(page, 'Effects').click(); await slider(page, 'Portrait pulse').fill('80'); await tab(page, 'Glows').click()
  await button(page, 'Undo').click(); assert.deepEqual([await count(), await pulse()], [0, 80])
  await s.close()
})
await check('nothing slips away from under the pointer: the buttons beside the words, and on a phone the tabs', async () => {
  for (const [viewport, touch] of [[{ width: 1366, height: 700 }, false], [{ width: 390, height: 664 }, true], [{ width: 360, height: 740 }, true]]) {
    const s = await open({ viewport, ...(touch && { hasTouch: true, isMobile: true }) }), { page } = s, at = l => l.boundingBox().then(b => [Math.round(b.x), Math.round(b.y)])
    const large = button(page, 'Show the card large'), pauseIt = button(page, 'Pause the card'), was = [await at(pauseIt), await at(large)]
    await pauseIt.click(); assert.deepEqual([await at(button(page, 'Resume the card')), await at(large)], was, `${viewport.width}: paused`)
    await button(page, 'Resume the card').click()
    await slider(page, 'Tilt range').fill('0'); await page.getByText('Tilt is off.').waitFor(); await page.evaluate(() => scrollTo(0, 0)); assert.deepEqual([await at(pauseIt), await at(large)], was, `${viewport.width}: other words`)
    if (touch) {
      await tab(page, 'Glows').evaluate(e => e.scrollIntoView({ block: 'end' })); await pause(150)
      const glows = tab(page, 'Glows'), before = await at(glows); await glows.tap(); await pause(300); assert.deepEqual(await at(glows), before, `${viewport.width}: the tab that was pressed`)
      const y = await page.evaluate(() => { scrollTo(0, 200); return scrollY })
      await tab(page, 'Effects').evaluate(e => e.click()); await button(page, 'Show the card large').tap(); await button(page, 'Close the large view').tap()
      assert.equal(await page.evaluate(() => scrollY), y, `${viewport.width}: after the large view the page is where it was`)
    }
    await s.close()
  }
})
await check('a hint’s button takes the keyboard to the tab it is about; a finger that scrolls over the size leaves it', async () => {
  const s = await open(), { page } = s, focused = () => page.evaluate(() => document.activeElement?.textContent)
  await slider(page, 'Portrait pulse').fill('40'); await button(page, 'Place a glow').focus(); await page.keyboard.press('Enter'); assert.equal(await focused(), 'Glows')
  await button(page, 'Add a glow').click(); await tab(page, 'Effects').click(); await slider(page, 'Portrait pulse').fill('0')
  await button(page, 'Turn the pulse on').focus(); await page.keyboard.press('Enter'); assert.equal(await focused(), 'Effects'); await s.close()
  const t = await open({ viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true }), size = slider(t.page, 'Size of glow 1')
  await tab(t.page, 'Glows').tap(); await button(t.page, 'Add a glow').tap(); await size.evaluate(e => e.scrollIntoView({ block: 'center' })); await pause(200)
  const cdp = await t.context.newCDPSession(t.page), box = await size.boundingBox(), x = box.x + box.width * .85, y = box.y + box.height / 2, from = await t.page.evaluate(() => scrollY)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
  for (let i = 1; i <= 8; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: y + i * 11 }] }); await pause(16) }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await pause(300)
  assert.ok(await t.page.evaluate(() => scrollY) < from - 30, 'the page scrolled'); assert.deepEqual((await settings(t.page)).points.map(p => p.radius), [.05])
  await button(t.page, 'Undo').tap(); assert.equal((await settings(t.page)).points.length, 0, 'and there is no empty step to take back')
  await t.close()
})
await check('a marker hides nothing of its glow; without the markers glows are chosen, moved and added all the same', async () => {
  const glows = [{ x: .555, y: .345, radius: .02, color: '#149aff' }, { x: .3, y: .7, radius: .1, color: '#ff8800' }]
  const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: JSON.stringify({ ...START, pulse: 60, glows }) } }), { page } = s, map = page.locator('.holo-studio__map')
  await tab(page, 'Glows (2)').click(); await map.locator('img').evaluate(i => i.decode()); await map.evaluate(e => e.scrollIntoView({ block: 'center' })); await marks(page).nth(0).click(); await page.mouse.move(2, 2)
  // the middle of each marker, 10 pixels across, with the markers and without them
  const middles = async () => { const out = []; for (const i of [0, 1]) { const b = await marks(page).nth(i).boundingBox(); out.push((await page.screenshot({ clip: { x: b.x + b.width / 2 - 5, y: b.y + b.height / 2 - 5, width: 10, height: 10 } })).toString('base64')) } return out }
  const seen = async () => (await map.screenshot()).toString('base64')
  await pause(1200); const withMarks = await middles(), all = await seen()
  await page.getByLabel('Show markers').uncheck(); await page.mouse.move(2, 2)
  assert.deepEqual(await middles(), withMarks, 'the glow itself looks the same'); assert.notEqual(await seen(), all, 'the markers were there, and are gone')
  assert.equal(await map.locator('svg').evaluateAll(l => l.filter(e => e.getClientRects().length).length), 0)
  const box = await map.boundingBox(), at = (x, y) => [box.x + box.width * x, box.y + box.height * y]
  await page.mouse.move(...at(.3, .7)); await page.mouse.down(); await page.mouse.move(...at(.5, .6), { steps: 4 }); await page.mouse.up()
  const [, moved] = (await settings(page)).points; assert.ok(Math.abs(moved.x - .5) < .01 && Math.abs(moved.y - .6) < .01, JSON.stringify(moved))
  await slider(page, 'Size of glow 2').fill('4'); assert.equal((await settings(page)).points[1].radius, .04)
  await page.mouse.click(...at(.15, .15)); assert.equal((await settings(page)).points.length, 3)
  await tab(page, 'Effects').click(); await tab(page, 'Glows (3)').click(); assert.equal(await page.getByLabel('Show markers').isChecked(), false, 'it stays as it was set')
  // whoever uses the keyboard still sees where they are
  await marks(page).nth(0).focus(); await page.keyboard.press('ArrowLeft'); assert.notEqual(await marks(page).nth(0).evaluate(e => getComputedStyle(e).outlineStyle), 'none')
  await s.close()
})
await check('while a glow is moved or resized it shows on the card at once and at its brightest, the card isn’t drawn for it, and afterwards the card looks the same', async () => {
  const s = await open({ kept: { [`cozmc-holo-design:${first.id}`]: JSON.stringify({ ...START, pulse: 100, glows: [{ x: .4, y: .4, radius: .04, color: '#ffffff' }] }) } }), { page } = s, map = page.locator('.holo-studio__map'), live = page.locator('.holo-studio__live')
  await tab(page, 'Glows (1)').click(); await map.evaluate(e => e.scrollIntoView({ block: 'center' })); assert.equal(await live.count(), 0)
  await page.evaluate(() => { const c = document.querySelector('cozmc-card'), paint = c._paint; window.__drawn = 0; c._paint = function (...a) { window.__drawn++; return paint.apply(this, a) } })
  const box = await map.boundingBox(), at = (x, y) => [box.x + box.width * x, box.y + box.height * y]
  await page.mouse.move(...at(.4, .4)); await page.mouse.down(); await page.mouse.move(...at(.42, .4)); await live.waitFor()
  const before = await page.evaluate(() => window.__drawn)
  await page.mouse.move(...at(.6, .5), { steps: 12 }); await pause(1100)   // (longer than it stands still after a change: the pointer is still down)
  assert.equal(await page.evaluate(() => window.__drawn), before, 'not once'); assert.equal(await live.locator('span').evaluate(e => Number(e.style.opacity)), .94)
  const [p] = (await settings(page)).points; assert.ok(Math.abs(p.x - .6) < .01 && Math.abs(p.y - .5) < .01, JSON.stringify(p))
  const shotOf = async () => (await page.locator('.holo-studio__card').screenshot()).toString('base64'), during = await shotOf()
  await page.mouse.up(); await soon(async () => await live.count() === 0)
  assert.deepEqual((await onCard(page)).points.map(q => [q.x.toFixed(2), q.y.toFixed(2), q.radius, q.color]), [['0.60', '0.50', .04, '#ffffff']], 'then the glow is the card’s own')
  assert.equal((await onCard(page)).paused, false, 'and the card goes on')
  await page.evaluate(() => document.querySelector('cozmc-card').poseAt(2)); await pause(150)
  const far = await page.evaluate(async two => { const [a, b] = await Promise.all(two.map(async u => { const i = new Image(); i.src = 'data:image/png;base64,' + u; await i.decode(); const c = new OffscreenCanvas(i.width, i.height).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, i.width, i.height).data })); let most = 0; for (let n = 0; n < a.length; n++) most = Math.max(most, Math.abs(a[n] - b[n])); return most }, [during, await shotOf()])
  assert.ok(far < 16, `the layer and the card differ by up to ${far} of 255`)
  // a slider that is pulled: the card stands still, takes each value, and goes on afterwards
  await tab(page, 'Effects').click(); const foil = await slider(page, 'Foil intensity').boundingBox(), y = foil.y + foil.height / 2
  await page.mouse.move(foil.x + 9 + (foil.width - 18) * .66, y); await page.mouse.down(); await page.mouse.move(foil.x + foil.width * .3, y, { steps: 6 }); await pause(1100)
  const pulled = await onCard(page); assert.equal(pulled.paused, true); assert.equal(pulled.foil, Number(await slider(page, 'Foil intensity').inputValue())); assert.ok(pulled.foil < 40)
  await page.mouse.up(); await soon(async () => !(await onCard(page)).paused); await tab(page, 'Glows (1)').click()
  // by the slider and the keyboard too
  await slider(page, 'Size of the next glow').count() && await marks(page).nth(0).click()
  await slider(page, 'Size of glow 1').focus(); await page.keyboard.press('ArrowRight'); await live.waitFor(); await soon(async () => await live.count() === 0); assert.equal((await onCard(page)).points[0].radius, .05)
  await s.close()
})
await check('every slider follows the mouse all the way, whatever comes and goes below it; a right click or another window doesn’t leave the card standing', async () => {
  const s = await open(), { page } = s, runs = async () => !(await onCard(page)).paused
  const pull = async (name, from, to, let_go = true) => { const l = slider(page, name); await l.evaluate(e => e.scrollIntoView({ block: 'center' })); const b = await l.boundingBox(), x = p => b.x + 9 + (b.width - 18) * p, y = b.y + b.height / 2; await page.mouse.move(x(from), y); await page.mouse.down(); for (let n = 1; n <= 24; n++) { await page.mouse.move(x(from + (to - from) * n / 24), y); await pause(8) } if (let_go) await page.mouse.up(); return Number(await l.inputValue()) }
  for (const [name, from, to, most] of [['Portrait pulse', 0, .8, 100], ['Foil intensity', .66, .2, 100], ['Foil sparkle', 1, .3, 200], ['Tilt range', .33, .9, 18]]) assert.ok(Math.abs(await pull(name, from, to) - to * most) <= most * .03 + 1, name)
  assert.ok(await pull('Portrait pulse', .8, 0) <= 2); assert.ok(Math.abs(await pull('Portrait pulse', 0, .6) - 60) <= 3, 'down to nothing and up again')
  await tab(page, 'Glows').click(); await button(page, 'Add a glow').click(); await tab(page, 'Effects').click(); await pull('Portrait pulse', .6, 0); assert.ok(Math.abs(await pull('Portrait pulse', 0, .7) - 70) <= 3, 'with a glow placed too')
  await soon(runs); await slider(page, 'Foil intensity').click({ button: 'right' }); await pause(1200); assert.equal(await runs(), true, 'a right click')
  await pull('Foil intensity', .2, .5, false); assert.equal(await runs(), false); await page.evaluate(() => dispatchEvent(new Event('blur'))); await soon(runs); await page.mouse.up()
  // taken beside its middle, a glow goes as far as the pointer, not further; and several on one spot look on the layer as on the card
  await tab(page, 'Glows (1)').click(); await marks(page).nth(0).scrollIntoViewIfNeeded(); const map = await page.locator('.holo-studio__map').boundingBox(), m = await marks(page).nth(0).boundingBox(), [was] = (await settings(page)).points
  await page.mouse.move(m.x + 28, m.y + 17); await page.mouse.down(); await page.mouse.move(m.x + 31, m.y + 17); await page.mouse.up()
  const [is] = (await settings(page)).points; assert.ok(Math.abs((is.x - was.x) * map.width - 3) < 1 && Math.abs(is.y - was.y) * map.height < 1, `${(is.x - was.x) * map.width} pixels instead of 3`)
  await s.close()
})
await check('by touch: a tap places a glow, a finger moves it, and the card stays in sight above the sliders on a phone', async () => {
  const s = await open({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }), { page } = s
  assert.equal(await status(page).innerText(), 'Drag the card to tilt it.')
  await shot(page, '390')
  await slider(page, 'Tilt range').evaluate(e => e.scrollIntoView({ block: 'end' }))
  await pause(200)
  const box = await card(page).boundingBox(), knob = await slider(page, 'Tilt range').boundingBox()
  assert.ok(box.y >= 60 && box.y + box.height <= knob.y, `${JSON.stringify(box)} ${JSON.stringify(knob)}`)
  await shot(page, '390-sliders', false)
  await tab(page, 'Glows').tap()
  const map = page.locator('.holo-studio__map')
  await map.locator('img').evaluate(i => i.decode())
  await map.evaluate(e => e.scrollIntoView({ block: 'center' }))
  const area = await map.boundingBox()
  await page.touchscreen.tap(area.x + area.width * .3, area.y + area.height * .3)
  assert.equal((await settings(page)).points.length, 1)
  const cdp = await s.context.newCDPSession(page), at = (x, y) => [{ x: area.x + area.width * x, y: area.y + area.height * y }]
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(.3, .3) })
  for (const n of [.4, .5, .6]) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(n, n) })
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await soon(async () => { const [p, ...more] = (await settings(page)).points; return !more.length && Math.abs(p.x - .6) < .02 && Math.abs(p.y - .6) < .02 })
  await shot(page, '390-glows')
  await s.close()
})
await check('at 320 pixels nothing is wider than the screen, and axe finds nothing wrong on either tab and in the large view', async () => {
  const fits = async (page, name) => {
    const [wide, right] = await page.evaluate(() => [document.documentElement.scrollWidth, Math.max(...[...document.querySelectorAll('.holo-studio button, .holo-studio input, .holo-studio select, .holo-studio p, .holo-studio h1, .holo-studio section')].filter(e => !e.closest('.sr-only')).map(e => e.getBoundingClientRect().right))])
    assert.ok(wide <= 320 && right <= 320.5, `${name}: ${wide}, ${right}`)
    await page.addScriptTag({ path: axePath })
    const violations = await page.evaluate(async () => (await axe.run('.holo-page')).violations.map(v => [v.id, v.nodes.map(n => n.target.join(' ') + ' ' + n.failureSummary)]))
    assert.deepEqual(violations, [], name)
    await shot(page, `320-${name}`)
  }
  const s = await open({ viewport: { width: 320, height: 640 }, reduced: true }), { page } = s
  await fits(page, 'effects')
  await tab(page, 'Glows').click()
  await button(page, 'Add a glow').click()
  await fits(page, 'glows')
  await button(page, 'Show the card large').click()
  await fits(page, 'large')
  await s.close()
})

await browser.close()
const passed = results.filter(Boolean).length
console.log(`\n${passed} of ${results.length} passed`)
process.exit(passed === results.length ? 0 : 1)
