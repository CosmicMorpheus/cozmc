# COZMC Playtest Lab and The Six Paths

The Lab takes applications on the page (Netlify Forms) or in Discord. Accepted members would get a free Guardian NFT for their path, which opens the Lab's private Discord channels; the site only says so. No account connection, bot, booking, vote, mint or wallet operation is part of this change. Bex review is pending.

## Applications (Netlify Forms)

The "Apply to the Lab" form (src/six-paths/Apply.tsx) posts to Netlify Forms. It asks for a name, a Discord username or an email (one is required), the paths they're into and an optional note. Netlify finds the form in public/__forms.html at deploy time, so keep that file's field names the same as the component's. Before it works on a site, switch on form detection in that Netlify project (Forms > Enable form detection) and redeploy. Submissions appear under Forms in Netlify; set email notifications there. Only the team reads them. Delete an application when its owner asks, and decide how long to keep the rest.

## Local review

Use the Vite dev server on loopback. Open /?gallery=approved#/community/gallery/six-paths or /?gallery=approved#/arcade/playtest-lab. Add /skywatcher to either hash to review a direct link. Use /?gallery=approved&lounge=preview#/arcade/playtest-lab and the simulation button at the end of the Lab for the fictional member examples. No private controls run in a normal build.

## Maintenance

The main app uses its existing Gallery view, hash router, Arcade menu, footer, search and Discord invite. src/gallery/content.ts maps the shared Guardian data into the approved-content lists. Preserve COZMC Originals and the other collections. The Lab's public page lives in src/tabs/PlaytestLab.tsx. The editable message and simulated Lounge live in src/six-paths/.

Change the phase, copy, mappings and perks in src/six-paths/paths.ts.

### How the Lab and the Gallery link

- The Gallery is for the art. Each tile opens its picture. The enlarged view shows the Guardian's opening line and one button, "Join as a …", to that Guardian's page in the Lab. The collection's header links to the Lab once.
- The Lab is for reading and applying. A Guardian's page has the full write-up, "Apply as a …" (picks that path in the form and goes to it) and "← All six Guardians", which returns to the six cards rather than the top of the page. The portrait enlarges in place, so the Guardian's page doesn't send people back to the Gallery. One link under the cards leads to the Gallery.
- Back in the browser returns to where you came from: Lab to Gallery picture, Guardian's page to the six.

### Guardian names

The site calls the Guardians Starrunner (001), Skywatcher (002), Starsmith (003), Nebula Warden (004), Beaconcaller (005) and Glitchbreaker (006), chosen by the owner on 16 Dec 2026. Their slugs in links are the same names (`nebula-warden`). The artworks' metadata keeps their original names (The Wanderer, The Observer, The Builder, The Keeper, The Lightbearer, The Ascendant): the site shows each story with the new name in place of the old one. Each Guardian's path word stays as in its metadata: Purpose, Presence, Discipline, Nature, Goodness and Self-Mastery (owner's decision, 16 Dec 2026). Before minting, issue metadata with the new names; the image integrity values describe the pictures, not the names, so they stay valid. To rename again, change `slugs` and each path's `id` and `title` in paths.ts, then the tests in tests/six-paths*. Replace art only from approved originals. Copy complete metadata unchanged, verify the original PNG against image_integrity, then regenerate the WebPs. The integrity value describes the original PNG. Do not change it to match a web copy. Never publish planning files or source archives from public/.

## Before activating the Guardian Lounge

- Confirm with NFT Pal that individual approved Algorand assets can map to distinct roles, multiple paths can coexist and transfer or unlinking removes obsolete roles. Ask about duplicate Discord accounts, timing, outage behavior and a supported fresh ownership check. No bot endpoint or API is assumed.
- Record the official COZMC server ID and an approved asset ID list and dedicated Discord role ID for each of Starrunner, Skywatcher, Starsmith, Nebula Warden, Beaconcaller and Glitchbreaker. All IDs remain unconfirmed. Keep public interest reactions, staff roles and token balances separate. Any current path role could open the shared notice and only its own perks. A collection role alone could show the shared notice only.
- Plan server-side Discord OAuth2 authorization code sign-in with validated state and minimum scopes including guilds.members.read. Keep tokens and credentials on the server. Use secure session cookies, logout and current membership checks in the configured server on every protected request. Exclude private content and files from public pages, scripts and offline caches.
- Set a freshness limit and test revocation. Close private access with helpful retry text when checks expire or fail, keeping the public Lab available. Require fresh supported wallet-bound proof for limited requests. Do not enable claims until person, wallet and asset deduplication work. Roles alone cannot enforce those limits. Transfers must not recycle a used claim within a pilot. Credit stays with the original contributor.
- Get owner decisions on editions, capacity, hosts and backup, consent, transfer timing, fallback when unverified, and whether each proposed perk is deliverable. In the first rehearsal, offer all places publicly. In later verified pilots cap early places at two of ten and return unused places. One title, request and seat per eligible person and wallet per pilot. At most one advisory vote per person and wallet per applicable round. A full set adds a cosmetic only.

## Ideas for later (owner decision)

- Requiring members to hold 1M COZMC (Andrew's idea) would reverse "free to join", and paying testers needs legal advice first. Not built or mentioned on the site.

## Checks before review

Run npm test and npm run build. Then, from the repository root with Playwright available: `node tests/six-paths.browser.mjs` (reads `dist/`, no server; `SHOTS=<folder outside public/>` saves screenshots), and with `npx vite --host 127.0.0.1 --port 5288` running, `node tests/six-paths-lounge.browser.mjs` for the fictional Lounge states. Check existing Gallery tests, approved and demo content, production asset exclusions, Arcade games, Cozmling and the disconnected wallet flow without signing anything. Test desktop, 390px and 320px. Test keyboard focus on direct and return links, Back, refresh, alt text, reduced motion, sticky music controls, two paths and device, edited text, copy success and denial, manual copy, reset, and no posting. Test the application form with a faked submission only: the contact check, success, failure and the honeypot. Rehearse signed out, nonmember, wrong server, interest-only, balance-only, single path, multiple paths, collection-only, expired, revoked, transferred, stale and unavailable states. A mock cannot establish live authorization.

## Request for Bex

Before reading this walkthrough, open a portrait. What can you do today? What do you expect as a collector? Which benefit is weakest, which feels useful, and what would a developer get back? Please record public-page feedback separately from Lounge feedback in the supplied review worksheet. Include the route, device, impact, suggested change and priority. No wallet connection or Discord post is needed.
