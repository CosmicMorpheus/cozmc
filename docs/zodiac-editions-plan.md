# Zodiac limited editions: plan

31 Dec 2026. Every decision is made (Mark, 31 Dec); nothing is built yet. In short:
- **Limited editions** of BEX's twelve Zodiac artworks (the gallery's Zodiac - Starprints collection, live since 30 Dec):
  **100 copies of each sign**, 1,200 in all.
- Each copy is **its own numbered NFT**, such as "Zodiac Aries #7".
- **20 ALGO a copy**, paid to the team's wallet `32QP…AAP56M`.
- **One copy of each sign per wallet** (at most 12).
- The NFTs credit **"Art From SOL"**; BEX has agreed to the sale. The site keeps "Art by BEX" for now.
- **Their own minting wallet**, apart from Starprints and player cards.
- **No TestNet rehearsal**: MainNet, paused first, and Mark buys the first copy.

- **The COZMC frame is a paid extra, as a new NFT** (Mark, 31 Dec): a Zodiac copy is the plain artwork. In the
  Holo Studio its holder can pay to add the COZMC frame, which mints a separate "framed" NFT of their copy; the
  original never changes. 10 ALGO, for Zodiac copies first. The framed NFT is planned below ("The COZMC frame").

How the existing minting works, and what it taught us: `docs/minting-notes.md`.

## What a Zodiac edition is

- Twelve editions, one per sign, Aries to Pisces, **100 copies of each** (Mark, 31 Dec): 1,200 in all.
- Every copy has the same picture: BEX's artwork as it is in `public/gallery/zodiac-starprints/` (those files must not
  change: GALLERY.md). A still picture, not the Holo Studio's moving card.
- Each copy is numbered: "Aries 7 of 100".

## How it's put on the chain: two ways

| | A. One asset per copy (**chosen**, Mark, 31 Dec) | B. One asset per sign |
|---|---|---|
| What's created | a one-of-one asset for each copy sold, named "Zodiac Aries #7" | twelve assets, each with a supply of N, created once |
| How the shared engine fits | almost as it is: a new kind (`mint.mjs`), like player cards; the edition limit is a count in its table | a different flow: the issuer sends a copy it already holds |
| Wallets and explorers | each copy is its own collectible, with its number | copies of one sign look the same and are interchangeable |
| Cost to COZMC | about 0.102 ALGO per copy (creating plus sending) | about 0.002 ALGO per copy, plus 12 assets created once |
| Unsold copies | never exist | sit in the issuer wallet |

A is how Starprints and player cards already work, so it reuses tested code and keeps each copy numbered and
unique. B is cheaper per copy but needs a new delivery flow and can't number copies on the chain.

## What has to be built

1. **A Zodiac kind** in the mint engine: its own table (with the sign and the copy's number, and database rules
   that a sign can't go past its supply even when two people buy the last copy at once, and that a wallet holds at
   most **one copy of each sign**: Mark, 31 Dec), unit `ZODIAC`, label
   "Zodiac <Sign>", note `cozmc:zodiac:v1`, and a check against the edition's supply.
2. **The price: 20 ALGO a copy** (Mark, 31 Dec). Today every mint costs the player a fixed 0.01 ALGO that buys and
   burns COZMC; the engine's fee check needs a price of its own per kind, checked on the server the same way. The
   20 ALGO goes **to the team's wallet** (Mark, 31 Dec): a plain payment, checked on the server for the amount, the
   receiver and the copy's note. The team's main wallet is `32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M`
   (PLAN.md, 30 Dec), which is also the assets' manager; Mark confirmed on 31 Dec that sales go there. The receiver
   is a setting (`COZMC_ZODIAC_PAY_TO`), never typed into the code. This is the largest change to the engine.
