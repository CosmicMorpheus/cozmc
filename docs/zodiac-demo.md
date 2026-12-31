# The Zodiac sale, tried out from beginning to end

`npm run demo:zodiac` runs the whole sale on this computer: the built page in a real browser, the site's own functions in a process of their own, a PostgreSQL that is brought up
by every migration, and a private Algorand network with real blocks. Nothing real is touched, and all of it is thrown away at the end. It takes about two and a half minutes and
writes **`report.html`**, one page with pictures that anybody can read, with the technical details folded away. It exits with 1 if anything isn't as it must be.

| Step | What it shows |
|---|---|
| 1 | A visitor without a wallet sees the gallery's buttons, the price, and that all are left |
| 2 | The first purchase: one approval, exactly 20 ALGO to the team's wallet, the NFT and its details, the counts |
| 3 | One of each sign per wallet: on the page, past the page, in a second tab, and after giving the NFT away |
| 4 | The server is killed while a copy is made, after an offer is written down, and after the payment; twice the window is closed right after approving |
| 5 | Two buyers want the last copy at the same moment: both may look at it, the first payment gets it, the other one is refused whole and pays nothing. (99 of the 100 are marked as sold in the test database beforehand) |
| 6 | An approval that comes too late, too little ALGO, the pause, a wallet that says no |
| 7 | A quantum account, at three times the network fee |
| 8 | The books: the team's wallet, the minting wallet and every buyer, added up from the blocks and compared with the database |

- `-- --only 1,2` runs some of the steps, `-- --out <folder>` says where the report goes, `-- --dist <folder>` takes a page that is built already.
- **It needs** Docker (the image `algorand/algod`), PostgreSQL's own programs (`PG_BIN` if they aren't found), and Playwright's Chromium (`PW_CHROMIUM` to name another). The site's letters come from
  Google's font service if it can be reached; without them the pictures look a little different.
- **The page** is the one that would go live, built with the sale's switch and one that exists already: `VITE_SLINGSHOT_NETWORK=testnet` puts every wallet on TestNet. The private network calls itself
  TestNet, and its node and indexer answer at TestNet's addresses, inside this run only.

**What it can't show:** a real wallet app (a window of its own plays the wallet, says what it is asked for, and signs with a throwaway key), Netlify, and Algorand's main network with its public
node. The first purchase with a real wallet is Mark's own on the live site, before anybody else can buy (`docs/zodiac-go-live.md`, step 3).

**Does it notice trouble?** Tried on 31 Dec 2026 with the code broken on purpose, one place at a time:

| Broken | What it said |
|---|---|
| The server forgets that a wallet can buy only one of each sign (`zodiac-sale.mjs`) | step 3: "Asked past the page, the server refuses too" wasn't so |
| The watch looks at nothing (`zodiac-sale.mjs`, `review`) | step 4: "Back again, its half-hourly check writes the sale down" wasn't so |
| The page sends what the wallet approved without looking whether there is time left (`ZodiacSale.tsx`) | step 6: the network had to refuse it, and the page didn't say that it was too late |
