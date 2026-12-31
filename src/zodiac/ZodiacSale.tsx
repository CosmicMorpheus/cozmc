/* The sale of the Zodiac editions (#/zodiac and #/zodiac/<sign>; docs/zodiac-sale.md; the server is /api/zodiac-mint): one of the twelve
   artworks, what a numbered copy of it costs, and the way to buy one in a single step. Below it stands how many are sold.
   App.tsx loads this file only in a build made for the sale (flags.ts).

   How a purchase goes:
   - "Buy a copy" asks the server for an offer: one copy, for this wallet, for about nine minutes. The copy is made first if none is waiting,
     which takes a few seconds;
   - the page builds the purchase itself (lib/zodiacSale.ts): the buyer accepts the copy and pays, and the copy comes, in one group that
     Algorand carries out whole or not at all. Everything about it is shown before the wallet is asked, which signs the buyer's two;
   - once the wallet has signed, the server is asked once more, and what is sent is kept in this browser BEFORE it is sent
     (lib/sentPayments.ts). If it can't be kept, nothing is sent;
   - while it may be on its way there is nothing to buy with, in any tab. What became of it only the network itself says: it has it, or the
     offer's window has closed without it. Until then the page waits and says so.
   Nobody can pay twice for a copy (it leaves the minting wallet once), and two tabs or two presses are given the same offer. So whatever goes
   wrong before sending, one sentence is true, and stands beside every reason: NOTHING.
   Every request has a time limit (within), after which it counts as unanswered. */
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import file from '../../netlify/cozmling/zodiac-sale.json'
import { EXPLORER_TX, TESTNET_ALGOD } from '../config'
import { AccountRequestError } from '../cozmling/account/accountClient'
import { WalletAccess, signingScheme, useWalletVerification, type AccessWords } from '../cozmling/account/walletSession'
import { ZODIAC_STARPRINTS_ARTWORK, ZODIAC_STARPRINTS_COLLECTION } from '../gallery/additions/zodiac-starprints'
import { galleryHref } from '../gallery/model'
import { Picture } from '../gallery/parts'
import type { GalleryArtwork } from '../gallery/types'
import listed from '../holo/artworks.json'
import { isLoadFailure } from '../lib/crash'
import { refusedByNetwork } from '../lib/errors'
import { fmt, short } from '../lib/format'
import { QuantumFeeError, isQuantum, txnFeeMicro } from '../lib/pq'
import { ROUNDS_LEFT, askServer, backToPanel, lost, notSigned, sentPayments, setLeft, useLeft, whatBecame, within, type Net, type Sent } from '../lib/sentPayments'
import type { Offer, Purchase } from '../lib/zodiacSale'
import { ASSET_DEPOSIT, BUYERS, SIGNS, copyName, priceMicro, signName, type Terms } from './purchase.mjs'
import './zodiac-sale.css'

const ENDPOINT = '/api/zodiac-mint'
/** The terms of the sale: the server goes by the same file. */
const TERMS: Terms = file, PRICE = priceMicro(TERMS), ALL = SIGNS.length * TERMS.supply
/** Each sign's artwork, as the gallery has it. */
const ARTWORK = Object.fromEntries(SIGNS.map(sign => [sign, ZODIAC_STARPRINTS_ARTWORK.find(a => a.id === listed.find(l => l.sign === sign)?.id)!])) as Record<string, GalleryArtwork>
/** With fewer rounds than this left of an offer a new one is asked for, before the wallet is: time enough to read and approve it. */
const ROUNDS_TO_SIGN = 100
/** While a copy is being made: how long until the page asks again, in ms, and how often it asks before it says that this takes long. */
const MAKING = 3000, MAKING_TRIES = 40
/** So often a copy that somebody else has just bought isn't taken, if the shop offers it again: the network has that sale in a block within seconds, and not before that the shop knows. */
const GONE_TRIES = 4
/** How often the page looks at the shop by itself, in ms: while it doesn't answer or is paused; and otherwise, so that its numbers stay true. */
const AGAIN = 10_000, FRESH = 60_000

/* ---------------- what the server says ---------------- */

/** What everybody may know of the sale. closed: why nothing can be bought, or null. sold: how many copies of each sign, by the chain. */
type Shop = { net: Net; issuer: string; payTo: string; algoMicro: number; supply: number; paused: boolean; closed: string | null; sold: Record<string, number> }
/** A copy that a wallet has bought here. */
type Copy = { serial: number; name: string; sign: string; title: string; copy: number; assetId: number; payTxid: string }
/** The shop, and what it says to the wallet that asked (null: to nobody in particular). */
type Answer = { shop: Shop; wallet: string | null; signedIn: boolean; mine: Copy[] }

const isCount = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0, isText = (x: unknown): x is string => typeof x === 'string' && x !== ''
function readCopy(value: unknown): Copy | null {
  const c = value as Copy | null
  return c && [c.serial, c.copy, c.assetId].every(isCount) && [c.name, c.title, c.payTxid].every(isText) && SIGNS.includes(c.sign) ? c : null
}
/** The shop's answer, or null when it isn't one (something else answered) or isn't whole: the page shows nothing of it then. */
function readAnswer(r: Record<string, unknown> | null, wallet: string | null): Answer | null {
  const sold = r?.sold as Record<string, number> | null
  if (!r || (r.network !== 'mainnet' && r.network !== 'testnet') || !isText(r.issuer) || !isText(r.payTo) || !isCount(r.algoMicro) || !isCount(r.supply)
    || (r.closed !== null && !isText(r.closed)) || !sold || !SIGNS.every(s => isCount(sold[s]))) return null
  return { shop: { net: r.network, issuer: r.issuer, payTo: r.payTo, algoMicro: r.algoMicro, supply: r.supply, paused: r.paused === true, closed: r.closed, sold },
    wallet, signedIn: r.signedIn === true, mine: Array.isArray(r.mine) ? r.mine.flatMap(c => readCopy(c) ?? []) : [] }
}
const isSoldOut = (shop: Shop, sign: string) => shop.sold[sign] >= TERMS.supply
/** Does the shop sell by the terms that this page knows? If not, one of the two is from another version. */
const agrees = ({ net, issuer, payTo, algoMicro, supply }: Shop) => algoMicro === PRICE && supply === TERMS.supply && (net === 'testnet' || (payTo === TERMS.payTo && (!TERMS.issuer || issuer === TERMS.issuer)))
/** Why no copy of this artwork can be bought just now, or ''. */
function whyClosed(shop: Shop, sign: string) {
  // (also before the opening, while it is open for one wallet only)
  if (shop.paused) return `${REASONS.paused()} This page shows it by itself as soon as it is.`
  if (shop.closed === 'sold_out') return `All ${fmt(ALL)} copies are sold.`
  if (shop.closed || (shop.net === 'mainnet' && !TERMS.approved)) return REASONS.not_open()
  if (!agrees(shop)) return 'The shop’s terms aren’t the ones this page knows, so nothing can be bought here. Reload the page.'
  return isSoldOut(shop, sign) ? REASONS.sold_out() : ''
}

