/* ============================================================
   COZMC site config — the one file you'll most likely edit.
   ============================================================ */

/** Official channels. Leave "" for any you don't have yet ("Coming soon"). */
export const SOCIAL = {
  x: 'https://x.com/Markus_Cozmc',
  discord: 'https://discord.gg/VBeBE7MSSq',
  telegram: '',
  email: '',    // e.g. "hello@yourdomain.com"
}

/** Background music (YouTube video ids), played in order and looped. Leave empty to remove the music button. */
export const MUSIC_IDS = ['O9QgHF1gtC8', 'B0Bwoh948QQ', 'fHCIchBq8CM', 'GjTTB6yII4o', '2dlpY7PX_DA', 'eyCEexG9xjw', 'PTZgxW_3LIQ', 'SCakxi98azE', 'tloAowe9mr4', 'CxbXKI8EkiA', 'RphUAE-NBRI', 'zslGmkDnejQ', 'ZAt8oxY0GQo', 'Wk008ADh4iY', 'TVwczU8xIlk', '2LyASYnN9z8', 'hmxnqEYZT44', 'pZRYzHkwUZU', '0RuNGH_5PsI', 'EgrClKdcoBc', '6eVCR0gvNjo', 'g8XiNKsKyVk', 'gtvV0q-gnOo', 'mBu7cLlxvWI', 'w4kN4M919F8', 'E1mfIMbPtuE', 'PhmD9cuRcdU', '8j741TUIET0', 'tvUe4aXDLo4', 'e1UUAhZ3JzM', '-j3dvU70Bww', 'RwTwd5tAq1U', 'lm8oxC24QZc', 'GXQSRuLeSEM', 'MXBCMgq7_xY', 'QnxpHIl5Ynw', 'CVJeGSOa8zk', '1M_VMf3lXpc', 'LAxCqlU-OAo', 'giXQg1QgzaQ', '-mZURD3LAW0', '7G4XbaFuYXk', '64HQNVtxtNc', 'Sdq4T3iRV80']

// ---- token ----
export const ASA_ID = 3739851986
export const ASA_DECIMALS = 6
export const ASA_TOTAL = 1_000_000_000
export const CREATOR = 'JM2AUDGBHZYIIN5MFP4VPKKAGJH27PWI3XXITX4UAHSQQ5ZL7BAGD72YOQ'
/** The live site's address: share posts, share cards, the page's link-preview tags (index.html, filled in by
    vite.config.ts) and the daily-payout posts. Change it here, and only here, to move the site to another address. */
export const SITE_URL = 'https://cozmc.live'
/** SITE_URL without https://, as printed on share cards and in share text: "cozmc.live". */
export const SITE_HOST = new URL(SITE_URL).host
/** Addresses the site used to live at. A visit there hands that browser's saved progress over to SITE_URL and
    forwards to the same place on it (src/move/move.ts, netlify/functions/save-transfer.mts). Leave cozmc.us here
    for good once SITE_URL is cozmc.live: it is what old links and bookmarks reach. */
export const FORMER_SITE_URLS = ['https://cozmc.us', 'https://www.cozmc.us'].filter(url => url !== SITE_URL)
/** Cozmlings on the live site. false (since 21 Dec 2026, the founder's call): every build Netlify makes for cozmc.live
    leaves them out (no tab, menu entry, Home band or arcade panel; #/cozmling goes on to #/starprints, since
    24 Dec 2026), while previews and local work keep them, so Starprints go on minting on TestNet at
    cozmc-preview. Nothing anyone saved is touched. Set true, then deploy main, to bring them back (vite.config.ts). */
export const COZMLINGS_ON_LIVE = false
export const HAYSTACK_INVITE = 'https://links.hay.app/invite?ref=go2dglG2YeuDyFMozQpSN'

// ---- the Bonfire (ARC-54 burn app — anything sent here can never leave) ----
export const BONFIRE_APP_ID = 1257620981
export const BONFIRE_ADDRESS = 'BNFIREKGRXEHCFOEQLTX3PU5SUCMRKDU7WHNBGZA4SXPW42OAHZBP7BPHY'

