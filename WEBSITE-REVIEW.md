# Website review fixes: what changed, how it was tested and how to ship it

Branch `release/website-review`. Status: merged into `main` and live on cozmc.live since 19 Dec 2026, 20:23 UTC:
deploy `6b26e7a966c29ea111299e38` (main d11436a), approved by Markus ("push your updates live"). Right after it,
`npm run check:live` passed all six checks, Netlify processed the three header rules, and cozmc.live on a phone
and a laptop showed no page errors and no content-policy warnings.
It already includes everything on `main` up to 584a428, live since 20:01 UTC that day: the 10M comet banner, which
now plays on every page load, and one meaning per button colour.
Preview: https://cozmc-gallery-preview.netlify.app, a static build of 2f85008 uploaded on 19 Dec (deploy
6b26e34ecaf9283a3f8679ac). It reads real chain data, so anything signed there is real. It has no server functions,
so the Cozmling wallet sign-in and Starprints are switched off there, the Lab form sends nothing, and it can't show
the security headers (see "Security headers").
It answers North Star's website review of 18 Dec 2026. Merging, deploying and the decisions below belong to Markus.

## What's in it

Nine branches, merged in this order:

| # | Branch | What a visitor notices |
|---|---|---|
| 1 | `fix/bonfire-precision` | The Bonfire shows exact amounts and asks for a review before the wallet opens. If a quantum-account fee problem is found after signing, it says "Nothing was sent". |
| 2 | `fix/lab-form-validation` | The Playtest Lab application checks an email address and a project link before sending, and states the interim eligibility rules. |
| 3 | `feature/score-review` | Posting a score shows a review screen with the cost before the wallet opens. |
| 4 | `fix/accessibility-and-recovery` | Six accessibility fixes from a scan of the live site. When a page fails to load or crashes, a Reload screen appears instead of a blank page. |
| 5 | `fix/home-copy-and-referral-note` | Home says "Free to play · No wallet needed" and links the Playtest Lab. Every Haystack link says "(referral link)". |
| 6 | `feature/header-and-first-game` | On a phone, the games come first. A 390 × 844 screen shows the first game without scrolling; Safari on an iPhone 13 leaves 664 px, enough for its top edge (on the live site it starts 1,146 px down). Every sub-tab fits, with Discord and X. Community has a gold icon, and a green underline when it's open, with no animation. |
| 7 | `perf/gallery-cover-and-home` | Pages load faster on a phone. Each page fetches only the on-chain data it shows, mostly after the first screen. The background and card videos start once the page has settled. The gallery's first picture loads at once, and phones get a smaller copy. See "Speed" below. |
| 8 | `fix/browser-tests` | Nothing on the site. One command, `npm run test:browser`, runs every browser test, and the four that failed on `main` pass again. See "How it was tested". |
| 9 | `fix/security-headers` | Nothing visible. Every page sends security headers: no other site may show COZMC in a frame, and a content policy lists every outside address the pages use. The policy only reports for now and blocks nothing. See "Security headers" below. |

Two conflicts, both between 1 and 5, are resolved in the merge commit of 5:

- `src/components/Burn.tsx`: keep the Bonfire dialog from 1, with `HaystackLink` from 5 for its Haystack link.
- `src/tabs/Home.tsx`: drop the `../lib/format` import. Once both are in, Home uses neither `fmt` nor `compact`.

Five more, between 7 and the earlier items, are resolved in the merge commit of 7, which lists them
(`Burn.tsx`, `Wallet.tsx`, `Arcade.tsx`, `Gallery.tsx`, `Home.tsx`). The Bonfire browser test's stand-in for the
chain data also gains item 7's two new hooks.

Item 8 merges without conflicts. Its merge commit adds this release's four new browser tests (`bonfire`,
`post-score`, `recovery`, `first-visit`) to the list in `scripts/test-browser.mjs`.

Item 9 conflicts only in that list, where its `headers` test sits next to `recovery` and `first-visit`. The merge
keeps all three.

Then `main` is merged in, up to bafdf13: the 10M comet banner, live since 19 Dec, with the burn goal moved on to
25M and no reward, so the site calls it the "next goal". Item 1's Bonfire work was written for the 10M goal, so the
merge joins the two in the goal meter (`src/components/Burn.tsx`). It keeps item 1's exact amounts, "remaining",
loading state and proposed burn, with main's wording for a goal without a reward: "Next goal" and "The community
passed 10M on Dec 19, 2026". Item 1's 10M sentence for a reached goal gives way to main's general one. Its "We'll
announce when it's ready to play" stays in the 10M milestone on Community › Token. The Bonfire tests check the same
boundaries at 25M.