/* ---------------- purchases sent from this browser ---------------- */

/** txid: the buyer's payment. */
type Kept = Sent & Omit<Copy, 'payTxid'>
const { all: remembered, remember, forget, changed, canRemember, useAll: useRemembered } = sentPayments<Kept>('cozmc-zodiac-offer:')

/** Kept in this tab from when the wallet is asked until its answer is dealt with. Still there when the page is loaded, the page was reloaded
    meanwhile, as phones do with one that was left for the wallet's app. Whatever was approved there was never sent, and that is said, where the
    visitor is looking (bring), until something is pressed. */
const ASKED = 'cozmc-zodiac-asked'
const bring = (note: Element | null) => note?.scrollIntoView({ block: 'nearest', behavior: 'instant' })
const asking = (is: boolean) => { try { if (is) sessionStorage.setItem(ASKED, '1'); else sessionStorage.removeItem(ASKED) } catch { /* then it isn't said */ } }
let cutOff = false
try { cutOff = sessionStorage.getItem(ASKED) === '1' } catch { /* the same */ }

/* ---------------- words ---------------- */

/** True of everything that goes wrong before sending, and of what the network refuses: it stands beside every such reason. */
const NOTHING = 'Nothing was paid.', NOTHING_ELSE = 'Nothing was paid for that one.'
const UNREADABLE = 'The shop’s answer can’t be read. Reload the page and try again.'
const UNSENT = {
  signedOut: 'Your sign-in ended while your wallet was open, so what you approved wasn’t sent.',
  elsewhere: 'This copy was bought from another tab or device while your wallet was open, so what you approved here wasn’t sent.',
  left: 'An earlier request that you approved in your wallet wasn’t sent, because you had left the page that asked for it.',
}
const WORDS: AccessWords = {
  purpose: 'zodiac', title: 'Your wallet', connect: 'Connect your Algorand wallet to buy a copy. Connecting never pays anything.',
  verify: 'Verify your wallet: it signs a short message, which costs nothing and never pays anything.', signOut: 'Sign out', signIn: 'Use Pera or Lute to sign in and buy a copy.',
}
const T = (net: Net) => net === 'testnet' ? 'TestNet ' : ''
const algo = (net: Net, micro: number) => `${(micro / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })} ${T(net)}ALGO`
const txLink = (net: Net, txid: string) => net === 'mainnet' ? EXPLORER_TX(txid) : `https://lora.algokit.io/testnet/transaction/${txid}`
const assetLink = (net: Net, assetId: number) => net === 'mainnet' ? `https://allo.info/asset/${assetId}` : `https://lora.algokit.io/testnet/asset/${assetId}`
/** "14:05", as the visitor's own clock has it. */
const clock = (at: Date) => at.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
/** Whom the NFT's own details name: the site credits the artist by another name, so this is said wherever it says what a buyer gets. */
const CREDITED = `The NFT’s own details name “${TERMS.credit}” as the artist.`

/** A reason for the buyer, shown as it is. paid: another tab or device has paid all the same, so NOTHING isn't said. */
class Say extends Error { paid: boolean; constructor(words: string, paid = false) { super(words); this.paid = paid } }
type Refusal = { error?: string }
const refusalOf = (error: unknown) => error instanceof AccountRequestError ? error.payload as Refusal | null : null
const REASONS: Record<string, () => string> = {
  sign_unknown: () => 'This artwork isn’t for sale.',
  own_wallet: () => 'This wallet belongs to the sale itself, so it can’t buy a copy.',
  disabled: () => 'The sale is switched off right now.',
  offer_missing: () => 'The shop doesn’t know this offer any more. Press the button again for a new one.',
  already_yours: () => 'This wallet has bought its copy of this artwork already. Each wallet can buy one of each sign.',
  sold_out: () => `All ${TERMS.supply} copies of this artwork are sold. You can choose another sign.`,
  not_open: () => 'The sale isn’t open yet.',
  daily_cap_reached: () => 'Today’s copies are all sold. The next ones can be bought tomorrow, from 00:00 UTC on.',
  issuer_low: () => 'The sale is waiting for a top-up of its minting wallet. Try again later.',
  paused: () => 'The sale isn’t open right now.',
  temporarily_unavailable: () => 'The shop can’t reach the network just now. Try again in a moment.',
}
/** Refusals that the panel itself says as well, once it has asked the shop again. */
const TOLD = ['sign_unknown', 'already_yours', 'sold_out', 'not_open', 'paused', 'disabled']
function reason(error: unknown) {
  const refusal = refusalOf(error), known = refusal?.error && REASONS[refusal.error]
  if (known) return known()
  // by its name: lib/zodiacSale.ts is loaded only when it's needed
  if (error instanceof Say || error instanceof QuantumFeeError || (error instanceof Error && error.name === 'OfferError')) return error.message
  // (the site was updated while this page was open: its files have other names now)
  if (isLoadFailure(error)) return 'A part of this page couldn’t be loaded. Reload the page and try again.'
  return lost(error) && !refusedByNetwork(error) ? 'The shop or the network didn’t answer. Try again in a moment.' : 'That couldn’t be finished just now. Try again in a moment.'
}
const isSignedOut = (error: unknown) => error instanceof AccountRequestError && error.status === 401

/* ---------------- the page ---------------- */

/** asking: it hasn't answered yet; off: there is no sale here (any more); lost: it doesn't answer. */
type State = 'asking' | 'open' | 'off' | 'lost'
type Look = (wallet: string | null) => Promise<Answer | null>

