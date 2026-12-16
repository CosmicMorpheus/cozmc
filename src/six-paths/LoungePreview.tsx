import { useState } from 'react'
import { paths, type PathId } from './paths'

const cases = {
  signedOut: 'Signed out', nonmember: 'Not a member', wrong: 'Wrong Discord server',
  reaction: 'Interest reaction only', balance: 'Token balance only', expired: 'Expired session',
  missing: 'Missing role', revoked: 'Removed role', transfer: 'Transferred Guardian',
  stale: 'Stale verification', unavailable: 'Service unavailable',
  shared: 'Collection role only', wanderer: 'Wanderer', builder: 'Builder',
  both: 'Wanderer and Builder', all: 'All six Guardians',
} as const

type Scenario = keyof typeof cases
const examples: Partial<Record<Scenario, PathId[]>> = {
  shared: [], wanderer: ['wanderer'], builder: ['builder'], both: ['wanderer', 'builder'],
  all: paths.map(p => p.id),
}
export default function LoungePreview() {
  const [state, setState] = useState<Scenario>('signedOut')
  const [choice, setChoice] = useState<PathId | ''>('')
  const eligible = examples[state]
  return <section className="sp-preview" aria-labelledby="sp-example">
    <span className="sp-label">Local simulation · Fictional data</span>
    <h2 id="sp-example">Guardian Lounge preview</h2>
    <p>No sign-in or verification happens here. NFT Pal support is unconfirmed.</p>
    <ol>
      <li>Verify ownership in the official COZMC Discord with NFT Pal if supported.</li>
      <li>Return to the website and sign in with Discord.</li>
      <li>The server would check current membership and eligible roles before showing any private material.</li>
    </ol>
    <label htmlFor="sp-example-select">Simulate a member state</label>
    <select id="sp-example-select" value={state} onChange={e => {
      setState(e.target.value as Scenario)
      setChoice('')
    }}>
      {Object.entries(cases).map(([id, label]) => <option value={id} key={id}>{label}</option>)}
    </select>
    <div aria-live="polite">
      {!eligible ? <p>Lounge closed. {state === 'transfer' ?
        'The former holder keeps their contribution credit and rank. The new holder cannot reuse a benefit in the same pilot.' :
        'A fresh ownership check in the correct server is required. Retry when verification is available.'} The public Lab stays open.</p> :
        <>
          <h3>Shared notice · Fictional Lantern Ferry rehearsal</h3>
          <p>We’re comparing the dock before and after a change to the Board button.</p>
          {!eligible.length ? <p>Shared access only. A collection role cannot identify a specific Guardian.</p> :
            <fieldset><legend>Preview one possible request per pilot</legend>
              {paths.filter(p => eligible.includes(p.id)).map(p =>
                <label key={p.id} className="sp-option">
                  <input type="radio" name="sample-perk" checked={choice === p.id} onChange={() => setChoice(p.id)} />
                  <strong>{p.name}</strong> · {p.perk}
                </label>)}
            </fieldset>}
          {state === 'all' && <p>The six-symbol frame is cosmetic only. No additional requests, seats or votes.</p>}
          {choice && <p>Preview choice only. No request made.</p>}
        </>}
    </div>
  </section>
}
