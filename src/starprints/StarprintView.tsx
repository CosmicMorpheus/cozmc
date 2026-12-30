/* One Starprint (#/starprints/<id>): its birth chart (the observatory's view: wheel, placements, aspects, shapes and
   the Moon), how it was worked out, minting it, and its Weekly Star Chart (#/starprints/<id>/week). */
import { useCallback, useRef, useState, type CSSProperties } from 'react'
import { ELEMENTS } from '../cozmling/domain/starprint'
import { StarprintMintPanel } from '../cozmling/account/StarprintMint'
import type { StarprintMint } from '../cozmling/account/accountClient'
import { About, BirthSky } from '../cozmling/celestial/ui/ObservatoryScreen'
import { errorCode, removeStarprint, problemText } from './api'
import { dateText, timeText, type StarprintRecord } from './model'
import { WeeklyChart } from './WeeklyChart'

export const DISCLAIMER = 'A Starprint’s chart offers symbols to play with: never predictions, and never facts about anyone.'

function Tabs({ id, week }: { id: string; week: boolean }) {
  return (
    <nav className="sk-tabs" aria-label="Starprint views">
      <a href={`#/starprints/${id}`} aria-current={!week ? 'page' : undefined}>Birth chart</a>
      <a href={`#/starprints/${id}/week`} aria-current={week ? 'page' : undefined}>Weekly Star Chart</a>
    </nav>
  )
}

/** onSignedOut: told when the wallet's sign-in has ended (the page then asks to verify it again). */
export function StarprintView({ starprint: s, wallet, week, onRemoved, onSignedOut }: { starprint: StarprintRecord; wallet: string; week: boolean; onRemoved: (id: string) => void; onSignedOut: () => void }) {
  const wheel = useRef<SVGSVGElement>(null)
  const [mint, setMint] = useState<StarprintMint | null | undefined>(undefined)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  const [o1, o2] = ELEMENTS[s.element].orb
  const tabs = <Tabs id={s.starprintId} week={week} />
  const onMint = useCallback((m: StarprintMint | null) => setMint(m), [])

  async function remove() {
    if (!confirm(`Remove ${s.name}? This can’t be undone.`)) return
    setBusy(true); setProblem('')
    try { await removeStarprint(wallet, s.starprintId, new AbortController().signal); onRemoved(s.starprintId) }
    catch (error) { if (errorCode(error) === 'wallet_required') onSignedOut(); else setProblem(problemText(error)) }
    finally { setBusy(false) }
  }

  return (
    <div className="sk-page sl-page sp-view" style={{ '--o1': o1, '--o2': o2 } as CSSProperties}>
      <p className="sk-back"><a className="link" href="#/starprints">← Your Starprints</a></p>
      {week ? (
        <div className="sk-stage"><WeeklyChart starprint={s} wallet={wallet} tabs={tabs} onSignedOut={onSignedOut} /></div>
      ) : (
        <>
          <p className="sp-when">{dateText(s.birthday)}, {timeText(s.birthTime)} · {s.birthplace.fictional ? 'the Origin Observatory, Mauna Kea' : s.birthplace.place}</p>
          <div className="sk-stage"><BirthSky sky={s.chart} name={s.name} wheel={wheel} tabs={tabs} kicker="Starprint" /></div>
          <section className="sk-more sp-more">
            <StarprintMintPanel companion={{ companionId: s.starprintId, name: s.name }} wallet={wallet} open onMint={onMint} onSignedOut={onSignedOut} />
            <About sky={s.chart} name={s.name} note={null} />
            {mint === null && (
              <div className="panel sp-remove">
                <p className="sl-fine sl-fine--flush">Not the moment you meant? Until it’s minted, you can remove this Starprint and make another.</p>
                <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void remove()}>{busy ? 'Removing…' : `Remove ${s.name}`}</button>
                {problem && <p role="alert">{problem}</p>}
              </div>
            )}
          </section>
        </>
      )}
      <p className="sl-fine sk-disclaimer">{DISCLAIMER}</p>
    </div>
  )
}
