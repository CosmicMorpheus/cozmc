/* Buying the Holo card of a Zodiac copy: one group of four transactions, which Algorand carries out whole or not at all (src/holo/purchase.mjs says what each of them does). The buyer
   signs the first three: they accept the card, pay for it, and show that they hold the copy by sending it to themself. The fourth, which sends the card to them, is the minting
   wallet's, and the server signs it before the buyer signs anything.
   As in the Zodiac sale (lib/zodiacSale.ts) all of them are built here, from what the page knows by itself: the price and who is paid from the terms (netlify/cozmling/holo-mint.json),
   the copy that was chosen, the look that is on the screen, and the wallet that buys. The server's offer is only compared with that. */
import algosdk from 'algosdk'
import file from '../../netlify/cozmling/holo-mint.json'
import { SITE_URL } from '../config'
import listed from '../../netlify/cozmling/holo-artworks.json'
import { designText, type Design } from '../holo/design.mjs'
import { ASSET_DEPOSIT, AT, BUYERS, UNIT, cardName, priceMicro, purchaseGroup, termsFault, type HoloTerms } from '../holo/purchase.mjs'
import { checkQuantumSignatures, simulateGroup, txnFeeMicro } from './pq'
import type { Net } from './sentPayments'

/** The server's offer (POST /api/holo-mint): the card of one copy in one look, for one wallet, while its window is open. */
export interface Offer {
  ref: string; status: string
  serial: number; name: string; sign: string; copy: number; copyId: number; look: string; assetId: number; image: string; video: string
  network: Net; issuer: string; payTo: string; algoMicro: number
  /** microALGO for each of the buyer's three transactions; and what the network asks for the minting wallet's */
  fee: number; minFee: number
  firstValid: number; lastValid: number; genesisId: string; genesisHash: string
  /** the fourth transaction, signed: base64 */
  signed: string; payTxid: string; sendTxid: string
}
/** What the page goes by, whatever an offer says. issuer and payTo: as the shop named them when it opened; on MainNet they must be the ones of the
    terms as well (issuer: as soon as they name one). */
export interface Known { wallet: string; net: Net; sign: string; copy: number; copyId: number; look: string; issuer: string; payTo: string }
export interface Purchase {
  /** All four, so that the wallet can show them; it signs the first three (BUYERS). */
  txns: algosdk.Transaction[]
  /** The fourth, signed, as it was checked here: what goes to the node after the buyer's. */
  theirs: Uint8Array
  /** What the buyer's three cost, in microALGO. */
  networkFeeMicro: number
  /** The last round it can land in, about when that is (in ms), and the round the node was at a moment ago. */
  lastValid: number; until: number; round: number
}

/** How long an offer is good for, in rounds: about 9 minutes; and how long a round takes, in ms. */
const VALID_ROUNDS = 200, ROUND = 2800
/** The fingerprint of an artwork in a look, as the server makes it (netlify/cozmling/holo-mint.mjs, lookOf): the page finds out by itself whether the offer is for what is on the screen. */
export async function lookOf(artworkId: string, design: Design) {
  const artwork = listed.find(a => a.id === artworkId)
  if (!artwork) return refuse('its artwork')
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${artwork.id} ${artwork.art.sha256} ${designText(design)}`))
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 32)
}
/** What a wallet needs for a purchase, in microALGO: the price, its three network fees, and what is held back for the card. */
export const needed = (price: number, wallet: string, sp?: algosdk.SuggestedParams) => price + BUYERS * txnFeeMicro(wallet, sp) + ASSET_DEPOSIT
const ZERO_ADDRESS = algosdk.Address.zeroAddress().toString()

/** Why there is nothing to sign, in words for the buyer. */
export class OfferError extends Error { name = 'OfferError' }
/** The network has this very purchase already, though the server may not have seen it yet. */
export class OfferTakenError extends Error { name = 'OfferTakenError' }
const refuse = (what: string): never => {
  throw new OfferError(`The shop’s offer isn’t what this page sells (${what}), so your wallet wasn’t asked for anything. Reload the page and try again.`)
}
const isId = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) > 0
const isWallet = (a: unknown) => typeof a === 'string' && algosdk.isValidAddress(a) && a !== ZERO_ADDRESS

/** Throws OfferError unless this is the offer the page would make itself: the card of the chosen copy in the chosen look, at the price of the terms. */
function checkOffer(offer: Offer, known: Known, terms: HoloTerms) {
  const main = known.net === 'mainnet'
  if (!offer || offer.status !== 'open' || typeof offer.ref !== 'string' || !/^[A-Za-z0-9-]{1,64}$/.test(offer.ref)) refuse('its reference')
  if (offer.network !== known.net) refuse('its network')
  if (termsFault(terms) || offer.algoMicro !== priceMicro(terms)) refuse('the price')
  if (main && !terms.approved) refuse('its price isn’t approved yet')
  if (!isWallet(offer.payTo) || offer.payTo !== known.payTo || (main && offer.payTo !== terms.payTo)) refuse('who is paid')
  if (offer.copyId !== known.copyId || offer.sign !== known.sign || offer.copy !== known.copy) refuse('its Zodiac copy')
  if (offer.look !== known.look) refuse('its look')
  if (!isId(offer.serial) || offer.name !== cardName(known.sign, known.copy)) refuse('its name')
  if (!isId(offer.assetId)) refuse('its asset')
  if (!isWallet(offer.issuer) || offer.issuer !== known.issuer || (main && offer.issuer !== terms.issuer)) refuse('who made it')
  if (!isId(offer.firstValid) || !isId(offer.lastValid) || offer.lastValid <= offer.firstValid || offer.lastValid - offer.firstValid > VALID_ROUNDS) refuse('how long it is good for')
  if (!isId(offer.fee) || !isId(offer.minFee)) refuse('the network fee')
}

/** Is the asset the card it is said to be? One of one, made by the minting wallet, with the card's name and its address on this site, and nobody can freeze it
    or take it back. */
function checkCard({ params }: algosdk.modelsv2.Asset, offer: Offer, site: string) {
  if (params?.creator !== offer.issuer) refuse('who made it')
  if (params!.total !== 1n || Number(params!.decimals) !== 0) refuse('there is more than one of it')
  if (params!.unitName !== UNIT || params!.name !== offer.name || params!.url !== `${site}/api/holo-meta/${offer.serial}#arc3`) refuse('its name')
  if (params!.freeze || params!.clawback || params!.defaultFrozen) refuse('it could be frozen or taken back')
}

