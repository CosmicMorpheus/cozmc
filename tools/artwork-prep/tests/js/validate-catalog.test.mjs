/** Unit tests of validateCatalog (web/holo-adapter.mjs) over a synthetic catalog from fixtures.mjs.
 *  Plain Node, no browser and no real artwork: each test damages one thing and expects one error code.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { validateCatalog } from '../../web/holo-adapter.mjs'
import { makeCatalog } from './fixtures.mjs'

/** Runs `damage` on a fresh valid catalog and expects validateCatalog to throw exactly `code`. */
function rejects(code, damage, options) {
  const catalog = makeCatalog(options)
  const replaced = damage(catalog)
  assert.throws(() => validateCatalog(replaced === undefined ? catalog : replaced), { name: 'Error', message: code })
}
const first = catalog => catalog.artworks[0]
const primary = catalog => first(catalog).variants.at(-1)
/** Sets one image address everywhere it must agree, so only the address itself is wrong. */
const setPrimarySrc = (catalog, src) => { primary(catalog).src = src; first(catalog).image.src = src }

test('accepts the synthetic catalog and returns the same object', () => {
  const catalog = makeCatalog()
  assert.equal(validateCatalog(catalog), catalog)
})

test('accepts an open collection without signs', () => {
  const catalog = makeCatalog({ kind: 'open' })
  assert.equal(validateCatalog(catalog), catalog)
})

test('accepts a catalog parsed from JSON, a frozen one, and leaves it unchanged', () => {
  const text = JSON.stringify(makeCatalog())
  const catalog = JSON.parse(text, (_key, value) => (value && typeof value === 'object' ? Object.freeze(value) : value))
  validateCatalog(catalog)
  assert.equal(JSON.stringify(catalog), text)
})

test('accepts the other mint states, faces up to 4, a single variant and a .webp signature', () => {
  const catalog = makeCatalog()
  catalog.artworks[0].mintStatus = 'not_minted'
  catalog.artworks[1].mintStatus = 'minted'
  catalog.artworks[1].faces = 4
  catalog.artworks[2].variants = [catalog.artworks[2].variants.at(-1)]
  catalog.artworks[2].image.smaller = []
  catalog.signature.src = '/artists/test-artist/test-mark.webp'
  catalog.signature.mediaType = 'image/webp'
  validateCatalog(catalog)
})

test('accepts the signature file names the manifest allows', () => {
  for (const name of ['Test_Mark.v2-final.png', 'a.png', `${'a'.repeat(116)}.png`, '0mark..png']) {
    const catalog = makeCatalog()
    catalog.signature.src = `/artists/test-artist/${name}`
    validateCatalog(catalog)
  }
})

test('a title over 48 units is accepted with a cardLabel; 48 units exactly need none', () => {
  const catalog = makeCatalog()
  assert.ok(catalog.artworks[2].title.length > 48 && catalog.artworks[2].cardLabel)
  catalog.artworks[0].title = 'x'.repeat(48)
  validateCatalog(catalog)
})

test('rejects what is not a catalog object', () => {
  for (const value of [undefined, null, 0, 'catalog', [], [makeCatalog()], new Map(), () => {}, Object.create({ schema: 1 })]) {
    assert.throws(() => validateCatalog(value), { message: 'invalid_catalog' })
  }
  class Shaped { constructor() { Object.assign(this, makeCatalog()) } }
  assert.throws(() => validateCatalog(new Shaped()), { message: 'invalid_catalog' })
})

test('rejects a wrong schema or schemaVersion', () => {
  rejects('invalid_catalog', c => { c.schema = 'cozmc-public-catalog/2' })
  rejects('invalid_catalog', c => { c.schemaVersion = 2 })
  rejects('invalid_catalog', c => { c.schemaVersion = '1' })
})

