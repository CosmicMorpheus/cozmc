/* ============================================================
   COZMC Gallery: APPROVED content. This is the file to edit.
   ============================================================

   Everything here goes live with the next deploy, so add only collections and artwork the team has approved.
   While both lists are empty, the gallery page says "Gallery coming soon."

   Images go in public/gallery/<collection-id>/ and are written here as "/gallery/<collection-id>/<file>".
   A full https:// address also works.

   - Add a collection:  add an entry to COLLECTIONS.
   - Add artwork:       add an entry to ARTWORK with `collection` set to the collection's id.
   - Reorder:           change `order` (lower numbers first).
   - Hide:              set `visible: false`. It disappears from the page and its direct links stop working.
                        Hidden entries are still in the site's code, so keep anything secret out of this file.
   - Remove:            delete the entry (and its image files).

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
import type { GalleryArtwork, GalleryCollection, GalleryContent } from './types'

export const COLLECTIONS: GalleryCollection[] = [
]

export const ARTWORK: GalleryArtwork[] = [
]

export const APPROVED_GALLERY: GalleryContent = { collections: COLLECTIONS, artwork: ARTWORK }
