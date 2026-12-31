# Minting notes: what the player card NFTs taught us

Written 28 Dec 2026, from the work that put player card NFTs on MainNet (24 to 28 Dec). Kept for the next
things COZMC mints: Starprints (already on the same engine) and any zodiac collection. Read `CLAUDE.md` first:
its deploy and wallet rules apply to all of this.

## 1. One engine, many kinds

Every COZMC NFT goes through one engine, `netlify/cozmling/mint.mjs` (`createMintService`). It does the signing,
the fee check, delivery, daily caps, the monthly budget and the weekly limit. What differs between collections is a
**kind**: a small object that says what is being minted.

| Field | Player cards (`CARD_KIND`, `card-mint.mjs`) | Starprints (`STARPRINT_KIND`, `mint.mjs`) |
|---|---|---|
| `table` | `playercard_mints` | `starprint_mints` |
| `unit` | `COZCARD` | `STAR` |
| `label` (asset name: "<label> #<serial>", 32 bytes at most) | `Player Card` | `Starprint` |
| `note` (on-chain note prefix) | `cozmc:card:v1` | `cozmc:starprint:v1` |
| `metaPath` (ARC-3 metadata URL: `/api/<metaPath>/<serial>#arc3`, 96 bytes at most) | `card-meta` | `starprint-meta` |
| `weekly` (one mint a week per wallet) | yes | yes |
| `prepare()` | checks the card snapshot (`cardSnapshot`) | locks the Starprint the wallet keeps |

**A new collection (zodiacs, say) needs:**
1. A kind with its own table, unit, label, note and `metaPath`. Copy `CARD_KIND`.
2. A database migration for its table, copied from `netlify/database/migrations/20261224000000_player_cards.sql`
   (same columns; serials are its own). Add its pause flag name to `cozmc_runtime_flags`.
3. Three functions, copied from the card ones:
   - `/api/<kind>-mint` (`card-mint.mts`): GET for status, POST to mint, pay and deliver;
   - `/api/<kind>-meta/:serial` (`card-meta.mts`): the ARC-3 JSON;
   - `/api/<kind>-image/:file` (`card-image.mts`): the picture, drawn on the server from the saved snapshot with resvg.
4. A `<kind>MintServiceFor` in `mint-runtime.mjs`, reading its own `COZMC_<KIND>_*` settings.
5. The page's mint panel, copied from `src/cards/CardMint.tsx` (itself a copy of the Starprint panel). Every player
   transaction must take its fee from `feeParams` / `fitQuantumFees` (`src/lib/pq.ts`), or quantum wallets fail.
6. Tests, copied from `tests/card-mint.test.ts` (including its real-PostgreSQL part) and `tests/card-mint.browser.mjs`.

**Rules the engine already keeps; keep them:**
- An asset's URL and name are fixed forever once minted. MainNet assets always point at `https://cozmc.live`
  (`MAINNET_ORIGIN`); minting from any other address is refused.
- The metadata and picture must keep answering for ever, even when minting is off or paused.
- The picture is drawn from the snapshot saved at mint time, so it never changes afterwards.
- On MainNet the 0.01 ALGO fee is checked on the server as a buy-and-burn group through the Pact Vault.
- Manager `32QP…AAP56M` (an offline wallet); no freeze, no clawback, supply 1.

## 2. The issuer wallet: setting it up on Netlify

The issuer is the wallet that creates each asset and pays its fees. Player cards and Starprints share one:
`ZWLMZXAIIUMNMZ4YNRQBFCLL4FMJZMAF465ITA36JG3VNUEA6HOMZUJCS4`. A new collection can share it too (one balance to top
up), or have its own.

Settings on the Netlify project c0zmc, production (cards shown; Starprints use `COZMC_STARPRINT_*`):

| Setting | What it is |
|---|---|
| `COZMC_CARD_MINT=1` | the feature is on |
| `COZMC_CARD_NETWORK=mainnet` and `COZMC_CARD_MAINNET=1` | both are needed for MainNet; otherwise TestNet. Keep them plain, not secret: Netlify's secret scan stops the build when a secret's value (such as `mainnet`) appears in the code |
| `COZMC_CARD_ISSUER_MNEMONIC` | the issuer's passphrase. **Secret. Only Mark enters it.** Never ask for it, read it, print it or log it |
| `COZMC_CARD_ISSUER_ADDRESS` | the issuer's public address. Required for a 24-word passphrase; checked against a 25-word one |
| `COZMC_CARD_MANAGER` | the manager's full address (not an NFD name such as `cozmc.algo`), and never the issuer itself |
| `COZMC_CARD_PAUSED=1` | stops new mints (GET keeps working). `0` or unset means minting is on |
| `COZMC_CARD_DAILY_CAP` (default 50), `COZMC_CARD_MONTHLY_BUDGET_ALGO` | limits |

**Settings take effect only after a redeploy** of `main`.

`GET /api/card-mint` (or `/api/starprint-mint`) shows the network, issuer, manager, balance and whether it's paused.
If the setup is wrong it answers 503 with a `reason` code, and never any key material.

### The reason codes, and what fixed each one in practice

