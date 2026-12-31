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
- **What you own** is the NFT itself (**Mark** to decide the licence, below), not the copyright in its picture.
- **Your wallet, your keys.** COZMC never asks for a recovery phrase. A lost wallet can't be recovered by COZMC.
- **The details live on cozmc.live.** COZMC keeps serving them for as long as the NFTs exist; the old address
  cozmc.us is kept registered for good.
- **Numbers can have gaps.** A Starprint or card takes its number when Mint is first pressed, paid or not.
- **Privacy:** what the site keeps (the wallet address; for a Starprint, what the player entered, of which only the
  public traits above go on the NFT) and how to ask for it to be deleted (**Mark**: the address for requests,
  PLAN.md "People and roles").

## The Genesis edition (Starprints)

STARPRINT-NFT-REVIEW.md speaks of a "Genesis edition" but doesn't define it. The page needs it to say which
Starprints are Genesis, for good. **Mark** to decide one of:
- every Starprint minted before a set date or number (for example the first 1,000), marked "Genesis" in the details
  of those minted from now on (those already minted can't change); or
- no Genesis label: all Starprints are one series.

## Decisions for Mark

1. **The licence** a buyer gets: for example, to display the picture for personal, non-commercial use, and to sell
   or give away the NFT; COZMC keeps the right to show it on the site.
2. **The Genesis edition**: what it is, or none (above).
3. **Contact and deletion requests**: which email address (open in PLAN.md).
4. **The country whose law applies**, and a lawyer's read before it goes live.
5. **Where the page lives**: `#/about/nfts`, or its own place in the menu.

## Building it, once decided

- The page itself (`src/tabs/Nfts.tsx`), its address and menu entry, and links from About and from each mint panel
  (`src/cozmling/account/StarprintMint.tsx`, `src/cards/CardMint.tsx`), with the one line above each Mint button.
- The facts on it read from the same constants the server uses (prices, limits), so the page can't say one thing
  while the server does another; a test checks they match.
- It goes live with Mark's combined deploy.
