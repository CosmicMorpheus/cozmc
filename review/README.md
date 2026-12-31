# COZMC website, brand and Holo Studio review: 31 Dec 2026

Branch `claude/gallant-rubin-ww42tc`, started from `main` at `412a0904` (30 Dec 2026, "Merge pull request #28"), and
brought up to `main` at `3fce0d58` (31 Dec 2026) without conflicts. **Merged into `main` on 31 Dec 2026 at Mark's request. Not deployed or announced:** deploying, and every
decision marked "for Mark", are the founder's (PLAN.md, "Who decides", and "Waiting on Mark", item 8).

This page answers the brief "COZMC — Master Website, Brand & Holo Studio Enhancement". Each part says whether it is
**done on this branch** (built and tested), a **proposal** (written up, not built) or **already live** (found in place).

Screenshots: `review/screens/before/` is cozmc.live on 31 Dec 2026, and `review/screens/after/` is this branch built the
way the live site is built (Cozmlings hidden). Each is at 390, 768, 1024 and 1440 px wide, with full-page shots at 390
and 1440. Neither set shows chain numbers (holders, burned, scores): this container can't reach Algorand's servers, so
those show as "…" in both.

## 1. What was reviewed

- `main` 412a0904, and every branch with commits from 30–31 Dec. Two touch the same ground and were left alone:
  - `claude/laughing-heisenberg-jn3nfn` adds a "Cosmos" tab inside the Holo Studio (`HoloStudio.tsx`, `holo-studio.css`).
    This branch doesn't touch either file, so the two merge cleanly.
  - `claude/dreamy-dirac-rj3ww2` holds artwork-prep tools only.
- `claude/relaxed-mccarthy-j35qpz` is marked "replaced" in PLAN.md and was not used.
- The brand kit: `brand/brand-kit.html` (revision 17 Dec) and the 31 Dec revision sent in chat. Both are kept in
  `brand/archive/` (see 9).
