/* The Community gallery: its approved content is valid, hidden things stay hidden, order is respected, links are
   safe, and the enlarged view shows optional fields only when they are set. BEX's meanings of the twelve Zodiac artworks are
   the guide's own words, complete, each at its own artwork. The demonstration content is checked
   too (it must stay valid and clearly labelled), but it is never part of a production build (see vite.config.ts). */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ZODIAC_SYMBOLISM } from '../src/gallery/additions/zodiac-symbolism'
import { APPROVED_GALLERY } from '../src/gallery/content'
import { DEMO_GALLERY } from '../src/gallery/demo'
import { artworkIdFromHash, coverOf, galleryHref, galleryView, isHttpsUrl, validateGallery } from '../src/gallery/model'
import { Enlarged, Picture, srcSetOf } from '../src/gallery/parts'
import type { GalleryArtwork, GalleryCollection, GalleryContent, GalleryImage } from '../src/gallery/types'

const img = (name: string) => ({ src: `/gallery/test/${name}.webp`, alt: `Test picture ${name}` })
const col = (id: string, order: number, visible = true, name = id): GalleryCollection => ({ id, name, description: `About ${id}`, cover: img(id), visible, order })
const art = (id: string, collection: string, order: number, visible = true, extra: Partial<GalleryArtwork> = {}): GalleryArtwork =>
  ({ id, collection, title: `Title ${id}`, image: img(id), visible, order, ...extra })

test('the approved content (src/gallery/content.ts) is valid', () => {
  assert.deepEqual(validateGallery(APPROVED_GALLERY), [])
})

test('the approved content has no demonstration placeholders', () => {
  for (const x of [...APPROVED_GALLERY.collections.map(c => c.name), ...APPROVED_GALLERY.artwork.map(a => a.title)]) assert.doesNotMatch(x, /^Demo:/, x)
  assert.ok(!JSON.stringify(APPROVED_GALLERY).includes('DEMO PLACEHOLDER'), 'no placeholder pictures')
  const demoIds = new Set([...DEMO_GALLERY.collections, ...DEMO_GALLERY.artwork].map(x => x.id))
  assert.ok([...APPROVED_GALLERY.collections, ...APPROVED_GALLERY.artwork].every(x => !demoIds.has(x.id)))
})

test('the demonstration content is valid, labelled as a demo, and claims no ASA or explorer link', () => {
  assert.deepEqual(validateGallery(DEMO_GALLERY), [])
  for (const c of DEMO_GALLERY.collections) assert.match(c.name, /^Demo: /)
  for (const a of DEMO_GALLERY.artwork) {
    assert.match(a.title, /^Demo: /)
    assert.equal(a.asaId, undefined, `${a.id}: no ASA ID`)
    assert.equal(a.explorerUrl, undefined, `${a.id}: no explorer link`)
  }
})

test('hidden collections and hidden artwork never appear, even by id', () => {
  const content: GalleryContent = {
    collections: [col('shown', 1), col('secret', 0, false)],
    artwork: [art('a', 'shown', 1), art('hidden-art', 'shown', 0, false), art('in-secret', 'secret', 1)],
  }
  const view = galleryView(content)
  assert.deepEqual(view.collections.map(c => c.id), ['shown'])
  assert.equal(view.collection('secret'), null)
  assert.equal(view.collection('nope'), null)
  assert.equal(view.collection(null), null)
  assert.deepEqual(view.artworkOf('shown').map(a => a.id), ['a'])
  assert.deepEqual(view.artworkOf('secret'), [], 'visible artwork in a hidden collection stays hidden')
  assert.equal(view.artwork('shown', 'hidden-art'), null)
  assert.equal(view.artwork('secret', 'in-secret'), null)
  assert.equal(view.artwork('shown', 'a')?.id, 'a')
})

test('a random cover is one of the visible artworks, every one of them can come up, and it needs artwork', () => {
  const plain = col('plain', 1), random = { ...col('random', 2), randomCover: true }
  const pictures = [art('a', 'random', 1), art('b', 'random', 2), art('c', 'random', 3)]
  assert.equal(coverOf(plain, pictures, 0.5), plain.cover, 'only when the collection asks for it')
  assert.equal(coverOf(random, [], 0.5), random.cover, 'its own cover while it has no artwork')
  assert.deepEqual([0, 0.34, 0.67, 0.999999, 1].map(pick => coverOf(random, pictures, pick).src), ['a', 'b', 'c', 'c', 'c'].map(n => img(n).src))
  const hidden = galleryView({ collections: [random], artwork: [...pictures, art('secret', 'random', 0, false)] })
  for (let k = 0; k < 40; k++) assert.notEqual(coverOf(random, hidden.artworkOf('random'), k / 40).src, img('secret').src, 'never a hidden one')
  assert.deepEqual(validateGallery({ collections: [{ ...random, coverFocus: 'left' as never }], artwork: [] }), [`Collection "random": coverFocus can only be 'top'`])
})