// ---- Slingshot (the house game: contracts/slingshot, SLINGSHOT.md) ----
/** The Slingshot house app on MainNet. 0 = not opened yet: the page stays out of the menus and says so if visited. */
export const SLINGSHOT_APP_ID = 3818613583 // opened 20 Dec 2026; see docs/slingshot-go-live.md
/** Event Horizon in the header, the menu and the footer's list. false = the soft launch: the section works for
    anyone with its link (#/event-horizon) but nothing on the site points to it. Set true to announce it. */
export const EVENT_HORIZON_ANNOUNCED = true
/** Algorand's randomness beacon on MainNet (ARC-21): one VRF output every 8 rounds. Slingshot's results come from it. */
export const RANDOMNESS_BEACON_APP_ID = 1615566206
/** The same beacon program on TestNet, for the Slingshot trial (docs/slingshot-testnet-trial.md). */
export const TESTNET_RANDOMNESS_BEACON_APP_ID = 600011887

// ---- network ----
export const ALGOD = 'https://mainnet-api.algonode.cloud'
export const INDEXER = 'https://mainnet-idx.algonode.cloud'
/** TestNet: only the Slingshot trial build and the Starprint rehearsal use it. */
export const TESTNET_ALGOD = 'https://testnet-api.algonode.cloud'
export const EXPLORER_TX = (id: string) => `https://allo.info/tx/${id}`
export const EXPLORER_ACCOUNT = (a: string) => `https://allo.info/account/${a}`

/** Daily Challenge #1 is this UTC date. Days roll over at 00:00 UTC. */
export const DAILY_START = '2026-10-17'

/**
 * The community burn goal shown in the fire strip: COZMC burned in total, tracked from the Bonfire's balance
 * automatically. `reward` says what reaching it unlocks ("unlocks …"); without one the site calls it the next goal
 * and promises nothing.
 */
export const BURN_GOAL: { amount: number; reward?: string } = { amount: 25_000_000 }

/**
 * Burn goals the community has reached, oldest first. `unlocked`: what the site promised for it, if anything.
 * From `reached` until `celebrateUntil` (UTC), seven days from launch, the fire strip on every page becomes the comet
 * banner (components/MilestoneComet.tsx: "Community goal reached!", the next goal, Discord) and the ticker leads
 * with it; then the usual strip is back by itself, no deploy needed. The next milestone plays the same scene: add
 * it here with the time the burn crossed it on-chain and a fresh seven days, and move BURN_GOAL on.
 */
export const BURN_MILESTONES: { amount: number; reached: string; unlocked?: string; note?: string; celebrateUntil?: string }[] = [
  // the Bonfire passed 10M with an 88,000 COZMC burn at 12:52 UTC on 19 Dec 2026 (verified on-chain); launched the same day
  { amount: 10_000_000, reached: '2026-12-19T12:52:00Z', unlocked: 'the next arcade game', note: 'It’s Reaper Relics: The Eclipse Gate, now in the Arcade.',
    celebrateUntil: '2026-12-27T00:00:00Z' },
]

/** On-chain note prefixes. Changing these orphans existing burns/scores — don't. */
export const NOTE_BURN = 'cozmc:burn:v1:'
export const NOTE_SCORE = 'cozmc:arcade:v1:'
/** A Starprint mint fee payment; the mint reference follows it. */
export const NOTE_STARPRINT_FEE = 'cozmc:starprint:v1:fee:'
/** A player card mint fee payment (netlify/cozmling/card-mint.mjs); the mint reference follows it. */
export const NOTE_CARD_FEE = 'cozmc:card:v1:fee:'
/** Scores are only read from this round onward (keeps the indexer search fast). */
export const ARCADE_START_ROUND = 66_060_000

/**
 * Posting a score costs SCORE_FEE_ALGO. In the same signature it buys COZMC on the
 * Pact ALGO/COZMC pool and burns all of it in the Bonfire. Only scores whose
 * transaction group contains that burn count on the boards.
 */
export const SCORE_FEE_ALGO = 0.1
/** Minting a Starprint costs 0.01 ALGO (Mark's price), on TestNet and MainNet. On MainNet it buys and burns COZMC like a score. */
export const STARPRINT_FEE_ALGO = 0.01
/** Minting a player card costs the same 0.01 ALGO, which on MainNet buys and burns COZMC (the server's FEE_MICRO). */
export const CARD_FEE_ALGO = 0.01
/** Each wallet may have up to 10 Starprints (Mark's cap). The server enforces it; this only shapes the button. */
export const STARPRINTS_PER_WALLET = 10
export const PACT_POOL_APP = 3744648325        // Pact ALGO/COZMC weighted pool
export const PACT_LP_ASSET = 3744648328        // its LP token
export const PACT_URL = 'https://pact.fi'
/**
 * Pact farms that take COZMC or the ALGO/COZMC LP token. The site also discovers new ones from
 * Pact's public API; this list is the fallback if that API is down. Staked COZMC (and the COZMC
 * inside staked LP) still counts toward a holder's rank on the Holders board.
 */