- `WEBSITE-REVIEW.md` (North Star's 18 Dec review, live 19 Dec), `PLAN.md`, `GALLERY.md`, `SIX-PATHS.md`.
- Founder decisions kept as they are:
  - My player card sits right after the Gallery (24 Dec).
  - The steady Community highlight (19 Dec).
  - One meaning per button colour (19 Dec).
  - On a phone the Arcade's first game shows on the first screen (19 Dec).
  - Cozmlings are hidden on the live site (21 Dec).
  - Event Horizon is announced (20 Dec).
  - The Zodiac art is credited to BEX.
  - The official wordmark file (22 Dec).
- The Holo Studio renders correctly in real Chrome on cozmc.live: Aries, Leo, Scorpio, COZMC OG, OG RISE, the
  Starrunner and the Nebula Warden all drew their cards. The "artwork unavailable" message seen elsewhere came from
  that page fetcher, not the site. `tests/holo-studio.browser.mjs` covers the unavailable-artwork, renderer-failure and
  recovery cases, and it passes (see 8).

## 2. Audit: what we found, by priority

**P1: fix now (done on this branch)**

1. **The Holo Studio is hard to find.**
   - Before: it had no tab, no footer link and no place on Home. The only ways in were the menu's search and the
     buttons inside a gallery collection.
   - Now: it's in the header beside the Gallery, in the menu, in the footer, on Home just under the welcome, and on
     the Gallery's front page.
2. **The header shrinks as the site grows.**
   - Before: ten tabs shared one row with the logo and Connect. About ten media queries made the words smaller, closer
     together and icon-less as tabs were added, down to 11 px. Below 1281 px the tabs disappeared altogether, so
     tablets and small laptops had only the menu.
   - Now: the destinations have a row of their own in four groups. The words are 13 px with icons at every width. From
     768 px the row scrolls when it's too wide, so tablets see the destinations too.
3. **Home doesn't say what you can do.**
   - Before: after the welcome, two launch banners, a prize strip and the Bonfire came before any overview. The Gallery,
     the Holo Studio and Starprints got one small line.
   - Now: five "What you can do here" cards (Play, Build, Create, Discover, Connect), each saying whether a wallet is
     needed. The Bonfire moves below the arcade.
4. **Game covers are heavy.**
   - Before: every cover is 1280 × 960 (90–360 KB) but shows about 310 px wide. Home and the Arcade load about
     1.4 MB of covers.
   - Now: 640 px copies at 27–79 KB, picked automatically with `srcset`. About 1 MB less on Home and the Arcade for
     most screens. Phones with very sharp screens may still pick the full copy.

**P2: needs new artwork, or a decision**

5. **Cover lettering (your "cheesy" concern).** Seven covers paint their titles in four styles:
   - bevelled cartoon letters with heavy outlines and glow: Moon Bounce, Brick by Brick, Moonshot and Infinity Maze;
   - foil and italic chrome: COZMC Billiards;
   - pixel lettering: Reaper Relics and Nightshift Salvage.

   Adrift has no painted title, only a small "Tether connected" label. On every card the title then appears twice,
   because the card sets it again underneath.
   - Code can't remove painted letters without redrawing the art, and the art isn't ours to retouch.
   - This branch adds the template: a game with `coverArtClean` (text-free art) gets its title set by the site in
     Saira condensed, on a soft shade at the bottom left. See `review/compare/thumbnail-typography.webp` and the brand
     kit, page 12.
   - What's left is text-free artwork from the artist or ChatGPT (see 10).
6. **"Zodiac - Starprints" puts the word "Starprints" on two different things:** BEX's art series and the birth-chart
   NFTs. The collection name is on BEX's cards, so this branch doesn't rename it. Home and the brand kit say
   "Zodiac Reapers by BEX" in running text, and the sign picker says plainly that a birth chart is a Starprint.
   **For Mark and BEX:** rename the collection (for example "Zodiac Reapers")?
7. **Three Originals are small files.** COZMC OG BINARY is 256 px, RESPECT 400 and SHAMAN 512, so they look soft on
   cards. Larger originals are needed from their source. This is a request to whoever made them, not something to
   regenerate.
8. **Two launch banners at full height** (Nightshift Salvage, Adrift) still sit together on Home. They take themselves
   down on 11 and 15 Jan (`NEW_GAMES`). Not changed.

9. **Out-of-date words on the Gallery's front page.** The Six Paths collection says "Guardian NFTs are planned as a free
   way to recognize accepted Playtest Lab members; they aren't live yet". PLAN.md records all six minted on 21 Dec, and
   the team sends them by hand to accepted members. The text is approved gallery content, so it isn't changed here.
   **For Mark:** approve new words, for example "Guardian NFTs recognize accepted Lab members. Holding one doesn't
   guarantee a test seat."

**P3: polish (proposals)**

10. **The Playtest Lab's buttons are its own style.** "I Want to Test Games" is title case with no hard shadow, unlike
   every other button. Leave it until the Lab's owners review, since the Lab is mid-recruitment.
11. **Footer links** are one long row. Grouping them like the menu would help (proposal).

**Already strong:** the Playtest Lab's two audiences and its application form; button colours with one meaning each;
reduced motion respected everywhere; accessibility (axe clean on 16 pages, 19 Dec); the Gallery's larger view with
BEX's words and the way on to the Studio.

## 3. What changed on this branch

| Area | Change | Files |
|---|---|---|
| Header | Destinations on a row of their own, in groups: Home · Arcade, Playtest Lab, Event Horizon · Starprints, Holo Studio, Gallery, My player card · Community, The Bonfire · About. One type size, icons always, a thin rule between groups. Holo Studio gets a violet icon and a foil underline. From 768 px the row scrolls sideways with a fade; phones keep the menu. | `src/App.tsx`, `src/styles.css` |
| Menu | The same four groups, with Holo Studio among the main pages. Search "holo studio" still finds just the Studio. | `src/components/SiteMenu.tsx` |
| Footer | Holo Studio added to the footer links. | `src/App.tsx` |
| Home | A Holo Studio showcase straight after the welcome, then "What you can do here", then the launch banners and today's strips, the arcade, the Bonfire, the numbers and the community. The three numbered paths and the "Gallery is open" line are gone; their links live in the new cards. | `src/tabs/Home.tsx`, `src/components/HoloShowcase.tsx`, `src/components/Destinations.tsx` |
| Showcase | Three real Studio cards: COZMC OG, BEX's Leo (The Radiant Heart) and the Nebula Warden. They're still pictures captured from the Studio's own renderer on cozmc.live, so no card renderer runs on Home. One streak of light crosses each card, stopped for reduced motion and by Pause background. "Enter the Holo Studio" is green; "Explore the Gallery" is outlined. It says plainly: free, no wallet, your looks stay in this browser, and trying a look doesn't mint anything or make you the owner. | `public/assets/holo-showcase/` (6 files, 27–126 KB) |
| Find your sign | Twelve signs, drawn as strokes and in zodiac order, each opening its Zodiac Reaper in the Studio. One line links BEX's meanings and says a birth chart is a Starprint. | `src/components/HoloShowcase.tsx` |
| Gallery | The front page shows the showcase under the collections, offering "See the Zodiac Reapers" second. | `src/tabs/Gallery.tsx` |
| Covers | 640 px copies of every cover, chosen with `srcset`. A `coverArtClean` field and the title template, so text-free covers can come in without code changes. The pixel-canvas fallback is kept. | `src/components/GameThumb.tsx`, `src/arcade/types.ts`, `public/assets/*/cover-640.webp` |
| Icon | A "holo" pixel icon: a card with a streak of light. | `src/components/Pixel.tsx` |
| Tests | `tests/game-covers.test.ts`: every cover has its 640 px copy; the twelve signs and three showcase cards are in the Studio's list with the right titles and artist. | new |
| Brand kit | Version 4, for approval: 15 pages (was 7), with eight new ones. See 9. | `brand/brand-kit.html`, `brand/COZMC-Brand-Kit.pdf`, `brand/archive/` |

Not touched: games, scores, prizes, rewards, burns, fees, wallets, signing, the Netlify functions, NFT metadata or
minting, feature flags (Cozmlings hidden, Event Horizon, Slingshot), the Holo Studio's own code, artwork files and
catalogue checksums. Nothing is tracked or sent anywhere new.

## 4. Navigation: proposed layouts

- **Desktop (1440):** `review/compare/nav-desktop.webp`. Before: one crowded row. After: a utility row (menu and search,
  wordmark, prize timer, Discord, X, Connect) and a destination row.
- **Tablet (768 and 1024):** `review/compare/nav-tablet.webp`. Before: the menu only. After: the destination row,
  scrolling.
- **Phone (390):** unchanged on purpose. The menu holds everything, now in the same four groups, so the Arcade's first
  game still shows on the first screen (19 Dec).

**Approved by Mark, 31 Dec 2026:** the new order, with Starprints moved from second place into "Discover & create",
next to the Studio and the Gallery. My player card still comes right after the Gallery. The order is `NAV` in
`src/App.tsx`.

## 5. Home: proposed layout

`review/compare/home-desktop.webp` and `home-phone.webp`, before and after:

1. Welcome (unchanged).
2. Holo Studio showcase.
3. What you can do here.
4. New-game banners.
5. Today in the arcade.
6. The arcade shelf.
7. The Bonfire.
8. The numbers.
9. Community and partners (Haystack, Pact).
10. Footer.

The labels **Play · Build · Create · Discover · Connect** worked as you suggested, so I kept them. Each card's small
line says what is free and what needs a wallet.

## 6. Gallery and Starprints

- **Done:** the path "discover → learn → experience" runs from the Gallery's front page through each collection and each
  artwork's larger view (BEX's words, then "Try it in the Holo Studio") to the Studio. The Studio is now reachable
  from Home's sign picker too.