A second merge brings in `main` up to 584a428, live since 19 Dec, 20:01 UTC: the comet scene plays on every page
load instead of once per visit (4384f1b), and each filled button colour has one meaning, with the Discord, Haystack
and Pact buttons outlined in their own colour (584a428). It merges without conflicts, and nothing in the release used
the `.btn--zap` style that 584a428 removes.

## Not changed

Rewards, the burn goals and what 10M unlocked (as on `main`: 10M reached, 25M next), Lab eligibility, NFT status,
rates, payout destinations, asset IDs, and the signing and payout rules.

No file changes in the wallet connections for Pera, Lute and Falcon (quantum) accounts (`src/lib/wallets.ts`,
`src/lib/pq.ts`), the old-address progress transfer (`src/move/`), the service worker or the Netlify
functions. In `src/components/Wallet.tsx`, only the COZMC balance changes: it shows 6 decimals and ignores a
lookup that finishes after the wallet changed. Item 7 also reads the holder list there only while a wallet is
connected. In `src/lib/chain.ts`, item 7 changes one read and nothing that signs: the Pact farm stakers query
leaves out each staker's asset lists, which the site never used (the same stakes on all three farms, checked
19 Dec 2026).

The flashing Community highlight (`claude/awesome-darwin-ltk99c`, 9dd262b) is not in this release. Item 6 is
the steady version North Star recommended, which Markus approved on 19 Dec. Both style the same Community tab,
so adding the flashing one later means choosing between them.

## Speed (item 7)

Lighthouse on a simulated mid-range phone over 4G, against a local copy of the build that caches files the way
Netlify does. Median of 3 runs, before (main 1ac9624) and after (item 7):

| Page | Score | Largest paint |
|---|---|---|
| Home, phone | 75 → 81 | 4.3 → 4.0 s |
| Gallery, phone | 70 → 76 | 8.5 → 5.2 s |
| Arcade, phone | 88 → 87 | 3.4 → 3.4 s |
| Playtest Lab, phone | 88 → 89 | 3.4 → 3.2 s |
| Home, desktop | 98 → 97 | 1.0 → 1.1 s |

- On-chain data: 839 KB in 28 requests at the start of every page before; 332 KB in about 20 after, most of it
  once the first screen is done. Home on a phone downloads about 3.9 MB instead of 4.6 MB.
- Arcade, Lab and desktop Home are unchanged within the spread between runs.
- Every page fades in from fully transparent (the channel-change effect in `src/styles.css`), and Chrome doesn't
  count anything drawn during that first invisible moment as the largest paint. The gallery's first cover now
  arrives that early, so a normal run credits the header logo and shows 3.8 s, which flatters it. The gallery row
  above is measured with the fade switched off in both versions. Visitors aren't affected.

What visitors notice: the background and card videos start about half a second after the page has loaded (the
still pictures show until then); on a phone, Home's card picture appears just after the first screen; the news
ticker and Home's numbers fill in a moment later; a page that needs data nothing else has loaded yet (Prizes, for
example) shows its loading state for a moment the first time.

## Security headers (item 9)

`netlify.toml` sends these on every page and file. No site code changes.

- `X-Frame-Options: DENY`: no other site may show COZMC inside a frame (click-jacking). The site puts none of its
  own pages in frames, and the move from cozmc.us uses none.
- `X-Content-Type-Options: nosniff`: browsers use the file type Netlify sends instead of guessing.
- `Referrer-Policy: strict-origin-when-cross-origin`: other sites see only `https://cozmc.live/`, never the page or
  its query, such as a one-time `?cozmc-move=` code. Browsers mostly do this already; the header makes it certain.
- `Content-Security-Policy-Report-Only`: every outside address the pages load from: chain data (algonode), NFD
  names, Pact, YouTube for the music, Google Fonts, and Pera's and Defly's pop-ups and bridges. **Report-only:**
  browsers block nothing and only warn in the console.
- `/manifest.webmanifest` is sent as `application/manifest+json` (Netlify sent `application/octet-stream`).

The tests enforce the policy, so anything it would block fails a test first. `tests/headers.browser.mjs` covers
every page, the music and each wallet's pop-up on a computer and a phone, the offline service worker, and another
site's frame being refused. `tests/move-e2e.mjs` covers the whole move from cozmc.us. Both read the headers with
Netlify's own parser (`@netlify/headers-parser` 10.1.1, an exact dev dependency). `npm run check:live` now also
checks that the headers are live, so an upload from an older copy can't drop them unnoticed.