test('Mark\'s order of 29 Dec 2026: COZMC Originals, then the zodiac artwork, then The Six Paths', () => {
  const view = galleryView(APPROVED_GALLERY)
  assert.deepEqual(view.collections.map(c => c.id), ['cozmc-originals', 'zodiac-starprints', 'six-paths'])
  const zodiac = view.collection('zodiac-starprints')!
  assert.equal(zodiac.name, 'Zodiac - Starprints')
  assert.equal(new Set(Array.from({ length: 12 }, (_, k) => coverOf(zodiac, view.artworkOf(zodiac.id), (k + 0.5) / 12).src)).size, 12)
})

test('order: lower numbers first, ties by name or title; the content arrays are left as written', () => {
  const content: GalleryContent = {
    collections: [col('c', 2, true, 'Charlie'), col('b', 1, true, 'Bravo'), col('a', 2, true, 'Alpha')],
    artwork: [art('z', 'a', 3), art('y', 'a', 1), art('x', 'a', 3, true, { title: 'Aardvark' })],
  }
  const view = galleryView(content)
  assert.deepEqual(view.collections.map(c => c.id), ['b', 'a', 'c'])
  assert.deepEqual(view.artworkOf('a').map(a => a.id), ['y', 'x', 'z'])
  assert.deepEqual(content.collections.map(c => c.id), ['c', 'b', 'a'], 'not sorted in place')
})

test('an empty gallery and an empty collection', () => {
  assert.deepEqual(galleryView({ collections: [], artwork: [] }).collections, [])
  assert.deepEqual(galleryView({ collections: [col('empty', 1)], artwork: [] }).artworkOf('empty'), [])
})

test('validation catches the usual mistakes', () => {
  const problems = validateGallery({
    collections: [col('Bad Id', 1), col('dup', 1), col('dup', 2), { ...col('nolink', 3), link: { url: 'javascript:alert(1)' } }, { ...col('noalt', 4), cover: { src: 'cover.webp', alt: ' ' } }],
    artwork: [
      art('orphan', 'missing', 1),
      art('asa-zero', 'dup', 1, true, { asaId: 0 }),
      art('asa-frac', 'dup', 2, true, { asaId: 1.5 }),
      art('http', 'dup', 3, true, { explorerUrl: 'http://example.com' }),
      art('http', 'dup', 4),
      { ...art('noalt-art', 'dup', 5), image: { src: '/gallery/x.webp', alt: '' } },
      { ...art('bad-order', 'dup', 6), order: Number.NaN },
    ],
  })
  for (const expected of [
    /Collection "Bad Id": the id must be/, /Collection "dup": another collection has the same id/, /Collection "nolink": the link must start with https/,
    /Collection "noalt": the cover image must be/, /Collection "noalt": the cover image needs alt text/,
    /Artwork "orphan": collection "missing" doesn't exist/, /Artwork "asa-zero": asaId/, /Artwork "asa-frac": asaId/,
    /Artwork "http": explorerUrl must start with https/, /Artwork "http": another artwork has the same id/,
    /Artwork "noalt-art": the image needs alt text/, /Artwork "bad-order": order must be a number/,
  ]) assert.ok(problems.some(p => expected.test(p)), `expected a problem matching ${expected}`)
})