- **Kept apart:** Starprints and the Zodiac Reapers. The picker opens art in the Studio; Starprints stays the birth-chart
  page. The brand kit, page 10, sets the words for each.
- **Proposals:**
  - From a Starprint's result, a quiet line: "See BEX's artwork for your sun sign" (one link, no banner).
  - The collection rename in item 6 of section 2.

## 7. Holo Studio community ideas (proposals only)

All of these work with what exists, without accounts, servers, transactions or token rewards:

| Idea | How, without a backend | Effort |
|---|---|---|
| Presets (Solar Flare, Aurora, Nebula, Stardust, Black Hole, Cosmic Eclipse) | Six saved slider settings in the Studio, applied in one tap; looks still stay in the browser | Small: after the Cosmos tab branch lands |
| Featured look of the week | A dated entry in `src/config.ts`, like the prize rotation; Home's showcase links it | Small |
| Shareable look link | The look's settings in the address (`#/holo-studio?artwork=…&look=…`) | Medium |
| Discord screenshot challenge | A monthly theme ("Leo season"), posted by the team; entries are screenshots in Discord | None on the site |
| Artist spotlight | A short page or gallery note per artist, written with the artist | Small |

## 8. Tests

On this branch, 31 Dec 2026:

- `npm run build`: passes.
- `npm test`: 649 tests, 639 pass, 0 fail, 10 skipped (they need services this container doesn't
  run, such as PostgreSQL).
