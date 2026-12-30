/* Making a Starprint, on the Starprints page itself (#/starprints): a birthday, a time of birth (or "I don't know"), a
   birthplace and a name. Anyone can choose a moment and see its sky: the chart is worked out here, in the browser, as a
   preview, with no wallet. Keeping it needs a verified wallet; the server then casts it again, and that is the copy
   that is kept and minted. What's chosen lives in the page above (StarprintsPage), so connecting a wallet halfway
   through keeps it. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ORIGIN_OBSERVATORY } from '../cozmling/celestial/observatory'
import type { Birthplace, CelestialBirthRecord } from '../cozmling/celestial/types'
import { bigThree } from '../cozmling/celestial/interpret'
import { ChartWheel } from '../cozmling/celestial/ui/ChartWheel'
import { parseBirthday } from '../cozmling/domain/starprint'
import { createStarprint, errorCode, problemText } from './api'
import { cleanName, inputProblem, NAME_MAX, parseBirthTime, type StarprintInput, type StarprintRecord } from './model'
import { PlacePicker } from './PlacePicker'

type Caster = typeof import('./cast')
let casting: Promise<Caster> | null = null
const loadCaster = () => (casting ??= import('./cast').catch(e => { casting = null; throw e }))

/** What's been chosen so far. */
export interface Draft { name: string; birthday: string; time: string; timeKnown: boolean; place: Birthplace | null }
export const NEW_DRAFT: Draft = { name: '', birthday: '', time: '12:00', timeKnown: true, place: ORIGIN_OBSERVATORY }

/** Where a Starprint can be kept: a verified wallet whose Starprints have loaded, with room for one more, while making is open.
    onSignedOut: told when the wallet's sign-in has ended (the page then asks to verify it again). */
export interface Keeper { wallet: string; count: number; limit: number; onMade: (s: StarprintRecord) => void; onSignedOut: () => void }

export function CreateStarprint({ draft, onDraft, keeper, note }: {
  draft: Draft
  onDraft: (change: Partial<Draft>) => void
  keeper: Keeper | null
  /** Without a keeper: why it can't be kept just now, and what to do (shown where the button would be). */
  note: ReactNode
}) {
  // one id for each choice that is sent: a retry after a lost answer makes the same Starprint, never two; with anything
  // changed since (a corrected birthday) it makes the changed one, instead of getting the first one back
  const ids = useRef(new Map<string, string>())
  const [previewId] = useState(() => crypto.randomUUID())
  const [caster, setCaster] = useState<Caster | null>(null)
  const [noCaster, setNoCaster] = useState(false)        // the sky engine couldn't be fetched (offline, on an older copy)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const { name, birthday, time, timeKnown, place } = draft

  useEffect(() => { loadCaster().then(setCaster, () => setNoCaster(true)) }, [])

  const input: StarprintInput | null = place ? { starprintId: previewId, name: cleanName(name).trim(), birthday, birthTime: timeKnown ? time : null, birthplace: place } : null
  const why = !input ? 'invalid_birthplace' : inputProblem(input)
  const preview: CelestialBirthRecord | null = useMemo(() => {
    if (!caster || !input || !parseBirthday(birthday) || (timeKnown && !parseBirthTime(time))) return null
    try { return caster.castStarprintChart({ ...input, name: input.name || 'preview' }, Date.now()) } catch { return null }
  }, [caster, birthday, time, timeKnown, place, previewId])

  async function make() {
    if (!keeper || !input || why) return
    const choice = JSON.stringify(input), starprintId = ids.current.get(choice) ?? crypto.randomUUID()
    ids.current.set(choice, starprintId)
    setBusy(true); setProblem('')
    try { keeper.onMade(await createStarprint(keeper.wallet, { ...input, starprintId }, new AbortController().signal)) }
    catch (error) { if (errorCode(error) === 'wallet_required') keeper.onSignedOut(); else setProblem(problemText(error)) }
    finally { setBusy(false) }
  }

  const hint = why === 'invalid_name' ? 'Give it a name.' : why === 'invalid_birthday' ? 'Choose a birthday between 1900 and 2200.' : why === 'invalid_time' ? 'Choose a time, or tick “I don’t know the time”.' : why === 'invalid_birthplace' ? 'Choose a birthplace.' : ''

  return (
    <section className="sp-create" aria-labelledby="sp-make">
      <header className="sp-create__head">
        <h2 id="sp-make">Make a Starprint</h2>
        <p>Choose any moment: your own birthday, a friend’s, a day that mattered. The sky is read exactly as it was.</p>
      </header>
      <form className="sp-form panel" onSubmit={e => { e.preventDefault(); void make() }}>
        <div className="sp-field sp-field--row">
          <div>
            <label htmlFor="sp-day">Birthday</label>
            <input id="sp-day" type="date" min="1900-01-01" max="2200-12-31" value={birthday} onChange={e => onDraft({ birthday: e.target.value })} />
          </div>
          <div>
            <label htmlFor="sp-time">Time of birth</label>
            <input id="sp-time" type="time" value={time} disabled={!timeKnown} onChange={e => onDraft({ time: e.target.value.slice(0, 5) })} />
          </div>
        </div>
        <label className="sp-check"><input type="checkbox" checked={!timeKnown} onChange={e => onDraft({ timeKnown: !e.target.checked })} /> I don’t know the time</label>
        {!timeKnown && <p className="sl-fine">Then the sky is read at midday. The planets will be right (the Moon to within a few degrees), but there’s no Rising sign or houses: those change every few minutes.</p>}
        <PlacePicker value={place} onChange={p => onDraft({ place: p })} />

        <div className="sp-preview" aria-live="polite">
          {preview ? (
            <>
              <p className="sp-preview__three">{bigThree(preview)}</p>
              <ChartWheel sky={preview} title={`Preview: ${bigThree(preview)}`} focus={null} focusAspect={null} onPick={() => {}} />
            </>
          ) : <p className="sl-fine">{caster ? 'Choose a birthday to see its sky.' : noCaster ? 'The sky couldn’t be worked out (are you offline?). Reload to try again.' : 'Opening the observatory…'}</p>}
        </div>

        <div className="sp-field">
          <label htmlFor="sp-name">Name</label>
          <input id="sp-name" type="text" value={name} maxLength={NAME_MAX} autoComplete="off" placeholder="e.g. Orbi, Mum’s Starprint, First Light" onChange={e => onDraft({ name: cleanName(e.target.value) })} />
          <p className="sl-fine sl-fine--flush">You choose later whether the name goes on the NFT.</p>
        </div>

        {keeper ? (
          <>
            {hint && <p className="sl-fine" role="status">{hint}</p>}
            {problem && <p className="sl-bp__problem" role="alert">{problem}</p>}
            <p><button type="submit" className="btn btn--phos" disabled={busy || !!why}>{busy ? 'Reading the sky…' : 'Make this Starprint'}</button></p>
            <p className="sl-fine">Free. It’s saved to your verified wallet ({keeper.count + 1} of {keeper.limit}). A Starprint never changes once it’s made; you can remove it until it’s minted.</p>
          </>
        ) : <p className="sp-keep" role="status">{note}</p>}
      </form>
    </section>
  )
}