test('rejects an unknown key at every level', () => {
  const levels = {
    top: c => c,
    collection: c => c.collection,
    signature: c => c.signature,
    holo: c => c.holo,
    'holo.effects': c => c.holo.effects,
    artwork: c => first(c),
    image: c => first(c).image,
    'image.smaller item': c => first(c).image.smaller[0],
    variant: c => first(c).variants[0],
  }
  for (const [name, pick] of Object.entries(levels)) {
    rejects('catalog_unknown_key', c => { pick(c).extra = 1 })
    assert.ok(name)
  }
})

test('rejects hostile extra fields: customer, wallet and birth data are unknown keys', () => {
  rejects('catalog_unknown_key', c => { first(c).customerName = 'private-name-marker' })
  rejects('catalog_unknown_key', c => { c.wallet = 'private-wallet-marker' })
  rejects('catalog_unknown_key', c => { c.collection.birthDate = '2001-02-03' })
  rejects('catalog_unknown_key', c => { first(c).image.privateNote = 'private-note-marker' })
  rejects('catalog_unknown_key', c => { first(c).status = { releasePermission: { state: 'approved' } } })
  rejects('catalog_unknown_key', c => { first(c).assetId = 123 })
})

test('rejects prototype tricks: __proto__ and constructor keys, symbol keys, getters, hidden keys', () => {
  const withProto = JSON.parse(JSON.stringify(makeCatalog()).replace('{"schema"', '{"__proto__":{"polluted":true},"schema"'))
  assert.ok(Object.hasOwn(withProto, '__proto__'))
  assert.throws(() => validateCatalog(withProto), { message: 'catalog_unknown_key' })
  assert.equal({}.polluted, undefined)
  rejects('catalog_unknown_key', c => { c.collection.constructor = 'x' })
  rejects('catalog_unknown_key', c => { c[Symbol('extra')] = 1 })
  rejects('catalog_unknown_key', c => { Object.defineProperty(first(c), 'wallet', { value: 'hidden', enumerable: false }) })
  rejects('invalid_catalog', c => {
    let reads = 0
    Object.defineProperty(c.collection, 'name', { get: () => (reads++ ? 'Second answer' : 'First answer'), enumerable: true })
  })
  rejects('invalid_catalog', c => { c.artworks = Object.assign(Object.create(Array.prototype), { length: 1, 0: c.artworks[0] }) })
})

test('reads every value once: a proxy that changes its answer cannot pass a check and then differ', () => {
  const catalog = makeCatalog()
  const reads = new Map()
  catalog.collection = new Proxy(catalog.collection, {
    getOwnPropertyDescriptor(target, key) {
      reads.set(key, (reads.get(key) || 0) + 1)
      return Reflect.getOwnPropertyDescriptor(target, key)
    },
    get() { throw new Error('a plain property read was used') },
  })
  validateCatalog(catalog)
  assert.deepEqual([...reads.values()].filter(count => count !== 1), [])
})

test('rejects a missing key at every level', () => {
  const required = {
    top: [c => c, ['schema', 'schemaVersion', 'collection', 'signature', 'holo', 'artworks']],
    collection: [c => c.collection, ['id', 'name', 'series', 'version', 'kind', 'artist', 'artistId']],
    signature: [c => c.signature, ['id', 'src', 'mediaType', 'width', 'height', 'bytes', 'sha256']],
    holo: [c => c.holo, ['format', 'effects']],
    effects: [c => c.holo.effects, ['foil', 'stars', 'tilt']],
    artwork: [c => first(c), ['id', 'title', 'artist', 'masterSha256', 'approvedVersion', 'mintStatus', 'faces', 'image', 'variants']],
    image: [c => first(c).image, ['src', 'width', 'alt', 'smaller']],
    smaller: [c => first(c).image.smaller[0], ['src', 'width']],
    variant: [c => first(c).variants[0], ['src', 'width', 'height', 'bytes', 'sha256']],
  }
  for (const [pick, keys] of Object.values(required)) {
    for (const key of keys) rejects('catalog_missing_key', c => { delete pick(c)[key] })
  }
})