/** The node's refusal of the dry run, as something the buyer can act on. at: which of the four it refused. need: what the wallet needs, in microALGO. */
function explain(msg: string, at: number, network: Net, need: number) {
  const short = /overspend|below min|balance .* below/i.test(msg)
  if (/txn dead/i.test(msg)) return 'This offer has ended. Press the button again for a new one.'
  if (at === AT.send) return short ? 'The shop couldn’t finish this purchase just now. Try again in a few minutes.' : 'This copy has its Holo card already, so another one can’t be minted.'
  if (at === AT.hold) return 'This wallet doesn’t hold this Zodiac copy any more.'
  if (short) return `This wallet needs about ${(need / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${network === 'mainnet' ? '' : 'TestNet '}ALGO free for this.`
  return `The network wouldn’t take it (${msg.slice(0, 160)}).`
}

/**
 * The purchase that the wallet is asked to sign, from the server's offer. Refuses anything unexpected (OfferError), and lets the node try the whole
 * group before the wallet sees it. null: the node doesn't have the card yet, which was made a moment ago.
 */
export async function buildPurchase(algod: algosdk.Algodv2, offer: Offer, known: Known, terms: HoloTerms = file): Promise<Purchase | null> {
  checkOffer(offer, known, terms)
  const { wallet, net } = known, { ref, issuer, payTo, assetId, copyId, algoMicro, fee, minFee, firstValid, lastValid } = offer
  // (without its assets: a node doesn't list those of a collector, who may have thousands)
  const [sp, account, asset] = await Promise.all([algod.getTransactionParams().do(), algod.accountInformation(wallet).exclude('all').do(),
    algod.getAssetByID(assetId).do().catch((e: { status?: number; response?: { status?: number } }) => { if ((e?.status ?? e?.response?.status) === 404) return null; throw e })])
  if (sp.genesisID !== `${net}-v1.0` || offer.genesisId !== sp.genesisID || offer.genesisHash !== algosdk.bytesToBase64(sp.genesisHash!)) refuse('its network')
  // exactly what the network asks of this account for one transaction (three times as much of a quantum one). What the fourth costs is the minting wallet's affair
  if (fee !== txnFeeMicro(wallet, sp)) refuse('the network fee')
  if (!asset) return null
  checkCard(asset, offer, net === 'mainnet' ? SITE_URL : location.origin)

  const txns = purchaseGroup(algosdk, { ref, buyer: wallet, issuer, payTo, assetId, copyId, algoMicro, fee, minFee, firstValid, lastValid, genesisID: sp.genesisID!, genesisHash: sp.genesisHash! })
  let theirs: algosdk.SignedTransaction | null = null
  try { theirs = algosdk.decodeSignedTransaction(algosdk.base64ToBytes(offer.signed)) } catch { /* not a signed transaction */ }
  // an id is made from everything that is in a transaction, the group's fingerprint too: one other word in any of the four, and it is another
  if (!theirs || theirs.txn.txID() !== txns[AT.send].txID() || !(theirs.sig || theirs.msig || theirs.lsig || theirs.pqsig)) refuse('the shop’s own part of it')
  if (offer.payTxid !== txns[AT.pay].txID() || offer.sendTxid !== txns[AT.send].txID()) refuse('the shop’s own part of it')

  const { failureMessage, failedAt } = await simulateGroup(algod, txns.slice(0, BUYERS), account.authAddr?.toString() ?? null, [theirs!])
  if (/already in ledger/i.test(failureMessage ?? '')) throw new OfferTakenError('The network has this purchase already.')
  if (failureMessage) throw new OfferError(explain(failureMessage, Number(failedAt?.[0] ?? 0), net, needed(algoMicro, wallet, sp)))
  const round = Number(sp.firstValid)
  return { txns, theirs: algosdk.encodeMsgpack(theirs!), networkFeeMicro: BUYERS * fee, lastValid, until: Date.now() + (lastValid - round) * ROUND, round }
}

/** What goes to the node: the buyer's three, which must be signed exactly as they were asked for (it throws if not), and the minting wallet's. Also learns from
    the signatures whether the account is a quantum one (QuantumFeeError: its fee was too low). */
export function signedPurchase({ txns, theirs }: Purchase, signed: (Uint8Array | null)[]): Uint8Array[] {
  // (for the one it isn't asked to sign, a wallet gives null or nothing)
  const mine = signed.filter((x): x is Uint8Array => !!x)
  const exact = mine.length === BUYERS && mine.every((bytes, i) => {
    try {
      const s = algosdk.decodeSignedTransaction(bytes)
      return s.txn.txID() === txns[i].txID() && !!(s.sig || s.msig || s.lsig || s.pqsig)
    } catch { return false }
  })
  if (!exact) throw new OfferError('Your wallet didn’t sign exactly what was asked, so nothing was sent.')
  checkQuantumSignatures(mine)
  return [...mine, theirs]
}
