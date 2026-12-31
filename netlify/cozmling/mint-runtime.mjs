/* The Starprint, player card and Zodiac mint services as the site's settings describe them, for the mint endpoints and the
   hourly watch. Each has its own network switch, limits and pause. */
import algosdk from 'algosdk'
import { createMintService, MAINNET, TESTNET } from './mint.mjs'
import { CARD_KIND } from './card-mint.mjs'
import { ZODIAC_KIND, ZODIAC_PRICE_MICRO, zodiacIpfsMissing } from './zodiac-mint.mjs'

const num = (value, fallback, ok) => { const n = Number(value ?? ''); return value != null && value !== '' && ok(n) ? n : fallback }

export function mintServiceFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_STARPRINT_NETWORK === 'mainnet' && env.COZMC_STARPRINT_MAINNET === '1'
  const net = mainnet ? MAINNET : TESTNET
  return createMintService({
    db, origin: accountConfig.origin,
    dailyCap: num(env.COZMC_STARPRINT_DAILY_CAP, 20, n => Number.isInteger(n) && n >= 0),
    monthlyBudgetAlgo: num(env.COZMC_STARPRINT_MONTHLY_BUDGET_ALGO, null, n => Number.isFinite(n) && n > 0),
    lowBalanceAlgo: num(env.COZMC_STARPRINT_LOW_BALANCE_ALGO, 2, n => Number.isFinite(n) && n >= 0),
    algod: new algosdk.Algodv2('', net.algod, ''), indexer: new algosdk.Indexer('', net.indexer, ''),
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
    algod: new algosdk.Algodv2('', net.algod, ''), indexer: new algosdk.Indexer('', net.indexer, ''),
    mainnet, issuerMnemonic: env.COZMC_CARD_ISSUER_MNEMONIC || env.COZMC_STARPRINT_ISSUER_MNEMONIC,
    managerAddress: env.COZMC_CARD_ISSUER_MNEMONIC ? env.COZMC_CARD_MANAGER : env.COZMC_STARPRINT_MANAGER,
    issuerAddress: (env.COZMC_CARD_ISSUER_MNEMONIC ? env.COZMC_CARD_ISSUER_ADDRESS : env.COZMC_STARPRINT_ISSUER_ADDRESS) || null,
  })
}

/** Zodiac limited editions (zodiac-mint.mjs): TestNet unless COZMC_ZODIAC_NETWORK=mainnet AND COZMC_ZODIAC_MAINNET=1.
    Their own issuer, always (Mark's call, 31 Dec 2026): COZMC_ZODIAC_ISSUER_MNEMONIC (secret), COZMC_ZODIAC_ISSUER_ADDRESS
    and COZMC_ZODIAC_MANAGER, never the Starprints' or the cards'. The 20 ALGO price goes to COZMC_ZODIAC_PAY_TO, the
    team's wallet, which MainNet needs (on TestNet, without it, the price goes to the preview's issuer).
    Limits: COZMC_ZODIAC_DAILY_CAP (default 200) and COZMC_ZODIAC_MONTHLY_BUDGET_ALGO (none by default). */
export function zodiacMintServiceFor(accountConfig, db, env = process.env) {
  const mainnet = env.COZMC_ZODIAC_NETWORK === 'mainnet' && env.COZMC_ZODIAC_MAINNET === '1'
  const net = mainnet ? MAINNET : TESTNET
  const payTo = (env.COZMC_ZODIAC_PAY_TO ?? '').trim() || null
  if (mainnet && !payTo) throw Object.assign(new Error('MainNet Zodiac sales need the wallet they are paid to.'), { code: 'mint_setup_no_pay_to' })
  // each copy's picture is fixed when it's minted: MainNet sales wait until every sign's picture is pinned on IPFS
  if (mainnet && zodiacIpfsMissing().length) throw Object.assign(new Error('MainNet Zodiac sales need every picture on IPFS.'), { code: 'mint_setup_zodiac_ipfs_missing' })
  return createMintService({
    db, origin: accountConfig.origin, kind: ZODIAC_KIND, feeMicro: ZODIAC_PRICE_MICRO, payTo,
    dailyCap: num(env.COZMC_ZODIAC_DAILY_CAP, 200, n => Number.isInteger(n) && n >= 0),
    monthlyBudgetAlgo: num(env.COZMC_ZODIAC_MONTHLY_BUDGET_ALGO, null, n => Number.isFinite(n) && n > 0),
    lowBalanceAlgo: num(env.COZMC_ZODIAC_LOW_BALANCE_ALGO, 2, n => Number.isFinite(n) && n >= 0),
    algod: new algosdk.Algodv2('', net.algod, ''), indexer: new algosdk.Indexer('', net.indexer, ''),
    mainnet, issuerMnemonic: env.COZMC_ZODIAC_ISSUER_MNEMONIC, managerAddress: env.COZMC_ZODIAC_MANAGER,
    issuerAddress: env.COZMC_ZODIAC_ISSUER_ADDRESS || null,
  })
}

/** The network Zodiac copies are sold on, without reading any key (for the public counts of copies left). */
export const zodiacNetwork = (env = process.env) => (env.COZMC_ZODIAC_NETWORK === 'mainnet' && env.COZMC_ZODIAC_MAINNET === '1' ? 'mainnet' : 'testnet')
