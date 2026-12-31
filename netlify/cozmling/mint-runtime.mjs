/* The Starprint and player card mint services as the site's settings describe them, for the mint endpoints and the
   watch. Each has its own network switch, limits and pause. */
import { createMintService, MAINNET, TESTNET } from './mint.mjs'
import { CARD_KIND } from './card-mint.mjs'
import { createHoloMint, HOLO_KIND } from './holo-mint.mjs'
import { ZODIAC_KIND } from './zodiac-mint.mjs'
import { createZodiacSale } from './zodiac-sale.mjs'
import { publicNode } from './public-node.mjs'
import terms from './zodiac-sale.json' with { type: 'json' }
import holoTerms from './holo-mint.json' with { type: 'json' }

const num = (value, fallback, ok) => { const n = Number(value ?? ''); return value != null && value !== '' && ok(n) ? n : fallback }

export function mintServiceFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_STARPRINT_NETWORK === 'mainnet' && env.COZMC_STARPRINT_MAINNET === '1'
  const net = mainnet ? MAINNET : TESTNET
  return createMintService({
    db, origin: accountConfig.origin,
    dailyCap: num(env.COZMC_STARPRINT_DAILY_CAP, 20, n => Number.isInteger(n) && n >= 0),
    monthlyBudgetAlgo: num(env.COZMC_STARPRINT_MONTHLY_BUDGET_ALGO, null, n => Number.isFinite(n) && n > 0),
    lowBalanceAlgo: num(env.COZMC_STARPRINT_LOW_BALANCE_ALGO, 2, n => Number.isFinite(n) && n >= 0),
    ...publicNode(net),
    mainnet, issuerMnemonic: env.COZMC_STARPRINT_ISSUER_MNEMONIC, managerAddress: env.COZMC_STARPRINT_MANAGER,
    issuerAddress: env.COZMC_STARPRINT_ISSUER_ADDRESS || null,
  })
}

/** Player cards: TestNet unless COZMC_CARD_NETWORK=mainnet AND COZMC_CARD_MAINNET=1 (Mark's switch, like Starprints').
    On MainNet, their own issuer and manager when COZMC_CARD_ISSUER_MNEMONIC and COZMC_CARD_MANAGER are set, otherwise
    the Starprints' (on TestNet, both use the preview database's issuer). A 24-word key (a newer wallet's) also needs
    the issuer's address, COZMC_CARD_ISSUER_ADDRESS (or COZMC_STARPRINT_ISSUER_ADDRESS); with a 25-word key it's optional
    and, when set, checked.
    Limits: COZMC_CARD_DAILY_CAP (default 50) and COZMC_CARD_MONTHLY_BUDGET_ALGO (none by default). */
export function cardMintServiceFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_CARD_NETWORK === 'mainnet' && env.COZMC_CARD_MAINNET === '1'
  const net = mainnet ? MAINNET : TESTNET
  return createMintService({
    db, origin: accountConfig.origin, kind: CARD_KIND,
    dailyCap: num(env.COZMC_CARD_DAILY_CAP, 50, n => Number.isInteger(n) && n >= 0),
    monthlyBudgetAlgo: num(env.COZMC_CARD_MONTHLY_BUDGET_ALGO, null, n => Number.isFinite(n) && n > 0),
    lowBalanceAlgo: num(env.COZMC_STARPRINT_LOW_BALANCE_ALGO, 2, n => Number.isFinite(n) && n >= 0),
    ...publicNode(net),
    mainnet, issuerMnemonic: env.COZMC_CARD_ISSUER_MNEMONIC || env.COZMC_STARPRINT_ISSUER_MNEMONIC,
    managerAddress: env.COZMC_CARD_ISSUER_MNEMONIC ? env.COZMC_CARD_MANAGER : env.COZMC_STARPRINT_MANAGER,
    issuerAddress: (env.COZMC_CARD_ISSUER_MNEMONIC ? env.COZMC_CARD_ISSUER_ADDRESS : env.COZMC_STARPRINT_ISSUER_ADDRESS) || null,
  })
}

/** The sale of the Zodiac editions (zodiac-sale.mjs): TestNet unless COZMC_ZODIAC_NETWORK=mainnet AND COZMC_ZODIAC_MAINNET=1. Its copies are made by a minting wallet of their own
    (Mark's call, 31 Dec 2026), never by the Starprints' or the cards': COZMC_ZODIAC_ISSUER_MNEMONIC (secret), COZMC_ZODIAC_ISSUER_ADDRESS and COZMC_ZODIAC_MANAGER. What they
    cost and who is paid stands in zodiac-sale.json. Limits: COZMC_ZODIAC_DAILY_CAP (200 copies a day), and an alert below COZMC_ZODIAC_LOW_BALANCE_ALGO (5: about 50 copies). */
export function zodiacSaleFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_ZODIAC_NETWORK === 'mainnet' && env.COZMC_ZODIAC_MAINNET === '1', net = mainnet ? MAINNET : TESTNET
  const { algod, indexer } = publicNode(net)
  const copies = createMintService({
    db, origin: accountConfig.origin, kind: ZODIAC_KIND, algod, indexer, mainnet,
    lowBalanceAlgo: num(env.COZMC_ZODIAC_LOW_BALANCE_ALGO, 5, n => Number.isFinite(n) && n >= 0),
    issuerMnemonic: env.COZMC_ZODIAC_ISSUER_MNEMONIC, managerAddress: env.COZMC_ZODIAC_MANAGER, issuerAddress: env.COZMC_ZODIAC_ISSUER_ADDRESS || null,
  })
  return createZodiacSale({ db, copies, algod, indexer, terms, mainnet, dailyCap: num(env.COZMC_ZODIAC_DAILY_CAP, 200, n => Number.isInteger(n) && n >= 0) })
}

/** The Holo cards from the Studio (holo-mint.mjs): on the Zodiac sale's network and from its minting wallet, for they are the cards of its copies. What they cost and who is paid stands in
    holo-mint.json. Limit: COZMC_HOLO_DAILY_CAP (100 new cards a day). */
export function holoMintFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_ZODIAC_NETWORK === 'mainnet' && env.COZMC_ZODIAC_MAINNET === '1', { algod, indexer } = publicNode(mainnet ? MAINNET : TESTNET), { origin } = accountConfig
  const cards = createMintService({ db, origin, kind: HOLO_KIND, algod, indexer, mainnet,
    issuerMnemonic: env.COZMC_ZODIAC_ISSUER_MNEMONIC, managerAddress: env.COZMC_ZODIAC_MANAGER, issuerAddress: env.COZMC_ZODIAC_ISSUER_ADDRESS || null })
  return createHoloMint({ db, cards, algod, indexer, terms: holoTerms, origin, mainnet, dailyCap: num(env.COZMC_HOLO_DAILY_CAP, 100, n => Number.isInteger(n) && n >= 0) })
}
