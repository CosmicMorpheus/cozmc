# Slingshot

COZMC's house game, in its own section of the site: **Event Horizon › Slingshot**, at `#/event-horizon/slingshot` (the old address `#/arcade/slingshot` forwards there). Event Horizon is for games played for COZMC, kept apart from the free Arcade.

A player stakes COZMC on how close they dare skim a black hole. Each ring is a multiplier. Algorand's randomness beacon decides whether the astronaut whips round the hole (the stake comes back multiplied) or is swallowed (the house keeps it). Every wallet also gets 1 free COZMC a day from a faucet, so there is always a free launch.

**It is not open yet.** `SLINGSHOT_APP_ID` in `src/config.ts` is `0`, so Event Horizon shows a practice mode with pretend COZMC and offers nothing to sign. Nothing has been deployed to TestNet or MainNet. This file is what it takes to open it.

## The rules, in numbers

| Ring | Escapes | Pays | Largest stake (with 25M in the house) |
|---|---|---|---|
| 2× | 48.5% of launches | 2× the stake | 250,000 COZMC |
| 5× | 19.4% | 5× | 100,000 |
| 10× | 9.7% | 10× | 50,000 |
| 100× | 0.97% | 100× | 5,000 |

- **Return to player: 97%.** On average the house keeps 3% of what is staked.
- **1% of every stake is burned in the Bonfire**, win or lose. It comes out of the house's 3%, never out of a payout, so the house nets 2%. The burn is sent in batches (the keeper does it once 1,000 COZMC has built up; anyone can trigger it).
- **Smallest stake: 1 COZMC.**
- **No single win can be more than 2% of the bankroll.** Every limit in the table wins 500K at most, which is 2% of 25M. If the bankroll falls, the limits fall with it; if it grows, they stop at the table above.
- **Faucet:** 1 COZMC per wallet per UTC day, paid from the bankroll. A wallet's first claim also pays a one-time 0.0189 ALGO storage deposit to the network. At today's price 1 COZMC is worth far less than the network fee to claim it, so farming the faucet with many wallets loses money.
- **Storage deposit:** every launch also sends 0.0349 ALGO, which pays for its storage while it is open and comes back when it settles. If someone else has to settle it (the keeper, because the player closed the tab), 0.003 of it goes toward their network fee.

All of these can be changed by the admin wallet without redeploying. The limits are on the Slingshot page itself (see "House controls" below).

### How a launch is decided

1. The player approves once. The stake goes to the house contract, which records the launch against a beacon block 2 to 9 blocks ahead: a block that does not exist yet.
2. A few seconds later the beacon posts that block's value (a VRF output). Mixed with the launch's own key it gives a **roll** from 1 to 1,000,000.
3. The launch escapes if `roll × multiplier` is 970,000 or less.
4. The contract pays a win in the same transaction that reads the roll.

The page shows the roll as the hole's **pull**: `970,000 ÷ roll`. A ring no higher than the pull escapes. So a launch that lost at 10× with a pull of 9.4× really was that close.

The beacon is Algorand's randomness oracle (MainNet app 1615566206, ARC-21). It posts every 8 blocks, 2 to 4 blocks behind, so a result arrives roughly 15 to 35 seconds after the player approves. It keeps about 70 minutes of values.

## The limits against a 25M bankroll

The limits are sized so that no win is more than 2% of the house. Simulating a player who stakes the maximum every time (20,000 runs each), this is where a 25M house typically ends up, and how often it fell below half at any point:

| Ring at its limit | After 200 max bets | After 1,000 max bets | After 5,000 max bets |
|---|---|---|---|
| 2× (250K) | 25.9M; below half in 0% of runs | 29.7M; 1% | 49.2M; 8% |
| 5× (100K) | 25.3M; 0% | 26.7M; under 1% | 34.1M; 11% |
| 10× (50K) | 25.4M; 0% | 25.9M; 0% | 29.5M; 6% |
| 100× (5K) | 25.0M; 0% | 24.9M; 0% | 25.6M; 0% |