/** sign: as the address names it, or null. */
export function ZodiacSale({ sign: named }: { sign: string | null }) {
  const sign = SIGNS.find(s => s === named?.toLowerCase().split(/[?&]/)[0]) ?? SIGNS[0], art = ARTWORK[sign]
  const [answer, setAnswer] = useState<Answer | null>(null)                             // the shop as it last answered
  const [state, setState] = useState<State>('asking')                                    // how its newest answer was
  const asked = useRef(0), heard = useRef(0), who = useRef<string | null>(null)
  /** Asks the shop, as this wallet or as nobody, and from then on the page goes on asking as whoever that was: it can be open for one wallet alone
      (docs/zodiac-sale.md, "Switches"). Answers can overtake each other: an older one never takes the place of a newer one, nor does one for
      somebody else than the page asks as by now. */
  const look = useCallback<Look>(async wallet => {
    who.current = wallet
    const n = ++asked.current, tell = (found: Answer | null, how: State) => { if (n < heard.current || who.current !== wallet) return; heard.current = n; if (found) setAnswer(found); setState(how) }
    try {
      const found = readAnswer(await askServer(ENDPOINT, wallet), wallet)
      tell(found, found ? 'open' : 'off')
      return found
    } catch (error) {
      tell(null, refusalOf(error)?.error === 'disabled' ? 'off' : 'lost')
      throw error
    }
  }, [])
  const shop = answer?.shop ?? null, unrest = state === 'lost' || !!shop?.paused, off = state === 'off'
  useEffect(() => {
    const now = () => { if (!document.hidden) void look(who.current).catch(() => {}) }
    if (!heard.current) now()
    if (off) return   // that is an answer: it isn't asked again
    const timer = setInterval(now, unrest ? AGAIN : FRESH)
    document.addEventListener('visibilitychange', now)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', now) }
  }, [look, unrest, off])
  useEffect(() => { document.title = `${art.title}, ${signName(sign)} | COZMC` }, [art, sign])   // App.tsx leaves it to the page

  const numbers = state === 'open' ? shop : null                                         // (while it doesn't answer, no number of its is shown)
  return (
    <article className="zsale">
      <Signs current={sign} shop={numbers} mine={answer?.mine ?? []} />
      <div className="zsale__layout">
        <header className="page-head zsale__head">
          <p className="kicker">{ZODIAC_STARPRINTS_COLLECTION.name} · {signName(sign)}</p>
          <h1>{art.title}</h1>
          <p>{art.description} {TERMS.supply} numbered copies, {TERMS.algo}&nbsp;ALGO each.</p>
          <p className="small"><a className="link" href={galleryHref(ZODIAC_STARPRINTS_COLLECTION.id, art.id)}>Its meaning, in the gallery</a></p>
        </header>
        <figure className="zsale__art"><Picture key={art.id} image={art.image} className="zsale__img" sizes="(max-width: 480px) 320px, (max-width: 899px) 94vw, 560px" priority /></figure>
        <div className="zsale__panel"><Panel answer={answer} state={state} look={look} sign={sign} /></div>
      </div>
      <Progress shop={numbers} state={state} />
    </article>
  )
}

/** The twelve signs: the way from one artwork to another. mine: the copies of the wallet that is verified. */
function Signs({ current, shop, mine }: { current: string; shop: Shop | null; mine: Copy[] }) {
  // where the row scrolls (on a phone), the current one is in its middle
  const row = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const now = row.current?.querySelector('[aria-current]')
    if (row.current && now) { const a = row.current.getBoundingClientRect(), b = now.getBoundingClientRect(); row.current.scrollLeft += b.left + b.width / 2 - a.left - a.width / 2 }
  }, [current])
  return (
    <nav className="zs-signs" aria-label="The twelve signs" ref={row}>
      {SIGNS.map(sign => {
        const own = mine.some(c => c.sign === sign), tag = own ? 'Yours' : shop && isSoldOut(shop, sign) ? 'Sold out' : ''
        return (
          <a key={sign} href={`#/zodiac/${sign}`} aria-current={sign === current ? 'page' : undefined}>
            <img src={`/zodiac-signs/${sign}.webp`} alt="" width={96} height={96} decoding="async" />
            <span>{signName(sign)}</span>{tag && <> <em className={own ? 'is-yours' : undefined}>{tag}</em></>}
          </a>
        )
      })}
    </nav>
  )
}

/** How many copies are sold: only what the chain has confirmed, as the server has it. shop: null while there is no answer to go by. */
function Progress({ shop, state }: { shop: Shop | null; state: State }) {
  const id = useId(), sold = shop && SIGNS.reduce((n, s) => n + shop.sold[s], 0)
  if (state === 'off' && !shop) return null
  return (
    <section className="panel zs-progress" aria-labelledby={id}>
      <header className="panel__head"><h2 id={id}>The collection so far</h2><span className="muted small">{shop?.net === 'testnet' ? 'TestNet' : 'On Algorand'}</span></header>
      {state === 'lost' ? <p className="small" role="status">The shop isn’t answering just now, so how many copies are sold can’t be shown. This page asks again by itself.</p> : <>
        <div className="zs-bar">
          <p><b>All copies</b> <span>{sold === null ? '…' : `${fmt(sold)} of ${fmt(ALL)} sold, ${fmt(ALL - sold)} left`}</span></p>
          <Bar part={sold} of={ALL} />
        </div>
        <ul className="zs-bars" aria-label="Copies sold of each sign">
          {SIGNS.map(s => <li key={s} className="zs-bar"><p><b>{signName(s)}</b> <span>{shop ? `${shop.sold[s]} of ${TERMS.supply}` : '…'}</span></p><Bar part={shop && shop.sold[s]} of={TERMS.supply} /></li>)}
        </ul>
      </>}
    </section>
  )
}
/** Only to look at: the same stands beside it in words. */
const Bar = ({ part, of }: { part: number | null; of: number }) => <div className="zs-bar__track" aria-hidden="true"><i style={{ width: part ? `max(3px, ${Math.min(100, part / of * 100)}%)` : 0 }} /></div>

/* ---------------- the panel ---------------- */

function Panel({ answer, state, look, sign }: { answer: Answer | null; state: State; look: Look; sign: string }) {
  const { activeAddress, activeWallet, isReady } = useWallet()
  const kept = useRemembered()
  if (!answer) return (
    <ForSale sign={sign} shop={null}>
      {/* sent, and the shop can't be reached: never say nothing about it */}
      {kept.map(p => <OnItsWay key={p.ref} name={p.name} net={p.net} txid={p.txid}>{state === 'asking' ? 'This page is finding out what became of it…' : 'The shop isn’t answering right now. Come back to this page later to see what became of it.'}</OnItsWay>)}
      <p className="small" role="status">{state === 'asking' ? 'Asking the shop…' : state === 'lost' ? 'The shop isn’t answering just now. This page asks again by itself.' : 'The sale isn’t open right now. You can look at every artwork.'}</p>
    </ForSale>
  )
  const address = isReady && activeWallet ? activeAddress : null
  // a fresh panel for each wallet and each network, so nothing of one is ever shown as the other's
  return <WalletPanel key={`${answer.shop.net}:${address ? `${activeWallet?.walletKey}:${address}` : 'visitor'}`} address={address} answer={answer} state={state} look={look} sign={sign} />
}

