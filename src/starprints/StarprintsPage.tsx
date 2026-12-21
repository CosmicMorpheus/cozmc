/* The Starprints tab (#/starprints): a birth chart for any day you choose, cast from the real sky, kept in your
   wallet and minted as a one-of-one Algorand NFT. It took the Cozmlings' place in the header in Dec 2026; the two
   are separate (src/starprints/model.ts).

   #/starprints               what a Starprint is, signing in, and your Starprints
   #/starprints/new           make one
   #/starprints/<id>          its birth chart, and minting it
   #/starprints/<id>/week     its Weekly Star Chart (for the wallet that holds its NFT)

   Everything a Starprint is lives on the server, under the wallet that signed in (netlify/cozmling/starprints.mjs).
   Nothing is kept in this browser but the sign-in. */
import { useCallback, useEffect, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { WalletAccess, signingScheme, useWalletVerification, type AccessWords } from '../cozmling/account/walletSession'
import { signInfo } from '../cozmling/domain/starprint'
import { errorCode, listStarprints, problemText } from './api'
import { dateText, timeText, type StarprintRecord } from './model'
import { CreateStarprint } from './CreateStarprint'
import { StarprintView } from './StarprintView'
import '../cozmling/cozmling.css'
import '../cozmling/celestial/ui/celestial.css'
import './starprints.css'

const WORDS: AccessWords = {
  purpose: 'starprints', title: 'Your wallet', connect: 'Connect your Algorand wallet to make Starprints and keep them in it.',
  verify: 'Verify your wallet to make a Starprint. It signs a short message and costs nothing.', signOut: 'Sign out of Starprints',
  signIn: 'Use Pera or Lute to sign in to Starprints.',
}

export function StarprintsPage({ sub, extra }: { sub: string | null; extra: string | null }) {
  const { activeAddress, activeWallet, isReady } = useWallet()
  const address = isReady && activeWallet ? activeAddress : null
  // a fresh page for each wallet, so nothing of one wallet's is ever shown under another
  return <WalletStarprints key={address ? `${activeWallet?.walletKey}:${address}` : 'visitor'} address={address} sub={sub} extra={extra} />
}

type Loaded = { list: StarprintRecord[]; limit: number; open: boolean }

function WalletStarprints({ address, sub, extra }: { address: string | null; sub: string | null; extra: string | null }) {
  const { activeWallet, activeAccount, signData } = useWallet()
  const canSign = !!activeWallet?.canSignData
  const session = useWalletVerification(address, canSign ? signData : undefined, signingScheme(activeAccount?.emptySignature))
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [problem, setProblem] = useState('')
  const [closed, setClosed] = useState(false)   // the server has no Starprints here (this copy of the site)
  const [tries, setTries] = useState(0)
  const wallet = session.verified ? address : null

  useEffect(() => { scrollTo(0, 0) }, [sub, extra])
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
    location.hash = `#/starprints/${s.starprintId}`
  }, [])
  const removed = useCallback((id: string) => {
    setLoaded(l => l && ({ ...l, list: l.list.filter(x => x.starprintId !== id) }))
    location.hash = '#/starprints'
  }, [])

  const access = <WalletAccess address={address} canSign={canSign} state={session} words={WORDS} />
  if (closed) return <div className="sp-page"><Intro /><p className="panel sp-note" role="status">Starprints aren’t open on this copy of the site yet.</p></div>

  // a Starprint's own pages, and making one: they need the signed-in wallet's list
  if (sub) {
    if (!wallet) return <div className="sp-page"><Back />{access}</div>
    if (!loaded) return <div className="sp-page"><Back />{problem ? <Retry problem={problem} retry={() => setTries(t => t + 1)} /> : <p className="state state--load" role="status">Loading your Starprints…</p>}</div>
    if (sub === 'new') return <div className="sp-page"><Back /><CreateStarprint wallet={wallet} count={loaded.list.length} limit={loaded.limit} open={loaded.open} onMade={made} /></div>
    const s = loaded.list.find(x => x.starprintId === sub)
    if (!s) return <div className="sp-page"><Back /><p className="panel sp-note" role="status">That Starprint isn’t in this wallet. <a className="link" href="#/starprints">See your Starprints</a></p></div>
    return <StarprintView starprint={s} wallet={wallet} week={extra === 'week'} onRemoved={removed} />
  }

  return (
    <div className="sp-page">
      <Intro />
      {access}
      {wallet && (problem ? <Retry problem={problem} retry={() => setTries(t => t + 1)} />
        : !loaded ? <p className="state state--load" role="status">Loading your Starprints…</p>
        : <Collection loaded={loaded} />)}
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

/** The wallet's Starprints, and the way to make another. */
function Collection({ loaded }: { loaded: Loaded }) {
  const { list, limit, open } = loaded
  const full = list.length >= limit
  return (
    <section className="sp-collection" aria-labelledby="sp-mine">
      <header className="sp-collection__head">
        <h2 id="sp-mine">Your Starprints</h2>
        <span className="sl-fine sl-fine--flush">{list.length} of {limit}</span>
      </header>
      {list.length === 0 && <p className="sp-empty">No Starprints yet. Make your first: it’s free, and it’s yours to keep.</p>}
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
      {!open ? <p className="sl-fine">Making new Starprints is paused for a moment.</p>
        : full ? <p className="sl-fine">This wallet keeps its full set of {limit} Starprints.</p>
        : <p><a className="btn btn--phos" href="#/starprints/new">{list.length ? 'Make another Starprint' : 'Make your Starprint'}</a></p>}
    </section>
  )
}