- **After bringing in `main` 3fce0d58:** `npm test` 678 tests, 662 pass, 0 fail, 16 skipped; `npm run test:browser`
  **33 of 33 pass**. The arcade's "two tabs" failure below was fixed in `main` (4e0b857a). The new
  `tests/typed-addresses.test.ts` from `main` now counts the Holo Studio once, since it has a tab.
- Before that, `npm run test:browser`: the whole suite, 33 runs in Chromium.
  - 30 passed on the first run.
  - Two failed because of this branch, were fixed, and pass again on re-run, together with the other tests that
    measure layout (site, cozmlings-hidden, first-visit, gallery):
    - `six-paths`: the second header row pushed the Playtest Lab's two buttons below the first screen at 1366 × 980.
      The wordmark's row is now shorter and the page starts closer under the header, so both buttons are back on the
      first screen.
    - `cosmic-pool` expected the full 1280 px cover. The arcade now picks the 640 px copy on purpose, and the test
      accepts either.
  - One still fails, and fails the same way on unchanged `main` 412a0904: `arcade-play`, "two tabs: what one has saved,
    the other keeps". It isn't caused by this branch, which doesn't touch saved scores. It's worth its own fix.
- Viewed in Chromium at 390, 768, 1024 and 1440 px (`review/screens/after/`).
- Not tested:
  - real phones and Safari;
  - chain numbers (blocked here);
  - Lighthouse (no change was made to how pages load beyond lighter covers and lazy showcase images).

## 9. Brand kit, version 4 (for approval)

`brand/COZMC-Brand-Kit.pdf` (15 pages) from `brand/brand-kit.html`. Pages 1–6 are the approved kit, brought up to date:
the address, Starprints, the share image, the hidden Cozmlings and the new header. The eight new pages are:

- 7: navigation and buttons;
- 8: the Holo Studio;
- 9: the Gallery and artist credits;
- 10: Starprints vs the Zodiac Reapers;
- 11: the Playtest Lab and the Six Paths (membership, Discord roles, Guardian NFTs and test seats kept apart);
- 12: arcade covers and the thumbnail template;
- 13: social graphics, sizes, safe areas and logo placement;
- 14: standards (type, responsive layout, animation, accessibility, promotional language).

Page 15 is the design tokens. The PDF is about 6 MB (its pictures recompressed with `brand/shrink-pdf.py`; the text is real text).

Earlier versions are kept in `brand/archive/`:

- `brand-kit-v3-2026-12-17.html` and `COZMC-Brand-Kit-v3-2026-12-17.pdf`, the copy in `main`;
- `brand-kit-v3-2026-12-31.html` and `COZMC-Brand-Kit-v3-2026-12-31.pdf`, the one sent in chat on 31 Dec.

## 10. Asset requests for ChatGPT

Only what existing art can't do. Everything else uses the artwork already in the repository. `review/chatgpt-request.zip`
holds the references and these instructions.

**A. Text-free game covers (7 files).** One per game, the same scene as today's cover with no lettering of any kind.

