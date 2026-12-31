/* What the Holo Studio (src/holo/) publishes under public/ is what it should be: the renderer byte for byte, and the pictures and
   the signature with the catalog's sizes and checksums, the same as in the gallery. And the Studio sends nothing anywhere.
   tests/holo-studio.browser.mjs looks at the page itself in real Chrome. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { ZODIAC_STARPRINTS_ARTWORK } from '../src/gallery/additions/zodiac-starprints'
import { createPreviewPreset, validateCatalog } from '../src/holo/holo-adapter.mjs'
import { APPROVED_GALLERY } from '../src/gallery/content'
import { galleryView } from '../src/gallery/model'
import { HOLO_CATALOGS } from '../src/config'
import { eyesOf, listedArtwork } from '../src/holo/looks'
import { holoFiles } from '../scripts/holo-catalogs'

const at = (path: string) => new URL(`../${path}`, import.meta.url)
const sha256 = (path: string) => createHash('sha256').update(readFileSync(at(path))).digest('hex')
/** Every file under a folder, as paths from that folder. */
const filesIn = (folder: string): string[] => readdirSync(at(folder), { withFileTypes: true })
  .flatMap(e => e.isDirectory() ? filesIn(`${folder}/${e.name}`).map(f => `${e.name}/${f}`) : [e.name]).sort()

/** The supplied renderer (COZMC Galaxy v1.2, with its retry fix, the glow of the eyes, its rests on a slow device,
    and the foil tools of v1.3: galaxy.js is v1.3's own file, and cozmc-card.js takes its finish, angle, sweep, coverage and strokes). A change to any of these files must be a decision:
    look at the new file, then put its SHA-256 here. */
const KIT: Record<string, string> = {
  'assets/cozmc-holographic-card.png': '792406c18fe601eccac9d408b468f67927533414a6e9989d19bde4fb8b9a095f',
  'assets/cozmc-logo-seamed.png': '0db90f89ae0aae4cc0f7cc74301ba68399314ab063f4d914d29e1c0c29d3765c',
  'assets/nebula.webp': '53f332513519d659846444afc70bbb6e04f4d8aa43ec0434bdc5c1355fc08e6e',
  'cozmc-card.js': '64409147d5cc2a296ce9f6b6a9a4780924166bbffe85fc5e6256c48810cde999',
  'galaxy.js': 'fa5a0bb5dabd1f53b2915887425d3ed5114261a7d6b5f720de23b569c30edfc2',
  'nebula.js': '272416b18d58d80bf686f5882a9a41ffefd94e8f3a8575db72ad574e7c946a2e',
}

const readCatalog = (path: string) => validateCatalog(JSON.parse(readFileSync(at(`public${path}`), 'utf8')))
const catalog = readCatalog('/holo/zodiac-starprints/catalog.json'), signature = catalog.signature!

test('the card renderer in public/holo/kit/ is the supplied kit, byte for byte, and nothing else', () => {
  assert.deepEqual(filesIn('public/holo/kit'), Object.keys(KIT).sort())
  for (const [file, hash] of Object.entries(KIT)) assert.equal(sha256(`public/holo/kit/${file}`), hash, file)
})

test('the catalog passes the adapter\'s check, and public/holo/ holds nothing but the catalogs, the renderer, its frame and the lettering', () => {
  assert.equal(catalog.artworks.length, 12)
  const FONT = ['Gelasio-LICENSE.txt', 'Gelasio-Regular.ttf']
  assert.deepEqual(filesIn('public/holo'), [...FONT.map(f => `fonts/${f}`), 'frame/cozmc-holographic-card.webp', ...Object.keys(KIT).map(f => `kit/${f}`), ...HOLO_CATALOGS.map(c => c.replace('/holo/', ''))].sort())
  // the card's frame as the page loads it: made from the kit's own picture of it, at the same size (1060 x 1484)
  assert.equal(sha256('public/holo/frame/cozmc-holographic-card.webp'), '10259973d06f9502182ab85922077fe6c1df5b1ce555383d4588fde72313ee60')
  assert.equal(sha256('public/holo/fonts/Gelasio-Regular.ttf'), 'f71c2a85f0ea6b2346c8260761384716e8b74701790ef985313a4b222d8637a7')
})

test('every picture the catalog names, and the signature, is in public/ with the catalog\'s size and SHA-256', () => {
  const files = [signature, ...catalog.artworks.flatMap(a => a.variants)]
  assert.equal(files.length, 1 + 12 * 4)
  for (const { src, bytes, sha256: hash } of files) {
    assert.ok(existsSync(at(`public${src}`)), `${src} is missing from public/`)
    assert.equal(readFileSync(at(`public${src}`)).length, bytes, `${src}: size`)
    assert.equal(sha256(`public${src}`), hash, `${src}: SHA-256`)
  }
  assert.deepEqual(filesIn('public/artists'), [signature.src.replace('/artists/', '')], 'only the signature the cards use is published')
})