test('rejects sections of the wrong shape', () => {
  for (const key of ['collection', 'signature', 'holo']) {
    for (const value of [null, 'x', 1, []]) rejects('invalid_catalog', c => { c[key] = value })
  }
  for (const value of [null, {}, 'x', { length: 0 }]) rejects('invalid_catalog', c => { c.artworks = value })
  rejects('invalid_catalog', c => { c.artworks = [] })
  rejects('invalid_catalog', c => { c.artworks[1] = null })
  rejects('invalid_catalog', c => { c.artworks = new Array(3) })
  rejects('invalid_catalog', c => { c.artworks = Array.from({ length: 513 }, () => c.artworks[0]) })
  rejects('invalid_catalog', c => { first(c).variants = [] })
  rejects('invalid_catalog', c => { first(c).variants = Array.from({ length: 17 }, () => first(c).variants[0]) })
  rejects('invalid_catalog', c => { first(c).image = [] })
  rejects('invalid_catalog', c => { first(c).image.smaller = null })
  rejects('invalid_catalog', c => { c.holo.effects = [72, 68, 12] })
})

test('rejects bad ids', () => {
  const bad = ['', 'Test', 'test_one', '-test', 'test-', 'test--one', 'test one', 'test/one', '../test', 'tést', 'a'.repeat(65), 7, null, ['test']]
  for (const value of bad) {
    rejects('invalid_id', c => { c.collection.id = value })
    rejects('invalid_id', c => { c.collection.artistId = value })
    rejects('invalid_id', c => { c.signature.id = value })
    rejects('invalid_id', c => { first(c).id = value })
  }
})

test('rejects a duplicate artwork id', () => {
  rejects('duplicate_artwork_id', c => {
    const copy = structuredClone(c.artworks[0])
    copy.sign = 'leo'
    c.artworks.push(copy)
  })
})

test('rejects a duplicate sign, an unknown sign, a missing sign, and a sign in an open collection', () => {
  rejects('duplicate_sign', c => { c.artworks[1].sign = c.artworks[0].sign })
  for (const value of ['Aries', 'ophiuchus', '', 3, null]) rejects('invalid_sign', c => { first(c).sign = value })
  rejects('invalid_sign', c => { delete first(c).sign })
  rejects('invalid_sign', c => { first(c).sign = 'aries' }, { kind: 'open' })
  rejects('invalid_collection_kind', c => { c.collection.kind = 'zodiac-13' })
})

test('rejects duplicate master hashes and duplicate image hashes', () => {
  rejects('duplicate_master_hash', c => { c.artworks[1].masterSha256 = c.artworks[0].masterSha256 })
  rejects('duplicate_image_hash', c => { c.artworks[1].variants[0].sha256 = c.artworks[0].variants[0].sha256 })
  rejects('duplicate_image_hash', c => { first(c).variants[0].sha256 = first(c).variants[1].sha256 })
})

test('rejects hashes that are not 64 lowercase hex characters', () => {
  const bad = ['', 'a'.repeat(63), 'a'.repeat(65), 'A'.repeat(64), 'g'.repeat(64), ` ${'a'.repeat(63)}`, `${'a'.repeat(64)}\n`, 5, null]
  for (const value of bad) {
    rejects('invalid_hash', c => { first(c).masterSha256 = value })
    rejects('invalid_hash', c => { first(c).variants[0].sha256 = value })
    rejects('invalid_hash', c => { c.signature.sha256 = value })
  }
})

