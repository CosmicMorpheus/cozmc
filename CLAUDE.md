# COZMC (cozmc.live, formerly cozmc.us)

## Deploying to cozmc.live

cozmc.live (and the old address cozmc.us) is the Netlify project **c0zmc** (site id `e7ab8d5b-45c4-4182-8bcf-efc3ed4e3609`). It is deployed by uploading the code, not from GitHub, so **whatever folder you upload replaces the whole live site**, functions included. A deploy from an out-of-date copy silently undoes work that is already live (this happened on 30 Nov 2026: an old copy removed the Pera quantum-account fix for two days).

Before every deploy:

1. **Deploy only `main`, at its latest commit.** Run `git fetch origin main` and check that your copy matches `origin/main` and has no uncommitted changes. Work on another branch (for example `starprints-launch`) goes live only after it is merged into `main`: merge it, test it, push `main`, then deploy `main`.
2. **Upload a standalone clone, not a git worktree.** A worktree's `.git` is a file pointing outside the folder, and Netlify's build fails with "not a git repository". Use `git clone -b main <repo> <new folder>` and deploy from that folder.
3. **Check what is live first.** If the current production deploy is newer than the last commit on `main`, someone uploaded code that may not be in git. Find out what it contains before replacing it.
4. **Never drag and drop `dist`.** That skips the Netlify Functions, including the wallet sign-in server.

After every deploy, run:

```bash
npm run check:live
```

It checks https://cozmc.live for the wallet fixes (Pera pinned to MainNet, the COZMC name tag, quantum-account support in the page and in the sign-in server). If a check fails, the deploy came from an out-of-date copy: redeploy from the latest `main`.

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