// Every Pact farm that takes COZMC or the ALGO/COZMC LP, live or ended (ended farms can still hold stakes, which
// count on the Holders board). Only a backup for when Pact's API is down: whether a farm is live always comes from Pact.
// `rewards` and `ends` (the last day, UTC) are only for that backup: when Pact's API answers, its own reward list and
// live status are used. After `ends` the backup list stops mentioning the farm's rewards.
export const PACT_FARMS: { id: number; stakes: number; name: string; rewards?: string[]; ends?: string }[] = [
  { id: 3805846339, stakes: 3739851986, name: 'COZMC', rewards: ['POW'], ends: '2027-02-07' },   // run by Pact; 8 Dec 2026 to 7 Feb 2027
  { id: 3745441549, stakes: 3744648328, name: 'ALGO / COZMC' },   // ended 16 Nov 2026
  { id: 3745445228, stakes: 3739851986, name: 'COZMC' },          // ended 16 Nov 2026
]
/** Pictures of the tokens Pact farms pay out, by the symbol Pact reports. A reward without one is named in text only. */
export const REWARD_COINS: Record<string, { src: string; srcSet: string; name: string }> = {
  POW: { src: '/assets/pow-coin-96.webp', srcSet: '/assets/pow-coin-96.webp 96w, /assets/pow-coin-192.webp 192w', name: 'POW' },
}
export const PACT_VAULT_APP = 3656084807       // Pact Vault (holds the pool's reserves; swaps pay into it)
export const SCORE_SLIPPAGE = 0.03             // burn at least 97% of the quoted COZMC
/**
 * The weekly giveaway. Every score posted in a week is one ticket, plus one free ticket per
 * wallet per week ("no purchase necessary"). Weeks run Monday 00:00 UTC to the next Monday.
 * After the week ends, the winner is drawn from the seed of the first Algorand block at or after
 * the deadline. The prize is sent from `payer` with a prize note, and the site shows it as paid.
 */
export const GIVEAWAY = {
  start: '2026-10-19',            // a Monday: week 1 begins here (UTC)
  prize: 100_000,                 // COZMC, every week unless overridden below
  prizes: {} as Record<number, number>,   // per-week overrides, e.g. { 4: 250_000 }
  extras: {} as Record<number, string>,   // optional bonus text per week, e.g. { 4: 'plus a custom Moonshot skin' }
  payer: 'JM2AUDGBHZYIIN5MFP4VPKKAGJH27PWI3XXITX4UAHSQQ5ZL7BAGD72YOQ',   // the creator wallet; can't win
  checkinDays: 5,                 // Cozmling check-ins on this many different days in a week earn one bonus ticket
  lastWeek: 3,                    // the weekly giveaway ended with this week; the daily prizes replaced it
}
export const NOTE_TICKET = 'cozmc:ticket:v1:'

/**
 * The daily high-score prizes. Each UTC day has one featured game (rotating through
 * the rotation effective that day); the top three wallets on that day's Daily Challenge board win `prizes`.
 * Every day at 00:05 UTC the payout job (scripts/daily-payout.ts) announces the day that just
 * ended and pays the day before that, from `payer`, so there's a full day to review the results.
 */
