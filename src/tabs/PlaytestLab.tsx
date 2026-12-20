import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Interest, useInterest } from '../six-paths/Interest'
import { Apply } from '../six-paths/Apply'
import { galleryHref, invitation, labHref, nftFull, nftFullReleased, nftShort, nftShortReleased, notice, parseSixPaths, paths, pitch, stage, status, type Guardian } from '../six-paths/paths'
import { FORMER_SITE_URLS, SITE_URL } from '../config'
import { GuardianInfo, theme } from '../six-paths/Guardian'
import { approvedOnly, GALLERY_DEMO } from '../gallery/source'
import { assetLink, guardianAssets, released } from '../six-paths/release'
import { GuardianNfts } from '../six-paths/Nfts'

function artworkUrl(hash: string) {
  return GALLERY_DEMO && !approvedOnly() ? '?gallery=approved' + hash : hash
}

/** The real site's addresses. Anywhere else (the test site, a developer's computer) says it's for testing. */
const liveHosts = [SITE_URL, ...FORMER_SITE_URLS].flatMap(u => { const h = new URL(u).hostname; return [h, 'www.' + h.replace(/^www\./, '')] })

const Lounge = import.meta.env.DEV ? lazy(() => import('../six-paths/LoungePreview')) : null
function jump(id: string) {
  const el = document.getElementById(id)
  el?.focus({ preventScroll: true })
  el?.scrollIntoView({ block: 'start', behavior: 'auto' })
}

function Portrait({ p }: { p: Guardian }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { const el = dialog.current; return () => el?.close() }, [p.id])
  return <>
    <button type="button" className="sp-zoom" onClick={() => dialog.current?.showModal()}
      aria-label={'Enlarge ' + p.name} aria-haspopup="dialog">
      <img src={p.src} width="1254" height="1254" alt={p.alt} />
      <span aria-hidden="true">⤢</span>
    </button>
    <dialog className="sp-dialog" ref={dialog} aria-label={p.name + ' enlarged'}
      onClick={e => { if (e.target === e.currentTarget) dialog.current?.close() }}>
      <img src={p.src} alt={p.alt} />
      <button type="button" onClick={() => dialog.current?.close()}>Close</button>
    </dialog>
  </>
}

function PilotNotes({ nfts }: { nfts: boolean }) {
  return <section className="sp-notes" aria-label="How the Lab works">
    <h2>How a playtest works</h2>
    <p>A dev brings a game and a testing goal. A small group of testers plays it and shares what they enjoyed, what confused them and what broke. We turn that into a short report the dev can act on. When there’s a fix, we test it again.</p>
    <p><strong>Only download builds the COZMC team posts in the Lab channels.</strong> Ignore files sent by DM. We’ll never ask for passwords, seed phrases or a wallet connection to test a game. A session is only recorded if you agree to it that time, and you can say no.</p>
    <details><summary>What does a dev get back?</summary>
      <p><strong>Made-up example · Lantern Ferry</strong>, a prototype on Android. Can players leave the dock without help, and is the opening fun?</p>
      <ul>
        <li><strong>Enjoyment:</strong> players liked the atmosphere but found the opening slow. Try a shorter opening.</li>
        <li><strong>Usability:</strong> players missed the boarding control. Make it easier to spot, then retest.</li>
        <li><strong>Bug:</strong> the Board button vanished after pausing, three times out of three on one phone. Check it on the next build.</li>
        <li><strong>Keep:</strong> one tester said the controls felt responsive.</li>
      </ul>
      <p>A good report gives the device, the build, the steps, and what was expected versus what happened.</p>
    </details>
    <details><summary>Do I need an NFT or a wallet?</summary>
      <p>No. {nfts ? nftFullReleased : nftFull}</p>
    </details>
    <details><summary>Can I pick more than one path?</summary>
      <p>Yes, pick as many as you like, or none yet. All six are equal.</p>
    </details>
    <details><summary>What happens next?</summary>
      <ol>
        <li><strong>Now</strong> — Recruiting founding members.</li>
        <li>Find a first developer for a free pilot and a small group of testers, and give them their Discord roles.</li>
        <li>Run the first playtest and share a report.</li>
        <li>Improve the process and do it again.</li>
        <li>Later — {nfts ? 'cosmetics' : 'Guardian NFTs, cosmetics'} and member benefits.</li>
      </ol>
    </details>
  </section>
}

