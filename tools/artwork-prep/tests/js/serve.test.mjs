/** Integration tests of tools/serve.py: the real server, started with `python3 -B` on a free 127.0.0.1 port and
 *  asked over loopback with hand-written request lines (so "..", "%2e%2e" and "\" arrive as typed; an HTTP client
 *  library would tidy them away). Not a browser test. The public folder is generated in a temp folder and removed
 *  afterwards; it holds a few bytes of JSON, nothing real.
 */
import nodeTest from 'node:test'
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// The renderer kit (kit/) is not in every checkout: the website repository leaves it out on purpose.
const HAS_KIT = fs.existsSync(new URL('../../kit/cozmc-card.js', import.meta.url))
const skipped = (name, ..._rest) => nodeTest(name, { skip: 'the renderer kit (kit/) is not in this checkout' }, () => {})
const test = HAS_KIT ? nodeTest : Object.assign(skipped, { before() {}, after() {}, beforeEach() {}, afterEach() {} })

const TOOL = fileURLToPath(new URL('../../', import.meta.url))
const SERVE = path.join(TOOL, 'tools', 'serve.py')
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; "
  + "connect-src 'self' data:; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"

let temp
let publicDir
const servers = []

test.before(() => {
  temp = fs.mkdtempSync(path.join(os.tmpdir(), 'cozmc-serve-test-'))
  publicDir = path.join(temp, 'public')
  fs.mkdirSync(path.join(publicDir, 'gallery', 'test-collection'), { recursive: true })
  fs.writeFileSync(path.join(publicDir, 'catalog.json'), '{"synthetic":true}\n')
  fs.writeFileSync(path.join(publicDir, 'gallery', 'test-collection', 'test-one-96.webp'), 'RIFF\x04\x00\x00\x00WEBP')
  fs.writeFileSync(path.join(publicDir, 'mark.svg'), '<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>')
  fs.writeFileSync(path.join(publicDir, '.hidden.json'), '{"hidden":true}\n')
  fs.writeFileSync(path.join(publicDir, 'notes.txt'), 'not a served type\n')
  fs.mkdirSync(path.join(publicDir, 'folder.json'))
  // Outside the public folder: nothing below may ever return these bytes.
  fs.writeFileSync(path.join(temp, 'secret.json'), '{"secret":"outside-the-root"}\n')
  fs.symlinkSync(path.join(temp, 'secret.json'), path.join(publicDir, 'link-out.json'))
  fs.symlinkSync('../secret.json', path.join(publicDir, 'link-out-relative.json'))
  fs.symlinkSync(temp, path.join(publicDir, 'outside'))
  fs.symlinkSync('catalog.json', path.join(publicDir, 'link-in.json'))
  fs.symlinkSync(path.join(TOOL, 'docs'), path.join(publicDir, 'docs'))
  spawnSync('mkfifo', [path.join(publicDir, 'pipe.json')])
})

test.after(() => {
  for (const server of servers) server.kill()
  fs.rmSync(temp, { recursive: true, force: true })
})

/** Starts the server on a free port and resolves with its port once it has printed its address. */
function start(extra = []) {
  return new Promise((resolve, reject) => {
    const child = spawn('python3', ['-B', SERVE, '--public', publicDir, '--port', '0', ...extra], { cwd: TOOL })
    servers.push(child)
    let printed = ''
    child.stdout.on('data', chunk => {
      printed += chunk
      const match = /^Serving on http:\/\/127\.0\.0\.1:(\d+)\/\nReview page: http:\/\/127\.0\.0\.1:\1\/web\/preview\/\n/.exec(printed)
      if (match) resolve({ port: Number(match[1]), printed })
    })
    child.on('exit', code => reject(new Error(`serve.py exited with ${code}`)))
  })
}