The limits first asked for (1M, 500K, 500K and 100K) were too large for 25M: at 5×, 10× and 100×, sustained maximum betting ground the house down in most runs, although the average result was a profit. They would suit a house of roughly 500M. The admin can raise the limits and the 2% cap at any time (see "House controls").

## Opening it

Needs: Node 20+, and an Algorand account with about 2 ALGO spendable to deploy from (it never holds the bankroll; the deploy script checks the exact figure).

1. **Try it on TestNet first.** Make a test token there (6 decimals, no clawback or freeze address), then:

   ```bash
   SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npm run slingshot:deploy -- --network testnet --asset <test token id>
   ```

   It prints what it would do and stops. Add `--yes` to send. The whole trial (accounts, test token, a TestNet build of the site, what to check)
   is in `docs/slingshot-testnet-trial.md`. **The one thing only a real wallet can prove:** each launch asks the wallet to sign two groups in one request (the bet, and the transaction that collects the result). That is standard, and the local test wallet does it, but it has not been tried on Pera, Defly, Lute or Exodus yet. If a wallet won't sign both, launches still work: the keeper collects the result within a minute or two, or the player taps "Collect".

The order of going live, the accounts and who does what: `docs/slingshot-go-live.md`.

2. **Deploy on MainNet**, handing the house to Mark's wallet in the same run:

   ```bash
   SLINGSHOT_DEPLOYER_MNEMONIC="25 words" npm run slingshot:deploy -- --network mainnet --admin <Mark's address> --yes
   ```

   It prints the app id and the app's address. After this the deploying account has no control over the house at all.

3. **Check the handover, then fund the house.** The deploy ends by printing the house's admin as the chain now has it. Check that it is Mark's address, and only then send the bankroll in COZMC to the app address: if the house had gone to a wrong address, nobody could ever withdraw from it. The house needs no ALGO beyond what the deploy gave it.

4. **Give the keeper an account.** Create a new Algorand account, send it 5 ALGO, and add its 25 words to the c0zmc Netlify project as the secret `SLINGSHOT_KEEPER_MNEMONIC`. Nothing else: it holds no COZMC and has no powers (see "The keeper").

5. **Switch the page on:** set `SLINGSHOT_APP_ID` in `src/config.ts` to the app id, merge to `main`, and deploy `main` the usual way (`CLAUDE.md`).

To close it again: pause launches from the page, wait for open launches to settle, withdraw the bankroll, and set `SLINGSHOT_APP_ID` back to `0`.

## Running it

### House controls

Connect the admin wallet on the Slingshot page and a **House controls** panel appears at the bottom: what is free to withdraw, pause and resume, withdraw, change the largest stake per ring, send the burn share, and close launches that expired.

The odds (return to player) and the burn share are changed in House controls ("Odds and burn"); the win cap and faucet amount with the same contract method, `set_rules`, which is not on the page. A bet states the odds its player was shown, and the contract refuses it if they changed in between, so nobody is ever taken at odds they did not see.

### What the admin can and cannot do

- **Can:** change limits, odds (for launches not yet placed), burn share and faucet; pause new launches; withdraw COZMC that no open launch is owed; close a launch nobody settled in time.
- **Cannot:** touch an open launch's stake or winnings, change a placed launch's odds, change the token, the beacon or where the burn goes, or update or delete the contract. Nobody can.

### The keeper

`netlify/functions/slingshot-keeper.mts` runs every minute. A player's own page settles its launch within seconds; the keeper settles the ones whose tab was closed mid-flight, and sends the Bonfire its share once 1,000 COZMC or more is waiting (one transfer instead of one per launch; the admin's "Send to the Bonfire" button, or anyone calling `flush_burn`, sends a smaller amount at any time). Settling is open to anyone and always pays the launch's own player, so the keeper's key cannot take or redirect COZMC. A settlement costs it 0.004 to 0.005 ALGO in fees and gives it 0.003 back out of that launch's deposit, so it ends up 0.001 to 0.002 ALGO down per launch. It settles the oldest launches first, 40 a minute at most.