export default function PlaytestLab({ hash, discord }: { hash: string, discord: string }) {
  const route = parseSixPaths(hash)
  const form = useInterest()
  const [showExample, setShowExample] = useState(false)
  // Coming back from one Guardian's page lands on the six Guardians, not the top of the Lab.
  const was = useRef<string | undefined>(undefined)
  const focusId = route?.guardian ? 'sp-guardian' : was.current ? 'sp-guardians' : 'sp-heading'
  useEffect(() => {
    was.current = route?.guardian?.id
    const frame = requestAnimationFrame(() => {
      if (focusId === 'sp-heading') document.getElementById(focusId)?.focus({ preventScroll: true })
      else jump(focusId)
    })
    return () => cancelAnimationFrame(frame)
  }, [hash, focusId])
  if (!route?.lab) return null
  const { guardian, missing } = route
  const local = import.meta.env.DEV && ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  const showLounge = local && Lounge && new URLSearchParams(window.location.search).get('lounge') === 'preview'
  // local review of the Guardian NFT section before anything is minted: ?nfts=preview, development server only
  const nftPreview = !released && local && new URLSearchParams(window.location.search).get('nfts') === 'preview'
  const nfts = released || nftPreview
  const assetId = guardian && guardianAssets[guardian.id]
  return <article className="sp-root">
    {!liveHosts.includes(window.location.hostname) && <p className="sp-test-banner" role="note">Test environment — submissions are for testing only.</p>}
    <section className="sp-join" aria-labelledby="sp-heading">
      <header className="sp-intro">
        <div className="sp-top">
          <img className="sp-logo" src="/assets/cozmc-playtest-lab-logo.svg" width="1676" height="428" alt="COZMC Playtest Lab" />
          <span className="sp-live">{status}</span>
        </div>
        <h1 id="sp-heading" tabIndex={-1}>{invitation}</h1>
        <div className="sp-for">
          <div><h2>For Gamers</h2><p>{pitch.gamers}</p></div>
          <div><h2>For Game Developers</h2><p>{pitch.devs}</p></div>
        </div>
        <p className="sp-stage">{stage}</p>
        <div className="sp-actions">
          <button type="button" className="sp-primary" onClick={() => { form.addWant('test'); jump('sp-apply') }}>I Want to Test Games</button>
          <button type="button" className="sp-primary" onClick={() => { form.addWant('game'); jump('sp-apply') }}>I Want My Game Tested</button>
        </div>
        <button type="button" className="sp-link" onClick={() => jump('sp-guardians')}>Explore the Six Paths →</button>
        <p className="sp-motto">Brick by brick, we build.</p>
      </header>
      <Apply form={form} discord={discord} />
      <div className="sp-more">
        <p>{nfts ? nftShortReleased : nftShort}</p>
        <p>Prefer Discord? <a href={discord} target="_blank" rel="noopener noreferrer">Open Discord ↗</a> or <button type="button" className="sp-link" onClick={() => jump('sp-share')}>draft a message ↓</button></p>
      </div>
    </section>
    <span className="sp-label sp-explore">Explore the Lab</span>
    {missing && <p role="status">That path wasn’t found. Choose a Guardian below.</p>}
    {guardian && <section className="sp-detail" key={guardian.id} style={theme(guardian)} aria-labelledby="sp-guardian">
      <div><Portrait p={guardian} /></div>
      <div>
        <a href={labHref}>← All six Guardians</a>
        <h2 id="sp-guardian" tabIndex={-1}>{guardian.name}</h2>
        <p className="sp-live">Free to apply</p>
        <p className="sp-summary">{guardian.task}.</p>
        {nfts && <p className="sp-small">Guardian NFT: {assetId != null
          ? <a href={assetLink(assetId)} target="_blank" rel="noopener noreferrer">asset {assetId} ↗</a>
          : 'not minted yet'}. Holding one opens the Guardian Lounge. <button type="button" className="sp-link" onClick={() => jump('sp-nfts')}>How ↓</button></p>}
        <div className="sp-actions">
          <button type="button" className="sp-primary" onClick={() => { form.pick(guardian.id); jump('sp-apply') }}>Apply as a {guardian.title} ↑</button>
        </div>
        <GuardianInfo guardian={guardian} />
        <div className="sp-actions">
          <button type="button" className="sp-primary" onClick={() => { form.pick(guardian.id); jump('sp-apply') }}>Apply as a {guardian.title} ↑</button>
        </div>
      </div>
    </section>}
    <section aria-label="The six Guardians">
      <div className="sp-row">
        <h2 id="sp-guardians" tabIndex={-1}>Meet the six Guardians</h2>
        <span>Choose one to read more</span>
      </div>
      <div className="sp-grid">{paths.map(p =>
        <div className="sp-card" key={p.id} style={theme(p)}>
          <a className="sp-open" href={p.lab}
            onClick={e => { if (p === guardian && !e.ctrlKey && !e.metaKey) jump('sp-guardian') }}
            aria-current={p === guardian ? 'page' : undefined}>
            <img src={p.thumb} width="640" height="640" loading="lazy" alt={p.alt} />
            <span className="sp-label">{p.number} / {p.principle}</span>
            <h3>{p.name} <span aria-hidden="true">→</span></h3>
            <span className="sp-task">{p.task}</span>
          </a>
        </div>
      )}</div>
      <p><a href={artworkUrl(galleryHref)}>See the artwork in the Gallery →</a></p>
    </section>
    {nfts && <GuardianNfts discord={discord} preview={nftPreview} />}
    <Interest form={form} discord={discord} />
    <PilotNotes nfts={nfts} />
    <p className="sp-small">{notice}</p>
    {showLounge && Lounge && <div>
      <button type="button" aria-expanded={showExample} onClick={() => setShowExample(v => !v)}>
        {showExample ? 'Hide' : 'Show'} local simulation
      </button>
      {showExample && <Suspense fallback={<p>Loading preview…</p>}><Lounge /></Suspense>}
    </div>}
  </article>
}
