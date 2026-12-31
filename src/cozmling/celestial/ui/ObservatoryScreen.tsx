/* The observatory: a Cozmling's sky, in two views.
   Birth sky (#/cozmling/sky): the wheel, a table of every placement, the aspects and patterns, the
   Moon's phase, and a plain account of how the chart was worked out and what (if anything) couldn't be.
   Today's sky (#/cozmling/sky/today): where the planets are now, and how they meet its own sky (TodaySky.tsx).
   Choosing anything shows what it might mean, in the reading box beside the wheel. Both views share one
   stage and one background, the violet nebula (NebulaBackground.tsx), which carries on, undisturbed, when the view
   changes. (The Cosmic Vortex, components/CosmicVortex.tsx, used to swirl behind the wheel; Mark chose the nebula
   alone, Nov 18, 2026. The component is kept for other pages.) */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { signInfo } from '../../domain/starprint'
import { nameOf } from '../../domain/care'
import { NebulaBackground } from './NebulaBackground'
import type { Companion } from '../../types'
import { aspectReading, aspectTitle, bigThree, DISCLAIMER, moonPhaseReading, patternReading, placementReading, type Reading } from '../interpret'
import { clockText } from '../observatory'
import { isDefaultPlace } from '../birthplace'
import { starprintDisagrees } from '../options'
import type { CelestialBirthRecord, PointId } from '../types'
import { cozmlingStore } from '../../index'
import { skyVisitKey } from '../../story/useDailyStory'
import { useLiveSky } from '../useLiveSky'
import { skyColors, useLateSky } from '../useSky'
import { BODIES, dms, ORDINAL, POINTS } from '../zodiac'
import { AS_TEXT as T, ASPECT_GLYPH, ChartWheel } from './ChartWheel'
import { AboutToday, TodaySky } from './TodaySky'
import { StarReading } from './StarReading'
import { plainBirthReading, plainDailyReading } from '../readingFacts'
import './celestial.css'

export type SkyMode = 'birth' | 'today'
type Pick = { kind: 'point'; id: PointId } | { kind: 'aspect'; i: number } | { kind: 'pattern'; i: number } | { kind: 'phase' }
const FIRST = 8

/** On a phone the reading sits above the lists, so after something is picked, bring it into view. */
function bringIntoView(el: HTMLElement | null) {
  if (!el || typeof matchMedia !== 'function' || !matchMedia('(max-width: 900px)').matches) return
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
  requestAnimationFrame(() => el.scrollIntoView({ block: 'nearest', behavior: calm ? 'auto' : 'smooth' }))
}

function SkyTabs({ mode, kind }: { mode: SkyMode; kind: CelestialBirthRecord['kind'] }) {
  return (
    <nav className="sk-tabs" aria-label="Observatory views">
      <a href="#/cozmling/sky" aria-current={mode === 'birth' ? 'page' : undefined}>{kind === 'birth' ? 'Birth sky' : 'Awakening sky'}</a>
      <a href="#/cozmling/sky/today" aria-current={mode === 'today' ? 'page' : undefined}>Today’s sky</a>
    </nav>
  )
}