It logs (and posts to `COZMC_ALERT_WEBHOOK_URL`, if set) when its account runs low on ALGO, or when a launch has expired.

### Expired launches

A launch can be settled for 1,500 blocks after its beacon block (about 70 minutes). After that the contract refuses to decide it, and only the admin can close it, returning the stake or keeping it. Players cannot refund themselves, on purpose: otherwise they would let losing launches expire. With the keeper running this should never come up.

**Keep the stake unless the beacon never posted the launch's block.** That only happens after a beacon outage of about 45 minutes or more. If stakes came back whenever a launch was left to expire, a player could settle the launches that won and abandon the ones that lost. Either way the launch's storage deposit goes back to its player.

The deadline is what makes a result final. The beacon reuses each storage slot after 1,512 blocks, and the contract stops reading 12 blocks before that, so a launch that lost can never be read again against a newer value.

## How the contract was checked

The contract will hold the bankroll and can never be changed once it is deployed, so it was reviewed for ways to cheat or break it before anything else. It was read line by line twice: by its author, and by a second reviewer who was given only the code and asked to break it. The beacon's own program is public on-chain; it was read too, and what it does was confirmed against MainNet without sending anything. Everything below has a test in `tests/slingshot-contract.localnet.ts`.

This was a careful in-house review. It was not an audit by an outside security firm.

### What holds

| | Why |
|---|---|
| Nobody can know a result before betting | A launch is tied to a beacon block at least 2 blocks ahead. That block's value depends on the block itself and on the beacon's secret key. |
| Nobody can pick a result or get a second one | A result is fixed by the beacon value, the block and the launch's own key. There is no cancel, and the contract stops deciding a launch 1,500 blocks after its block, before the beacon reuses that storage. |
| A losing launch cannot be dodged | The stake is taken when the bet is placed. Anyone can settle any launch, and nothing its player does afterwards can make settling fail. |
| The house can always pay | Each launch's full payout and burn share are set aside when it is accepted. The admin can only withdraw what is not set aside. |
| One win is never more than 2% of the house | Checked on every bet, against the bankroll at that moment. |
| Winnings only ever go to the launch's own wallet | Whoever sends the settlement. |
| The return to player is never above 97% | At any multiplier the admin could offer, the number of winning rolls is rounded down. |
| The program cannot be changed or removed | It accepts no update or delete from anyone, the admin included. Nor does the beacon's. |
| Open launches cost the house nothing | Each brings its own storage deposit, and the house pays no network fees. |

### What the review changed

1. **Launches commit at least 2 blocks ahead.** It could be as little as 1. Algorand's guidance for the beacon is to commit "several rounds in advance", with 2 as the floor for low-value uses.
2. **A deadline on settling.** Before, only the beacon's own bookkeeping stopped an old launch being read against a newer value.
3. **The Bonfire's share is owed only once a launch is decided.** Before, it was counted when the bet was placed. If it had been sent on while the launch was still open, returning that launch's stake later failed.
4. **Players pay for their own launch's storage** (the 0.0349 ALGO deposit). Before, the house paid from a float with room for about 50 open launches, so anyone could fill them for about 0.2 ALGO and stop everyone else from betting.
5. **A launch can always be settled.** Before, a winner who had removed COZMC from their wallet could not be paid, so their launch stayed open for 70 minutes, holding part of the bankroll. Now a win is only paid to a wallet that still holds COZMC; otherwise it is forfeited and the launch closes.
6. **Odds round down.** Before, a multiplier that does not divide 970,000 evenly had one winning roll too many. That is nothing at 2×, 5×, 10× and 100×, which divide evenly, but up to 1% at multipliers in the thousands.
7. **Smaller things.** Seven rings no longer exceed the network's computation limit. The check that the beacon is still posting has a sensible range, and bets now stop once it has missed about two posts. The keeper settles the oldest launches first.

