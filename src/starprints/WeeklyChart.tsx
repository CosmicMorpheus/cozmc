/* A Starprint's Weekly Star Chart (#/starprints/<id>/week): the coming seven days against its own chart, for the
   wallet that holds its NFT. The page checks on Algorand that the signed-in wallet holds the asset (one unit of it).
   The week itself is worked out here, from the saved chart and the real sky (week.ts), in the viewer's time zone.

   The check runs in this browser. The week is public astronomy read against a chart its holder made, so a check
   that someone could get round on their own computer gives away nothing private; it keeps the chart a holder's perk. */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ALGOD, TESTNET_ALGOD } from '../config'
import { starprintMints, type StarprintMint } from '../cozmling/account/accountClient'
import type { DailyCelestialReport } from '../cozmling/celestial/daily'
import { dayText } from '../cozmling/celestial/daily'
import { transitTitle, skyNotes } from '../cozmling/celestial/interpret'
import { clockText, playerTimeZone } from '../cozmling/celestial/observatory'
import { ChartWheel, type WheelGhost } from '../cozmling/celestial/ui/ChartWheel'
import { signInfo } from '../cozmling/domain/starprint'
import type { StarprintRecord } from './model'

type Gate = { state: 'checking' } | { state: 'open' } | { state: 'unminted' } | { state: 'minting' } | { state: 'elsewhere'; mint: StarprintMint } | { state: 'failed' }
type Week = typeof import('./week')
let weekLoad: Promise<Week> | null = null
const loadWeek = () => (weekLoad ??= import('./week').catch(e => { weekLoad = null; throw e }))

/** Does this wallet hold the asset? null: the node didn't answer. */
async function holds(network: 'testnet' | 'mainnet', wallet: string, assetId: number): Promise<boolean | null> {
  try {
    const r = await fetch(`${network === 'mainnet' ? ALGOD : TESTNET_ALGOD}/v2/accounts/${wallet}/assets/${assetId}`, { cache: 'no-store' })
    if (r.status === 404) return false
    if (!r.ok) return null
    const body = await r.json() as { 'asset-holding'?: { amount?: number } }
    return Number(body['asset-holding']?.amount ?? 0) >= 1
  } catch { return null }
}

export function WeeklyChart({ starprint: s, wallet, tabs, onSignedOut }: { starprint: StarprintRecord; wallet: string; tabs: ReactNode; onSignedOut: () => void }) {
  const signedOut = useRef(onSignedOut)
  signedOut.current = onSignedOut
  const [gate, setGate] = useState<Gate>({ state: 'checking' })
  const [tries, setTries] = useState(0)

  useEffect(() => {
    const task = new AbortController()
    setGate({ state: 'checking' })
    ;(async () => {
      const info = await starprintMints(wallet, task.signal)
      if (info.signedIn === false) { signedOut.current(); return { state: 'checking' } as Gate }    // the sign-in has ended: it says nothing of what is minted
      const mint = info.mints.find(m => m.companionId === s.starprintId)
      if (!mint || mint.status === 'awaiting_fee') return { state: 'unminted' } as Gate
      if (mint.status !== 'confirmed' || !mint.assetId) return { state: 'minting' } as Gate
      const held = await holds(info.network, wallet, mint.assetId)
      return (held === null ? { state: 'failed' } : held ? { state: 'open' } : { state: 'elsewhere', mint }) as Gate
    })().then(g => { if (!task.signal.aborted) setGate(g) }, () => { if (!task.signal.aborted) setGate({ state: 'failed' }) })
    return () => task.abort()
  }, [wallet, s.starprintId, tries])

  const head = (
    <header className="sk-head">
      <div>
        <p className="kicker">Weekly Star Chart</p>
        <h1>{s.name}’s week</h1>
        <p className="sk-when">The next seven days of the real sky, read against {s.name}’s birth chart.</p>
      </div>
    </header>
  )
  if (gate.state !== 'open') {
    return (
      <>
        {head}{tabs}
        <div className="panel sp-gate" role="status">
          {gate.state === 'checking' ? <p>Checking your wallet for this Starprint’s NFT…</p>
            : gate.state === 'unminted' ? <><p><b>The Weekly Star Chart is for the holder of this Starprint’s NFT.</b> Mint {s.name} and keep it in your wallet to open it.</p><p><a className="btn btn--phos" href={`#/starprints/${s.starprintId}`}>Mint {s.name}</a></p></>
            : gate.state === 'minting' ? <p>{s.name} is being minted. Once it’s in your wallet, its week opens here.</p>
            : gate.state === 'elsewhere' ? <><p>{s.name} is minted as asset {gate.mint.assetId}, but it isn’t in this wallet{gate.mint.delivery?.status === 'delivered' ? ' any more' : ' yet'}.</p>{gate.mint.delivery?.status !== 'delivered' && <p><a className="btn btn--phos" href={`#/starprints/${s.starprintId}`}>Receive it in my wallet</a></p>}</>
            : <p>Your wallet couldn’t be checked just now. <button type="button" className="link" onClick={() => setTries(t => t + 1)}>Try again</button></p>}
        </div>
      </>
    )
  }
  return <>{head}{tabs}<TheWeek s={s} /></>
}