function Frame({ title, net, yours = false, children }: { title: string; net: Net; yours?: boolean; children: ReactNode }) {
  const id = useId()
  return (
    <section className={`panel zs-box${yours ? ' zs-box--yours' : ''}`} aria-labelledby={id}>
      <header className="panel__head"><h2 id={id} tabIndex={-1}>{title}</h2><span className="muted small">NFT{net === 'testnet' && ' · TestNet'}</span></header>
      {children}
    </section>
  )
}
/** What a copy of the chosen artwork costs, how many are left, and what one gets; then whatever can be done about it. shop: null while there is no answer to go by. */
function ForSale({ sign, shop, children }: { sign: string; shop: Shop | null; children: ReactNode }) {
  const net = shop?.net ?? 'mainnet'
  return (
    <Frame title="Buy a copy" net={net}>
      <p className="zs-price"><b>{algo(net, PRICE)}</b> <span className="muted small">in one payment, plus network fees</span></p>
      <ul className="zs-facts">
        <li><b>This artwork</b> {shop ? `${Math.max(0, TERMS.supply - shop.sold[sign])} of ${TERMS.supply} left` : '…'}</li>
        <li><b>Each wallet</b> one of each sign</li>
      </ul>
      <p className="small">You get an NFT of this artwork with its own number, such as “{copyName(sign, 7)}”. {CREDITED} It’s a collectible copy: the artwork’s copyright stays with the artist.</p>
      {net === 'testnet' && <p className="muted small">A TestNet rehearsal: TestNet assets have no value. Set your wallet to TestNet; TestNet ALGO is free from the <a className="link" href="https://bank.testnet.algorand.network/" target="_blank" rel="noreferrer">TestNet faucet</a>.</p>}
      <div className="zs-do">{children}</div>
    </Frame>
  )
}

/** What a purchase does that this page has just sent, as far as it is known: 'sending', and 'taken' once the node has it. */
type Calm = 'sending' | 'taken'
/** A purchase that was sent, and nobody knows yet what became of it. calm: said while nothing speaks against it. */
function OnItsWay({ name, net, txid, calm, children }: { name: string; net: Net; txid: string; calm?: Calm | false; children?: ReactNode }) {
  if (calm) return (
    <div className="zs-sent zs-sent--calm" role="status">
      <p><b>Your purchase of {name} is {calm === 'taken' ? 'on its way' : 'being sent'}.</b></p>
      <p className="small">The network usually confirms it within seconds, and this page tells you. The payment and the NFT go through together or not at all.</p>
    </div>
  )
  return (
    <div className="zs-sent" role="status">
      <p><b>Your purchase of {name} may be on its way; don’t pay again.</b></p>
      <p className="small">{children ?? 'This page finds out by itself: usually within seconds, and at the latest when the offer has run out, about nine minutes after it was made. The payment and the NFT go through together or not at all.'}</p>
      <p className="small"><a className="link" href={txLink(net, txid)} target="_blank" rel="noreferrer">Look for its payment on the explorer</a></p>
    </div>
  )
}

function WalletPanel({ address, answer, state, look, sign }: { address: string | null; answer: Answer; state: State; look: Look; sign: string }) {
  const { activeWallet, activeAccount, signData } = useWallet(), { shop } = answer
  const canSign = !!activeWallet?.canSignData
  const session = useWalletVerification(address, canSign ? signData : undefined, signingScheme(activeAccount?.emptySignature))
  const kept = useRemembered(), wallet = session.verified ? address : null
  const [unsent, setUnsent] = useState(''), left = useLeft(), lookedUp = useRef(!address), [cut, setCut] = useState(cutOff)
  const [turn, setTurn] = useState(0)                                   // one more each time the visitor goes back while the wallet is asked
  if (!session.busy) lookedUp.current = true
  // why the wallet isn't verified stands below the button that was pressed (and nothing moves for what goes wrong by itself as the page comes)
  const access = useRef<HTMLDivElement>(null), pressed = useRef(false)
  useEffect(() => { if (session.problem && pressed.current) bring(access.current?.querySelector('[role="alert"]') ?? null) }, [session.problem])
  const silent = state === 'lost', closed = state === 'off' ? REASONS.disabled() : whyClosed(shop, sign)
  const told = <>
    {left && <p className="small zs-note" role="alert">{UNSENT.left} {NOTHING_ELSE}</p>}
    {cut && <p className="small zs-note" role="alert" ref={bring}>An earlier request to your wallet wasn’t sent, even if you approved it, because this page was reloaded meanwhile. {NOTHING_ELSE}</p>}
    {/* (until the wallet is verified again: then it is over, and beside a purchase it would no longer be true) */}
    {!wallet && unsent && <p className="small zs-note" role="alert">{unsent}</p>}
    {silent && <p className="small zs-note" role="alert">The shop isn’t answering just now. This page asks again by itself.</p>}
  </>
  // gone back from: a fresh one takes its place, and what the wallet still approves for the one that has gone isn't sent
  if (wallet) return <Buying key={turn} again={turn > 0} onBack={() => setTurn(n => n + 1)} wallet={wallet} answer={answer} silent={silent} closed={closed} look={look} sign={sign} told={told}
    onPress={() => { asking(false); cutOff = false; setCut(false) }} onSignedOut={why => { asking(false); setUnsent(why); session.invalidate() }} />
  return (
    <ForSale sign={sign} shop={silent ? null : shop}>
      {kept.filter(p => p.net === shop.net && (!address || p.wallet === address)).map(p => (
        <OnItsWay key={p.ref} name={p.name} net={p.net} txid={p.txid}>{address ? 'Verify your wallet to see what became of it.' : `Connect the wallet you bought it with (${short(p.wallet)}) to see what became of it.`}</OnItsWay>
      ))}
      {told}
      {closed && <p role="status">{closed}</p>}
      {/* paused, it may still be open for this visitor's wallet alone, and that shows only once it has signed in. (A wallet that is connected is looked up
          first, and nothing moves meanwhile) */}
      {(!closed || (shop.paused && state !== 'off' && lookedUp.current)) && <div ref={access} onClick={() => { pressed.current = true }}><WalletAccess address={address} canSign={canSign} state={session} words={WORDS} /></div>}
    </ForSale>
  )
}