### What it relies on

- **The beacon and whoever runs it.** Someone holding the beacon's secret key could work out results early, and its admin account can replace that key (visibly, on-chain) and so influence results. The game is as trustworthy as the beacon. If the beacon stops, bets stop.
- **The admin wallet.** It can withdraw the free bankroll, change limits and future odds, and pause. If its key is lost, or the house is handed to a wrong address with `set_admin` (one step, no undo), the bankroll is stuck for good.
- **The admin's call on expired launches.** See "Expired launches": keep, unless the beacon never posted the block.
- **A token with no clawback or freeze address.** COZMC has neither, and the deploy script refuses a MainNet token that has.
- **The Bonfire staying opted into COZMC.** If it ever left, the burn share would pile up in the contract and could not be sent or withdrawn. Setting the burn share to 0 with `set_rules` stops it growing.
- **Spam is a nuisance, not a theft.** Someone can still open many 1-COZMC launches. Each costs them network fees and a deposit they only get back when it settles, and costs the house nothing.
- **Farming the faucet loses money at today's prices.** A claim costs at least 0.002 ALGO in network fees. If 1 COZMC ever became worth more than that, farming with many wallets would start to pay. The admin can lower the amount or switch the faucet off.

### Still to do before it takes real COZMC

- **Real wallets on TestNet** (step 1 of "Opening it").
- **Start with a small bankroll.** No outside firm has audited the contract.
- **It is betting with a token that has a price.** Whether that is allowed depends on where Mark and the players are. The page says so in its small print; that is not legal cover.

## Playing it on your own computer

Needs Docker. Nothing here touches MainNet or real COZMC.

```bash
docker compose -f contracts/slingshot/localnet/docker-compose.yml up --detach --wait
npm run slingshot:local     # leave it running: it is the blocks, the beacon and the keeper
npm run dev                 # in another terminal, then open #/event-horizon
```

Connect with **Local test wallet**. It has two accounts: a player with 2M test COZMC, and the house admin (switch in the wallet menu to see House controls). `npm run slingshot:local -- --rig=win` makes every launch escape; `--rig=lose` the opposite. Delete `.env.development.local` to point the dev site back at MainNet.

## Tests

| What | Run | Needs |
|---|---|---|
| The sums: odds, limits, keys, results, fees, SHA3-256 (15 tests) | `npm test` (`tests/slingshot.test.ts`) | nothing |
| The contract, for real: 47 tests of bets, payouts, limits, deposits, faucet, burn, admin, keeper, the settle deadline and attempts to cheat | `npm run slingshot:test` | the local network above |

## Where things are

| What | Where |
|---|---|
| The house contract (Algorand Python) | `contracts/slingshot/slingshot.py` |
| Its compiled form, which is what gets deployed | `contracts/slingshot/artifacts/` |
| A stand-in beacon, for the local network only | `contracts/slingshot/mock_beacon.py` |
| Reading the house, building transactions | `src/slingshot/core.ts` |
| Working a result out from the beacon | `src/slingshot/fair.ts`, `src/slingshot/sha3.ts` |
| The page, the picture, the styles | `src/slingshot/Slingshot.tsx`, `scene.ts`, `slingshot.css` |
| House controls | `src/slingshot/Admin.tsx` |
| Practice mode (pretend COZMC, shown until the house opens) | `src/slingshot/Practice.tsx` |
| The keeper | `src/slingshot/keeper.ts`, `netlify/functions/slingshot-keeper.mts` |
| Deploy, local play, shared script helpers | `scripts/slingshot/` |

After changing a `.py` file: `npm run slingshot:build` (needs PuyaPy, `pip install puyapy`). It recompiles and refreshes `src/slingshot/errors.json`, the contract's own wording for each refusal, which the page shows to players.
