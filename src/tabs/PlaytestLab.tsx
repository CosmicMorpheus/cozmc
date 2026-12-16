import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { Interest, useInterest } from '../six-paths/Interest'
import { galleryHref, invitation, labHref, notice, parseSixPaths, paths, stage, status, type Guardian } from '../six-paths/paths'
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
  return <section className="sp-notes" aria-label="About the proposed pilot">
    <h2>Inside a future playtest</h2>
    <p>A developer brings one question. Volunteers play an approved build or observe with permission. A reviewer turns their notes into findings the developer can act on. Then we test a change together.</p>
    <p><strong>Only use builds posted by the COZMC team in the Lab channel.</strong> Ignore files sent by DM. Don’t post builds or downloads in the interest thread.</p>
    <details><summary>What would a developer get back?</summary>
      <p><strong>Fictional example · Lantern Ferry.</strong> Can a new player leave the dock in two minutes without a hint?</p>
      <p>On Android in build 0.3, lighting the lantern and pausing made the Board button disappear after resume on three out of three tries. Without pausing it stayed visible.</p>
      <p>In build 0.4 the button survived all three pause cycles. A new player left in 86 seconds. A useful report names the device, build, exact steps and result, including what worked.</p>
    </details>
    <details><summary>Do I need a Guardian?</summary>
      <p>No. Pick as many roles as you like. The numbers identify the artworks. All six roles are equal. Anyone could apply for a public test or earn credit for an accepted contribution under a chosen alias, with consent.</p>
      <p>Only a proposed Guardian Lounge and its perks would require verified ownership of an approved Six Paths NFT. A Discord reaction, a path selection or a COZMC token balance cannot prove ownership. NFT Pal support remains unconfirmed.</p>
      <p>Credit and tester rank stay with the contributor after a transfer. Future access would follow verified ownership.</p>
    </details>
    <details><summary>How would ten places be shared?</summary>
      <p>All ten would be public in the first rehearsal. If verification works and a later pilot offers an early draw, Starrunners would have 24 hours to enter a draw for two places. Each person could receive one place. Unused places return to everyone, so eight, nine or ten places stay public. Unsuccessful entrants can still apply in the public round.</p>
      <p>Each person and each participating wallet would be limited to one seat and one perk request per pilot, plus one advisory vote per applicable round. No wallet is needed for public participation. Holding several paths would offer a choice of perks, subject to capacity, and one Guardian title. A full set could add a six-symbol frame only.</p>
    </details>
    <details><summary>What happens next?</summary>
      <ol>
        <li><strong>M1 · Now</strong> — Gather interest on Discord.</li>
        <li>M2 — Talk with five indie developers.</li>
        <li>M3 — Rehearse the feedback templates.</li>
        <li>M4 — Run a volunteer pilot and check a fix.</li>
        <li>M5 — On hold under Lab rules.</li>
        <li>M6 — Consider verification, contribution history, cosmetics and advisory voting.</li>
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
    <header className="sp-intro">
      <div className="sp-top">
        <span className="sp-label">Arcade / Playtest Lab</span>
        <span className="sp-live">{status}</span>
      </div>
      <h1 id="sp-heading" tabIndex={-1}>{invitation}</h1>
      <p>Try an unfinished game, spot a moment of confusion or help a developer check a fix. Choose your paths and tell us in Discord.</p>
      <p className="sp-stage">{stage}</p>
      <div className="sp-actions">
          <button type="button" className="sp-primary" onClick={() => jump('sp-share')}>
            Draft my message{form.ids.length > 0 && ' (' + form.ids.length + ')'} ↓
          </button>
          <a href={artworkUrl(galleryHref)}>Visit the Gallery →</a>
      </div>
      {missing && <p role="status">That path wasn’t found. Choose a Guardian below.</p>}
    </header>
    {guardian && <section className="sp-detail" key={guardian.id} style={theme(guardian)} aria-labelledby="sp-guardian">
      <div><Portrait p={guardian} /></div>
      <div>
        <a href={labHref}>← All six paths</a>
        <h2 id="sp-guardian" tabIndex={-1}>{guardian.name}</h2>
        <p className="sp-live">Interest only · Free to volunteer</p>
        <GuardianInfo guardian={guardian} />
          <p className="sp-small">{notice}</p>
          <div className="sp-actions">
            <button type="button" className="sp-primary" aria-pressed={form.ids.includes(guardian.id)}
              onClick={() => form.toggle(guardian.id)}>{form.ids.includes(guardian.id) ? '✓ Path added' : '+ Add this path'}</button>
            <button type="button" onClick={() => jump('sp-share')}>Edit message ↓</button>
            <a href={artworkUrl(guardian.art)}>View full artwork →</a>
          </div>
      </div>
    </section>}
    <section aria-label="The six Guardians">
      <div className="sp-row">
        <h2>How would you like to help?</h2>
        <span role="status">{form.ids.length ? form.ids.length + ' selected' : 'Choose any combination'}</span>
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
            aria-label={'Include ' + p.name} onClick={() => form.toggle(p.id)}>
            {form.ids.includes(p.id) ? '✓ Added to message' : '+ Add to message'}</button>
        </div>
      )}</div>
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
