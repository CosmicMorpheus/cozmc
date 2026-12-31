# Slingshot: the TestNet trial

The last check before Slingshot takes real COZMC: real wallets playing a real house contract on
Algorand TestNet, where nothing has value. It follows step 1 of "Opening it" in `SLINGSHOT.md`.

## What it has to prove

The contract has been tested on a local network (47 tests). What only TestNet and real wallets can show:

1. **Each wallet signs a launch.** A launch asks the wallet to sign two groups in one request: the bet,
   and the transaction that collects the result. Pera, Defly, Lute and Exodus have never been asked to.
   If a wallet signs only the first, the launch must still finish (the keeper or the Collect button).
2. **Pera quantum (Falcon) accounts can play.** Their transactions cost 3 minimum fees. Slingshot builds
   its fees the site's usual way (`src/lib/pq.ts`), but it has never been tried with one.
3. **The real beacon decides launches.** TestNet's beacon is app 600011887, the same program as
   MainNet's. Checked 20 Dec 2026: it was posting, its last value 8 rounds behind the chain.
4. **The keeper settles abandoned launches** from a real Netlify scheduled function.
5. **The house controls work from the admin's own wallet**: pause, resume, withdraw, limits, burn share,
   closing an expired launch.
6. **The books balance**: what the house holds afterwards equals the bankroll plus stakes, minus payouts,
   burns and withdrawals.

## What was built for it

Built 20 Dec 2026 on `claude/adoring-pascal-4w6dvn`. The live build is unchanged: built without the settings
below it contains none of the TestNet code, and `npm run check:live` now fails if the live site's wallets
are ever on TestNet.

- **A TestNet setting for Slingshot** (`src/slingshot/config.ts`). A site built with
  `VITE_SLINGSHOT_NETWORK=testnet` points Slingshot at TestNet's node, its beacon (app 600011887) and
  Lora's TestNet explorer, and plays the house and token named by `VITE_SLINGSHOT_APP_ID` and
  `VITE_SLINGSHOT_ASSET_ID`. Until both are set the page says "Fuelling up".
- **Wallets on TestNet in that build only** (`src/lib/wallets.ts`): Pera and Defly connect with TestNet's
  chain id (416002), and the wallet library's network is TestNet.
- **A TestNet banner** on the Slingshot page, "TestNet" on its Arcade card, and the Haystack link replaced
  by "ask the trial's organiser for test COZMC".
- **The keeper** (`netlify/functions/slingshot-keeper.mts`) reads the same three settings and settles the
  test house, and labels its alerts "(TestNet)".
- **`npm run slingshot:testnet`** (`scripts/slingshot/testnet.ts`): `account` makes a new account, `token`
  makes the test token, `send` sends test tokens to the house or a tester. Like the deploy script, it
  prints what it would do and sends nothing without `--yes`.

On the trial site the rest of COZMC's wallet features (burns, posting scores, Cozmling sign-in) are on
TestNet too. Testers should use only Slingshot there.

### The trial site's Netlify settings

| Setting | Value |
|---|---|
| `VITE_SLINGSHOT_NETWORK` | `testnet` |
| `VITE_SLINGSHOT_APP_ID` | the test house's app id, from the deploy |
| `VITE_SLINGSHOT_ASSET_ID` | the test token's asset id |
| `SLINGSHOT_KEEPER_MNEMONIC` | the keeper account's 25 words (mark it secret) |

## Where it runs

**A new Netlify project, `cozmc-slingshot-preview`**, at https://cozmc-slingshot-preview.netlify.app.

Using `cozmc-preview` instead would replace the Starprints test site, because an upload replaces the whole
site, and its database and settings are Starprints'. Six Paths has its own test site for the same reason.
For me to check the new site from here, its address must be added to this environment's allowed hosts.

## Accounts

All on TestNet, all free. The TestNet faucet is https://bank.testnet.algorand.network/ (it needs a
browser, so it's a job for you).