/** Sends one request exactly as written and returns the parsed response. */
function raw(port, requestLine, { host = `127.0.0.1:${port}`, address = '127.0.0.1' } = {}) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, address)
    const chunks = []
    socket.setTimeout(5000, () => socket.destroy(new Error('timed out')))
    socket.on('connect', () => socket.write(`${requestLine}\r\n${host === null ? '' : `Host: ${host}\r\n`}\r\n`))
    socket.on('data', chunk => chunks.push(chunk))
    socket.on('error', reject)
    socket.on('close', () => {
      const all = Buffer.concat(chunks)
      const split = all.indexOf('\r\n\r\n')
      const head = all.subarray(0, split < 0 ? all.length : split).toString('latin1').split('\r\n')
      const headers = Object.fromEntries(head.slice(1).map(line => [line.slice(0, line.indexOf(':')).toLowerCase(), line.slice(line.indexOf(':') + 1).trim()]))
      resolve({ status: Number(head[0].split(' ')[1]), headers, body: split < 0 ? '' : all.subarray(split + 4).toString('latin1'), all: all.toString('latin1') })
    })
  })
}
const get = (port, target, options) => raw(port, `GET ${target} HTTP/1.1`, options)

let plain
test('prints the address it serves, on 127.0.0.1, as soon as it listens', async () => {
  plain = await start()
  assert.ok(plain.port > 0)
})

test('serves the three roots with the right types, no-store and nosniff, and no policy without --csp', async () => {
  const expected = {
    '/catalog.json': 'application/json; charset=utf-8',
    '/gallery/test-collection/test-one-96.webp': 'image/webp',
    '/web/preview/': 'text/html; charset=utf-8',
    '/web/preview/index.html': 'text/html; charset=utf-8',
    '/web/preview/preview.mjs': 'text/javascript; charset=utf-8',
    '/web/preview/preview.css': 'text/css; charset=utf-8',
    '/web/holo-adapter.mjs': 'text/javascript; charset=utf-8',
    '/kit/cozmc-card.js': 'text/javascript; charset=utf-8',
    '/kit/galaxy.js': 'text/javascript; charset=utf-8',
    '/kit/assets/nebula.webp': 'image/webp',
    '/kit/assets/cozmc-logo-seamed.png': 'image/png',
  }
  for (const [target, type] of Object.entries(expected)) {
    const response = await get(plain.port, target)
    assert.equal(response.status, 200, target)
    assert.equal(response.headers['content-type'], type, target)
    assert.equal(response.headers['cache-control'], 'no-store', target)
    assert.equal(response.headers['x-content-type-options'], 'nosniff', target)
    assert.equal(response.headers['cross-origin-resource-policy'], 'same-origin', target)
    assert.equal(response.headers['content-security-policy'], undefined, target)
    assert.equal(Number(response.headers['content-length']), Buffer.byteLength(response.body, 'latin1'), target)
  }
  assert.equal((await get(plain.port, '/catalog.json')).body, '{"synthetic":true}\n')
  assert.equal((await get(plain.port, '/kit/cozmc-card.js')).body, fs.readFileSync(path.join(TOOL, 'kit', 'cozmc-card.js'), 'latin1'))
})

test('a query string is ignored, a symlink that stays inside the root is followed, localhost is accepted', async () => {
  assert.equal((await get(plain.port, '/catalog.json?holo=off&x=../../secret.json')).status, 200)
  assert.equal((await get(plain.port, '/web/preview/?holo=off')).status, 200)
  assert.equal((await get(plain.port, '/link-in.json')).body, '{"synthetic":true}\n')
  // Judged by where the real file is: a link that leaves the folder and comes back in names a file inside it.
  assert.equal((await get(plain.port, '/outside/public/catalog.json')).body, '{"synthetic":true}\n')
  // Python's http.server reduces leading slashes to one before the handler sees the path.
  assert.equal((await get(plain.port, '//catalog.json')).status, 200)
  assert.equal((await get(plain.port, '/catalog.json', { host: `localhost:${plain.port}` })).status, 200)
  assert.equal((await get(plain.port, '/catalog.json', { host: `LOCALHOST:${plain.port}` })).status, 200)
})

