# Starprint NFTs: review, costs and Mark's MainNet checklist

Every MainNet signature, funding action and switch belongs to Mark.

## Starprints on their own (Dec 21, 2026, branch `feature/starprints-front`)

**Dec 21, 2026:** Starprints stay on TestNet, minting on the preview as before. Live (MainNet) minting is in the works
and coming shortly: the TestNet mint panel says so. Until then Cozmlings are hidden on cozmc.live
(`COZMLINGS_ON_LIVE` in `src/config.ts`; README, "Cozmlings hidden on the live site"), and since Dec 24 its `#/cozmling`
addresses go on to the Starprints page. Bringing them back on cozmc.live is a separate step from switching MainNet minting on: both are Mark's.

For Becka and SOL (design and UX review): [docs/starprints-briefing.md](docs/starprints-briefing.md).

Starprints are now separate from Cozmlings, and have their own header tab (`#/starprints`). Cozmlings stay hidden on
cozmc.live while they're reworked (`COZMLINGS_ON_LIVE` in `src/config.ts`; `#/cozmling` goes on to Starprints there);
test sites and local work still show them. The rework is on the branch `feature/cozmling-rework`.
Hatched Cozmlings don't become Starprints and can no longer be minted: everyone starts fresh.

- **What a Starprint is:** a birth chart for a birthday the player chooses (theirs, a friend's, any day), with a
  birth time (or "I don't know the time") and a birthplace, cast from the real sky (`src/starprints/`).
  - With an unknown time the chart is cast for midday and leaves out the Rising sign, the Midheaven and the houses,
    which depend on the minute.
  - A Starprint never changes once made. Until it's minted, its owner can remove it.
- **Birthplaces:** searched in the player's browser, by town or postal code, worldwide: 1.8 million postal codes in
  125 countries and 238,000 towns of 500 people or more in every country, from GeoNames (CC BY 4.0, credited under
  the search). `scripts/build-geonames-places.mjs` turns GeoNames' files into `public/places/g1/` (about 13,600
  small files, 140 MB; one search fetches one or two). A postal code takes the time zone of the nearest town in
  its country. A full postcode finds the district GeoNames lists (the UK's SW1A 1AA finds SW1, Canada's K1A 0B1
  finds K1A). To refresh the data, follow the steps at the top of the script; if it must reach everyone at once,
  write it to a new folder (g2) and point `PLACES_ROOT` in `src/starprints/places.ts` at it.
- **Where it's kept:** the `starprints` table (migration `20261221000000_starprints.sql`, schema 9), up to 10 per
  wallet (`COZMC_STARPRINTS_PER_WALLET`). The server casts the chart itself; a chart sent by the page is ignored.
  API: `/api/starprints` (`netlify/functions/starprints.mts`, `netlify/cozmling/starprints.mjs`).
- **The NFT's picture** is the birth chart, drawn by the server as a 1000×1000 PNG at
  `/api/starprint-image/<serial>.png` (`netlify/functions/starprint-image.mts`, `src/starprints/image.tsx`). It
  shows the serial, the name if the player chose to include it, the chart wheel, the Sun, Moon and Rising signs,
  the element and the archetype. Never the birthday, time or birthplace.
- **Weekly Star Chart:** only for the wallet that holds the Starprint's NFT. The page checks the holding on chain
  (algonode), then shows the next seven days of the real sky read against the birth chart, in the player's time
  zone.
- **Switch:** `COZMC_STARPRINTS_ENABLED=1` on the live site lets players make and remove Starprints (off by
  default in production; on in previews unless set to `0`). Reading them needs only the wallet switch.
- **Tests:** `tests/starprints.test.ts` (casting, the service on real PostgreSQL, the picture),
  `tests/starprint-mint.test.ts` (minting Starprints, refusing Cozmlings) and `tests/starprints.browser.mjs` (the
  page in Chrome).

## Player card NFTs (Dec 24, 2026)

Players can mint their **player card** (My player card, in the header next to Gallery and under Arcade, `#/arcade/card`) as a one-of-one Algorand NFT, using the
same mint engine as Starprints (`netlify/cozmling/mint.mjs`, now shared by both; the card part is
`netlify/cozmling/card-mint.mjs`). Decided by Mark on 24 Dec 2026:

