import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { advance, canHint, CONFIG, createSession, DAY, dayAt, durationText, hint, missesOf, stageOf, tookText, wordFor, type Session } from '../adrift/engine'
import { canHintRun, createRun, currentIndex, guessRun, hintRun, MAX_SCORE, POINTS, RUN, scoreRun, tickRun, type Run } from '../adrift/run'
import { ADRIFT_KEY, readRun, readSaved, readStats, recordDaily, recordRun, RUN_KEY, streaks } from '../adrift/storage'
import { RescueScene, type SceneStatus } from '../adrift/scene'
import { RescueArt } from '../adrift/RescueArt'
import { onPreviewSite } from '../lib/previewDate'
import { Icon } from '../components/Pixel'
import { SITE_HOST } from '../config'

/* ============================================================
   ADRIFT, in the COZMC arcade: two ways to play a word rescue.
     Daily Rescue (#/arcade/adrift): one word a day, the same for everyone, 10 minutes and 6 misses.
     Rescue Run (#/arcade/adrift/run): five explorers with their own words, 10 minutes for all five, a score.
   It's just for fun: no wallet, rewards, leaderboard or on-chain posting. Progress lives in this
   browser (see src/adrift/engine.ts for what that does and doesn't protect).
   ============================================================ */
const ROWS = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']
const mmss = (ms: number) => { const sec = Math.max(0, Math.ceil(ms / 1000)); return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}` }
const isoDay = (day: number) => new Date(day * DAY).toISOString().slice(0, 10)
const fmt = (n: number) => n.toLocaleString('en-US')
/** How long a finished explorer's rescue (or snap) plays out before the next one, or the ending, takes over. */
const PLAY_OUT_MS = 2800

export function Adrift({ mode = 'daily' }: { mode?: 'daily' | 'run' }) {
  return (
    <>
      <header className="page-head ad-head">
        <p className="kicker"><span className="dot" /> Word rescue · free to play</p>
        <h1 aria-label="Adrift">ADRI<span className="ad-head__f">F</span>T<span className="ad-head__dot">.</span></h1>
        <p className="ad-head__with"><span>with</span> <img src="/assets/cozmc-wordmark-v2-272.webp" srcSet="/assets/cozmc-wordmark-v2-136.webp 136w, /assets/cozmc-wordmark-v2-272.webp 272w, /assets/cozmc-wordmark-v2-408.webp 408w" sizes="122px" alt="COZMC" width={912} height={241} /></p>
        <p className="ad-head__tag"><b>Bring them home.</b> One word. One explorer. One shot.</p>
        <nav className="ad-modes" aria-label="Ways to play Adrift">
          <a href="#/arcade/adrift" aria-current={mode === 'daily' ? 'page' : undefined}><b>Daily Rescue</b><small>One word a day, the same for everyone</small></a>
          <a href="#/arcade/adrift/run" aria-current={mode === 'run' ? 'page' : undefined}><b>Rescue Run</b><small>Five explorers · {durationText(RUN.seconds)} · beat your best</small></a>
        </nav>
      </header>
      {mode === 'run' ? <RescueRun /> : <DailyRescue />}
      <p className="ad-note">Just for the joy of the rescue: no tokens, prizes or wallet needed. Your progress is saved in this browser.</p>
    </>
  )
}

/* ---- the scene: the art, the gauges and the ending ---- */
function Scene({ api, misses, status, mission, run = false, final = null, caption, place }: {
  api: MutableRefObject<RescueScene | null>; misses: number; status: SceneStatus; mission: string
  /** Rescue Run: an explorer's own ending never shows; `final` gives the run's ending once it has played out. */
  run?: boolean; final?: 'won' | 'lost' | null; caption: string; place: string
}) {
  const root = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const s = new RescueScene(root.current!)
    api.current = s; s.start()
    return () => { s.stop(); api.current = null }
  }, [api])
  useEffect(() => { api.current?.update(misses, status, mission) }, [api, misses, status, mission])
  const stage = stageOf(misses, status === 'ready' ? 'playing' : status)
  const bars = status === 'won' ? CONFIG.misses : status === 'lost' ? 0 : CONFIG.misses - Math.min(CONFIG.misses, misses)
  return (
    <div className={`ad-scene crt${run ? ' ad-scene--run' : ''}`} ref={root} data-final={final ?? undefined}>
      <div className="ad-holo" aria-hidden="true" />
      <div className="ad-alarm" aria-hidden="true" />
      <div className="ad-scene__top"><span>{place}</span><span className="ad-live"><i /> <span data-part="beacon">Signal found</span></span></div>
      <RescueArt />
      <dl className="ad-hud" aria-hidden="true">
        <div><dt>Signal</dt><dd className="ad-hud__bars">{Array.from({ length: CONFIG.misses }, (_, i) => <b key={i} className={i < bars ? 'is-on' : ''} />)}</dd></div>
        <div className={stage.tether <= 44 ? 'is-low' : ''}><dt>Tether</dt><dd>{stage.tether}%</dd></div>
        <div className={stage.oxygen <= 21 ? 'is-critical' : stage.oxygen <= 42 ? 'is-low' : ''}><dt>O₂</dt><dd>{stage.oxygen}%</dd></div>
      </dl>
      <p className="ad-caption" aria-hidden="true">{caption}</p>
    </div>
  )
}

/** The letter keys. */
function Keys({ guesses, word, disabled, onKey }: { guesses: string[]; word: string; disabled: boolean; onKey: (c: string) => void }) {
  return (
    <div className="ad-keys" aria-label="Letter keyboard">
      {ROWS.map(row => (
        <div key={row} className="ad-keys__row">
          {[...row].map(c => {
            const used = guesses.includes(c), hit = used && word.includes(c)
            return <button key={c} className={`ad-key${used ? (hit ? ' is-hit' : ' is-miss') : ''}`} disabled={used || disabled} onClick={() => onKey(c)} aria-label={`${c}${used ? (hit ? ', correct' : ', missed') : ''}`}>{c}</button>
          })}
        </div>
      ))}
    </div>
  )
}

/** The word's tiles. `reveal`: show every letter (the missing ones in amber). */
function Word({ word, guesses, reveal }: { word: string; guesses: string[]; reveal: boolean }) {
  return (
    <div className="ad-word" role="img" aria-label={`${word.length} letters: ${[...word].map(c => (reveal || guesses.includes(c) ? c : 'blank')).join(', ')}`}>
      {[...word].map((c, i) => {
        const shown = reveal || guesses.includes(c)
        return <span key={`${i}${shown}`} className={`ad-letter${shown ? ' is-on' : ''}${reveal && !guesses.includes(c) ? ' is-missed' : ''}`} aria-hidden="true">{shown ? c : ''}</span>
      })}
    </div>
  )
}

/** The signal bars and the stage the rescue is at. */
function Tele({ misses, started, status }: { misses: number; started: boolean; status: SceneStatus }) {
  const left = CONFIG.misses - misses, stage = stageOf(misses, status === 'ready' ? 'playing' : status)
  return (
    <div className="ad-tele">
      <span>Signal</span>
      <div className="ad-lives" role="img" aria-label={`${left} misses remaining`}>{Array.from({ length: CONFIG.misses }, (_, i) => <b key={i} className={i < misses ? 'is-used' : ''} />)}</div>
      <span className={`ad-stage ad-stage--${Math.min(6, misses)}${status === 'won' ? ' is-won' : ''}`}>{started ? stage.title : `${CONFIG.misses} misses allowed`}</span>
    </div>
  )
}

/** On a phone, bring the word and the letter keys into view once a mission replaces the (taller) briefing.
    (If they can't both fit, as on a phone held sideways, keep the word just under the sticky header.) */
function scrollToKeys() {
  if (!matchMedia('(max-width: 860px)').matches) return
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const con = document.querySelector('.ad-console'), word = document.querySelector('.ad-word')
    if (!con || !word) return
    const head = document.querySelector('.top')?.getBoundingClientRect().bottom ?? 0
    const mp = document.querySelector('.mp'), mpTop = mp && getComputedStyle(mp).visibility !== 'hidden' ? mp.getBoundingClientRect().top - 8 : innerHeight
    let dy = con.getBoundingClientRect().bottom - Math.min(innerHeight, mpTop)     // keep the keys above the music player
    const wordTop = word.getBoundingClientRect().top
    if (wordTop - dy < head + 8) dy = wordTop - head - 8
    scrollBy({ top: dy, behavior: 'smooth' })
  }))
}

/** Physical keyboard: letters guess (unless typing in a field). */
function useLetterKeys(onLetter: (c: string) => void) {
  const cb = useRef(onLetter)
  cb.current = onLetter
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || (e.target as HTMLElement)?.matches?.('input, textarea, select')) return
      if (/^[a-z]$/i.test(e.key)) { e.preventDefault(); cb.current(e.key.toUpperCase()) }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])
}

function ShareButtons({ text, label }: { text: string; label: string }) {
  const [msg, setMsg] = useState('')
  return (
    <>
      <div className="row">
        <button className="btn btn--ghost" onClick={async () => {
          try { await navigator.clipboard.writeText(text); setMsg('Result copied. The words stay secret.') }
          catch { setMsg('Copying didn’t work here. Select the text below and copy it.') }
        }}>{label}</button>
        <a className="btn btn--ghost" href={`https://x.com/intent/post?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener">Post on X ↗</a>
      </div>
      {msg && <p className="ad-fine" role="status">{msg}</p>}
      {msg.startsWith('Copying') && <textarea className="ad-share" readOnly value={text} onFocus={e => e.currentTarget.select()} aria-label="Your result to copy" />}
    </>
  )
}

