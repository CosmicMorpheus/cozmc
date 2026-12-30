/** COZMC Holo web adapter: public catalog (cozmc-public-catalog/1) -> the settings of the kit's Galaxy renderer (<cozmc-card>), and
 * the card itself on the page, the plain picture first.
 *
 * It never reads the page address, storage, cookies or wallet state, and makes no request of its own. A preset's seed is a visual
 * seed only.
 *
 * Every function reads the catalog afresh through one strict reader: exact key allowlists, each value read
 * once, and every output built field by field. Errors are Error objects whose message is a short code; a code
 * never carries a value taken from the input.
 */

const SCHEMA = 'cozmc-public-catalog/1'
const FORMAT = 'cozmc-galaxy-v1'
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const ID_LIMIT = 64
const HASH = /^[a-f0-9]{64}$/
/** A file name with no folder, and never a dot segment: a signature's, or a picture's in an open collection. */
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/
const SIGNS = Object.freeze(['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio',
  'sagittarius', 'capricorn', 'aquarius', 'pisces'])
const KINDS = Object.freeze(['zodiac-12', 'open'])
const EFFECT_LIMITS = Object.freeze({ foil: 100, stars: 100, tilt: 18 })
const EFFECT_KEYS = Object.freeze(Object.keys(EFFECT_LIMITS))
/** The renderer cuts card strings at 48 UTF-16 units without saying so. Longer text is refused here instead. */
const CARD_TEXT_LIMIT = 48
/** Bounds on the text the card does not paint, in UTF-16 units. */
const TITLE_LIMIT = 200
const ALT_LIMIT = 600
const LABEL_LIMIT = 64
/** Refused in every string: controls, invisible format characters (zero-width, direction
    overrides), unpaired surrogates, line and paragraph separators. */