export const DAILY_PRIZES = {
  start: '2026-11-09',            // the first prize day (UTC); the weekly giveaway ends as it begins
  prizes: [5_000, 3_000, 1_000],  // COZMC for 1st, 2nd and 3rd
  rotation: ['moon-bounce', 'moonshot', 'brick-by-brick'],   // original rotation; retain it so past prize days never change
  rotationUpdates: [
    // Draft launch date: adjust before release if needed. Starts at 00:00 UTC;
    // retain this entry after launch so historical winners keep their game.
    { start: '2026-12-04', rotation: ['stardust-run', 'moon-bounce', 'moonshot', 'brick-by-brick'] },
    // Reaper Relics joins the prize games at 00:00 UTC on Monday 21 Dec 2026. It takes the
    // first day and the others keep their order, so Infinity Maze (the prize game on Sunday
    // 20 Dec) comes round last and no game comes back sooner than it did before.
    // The Prizes page announces this entry until it starts. Retain it after launch.
    { start: '2026-12-21', rotation: ['reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run'] },
    // Nightshift Salvage joins at 00:00 UTC on Thursday 31 Dec 2026 (the founder's call, 25 Dec), on what
    // would have been Reaper Relics' day: the other five keep their order and none comes back sooner.
    // The Prizes page announces this entry until it starts. Retain it after launch.
    { start: '2026-12-31', rotation: ['nightshift-salvage', 'reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run'] },
    // COZMC Billiards joins at 00:00 UTC on Wednesday 6 Jan 2027 (the founder's call, 30 Dec) with its Daily match
    // against the computer, on what would have been Nightshift Salvage's day: the other six keep their order and none
    // comes back sooner. The Prizes page announces this entry until it starts. Retain it after launch.
    { start: '2027-01-06', rotation: ['cosmic-pool', 'nightshift-salvage', 'reapers-relics', 'moon-bounce', 'moonshot', 'brick-by-brick', 'stardust-run'] },
  ],
  payer: 'KVKJDMESHWEVEVG2YWIL3DGP7KRKFR2FML4RFRSHYDJ5CE62PV4KOEFZYY',   // the prize wallet; pays the prizes and can't win
  /** Wallets that can't win: team wallets, and anyone disqualified for cheating. */
  ineligible: {} as Record<string, string>,      // address → reason, e.g. { 'ABC…': 'faked scores' }
  /** Single runs that don't count (by score transaction id); that wallet's next-best run still can. */
  voidScores: {} as Record<string, string>,      // txid → reason
  claimDays: 30,                  // a winner who hasn't opted in to COZMC is retried for this many days
}
/** Daily prize payouts carry this note: {"d": day number, "r": rank, "g": game id}. */
export const NOTE_DAILY_PRIZE = 'cozmc:daily-prize:v1:'
export const NOTE_PRIZE = 'cozmc:prize:v1:'
/** Each wallet's Cozmling is saved as a 0-ALGO note to itself with this prefix (newest wins). */
export const NOTE_PET = 'cozmc:pet:v1:'

/** Scores posted free (0-ALGO notes) before paid posting existed still count. */
export const FREE_SCORES_BEFORE_ROUND = 66_068_000
export const TOKEN_START_ROUND = 66_040_000

/**
 * Accounts that get a label on the Holders tab. `exclude` keeps them out of the
 * tier ranking. Add new liquidity pools / contracts here as they appear.
 * `team`: one of the team's own wallets, never a pool: the Token tab counts what it holds and has staked as the team's.
 */
export const KNOWN_ACCOUNTS: Record<string, { label: string; exclude?: boolean; team?: boolean }> = {
  [BONFIRE_ADDRESS]: { label: 'Bonfire · burned', exclude: true },
  [CREATOR]: { label: 'Creator', team: true },
  '32QPUTT3L7CXKRTLCZNM46V6FNO4BPMRECAXDR35JNRKO4SN42U2AAP56M': { label: 'COZMC team', exclude: true, team: true },
  // Pact: the Vault (app 3656084807) holds the ALGO/COZMC pool's reserves; the pool app's own account holds dust
  '7FSDP27MVWXOUT55I2GNQIEF6OFDFWFJBD3GIZQ4VJHZHXCLFOG2X3PZGM': { label: 'Pact pool', exclude: true },
  'Y27FN6OVUZH7JRMEEMWPHQDFEXM73A6BXSN7BSDR6JBA7YAZYVK7A7EBDA': { label: 'Pact pool app', exclude: true },
}

/** The catalogs whose artworks can be tried in the Holo Studio, in the order shown (src/holo/HoloStudio.tsx). The
    catalogs other than the Zodiac's are made from the gallery's content by `npm run holo:catalogs`, which also writes their
    entries in the list of what is on the cards (src/holo/artworks.json). Another collection: its credit in
    scripts/holo-catalogs.ts, and one more address here (all on one line). */
export const HOLO_CATALOGS = ['/holo/zodiac-starprints/catalog.json', '/holo/cozmc-originals/catalog.json', '/holo/six-paths/catalog.json']
