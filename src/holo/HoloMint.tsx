/* "Mint this look" in the Holo Studio: whoever holds a copy of the Zodiac editions can have it as a Holo card, in the look that is on the screen, as an NFT of its own (the server is
   /api/holo-mint). Trying looks needs none of this. HoloStudio.tsx loads this file only in a build made for it (flags.ts), and shows it for the Zodiac artworks.

   How a purchase goes, as in the Zodiac sale (zodiac/ZodiacSale.tsx):
   - "Mint this look" fixes the look as it is now. The server draws its picture and its video, which this page asks for and shows. Only when the buyer wants that very card it is made (wallets
     look at it from that moment on), and offered for about nine minutes. Nothing is paid by any of this;
   - the page builds the purchase itself (lib/holoMint.ts) and shows everything about it, with the very picture the NFT will have, before the wallet is asked;
   - once the wallet has signed, the server is asked once more, and what is sent is kept in this browser BEFORE it is sent (lib/sentPayments.ts);
   - while it may be on its way there is nothing to buy with. What became of it only the network itself says.
   A card leaves the minting wallet once, so nobody can pay twice for it. Whatever goes wrong before sending, one sentence is true, and stands beside every reason: NOTHING. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import file from '../../netlify/cozmling/holo-mint.json'
import { EXPLORER_TX, TESTNET_ALGOD } from '../config'
import { AccountRequestError } from '../cozmling/account/accountClient'
import { WalletAccess, signingScheme, useWalletVerification, type AccessWords } from '../cozmling/account/walletSession'
import { isLoadFailure } from '../lib/crash'
import { refusedByNetwork } from '../lib/errors'
import { short } from '../lib/format'
import type { Offer, Purchase } from '../lib/holoMint'
import { QuantumFeeError, isQuantum, txnFeeMicro } from '../lib/pq'
import { ROUNDS_LEFT, askServer, backToPanel, lost, notSigned, sentPayments, setLeft, useLeft, whatBecame, within, type Net, type Sent } from '../lib/sentPayments'
import { ZODIAC_SALE } from '../zodiac/flags'
import { signName } from '../zodiac/purchase.mjs'
import '../zodiac/zodiac-sale.css'
import { leanDesign, sameDesign, type Design } from './design.mjs'
import { ASSET_DEPOSIT, BUYERS, priceMicro, type HoloTerms } from './purchase.mjs'
import './holo-mint.css'

const ENDPOINT = '/api/holo-mint', TERMS: HoloTerms = file, PRICE = priceMicro(TERMS)
/** With fewer rounds than this left of an offer a new one is asked for, before the wallet is. */
const ROUNDS_TO_SIGN = 100
/** While pictures and card are being made: how long until the page asks again, in ms, and how often. A picture may take a minute to draw (PICTURE). */
const MAKING = 3000, MAKING_TRIES = 40, PICTURE = 75_000
const AGAIN = 10_000

/* ---------------- what the server says ---------------- */

/** A Zodiac copy that the wallet holds. card: its Holo card, if it has one already. */
type Copy = { assetId: number; name: string; sign: string; copy: number; card: { assetId: number; name: string } | null }
type Shop = { net: Net; issuer: string; payTo: string; algoMicro: number; paused: boolean; closed: string | null; signedIn: boolean; copies: Copy[] | null }
type Making = { what: string; look: string; image: string; video: string; ready?: { image: boolean; video: boolean } }

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0, isText = (x: unknown): x is string => typeof x === 'string' && x !== ''
function readShop(r: Record<string, unknown> | null): Shop | null {
  if (!r || (r.network !== 'mainnet' && r.network !== 'testnet') || !isText(r.issuer) || !isText(r.payTo) || !isCount(r.algoMicro) || (r.closed !== null && !isText(r.closed))) return null
  const copies = Array.isArray(r.copies) ? (r.copies as Copy[]).filter(c => c && isCount(c.assetId) && isCount(c.copy) && isText(c.name) && isText(c.sign) && (!c.card || isCount(c.card.assetId))) : null
  return { net: r.network, issuer: r.issuer, payTo: r.payTo, algoMicro: r.algoMicro, paused: r.paused === true, closed: r.closed as string | null, signedIn: r.signedIn === true, copies }
}
/** Why nothing can be minted just now, or ''. */
function whyClosed(shop: Shop) {
  if (shop.paused) return REASONS.paused
  if (shop.closed || (shop.net === 'mainnet' && !TERMS.approved)) return REASONS.not_open
  return shop.algoMicro !== PRICE || (shop.net === 'mainnet' && (shop.payTo !== TERMS.payTo || shop.issuer !== TERMS.issuer)) ? 'The server’s terms aren’t the ones this page knows, so nothing can be minted here. Reload the page.' : ''
}

