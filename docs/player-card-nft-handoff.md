# Player card NFTs: handoff brief

For anyone (person or AI assistant) picking up work on the player card NFT part of cozmc.live.
Written 28 Dec 2026. Read `CLAUDE.md` first: its deploy and wallet rules apply to everything here.

## What it is

On **My player card** (`#/card`, in the header next to Gallery) a signed-in player can mint their
card as an Algorand NFT (ARC-3) on MainNet. Each mint is a snapshot of the card as it stands
(everything shown, including browser-only stats), and a player can mint again for each new edition.

- One card per wallet a week, at most 50 a day across the site.
- The player pays a 0.01 ALGO fee, checked on the server as a buy-and-burn group through the Pact Vault, plus network fees.
- Live on MainNet since 24 Dec 2026. Since 27 Dec the same issuer wallet also mints Starprints, so one balance pays for both.

## Where things are

| Part | Files |
|---|---|
| Card page and mint button | `src/cards/CardMint.tsx`, `src/cards/image.ts` |
| Mint API (`/api/card-mint`) | `netlify/functions/card-mint.mts`, `netlify/cozmling/card-mint.mjs` |
| Mint engine shared with Starprints (`kind`: `STARPRINT_KIND`, `CARD_KIND`) | `netlify/cozmling/mint.mjs`, `netlify/cozmling/mint-runtime.mjs` |
| NFT metadata and picture | `netlify/functions/card-meta.mts`, `netlify/functions/card-image.mts` |
| Database | `netlify/database/migrations/20261224000000_player_cards.sql` |
| Reading a 24-word issuer phrase | `scripts/phrase.ts` |
| Tests | `tests/card-mint.test.ts`, `tests/card-mint.browser.mjs`, `tests/phrase.test.ts` |
| Full design, review and checklist | `STARPRINT-NFT-REVIEW.md`, section "Player card NFTs" |
| Current status | `PLAN.md` |

## Live settings (Netlify project c0zmc, production)

| Setting | Value |
|---|---|
| `COZMC_CARD_MINT` | `1` (feature on) |
| `COZMC_CARD_NETWORK` / `COZMC_CARD_MAINNET` | `mainnet` / `1` |
| `COZMC_CARD_ISSUER_ADDRESS` | `ZWLMZXAIIUMNMZ4YNRQBFCLL4FMJZMAF465ITA36JG3VNUEA6HOMZUJCS4` |
| `COZMC_CARD_MANAGER` | `32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M` |
| `COZMC_CARD_ISSUER_MNEMONIC` | secret; entered by the founder only |
| `COZMC_CARD_PAUSED` | `0`. Set it to `1` and redeploy to stop new mints. |

`GET https://cozmc.live/api/card-mint` shows the network, issuer, manager, balance and whether
minting is paused. If the setup is wrong it answers 503 with a `reason` code such as
`mint_setup_issuer_key_not_this_address` (never any key material). Settings take effect only after a redeploy.

## Rules that must not be broken

1. **Never ask for, read, print or log the issuer passphrase.** Only the founder enters it on Netlify. Errors carry fixed `mint_setup_*` codes only.
2. **Every MainNet switch, signature and funding action is the founder's call.**
3. Build every player transaction with `feeParams` / `fitQuantumFees` (`src/lib/pq.ts`), or quantum (Falcon) accounts are rejected.
4. **Deploy only `main`, at its latest commit, from a fresh `git clone -b main`,** with the founder's go-ahead. Never drag and drop `dist`. Run `npm run check:live` after every deploy.
5. Keep the issuer wallet funded: top up when spendable ALGO drops below about 2 (each mint costs about 0.102 ALGO).

## How to test

```bash
npm test
```

```bash
npx tsx --test tests/card-mint.test.ts tests/phrase.test.ts
```

Database tests run when `COZMLING_TEST_DATABASE_URL` points at a PostgreSQL database.