const UNSAFE_TEXT = /[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u
/** Bounds for hostile input. */
const MAX_SIDE = 65535
const MAX_ARTWORKS = 512
const MAX_VARIANTS = 16

const CATALOG_CODES = Object.freeze({ shape: 'invalid_catalog', unknown: 'catalog_unknown_key', missing: 'catalog_missing_key' })

const fail = code => { throw new Error(code) }
const assert = (condition, code) => { if (!condition) fail(code) }

// ---- strict readers ----

/** A plain JSON-style object: no class instance, array or other-realm object. */
function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

/** Copies an object's own data properties after checking its key set exactly. A getter is refused, never called,
    and each value is read once, so nothing can answer differently between the check and the use. */
function record(value, required, optional, codes) {
  assert(isPlainObject(value), codes.shape)
  const out = Object.create(null)
  for (const key of Reflect.ownKeys(value)) {
    assert(typeof key === 'string' && (required.includes(key) || optional.includes(key)), codes.unknown)
    const property = Object.getOwnPropertyDescriptor(value, key)
    assert(property && 'value' in property, codes.shape)
    out[key] = property.value
  }
  for (const key of required) assert(key in out, codes.missing)
  return out
}

/** Copies an array's items, refusing holes, getters, anything longer than `max`, and any own property that is not
    one of its items (JSON cannot make one, so it could only be something added on the way). */
function list(value, max, code) {
  assert(Array.isArray(value) && value.length <= max, code)
  for (const key of Reflect.ownKeys(value)) {
    assert(key === 'length' || (typeof key === 'string' && /^(?:0|[1-9][0-9]*)$/.test(key) && Number(key) < value.length), CATALOG_CODES.unknown)
  }
  const out = []
  for (let index = 0; index < value.length; index++) {
    const property = Object.getOwnPropertyDescriptor(value, index)
    assert(property && 'value' in property, code)
    out.push(property.value)
  }
  return out
}

const checkId = value => assert(typeof value === 'string' && value.length <= ID_LIMIT && ID.test(value), 'invalid_id')
const checkHash = value => assert(typeof value === 'string' && HASH.test(value), 'invalid_hash')
const checkInteger = (value, min, max, code) => assert(Number.isInteger(value) && value >= min && value <= max, code)
/** Public text: non-empty, trimmed, NFC, and free of characters that hide or reorder what is shown. */
const checkText = value => assert(typeof value === 'string' && value.length > 0 && value === value.trim()
  && !UNSAFE_TEXT.test(value) && value === value.normalize('NFC'), 'invalid_text')
const checkLength = (value, max) => assert(value.length <= max, 'catalog_text_too_long')
const checkUnique = (values, code) => assert(new Set(values).size === values.length, code)

function readCollection(value) {
  const c = record(value, ['id', 'name', 'series', 'version', 'kind', 'artist', 'artistId'], [], CATALOG_CODES)
  checkId(c.id)
  checkId(c.artistId)
  for (const key of ['name', 'series', 'version', 'artist']) checkText(c[key])
  assert(KINDS.includes(c.kind), 'invalid_collection_kind')
  // Both are painted on the card, where the renderer would cut them.
  assert(c.name.length <= CARD_TEXT_LIMIT && c.artist.length <= CARD_TEXT_LIMIT, 'text_exceeds_renderer_limit')
  checkLength(c.series, LABEL_LIMIT)
  checkLength(c.version, LABEL_LIMIT)
  return { id: c.id, name: c.name, kind: c.kind, artist: c.artist, artistId: c.artistId }
}

/** The artist's mark, or null: the card then says ART BY and the artist's name in letters. */
function readSignature(value, artistId) {
  if (value === null) return null
  const s = record(value, ['id', 'src', 'mediaType', 'width', 'height', 'bytes', 'sha256'], [], CATALOG_CODES)
  checkId(s.id)
  const folder = `/artists/${artistId}/`
  const file = typeof s.src === 'string' && s.src.startsWith(folder) ? s.src.slice(folder.length) : ''
  const type = /\.(webp|png)$/.exec(file)
  assert(FILE_NAME.test(file) && type, 'invalid_signature_path')
  assert(s.mediaType === `image/${type[1]}`, 'invalid_image_type')
  checkInteger(s.width, 1, MAX_SIDE, 'invalid_image_size')
  checkInteger(s.height, 1, MAX_SIDE, 'invalid_image_size')
  checkInteger(s.bytes, 1, Number.MAX_SAFE_INTEGER, 'invalid_image_size')
  checkHash(s.sha256)
  return { src: s.src, mediaType: s.mediaType, bytes: s.bytes, sha256: s.sha256 }
}

function readHolo(value) {
  const holo = record(value, ['format', 'effects'], [], CATALOG_CODES)
  assert(holo.format === FORMAT, 'invalid_holo')
  const effects = record(holo.effects, EFFECT_KEYS, [], CATALOG_CODES)
  for (const key of EFFECT_KEYS) checkInteger(effects[key], 0, EFFECT_LIMITS[key], 'invalid_effect_value')
  return { foil: effects.foil, stars: effects.stars, tilt: effects.tilt }
}

/** Whether `src` is a picture of the artwork. A zodiac collection's files are named after their artwork and width. An open
    collection shows the gallery's own files under the names they have: a plain .webp file name in the collection's folder. */
const isPicture = (src, width, folder, artworkId, open) => src === `${folder}${artworkId}-${width}.webp`
  || (open && typeof src === 'string' && src.startsWith(folder) && src.endsWith('.webp') && FILE_NAME.test(src.slice(folder.length)))

function readVariant(value, folder, artworkId, open) {
  const v = record(value, ['src', 'width', 'height', 'bytes', 'sha256'], [], CATALOG_CODES)
  checkInteger(v.width, 1, MAX_SIDE, 'invalid_image_size')
  checkInteger(v.height, 1, MAX_SIDE, 'invalid_image_size')
  checkInteger(v.bytes, 1, Number.MAX_SAFE_INTEGER, 'invalid_image_size')
  // Only a file of the collection's own folder: anything else (remote, relative, query, ..) is refused.
  assert(isPicture(v.src, v.width, folder, artworkId, open), 'invalid_image_path')
  checkHash(v.sha256)
  return { src: v.src, width: v.width, height: v.height, bytes: v.bytes, sha256: v.sha256 }
}

function readArtwork(value, collection) {
  const a = record(value, ['id', 'title', 'artist', 'masterSha256', 'faces', 'image', 'variants'],
    ['sign', 'cardLabel'], CATALOG_CODES)
  checkId(a.id)
  if (collection.kind === 'zodiac-12') assert(SIGNS.includes(a.sign), 'invalid_sign')
  else assert(!('sign' in a), 'invalid_sign')
  checkText(a.title)
  if ('cardLabel' in a) {
    checkText(a.cardLabel)
    assert(a.cardLabel.length <= CARD_TEXT_LIMIT, 'card_label_exceeds_renderer_limit')
  } else assert(a.title.length <= CARD_TEXT_LIMIT, 'title_exceeds_renderer_limit')
  checkLength(a.title, TITLE_LIMIT)
  assert(a.artist === collection.artist, 'artist_mismatch')
  checkHash(a.masterSha256)
  checkInteger(a.faces, 1, 4, 'invalid_faces')

  const folder = `/gallery/${collection.id}/`, open = collection.kind === 'open'
  const variants = list(a.variants, MAX_VARIANTS, 'invalid_catalog').map(item => readVariant(item, folder, a.id, open))
  assert(variants.length > 0, 'invalid_catalog')
  // Ascending widths, so the last variant is the primary one.
  assert(variants.every((v, index) => index === 0 || v.width > variants[index - 1].width), 'invalid_image_size')
  const primary = variants[variants.length - 1]

  const image = record(a.image, ['src', 'width', 'alt', 'smaller'], [], CATALOG_CODES)
  assert(image.src === primary.src, 'invalid_image_path')
  assert(image.width === primary.width, 'invalid_image_size')
  checkText(image.alt)
  checkLength(image.alt, ALT_LIMIT)
  const smaller = list(image.smaller, MAX_VARIANTS, 'invalid_catalog').map(item => {
    const s = record(item, ['src', 'width'], [], CATALOG_CODES)
    checkInteger(s.width, 1, MAX_SIDE, 'invalid_image_size')
    // A smaller copy must be one of the hashed variants, and not the primary again.
    const variant = variants.find(v => v.width === s.width)
    assert(s.width !== primary.width && variant, 'invalid_image_size')
    assert(s.src === variant.src, 'invalid_image_path')
    return { src: s.src, width: s.width }
  })
  checkUnique(smaller.map(s => s.width), 'invalid_image_size')

  return { id: a.id, sign: a.sign, title: a.title, cardLabel: a.cardLabel, masterSha256: a.masterSha256,
    alt: image.alt, smaller, variants, primary }
}

/** The whole catalog, checked and copied. Everything below works from this copy, never from the caller's object. */
function readCatalog(catalog) {
  const top = record(catalog, ['schema', 'schemaVersion', 'collection', 'signature', 'holo', 'artworks'], [], CATALOG_CODES)
  assert(top.schema === SCHEMA && top.schemaVersion === 1, 'invalid_catalog')
  const collection = readCollection(top.collection)
  const signature = readSignature(top.signature, collection.artistId)
  const effects = readHolo(top.holo)
  const artworks = list(top.artworks, MAX_ARTWORKS, 'invalid_catalog').map(item => readArtwork(item, collection))
  assert(artworks.length > 0, 'invalid_catalog')
  checkUnique(artworks.map(a => a.id), 'duplicate_artwork_id')
  checkUnique(artworks.filter(a => a.sign !== undefined).map(a => a.sign), 'duplicate_sign')
  checkUnique(artworks.map(a => a.masterSha256), 'duplicate_master_hash')
  checkUnique(artworks.flatMap(a => a.variants.map(v => v.sha256)), 'duplicate_image_hash')
  return { collection, signature, effects, artworks }
}

function findArtwork(data, artworkId) {
  assert(typeof artworkId === 'string' && artworkId.length <= ID_LIMIT && ID.test(artworkId), 'invalid_artwork_id')
  const artwork = data.artworks.find(item => item.id === artworkId)
  assert(artwork, 'artwork_not_available')
  return artwork
}

/** The catalog's effect levels with the caller's changes: only foil, stars and tilt, whole numbers in range. */
function readEffects(effects, base) {
  assert(isPlainObject(effects), 'invalid_effects')
  const levels = { foil: base.foil, stars: base.stars, tilt: base.tilt }
  for (const key of Reflect.ownKeys(effects)) {
    assert(typeof key === 'string' && EFFECT_KEYS.includes(key), 'unsupported_effect')
    const property = Object.getOwnPropertyDescriptor(effects, key)
    assert(property && 'value' in property, 'invalid_effect_value')
    checkInteger(property.value, 0, EFFECT_LIMITS[key], 'invalid_effect_value')
    levels[key] = property.value + 0 // -0 becomes 0
  }
  return levels
}

/** The renderer's settings for an artwork. */
function websitePreset(data, artwork, levels) {
  return {
    format: FORMAT,
    card: {
      character: artwork.cardLabel ?? artwork.title,
      collection: data.collection.name,
      artist: data.collection.artist,
      art: artwork.primary.src,
      signature: data.signature?.src ?? '',
      foil: levels.foil,
      stars: levels.stars,
      tilt: levels.tilt,
      nebula: 0,
      twinkle: 0,
      energy: 0,
      flow: 0,
      pulse: 0,
      seed: Number.parseInt(artwork.masterSha256.slice(0, 8), 16),
      paused: false,
      points: [],
    },
  }
}

// ---- catalog and website preset ----

/** Checks a public catalog strictly and returns it. Throws an Error whose message is the first failed check. */
export function validateCatalog(catalog) {
  readCatalog(catalog)
  return catalog
}

/** The website preset for one artwork: same-origin image paths from the catalog, nothing taken from the caller
    but the artwork id and the three effect levels. */
export function createPreviewPreset(catalog, artworkId, effects = {}) {
  const data = readCatalog(catalog)
  const artwork = findArtwork(data, artworkId)
  return websitePreset(data, artwork, readEffects(effects, data.effects))
}

// ---- static-first preview ----

let mountCount = 0

function readMountOptions(options) {
  assert(isPlainObject(options), 'invalid_option')
  let holo = true
  let sizes = null
  let onStatus = null
  for (const key of Reflect.ownKeys(options)) {
    assert(key === 'holo' || key === 'sizes' || key === 'onStatus', 'unsupported_option')
    const property = Object.getOwnPropertyDescriptor(options, key)
    assert(property && 'value' in property, 'invalid_option')
    if (property.value === undefined) continue // the same as leaving the option out
    if (key === 'holo') {
      assert(typeof property.value === 'boolean', 'invalid_option')
      holo = property.value
    } else if (key === 'onStatus') {
      assert(typeof property.value === 'function', 'invalid_option')
      onStatus = property.value
    } else {
      // A layout hint for the browser's choice among the catalog's own copies: lengths and media conditions only.
      assert(typeof property.value === 'string' && /^[a-z0-9 ().,:%-]{1,200}$/i.test(property.value), 'invalid_option')
      sizes = property.value
    }
  }
  return { holo, sizes, onStatus }
}

// Hidden twice over: a page rule such as `img { display: block }` beats the hidden attribute alone.
const hide = node => { node.setAttribute('hidden', ''); node.style.display = 'none' }
const show = node => { node.removeAttribute('hidden'); node.style.display = '' }

/** How the card is held while it loads: over the image, at its final width, not shown and not reachable. It is
    laid out, so the renderer has drawn it by the time it takes the image's place (a card kept out of layout
    would first draw a frame after it was shown). It never reaches below the figure. */
const LOADING_CARD_STYLE = Object.freeze({ position: 'absolute', top: '0', left: '0', width: '100%', maxHeight: '100%',
  visibility: 'hidden', pointerEvents: 'none' })
const setLoadingStyle = (card, on) => {
  for (const [property, value] of Object.entries(LOADING_CARD_STYLE)) card.style[property] = on ? value : ''
}

/** Shows one artwork in `host`: the plain image with its title and credit at once, the holographic card over it
 *  when the renderer is loaded and the card's files arrive.
 *
 *  status(): 'static' (image only: renderer not loaded, switched off, or after destroy()), 'loading',
 *  'holo' (card shown, image hidden but kept as the card's description), 'failed' (card removed, image shown).
 *  The card counts as shown only when it says so itself (its `cardready` event); a card whose `ready` promise
 *  settles without that event loaded nothing and has failed.
 *  `ready` and retry() give a promise of the current attempt's FIRST outcome; neither ever rejects. A card that
 *  was shown can still fail later: status() is then 'failed' and retry() works, while that promise keeps 'holo'.
 *  status() is the current state; options.onStatus(status) is called at each change after this call returns
 *  (not for destroy()).
 *  retry() starts a new attempt with a new card element only after a failure; at any other time it changes nothing.
 *  `host` must be in a document: the renderer loads nothing for a card outside one.
 */
export function mountHoloPreview(host, catalog, artworkId, effects = {}, options = {}) {
  const doc = host && host.nodeType === 1 ? host.ownerDocument : null
  const view = doc ? doc.defaultView : null
  assert(view, 'invalid_preview_host')
  assert(host.isConnected === true, 'host_not_connected')
  const { holo, sizes, onStatus } = readMountOptions(options)
  const data = readCatalog(catalog)
  const artwork = findArtwork(data, artworkId)
  const preset = websitePreset(data, artwork, readEffects(effects, data.effects))
  const { primary } = artwork

  // The static figure. Catalog strings go in as text or attribute values, never as markup.
  const figure = doc.createElement('figure')
  figure.setAttribute('class', 'holo-preview')
  figure.setAttribute('data-holo-status', 'static')
  figure.style.position = 'relative' // the loading card is placed against the figure
  const image = doc.createElement('img')
  const imageId = `cozmc-holo-preview-${++mountCount}-image`
  image.setAttribute('id', imageId)
  image.setAttribute('class', 'holo-preview-image')
  image.setAttribute('alt', artwork.alt)
  image.setAttribute('width', String(primary.width))
  image.setAttribute('height', String(primary.height))
  image.setAttribute('decoding', 'async')
  if (artwork.smaller.length) {
    if (sizes) image.setAttribute('sizes', sizes)
    image.setAttribute('srcset', [...artwork.smaller, primary].map(item => `${item.src} ${item.width}w`).join(', '))
  }
  image.setAttribute('src', primary.src)
  const caption = doc.createElement('figcaption')
  caption.setAttribute('class', 'holo-preview-caption')
  const title = doc.createElement('span')
  title.setAttribute('class', 'holo-preview-title')
  title.textContent = artwork.title
  const credit = doc.createElement('span')
  credit.setAttribute('class', 'holo-preview-credit')
  credit.textContent = `Art by ${data.collection.artist}`
  caption.append(title, credit)
  figure.append(image, caption)
  host.append(figure)

  let status = 'static'
  let attempt = null // the card being loaded or shown: { card, settle, close }
  let ready = Promise.resolve('static')
  let destroyed = false
  let returned = false

  const setStatus = next => {
    const changed = next !== status
    status = next
    figure.setAttribute('data-holo-status', next)
    if (!onStatus || !changed || !returned || destroyed) return
    try {
      onStatus(next)
    } catch (error) {
      // The listener's own fault: reported where the page can see it, and the preview carries on.
      view.reportError?.(error)
    }
  }

  /** Ends the current attempt: its listeners go, its card leaves the page, its promise gets `outcome`. */
  const endAttempt = outcome => {
    const ended = attempt
    attempt = null
    ended.close()
    ended.card?.remove()
    show(image)
    ended.settle(outcome) // changes nothing when this attempt's promise already holds 'holo'
    setStatus(outcome)
  }

  const startAttempt = () => new Promise(settle => {
    const run = { card: null, settle, close() {} }
    attempt = run
    setStatus('loading')
    // Only the card's own `cardready` event counts as success.
    const succeeded = () => {
      if (attempt !== run || status === 'holo') return
      setLoadingStyle(run.card, false)
      hide(image)
      settle('holo')
      setStatus('holo')
    }
    // A failure counts at any time: a card that loaded can still lose its files later.
    const failed = () => { if (attempt === run) endAttempt('failed') }
    // The card's promise settled. Resolved while still loading means no `cardready` came: the card never started
    // (its promise is already resolved when no load ran) or reported an error, so nothing is shown as a card.
    const settled = () => { if (attempt === run && status !== 'holo') failed() }
    try {
      const card = doc.createElement('cozmc-card')
      run.card = card
      card.configure(preset.card)
      // The card names itself (collection, title, artist); the hidden image's alt text stays its description.
      card.setAttribute('aria-describedby', imageId)
      setLoadingStyle(card, true)
      card.addEventListener('cardready', succeeded)
      card.addEventListener('carderror', failed)
      run.close = () => {
        card.removeEventListener('cardready', succeeded)
        card.removeEventListener('carderror', failed)
      }
      figure.insertBefore(card, caption)
      // Read after insertion: the renderer only starts loading once the card is in the page.
      Promise.resolve(card.ready).then(settled, failed)
    } catch {
      failed()
    }
  })

  // The renderer draws through window.CozmcGalaxy (galaxy.js); without it the card element cannot start.
  const rendererLoaded = () => Boolean(view.customElements?.get('cozmc-card')) && typeof view.CozmcGalaxy === 'function'
  if (holo && rendererLoaded()) ready = startAttempt()
  returned = true

  return {
    get element() { return attempt ? attempt.card : null },
    image,
    get ready() { return ready },
    status: () => status,
    retry() {
      if (status === 'failed') ready = startAttempt() // never after destroy(), which leaves 'static'
      return ready
    },
    destroy() {
      if (destroyed) return
      destroyed = true
      if (attempt) endAttempt('static')
      else setStatus('static')
      figure.remove()
    },
  }
}
