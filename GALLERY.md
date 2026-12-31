# The COZMC Gallery

A page where visitors browse featured collections and their artwork, with no wallet needed: **Community › Gallery**, at `#/community/gallery`.

It only shows pictures and information. It doesn't mint, sell or transfer anything itself: in a build made for their sale, each of the twelve Zodiac artworks has a button that leads on to its own page, where a numbered copy can be bought (`#/zodiac/<sign>`, docs/zodiac-sale.md). Otherwise nothing here has a price, and it doesn't fetch anything from Pera, Wen Tools or any other service. Every collection and each artwork have a button that leads on to the free Holo Studio (`#/holo-studio`, `src/holo/HoloStudio.tsx`), where anyone tries looks on the artworks without a wallet; a look stays in the visitor's browser. From a collection the Studio opens with the artwork of it that was chosen there last, or with its first.

## Where things are

| What | Where |
|---|---|
| **Approved content (the file you edit)** | `src/gallery/content.ts` |
| **Images** | `public/gallery/<collection-id>/`, written in the file as `/gallery/<collection-id>/<file>` |
| Demonstration placeholders (never live) | `src/gallery/demo.ts` |
| The page | `src/tabs/Gallery.tsx`, `src/gallery/parts.tsx`, styles under "Community › Gallery" in `src/styles.css` |
| Rules: visibility, order, checks | `src/gallery/model.ts` |
| The Zodiac collection: titles, picture descriptions, order | `src/gallery/additions/zodiac-starprints.ts`. The Holo Studio has the same titles and descriptions in `public/holo/zodiac-starprints/catalog.json`, and the titles once more in `src/holo/artworks.json`: change them together (`npm test` compares the first two) |
| BEX's meanings of the twelve Zodiac artworks, "Symbolism & Character" in the enlarged view | `src/gallery/additions/zodiac-symbolism.ts`: the words of BEX's guide, to the letter. Don't edit them; `npm test` holds a checksum of each text. The file is fetched only when one of these artworks is opened |

While `content.ts` is empty, the live page says **"Gallery coming soon."**

## Add your first collection and artwork

1. Put the images in a new folder named after the collection's id, for example `public/gallery/cosmic-relics/`:
   - `cover.webp`: the collection's cover. It is shown at 3:2 (cropped to fit), so keep the subject near the centre.
   - one file per artwork, for example `relic-001.webp`. In the grid it is cropped to a square; the enlarged view shows the whole image.

   WebP or JPG, about 1600 px on the longest side, ideally under 500 KB each.

2. Open `src/gallery/content.ts` and add the collection to `COLLECTIONS` and the artwork to `ARTWORK`:

   ```ts
   export const COLLECTIONS: GalleryCollection[] = [
     {
       id: 'cosmic-relics',                       // used in the link: #/community/gallery/cosmic-relics
       name: 'Cosmic Relics',
       description: 'Pixel artefacts recovered from the edge of the COZMC universe.',
       cover: { src: '/gallery/cosmic-relics/cover.webp', alt: 'A glowing green relic floating above a violet nebula' },
       // randomCover: true,                                     // optional: one of its artworks as the cover, another each visit
       // coverFocus: 'top',                                     // optional: crop the cover from the top, not the middle
       // link: { url: 'https://…', label: 'Collection page' },   // optional: the collection's real page
       visible: true,
       order: 1,
     },
   ]

   export const ARTWORK: GalleryArtwork[] = [
     {
       id: 'relic-001',                            // unique across the whole gallery
       collection: 'cosmic-relics',                // the collection's id
       title: 'Relic #001',
       image: { src: '/gallery/cosmic-relics/relic-001.webp', alt: 'A cracked crystal orb with a tiny astronaut inside' },
       description: 'The first relic recovered.', // optional
       // asaId: 0000000000,                       // optional: only a verified ASA ID (a number, no quotes)
       // explorerUrl: 'https://…',                // optional: only a verified explorer page
       visible: true,
       order: 1,
     },
   ]
   ```

   The names, text and images above are only an example; use the approved ones. To add a collection link, ASA ID or explorer link, remove the `//` and fill in the verified value.

3. Check it:

   ```bash
   npm test
   ```

   The gallery checks in `npm test` tell you exactly what's wrong: a missing alt text, an id with capitals or spaces, artwork pointing at a collection that doesn't exist, a link that doesn't start with `https://`, an ASA ID that isn't a whole number.

4. See it: `npm run dev`, then open http://localhost:5173/?gallery=approved#/community/gallery. Leaving out `?gallery=approved` shows the demonstration placeholders instead.

5. Commit, and go live the usual way (see `CLAUDE.md`: deploy only `main`).

## Everyday changes

