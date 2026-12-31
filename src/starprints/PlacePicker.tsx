/* Where was it born? A Starprint's birthplace sets the clock its birth time is read on and the coordinates its
   Rising sign and houses are read from. Two ways:
     Search          a town or city by name, or a postal code (searched as the player types; see places.ts)
     COZMC default   the Origin Observatory on Mauna Kea (Hawaii time all year)
   The site never asks where the player is and never reads their location. */
import { useEffect, useRef, useState } from 'react'
import { coordsText, isDefaultPlace } from '../cozmling/celestial/birthplace'
import { clockText, ORIGIN_OBSERVATORY } from '../cozmling/celestial/observatory'
import type { Birthplace } from '../cozmling/celestial/types'
import { searchPlaces, type FoundPlace } from './places'

type Mode = 'search' | 'default'

export function PlacePicker({ value, onChange }: { value: Birthplace | null; onChange: (place: Birthplace | null) => void }) {
  const [mode, setMode] = useState<Mode>(value && isDefaultPlace(value) ? 'default' : 'search')
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<FoundPlace[]>([])
  const [state, setState] = useState<'' | 'looking' | 'failed'>('')
  const asked = useRef(0)

  useEffect(() => {
    if (mode !== 'search' || query.trim().length < 2) { setFound([]); setState(''); return }
    const n = ++asked.current
    setState('looking')
    const timer = setTimeout(() => {
      searchPlaces(query).then(
        r => { if (n === asked.current) { setFound(r); setState('') } },
        () => { if (n === asked.current) { setFound([]); setState('failed') } },
      )
    }, 180)
    return () => clearTimeout(timer)
  }, [query, mode])

  const choose = (m: Mode) => { setMode(m); onChange(m === 'default' ? ORIGIN_OBSERVATORY : value && !isDefaultPlace(value) ? value : null) }
  const shown = mode === 'default' ? ORIGIN_OBSERVATORY : value

  return (
    <fieldset className="sl-bp sp-place">
      <legend>Where was it born?</legend>
      <p className="sl-fine sl-fine--flush">The place sets the local clock and the Rising sign. A town or a postal code is enough.</p>
      <div className="sl-bp__options">
        <label className={`sl-bp__option${mode === 'search' ? ' is-on' : ''}`}>
          <input type="radio" name="sp-place" checked={mode === 'search'} onChange={() => choose('search')} />
          <span className="sl-bp__name">Find a place</span><span className="sl-bp__note">a town, a city or a postal code, anywhere</span>
        </label>
        <label className={`sl-bp__option${mode === 'default' ? ' is-on' : ''}`}>
          <input type="radio" name="sp-place" checked={mode === 'default'} onChange={() => choose('default')} />
          <span className="sl-bp__name">Use COZMC Default</span><span className="sl-bp__note">the Origin Observatory on Mauna Kea</span>
        </label>
      </div>

      {mode === 'search' && (
        <div className="sl-bp__search">
          <label htmlFor="sp-place-q">Town, city or postal code</label>
          <input id="sp-place-q" type="search" value={query} autoComplete="off" spellCheck={false} placeholder="e.g. Lisbon, 90210, SW1A, Nairobi" onChange={e => setQuery(e.target.value)} />
          <p className="sr-only" role="status">{state === 'looking' ? 'Searching…' : query.trim().length >= 2 ? `${found.length} ${found.length === 1 ? 'place' : 'places'} found` : ''}</p>
          {found.length > 0 && (
            <ul className="sl-bp__results" aria-label="Places found">
              {found.map(p => (
                <li key={p.place.id}>
                  <button type="button" aria-pressed={value?.id === p.place.id} onClick={() => { onChange(p.place); setQuery('') }}>
                    <span>{p.label}</span><small>{p.kind === 'postal' ? `postal code · ${coordsText(p.place)}` : coordsText(p.place)}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {state === 'failed' && <p className="sl-bp__problem" role="alert">The places couldn’t be searched just now (are you offline?). Try again, or use the COZMC default.</p>}
          {state === '' && query.trim().length >= 2 && found.length === 0 && <p className="sl-fine">Nothing found. Try another spelling, a nearby town, or the first part of the postal code.</p>}
        </div>
      )}

      {shown && (
        <div className="sl-bp__card" aria-live="polite">
          <p className="sl-bp__where">{isDefaultPlace(shown) ? <><b>The Origin Observatory</b> · Mauna Kea, Hawaii</> : <><b>{shown.name}</b>{shown.place.startsWith(`${shown.name}, `) ? ` · ${shown.place.slice(shown.name.length + 2)}` : ` · ${shown.place}`}</>}</p>
          <p className="sl-bp__facts">{coordsText(shown)} · {isDefaultPlace(shown) ? 'a fictional observatory on a real mountain, Hawaii time all year' : <>{shown.timeZone.replace(/_/g, ' ')} · {clockText(Date.now(), shown.timeZone)} there now</>}</p>
        </div>
      )}
      {mode === 'search' && !value && <p className="sl-fine">Pick a place from the list, or use the COZMC default.</p>}
      <p className="sl-fine">COZMC never asks where you are and never uses your location. The birthplace is saved privately with your Starprint and never goes on the NFT. Places: <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>) and Natural Earth.</p>
    </fieldset>
  )
}
