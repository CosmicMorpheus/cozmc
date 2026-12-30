/* ============================================================
   COZMC Gallery: APPROVED content. This is the file to edit.
   ============================================================

   Everything here goes live with the next deploy, so add only collections and artwork the team has approved.
   While both lists are empty, the gallery page says "Gallery coming soon."

   Images go in public/gallery/<collection-id>/ and are written here as "/gallery/<collection-id>/<file>".
   A full https:// address also works. Big pictures can list smaller copies for phones (`width` and `smaller`):
   see "Smaller copies" in GALLERY.md.

   - Add a collection:  add an entry to COLLECTIONS.
   - Add artwork:       add an entry to ARTWORK with `collection` set to the collection's id.
   - Reorder:           change `order` (lower numbers first).
   - Hide:              set `visible: false`. It disappears from the page and its direct links stop working.
                        Hidden entries are still in the site's code, so keep anything secret out of this file.
   - Remove:            delete the entry (and its image files; not those of the Zodiac artworks: GALLERY.md).

   Never invent an ASA ID or explorer link: leave them out until they are verified.
   `npm test` checks this file (ids, links, alt text, collections that exist).
   Step-by-step guide with an example: GALLERY.md at the top of the repository.

   Example (copy, then change every value; the <…> parts must be replaced or deleted):

   COLLECTIONS:
     {
       id: 'cosmic-relics',
       name: 'Cosmic Relics',
       description: 'Pixel artefacts recovered from the edge of the COZMC universe.',
       cover: { src: '/gallery/cosmic-relics/cover.webp', alt: 'A glowing green relic floating above a violet nebula' },
       link: { url: 'https://<the collection's real page>', label: 'Collection page' },   // optional
       visible: true,
       order: 1,
     },

   ARTWORK:
     {
       id: 'relic-001',
       collection: 'cosmic-relics',
       title: 'Relic #001',
       image: { src: '/gallery/cosmic-relics/relic-001.webp', alt: 'A cracked crystal orb with a tiny astronaut inside' },
       description: 'The first relic recovered.',            // optional
       asaId: <verified ASA ID>,                              // optional: a number, only a verified ID
       explorerUrl: 'https://<verified explorer page>',       // optional: only a verified link
       visible: true,
       order: 1,
     },
*/
import { paths, stage, status } from '../six-paths/paths'
import { ZODIAC_STARPRINTS_ARTWORK, ZODIAC_STARPRINTS_COLLECTION } from './additions/zodiac-starprints'
import type { GalleryArtwork, GalleryCollection, GalleryContent } from './types'

export const COLLECTIONS: GalleryCollection[] = [
  // a different artwork as the cover on each visit, cropped from the top so horns and halos stay whole (Mark's call, 29 Dec 2026)
  { ...ZODIAC_STARPRINTS_COLLECTION, randomCover: true, coverFocus: 'top' },
  {
    id: 'six-paths', name: 'The Six Paths',
    description: 'Six Guardians, a planned collection on Algorand. Each one is a way to help an indie game grow. Guardian NFTs are planned as a free way to recognize accepted Playtest Lab members; they aren’t live yet. Playtest Lab · ' + status + '. ' + stage,
    cover: { src: paths[0].thumb, alt: paths[0].alt },
    visible: true, order: 3,
  },
  {
    id: 'cozmc-originals',
    name: 'COZMC Originals',
    description: 'Original artwork created and owned by COZMC.',
    cover: {
      src: '/gallery/cozmc-originals/cozmc-og.webp',
      width: 1439,
      smaller: [
        { src: '/gallery/cozmc-originals/cozmc-og-480.webp', width: 480 },
        { src: '/gallery/cozmc-originals/cozmc-og-720.webp', width: 720 },
        { src: '/gallery/cozmc-originals/cozmc-og-960.webp', width: 960 },
      ],
      alt: 'COZMC OG: a forest warrior with a bark-carved golden skull face, glowing blue eyes and a green infinity mark, against a blurred starry sky',
    },
    visible: true,
    order: 1,
  },
]

