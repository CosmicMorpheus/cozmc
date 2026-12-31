# COZMC v3: arcade after dark

A tab-based site for COZMC (ASA 3739851986) on Algorand. It has a free arcade with on-chain leaderboards, holder ranks, a philosophy Oracle, and **the Bonfire**, where anyone can burn COZMC with a wish.

There is no backend. Everything reads from and writes to Algorand directly, so there's no server or database to run.

## The tabs

Five tabs: **Home · Starprints · Arcade · Community · About**. On cozmc.live the Cozmling tab is hidden while Cozmlings are reworked (from Dec 2026; see "Cozmlings hidden on the live site"); test sites and local work still have it. Arcade and Community each have a row of pages under the header; a few of those pages also have their own tab in the header: Playtest Lab, The Bonfire, Gallery and My player card (next to Gallery since 24 Dec 2026). Old links (`#/leaderboard`, `#/holders`, `#/philosophy`, `#/giveaway`, `#/card`) redirect to their new places.

**Cozmlings are hidden on cozmc.live** (since 21 Dec 2026, until live Starprint minting is ready): no Cozmling tab there, and every `#/cozmling` address goes on to the Starprints page (since 24 Dec 2026). The previews and local work still have them. See [Cozmlings hidden on the live site](#cozmlings-hidden-on-the-live-site).

| Tab | Page | What it does |
|---|---|---|
| **Home** | | The holographic card hero, the **Cozmling spotlight** (your Cozmling live in its room, or an invite to adopt one), the three paths, the arcade shelf, live numbers, the giveaway strip and the community section |
| **Starprints** | | A birth chart for any birthday the player chooses (with its time and birthplace), cast from the real sky and kept in their verified wallet, up to 10. Each can be minted as a one-of-one Algorand NFT whose picture is the chart, and the NFT's holder gets the **Weekly Star Chart**. See [STARPRINT-NFT-REVIEW.md](STARPRINT-NFT-REVIEW.md) |
| **Cozmling** (hidden) | | The companion game: adopt a little alien, boy or girl, free and with no wallet. Feed it, play, pat it, put it to bed; it grows from a Star Egg to a Guardian. It starts as a **guest Cozmling** kept in the visitor's browser only; **Save to a wallet** stores it as a 0-ALGO note (`cozmc:pet:v1:`), so it comes back on any device (see below). Its home is the **Star Loft**, a painted room with animated stars, lanterns and a jellyfish tank, or the Moon Base or Cosmic Grove |
| **Arcade** | Games | Game cabinets: **Moon Bounce** (stomp aliens on a moon trampoline, chain for combos; inspired by Sunflat's PapiTrampoline) **Brick by Brick** (a falling-block puzzle: stack, clear lines, don't top out) and **Moonshot** (a Kitten Cannon-style launch game: lock the angle, lock the power, fire the astronaut across the moon; fuel cans and pads boost you, black holes swallow you unless you skim them for a slingshot, octos grab you). Free to play with no wallet. Each game has **Free play** and the **Daily Challenge**. Connect a wallet to post your run on-chain and to unlock tier skins |
| | Slingshot | The house game, **switched off until its contract is deployed**: stake COZMC on how close to skim a black hole (2×, 5×, 10× or 100×), decided by Algorand's randomness beacon, with a free launch a day from a faucet. See [SLINGSHOT.md](SLINGSHOT.md) |
| | Leaderboards | One board per game (each wallet's best run), switchable between all-time and today's Daily, plus **Top Burners** |
| | Giveaway | The weekly giveaway (see below) |
| | My player card | Your holographic player card (also in the header, next to Gallery): tier art, name (NFD if you have one), holder rank, balance, burns, daily streak and best scores. Foil gets louder with each tier. Flip it for your badges; share it on X. Where card minting is switched on, **mint it as an NFT**: a snapshot of the card as it stands, mintable again for each new edition, once a week per wallet (see [Player card NFTs](STARPRINT-NFT-REVIEW.md#player-card-nfts-dec-24-2026)). Below it, all 30 badges (one is a secret) |
| **Community** | Holders | Every holder ranked into six tiers, from Stardust to Black Hole, plus your own rank and progress when connected |
| | Bonfire | Everything burned, the community goal, the latest wishes and the top burners |
| | Wisdom | Daily wisdom: a CRT that types out a new quote every day (philosophers, poets, proverbs), tap for another, plus the six COZMC principles |
| | Gallery | Featured collections and their artwork, no wallet needed. Content lives in `src/gallery/content.ts`; until something is approved it says "Gallery coming soon." See [GALLERY.md](GALLERY.md) |
| | Holo Studio | `#/holo-studio`, reached from the gallery's artworks: anyone tries holo looks (foil in four finishes: Galaxy, Gold, Prism or Ice, with its angle, an automatic sweep and where it lies, which can be painted on with the foil brush; sparkle, tilt, glowing eyes, glow points, and on the Cosmos tab moving light over the picture: nebula clouds, energy currents, starlight, aurora, stardust, comets; `src/holo/sky.mjs`) on every artwork in the gallery (BEX's twelve Zodiac artworks, the COZMC Originals and the six Guardians), free and without a wallet. It calls no server; the look being tried stays in the visitor's browser. Code in `src/holo/`, the card renderer in `public/holo/kit/` |
| | Zodiac editions | `#/zodiac/<sign>`, reached from the gallery's twelve Zodiac artworks: 100 numbered copies of each, sold for ALGO in one step. Only in a build made for the sale (`VITE_COZMC_ZODIAC_MINT=1`); otherwise the address opens the artworks in the gallery. Code in `src/zodiac/` and `netlify/cozmling/zodiac-*`; how it works, its terms and its switches: docs/zodiac-sale.md; how it opens: docs/zodiac-go-live.md |
| **About** | | About us, values, the ecosystem (Haystack and Pact), facts, the world map, how it started, the FAQ and official channels |

The fire strip across the top of every tab opens the burn dialog and shows the **community burn goal**. Under the header, a **live ticker** scrolls the latest burns, posted runs and new holders.

The site is also an installable app (PWA): "Install the arcade" appears in the footer on Chrome, Edge and Android, and iPhone users get Add to Home Screen instructions. The games and the Cozmling page (where it's shown) work offline once the site has loaded.

## Run it

You need [Node.js](https://nodejs.org) 20 or newer.

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # production build in dist/
npm run preview   # serve that build locally, exactly as it would go live
npm test          # the tests: Cozmling care, the v2 save system, the prize wallet phrase
npm run test:browser   # every browser test, in real Chrome (about ten minutes)
```

**Browser tests.** `npm run test:browser` runs every browser test in `tests/`, each against what it needs (its own page, the production build, the gallery demonstration, or a dev server), starting and stopping the servers itself. `npm run test:browser -- loft gallery` runs only the tests whose file name contains one of those words, and `-- --list` shows what would run. On a new computer, install the browser once first: `npx playwright install chromium`. A new browser test goes in the list at the top of `scripts/test-browser.mjs`; until it does, the run stops and says so.

**Trying a branch before merging it** (put the branch's name in place of `<branch>`). This runs on your computer only; nothing goes live:

```bash
git clone -b <branch> https://github.com/CosmicMorpheus/cozmc.git cozmc-test
cd cozmc-test
npm install
npm run dev
```

Open http://localhost:5173. To try a wallet on your phone, run `npm run dev -- --host` and open the "Network" address it prints on a phone on the same Wi-Fi. If you like it, merge the branch into `main` on GitHub.

## Deploy (Netlify)

**Always deploy the latest `main`**, and run `npm run check:live` afterwards. A deploy from an out-of-date copy replaces the whole live site, server functions included, and undoes whatever was live. The full checklist is in `CLAUDE.md`.

**Don't drag and drop `dist`.** It leaves out the Netlify Functions (wallet sign-in, accounts, star readings), so they stop working. To undo a deploy, click an older deploy in the **Deploys** tab and choose **Publish deploy**.

**How it is deployed:** the live site (Netlify project c0zmc) is deployed by uploading a clean clone of `main`, not from GitHub. `netlify.toml` sets the build (`npm run build`, publish `dist`, Node 22). The steps, the test sites and the checks are in `CLAUDE.md`.

**Security headers.** `netlify.toml` sends four on every page. No other site may show COZMC in a frame (`X-Frame-Options`). Browsers use the file types Netlify sends instead of guessing (`X-Content-Type-Options`). Other sites see only the address `https://cozmc.live/`, never the page (`Referrer-Policy`). A content policy lists every outside address the pages may load from. The policy is **report-only** for now: browsers block nothing and only warn in the console. Before the site loads anything from a new address, add that address to the policy, or it will be blocked once the policy is enforced. `npm run test:browser -- headers` enforces the policy on the built site and goes through every page, the music and each wallet's pop-up. `npm run test:move` does the move from cozmc.us under it, and `npm run check:live` checks that the headers are live. To enforce the policy, rename `Content-Security-Policy-Report-Only` to `Content-Security-Policy`. Do that only once a deploy with the policy shows no warning while connecting Pera, Defly, Lute and Exodus, playing music and opening a Starprint up to the wallet's confirmation (then cancel).

**When a page fails.** A page that can't be drawn gives way to a recovery screen, and the header and the other pages go on working
(`src/components/Recovery.tsx`). Nothing is reported to anybody: the reason stands in the browser's console (`src/lib/crash.ts`). Taken care of
since 30 Dec 2026: a browser that translates the page, which used to bring the whole site down (`src/lib/translated.ts`); a page left open while
the site is updated, which now loads the new version by itself, once (`src/lib/updated.ts`); and the Holo card on a slow device, which rests between
its pictures so that the page still answers (`public/holo/kit/cozmc-card.js`). Tests: `npm run test:browser -- recovery translated holo-studio`.

**After the first deploy**, set these in `src/config.ts` and redeploy:
- `SOCIAL`: your X, Discord and Telegram links (empty ones show "coming soon").

To rebuild the `dist` folder yourself after edits: `npm install`, then `npm run build`.

Visitors who already have the site open pick up a new deploy on their next visit (the app's offline cache updates itself). A picture in `public/assets/` or `public/icons/` replaced under the same file name shows on that visit too, even when nothing else changed: the service worker asks the server first and uses its kept copy only offline or when the server is slow (`public/sw.js`). Gallery pictures show from the visit after (GALLERY.md, "Offline"). Tests: `tests/release-version.test.ts` and `npm run test:browser -- updates`.

Each page can also be typed by its name: `cozmc.live/arcade` opens `#/arcade` and `cozmc.live/gallery` the gallery (`netlify.toml`; the names are in `src/App.tsx`, `TABS` and `MOVED`, and `tests/typed-addresses.test.ts` holds the two together). Any other address that isn't there gets `public/404.html`, with ways on.

An open page asks the chain again every 45 seconds, but only for what is new since: it reads the histories (burns, scores, prizes) whole just once (`history` in `src/lib/chain.ts`).

## Edit the basics: `src/config.ts`

- `SOCIAL`: your X, Discord, Telegram and email links. Empty ones show as "coming soon".
- `MUSIC_IDS`: the background music's YouTube ids, played in order and looped; the skip button moves to the next one. Set it to `[]` to remove the music buttons.
- `KNOWN_ACCOUNTS`: labels on Community › Holders. Add each new liquidity pool or contract with `exclude: true` so it isn't ranked like a person. A wallet of the team's own also gets `team: true`: the Token tab then counts it as the team's, not as a pool.
- `PACT_FARMS`: the Pact farms for COZMC and the ALGO/COZMC LP. New farms are picked up automatically from Pact's public API; this list is only the fallback if that API is down.
- `BURN_GOAL`: the community burn target, COZMC burned in total (the Bonfire's balance). Since 19 Dec 2026 it is 25M with no `reward`, so the site calls it the next milestone and promises nothing. **Add a `reward` only for something you'll actually deliver**; the site then says what reaching it unlocks.
- `BURN_MILESTONES`: burn goals the community has reached, oldest first (10M on 19 Dec 2026, which unlocked the next arcade game: "coming soon"). From the moment a goal is reached until its `celebrateUntil` (UTC; seven days from launch), the fire strip on every page becomes the comet banner (`src/components/MilestoneComet.tsx`): on every page load a five-second scene in the strip (the amount burned, a comet smashing it, the pieces becoming the next goal), then "Community goal reached!", the next goal (`BURN_GOAL`) and a button to the Discord invite (`SOCIAL.discord`). With reduced motion it shows the banner at once. When the time is up the usual strip is back by itself, no deploy needed. For the next milestone, add it here with the time the burn crossed it on-chain and a fresh seven days, and move `BURN_GOAL` on: the same scene plays with the new numbers.
- `DAILY_START`: the date of Daily #1 (UTC). The numbering counts up from there.

## How the on-chain parts work

**Wallets.** Wallet connection uses [TxnLab use-wallet v5](https://github.com/TxnLab/use-wallet) with Pera, Defly, Lute and Exodus. Change the list in `src/lib/wallets.ts`. Rekeyed accounts work: before anything is signed, the site looks up the account's real signer so its checks match what the wallet will do.

**Pact.fi.** The Pact panels (About, Home) and the footer button link to the ALGO/COZMC pool's Add Liquidity page and to each COZMC farm. Farm APRs and TVL come live from Pact's public API (`pact.fi/api/v1/factory-farms`). They're shown as APR, which is what Pact shows for these farms, because rewards are paid in POW and don't compound by themselves.

**Burning.** A burn is a COZMC transfer to the **Bonfire**, the ARC-54 burn app: app `1257620981`, address `BNFIRE…7BPHY`. That app can receive tokens but has no way to send them, so a burn is permanent.
- The burner's wish is stored in the transaction note as `cozmc:burn:v1:<wish>`.
- The Bonfire wasn't opted into COZMC when this was built. The first burn therefore also calls `arc54_optIntoASA` in the same atomic group, which costs 0.002 ALGO in fees. After that a burn costs 0.001 ALGO.
- Both cases were tested against mainnet with Algorand's transaction simulator.

**Scores.** Playing is free. Posting a score costs **0.1 ALGO**, which buys COZMC on Pact and burns it, all in one atomic group the player signs once (`buildScoreGroup` in `src/lib/chain.ts`):
1. *(only for wallets that don't hold COZMC)* opt in to COZMC
2. pay 0.1 ALGO to the Pact Vault, carrying the note `cozmc:arcade:v1:{"g":"<game id>","s":<score>,"d":<ms>}`
3. call the Pact ALGO/COZMC pool's `swap` (app `3744648325`), which pays the COZMC out to the player
4. send the COZMC to the Bonfire. Wallets that didn't hold COZMC close out to the Bonfire, so every unit burns and their 0.1 ALGO opt-in deposit comes back.

- Before asking for a signature, the site simulates the swap against the live pool to quote the COZMC, then simulates the whole group again.
- It burns at least 97% of the quote (`SCORE_SLIPPAGE`). A holder may keep up to 3% as dust if the price doesn't move.
- Network fees are about 0.006 ALGO. The fee amount and pool are set in `src/config.ts`.
- The leaderboard reads these notes from the indexer and keeps each wallet's best run.
- A paid score only counts if its group also contains the burn, so swapping without burning doesn't get you on the board.
- Scores posted free before this existed (`FREE_SCORES_BEFORE_ROUND`) still count.
- Posted runs show in the wish feed and ticker with the COZMC they burned, and they count toward the burn goal and Top Burners.
- A Daily Challenge run adds `"day":<UTC day number>` to the note. It only counts on that day's board if it was posted that day (or within 15 minutes after midnight UTC, for runs that ended at the bell).
- Browser games can always be spoofed. Each game sets `maxScore` and `maxPerSecond`, and runs outside those limits are ignored. If cheating ever matters, the next step is a small server that verifies replays.

**Daily Challenge.** Every UTC day, each game gets one seed (`src/lib/daily.ts`), so everyone plays the identical run: the same brick order in Brick by Brick, the same alien waves in Moon Bounce, the same course in Moonshot. Play it as often as you like; your best counts. Playing a daily on consecutive days builds a streak. The board resets at midnight UTC.

**Badges, bests and streaks** are kept in the player's browser (`src/lib/profile.ts`): 30 badges for gameplay moments, dailies, streaks, burning, holding and sharing. Wallet-backed badges (holder, Planet, Black Hole, burner, on the board) are awarded from chain data whenever a wallet connects, so they come back on a new device. Add or rename badges in the `ACHIEVEMENTS` list.

**Skins.** Each game has six looks, one per holder tier: Classic for everyone, then Comet, Moon, Planet, Star and Black Hole. A skin unlocks when the connected wallet holds that tier's amount. They're cosmetic only and never affect the score.

**Holder ranks count what people hold through Pact.** A holder's total is:
- the COZMC in their wallet,
- plus the COZMC inside any ALGO/COZMC LP tokens they hold (valued at the pool's current COZMC per LP),
- plus anything staked in the Pact farms (read from each farm app's local state, since farm stakes sit in Pact's shared Vault).

Staking never costs anyone their rank or tier. The Holders table shows the breakdown under each total.

**Holder tiers** live in `src/lib/tiers.ts`:

| Tier | COZMC held |
|---|---|
| Stardust | under 10K |
| Comet | 10K to 100K |
| Moon | 100K to 1M |
| Planet | 1M to 10M |
| Star | 10M to 50M |
| Black Hole | 50M and up |

Names, thresholds and the pixel badges can all be edited there.

## Daily prizes (Arcade › Daily prizes)

From **Monday 9 Nov 2026** the weekly giveaway is replaced by daily high-score prizes: **9,000 COZMC every day**.
- Each UTC day has one **prize game**, rotating COZMC Billiards → Nightshift Salvage → Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze (from 6 Jan 2027; from 31 Dec 2026 the same six without COZMC Billiards; the dated entries in `rotationUpdates` keep earlier days as they were).
- That day's **Daily Challenge** board for it decides the winners. Each wallet's best paid run posted that day counts, and ties go to the earlier post.
- The top three win **5,000 / 3,000 / 1,000 COZMC**.
- The logic is in `src/lib/dailyPrize.ts`, and the site and the payout job both use it, so they always agree.

**Where it shows.**
- The banner at the top of Home (headline, clock, live top 3, Play now).
- The gold header chip and the Arcade › Daily prizes page (live board, coming up, previous winners, rules).
- A notice on the prize game's screen.

**Payouts are automatic** (`.github/workflows/daily-payout.yml` runs `scripts/daily-payout.ts` every day at 00:05 UTC):
- **What a run does:** it announces the day that just ended, which is then in review for a day. It pays the winners of the day before that from the prize wallet (`DAILY_PRIZES.payer`), with a `cozmc:daily-prize:v1:` note that the site shows as paid.
- **No double payments:** a run never pays the same prize twice. A winner who isn't opted in to COZMC is retried daily for `claimDays` (30).
- **One-time setup:** fund the prize wallet with COZMC (about 63,000 a week) and a little ALGO. Save its recovery phrase as the repo secret `PRIZE_WALLET_MNEMONIC` (Settings → Secrets and variables → Actions). Both kinds work: Algorand's own 25 words, and the 24-word kind that newer wallets use (`scripts/phrase.ts` works out which, and only accepts a phrase that gives exactly the prize wallet). Line breaks, numbering, capitals and quotes in the pasted phrase are fine. If it can't be read, the job's log says how many words it found and what looks wrong, never the words.
- **Check it by hand:** Actions → Daily prize payout → Run workflow, with "Dry run" ticked, shows who would be paid and sends nothing. A failed run (an empty wallet, a missing secret) turns red and GitHub emails you.
- **The Discord post:** with the `DISCORD_WINNERS_WEBHOOK` secret set, each run posts the day's standings and the prizes it paid to #winners. If a prize that's due can't be sent (a missing or wrong secret, an empty prize wallet, a failed transaction), the post lists it under "Delayed: we're on it" every day until it's paid, with no technical details. A dry run prints the message a real run would post right now.

**Disqualifying cheaters** during the review day (`DAILY_PRIZES` in `src/config.ts`), then push live before the payout:
- `voidScores: { '<score txid>': 'reason' }` drops one run. That wallet's next-best run still counts.
- `ineligible: { '<address>': 'reason' }` bars a wallet for good. Add team wallets here too.

**Changing it:** `prizes` and the dated `rotationUpdates` live in `DAILY_PRIZES`. Add a future dated update to change the lineup; preserve `start`, the original `rotation` and older updates so past winners keep their original prize game. Until a dated update starts, a notice at the top of the Prizes page announces it (the date, any new game and the new order) and then goes by itself (`RotationNotice` in `src/tabs/Prizes.tsx`); post the same news in Discord. Deploy `main` before the update's first day begins: the payout job reads the schedule from `main`.

## Weekly giveaway (Arcade › Giveaway, ended after week 3)

After `GIVEAWAY.lastWeek` the page becomes an archive of the weekly draws and payouts, and the menu and banners link to the daily prizes instead.

**Entering.**
- Every score posted in the arcade during the week is one ticket, with no limit per wallet.
- Every wallet can also claim **one free ticket per week**: a 0-ALGO note, network fee only. That's the "no purchase necessary" route.
- **Cozmling bonus.** A wallet whose Cozmling checks in on 5 different UTC days in a week gets **one bonus ticket**, at most one per wallet per week. Each check-in is a 0-ALGO `cozmc:pet:v1:` note with a day field, and days are counted by block time. The check-in also backs up the Cozmling's stats to the wallet.
- Weeks run Monday 00:00 UTC to the next Monday, and tickets reset each week.

**The draw is automatic and anyone can check it.**
- Once the week ends, the site takes the first Algorand block stamped at or after the deadline.
- It hashes that block's random seed with the week number and picks the winning ticket from the result.
- The Past winners list shows the block, the seed and the winning ticket, so anyone can re-check it.
- Nobody, including you, can choose or predict the winner.

**Where it shows.** The gold chip in the header, a banner with a live countdown on Home, the gold Giveaway button under Arcade, and the check-in panel on the Cozmling page.

**Paying the winner.**
1. Connect the creator wallet (`GIVEAWAY.payer`) and open Arcade › Giveaway.
2. Each drawn week in Past winners shows a **Send 100K COZMC** button. One signature pays the prize, with a note that marks the week as paid on the site.
3. If the winner hasn't opted in to COZMC yet, the page says so. When the winner connects, they get an "Opt in to receive your prize" button.

**Changing the prize** (`GIVEAWAY` in `src/config.ts`):
- `prize` is the default amount each week.
- `prizes: { 4: 250_000 }` overrides one week.
- `extras: { 4: 'plus a custom Moonshot skin' }` adds bonus text to a week.
- `start` is the Monday that week 1 begins.
- `checkinDays` is how many check-in days earn the Cozmling bonus (5).

**A caution.** Paid tickets plus a random prize can count as a lottery in some places. The free weekly ticket and the "void where prohibited" rules on the page are there to reduce that, but check what applies where you are.

## Sharing on X

High scores (game over plus any leaderboard row), Daily Challenge runs ("COZMC Daily #N"), burns (the reward screen plus Top Burners rows), the player card and Daily wisdom quotes each have a Share button. It draws a COZMC-branded 1200x675 graphic in the browser (`src/lib/share.ts`) with ready-made post text (`src/lib/sharePayloads.ts`).
- X's share links can carry text but not images, so **Post on X** copies the graphic to the clipboard and opens X; paste it into the post.
- On phones, **Share…** uses the native share sheet, which attaches the image directly.
- The site URL used in posts is `SITE_URL` in `src/config.ts`.

## Cozmlings hidden on the live site

Since 21 Dec 2026 the live site leaves Cozmlings out, while live Starprint minting on Algorand MainNet is finished. Starprints go on minting on TestNet at the Starprints test site (cozmc-preview), which still shows everything.

- **The switch.** `COZMLINGS_ON_LIVE` in `src/config.ts` (false). `vite.config.ts` knows a build is the live site's by the `SITE_ID` Netlify sets in its builds (the project c0zmc) and leaves Cozmlings out of it. `VITE_COZMLINGS_HIDDEN=1` builds the same way anywhere (the tests use it). Every other build, previews and local work included, keeps them.
- **What is left out.** The Cozmling tab, its entries in the site menu and the footer, the Home button and band, the panel beside each cabinet and the arcade's cheer. None of their code is in the build, so none of it is downloaded or precached. The page's descriptions and the app manifest don't mention them either: the descriptions speak of Starprints in every build (since 24 Dec 2026), the manifest's "My Cozmling" shortcut is left out, and the build fails if a mention is left there.
- **What players see.** Every `#/cozmling` address goes on to the Starprints page (`parse` in `src/App.tsx`), in place of itself in the history, so Back doesn't return to it. Until 24 Dec 2026 they showed a note that Cozmlings were resting; the founder chose to send old links to Starprints instead.
- **Nothing is deleted.** Cozmlings saved in a browser stay there, untouched: the Cozmling store isn't even opened. Wallet accounts stay on the server. Visitors of cozmc.us still bring their Cozmlings along to cozmc.live.
- **Bringing them back.** Set `COZMLINGS_ON_LIVE = true`, merge into `main` and deploy it. `npm run check:live` checks that the live site matches the switch, either way.
- **Tests.** `npm test` (`tests/cozmlings-hidden.test.ts`: which builds hide them, and the descriptions and manifest), and `npm run test:browser -- hidden offline` (`tests/cozmlings-hidden.browser.mjs`, and the offline test on a hidden build).

## Guest Cozmlings

A visitor can adopt and care for a Cozmling without a wallet. The logic is in `src/companion/care.ts`.
- **Where it lives.** A guest is one entry in the browser's `localStorage` (`cozmc-cozmling-v1`, the same wallet-free entry the first prototype used). It's sent nowhere. Each wallet's Cozmling keeps its own entry (`cozmc-cozmling-v1:<address>`).
- **What works for a guest.** Everything except daily check-ins, which need a wallet. Arcade runs cheer a guest the same way, and the Home band and the arcade panel show it.
- **Private windows.** A private window forgets the guest when it closes. A browser that stores nothing at all keeps the guest in memory for the visit, and the page says so.
- **Saving to a wallet.** "Save to a wallet" opens the wallet list. Once a wallet is connected the page offers to save the guest there: one signature, the same note as any Cozmling, carrying its name, look, home, birth date and care counts. The guest entry is removed once that's confirmed.
- **A wallet that already has a Cozmling** is never overwritten. The page shows both and asks which one to keep, or lets the visitor decide later.
- **Start over** is under the quiet "Settings" link below the room, behind a hold-to-confirm button.
- **Tests:** `npm test` runs `tests/care.test.ts`.

## The rebuilt Cozmling (v2, on at cozmc.us since Nov 17, 2026)

The Cozmling is being rebuilt in `src/cozmling/`: zodiac "Starprint" adventurers, a new Star Loft, and one companion shared by the Cozmling page, the Home band and the arcade panel. **It is behind the switch `VITE_COZMLING_V2=1`.** cozmc.us is built with it on (the Star Chart, observatory, birthplaces and Story Mode, saved in the player's browser), and with every other launch switch off: no wallet account, Grove or minting, and no preview tools (`VITE_COZMLING_DEV`). A build without the switch contains none of it and runs exactly as described above.

- **Turning it on (your computer only).** `VITE_COZMLING_V2=1 npm run dev`. Add `VITE_COZMLING_DEV=1` to a build to get the inspection page at `#/cozmling/dev` (it is always there in `npm run dev` with the switch on).
- **What is built so far: the save system, and the first journey.** With the switch on, the site opens one store for the whole site and brings every first-version Cozmling into it, and the Cozmling page becomes the new one: adopt, hatch, the Star Loft, care, reload, all with no wallet. Still to come: the Home band and the arcade panel reading the same store (until then they still use the first version, so they don't know about a new adventurer), arcade runs counting for adventurers, and wallet linking, daily check-in and wallet back-up inside the new page.
  - **Where it lives.** IndexedDB in the browser (`cozmc-cozmling-v2`). Every change is one all-or-nothing write, and the page only says "saved" after that write has succeeded. A browser that stores nothing keeps things for the visit and says so.
  - **Each companion has its own permanent id.** It isn't its wallet, its name or its birthday, so connecting or switching wallets never changes which companion it is.
  - **First-version Cozmlings are kept as they are.** Egg, Sprout, Cadet, Explorer and Guardian keep their look, home, stage, counts and wallet backup. They are drawn by the first version's own renderer and looked after by its own care rules. Nothing is converted, demoted, merged or deleted.
  - **The old saves are never deleted or renamed.** The first value seen under each `cozmc-cozmling-v1…` key is kept untouched, with a checksum. A save that is incomplete or unreadable is set aside as it is, never "fixed".
  - **Rolling back loses nothing.** While the switch is on, each change to a first-version Cozmling is also written back to its old key in the old shape. Switch it off (or republish an older deploy) and the old page finds the same Cozmling with the new values. If the old page then changes it, that is taken in the next time the switch is on; whatever gets replaced is kept in a short history first.
  - **Changes are made one at a time.** Two buttons pressed in quick succession are saved in turn, each on top of the one before. A tab working from an older copy has its write refused, reads the newer copy, and makes its change to that one. Something that may only happen once (a hatch) is refused the second time, whichever tab asks.
  - **A file you can keep.** Everything can be exported to one JSON file and imported elsewhere. Importing only adds; it never overwrites without being told to.
- **Adopting a new Cozmling.** Three steps: its birthday (the Cozmling's, never the player's), its Starprint with a choice of two looks and a skin colour, and its name. It starts as a Star Egg.
  - **Starprint.** The sign comes from the birthday by the usual calendar dates, with its element and archetype (`src/cozmling/domain/starprint.ts`). At hatch it becomes final from the real sky, with its Moon and Rising sign (see the celestial README).
  - **Care is the first version's, unchanged.** Food, Fun and Energy, the same numbers, the same drift while away, no dying. An adventurer is shown to the very same functions in `src/companion/care.ts`, so there is one set of rules, not two.
  - **Stages and art.** Every Cozmling is the original pixel creature in the original scene, growing on the original ladder: Star Egg, Sprout, Cadet, Explorer, Guardian (`src/cozmling/ORIGINAL_SCENE.md`). The concept-art figures are kept, switched off.
  - **The sky.** Each Cozmling has a small night sky behind its name, drawn in code as pixel art (`src/cozmling/components/StarSky.tsx`): its element's two colours, its own arrangement from its id, and a few sparkles that twinkle. It stops moving for anyone who has asked for reduced motion.
  - **One Cozmling or several?** The store can hold several and the page has a switcher, but whether a player may adopt a second one is still to be decided. For now "adopt another" is a preview tool only.
- **Stories.** A daily story, a starter choice story (the bridge), and Story Mode: stories told over several visits, whose choices carry forward in saved game state, with a preview-only test save to advance the story day. How they work: `src/cozmling/celestial/README.md`.
- **A sky of its own (the Celestial Life Engine).** Each Cozmling's birth chart is read from real astronomy the moment its egg hatches: its chosen birthday, at the hatch minute, over the fictional Origin Observatory on Mauna Kea. It is saved for good and shown in the Star Loft and at `#/cozmling/sky`. First-version Cozmlings are only read if their player asks. How it works, what is tested and what comes next: `src/cozmling/celestial/README.md`.
- **Never pay out on companion data.** Everything about a companion is written by the player's own browser and can be forged. It must never decide prizes, tickets, token amounts or leaderboard places.
- **Offline.** The page, its store, the observatory and the sky engine are precached with the app (`PRECACHED_ON_DEMAND` in `vite.config.ts`), so once the site has loaded, a player can adopt, hatch and read the sky with no connection. Left out: the list of real places for a birthplace (120 KB compressed; offline the picker says it can't load it and offers the COZMC default), the Star Chart's nebula video (1.2 MB; its still image shows instead) and the Grove's art. `npm run test:browser -- offline` checks it in a real browser, on a build made with the live site's switches.
- **Tests.** `npm test` includes the save-system tests (`tests/cozmling-migration.test.ts`), built on real-shape first-version saves in `tests/fixtures/`. `tests/cozmling-store.mjs` checks the same things in a real browser (`npm run test:browser` runs it with the others; to run it alone, the instructions are at the top of the file). `tests/cozmling-adventurer.test.ts` covers Starprints, adoption and care for adventurers. `tests/cozmling-loft.mjs` walks the new page in a real browser: adopt, hatch, care and reload with no wallet; the keyboard alone; reduced motion; art that fails to load; a first-version Cozmling in the new page; a browser that stores nothing; two tabs; a 360 px phone. `tests/journey.mjs` is the check that the site is unchanged with the switch off.

## Wallet-backed Cozmlings (preview only)

Every new Cozmling is owned by a verified Algorand wallet, in regular adoption and in the Community Hatch. The player signs a message in their wallet: it costs nothing and sends no transaction. The same wallet on another device opens the same companion, with its id, care and story. Cozmlings that already live in a browser keep playing there, as before. Sharing a card to Discord is optional and up to the player. NFTs are a separate decision: nothing here mints anything.

- **Switches.** `VITE_COZMLING_V2=1` and `VITE_COZMLING_WALLET_ACCOUNT=1`, plus `VITE_COZMC_COMMUNITY_HATCH=1` to show the event. All off in a normal build, and the live build contains none of the code. (Vite still copies the Grove's two images into it; nothing loads or precaches them.)
- **The server.** Three Netlify Functions in `netlify/functions/` (code in `netlify/cozmling/`): `/api/cozmling-wallet` (sign-in), `/api/cozmling-account` (adoption and saves) and `/api/community-hatch`. They answer only in deploy previews, branch deploys and local Netlify dev, or on the separate preview site named by its id. They never answer for cozmc.us, whatever is configured.
- **Sign-in.** The server issues a five-minute challenge tied to the site, the network, the address and this browser, and the wallet signs it (ARC-60). The server checks the signature against the account's current signer on Algorand MainNet (a read-only lookup; for a rekeyed account, its `auth-addr`). Each challenge works once. The session is a 24-hour HttpOnly `__Host-` cookie, and signing out ends whatever session the cookie holds.
- **Storage.** PostgreSQL: the preview site's own Netlify Database (`@netlify/database`), or `DATABASE_URL` if set. The tables are created on first use (`netlify/cozmling/schema.mjs`), and the first preview origin binds the database.
- **What the server enforces.**
  - Adoption: a verified wallet, a fresh egg, one ordinary Cozmling per wallet, and one event egg per wallet per event, from its own claim with the look it drew.
  - Saves: only to that wallet's companions; a write based on an older revision is refused; history can only grow; a retried save is applied once.
  - The event: one lantern per wallet per UTC day, and a claim draws its look once (a retry, or a second device, gets the same egg).
- **Light the Grove.** Twelve zodiac lanterns, Aries to Pisces, hang over the event (`src/cozmling/community/GroveLanterns.tsx`): the same glass lantern for every sign, lit or dark on its own, with the sign drawn on the glass (strokes, never a font character, which some phones show as emoji).
  - They follow the community's shared count: floor(min(total ÷ goal, 1) × 12) are lit, in zodiac order. None at zero, all twelve at the goal, and with a small goal one lantern can light several signs (a goal of 3: four, eight, twelve).
  - The midnight UTC reset changes only who may light one today; the lanterns always show the shared total, so every visit shows the same signs for the same count.
  - One garland of twelve where there's room; two rows of six on a phone, so every sign stays readable down to 320 px.
- **Two devices.** Each device keeps its own copy, and syncs when something changes, when the page gets focus and every 20 seconds.
  - A device holding an older copy waits for the account before opening the Cozmling.
  - When both devices changed it, the changes are merged from the last copy both had. The history keeps everything either recorded, with the account's version of anything both did (a day's first care, a hatch, a promise kept). A hatch is never undone, care keeps the most recent, and progress keeps the larger figures.
  - A copy brought in from a save file is never replaced on its own: the page offers to download it, then to use the account's copy.
- **Preview settings (the preview site only).** `COZMC_ACCOUNT_ENABLED=1`; `COZMC_ACCOUNT_ORIGIN` = the exact preview origin (`https://cozmc-preview.netlify.app`); `COZMC_ACCOUNT_SITE_ID` = that site's id; optional `COZMC_COMMUNITY_HATCH_EVENT` (JSON: `eventId`, `title`, `opensAt`, `endsAt`, `claimUntil`, `goal`, in UTC). `COZMC_ACCOUNT_SESSION_SECRET` is optional: without it, the database makes and keeps its own key.
- **Tests.**
  - `npm test` includes the sync and merge rules (`tests/cozmling-wallet-sync.test.ts`), the server domain (`tests/cozmling-wallet-server-domain.test.ts`) and the Grove's lantern rule and layouts (`tests/community-hatch-grove.test.ts`).
  - `node --test tests/cozmling-wallet.test.mjs tests/cozmling-account-server.test.mjs` covers sign-in, sessions, the account and the event.
  - With `COZMLING_TEST_DATABASE_URL` set to a disposable database, those tests and `tests/cozmling-wallet-postgres.test.ts` also run end to end on real PostgreSQL with real signatures.
  - `tests/cozmling-wallet.browser.mjs` walks the real screens with simulated wallets, including the Grove at 0, 4, 8 and 12 lit signs, the keyboard, and widths from desktop down to 320 px.
- **Still to decide or test.**
  - Bringing an existing browser Cozmling into a wallet, moving to another wallet, and recovery after losing a wallet.
  - Whether a wallet may hold more than one ordinary Cozmling (the server allows one).
  - Sign-in with the real Pera and Lute apps.

## Add a Cozmling room

Painted rooms are images with animation drawn on top.
1. Put a 3:2 image (1536×1024 works well) in `public/assets/rooms/`.
2. Add the room to `HOMES` in `src/companion/care.ts` with its name, and to `SPEC` in `src/companion/scene.ts`. `SPEC` sets the Cozmling's grid: use 192×128 so the canvas is exactly 6× the grid. It also sets where its feet touch the floor (`floorY`), how far it wanders (`walk`), and an optional light `tint`.
3. In `scene.ts`, draw it the way the Star Loft is drawn (`loft()`). The animations are placed in the image's own pixel coordinates.
4. Give it a one-letter code in `toNote` / `fromNote`, so it's saved with the Cozmling.

## Add a quote

Append `{ t, a, src?, y? }` to `WISDOM` in `src/data/quotes.ts` (y = year, negative for BC; leave src/y off for proverbs). The daily order reshuffles automatically. Please only add lines with a real source; a lot of famous quotes online are fakes.

## Slingshot (the house game)

Slingshot, in its own section **Event Horizon** (`#/event-horizon`, kept apart from the free Arcade), is a betting game played with COZMC against a smart contract that holds the bankroll. Until `SLINGSHOT_APP_ID` in `src/config.ts` is set it is a practice mode with pretend COZMC (`src/slingshot/Practice.tsx`) and signs nothing. The rules, how the contract was checked, how to open it, and how to play it on your own computer are in [SLINGSHOT.md](SLINGSHOT.md).

## Add a game

**Infinity Maze** (`stardust-run`) is the COZMC maze chase. It plays like a classic maze chase: clear every stardust star to finish a level; four voidlings take turns to scatter to their corners and to hunt, each its own way (Nova chases straight on, Wisp cuts in ahead, Flux flanks with Nova, Umbra keeps its distance up close); a gold infinity orb turns them for a few seconds, and a caught one flies home to the pen as a pair of eyes (200, 400, 800, 1,600). Bonus items appear twice a level under the pen, the side tunnels wrap, and there is an extra life at 10,000 points. The run climbs through levels as `docs/LEVEL-PLAN.md` describes: a ladder of ten levels, then a peak where the four boards (Orbit Gate, Brickwork, Infinity Loop, Eclipse Stairs) take turns. There is no time limit: a run ends when the last life is lost.

- `src/arcade/games/stardustRunBoards.ts`: the four original boards, drawn as half-maps and mirrored.
- `src/arcade/games/stardustRunEngine.ts`: the fixed-step, seeded engine (no DOM): the ladder (`LADDER`, `PEAK`), scoring, and the leaderboard bound `MAX_RATE`.
- `src/arcade/games/stardustRunSprites.ts`: the pixel sprites. The Little Reaper is the COZMC artwork's chomp sheet, lifted pixel for pixel, with a palette swap per skin; the voidlings, bonus items and orb are drawn pixel by pixel in the same style.
- `src/arcade/games/stardustRunArt.ts` and `stardustRun.ts`: the renderer and the cabinet.
- `tests/stardust-run.test.ts` checks the boards (no dead ends, nothing unreachable), the rules, the ladder and the score limits; `tests/stardustBot.ts` is the bot used to tune the ladder by simulation.

Keep the stable `stardust-run` id for routes, daily seeds and scores. The maze sky behind its cabinet is `public/assets/stardust-run/infinity-maze-desktop.webp` and `-mobile.webp`; the illustrated cover is `cover.webp`. Its rules changed from the three-minute game on `MAZE_LEVELS_FROM` (in `stardustRun.ts`); scores posted before that day keep the old limits (`limitsBefore`). See `RELEASE-INFINITY-MAZE.md` before deploying.

The game uses the existing wallet score posting, Daily Challenge board and top-three prizes. `DAILY_PRIZES.rotationUpdates` adds it from **2026-12-04 at 00:00 UTC** (draft launch date; change before release if needed). Keep the original `rotation` and earlier updates intact: historical winner calculations depend on them. The website and payout job share the dated schedule through `featuredGame()`.

Like the other arcade games, its leaderboard accepts wallet-posted scores with plausibility limits; deterministic gameplay alone does not verify submitted scores or prevent bots.

**Reaper Relics: The Eclipse Gate** (`reapers-relics`) is the COZMC tile-matching cabinet, played as a climb through levels. A stone is free when nothing lies on it and its left or right side is open. Tapping a free stone sends it to the relic tray, and two of a kind there clear each other. Clearing the board finishes the level, its points add up on a level card, and the next, harder level is dealt. The run goes on until there is no way on: a stone fills the last open tray space without finding its twin, or one space is left, no free stone can clear it, and no undo or shuffle is left. The 19 relic faces come from the arcade's own art: the four Moon Bounce sprites, the six holder-tier icons (stardust, comet, moon, planet, star, black hole), Moonshot's fuel can, asteroid and satellite, a Cozmling, the arcade joystick, the Infinity Maze bonfire, the infinity mark, and Stardust Run's voidling and reaper.

- **Files.** Rules in `reapersRelicsEngine.ts` (no DOM: the boards, the level ladder, deals, blocking, the tray, veils, chains, shuffles, hints, undo, scoring, and the solver the hints follow), drawing in `reapersRelicsArt.ts`, the cabinet in `reapersRelics.ts`; the Shuffle / Hint / Undo / Pause / Restart bar and the results breakdown are in `src/tabs/Arcade.tsx`. The lake background (`art/relics-lake.webp`), the little reaper and the hidden relic load only when the game opens, so the payout job can still import the game list in Node.
- **Cover.** `public/assets/reapers-relics/cover.webp` is 1024 × 768, the same 4:3 as the screens on the Arcade and Home cards, so no card cuts any of it off (a test checks this). The "Press start" sign shows across the lower middle on hover, so the little reaper stays to its left and the row of relics sits below it.
- **Levels.** Six boards on up to four layers of one 6 × 6 grid: Eclipse (48 stones), Moon Halo (52), Twin Spires (56), Sky Bridge (60), Fortress (60) and Stairway (72). `LADDER` in the engine sets each of the first ten levels: its board, how many faces it deals (12 on level 1, rising to all 19 by level 5), how far apart twins lie and how much of the tray the deal's own way through needs, how many covered stones are veiled (from level 3; a veiled relic shows its face once it comes free), and the tray's open spaces (4, then 3 from level 6, when the eclipse seals one). From level 11 the eclipse seals a second space, every level is as hard as `PEAK`, and the six boards take turns. The level plan behind this, written so other games can reuse it, is in `docs/LEVEL-PLAN.md`.
- **Two layouts.** Computers get a wide 960 × 720 screen with the tray beside the board; phones held upright (a window taller than 1.15 × its width and under 900 px across) get a tall 720 × 940 screen with the tray above the board and bigger stones. The screen fills the cabinet's width like the other games and switches layout when the window is turned or resized. This uses the arcade's optional `sizeFor` / `setSize` hooks in `src/arcade/types.ts`; games without them keep their fixed size. The canvas is drawn at the screen's own pixel density (up to 3×), so stones and text stay sharp on phones and high-resolution displays; stone bodies and faces are drawn once per size and reused.
- **Deals.** Each level's deal comes from the run's seed and the level number (`dealLevel`), so the Daily Challenge is the same climb for every player, from `seedFor('reapers-relics', day)`. Every deal is built along a way through that never fills that level's tray, so every level can be cleared, and starts with at least one free pair (two on level 1). Shuffles are seeded too, so the same deal and the same taps always shuffle the same way.
- **Shuffle, hint, undo.** A run starts with 2 shuffles (the stones on the board trade faces, laid out so the level can still be finished from the tray as it stands; veiled stones stay veiled), 3 hints (marks the move the solver would make: a twin for the tray, a free pair, or the stone to send to the tray to open the way) and 3 undos (back to the start of the level or the last shuffle at most). Shuffles never come back; each new level gives back one hint and one undo, up to three of each. A banner warns when the tray has one space left and no free stone matches it.
- **Score.** 100 a pair, plus a chain bonus when a pair clears within 4 s of the last one (10 for the second in a row, 20 for the third, up to 50 a pair; a chain starts again on each level). Each level cleared adds 1,000 and a speed bonus of up to 1,800 that loses 1 point every 0.1 s spent on that level (it is gone at 3:00). Each shuffle costs 100, each hint 100 and each undo 50. Points from every level cleared are kept when the run ends. Pausing covers the board and stops the clock, and the clock waits while a level is dealt and while its card shows. The fastest a level can score is 6,194 in 5.64 s (Eclipse, with a 120 ms lock after each tap), so `maxPerSecond` is 1,100; since the climb has no end, `maxScore` is set at 1,000,000.
- **The hidden relic.** If a level's last pair is the two Infinity stones, the founder's dedication to their mother appears: the level card shows the portrait and one line of it, the end card notes it, and the Arcade page shows all of it in a card under the game screen until the next run starts (`SECRET` in `reapersRelicsArt.ts`, portrait `art/relics-secret.webp`). Keep its wording exactly as it is. It changes nothing in the score.
- **Home banner.** From 20 Dec until 31 Dec 2026 (00:00 UTC) the new-game banner on Home (`NEW_GAME` in `src/components/NewGameBanner.tsx`) shows Reaper Relics with its next prize day, then hides itself. On a phone it shows the whole 4:3 cover; where its box is narrower than the cover (tablets), it keeps the cover's left side, where the title is.
- **Prizes.** The game joins the daily prizes at **00:00 UTC on Monday 21 Dec 2026** (the 2026-12-21 entry in `DAILY_PRIZES.rotationUpdates`). From then the prize game rotates Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one a day; Infinity Maze comes last because it is the prize game on Sunday 20 Dec. Until then the Prizes page announces the change. The Discord notice, the release steps and rollback are in `RELEASE-REAPER-RELICS.md`.
- **Tests.** `tests/reapers-relics.test.ts` (the boards and the ladder, 4,800 seeded deals over levels 1 to 16, the climb, veils, the tray, both endings, chains, shuffles, hints, undo, scoring, the score ceiling, layouts, messages and the dedication), the Reaper Relics checks in `tests/site.browser.mjs` (keyboard play, the wide screen on a computer, the tall one on a phone) and the rotation tests in `tests/prize-rotation.test.ts`.

1. Create `src/arcade/games/yourGame.ts` that exports an `ArcadeGame`. The contract is in `src/arcade/types.ts`, and `moonBounce.ts` and `brickByBrick.ts` are complete examples. A game draws to a canvas and calls `onHud()` and `onOver({ score, ms })`.
2. Add it to the `GAMES` list in `src/arcade/games/index.ts`.

Set `maxLives` to control the hearts in the HUD, and `touch: [...]` (left, right, up, jump, rotate, down, drop, hold, in display order) to get on-screen buttons on phones. They press the same keys as a keyboard, so the game only has to listen for keys. Four directional buttons including `up` form a cross-shaped pad.

To join in on everything else:
- **Daily Challenge:** `start({ seed })` hands you a seed. Draw every gameplay random number from `rng(seed)` (in `src/lib/daily.ts`) instead of `Math.random()`. Cosmetic randomness like particles can stay on `Math.random()`.
- **Skins:** set `skins: TIER_SKINS`, read `opts.skin` in `create()`, and implement `setSkin(id)`.
- **Badges:** call `hooks.onEvent?.(type, value)` at big moments, then map them to badges in `gameEvent()` in `src/lib/profile.ts`.

It automatically gets a cabinet, a leaderboard tab and on-chain score posting. Pick a permanent `id`, because it's written into every score.

It also works offline once the site has loaded, as long as anything it loads on demand (`import()`) lives in `src/arcade/games/art/`: that folder is precached with the app (`PRECACHED_ON_DEMAND` in `vite.config.ts`). To check, `npm run test:browser -- offline` opens every cabinet offline in a real browser (`tests/offline-arcade.browser.mjs`).

**Nightshift Salvage: The Scrap Belt** (`nightshift-salvage`) is the COZMC salvage run, live since 25 Dec 2026: you fly a salvage tug, seen from behind, latch three dead satellite modules and tow each through a recycler ring so the last ferry can cross. The plan and North Star AI's review are in `docs/asteroid-game/`.
- `src/arcade/games/salvageEngine.ts`: the fixed-step, seeded rules, with no drawing. The towed module is one body on a tether. The score of one mission is bounded at 1,850 and pays each thing once. A Daily run is one mission. In Free Play each ferry across opens a harder level (`layout(seed, level)`, `levelTicks`, up to `LEVELS`), all in one recording, so a run can reach 37,000; `dailyLimits` keeps the Daily board at 1,850. Waylight, the tug's laser (`WAYLIGHT`, `LASER`), has three tiers that Free Play contracts unlock (`rigFor`); every Daily run is flown with the same (`DAILY_RIG`). `recorder`, `replay` and `verify` record a run's inputs and check its score by replaying them. A recording only replays under the rules it was made with: raise `RULES` with any change to them.
- `src/arcade/games/salvageScene.ts`: the 3D scene (Three.js), loaded only when the cabinet opens. `salvageLook.ts` has the materials, sky and light, `salvagePipeline.ts` the steps that make a frame, `salvagePace.ts` the settings it moves down through on a slow device. `V` switches between the full picture and the classic 640 × 480 and 320 × 240 ones. `src/arcade/games/salvageArt.ts`: the chase camera's arithmetic, the instruments, and the flat 2D view that plays until the 3D one is ready or where it can't run.
- The 3D view is made a little at a time while the flat one plays, with all its shaders handed to the graphics card first and waited for without holding the page up (`src/arcade/gfx/compile.ts`). It comes into the picture only while no run is being flown: before and after one, on the card between two levels, or while it is paused. Where the browser draws WebGL with the processor, and once the graphics were taken away twice since the page was opened, the flat view stays. `tests/salvage3d.test.ts` checks this with a make-believe graphics card.
- `src/arcade/games/salvage.ts`: the cabinet (keys, the mouse, the touch stick and buttons, a controller). `salvageDemo.ts` is a recorded contract it plays before a run and replays unseen as a check that the device works the rules out like every other; `npx tsx tests/makeSalvageDemo.ts` writes it again after a change to the rules.
- `src/arcade/games/salvageIntro.ts`: the introduction's words and the parts of the demo that act them out. `src/arcade/Intro.tsx` shows it for any game whose handle has `intro` and `showIntro`. If the demo is recorded again, move the clips to match; `tests/salvageIntro.test.ts` checks them.
- Its cover (`public/assets/nightshift-salvage/cover.webp`) is a picture of the game's own 3D scene with the title set in Silkscreen.
- **Prizes.** It joins the daily prizes at **00:00 UTC on Thursday 31 Dec 2026** (the 2026-12-31 entry in `DAILY_PRIZES.rotationUpdates`). From then the prize game rotates Nightshift Salvage → Reaper Relics → Moon Bounce → Moonshot → Brick by Brick → Infinity Maze, one a day. `RELEASE-NIGHTSHIFT-SALVAGE.md` has the Discord notice.
- Tests: `tests/salvage.test.ts` (a test pilot, `tests/salvageBot.ts`, finishes the contract on several seeds).

**COZMC Billiards** (`cosmic-pool`; called Cosmic Pool until 29 Dec 2026, and the id stays, because scores are stored under it) is the pool table: a stop shot, follow, draw, a cut and a one-rail kick, three attempts each at 1,000, 800 and 600 points, 5,000 at most. Free Play is always the same five shots. Until 1 Jan 2027 the Daily was those five with the last two moved by its seed; from 2 Jan 2027 (`DAILY_MATCH_FROM`) it is a scored match against the computer.
- **The Daily match.** One game of eight-ball against Regular, for up to 5,000 points (`matchScore` in `eightball.ts`): 200 for each of the player's seven that is down; for a win 1,600, 100 for each ball the computer has left, and up to 1,300 for control (50 off for each stroke past eight, 100 off for each foul). The seed sets the rack and the computer's luck, so the same shots give the same game for everyone. A match left early has no score. Its limits (`dailyLimits`) are tighter than the five shots'; `limitsBefore` keeps the earlier Dailies as they were.
- **Prizes.** It joins the daily prizes at **00:00 UTC on Wednesday 6 Jan 2027** (the 2027-01-06 entry in `DAILY_PRIZES.rotationUpdates`), first in a seven-game rotation. `RELEASE-COZMC-BILLIARDS-PRIZES.md` has the Discord notice and rollback.
- `src/arcade/games/pool/`: `physics.ts` (real pool in SI units, 240 fixed steps a second, no DOM), `drills.ts` (the layouts and what clears them), `session.ts` (turns, scoring, replays), `table.ts`, `spheres.ts`, `ui.ts` and `sound.ts`. `cosmicPool.ts` is the cabinet. The space theme is only a look: it never changes how a ball moves.
- **The menu.** Start always goes straight to the five ranked shots. In Free Play a "Play the computer" button on the table (or `F`) opens the menu until the first stroke: eight-ball against the computer, a free rack, or the five shots. `?` then `F` opens it at any time. In the Daily, the menu's ranked game is today's match. Only the ranked game reports a score or calls `onOver`; a casual match and the free rack never do.
- **The computer.** `eightball.ts` has the rules (no called shots, any pocket for the 8, ball in hand after a foul, the breaks alternate). `rival.ts` is the opponent: it tries shots on a copy of the table with the same physics, a few milliseconds each frame, picks one, and its aim and power then shake by its level (`LEVELS`: Rookie, Regular, Pro). Wins and losses are kept in the browser (`cozmc-pool-matches`).
- **Art.** `pool/art/celestial.webp` (the 16 balls) and `observatory.webp` (the start screen) are the supplied pictures, pixel for pixel (lossless WebP, 3.8 MB together). They load only when the cabinet opens and are not precached: offline before a first visit, the balls are drawn plainly instead. The cards show `public/assets/cosmic-pool/cover.webp`. Load a game's pictures with `import()` only: the daily payout job imports the games registry in Node, and a picture imported up front stops it.
- Tests: `tests/cosmic-pool-*.test.ts` and `tests/cosmic-pool.browser.mjs`.

### A game still being built

A game that isn't ready goes in `IN_THE_WORKS` in `src/arcade/games/index.ts`, not in the released list. It then shows only in local work (`npm run dev`) and in a build made with `VITE_GAMES_IN_THE_WORKS=1` for a test site. An ordinary build has none of its code, and the live site's builds never take it, whatever is set (`gamesInTheWorks` in `vite.config.ts`). To release it, move it into the released list. It joins the daily prizes only with a dated entry in `DAILY_PRIZES.rotationUpdates`, on a day the founder picks.

**Moonshot, Moon Bounce and Brick by Brick in 3D** (live since 28 Dec 2026, in the "arcade after dark" look since 30 Dec). The three games can draw their picture in 3D, with a "Graphics" button in the cabinet's bar that goes back to the classic pixel picture; the game underneath is unchanged. `src/arcade/gfx/` is the engine the three share, `src/arcade/games/moonshot3d/`, `moonbounce3d/` and `brick3d/` are each game's scene with its pictures made beforehand, and `scripts/arcade-3d/` makes those pictures again. Three.js and all of this load only when one of the three cabinets opens. How the switch and the quality tiers work, how to make the pictures again and what has not been tested yet (real graphics cards, phones, Safari, people playing): `docs/arcade-3d.md`.

**Belt Breaker** (a working title) is the first design for what became Nightshift Salvage, which North Star AI's review replaced; it is still listed until Markus says to remove it: an asteroid shooter with six zones named after the holder tiers, each three waves of rocks and then a warden. The plan, the stages and what is decided are in `docs/asteroid-game/PLAN.md`.
- `src/arcade/games/beltBreakerEngine.ts`: the fixed-step, seeded rules (no DOM). What a wave holds comes from the run's seed and the wave's number alone, so a Daily Challenge is the same climb for everyone. Gameplay numbers use only + - * / and square roots, with directions from a rounded table, so a run replays the same on any device.
- `src/arcade/games/beltBreakerArt.ts`: stand-in 2D drawing, to be replaced by the 3D look.
- `src/arcade/games/beltBreaker.ts`: the cabinet. Its `maxPerSecond` comes from the engine's `MAX_RATE`.
- Points come only from the player's shots and the drone's. A shield ram or a Nova scores nothing, and voidlings that arrive because a wave was left unfinished carry no bounty, so stalling never pays.
- Tests: `tests/belt-breaker.test.ts` (a bot, `tests/beltBot.ts`, clears all six zones on several seeds).

## Files

```
src/config.ts          addresses, links, labels
src/App.tsx            tabs + layout
src/tabs/              Home, Arcade, Leaderboard, Holders, Card, Philosophy, About
src/components/        Burn (bar, goal, dialog, reward), Wallet, HoloCard, Ticker, Daily,
                       Unlocks (badge pop-ups), Install, pixel art, UI bits
src/lib/daily.ts       the Daily Challenge clock and seeded random numbers
src/lib/profile.ts     bests, streaks, badges and skins kept in the browser
src/arcade/            game contract, sound effects, games/
src/lib/chain.ts       every Algorand read and write
src/companion/         the Cozmling: care rules, looks, rooms, the Home band and arcade panel
src/cozmling/          the rebuilt Cozmling (v2), behind a switch that is off
src/data/quotes.ts     the Daily wisdom collection, every line sourced
public/assets/         card video/poster, wordmark, share image
public/icons/          app icons; public/manifest.webmanifest + public/sw.js make it installable
archive/               the previous single-file versions of the site
```
