/* The Starprints tab (#/starprints): a birth chart for any day you choose, cast from the real sky, kept in your
   wallet and minted as a one-of-one Algorand NFT. It took the Cozmlings' place in the header in Dec 2026; the two
   are separate (src/starprints/model.ts).

   #/starprints               what a Starprint is, making one (anyone can choose a moment and see its sky; keeping it
                              needs a verified wallet: the founder's call, 24 Dec 2026), and your Starprints
   #/starprints/new           its address before making moved onto the front page: the front page
   #/starprints/<id>          its birth chart, and minting it
   #/starprints/<id>/week     its Weekly Star Chart (for the wallet that holds its NFT)

   Everything a Starprint is lives on the server, under the wallet that signed in (netlify/cozmling/starprints.mjs).
   Nothing is kept in this browser but the sign-in; what's being chosen in the maker lasts only while the page is open. */
import { useCallback, useEffect, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { WalletAccess, signingScheme, useWalletVerification, type AccessWords } from '../cozmling/account/walletSession'
import { signInfo } from '../cozmling/domain/starprint'
import { errorCode, listStarprints, problemText } from './api'
import { dateText, timeText, type StarprintRecord } from './model'
import { CreateStarprint, NEW_DRAFT, type Draft, type Keeper } from './CreateStarprint'
import { StarprintView } from './StarprintView'
import '../cozmling/cozmling.css'
import '../cozmling/celestial/ui/celestial.css'
import './starprints.css'

const WORDS: AccessWords = {
  purpose: 'starprints', title: 'Your wallet', connect: 'Connect your Algorand wallet to keep your Starprints in it.',
  verify: 'Verify your wallet to keep a Starprint. It signs a short message and costs nothing.', signOut: 'Sign out of Starprints',
  signIn: 'Use Pera or Lute to sign in to Starprints.',
}

export function StarprintsPage({ sub, extra }: { sub: string | null; extra: string | null }) {
  const { activeAddress, activeWallet, isReady } = useWallet()
  const address = isReady && activeWallet ? activeAddress : null
  // what's chosen in the maker stays when a wallet connects or changes; everything of a wallet's own is per wallet (below)
  const [draft, setDraft] = useState<Draft>(NEW_DRAFT)
  const onDraft = useCallback((change: Partial<Draft>) => setDraft(d => ({ ...d, ...change })), [])
  const kept = useCallback(() => setDraft(NEW_DRAFT), [])
  const page = sub === 'new' ? null : sub
  useEffect(() => { scrollTo(0, 0) }, [page, extra])
  // a fresh page for each wallet, so nothing of one wallet's is ever shown under another
  return <WalletStarprints key={address ? `${activeWallet?.walletKey}:${address}` : 'visitor'} address={address} sub={page} extra={extra}
    draft={draft} onDraft={onDraft} onKept={kept} />
}

type Loaded = { list: StarprintRecord[]; limit: number; open: boolean }

function WalletStarprints({ address, sub, extra, draft, onDraft, onKept }: {
  address: string | null; sub: string | null; extra: string | null
  draft: Draft; onDraft: (change: Partial<Draft>) => void; onKept: () => void
}) {
  const { activeWallet, activeAccount, signData } = useWallet()
  const canSign = !!activeWallet?.canSignData
  const session = useWalletVerification(address, canSign ? signData : undefined, signingScheme(activeAccount?.emptySignature))
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [problem, setProblem] = useState('')
  const [closed, setClosed] = useState(false)   // the server has no Starprints here (this copy of the site)
  const [tries, setTries] = useState(0)
  const wallet = session.verified ? address : null

  useEffect(() => {
    if (!wallet) { setLoaded(null); return }
    const task = new AbortController()
    setProblem('')
    listStarprints(wallet, task.signal).then(
      r => { if (!task.signal.aborted) setLoaded({ list: r.starprints, limit: r.limit, open: r.open }) },
      e => {
        if (task.signal.aborted) return
        if (errorCode(e) === 'disabled') setClosed(true)
        else if (errorCode(e) === 'wallet_required') session.invalidate()
        else setProblem(problemText(e))
      },
    )
    return () => task.abort()
  }, [wallet, tries])

  const made = useCallback((s: StarprintRecord) => {
    setLoaded(l => l && ({ ...l, list: [...l.list.filter(x => x.starprintId !== s.starprintId), s] }))
    onKept()
    location.hash = `#/starprints/${s.starprintId}`
  }, [onKept])
  const removed = useCallback((id: string) => {
    setLoaded(l => l && ({ ...l, list: l.list.filter(x => x.starprintId !== id) }))
    location.hash = '#/starprints'
  }, [])
  const retry = () => setTries(t => t + 1)

  const access = <WalletAccess address={address} canSign={canSign} state={session} words={WORDS} />
  const closedNote = 'Starprints aren’t open on this copy of the site yet.'

  // a Starprint's own pages: they need the signed-in wallet's list
  if (sub) {
    if (closed) return <div className="sp-page"><Back /><p className="panel sp-note" role="status">{closedNote}</p></div>
    if (!wallet) return <div className="sp-page"><Back />{access}</div>
    if (!loaded) return <div className="sp-page"><Back />{problem ? <Retry problem={problem} retry={retry} /> : <p className="state state--load" role="status">Loading your Starprints…</p>}</div>
    const s = loaded.list.find(x => x.starprintId === sub)
    if (!s) return <div className="sp-page"><Back /><p className="panel sp-note" role="status">That Starprint isn’t in this wallet. <a className="link" href="#/starprints">See your Starprints</a></p></div>
    // (a fresh view for each Starprint: what was chosen on one chart may not be on the next)
    return <StarprintView key={s.starprintId} starprint={s} wallet={wallet} week={extra === 'week'} onRemoved={removed} onSignedOut={session.invalidate} />
  }

  // the front page: anyone can choose a moment and see its sky; keeping it needs the verified wallet's list
  const keeper: Keeper | null = wallet && loaded && loaded.open && loaded.list.length < loaded.limit
    ? { wallet, count: loaded.list.length, limit: loaded.limit, onMade: made, onSignedOut: session.invalidate } : null
  const note = closed ? closedNote
    : !address ? 'To keep it, connect your wallet just below. It’s free.'
    : !wallet ? 'To keep it, verify your wallet just below. It’s free.'
    : problem ? <>{problem} <button type="button" className="link" onClick={retry}>Try again</button></>
    : !loaded ? 'Loading your Starprints…'
    : loaded.list.length >= loaded.limit ? `This wallet keeps its full set of ${loaded.limit} Starprints.`
    : 'Making new Starprints is paused for a moment. Your Starprints are safe.'

  return (
    <div className="sp-page">
      <Intro />
      <CreateStarprint draft={draft} onDraft={onDraft} keeper={keeper} note={note} />
      {!closed && access}
      {wallet && loaded && <Collection loaded={loaded} />}
      <p className="sl-fine sp-fine">Starprints use astrology as a storytelling framework. A chart offers symbols to play with, never predictions or facts about anyone.</p>
    </div>
  )
}

function Back() {
  return <p className="sk-back"><a className="link" href="#/starprints">← Your Starprints</a></p>
}

function Retry({ problem, retry }: { problem: string; retry: () => void }) {
  return <p className="panel sp-note" role="alert">{problem} <button type="button" className="link" onClick={retry}>Try again</button></p>
}

function Intro() {
  return (
    <header className="sp-hero">
      <p className="kicker"><span className="dot" /> New · On Algorand</p>
      <h1>Starprints</h1>
      <p className="sp-hero__lead">A birth chart for any day you choose, cast from the real sky, kept in your wallet and minted as a one-of-one NFT.</p>
      <ol className="sp-steps">
        <li><b>Choose a moment.</b> A birthday, a time (or “I don’t know”) and the place it happened.</li>
        <li><b>See its sky.</b> Where the Sun, Moon and planets were, worked out to the arcminute, with its Rising sign and houses.</li>
        <li><b>Mint it.</b> Your Starprint becomes a one-of-one Algorand asset with its chart as the picture, and its holder gets its Weekly Star Chart.</li>
      </ol>
    </header>
  )
}

/** The wallet's Starprints. Making another is the maker above. */
function Collection({ loaded }: { loaded: Loaded }) {
  const { list, limit } = loaded
  return (
    <section className="sp-collection" aria-labelledby="sp-mine">
      <header className="sp-collection__head">
        <h2 id="sp-mine">Your Starprints</h2>
        <span className="sl-fine sl-fine--flush">{list.length} of {limit}</span>
      </header>
      {list.length === 0 ? <p className="sp-empty">No Starprints yet. Make your first above: it’s free, and it’s yours to keep.</p> : (
        <ul className="sp-cards">
          {list.map(s => (
            <li key={s.starprintId}>
              <a className="sp-card" href={`#/starprints/${s.starprintId}`}>
                <span className={`sp-card__glyph sp-el--${s.element}`} aria-hidden="true">{signInfo(s.sun).glyph}︎</span>
                <span className="sp-card__name">{s.name}</span>
                <span className="sp-card__three">{signInfo(s.sun).name} Sun · {signInfo(s.moon).name} Moon{s.rising ? ` · ${signInfo(s.rising).name} Rising` : ''}</span>
                <span className="sp-card__when">{dateText(s.birthday)}, {timeText(s.birthTime)}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