Only real wallets can show two things: which bridge servers Pera's and Defly's pop-ups pick at run time (the tests
use stand-ins on Pera's and Defly's own domains, which the policy allows), and the real YouTube player. While the
policy only reports, neither can break anything. To enforce it later, open the live site with the browser console
showing. Connect Pera, Defly, Lute and Exodus, play music, and open a Starprint up to the wallet's confirmation,
then cancel. If no "report-only" warning appears, rename the header to `Content-Security-Policy`.

The preview can't show the headers. Its Netlify project ignores changes to the `netlify.toml` it is sent: on
19 Dec four uploads kept the header rules of its first deploy (11 Dec), and a test redirect and a test header
never appeared. cozmc.live's project (c0zmc) does pick changes up: the www.cozmc.live redirect, added on 7 Dec,
works. The first real check is `npm run check:live` right after the release deploys.

## Before merging: Markus's decisions

1. **The header (item 6).** Approved by Markus on 19 Dec, after comparing iPhone 13 screenshots of the live site
   and the release, as North Star asked. In Safari on an iPhone 13 the first game now starts 620 px down, so its
   top edge shows on the first screen. Showing all of it there would mean moving more, such as the Arcade intro,
   which this release doesn't do.
2. **What happens at 10M.** Answered on 19 Dec, when the community passed 10M: the live banner sends everyone to
   Discord for what's next. Community › Token says 10M unlocked the next arcade game and "We'll announce when it's
   ready to play." Markus confirmed the same day that this game is Reaper Relics, in the works, with more to come.
   When it launches, the Token line names it, and it joins the daily prize rotation the way Infinity Maze did: a
   dated rotation update in `src/config.ts`.
3. **Lab seats.** The form already requires applicants to be 18 or older. Item 2 adds "The host confirms each
   seat." It went live as written on 19 Dec; still open: is that right, and who is the host?

Also open, though not wording in this release: who answers support, handles account deletion and pays late
prizes when Markus is away?

## How it was tested

On 19 Dec 2026, on this branch's exact files:

- `npm run build` passes.
- `npm test`: 300 tests, 292 pass, 0 fail, 8 skipped (the skipped ones need PostgreSQL).
- `npm run test:browser`: 19 of 19 runs pass. That is every browser test, in Chromium. Nothing reaches a real wallet
  or the chain: each test refuses outside addresses or answers them itself, except Google Fonts, which some
  layout checks load. They cover the gallery on the live build and on its demonstration content,
  the Cozmling pages, Story Mode and the star chart, the wallet sign-in screens, the Bonfire, score posting, the
  recovery screen, a first visit, Six Paths and its lounge, the site-wide keyboard checks, music, the Grove's
  Discord link, the Starprint panel, the security headers (item 9), and the move from cozmc.us
  (`npm run test:move`), which now runs under the headers too.
- Accessibility, with axe-core 4.14 and the WCAG 2.2 AA rules: 16 pages on desktop and phone, no violations.
- The 10M comet banner from `main`, on the built release with item 6's header. It plays each time the site loads,
  not when moving between pages, and then holds, and the page below never moves. A click or Tab skips it, reduced motion shows the banner at once, and a
  background tab waits. It fits from 320 px to 1366 px with no overlap, and axe finds nothing. From 27 Dec 00:00 UTC
  the usual strip is back at the same height.

Playwright 1.63.0 and axe-core 4.14.1 are exact dev dependencies (item 8). `npm run test:browser` starts what each
test needs and stops it at the end; `npm run test:browser -- loft` runs only matching tests. On a new computer,
run `npx playwright install chromium` once first. Neither package runs anything when installed, so `npm ci` in
the daily payout workflow downloads no browser.

Four browser tests failed on `main` because the site had changed on purpose and they hadn't followed:
`cozmling-wallet` (a blank page since the Starprint mint switch, and no answer for the server's new hatch step),
`journey` (Pera's MainNet pin of 2 Dec), one keyboard check in `cozmling-loft` (the skin colours reordered round
the colour wheel on 18 Nov) and six scenarios in `celestial-sky` (the star reading above the chart, the bridge
story approved, and Story Mode opening with The First Familiar Thing since 30 Nov). Item 8 updates the tests
only.

## Shipping it

Follow "Deploying to cozmc.live" in `CLAUDE.md`:

1. After Markus approves, merge `release/website-review` into `main`. The release already includes `main` up to
   584a428. If `main` has moved on since, merge it into the release first and run the tests above again.
2. Deploy `main` from a fresh clone, naming the commit:
   `netlify deploy --prod --message "main <commit>"`. Never upload `dist` alone.
3. Run `npm run check:live`. With item 9 it also checks the security headers.
4. To roll back, republish the deploy that was live before: `6b26e25ea387213e110dab65` (main 584a428, the button
   colours, live 19 Dec 20:01 to 20:23 UTC).
