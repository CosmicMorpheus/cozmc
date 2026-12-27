# Moving COZMC to cozmc.live

One site, one Netlify project (**c0zmc**), one deploy workflow (see CLAUDE.md). cozmc.live becomes the address
people see; cozmc.us stays registered for good and forwards there.

## What is where (checked 7 Dec 2026)

| | |
|---|---|
| Hosting | Netlify project c0zmc, deployed by uploading `main` (not from GitHub) |
| cozmc.live DNS | Netlify DNS (nameservers `dns1–4.p06.nsone.net`), resolves to Netlify. Registrar: Squarespace |
| cozmc.us DNS | Squarespace DNS: `cozmc.us` A `75.2.60.5`, `www` CNAME `c0zmc.netlify.app` |
| HTTPS | One Let's Encrypt certificate for cozmc.us, www.cozmc.us, cozmc.live, www.cozmc.live (renewed 7 Dec) |
| Server | Netlify Functions in `netlify/functions/`, one Netlify Database (bound to `https://cozmc.us` as its identity, kept on the move) |
| Accounts | On (`COZMC_ACCOUNT_ENABLED=1`), `COZMC_ACCOUNT_ORIGIN=https://cozmc.live` since 7 Dec. Minting off |

## What moves by itself, and what doesn't

- **Server data** (wallet accounts, their Cozmlings, star readings): one database, used by either address. Nothing to copy.
- **Browser-only progress** (guest Cozmlings and journeys, arcade scores and badges, Adrift, Starprint fee receipts,
  settings): kept per address by the browser. `src/move/move.ts` hands it over on the first visit to cozmc.us after
  the switch (via `/api/save-transfer`, one-time code, 30 minutes), and adds it on cozmc.live without replacing
  anything already there. If both differ, cozmc.live's copy stays and the incoming one is kept whole in the
  `cozmc-move-backup` browser database.
- **Players do once:** connect their wallet again and sign in again (wallet connections and sign-in cookies belong
  to an address).

Tested by `npm run test:move` (a real browser, both addresses pointed at a local copy of the built site).

## Switch day

Each step only after the one before it works.

1. ✅ (7 Dec) **cozmc.live has a valid certificate.** Netlify → c0zmc → Domain management → HTTPS → Verify DNS configuration →
   Renew/Provision certificate. Check: `curl -sI https://cozmc.live/` answers without a certificate error.
2. ✅ (7 Dec, deploy `6b17064d`, rollback point `6b145b49`) **Phase 1 and this hand-over are live on cozmc.us** (merged into `main`, deployed, `npm run check:live` passes).
   Nothing changes for visitors at this step.
3. ✅ (7 Dec, `ffcf597`) **The switch, in one commit on `main`:**
   - `src/config.ts`: `SITE_URL = 'https://cozmc.live'`
   - `netlify.toml`: delete the two `cozmc.live → cozmc.us` redirect rules (otherwise the addresses bounce); add www.cozmc.live → cozmc.live
4. ✅ (7 Dec) **Netlify setting:** production `COZMC_ACCOUNT_ORIGIN` = `https://cozmc.live` (takes effect with the next deploy).
5. ✅ deployed 7 Dec (`6b1707c1`; rollback point `6b17064d`); cozmc.live is the primary domain (checked 25 Dec). **Deploy `main`** (the CLAUDE.md steps), then **Domain management → cozmc.live → Options → Set as primary domain**.
6. ✅ (7 Dec: check:live passes on cozmc.live; real hand-over cozmc.us → cozmc.live checked in a browser, desktop and phone) **Verify:** `npm run check:live -- https://cozmc.live` and `npm run check:live` (cozmc.us still serves its page and the
   hand-over server). In a browser: open an old cozmc.us link with a hash route, sign in, play, check a Cozmling.

### Rollback

Reverse steps 5 → 3: set cozmc.us as primary domain, set `COZMC_ACCOUNT_ORIGIN` back to `https://cozmc.us`, revert the
switch commit, deploy `main`. Accounts are untouched either way (same database). Progress already handed over stays in
both browsers' storage; nothing is deleted on cozmc.us. Players sign in once more on cozmc.us.

## Later (not before ~3 months after the switch, so not before March 2027)

Once nearly every returning player has passed through, cozmc.us can forward at the server instead of with its page
(faster, and no browser needed). Add to `netlify.toml`, keeping the Starprint descriptions and the hand-over reachable:

```toml
[[redirects]]
  from = "https://cozmc.us/api/starprint-meta/*"
  to = "/api/starprint-meta/:splat"
  status = 200
[[redirects]]
  from = "https://cozmc.us/*"
  to = "https://cozmc.live/:splat"
  status = 301
  force = true
# and the same two for https://www.cozmc.us
```

Anyone who returns after that with progress only on cozmc.us loses the automatic hand-over (it is still in their
browser, but no page on cozmc.us can read it any more). Test the rules on a deploy before relying on them.

## Minting (settled 7 Dec 2026)

No MainNet Starprint was minted at cozmc.us (`/api/starprint-meta/1` answers not_found). `MAINNET_ORIGIN` in
`netlify/cozmling/mint.mjs` is now `https://cozmc.live` and must equal `SITE_URL` (a test checks), so every MainNet
Starprint points at `https://cozmc.live/api/starprint-meta/N`. Minting itself is still off until its own launch
settings are set (STARPRINT-NFT-REVIEW.md). Keep cozmc.us registered regardless: old links and bookmarks reach it.