/** Sent from this browser, until it is known what became of it. */
type Kept = Sent & { name: string; sign: string; copyId: number; assetId: number; image: string }
const { all: remembered, remember, forget, changed, canRemember, useAll: useRemembered } = sentPayments<Kept>('cozmc-holo-offer:')

/* ---------------- words ---------------- */

const NOTHING = 'Nothing was paid.', UNREADABLE = 'The server’s answer can’t be read. Reload the page and try again.'
const WORDS: AccessWords = {
  purpose: 'holo', title: 'Your wallet', connect: 'Connect the wallet that holds your Zodiac NFT. Connecting never pays anything.',
  verify: 'Verify your wallet: it signs a short message, which costs nothing and never pays anything.', signOut: 'Sign out', signIn: 'Use Pera or Lute to sign in and mint.',
}
const T = (net: Net) => net === 'testnet' ? 'TestNet ' : ''
const algo = (net: Net, micro: number) => `${(micro / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${T(net)}ALGO`
const txLink = (net: Net, txid: string) => net === 'mainnet' ? EXPLORER_TX(txid) : `https://lora.algokit.io/testnet/transaction/${txid}`
const assetLink = (net: Net, assetId: number) => net === 'mainnet' ? `https://allo.info/asset/${assetId}` : `https://lora.algokit.io/testnet/asset/${assetId}`
const clock = (at: Date) => at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })

/** A reason for the buyer, shown as it is. paid: this was paid from elsewhere, so NOTHING isn't said. */
class Say extends Error { paid: boolean; constructor(words: string, paid = false) { super(words); this.paid = paid } }
const codeOf = (error: unknown) => error instanceof AccountRequestError ? (error.payload as { error?: string } | null)?.error ?? '' : ''
const isSignedOut = (error: unknown) => error instanceof AccountRequestError && error.status === 401
const REASONS: Record<string, string> = {
  design_invalid: 'This look can’t be read. Reload the page and try again.',
  own_wallet: 'This wallet belongs to the mint itself, so it can’t buy a card.',
  copy_unknown: 'This isn’t a copy of the Zodiac editions.',
  copy_not_held: 'This wallet doesn’t hold this Zodiac NFT any more.',
  already_framed: 'This Zodiac NFT has its Holo card already. Each one can have only one.',
  too_many_looks: 'You have tried to mint many looks today. Come back tomorrow, or choose one of those.',
  not_enough_funds: 'This wallet doesn’t have enough ALGO for this.',
  offer_missing: 'The server doesn’t know this offer any more. Press the button again for a new one.',
  daily_cap_reached: 'Today’s Holo cards are all minted. The next ones can be minted tomorrow, from 00:00 UTC on.',
  issuer_low: 'Minting is waiting for a top-up of its minting wallet. Try again later.',
  disabled: 'Minting is switched off right now.', paused: 'Minting isn’t open right now.', not_open: 'Minting isn’t open yet.',
  temporarily_unavailable: 'The server can’t reach the network just now. Try again in a moment.',
}
function reason(error: unknown) {
  const known = REASONS[codeOf(error)]
  if (known) return known
  if (error instanceof Say || error instanceof QuantumFeeError || (error instanceof Error && error.name === 'OfferError')) return error.message
  if (isLoadFailure(error)) return 'A part of this page couldn’t be loaded. Reload the page and try again.'
  return lost(error) && !refusedByNetwork(error) ? 'The server or the network didn’t answer. Try again in a moment.' : 'That couldn’t be finished just now. Try again in a moment.'
}

/* ---------------- the panel ---------------- */

type Look = (wallet: string | null) => Promise<Shop | null>
type Props = { artworkId: string; sign: string; design: Design }

