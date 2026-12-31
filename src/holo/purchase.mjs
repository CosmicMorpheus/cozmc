/* A Holo card from the Studio: its terms, and its purchase as one group of four transactions that Algorand carries out whole or not at all. The buyer signs the
   first three:
     1. the buyer accepts the card              a transfer of 0 of it, to themself
     2. the buyer pays the price                to the team's wallet
     3. the buyer sends the copy to themself    1 of the Zodiac copy that the card shows: the network refuses the whole group if they don't hold it
     4. the minting wallet sends the card       to the buyer
   The server builds this group to sign the fourth, before the buyer signs anything. The page builds it from what it knows by itself, to compare: both with this one
   file. algosdk is given in, so that the page loads it only when it's needed. */
import { signName } from '../zodiac/purchase.mjs'

/** How the notes of the cards' creation and of their purchases begin. */
export const NOTE = 'cozmc:zframe:v1'
/** The cards' unit name. */
export const UNIT = 'ZFRAME'
/** What a card is called on the chain, for good: "Framed Aries #7". */
export const cardName = (sign, copy) => `Framed ${signName(sign)} #${copy}`

/** The places of the transactions in the group, and how many of them the buyer signs: the first three. */
export const AT = Object.freeze({ accept: 0, pay: 1, hold: 2, send: 3 })
export const BUYERS = 3
/** What the network holds back in a wallet for each asset it has accepted, in microALGO. */
export const ASSET_DEPOSIT = 100_000

/** What is wrong with the terms (netlify/cozmling/holo-mint.json), in words, or null. */
export function termsFault(terms) {
  const address = text => typeof text === 'string' && /^[A-Z2-7]{58}$/.test(text)
  if (!terms || typeof terms !== 'object') return 'there are none'
  const micro = Math.round(terms.algo * 1e6)
  if (typeof terms.algo !== 'number' || !Number.isSafeInteger(micro) || micro <= 0 || micro > 1e12 || micro / 1e6 !== terms.algo) return 'algo must be a price in ALGO'
  if (!address(terms.payTo)) return 'payTo must be a full wallet address'
  if (terms.issuer !== null && !address(terms.issuer)) return 'issuer must be a full wallet address, or null'
  if (terms.issuer === terms.payTo) return 'issuer and payTo must be different wallets'
  if (typeof terms.credit !== 'string' || !terms.credit.trim()) return 'credit must name who the artwork is credited to'
  if (typeof terms.approved !== 'boolean') return 'approved must be true or false'
  return null
}
/** What a card costs, in microALGO. */
export const priceMicro = terms => Math.round(terms.algo * 1e6)

/** The group. assetId: the card; copyId: the Zodiac copy it shows. fee: for each of the buyer's three; minFee: what the network asks for one ordinary transaction, here the
    minting wallet's. */
export function purchaseGroup(algosdk, { ref, buyer, issuer, payTo, assetId, copyId, algoMicro, fee, minFee, firstValid, lastValid, genesisID, genesisHash }) {
  const paying = micro => ({ fee: BigInt(micro), minFee: BigInt(minFee), flatFee: true, firstValid: BigInt(firstValid), lastValid: BigInt(lastValid), genesisID, genesisHash })
  const note = part => new TextEncoder().encode(`${NOTE}:${part}:${ref}`), send = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject
  return algosdk.assignGroupID([
    send({ sender: buyer, receiver: buyer, assetIndex: assetId, amount: 0, suggestedParams: paying(fee) }),
    algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: buyer, receiver: payTo, amount: algoMicro, note: note('pay'), suggestedParams: paying(fee) }),
    send({ sender: buyer, receiver: buyer, assetIndex: copyId, amount: 1, note: note('hold'), suggestedParams: paying(fee) }),
    send({ sender: issuer, receiver: buyer, assetIndex: assetId, amount: 1, note: note('sale'), suggestedParams: paying(minFee) }),
  ])
}