*Status, 31 Dec 2026:* all five wanted covers delivered by ChatGPT and in on the branch `feature/clean-game-covers`:
Moon Bounce and Brick by Brick (handoff R3), then Moonshot, COZMC Billiards and Nightshift Salvage (sent in chat, 1448 ×
1086, scaled to 1280 × 960). Each was checked at full size for lettering, including the 8 on the billiard ball. **Reaper Relics and Infinity Maze keep their own covers** (Mark's call, 31 Dec 2026), so no clean
cover is wanted for them.

| File | Game | Reference |
|---|---|---|
| `public/assets/moon-bounce/cover-clean.webp` | Moon Bounce | `moon-bounce/cover.webp` |
| `public/assets/brick-by-brick/cover-clean.webp` | Brick by Brick | `brick-by-brick/cover.webp` |
| `public/assets/moonshot/cover-clean.webp` | Moonshot | `moonshot/cover.webp` |
| `public/assets/stardust-run/cover-clean.webp` | Infinity Maze | `stardust-run/cover.webp` |
| `public/assets/cosmic-pool/cover-clean.webp` | COZMC Billiards | `cosmic-pool/cover.webp` |
| `public/assets/reapers-relics/cover-clean.webp` | Reaper Relics | `reapers-relics/cover.webp` |
| `public/assets/nightshift-salvage/cover-clean.webp` | Nightshift Salvage | `nightshift-salvage/cover.webp` |

- **Where:** the Arcade's game cards and Home's arcade shelf (GameThumb).
- **Size:** 1280 × 960 px (4:3), webp, at most 250 KB each. No transparency.
- **Text:** none at all: no title, no logo, no numbers, no signs. The site sets the title.
- **Safe area:**
  - Faces and the key action in the top two thirds, inside a 6% margin.
  - The bottom-left third is calm and darker, because the title sits there.
  - Phones and desktops show the whole 4:3 frame, so no extra cropping is needed.
- **Style:** the game's own world as in the reference (same characters, arena and colours); cinematic light on deep
  space; COZMC colours as accents. Don't add heavy outlines, neon text or "AI poster" chrome.
- **Code:** add `coverArtClean: '/assets/<game>/cover-clean.webp'` to the game's file in `src/arcade/games/`. Then run:

  ```bash
  python3 -c "from PIL import Image; im=Image.open('<file>'); im.resize((640,480), Image.LANCZOS).save('<file minus .webp>-640.webp', quality=80)"
  ```

  `tests/game-covers.test.ts` checks the copy is there.
- **Keep:** today's `cover.webp` files stay unchanged, as the fallback and for anything that links them.

**B. (Optional) Holo Studio announcement image.**

- **File:** `public/assets/holo-studio-share.jpg`, 1200 × 675, jpg, at most 300 KB.
- **For:** an X or Discord post announcing the Studio's new place on Home. Not used by the site yet.
- **Build it from** the three showcase cards in `public/assets/holo-showcase/` (use them as they are, don't redraw them)
  and the official wordmark `cozmc-wordmark-v2-912.webp`.
- **Text:** "Holo Studio · Art reimagined by you." in Saira condensed bold capitals, plus "Free · No wallet needed".
- **Safe area:** keep everything inside the middle 80%.

**Not for ChatGPT:** larger originals of COZMC OG BINARY, RESPECT and SHAMAN must come from their source, and BEX's and
the Guardians' art must not be regenerated.

## 11. Preview

Build and serve it locally:

```bash
git fetch origin claude/gallant-rubin-ww42tc && git checkout claude/gallant-rubin-ww42tc
```

```bash
npm ci
```

```bash
VITE_COZMLINGS_HIDDEN=1 npm run build
```

```bash
npx vite preview
```

Then open the address it prints. The preview reads the real chain, so anything signed there is real. Don't sign.

**No hosted preview yet.** The Netlify tool available here publishes to a project's main address, with no private
draft. That would replace either cozmc.live or the existing review preview (cozmc-gallery-preview). **For Mark:** with
your go-ahead, a new Netlify project can be made just for this branch: a static build with no server functions, like
cozmc-gallery-preview.

## 12. Rollback

Nothing is live, so there's nothing to roll back today. If this branch is merged and deployed later:

- **Before deploying:** revert the merge commit on `main` (`git revert -m 1 <merge>`), push, and deploy `main` as
  CLAUDE.md says.
- **After deploying:** republish the deploy that was live before it in Netlify (Deploys → that deploy → Publish
  deploy). Then run `npm run check:live`.
- **One part at a time:** each area above is its own file. The showcase and the cards are two lines in
  `src/tabs/Home.tsx`; the header order is `NAV` in `src/App.tsx`.