/** artworkId, sign: of the artwork on the card; design: the look that is on the screen. */
export function HoloMint(props: Props) {
  const { activeAddress, activeWallet, isReady } = useWallet(), id = useId()
  const [shop, setShop] = useState<Shop | null>(null), [state, setState] = useState<'asking' | 'open' | 'off' | 'lost'>('asking')
  const asked = useRef(0), who = useRef<string | null>(null), heard = useRef(false)
  /** Asks the server as this wallet, or as nobody; only the newest answer counts. */
  const look = useCallback<Look>(async wallet => {
    who.current = wallet
    const n = ++asked.current, newest = () => n === asked.current
    try {
      const found = readShop(await askServer(ENDPOINT, wallet))
      if (newest()) { heard.current = true; if (found) setShop(found); setState(found ? 'open' : 'off') }
      return found
    } catch (error) { if (newest()) setState(codeOf(error) === 'disabled' ? 'off' : 'lost'); throw error }
  }, [])
  const waiting = state === 'asking' || state === 'lost' || !!shop?.paused
  useEffect(() => {
    const now = () => { if (!document.hidden) void look(who.current).catch(() => {}) }
    if (!heard.current) now()
    if (!waiting) return
    const timer = setInterval(now, AGAIN)
    return () => clearInterval(timer)
  }, [look, waiting])
  const kept = useRemembered(), address = isReady && activeWallet ? activeAddress : null, net = shop?.net ?? 'mainnet'
  if (state === 'off' && !kept.length) return null
  return (
    <section className="panel zs-box holo-mint" aria-labelledby={id}>
      <header className="panel__head"><h2 id={id} tabIndex={-1}>Mint this look</h2><span className="muted small">NFT{net === 'testnet' && ' · TestNet'}</span></header>
      <p className="zs-price"><b>{algo(net, PRICE)}</b> <span className="muted small">in one payment, plus network fees</span></p>
      <p className="small">If you hold the {signName(props.sign)} Zodiac NFT, you can turn it into a Holo card, just as it looks here: a new NFT with its own picture and video. Your Zodiac NFT stays in your wallet, and it can have one Holo card, once.</p>
      {net === 'testnet' && <p className="muted small">A TestNet rehearsal: TestNet assets have no value.</p>}
      {!shop ? <>
        {kept.map(p => <OnItsWay key={p.ref} {...p}>The server isn’t answering right now. Come back later to see what became of it.</OnItsWay>)}
        <p className="small" role="status">{state === 'asking' ? 'Asking the server…' : 'The server isn’t answering just now. This page asks again by itself.'}</p>
      </> : <WalletPanel key={`${net}:${address ? `${activeWallet?.walletKey}:${address}` : 'visitor'}`} {...props} address={address} shop={shop} silent={state === 'lost'} look={look} />}
    </section>
  )
}

function WalletPanel({ address, shop, silent, look, ...props }: Props & { address: string | null; shop: Shop; silent: boolean; look: Look }) {
  const { activeWallet, activeAccount, signData } = useWallet(), canSign = !!activeWallet?.canSignData
  const session = useWalletVerification(address, canSign ? signData : undefined, signingScheme(activeAccount?.emptySignature))
  const kept = useRemembered(), wallet = session.verified ? address : null, left = useLeft(), [unsent, setUnsent] = useState(''), [turn, setTurn] = useState(0)
  const closed = whyClosed(shop)
  const told = <>
    {left && <p className="small zs-note" role="alert">An earlier request that you approved in your wallet wasn’t sent, because you had left the panel that asked for it. {NOTHING}</p>}
    {!wallet && unsent && <p className="small zs-note" role="alert">{unsent}</p>}
    {silent && <p className="small zs-note" role="alert">The server isn’t answering just now. This page asks again by itself.</p>}
  </>
  if (wallet) return <Minting key={turn} {...props} wallet={wallet} shop={shop} closed={closed} look={look} told={told} onBack={() => setTurn(n => n + 1)} onSignedOut={why => { setUnsent(why); session.invalidate() }} />
  return (
    <div className="zs-do">
      {kept.filter(p => p.net === shop.net && (!address || p.wallet === address)).map(p => <OnItsWay key={p.ref} {...p}>{address ? 'Verify your wallet to see what became of it.' : `Connect the wallet you paid with (${short(p.wallet)}) to see what became of it.`}</OnItsWay>)}
      {told}
      {closed && <p role="status">{closed}</p>}
      {/* (paused, it may still be open for this visitor's wallet alone) */}
      {(!closed || shop.paused) && <WalletAccess address={address} canSign={canSign} state={session} words={WORDS} />}
    </div>
  )
}

