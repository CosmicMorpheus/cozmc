/* What the gallery shows, worked out from its content: only visible collections, only visible artwork in a visible
   collection, each in display order. Pure functions, no browser needed, so tests can check them directly. */
import type { GalleryArtwork, GalleryCollection, GalleryContent, GalleryImage } from './types'

export type GalleryView = {
  collections: GalleryCollection[]
  /** A visible collection's visible artwork, in order. */
  artworkOf: (collectionId: string) => GalleryArtwork[]
  /** A visible collection, or null (also for a hidden or unknown id). */
  collection: (id: string | null | undefined) => GalleryCollection | null
  /** Visible artwork in that visible collection, or null. */
  artwork: (collectionId: string, artworkId: string | null | undefined) => GalleryArtwork | null
}

const byOrder = <T extends { order: number }>(label: (x: T) => string) => (a: T, b: T) =>
  a.order - b.order || label(a).localeCompare(label(b))

export function galleryView(content: GalleryContent): GalleryView {
  const collections = content.collections.filter(c => c.visible === true).sort(byOrder(c => c.name))
  const shown = new Set(collections.map(c => c.id))
  const byCollection = new Map<string, GalleryArtwork[]>(collections.map(c => [c.id, []]))
  for (const art of content.artwork) if (art.visible === true && shown.has(art.collection)) byCollection.get(art.collection)!.push(art)
  for (const list of byCollection.values()) list.sort(byOrder(a => a.title))
  return {
    collections,
    artworkOf: id => byCollection.get(id) ?? [],
    collection: id => (id && collections.find(c => c.id === id)) || null,
    artwork: (collectionId, artworkId) => (artworkId && byCollection.get(collectionId)?.find(a => a.id === artworkId)) || null,
  }
}

/** The cover to show: the collection's own, or, with `randomCover`, the picture of one of its visible artworks.
    `pick` is a number from 0 up to 1, the same one for a whole visit, so the cover doesn't change while browsing. */
export function coverOf(collection: GalleryCollection, artwork: readonly GalleryArtwork[], pick: number): GalleryImage {
  if (!collection.randomCover || !artwork.length) return collection.cover
  return artwork[Math.min(artwork.length - 1, Math.max(0, Math.floor(pick * artwork.length)))].image
}

/** Only https:// links are ever rendered. */
export function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false
  try { return new URL(value).protocol === 'https:' } catch { return false }
}

/** An image is a site path ("/gallery/…"), an https:// address, or an inline picture (data:image/…, as the demo uses). */
const isImageSrc = (src: unknown) => typeof src === 'string' && ((src.startsWith('/') && !src.startsWith('//')) || src.startsWith('data:image/') || isHttpsUrl(src))
const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0
const pixels = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) > 0

/** Problems with an image's optional width and smaller copies. `what` is "the cover image" or "the image". */
function copyProblems(image: GalleryImage | undefined, at: string, what: string): string[] {
  if (!image || (image.width === undefined && image.smaller === undefined)) return []
  const problems: string[] = []
  if (!pixels(image.width)) problems.push(`${at}: ${what}'s width must be a whole number of pixels above 0`)
  if (image.smaller !== undefined) {
    if (!Array.isArray(image.smaller) || !image.smaller.length) problems.push(`${at}: ${what}'s smaller copies must be a list of at least one`)
    else for (const copy of image.smaller) {
      if (!isImageSrc(copy?.src)) problems.push(`${at}: each smaller copy of ${what} must be "/gallery/…" or an https:// address`)
      if (!pixels(copy?.width) || (pixels(image.width) && copy.width >= image.width)) problems.push(`${at}: each smaller copy of ${what} needs a width in pixels below the original's`)
    }
  }
  return problems
}

/** Problems in gallery content, as plain sentences. Empty when all is well. `npm test` runs this on the approved content. */
export function validateGallery(content: GalleryContent): string[] {
  const problems: string[] = []
  const seen = new Set<string>()
  for (const c of content.collections) {
    const at = `Collection "${c.id}"`
    if (!ID.test(c.id ?? '')) problems.push(`${at}: the id must be lowercase letters, digits and dashes`)
    if (seen.has(c.id)) problems.push(`${at}: another collection has the same id`)
    seen.add(c.id)
    if (!text(c.name)) problems.push(`${at}: needs a name`)
    if (!text(c.description)) problems.push(`${at}: needs a short description`)
    if (!isImageSrc(c.cover?.src)) problems.push(`${at}: the cover image must be "/gallery/…" or an https:// address`)
    if (!text(c.cover?.alt)) problems.push(`${at}: the cover image needs alt text`)
    problems.push(...copyProblems(c.cover, at, 'the cover image'))
    if (c.randomCover !== undefined && typeof c.randomCover !== 'boolean') problems.push(`${at}: randomCover must be true or false`)
    if (c.coverFocus !== undefined && c.coverFocus !== 'top') problems.push(`${at}: coverFocus can only be 'top'`)
    if (c.link !== undefined && !isHttpsUrl(c.link.url)) problems.push(`${at}: the link must start with https://`)
    if (typeof c.visible !== 'boolean') problems.push(`${at}: visible must be true or false`)
    if (!Number.isFinite(c.order)) problems.push(`${at}: order must be a number`)
  }
  const arts = new Set<string>()
  for (const a of content.artwork) {
    const at = `Artwork "${a.id}"`
    if (!ID.test(a.id ?? '')) problems.push(`${at}: the id must be lowercase letters, digits and dashes`)
    if (arts.has(a.id)) problems.push(`${at}: another artwork has the same id`)
    arts.add(a.id)
    if (!seen.has(a.collection)) problems.push(`${at}: collection "${a.collection}" doesn't exist`)
    if (!text(a.title)) problems.push(`${at}: needs a title`)
    if (!isImageSrc(a.image?.src)) problems.push(`${at}: the image must be "/gallery/…" or an https:// address`)
    if (!text(a.image?.alt)) problems.push(`${at}: the image needs alt text`)
    problems.push(...copyProblems(a.image, at, 'the image'))
    if (a.asaId !== undefined && !(Number.isSafeInteger(a.asaId) && a.asaId > 0)) problems.push(`${at}: asaId must be a whole number above 0`)
    if (a.explorerUrl !== undefined && !isHttpsUrl(a.explorerUrl)) problems.push(`${at}: explorerUrl must start with https://`)
    if (typeof a.visible !== 'boolean') problems.push(`${at}: visible must be true or false`)
    if (!Number.isFinite(a.order)) problems.push(`${at}: order must be a number`)
  }
  return problems
}

/** The address of a gallery page: the gallery, a collection, or one artwork opened in a collection. */
export function galleryHref(collectionId?: string | null, artworkId?: string | null): string {
  return `#/community/gallery${collectionId ? `/${encodeURIComponent(collectionId)}` : ''}${collectionId && artworkId ? `/${encodeURIComponent(artworkId)}` : ''}`
}

/** The artwork id in an address like #/community/gallery/<collection>/<artwork>, if any. */
export function artworkIdFromHash(hash: string): string | null {
  const parts = hash.replace(/^#\/?/, '').split('/')
  if (parts[0] !== 'community' || parts[1] !== 'gallery' || !parts[3]) return null
  try { return decodeURIComponent(parts[3]) } catch { return null }
}