export const ARTWORK: GalleryArtwork[] = [
  ...ZODIAC_STARPRINTS_ARTWORK,
  ...paths.map(p => ({
    id: p.id, collection: 'six-paths', title: p.name, description: p.story,
    image: { src: p.src, alt: p.alt }, visible: true, order: Number(p.number),
  })),
  {
    id: 'cozmc-og',
    collection: 'cozmc-originals',
    title: 'COZMC OG',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og.webp',
      width: 1439,
      smaller: [
        { src: '/gallery/cozmc-originals/cozmc-og-480.webp', width: 480 },
        { src: '/gallery/cozmc-originals/cozmc-og-720.webp', width: 720 },
        { src: '/gallery/cozmc-originals/cozmc-og-960.webp', width: 960 },
      ],
      alt: 'A forest warrior with a golden, bark-carved skull face and glowing electric-blue eyes. A green infinity mark glows on the forehead and green energy lines run across the face. Root-like dreadlocks with moss fall over dark armor with bronze buckles and a charcoal scarf, against a blurred space background with a planet and a bright star.',
    },
    description: 'COZMC OG carries the presence of an ancient forest warrior. Electric-blue eyes burn beneath a golden, bark-carved skull, while green energy flows through his face beneath a glowing infinity mark. Root-like dreadlocks woven with leaves fall over dark armor, bronze accents, and a charcoal scarf. With an unwavering gaze, he embodies resilience, growth, and quiet strength. Rooted in nature. Built to endure.',
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 1,
  },
  {
    id: 'cozmc-og-rise',
    collection: 'cozmc-originals',
    title: 'COZMC OG RISE',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og-rise.webp',
      width: 840,
      smaller: [
        { src: '/gallery/cozmc-originals/cozmc-og-rise-480.webp', width: 480 },
      ],
      alt: 'A forest warrior raising a clenched fist high, with a bark-carved skull face, glowing electric-blue eyes and a green infinity mark on the forehead. Green energy cracks run across the face and the raised forearm. Root-like dreadlocks with moss fall over a charcoal cloak, worn metal shoulder plates and a chest strap with a bronze compass medallion, against a black background.',
    },
    // description: optional; add the approved text when there is one
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 2,
  },
  {
    id: 'cozmc-og-roots',
    collection: 'cozmc-originals',
    title: 'COZMC OG ROOTS',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og-roots.webp',
      width: 1254,
      smaller: [
        { src: '/gallery/cozmc-originals/cozmc-og-roots-480.webp', width: 480 },
        { src: '/gallery/cozmc-originals/cozmc-og-roots-720.webp', width: 720 },
        { src: '/gallery/cozmc-originals/cozmc-og-roots-960.webp', width: 960 },
      ],
      alt: 'An illustrated forest warrior with arms crossed, a bark-carved skull face, glowing electric-blue eyes and a green infinity mark on the forehead, with green energy lines across the face. Root-like dreadlocks dotted with small yellow flowers fall over a charcoal scarf, dark clothes, bronze shoulder plates and forearm bands, and a strap with a bronze sun medallion.',
    },
    // description: optional; add the approved text when there is one
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 3,
  },
  {
    id: 'cozmc-og-shaman',
    collection: 'cozmc-originals',
    title: 'COZMC OG SHAMAN',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og-shaman.webp',
      alt: 'An illustrated forest shaman with a bark-carved skull face, glowing electric-blue eyes, a green infinity mark on the forehead and a long white beard, wearing a pointed green wizard hat. One hand holds a twisted wooden staff topped with a green crystal; the other holds a smoking pipe. Root-like dreadlocks dotted with small yellow flowers fall over a green cloak embroidered with golden ferns.',
    },
    // description: optional; add the approved text when there is one
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 4,
  },
  {
    id: 'cozmc-og-respect',
    collection: 'cozmc-originals',
    title: 'COZMC OG RESPECT',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og-respect.webp',
      alt: 'An illustrated forest warrior raising a clenched fist, with a bark-carved skull face, glowing electric-blue eyes, a green infinity mark on the forehead and green energy lines across the face. Root-like dreadlocks dotted with small yellow flowers fall over a charcoal scarf, a bronze shoulder plate and a strap with a bronze sun medallion.',
    },
    // description: optional; add the approved text when there is one
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 5,
  },
  {
    id: 'cozmc-og-binary',
    collection: 'cozmc-originals',
    title: 'COZMC OG BINARY',
    image: {
      src: '/gallery/cozmc-originals/cozmc-og-binary.webp',
      alt: 'An illustrated portrait of a forest warrior with a bark-carved skull face, glowing blue eyes, a green infinity mark on the forehead and green energy lines across the face. Long auburn hair with braids and green leaves carries glowing binary digits: 0100110, 0101 and 1010. A green crystal earring hangs above a charcoal scarf and a leaf-patterned bronze collar.',
    },
    // description: optional; add the approved text when there is one
    // asaId and explorerUrl: add once it is minted and the ASA ID is verified
    visible: true,
    order: 6,
  },
]

export const APPROVED_GALLERY: GalleryContent = { collections: COLLECTIONS, artwork: ARTWORK }
