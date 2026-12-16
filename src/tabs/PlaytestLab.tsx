import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Interest, useInterest } from '../six-paths/Interest'
import { Apply } from '../six-paths/Apply'
import { galleryHref, invitation, labHref, notice, parseSixPaths, paths, reward, stage, status, type Guardian } from '../six-paths/paths'
import { GuardianInfo, theme } from '../six-paths/Guardian'
import { approvedOnly, GALLERY_DEMO } from '../gallery/source'

function artworkUrl(hash: string) {
  return GALLERY_DEMO && !approvedOnly() ? '?gallery=approved' + hash : hash
}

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

function PilotNotes() {
  return <section className="sp-notes" aria-label="How the Lab works">
    <h2>How a playtest works</h2>
    <p>A dev brings a game and one question. Testers play it and share notes. We turn the notes into a short report the dev can act on. Then we test the fix together.</p>
    <p><strong>Only download builds the COZMC team posts in the Lab channels.</strong> Ignore files sent by DM.</p>
    <details><summary>What does a dev get back?</summary>
      <p><strong>Made-up example · Lantern Ferry.</strong> Can a new player leave the dock in two minutes without help?</p>
      <p>On Android, pausing made the Board button vanish. It happened three times out of three.</p>
      <p>After the fix, the button stayed every time, and a new player left in 86 seconds. A good report says the device, the build, the steps and what happened.</p>
    </details>
    <details><summary>Do I need an NFT or a wallet?</summary>
      <p>No. Applying is free, and you don’t need a wallet or any crypto. If you’re accepted, you get a free Guardian NFT for your path. It opens the Lab’s private Discord channels. We’ll help you set up a wallet to hold it.</p>
    </details>
    <details><summary>Can I pick more than one path?</summary>
      <p>Yes, pick as many as you like. All six are equal.</p>
    </details>
    <details><summary>What happens next?</summary>
      <ol>
        <li><strong>Now</strong> — Taking applications.</li>
        <li>Talk with indie devs.</li>
        <li>Practice the feedback steps.</li>
        <li>Run a first test and check a fix.</li>
        <li>Later — Member perks and cosmetics.</li>
      </ol>
    </details>
  </section>
}

export default function PlaytestLab({ hash, discord }: { hash: string, discord: string }) {
  const route = parseSixPaths(hash)
  const form = useInterest()
  const [showExample, setShowExample] = useState(false)
  const focusId = route?.guardian ? 'sp-guardian' : 'sp-heading'
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (focusId === 'sp-heading') document.getElementById(focusId)?.focus({ preventScroll: true })
      else jump(focusId)
    })
    return () => cancelAnimationFrame(frame)
  }, [hash, focusId])
  if (!route?.lab) return null
  const { guardian, missing } = route
  const showLounge = import.meta.env.DEV && Lounge &&
    ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) &&
    new URLSearchParams(window.location.search).get('lounge') === 'preview'
  return <article className="sp-root">
    <section className="sp-join" aria-labelledby="sp-heading">
      <header className="sp-intro">
        <div className="sp-top">
          <span className="sp-label">Arcade / Playtest Lab</span>
          <span className="sp-live">{status}</span>
        </div>
        <h1 id="sp-heading" tabIndex={-1}>{invitation}</h1>
        <ul className="sp-hook">
          <li><strong>Gamers:</strong> play new indie games early and help make them better.</li>
          <li><strong>Devs:</strong> get real players to try your game and tell you what to fix.</li>
        </ul>
        <p className="sp-stage">{stage}</p>
      </header>
      <Apply form={form} discord={discord} />
      <div className="sp-more">
        <p>{reward}</p>
        <p>Prefer Discord? <button type="button" className="sp-link" onClick={() => jump('sp-share')}>Draft a message ↓</button></p>
      </div>
    </section>
    <span className="sp-label sp-explore">Explore the Lab</span>
    {missing && <p role="status">That path wasn’t found. Choose a Guardian below.</p>}
    {guardian && <section className="sp-detail" key={guardian.id} style={theme(guardian)} aria-labelledby="sp-guardian">
      <div><Portrait p={guardian} /></div>
      <div>
        <a href={labHref}>← All six paths</a>
        <h2 id="sp-guardian" tabIndex={-1}>{guardian.name}</h2>
        <p className="sp-live">Free to join</p>
        <GuardianInfo guardian={guardian} />
          {!guardian.brief && <p className="sp-small">{notice}</p>}
          <div className="sp-actions">
            <button type="button" className="sp-primary" aria-pressed={form.ids.includes(guardian.id)}
              onClick={() => form.toggle(guardian.id)}>{form.ids.includes(guardian.id) ? '✓ Picked' : '+ Pick this path'}</button>
            <button type="button" onClick={() => jump('sp-apply')}>Apply ↑</button>
            <a href={artworkUrl(guardian.art)}>View full artwork →</a>
          </div>
      </div>
    </section>}
    <section aria-label="The six Guardians">
      <div className="sp-row">
        <h2>Meet the six Guardians</h2>
        <span role="status">{form.ids.length ? form.ids.length + ' selected' : 'Pick as many as you like'}</span>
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
          <button type="button" aria-pressed={form.ids.includes(p.id)}
            aria-label={'Pick ' + p.name} onClick={() => form.toggle(p.id)}>
            {form.ids.includes(p.id) ? '✓ Picked' : '+ Pick this path'}</button>
        </div>
      )}</div>
      <p><a href={artworkUrl(galleryHref)}>See the artwork in the Gallery →</a></p>
    </section>
    <Interest form={form} discord={discord} />
    <PilotNotes />
    <p className="sp-small">{notice}</p>
    {showLounge && Lounge && <div>
      <button type="button" aria-expanded={showExample} onClick={() => setShowExample(v => !v)}>
        {showExample ? 'Hide' : 'Show'} local simulation
      </button>
      {showExample && <Suspense fallback={<p>Loading preview…</p>}><Lounge /></Suspense>}
    </div>}
  </article>
}