/** readingWallet: the wallet that owns this Cozmling, for a reading written on the server (null: the plain reading only). */
export function ObservatoryScreen({ companion: c, mode = 'birth', readingWallet = null }: { companion: Companion; mode?: SkyMode; readingWallet?: string | null }) {
  const sky = c.celestial, name = nameOf(c), [o1, o2] = skyColors(c)
  const stage = useRef<HTMLDivElement>(null), wheel = useRef<SVGSVGElement>(null)
  const today = useLiveSky(c, { enabled: mode === 'today' })
  useLateSky(c)
  // looking at today's sky together is one of the things a day's story can invite
  const seenDay = mode === 'today' ? today.report?.day : undefined
  useEffect(() => { if (seenDay) void cozmlingStore()?.writeMeta(skyVisitKey(c.companionId), seenDay).catch(() => {}) }, [seenDay, c.companionId])
  useEffect(() => { scrollTo(0, 0) }, [])

  if (!sky) return (
    <div className="sk-page">
      <p className="sk-back"><a className="link" href="#/cozmling">← Back to the Star Loft</a></p>
      <header className="page-head"><p className="kicker">Observatory</p><h1>{name}’s sky</h1>
        <p>{c.hatch.status === 'egg' ? <>{name} is still a Star Egg. Its birth sky is read the minute it hatches.</>
          : c.kind === 'adventurer' ? <>Reading the sky {name} was born under…</>
          : <>{name}’s sky hasn’t been read yet. You can read it from the Star Loft, if you’d like to.</>}</p>
      </header>
    </div>
  )

  const signName = (s: Parameters<typeof signInfo>[0]) => signInfo(s).name
  const tabs = <SkyTabs mode={mode} kind={sky.kind} />

  return (
    <div className="sk-page sl-page" style={{ '--o1': o1, '--o2': o2 } as CSSProperties}>
      <NebulaBackground />
      <p className="sk-back"><a className="link" href="#/cozmling">← Back to the Star Loft</a></p>
      <StarReading companionId={c.companionId} name={name} kind={mode === 'today' ? 'daily' : 'birth'} wallet={readingWallet}
        plain={mode === 'today' ? (today.report ? plainDailyReading(today.report, name) : null) : plainBirthReading(sky, name)}
        day={mode === 'today' ? today.report?.day : undefined} />
      <div className="sk-stage" ref={stage}>
        {mode === 'today'
          ? <TodaySky natal={sky} name={name} live={today} wheel={wheel} tabs={tabs} onChoose={bringIntoView} />
          : <BirthSky sky={sky} name={name} wheel={wheel} tabs={tabs} />}
      </div>

      <section className="sk-more">
        {mode === 'today'
          ? <AboutToday natal={sky} name={name} live={today} />
          : <About sky={sky} name={name} note={c.kind === 'adventurer' && starprintDisagrees(c) ? `${name}’s Starprint was chosen before skies were read. At its birth minute the Sun was in ${signName(sky.bodies.sun.sign)}.` : null} />}
      </section>
      <p className="sl-fine sk-disclaimer">{DISCLAIMER}</p>
    </div>
  )
}