/** Addresses that must never be accepted where a fixed same-origin image path belongs. */
const HOSTILE_ADDRESSES = [
  '//evil.example/gallery/test-collection/test-one-96.webp',
  'https://evil.example/gallery/test-collection/test-one-96.webp',
  'http://127.0.0.1/gallery/test-collection/test-one-96.webp',
  'javascript:alert(1)',
  'data:image/webp;base64,AAAA',
  'blob:https://evil.example/1',
  '/gallery/test-collection/test-one-96.webp?x=1',
  '/gallery/test-collection/test-one-96.webp#x',
  '/gallery/test-collection/../test-collection/test-one-96.webp',
  '/gallery/test-collection/./test-one-96.webp',
  '/gallery/test-collection/%2e%2e/test-one-96.webp',
  '/gallery//test-collection/test-one-96.webp',
  '\\gallery\\test-collection\\test-one-96.webp',
  '/gallery/test-collection\\test-one-96.webp',
  '/\\evil.example/test-one-96.webp',
  'gallery/test-collection/test-one-96.webp',
  '/gallery/other-collection/test-one-96.webp',
  '/gallery/test-collection/test-two-96.webp',
  '/gallery/test-collection/test-one-96.png',
  '/gallery/test-collection/test-one-96.webp ',
  ' /gallery/test-collection/test-one-96.webp',
  '/gallery/test-collection/test-one-096.webp',
  '/gallery/test-collection/test-one-9.6e1.webp',
  '/gallery/test-collection/test-one-96.webp\n',
  '/gallery/test-collection/test-one-96.webp\u0000',
  '/GALLERY/test-collection/test-one-96.webp',
  '',
  null,
  96,
  { toString: () => '/gallery/test-collection/test-one-96.webp' },
]

test('rejects every hostile address as the primary image (image.src and its variant)', () => {
  for (const value of HOSTILE_ADDRESSES) rejects('invalid_image_path', c => setPrimarySrc(c, value))
})

test('rejects every hostile address in a smaller variant and in image.smaller', () => {
  const swap = value => (typeof value === 'string' ? value.replaceAll('-96.', '-48.') : value)
  for (const value of HOSTILE_ADDRESSES.map(swap)) {
    rejects('invalid_image_path', c => { first(c).variants[0].src = value })
    rejects('invalid_image_path', c => { first(c).image.smaller[0].src = value })
  }
})

test('rejects an image.src that is a real variant but not the widest, and a width that disagrees', () => {
  rejects('invalid_image_path', c => { first(c).image.src = first(c).variants[0].src })
  rejects('invalid_image_size', c => { first(c).image.width = 48 })
  rejects('invalid_image_path', c => { first(c).variants[0].width = 47 })
})

test('rejects every hostile address as the signature', () => {
  const bad = [
    '//evil.example/artists/test-artist/test-mark.png',
    'https://evil.example/artists/test-artist/test-mark.png',
    'data:image/png;base64,AAAA',
    'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
    '/artists/test-artist/test-mark.png?x=1',
    '/artists/test-artist/test-mark.png#x',
    '/artists/test-artist/../test-artist/test-mark.png',
    '/artists/test-artist/./test-mark.png',
    '/artists/test-artist/sub/test-mark.png',
    '/artists/test-artist\\test-mark.png',
    '\\artists\\test-artist\\test-mark.png',
    '/artists/other-artist/test-mark.png',
    '/artists/test-artist/test-mark.svg',
    '/artists/test-artist/test-mark.jpg',
    '/artists/test-artist/test-mark.PNG',
    '/artists/test-artist/test mark.png',
    '/artists/test-artist/test%2fmark.png',
    '/artists/test-artist/.png',
    '/artists/test-artist/..png',
    '/artists/test-artist/-mark.png',
    '/artists/test-artist/test-mark.png.webp.exe',
    '/artists/test-artist/test-mark.png\n',
    '/artists/test-artist/test-mark.png\u0000.png',
    `/artists/test-artist/${'a'.repeat(117)}.png`,
    '/artists/test-artist/',
    '/artists/test-artist',
    'artists/test-artist/test-mark.png',
    '',
    null,
  ]
  for (const value of bad) rejects('invalid_signature_path', c => { c.signature.src = value })
})

test('rejects a signature media type that is not the type its extension says', () => {
  for (const value of ['image/webp', 'image/svg+xml', 'image/jpeg', 'IMAGE/PNG', 'image/png; charset=x', '', null]) {
    rejects('invalid_image_type', c => { c.signature.mediaType = value })
  }
})