/** A purchase that was sent, and nobody knows yet what became of it. */
const OnItsWay = ({ name, net, txid, children }: Pick<Kept, 'name' | 'net' | 'txid'> & { children?: ReactNode }) => (
  <div className="zs-sent" role="status">
    <p><b>Your payment for {name} may be on its way; don’t pay again.</b></p>
    <p className="small">{children ?? 'This page finds out by itself: usually within seconds, and at the latest when the offer has run out, about nine minutes after it was made. The payment and the NFT go through together or not at all.'}</p>
    <p className="small"><a className="link" href={txLink(net, txid)} target="_blank" rel="noreferrer">Look for the payment on the explorer</a></p>
  </div>
)

/** What the buyer is shown before paying. design: the look it is for. */
type Review = { offer: Offer; purchase: Purchase; design: Design; copy: Copy }
/** The finished pictures of a look, before the card is made in it. */
type Drawn = { design: Design; copy: Copy; image: string; video: string }
type Step = '' | 'draw' | 'card' | 'recheck' | 'sign' | 'send'
const LABELS: Record<Exclude<Step, ''>, string> = { draw: 'Drawing your card…', card: 'Making your card…', recheck: 'Checking once more…', sign: 'Approve in your wallet…', send: 'Sending…' }

function Minting({ artworkId, sign, design, wallet, shop, closed, look, told, onBack, onSignedOut }: Props & { wallet: string; shop: Shop; closed: string; look: Look; told: ReactNode; onBack: () => void; onSignedOut: (why: string) => void }) {
  const { activeAddress, signTransactions, algodClient } = useWallet(), { net } = shop, ids = useId()
  const [step, setStep] = useState<Step>(''), [note, setNote] = useState(''), [review, setReview] = useState<Review | null>(null), [shown, setShown] = useState<Drawn | null>(null), [preview, setPreview] = useState('')
  const [yours, setYours] = useState<Kept | null>(null), [chosen, setChosen] = useState(0)
  const alive = useRef(true), body = useRef<HTMLDivElement>(null), approved = useRef(false), connected = useRef(activeAddress), main = useRef(algodClient), signedOut = useRef(onSignedOut), showing = useRef(artworkId)
  connected.current = activeAddress; main.current = algodClient; signedOut.current = onSignedOut; showing.current = artworkId
  useEffect(() => { alive.current = true; return () => { alive.current = false; void look(null).catch(() => {}) } }, [look])
  const chain = useCallback(async () => {
    const algosdk = (await within(() => import('algosdk'))).default
    return net === 'mainnet' ? main.current : new algosdk.Algodv2('', TESTNET_ALGOD, '')
  }, [net])
  const mustBeVerifiedWallet = () => { if (!alive.current || connected.current !== wallet) throw new Say('Connect the verified wallet to continue.') }

  /** The server as it is now, with the copies this wallet holds. */
  const refresh = useCallback(async () => {
    const now = await look(wallet)
    if (alive.current && now && !now.signedIn) throw new AccountRequestError(401, null)
    return now?.copies ?? []
  }, [look, wallet])
  const copies = shop.copies, unknown = copies === null
  useEffect(() => {
    if (!unknown) return
    const ask = () => { void refresh().catch(error => { if (alive.current && isSignedOut(error)) signedOut.current('') }) }
    ask()
    const timer = setInterval(ask, AGAIN)
    return () => clearInterval(timer)
  }, [refresh, unknown])
  const here = copies?.filter(c => c.sign === sign) ?? [], bare = here.filter(c => !c.card), framed = here.filter(c => c.card), copy = bare.find(c => c.assetId === chosen) ?? bare[0]

  /* ---- purchases on their way ---- */

  const kept = useRemembered().filter(p => p.wallet === wallet && p.net === net), [sent, setSent] = useState<Kept[]>(kept), all = [...sent, ...kept.filter(p => !sent.some(s => s.ref === p.ref))]
  useEffect(() => { if (all.length > sent.length) setSent(all) })
  const open = useRef(all), checks = useRef(0), [round, setRound] = useState(0)
  open.current = all
  const settle = (p: Kept) => { forget(p); setSent(list => list.filter(s => s.ref !== p.ref)) }
  /** What became of each: the network's own word decides, never the server's (which is asked first, so that it looks as well). */
  const findOut = useCallback(async () => {
    for (const p of open.current) {
      let taken = false
      try { taken = (await askServer(ENDPOINT, wallet, { ref: p.ref }) as { offer?: { taken?: boolean } } | null)?.offer?.taken === true } catch (error) { if (isSignedOut(error)) { signedOut.current(''); return } }
      const became = await chain().then(algod => whatBecame(algod, p)).catch(() => '')
      if (!alive.current) return
      if (became === 'landed') { settle(p); setYours(p); setNote('') }
      else if (taken) { settle(p); setNote(`${p.name} was minted in another look meanwhile, so this one didn’t go through. ${NOTHING}`) }
      else if (became === 'never') { settle(p); setNote(`Your payment for ${p.name} didn’t go through. ${NOTHING} You can start again.`) }
      else continue
      void refresh().catch(() => {})
    }
    changed()
    if (alive.current) setRound(n => n + 1)
  }, [wallet, chain, refresh])
  const waiting = all.length > 0
  useEffect(() => {
    if (!waiting) { checks.current = 0; return }
    const timer = setTimeout(() => { void findOut() }, checks.current++ ? checks.current < 20 ? 3000 : 15_000 : 800)
    return () => clearTimeout(timer)
  }, [waiting, round, findOut])

  /* ---- minting ---- */

  async function run(task: () => Promise<unknown>) {
    setNote(''); setLeft(false); approved.current = false
    try { await task() } catch (error) {
      if (!alive.current) return
      if (isSignedOut(error)) { signedOut.current(`${approved.current ? 'Your sign-in ended while your wallet was open, so what you approved wasn’t sent.' : 'Your sign-in has ended. Verify your wallet again.'} ${NOTHING}`); return }
      if (codeOf(error)) { setReview(null); await refresh().catch(() => {}) }
      if (error instanceof QuantumFeeError) setReview(null)
      const need = PRICE + BUYERS * txnFeeMicro(wallet) + ASSET_DEPOSIT
      setNote(`${codeOf(error) === 'not_enough_funds' ? `This needs ${algo(net, need)} free in your wallet: ${algo(net, PRICE)} to pay, the rest for network fees and what is held back for the NFT.` : reason(error)}${error instanceof Say && error.paid ? '' : ` ${NOTHING}`}`)
    } finally { if (alive.current) { setStep(''); setPreview('') } else if (approved.current) setLeft(true) }
  }
  const record = ({ ref, payTxid, lastValid, name, sign, copyId, assetId, image }: Offer): Kept => ({ ref, txid: payTxid, lastValid, wallet, net, name, sign, copyId, assetId, image })
  function follow(offer: Offer) { approved.current = false; setLeft(false); setReview(null); setShown(null); setSent(list => [...list.filter(s => s.ref !== offer.ref), record(offer)]) }
  async function build(offer: Offer, of: Copy, given: Design) {
    const { buildPurchase, lookOf } = await within(() => import('../lib/holoMint')), algod = await chain(), look = await lookOf(artworkId, given)
    return within(() => buildPurchase(algod, offer, { wallet, net, sign: of.sign, copy: of.copy, copyId: of.assetId, look, issuer: shop.issuer, payTo: shop.payTo }))
  }
  /** Has a picture drawn, if it isn't yet. One that isn't ready in time is asked for again. */
  const drawn = (address: string) => within(signal => fetch(address, { signal, cache: 'no-store' }).then(async r => { await r.arrayBuffer(); return r.ok }), PICTURE).catch(() => false)
  /** This copy's card in this look: its finished pictures, or, once the buyer wants it (final), an offer with time enough to sign it. null: it has been paid already. */
  async function askFor(of: Copy, given: Design, final: false): Promise<Drawn | null>
  async function askFor(of: Copy, given: Design, final: true): Promise<Review | null>
  async function askFor(of: Copy, given: Design, final: boolean): Promise<Drawn | Review | null> {
    for (let tries = 0; tries < MAKING_TRIES; tries++) {
      mustBeVerifiedWallet()
      const said = await askServer(ENDPOINT, wallet, { copy: of.assetId, design: leanDesign(given), final, quantum: isQuantum(wallet) }), offer = said?.offer as Offer | undefined, making = said?.making as Making | undefined
      if (!offer && !(making && isText(making.image) && isText(making.video))) throw new Say(UNREADABLE)
      if (making?.what === 'pictures') {
        if (making.ready?.image && making.ready.video) { if (final) throw new Say(UNREADABLE); return { design: given, copy: of, image: making.image, video: making.video } }
        setStep('draw')
        // (each has a function of its own; the picture is there first, and is shown)
        await Promise.all([making.ready?.image || drawn(making.image).then(ok => { if (ok && alive.current) setPreview(making.image) }), making.ready?.video || drawn(making.video)])
        if (tries) await new Promise(done => setTimeout(done, MAKING))
        continue
      }
      setStep('card')
      if (offer) {
        let purchase: Purchase | null
        try { purchase = await build(offer, of, given) } catch (error) { if (error instanceof Error && error.name === 'OfferTakenError') { follow(offer); return null } throw error }
        if (purchase && purchase.lastValid - purchase.round >= ROUNDS_TO_SIGN) return { offer, purchase, design: given, copy: of }
      }
      await new Promise(done => setTimeout(done, MAKING))
    }
    throw new Say('Making the card takes longer than usual. Press the button again in a moment.')
  }
  /** Step 1: the finished pictures. */
  const start = (of: Copy) => run(async () => {
    setStep('draw'); setYours(null); setShown(null)
    mustBeVerifiedWallet()
    if ((await refresh()).some(c => c.assetId === of.assetId && c.card)) throw new Say(REASONS.already_framed)
    if (remembered().some(p => p.wallet === wallet && p.net === net)) return changed()
    const about = artworkId, next = await askFor(of, design, false)
    if (next && alive.current && showing.current === about) setShown(next)
  })
  /** Step 2: the buyer wants this very card. It is made, and exactly what it takes is shown. The wallet isn't asked for anything yet. */
  const make = ({ design: given, copy: of }: Drawn) => run(async () => {
    setStep('card')
    const about = artworkId, next = await askFor(of, given, true)
    if (next && alive.current && showing.current === about) setReview(next)
  })
  const stateOf = async (ref: string) => {
    const offer = (await askServer(ENDPOINT, wallet, { ref }))?.offer as (Offer & { taken?: boolean }) | undefined
    if (offer?.ref !== ref) throw new Say(UNREADABLE)
    return offer.taken ? 'over' : offer.status
  }
  const facts = ({ offer, purchase }: Review) => JSON.stringify([offer.assetId, offer.copyId, offer.look, offer.algoMicro, offer.payTo, purchase.networkFeeMicro])
  /** Step 3: checked once more with the server and the network, signed, checked again (the wallet may have taken minutes), kept, and only then sent. */
  const pay = (shown: Review) => run(async () => {
    setStep('recheck')
    mustBeVerifiedWallet()
    if (!canRemember()) throw new Say('This browser won’t let the page keep a record of your payment. Allow this site to store data (or leave the private window) and try again.')
    const algod = await chain(), roundsLeft = async (p: Purchase) => p.lastValid - Number((await within(() => algod.status().do())).lastRound)
    const tried = build(shown.offer, shown.copy, shown.design).then(p => p ? 'good' : 'bad', error => {
      if (error instanceof Error && error.name === 'OfferTakenError') return 'taken'
      if (error instanceof Error && error.name === 'OfferError') return 'bad'
      throw error
    })
    const [state, rounds, whole] = await Promise.all([stateOf(shown.offer.ref), roundsLeft(shown.purchase), tried])
    if (state === 'sold' || whole === 'taken') return follow(shown.offer)
    let now = shown
    if (state !== 'open' || rounds < ROUNDS_TO_SIGN || whole === 'bad') {
      const next = await askFor(shown.copy, shown.design, true)
      if (!next) return
      now = next
      setReview(now)
      if (facts(now) !== facts(shown)) throw new Say('The details have changed since you looked. Check them and confirm again.')
    }
    mustBeVerifiedWallet()
    setStep('sign')
    const { offer, purchase } = now
    let signed: (Uint8Array | null)[]
    try { signed = await signTransactions(purchase.txns, purchase.txns.map((_, i) => i).slice(0, BUYERS)) } catch (error) { throw new Say(notSigned(error, 'nothing was sent')) }
    const group = (await import('../lib/holoMint')).signedPurchase(purchase, signed)
    approved.current = true
    setStep('recheck')
    if (!(await roundsLeft(purchase) >= ROUNDS_LEFT)) throw new Say('Approving took too long, so nothing was sent. To have your wallet asked again, press the button again.')
    const last = await stateOf(offer.ref)
    if (last === 'sold' || remembered().some(p => p.ref === offer.ref)) { follow(offer); throw new Say('This card was paid from another tab or device while your wallet was open, so what you approved here wasn’t sent.', true) }
    if (last !== 'open') { setReview(null); throw new Say('The offer ended while your wallet was open, so nothing was sent.') }
    mustBeVerifiedWallet()
    const own = record(offer)
    if (!remember(own)) { forget(own); throw new Say('This browser wouldn’t keep a record of your payment, so it wasn’t sent.') }
    approved.current = false
    setStep('send'); follow(offer)
    try { await within(() => algod.sendRawTransaction(group).do()) } catch (error) {
      // no answer, or one that says nothing: it may be on its way, and findOut() finds out
      if (refusedByNetwork(error)) { settle(own); throw new Say('The network refused it: your wallet may not hold the Zodiac NFT any more, or its Holo card has been minted meanwhile.') }
    }
  })

  /* ---- what is on the screen ---- */

  const busy = step !== '', paying = step === 'recheck' || step === 'sign' || step === 'send', other = !!review && (!sameDesign(review.design, design) || review.copy.sign !== sign)
  // another look or another artwork: what was offered isn't what is on the screen any more. (While it is being paid the details stay: they are what the wallet was asked for)
  useEffect(() => { if (other && !paying) setReview(null) }, [other, paying])
  const stale = !!shown && (!sameDesign(shown.design, design) || shown.copy.sign !== sign)
  useEffect(() => { if (stale && !paying) setShown(null) }, [stale, paying])
  useEffect(() => { if (!paying) { setYours(null); setNote('') } }, [artworkId])
  const now = all[0], view = now && !(review && paying && step !== 'send') ? 'sent' : review ? 'review' : shown ? 'drawn' : yours ? 'yours' : 'start', was = useRef(view)
  useLayoutEffect(() => { if (was.current !== view) { was.current = view; if (view !== 'start') backToPanel(body.current, body.current?.querySelector('h3')) } }, [view])
  useEffect(() => { if (note) body.current?.querySelector('.zs-note:last-of-type')?.scrollIntoView({ block: 'nearest', behavior: 'instant' }) }, [note])
  const picture = view === 'drawn' ? shown!.image : review?.offer.image ?? now?.image ?? yours?.image
  return (
    <div className="zs-do" ref={body} tabIndex={-1}>
      {view === 'start' ? <>
        {closed ? <p role="status">{closed}</p> : !copies ? <p className="small muted" role="status">Looking up your Zodiac NFTs…</p> : <>
          {framed.map(c => <p key={c.assetId} className="small zs-links"><b>{c.name}</b> is framed: <a className="link" href={assetLink(net, c.card!.assetId)} target="_blank" rel="noreferrer">{c.card!.name}</a></p>)}
          {copy ? <>
            {bare.length > 1 && <label className="holo-mint__which">Your NFT <select value={copy.assetId} disabled={busy} onChange={e => setChosen(Number(e.target.value))}>{bare.map(c => <option key={c.assetId} value={c.assetId}>{c.name}</option>)}</select></label>}
            <div className="zs-actions"><button type="button" className="btn btn--fire" aria-disabled={busy} aria-describedby={`${ids}next`} onClick={() => { if (!busy) void start(copy) }}>{busy ? LABELS[step as Exclude<Step, ''>] : `Mint this look on ${copy.name}`}</button></div>
            {step === 'draw' && <p className="state state--load"><span className="blink">▮</span> Your card’s picture and video are being drawn. This takes up to a minute.</p>}
            {busy && preview && <img className="holo-mint__card" src={preview} alt="Your Holo card" width={1080} height={1512} />}
            <p id={`${ids}next`} className="muted small">You see the finished card and every detail before your wallet is asked for anything.</p>
          </> : !framed.length && <p role="status">This wallet doesn’t hold {/^[AEIOU]/.test(signName(sign)) ? 'an' : 'a'} {signName(sign)} Zodiac NFT, which this Holo card needs.{ZODIAC_SALE && <> <a className="link" href={`#/zodiac/${sign}`}>See the {signName(sign)} NFT</a></>}</p>}
        </>}
      </> : <>
        <h3 tabIndex={-1}>{view === 'drawn' ? 'Is this your card?' : view === 'review' ? 'Check before you pay' : view === 'sent' ? 'On its way' : `${yours!.name} is yours`}</h3>
        {picture && <img className="holo-mint__card" src={picture} alt="Your Holo card, as the NFT shows it" width={1080} height={1512} />}
        {view === 'drawn' && <>
          <p className="small">This picture and <a className="link" href={shown!.video} target="_blank" rel="noreferrer">this video</a> are what your NFT will show, for good. To change something, change it in the Studio.</p>
          <div className="zs-actions">
            <button type="button" className="btn btn--fire" aria-disabled={busy} onClick={() => { if (!busy) void make(shown!) }}>{busy ? LABELS[step as Exclude<Step, ''>] : 'Yes, make this card'}</button>
            <button type="button" className="btn btn--ghost" aria-disabled={busy} onClick={() => { if (!busy) { setNote(''); setShown(null) } }}>Go back</button>
          </div>
          <p className="muted small">Nothing is paid yet: next you see every cost.</p>
        </>}
        {view === 'sent' && all.map(p => <OnItsWay key={p.ref} {...p} />)}
        {view === 'review' && review && <Details {...review} net={net} wallet={wallet}>
          <div className="zs-actions">
            <button type="button" className="btn btn--fire" aria-disabled={busy} onClick={() => { if (!busy) void pay(review) }}>{busy ? LABELS[step as Exclude<Step, ''>] : `Pay ${algo(net, review.offer.algoMicro)}`}</button>
            <button type="button" className="btn btn--ghost" aria-disabled={busy && step !== 'sign'} onClick={() => { if (step === 'sign') onBack(); else if (!busy) { setNote(''); setReview(null) } }}>Go back</button>
          </div>
          {step === 'sign' && <p className="small">Nothing is sent until you approve it in your wallet. If it doesn’t open, go back and try again.</p>}
        </Details>}
        {view === 'yours' && <>
          <p>It is in your wallet, with its picture and video. Your Zodiac NFT is still there too.</p>
          <p className="small zs-links"><a className="link" href={assetLink(net, yours!.assetId)} target="_blank" rel="noreferrer">See the NFT on the explorer</a> <a className="link" href={txLink(net, yours!.txid)} target="_blank" rel="noreferrer">See the payment</a></p>
        </>}
      </>}
      {told}{note && <p className="small zs-note" role="alert">{note}</p>}
      <p className="sr-only" role="status">{busy ? LABELS[step as Exclude<Step, ''>] : view === 'yours' ? `${yours!.name} is yours.` : ''}</p>
    </div>
  )
}

