# Website review fixes: what changed, how it was tested and how to ship it

Branch `release/website-review`. Status on 19 Dec 2026: built and tested; not merged into `main` and not live.
It answers North Star's website review of 18 Dec 2026. Merging, deploying and the decisions below belong to Markus.

## What's in it

Six branches, merged in this order:

| # | Branch | What a visitor notices |
|---|---|---|
| 1 | `fix/bonfire-precision` | The Bonfire shows exact amounts and asks for a review before the wallet opens. If a quantum-account fee problem is found after signing, it says "Nothing was sent". |
| 2 | `fix/lab-form-validation` | The Playtest Lab application checks an email address and a project link before sending, and states the interim eligibility rules. |
| 3 | `feature/score-review` | Posting a score shows a review screen with the cost before the wallet opens. |
| 4 | `fix/accessibility-and-recovery` | Six accessibility fixes from a scan of the live site. When a page fails to load or crashes, a Reload screen appears instead of a blank page. |
| 5 | `fix/home-copy-and-referral-note` | Home says "Free to play · No wallet needed" and links the Playtest Lab. Every Haystack link says "(referral link)". |
| 6 | `feature/header-and-first-game` | On a phone, the first game shows without scrolling and every sub-tab fits. Community has a gold icon, and a green underline when it's open, with no animation. |

Two conflicts, both between 1 and 5, are resolved in the merge commit of 5:

- `src/components/Burn.tsx`: keep the Bonfire dialog from 1, with `HaystackLink` from 5 for its Haystack link.
- `src/tabs/Home.tsx`: drop the `../lib/format` import. Once both are in, Home uses neither `fmt` nor `compact`.

## Not changed

Rewards, the 10M goal and what it unlocks, Lab eligibility, NFT status, rates, payout destinations, asset IDs,
and the signing and payout rules.

No file changes in the wallet connections for Pera, Lute and Falcon (quantum) accounts (`src/lib/wallets.ts`,
`src/lib/pq.ts`), the old-address progress transfer (`src/move/`), the service worker or the Netlify
functions. In `src/components/Wallet.tsx`, only the COZMC balance changes: it shows 6 decimals and ignores a
lookup that finishes after the wallet changed.

The flashing Community highlight (`claude/awesome-darwin-ltk99c`, 9dd262b) is not in this release. Item 6 is
the steady version North Star recommended.

## Before merging: Markus's decisions

1. **The header (item 6).** North Star asked for a look on a phone before approving it. Without approval,
   rebuild the release from items 1–5 only.
2. **What happens at 10M.** The site already says the community unlocks the next arcade game. Item 1 adds
   "We'll announce when it's ready to play." Who announces it, and where?
3. **Lab seats.** The form already requires applicants to be 18 or older. Item 2 adds "The host confirms each
   seat." Is that right, and who is the host?

Also open, though not wording in this release: who answers support, handles account deletion and pays late
prizes when Markus is away?

## How it was tested

On 19 Dec 2026, on this branch's exact files:

- `npm run build` passes.
- `npm test`: 283 tests, 275 pass, 0 fail, 8 skipped (they need PostgreSQL).
- Browser tests in Chromium, with a mocked wallet and every outside address refused except Google Fonts:
  `bonfire`, `post-score`, `starprint`, `recovery`, `first-visit`, `six-paths`, `site`, `gallery` (production)
  and `six-paths-lounge` all pass.
- Accessibility, with axe-core 4.14 and the WCAG 2.2 AA rules: 16 pages on desktop and phone, no violations.

Playwright and axe-core aren't project dependencies yet (plan item 6.1). With them installed, run a test with
`node tests/<name>.browser.mjs`. The `site`, `gallery` and `six-paths-lounge` tests need a local server: each
file's first lines say how.

Two browser tests already fail on `main` and aren't fixed here: `cozmling-wallet.browser.mjs` can't run, and
one keyboard check in `cozmling-loft.mjs` fails. Both are plan item 6.1.

## Shipping it

Follow "Deploying to cozmc.live" in `CLAUDE.md`:

1. After Markus approves, merge `release/website-review` into `main`. If `main` has moved on since
   1ac9624, run the tests above again after the merge.
2. Deploy `main` from a fresh clone, naming the commit:
   `netlify deploy --prod --message "main <commit>"`. Never upload `dist` alone.
3. Run `npm run check:live`.
4. To roll back, republish the deploy that was live before. On 19 Dec that was `6b25809bb25bf0bf0d1b4315`
   (main 1ac9624).