3. **The metadata and picture:** `/api/zodiac-meta/<serial>` (ARC-3: the sign, the copy number, the supply, BEX's
   credit "Art From SOL", and BEX's meaning of the sign only if BEX agrees) and the picture served from a fixed address.
   Consider also pinning the picture to IPFS, so the NFT doesn't depend on cozmc.live alone.
4. **A buy button** on each Zodiac artwork's enlarged view in the gallery: copies left, the price, connect and
   verify the wallet, pay, accept the asset. Copied from the player card panel (`src/cards/CardMint.tsx`), with
   quantum-wallet fees (`src/lib/pq.ts`). The gallery's own rule ("doesn't mint, buy, sell…", GALLERY.md) changes
   with it.
5. **Settings** on c0zmc, all starting off and paused: `COZMC_ZODIAC_MINT`, `COZMC_ZODIAC_NETWORK`,
   `COZMC_ZODIAC_MAINNET`, `COZMC_ZODIAC_PAUSED`, a daily cap and a monthly budget, and **its own issuer wallet** (Mark,
   31 Dec), apart from the Starprint and player card one (`ZWLM…UJCS4`): `COZMC_ZODIAC_ISSUER_ADDRESS` and
   `COZMC_ZODIAC_ISSUER_MNEMONIC` (secret, entered by Mark only; docs/minting-notes.md, "Pasting the passphrase"),
   and `COZMC_ZODIAC_MANAGER`. Mark creates the wallet and funds it: about 0.102 ALGO a copy, so about 15 ALGO
   covers the first 150 copies, topped up from sales.
6. **Tests:** the supply limit under two buyers at once, the price check, the metadata, and a browser test of the
   buy button. Then an independent review.

## Each copy's details (the ARC-3 metadata)

What `/api/zodiac-meta/<serial>` returns, as built (31 Dec) for copy 7 of Aries:

| Field | Value |
|---|---|
| Asset name (on the chain, fixed) | `Zodiac Aries #7` |
| Unit (fixed) | `ZODIAC` |
| Asset URL (fixed) | `https://cozmc.live/api/zodiac-meta/<serial>#arc3` (the serial counts every Zodiac copy sold, not the sign's copy number) |
| `description` | "The Pathfinder, the Aries artwork of the COZMC Zodiac - Starprints collection: copy 7 of 100. Art From SOL." |
| `image` | the plain artwork, the gallery's `/gallery/zodiac-starprints/bex-v31-aries-1600.webp`, with its SHA-256 in `image_integrity` |
| `properties` | collection, series ("The Zodiac Reapers"), sign, title, edition, supply, artist "Art From SOL", network |

Changes Mark approved on 31 Dec, made before anything is minted:
1. **A neutral picture address.** The gallery's file names say `bex`; the gallery's files can't be renamed
   (GALLERY.md), so the NFTs point at an identical copy under `/nft/zodiac/<sign>.webp` (same bytes, same SHA-256).
2. **Traits Pera shows** (ARC-16 `properties.traits`): Sign, Edition, Supply, Artist.
3. **The picture on IPFS too**, so a copy doesn't depend on cozmc.live alone.
4. **What the buyer owns:** the description says the NFT is a collectible copy and the artwork's copyright stays
   with the artist.

## The COZMC frame (a paid extra, as a new NFT)

Mark's call, 31 Dec: the Holo Studio is the way to add a COZMC frame to an NFT. Today the Studio is free, needs no
wallet and calls no server (README.md); nothing in `main` prices it. What it needs:
- **What can be framed:** Zodiac copies first (Mark, 31 Dec); Starprints, player cards and the Guardians later.
- **The framed NFT:** a new one-of-one, such as "Zodiac Aries #7 · COZMC Frame", whose picture is the Holo Studio's
  card with its frame, drawn once by the server as a still picture (the Studio's moving foil can't go on the chain;
  a short video could, later). Its details name the copy it frames, which the buyer must hold.
- **The price: 10 ALGO** (Mark, 31 Dec), paid to the team's wallet like the copy itself. Still open: one framed NFT
  per copy, or one per look.
- **Building it:** the Studio's card renderer (`public/holo/kit/cozmc-card.js`) runs in the browser; the server needs
  its own copy to draw the still picture, as player card pictures are drawn (`netlify/functions/card-image.mts`).

## Before it goes live

1. **BEX has agreed to the art being sold as NFTs** (Mark, 31 Dec). Each buyer's 20 ALGO goes whole to the team's
   wallet, so anything BEX receives is settled by the team, off the site. Keep BEX's agreement in writing with the
   team's own records, not in this repository: it is public.
2. **The credit: "Art From SOL"** (Mark, 31 Dec), in every copy's metadata, where it is fixed forever. The gallery
   and Holo Studio credit the same artworks to BEX ("Art by BEX", with BEX's approved mark). Mark to say whether the
   site should match, or whether both names stay (for example, BEX as the artist and Art From SOL as the
   collection).
3. **Terms and a short public page:** what a buyer gets (the NFT, not the copyright), supply, price, no refunds once
   minted. The Starprint Genesis terms are still unwritten too; one page could cover both.
4. **No TestNet rehearsal** (Mark, 31 Dec): the tests and an independent review stand in for it, as for
   Starprints.
5. **MainNet, paused first:** Mark buys the first copy, checks it on the explorer (supply 1, manager `32QP…AAP56M`,
   no freeze or clawback, the payment as set), then unpauses. Deploys are on hold, so it goes live with Mark's
   combined deploy.
6. **Funding:** with way A the issuer spends about 0.102 ALGO per copy. The buyer's 20 ALGO goes to the team's wallet,
   not to the issuer, so the team tops the issuer up from it. The
   issuer still needs some ALGO up front for the first copies, on top of Starprints and cards, which today share
   7.39 ALGO.

## Decisions (all made by Mark, 31 Dec)

1. ~~How many copies~~: 100 of each sign, 1,200 in all (decided 31 Dec).
2. ~~The price~~: 20 ALGO a copy, paid to the team's wallet (decided 31 Dec). To `32QP…AAP56M` (confirmed 31 Dec).
3. ~~How it's put on the chain~~: way A, each copy its own numbered NFT, "Zodiac Aries #7" (decided 31 Dec).
4. ~~BEX~~: has agreed to the sale (31 Dec); any share is the team's to settle off the site.
5. ~~The credit~~: "Art From SOL" on the NFTs (decided 31 Dec). The site keeps "Art by BEX" and BEX's raven mark for now:
   a change to "Art From SOL" was made and undone on 31 Dec (Mark).
6. ~~A limit per wallet~~: one copy of each sign per wallet, so at most 12 (decided 31 Dec).
7. ~~The minting wallet~~: its own, apart from Starprints and cards (decided 31 Dec).
