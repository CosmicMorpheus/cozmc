# COZMC plan: what's live, what's next, who decides

This page shows where the project stands. Every session reads it at the start (CLAUDE.md). Update it whenever a
deploy, a merge, a switch or a decision changes something here. The details stay in the documents each line links to.

**Last checked 26 Dec 2026, 08:14 UTC**, against `main` c1313497, Netlify and the live site.

**Who decides.** Mark, the founder, decides:
- what goes live, and when;
- every Netlify setting and switch;
- every MainNet signature and payment.

Claude builds and tests on branches. It opens and merges pull requests when asked, and deploys `main` only with
Mark's go-ahead (CLAUDE.md). Several sessions work at once and see each other's work only in `main`, so fetch `main`
before trusting this page.

## Live now

| Part | State | Details |
|---|---|---|
| The site | cozmc.live runs `main` c1313497 (Netlify deploy `6b2f772a`, published 26 Dec 08:13 UTC). `npm run check:live` passes. | CLAUDE.md |
| Share preview | Since 26 Dec the description leads with the Playtest Lab (the founder's wording) and the share image is the Playtest Lab artwork with the official wordmark (`cozmc-og-v5.jpg`). Sites that cached the old preview show it until they fetch again. | `index.html`; brand/README.md |
| Address | cozmc.live since 7 Dec; it is Netlify's primary domain. cozmc.us forwards each visitor, with their progress. | MOVE-TO-COZMC-LIVE.md |
| Starprints | Anyone can choose a moment and see its sky. **Keeping one is switched off**: the server answers `starprints_off` because `COZMC_STARPRINTS_ENABLED` isn't `1` on c0zmc. A player who verifies a wallet is then told "Making new Starprints is paused for a moment." | STARPRINT-NFT-REVIEW.md |
| Starprint NFTs | Off on cozmc.live. They are minted only on TestNet, at cozmc-preview.netlify.app. | STARPRINT-NFT-REVIEW.md |
| Player card NFTs | Minting on MainNet since 24 Dec: one card per wallet a week, at most 50 a day. The issuer has 7.7 ALGO to spend, enough for about 75 cards at 0.102 ALGO each. | STARPRINT-NFT-REVIEW.md, "Player card NFTs" |
| Cozmlings | Hidden since 21 Dec (`COZMLINGS_ON_LIVE = false`); `#/cozmling` opens Starprints. Since 25 Dec, the `VITE_COZMLING_WALLET_ACCOUNT=1` that c0zmc sets no longer changes the live build. Saved Cozmlings and wallet accounts are kept. | CLAUDE.md, README.md |
| Daily prizes | Paid by `.github/workflows/daily-payout.yml`, scheduled for 00:05 UTC with a backup run at 01:41. Every run from 13 to 25 Dec succeeded. GitHub starts the runs hours late (about 05:00–08:00 UTC lately); the page says payouts can take a few hours. Since 21 Dec the prize game rotates through Reaper Relics, Moon Bounce, Moonshot, Brick by Brick and Infinity Maze. | README.md, "Daily prizes" |
| Nightshift Salvage | The arcade's sixth cabinet since 25 Dec, with Free Play, a Daily Challenge and its own leaderboard. A prize game from 31 Dec. | RELEASE-NIGHTSHIFT-SALVAGE.md |
| Slingshot | Open on MainNet since 20 Dec (app 3818613583), in Event Horizon, announced the same day. Set on 20 Dec: a 95% return to players, and 2% of each losing stake burned. | docs/slingshot-go-live.md |
| Playtest Lab and Guardians | The Lab takes applications (Netlify Forms is on). The six Guardian NFTs were minted on 21 Dec, and the team sends them by hand to accepted members. | SIX-PATHS.md |
| Offline | Home and the arcade open offline: the service worker keeps the app. Since 25 Dec it also keeps each gallery picture a page has shown, from the next visit on. | `public/sw.js`; GALLERY.md, "Offline" |
| Security headers | Sent on every page; the content policy is report-only for now. | README.md, "Security headers" |

## Waiting on Mark

1. **Keeping Starprints.** Turn it on: set `COZMC_STARPRINTS_ENABLED=1` on c0zmc, redeploy, then keep one with Mark's
   own wallet ("Steps to go live", step 4, in STARPRINT-NFT-REVIEW.md). If it stays off for now, Claude can change
   the page to say so before it asks for a wallet.
2. **Do Cozmlings come back with Starprint minting, or separately?** CLAUDE.md hides them "until live Starprint minting
   is ready". Minting itself doesn't need them: the Starprints tab has its own mint panel ("Steps to go live", step 0,
   in STARPRINT-NFT-REVIEW.md).