test('smaller copies: a correct list passes, and the usual mistakes are caught', () => {
  const copies = { width: 1200, smaller: [{ src: '/gallery/test/a-480.webp', width: 480 }, { src: '/gallery/test/a-960.webp', width: 960 }] }
  assert.deepEqual(validateGallery({
    collections: [{ ...col('c', 1), cover: { ...img('c'), ...copies } }],
    artwork: [art('a', 'c', 1, true, { image: { ...img('a'), ...copies } }), art('b', 'c', 2, true, { image: { ...img('b'), width: 640 } })],
  }), [])

  const problems = validateGallery({
    collections: [{ ...col('c', 1), cover: { ...img('c'), smaller: [{ src: '/gallery/test/c-480.webp', width: 480 }] } }],
    artwork: [
      art('wide', 'c', 1, true, { image: { ...img('wide'), width: 400, smaller: [{ src: '/gallery/test/wide-480.webp', width: 480 }] } }),
      art('empty', 'c', 2, true, { image: { ...img('empty'), width: 900, smaller: [] } }),
      art('badsrc', 'c', 3, true, { image: { ...img('badsrc'), width: 900, smaller: [{ src: 'javascript:alert(1)', width: 480 }] } }),
      art('frac', 'c', 4, true, { image: { ...img('frac'), width: 900.5 } }),
    ],
  })
  for (const expected of [
    /Collection "c": the cover image's width must be/, /Artwork "wide": each smaller copy of the image needs a width in pixels below the original's/,
    /Artwork "empty": the image's smaller copies must be a list/, /Artwork "badsrc": each smaller copy of the image must be/, /Artwork "frac": the image's width must be/,
  ]) assert.ok(problems.some(p => expected.test(p)), `expected a problem matching ${expected}; got: ${problems.join(' | ')}`)
})

/** A WebP file's width in pixels, from its header (lossy, lossless or extended). */
function webpWidth(file: Buffer): number {
  assert.equal(file.toString('ascii', 0, 4) + file.toString('ascii', 8, 12), 'RIFFWEBP', 'a WebP file')
  const chunk = file.toString('ascii', 12, 16)
  if (chunk === 'VP8X') return 1 + file.readUIntLE(24, 3)
  if (chunk === 'VP8L') return 1 + (file.readUInt32LE(21) & 0x3fff)
  if (chunk === 'VP8 ') return file.readUInt16LE(26) & 0x3fff
  throw new Error(`unknown WebP chunk ${chunk}`)
}

test('every approved picture and smaller copy is in public/, at the width the content says', () => {
  const images: [string, GalleryImage][] = [
    ...APPROVED_GALLERY.collections.map(c => [`collection ${c.id}`, c.cover] as [string, GalleryImage]),
    ...APPROVED_GALLERY.artwork.map(a => [`artwork ${a.id}`, a.image] as [string, GalleryImage]),
  ]
  for (const [what, image] of images) {
    const files = [{ src: image.src, width: image.width }, ...(image.smaller ?? [])]
    for (const { src, width } of files) {
      if (!src.startsWith('/')) continue   // an https:// picture is checked by its host
      const path = new URL(`../public${src}`, import.meta.url)
      assert.ok(existsSync(path), `${what}: ${src} is missing from public/`)
      if (width !== undefined && src.endsWith('.webp')) assert.equal(webpWidth(readFileSync(path)), width, `${what}: ${src} is not ${width} pixels wide`)
    }
  }
})

test('pictures: the first loads early, smaller copies only where its shown width is known, the enlarged view shows the original', () => {
  const image = { ...img('p'), width: 1200, smaller: [{ src: '/gallery/test/p-480.webp', width: 480 }] }
  assert.equal(srcSetOf(image), '/gallery/test/p-480.webp 480w, /gallery/test/p.webp 1200w')
  assert.equal(srcSetOf(img('p')), undefined, 'no copies')
  assert.equal(srcSetOf({ ...img('p'), width: 1200 }), undefined, 'a width alone')

  const pic = (props: { sizes?: string; priority?: boolean; eager?: boolean }) => renderToStaticMarkup(createElement(Picture, { image, className: 'x', ...props }))
  const first = pic({ sizes: '50vw', priority: true })
  assert.match(first, /srcSet="\/gallery\/test\/p-480\.webp 480w, \/gallery\/test\/p\.webp 1200w"/i)
  assert.match(first, /sizes="50vw"/)
  assert.match(first, /loading="eager"/)
  assert.match(first, /fetchPriority="high"/i)
  assert.match(first, /src="\/gallery\/test\/p\.webp"/, 'the original stays the fallback')

  const later = pic({ sizes: '50vw' })
  assert.match(later, /loading="lazy"/)
  assert.doesNotMatch(later, /fetchPriority/i)

  const unsized = pic({})
  assert.doesNotMatch(unsized, /srcSet|sizes=/i, 'without a shown width the browser would assume the whole screen, so no copies')

  const enlarged = renderToStaticMarkup(createElement(Enlarged, { art: art('p', 'c', 1, true, { image }), collection: col('c', 1), position: 0, total: 1, go: () => {} }))
  assert.match(enlarged, /src="\/gallery\/test\/p\.webp"/)
  assert.doesNotMatch(enlarged, /srcSet|p-480/i)
})

