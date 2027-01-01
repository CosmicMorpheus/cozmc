# COZMC plan: what's live, what's next, who decides

This page shows where the project stands. Every session reads it at the start (CLAUDE.md). Update it whenever a
deploy, a merge, a switch or a decision changes something here. The details stay in the documents each line links to.

**Last checked 31 Dec 2026**, against `main` 4d2d98d2, Netlify and the live site.

**Who decides.** Mark, the founder, decides:
- what goes live, and when;
- every Netlify setting and switch;
- every MainNet signature and payment.

Claude builds and tests on branches. It opens and merges pull requests when asked, and deploys `main` only with
Mark's go-ahead (CLAUDE.md). Several sessions work at once and see each other's work only in `main`, so fetch `main`
before trusting this page.

**Deploys are on hold (Mark's call, 28 Dec).** Don't deploy piece by piece: everything goes live together, in one
deploy of `main`, once the work in progress is finished and Mark gives the go-ahead. Which work that covers isn't
recorded here: ask Mark. On 29 Dec Mark had the new songs go live ahead of the rest (deploy `6b33f1ab`, which also
took the Minted cards page off), then COZMC Billiards (deploy `6b33f3ae`), and on 30 Dec the 3D arcade's "arcade after dark" look with its new covers,
and with it everything then in `main`, the same morning the corrected Holders and Token pages (deploy `6b347ee1`), and later that day
the Zodiac gallery with the Holo Studio (deploy `6b34b89c`), then the Studio's glowing eyes with the whole gallery in it (deploy `6b352761`), and in the evening the crash repairs (deploy `6b354ce6`), then a second round of them with Nightshift Salvage's (deploy `6b359687`), and the update delivery fix (deploy `6b3597b5`), and on 31 Dec the third round of repairs with COZMC Billiards' Daily match and prize start (deploy `6b35ac9b`), then at 05:32 UTC everything in `main` at 167e32f7 (deploy `6b35e87e`, Mark's yes): the Holo Studio's Cosmos tab and foil tools, the website review's header and Home, and the repair for the free Algorand service (a page asks about a quarter as much; all visitors of the site share 256,000 units a day there, nodely.io/pricing). The hold still covers any other items of
his; remove this note once they are live.

**On deploy day, before Mark's combined deploy goes live** (Mark, 31 Dec, after ChatGPT's note): nothing on the site
presents token rewards (farms, prizes, staking) as guaranteed profit, and the prize rules and the Pact farms are
checked again that day. The Pact panel (Home, About) says "Rewards vary, aren't guaranteed and farms end… This isn't
financial advice", as How to play already did; the farm list itself comes live from Pact, and says so when Pact can't
be reached. Any announcement ChatGPT drafts is Mark's to approve before it's posted, rechecked when it's posted.

COZMC OG BINARY, the sixth picture in the gallery's COZMC Originals, went live on 30 Dec. Its file is only 256 px
wide, so a larger original would look sharper.

## Live now

