/* The Starprint and player card mint services as the site's settings describe them, for the mint endpoints and the
   hourly watch. Each has its own network switch, limits and pause. */
import algosdk from 'algosdk'
import { createMintService, MAINNET, TESTNET } from './mint.mjs'
import { CARD_KIND } from './card-mint.mjs'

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
/** Which network player cards are minted on: MainNet only with both switches (Mark's). */
export const cardNetwork = (env = process.env) => (env.COZMC_CARD_NETWORK === 'mainnet' && env.COZMC_CARD_MAINNET === '1' ? 'mainnet' : 'testnet')

export function cardMintServiceFor(accountConfig, db, env = process.env) {
  const mainnet = cardNetwork(env) === 'mainnet'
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
