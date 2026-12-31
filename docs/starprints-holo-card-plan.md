# Starprints zodiac series: holographic gallery card, plan

> **Replaced, 31 Dec 2026.** Kept for its research only; don't build from this plan. What it planned went live in
> another form on 30 Dec:
> - BEX's twelve Zodiac artworks are in the gallery as "Zodiac - Starprints".
> - The free Holo Studio (`#/holo-studio`, `src/holo/`) does the holographic card for every gallery artwork.
>
> For the current state, see `main`: `GALLERY.md` and `PLAN.md`. Two points that may still be useful:
> - The research below on how Algorand wallets show NFTs (Pera's square crop, flat traits).
> - The artist credit: the live site credits the Zodiac art to BEX, while this plan used "Art From SOL".

Status, 22 Dec 2026: **plan and research done, no code yet.** Waiting on SOL's original Aries artwork, the
official wordmark and the infinity icon (see "Still needed"). This is the gallery
presentation; it doesn't mint NFTs or change any on-chain data.

## Decisions so far (founder, 22 Dec 2026)

| Question | Answer |
|---|---|
| What the series is | **Both**: a 12-card gallery collection now, and later the art becomes part of the Starprint NFTs (each Starprint shows its Sun sign's card). The NFT part is a separate step, Mark's call, done later. |
| What SOL delivers per sign | **Both files**: the art alone, without frame or text (the site draws those), and the finished card (for social posts and marketplaces). |
| Artist credit on the card | **"Art From SOL"**, exactly. |
| Confirmed card details | Roles, gemstones, elements and card numbers. |

## The 12 cards (from SOL's composite, please confirm the spelling)

Card numbers are assumed to run 01–12 from Aries to Pisces, as in the composite's order. Roles and elements
match the site's own Starprint data (`src/cozmling/domain/starprint.ts`); gemstones are new to the site.

| No. | Sign | Role | Gemstone | Element |
|---|---|---|---|---|
| 01 | Aries | The Pathfinder | Bloodstone | Fire |
| 02 | Taurus | The Keeper | Sapphire | Earth |
| 03 | Gemini | The Messenger | Agate | Air |
| 04 | Cancer | The Nurturer | Emerald | Water |
| 05 | Leo | The Radiant Heart | Onyx | Fire |
| 06 | Virgo | The Inventor | Carnelian | Earth |
| 07 | Libra | The Harmonizer | Peridot | Air |
| 08 | Scorpio | The Seeker | Aquamarine (Beryl) | Water |
| 09 | Sagittarius | The Wanderer | Golden Topaz | Fire |
| 10 | Capricorn | The Builder | Ruby | Earth |
| 11 | Aquarius | The Visionary | Garnet | Air |
| 12 | Pisces | The Dreamer | Amethyst | Water |

## Still needed before building

From SOL and Becka:

1. **Aries, art only, at full resolution.** The composite is 2000 px wide for all twelve, so one card in it is
   only about 460 px: fine to plan with, too small to ship. Ask for a lossless PNG, at least 2000 px on the long
   side, with nothing cropped.
2. **The same canvas size and shape for every sign**, so one frame fits all twelve. In the composite each card is
   4:5 portrait (about 463 × 580 px), and the art window inside it is roughly **square** (about 444 × 444), with
   the header above and the name panel below. Ask SOL whether the art-only file is that square or a taller picture
   the finished card crops. The frame follows the art's own shape either way, so nothing gets cropped.
3. **Where SOL's signature sits**, so the frame never covers it.
4. **Optional: a foil mask per sign.** A black-and-white PNG the size of the art: white where the foil may shine
   (cloak, sky, metal), black where it must not (the face and eyes). Without one, the foil stays light over the
   whole artwork so the face stays readable.
5. **The finished card** for each sign (for social posts and marketplaces; the site doesn't use it).

From the COZMC team:

6. **The pixel infinity icon** as a file (SVG, or a PNG at least 256 px). It isn't in the repo yet.
7. **The official holographic COZMC wordmark** as a file: a transparent PNG or SVG, at least 1000 px wide. The
   wordmarks in `public/assets/` (`cozmc-wordmark-v2-*.webp`, `cozmc-wordmark.*`, `cozmc-logo-*.png`) are **not
   the official one** (founder, 22 Dec 2026), so the card won't use them. The card uses the supplied file unchanged
   and shrinks it only, on a dark header with generous clear space. Until it arrives, the preview shows an empty
   space the wordmark's size, marked "wordmark".
8. **Confirm the table above.**

## How the card will be built (when the art arrives)

Follows the site's stack: React 19, TypeScript, Vite, plain CSS in `src/styles.css`, no new libraries and no new
outside addresses (so the security-header policy doesn't change).

**Layers, back to front.** Each is its own element, so the artwork can be swapped and the text stays sharp:

1. Soft shadow under the card. It moves opposite the tilt.
2. The card body: near-black `#070707`, a narrow reflective border, subtle pixel corner details, a restrained
   outer glow in the accent colour.
3. **SOL's artwork**, untouched: one `<img>` shown whole (never stretched, never cropped), in a window the
   artwork's own shape.
4. Foil: translucent bands of pink, gold, mint, cyan and violet, blended over the art at low strength and limited
   by the optional mask.
5. Glare: one broad, soft light spot.
6. Grain and sparkles: fine foil grain and a few pinpoint highlights, strongest where the light falls.
7. Text and marks, above every effect: the wordmark on a dark header, "STARPRINTS" (Silkscreen), the sign name
   (Saira), role and gemstone (Saira), element, card number (Martian Mono), and "Art From SOL".

**One light, one card.** The pointer position sets a handful of CSS custom properties on the active card only.
Tilt, foil position, glare, sparkles and shadow all read the same values, so they move together like light on one
physical card. One `requestAnimationFrame` loop eases them; leaving the card eases back to neutral.

**Behaviour:**

- At rest: a still card with a restrained foil finish.
- Desktop hover: tilt (default 6°, range 0–8°) and moving reflections.
- Click, Enter or Space: the larger inspection view, built on the gallery's existing dialog (Escape closes, focus
  returns to the card). It has an **"Original artwork"** switch that shows SOL's image alone, with no effects.
  ← and → step through the series, as the gallery already does.
- Phones: tap opens the inspection view. No hover, no device-motion permission; dragging on the enlarged card
  tilts it. The grid keeps normal scrolling (`touch-action: pan-y`).
- Reduced motion: no tilt or movement. The foil shows as a still sheen and the inspection view still works.
- Performance: only the card under the pointer animates. Effects pause when the card is off screen
  (IntersectionObserver) or the tab is hidden. Transforms and opacity only, nothing that relays out the page.
- Accessibility: visible focus ring (phosphor green), each card's label reads "Aries, card 01, The Pathfinder",
  descriptive alt text, and the gallery's existing axe checks.

**Settings you can adjust**, per collection with per-card overrides:

| Setting | What it changes | Default |
|---|---|---|
| `art` | the image, its width and height, smaller copies, alt text | (required) |
| `card` | number, sign, role, gemstone, element, credit, collection title; all optional | (from the table) |
| `accent` | glow and focus colour | phosphor `#8DFF6A`; the element colour is an option |
| `foil` | foil strength, 0–1 | 0.35 at rest, 0.7 while active |
| `tilt` | maximum tilt in degrees (0–8) | 6 |
| `glow` | outer glow strength, 0–1 | 0.4 |
| `mask` | optional foil mask image | none |

**Where it goes:**

- `src/gallery/holo/HoloCard.tsx`, the reusable card.
- The 12-row table as data in `src/starprints/zodiacCards.ts`, so the gallery now and the Starprint NFT later read
  the same source.
- A gallery collection in `src/gallery/content.ts` with a card layout. Its tiles are portrait cards instead of the
  usual square crop, and unfinished signs stay hidden (`visible: false`).
- **Review preview, development server only**, like the Lab's `?nfts=preview`: SOL's original beside the card,
  with live sliders for the settings above. Desktop and mobile screenshots for review. Nothing reaches cozmc.live
  until it's approved, merged into `main` and deployed the usual way.
- Tests: the 12 rows match the site's roles and elements, and the gallery data checks pass. Browser checks cover
  keyboard open and close, the "Original artwork" switch, reduced motion, tilt easing back to neutral, no
  sideways scroll on a phone, and axe.

## Brand notes and things to watch

- **Silkscreen sizes:** the site's own rule (`src/styles.css`) keeps Silkscreen at 16, 24, 32 or 40 px, where its
  pixels stay crisp. The brief asks for Silkscreen on small labels: the plan uses it at 16 px for "STARPRINTS"
  and similar, and Saira below that.
- **The reference video's foil is much stronger** than COZMC's brief: it washes the whole picture in rainbow. The
  plan takes its movement and edge light, at a far lower strength, so SOL's face and details stay clear.
- **The video shows someone else's artwork.** It's a motion reference only; nothing from it goes on the site.
- **Open-source holo card code:** the best-known example, simeydotme's `pokemon-cards-css`, is **GPL-3.0**
  (confirmed from its LICENSE file), so none of its code or CSS may go into the site. We write our own and borrow
  ideas only. Its newer `hover-tilt` says MIT in its LICENSE but MPL-2.0 in its README: reference only.

## Later: the art in the Starprint NFTs (not part of this task)

A Starprint's NFT picture is drawn by the server (`/api/starprint-image/<serial>.png`, `src/starprints/image.tsx`)
and its description is served live (`/api/starprint-meta/<serial>`). So the Sun sign's card can join the picture
without touching the chain, and it would also change the pictures of Starprints already minted on TestNet. No
MainNet Starprint exists yet, so before MainNet launch is the time to decide. A still PNG can't move: the
holographic version could go in the description's `animation_url` as a small page or video, if marketplaces show
it (research below). All of that is Mark's call.

## Research

Done 22 Dec 2026, mostly from search-result summaries: OpenSea's and Metaplex's own docs were out of this session's
network reach, so re-check exact wording there before relying on it.

### How to build the effect

Read from the code and LICENSE files on GitHub and from MDN's browser data. css-tricks.com and w3.org were out of
reach, so those points rest on search summaries.

- **Prior art:** `pokemon-cards-css` (GPL-3.0, ideas only) turns the pointer into CSS variables in one
  `requestAnimationFrame` loop and eases them with springs. Its foil is built from gradients alone (repeating
  rainbow bands at about 110°, `background-size` around 400%, moved by the pointer), blended with `color-dodge`
  and tamed with `brightness`/`contrast`/`saturate` filters. The glare is a radial gradient with `overlay`.
  Per-card foil masks use `mask-image`, and reverse-holo cards use `clip-path` to keep foil off the art
  ([Card.svelte](https://raw.githubusercontent.com/simeydotme/pokemon-cards-css/main/src/lib/components/Card.svelte),
  [base.css](https://raw.githubusercontent.com/simeydotme/pokemon-cards-css/main/public/css/cards/base.css)).
  It has no reduced-motion support and doesn't pause off screen; ours will do both.
- **Tilt libraries** (vanilla-tilt, react-parallax-tilt, both MIT) default to 15–20° with CSS transitions, far
  more than we want, and ignore reduced motion. Not needed: our own loop is small.
- **CSS, not WebGL.** WebGL gives truer foil, but browsers drop WebGL contexts past about 16, so a gallery would need
  one shared canvas, plus shaders and more weight. CSS layers are plenty for one restrained card. WebGL is only
  worth revisiting for the enlarged view.
- **Cost:** blend modes over large areas are heavy on phone GPUs
  ([Mozilla bug](https://bugzilla.mozilla.org/show_bug.cgi?id=1519718)). So: three or four blended layers at most,
  only the active card moves, `will-change` switched on only while it moves, and the loop stops once the card
  settles.
- **Grain:** a small tiling noise image, not a live SVG noise filter, which is slow to draw.
- **Blend modes flatten 3D:** an element with a blend mode can't keep `preserve-3d`, so the layers go inside one
  tilted element with `isolation: isolate`, not as separate 3D planes
  ([WebKit bug](https://bugs.webkit.org/show_bug.cgi?id=126158)).
- **Foil blend:** `soft-light` at rest; `color-dodge` with a brightness/contrast filter only while active.
  `color-dodge` alone blows out the highlights, which is what washes faces out.
- **Hover only for a mouse or pen:** `(hover: hover) and (pointer: fine)` plus the pointer event's `pointerType`.
  Grid cards keep the browser's normal touch handling, so scrolling never breaks; only drag-to-tilt in the enlarged
  view uses `touch-action: none`.
- **Enlarged view:** the gallery's existing dialog (Escape, focus kept inside, focus returned to the card).
- **Browser support** (MDN data): `mix-blend-mode`, `mask-image` (keep the `-webkit-` form too), `@property`
  (Safari 16.4) and `color-mix()` (Safari 16.2) all work in current Safari, Chrome and Firefox.

**Defaults this sets:** tilt 6° (range 0–8), perspective about 900 px, foil 0.35 at rest and 0.7 while active,
glow 0.4. Spring values are our own, tuned by eye in the preview.

### Card collections on Solana, Ethereum and Flow

- **Few tiers, colour-coded.** Sorare has four scarcity tiers (1,000 / 100 / 10 / 1), yellow, red, blue and black
  ([help.sorare.com](https://help.sorare.com/hc/en-us/articles/4406429217053-What-are-Pro-Cards)). Parallel tells
  rarity apart by the colour of the card's QR code ([Parallel basics](https://medium.com/parallelnft/parallel-basics-a-beginners-guide-4b58dba883f)).
  Gods Unchained uses border colour ([GU blog](https://portal.godsunchained.com/blog/gods-unchained-cards-and-sets)).
  COZMC has no tiers: don't invent any.
- **Depth from layers, not from moving the art.** Sorare's 3D cards put a frame between the front and back, with
  lighting, and keep the data at the top and bottom of the card
  ([Sorare card design 2.0](https://medium.com/sorare/sorare-card-design-2-0-how-3d-football-cards-came-to-life-27a1df9ea22b)).
- **The serial is shown as "N / total".** NBA Top Shot shows "#12 / 474" with the set, tier and stats
  ([Top Shot help](https://support.nbatopshot.com/hc/en-us/articles/4404116274451)). For us: "01 / 12".
- **Foil off the illustration.** Pokémon's Reverse Holo cards shine everywhere *except* the artwork
  ([TCGplayer](https://help.tcgplayer.com/hc/en-us/articles/360025636074)). That's the precedent for keeping SOL's
  face clear: strong foil on the frame, only a light sheen over the art, and the optional mask.
- **"The card is code".** Art Blocks' `animation_url` points at a self-contained HTML page
  ([Art Blocks docs](https://docs.artblocks.io/protocol/on-chain-generator.md)). That's the model if a Starprint
  ever carries the moving holographic card.
- **Zodiac collections:** none of note to benchmark against (Astronova, Galamarsium and others are small). The
  field is open.

### Metadata and launch

- **Trait shape (OpenSea, Magic Eden, Tensor):** `attributes: [{ trait_type, value }]`. A number can take
  `display_type: "number"` and `max_value`. Every media file needs a MIME type
  ([OpenSea media and traits](https://docs.opensea.io/docs/media-and-traits)).
- **Image size:** OpenSea suggests at least 3000 × 3000 px. The `image` must stand on its own, because some
  marketplaces show it in place of `animation_url`. HTML in `animation_url` runs in a sandbox with no same-origin
  access (third-party write-ups, not confirmed).
- **Reveal only final, locked files**, and announce when. A placeholder for unfinished items is the usual pattern
  ([Highlight](https://support.highlight.xyz/knowledge-base/for-creators/project-quick-start-guides/launch-a-delayed-reveal-collection)).
- **Provenance hash:** SHA-256 each original, join the hashes in a fixed order and hash again; publish it before
  minting, somewhere that can't be changed
  ([dev.to](https://www.dev.to/brodan/learning-nft-provenance-by-example-a-bored-ape-investigation-hfe)).

### What went wrong elsewhere

- **Hosting died:** FTX-hosted NFTs went blank
  ([Cointelegraph](https://cointelegraph.com/news/nfts-minted-on-ftx-break-highlighting-web2-hosting-flaws)), and
  about 19,000 RTFKT images vanished in April 2025 until they were moved to Arweave
  ([Decrypt](https://decrypt.co/316165/why-rtfkt-nike-ethereum-nft-artwork-disappeared)).
- **Art changed without warning:** Goblintown swapped every image for a middle finger
  ([Decrypt](https://decrypt.co/126261/goblintown-creator-trashes-nft-artwork-disables-trading-royalties-stand)).
  Holders need to know who can change what.
- **Inconsistent credit:** Tensorians' artist is named two ways in different sources. Use "Art From SOL" exactly,
  everywhere.

### On Algorand: how wallets and explorers will show it

Read from the ARC specs and from the open-source code of Pera's app and the Lora explorer. Pera's docs site and
Algorand news sites were out of this session's network reach. Defly, Lute, allo.info and the marketplaces are
**unverified**.

- **Pera crops to a square.** Its NFT grid uses square tiles filled edge to edge
  ([Pera grid styles](https://raw.githubusercontent.com/perawallet/pera-react-native/main/apps/mobile/src/modules/assets/components/CollectibleGridItem/styles.ts)),
  so a 4:5 card loses roughly the top and bottom 10% (the wordmark header and the name panel). For the NFT `image`,
  either put the whole card centred on a square black canvas, or keep text out of those strips.
- **Pera plays video, not HTML.** Its media types are image, video, audio and 3D model; there's no HTML
  ([Pera collectible types](https://raw.githubusercontent.com/perawallet/pera-react-native/main/packages/assets/src/models/collectibles.ts)).
  So a moving holographic Starprint would be a short MP4 loop in `animation_url`, with the interactive card linked
  from `external_url`. Pera shows media from its own copies, not from cozmc.live directly.
- **Lora never shows the animation when there's an image**, and shows any nested value as raw JSON text
  ([Lora asset mapper](https://raw.githubusercontent.com/algorandfoundation/algokit-lora/main/src/features/assets/mappers/asset.ts)).
  Today's `star_chart: { … }` would show as a JSON string there.
- **Traits should be flat.** ARC-16 puts them in `properties.traits` as plain strings or numbers, lists every
  trait on every NFT, and uses `"none"` where one doesn't apply
  ([ARC-16](https://github.com/algorandfoundation/ARCs/blob/main/ARCs/arc-0016.md)). Pera's app shows a flat
  name/value list.
- **ARC-3 details:** fill in every `*_mimetype` (clients may refuse to show media without one), and add
  `image_integrity` for fixed files. ARC-3's image guidance is 320–1080 px wide, aspect from 1.91:1 to 4:5
  ([ARC-3](https://github.com/algorandfoundation/ARCs/blob/main/ARCs/arc-0003.md)).
- **The asset URL is fixed at mint for good.** ARC-19 (IPFS, which the manager can repoint) is the alternative to
  site hosting ([ARC-19](https://github.com/algorandfoundation/ARCs/blob/main/ARCs/arc-0019.md)). ARC-89, an
  on-chain metadata registry, has no MainNet app yet.
- **Already in place:** `/api/starprint-meta/*` and `/api/starprint-image/*` send `Access-Control-Allow-Origin: *`,
  so explorers that fetch from the browser can read them.

**For Starprints (later, Mark's call):** add flat ARC-16 traits before the first MainNet mint (`Sun Sign`,
`Moon Sign`, `Rising Sign`, `Role`, `Gemstone`, `Card Number`, `Artist`, `Edition`), keeping `star_chart` as extra
data. `Element` and `Role` need no second trait: a Starprint's saved element and archetype already come from its
Sun sign (`src/starprints/cast.ts`), the same values the card shows. Test the traits in Pera on TestNet before
MainNet.

### Lessons for the zodiac series

1. One canvas size and shape for all 12, with the key content centred so a square thumbnail (Pera's grid) doesn't
   cut it. Ask SOL for originals of at least 3000 px on the long side: the site makes smaller copies, and
   OpenSea-style marketplaces want 3000 px.
2. Settle the trait names once, before the first card, and reuse them in the gallery and in Starprints: `Sign`,
   `Role`, `Gemstone`, `Element`, `Card Number` (01–12), `Artist`.
3. The NFT's `image` is the flat finished card. Any moving holographic version is an extra, never the only image.
4. The gallery effect is presentation only, so restyling it never touches on-chain data.
5. Unfinished signs: a clearly labelled "coming soon" card (sign name and silhouette), never a draft shown as
   final. Reveal each sign once its file is locked.
6. Before any Starprint carries the art: permanent storage with integrity hashes (not the site alone), and a
   provenance hash of the 12 originals. Mark's call.
