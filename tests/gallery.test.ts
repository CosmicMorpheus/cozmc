/* The Community gallery: its approved content is valid, hidden things stay hidden, order is respected, links are
   safe, and the enlarged view shows optional fields only when they are set. The demonstration content is checked
   too (it must stay valid and clearly labelled), but it is never part of a production build (see vite.config.ts). */
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { APPROVED_GALLERY } from '../src/gallery/content'
import { DEMO_GALLERY } from '../src/gallery/demo'
import { artworkIdFromHash, galleryHref, galleryView, isHttpsUrl, validateGallery } from '../src/gallery/model'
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
