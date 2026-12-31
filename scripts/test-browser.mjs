#!/usr/bin/env node
/* npm run test:browser — every browser test in tests/, each with what it needs, one after another.

     npm run test:browser                      all of them (about ten minutes)
     npm run test:browser -- loft gallery      only those whose file name contains one of the words
     npm run test:browser -- --list            what would run, and against what

   What each test needs is in TESTS below. A browser test that isn't listed there stops the run before anything
   starts, so a new one can't be left out by accident:
     node     the test builds its own page (esbuild, simulated wallet and services): nothing to start
     dist     the production build in dist, made once with the live site's switches (as `npm run build` makes it), with
              Cozmlings shown (as on the preview sites)
     preview  that build, served by `vite preview`
     hidden   the same build with Cozmlings hidden, as the live site is built while COZMLINGS_ON_LIVE (src/config.ts)
              is false, in a temporary folder, served by `vite preview`
     demo     the gallery's demonstration build (`--mode gallery-demo`), in a temporary folder, served by `vite preview`
     dev      the Vite dev server, no switches
     dev-v2   the Vite dev server with the rebuilt Cozmling (VITE_COZMLING_V2=1; its preview tools come with dev)
     move     scripts/test-move.mjs (npm run test:move), which makes its own two builds
   Servers listen on free ports on 127.0.0.1 and are stopped at the end. The tests themselves refuse or answer every
   outside request: nothing here deploys, signs, pays or sends anything.

   Needs Playwright's Chromium: preinstalled in Claude's cloud sessions; elsewhere install it once with
   `npx playwright install chromium`, or set PW_CHROMIUM to a Chrome or Chromium binary. Variables a test reads
   (ONLY, DEBUG, SHOTS...) are passed through: `ONLY=keyboard npm run test:browser -- loft`.                      */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { get } from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const VITE = join(root, 'node_modules/vite/bin/vite.js'), TSC = join(root, 'node_modules/typescript/bin/tsc')

/** The switches the live site (Netlify project c0zmc) is built with: STARPRINT-NFT-REVIEW.md, "Build flags". */
const LIVE_SWITCHES = { VITE_COZMLING_V2: '1', VITE_COZMLING_WALLET_ACCOUNT: '1', VITE_COZMC_STARPRINT_MINT: '1' }

/** Every browser test, and what it runs against. The gallery test runs twice: the approved content on the live build,
    then everything the demonstration content exercises. */
const TESTS = {
  'cozmling-wallet.browser.mjs': ['node'],
  'grove-discord.browser.mjs': ['node'],
  'music.browser.mjs': ['node'],
  'starprint.browser.mjs': ['node'],
  'card-mint.browser.mjs': ['node'],
  'starprints.browser.mjs': ['node'],
  'bonfire.browser.mjs': ['node'],
  'slingshot-burns.browser.mjs': ['node'],
  'post-score.browser.mjs': ['node'],
  'six-paths.browser.mjs': ['dist'],
  'recovery.browser.mjs': ['dist'],
  'translated.browser.mjs': ['dist'],
  'arcade-play.browser.mjs': ['dist'],
  'bad-day.browser.mjs': ['dist'],
  'first-visit.browser.mjs': ['dist'],
  'holo-studio.browser.mjs': ['node'],
  'zodiac-sale.browser.mjs': ['node'],
  'holo-mint.browser.mjs': ['node'],
  'headers.browser.mjs': ['dist'],
  'updates.browser.mjs': ['dist'],
  'site.browser.mjs': ['preview'],
  'cosmic-pool.browser.mjs': ['preview'],
  'offline-arcade.browser.mjs': ['preview', 'hidden'],
  'offline-gallery.browser.mjs': ['preview', 'hidden'],
  'cozmlings-hidden.browser.mjs': ['hidden'],
  'gallery.browser.mjs': ['preview', 'demo'],
  'journey.mjs': ['dev'],
  'six-paths-lounge.browser.mjs': ['dev'],
  'celestial-sky.mjs': ['dev-v2'],
  'cozmling-loft.mjs': ['dev-v2'],
  'cozmling-store.mjs': ['dev-v2'],
  'move-e2e.mjs': ['move'],
}
/** Modules the browser tests share: not tests themselves. (Files ending in .test.mjs run under node --test.) */
const HELPERS = ['offline.mjs', 'netlify-headers.mjs']
const NEEDS = ['node', 'dist', 'preview', 'hidden', 'demo', 'dev', 'dev-v2', 'move']
const ABOUT = {
  node: 'its own page', dist: 'the production build in dist', preview: 'the production build, served',
  hidden: 'the production build with Cozmlings hidden (as the live site), served',
  demo: 'the gallery demonstration build, served', dev: 'the dev server', 'dev-v2': 'the dev server with the rebuilt Cozmling',
  move: 'two builds of its own (npm run test:move)',
}