test('only https links count as links', () => {
  assert.equal(isHttpsUrl('https://allo.info/asset/1'), true)
  for (const bad of ['http://allo.info', 'javascript:alert(1)', '//evil.example', 'allo.info', '', undefined, 42]) assert.equal(isHttpsUrl(bad), false, String(bad))
})

test('gallery addresses', () => {
  assert.equal(galleryHref(), '#/community/gallery')
  assert.equal(galleryHref('nebula'), '#/community/gallery/nebula')
  assert.equal(galleryHref('nebula', 'piece-1'), '#/community/gallery/nebula/piece-1')
  assert.equal(galleryHref(null, 'piece-1'), '#/community/gallery', 'artwork without a collection is not an address')
  assert.equal(artworkIdFromHash('#/community/gallery/nebula/piece-1'), 'piece-1')
  assert.equal(artworkIdFromHash('#/community/gallery/nebula'), null)
  assert.equal(artworkIdFromHash('#/community/holders/x/y'), null)
})

test('the enlarged view shows the ASA ID and explorer link only when set, and never an unsafe link', () => {
  const collection = col('c', 1, true, 'Test Collection')
  const render = (a: GalleryArtwork, total = 1) => renderToStaticMarkup(createElement(Enlarged, { art: a, collection, position: 0, total, go: () => {} }))

  const full = render(art('full', 'c', 1, true, { description: 'A described piece.', asaId: 987654321, explorerUrl: 'https://explorer.example/asset/987654321' }), 3)
  assert.match(full, /A described piece\./)
  assert.match(full, /<dt>ASA ID<\/dt><dd>987654321<\/dd>/)
  assert.match(full, /href="https:\/\/explorer\.example\/asset\/987654321" target="_blank" rel="noopener noreferrer"/)
  assert.match(full, /1 of 3/)
  assert.match(full, /alt="Test picture full"/)
  assert.match(full, /id="gal-view-title"[^>]*>Title full</)

  const bare = render(art('bare', 'c', 1))
  assert.doesNotMatch(bare, /gal-view__desc|ASA ID|Explorer|gal-view__facts/)
  assert.doesNotMatch(bare, /Previous|Next/, 'no stepping with one artwork')

  const unsafe = render(art('unsafe', 'c', 1, true, { explorerUrl: 'javascript:alert(1)' }))
  assert.doesNotMatch(unsafe, /javascript:|Explorer/)
})

/* The words of BEX's guide, as checksums: the guide itself, a PDF, isn't in the repository. A script read each sign's page out of it (30 Dec 2026) and
   made the SHA-256 of its line at a glance and its paragraphs, one a line, with ** around what the guide sets in bold and every apostrophe curly.
   So a text that is changed by a single letter fails here. */
const GUIDE: Record<string, string> = {
  'bex-v31-aries': '8f7971940cc333c4421d5b2b4d12e3a7dc34186f390836e0afd123639829934a',
  'bex-v31-taurus': '55814d5aafb01366512704304437134803e2566c9e17f6b89aa556881987e827',
  'bex-v31-gemini': 'd632ba9a09e1268732d1dd755dcb989881c4254355c4b8d21491c48fa38ff8cb',
  'bex-v31-cancer': 'ada93c158877f535dfd836a0111b65457098bdb9bfa7e50178be80e875ffd431',
  'bex-v31-leo': 'd2e642b4ee13fa17418f73afb59f1ccc82776cdf295fcd343009730484bc3366',
  'bex-v31-virgo': '63b5fb295cd0307456980fff524dc08f3e96ea7de37700c03757718e62f9d91d',
  'bex-v31-libra': 'ea0faa4d82f9647ea39020267983a7dfdd7f56552fb49c63d67b60bc9dc537dd',
  'bex-v31-scorpio': '840d112134ca5bf2d2869a5534101281765e0b9802fd5f4486415283cbe18e50',
  'bex-v31-sagittarius': 'd1d96dfebcbbcb216f28fdafb74192252b17b3a9ae72eca3e926dd5f939898e7',
  'bex-v31-capricorn': 'beaa47f7fde050c9e840909088fc6184adb7740c9c62321a8a0d094f7e6f4675',
  'bex-v31-aquarius': '971f40b543ffaeb013ccdf4da59c63b3549a4a0766deea18cc3bd09708472cfa',
  'bex-v31-pisces': 'f4b578ad24fbd8ffeb8de95a46d69c84add5c3656bc46dd7ce663ba959f902a5',
}
const zodiac = APPROVED_GALLERY.artwork.filter(a => a.collection === 'zodiac-starprints').sort((a, b) => a.order - b.order)

