/* The shape of gallery content. The content itself is in src/gallery/content.ts (approved, goes live)
   and src/gallery/demo.ts (demonstration placeholders, never in a production build). */

/** An image: a file in public/gallery/ (written "/gallery/<collection-id>/<file>") or a full https:// address. */
export type GalleryImage = {
  src: string
  /** What the image shows, for people who can't see it. Describe the artwork; don't just repeat the title. */
  alt: string
  /** Optional, with `smaller`: the image's width in pixels. */
  width?: number
  /** Optional: narrower copies of the same picture. Phones and small tiles download one of these instead; the enlarged
      view always shows the original. Each is a path or https:// address, with its width in pixels. */
  smaller?: { src: string; width: number }[]
}

export type GalleryCollection = {
  /** Stable id used in links (#/community/gallery/<id>). Lowercase letters, digits and dashes. Don't change it once published. */
  id: string
  name: string
  /** One or two sentences. Plain text. */
  description: string
  cover: GalleryImage
  /** Optional: show one of the collection's own visible artworks as its cover, another one on each visit. `cover` stays as
      what shows when the collection has no artwork. */
  randomCover?: boolean
  /** Optional: which part of a tall or square cover the 3:2 crop keeps. The middle unless it says 'top'. */
  coverFocus?: 'top'
  /** Optional link to the collection's own page elsewhere (opens in a new tab). Must start with https://. */
  link?: { url: string; label?: string }
  /** false hides the collection, its artwork and its direct links. */
  visible: boolean
  /** Lower numbers come first. Ties are sorted by name. */
  order: number
}

export type GalleryArtwork = {
  /** Stable id used in links (#/community/gallery/<collection-id>/<id>). Unique across the whole gallery. */
  id: string
  /** The id of the collection this artwork belongs to. */
  collection: string
  title: string
  image: GalleryImage
  /** Optional. Plain text. */
  description?: string
  /** Optional Algorand ASA ID. Only a real, verified ID: never a guess. */
  asaId?: number
  /** Optional link to the artwork on a block explorer. Must start with https://. Only a verified link. */
  explorerUrl?: string
  /** false hides the artwork and its direct link. */
  visible: boolean
  /** Lower numbers come first within its collection. Ties are sorted by title. */
  order: number
}

/** What an artist's guide says about an artwork, below the rest in the enlarged view: one line at a glance, in parts, then the paragraphs (**…** is bold). */
export type ArtworkMeaning = { glance: readonly string[]; text: readonly string[] }

export type GalleryContent = {
  collections: readonly GalleryCollection[]
  artwork: readonly GalleryArtwork[]
}