/* ---------------- which tests ---------------- */

const onDisk = readdirSync(join(root, 'tests')).filter(f => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && !HELPERS.includes(f))
const unlisted = onDisk.filter(f => !TESTS[f]), missing = Object.keys(TESTS).filter(f => !onDisk.includes(f))
if (unlisted.length || missing.length) {
  for (const f of unlisted) console.error(`tests/${f} is not in scripts/test-browser.mjs: add it to TESTS with what it needs (or to HELPERS if it isn't a test).`)
  for (const f of missing) console.error(`scripts/test-browser.mjs lists tests/${f}, which doesn't exist.`)
  process.exit(1)
}
const words = process.argv.slice(2).filter(a => !a.startsWith('--'))
const runs = Object.entries(TESTS).flatMap(([file, needs]) => needs.map(need => ({ file, need })))
  .filter(r => !words.length || words.some(w => r.file.includes(w)))
  .sort((a, b) => NEEDS.indexOf(a.need) - NEEDS.indexOf(b.need))
if (!runs.length) { console.error(`No browser test matches ${words.join(', ')}. The tests: ${Object.keys(TESTS).join(', ')}`); process.exit(1) }
const label = r => `${r.file}${TESTS[r.file].length > 1 ? ` (${{ preview: 'production build', hidden: 'Cozmlings hidden' }[r.need] ?? r.need})` : ''}`
if (process.argv.includes('--list')) {
  for (const r of runs) console.log(`${label(r).padEnd(48)} ${ABOUT[r.need]}`)
  process.exit(0)
}

/* ---------------- the browser ---------------- */

const require = createRequire(import.meta.url)
if (!process.env.PW_CHROMIUM) {
  let path
  try { path = require('playwright').chromium.executablePath() } catch { console.error('Playwright is not installed here: run npm install first.'); process.exit(1) }
  if (!existsSync(path)) {
    console.error(`Playwright's Chromium is not installed (looked for ${path}).\nInstall it once with: npx playwright install chromium\nor set PW_CHROMIUM to a Chrome or Chromium binary.`)
    process.exit(1)
  }
}

/* ---------------- builds and servers ---------------- */

/** This process's environment without any VITE_ switch (so the shell's can't leak into a build), plus `extra`. */
const envWith = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_'))), ...extra })
const node = (args, env) => execFileSync(process.execPath, args, { cwd: root, stdio: 'inherit', env })
const freePort = () => new Promise((res, rej) => {
  const s = createServer(); s.unref(); s.on('error', rej)
  s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)) })
})
const answers = url => new Promise(res => { const req = get(url, r => { r.resume(); res(r.statusCode === 200) }); req.on('error', () => res(false)); req.setTimeout(2000, () => { req.destroy(); res(false) }) })