test('HEAD gives the headers without the body; /favicon.ico is an empty 204', async () => {
  const head = await raw(plain.port, 'HEAD /catalog.json HTTP/1.1')
  assert.equal(head.status, 200)
  assert.equal(head.headers['content-length'], '19')
  assert.equal(head.body, '')
  const missing = await raw(plain.port, 'HEAD /nope.json HTTP/1.1')
  assert.equal(missing.status, 404)
  assert.equal(missing.body, '')
  const icon = await get(plain.port, '/favicon.ico')
  assert.equal(icon.status, 204)
  assert.equal(icon.body, '')
})

test('404 for everything else: folders, other file types, the tool’s own files, hidden files', async () => {
  const targets = ['/', '/index.html', '/web', '/web/', '/web/preview', '/kit', '/kit/', '/kit/assets/', '/gallery/', '/gallery/test-collection/',
    '/nope.json', '/notes.txt', '/.hidden.json', '/folder.json', '/folder.json/', '/pipe.json',
    '/web/holo-adapter.d.mts', '/web/react/HoloPreview.tsx', '/kit/RETRY-PATCH.patch',
    '/docs/SPEC.md', '/tools/serve.py', '/cozmc_prep/codes.py', '/VERSION', '/tests/js/fixtures.mjs', '/web/../tests/js/fixtures.mjs',
    '/catalog.JSON', '/CATALOG.json', '/catalog.json/', '/catalog.json/x', '/catalog.json.', '/catalog']
  for (const target of targets) {
    const response = await get(plain.port, target)
    assert.equal(response.status, 404, target)
    assert.equal(response.body, 'Not Found\n', target)
  }
})

test('nothing outside a root is ever returned: traversal, encodings, backslashes, symlinks', async () => {
  const targets = [
    '/../secret.json', '/gallery/../../secret.json', '/gallery/test-collection/../../../secret.json',
    '/%2e%2e/secret.json', '/%2E%2E/secret.json', '/.%2e/secret.json', '/%2e./secret.json', '/..%2fsecret.json', '/..%2Fsecret.json',
    '/%252e%252e/secret.json', '/..%5csecret.json', '/..\\secret.json', '/gallery\\..\\..\\secret.json',
    '/./catalog.json', '/gallery//test-collection/test-one-96.webp', '/gallery/./test-collection/test-one-96.webp',
    '/link-out.json', '/link-out-relative.json', '/outside/secret.json', '/outside/notes.json', '/docs/SPEC.md',
    '/kit/../docs/SPEC.md', '/kit/%2e%2e/docs/SPEC.md', '/kit/..%2fweb/holo-adapter.mjs', '/web/../kit/galaxy.js', '/web/preview/../../tools/serve.py',
    '/kit/../../../../../../etc/passwd', '/%2e%2e/%2e%2e/%2e%2e/etc/passwd', '//etc/passwd', '/etc/passwd',
    '/catalog.json%00', '/catalog.json%00.png', '/%00/catalog.json', '/catalog.json%0a', '/cata%0dlog.json', '/catalog%7f.json',
    '/%c0%ae%c0%ae/secret.json', '/%ff/catalog.json', '/%e0%80%ae%e0%80%ae/secret.json',
    'catalog.json', '../secret.json', `http://127.0.0.1:${plain.port}/catalog.json`, 'file:///etc/passwd', '*',
  ]
  for (const target of targets) {
    const response = await get(plain.port, target)
    assert.equal(response.status, 404, target)
    assert.ok(!response.all.includes('outside-the-root') && !response.all.includes('root:') && !response.all.includes('build specification'), target)
  }
})

test('other methods are refused and malformed requests answered without echoing them', async () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    const response = await raw(plain.port, `${method} /catalog.json HTTP/1.1`)
    assert.equal(response.status, 405, method)
    assert.equal(response.headers.allow, 'GET, HEAD', method)
    assert.ok(!response.body.includes('synthetic'), method)
  }
  for (const line of ['TRACE /catalog.json HTTP/1.1', 'CONNECT 127.0.0.1:1 HTTP/1.1', 'MARKER-METHOD /marker-path HTTP/1.1']) {
    const response = await raw(plain.port, line)
    assert.equal(response.status, 501, line)
    assert.ok(!/marker|synthetic/i.test(response.all), line)
  }
  // A request line the base class cannot parse is answered 400 or 505, some in the oldest style: a body and no headers.
  for (const line of ['GET /marker-path HTTP/9.9', 'GET /marker-path HTTP/1.1 marker-extra', 'GET /marker-path HTTP/x', 'GET', 'marker-nonsense']) {
    const response = await raw(plain.port, line)
    // Exactly these two bodies, nothing looser: which lines get which depends on the Python release.
    assert.ok([400, 505].includes(response.status) || ['Bad Request\n', 'HTTP Version Not Supported\n'].includes(response.all), `${line} -> ${JSON.stringify(response.all.slice(0, 80))}`)
    assert.ok(!/marker/i.test(response.all), line)
  }
  const missing = await get(plain.port, '/marker-path-<script>alert(1)</script>.json')
  assert.equal(missing.status, 404)
  assert.ok(!/marker|script/i.test(missing.all))
})

