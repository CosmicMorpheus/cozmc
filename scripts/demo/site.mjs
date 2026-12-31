/* The site of the demonstration (scripts/demo/zodiac.mjs): the built page, a PostgreSQL of its own, the site's functions in a process of their own, and the
   front door that a browser comes to. All of it is on this machine only and thrown away at the end. */
import { execFile, spawn, spawnSync } from 'node:child_process'
import { chownSync, existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync } from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { extname, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import pg from 'pg'
import { SCHEMA_VERSION } from '../../netlify/cozmling/schema.mjs'
import { netlifyHeaders } from '../../tests/netlify-headers.mjs'

export const root = resolve(import.meta.dirname, '../..')
const run = promisify(execFile), { build } = createRequire(import.meta.url)('esbuild')
/** This process's environment, without what could change a build or point a database elsewhere. */
const plainEnv = (extra = {}) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VITE_|COZMC_|PG|DATABASE_URL|NETLIFY|SITE_ID$|CONTEXT$)/.test(k))), ...extra })
export const freePort = () => new Promise((done, no) => { const s = createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => done(port)) }) })

/* ---------------- what is built ---------------- */

/** As the live site is built, with the sale's switch, and the one of the Slingshot trial that puts every wallet on TestNet (src/lib/wallets.ts). */
export const SWITCHES = { VITE_COZMLING_V2: '1', VITE_COZMLING_WALLET_ACCOUNT: '1', VITE_COZMC_STARPRINT_MINT: '1', VITE_COZMLINGS_HIDDEN: '1', VITE_COZMC_ZODIAC_MINT: '1', VITE_SLINGSHOT_NETWORK: 'testnet' }
export async function buildPage(to) {
  await run(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', to, '--emptyOutDir', '--logLevel', 'error'], { cwd: root, env: plainEnv(SWITCHES), maxBuffer: 1e8 })
    .catch(e => { throw new Error(`the page couldn't be built:\n${String(e.stderr || e.message).slice(-2000)}`) })
  return to
}
const FUNCTIONS = ['cozmling-wallet', 'zodiac-mint', 'zodiac-meta', 'starprint-watch']
export async function buildFunctions(to) {
  mkdirSync(to, { recursive: true })
  if (!existsSync(join(to, 'node_modules'))) symlinkSync(join(root, 'node_modules'), join(to, 'node_modules'))
  await build({ entryPoints: FUNCTIONS.map(f => join(root, `netlify/functions/${f}.mts`)), outdir: to, outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', target: 'node22', packages: 'external', logLevel: 'error' })
  return to
}

/* ---------------- the database ---------------- */

function postgresFolder() {
  const said = spawnSync('pg_config', ['--bindir'], { encoding: 'utf8' }).stdout?.trim(), base = '/usr/lib/postgresql'
  const places = [process.env.PG_BIN, ...(existsSync(base) ? readdirSync(base).sort((a, b) => b - a).map(v => join(base, v, 'bin')) : []), said].filter(Boolean)
  const found = places.find(p => existsSync(join(p, 'initdb')))
  if (!found) throw new Error('PostgreSQL’s own programs (initdb, postgres) weren’t found. Install PostgreSQL 16, or set PG_BIN to their folder.')
  return found
}
/** A PostgreSQL of its own, with every migration of the site in it, one after the other, as the live database got them. stops: what to put
    away at the end (zodiac.mjs). */
export async function startDatabase(folder, stops) {
  const bin = postgresFolder(), port = await freePort(), data = join(folder, 'postgres')
  mkdirSync(data)
  // PostgreSQL doesn't run as the administrator: then it runs as nobody
  const as = process.getuid?.() === 0 ? { uid: 65534, gid: 65534 } : {}
  if (as.uid) chownSync(data, as.uid, as.gid)
  await run(join(bin, 'initdb'), ['-D', join(data, 'd'), '-U', 'demo', '-A', 'trust', '--no-sync'], { ...as, cwd: data })
  const server = spawn(join(bin, 'postgres'), ['-D', join(data, 'd'), '-p', String(port), '-k', data, '-c', 'listen_addresses=127.0.0.1', '-c', 'fsync=off'], { ...as, cwd: data, stdio: 'ignore' })
  const url = `postgres://demo@127.0.0.1:${port}/postgres`, db = new pg.Pool({ connectionString: url, max: 4 }), ended = new Promise(done => server.on('exit', done))
  const stop = async () => { await db.end().catch(() => {}); server.kill('SIGQUIT'); await ended }
  stops.push(stop)
  db.on('error', () => {})
  try {
    let version
    for (const until = Date.now() + 30_000; !version; await new Promise(r => setTimeout(r, 200))) try { version = (await db.query('SHOW server_version')).rows[0].server_version } catch (e) { if (Date.now() > until) throw new Error(`PostgreSQL didn't start: ${e.message}`) }
    const files = readdirSync(join(root, 'netlify/database/migrations')).filter(f => f.endsWith('.sql')).sort()
    for (const f of files) await db.query(readFileSync(join(root, 'netlify/database/migrations', f), 'utf8'))
    const { rows: [{ version: schema }] } = await db.query('SELECT version FROM cozmc_schema_version')
    if (schema !== SCHEMA_VERSION) throw new Error(`the migrations bring the database to version ${schema}, the server wants ${SCHEMA_VERSION}`)
    return { db, url, about: { software: `PostgreSQL ${version.split(' ')[0]}`, migrations: files.length, schema } }
  } catch (e) { await stop(); throw e }
}

/* ---------------- the functions and the front door ---------------- */

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.mp4': 'video/mp4', '.webmanifest': 'application/manifest+json', '.wasm': 'application/wasm' }

/** dist, functions: the built folders. env: the server's settings. */
export async function startSite({ folder, dist, functions, database, gateway, env }) {
  const port = await freePort(), origin = `http://localhost:${port}`, log = []
  /** What the steps can do at the front door: answer(path, asked, said) is told of every answer of the server's before the browser gets it. false: the browser never gets it. */
  const hooks = { answer: null }
  const settings = { PATH: process.env.PATH, HOME: folder, CONTEXT: 'dev', SITE_ID: 'demo', COZMC_ACCOUNT_ENABLED: '1', COZMC_ACCOUNT_ORIGIN: origin, DATABASE_URL: database.url, DEMO_GATEWAY: gateway.url, ...env }
  let child
  async function start() {
    const one = spawn(process.execPath, [join(import.meta.dirname, 'server.mjs'), functions, origin, ...FUNCTIONS], { cwd: root, env: settings, stdio: ['ignore', 'pipe', 'pipe', 'ipc'] })
    for (const out of [one.stdout, one.stderr]) out.on('data', d => { log.push(`[${one.pid}] ${d}`) })
    one.ended = new Promise(done => one.on('exit', () => { one.gone = true; done() }))
    one.port = await Promise.race([new Promise(done => one.on('message', m => m.ready && done(m.ready))), one.ended.then(() => { throw new Error(`the server didn't start:\n${log.slice(-5).join('')}`) })])
    child = one
  }
  const front = http.createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, origin).pathname)
    if (!path.startsWith('/api/')) {
      const file = join(dist, path === '/' ? 'index.html' : path)
      if (!file.startsWith(dist) || !extname(file) || !existsSync(file)) return res.writeHead(404).end()
      return res.writeHead(200, { ...netlifyHeaders(path), 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(readFileSync(file))
    }
    // no server, or one that dies while it answers: what a host says then
    const lost = () => { if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' }); res.end() }
    const chunks = []; for await (const c of req) chunks.push(c)
    if (!child || child.gone) return lost()
    const asked = Buffer.concat(chunks), on = http.request({ host: '127.0.0.1', port: child.port, method: req.method, path: req.url, headers: req.headers }, async answer => {
      const parts = []; try { for await (const c of answer) parts.push(c) } catch { return lost() }
      const said = Buffer.concat(parts), read = b => { try { return JSON.parse(b) } catch { return null } }
      if (await hooks.answer?.(path, read(asked), read(said)) === false) return lost()
      res.writeHead(answer.statusCode, answer.headers).end(said)
    })
    on.on('error', lost); on.end(asked)
  })
  await new Promise(done => front.listen(port, '127.0.0.1', done))
  await start()
  return { origin, log, hooks, start,
    /** The server's process ends at once, without a chance to finish anything (SIGKILL). */
    kill: () => { child.kill('SIGKILL'); return child.ended },
    /** The watch, now. */
    watch: () => new Promise((done, no) => { const c = child; c.on('message', function heard(m) { if (m.done) { c.off('message', heard); done() } }); c.ended.then(() => no(new Error('the server ended'))); c.send({ start: 'starprint-watch' }) }),
    stop: () => { child?.kill('SIGKILL'); front.closeAllConnections(); front.close() } }
}
