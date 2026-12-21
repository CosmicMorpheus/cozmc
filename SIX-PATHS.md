# COZMC Playtest Lab and The Six Paths

The Lab is recruiting its founding members. Everything public on the site is copy and a form: no account connection, bot, booking, vote, mint, wallet prompt or reward exists. Bex review is pending. North Star's review (16 Dec 2026) shaped the opening, the form and the wording of planned features.

| Real now (once released) | Planned, not live | Blocked on the owner |
|---|---|---|
| Guardian pages and Gallery art | Free Guardian NFTs for accepted members (minted 21 Dec 2026: see Guardian NFT release) | The email address for deletion requests |
| Application form (Netlify Forms) and the Discord message builder | NFT verification and automatic Discord roles | Creating the Lab's private channels and the role that opens them |
| Manual review of applications, and Discord roles given by hand to accepted members | The Guardian Lounge, cosmetics, member benefits | Who reviews applications, hosts tests, gives and removes roles, and handles deletion |

Owner decisions, 16 Dec 2026:

- **Access:** the team gives accepted members a Discord role by hand, so playtests can start before any NFT exists. Guardian NFTs come later. Whether an NFT ever replaces the hand-given role is not decided.
- **After a sale or transfer:** Lab membership stays with the person who earned it. A buyer gets the art, not a place in the Lab.
- **First developer:** a free, limited pilot. Any paid service is decided later, with its own terms.
- **Rewards:** recognition only during the pilot. No tokens, payments or COZMC rewards; any such idea needs separate owner and legal review.
- **Age:** 18 and over. The form has a required "I’m 18 or older" box.
- **Keeping applications:** until the person asks for deletion, by Discord ticket or email (the email address is still to be chosen).
- **Recording:** a session is recorded only if the tester agrees that time, and they can say no.
- **NFT Pal:** the owner is setting it up for holder roles only: a COZMC holder role (ASA 3739851986) now, and Guardian holder roles once Guardians are minted. These are badges. They never open the Lab's private channels, which only the hand-given Lab Member role opens.

Owner decisions, 17 Dec 2026:

- **Guardian Lounge:** a separate, holder-only space. Any one of the six verified Guardian roles opens it. The Lab Member role, the COZMC holder role, interest reactions and staff titles never open it, and a Guardian role never opens the Lab's private channels. After a sale, Lounge access and holder perks follow the NFT; Lab membership stays with the person.
- **Test seats:** every seat in a test needs the Lab Member role, including the Starrunner early draw, which is open only to verified Starrunners who are also Lab Members. Holding a Guardian never gets someone a seat on its own. Holders who aren't Lab Members can still use the perks that need no seat (Skywatcher, Starsmith, Beaconcaller, Glitchbreaker).
- **Guardian assets (confirmed workable by NFT Pal's developer, 17 Dec 2026):**
  - Six Algorand assets, one per Guardian, each with 100 interchangeable editions and 0 decimals (600 units in all). Supply is permanent once created.
  - NFT Pal makes a "collection" from one asset ID and gives its role to holders of 1 or more copies. Members keep every Guardian role they qualify for. All six verified roles open the same Lounge: no seventh role.
  - One wallet can't be verified by two Discord accounts. One Discord account can verify several wallets.
  - Role removal is not immediate: NFT Pal rechecks a member the next time they post in the server (no re-verification needed). Someone who sells their last copy and never posts keeps the role until they do. NFT Pal is working on near-instant updates. Treat a verified role as "held at their last message", good enough for the Lounge but not for limited perks (see below).
  - NFT Pal has no API or webhook. Members can run /my_assets in the server to see their qualifying roles and total assets, without exact details.
  - NFT Pal doesn't work on TestNet. The Starrunner pilot happens on MainNet, with the real asset.
  - Role order, highest first: owner and administrators; moderators and staff; Lab Member and other hand-managed roles; NFT Pal (Manage Roles only, never Administrator); the six verified Guardian roles; other NFT Pal roles such as the COZMC holder; @everyone. NFT Pal only changes the roles set up in it and must sit above every role it assigns; keeping it below Lab Member means it can never touch that role even by mistake.
  - Fallback, if ever needed: NFT Pal handles about 300 individual assets in practice (a Discord menu limit), so 100 separate 1-of-1s per Guardian would also fit.
  - ARC-3 counts only a total of 1 as a pure NFT, so wallets show these as a balance (for example "1 COZMC001") and some galleries or marketplaces may not list them as NFTs. Check this on the first asset.
  - Recommended settings: a dedicated COZMC creator wallet as manager, freeze and clawback empty, no royalties.
  - Limited perks (the Starrunner early draw, any one-per-person request): because roles can be stale and all copies of a Guardian share one asset ID, a Discord role alone can't prove current ownership or stop a copy being passed on and claimed again. Before granting one, staff check current ownership on-chain for a wallet the member has verified, and log the person and wallet so each gets one claim per pilot.
  - Order: mint the Starrunner alone on MainNet (total 100), send units to two test wallets and test it (granting, a zero balance, keeping one of two units, the last unit leaving and what happens before and after the holder next posts, a new owner, a wallet already verified by another account, Lab Member untouched, /my_assets), then add a second Guardian to test two roles at once, then mint the rest. Mint with the site's Guardian names (see Guardian names below). *Superseded 20 Dec 2026: all six are minted together (see below).*

Owner decisions, 20 Dec 2026:

- **Release:** all six Guardians are minted together on MainNet, not the Starrunner first.
- **Getting one:** the COZMC team sends Guardians by hand from the creator wallet, free. Nothing is sold on the site and the site never sends one. The site says "free, to accepted Lab members", which follows the 16 Dec intent; change it in `src/six-paths/Nfts.tsx` and `nftFullReleased` in `paths.ts` if that's not who gets them.
- **Channels:** a Guardian opens only the Guardian Lounge (as decided 17 Dec). Lab channels stay behind the hand-given Lab Member role.

Until all six asset IDs are filled in (`guardianAssets` in `src/six-paths/release.ts`), the site says NFTs are planned, never that they are issued or unlock anything. Once they are, it switches by itself to the release wording and shows the Guardian NFTs section. It promises no rewards, payments or priority places: each Guardian lists role-specific recognition instead.

## Guardian NFT release

Built 20 Dec 2026. **Minted on MainNet 21 Dec 2026** by the creator wallet COZMC_NFTS (`INPYEDP6NKE6T5ZO64FG2R3LSRXOD3BVJMHW4M5EVFIK7SRZEXDB64WLUE`), which holds all 600 copies until the team sends them. Each asset was checked on chain against the settings below.

| Guardian | Asset ID |
|---|---|
| Starrunner | 3819248661 |
| Skywatcher | 3819248662 |
| Starsmith | 3819248663 |
| Nebula Warden | 3819248664 |
| Beaconcaller | 3819248665 |
| Glitchbreaker | 3819248666 |

| Part | Where |
|---|---|
| Asset settings, ARC-3 metadata, the switch (`guardianAssets`, `released`) | `src/six-paths/release.ts` |
| Metadata files (committed; their SHA-256 goes into each asset) and the original PNGs | `public/nft/six-paths/`, served at https://cozmc.live/nft/six-paths/ with `Access-Control-Allow-Origin: *` (`netlify.toml`) |
| Checks and minting | `scripts/guardians.ts` |
| The section on the Lab page, and each Guardian's asset link | `src/six-paths/Nfts.tsx`, `src/tabs/PlaytestLab.tsx` |
| Tests | `tests/six-paths-release.test.ts` (in `npm test`) |

Each asset: unit `COZMC001` to `COZMC006`, name `COZMC 001 - Starrunner` and so on, 100 copies, 0 decimals, URL `https://cozmc.live/nft/six-paths/001.json#arc3`, the metadata file's SHA-256 as its metadata hash, the creator wallet as manager, and no freeze, clawback or reserve. The metadata uses the site's names and stories, with the approved art and its unchanged `image_integrity`. The URL and hash can never change, so cozmc.live must serve these files for as long as the assets exist. Never edit a metadata file after minting.

Steps (every signature and deploy is the founder's):

1. **Add the six approved original PNGs** to `public/nft/six-paths/`, with the file names in `src/six-paths/metadata/00N.json` (`COZMC-001-The-Wanderer.png` and so on), unchanged. `npx tsx scripts/guardians.ts check` must pass: it compares each PNG with its approved integrity value. These are not in the repo yet.
2. **Optional rehearsal on TestNet** with a funded TestNet wallet: `npx tsx scripts/guardians.ts mint --network testnet --creator <address>` (dry run), then again with `--send` and `GUARDIAN_CREATOR_MNEMONIC` set. NFT Pal doesn't work on TestNet, so this tests only the minting.
3. **Deploy `main` to cozmc.live** (see CLAUDE.md), then `npx tsx scripts/guardians.ts check --live` must pass: the live metadata, byte for byte, the PNGs and the cross-site header.
4. **Fund the creator wallet** (a dedicated, ordinary Algorand account with a recovery phrase, not a quantum account) with at least 0.61 ALGO spendable: 0.1 ALGO stays locked for each asset, plus fees.
5. **Dry run on MainNet:** `npx tsx scripts/guardians.ts mint --network mainnet --creator <address>`. Read what it would create.
6. **Mint:** add `--send --yes-mainnet`, with `GUARDIAN_CREATOR_MNEMONIC` set in that terminal only. All six are created in one group, all or none. Running it again creates nothing twice and prints the IDs.
7. **Set up NFT Pal:** one collection per asset ID, each with its own Guardian role. Give all six roles access to the Guardian Lounge and nothing else (role order above). Test with a test wallet: receive, verify, the role, sending the last copy away, /my_assets.
8. **Switch the site on:** paste the printed IDs into `guardianAssets` in `src/six-paths/release.ts`, run `npm test` and `npm run build`, merge into `main` and deploy. Then `npm run check:live`.
9. **Send Guardians by hand** from the creator wallet, after the recipient has added the asset (opted in) in their wallet.

To review the section before anything is minted, run `npx vite --host 127.0.0.1 --port 5288` and open `/?gallery=approved&nfts=preview#/arcade/playtest-lab` (development server only).

## Applications (Netlify Forms)

The "Apply to the Lab" form (src/six-paths/Apply.tsx) posts to Netlify Forms. It asks for a name, a Discord username or an email (one is required; both are trimmed), what brings them here (test games, get my game tested, support the community, not sure yet), optionally their Guardian paths and a note, and a required "I’m 18 or older" box. Testers are asked what they play on; developers are asked for the game's name, platforms, stage, a public page and one testing goal, and told not to send files, private links or passwords. The Lab's two buttons and each Guardian's Apply button tick the matching interest (and path). The submit button reads "Request a playtest", "Apply to join the Lab" or "Send application". An email or project page that is filled in must be usable (src/six-paths/checks.ts): an email like name@example.com, and a full http(s) address on a public, named host with no login details. Each is checked only when filled in, so Discord-only applications still go through; the field with the problem gets the focus and says what to fix. Above the form, interim wording from North Star's review of 18 Dec 2026 stands until the eligibility rules for private sessions are settled: "You can express interest without a wallet. Applicants must be 18 or older. We’ll share the eligibility rules before the first private session. The host confirms each seat." It adds no new gate. A failed send keeps every answer and links to Discord.

Netlify finds the form in public/__forms.html at deploy time, so keep that file's field names the same as the component's. Before it works on a site, switch on form detection in that Netlify project (Forms > Enable form detection) and redeploy, then send one authorized test application, check it arrived in the Forms dashboard and delete it. Anywhere but cozmc.live and cozmc.us, the Lab shows "Test environment — submissions are for testing only."

## Local review

Use the Vite dev server on loopback. Open /?gallery=approved#/community/gallery/six-paths or /?gallery=approved#/arcade/playtest-lab. Add /skywatcher to either hash to review a direct link. Use /?gallery=approved&lounge=preview#/arcade/playtest-lab and the simulation button at the end of the Lab for the fictional member examples. No private controls run in a normal build.

## Maintenance

The main app uses its existing Gallery view, hash router, Arcade menu, footer, search and Discord invite. src/gallery/content.ts maps the shared Guardian data into the approved-content lists. Preserve COZMC Originals and the other collections. The Lab's public page lives in src/tabs/PlaytestLab.tsx. The editable message and simulated Lounge live in src/six-paths/.

Change the phase, copy, mappings and perks in src/six-paths/paths.ts.

### How the Lab and the Gallery link

- The Gallery is for the art. Each tile opens its picture. The enlarged view shows the Guardian’s opening line and one button, "Join as a …", to that Guardian’s page in the Lab. The collection’s header links to the Lab once.
- The Lab is for reading and applying. A Guardian’s page has a one-line summary and "Apply as a …" near the top, the full write-up, and Apply again at the end (it ticks that path and interest in the form and goes to it) and "← All six Guardians", which returns to the six cards rather than the top of the page. The portrait enlarges in place, so the Guardian's page doesn't send people back to the Gallery. One link under the cards leads to the Gallery.
- Back in the browser returns to where you came from: Lab to Gallery picture, Guardian's page to the six.

### Guardian names

The site calls the Guardians Starrunner (001), Skywatcher (002), Starsmith (003), Nebula Warden (004), Beaconcaller (005) and Glitchbreaker (006), chosen by the owner on 16 Dec 2026. Their slugs in links are the same names (`nebula-warden`). The artworks' metadata keeps their original names (The Wanderer, The Observer, The Builder, The Keeper, The Lightbearer, The Ascendant): the site shows each story with the new name in place of the old one. Each Guardian's path word stays as in its metadata: Purpose, Presence, Discipline, Nature, Goodness and Self-Mastery (owner's decision, 16 Dec 2026). Before minting, issue metadata with the new names; the image integrity values describe the pictures, not the names, so they stay valid. To rename again, change `slugs` and each path's `id` and `title` in paths.ts, then the tests in tests/six-paths*. Replace art only from approved originals. Copy complete metadata unchanged, verify the original PNG against image_integrity, then regenerate the WebPs. The integrity value describes the original PNG. Do not change it to match a web copy. Never publish planning files or source archives from public/.

## Before activating the Guardian Lounge

- NFT Pal questions answered 17 Dec 2026 (see Guardian assets above): one asset per role works, several roles coexist, one wallet per Discord account, removal on the member's next message, no API, no TestNet. Still to test on MainNet: the exact removal timing and outage behavior.
- Record the official COZMC server ID and an approved asset ID list and dedicated Discord role ID for each of Starrunner, Skywatcher, Starsmith, Nebula Warden, Beaconcaller and Glitchbreaker. All IDs remain unconfirmed. Keep public interest reactions, staff roles and token balances separate. Any current path role could open the shared notice and only its own perks. A collection role alone could show the shared notice only.
- Plan server-side Discord OAuth2 authorization code sign-in with validated state and minimum scopes including guilds.members.read. Keep tokens and credentials on the server. Use secure session cookies, logout and current membership checks in the configured server on every protected request. Exclude private content and files from public pages, scripts and offline caches.
- Set a freshness limit and test revocation. Close private access with helpful retry text when checks expire or fail, keeping the public Lab available. Require fresh supported wallet-bound proof for limited requests. Do not enable claims until person, wallet and asset deduplication work. Roles alone cannot enforce those limits. Transfers must not recycle a used claim within a pilot. Credit stays with the original contributor.
- Get owner decisions on editions, capacity, hosts and backup, consent, transfer timing, fallback when unverified, and whether each proposed perk is deliverable. In the first rehearsal, offer all places publicly. In later verified pilots cap early places at two of ten, for verified Starrunners who are also Lab Members, and return unused places to the round open to all Lab Members. One title, request and seat per eligible person and wallet per pilot. At most one advisory vote per person and wallet per applicable round. A full set adds a cosmetic only.

## Ideas for later (owner decision)

- **Owner's long-term goal (16 Dec 2026): Lab membership requires holding at least 1,000,000 COZMC and a Guardian NFT from one of the six paths.** Not built, not on the site, no date. NFT Pal could check both once Guardians are minted. Before switching it on:
  - Change the site, the README and Notion, which say joining is free and needs no wallet or crypto.
  - Decide what happens to existing members who don't hold both: keep them (grandfathered) or remove them.
  - Reconcile it with "membership stays with the person after a sale": with an NFT requirement, selling the Guardian would mean losing access.
  - Get legal advice on requiring a token purchase for access, and keep any wording about COZMC free of price or return claims.
  - Check enough testers hold 1M COZMC, or the Lab may have no one to test games.

## Checks before review

Run npm test and npm run build. Then, from the repository root with Playwright available: `node tests/six-paths.browser.mjs` (reads `dist/`, no server; `SHOTS=<folder outside public/>` saves screenshots), and with `npx vite --host 127.0.0.1 --port 5288` running, `node tests/six-paths-lounge.browser.mjs` for the fictional Lounge states. Check existing Gallery tests, approved and demo content, production asset exclusions, Arcade games, Cozmling and the disconnected wallet flow without signing anything. Test desktop, 390px and 320px. Test keyboard focus on direct and return links, Back, refresh, alt text, reduced motion, sticky music controls, two paths and device, edited text, copy success and denial, manual copy, reset, and no posting. Test the application form with a faked submission only: the contact, email and link checks, Discord only, success, failure and the honeypot. Rehearse signed out, nonmember, wrong server, interest-only, balance-only, single path, multiple paths, collection-only, expired, revoked, transferred, stale and unavailable states. A mock cannot establish live authorization.

## Request for Bex

Before reading this walkthrough, open a portrait. What can you do today? What do you expect as a collector? Which benefit is weakest, which feels useful, and what would a developer get back? Please record public-page feedback separately from Lounge feedback in the supplied review worksheet. Include the route, device, impact, suggested change and priority. No wallet connection or Discord post is needed.