3. **People and roles**, still open in WEBSITE-REVIEW.md and SIX-PATHS.md:
   - Is "The host confirms each seat" right, and who is the host?
   - Who answers support, handles account deletion and pays late prizes when Mark is away?
   - Who reviews Lab applications, and who gives and removes roles?
   - Which email address takes deletion requests?
   - The Lab's private channels and the role that opens them still need making.
   - Bex's review of the Lab is pending.
4. **Slingshot's open risks.** No outside firm has audited the contract. No answer is recorded to the legal question
   of betting with a token that has a price (SLINGSHOT.md; docs/slingshot-go-live.md, decision 3).
5. **Nightshift Salvage.** Post its prize notice in Discord before Thu 31 Dec, 00:00 UTC (the text is in
   RELEASE-NIGHTSHIFT-SALVAGE.md). A replacement cover, if wanted, with word that COZMC may use the
   picture; today's is drawn from the game itself. It also still needs a try on real phones and with a real controller.

## Next: Starprint NFTs on MainNet

The code is ready (checked 25 Dec): each kept Starprint's page has the mint panel, and player cards already run on
MainNet with the same engine. What's left is Mark's: decisions, two accounts, settings on c0zmc and a deploy. Claude
deploys `main` when asked and checks the result. Setting by setting, the steps are in STARPRINT-NFT-REVIEW.md: "Mark's
MainNet checklist", "How the launch runs" and "Steps to go live".

1. **Decide three things:**
   - the metadata host. Each NFT's address, today `cozmc.live/api/starprint-meta/N`, is written into it for good, so
     cozmc.live must keep serving it. ARC-19 on IPFS removes that tie but needs provider keys and code work;
   - the NFT picture: the birth chart the server draws. Reviewing it is Becka's first task
     (docs/starprints-briefing.md);
   - the Genesis edition's policy, terms and public page. Nothing is written for them yet.
2. **Turn keeping Starprints on** ("Waiting on Mark", item 1): only a kept Starprint can be minted.
3. **Rehearse on TestNet at cozmc-preview** with a real wallet: mint, receive, check on the explorer. Not on cozmc.live:
   a TestNet mint there takes a serial number from MainNet's sequence, so the first MainNet Starprint wouldn't be #1.
4. **Make two accounts:** an issuer for Starprints only, with about 2 ALGO to start (each Starprint costs it 0.102
   ALGO), and a manager kept offline.
5. **Check the player cards' settings first.** Without `COZMC_CARD_ISSUER_MNEMONIC` on c0zmc, player cards use the
   Starprint issuer settings. Move their values to the `COZMC_CARD_*` names first, or the new issuer takes over player
   cards too.
6. **Set the Starprint settings on c0zmc**, with a daily cap of 1. Only Mark enters the issuer's words, and no build
   flag is needed. Then deploy outside 00:00–01:00 UTC.
7. **Mint the first Starprint from Mark's own wallet** and check it on the explorer. Then raise the cap to 20.
8. **Run it:** top up when spendable ALGO drops below 2 (`node scripts/starprint-report.mjs`; about 15 ALGO a week at
   20 a day), and review the cost after 30 days.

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

On 25 Dec, 19 of the 59 other branches held commits that aren't in `main`. One pull request is open: the 3D arcade (`claude/sharp-shannon-cwuo7l`).

| Branch | What | Last commit |
|---|---|---|
| `claude/sharp-shannon-cwuo7l` | Moonshot, Moon Bounce and Brick by Brick in 3D with a switch to the upgraded pixel versions (`docs/arcade-3d.md`); pull request open for Mark's review, not live; untested on real phones and Safari | 27 Dec |
| `claude/trusting-mayer-a72is4` | a Starprint NFT design review package for North Star AI | 23 Dec |
| `claude/relaxed-mccarthy-j35qpz` | plan and research for a Starprints zodiac holographic gallery card | 22 Dec |
| `claude/adoring-pascal-4w6dvn` | a note for docs/slingshot-go-live.md. Its last sentence is out of date: it says the Live burns flame icon and banner are still being drawn, but both were merged on 23 Dec and are live | 21 Dec |
| `claude/awesome-darwin-ltk99c` | the header's Community link in the wordmark's foil | 18 Dec |
| `claude/gallant-rubin-ww42tc` | the COZMC brand kit PDF | 3 Dec |
| `claude/dazzling-rubin-badny5` | early quantum-account work, probably replaced by `main`'s own (30 Nov and 17 Dec); compare them before merging | 28 Nov |
| `fix/discord-invite`, `cozmc-site-update` and the ten `cozmling-*` branches | from an older history (they start at a 14 Oct "Initial commit") and share no commit with `main`. Don't merge them; Mark decides whether to delete them. | 13–24 Nov |

## Keeping this page current

- Change this page in the branch whose work it describes, so it reaches `main` with that work.
- After a deploy, a switch change or a decision, update the lines it changes and the date at the top.
- If a line is wrong, fix it. If it needs more than a line, put the detail in the document the line links to.
