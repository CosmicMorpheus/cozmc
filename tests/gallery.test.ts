/* The Community gallery: its approved content is valid, hidden things stay hidden, order is respected, links are
   safe, and the enlarged view shows optional fields only when they are set. The demonstration content is checked
   too (it must stay valid and clearly labelled), but it is never part of a production build (see vite.config.ts). */
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { APPROVED_GALLERY } from '../src/gallery/content'
import { DEMO_GALLERY } from '../src/gallery/demo'
import { artworkIdFromHash, galleryHref, galleryView, isHttpsUrl, validateGallery } from '../src/gallery/model'
import { Enlarged } from '../src/gallery/parts'
import type { GalleryArtwork, GalleryCollection, GalleryContent } from '../src/gallery/types'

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