test('the catalog and the gallery show the same pictures, titles and alt text', () => {
  assert.deepEqual(
    catalog.artworks.map(a => ({ id: a.id, title: a.title, image: a.image })),
    ZODIAC_STARPRINTS_ARTWORK.map(a => ({ id: a.id, title: a.title, image: { src: a.image.src, width: a.image.width, alt: a.image.alt, smaller: a.image.smaller } })),
  )
  for (const a of ZODIAC_STARPRINTS_ARTWORK) assert.equal(a.description, `Art by ${catalog.collection.artist}.`, a.id)
})

test('every artwork the gallery shows can be tried in the Studio, in the gallery\'s pictures and words, and nothing else can', () => {
  const view = galleryView(APPROVED_GALLERY), tried = HOLO_CATALOGS.map(readCatalog)
  assert.deepEqual(tried.flatMap(c => c.artworks.map(a => `${c.collection.id}/${a.id}`)).sort(), view.collections.flatMap(c => view.artworkOf(c.id).map(a => `${c.id}/${a.id}`)).sort())
  for (const c of tried) for (const a of c.artworks) {
    const shown = view.artwork(c.collection.id, a.id)!
    assert.deepEqual([a.title, a.image.src, a.image.alt], [shown.title, shown.image.src, shown.image.alt], a.id)
    assert.equal(listedArtwork(a.id)?.title, a.title, `${a.id}: its line in src/holo/artworks.json`)
  }
})

test('the places of the eyes belong to artworks that can be tried, inside their pictures', () => {
  const places = JSON.parse(readFileSync(at('src/holo/eyes.json'), 'utf8')) as Record<string, number[][]>
  const tried = new Map(HOLO_CATALOGS.map(readCatalog).flatMap(c => c.artworks.map(a => [a.id, a] as const)))
  for (const [id, eyes] of Object.entries(places)) {
    assert.ok(tried.has(id), `${id} isn't in the Studio: take its line out of src/holo/eyes.json`)
    assert.deepEqual(eyesOf(id), eyes); assert.ok(eyes.length >= 1 && eyes.length <= 8, id)
    for (const [x, y, a, b, turn, ...more] of eyes) assert.ok(x > .05 && x < .95 && y > .05 && y < .95 && b > 0 && a >= b && a < .05 && Math.abs(turn) < 1.6 && !more.length, `${id}: ${[x, y, a, b, turn]}`)
  }
})

test('the catalogs made from the gallery are up to date (if not: npm run holo:catalogs)', () => {
  for (const [path, text] of holoFiles()) assert.equal(readFileSync(at(path), 'utf8'), text, `${path} is out of date: run npm run holo:catalogs`)
})

test('only BEX\'s own artworks carry BEX\'s signature; the others credit COZMC in letters', () => {
  for (const c of HOLO_CATALOGS.map(readCatalog).filter(c => c.collection.id !== 'zodiac-starprints')) for (const a of c.artworks) {
    const { card } = createPreviewPreset(c, a.id)
    assert.deepEqual([card.signature, card.artist, listedArtwork(a.id)!.artist], ['', 'COZMC', 'COZMC'], a.id)
  }
})

test('a picture in an open collection is a file of its own folder; a zodiac collection keeps its strict names', () => {
  const open = readCatalog('/holo/six-paths/catalog.json')
  const withPicture = (from: typeof catalog, src: string) => { const c = structuredClone(from), a = c.artworks[0]; a.image.src = a.variants[a.variants.length - 1].src = src; return () => validateCatalog(c) }
  for (const src of ['https://x.test/a.webp', '//x.test/a.webp', '/gallery/six-paths/../a.webp', '/gallery/six-paths/x/a.webp', '/gallery/six-paths/a.webp?x', '/gallery/six-paths/.webp', '/gallery/six-paths/a.png', '/gallery/cozmc-originals/cozmc-og.webp'])
    assert.throws(withPicture(open, src), /invalid_image_path/, src)
  assert.throws(withPicture(catalog, '/gallery/zodiac-starprints/other.webp'), /invalid_image_path/)
})

test('the Studio uses no wallet, chain or API, and its one request of its own is the catalog', () => {
  const files = readdirSync(at('src/holo')).filter(f => /\.(tsx?|mjs)$/.test(f))
  assert.ok(files.includes('HoloStudio.tsx') && files.includes('cardStage.tsx'))
  // (minting a look is a part of its own, HoloMint.tsx, which the Studio only loads in a build made for it; purchase.mjs says what a purchase is)
  assert.match(readFileSync(at('src/holo/HoloStudio.tsx'), 'utf8'), /const HoloMint = HOLO_MINT \? lazy\(\(\) => import\('\.\/HoloMint'\)/)
  for (const f of files.filter(f => !['HoloMint.tsx', 'purchase.mjs', 'purchase.d.mts'].includes(f))) assert.doesNotMatch(readFileSync(at(`src/holo/${f}`), 'utf8'), /use-wallet|algosdk|algonode|\/api\/|lib\/chain|cozmling\/account|document\.cookie|XMLHttpRequest|WebSocket|sendBeacon/, f)
  assert.match(readFileSync(at('src/holo/cardStage.tsx'), 'utf8'), /fetch\(path, \{ credentials: 'same-origin', redirect: 'error' \}\)/)
})