| `reason` | Meaning | What fixed it |
|---|---|---|
| `mint_setup_no_issuer_key` | no passphrase saved | save it |
| `mint_setup_bad_manager` | the manager isn't a full address | we had saved the NFD name `cozmc.algo`; use the 58-character address |
| `mint_setup_manager_is_issuer` | manager and issuer are the same wallet | use two wallets |
| `mint_setup_bad_issuer_address` | the issuer address isn't a valid address | re-copy it |
| `mint_setup_24_words_need_issuer_address` | 24 words, no issuer address | add `..._ISSUER_ADDRESS` |
| `mint_setup_issuer_key_not_25_words` (with `words: N`) | the passphrase isn't 24 or 25 words; `words` says how many it found | see "Pasting the passphrase" below |
| `mint_setup_issuer_key_unknown_word` | a word isn't in the standard 2048-word list | a typo or an autocorrected word |
| `mint_setup_issuer_key_checksum` | 24 real words that fail their own check | a wrong word, or two swapped |
| `mint_setup_issuer_key_unreadable` | 25 words that fail their check | a wrong word |
| `mint_setup_issuer_key_not_this_address` | a valid passphrase, but for a different wallet | twice we had the passphrase of one wallet and the address of another. Take both from the same wallet |
| `mint_setup_other_issuer`, `mint_setup_other_manager` | Zodiac sale: the wallet isn't the one that `zodiac-sale.json` names | correct the address setting |
| `mint_setup_pictures_not_pinned`, `mint_setup_bad_terms`, `mint_setup_bad_pay_to` | Zodiac sale: `zodiac-ipfs.json` or `zodiac-sale.json` can't be right | correct the file |
| `mint_setup_wrong_origin` | MainNet asked for from an address other than cozmc.live | deploy to c0zmc only |

### Pasting the passphrase: what went wrong, and what the server now handles

- **Both kinds are read.** 25 words (Algorand's own) and 24 words (newer Pera wallets, BIP-39). The 24-word kind is
  read through ARC-52 (Peikert and Khovratovich), SLIP-10, or a 25-word phrase missing its last word
  (`scripts/phrase.ts`, `fromTwentyFour`). It is only ever accepted if it gives exactly the issuer address.
- **Numbers, commas, capitals and line breaks are ignored** (`cleanMnemonic`).
- **Netlify's secret box shows a placeholder** such as `****************ruck`. Saving without clearing it saved the
  placeholder itself, which reads as one word (`words: 1`). Clear the box completely before pasting.
- **Netlify's one-line box drops line breaks**, so words copied from Pera on separate lines ran together
  (`apple⏎banana` became `applebanana`). The server now splits such words back apart (`unjoinedPhrases` in
  `mint.mjs`), also when all of them ran together (since the Zodiac sale), but only when an issuer address is set, and a split is used only if it gives exactly that wallet.
  The surest way is still to put the words on one line in a notes app first, count them, then paste. Delete the note afterwards.
- **A missing word can't be fixed by the server** (we had `words: 23`): re-enter all of them.

### Funding

Each mint costs the issuer about 0.102 ALGO. Keep the spendable balance above about 2 ALGO (the site reports
`lowBalance` below that). Check with:

```bash
node scripts/starprint-report.mjs --issuer ZWLMZXAIIUMNMZ4YNRQBFCLL4FMJZMAF465ITA36JG3VNUEA6HOMZUJCS4
```

### The order that worked for going live

1. Mark creates the issuer wallet and funds it.
2. Mark saves, on c0zmc production: the passphrase (secret), the issuer address, the manager address, the network
   switches, and `..._PAUSED=1`.
3. Redeploy `main`; `GET /api/<kind>-mint` must show MainNet with the right issuer and a balance (no `reason`).
4. Set `..._PAUSED=0`, redeploy, and mint one yourself to check it on the explorer.
5. Run `npm run check:live` after every deploy.

## 3. A public list of what's been minted (built, then taken off)

A public Minted cards page was built and live on 28 Dec, then taken off the same day (Mark's call: the site doesn't
need to show minted player cards). Its code is kept in git, for a Starprint or zodiac gallery if one is ever wanted:
commits `822ce41e` and `cfecdda0` (`git show 822ce41e`). What it had:
- `listPublicRecords(db, network, kind, { before, limit })` in `mint.mjs`: newest first, a page at a time, only
  minted assets (status `submitted` or `confirmed`), one network. Works for any kind.
- A public, read-only `/api/cards` (`netlify/functions/cards.mts`) that showed only what each NFT already shows
  (`publicCard`), **never the wallet it was minted for**: the explorer shows who holds it now. No sign-in, cached
  for 60 seconds, and no need for the issuer's key, so it kept working while minting was paused.
- A page, `src/cards/MintedCards.tsx`. Tier names must be readable text beside a dot of the tier's colour, because
  the darker tiers' colours can't be read on the dark background. Phones need two cards a row.
- **Pictures are heavy:** a full-size card picture is about 640 KB. A gallery should show smaller copies, for
  example a fixed 480-pixel-wide `/api/<kind>-image/<serial>-thumb.png` from the same drawing code, while the NFT
  keeps pointing at the full-size picture. Not built.

## 4. Deploying

Deploy only the latest `main`, from a fresh `git clone -b main`, to the Netlify project c0zmc, with Mark's go-ahead.
Check what's live first, report the deploy ID and commit, run `npm run check:live`, and update `PLAN.md`
(CLAUDE.md, "Deploying to cozmc.live").
