/* Speed: the first screen gets what it needs first. The header wordmark's preload must match the header picture
   exactly (or phones would download it twice), the Home card's preload is for wide screens only, and work that can
   wait (the videos, the ticker's chain data) waits until the page has settled. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { isSettled, settleNowForTests, whenSettled } from '../src/lib/settled'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}=(?:"([^"]*)"|\\{?"([^"]*)"\\}?)`, 'i'))?.slice(1).find(v => v !== undefined)

test('the wordmark preload in index.html matches the header picture in App.tsx', () => {
  const preload = read('index.html').match(/<link rel="preload" as="image" href="\/assets\/cozmc-wordmark[^>]*>/)?.[0]
  const header = read('src/App.tsx').match(/<a className="logo"[^>]*><img [^>]*>/)?.[0]
  assert.ok(preload, 'index.html preloads the wordmark')
  assert.ok(header, 'App.tsx has the header wordmark')
  assert.equal(attr(preload, 'imagesrcset'), attr(header, 'srcSet'))
  assert.equal(attr(preload, 'imagesizes'), attr(header, 'sizes'))
  assert.equal(attr(preload, 'href'), attr(header, 'src'))
})

test('the Home card face is preloaded only where it sits beside the welcome', () => {
  const preload = read('index.html').match(/<link rel="preload" as="image" href="\/assets\/card-face\.webp"[^>]*>/)?.[0]
  assert.ok(preload, 'index.html preloads the card face')
  assert.equal(attr(preload, 'media'), '(min-width: 861px)')
  assert.match(read('src/styles.css'), /@media \(max-width: 860px\) \{\s*\.hero \{ grid-template-columns: minmax\(0, 1fr\) \}/, 'the hero turns to one column at 860px')
})

test('work that can wait runs once the page settles, and can be called off', () => {
  const ran: string[] = []
  whenSettled(() => ran.push('video'))
  const cancel = whenSettled(() => ran.push('cancelled'))
  cancel()
  assert.equal(isSettled(), false, 'outside a browser nothing settles by itself')
  assert.deepEqual(ran, [])
  settleNowForTests()
  assert.equal(isSettled(), true)
  assert.deepEqual(ran, ['video'])
  whenSettled(() => ran.push('later'))
  assert.deepEqual(ran, ['video', 'later'], 'after settling, at once')
})