- **A snapshot, mintable again.** A card keeps changing; an NFT doesn't. Each mint freezes the card as it stands that
  moment: "Player Card #<serial>", unit `COZCARD`, its own serials (not shared with Starprints). A player can mint
  again later, after a new tier or best, and collect each edition. One card waits for its fee per wallet: pressing
  Mint again before paying re-takes that same card with the latest stats; once the payment is handed in, it's fixed.
- **One card a week per wallet** (the founder's call, 24 Dec 2026; Starprints have the same rule, counted separately). A wallet can start a new card only 7 days after
  its last paid one, per network; the server refuses earlier with `card_weekly` (429) and the time it may mint next
  (`nextMintAt`, also in the GET list), and the page's button says when, as does the card itself ("Next mint Dec 27"
  in its footer, where "ASA …" is otherwise; the time instead if it's today). The week runs from when the fee was handed
  in (a card's `created_at` is set then), however long ago the card was first taken. The check runs before the player
  is asked to pay, so a fee already paid is always honoured, never refused. No database change.
- **Everything the card shows** goes on it: the name on the card (NFD or short address), tier, holding, holder rank,
  burned, daily streak, each game's best (whatever games the card lists, so new games like Nightshift Salvage come
  along without a change here) and badges earned. The server checks the shape, that the tier is the one the holding
  gives, and that the rank fits the number of holders. **Browser-only numbers (badges, streak, "this browser" bests)
  are as the player's browser reports them and could be edited by a determined player;** the description says so,
  and marks each best as on-chain or this browser. Holding, rank and burns are what the page read from the chain: the
  Mint button waits until all of it has loaded. The server doesn't read the chain itself, so the NFT's description
  calls its stats a snapshot of the card, not independently verified.
- **Safe to retry.** One waiting card per wallet and network (two tabs can't start two). A fee payment that never
  lands is let go once its window closes, so the player can pay again; one still in its window is waited for, never
  paid twice. Names lose any character a picture can't hold, so an NFT's picture can't break.
- **The picture** is the card itself, tier art, foil and stats, drawn by the server from the snapshot
  (`src/cards/image.ts` → `/api/card-image/<serial>.png`). Description: `/api/card-meta/<serial>` (ARC-3).
- **The fee** is the same 0.01 ALGO as a Starprint: on TestNet a payment to the issuer, on MainNet the buy-and-burn
  group (`buildCardFeeGroup` in `src/lib/chain.ts`), note `cozmc:card:v1:fee:<mintRef>`. Then the player accepts the
  asset and the issuer sends it, exactly as for Starprints.
- **Off until switched on.** With `COZMC_CARD_MINT` unset, `/api/card-mint` answers "disabled" and the My player card page
  shows nothing new. Deploying `main` changes nothing for players until the switch is set.

Tests: `tests/card-mint.test.ts` (with `COZMLING_TEST_DATABASE_URL`, the full mint on real PostgreSQL) and
`tests/card-mint.browser.mjs` (the panel in Chrome).

### Switching player cards on at cozmc.live (Mark)

Production is already set up for the wallet sign-in. Then, on the live site (c0zmc) only:

1. Deploy `main` with this work (Netlify applies the new database migration, `20261224000000_player_cards.sql`, on
   deploy), outside **00:00–01:00 UTC**.
2. Optional, a rehearsal first: set only `COZMC_CARD_MINT=1` and it mints on **TestNet** (real wallet in TestNet mode,
   free TestNet ALGO). Or do the rehearsal on the Starprints test site (cozmc-preview), which keeps the live site untouched.
3. For MainNet, set `COZMC_CARD_MINT=1`, `COZMC_CARD_NETWORK=mainnet` and `COZMC_CARD_MAINNET=1`. The issuer and
   manager are the Starprints' (`COZMC_STARPRINT_ISSUER_MNEMONIC`, `COZMC_STARPRINT_MANAGER`) unless you set
   `COZMC_CARD_ISSUER_MNEMONIC` (secret) and `COZMC_CARD_MANAGER` for cards' own. The key may be Algorand's 25 words
   or a newer wallet's 24 (newer Pera accounts); 24 words also need the issuer's public address,
   `COZMC_CARD_ISSUER_ADDRESS` (or `COZMC_STARPRINT_ISSUER_ADDRESS`), and are used only if they give exactly that
   wallet. Pasted numbering, line breaks and capitals are fine. If something is wrong, `/api/card-mint` answers 503
   with a `reason` naming the check (`mint_setup_*`), never the key. Use a wallet of its own, never one whose
   phrase also opens another account. Fund the issuer: each card costs it 0.102 ALGO (0.1 held for each asset it
   created, plus two network fees).
4. Limits: `COZMC_CARD_DAILY_CAP` (default 50 a day across everyone), `COZMC_CARD_MONTHLY_BUDGET_ALGO` (none by
   default). The hourly low-balance alert covers card minting too.
5. Pause: `COZMC_CARD_PAUSED=1` (next deploy), or at once
   `DATABASE_URL=… node scripts/starprint-pause.mjs on --cards` (`off --cards` to resume). Starprints are unaffected.
6. Redeploy (Netlify settings take effect on the next deploy), then `npm run check:live` and mint one card yourself.

## What a player does

1. On the Starprints tab anyone can choose a moment and see its sky, with no wallet (since Dec 24, 2026). To keep it
   they connect and verify their wallet, then make the Starprint.
2. On the Starprint's page they open **Starprint NFT** and see the fee, what goes public, and an optional checkbox
   to include its name.
3. **Mint**: their wallet asks them to approve the **0.01 ALGO** fee.
   - TestNet: a 0.01 TestNet ALGO payment to the COZMC issuer.
   - MainNet: the same group as posting a score. The 0.01 ALGO is paid to the Pact Vault, swapped for COZMC,
     and every unit of that COZMC goes to the Bonfire. (A MainNet simulation on Nov 17 showed 0.01 ALGO
     buying and burning about 231.6 COZMC, with about 0.006 ALGO in network fees.)
4. The server checks the fee on chain, then mints one asset: supply 1, no decimals, unit STAR,
   "Starprint #N", no freeze or clawback, not frozen by default, and a manager that is a different account
   from the issuer.
5. **Receive in my wallet**: their wallet asks them to accept the asset (an opt-in), then the issuer sends it.
6. Holding it opens the **Weekly Star Chart**.

## What's public

On the asset and its metadata: the serial number, the Sun, Moon and Rising signs, element and archetype, the
picture of the birth chart, and the Starprint's name only if the player ticked the box. Never the birthplace,
birthday, birth time or anything about the player. A test checks this.

## Safeguards (all covered by tests on a real PostgreSQL database with a simulated Algorand node)

- **One asset per Starprint**: repeated requests, two at once, a lost answer from the node, a send that never
  arrived and a closed validity window all still give one asset. The signed transaction is saved before it is
  sent and re-sent within its window; a new one is only signed once Algorand's records, read past that window, show
  that the old one never confirmed. While they can't be read, the mint waits. The page asks for a paid mint or a
  transfer that was held up again by itself, until it has gone on.
- **The fee**: nothing is minted before a confirmed payment of at least 0.01 from that wallet, with that
  mint's note, to the right receiver. On MainNet the same group must also burn COZMC in the Bonfire. Each
  payment pays for one mint only.
- **Never paid twice** (Starprints and player cards alike): the page remembers a payment before it sends it. If the
  answer is lost, it sends the very same payment again, which Algorand takes once at most; and it asks the wallet for
  another only once the first can never arrive: its window has closed (about 47 minutes) and an indexer that has read
  past that window doesn't have it. While a wallet is open, the mint may be paid for from another tab or device: the
  server is asked once more before anything is sent, and two tabs do that one after the other. And while the server can't look for an earlier payment, it offers no
  price. When a phone doesn't answer for a minute, the page offers to start again: the server is asked first, and only the
  newest request to the wallet counts, so approving an older one later sends nothing.
- **Delivery**: only to the owning wallet, only after it opts in, and with a supply of 1 it can only ever be
  sent once.
- **Ownership and limits**: only the verified owner of a Starprint can mint it (a Starprint being minted can't be removed), with a daily cap
  (`COZMC_STARPRINT_DAILY_CAP`, default 20). A payment that was already made always gets its mint, even if
  the cap is reached in the meantime.
- **One Starprint a week per wallet** (the founder's call, 24 Dec 2026; the same rule as player cards, `weekly` in
  `netlify/cozmling/mint.mjs`): a wallet can start minting another only 7 days after its last paid one, counted from
  the payment, per network. Earlier, the server answers `starprint_weekly` (429) with `nextMintAt`, which the GET list
  carries too, and the mint panel on the Starprints page says when ("Next Starprint from Sun, Dec 27, 08:11 PM").
  The check also runs each time an unpaid Starprint is about to be offered for payment. A fee already paid is always
  honoured, so the one gap is a deliberate race: two Starprints both offered for payment (two tabs) and both paid
  before either is handed in. Saving a Starprint (keeping its chart) has no weekly limit, only minting it.
- **Keys**: the TestNet issuer key is made by the preview database and never leaves it. The MainNet issuer key
  is read only from the environment (a Netlify secret) and never written to the database (tested).
- **MainNet guard rails**:
  - MainNet runs only with `COZMC_STARPRINT_NETWORK=mainnet` **and** `COZMC_STARPRINT_MAINNET=1`.
  - It refuses to start without the issuer key and a separate manager address.
  - It refuses to mint from any address but https://cozmc.live (the site's address since 7 Dec 2026), because an asset's URL is fixed forever.
- **Scores are untouched**: posting a score builds exactly the same transactions as before. This was checked
  against MainNet by simulation, and Starprint fee notes (`cozmc:starprint:v1:fee:`) can never count as scores.

## Costs on MainNet

| Who | What | Amount |
|---|---|---|
| Player | Mint fee (buys and burns COZMC) | 0.01 ALGO |
| Player | Network fees for the fee group | about 0.006 ALGO |
| Player | Accepting the asset (opt-in) | 0.001 ALGO fee, plus 0.1 ALGO held in their balance while they keep it |
| COZMC issuer | Creating the asset | 0.001 ALGO fee |
| COZMC issuer | Minimum balance for each asset it created | 0.1 ALGO, locked for as long as the asset exists |
| COZMC issuer | Sending it to the player | 0.001 ALGO fee |

- **COZMC pays about 0.102 ALGO per Starprint**: 0.1 of it locked, 0.002 spent. The 0.01 fee is burned, so it
  doesn't come back to COZMC.
- That's about 102 ALGO per 1,000 Starprints, and at most about 2.04 ALGO a day at a cap of 20.

## Mark's MainNet checklist

Prerequisites, before any MainNet switch:

1. **Set up production** (see "Production on cozmc.live" below). Done: wallet sign-in and player cards run on
   cozmc.live. The hatch decided by the server (launch plan section 1) was written for Cozmling eggs. Cozmlings are
   no longer minted (the mint refuses them), and the server casts each Starprint's chart when the Starprint is
   made, so Mark to confirm it no longer applies.
2. **Do a full TestNet rehearsal with a real wallet.** Use Pera or Lute in TestNet mode and run mint, receive
   and the explorer check on the preview (cozmc-preview, with its own database), not on cozmc.live (see "Steps to
   go live", step 5). The site's wallet setup is MainNet-only, so this is the check that signing a TestNet payment
   works on a phone.
3. **Make these decisions:**
   - the metadata host: today it is cozmc.live/api/starprint-meta/N, written into each asset for good (an asset's
     URL can't change), so cozmc.live must keep serving it for as long as the NFTs exist. The launch plan
     suggests ARC-19 with IPFS on two providers, which removes that tie but needs provider keys and code work;
   - the final artwork: the picture is the birth chart the server draws (`/api/starprint-image/<serial>.png`).
     Reviewing it is Becka's first task (`docs/starprints-briefing.md`, section 2);
   - the Genesis edition policy, terms and the public page. Nothing is written for them yet. Serial numbers come
     from one sequence shared by TestNet and MainNet, and a Starprint takes its number when the player first
     presses Mint, whether or not they pay, so the numbers minted can have gaps.

When those are done:

1. Create a **new issuer account** for Starprints only, and a **separate cold account** as the manager, kept
   offline. Use a wallet whose recovery phrase opens no other account. Fund the issuer with about 2 ALGO to start
   (see "How the launch runs").
2. **Check the player cards' settings first.** Player cards use the Starprint issuer settings unless they have
   their own (`netlify/cozmling/mint-runtime.mjs`). If `COZMC_CARD_ISSUER_MNEMONIC` isn't among the live site's
   settings, the live cards run on `COZMC_STARPRINT_ISSUER_MNEMONIC`, `COZMC_STARPRINT_MANAGER` and
   `COZMC_STARPRINT_ISSUER_ADDRESS`. Copy those values into `COZMC_CARD_ISSUER_MNEMONIC` (secret),
   `COZMC_CARD_MANAGER` and `COZMC_CARD_ISSUER_ADDRESS` before changing them, or the new Starprint issuer takes
   over player cards too.
3. In Netlify, on the **production** site only, set:
   - `COZMC_STARPRINT_ISSUER_MNEMONIC`: the issuer's recovery phrase, marked **secret**, Functions scope.
     Only Mark enters this; Claude never sees it.
   - `COZMC_STARPRINT_ISSUER_ADDRESS`: the issuer's address. Needed with a 24-word key (newer Pera accounts);
     with a 25-word key it's optional and, when set, checked.
   - `COZMC_STARPRINT_MANAGER`: the cold manager address.
   - `COZMC_STARPRINT_MINT=1`, `COZMC_STARPRINT_NETWORK=mainnet`, `COZMC_STARPRINT_MAINNET=1`.
   - `COZMC_STARPRINTS_ENABLED=1`, if keeping Starprints isn't on yet (only a kept Starprint can be minted), and
     `COZMC_STARPRINT_DAILY_CAP=1` to start.
   - No build flag. `VITE_COZMC_STARPRINT_MINT=1` only adds the mint panel to the Cozmling pages, which the live
     site leaves out while Cozmlings are hidden. The Starprints tab's panel, on each kept Starprint's page,
     follows the server's settings.
4. Deploy outside **00:00–01:00 UTC** (the daily prize payout). Change switches and the cap outside that hour
   too. If a setting is wrong, `/api/starprint-mint` answers 503 with a `reason` naming the check
   (`mint_setup_*`), never the key.

## How many Starprints a player can have (decided Nov 17, 2026)

- Each wallet can have up to **10 Starprints**, on TestNet and MainNet. Mystery eggs from events are separate.
- The server enforces this under a per-wallet lock: even 12 adoptions sent at once make exactly 10 (tested on
  a real database).
- `COZMC_STARPRINTS_PER_WALLET` can change it (1–100); without it, the cap is 10.
- The Star Loft shows **Create a new Starprint** with how many of the 10 are used.
- Each one can be minted, so one wallet can cost COZMC at most about 1 ALGO (10 × 0.102). The daily mint cap
  still limits the total across everyone.

## How the launch runs (decided Nov 17, 2026)

The fee stays **0.01 ALGO, all of it burned**. COZMC covers about 0.102 ALGO per Starprint as a launch cost,
and the daily cap is the budget limit.

1. **Cap of 1, then 20.**
   - Set `COZMC_STARPRINT_DAILY_CAP=1`, fund the issuer with about **2 ALGO**, and mint the first Starprint
     yourself from your own wallet.
   - Check it on the explorer: the asset (supply 1, STAR, your manager address, no freeze or clawback), the
     0.01 ALGO fee, the COZMC burned in the Bonfire, and the Starprint arriving in your wallet.
   - If all of that is right, set `COZMC_STARPRINT_DAILY_CAP=20`.
2. **Top up in small amounts as it's used.**
   - Check the minting account with the read-only report (it signs and sends nothing):

     ```
     node scripts/starprint-report.mjs --issuer <ISSUER ADDRESS>
     ```

   - It shows the Starprints minted and delivered, the ALGO locked and spendable, the COZMC burned by fees,
     the last 7 days' pace, and how long the balance lasts.
   - When spendable ALGO drops below **2**, it says to top up, by about a week's worth at the current pace
     (at least 2 ALGO). At the full cap of 20 a day, that's about 15 ALGO a week.
   - A small balance also limits what could be lost if the issuer key were ever exposed.
3. **Review after 30 days.**
   - Run the report with `--since <launch date>` for the month's numbers.
   - If the cost is too high, switch to **splitting the fee**: send about 0.102 ALGO of each fee to the minting
     account and burn the rest, which needs a higher fee (about 0.11 ALGO or more). Changing the fee doesn't
     affect anyone who already minted.

To switch MainNet off again, unset `COZMC_STARPRINT_MAINNET` (it falls back to TestNet) or
`COZMC_STARPRINT_MINT` (everything off).

## Known limits

- A player who pays for the same mint on two devices within seconds of each other can still pay twice (one asset is made):
  the server only learns of the first payment once it is on Algorand. Two tabs of one browser take turns, so they can't.
- While the indexer doesn't answer, or is more than about a minute behind, nobody can start to pay for a mint.
- The asset's metadata lives at a cozmc.live address (no MainNet Starprint was minted at cozmc.us). If that address ever changes, older Starprints keep
  pointing at the old one (ARC-19 would fix this).
- The asset's name is "Starprint #N" and the unit name is STAR. Both fit Algorand's limits (32 and 8 bytes).

## Production on cozmc.live (built Nov 17, 2026 for cozmc.us, moved 7 Dec 2026; everything off until Mark sets it)

The account, game and minting can now run on cozmc.live, but only when **every** production setting below is in
place on the live site. Without them, the live site behaves exactly as today. This was checked: the regular build
contains none of the new code, the existing site test passes on it, and with the settings missing every account,
game and mint route answers "disabled".

### Settings (Netlify, live site only)

| Setting | Value | Notes |
|---|---|---|
| `COZMC_ACCOUNT_ENABLED` | `1` | **Wallet switch**: wallet sign-in and reading saved Starprints. |
| `COZMC_PRODUCTION` | `1` | Allows production at all. |
| `COZMC_PRODUCTION_SITE_ID` | the live site's ID | Settings copied to another site do nothing. |
| `COZMC_ACCOUNT_ORIGIN` | `https://cozmc.live` (set 7 Dec 2026) | `https://cozmc.us` is also accepted, for a rollback; anything else refuses to start. MainNet minting needs `https://cozmc.live`. |
| (database) | **nothing to set** | cozmc.us uses its own **Netlify Database**, which Netlify has already created for the live site (separate from the preview's) and connects automatically (`NETLIFY_DB_URL`). On first use it is bound to cozmc.us, so no other site can use it. Set `DATABASE_URL` only to use an outside PostgreSQL instead. |
| `COZMC_ACCOUNT_SESSION_SECRET` | 32 random bytes, base64url (secret) | Signs sign-in sessions. Required in production. |
| `COZMC_STARPRINTS_ENABLED` | `1` to turn on | **Starprints switch**: making and removing Starprints. Off: they can still be read and minted. |
| `COZMC_GAME_ENABLED` | `1` to turn on | **Game switch** (Cozmlings): adoption, saves and the Grove. Not needed for Starprints. |
| `COZMC_STARPRINT_MINT` | `1` to turn on | **Mint switch**: TestNet unless the two MainNet settings are also set. |
| `COZMC_STARPRINT_DAILY_CAP` | `1`, then `20` | Mints a day across everyone. |
| `COZMC_STARPRINT_MONTHLY_BUDGET_ALGO` | for example `60` | Refuses a new mint that would take the month past this (0.102 ALGO each). |
| `COZMC_STARPRINT_LOW_BALANCE_ALGO` | `2` | The level for the low-balance alert. |
| `COZMC_ALERT_WEBHOOK_URL` | optional (secret) | A private Discord channel webhook for the hourly low-balance alert. |
| `COZMC_STARPRINTS_PER_WALLET` | leave unset (10) | Starprints per wallet. |
| `COZMC_EGG_MINIMUM_MINUTES` | your choice, for example `1440` (a day) | **Required to hatch in production.** How long a new egg waits before it can hatch, by the server's clock. Until it's set, eggs can be adopted but not hatched. Previews use 1 minute and say so. cozmc.us is set to 1 (Mark, Nov 30, 2026). |
| Build flags | `VITE_COZMLING_V2=1`, `VITE_COZMLING_WALLET_ACCOUNT=1`, `VITE_COZMC_STARPRINT_MINT=1` | The player-facing parts. Never set `VITE_COZMLING_DEV` on the live site. While `COZMLINGS_ON_LIVE` in `src/config.ts` is false, the live site's builds leave Cozmlings out whatever these say (no Netlify setting does it: `vite.config.ts` knows the live site by `SITE_ID`). |

To make the session secret:

```
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

### Hatching is decided by the server

For Starprints saved to a wallet:
- The server records when each egg may hatch at adoption, by its own clock (`COZMC_EGG_MINIMUM_MINUTES` later).
- Only the server hatches an egg, at its own time, casting the Star Chart itself, and it saves the hatch time once.
- Several devices asking at the same moment get the same hatch.
- A save can't hatch an egg or change its hatch time, Star Chart or Starprint.
- Pressing Hatch too early tells the player when it can hatch.

Starprints kept only in a browser still hatch in the browser; they can't be minted.

### Safety built in

- **Database changes only through deploys.** Table changes are migration files in `netlify/database/migrations/`.
  Netlify applies them on each deploy *before* publishing, and a failed migration stops that deploy from going
  live. The live site never changes its own tables, and stops with `database_not_migrated` if they're behind.
- **A snapshot on every publish.** Netlify snapshots the live database each time a deploy is published.
- **The minting account is checked before the player pays.** A mint is refused, and nothing is charged, if the
  issuer can't afford it (`issuer_low`), or if the daily cap or monthly budget would be passed.
- **Hourly low-balance alert.** It writes to the function logs, and to the webhook if one is set. It only reads.

### Steps to go live (outside 00:00–01:00 UTC)

0. **Cozmlings can stay hidden** (since Dec 21, 2026). Starprints have their own tab now, and each kept Starprint's
   page there has the mint panel, so minting doesn't need the Cozmling pages. Bringing them back
   (`COZMLINGS_ON_LIVE = true` in `src/config.ts`) is Mark's separate call; CLAUDE.md ties it to live minting being
   ready.
1. ✅ **The database is ready.** cozmc.us already has its own Netlify Database. The next live deploy applies the
   account tables to it (`20261118000000_cozmc_accounts.sql`) before publishing, with every switch still off.
   Nothing to run.
2. **Before each switch change, take a snapshot** in Netlify (Data & Storage → Database → Snapshots). Netlify also
   takes one automatically on every publish.
3. ✅ **Set the production settings with the game and mint switches off**, and deploy. Check that the site works and
   that wallet sign-in works. (Done: wallet sign-in and player cards run on cozmc.live.)
4. **Turn Starprints on**: set `COZMC_STARPRINTS_ENABLED=1`, redeploy (the deploy applies schema 9), then make a
   Starprint with your own wallet. Still off on 25 Dec 2026: the live site answers `starprints_off`.
5. **Turn minting on, on TestNet first**: set `COZMC_STARPRINT_MINT=1` and run a TestNet mint on the live site. Or
   skip this step once the rehearsal on cozmc-preview has passed. While it's on, every player on cozmc.live mints on
   TestNet, and each TestNet mint takes a serial number from the same sequence as MainNet's, so the first MainNet
   Starprint would no longer be #1.
6. **MainNet**: follow "Mark's MainNet checklist" and "How the launch runs" above. Cap of 1, your own first mint,
   then 20.

### Pause

- **Instantly, with no redeploy** (Mark runs this himself; Claude never connects to the live database). Get the
  connection string with `netlify database status --show-credentials` (Team Owners and Developers only), and
  keep it out of chat, files and commits:

  ```
  DATABASE_URL=… node scripts/starprint-pause.mjs on      # pause minting
  DATABASE_URL=… node scripts/starprint-pause.mjs status
  DATABASE_URL=… node scripts/starprint-pause.mjs off     # resume
  ```

  While paused, nothing new is started, signed or sent. Anything queued or already paid for is kept and carries
  on when minting resumes. Starprint descriptions and the rest of the site keep working.
- **With a redeploy:** set `COZMC_STARPRINT_PAUSED=1`. Or turn a whole part off: `COZMC_STARPRINT_MINT`, then
  `COZMC_STARPRINTS_ENABLED`, then `COZMC_ACCOUNT_ENABLED` (everything account-related off; the site works as today).
- Keep `COZMC_ACCOUNT_ENABLED` on once Starprints exist. Their descriptions are served by the site, so turning
  it off hides them until it's back on. IPFS metadata (ARC-19) would remove this dependency.

### Roll back

- **The site:** in Netlify's Deploys list, publish the previous deploy. It's instant.
- **Database changes are additive** (new tables, columns and wider checks), so the previous code runs on the
  migrated database and no database rollback is needed. There's one exception: deploys from before the
  10-per-wallet change relied on a database rule that has since been removed, so they wouldn't enforce any
  per-wallet limit. Production starts on the new code, so this only matters if the live site were rolled back
  past it.
- **Data:** if data itself goes wrong, pause minting and turn the game off first. Restoring a Netlify snapshot
  replaces the live database with that moment's copy. That's destructive and Mark's decision each time, not a
  routine rollback.
  - Anything written after the snapshot is lost.
  - On-chain assets are not undone.
  - Compare `scripts/starprint-report.mjs` with the restored mint records before turning minting back on.
- **An outside PostgreSQL instead of Netlify's** (only if `DATABASE_URL` is set): `scripts/db-migrate.mjs` and
  `scripts/db-backup.sh` do the same jobs by hand. Both were tested on PostgreSQL 16: dry run, apply, a backup,
  then a restore that brought back the backed-up contents; restoring refuses to run without `--confirm`.
