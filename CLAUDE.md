# COZMC (cozmc.live, formerly cozmc.us)

## Start of every session

Before editing, check and say:

1. **Repo:** `git remote get-url origin` is `CosmicMorpheus/cozmc`. The Netlify project `cozmc` (letter o) and the repo `C0ZMC/COZMC-Community-Philosophy` are a different product: never deploy this code there.
2. **Branch and changes:** `git status -sb`, then `git fetch origin main` and `git rev-list --left-right --count origin/main...HEAD`. Name the branch, how far it is from `main`, and anything uncommitted or unpushed.
3. **Where it goes:** deploy only with the founder's go-ahead.

   | Target | Netlify project | Address |
   |---|---|---|
   | Live | c0zmc | https://cozmc.live (cozmc.us forwards) |
   | Six Paths test | cozmc-six-paths-preview | https://cozmc-six-paths-preview.netlify.app |
   | Starprints test (TestNet, own database) | cozmc-preview | https://cozmc-preview.netlify.app |

4. **New branches** say what they do: `feature/guardian-gallery`, `fix/lab-confirmation`, `docs/<topic>`. Leave existing branch names as they are.
5. **The plan:** read `PLAN.md` (what's live, what's waiting on the founder, what's next) and say what in it bears on the task. When a deploy, a merge, a switch or a decision changes something there, update it.

## Deploying to cozmc.live

cozmc.live (and the old address cozmc.us) is the Netlify project **c0zmc** (site id `e7ab8d5b-45c4-4182-8bcf-efc3ed4e3609`). It is deployed by uploading the code, not from GitHub, so **whatever folder you upload replaces the whole live site**, functions included. A deploy from an out-of-date copy silently undoes work that is already live (this happened on 30 Nov 2026: an old copy removed the Pera quantum-account fix for two days).

Before every deploy:

1. **Deploy only `main`, at its latest commit.** Run `git fetch origin main` and check that your copy matches `origin/main` and has no uncommitted changes. Work on another branch (for example `starprints-launch`) goes live only after it is merged into `main`: merge it, test it, push `main`, then deploy `main`.
2. **Upload a standalone clone, not a git worktree.** A worktree's `.git` is a file pointing outside the folder, and Netlify's build fails with "not a git repository". Use `git clone -b main <repo> <new folder>` and deploy from that folder.
3. **Check what is live first.** If the current production deploy is newer than the last commit on `main`, someone uploaded code that may not be in git. Find out what it contains before replacing it.
4. **Never drag and drop `dist`.** That skips the Netlify Functions, including the wallet sign-in server.
5. **Name the commit in the deploy.** Netlify does not record which commit an upload came from, so give the deploy a title with it (for example `netlify deploy --prod --message "main 9e5311b"`) where the tool allows, and report the deploy ID and commit.

After every deploy, run:

```bash
npm run check:live
```

It checks https://cozmc.live for the wallet fixes (Pera pinned to MainNet, the COZMC name tag, quantum-account support in the page and in the sign-in server), the cozmc.us progress hand-over server, the security headers, that Cozmlings are hidden or shown as `COZMLINGS_ON_LIVE` says, and that the page's description offers Starprints. If a check fails, the deploy came from an out-of-date copy: redeploy from the latest `main`.

## Wallets: keep quantum (Falcon-1024) accounts working

- Pera uses Pera's own adapter `@perawallet/use-wallet-pera` with `pera({ chainId: 416001 })` in `src/lib/wallets.ts`. Do not go back to `@txnlab/use-wallet-pera`: it predates quantum accounts, and they cannot connect with it. The `@txnlab/use-wallet*` packages must stay at 5.4 or later, all on the same version.
- `@perawallet/use-wallet-pera` is pinned to the beta `1.1.0-beta.0`, the first version with quantum accounts. Move to the stable `1.1.x` once Pera publishes it.
- Algorand charges a Falcon-signed transaction 3 minimum fees (0.003 ALGO), not 1. `src/lib/pq.ts` learns which connected accounts are quantum (from the wallet, `src/lib/wallets.ts`, or from a signature) and every player transaction in `src/lib/chain.ts` and the Starprint panel takes its fee from `feeParams`/`fitQuantumFees`. Build new player transactions the same way, or quantum accounts' transactions are rejected. `tests/pq.test.ts` covers it.
- Cozmling sign-in (ARC-60) supports two schemes: `ed25519` and `falcon-1024-det`. The client sends the account's scheme with the challenge (`src/cozmling/account/walletSession.tsx`). For Falcon, the server (`netlify/cozmling/wallet.mjs`, `wallet-runtime.mjs`) checks that the Falcon key hashes to the account or its auth address, then verifies the signature with `falcon-1024`. `tests/cozmling-wallet.test.mjs` covers both schemes: run it with `node --test tests/cozmling-wallet.test.mjs` (`npm test` does not include it).

## Moving to cozmc.live

Done 7 Dec 2026: the site's address is cozmc.live (Squarespace registrar, Netlify DNS); cozmc.us stays registered for good and forwards, carrying each visitor's browser progress along. The plan, current state, switch-day steps and rollback are in `MOVE-TO-COZMC-LIVE.md`. Keep it up to date.

- The address lives in one place: `SITE_URL` in `src/config.ts`. Former addresses (`FORMER_SITE_URLS`) hand their visitors' browser progress over and forward (`src/move/move.ts`, `netlify/functions/save-transfer.mts`). Never redirect cozmc.us at the server while players may still have progress only there: no page could read it any more.
- Production accepts `COZMC_ACCOUNT_ORIGIN` of `https://cozmc.us` or `https://cozmc.live`; the live database stays bound to `https://cozmc.us` (`databaseScope` in `netlify/cozmling/runtime.mjs`) whichever it serves, so accounts survive the move.
- `netlify.toml` sends www.cozmc.live to cozmc.live. Never add a cozmc.live → cozmc.us rule back: the two addresses would bounce.
- Test the move with `npm run test:move` (a real browser on both addresses).
- Never let cozmc.us lapse. MainNet minting is allowed only from cozmc.live (`MAINNET_ORIGIN` in `netlify/cozmling/mint.mjs`, which must equal `SITE_URL`); no Starprint was ever minted at cozmc.us.

## Cozmlings are hidden on cozmc.live

Since 21 Dec 2026 (the founder's call) the live site leaves Cozmlings out until live Starprint minting is ready; every `#/cozmling` address there goes on to the Starprints page, and the page's descriptions speak of Starprints (the founder's call, 24 Dec 2026). On the Starprints page anyone can choose a moment and see its sky; keeping a Starprint needs a verified wallet. Starprints stay on TestNet at the Starprints test site. The switch is `COZMLINGS_ON_LIVE` in `src/config.ts`: `vite.config.ts` recognises the live site's builds by Netlify's `SITE_ID`, so every deploy of `main` keeps them hidden with no setting on Netlify. Change it only when the founder says so. Never delete players' saved Cozmlings or wallet accounts to hide them. `npm run check:live` fails if the live site doesn't match the switch. Details: README.md, "Cozmlings hidden on the live site".

## Security headers

`netlify.toml` sends security headers on every page, including a content policy that lists every outside address the pages may load from (report-only for now; README.md, "Security headers"). Before the site loads anything from a new address, add it to the policy and run `npm run test:browser -- headers`.