/** What the buyer is shown before paying: the server's offer, and the purchase that the page has built from it. */
type Review = { offer: Offer; purchase: Purchase }
type Step = '' | 'offer' | 'recheck' | 'sign' | 'send' | 'funds'
const LABELS: Record<Exclude<Step, ''>, string> = { offer: 'Getting your copy…', recheck: 'Checking once more…', sign: 'Approve in your wallet…', send: 'Sending…', funds: 'Checking your balance…' }

/** again: it takes the place of one that was left while the wallet was asked. onBack: leaves this one so. onPress: something was pressed. */
function Buying({ wallet, answer, silent, closed, look, sign, told, again, onBack, onPress, onSignedOut }: { wallet: string; answer: Answer; silent: boolean; closed: string; look: Look; sign: string; told: ReactNode; again: boolean; onBack: () => void; onPress: () => void; onSignedOut: (why: string) => void }) {
  const { activeAddress, signTransactions, algodClient } = useWallet()
  const { shop } = answer, { net } = shop
  const mine = answer.wallet === wallet ? answer.mine : null             // what this wallet has bought here, the newest first; null: not known yet
  const [step, setStep] = useState<Step>('')
  const [making, setMaking] = useState('')                              // the copy that is being made just now, by its name
  // told: the panel says it too; paid: see Say
  const [note, setNote] = useState<{ words: string; told?: boolean; paid?: boolean } | null>(null)
  const [review, setReview] = useState<Review | null>(null)
  const [yours, setYours] = useState<Copy & { elsewhere?: true } | null>(null)   // bought just now, here or elsewhere
  const [funds, setFunds] = useState<number | null>(null)               // microALGO the wallet can spend; null while the node hasn't said
  const alive = useRef(true), body = useRef<HTMLDivElement>(null), ids = useId()
  // (gone from here, the page asks as nobody again)
  useEffect(() => { alive.current = true; return () => { alive.current = false; void look(null).catch(() => {}) } }, [look])
  const signedOut = useRef(onSignedOut)
  signedOut.current = onSignedOut

  const mainClient = useRef(algodClient)
  mainClient.current = algodClient
  const chain = useCallback(async () => {
    const algosdk = (await within(() => import('algosdk'))).default
    return net === 'mainnet' ? mainClient.current : new algosdk.Algodv2('', TESTNET_ALGOD, '')
  }, [net])
  const connected = useRef(activeAddress)
  connected.current = activeAddress
  /** Asked again after every wait: the wallet may have been switched, and this panel gone with it. */
  const mustBeVerifiedWallet = () => { if (!alive.current || connected.current !== wallet) throw new Say('Connect the verified wallet to continue.') }

  /** The shop as it is now: what this wallet has bought, also on another device or in another tab. */
  const refresh = useCallback(async (): Promise<Copy[]> => {
    const now = await look(wallet)
    if (alive.current && now && !now.signedIn) throw new AccountRequestError(401, null)      // the session has ended: verify again
    return now?.mine ?? []
  }, [look, wallet])
  // (the copy just bought isn't among them yet: the shop may see it a moment later than this page does)
  const unknown = mine === null || (!!yours && !mine.some(c => c.serial === yours.serial))
  useEffect(() => {
    if (!unknown) return
    const ask = () => { void refresh().catch(error => { if (alive.current && isSignedOut(error)) signedOut.current('') }) }
    ask()
    const timer = setInterval(ask, AGAIN)
    return () => clearInterval(timer)
  }, [refresh, unknown])

  /** What the wallet has for this; a node that doesn't answer is "not known". (Without its assets: a node doesn't list those of a collector, who may have thousands.) */
  const loadFunds = useCallback(async () => {
    try {
      const account = await chain().then(algod => within(() => algod.accountInformation(wallet).exclude('all').do()))
      if (alive.current) setFunds(Number(account.amount) - Number(account.minBalance ?? 0))
    } catch { if (alive.current) setFunds(null) }
  }, [chain, wallet])
  useEffect(() => { void loadFunds() }, [loadFunds])
  // the price, the fees of the buyer's two transactions, and what the network holds back for the copy
  const need = PRICE + BUYERS * txnFeeMicro(wallet) + ASSET_DEPOSIT
  const takes = `${algo(net, need)} free (${algo(net, PRICE)} to pay, the rest for network fees and what is held back for the NFT)`
  const missing = funds !== null && funds < need ? `Not enough ${T(net)}ALGO: a copy takes ${takes}, and this wallet has ${algo(net, Math.max(0, funds))} free.` : ''

  /* ---- purchases on their way ---- */

  /** Sent, from this tab or another, until it is known what became of them. One that another tab has settled is gone from the browser's
      memory, and is still asked about here. */
  const kept = useRemembered().filter(p => p.wallet === wallet && p.net === net)
  const [sent, setSent] = useState<Kept[]>(kept)
  const all = [...sent, ...kept.filter(p => !sent.some(s => s.ref === p.ref))]
  useEffect(() => { if (all.length > sent.length) setSent(all) })
  const open = useRef(all), checks = useRef(0), [round, setRound] = useState(0)
  open.current = all
  const settle = (p: Kept) => { forget(p); setSent(list => list.filter(s => s.ref !== p.ref)) }
  // the one that was sent here just now. Without word of it for a while it is no longer said that all is well
  const [calm, setCalm] = useState<{ ref: string; is: Calm } | null>(null)
  useEffect(() => { if (!calm) return; const timer = setTimeout(() => setCalm(null), calm.is === 'taken' ? 30_000 : 4000); return () => clearTimeout(timer) }, [calm])
  /** Asks what became of each. The network's own word decides, never the server's: once it has the payment, all three went through; once the
      window has closed without it, none did. The server is asked first all the same, so that it looks as well: the counts and the list of this
      wallet's copies are its. */
  const findOut = useCallback(async () => {
    for (const p of open.current) {
      let taken = false
      try { taken = (await askServer(ENDPOINT, wallet, { ref: p.ref }) as { offer?: { ref?: string; taken?: boolean } } | null)?.offer?.taken === true } catch (error) { if (isSignedOut(error)) { signedOut.current(''); return } }
      const became = await chain().then(algod => whatBecame(algod, p)).catch(() => '')
      if (!alive.current) return
      if (became === 'landed') { settle(p); setYours({ ...p, payTxid: p.txid }); setNote(n => n?.paid ? n : null) }
      // (two nodes can each take a payment for the same copy; the block has only one of them)
      else if (taken) { settle(p); setNote({ words: `Somebody else was faster and has just bought ${p.name}. ${NOTHING} Press the button again for the next copy.` }) }
      else if (became === 'never') { settle(p); setNote({ words: `Your purchase of ${p.name} didn’t go through. ${NOTHING} You can start again.` }) }
      else continue
      void refresh().catch(() => {}); void loadFunds()
    }
    changed()   // every look at the server is also a fresh look at what is kept here
    if (alive.current) setRound(n => n + 1)
  }, [wallet, chain, refresh, loadFunds])
  const waiting = all.length > 0
  useEffect(() => {
    if (!waiting) { checks.current = 0; return }
    const timer = setTimeout(() => { void findOut() }, checks.current++ ? checks.current < 20 ? 3000 : 15_000 : 800)
    return () => clearTimeout(timer)
  }, [waiting, round, findOut])

  /* ---- buying ---- */

  // the artwork that is on the page now
  const showing = useRef(sign)
  showing.current = sign
  /** The wallet has signed, and it hasn't been sent (yet). */
  const approved = useRef(false)
  /** looking: nothing is being paid yet, so what went wrong is said of the artwork it was asked for, and not of another that was chosen meanwhile. */
  async function run(task: () => Promise<unknown>, looking = false) {
    const about = showing.current
    setNote(null); setLeft(false); onPress()
    approved.current = false
    try { await task() } catch (error) {
      if (!alive.current) return
      const code = refusalOf(error)?.error ?? ''
      if (isSignedOut(error)) { signedOut.current(`${approved.current ? UNSENT.signedOut : 'Your sign-in has ended. Verify your wallet again.'} ${NOTHING}`); return }
      if (code) { setReview(null); await refresh().catch(() => {}) }
      // these details were made for an ordinary account: paid as they are, the network would refuse them again. The next press gets new ones
      if (error instanceof QuantumFeeError) setReview(null)
      if (code === 'not_enough_funds') void loadFunds()
      if (!looking || showing.current === about) {
        const paid = error instanceof Say && error.paid, whose = showing.current === about ? '' : `Your purchase of ${signName(about)}: `
        setNote({ words: `${whose}${code === 'not_enough_funds' ? `This wallet doesn’t have what a copy takes: ${takes}.` : reason(error)}${paid ? '' : ` ${NOTHING}`}`, told: TOLD.includes(code), paid })
      }
    } finally {
      if (alive.current) { setStep(''); setMaking('') } else if (approved.current) setLeft(true)   // whatever the reason was: this panel can't say it any more
    }
  }
  /** Kept from just before a purchase is sent until it is known what became of it. */
  const record = ({ ref, payTxid, lastValid, serial, name, sign, title, copy, assetId }: Offer): Kept => ({ ref, txid: payTxid, lastValid, wallet, net, serial, name, sign, title, copy, assetId })
  /** Sent, by this tab, another one or another device: from here on the page only finds out what became of it. */
  function follow(offer: Offer) { approved.current = false; setLeft(false); setReview(null); setSent(list => [...list.filter(s => s.ref !== offer.ref), record(offer)]) }
  /** The purchase that belongs to an offer of a sign's copy, checked by the page and tried by the node. null: the node doesn't have the copy yet. */
  async function build(offer: Offer, of: string) {
    const { buildPurchase } = await within(() => import('../lib/zodiacSale')), algod = await chain()
    return within(() => buildPurchase(algod, offer, { wallet, net, sign: of, title: ARTWORK[of].title, issuer: shop.issuer, payTo: shop.payTo }))
  }
  /** An offer for a copy of this sign, and time enough to sign it. null: it is bought already, or nobody waits for it any more (wanted). gone: a copy that somebody else has just bought. */
  async function offerFor(of: string, { wanted, gone = 0 }: { wanted?: () => boolean; gone?: number } = {}): Promise<Review | null> {
    for (let tries = 0; tries < MAKING_TRIES; tries++) {
      if (tries) await new Promise(done => setTimeout(done, MAKING))
      mustBeVerifiedWallet()
      if (wanted && !wanted()) return null
      const said = await askServer(ENDPOINT, wallet, { sign: of, quantum: isQuantum(wallet) }), offer = said?.offer as Offer | undefined, copy = said?.making as { name?: string } | undefined
      if (!offer && !copy) throw new Say(UNREADABLE)
      if (offer?.assetId === gone && tries < GONE_TRIES) continue
      if (alive.current) setMaking(copy?.name ?? offer?.name ?? '')
      if (!offer) continue                                              // it is still being made
      let purchase: Purchase | null
      try { purchase = await build(offer, of) } catch (error) {
        if (error instanceof Error && error.name === 'OfferTakenError') { follow(offer); return null }
        throw error
      }
      if (purchase && purchase.lastValid - purchase.round >= ROUNDS_TO_SIGN) return { offer, purchase }
    }
    throw new Say('Making the copy takes longer than usual. Press the button again in a moment.')
  }
  /** Step 1: a copy, and exactly what it takes. The wallet isn't asked for anything yet. */
  const start = () => run(async () => {
    setStep('offer')
    mustBeVerifiedWallet()
    // bought on another device or in another tab since the page last knew
    const had = (await refresh()).find(c => c.sign === sign)
    if (had) return setYours({ ...had, elsewhere: true })
    if (remembered().some(p => p.wallet === wallet && p.net === net)) return changed()
    const next = await offerFor(sign, { wanted: () => showing.current === sign })
    if (next && alive.current && showing.current === sign) setReview(next)
  }, true)
  /** Somebody else was faster with this copy: that is said at once, and the next one is fetched for the buyer to look at. */
  async function nextAfter({ name, sign: of, assetId }: Offer) {
    const faster = `Somebody else was faster and has just bought ${name}.`, wanted = () => showing.current === of
    setNote({ words: `${faster} ${NOTHING}` }); setStep('offer')
    let next: Review | null
    try { next = await offerFor(of, { wanted, gone: assetId }) } catch (error) {
      const code = refusalOf(error)?.error ?? ''
      if (!alive.current || isSignedOut(error)) throw error
      await refresh().catch(() => {})
      if (code === 'already_yours') throw new Say(`${name} was bought from another tab or device while your wallet was open. What you approved here didn’t go through, so nothing was paid twice.`, true)
      if (!wanted()) return
      throw new Say(TOLD.includes(code) ? faster : `${faster} Press the button again for the next copy.`)
    }
    if (!next || !alive.current || !wanted()) return
    setReview(next)
    throw new Say(`${faster} This is the next copy: check it and confirm again.`)
  }
  /** What the chain has done with an offer meanwhile, by the server's word. */
  const stateOf = async (ref: string) => {
    const offer = (await askServer(ENDPOINT, wallet, { ref }))?.offer as Offer | undefined
    if (offer?.ref !== ref) throw new Say(UNREADABLE)
    return offer.status
  }
  /** All that the details say of a purchase but its time: if any of it has changed, the buyer looks again before the wallet is asked. */
  const facts = ({ offer, purchase }: Review) => JSON.stringify([offer.serial, offer.assetId, offer.copy, offer.algoMicro, offer.payTo, purchase.networkFeeMicro])
  /** Step 2: checked once more with the server and the network, signed, checked with the server again (the wallet may have taken minutes),
      kept, and only then sent. */
  const buy = (shown: Review) => run(async () => {
    setStep('recheck')
    mustBeVerifiedWallet()
    if (!canRemember()) throw new Say('This browser won’t let the page keep a record of your purchase. Allow this site to store data (or leave the private window) and try again.')
    const algod = await chain(), roundsLeft = async (p: Purchase) => p.lastValid - Number((await within(() => algod.status().do())).lastRound)
    // the shop, the time that is left, and the whole purchase tried by the node once more. (All asked at once: a wallet's window opens only soon after the press.)
    // 'taken': the network has it already, from another device, also if the shop hasn't heard of it yet
    const of = shown.offer.sign, tried = build(shown.offer, of).then(p => p ? 'good' : 'bad', error => {
      if (error instanceof Error && error.name === 'OfferTakenError') return 'taken'
      if (error instanceof Error && error.name === 'OfferError') return 'bad'
      throw error
    })
    const [state, rounds, whole] = await Promise.all([stateOf(shown.offer.ref), roundsLeft(shown.purchase), tried])
    if (state === 'sold' || whole === 'taken') return follow(shown.offer)
    let now = shown
    // it has too little time left, or wouldn't go through any more: a new one, which costs the same
    if (state !== 'open' || rounds < ROUNDS_TO_SIGN || whole === 'bad') {
      const next = await offerFor(of)
      if (!next) return
      now = next
      setReview(now)
      if (facts(now) !== facts(shown)) throw new Say(now.offer.copy === shown.offer.copy ? 'The details have changed since you looked. Check them and confirm again.' : `${shown.offer.name} can’t be offered to you any more. This is the next copy: check it and confirm again.`)
    }
    mustBeVerifiedWallet()
    setStep('sign')
    const { offer, purchase } = now
    let signed: (Uint8Array | null)[]
    asking(true)
    try { signed = await signTransactions(purchase.txns, purchase.txns.map((_, i) => i).slice(0, BUYERS)) } catch (error) { throw new Say(notSigned(error, 'nothing was sent')) }
    const group = (await import('../lib/zodiacSale')).signedPurchase(purchase, signed)
    approved.current = true
    setStep('recheck')
    // is there time for it to land? Asked first: nothing may come between the server's last word and the payment
    if (!(await roundsLeft(purchase) >= ROUNDS_LEFT)) throw new Say('Approving took too long, so nothing was sent. To have your wallet asked again, press the button again.')
    const last = await stateOf(offer.ref)
    if (last === 'sold' || remembered().some(p => p.ref === offer.ref)) { follow(offer); throw new Say(UNSENT.elsewhere, true) }
    if (last !== 'open') { setReview(null); throw new Say('The offer ended while your wallet was open, so nothing was sent.') }
    mustBeVerifiedWallet()   // the wallet may have taken minutes: is this still what the visitor is looking at?
    const own = record(offer)
    if (!remember(own)) { forget(own); throw new Say('This browser wouldn’t keep a record of your purchase, so it wasn’t sent.') }
    approved.current = false; asking(false)
    setStep('send'); follow(offer); setCalm({ ref: offer.ref, is: 'sending' })
    try { await within(() => algod.sendRawTransaction(group).do()); setCalm({ ref: offer.ref, is: 'taken' }) } catch (error) {
      // no answer, or one that says nothing: it may be on its way, and findOut() finds out
      setCalm(null)
      if (refusedByNetwork(error)) {
        settle(own); void loadFunds()
        // (the third transaction of the group: the minting wallet no longer has this copy)
        if (/underflow|asset \d+ missing|must optin/i.test(String((error as Error)?.message))) return nextAfter(offer)
        throw new Say('The network refused the purchase.')
      }
    }
  })

  /* ---- what is on the screen ---- */

  // another sign chosen: what was being looked at, or just bought, is another copy. But not while it is being checked or signed: until the wallet has
  // answered, the page keeps showing what it was asked for
  const paying = step === 'recheck' || step === 'sign' || step === 'send', last = useRef(sign), wasPaying = useRef(false)
  useEffect(() => {
    if (!paying) setReview(r => r && r.offer.sign !== sign ? null : r)
    if (last.current !== sign && !paying) { last.current = sign; if (!wasPaying.current) { setYours(null); setNote(null) } }   // (what has just become of a purchase is still said)
    wasPaying.current = paying
  }, [sign, paying])
  // on its way, here or from another tab: its details are done with, and there is nothing to pay with
  const here = all[0] ?? null
  useEffect(() => { if (here && !paying) setReview(null) }, [here, paying])
  const view = here && !(review && paying && step !== 'send') ? 'sent' : review ? 'review' : yours ? 'yours' : 'shop'
  // the keyboard's place: on the heading of whatever takes the screen, and there again when a pressed button is gone
  const wasView = useRef(again ? 'review' : view), wasBusy = useRef(false), busy = step !== ''
  useLayoutEffect(() => {
    const moved = wasView.current !== view, stranded = !document.activeElement || document.activeElement === document.body
    if ((moved && view !== 'shop') || (stranded && (moved || (wasBusy.current && !busy)))) backToPanel(body.current, body.current?.querySelector('h2'))
    wasView.current = view; wasBusy.current = busy
  }, [view, busy])
  // why it went wrong stands below the button that was pressed, which on a phone can be below the screen. (Only once it is there the wallet's
  // answer is dealt with: a page that is being reloaded breaks off its requests, and may get as far as a reason that nobody sees)
  useEffect(() => { if (note) { bring(body.current!.querySelector('.zs-note:last-of-type')); asking(false) } }, [note])

  const own = mine?.find(c => c.sign === sign), what = review?.offer ?? here ?? yours
  const words = note && <p className="small zs-note" role="alert">{note.told && (closed || own) ? NOTHING : note.words}</p>
  const doing = !busy ? view === 'yours' ? `${yours!.name} is yours.` : '' : step === 'offer' && making ? `${making} is being made.` : LABELS[step as Exclude<Step, ''>]
  return (
    <div className="zs-body" ref={body} tabIndex={-1}>
      {view === 'shop' ? (
        <ForSale sign={sign} shop={silent ? null : shop}>
          {own ? <p role="status">This wallet has bought its copy of this artwork: <a className="link" href={assetLink(net, own.assetId)} target="_blank" rel="noreferrer">{own.name}</a>. Each wallet can buy one of each sign, so choose another one if you like.</p>
            : closed ? <p role="status">{closed}</p> : !mine ? <p className="small muted" role="status">Looking up what this wallet has bought…</p> : <>
              <div className="zs-actions">
                <button type="button" className="btn btn--fire" aria-disabled={busy} aria-describedby={`${ids}next`} disabled={!!missing} onClick={() => { if (!busy) void start() }}>{step === 'offer' ? LABELS.offer : 'Buy a copy'}</button>
                {missing && <button type="button" className="btn btn--ghost" aria-disabled={busy} onClick={() => { if (!busy) void run(async () => { setStep('funds'); await loadFunds() }, true) }}>{step === 'funds' ? LABELS.funds : 'Check my balance again'}</button>}
              </div>
              {missing && <p className="small zs-note">{missing}</p>}
              {step === 'offer' && <p className="state state--load"><span className="blink">▮</span> {making ? `${making} is being made for you. This takes a few seconds.` : 'Asking for your copy…'}</p>}
              <p id={`${ids}next`} className="muted small">You see every detail before your wallet is asked for anything.</p>
            </>}
          <Mine copies={mine} net={net} but={own} />
          {told}{words}
        </ForSale>
      ) : what && (
        <Frame title={view === 'review' ? 'Check before you pay' : view === 'sent' ? 'On its way' : `${what.name} is yours`} net={net} yours={view === 'yours'}>
          <div className="zs-copy">
            <img src={`/zodiac-signs/${what.sign}.webp`} alt="" width={96} height={96} />
            <div>
              {view !== 'yours' && <h3>{what.name}</h3>}
              <p>“{what.title}”, {signName(what.sign)}</p>
              <p className="small muted">Copy {what.copy} of {TERMS.supply}</p>
            </div>
          </div>
          {view === 'sent' && all.map(p => <OnItsWay key={p.ref} name={p.name} net={net} txid={p.txid} calm={calm?.ref === p.ref && calm.is} />)}
          {view === 'review' && review && (
            <Details {...review} net={net} wallet={wallet}>
              <div className="zs-actions">
                <button type="button" className="btn btn--fire" aria-disabled={busy} onClick={() => { if (!busy) void buy(review) }}>{busy ? LABELS[step as Exclude<Step, ''>] : `Pay ${algo(net, review.offer.algoMicro)}`}</button>
                {/* (a wallet may never answer) */}
                <button type="button" className="btn btn--ghost" aria-disabled={busy && step !== 'sign'} onClick={() => { if (step === 'sign') onBack(); else if (!busy) { setNote(null); setReview(null) } }}>Go back</button>
              </div>
              {step === 'sign' && <p className="small" ref={bring}>Nothing is sent until you approve it in your wallet. If it doesn’t open, go back and try again.</p>}
            </Details>
          )}
          {view === 'yours' && yours && <>
            <p>It is in your wallet.{yours.elsewhere && ' This wallet had bought it already, and nothing more was paid now.'} Each wallet can buy one of each sign, so you can choose another one above.</p>
            <div className="zs-actions"><a className="btn btn--phos" href={`#/holo-studio?artwork=${ARTWORK[yours.sign].id}`}>Try it in the Holo Studio</a></div>
            <p className="small zs-links"><a className="link" href={assetLink(net, yours.assetId)} target="_blank" rel="noreferrer">See the NFT on the explorer</a> <a className="link" href={txLink(net, yours.payTxid)} target="_blank" rel="noreferrer">See the payment</a></p>
            <Mine copies={mine} net={net} but={yours} />
          </>}
          {view !== 'yours' ? <>{told}{words}</> : note?.paid && words}
        </Frame>
      )}
      <p className="sr-only" role="status">{doing}</p>
    </div>
  )
}

