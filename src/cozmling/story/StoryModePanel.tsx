/* Story Mode on the Cozmling's page: today's visit to a story told over several days.
   One scene a story day, every choice on screen, then what followed and a natural place to stop.
   What changed since last time shows in the scene: a character's words, an object by the stone, a new
   choice. Only the Cozmling's voice lines depend on its Starprint. On the preview site, a dashed box
   holds the test save's controls: a simulated story day, Advance one story day, Reset test story; and
   Advance one story day is offered again under what followed a choice, where a phone reader already is.
   After a tap in the card, the start of what follows is brought into view. */
import { useEffect, useRef } from 'react'
import { STAGE_NAME, type Stage } from '../../companion/look'
import { dayText } from '../celestial/daily'
import { COZMLING_DEV } from '../index'
import { nameOf } from '../domain/care'
import { originalStage } from '../integrations/originalScene'
import type { Companion } from '../types'
import { render, type Visit } from './arc'
import type { StoryModeState } from './useStoryMode'
import { voiceOf } from './voices'

export function StoryModePanel({ c, story }: { c: Companion; story: StoryModeState }) {
  const name = nameOf(c), v = story.visit, head = useRef<HTMLHeadingElement>(null), card = useRef<HTMLElement>(null), top = useRef<HTMLParagraphElement>(null)
  const sceneKey = v?.kind === 'scene' ? `${v.arc.id}:${v.scene.id}:${story.day}` : v?.kind ?? ''
  const shown = useRef(sceneKey)
  // a new scene or what followed a choice: take the reader there
  useEffect(() => { if (shown.current !== sceneKey && shown.current) head.current?.focus({ preventScroll: true }); shown.current = sceneKey }, [sceneKey])
  const testing = story.test?.active ? story.test : null
  // a link straight to Story Mode (#/cozmling/story) opens the page at this card
  const opened = useRef(false)
  useEffect(() => { if (!opened.current && v && /^#\/cozmling\/story\b/.test(location.hash)) { opened.current = true; card.current?.scrollIntoView({ block: 'start' }) } }, [v])
  // after a tap in this card (a choice, a test day, a stage), what follows is read from its first line: brought
  // into view, below the site's header, if it starts above the screen or low on it. Never on its own (a new day at midnight).
  const acted = useRef(0), view = `${sceneKey}|${story.day}|${story.test?.run ?? ''}|${story.test?.active ?? ''}`, seen = useRef(view)
  useEffect(() => {
    if (seen.current === view) return
    seen.current = view
    if (Date.now() - acted.current > 5000 || !top.current) return
    acted.current = 0
    const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0, y = top.current.getBoundingClientRect().top
    if (y < pad || y > innerHeight / 2) top.current.scrollIntoView({ block: 'start' })
  }, [view])
  if (!COZMLING_DEV && (!v || v.kind === 'quiet' || v.kind === 'waiting')) return null       // nothing to tell yet

  const kicker = <p className="kicker" ref={top}>Story Mode · {dayText(story.day)}{testing ? ' · test save' : ''}</p>
  return (
    <section ref={card} id="story-mode" className={`panel sl-sm${testing ? ' is-test' : ''}`} aria-labelledby="sl-sm-title" data-visit={v?.kind ?? 'none'} data-scene={v?.kind === 'scene' ? v.scene.id : v?.kind === 'today' ? v.last.scene : undefined} data-day={story.day} onClickCapture={e => { if ((e.target as Element).closest('button')) acted.current = Date.now() }}>
      {COZMLING_DEV && story.testing && testing && <TestControls name={name} own={originalStage(c)} story={story} />}
      {v ? <Body c={c} name={name} v={v} story={story} head={head} kicker={kicker} />
        : <>{kicker}<p className="sl-fine" role="status" aria-busy={story.status === 'loading'}>{story.status === 'failed' ? 'Story Mode couldn’t be opened just now. It is tried again when you come back.' : 'Opening this story day…'}</p></>}
      {COZMLING_DEV && story.testing && !testing && <TestControls name={name} own={originalStage(c)} story={story} />}
    </section>
  )
}

function Body({ c, name, v, story, head, kicker }: { c: Companion; name: string; v: Visit; story: StoryModeState; head: React.RefObject<HTMLHeadingElement | null>; kicker: React.ReactNode }) {
  const test = COZMLING_DEV && story.testing && story.test?.active ? story.testing : null
  const next = test ? 'In the test save, see what happens next:' : 'The story goes on another day, whenever you come back.'
  // in the test save, the next story day is offered right here too (on a phone, the box at the top is far above)
  const advanceHere = test && <p className="sl-cs__go sl-sm__next"><button type="button" className="btn btn--phos btn--sm" onClick={() => void test.advance()} disabled={story.busy}>Advance one story day</button></p>
  if (v.kind === 'scene') {
    const r = render(v.arc, v.scene, v.ctx, { name, archetype: voiceOf(c) })
    return (
      <>
        {kicker}
        <h2 id="sl-sm-title" ref={head} tabIndex={-1}>{v.arc.title}</h2>
        <p className="sl-sm__visit">Visit {v.number} of {v.arc.visits}{v.scene.title ? <> · <b>{v.scene.title}</b></> : null}{v.arc.status === 'draft' ? ' · draft' : ''}</p>
        <Picture p={r.picture} />
        <div className="sl-cs__body">{r.paragraphs.map((p, i) => <p key={i} className={p.voice ? 'sl-cs__voice' : undefined} data-voice={p.voice ? voiceOf(c) ?? '' : undefined}>{p.text}</p>)}</div>
        <fieldset className="sl-cs__choices" disabled={story.busy}>
          <legend>{r.prompt}</legend>
          {r.choices.map((ch, i) => <button key={ch.id} type="button" className="sl-cs__choice" data-choice={ch.id} onClick={() => void story.choose(ch.id)}><b aria-hidden="true">{'ABC'[i] ?? i + 1}</b><span>{ch.label}</span></button>)}
        </fieldset>
        <p className="sl-fine">Every choice here is a good one, and each one is remembered. {c.kind === 'adventurer' ? <>{name}’s Starprint changes how it sounds, never what you can choose. </> : null}Nothing is rewarded or lost.</p>
      </>
    )
  }
  if (v.kind === 'today') {
    const done = !!v.ctx.arc?.finished, shown = v.last.shown
    return (
      <>
        {kicker}
        <h2 id="sl-sm-title" ref={head} tabIndex={-1}>{v.arc.title}</h2>
        <p className="sl-sm__visit">Visit {v.ctx.arc?.visits.length ?? 1} of {v.arc.visits} · you chose: {v.last.choice?.label}</p>
        <Picture p={v.arc.picture(v.ctx)} />
        <div className="sl-cs__body" aria-live="polite">{(shown?.outcome ?? []).map((t, i) => shown?.voiceAt?.includes(i) ? <p key={i} className="sl-cs__voice" data-voice={shown.voice ?? ''}>{t}</p> : <p key={i}>{t}</p>)}</div>
        {shown?.ending && <p className="sl-sm__ending">Ending: <b>{shown.ending}</b></p>}
        <p className="sl-cs__kept" role="status"><span aria-hidden="true">✓</span> Kept in {name}’s story.</p>
        <p className="sl-fine">{done ? <>The end of {v.arc.title}. Something new may begin another day.</> : next}</p>
        {advanceHere}
      </>
    )
  }
  if (v.kind === 'waiting') return (
    <>
      {kicker}
      <h2 id="sl-sm-title" ref={head} tabIndex={-1}>A story is waiting</h2>
      <p className="sl-fine">When {name} becomes a {STAGE_NAME[v.stage]}, a new story begins in the Cosmic Grove, told over a few days.</p>
      {COZMLING_DEV && story.testing && (story.test?.active
        ? <p className="sl-cs__go"><button type="button" className="btn btn--phos btn--sm" onClick={() => void story.testing!.setStage(v.stage)} disabled={story.busy}>Start it as a {STAGE_NAME[v.stage]} (test save only)</button></p>
        : <p className="sl-fine">To try it now, start a test story save below.</p>)}
    </>
  )
  return (
    <>
      {kicker}
      <h2 id="sl-sm-title" ref={head} tabIndex={-1}>A quiet day in the Grove</h2>
      <p className="sl-fine">{v.finished.length ? <>{v.finished.map(a => a.title).join(', ')}: told and kept. Nothing new in the Grove today.</> : <>Nothing new today.</>}</p>
      {advanceHere}
    </>
  )
}

/** The mossy log by the path (The First Familiar Thing), with whatever the Cozmling made there. */
function LogPicture({ creation }: { creation: string }) {
  const said = ['The mossy log beside the path, under the pines, with glowing mushrooms and a lit lantern.',
    creation === 'pebbles' ? 'A serious pebble face sits on its ledge.' : creation === 'tune' ? 'Two little notes, and a third, hang in the air.' : creation === 'drawing' ? 'A folded picture peeks out of the dry hollow.' : ''].filter(Boolean).join(' ')
  return (
    <svg className="sl-sm__pic" viewBox="0 0 200 84" role="img" aria-label={said} data-scene="log" data-creation={creation}>
      <defs><radialGradient id="sm-lamp"><stop offset="0" stopColor="#ffd98a" stopOpacity=".85" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient></defs>
      <rect width="200" height="84" fill="#120a26" />
      {[[12, 8], [40, 18], [96, 6], [150, 12], [184, 20]].map(([x, y], i) => <rect key={i} x={x} y={y} width="1.6" height="1.6" fill="#e9e3ff" opacity={0.5 + (i % 3) * 0.2} />)}
      {[[18, 60], [34, 64], [176, 58], [190, 63]].map(([x, h], i) => <path key={i} d={`M${x} ${h + 6} L${x - 9} ${h + 6} L${x} ${h - 34} L${x + 9} ${h + 6}Z`} fill="#16301f" />)}
      <path d="M0 68 Q60 62 110 66 T200 64 V84 H0Z" fill="#1d3b2a" />
      {/* the lantern on the path, lit by Alder */}
      <circle cx="160" cy="46" r="16" fill="url(#sm-lamp)" />
      <line x1="160" y1="66" x2="160" y2="44" stroke="#5d6470" strokeWidth="1.4" />
      <rect x="156.5" y="40" width="7" height="9" rx="1.5" fill="#ffe3a0" stroke="#a9803c" strokeWidth=".8" />
      {/* the mossy log, its ledge and the dry hollow */}
      <rect x="54" y="52" width="78" height="16" rx="8" fill="#6b4a32" />
      <path d="M58 54 Q80 46 104 50 Q122 48 130 55 Q110 52 92 54 Q72 52 58 56Z" fill="#4f8a55" />
      <rect x="68" y="51" width="40" height="2.4" rx="1" fill="#8a6a4c" />
      <ellipse cx="92" cy="62" rx="9" ry="4" fill="#2b1c12" />
      {/* glowing mushrooms */}
      {[[46, 66], [138, 66], [143, 67]].map(([x, y], i) => <g key={i}><line x1={x} y1={y} x2={x} y2={y - 4} stroke="#d9d4ec" strokeWidth="1.2" /><ellipse cx={x} cy={y - 5} rx="3.4" ry="1.8" fill="#9fe8ff" opacity=".85" /></g>)}
      {creation === 'pebbles' && <g><ellipse cx="82" cy="48.6" rx="2" ry="1.8" fill="#bdbdb6" /><ellipse cx="90" cy="48.6" rx="2" ry="1.8" fill="#bdbdb6" /><rect x="79" y="44.6" width="14" height="1.8" rx=".9" fill="#a9b2c6" /></g>}
      {creation === 'tune' && <g fill="#ffcf6b"><circle cx="76" cy="38" r="1.8" /><line x1="77.6" y1="38" x2="77.6" y2="31" stroke="#ffcf6b" strokeWidth=".8" /><circle cx="86" cy="34" r="1.8" /><line x1="87.6" y1="34" x2="87.6" y2="27" stroke="#ffcf6b" strokeWidth=".8" /><circle cx="96" cy="30" r="1.8" opacity=".75" /><line x1="97.6" y1="30" x2="97.6" y2="23" stroke="#ffcf6b" strokeWidth=".8" opacity=".75" /></g>}
      {creation === 'drawing' && <g><rect x="86" y="58.5" width="10" height="6" fill="#efe9da" transform="rotate(-8 91 61)" /><path d="M88.5 62 q1.5 -2 3 0" stroke="#2a2a2a" strokeWidth=".6" fill="none" transform="rotate(-8 91 61)" /></g>}
    </svg>
  )
}

/** The picture beside a visit: the mossy log for The First Familiar Thing, otherwise the mossy stone. */
function Picture({ p }: { p: Record<string, string> }) {
  if (p.scene === 'log') return <LogPicture creation={p.creation ?? 'none'} />
  return <StonePicture p={p} />
}

/** The mossy stone, the starflower as the world's rules have left it, and the lantern wherever it is. */
function StonePicture({ p }: { p: Record<string, string> }) {
  const flower = p.flower ?? 'fading', lantern = p.lantern ?? 'none'
  const said = [
    'The mossy stone at the edge of the Grove.',
    flower === 'fading' ? 'Beside it, a starflower glows faintly.' : flower === 'curled' ? 'The starflower’s petals are curled with frost.' : 'Silver seeds lie in the moss where the starflower stood.',
    lantern === 'stone' ? 'A lantern stands beside the stone.' : lantern === 'path' ? 'A lantern lights the path home.' : '',
  ].filter(Boolean).join(' ')
  const petals = [0, 72, 144, 216, 288]
  return (
    <svg className="sl-sm__pic" viewBox="0 0 200 84" role="img" aria-label={said} data-flower={flower} data-lantern={lantern}>
      <defs>
        <radialGradient id="sm-glow"><stop offset="0" stopColor="#ffd98a" stopOpacity=".9" /><stop offset="1" stopColor="#ffd98a" stopOpacity="0" /></radialGradient>
        <radialGradient id="sm-flower"><stop offset="0" stopColor="#9fe8ff" stopOpacity=".7" /><stop offset="1" stopColor="#9fe8ff" stopOpacity="0" /></radialGradient>
      </defs>
      <rect width="200" height="84" fill="#120a26" />
      {[[14, 10], [44, 22], [78, 8], [120, 16], [160, 9], [186, 24], [100, 30]].map(([x, y], i) => <rect key={i} x={x} y={y} width="1.6" height="1.6" fill="#e9e3ff" opacity={0.5 + (i % 3) * 0.2} />)}
      <path d="M0 66 Q50 58 100 64 T200 62 V84 H0Z" fill="#1d3b2a" />
      <path d="M150 84 Q160 72 200 70 V84Z" fill="#2a2140" opacity=".8" />
      {/* the mossy stone */}
      <path d="M70 66 Q72 46 92 44 Q112 43 116 60 L118 66Z" fill="#5d6470" />
      <path d="M74 52 Q86 44 100 47 Q90 46 80 54Z" fill="#4f8a55" />
      {/* the starflower, as the world has left it */}
      <g transform="translate(132 50)">
        {flower !== 'seeds' && <line x1="0" y1="2" x2="0" y2="16" stroke="#4f8a55" strokeWidth="1.6" />}
        {flower === 'fading' && <>
          <circle r="14" fill="url(#sm-flower)" opacity=".55" />
          {petals.map(a => <ellipse key={a} cx="0" cy="-5" rx="2.6" ry="5.2" fill="#a9ecff" opacity=".7" transform={`rotate(${a})`} />)}
          <circle r="2" fill="#fff6c9" />
        </>}
        {flower === 'curled' && <>
          {petals.map(a => <path key={a} d="M0 0 q2 -3 0 -5 q-2 1 -1 3" fill="none" stroke="#cfe8ff" strokeWidth="1.4" opacity=".8" transform={`rotate(${a})`} />)}
          <circle r="1.6" fill="#9fb4c8" />
        </>}
        {flower === 'seeds' && <>
          <path d="M0 16 Q2 10 -2 6" fill="none" stroke="#3f6e46" strokeWidth="1.4" />
          {[[-8, 14], [-3, 15], [4, 14.5], [9, 15.5]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.2" fill="#dfe9f5" />)}
        </>}
      </g>
      {/* the lantern, beside the same stone or lighting the path home */}
      {(lantern === 'stone' || lantern === 'path') && (
        <g transform={lantern === 'stone' ? 'translate(58 52)' : 'translate(176 54)'}>
          <circle cx="0" cy="6" r="16" fill="url(#sm-glow)" />
          <rect x="-4" y="0" width="8" height="11" rx="1.5" fill="#ffcf6b" stroke="#8a6a2a" strokeWidth="1.2" />
          <path d="M-5 0 H5 L3 -3 H-3Z" fill="#8a6a2a" />
          <path d="M-2 -3 Q0 -7 2 -3" fill="none" stroke="#8a6a2a" strokeWidth="1" />
        </g>
      )}
    </svg>
  )
}

/** The preview's test save: a simulated story day, a day at a time. Never in a production build. */
function TestControls({ name, own, story }: { name: string; own: Stage; story: StoryModeState }) {
  const t = story.test, tools = story.testing!
  const stages: (Stage | null)[] = [null, 'sprout', 'cadet', 'explorer', 'guardian']
  return (
    <div className="sl-devpanel sl-sm__test" role="group" aria-label="Story test save (preview only)">
      <p className="sl-sm__testhead">Story test save · preview only</p>
      {!t?.active ? (
        <>
          <p className="sl-fine sl-fine--flush">Play Story Mode in a separate test save, one story day at a time. {name}’s real save and story aren’t touched.</p>
          <p className="sl-cs__go"><button type="button" className="btn btn--ghost btn--sm" onClick={() => void tools.start()} disabled={story.busy}>{t ? 'Use the test save again' : 'Start a test story save'}</button></p>
        </>
      ) : (
        <>
          <p className="sl-sm__day" role="status">Simulated story day: <b>{dayText(t.day)}</b> <span className="muted">(run {t.run})</span></p>
          <p className="sl-cs__go">
            <button type="button" className="btn btn--phos btn--sm" onClick={() => void tools.advance()} disabled={story.busy}>Advance one story day</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void tools.reset()} disabled={story.busy}>Reset test story</button>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => void tools.leave()} disabled={story.busy}>Back to the real save</button>
          </p>
          <p className="sl-fine sl-fine--flush">Growth stage for this test story (the Cozmling itself doesn’t change):</p>
          <div className="chips">{stages.map(s => { const on = (t.stage ?? null) === s; return <button key={s ?? 'own'} type="button" className={`chip${on ? ' on' : ''}`} aria-pressed={on} onClick={() => void tools.setStage(s)} disabled={story.busy}>{s ? STAGE_NAME[s] : `Its own (${STAGE_NAME[own]})`}</button> })}</div>
        </>
      )}
    </div>
  )
}