test('rejects sizes and byte counts that are not positive whole numbers in range', () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, '96', null, 65536]) {
    rejects('invalid_image_size', c => { first(c).variants[0].height = value })
    rejects('invalid_image_size', c => { c.signature.width = value })
    rejects('invalid_image_size', c => { c.signature.height = value })
  }
  for (const value of [0, -1, 1.5, NaN, '9', null, Number.MAX_SAFE_INTEGER + 1]) {
    rejects('invalid_image_size', c => { first(c).variants[0].bytes = value })
    rejects('invalid_image_size', c => { c.signature.bytes = value })
  }
  for (const value of [0, -48, 4.8, '48', null]) rejects('invalid_image_size', c => { first(c).variants[0].width = value })
})

test('rejects variants out of ascending order, repeated, or a smaller copy that is no variant', () => {
  rejects('invalid_image_size', c => { first(c).variants.reverse(); first(c).image.src = first(c).variants.at(-1).src })
  rejects('invalid_image_size', c => { first(c).variants.push(first(c).variants.at(-1)) })
  rejects('invalid_image_size', c => { first(c).image.smaller.push({ ...first(c).image.smaller[0] }) })
  rejects('invalid_image_size', c => { first(c).image.smaller[0] = { src: '/gallery/test-collection/test-one-24.webp', width: 24 } })
  rejects('invalid_image_size', c => { first(c).image.smaller[0] = { src: primary(c).src, width: primary(c).width } })
})

test('rejects a title too long for the card without a cardLabel, and a bad cardLabel', () => {
  rejects('title_exceeds_renderer_limit', c => { first(c).title = 'x'.repeat(49) })
  rejects('title_exceeds_renderer_limit', c => { delete c.artworks[2].cardLabel })
  // 25 two-unit characters: 25 code points but 50 UTF-16 units, which is what the renderer counts.
  rejects('title_exceeds_renderer_limit', c => { first(c).title = '\u{1F600}'.repeat(25) })
  rejects('card_label_exceeds_renderer_limit', c => { c.artworks[2].cardLabel = 'x'.repeat(49) })
  rejects('invalid_text', c => { c.artworks[2].cardLabel = '' })
  rejects('invalid_text', c => { c.artworks[2].cardLabel = null })
})

test('bounds the text the card does not paint: title 200, alt 600, series, version and approvedVersion 64 units', () => {
  // At the bound: accepted.
  const catalog = makeCatalog()
  catalog.artworks[2].title = 'x'.repeat(200) // this artwork has a cardLabel
  first(catalog).image.alt = 'a'.repeat(600)
  catalog.collection.series = 's'.repeat(64)
  catalog.collection.version = 'v'.repeat(64)
  first(catalog).approvedVersion = 'p'.repeat(64)
  catalog.signature.id = 'a'.repeat(64)
  assert.equal(validateCatalog(catalog), catalog)
  // One unit over, and far over (the 5 MB strings of the review).
  for (const extra of [1, 5_000_000]) {
    rejects('catalog_text_too_long', c => { c.artworks[2].title = 'x'.repeat(200 + extra) })
    rejects('catalog_text_too_long', c => { first(c).image.alt = 'a'.repeat(600 + extra) })
    rejects('catalog_text_too_long', c => { c.collection.series = 's'.repeat(64 + extra) })
    rejects('catalog_text_too_long', c => { c.collection.version = 'v'.repeat(64 + extra) })
    rejects('catalog_text_too_long', c => { first(c).approvedVersion = 'p'.repeat(64 + extra) })
  }
  // UTF-16 units are what is counted: 101 two-unit characters are 202 units.
  rejects('catalog_text_too_long', c => { c.artworks[2].title = '\u{1F600}'.repeat(101) })
  // The codes that were there before still answer first where they apply.
  rejects('title_exceeds_renderer_limit', c => { first(c).title = 'x'.repeat(201) })
  rejects('invalid_id', c => { c.signature.id = 'a'.repeat(65) })
  rejects('invalid_id', c => { c.collection.artistId = 'a'.repeat(65) })
})