const servers = [], temp = []
/** A Vite server (`vite` or `vite preview`) on a free port; resolves with its address once it answers. */
async function serve(name, args, env) {
  const port = await freePort(), url = `http://127.0.0.1:${port}`
  const child = spawn(process.execPath, [VITE, ...args, '--host', '127.0.0.1', '--port', String(port), '--strictPort'],
    { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32' })
  let log = ''
  child.stdout.on('data', d => { log += d }); child.stderr.on('data', d => { log += d })
  servers.push(child)
  for (const t0 = Date.now(); Date.now() - t0 < 60_000; await new Promise(r => setTimeout(r, 300))) {
    if (child.exitCode !== null) break
    if (await answers(url + '/')) { console.log(`  ${name}: ${url}`); return url }
  }
  throw new Error(`${name} didn't start:\n${log}`)
}
function stopAll() {
  for (const child of servers) {
    if (child.exitCode !== null) continue
    try { process.platform === 'win32' ? child.kill() : process.kill(-child.pid, 'SIGTERM') } catch {}
  }
  for (const dir of temp) rmSync(dir, { recursive: true, force: true })
}
process.on('exit', stopAll)
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { stopAll(); process.exit(130) })

/** What each kind of run needs, made once, on first use. */
const made = {}
const once = (key, f) => (made[key] ??= f())
const setup = {
  node: async () => ({}),
  dist: () => once('dist', async () => {
    console.log('\nBuilding the site into dist, with the live switches (tsc, then vite build)…')
    node([TSC, '--noEmit'], envWith())
    node([VITE, 'build'], envWith(LIVE_SWITCHES))
    return {}
  }),
  preview: () => once('preview', async () => {
    await setup.dist()
    return { SITE: await serve('vite preview (dist)', ['preview'], envWith()), GALLERY: 'production' }
  }),
  hidden: () => once('hidden', async () => {
    const out = mkdtempSync(join(tmpdir(), 'cozmc-hidden-')); temp.push(out)
    console.log('\nBuilding the site with Cozmlings hidden, as the live site is built…')
    node([VITE, 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], envWith({ ...LIVE_SWITCHES, VITE_COZMLINGS_HIDDEN: '1' }))
    return { SITE: await serve('vite preview (Cozmlings hidden)', ['preview', '--outDir', out], envWith()) }
  }),
  demo: () => once('demo', async () => {
    const out = mkdtempSync(join(tmpdir(), 'cozmc-gallery-demo-')); temp.push(out)
    console.log('\nBuilding the gallery demonstration…')
    node([VITE, 'build', '--mode', 'gallery-demo', '--outDir', out, '--emptyOutDir', '--logLevel', 'warn'], envWith())
    return { SITE: await serve('vite preview (gallery demonstration)', ['preview', '--outDir', out], envWith()), GALLERY: '' }
  }),
  dev: () => once('dev', async () => ({ SITE: await serve('vite (dev)', [], envWith()) })),
  'dev-v2': () => once('dev-v2', async () => ({ SITE: await serve('vite (dev, rebuilt Cozmling)', [], envWith({ VITE_COZMLING_V2: '1', VITE_COZMLING_DEV: '1' })) })),
  move: async () => ({}),
}

/* ---------------- run ---------------- */

const LIMIT = 20 * 60_000
const runOne = (args, env) => new Promise(res => {
  const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'inherit' })
  const timer = setTimeout(() => { console.error(`  (stopped after ${LIMIT / 60_000} minutes)`); child.kill() }, LIMIT)
  child.on('exit', code => { clearTimeout(timer); res(code === 0) })
})
const took = ms => { const s = Math.round(ms / 1000); return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` }

const results = [], start = Date.now()
for (const r of runs) {
  const t0 = Date.now()
  let ok = false
  try {
    const env = { ...process.env, ...await setup[r.need]() }
    console.log(`\n▶ ${label(r)}: ${ABOUT[r.need]}`)
    ok = await runOne(r.need === 'move' ? [join(root, 'scripts/test-move.mjs')] : [join(root, 'tests', r.file)], env)
  } catch (e) { console.error(`  ${e.message}`) }
  results.push({ name: label(r), ok, ms: Date.now() - t0 })
}
stopAll()

const passed = results.filter(r => r.ok).length
console.log(`\nBrowser tests: ${passed} of ${results.length} passed (${took(Date.now() - start)})`)
for (const r of results) console.log(`  ${r.ok ? 'ok  ' : 'FAIL'}  ${r.name.padEnd(48)} ${took(r.ms)}`)
process.exit(passed === results.length ? 0 : 1)