/** The birth sky: the chart that never changes. (Also the Starprints page's chart: kicker names the page.) */
export function BirthSky({ sky, name, wheel, tabs, kicker = 'Observatory' }: { sky: CelestialBirthRecord; name: string; wheel: RefObject<SVGSVGElement | null>; tabs: ReactNode; kicker?: string }) {
  const [pick, setPick] = useState<Pick>({ kind: 'point', id: 'sun' })
  const [all, setAll] = useState(false)
  const readingBox = useRef<HTMLDivElement>(null)
  const choose = (next: Pick) => { setPick(next); bringIntoView(readingBox.current) }
  const reading: Reading = pick.kind === 'point' ? placementReading(sky, name, pick.id)
    : pick.kind === 'aspect' ? aspectReading(sky.aspects[pick.i])
    : pick.kind === 'pattern' ? patternReading(sky.patterns[pick.i])
    : moonPhaseReading(sky, name)
  const shown = all ? sky.aspects : sky.aspects.slice(0, FIRST)
  const tz = sky.birthplace.timeZone, theirs = sky.moment.displayTimeZone
  const isPoint = (id: PointId) => pick.kind === 'point' && pick.id === id
  const signName = (s: Parameters<typeof signInfo>[0]) => signInfo(s).name

  return (
    <>
      <header className="sk-head">
        <div>
          <p className="kicker">{kicker}</p>
          <h1>{name}’s {sky.kind === 'birth' ? 'birth sky' : 'awakening sky'}</h1>
          <p className="sk-when">
            {sky.kind === 'birth' ? 'Born' : 'Given its sky'} {clockText(sky.moment.ms, tz, true)}, {isDefaultPlace(sky.birthplace) ? 'at the Origin Observatory on Mauna Kea (Hawaii time)' : `in ${sky.birthplace.place} (${sky.birthplace.name} time)`}.
            {theirs && theirs !== tz && <> That was {clockText(sky.moment.ms, theirs, true)} where you were.</>}
          </p>
          <p className="sl-id"><span className="sl-id__sign">{bigThree(sky)}</span><span>{sky.moonPhase.name}</span></p>
        </div>
      </header>
      {tabs}

      <section className="sk-main">
        <div className="sk-col">
          <div className="sk-wheelbox sk-o1">
            <ChartWheel svgRef={wheel} sky={sky} title={`${name}’s ${sky.kind} sky: ${bigThree(sky)}`} focus={pick.kind === 'point' ? pick.id : null} focusAspect={pick.kind === 'aspect' ? sky.aspects[pick.i] : null} onPick={id => setPick({ kind: 'point', id })} />
            <p className="sl-fine sk-legend"><span className="sk-legend__item"><span className="sk-key sk-key--flow" /> flowing</span><span className="sk-legend__item"><span className="sk-key sk-key--tension" /> tense</span><span className="sk-legend__item">tap a planet or a row to read about it</span></p>
          </div>
          <div className="panel sk-o4">
            <header className="panel__head"><h2>Aspects</h2><span className="sl-fine sl-fine--flush">{sky.aspects.length} in all</span></header>
            <ul className="sk-list sk-aspects">
              {shown.map((a, i) => (
                <li key={`${a.a}-${a.b}`}>
                  <button type="button" aria-pressed={pick.kind === 'aspect' && pick.i === i} className={pick.kind === 'aspect' && pick.i === i ? 'is-on' : undefined} onClick={() => choose({ kind: 'aspect', i })}>
                    <span className="sk-g" aria-hidden="true">{POINTS[a.a].glyph} {ASPECT_GLYPH[a.kind]}{T} {POINTS[a.b].glyph}</span>
                    <span>{aspectTitle(a)}</span><span className="sk-dms">{dms(a.orb)}</span>
                  </button>
                </li>
              ))}
            </ul>
            {sky.aspects.length > FIRST && <p><button type="button" className="link" aria-expanded={all} onClick={() => setAll(v => !v)}>{all ? 'Show fewer' : `Show all ${sky.aspects.length}`}</button></p>}
          </div>
        </div>
        <div className="sk-col">
          <div className="panel sk-reading sk-o2" aria-live="polite" ref={readingBox}>
            <h2>{reading.title}</h2>
            {reading.lines.map(l => <p key={l}>{l}</p>)}
          </div>

          <div className="panel sk-tablebox sk-o3">
            <header className="panel__head"><h2>Placements</h2></header>
            <table className="sk-table">
              <thead><tr><th scope="col">Point</th><th scope="col">Sign</th><th scope="col">House</th><th scope="col"><span className="sr-only">Motion</span></th></tr></thead>
              <tbody>
                {[...BODIES, ...(sky.angles ? (['ascendant', 'midheaven'] as const) : [])].map(id => {
                  const p = id === 'ascendant' || id === 'midheaven' ? sky.angles![id] : sky.bodies[id]
                  const body = id === 'ascendant' || id === 'midheaven' ? null : sky.bodies[id]
                  return (
                    <tr key={id} className={isPoint(id) ? 'is-on' : undefined}>
                      <th scope="row"><button type="button" aria-pressed={isPoint(id)} onClick={() => choose({ kind: 'point', id })}><span className="sk-g" aria-hidden="true">{POINTS[id].glyph}</span>{POINTS[id].short}</button></th>
                      <td><span className="sk-g" aria-hidden="true">{signInfo(p.sign).glyph}{T}</span>{signName(p.sign)} <span className="sk-dms">{dms(p.degree)}</span></td>
                      <td>{body?.house ? ORDINAL[body.house - 1] : '–'}</td>
                      <td>{body?.retrograde ? <abbr title="retrograde">℞</abbr> : body?.stationary ? <abbr title="stationary">st</abbr> : ''}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="panel sk-o5">
            <header className="panel__head"><h2>Shapes and the Moon</h2></header>
            <ul className="sk-list">
              {sky.patterns.map((p, i) => (
                <li key={`${p.kind}-${p.points.join('-')}`}>
                  <button type="button" aria-pressed={pick.kind === 'pattern' && pick.i === i} className={pick.kind === 'pattern' && pick.i === i ? 'is-on' : undefined} onClick={() => choose({ kind: 'pattern', i })}>
                    <span>{patternReading(p).title}</span><span className="sk-dms">{p.points.length} planets</span>
                  </button>
                </li>
              ))}
              <li>
                <button type="button" aria-pressed={pick.kind === 'phase'} className={pick.kind === 'phase' ? 'is-on' : undefined} onClick={() => choose({ kind: 'phase' })}>
                  <span className="sk-moon" aria-hidden="true" style={{ '--lit': sky.moonPhase.illumination, '--side': sky.moonPhase.angle < 180 ? 1 : -1 } as CSSProperties} />
                  <span>{sky.moonPhase.name}</span><span className="sk-dms">{Math.round(sky.moonPhase.illumination * 100)}% lit</span>
                </button>
              </li>
            </ul>
            {sky.patterns.length === 0 && <p className="sl-fine">No stellium, grand trine, T-square or grand cross in this sky.</p>}
          </div>
        </div>
      </section>
    </>
  )
}

/** How this chart was worked out, in plain words, and anything that couldn't be. */
export function About({ sky, name, note }: { sky: CelestialBirthRecord; name: string; note: string | null }) {
  const b = sky.birthplace
  return (
    <div className="panel sk-about">
      <header className="panel__head"><h2>About this chart</h2></header>
      <dl>
        <div><dt>Where</dt><dd>{b.fictional
          ? <>{b.name} (a fictional place), standing on {b.place} at {Math.abs(b.latitude).toFixed(4)}° {b.latitude >= 0 ? 'N' : 'S'}, {Math.abs(b.longitude).toFixed(4)}° {b.longitude >= 0 ? 'E' : 'W'}.</>
          : <>{b.place} (a real place{b.choice === 'surprise' ? ', picked by surprise' : b.choice === 'chosen' ? ', chosen by its player' : ''}), at {Math.abs(b.latitude).toFixed(4)}° {b.latitude >= 0 ? 'N' : 'S'}, {Math.abs(b.longitude).toFixed(4)}° {b.longitude >= 0 ? 'E' : 'W'}, on {b.timeZone.replace(/_/g, ' ')} time.{b.source && <> Coordinates and time zone: {b.source}.</>}</>}</dd></div>
        <div><dt>When</dt><dd>{sky.moment.utc.replace('T', ' ').replace('.000Z', ' UTC')}. {sky.accuracy.moment}</dd></div>
        <div><dt>Zodiac</dt><dd>Tropical: the signs follow the seasons, starting from the spring equinox, as in Western astrology.</dd></div>
        <div><dt>Houses</dt><dd>{sky.houses ? 'Whole-sign houses: each house is one whole sign, counted from the Rising sign’s.' : 'None: they need the time of birth.'}</dd></div>
        <div><dt>Positions</dt><dd>Seen from the centre of the Earth. {sky.accuracy.positions}</dd></div>
        <div><dt>Worked out</dt><dd>{new Date(sky.calculatedAt).toLocaleString()} by {sky.engine.name} {sky.engine.version}. It will never change: this is {name}’s sky for good.</dd></div>
        <div><dt>Left out</dt><dd>{sky.omitted.length ? sky.omitted.map(o => `${o.field}: ${o.why}`).join(' ') : 'Nothing: every part of this chart could be worked out.'}</dd></div>
        {note && <div><dt>Note</dt><dd>{note}</dd></div>}
      </dl>
    </div>
  )
}