test('rejects a named property on the artworks, variants and smaller arrays', () => {
  // JSON cannot produce these, so the key allowlist must cover them: a value could ride along unseen.
  rejects('catalog_unknown_key', c => { c.artworks.customer = 'x' })
  rejects('catalog_unknown_key', c => { first(c).variants.note = 'private' })
  rejects('catalog_unknown_key', c => { first(c).image.smaller.wallet = 'x' })
  rejects('catalog_unknown_key', c => { c.artworks[Symbol('extra')] = 1 })
  rejects('catalog_unknown_key', c => { Object.defineProperty(c.artworks, 'hidden', { value: 1, enumerable: false }) })
  rejects('catalog_unknown_key', c => { c.artworks['01'] = c.artworks[1] }) // not an index: a name that looks like one
  rejects('catalog_unknown_key', c => { first(c).variants['-1'] = first(c).variants[0] })
  // A plain array, a frozen one and an empty smaller list are still accepted.
  const catalog = makeCatalog()
  Object.freeze(catalog.artworks)
  catalog.artworks[2].variants = [catalog.artworks[2].variants.at(-1)]
  catalog.artworks[2].image.smaller = []
  assert.equal(validateCatalog(catalog), catalog)
})

test('rejects a collection name or artist name the card would cut', () => {
  rejects('text_exceeds_renderer_limit', c => { c.collection.name = 'x'.repeat(49) })
  rejects('text_exceeds_renderer_limit', c => {
    c.collection.artist = 'y'.repeat(49)
    for (const artwork of c.artworks) artwork.artist = c.collection.artist
  })
})

test('rejects control characters and other unsafe text in every public string', () => {
  const unsafe = ['a\u0000b', 'a\nb', 'a\tb', 'a\u001bb', 'a\u007fb', 'a\u0085b', 'a\u009fb', 'a\u2028b', 'a\u2029b',
    'a\u202eb', 'a\u2066b', 'a\u200bb', 'a\u200db', 'a\u00adb', 'a\ufeffb', 'a\ud800b', 'a\udc00', ' padded', 'padded ', '', 'e\u0301', 7, null, ['x']]
  const fields = [
    (c, v) => { c.collection.name = v },
    (c, v) => { c.collection.series = v },
    (c, v) => { c.collection.version = v },
    (c, v) => { c.collection.artist = v },
    (c, v) => { first(c).title = v },
    (c, v) => { first(c).approvedVersion = v },
    (c, v) => { first(c).image.alt = v },
    (c, v) => { c.artworks[2].cardLabel = v },
  ]
  for (const set of fields) for (const value of unsafe) rejects('invalid_text', c => set(c, value))
})

test('rejects an artwork artist that is not the collection artist', () => {
  rejects('artist_mismatch', c => { first(c).artist = 'Someone Else' })
  rejects('artist_mismatch', c => { first(c).artist = null })
})

test('rejects unknown mint states and faces out of range', () => {
  for (const value of ['approved', 'MINTED', '', null, true]) rejects('invalid_mint_status', c => { first(c).mintStatus = value })
  for (const value of [0, 5, 1.5, '1', null]) rejects('invalid_faces', c => { first(c).faces = value })
})

test('rejects a wrong holo format and effect levels out of range', () => {
  rejects('invalid_holo', c => { c.holo.format = 'cozmc-galaxy-v2' })
  for (const value of [-1, 101, 1.5, '72', NaN, null]) rejects('invalid_effect_value', c => { c.holo.effects.foil = value })
  rejects('invalid_effect_value', c => { c.holo.effects.tilt = 19 })
  rejects('catalog_unknown_key', c => { c.holo.effects.nebula = 50 })
})

test('error messages are fixed codes: no value from the catalog appears in them', () => {
  const marker = 'private-marker-value'
  const damages = [
    c => { c.collection.id = marker.toUpperCase() },
    c => { first(c).image.src = `https://${marker}.example/x.webp` },
    c => { first(c)[marker] = marker },
    c => { c.signature.src = `/artists/${marker}/x.png` },
    c => { first(c).title = `${marker}\u0000` },
  ]
  for (const damage of damages) {
    const catalog = makeCatalog()
    damage(catalog)
    assert.throws(() => validateCatalog(catalog), error => /^[a-z][a-z0-9_]+$/.test(error.message) && !error.message.includes('marker'))
  }
})
