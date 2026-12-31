# Opening the Zodiac sale on cozmc.live, step by step

For whoever carries it out. Mark decides every step; one yes covers one step. How the sale works and every setting: `docs/zodiac-sale.md`. What holds for
every deploy: CLAUDE.md.

## Before the first step

What only Mark can do:

- [x] **A minting wallet of its own**, used for nothing else: `R2OM4YWUGXVNNPE5NSNULJ3GKMWAFUUC4JVS5BBLVZ2C5VKLIZL5IUYS6U` (31 Dec 2026). It is an ordinary account in a Pera wallet of its own, with 24 words that Pera made new for it: never add another account to that wallet. It replaces `TRQK…R2DA`, a Quantum account. (An account added to a Universal
      Wallet shares that wallet's 24 words, and these words go into Netlify; and the server can't sign for a Quantum account.)
- [ ] Its words on Netlify, entered by Mark alone: c0zmc, `COZMC_ZODIAC_ISSUER_MNEMONIC`, as a secret, for production, with the scope **Functions** (31 Dec 2026; whether they are read right shows in step 3).
      Never in a chat, a file or this repository (`docs/minting-notes.md`, "Pasting the passphrase").
- [x] **The twelve pictures on IPFS** (31 Dec 2026): Mark uploaded the files of `public/nft/zodiac/` to Pinata. Their addresses stand in `netlify/cozmling/zodiac-ipfs.json`; until all twelve were there,
      MainNet would have sold nothing. `node scripts/zodiac-cids.mjs check` says that each belongs to its picture: it is worked out from the files themselves, so a mix-up can't get into an NFT.
      They must stay on Mark's Pinata account, as public files.
- [ ] **25 ALGO** to the minting wallet, once step 3 has shown that its words are read right. They make about 240 copies (0.102 ALGO each), more than the 200 that can be sold in a day. All 1,200 take 122.4 ALGO.
      No sale refills it, for the 20 ALGO go to the team's wallet: somebody has to look at it, or be told (step 4).

What is done here:

- [x] The minting wallet's address stands in `netlify/cozmling/zodiac-sale.json` (`issuer`): the page takes no copy made by any other wallet, and the server sells nothing on MainNet
      while the two differ.
- [ ] All tests pass on that commit: `npm test` with `COZMLING_TEST_DATABASE_URL`, `npm run test:browser`, the purchase on a private network (`tests/zodiac-sale.localnet.ts`), and the demonstration
      (`docs/zodiac-demo.md`).
- [ ] No other session deploys or merges until step 4 is done.

## 1. The code goes into `main`

The code goes into `main` as one commit. With it the code of the sale and its price are public.

## 2. A deploy with everything still off

- [ ] A snapshot of the database first (Netlify, c0zmc, Data & Storage, Database, Snapshots): this deploy takes it one step further, from version 10 to 11.
- [ ] Deploy `main` to c0zmc as CLAUDE.md says, with no new setting. Not between 00:00 and 01:00 UTC. Then `npm run check:live`.
- [ ] By hand: the gallery and the Holo Studio are as before; a Starprint and a player card up to the wallet's question, then cancel.

**Way back:** publish the deploy before it. The older code runs on the new tables. This way back ends with the first copy that is sold.

**From the first copy made on, never put back an older snapshot of the database,** not even for another reason. The sale would forget the copies that are on the chain, make the same numbers again as other
NFTs, and sell them to somebody else. If it ever has to be: pause the sale first, and write back what the chain has before it goes on (the note of each copy's creation names its sign and number, its asset URL names its serial, which decides what the NFT shows, and the counter of serials must go on after the highest one).

## 3. Open for Mark's wallet alone

**Everybody sees it from here on:** the menu has "Zodiac editions", each Zodiac artwork in the gallery has "Buy a copy · 20 ALGO", and the page shows the price. For everybody but that one wallet it says that
the sale isn't open right now. So this step and the next belong close together.

New settings on c0zmc, for production. Only the words are secret: a "secret" whose value stands in the code, such as `mainnet`, stops the build.

| Setting | Value |
|---|---|
| `VITE_COZMC_ZODIAC_MINT` | `1` |
| `COZMC_ZODIAC_MINT` | `1` |
| `COZMC_ZODIAC_NETWORK` | `mainnet` |
| `COZMC_ZODIAC_MAINNET` | `1` |
| `COZMC_ZODIAC_ISSUER_ADDRESS` | `R2OM4YWUGXVNNPE5NSNULJ3GKMWAFUUC4JVS5BBLVZ2C5VKLIZL5IUYS6U` |
| `COZMC_ZODIAC_MANAGER` | `32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M` |
| `COZMC_ZODIAC_OPEN_FOR` | the address of the wallet that Mark buys the first copy with: **not** the team's `32QP…AAP56M`, which can't buy (the 20 ALGO would go to itself) |

- [ ] Deploy `main` again (settings count only from the next deploy), then `npm run check:live -- --sale paused`. For everybody but that wallet the sale says that it's paused.
      If https://cozmc.live/api/zodiac-mint answers 503 with a `reason`, a setting is wrong: `docs/minting-notes.md`, "The reason codes". `mint_setup_no_issuer_key`: the words aren't there, or their scope
      lacks Functions. `mint_setup_issuer_key_not_this_address`: they are another wallet's. If it answers with `closed: 'not_open'`, the minting wallet or the manager isn't the one in `zodiac-sale.json`.
- [ ] Mark sends the 25 ALGO.
- [ ] Mark buys the first copy. **What the wallet is asked:** once, for one group of three transactions, of which it signs the first two:
  1. the asset "Zodiac Aries #1" is added to the wallet, amount 0;
  2. 20 ALGO to the team's wallet, `32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M`;
  3. 1 Zodiac Aries #1 comes from the minting wallet (signed already).

  Each of the first two costs 0.001 ALGO (0.003 with a quantum account).
- [ ] On the explorer: the three stand in one group. The asset: ZODIAC, total 1, no decimals, creator the minting wallet, manager `32QP…AAP56M`, no freeze, no clawback, its address
      `https://cozmc.live/api/zodiac-meta/1#arc3`. In Pera the picture and the traits show. The team's wallet has 20 ALGO more.

## 4. Open for everybody

- [ ] If Mark wants to be told when the minting wallet runs low: the address of a private Discord channel's webhook as `COZMC_ALERT_WEBHOOK_URL` (a secret, entered by Mark, scope Functions). Without it the
      warning stands only in the site's function logs, and somebody has to look at the wallet every day.
- [ ] Mark's yes. Set `COZMC_ZODIAC_OPEN_FOR` to `everybody`, and `SALE` to `'open'` in `scripts/check-live.mjs` (so that every later deploy is checked for the sale), deploy `main` again,
      then `npm run check:live -- --sale open`. Somebody watches the first sales and Discord on that day.
- [ ] Deploys, commit, times and settings go into PLAN.md.

**If anything is wrong:** pause at once with `DATABASE_URL=… node scripts/starprint-pause.mjs on --zodiac`, or set `COZMC_ZODIAC_PAUSED=1` and deploy. Then look, then decide. A sale that went
through can't be undone, and nobody has paid without having the copy.