| Account | Who holds it | Needs | Used for |
|---|---|---|---|
| Deployer | a new account, made for the trial | 5 TestNet ALGO | creates the token and the house, then hands the house to you |
| House admin | **your own wallet** (the same address works on TestNet) | 1 TestNet ALGO | House controls |
| Keeper | a new account, its 25 words a secret on the test site | 5 TestNet ALGO | settling abandoned launches |
| Testers | each tester's wallet | 1 TestNet ALGO each, then test tokens | playing |

Deploy with `--admin <your address>` so the house controls are tested from your real wallet, as on
MainNet. Fund the house with **25M test tokens**, the bankroll planned for MainNet, so the limits are the
real ones: 250K at 2×, 100K at 5×, 50K at 10×, 5K at 100×.

## Order of work

1. **Build:** done (above).
2. **Accounts:** `npm run slingshot:testnet -- account`, twice: the deployer and the keeper. You fund them from
   the faucet.
3. **Token and house:** `npm run slingshot:testnet -- token --yes`; then run `npm run slingshot:deploy -- --network testnet --asset <id>
   --admin <your address>` without `--yes` and read what it prints; then with `--yes`. Check the admin it
   prints is your address, then send the house 25M test tokens with
   `npm run slingshot:testnet -- send --asset <id> --to <house address> --amount 25000000 --yes`.
4. **Test site:** create `cozmc-slingshot-preview`, set its Netlify settings (table above), deploy the
   branch to it. Only that project; never c0zmc.
5. **Play** through the checklist below, and fix what turns up.
6. **Report:** what each wallet did, any fixes, and whether the books balanced. Then decide on MainNet.

## The checklist

Each wallet: **Pera** on a phone, **Pera** with a quantum account, **Defly** on a phone, **Lute** on a
computer, **Exodus**. For each, note whether it signed both groups in one request.

| # | Do this | Expect |
|---|---|---|
| 1 | Connect a fresh wallet, take the free launch | Opts into the test token and pays the one-time 0.0189 ALGO deposit, in one approval |
| 2 | Take the free launch again the same day | Refused: "Used today. Back in …" |
| 3 | Paid launch at 2× | Result in 15 to 35 seconds; a win is paid without a second approval |
| 4 | Paid launches at 5×, 10× and 100× | The pull and the verdict agree with the ring |
| 5 | Stake above a ring's limit, or more than you hold | The launch button explains and won't send |
| 6 | Reload the page mid-flight | The launch carries on and finishes |
| 7 | Close the tab mid-flight | The keeper settles it within about 2 minutes; a win arrives in the wallet |
| 8 | Lose a launch, then check the wallet | 0.0349 ALGO deposit came back |
| 9 | Quantum account: a paid launch | Fees of 0.003 ALGO per signed transaction, accepted |
| 10 | Phone, 360 px wide | Rings, stake and launch button usable without zooming |

House controls, from your wallet:

| # | Do this | Expect |
|---|---|---|
| 11 | Pause | New launches refused with the house's message; open ones still settle |
| 12 | Resume | Launches work again |
| 13 | Change the 100× limit to 1,000 | The page shows it; a larger stake is refused |
| 14 | Withdraw 1M test tokens | Arrives; the house's free amount falls by 1M |
| 15 | Send the burn share | Goes to the burn address (on TestNet, the deployer) |
| 16 | Stop the keeper, abandon a launch, wait 70 minutes, close it from House controls | Closes; its deposit goes back to the player |

## Afterwards

- What a TestNet run cannot show: real demand, and COZMC having a price. Start MainNet with a small
  bankroll, as `SLINGSHOT.md` says, and raise it later from House controls.
- Whether betting with COZMC is allowed where you and the players are is a separate question for you
  (see "Still to do" in `SLINGSHOT.md`).
- Leave the test site up until MainNet has run cleanly for a week, then delete the Netlify project.