test('a request that names another host is refused (a page elsewhere pointing a name at 127.0.0.1)', async () => {
  for (const host of ['evil.example', `evil.example:${plain.port}`, '127.0.0.1', `127.0.0.1:${plain.port + 1}`, `127.0.0.1:${plain.port}.evil.example`, '', null]) {
    const response = await get(plain.port, '/catalog.json', { host })
    assert.equal(response.status, 403, String(host))
    assert.ok(!response.body.includes('synthetic'), String(host))
  }
})

test('an SVG is served so that it stays inert when opened as a page', async () => {
  const response = await get(plain.port, '/mark.svg')
  assert.equal(response.status, 200)
  assert.equal(response.headers['content-type'], 'image/svg+xml')
  assert.equal(response.headers['content-security-policy'], "default-src 'none'; style-src 'unsafe-inline'; sandbox")
})

test('listens on 127.0.0.1 only', async t => {
  const outside = Object.values(os.networkInterfaces()).flat().find(item => item && item.family === 'IPv4' && !item.internal)
  if (!outside) return t.skip('this machine has no non-loopback IPv4 address to try')
  await assert.rejects(get(plain.port, '/catalog.json', { address: outside.address }), /ECONNREFUSED|EHOSTUNREACH|timed out/)
})

test('--csp sends the website policy, enforced, on every answer', async () => {
  const strict = await start(['--csp'])
  for (const [target, status] of [['/web/preview/', 200], ['/catalog.json', 200], ['/nope.json', 404], ['/favicon.ico', 204]]) {
    const response = await get(strict.port, target)
    assert.equal(response.status, status, target)
    assert.equal(response.headers['content-security-policy'], CSP, target)
    assert.equal(response.headers['content-security-policy-report-only'], undefined, target)
  }
  const refused = await raw(strict.port, 'POST /catalog.json HTTP/1.1')
  assert.equal(refused.headers['content-security-policy'], CSP)
  // Both policies reach an SVG: the browser applies each of them.
  const svg = await get(strict.port, '/mark.svg')
  assert.ok(svg.all.includes(`Content-Security-Policy: ${CSP}`) && svg.all.includes("Content-Security-Policy: default-src 'none'"))
})

test('refuses to start without an existing --public folder, and says so without serving', () => {
  const run = args => spawnSync('python3', ['-B', SERVE, ...args], { cwd: TOOL, encoding: 'utf8', timeout: 10000 })
  for (const args of [[], ['--public', path.join(temp, 'missing')], ['--public', path.join(publicDir, 'catalog.json')], ['--public', publicDir, '--port', '70000'],
    ['--public', publicDir, '--port', String(plain.port)]]) {
    const result = run(args)
    assert.equal(result.status, 2, args.join(' '))
    assert.equal(result.stdout, '', args.join(' '))
  }
})

test('running the server leaves no bytecode or other new file in the tool folder', () => {
  const stray = []
  const walk = folder => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      if (entry.name === '__pycache__' || entry.name.endsWith('.pyc')) stray.push(path.join(folder, entry.name))
      else if (entry.isDirectory()) walk(path.join(folder, entry.name))
    }
  }
  walk(path.join(TOOL, 'tools'))
  walk(path.join(TOOL, 'web'))
  walk(path.join(TOOL, 'kit'))
  assert.deepEqual(stray, [])
})