/** The other copies that this wallet has bought here. */
function Mine({ copies, net, but }: { copies: Copy[] | null; net: Net; but?: { serial: number } }) {
  const others = copies?.filter(c => c.serial !== but?.serial) ?? []
  if (!others.length) return null
  return <p className="small zs-links">{but ? 'Also bought' : 'Bought'} with this wallet: {others.map((c, i) => <span key={c.serial}>{i > 0 && ', '}<a className="link" href={assetLink(net, c.assetId)} target="_blank" rel="noreferrer">{c.name}</a></span>)}.</p>
}

/** Everything about a purchase, before the wallet is asked. */
function Details({ offer: { algoMicro, payTo }, purchase, net, wallet, children }: Review & { net: Net; wallet: string; children: ReactNode }) {
  return (
    <>
      <p className="small">A numbered collectible copy of the artwork. {CREDITED} The copyright stays with the artist.</p>
      <dl className="zs-details">
        <div><dt>You pay</dt><dd><b>{algo(net, algoMicro)}</b> <span>once, to COZMC’s team wallet: <span className="zs-address">{payTo}</span></span></dd></div>
        <div><dt>Network fees</dt><dd><b>{algo(net, purchase.networkFeeMicro)}</b> <span>for your two steps: you accept the NFT, and you pay.{isQuantum(wallet) && ' This is a quantum account: the network charges three times the usual fee for each of its transactions.'}</span></dd></div>
        <div><dt>Held back</dt><dd><b>{algo(net, ASSET_DEPOSIT)}</b> <span>of your balance while you keep the NFT. It comes back once the NFT has left your wallet and is removed from its list (“opt out”).</span></dd></div>
        <div><dt>Good until</dt><dd><b>about {clock(new Date(purchase.until))}</b> <span>The first payment for this copy gets it. If somebody else is faster, yours doesn’t go through and you pay nothing.</span></dd></div>
        <div><dt>All or nothing</dt><dd><span>The NFT comes to your wallet in the same step as the payment: either both happen, or neither does. Afterwards neither can be undone.</span></dd></div>
      </dl>
      {children}
    </>
  )
}
