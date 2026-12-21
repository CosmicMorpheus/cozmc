/* Making a Starprint (#/starprints/new): a name, a birthday, a time of birth (or "I don't know"), and a birthplace.
   While the player chooses, the chart is worked out here as a preview; the server casts it again when it is made,
   and that is the copy that is kept and minted. */
import { useEffect, useMemo, useState } from 'react'
import { ORIGIN_OBSERVATORY } from '../cozmling/celestial/observatory'
import type { Birthplace, CelestialBirthRecord } from '../cozmling/celestial/types'
import { bigThree } from '../cozmling/celestial/interpret'
import { ChartWheel } from '../cozmling/celestial/ui/ChartWheel'
import { parseBirthday } from '../cozmling/domain/starprint'
import { createStarprint, problemText } from './api'
import { cleanName, inputProblem, NAME_MAX, parseBirthTime, type StarprintInput, type StarprintRecord } from './model'
import { PlacePicker } from './PlacePicker'

type Caster = typeof import('./cast')
let casting: Promise<Caster> | null = null
const loadCaster = () => (casting ??= import('./cast').catch(e => { casting = null; throw e }))

export function CreateStarprint({ wallet, count, limit, open, onMade }: {
  wallet: string; count: number; limit: number; open: boolean; onMade: (s: StarprintRecord) => void
}) {
  // one id for this form, so a retry after a lost answer makes the same Starprint, never two
  const [starprintId] = useState(() => crypto.randomUUID())
  const [name, setName] = useState('')
  const [birthday, setBirthday] = useState('')
  const [time, setTime] = useState('12:00')
  const [timeKnown, setTimeKnown] = useState(true)
  const [place, setPlace] = useState<Birthplace | null>(ORIGIN_OBSERVATORY)
  const [caster, setCaster] = useState<Caster | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  useEffect(() => { loadCaster().then(setCaster, () => {}) }, [])

  const input: StarprintInput | null = place ? { starprintId, name: cleanName(name).trim(), birthday, birthTime: timeKnown ? time : null, birthplace: place } : null
  const why = !input ? 'invalid_birthplace' : inputProblem(input)
  const preview: CelestialBirthRecord | null = useMemo(() => {
    if (!caster || !input || !parseBirthday(birthday) || (timeKnown && !parseBirthTime(time))) return null
    try { return caster.castStarprintChart({ ...input, name: input.name || 'preview' }, Date.now()) } catch { return null }
  }, [caster, birthday, time, timeKnown, place, starprintId])

  if (count >= limit) return <p className="panel sp-note" role="status">This wallet keeps its full set of {limit} Starprints. <a className="link" href="#/starprints">See them</a></p>
  if (!open) return <p className="panel sp-note" role="status">Making new Starprints is paused for a moment. Your Starprints are safe.</p>

  async function make() {
    if (!input || why) return
    setBusy(true); setProblem('')
    try { onMade(await createStarprint(wallet, input, new AbortController().signal)) }
    catch (error) { setProblem(problemText(error)) }
    finally { setBusy(false) }
  }

  const hint = why === 'invalid_name' ? 'Give it a name.' : why === 'invalid_birthday' ? 'Choose a birthday between 1900 and 2200.' : why === 'invalid_time' ? 'Choose a time, or tick “I don’t know the time”.' : why === 'invalid_birthplace' ? 'Choose a birthplace.' : ''

  return (
    <div className="sp-create">
      <header className="page-head">
        <p className="kicker">Starprints</p>
        <h1>Make a Starprint</h1>
        <p>Choose any moment: your own birthday, a friend’s, a day that mattered. The sky is read exactly as it was.</p>
      </header>
      <form className="sp-form panel" onSubmit={e => { e.preventDefault(); void make() }}>
        <div className="sp-field">
          <label htmlFor="sp-name">Name</label>
          <input id="sp-name" type="text" value={name} maxLength={NAME_MAX} autoComplete="off" placeholder="e.g. Orbi, Mum’s Starprint, First Light" onChange={e => setName(cleanName(e.target.value))} />
          <p className="sl-fine sl-fine--flush">You choose later whether the name goes on the NFT.</p>
        </div>
        <div className="sp-field sp-field--row">
          <div>
            <label htmlFor="sp-day">Birthday</label>
            <input id="sp-day" type="date" min="1900-01-01" max="2200-12-31" value={birthday} onChange={e => setBirthday(e.target.value)} />
          </div>
          <div>
            <label htmlFor="sp-time">Time of birth</label>
            <input id="sp-time" type="time" value={time} disabled={!timeKnown} onChange={e => setTime(e.target.value.slice(0, 5))} />
          </div>
        </div>
        <label className="sp-check"><input type="checkbox" checked={!timeKnown} onChange={e => setTimeKnown(!e.target.checked)} /> I don’t know the time</label>
        {!timeKnown && <p className="sl-fine">Then the sky is read at midday. The planets will be right (the Moon to within a few degrees), but there’s no Rising sign or houses: those change every few minutes.</p>}
        <PlacePicker value={place} onChange={setPlace} />

        <div className="sp-preview" aria-live="polite">
          {preview ? (
            <>
              <p className="sp-preview__three">{bigThree(preview)}</p>
              <ChartWheel sky={preview} title={`Preview: ${bigThree(preview)}`} focus={null} focusAspect={null} onPick={() => {}} />
            </>
          ) : <p className="sl-fine">{caster ? 'Choose a birthday to see its sky.' : 'Opening the observatory…'}</p>}
        </div>

        {hint && <p className="sl-fine" role="status">{hint}</p>}
        {problem && <p className="sl-bp__problem" role="alert">{problem}</p>}
        <p><button type="submit" className="btn btn--phos" disabled={busy || !!why}>{busy ? 'Reading the sky…' : 'Make this Starprint'}</button></p>
        <p className="sl-fine">Free. It’s saved to your verified wallet ({count + 1} of {limit}). A Starprint never changes once it’s made; you can remove it until it’s minted.</p>
      </form>
    </div>
  )
}
