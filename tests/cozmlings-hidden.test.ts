/* Which builds leave Cozmlings out (vite.config.ts): the live site's (Netlify sets SITE_ID in its builds) while
   COZMLINGS_ON_LIVE (src/config.ts) is false, and any build made with VITE_COZMLINGS_HIDDEN=1; never a preview's or
   local work. And what such a build tells the outside world: the page's descriptions and the app manifest.
   `npm test`. The site itself, hidden: tests/cozmlings-hidden.browser.mjs. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { COZMLINGS_ON_LIVE } from '../src/config'
import { cozmlingsHidden, hideCozmlings, LIVE_SITE_ID } from '../vite.config'

test('the live site (Netlify project c0zmc) leaves Cozmlings out while COZMLINGS_ON_LIVE is false', () => {
  assert.equal(LIVE_SITE_ID, 'e7ab8d5b-45c4-4182-8bcf-efc3ed4e3609')
  assert.equal(cozmlingsHidden({ SITE_ID: LIVE_SITE_ID }), !COZMLINGS_ON_LIVE)
})

test('previews and local work keep them; VITE_COZMLINGS_HIDDEN=1 leaves them out anywhere', () => {
  assert.equal(cozmlingsHidden({}), false)
  assert.equal(cozmlingsHidden({ SITE_ID: '00000000-0000-0000-0000-000000000000' }), false)
  assert.equal(cozmlingsHidden({ VITE_COZMLINGS_HIDDEN: '1' }), true)
  assert.equal(cozmlingsHidden({ VITE_COZMLINGS_HIDDEN: '1', SITE_ID: '00000000-0000-0000-0000-000000000000' }), true)
})

test('a hidden build’s descriptions and app manifest don’t offer Cozmlings', () => {
  const plugin = hideCozmlings(true) as any
  plugin.configResolved({ publicDir: new URL('../public', import.meta.url).pathname })
  const html: string = plugin.transformIndexHtml(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))
  const descriptions = html.match(/<meta [^>]*description[^>]*>/g) ?? []
  assert.equal(descriptions.length, 3)
  for (const d of descriptions) assert.doesNotMatch(d, /cozmling/i)
  assert.match(html, /Apply to the COZMC Playtest Lab to try indie games early or get feedback on your own game\. Explore Starprints and the free arcade on Algorand\./)

  let emitted: { fileName: string; source: string } | undefined
  plugin.generateBundle.call({ emitFile: (file: typeof emitted) => { emitted = file }, error: (message: string) => { throw new Error(message) } })
  assert.equal(emitted?.fileName, 'manifest.webmanifest')
  const manifest = JSON.parse(emitted!.source)
  assert.doesNotMatch(emitted!.source, /cozmling/i)
  assert.deepEqual(manifest.shortcuts.map((s: { url: string }) => s.url), ['/#/arcade', '/#/leaderboard', '/#/card'])
  assert.match(manifest.description, /^Apply to the COZMC Playtest Lab/)
})

test('every build describes Starprints, not Cozmlings (the founder’s call, 24 Dec 2026)', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  const descriptions = html.match(/<meta [^>]*description[^>]*>/g) ?? []
  assert.equal(descriptions.length, 3)
  for (const d of descriptions) { assert.match(d, /Starprint/); assert.doesNotMatch(d, /cozmling/i) }
  const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8'))
  assert.match(manifest.description, /Starprint/)
  assert.doesNotMatch(manifest.description, /cozmling/i)
})

test('a build that shows Cozmlings leaves the page and the manifest as they are', () => {
  const plugin = hideCozmlings(false) as any
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.equal(plugin.transformIndexHtml(html), undefined)
  let emitted = false
  plugin.generateBundle.call({ emitFile: () => { emitted = true } })
  assert.equal(emitted, false)
})
