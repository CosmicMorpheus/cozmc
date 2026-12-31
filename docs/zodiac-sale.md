# The Zodiac sale: how it works, and what page and server promise each other

Mark's decisions of 31 Dec 2026, and how they are built. How it opens: `docs/zodiac-go-live.md`.

## The sale in short

- Twelve artworks, **100 numbered copies of each**. Each copy is an NFT of its own, "Zodiac Aries #7": one of one, unit `ZODIAC`.
- **20 ALGO a copy**, all of it to the team's wallet. No exchange, no burn, no phases.
- **One copy of each sign per wallet**: what a wallet has bought counts, whatever it has done with it since.
- **The NFTs credit "SOL"** as the artist; the site says "Art by BEX", and the page tells buyers both. A copy is a collectible: the artwork's copyright stays with the artist.
- All terms stand in one file, `netlify/cozmling/zodiac-sale.json`, which page and server both read: `supply`, `algo`, `payTo`, `issuer` (the
  minting wallet on MainNet), `credit`, `approved`. On MainNet nothing is sold while `approved` isn't true or the minting wallet is another one.
- A copy is made before it is offered, by its own minting wallet, with the engine that mints Starprints and player cards (`mint.mjs`). One that
  isn't bought waits there and is the next one offered of its sign, so no number is lost.

## A purchase

One group of three transactions, which Algorand carries out whole or not at all (`src/zodiac/purchase.mjs`, used by page and server):

| | Who | What | Note |
|---|---|---|---|
| 1 | buyer | accepts the copy (a transfer of 0 of it to themself) | |
| 2 | buyer | pays 20 ALGO to the team's wallet | `cozmc:zodiac:v1:pay:<ref>` |
| 3 | minting wallet | sends the copy to the buyer | `cozmc:zodiac:v1:sale:<ref>` |

The server signs the third before the buyer signs anything. It is worth nothing without the other two. So **nobody can pay and get nothing, nobody can pay
twice for a copy** (it leaves the minting wallet once), and nothing ever has to be paid back.

An offer is one copy for one wallet, good for 200 rounds (about 9 minutes). It is written down before anybody hears of it. What has become of it, only the chain says.

**An offer reserves nothing: whoever pays first for a copy has it.** Every other group with that copy then fails whole, and nobody else pays. Each wallet is offered a copy of its own as long as there
is one, but never more than 40 of a sign, or about 100 of all signs, wait for their buyers at a time (`MOST_WAITING`). After that, for the last ones, and when the minting wallet has too little for a new one, the next wallet is
offered one of those as well, the one that was chosen longest ago. So nobody can keep copies from others by asking and not paying. Nor can anybody take a sign off sale that way: from a sign's second waiting
copy on, the minting wallet keeps enough for one copy of every other sign that has none. A buyer whose copy went to somebody else is offered the next one at once.

## The endpoint: `/api/zodiac-mint`

`GET`, for anyone:

```
{ network: 'mainnet' | 'testnet', issuer, payTo, algoMicro, supply,
  paused, closed: null | 'not_open' | 'sold_out',
  sold: { aries: 3, … all twelve … },            what the chain has confirmed, nothing else
  signedIn,                                       is this request's wallet session still good?
  mine: [Copy, …] }                               what this wallet has bought here, the newest first ([] without a session)
Copy = { serial, name, sign, title, copy, supply, assetId, at, payTxid, sendTxid }
```

`POST { sign, quantum }` (verified wallet) gives `{ offer: Offer }`, or `{ making: { serial, name } }` while the copy is still being made: the page then asks
again every three seconds. quantum: the wallet signs with Falcon-1024 (three times the network fee). Asking pays nothing.

```
Offer = { ref, status: 'open', serial, name, sign, title, copy, supply, assetId, network,
  issuer, payTo, algoMicro, fee, minFee, firstValid, lastValid, genesisId, genesisHash (base64),
  signed (base64: the third transaction), payTxid, sendTxid }
```

`POST { ref }` gives `{ offer }` with what has become of it: the same fields up to `network`, `lastValid`, `payTxid`, `sendTxid`, and `status` `open`, `sold` or `over`. `taken: true` beside `open`: somebody else has bought the copy.

Refusals `{ error, … }`: `sign_unknown` 400 · `wallet_required` 401 · `not_enough_funds` 402 · `own_wallet` 403 (the minting wallet, and the team's) · `disabled`, `offer_missing` 404 ·
`already_yours` 409 · `sold_out` 409 (this sign) · `not_open` 409 · `daily_cap_reached` 429 (only what is sold counts) · `issuer_low`,
`paused`, `temporarily_unavailable` 503.

`GET /api/zodiac-meta/<serial>`: a copy's details (ARC-3), as Mark approved them.

## What the page does by itself

It builds all three transactions from what it knows on its own (the terms file, the chosen sign, the wallet), and compares them by id with the server's. So a wrong
or a lying answer can't get a wallet to sign anything but this one purchase. It looks at the asset on the chain (one of one, made by the minting wallet, the right name and address,
no freeze, no clawback), lets the node try the whole group, and keeps a record in the browser before it sends. If somebody else was faster, it says so, says that nothing was paid, and shows the next copy:
the buyer looks at it and confirms anew.

## Switches (Netlify, c0zmc)

| Setting | What it does |
|---|---|
| `VITE_COZMC_ZODIAC_MINT=1` | the build has the page |
| `COZMC_ZODIAC_MINT=1` | the server answers |
| `COZMC_ZODIAC_NETWORK=mainnet` and `COZMC_ZODIAC_MAINNET=1` | MainNet; otherwise TestNet |
| `COZMC_ZODIAC_ISSUER_ADDRESS`, `COZMC_ZODIAC_ISSUER_MNEMONIC` (secret, entered by Mark only), `COZMC_ZODIAC_MANAGER` | the minting wallet, and who manages the NFTs (`32QP…AAP56M`) |
| `COZMC_ZODIAC_OPEN_FOR` | whom it is open for: `everybody`, or one wallet's address (for Mark's first purchase). Without it, or with a slip in it, it is open for nobody |
| `COZMC_ZODIAC_PAUSED=1` | nothing new is offered (any word but `0` pauses). At once: `node scripts/starprint-pause.mjs on --zodiac` |
| `COZMC_ZODIAC_DAILY_CAP` | the most copies a day (200 if it isn't set) |

**Once a copy is sold, stop by pausing**, never by switching the sale off or by publishing an older deploy: the copies' details and pictures come from this site.

## What looks after it

`netlify/functions/starprint-watch.mts` runs every half hour: it writes down what has become of the offers that are out (a purchase whose page was closed counts by then), and once an hour it says in the function
logs, and in the alert channel if there is one (`COZMC_ALERT_WEBHOOK_URL`), when the minting wallet has less than 5 ALGO (about 50 copies; `COZMC_ZODIAC_LOW_BALANCE_ALGO`) or the public node doesn't answer the site.

Each copy costs the minting wallet 0.102 ALGO, of which 0.1 stays locked in it: 20.4 ALGO for a day of 200 copies, 122.4 for all 1,200. No sale refills it. When it is empty no new copies are made ("waiting for a top-up"); those that wait can still be bought.