type Pick = { day: number; transit: number } | null

function TheWeek({ s }: { s: StarprintRecord }) {
  const [week, setWeek] = useState<DailyCelestialReport[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [pick, setPick] = useState<Pick>({ day: 0, transit: 0 })
  const timeZone = useMemo(playerTimeZone, [])

  useEffect(() => {
    let on = true
    loadWeek().then(m => { if (on) setWeek(m.readWeek(s.chart, { timeZone, now: Date.now() })) }).catch(() => { if (on) setFailed(true) })
    return () => { on = false }
  }, [s.chart, timeZone])

  if (failed) return <p className="panel sp-note" role="alert">The week’s sky couldn’t be worked out (are you offline?). Reload to try again.</p>
  if (!week) return <p className="state state--load" role="status">Reading the week’s sky…</p>

  const chosen = pick ? week[pick.day]?.transits[pick.transit] : undefined
  const ghost: WheelGhost | null = chosen ? (() => {
    const lon = chosen.b === 'ascendant' || chosen.b === 'midheaven' ? s.chart.angles?.[chosen.b].lon : s.chart.bodies[chosen.b].lon
    return lon == null ? null : { id: chosen.b, lon, from: chosen.a, kind: chosen.kind }
  })() : null
  // the wheel: the birth chart, with the chosen moment's planet placed where it will be that day
  const sky = chosen ? { ...s.chart, bodies: { ...s.chart.bodies, [chosen.a]: { ...s.chart.bodies[chosen.a], lon: week[pick!.day].sky[chosen.a].lon, degree: week[pick!.day].sky[chosen.a].degree, retrograde: week[pick!.day].sky[chosen.a].retrograde } } } : s.chart
  const first = week[0], last = week[week.length - 1]

  return (
    <section className="sp-week">
      <div className="sp-week__wheel">
        <ChartWheel sky={sky} ghost={ghost} title={chosen ? transitTitle(chosen, s.name) : `${s.name}’s birth chart`} desc="The birth chart, with the chosen day’s planet and the point of the chart it meets." focus={null} focusAspect={null} onPick={() => {}} />
        <p className="sl-fine sk-legend">{chosen ? <>{dayText(week[pick!.day].day)}: {transitTitle(chosen, s.name)}{chosen.exactAt != null ? `, exact at ${clockText(chosen.exactAt, timeZone)}` : ''}.</> : 'Choose a moment in the week to see it on the wheel.'}</p>
        <p className="sl-fine">{dayText(first.day)} to {dayText(last.day)}, in your time zone ({timeZone.replace(/_/g, ' ')}).</p>
      </div>
      <ol className="sp-days">
        {week.map((d, i) => (
          <li key={d.day} className="panel sp-day">
            <h2>{i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : dayText(d.day).split(',')[0]} <span className="sl-fine sl-fine--flush">{i < 2 ? dayText(d.day) : dayText(d.day).split(', ').slice(1).join(', ')}</span></h2>
            <p className="sp-day__moon">Moon in {signInfo(d.sky.moon.sign).name} · {d.moonPhase.name}, {Math.round(d.moonPhase.illumination * 100)}% lit</p>
            {d.transits.length ? (
              <ul className="sk-list">
                {d.transits.slice(0, 3).map((t, k) => (
                  <li key={`${t.a}-${t.b}-${t.kind}`}>
                    <button type="button" aria-pressed={pick?.day === i && pick.transit === k} className={pick?.day === i && pick.transit === k ? 'is-on' : undefined} onClick={() => setPick({ day: i, transit: k })}>
                      <span>{transitTitle(t, s.name)}</span><span className="sk-dms">{t.exactAt != null ? `exact ${clockText(t.exactAt, timeZone)}` : t.applying ? 'building' : 'easing'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="sl-fine">A quiet day: nothing close to {s.name}’s own sky.</p>}
            {skyNotes(d, s.name).slice(1).map(n => <p key={n} className="sl-fine sl-fine--flush">{n}</p>)}
          </li>
        ))}
      </ol>
    </section>
  )
}
