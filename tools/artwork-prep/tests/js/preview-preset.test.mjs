/** Unit tests of createPreviewPreset and STUDIO_LIMITS (web/holo-adapter.mjs) over a synthetic catalog from
 *  fixtures.mjs. Plain Node, no browser, no renderer and no real artwork.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { STUDIO_LIMITS, createPreviewPreset } from '../../web/holo-adapter.mjs'
import { makeCatalog } from './fixtures.mjs'

const CARD_KEYS = ['character', 'collection', 'artist', 'art', 'signature', 'foil', 'stars', 'tilt',
  'nebula', 'twinkle', 'energy', 'flow', 'pulse', 'seed', 'paused', 'points']

test('exact preset for an artwork, with the keys in the order the preparation tool writes', () => {
  const catalog = makeCatalog()
  const preset = createPreviewPreset(catalog, 'test-one')
  const seed = Number.parseInt(catalog.artworks[0].masterSha256.slice(0, 8), 16)
  assert.deepEqual(preset, {
    format: 'cozmc-galaxy-v1',
    card: {
      character: 'First Pattern',
      collection: 'Test Collection',
      artist: 'Test Artist',
      art: '/gallery/test-collection/test-one-96.webp',
      signature: '/artists/test-artist/test-mark.png',
      foil: 72,
      stars: 68,
      tilt: 12,
      nebula: 0,
      twinkle: 0,
      energy: 0,
      flow: 0,
      pulse: 0,
      seed,
      paused: false,
      points: [],
    },
  })
  assert.deepEqual(Object.keys(preset), ['format', 'card'])
  assert.deepEqual(Object.keys(preset.card), CARD_KEYS)
  assert.ok(Number.isSafeInteger(seed) && seed >= 0 && seed <= 0xffffffff)
})

test('the JSON text is exactly what the tool writes for the same values', () => {
  const catalog = makeCatalog()
  const seed = Number.parseInt(catalog.artworks[0].masterSha256.slice(0, 8), 16)
  const expected = '{"format":"cozmc-galaxy-v1","card":{"character":"First Pattern","collection":"Test Collection",'
    + '"artist":"Test Artist","art":"/gallery/test-collection/test-one-96.webp","signature":"/artists/test-artist/test-mark.png",'
    + `"foil":72,"stars":68,"tilt":12,"nebula":0,"twinkle":0,"energy":0,"flow":0,"pulse":0,"seed":${seed},"paused":false,"points":[]}}`
  assert.equal(JSON.stringify(createPreviewPreset(catalog, 'test-one')), expected)
})

test('the card shows the cardLabel when the catalog has one, never a cut title', () => {
  const preset = createPreviewPreset(makeCatalog(), 'test-three')
  assert.equal(preset.card.character, 'Third Pattern')
})

test('effect levels come from the catalog unless the caller gives them', () => {
  const catalog = makeCatalog()
  catalog.holo.effects = { foil: 10, stars: 20, tilt: 3 }
  const base = createPreviewPreset(catalog, 'test-one').card
  assert.deepEqual([base.foil, base.stars, base.tilt], [10, 20, 3])
  const changed = createPreviewPreset(catalog, 'test-one', { stars: 55 }).card
  assert.deepEqual([changed.foil, changed.stars, changed.tilt], [10, 55, 3])
})

test('effect bounds are accepted at both ends', () => {
  const low = createPreviewPreset(makeCatalog(), 'test-one', { foil: 0, stars: 0, tilt: 0 }).card
  assert.deepEqual([low.foil, low.stars, low.tilt], [0, 0, 0])
  const high = createPreviewPreset(makeCatalog(), 'test-one', { foil: 100, stars: 100, tilt: 18 }).card
  assert.deepEqual([high.foil, high.stars, high.tilt], [100, 100, 18])
  assert.ok(Object.is(createPreviewPreset(makeCatalog(), 'test-one', { foil: -0 }).card.foil, 0))
})

test('effect values out of range, not whole, not numbers or behind a getter are rejected', () => {
  const catalog = makeCatalog()
  for (const value of [-1, 101, 1.5, NaN, Infinity, -Infinity, '42', null, undefined, true, [5], { valueOf: () => 5 }, 5n]) {
    for (const key of ['foil', 'stars', 'tilt']) {
      assert.throws(() => createPreviewPreset(catalog, 'test-one', { [key]: value }), { message: 'invalid_effect_value' })
    }
  }
  assert.throws(() => createPreviewPreset(catalog, 'test-one', { tilt: 19 }), { message: 'invalid_effect_value' })
  const sneaky = Object.defineProperty({}, 'foil', { get: () => 50, enumerable: true })
  assert.throws(() => createPreviewPreset(catalog, 'test-one', sneaky), { message: 'invalid_effect_value' })
})

test('an unknown effect cannot replace the image, the text or the fixed settings', () => {
  const catalog = makeCatalog()
  const keys = ['art', 'signature', 'artist', 'character', 'collection', 'points', 'nebula', 'pulse', 'twinkle', 'energy',
    'flow', 'seed', 'paused', 'dob', 'wallet', '__proto__', 'constructor', Symbol('foil')]
  for (const key of keys) {
    const effects = Object.defineProperty({}, key, { value: 0, enumerable: true })
    assert.throws(() => createPreviewPreset(catalog, 'test-one', effects), { message: 'unsupported_effect' })
  }
})

test('effects must be a plain object', () => {
  for (const value of [null, 5, 'foil', [72], new Map([['foil', 72]]), Object.create({ foil: 72 })]) {
    assert.throws(() => createPreviewPreset(makeCatalog(), 'test-one', value), { message: 'invalid_effects' })
  }
})

test('inherited effect keys are not read', () => {
  Object.prototype.foil = 1 // eslint-disable-line no-extend-native
  try {
    assert.equal(createPreviewPreset(makeCatalog(), 'test-one', {}).card.foil, 72)
  } finally {
    delete Object.prototype.foil
  }
})

test('artwork ids: a bad id and an id not in the catalog are told apart, and neither falls back', () => {
  const catalog = makeCatalog()
  for (const value of ['', 'Test-One', '../test-one', 'test one', 'a'.repeat(65), 1, null, undefined, ['test-one'], { toString: () => 'test-one' }]) {
    assert.throws(() => createPreviewPreset(catalog, value), { message: 'invalid_artwork_id' })
  }
  for (const value of ['test-four', 'aries', 'constructor', '0']) {
    assert.throws(() => createPreviewPreset(catalog, value), { message: 'artwork_not_available' })
  }
})

test('an invalid catalog gives no preset, whichever artwork is asked for', () => {
  const catalog = makeCatalog()
  catalog.artworks[2].image.src = 'https://evil.example/x.webp'
  assert.throws(() => createPreviewPreset(catalog, 'test-one'), { message: 'invalid_image_path' })
})

test('hostile extra fields are rejected and can never reach a preset', () => {
  const markers = ['private-name-marker', 'private-wallet-marker', '2001-02-03']
  const damages = [
    c => { c.artworks[0].customerName = markers[0] },
    c => { c.wallet = markers[1] },
    c => { c.artworks[0].birthDate = markers[2] },
    c => { c.collection.wallet = markers[1] },
    c => { c.artworks[0].image.customerName = markers[0] },
    c => { c.signature.birthDate = markers[2] },
  ]
  for (const damage of damages) {
    const catalog = makeCatalog()
    damage(catalog)
    assert.throws(() => createPreviewPreset(catalog, 'test-one'), { message: 'catalog_unknown_key' })
  }
  // And with a valid catalog, the preset carries only the sixteen card settings: nothing else of the catalog.
  const text = JSON.stringify(createPreviewPreset(makeCatalog(), 'test-one'))
  for (const word of ['masterSha256', 'approvedVersion', 'mintStatus', 'sha256', 'alt', 'Synthetic', ...markers]) {
    assert.ok(!text.includes(word), word)
  }
})

test('the input is left untouched, the output is new each time and deterministic', () => {
  const catalog = makeCatalog()
  const before = JSON.stringify(catalog)
  const one = createPreviewPreset(catalog, 'test-two')
  const two = createPreviewPreset(catalog, 'test-two')
  assert.deepEqual(one, two)
  assert.notEqual(one.card, two.card)
  one.card.points.push({ x: 0.5, y: 0.5, color: '#ffffff', radius: 0.1 })
  one.card.art = 'https://evil.example/x.webp'
  assert.deepEqual(createPreviewPreset(catalog, 'test-two'), two)
  assert.equal(JSON.stringify(catalog), before)
})

test('STUDIO_LIMITS are the documented numbers and cannot be changed', () => {
  assert.deepEqual({ ...STUDIO_LIMITS }, { uploadBytes: 17825792, embeddedChars: 24000000 })
  assert.ok(Object.isFrozen(STUDIO_LIMITS))
})
