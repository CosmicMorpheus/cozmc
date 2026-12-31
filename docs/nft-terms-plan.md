# COZMC NFTs: a public page and terms (plan)

Draft, 31 Dec 2026. Nothing is built or published. Mark asked for it on 31 Dec. It fills the gap that
STARPRINT-NFT-REVIEW.md names: "the Genesis edition policy, terms and the public page. Nothing is written for them yet."

**Not legal advice.** This plan gathers the facts the site already holds and the decisions it needs. The terms
themselves should be read by a lawyer before they go live, above all on consumer law, refunds, taxes and the country
whose law applies.

## What it is

One page on the site, **"NFTs"** (suggested address `#/about/nfts`, linked from About, from each mint panel and from
the footer), in two parts:

1. **In plain words**, for players: what each COZMC NFT is, what it costs, the limits, what you own, and what to
   know before you pay.
2. **The terms**, the same facts written as terms of sale, which each mint panel links to with one line above its
   button ("By minting you accept the NFT terms").

The page grows with what COZMC sells. Today: **Starprints** and **player cards**. The Zodiac copies and the COZMC
frame are kept private until they launch (Mark, 30 Dec), so their section is written in the private repository and
added to the page on their launch day.

## The facts the page states (as the code has them today)

| | Starprints | Player cards |
|---|---|---|
| What it is | a one-of-one Algorand NFT of a birth chart the server casts for a chosen moment: "Starprint #N", unit `STAR` | a one-of-one snapshot of the player's card as it stood: "Player Card #N", unit `COZCARD` |
| On the NFT | the chart picture, and the Sun, Moon and Rising signs, element and archetype; the Starprint's own name only if the player chooses; never the birthplace | the name on the card (NFD or short address), tier, holding, rank, burns, streak, bests and badges. The stats are as the card showed them, not independently checked |
| Price | 0.01 ALGO, which buys COZMC and burns it in the Bonfire, plus Algorand's network fees | the same |
| Limits | one a week per wallet, 20 a day on the site, up to 10 Starprints kept per verified wallet | one a week per wallet, 50 a day on the site |
| Receiving it | the wallet accepts the NFT first, which holds back 0.1 ALGO of the wallet's balance while it keeps the NFT | the same |
| On the chain | supply 1, manager `32QP…AAP56M` (COZMC's), no freeze and no clawback: nobody can freeze it or take it back | the same |
| Its details and picture | served by cozmc.live (`/api/starprint-meta/N`, `/api/card-meta/N`), written into the NFT for good | the same |

Things every buyer should know, which the page says plainly:
- **No refunds once paid.** The fee buys and burns COZMC in the same step; burned COZMC is gone for good. A paid mint
  always finishes by itself, and the site never charges twice for the same mint.
- **Not an investment.** COZMC promises no value, price, resale or return. An NFT can be worth nothing.
- **What you own** is the NFT itself, not the copyright in its picture. **The licence** (Mark, 31 Dec): while they
  hold the NFT, its owner may display the picture, use it commercially (merchandise, promotion and the like), and
  sell or give the NFT away; the right passes with the NFT. COZMC keeps the copyright and may show the picture on the
  site. (For Starprints and player cards COZMC draws the pictures itself. Art by others, such as the Zodiac artworks,
  needs its artist's written agreement to the same licence before its section says so.)
  **Not for the Zodiac art yet:** the Zodiac sale page and each copy's own details (private repository) say a copy is
  a collectible and the copyright stays with the artist, with no commercial use. Until the artist agrees in writing
  and both texts are changed to match, the NFT page grants the Zodiac copies and the framed NFTs only what those
  texts say, and the commercial licence covers Starprints and player cards alone.
- **Your wallet, your keys.** COZMC never asks for a recovery phrase. A lost wallet can't be recovered by COZMC.
- **The details live on cozmc.live.** COZMC keeps serving them for as long as the NFTs exist; the old address
  cozmc.us is kept registered for good.
- **Numbers can have gaps.** A Starprint or card takes its number when Mint is first pressed, paid or not.
- **Privacy:** what the site keeps (the wallet address; for a Starprint, what the player entered, of which only the
  public traits above go on the NFT) and how to ask for it to be deleted (**Mark**: the address for requests,
  PLAN.md "People and roles").

## The Genesis edition (Starprints)

**Decided (Mark, 31 Dec): Starprints #1 to #1,000 on MainNet are the Genesis edition.** The details of each one
minted from then on say so (`edition: Genesis`, and "Genesis" among its traits). The few minted before the change
keep the details they were minted with, which say only "MainNet": the page lists their numbers as Genesis too, so
nobody is left out. Numbers can have gaps (above), so fewer than 1,000 Starprints may carry the label.

## Decisions for Mark

1. ~~The licence~~: personal and commercial use while holding the NFT, which can be sold or given away (31 Dec).
2. ~~The Genesis edition~~: Starprints #1 to #1,000 (31 Dec).
3. **Contact and deletion requests**: which email address (open in PLAN.md).
4. **The country whose law applies**, and a lawyer's read before it goes live.
5. ~~Where the page lives~~: under About, at `#/about/nfts`, linked from About, each mint panel and the footer (31 Dec).

## Goes live together (Mark, 31 Dec: everything updates at one time)

The page doesn't go live alone. It lines up with:
- **ChatGPT's review R1** (`review/chatgpt-r1/`, in `main`): its truthful-wording rules and brand kit v4.1 apply to
  this page too (gold only for rewards). It proposes this Holo Studio line: "Free to try. No wallet needed. Your look
  settings stay in this browser. Trying a look does not mint or transfer an NFT or give you ownership of the artwork."
  That is true until the paid COZMC frame opens in the Studio; on that day the Studio's line and this page change
  together, so neither contradicts the other.
- **The Zodiac sale and the frame** (private repository, built by another session): their section of this page, the
  Studio's wording and the credit (the gallery says "Art by BEX", the copies "SOL"; ChatGPT advises not to rename
  BEX's collection) are written together and go live in the same deploy as the sale.
- **Mark's combined deploy** (PLAN.md): the page, the Genesis label in new Starprints' details and the links from the
  mint panels go live in it, not before.
- GPT works through Mark (its review came in as files): anything it writes for this page reaches the repository the
  same way, and is checked against these facts before it goes in.

## Building it, once decided

- The page itself (`src/tabs/Nfts.tsx`), its address and menu entry, and links from About and from each mint panel
  (`src/cozmling/account/StarprintMint.tsx`, `src/cards/CardMint.tsx`), with the one line above each Mint button.
- The facts on it read from the same constants the server uses (prices, limits), so the page can't say one thing
  while the server does another; a test checks they match.
- It goes live with Mark's combined deploy.
