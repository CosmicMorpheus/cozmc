/** Types for holo-adapter.mjs. The functions check all of this at run time; the types describe a catalog that passes. */

export type ZodiacSign = 'aries' | 'taurus' | 'gemini' | 'cancer' | 'leo' | 'virgo' | 'libra' | 'scorpio'
  | 'sagittarius' | 'capricorn' | 'aquarius' | 'pisces'

/** Whole numbers: foil and stars 0..100, tilt 0..18. */
export interface HoloEffects {
  foil?: number
  stars?: number
  tilt?: number
}

export interface PublicCatalogCollection {
  /** Lowercase letters, digits and single dashes, at most 64 characters. */
  id: string
  /** At most 48 UTF-16 units: it is painted on the card. */
  name: string
  /** At most 64 UTF-16 units. */
  series: string
  /** At most 64 UTF-16 units. */
  version: string
  /** `zodiac-12`: every artwork has a `sign`, each sign once. `open`: no artwork has one. */
  kind: 'zodiac-12' | 'open'
  /** The artist's name, at most 48 UTF-16 units. */
  artist: string
  artistId: string
}

export interface PublicCatalogSignature {
  id: string
  /** Exactly `/artists/<artistId>/<file name>` ending in `.webp` or `.png`: letters, digits, dots, dashes and underscores. */
  src: string
  mediaType: 'image/webp' | 'image/png'
  width: number
  height: number
  bytes: number
  /** 64 lowercase hex characters. */
  sha256: string
}

export interface PublicCatalogVariant {
  /** Exactly `/gallery/<collection.id>/<artwork.id>-<width>.webp`; in an `open` collection any plain `.webp` file name in that folder. */
  src: string
  width: number
  height: number
  bytes: number
  sha256: string
}

export interface PublicCatalogImage {
  /** The widest variant's `src`. */
  src: string
  width: number
  /** At most 600 UTF-16 units. */
  alt: string
  /** Narrower variants, by `src` and `width`. May be empty. */
  smaller: { src: string; width: number }[]
}

export interface PublicCatalogArtwork {
  id: string
  sign?: ZodiacSign
  /** The full title, at most 200 UTF-16 units. Over 48 it needs a `cardLabel`. */
  title: string
  /** What the card shows in place of the title, at most 48 UTF-16 units. */
  cardLabel?: string
  /** Equal to `collection.artist`. */
  artist: string
  masterSha256: string
  /** 1..4. */
  faces: number
  image: PublicCatalogImage
  /** Ascending by width; the last one is the primary image. */
  variants: PublicCatalogVariant[]
}

export interface PublicCatalog {
  schema: 'cozmc-public-catalog/1'
  schemaVersion: 1
  collection: PublicCatalogCollection
  /** `null`: the card says ART BY and the artist's name in letters. */
  signature: PublicCatalogSignature | null
  holo: { format: 'cozmc-galaxy-v1'; effects: Required<HoloEffects> }
  artworks: PublicCatalogArtwork[]
}

/** The renderer settings a preset carries, in the order they are written. */
export interface HoloCardSettings {
  character: string
  collection: string
  artist: string
  /** A same-origin path. */
  art: string
  /** A same-origin path. */
  signature: string
  foil: number
  stars: number
  tilt: number
  nebula: 0
  twinkle: 0
  energy: 0
  flow: 0
  pulse: 0
  /** A visual seed only. */
  seed: number
  paused: false
  points: never[]
}

export interface HoloPreset {
  format: 'cozmc-galaxy-v1'
  card: HoloCardSettings
}

/** The kit's `<cozmc-card>` element, as far as a page needs it. */
export interface CozmcCardElement extends HTMLElement {
  configure(patch: { foil?: number; stars?: number; tilt?: number; paused?: boolean }): CozmcCardElement
  readonly settings: Record<string, unknown>
  readonly ready: Promise<void>
}

export type HoloStatus = 'static' | 'loading' | 'holo' | 'failed'

export interface HoloPreviewOptions {
  /** `false` keeps the static image and never touches the renderer. Default `true`. */
  holo?: boolean | undefined
  /** The static image's `sizes` attribute (lengths and media conditions only), used when the artwork has smaller copies. */
  sizes?: string | undefined
  /** Called with the new status at each change after `mountHoloPreview` has returned: `loading` to `holo` or
      `failed`, `holo` to `failed` when a shown card fails later, `failed` to `loading` on a retry. Not called
      during the mount call itself (read `status()` then) or for `destroy()`. */
  onStatus?: ((status: HoloStatus) => void) | undefined
}

export interface HoloPreviewHandle {
  /** The card in the page, or `null` when only the static image is shown. A retry makes a new one. */
  readonly element: CozmcCardElement | null
  /** The static image. Hidden while the card is shown; never removed before `destroy()`. */
  readonly image: HTMLImageElement
  /** The current attempt's FIRST outcome: `holo`, `failed`, or `static` when no card was tried or the mount was
      destroyed while loading. Never rejects. A card that was shown can fail later; this promise then still holds
      `holo`. Use `status()` or `options.onStatus` for what is shown now. */
  readonly ready: Promise<HoloStatus>
  /** What is shown now. */
  status(): HoloStatus
  /** After a failure, tries again with a new card element. At any other time it changes nothing. Returns `ready`. */
  retry(): Promise<HoloStatus>
  /** Removes everything the mount added. Safe to call during loading and more than once. */
  destroy(): void
}

/** Every `Error.message` the adapter throws or rejects with. */
export type HoloAdapterErrorCode =
  | 'invalid_catalog' | 'catalog_unknown_key' | 'catalog_missing_key'
  | 'invalid_id' | 'invalid_text' | 'invalid_hash' | 'invalid_collection_kind' | 'text_exceeds_renderer_limit'
  | 'invalid_signature_path' | 'invalid_image_type' | 'invalid_image_size' | 'invalid_image_path' | 'invalid_holo'
  | 'invalid_sign' | 'duplicate_sign' | 'duplicate_artwork_id' | 'duplicate_master_hash' | 'duplicate_image_hash'
  | 'card_label_exceeds_renderer_limit' | 'title_exceeds_renderer_limit' | 'artist_mismatch' | 'invalid_faces'
  | 'invalid_artwork_id' | 'artwork_not_available'
  | 'invalid_effects' | 'unsupported_effect' | 'invalid_effect_value'
  | 'catalog_text_too_long'
  | 'invalid_preview_host' | 'host_not_connected' | 'unsupported_option' | 'invalid_option'

/** Checks a catalog strictly and returns the same object. Throws on the first failed check. */
export declare function validateCatalog<T>(catalog: T): T & PublicCatalog

export declare function createPreviewPreset(catalog: PublicCatalog, artworkId: string, effects?: HoloEffects): HoloPreset

/** `host` must be in a document (`host_not_connected` otherwise): the renderer loads nothing for a card outside one. */
export declare function mountHoloPreview(
  host: HTMLElement,
  catalog: PublicCatalog,
  artworkId: string,
  effects?: HoloEffects,
  options?: HoloPreviewOptions,
): HoloPreviewHandle