/* ============================================================
   DAILY RESCUE: one shared word a day.
   ============================================================ */
function DailyRescue() {
  const [session, setSession] = useState<Session | null>(null)
  const [stats, setStats] = useState(readStats)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [, tick] = useState(0)
  const scene = useRef<RescueScene | null>(null)
  const current = useRef<Session | null>(null)
  const blocked = !!error

  // the one place a mission changes: under a browser lock, from what's saved, so two tabs can't double-play
  const transact = useCallback(async (action?: 'start' | 'hint' | string) => {
    if (!navigator.locks) { setError('This browser can’t safely keep track of your daily attempt. Please use a current Chrome, Edge, Firefox or Safari.'); return }
    try {
      await navigator.locks.request(ADRIFT_KEY, async () => {
        const now = Date.now()
        let s = readSaved()
        const save = (n: Session) => { localStorage.setItem(ADRIFT_KEY, JSON.stringify(n)); s = n }
        if (s?.status === 'playing') { const u = advance(s, now); if (JSON.stringify(u) !== JSON.stringify(s)) save(u) }
        if (action === 'start') {
          if (!(s?.status === 'playing' || (s && s.day >= dayAt(now)))) { save(createSession(now)); setMessage(`Rescue started. ${durationText()} on the clock.`) }
        } else if (action === 'hint' && s?.status === 'playing') {
          const next = hint(s, now)
          if (next.hint && !s.hint) { save(next); setMessage(`Hint: ${next.hint} is in the word. It cost one signal bar.`); scene.current?.ping() }
        } else if (action && s?.status === 'playing') {
          const before = s, next = advance(s, now, action), word = wordFor(next.day)
          save(next)
          if (next.guesses.length > before.guesses.length) {
            const hit = word.includes(action)
            setMessage(hit ? `${action} is in the word.` : `${action} missed. ${stageOf(missesOf(next, word), next.status).title}.`)
            if (hit && next.status === 'playing') scene.current?.ping()
          }
        }
        if (s && s.status !== 'playing') { recordDaily(s); setStats(readStats()) }
        setSession(s)
      })
    } catch { setError('We can’t safely save your mission. Turn on browser storage and reload before starting.') }
  }, [])

  // storage must work before a mission can start
  useEffect(() => {
    try { const probe = ADRIFT_KEY + ':check'; localStorage.setItem(probe, '1'); localStorage.removeItem(probe); setSession(readSaved()) }
    catch { setError('Browser storage is unavailable, or the saved mission is damaged. Today’s rescue can’t start safely.') }
    transact()
  }, [transact])

  // the clock: end a mission at its deadline, roll over at midnight, keep the timer ticking
  useEffect(() => {
    const t = setInterval(() => {
      const s = current.current
      if (s?.status === 'playing' && Date.now() >= s.deadline) transact()
      else if (s && s.status !== 'playing' && s.day < dayAt()) transact()
      else tick(n => n + 1)
    }, 250)
    const onStorage = (e: StorageEvent) => { if (e.key === ADRIFT_KEY) transact() }
    const onVis = () => { if (!document.hidden) transact() }
    addEventListener('storage', onStorage); document.addEventListener('visibilitychange', onVis)
    return () => { clearInterval(t); removeEventListener('storage', onStorage); document.removeEventListener('visibilitychange', onVis) }
  }, [transact])
  useLetterKeys(c => { if (current.current?.status === 'playing') transact(c) })

  const now = Date.now(), today = dayAt(now)
  const s = session && !(session.status !== 'playing' && session.day < today) ? session : null    // yesterday's finished mission makes way for today's
  current.current = s
  const day = s ? s.day : today, word = wordFor(day)
  const playing = s?.status === 'playing', done = !!s && !playing
  const guesses = s?.guesses ?? [], wrong = missesOf(s, word)
  const status: SceneStatus = s?.status ?? 'ready'
  const streak = streaks(stats.daily, today)

  const left = playing ? s!.deadline - now : done ? s!.deadline - s!.ended! : CONFIG.seconds * 1000
  const urgent = playing && left <= 30_000
  const toNext = (today + 1) * DAY - now
  const heading = !s ? 'Bring them home.' : playing ? 'Find the rescue word.' : s.status === 'won' ? 'Safely back on board.' : 'Signal lost. Mission over.'
  const desc = !s ? 'Find the missing word to lock onto our explorer’s signal.' : playing ? 'Solve the word to winch our explorer back. Every miss makes the rescue harder.' : s.status === 'won' ? 'One small word. One explorer, safely home.' : 'Our explorer is out of reach this time. A new rescue is waiting tomorrow.'
  const announce = done ? (s!.status === 'won' ? `Explorer rescued! The word was ${word}. Today’s attempt is complete.` : `Mission over. The word was ${word}. Today’s attempt is complete.`) : message
  const shareText = done ? `COZMC · ADRIFT\n${isoDay(s!.day)}\n${s!.status === 'won' ? '🟩 Explorer rescued' : '⬛ Signal lost'}${s!.hint ? ' · 💡 hint' : ''}\n${'🟧'.repeat(wrong)}${'🟩'.repeat(CONFIG.misses - wrong)}\n${s!.status === 'won' ? `${tookText(s!.ended! - s!.started)} · ` : ''}One word. One shot. #COZMC\n${SITE_HOST}/#/arcade/adrift` : ''
  const streakLine = !streak.played ? '' : `${streak.best ? `Streak ${streak.current} ${streak.current === 1 ? 'day' : 'days'} · best ${streak.best} · ` : ''}${streak.rescued} of ${streak.played} ${streak.played === 1 ? 'mission' : 'missions'} rescued`

  return (
    <>
      <section className={`ad${s ? ` is-${s.status}` : ''}`} aria-label="Daily rescue game">
        <Scene api={scene} misses={wrong} status={status} mission={s ? String(s.started) : 'ready'} place="Deep space · sector 07"
          caption={s?.status === 'won' ? 'Airlock sealed · crew safe' : 'Tether snapped · signal lost'} />

        <div className="panel ad-console">
          <div className="ad-console__head"><span>Daily rescue · {isoDay(day)}</span><span className="ad-tag">Word mission</span></div>
          <div className="ad-status">
            <h2>{heading}</h2>
            <div className={`ad-timer${urgent ? ' is-urgent' : ''}`} role="timer" aria-label={playing ? `${Math.ceil(left / 1000)} seconds remaining` : 'Mission timer'}>{mmss(left)}</div>
          </div>
          <p className="ad-desc">{desc}</p>

          <Word word={word} guesses={guesses} reveal={done} />
          <Tele misses={wrong} started={!!s} status={status} />

          {!s && (
            <div className="ad-ready">
              <div className="ad-brief">
                <img src="/assets/adrift/explorer.webp" alt="" width={320} height={320} />
                <div><b>Signal found</b><span>A COZMC explorer is drifting off sector 07. Find the rescue word and the winch brings them home.</span></div>
              </div>
              <ol className="ad-rules">
                <li><b>01</b><span>Guess a familiar <strong>4 to 7 letter word</strong>, the same for everyone today.</span></li>
                <li><b>02</b><span>You have <strong>{durationText()}</strong> and <strong>{CONFIG.misses} missed letters</strong>. Each miss puts the explorer in more danger.</span></li>
                <li><b>03</b><span>Stuck? <strong>One hint</strong> shows a letter, for the price of a miss.</span></li>
                <li><b>04</b><span><strong>One mission per day</strong> (UTC). The clock keeps running if you leave.</span></li>
              </ol>
              <button className="btn btn--phos ad-start" disabled={blocked} onClick={() => transact('start').then(scrollToKeys)}><Icon name="play" size={11} /> Start today’s rescue</button>
              <p className="ad-fine">Your attempt only begins when you press start.{streakLine && <><br />{streakLine}</>}</p>
            </div>
          )}

          {playing && (
            <div className="ad-play">
              <Keys guesses={guesses} word={word} disabled={blocked} onKey={c => transact(c)} />
              <div className="ad-play__foot">
                <button className="btn btn--ghost btn--sm ad-hint" disabled={blocked || !canHint(s!, word)} onClick={() => transact('hint')}>💡 {s!.hint ? `Hint used: ${s!.hint}` : 'Hint · costs 1 signal bar'}</button>
                <p className="ad-fine">Tap a letter or use your keyboard. Repeated letters are free.</p>
              </div>
            </div>
          )}

          {done && (
            <div className="ad-result">
              <div className="ad-result__card">
                {s!.status === 'won' && <img className="ad-victory" src="/assets/adrift/victory.webp" alt="The COZMC explorer, safe on board, raising a fist" width={480} height={462} />}
                <b className={s!.status === 'won' ? 'ad-holo-text' : undefined}>{s!.status === 'won' ? 'Crew safe. Rescue complete.' : 'Today’s attempt is complete.'}</b>
                <p>The rescue word was <strong>{word}</strong>. {wrong} of {CONFIG.misses} misses used{s!.hint ? ' (one on a hint)' : ''}{s!.status === 'won' ? `, in ${tookText(s!.ended! - s!.started)}` : ''}.</p>
                {streakLine && <p className="ad-streak">{streakLine}</p>}
                <small>Next mission: {new Date((day + 1) * DAY).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' })} your time (00:00 UTC)</small>
              </div>
              <ShareButtons text={shareText} label="Copy spoiler-free result" />
              <a className="btn btn--phos ad-next" href="#/arcade/adrift/run"><Icon name="play" size={10} /> Play a Rescue Run while you wait</a>
            </div>
          )}

          <p className="sr-only" aria-live="polite">{announce}</p>
          {error && <p className="state state--err" role="alert">{error}</p>}
        </div>
      </section>

      <div className="ad-strip"><span><i /> A new signal every day</span><span>Next rescue in {Math.floor(toNext / 3_600_000)}h {Math.floor((toNext % 3_600_000) / 60_000)}m · 00:00 UTC</span></div>
      <TestTools onReset={() => { setSession(null); setMessage('') }} />
    </>
  )
}

/* ============================================================
   RESCUE RUN: five explorers, ten minutes, a score to beat.
   ============================================================ */
/** The explorer to show: the one on the line, or the last one played once the run is over. */
const lastPlayed = (r: Run) => { const i = currentIndex(r); return i >= 0 ? i : r.rescues.map(x => x.status !== 'waiting').lastIndexOf(true) }
/** The run's ending: most of the crew home is a rescue. */
const runEnding = (r: Run): 'won' | 'lost' => scoreRun(r).rescued >= 3 ? 'won' : 'lost'

function RescueRun() {
  const [run, setRun] = useState<Run | null>(null)
  const [stats, setStats] = useState(readStats)
  const [shown, setShown] = useState(0)            // the explorer on screen: a moment behind the run, so each rescue plays out
  const [final, setFinal] = useState<'won' | 'lost' | null>(null)
  const [newBest, setNewBest] = useState(false)
  const [message, setMessage] = useState('')
  const [, tick] = useState(0)
  const scene = useRef<RescueScene | null>(null)
  const current = useRef<Run | null>(null)
  const shownRef = useRef(0)
  shownRef.current = shown

  const commit = useCallback((next: Run) => {
    try { localStorage.setItem(RUN_KEY, JSON.stringify(next)) } catch { /* the run still plays; it just won't survive a reload */ }
    if (next.status === 'over' && recordRun(next)) setNewBest(true)
    if (next.status === 'over') setStats(readStats())
    current.current = next; setRun(next)
  }, [])

  // pick up a saved run (it may have run out while the page was closed)
  useEffect(() => {
    const saved = readRun()
    if (!saved) return
    const r = tickRun(saved, Date.now())
    commit(r)
    setShown(lastPlayed(r))
    if (r.status === 'over') setFinal(runEnding(r))
  }, [commit])

  // the clock, and runs played in another tab
  useEffect(() => {
    const t = setInterval(() => {
      const r = current.current
      if (r?.status === 'playing' && Date.now() >= r.deadline) commit(tickRun(r, Date.now()))
      else tick(n => n + 1)
    }, 250)
    const onStorage = (e: StorageEvent) => { if (e.key === RUN_KEY) { const r = readRun(); if (r) { commit(r); setShown(lastPlayed(r)); setFinal(r.status === 'over' ? runEnding(r) : null) } } }
    addEventListener('storage', onStorage)
    return () => { clearInterval(t); removeEventListener('storage', onStorage) }
  }, [commit])

  // let a finished explorer's rescue (or snap) play out, then bring in the next, or the ending
  const target = run ? lastPlayed(run) : 0
  useEffect(() => {
    if (!run) return
    if (target > shown) { const t = setTimeout(() => setShown(target), PLAY_OUT_MS); return () => clearTimeout(t) }
    if (run.status === 'over' && !final) { const t = setTimeout(() => setFinal(runEnding(run)), PLAY_OUT_MS); return () => clearTimeout(t) }
  }, [run, target, shown, final])

  const start = () => {
    commit(createRun(Date.now(), readStats().recent))
    setShown(0); setFinal(null); setNewBest(false); setMessage(`Rescue Run started. Five explorers, ${durationText(RUN.seconds)} on the clock.`)
    scrollToKeys()
  }
  const act = (what: string) => {
    const prev = current.current, i = prev ? currentIndex(prev) : -1
    if (!prev || prev.status !== 'playing' || i !== shownRef.current) return     // between explorers: wait for the next signal
    const next = what === 'hint' ? hintRun(prev, Date.now()) : guessRun(prev, Date.now(), what)
    if (JSON.stringify(next) === JSON.stringify(prev)) return
    commit(next)
    const x = next.rescues[i], m = missesOf(x, x.word)
    if (x.status === 'won') setMessage(`Explorer ${i + 1} rescued! The word was ${x.word}. Plus ${fmt(POINTS.rescue + (RUN.misses - m) * POINTS.bar)}.`)
    else if (x.status === 'lost') setMessage(`Explorer ${i + 1}’s tether snapped. The word was ${x.word}.`)
    else if (what === 'hint') { setMessage(`Hint: ${x.hint} is in the word. It cost one signal bar.`); scene.current?.ping() }
    else if (x.word.includes(what)) { setMessage(`${what} is in the word.`); scene.current?.ping() }
    else setMessage(`${what} missed. ${stageOf(m).title}.`)
  }
  useLetterKeys(c => act(c))

  const now = Date.now()
  const r = run
  const x = r?.rescues[shown]
  const playing = r?.status === 'playing', over = r?.status === 'over'
  const between = !!r && playing && currentIndex(r) !== shown
  const word = x?.word ?? 'ORBIT', guesses = x?.guesses ?? []
  const misses = x ? missesOf(x, x.word) : 0
  const status: SceneStatus = !x || x.status === 'waiting' ? 'ready' : x.status
  const score = r ? scoreRun(r) : null
  const left = playing ? r!.deadline - now : over ? r!.deadline - r!.ended! : RUN.seconds * 1000
  const urgent = playing && left <= 30_000
  const heading = !r ? 'Five explorers adrift.' : final ? (score!.rescued === RUN.explorers ? 'Everyone’s home.' : `${score!.rescued} of ${RUN.explorers} home.`)
    : x?.status === 'won' ? `Explorer ${shown + 1} is aboard.` : x?.status === 'lost' ? `Explorer ${shown + 1} is lost.` : `Rescue explorer ${shown + 1} of ${RUN.explorers}.`
  const shareText = over && score ? `COZMC · ADRIFT Rescue Run\n${r!.rescues.map(e => e.status === 'won' ? '🟩' : '⬛').join('')} ${score.rescued}/${RUN.explorers} home\nScore ${fmt(score.total)}\n#COZMC ${SITE_HOST}/#/arcade/adrift/run` : ''

  return (
    <>
      <section className={`ad ad--run${final ? ` is-${final}` : ''}`} aria-label="Rescue Run game">
        <Scene api={scene} misses={misses} status={status} mission={r ? `${r.started}:${shown}` : 'ready'} run final={final} place={`Rescue Run · explorer ${shown + 1} of ${RUN.explorers}`}
          caption={score ? `${score.rescued} of ${RUN.explorers} explorers home` : ''} />

        <div className="panel ad-console">
          <div className="ad-console__head"><span>Rescue Run</span><span className="ad-tag">{r && !final ? `Score ${fmt(score!.total)}` : `Best ${fmt(stats.best)}`}</span></div>
          <ol className="ad-crew" aria-label="The five explorers">
            {Array.from({ length: RUN.explorers }, (_, i) => {
              const e = r?.rescues[i], st = !e || (i > shown && !final) ? 'waiting' : e.status
              return <li key={i} className={`is-${st}${i === shown && r && !final ? ' is-now' : ''}`} aria-label={`Explorer ${i + 1}: ${st === 'won' ? 'rescued' : st === 'lost' ? 'lost' : st === 'playing' ? 'on the line' : 'waiting'}`}><span>{i + 1}</span></li>
            })}
          </ol>
          <div className="ad-status">
            <h2>{heading}</h2>
            <div className={`ad-timer${urgent ? ' is-urgent' : ''}`} role="timer" aria-label={playing ? `${Math.ceil(left / 1000)} seconds remaining` : 'Run timer'}>{mmss(left)}</div>
          </div>

          {!r && (
            <div className="ad-ready">
              <ol className="ad-rules">
                <li><b>01</b><span><strong>Five explorers</strong> are adrift, each with their own space word to find.</span></li>
                <li><b>02</b><span><strong>{durationText(RUN.seconds)}</strong> for the whole run, and <strong>{RUN.misses} signal bars</strong> per explorer. A miss or a hint costs a bar.</span></li>
                <li><b>03</b><span>Score <strong>{fmt(POINTS.rescue)}</strong> a rescue, <strong>{fmt(POINTS.bar)}</strong> a bar left, and with all five home, <strong>{POINTS.second}</strong> a second left. Top score {fmt(MAX_SCORE)}.</span></li>
                <li><b>04</b><span>Play as often as you like and <strong>beat your best</strong>.</span></li>
              </ol>
              <button className="btn btn--phos ad-start" onClick={start}><Icon name="play" size={11} /> Start a Rescue Run</button>
              {stats.runs > 0 && <p className="ad-fine">Your best: {fmt(stats.best)} · {stats.runs} {stats.runs === 1 ? 'run' : 'runs'} played</p>}
            </div>
          )}

          {r && !final && (
            <div className="ad-play">
              <Word word={word} guesses={guesses} reveal={status === 'won' || status === 'lost'} />
              <Tele misses={misses} started status={status} />
              <Keys guesses={guesses} word={word} disabled={!playing || between || status !== 'playing'} onKey={act} />
              <div className="ad-play__foot">
                <button className="btn btn--ghost btn--sm ad-hint" disabled={!playing || between || !canHintRun(r)} onClick={() => act('hint')}>💡 {x?.hint ? `Hint used: ${x.hint}` : 'Hint · costs 1 signal bar'}</button>
                <p className="ad-fine">{between || status !== 'playing' ? 'Next signal incoming…' : 'Tap a letter or use your keyboard.'}</p>
              </div>
            </div>
          )}

          {r && final && score && (
            <div className="ad-result">
              <div className="ad-result__card">
                {newBest && <b className="ad-holo-text">New personal best!</b>}
                <table className="ad-score">
                  <tbody>
                    {r.rescues.map((e, i) => {
                      const bars = e.status === 'won' ? RUN.misses - missesOf(e, e.word) : 0
                      return <tr key={i} className={`is-${e.status}`}><th>Explorer {i + 1}</th><td>{e.status === 'waiting' ? 'Not reached' : e.word}</td>
                        <td>{e.status === 'won' ? `${fmt(POINTS.rescue + bars * POINTS.bar)}` : '0'}</td></tr>
                    })}
                    {score.rescued === RUN.explorers && <tr><th>Time left</th><td>{score.seconds}s</td><td>{fmt(score.seconds * POINTS.second)}</td></tr>}
                  </tbody>
                  <tfoot><tr><th>Score</th><td /><td>{fmt(score.total)}</td></tr></tfoot>
                </table>
                <p className="ad-streak">Your best: {fmt(stats.best)} · {stats.runs} {stats.runs === 1 ? 'run' : 'runs'} played</p>
              </div>
              <button className="btn btn--phos ad-start" onClick={start}><Icon name="play" size={11} /> Play again</button>
              <ShareButtons text={shareText} label="Copy result" />
            </div>
          )}

          <p className="sr-only" aria-live="polite">{final && score ? `Run over. ${score.rescued} of ${RUN.explorers} explorers home. Score ${fmt(score.total)}.${newBest ? ' A new personal best.' : ''}` : message}</p>
        </div>
      </section>
    </>
  )
}

/* Testing only: on the preview site with ?adrift-test in the address, a labelled control
   resets this browser's attempt. It never shows on cozmc.live. */
function TestTools({ onReset }: { onReset: () => void }) {
  const [note, setNote] = useState('')
  if (!onPreviewSite() || !new URLSearchParams(location.search).has('adrift-test')) return null
  return (
    <details className="ad-test">
      <summary>Preview testing</summary>
      <p>Reset only your saved Adrift attempt in this browser. This control only appears on the preview site.</p>
      <button className="btn btn--ghost btn--sm" onClick={async () => {
        try { await navigator.locks.request(ADRIFT_KEY, async () => { localStorage.removeItem(ADRIFT_KEY) }); onReset(); setNote('Reset. Press start whenever you’re ready.') }
        catch { setNote('Couldn’t reset. Reload and try again.') }
      }}>Reset my attempt</button>
      {note && <p role="status">{note}</p>}
    </details>
  )
}
