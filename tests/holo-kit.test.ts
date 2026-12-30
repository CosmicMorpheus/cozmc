/* What the Holo Studio (src/holo/) publishes under public/ is what it should be: the renderer byte for byte, and the pictures and
   the signature with the catalog's sizes and checksums, the same as in the gallery. And the Studio sends nothing anywhere.
   tests/holo-studio.browser.mjs looks at the page itself in real Chrome. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ZODIAC_STARPRINTS_ARTWORK } from '../src/gallery/additions/zodiac-starprints'
import { validateCatalog } from '../src/holo/holo-adapter.mjs'

const at = (path: string) => new URL(`../${path}`, import.meta.url)
const sha256 = (path: string) => createHash('sha256').update(readFileSync(at(path))).digest('hex')
/** Every file under a folder, as paths from that folder. */
const filesIn = (folder: string): string[] => readdirSync(at(folder), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? filesIn(`${folder}/${e.name}`).map(f => `${e.name}/${f}`) : [e.name]).sort()

/** The supplied renderer (COZMC Galaxy v1.2, with its retry fix). A change to any of these files must be a decision:
    look at the new file, then put its SHA-256 here. */
const KIT: Record<string, string> = {
  'assets/cozmc-holographic-card.png': '792406c18fe601eccac9d408b468f67927533414a6e9989d19bde4fb8b9a095f',
  'assets/cozmc-logo-seamed.png': '0db90f89ae0aae4cc0f7cc74301ba68399314ab063f4d914d29e1c0c29d3765c',
  'assets/nebula.webp': '53f332513519d659846444afc70bbb6e04f4d8aa43ec0434bdc5c1355fc08e6e',
  'cozmc-card.js': '987e85b6bf07b7e04992ec3966579e29ed266be3fe48c1964515acd9f10df8a1',
  'galaxy.js': '0361b63000cdc41ab7ffa98c69f620009ea2e7df7b0af5500c29e78f93f4c5e5',
  'nebula.js': '272416b18d58d80bf686f5882a9a41ffefd94e8f3a8575db72ad574e7c946a2e',
}

const catalog = validateCatalog(JSON.parse(readFileSync(at('public/holo/zodiac-starprints/catalog.json'), 'utf8')))

test('the card renderer in public/holo/kit/ is the supplied kit, byte for byte, and nothing else', () => {
  assert.deepEqual(filesIn('public/holo/kit'), Object.keys(KIT).sort())
  for (const [file, hash] of Object.entries(KIT)) assert.equal(sha256(`public/holo/kit/${file}`), hash, file)
})

test('the catalog passes the adapter\'s check, and public/holo/ holds nothing but it, the renderer, its frame and the lettering', () => {
  assert.equal(catalog.artworks.length, 12)
  const FONT = ['Gelasio-LICENSE.txt', 'Gelasio-Regular.ttf']
  assert.deepEqual(filesIn('public/holo'), [...FONT.map(f => `fonts/${f}`), 'frame/cozmc-holographic-card.webp', ...Object.keys(KIT).map(f => `kit/${f}`), 'zodiac-starprints/catalog.json'].sort())
  // the card's frame as the page loads it: made from the kit's own picture of it, at the same size (1060 x 1484)
  assert.equal(sha256('public/holo/frame/cozmc-holographic-card.webp'), '10259973d06f9502182ab85922077fe6c1df5b1ce555383d4588fde72313ee60')
  assert.equal(sha256('public/holo/fonts/Gelasio-Regular.ttf'), 'f71c2a85f0ea6b2346c8260761384716e8b74701790ef985313a4b222d8637a7')
})

test('every picture the catalog names, and the signature, is in public/ with the catalog\'s size and SHA-256', () => {
  const files = [catalog.signature, ...catalog.artworks.flatMap(a => a.variants)]
  assert.equal(files.length, 1 + 12 * 4)
  for (const { src, bytes, sha256: hash } of files) {
    assert.ok(existsSync(at(`public${src}`)), `${src} is missing from public/`)
    assert.equal(readFileSync(at(`public${src}`)).length, bytes, `${src}: size`)
    assert.equal(sha256(`public${src}`), hash, `${src}: SHA-256`)
  }
  assert.deepEqual(filesIn('public/artists'), [catalog.signature.src.replace('/artists/', '')], 'only the signature the cards use is published')
})

test('the catalog and the gallery show the same pictures, titles and alt text', () => {
  assert.deepEqual(
    catalog.artworks.map(a => ({ id: a.id, title: a.title, image: a.image })),
    ZODIAC_STARPRINTS_ARTWORK.map(a => ({ id: a.id, title: a.title, image: { src: a.image.src, width: a.image.width, alt: a.image.alt, smaller: a.image.smaller } })),
  )
  for (const a of ZODIAC_STARPRINTS_ARTWORK) assert.equal(a.description, `Art by ${catalog.collection.artist}.`, a.id)
})

test('the Studio uses no wallet, chain or API, and its one request of its own is the catalog', () => {
  const files = readdirSync(at('src/holo')).filter(f => /\.(tsx?|mjs)$/.test(f))
  assert.ok(files.includes('HoloStudio.tsx') && files.includes('cardStage.tsx'))
  for (const f of files) assert.doesNotMatch(readFileSync(at(`src/holo/${f}`), 'utf8'), /use-wallet|algosdk|algonode|\/api\/|lib\/chain|cozmling\/account|document\.cookie|XMLHttpRequest|WebSocket|sendBeacon/, f)
  assert.match(readFileSync(at('src/holo/cardStage.tsx'), 'utf8'), /fetch\(path, \{ credentials: 'same-origin', redirect: 'error' \}\)/)
})
