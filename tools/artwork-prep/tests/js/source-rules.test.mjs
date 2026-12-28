/** Source scans of the web files: text searches over the files as written, not behaviour tests and not a parser.
 *  They catch a forbidden API or an inline script being typed in later; they prove nothing about what runs.
 *  (What the adapter does at run time is in the other test files here; the page is checked in a real browser.)
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB = fileURLToPath(new URL('../../web/', import.meta.url))
const read = name => fs.readFileSync(path.join(WEB, name), 'utf8')
/** Ways to send or fetch that the browser suite's request log does not see, or sees only through a WebSocket trap
    (tests/browser/harness.mjs). No file under web/ may name one. */
const OTHER_CHANNELS = [/WebSocket/, /EventSource/, /sendBeacon/, /RTCPeerConnection/, /importScripts/, /\bwss?:/i]
/** The code without its comments (none of these files has "//" or a block-comment opener inside a string or pattern). */
const code = text => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1')

const adapter = code(read('holo-adapter.mjs'))
const page = code(read('preview/preview.mjs'))
const html = read('preview/index.html')
const css = read('preview/preview.css')

test('the adapter never names the page address, storage, cookies, wallets or another way to make a request', () => {
  const forbidden = [/\blocation\b/, /\bhistory\b/, /localStorage/, /sessionStorage/, /indexedDB/, /\bcookie/i, /\bwallet/i, /\bnavigator\b/,
    /XMLHttpRequest/, /WebSocket/, /EventSource/, /sendBeacon/, /\bimport\s*\(/, /\bWorker\b/, /\bopen\s*\(/, /postMessage/]
  for (const pattern of forbidden) assert.doesNotMatch(adapter, pattern)
})

test('the adapter has one place that fetches, and it is given only a catalog file path', () => {
  assert.equal(adapter.match(/\bfetcher\(/g).length, 1)
  assert.match(adapter, /fetcher\(file\.src, \{ credentials: 'omit', redirect: 'error' \}\)/)
  assert.equal(adapter.match(/\bfetch\b/g).length, 1, 'only the default argument names fetch')
  assert.match(adapter, /fetcher = globalThis\.fetch/)
})

test('neither the adapter nor the page writes markup or runs text as code', () => {
  for (const source of [adapter, page]) {
    for (const pattern of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function/, /setAttribute\(\s*['"]on/, /srcdoc/, /javascript:/]) {
      assert.doesNotMatch(source, pattern)
    }
  }
})

test('the page imports only the adapter and fetches only the catalog', () => {
  assert.deepEqual([...page.matchAll(/from '([^']+)'/g)].map(match => match[1]), ['../holo-adapter.mjs'])
  assert.deepEqual([...page.matchAll(/\bfetch\(([^,)]+)/g)].map(match => match[1]), ["'/catalog.json'"])
  for (const pattern of [/localStorage/, /sessionStorage/, /\bcookie/i, /\bwallet/i, /https?:\/\//, ...OTHER_CHANNELS]) assert.doesNotMatch(page, pattern)
})

test('no file under web/ names another way to reach the network: sockets, event streams, beacons, peer connections, worker imports', () => {
  // Every file there is, so one added later is scanned too. Script files without their comments; the rest whole.
  const names = fs.readdirSync(WEB, { recursive: true, withFileTypes: true }).filter(entry => entry.isFile())
    .map(entry => path.relative(WEB, path.join(entry.parentPath, entry.name)).split(path.sep).join('/')).sort()
  assert.deepEqual(names, ['holo-adapter.d.mts', 'holo-adapter.mjs', 'preview/index.html', 'preview/preview.css', 'preview/preview.mjs', 'react/HoloPreview.tsx'])
  for (const name of names) {
    const source = /\.(mjs|mts|tsx)$/.test(name) ? code(read(name)) : read(name)
    for (const pattern of OTHER_CHANNELS) assert.doesNotMatch(source, pattern, name)
  }
  // The patterns can tell: each form a page could use is caught.
  for (const sample of ["new WebSocket('ws://localhost:1/collect')", 'new WebSocket(`wss://${host}/x`)', "new EventSource('/events')",
    "navigator.sendBeacon('/log', data)", 'new RTCPeerConnection()', 'new webkitRTCPeerConnection()', "importScripts('/x.js')", '<a href="WS://x">']) {
    assert.ok(OTHER_CHANNELS.some(pattern => pattern.test(sample)), sample)
  }
})

test('index.html has no inline script, handler or style, and loads the scripts in the required order', () => {
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)]
  assert.deepEqual(scripts.map(([, attributes]) => /src="([^"]+)"/.exec(attributes)?.[1]),
    ['/kit/galaxy.js', '/kit/nebula.js', '/kit/cozmc-card.js', '/web/preview/preview.mjs'])
  for (const [, , body] of scripts) assert.equal(body.trim(), '')
  assert.ok(scripts.slice(0, 3).every(([, attributes]) => !/type=/.test(attributes)), 'the kit scripts are plain scripts')
  assert.match(scripts[3][1], /type="module"/)
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i)
  assert.doesNotMatch(html, /<style\b|\sstyle\s*=/i)
  assert.doesNotMatch(html, /https?:\/\/|javascript:|<iframe|<object|<embed|<base\b/i)
})

test('index.html has the fixed notice, a status line, and a Retry button that starts hidden', () => {
  assert.ok(html.includes('Preview only. Not approved for release. Mint status unknown.'))
  assert.match(html, /<p id="status" role="status"/)
  assert.match(html, /<button id="retry" type="button" hidden>Retry<\/button>/)
  for (const id of ['artwork', 'foil', 'stars', 'tilt', 'pause', 'save', 'mount']) assert.ok(html.includes(`id="${id}"`), id)
  for (const text of ['Shimmer', 'Save Studio preset', 'Pause motion']) assert.ok(html.includes(text), text)
})

test('the stylesheet makes the hidden attribute win, and loads nothing', () => {
  assert.match(css, /\[hidden\]\s*\{\s*display:\s*none\s*!important;?\s*\}/)
  assert.doesNotMatch(css, /@import|url\(|https?:/)
})

/** The plain-quoted string literals of a source text. A small scanner that knows quotes, backticks with their
    placeholders, and comments; it does not know pattern literals, and these files keep quotes out of theirs. */
function plainStrings(text) {
  const found = []
  const templates = [] // brace depth at which each open template literal's placeholder began
  let depth = 0
  let index = 0
  const template = () => {
    while (index < text.length && text[index] !== '`') {
      if (text[index] === '\\') index++
      else if (text[index] === '$' && text[index + 1] === '{') {
        templates.push(depth++)
        index += 2
        return
      }
      index++
    }
    index++
  }
  while (index < text.length) {
    const char = text[index]
    if (char === '/' && text[index + 1] === '/') index = text.indexOf('\n', index) < 0 ? text.length : text.indexOf('\n', index)
    else if (char === '/' && text[index + 1] === '*') index = text.indexOf('*/', index) + 2
    else if (char === "'" || char === '"') {
      let end = index + 1
      while (text[end] !== char && text[end] !== '\n' && end < text.length) end += text[end] === '\\' ? 2 : 1
      found.push(text.slice(index + 1, end))
      index = end + 1
    } else if (char === '`') {
      index++
      template()
    } else if (char === '{') {
      depth++
      index++
    } else if (char === '}') {
      depth--
      index++
      if (templates.length && templates[templates.length - 1] === depth) {
        templates.pop()
        template()
      }
    } else index++
  }
  return found
}

test('no dollar-brace placeholder sits inside plain quotes in any web source file', () => {
  // The website's own test fails on these: a placeholder only works inside backticks.
  assert.deepEqual(plainStrings('a(\'x${y}\', `p${q ? \'${r}\' : `${s}"${t}"`}`, "${u}") // \'${v}\''), ['x${y}', '${r}', '${u}'])
  for (const name of ['holo-adapter.mjs', 'holo-adapter.d.mts', 'preview/preview.mjs', 'react/HoloPreview.tsx']) {
    const strings = plainStrings(read(name))
    assert.ok(strings.length > 5, name)
    assert.deepEqual(strings.filter(value => /\$\{/.test(value)), [], name)
  }
})