- **Edit text or an image:** change `name`, `description`, `title`, `alt` or `src`. To replace a picture, overwrite the file or point `src` at a new one (and remake its smaller copies, below, or delete them). Not the Zodiac pictures: see the next point.
- **The Holo Studio follows the gallery.** After adding, changing, hiding or reordering anything outside the Zodiac collection, run `npm run holo:catalogs` and commit what it writes (`public/holo/<collection>/catalog.json` and `src/holo/artworks.json`); `npm test` fails until you do. Its pictures must be WebP files in `public/gallery/<collection-id>/`. A new collection also needs its credit in `scripts/holo-catalogs.ts` (cards say "Art by …") and its address in `HOLO_CATALOGS` (`src/config.ts`). The large view shows a picture up to about 740 pixels wide, more on sharp screens, so use an original of at least 1000. **The glow of the eyes** needs their places on the picture, in `src/holo/eyes.json` (x, y, half width and half height in parts of the picture's longer side, and the turn): an artwork without a line there has no "Eye glow" in the Studio. After replacing a picture with another crop, measure them again; `npm run test:browser -- holo-studio` looks whether each place is an eye.
- **The Zodiac pictures stay as they are.** Don't replace, rename or remove anything in `public/gallery/zodiac-starprints/`, `public/artists/bex/` or `public/holo/`: BEX approved the pictures and the mark, the Holo Studio draws its cards with these files, and its catalog holds their checksums. A changed picture is a new artwork, with files and an id of its own. `npm test` fails as soon as a picture, the mark or the card renderer changes.
- **Smaller copies (optional, for big pictures):** phones load a picture wider than about 800 pixels much faster from a narrower copy. Save copies 480, 720 and 960 pixels wide as WebP at about 82% quality next to the original (`cozmc-og-480.webp` and so on), then list them with the original's width:

  ```ts
  image: {
    src: '/gallery/cozmc-originals/cozmc-og.webp', width: 1439,
    smaller: [
      { src: '/gallery/cozmc-originals/cozmc-og-480.webp', width: 480 },
      { src: '/gallery/cozmc-originals/cozmc-og-720.webp', width: 720 },
      { src: '/gallery/cozmc-originals/cozmc-og-960.webp', width: 960 },
    ],
    alt: '…',
  },
  ```

  Covers and the grid then pick the smallest copy that is sharp on each screen; the enlarged view always shows the original. Every copy must be narrower than the original, and `npm test` checks that each one is listed with a width. Copies of a picture narrower than 800 pixels save little, so skip them.
- **Reorder:** change `order`. Lower numbers come first; equal numbers sort by name or title.
- **Hide:** set `visible: false`. The item disappears from the page and its direct links show "not available". (Then run `npm run holo:catalogs`, which takes it out of the Holo Studio. The Studio and the menu's search don't know about a hidden Zodiac artwork: to take those off the site, take those two entries out as well.) Hiding a collection hides all its artwork. Hidden entries are still in the site's code and their image files can still be opened by address, so for anything that must stay private, leave it out of the repository.
- **Remove:** delete the entry and its image files (never those of a Zodiac artwork: see above). Keep an id unchanged once it's live, because links use it.
- **Collections:** start with one to three. Any number works.

## Links

- Gallery: `#/community/gallery`
- A collection: `#/community/gallery/<collection-id>`
- One artwork, opened large: `#/community/gallery/<collection-id>/<artwork-id>`

## Demonstration content and the preview

`src/gallery/demo.ts` holds clearly labelled placeholders: generated pictures marked "DEMO PLACEHOLDER", names that start with "Demo:", and no ASA IDs or explorer links. They also show the page's states (a hidden collection, an empty collection, hidden artwork, a missing image). They appear only in:

- `npm run dev`
- `npm run build:gallery-demo` (the development preview build)

A normal `npm run build` never contains them: the build drops them, and `vite.config.ts` stops the build with an error if they ever slip in. Keep approved content out of `demo.ts` and placeholders out of `content.ts`.

## Offline

The site's service worker keeps each gallery image a page has shown, so that page still shows its pictures offline (on the front page, the Zodiac cover that was seen last). (A visitor's very first page load doesn't count: the worker installs during it.) Nothing is downloaded ahead of time, since the folder is several megabytes. On each visit the worker also checks for a newer file, so after you overwrite a picture, a browser that kept the old one shows it once more, then the new one from the next visit on. Pointing `src` at a new file name shows the new picture at once. The rule is in `public/sw.js`; `tests/offline-gallery.browser.mjs` checks it.

## Checks

```bash
npm test                                   # includes tests/gallery.test.ts
npm run build:gallery-demo && npx vite preview --port 5199
SITE=http://localhost:5199 node tests/gallery.browser.mjs
npm run build && npx vite preview --port 5199
SITE=http://localhost:5199 GALLERY=production node tests/gallery.browser.mjs
SITE=http://localhost:5199 node tests/offline-gallery.browser.mjs       # gallery images offline
```
