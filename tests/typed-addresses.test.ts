/* Pages as people type them (cozmc.live/arcade): the server's rules in netlify.toml and the page's own list (src/App.tsx) name the same ones, and what
   isn't there gets a page with ways on. */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'

const app = readFileSync('src/App.tsx', 'utf8'), toml = readFileSync('netlify.toml', 'utf8')
const between = (from: string, to: string) => { const at = app.indexOf(from); assert.ok(at > 0, from); return app.slice(at, app.indexOf(to, at)) }
const tabs = [...between('const TABS', '\n]').matchAll(/id: '([\w-]+)'/g)].map(m => m[1])
const moved = Object.fromEntries([...between('const MOVED', '\n}').matchAll(/'?([\w-]+)'?: '([\w-]+\/[\w-]+)'/g)].map(m => [m[1], m[2]]))
const rules = toml.split('[[redirects]]').slice(1).map(r => Object.fromEntries([...r.matchAll(/^\s*(\w+) = "?([^"\n]+)"?/gm)].map(m => [m[1], m[2]]))).filter(r => r.from.startsWith('/'))

test('every page can be typed by its name, and stays on the address that was typed', () => {
  const names = [...new Set([...tabs.filter(t => t !== 'cozmling'), 'holo-studio', 'zodiac', ...Object.keys(moved)])].sort()   // (the Holo Studio is in TABS since 31 Dec 2026)
  assert.ok(names.length > 15); assert.deepEqual(rules.map(r => r.from.replace(/^\/|\/\*$/g, '')).sort(), names)
  for (const r of rules) {
    const name = r.from.replace(/^\/|\/\*$/g, '')
    assert.equal(r.to, `/#/${name}${r.from.endsWith('/*') ? '/:splat' : ''}`); assert.equal(r.status, '302'); assert.equal(r.force, undefined, 'a file with such an address is still that file')
    assert.ok(!existsSync(`public/${name}`) || !r.from.endsWith('*'), `public/${name} is a folder of files`)
  }
})
test('each name leads to a page that is there', () => {
  const pages = between('const SECTIONS', '\n}')
  for (const [name, to] of Object.entries(moved)) { const [tab, page] = to.split('/'); assert.ok(tabs.includes(tab) && pages.includes(`id: '${page}'`), `${name}: ${to}`) }
})
test('an address with nothing there says so, in one file without a script, with ways on that exist', () => {
  const page = readFileSync('public/404.html', 'utf8'), ways = [...page.matchAll(/<a href="([^"]+)"/g)].map(m => m[1])
  assert.doesNotMatch(page, /<script/); assert.equal(ways[0], '/'); assert.ok(ways.length >= 4)
  for (const way of ways.slice(1)) assert.ok(tabs.includes(way.split('/')[2]), way)
  for (const [, file] of page.matchAll(/(?:src|href)="(\/(?!#)[\w./-]+)"/g)) assert.ok(existsSync(`public${file}`), file)
})
