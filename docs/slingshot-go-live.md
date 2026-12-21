# Slingshot: going live on MainNet

The plan for opening Slingshot with real COZMC at cozmc.live, Event Horizon › Slingshot. `SLINGSHOT.md` ("Opening it") has the commands in detail; this is the order, the accounts,
and who does what.

## Where it stands (20 Dec 2026)

- **The house is open on MainNet: app 3818613583**, address
  `6HC6AIOWPX3LARUNIAI7PB2FKMXEQNVNXYH426FUBCOWDVLLBOE36EBKHQ`. Checked on chain the same day: the program
  is the reviewed compiled contract byte for byte, the admin is the founder's wallet, burns go to the
  Bonfire, the settings are the defaults (97% return, 1% burn, 2% largest win, 1 COZMC faucet), it is
  opted into COZMC and holds none yet, so every ring reads closed. Steps 1 to 3 are done.
- **Funded and deployed, 20 Dec 2026.** 10,000,000 COZMC bankroll from the admin wallet; the keeper's
  secret is in c0zmc; `main` 4a67bc0 deployed to cozmc.live (Netlify deploy 6b27974ba9d69f580dde3745),
  `npm run check:live` passed. Steps 1 to 7 are done; next is step 8, the founder's own test launches.
  Event Horizon was then announced the same day (`EVENT_HORIZON_ANNOUNCED = true`: in the header,
  the menu and the footer's list).
- **The keeper is 4XNI6W36…KOBPXE, the account that deployed the house.** Its words, not C7KP's, are the
  ones saved in Netlify (the keeper's log names its account). That is safe: deploying gave it no powers.
  It was topped up with 5 ALGO on 20 Dec 2026. C7KP…ZA2Y is unused and holds 4.9 ALGO, recoverable with
  its words. The first test launches settled and paid, the faucet worked, and the keeper sent the first
  1,019.99 COZMC to the Bonfire by itself.
- **Art and Live burns, 21 Dec 2026.** HumbleShaman's pixel art (backdrop, animated black hole, pad,
  escaped and swallowed pictures) and the Live burns panel went live with `main` abc1735 (Netlify deploy
  6b28d8467943b5077fbb69a9), together with the hidden-Cozmlings work already on `main`;
  `npm run check:live` passed and the page loaded every picture. A flame icon and a burn banner for
  Live burns are still being drawn (`docs/slingshot-art/BRIEF.md`, items 9 and 10).
- **House controls can set the odds and the burn** (deploy 6b279bc8, `main` d53eb69). The founder chose a
  95% return to players and a 2% burn, saved from the admin wallet on 20 Dec 2026 (checked on chain): a
  losing stake sends 2% to the Bonfire and 98% to the house, which keeps about 3 of every 100 staked.
- **On the website: done, on the branch.** Event Horizon is its own section in the header and the menu,
  apart from the free Arcade. Until the house contract is open it shows a practice mode with pretend COZMC.
  Going live is one line: the house's app id in `SLINGSHOT_APP_ID` (`src/config.ts`). The page, the wallet
  signing, the keeper and the house controls all switch on from that.
- **Not yet on cozmc.live.** The branch has to be merged into `main` and deployed (the last step below).
- **Never signed by a real wallet.** A launch asks the wallet to sign two groups in one request. The local
  tests do it; Pera, Defly, Lute and Exodus never have. See the first decision.

## The accounts

| Account | What it is | Needs | Who holds the key |
|---|---|---|---|
| **House admin** | **Your own wallet** (Pera or Defly; a quantum account works). Not a new one. | a little ALGO for fees | You. It can withdraw the bankroll, change limits, pause. If its key is lost, the bankroll is stuck for good. |
| **Deployer** | A new account, used once to create the house, then powerless | 3 ALGO (the deploy uses about 1.9) | You, until the deploy is done. About 0.93 ALGO stays locked in it for good (the house's storage); the rest can be sent back. |
| **Keeper** | A new account that settles launches whose tab was closed | 5 ALGO, topped up now and then (about 0.002 ALGO a launch) | Netlify, as the secret `SLINGSHOT_KEEPER_MNEMONIC` on c0zmc. It can't take or redirect COZMC. |
| **The house** | The contract's own address, printed by the deploy | the bankroll, in COZMC | Nobody. Only the admin can withdraw, and only what no open launch is owed. |

**Making the deployer and the keeper:** on your own computer, from a copy of the repo, run
`npm run slingshot:account` once for each. It works offline and prints an address and 25 words. Don't
make these keys in a cloud session or paste the words into chat: whoever has them controls the account.
The keeper's words go straight into Netlify; the deployer's only into the deploy command.

## Decisions for you first

1. **How to prove real wallets work. Decided 20 Dec 2026: a soft launch on MainNet.** The options were a short TestNet rehearsal first (`docs/slingshot-testnet-trial.md`,
   about an hour of play, nothing of value at risk), or a **soft launch on MainNet with a small bankroll**
   as the test: open it quietly, play it yourself with Pera, Defly and a quantum account, then announce.
   The soft launch is quiet because `EVENT_HORIZON_ANNOUNCED` in `src/config.ts` is `false`: Event Horizon
   works for anyone with the link (cozmc.live/#/event-horizon) but isn't in the header, the menu or the
   footer's list. Setting it to `true` and deploying is the announcement.
2. **The opening bankroll.** No single win can be more than 2% of it, so it sets the largest stake on each ring (rounded):

   | Bankroll | Largest win | 2× | 5× | 10× | 100× |
   |---|---|---|---|---|---|
   | 1M COZMC | 20K | 10K | 4K | 2K | 200 |
   | 5M | 100K | 50K | 20K | 10K | 1K |
   | 25M (the plan) | 500K | 250K | 100K | 50K | 5K |

   Recommended: start with 1M to 5M and add more from your wallet once it has run cleanly (anyone can
   send COZMC to the house; you can withdraw what isn't owed).
3. **The legal question.** Slingshot is betting with a token that has a price. Whether that's allowed
   depends on where you and the players are. The page's small print says so; it isn't legal cover.

## The steps

| # | Step | Who | Needs |
|---|---|---|---|
| 1 | Make the deployer and keeper accounts (`npm run slingshot:account`) and send them 3 and 5 ALGO. Send me the two addresses and your own wallet's address (addresses only, never the 25 words). | you | your computer, ALGO |
| 2 | Dry run: `SLINGSHOT_DEPLOYER_MNEMONIC="…" npm run slingshot:deploy -- --network mainnet --admin <your address>`. It checks everything and sends nothing. Read what it prints. | you, or me on your computer | step 1 |
| 3 | The same with `--yes`. Note the app id and the house address it prints, and check that the admin it prints is your address. | you, or me on your computer | step 2 |
| 4 | Send the bankroll in COZMC from your wallet to the house address. **Only after step 3's admin check.** | you | decision 2 |
| 5 | Add `SLINGSHOT_KEEPER_MNEMONIC` (the keeper's words, marked secret) to the c0zmc project in Netlify | you | step 1 |
| 6 | Set `SLINGSHOT_APP_ID` to the app id; build, test; merge the branch into `main`; push | me | step 3 |
| 7 | Deploy `main` to c0zmc, then `npm run check:live` | me, with your go-ahead | steps 4 to 6 |
| 8 | Play it: a free launch, paid launches on each ring, closing the tab mid-flight (the keeper should settle it within 2 minutes), and House controls from your wallet | you, with me | step 7 |
| 9 | Announce it: set `EVENT_HORIZON_ANNOUNCED` to `true`, deploy `main` again, and tell the community | you and me | step 8 |

"Me on your computer": the deploy needs the deployer's words on the machine that runs it. If you connect
your computer to a session (Remote Control in the Claude desktop app), I can run steps 2 and 3 there
without the words passing through chat.

## If something goes wrong after opening

- **Pause** from House controls on the Slingshot page: no new launches; open ones still settle.
- **Withdraw** whatever no open launch is owed, from the same panel.
- **Take it off the site:** set `SLINGSHOT_APP_ID` back to `0` and redeploy. The page goes back to
  practice mode. The contract itself can't be changed or deleted by anyone; pausing and withdrawing are
  the controls.