test('the meanings of the twelve Zodiac artworks are the words of BEX’s guide, to the letter', () => {
  assert.deepEqual(Object.keys(ZODIAC_SYMBOLISM), zodiac.map(a => a.id), 'one for each of the twelve, and for no other artwork')
  for (const [id, { glance, text }] of Object.entries(ZODIAC_SYMBOLISM))
    assert.equal(createHash('sha256').update([glance.join(' · '), ...text].join('\n')).digest('hex'), GUIDE[id], `${id}: not the guide's text any more`)
})

test('each of the twelve has every part of the guide’s page, in its order, and stands at its own artwork', () => {
  const signs: { id: string; sign: string }[] = JSON.parse(readFileSync(new URL('../src/holo/artworks.json', import.meta.url), 'utf8'))
  zodiac.forEach((art, i) => {
    const { glance, text } = ZODIAC_SYMBOLISM[art.id], [sign, nature, ruler, stone] = glance
    assert.equal(sign.toLowerCase(), signs.find(s => s.id === art.id)!.sign, art.id)
    assert.equal(nature, `${['cardinal', 'fixed', 'mutable'][i % 3]} ${['fire', 'earth', 'air', 'water'][i % 4]}`, `${sign}: its quality and element, as they go round the zodiac`)
    assert.match(ruler, /^(traditionally )?ruled by /, sign); assert.equal(glance.length, 4)
    // the paragraph of the colors names three of them in bold; the others begin with their label
    const colors = text.findIndex(p => /^\*\*[^*]+\*\* [^;]+; \*\*[^*]+\*\* [^;]+; \*\*[^*]+\*\*/.test(p)), labelled = (label: string) => text.findIndex(p => p.toLowerCase().startsWith(`**${label}:**`))
    const places = [colors, ...[stone, 'why this sign', 'look closely', 'character reading'].map(labelled)]
    assert.ok(colors >= 3, `${sign}: at least three opening paragraphs before the colors`)
    assert.deepEqual(places, [...places].sort((a, b) => a - b), `${sign}: colors, gemstone, why this sign, look closely, character reading`)
    assert.equal(places[4], text.length - 1, `${sign}: the character reading comes last`)
    assert.ok(text.every(p => p.startsWith('**') && p.split('**').length % 2 && !/['"]/.test(p) && p.endsWith('.')), `${sign}: whole paragraphs, each beginning in bold, with curly apostrophes`)
    assert.ok(text[places[2]].includes(sign) && text.join(' ').includes(art.title.replace(/^The /, '')), `${sign}: the text speaks of the sign and of ${art.title}`)
  })
})

test('the enlarged view shows a meaning below everything else, word for word, and is otherwise as without one', () => {
  const collection = APPROVED_GALLERY.collections.find(c => c.id === 'zodiac-starprints')!
  const words = (html: string) => html.replace(/<[^>]+>/g, '').replace(/&#x27;/g, "'").replace(/&amp;/g, '&').replace(/\u00a0/g, ' ')
  zodiac.forEach((art, i) => {
    const render = (meaning?: (typeof ZODIAC_SYMBOLISM)[string]) => renderToStaticMarkup(createElement(Enlarged, { art, collection, position: i, total: 12, go: () => {}, meaning }))
    const { glance, text } = ZODIAC_SYMBOLISM[art.id], without = render(), html = render(ZODIAC_SYMBOLISM[art.id]), section = html.match(/<section[^>]*>(.*)<\/section>/)!
    assert.equal(html.replace(section[0], ''), without, `${art.id}: nothing else in the view changes`)
    assert.doesNotMatch(without, /Symbolism|<h3|<section/)
    assert.doesNotMatch(section[0], /tabindex/i, 'text to read, paragraph by paragraph: not one block to focus')
    assert.ok(html.indexOf('</h2>') < html.indexOf('Next') && html.indexOf('Next') < html.indexOf(section[0]), `${art.id}: title, previous and next, then the text`)
    const [heading, ...paragraphs] = [...section[1].matchAll(/<(h3|p)[^>]*>(.*?)<\/\1>/g)].map(m => [m[1], m[2]])
    assert.deepEqual(heading, ['h3', 'Symbolism &amp; Character'])
    assert.deepEqual(paragraphs.map(([, p]) => words(p)), [glance.join(' · '), ...text.map(p => p.replaceAll('**', ''))])
    assert.deepEqual([...section[1].matchAll(/<b>(.*?)<\/b>/g)].map(m => words(m[1])), text.flatMap(p => p.split('**').filter((_, n) => n % 2)), `${art.id}: the guide's bold words are bold`)
  })
})