| Part | State | Details |
|---|---|---|
| The site | Since 31 Dec, 01:16 UTC, cozmc.live runs `main` 4d2d98d2 (Netlify deploy `6b35ac9b`): the third round of repairs. A Starprint or player card that is paid for finishes by itself, and nobody pays twice for the same one on one device, also with two tabs (two devices within seconds still can: STARPRINT-NFT-REVIEW.md). The Daily Prizes page says which game is the prize game on which date, and when a day begins on the visitor's clock. Open pages ask Algorand's public index only for what is new (README.md). 3D that once brought a graphics card down starts one step lower. Old and typed addresses lead somewhere. Two tabs never undo each other's saved progress. And COZMC Billiards' Daily match and prize start. The deploy before it, `6b3597b5` (`main` da1d1332, 30 Dec, 23:47 UTC): a picture replaced under the same file name shows on a returning visitor's first visit after a deploy (README.md; the first visit after this deploy itself still went the old way). The deploy before it, `6b359687` (`main` d9d50ca1, 23:42 UTC): the second round of repairs. 3D games on a slow line no longer freeze the browser (their premade pictures are waited for, or the game opens in its original picture), Nightshift Salvage opens without a standstill, held keys and wrong or empty boards on a bad connection, and a first page that never stays black. The deploy before it, `6b354ce6` (`main` ab476589, 18:28 UTC): the first crash repairs (README.md, "When a page fails"). Before that, `6b352761` (`main` 1536248e): in the Holo Studio the eyes glow, every artwork of the gallery can be tried there, and an arrow points at its button on the Zodiac page. Before that: `6b34b89c` (`main` 7478e3ce), brought BEX's twelve Zodiac artworks and the free Holo Studio. Before that: `6b349743` (`main` a410a7e4), with bright neon bricks in Brick by Brick's 3D picture (Mark's call, from a phone recording). Before that: `6b3491e3` (`main` a35b483f): the three 3D games start in 3D for everyone, with "Use original" one press away. Before that: `6b347ee1` (`main` bbab5f8d), with the 3D arcade's "arcade after dark" look, its three new covers, COZMC OG BINARY, and the corrected Holders and Token pages: 32QP…AP56M is the team's main wallet (Mark, 30 Dec), no pool contract, and what it holds and has staked counts as the team's (25 %, not under 0.1 %). Before that: `6b347d19` (`main` d9e28006). `npm run check:live` passes. | CLAUDE.md |
| Music | 44 songs since 29 Dec (`MUSIC_IDS` in `src/config.ts`; 31 are Mark's picks that day). The new ones haven't been played through on the live site yet. Eleven look like fan uploads, which may be taken down; the player skips a missing video. | README.md |
| Share preview | Since 26 Dec the description leads with the Playtest Lab (the founder's wording) and the share image is the Playtest Lab artwork with the official wordmark (`cozmc-og-v5.jpg`). Sites that cached the old preview show it until they fetch again. | `index.html`; brand/README.md |
| Address | cozmc.live since 7 Dec; it is Netlify's primary domain. cozmc.us forwards each visitor, with their progress. | MOVE-TO-COZMC-LIVE.md |
| Starprints | Anyone can choose a moment and see its sky. Since 27 Dec a verified wallet can keep up to 10 (`COZMC_STARPRINTS_ENABLED=1` on c0zmc). | STARPRINT-NFT-REVIEW.md |
| Starprint NFTs | **Minting on MainNet since 27 Dec**, at most 20 a day since 30 Dec, 18:28 UTC (`COZMC_STARPRINT_DAILY_CAP=20`, Mark's go; 1 a day before that). Mark's calls on 27 Dec: the same issuer (`ZWLM…UJCS4`) and manager (`32QP…AAP56M`) as player cards, the birth chart picture as it is now, metadata at `cozmc.live/api/starprint-meta/N`, and no TestNet rehearsal. Three minted by 30 Dec, checked on the chain (one piece each, unit STAR, manager `32QP…AAP56M`, no freeze, no clawback). TestNet minting stays at cozmc-preview.netlify.app. | STARPRINT-NFT-REVIEW.md |
| Player card NFTs | Minting on MainNet since 24 Dec: one card per wallet a week, at most 50 a day. 2 minted so far, both on 24 Dec. A public Minted cards page went live on 28 Dec and was taken off again on 29 Dec; its code is kept in git (docs/minting-notes.md). Since 27 Dec its issuer also mints Starprints: 7.7 ALGO to spend on 27 Dec, enough for about 75 mints of either kind at 0.102 ALGO each. | STARPRINT-NFT-REVIEW.md, "Player card NFTs" |
| Cozmlings | Hidden since 21 Dec (`COZMLINGS_ON_LIVE = false`); `#/cozmling` opens Starprints. Since 25 Dec, the `VITE_COZMLING_WALLET_ACCOUNT=1` that c0zmc sets no longer changes the live build. Saved Cozmlings and wallet accounts are kept. | CLAUDE.md, README.md |
| Zodiac artworks and Holo Studio | Live since 30 Dec (deploy `6b34b89c`). In the gallery: BEX's twelve Zodiac artworks (Zodiac - Starprints), each with BEX's meaning of the sign, shown with BEX's written permission. From there the free Holo Studio, where anyone tries looks on them without a wallet. Since deploy `6b352761` the eyes of every artwork can glow and pulse by themselves, with their color, brightness, size and speed to set, and an arrow (green and fire-orange, Mark's wish) points at the Studio's button on the Zodiac page. Not tried on real phones or in Safari yet. | GALLERY.md; README.md |
| Holo Studio: the whole gallery | Live since 30 Dec (deploy `6b352761`): the six COZMC Originals and the six Guardians can be tried too, and each has its button in the gallery. From a collection the Studio opens with one of its own artworks. Their cards say "Art by COZMC" (confirmed by Mark, 30 Dec). COZMC OG BINARY (256 px), RESPECT (400) and SHAMAN (512) are small files and look soft on a card: larger originals would help. | GALLERY.md |
| Holo Studio: the Cosmos tab | **In `main` since 31 Dec (Mark's call), not live: it goes live with the next deploy of `main`, which Mark has not approved yet.** Built on 30 Dec at Mark's request; on the Six Paths test site since 31 Dec (deploy `6b359ecf`, commit 6d4cb24, with the repairs for slow devices from the review by the General assistance session; for fine-tuning the Studio: nothing else there matters): six kinds of moving light over a card's picture, each off until raised (nebula clouds, energy currents, starlight, aurora, stardust, comets). The starting look is unchanged, and looks already kept in a browser are read as before. The renderer's files are untouched. Checked in Chromium only: not tried on real phones or in Safari, and how fast it is on a real slow phone is unmeasured (simulated, 4 times slower with no graphics chip: 0.55 s a picture with all six and the eyes). | `src/holo/sky.mjs`; README.md |
| Holo Studio: the foil tools | **Live since 31 Dec (deploy `6b35e87e`).** From the COZMC Holo Studio 1.3 package; on the Six Paths test site (deploy `6b35ce74`, commit d0d5b245). Four finishes (Galaxy, Gold, Prism, Ice), reflection angle, an automatic sweep (off, 1 or 2 passes in 8 s), placement (Auto, Frame, Full, Painted) and a foil brush whose strokes are kept with each artwork's look. The starting look is unchanged in its settings. **The renderer changed on purpose:** `public/holo/kit/galaxy.js` is 1.3's own file, and `cozmc-card.js` took its five foil settings; the glow points, the eye glow, the slow-device rests and the Cosmos tab stay. 1.3's own sky, its upload of artwork, presets and export were not taken over. Chromium only: no real phone, no Safari. | README.md; `src/holo/FoilBrush.tsx` |
| Daily prizes | Paid by `.github/workflows/daily-payout.yml`, scheduled for 00:05 UTC with a backup run at 01:41. Every run from 13 to 25 Dec succeeded. GitHub starts the runs hours late (about 05:00–08:00 UTC lately); the page says payouts can take a few hours. Since 21 Dec the prize game rotates through Reaper Relics, Moon Bounce, Moonshot, Brick by Brick and Infinity Maze. | README.md, "Daily prizes" |
| Nightshift Salvage | The arcade's sixth cabinet since 25 Dec, with Free Play, a Daily Challenge and its own leaderboard. A prize game from 31 Dec. | RELEASE-NIGHTSHIFT-SALVAGE.md |
| 3D arcade | Since 28 Dec, Moonshot, Moon Bounce and Brick by Brick open in 3D, with a button to go back to the upgraded pixel versions; rules unchanged. They carry the first COZMC theme, background "Advertise your token here" signs (hidden on phone-width screens; `BILLBOARDS.enabled` in `src/arcade/billboards.ts` turns them off) and the sound fixes. A browser without a graphics card gets the pixel version. Untested on real phones, Safari and by players; the last round of sign and sound fixes had no independent check (Mark's call). The "arcade after dark" look (approved 29 Dec) and new covers made from the games' 3D models are live since 30 Dec, after Mark tried them on the Six Paths test site (deploy `6b3466de`, which replaced the 25 Dec copy `6b2e92de`). Later on 30 Dec (Mark's call) the three games start in 3D for everyone: Start waits for 3D, an old "off" or "too slow" is forgotten once, and "Use original" stays one press away. Put off by Mark on 30 Dec: North Star AI's gameplay fixes, which change scores and so should start on a new prize day. Mark has the list as a file (`COZMC-gameplay-fix-list.md`); it is not kept here because this repository is public. | docs/arcade-3d.md |
| COZMC Billiards | Named Cosmic Pool until 29 Dec (Mark's call); its id stays `cosmic-pool`, so scores and links carry on. The arcade's seventh cabinet since 27 Dec, with Free Play, a Daily Challenge, its own leaderboard and, unranked, eight-ball against the computer (since 28 Dec) and a free rack. From 2 Jan its Daily is a scored match, and from 6 Jan it is a prize game. | README.md, "COZMC Billiards" |
| Slingshot | Open on MainNet since 20 Dec (app 3818613583), in Event Horizon, announced the same day. Set on 20 Dec: a 95% return to players, and 2% of each losing stake burned. | docs/slingshot-go-live.md |
| Playtest Lab and Guardians | The Lab takes applications (Netlify Forms is on). The six Guardian NFTs were minted on 21 Dec, and the team sends them by hand to accepted members. | SIX-PATHS.md |
| Offline | Home and the arcade open offline: the service worker keeps the app. Since 25 Dec it also keeps each gallery picture a page has shown, from the next visit on. Since deploy `6b3597b5` a picture replaced under the same file name shows on a visitor's first visit after the deploy, even when no code changed (README.md). | `public/sw.js`; GALLERY.md, "Offline" |
| Security headers | Sent on every page; the content policy is report-only for now. | README.md, "Security headers" |

## Waiting on Mark

1. **ALGO for the minting wallet** (`ZWLM…UJCS4`, Starprints and player cards). It had 7.39 ALGO to spend on 30 Dec, enough for about
   70 mints at 0.102 ALGO each, so for three or four full days at 20 Starprints a day. Below 2 ALGO minting pauses by itself.
2. **Do Cozmlings come back with Starprint minting, or separately?** CLAUDE.md hides them "until live Starprint minting
   is ready". Minting itself doesn't need them: the Starprints tab has its own mint panel ("Steps to go live", step 0,
   in STARPRINT-NFT-REVIEW.md).
3. **People and roles**, still open in WEBSITE-REVIEW.md and SIX-PATHS.md:
   - Is "The host confirms each seat" right, and who is the host?
   - Who answers support, handles account deletion and pays late prizes when Mark is away?
   - Who reviews Lab applications, and who gives and removes roles?
   - ~~Which email address takes deletion requests?~~ markus@cozmc.live, also for NFT questions (Mark, 31 Dec).
   - The Lab's private channels and the role that opens them still need making.
   - Bex's review of the Lab is pending.
4. **Slingshot's open risks.** No outside firm has audited the contract. No answer is recorded to the legal question
   of betting with a token that has a price (SLINGSHOT.md; docs/slingshot-go-live.md, decision 3).
5. **Nightshift Salvage.** Post its prize notice in Discord before Thu 31 Dec, 00:00 UTC (the text is in
   RELEASE-NIGHTSHIFT-SALVAGE.md). A replacement cover, if wanted, with word that COZMC may use the
   picture; today's is drawn from the game itself. It also still needs a try on real phones and with a real controller.
6. **COZMC Billiards as a prize game** (Mark's calls, 30 Dec): from 2 Jan its Daily is a scored match against the computer, and from
   Wed 6 Jan it is a prize game. Live since 31 Dec (deploy `6b35ac9b`). Post its Discord notice before 6 Jan
   (RELEASE-COZMC-BILLIARDS-PRIZES.md), and try it on real phones.
7. **What crashes for Mark?** The crash repairs of 30 Dec are live, but whether they cure what Mark saw isn't known: a picture of it, the page it was
   on, and the code under "Aw, Snap!" if Chrome shows that, would tell.
8. **The website review is live** since 31 Dec (deploy `6b35e87e`), with header arrows, a readable artwork credit and a sentence above the signs from ChatGPT's review. In it: the header's grouped
   row with the Holo Studio beside the Gallery (order approved by Mark), the Holo Studio showcase and five ways in on
   Home, the showcase on the Gallery's front page, lighter game covers, and brand kit v4 (for approval). Tests: all 33
   browser runs and all unit tests pass. Still open from it: approve brand kit v4.1 (ChatGPT's review R1 applied; its last page lists what the site still has to follow, review/chatgpt-r1/); rename "Zodiac - Starprints" (with
   BEX)?; new words for the Six Paths collection, whose description still says the Guardian NFTs aren't live; text-free
   game covers: Moon Bounce, Brick by Brick, Moonshot, COZMC Billiards and Nightshift Salvage are in on the branch
   `feature/clean-game-covers`, live since 31 Dec 06:58 UTC (deploy `6b35fc9330267a869e996f77`, `main` 8b509008, Mark's go-ahead; `npm run check:live` passed all 11 checks; to roll back, republish `6b35f876690991f6afd60cdf`), and Reaper Relics and Infinity Maze keep their covers (Mark's call, 31 Dec; tests/game-covers.test.ts). Details: review/README.md.

## Opening: the Zodiac editions (31 Dec 2026)

12 artworks by BEX, 100 numbered NFT copies of each, 20 ALGO a copy to the team's wallet, one of each sign per wallet. How it works: `docs/zodiac-sale.md`. The steps, each with Mark's yes: `docs/zodiac-go-live.md`.
**Open for everybody since 31 Dec 2026 (Mark's yes),** with `COZMC_ZODIAC_OPEN_FOR=everybody`. The first copy, Zodiac Capricorn #1 (asset 3829615085), was bought the same day and checked on the chain: one group of three, exactly 20 ALGO to the team's wallet. `npm run check:live` now expects the sale to be open.
Minting wallet: `R2OM…YS6U` (24.9 ALGO on 31 Dec, about 0.102 ALGO a copy; all 1,200 need about 125). No alert is set up: somebody has to look at it and top it up before it falls below 5 ALGO.
**Never restore an older snapshot of the database** (`docs/zodiac-go-live.md`, step 2). To pause: `COZMC_ZODIAC_PAUSED=1` and a deploy.

## Opening: Holo cards from the Studio (31 Dec 2026)

Who holds a Zodiac copy can mint it as a Holo card in their own look: 10 ALGO to the team's wallet, one card for each copy. How it works, and its switches: `docs/holo-mint.md`. BEX agrees.
**Open for everybody since 1 Jan 2027 (Mark, 31 Dec: "push button live for everyone").** The first card, Framed Capricorn #1 (asset 3829738057), was minted by Mark on 31 Dec and checked on the chain: exactly 10 ALGO to the team's wallet.
Pera had asked for its details before it was paid and found nothing; since then a card gives them from the moment it is made. `npm run check:live` now expects the minting to be open. Its cards come from the
sale's minting wallet (`R2OM…YS6U`, 0.102 ALGO each), which somebody has to watch and top up. Next: Six Paths (holders only) and COZMC Originals (everybody; how many of each?).

## Next: Starprint NFTs on MainNet

Switched on 27 Dec (deploy `6b314260`). On c0zmc: `COZMC_STARPRINTS_ENABLED=1`, `COZMC_STARPRINT_MINT=1`,
`COZMC_STARPRINT_NETWORK=mainnet` and `COZMC_STARPRINT_MAINNET=1` (both plain, not secret: Netlify's secret scan stops
the build when a secret's value, such as `mainnet`, appears in the code), `COZMC_STARPRINT_DAILY_CAP=20` (1 until 30 Dec),
`COZMC_STARPRINT_ISSUER_ADDRESS` and `COZMC_STARPRINT_MANAGER` (the player cards' wallets), and
`COZMC_STARPRINT_ISSUER_MNEMONIC` (secret, entered by Mark; the same words as `COZMC_CARD_ISSUER_MNEMONIC`).
`/api/starprint-mint` reports MainNet with issuer `ZWLM…UJCS4`.

Still to do:
1. **Done on 30 Dec:** the first mints checked on the chain, and the limit raised to 20 a day.
2. **Run it:** one balance now pays for player cards and Starprints. Top up when spendable ALGO drops below 2
   (`node scripts/starprint-report.mjs --issuer ZWLMZXAIIUMNMZ4YNRQBFCLL4FMJZMAF465ITA36JG3VNUEA6HOMZUJCS4`), and review
   the cost after 30 days.
3. **The Genesis edition's policy, terms and public page.** Nothing is written for them yet.
4. **North Star's review of the picture** (the package is on the branch `claude/trusting-mayer-a72is4`). A change
   reaches only Starprints minted after it.

The checklist's "hatch decided by the server" was written for Cozmling eggs, and Cozmlings are no longer minted: Mark
to confirm it no longer applies.

## Happens by itself

These dates are in the code; nothing needs deploying.

- **27 Dec, 00:00 UTC:** the 10M burn's comet banner leaves the fire strip on every page (`BURN_MILESTONES` in
  `src/config.ts`).
- **31 Dec, 00:00 UTC:** Nightshift Salvage becomes the prize game and joins the rotation, now six games
  (`DAILY_PRIZES.rotationUpdates` in `src/config.ts`).
- **31 Dec, 00:00 UTC:** Reaper Relics leaves the new-game banner on Home (`NEW_GAMES` in
  `src/components/NewGameBanner.tsx`).
- **2 Jan 2027, 00:00 UTC:** COZMC Billiards' Daily becomes a scored match (`DAILY_MATCH_FROM`).
- **6 Jan 2027, 00:00 UTC:** COZMC Billiards becomes the prize game and joins the rotation, now seven games.
- **11 Jan 2027, 00:00 UTC:** Adrift leaves it too.
- **15 Jan 2027, 00:00 UTC:** Nightshift Salvage leaves it too.

## Later

- **Forwarding cozmc.us at the server**, not before March 2027 ("Later" in MOVE-TO-COZMC-LIVE.md). Never let cozmc.us
  lapse.
- **Enforcing the content policy.** Do it once a deploy shows no warnings while connecting each wallet, playing music
  and opening a Starprint ("Security headers" in README.md).
- **Pera's stable 1.1.x adapter**, once it's out. On 25 Dec npm's latest was still 1.0.0; there is a second beta
  (1.1.0-beta.1, 4 Dec), and `main` pins 1.1.0-beta.0 (CLAUDE.md, "Wallets").
- **The next burn goal, 25M COZMC** (`BURN_GOAL` in `src/config.ts`). When the Bonfire passes it, add it to
  `BURN_MILESTONES` with the time it crossed on chain and seven days to celebrate ("Edit the basics" in README.md).
- **The Cozmling rework**: not started. `feature/cozmling-rework` holds nothing that isn't in `main`.

## Work on branches, not in main

On 25 Dec, 19 of the 59 other branches held commits that aren't in `main`.

| Branch | What | Last commit |
|---|---|---|
| `claude/trusting-mayer-a72is4` | a Starprint NFT design review package for North Star AI | 23 Dec |
| `claude/relaxed-mccarthy-j35qpz` | plan and research for a Starprints zodiac holographic gallery card. **Replaced** by the live Zodiac gallery and Holo Studio (30 Dec): don't merge or build from it. Kept only for its research on how Algorand wallets show NFTs, and for one open question: the live site credits the Zodiac art to BEX, the plan to "Art From SOL" | 31 Dec |
| `claude/adoring-pascal-4w6dvn` | a note for docs/slingshot-go-live.md. Its last sentence is out of date: it says the Live burns flame icon and banner are still being drawn, but both were merged on 23 Dec and are live | 21 Dec |
| `claude/awesome-darwin-ltk99c` | the header's Community link in the wordmark's foil | 18 Dec |
| `claude/dazzling-rubin-badny5` | early quantum-account work, probably replaced by `main`'s own (30 Nov and 17 Dec); compare them before merging | 28 Nov |
| `fix/discord-invite`, `cozmc-site-update` and the ten `cozmling-*` branches | from an older history (they start at a 14 Oct "Initial commit") and share no commit with `main`. Don't merge them; Mark decides whether to delete them. | 13–24 Nov |

## Keeping this page current

- Change this page in the branch whose work it describes, so it reaches `main` with that work.
- After a deploy, a switch change or a decision, update the lines it changes and the date at the top.
- If a line is wrong, fix it. If it needs more than a line, put the detail in the document the line links to.