/** Everything about a purchase, before the wallet is asked. */
function Details({ offer: { name, algoMicro, payTo, video }, purchase, copy, net, wallet, children }: Review & { net: Net; wallet: string; children: ReactNode }) {
  return (
    <>
      <p className="small"><b>{name}</b>, a new collectible NFT of your {copy.name}. This picture and <a className="link" href={video} target="_blank" rel="noreferrer">this video</a> are what it shows, for good. Its details name “{TERMS.credit}” as the artist; the copyright in the artwork stays with the artist.</p>
      <dl className="zs-details">
        <div><dt>You pay</dt><dd><b>{algo(net, algoMicro)}</b> <span>once, to COZMC’s team wallet: <span className="zs-address">{payTo}</span></span></dd></div>
        <div><dt>Proof</dt><dd><b>{copy.name} stays yours</b> <span>Your wallet also shows a transfer of it from you to yourself. That only proves that you hold it.</span></dd></div>
        <div><dt>Network fees</dt><dd><b>{algo(net, purchase.networkFeeMicro)}</b> <span>for your three steps.{isQuantum(wallet) && ' This is a quantum account: the network charges three times the usual fee for each of its transactions.'}</span></dd></div>
        <div><dt>Held back</dt><dd><b>{algo(net, ASSET_DEPOSIT)}</b> <span>of your balance while you keep the new NFT.</span></dd></div>
        <div><dt>Good until</dt><dd><b>about {clock(new Date(purchase.until))}</b></dd></div>
        <div><dt>All or nothing</dt><dd><span>The NFT comes to your wallet in the same step as the payment: either both happen, or neither does. Afterwards neither can be undone.</span></dd></div>
      </dl>
      {children}
    </>
  )
}
