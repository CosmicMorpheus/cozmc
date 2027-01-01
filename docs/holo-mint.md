# Holo cards from the Studio

Whoever holds a copy of the Zodiac editions can turn it into a Holo card in the Holo Studio: a new NFT, "Framed Aries #7" (unit ZFRAME), with a picture and a video of the
look they made. Mark's rules, 31 Dec 2026:

- **10 ALGO** a card, all of it to the team's wallet (`netlify/cozmling/holo-mint.json`). Nothing is burned.
- Only a wallet that **holds the copy**. The copy stays where it is. **One card for each copy, ever**, so at most 1,200.
- **Trying looks stays free** for everybody, on every artwork. Only the mint is locked.
- Collectible only, no commercial use. The NFT's details credit "SOL"; the card itself carries BEX's mark. BEX agreed (31 Dec 2026).
- Later: Six Paths cards, for who holds that Guardian's NFT, and COZMC Originals, for everybody (how many of each is open).

## How it works

`src/holo/HoloMint.tsx` (the panel), `src/lib/holoMint.ts` (its own checks), `netlify/cozmling/holo-mint.mjs` (the server), `src/holo/purchase.mjs` (the purchase), schema version 12.

1. The page sends the look. The server writes it down under its fingerprint; `/api/holo-image/<look>.png` and `/api/holo-video/<look>.mp4` draw it the first time they are asked
   (`holo-draw.mjs`: the Studio's own renderer), keep the files in Netlify Blobs, and never change them (`holo-media.mjs`).
2. The Zodiac sale's minting wallet makes the copy's card, once: the same asset whatever look is asked for later. It costs it 0.102 ALGO. 2 ALGO are always left for the sale.
3. The buyer signs three of a group of four transactions: they accept the card, pay, and send the copy to themself (which proves that they hold it). The server has signed the fourth, which
   sends the card. Algorand carries out all or nothing.
4. `/api/holo-meta/<serial>` describes a card from the moment it is made (wallets ask within seconds, and Pera remembers for a while that it found nothing), so it is made only once the buyer has
   confirmed the finished pictures. Once it is sold it names the look that was paid for, by the chain's word. Its picture and its video stand there with their SHA-256.

The files are served by this site. They can be pinned on IPFS later: the description can then name them there, and their fingerprints stay the same.

## Switches (c0zmc, production)

| Setting | Value |
|---|---|
| `VITE_COZMC_HOLO_MINT` | `1` shows the panel (at build time) |
| `COZMC_HOLO_MINT` | `1` switches the server on |
| `COZMC_HOLO_OPEN_FOR` | one wallet's address, or `everybody`. Without it nobody can mint |
| `COZMC_HOLO_PAUSED` | anything but `0` pauses it. At once: `scripts/starprint-pause.mjs on --holo` |
| `COZMC_HOLO_DAILY_CAP` | new cards a day (100) |

The network, the minting wallet and the manager are the Zodiac sale's settings. `npm run check:live -- --holo off|paused|open`; what it expects without that stands in the script (`HOLO`).

Tests: `tests/holo-mint.test.ts`, `holo-draw.test.ts`, `holo-mint.browser.mjs`, and with real blocks `holo-mint.localnet.ts`.

**From the first sold card on, never restore an older snapshot of the database** (as for the sale: `docs/zodiac-go-live.md`, step 2).
