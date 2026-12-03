# COZMC (cozmc.us)

## Deploying to cozmc.us

cozmc.us is the Netlify project **c0zmc** (site id `e7ab8d5b-45c4-4182-8bcf-efc3ed4e3609`). It is deployed by uploading the code, not from GitHub, so **whatever folder you upload replaces the whole live site**, functions included. A deploy from an out-of-date copy silently undoes work that is already live (this happened on 30 Nov 2026: an old copy removed the Pera quantum-account fix for two days).

Before every deploy:

1. **Deploy only `main`, at its latest commit.** Run `git fetch origin main` and check that your copy matches `origin/main` and has no uncommitted changes. Work on another branch (for example `starprints-launch`) goes live only after it is merged into `main`: merge it, test it, push `main`, then deploy `main`.
2. **Upload a standalone clone, not a git worktree.** A worktree's `.git` is a file pointing outside the folder, and Netlify's build fails with "not a git repository". Use `git clone -b main <repo> <new folder>` and deploy from that folder.
3. **Check what is live first.** If the current production deploy is newer than the last commit on `main`, someone uploaded code that may not be in git. Find out what it contains before replacing it.
4. **Never drag and drop `dist`.** That skips the Netlify Functions, including the wallet sign-in server.

After every deploy, run:

```bash
npm run check:live
```

It checks the live site for the wallet fixes (Pera pinned to MainNet, the COZMC name tag, quantum-account support in the page and in the sign-in server). If a check fails, the deploy came from an out-of-date copy: redeploy from the latest `main`.

## Wallets: keep quantum (Falcon-1024) accounts working

- Pera uses Pera's own adapter `@perawallet/use-wallet-pera` with `pera({ chainId: 416001 })` in `src/lib/wallets.ts`. Do not go back to `@txnlab/use-wallet-pera`: it predates quantum accounts, and they cannot connect with it. The `@txnlab/use-wallet*` packages must stay at 5.4 or later, all on the same version.
- `@perawallet/use-wallet-pera` is pinned to the beta `1.1.0-beta.0`, the first version with quantum accounts. Move to the stable `1.1.x` once Pera publishes it.
- Cozmling sign-in (ARC-60) supports two schemes: `ed25519` and `falcon-1024-det`. The client sends the account's scheme with the challenge (`src/cozmling/account/walletSession.tsx`). For Falcon, the server (`netlify/cozmling/wallet.mjs`, `wallet-runtime.mjs`) checks that the Falcon key hashes to the account or its auth address, then verifies the signature with `falcon-1024`. `tests/cozmling-wallet.test.mjs` covers both schemes: run it with `node --test tests/cozmling-wallet.test.mjs` (`npm test` does not include it).

## Moving to cozmc.live

cozmc.live (bought through Squarespace, DNS on Netlify) is on the c0zmc project as a domain alias. It will become the primary address. Until then it forwards to cozmc.us (`netlify.toml`, 302 on purpose: a 301 is cached forever by browsers).

- **Phase 1 (done):** the site's address lives in one place, `SITE_URL` in `src/config.ts` (share posts, share cards, the `index.html` link-preview tags via `vite.config.ts`, daily-payout posts). Production accepts `COZMC_ACCOUNT_ORIGIN` of `https://cozmc.us` or `https://cozmc.live`. The live database stays bound to `https://cozmc.us` (`PRODUCTION_ORIGIN`, `databaseScope` in `netlify/cozmling/runtime.mjs`) whichever address it serves, so the move keeps every account.
- **Phase 2:** hand each player's browser saves from cozmc.us over to cozmc.live. Browser storage is per address, so without this, players lose saves.
- **Phase 3 (switch day):** set cozmc.live as primary in Netlify, set `COZMC_ACCOUNT_ORIGIN=https://cozmc.live`, change `SITE_URL`, turn the `netlify.toml` redirects around, deploy `main`, run `npm run check:live -- https://cozmc.live`. Wallet sessions are per address, so players sign in once more.
- **Never let cozmc.us lapse.** MainNet Starprints point at `cozmc.us/api/starprint-meta/N` forever. Minting is still allowed only from cozmc.us (`MAINNET_ORIGIN` in `netlify/cozmling/mint.mjs`); deciding where new Starprints point is part of phase 3.
