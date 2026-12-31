/* The sale of the Zodiac editions: its terms, and a purchase as one group of three transactions that Algorand carries out whole or not at all
   (docs/zodiac-sale.md). The buyer signs the first two:
     1. the buyer accepts the copy         a transfer of 0 of it, to themself
     2. the buyer pays the price           to the team's wallet
     3. the minting wallet sends the copy  to the buyer
   The server builds this group to sign its part of it, the third, before the buyer signs anything. The page builds it from what it knows by itself, to
   compare (src/lib/zodiacSale.ts): both with this one file. algosdk is given in, so that the page loads it only when it's needed. */

/** How the notes of the copies' creation and of their purchases begin. */
export const NOTE = 'cozmc:zodiac:v1'
/** The copies' unit name. */
export const UNIT = 'ZODIAC'
/** Aries to Pisces, as everywhere on the site. */
export const SIGNS = Object.freeze(['aries', 'taurus', 'gemini', 'cancer', 'leo', 'virgo', 'libra', 'scorpio', 'sagittarius', 'capricorn', 'aquarius', 'pisces'])
/** "Aries" */
export const signName = sign => sign.charAt(0).toUpperCase() + sign.slice(1)
/** What a copy is called on the chain, for good: "Zodiac Aries #7". */
export const copyName = (sign, copy) => `Zodiac ${signName(sign)} #${copy}`

/** The places of the transactions in the group, and how many of them the buyer signs: the first two. */
export const AT = Object.freeze({ accept: 0, pay: 1, send: 2 })
export const BUYERS = 2
/** What the network holds back in a wallet for each asset it has accepted, in microALGO. */
export const ASSET_DEPOSIT = 100_000

/** What is wrong with the terms of the sale (netlify/cozmling/zodiac-sale.json), in words, or null. A wallet's address is checked where algosdk is. */
export function termsFault(terms) {
  const whole = (n, most) => Number.isSafeInteger(n) && n > 0 && n <= most
  if (!terms || typeof terms !== 'object') return 'there are none'
  if (!whole(terms.supply, 10_000)) return 'supply must be a whole number of copies'
  if (typeof terms.algo !== 'number' || !whole(Math.round(terms.algo * 1e6), 1e12) || Math.round(terms.algo * 1e6) / 1e6 !== terms.algo) return 'algo must be a price in ALGO'
  if (typeof terms.payTo !== 'string' || !/^[A-Z2-7]{58}$/.test(terms.payTo)) return 'payTo must be a full wallet address'
  if (terms.issuer !== null && (typeof terms.issuer !== 'string' || !/^[A-Z2-7]{58}$/.test(terms.issuer))) return 'issuer must be a full wallet address, or null'
  if (terms.issuer === terms.payTo) return 'issuer and payTo must be different wallets'
  if (typeof terms.credit !== 'string' || !terms.credit.trim()) return 'credit must name who the artwork is credited to'
  if (typeof terms.approved !== 'boolean') return 'approved must be true or false'
  return null
}
/** What a copy costs, in microALGO. */
export const priceMicro = terms => Math.round(terms.algo * 1e6)

/** The group. fee: for each of the buyer's two; minFee: what the network asks for one ordinary transaction, here the minting wallet's. */
export function purchaseGroup(algosdk, { ref, buyer, issuer, payTo, assetId, algoMicro, fee, minFee, firstValid, lastValid, genesisID, genesisHash }) {
  const paying = micro => ({ fee: BigInt(micro), minFee: BigInt(minFee), flatFee: true, firstValid: BigInt(firstValid), lastValid: BigInt(lastValid), genesisID, genesisHash })
  const note = part => new TextEncoder().encode(`${NOTE}:${part}:${ref}`), send = algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject
  return algosdk.assignGroupID([
    send({ sender: buyer, receiver: buyer, assetIndex: assetId, amount: 0, suggestedParams: paying(fee) }),
    algosdk.makePaymentTxnWithSuggestedParamsFromObject({ sender: buyer, receiver: payTo, amount: algoMicro, note: note('pay'), suggestedParams: paying(fee) }),
    send({ sender: issuer, receiver: buyer, assetIndex: assetId, amount: 1, note: note('sale'), suggestedParams: paying(minFee) }),
  ])
}
