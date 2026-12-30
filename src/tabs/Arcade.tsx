import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { GAMES } from '../arcade/games'
import type { ArcadeGame, GameHandle, GameHud, GameResult, GameSize, IntroPage, TouchButton } from '../arcade/types'
import type { ViewState } from '../arcade/gfx/contract'
import { plausible } from '../arcade/types'
import { sfx } from '../arcade/sfx'
import { useChain } from '../lib/data'
import { LabInvitation } from '../six-paths/Guardian'
import { gameBoard, projectRank } from '../lib/boards'
import { PostScore } from '../arcade/PostScore'
import { Intro } from '../arcade/Intro'
import { fmt, compact } from '../lib/format'
import { countdown, dailyNo, msToReset, seedFor, utcDay } from '../lib/daily'
import { gameEvent, liveStreak, recordRun, runBadges, setSkin as saveSkin, todaysDaily, useProfile } from '../lib/profile'
import { TIERS, tierOf } from '../lib/tiers'
import { Addr, Optional } from '../components/ui'
import { Icon, TierBadge } from '../components/Pixel'
import { useMe } from '../components/Wallet'
import { ShareBtn } from '../components/Share'
import { scoreShare } from '../lib/sharePayloads'
import { DAILY_PRIZES, GIVEAWAY, SCORE_FEE_ALGO } from '../config'
import { GameThumb } from '../components/GameThumb'
import { GiveawayStrip } from '../components/GiveawayStrip'
import { DailyStrip } from '../components/DailyPrize'
import { AdriftCabinet } from '../adrift/Cabinet'
import { canWin, dailyLive, featuredGame } from '../lib/dailyPrize'
import { prizeFor, weekOf } from '../lib/giveaway'
import { SocialIcon, socialLinks } from '../components/Community'
import type { RunOutcome } from '../companion/care'
import { FIRE_CANCEL_EVENT, STICK_EVENT, notForTheGame } from '../arcade/keys'
import { COZMLING_V2, startCozmling } from '../cozmling'
import { COZMLINGS_HIDDEN } from '../cozmling/flags'
import { RELICS_RULES, relicsMessage, relicsTools } from '../arcade/games/reapersRelics'
import { SECRET } from '../arcade/games/reapersRelicsArt'
import relicsPortrait from '../arcade/games/art/relics-secret.webp'

// the Cozmling art loads with its own chunk (precached for offline play: see vite.config.ts); without it, the cabinet plays on.
// Not in the build at all while Cozmlings are hidden.
const Buddy = COZMLINGS_HIDDEN ? null : lazy(() => import('../companion/Buddy').then(m => ({ default: m.Buddy })))

/** Each finished run cheers up your Cozmling: with the rebuilt Cozmling on, the Starprint you have selected;
    otherwise (or for a first-version Cozmling) the wallet's, or a guest one kept in this browser. */
async function cheerCozmling(owner: string | null | undefined, run: { daily: boolean; best: boolean }): Promise<RunOutcome | null> {
  if (COZMLING_V2) {
    const outcome = await cheerStarprint(run).catch(() => undefined)
    if (outcome !== undefined) return outcome
  }
  const { cheer } = await import('../companion/care')
  return cheer(owner, run)
}

/** The selected Starprint's share of a run (undefined: no Starprint is selected, so the first version's path runs). */
async function cheerStarprint(run: { daily: boolean; best: boolean }): Promise<RunOutcome | null | undefined> {
  const store = await startCozmling()
  const { selectedId, companions } = store.getState()
  const chosen = companions.find(c => c.companionId === selectedId)
  if (!chosen || chosen.kind !== 'adventurer') return undefined
  const { arcadeCheer } = await import('../cozmling/domain/care')
  const { utcDay } = await import('../companion/care')
  let outcome: RunOutcome | null = null
  const res = await store.update(chosen.companionId, (cur, now) => {
    const out = arcadeCheer(cur, run, now)
    outcome = out.outcome
    return out.companion
  }, { note: { eventId: `arcade:${chosen.companionId}:${utcDay()}`, type: 'arcade-run' } })
  return res.ok ? outcome : null
}

export function Arcade({ playing, daily, setPlaying }: { playing: string | null; daily: boolean; setPlaying: (id: string | null, daily?: boolean) => void }) {
  const game = GAMES.find(g => g.id === playing)
  return game ? <Cabinet key={game.id} game={game} daily={daily} onExit={() => setPlaying(null)} /> : <Floor onPlay={setPlaying} />
}

/** Ticks once a minute so countdowns stay honest. */
function useMinute() {
  const [, set] = useState(0)
  useEffect(() => { const t = setInterval(() => set(n => n + 1), 30_000); return () => clearInterval(t) }, [])
}

/* ---------- the arcade floor ---------- */
function Floor({ onPlay }: { onPlay: (id: string, daily?: boolean) => void }) {
  const { scores } = useChain('scores')
  const profile = useProfile()
  useMinute()
  const today = utcDay(), streak = liveStreak(profile)
  const discord = socialLinks()[0]
  return (
    <>
      <header className="page-head arcade-floor__head">
        <h1>Arcade</h1>
        <p>{GAMES.length} arcade games plus Adrift, the word rescue. All free to play, no wallet needed: tap a screen to start. To compete on the leaderboard, post a run from a connected wallet for {SCORE_FEE_ALGO} ALGO plus network fees; it buys COZMC and burns it in the Bonfire.</p>
      </header>
      {/* the games first, so a phone shows one without scrolling; the daily rules, prizes and the Lab follow them */}
      <div className="cabinets">
        {GAMES.map(g => {
          const top = gameBoard(g, scores.data ?? [])[0]
          const dTop = gameBoard(g, scores.data ?? [], today)[0]
          const mine = todaysDaily(g.id, profile)
          return (
            <article className="cab" key={g.id}>
              <button className="cab__screen" onClick={() => onPlay(g.id)} aria-label={`Play ${g.title}`}>
                <GameThumb game={g} />
                <span className="cab__attract" aria-hidden="true">Press start</span>
              </button>
              <div className="cab__body">
                <h2>{g.title}{g.playtest && <span className="cab__tag">In playtest</span>}</h2>
                {g.subtitle && <p className="cab__subtitle">{g.subtitle}</p>}
                <p>{g.tagline}</p>
                <dl className="cab__stats">
                  <div><dt>High score</dt><dd>{top ? <><b>{fmt(top.score)}</b> <Addr address={top.player} /></> : scores.data ? 'Nobody yet. Take the crown.' : '…'}</dd></div>
                  <div><dt>Today’s daily</dt><dd>{dTop ? <><b>{fmt(dTop.score)}</b> <Addr address={dTop.player} /></> : scores.data ? 'Wide open' : '…'}{mine != null && <span className="muted"> · you {fmt(mine)}</span>}</dd></div>
                </dl>
                <div className="row">
                  <button className="btn btn--phos" onClick={() => onPlay(g.id)}><Icon name="play" size={10} /> Free play</button>
                  <button className="btn btn--ghost" onClick={() => onPlay(g.id, true)}>Daily #{dailyNo()}</button>
                </div>
              </div>
            </article>
          )
        })}
        <AdriftCabinet />
      </div>
      <div className="arcade-after">
        <section className="daily-strip" aria-label="Daily Challenge">
          <div className="daily-strip__tag">Daily #{dailyNo()}</div>
          <p>Every game has one seeded run today, the same for everyone. Play it as often as you like; your best counts. <span className="muted">Resets in {countdown(msToReset())}.</span></p>
          {streak > 0 && <p className="daily-strip__streak"><b>{streak}</b> day streak</p>}
        </section>
        {dailyLive() ? <DailyStrip /> : <><DailyStrip /><GiveawayStrip /></>}
        <LabInvitation />
      </div>
      {discord && (
        <aside className="arcade-ask">
          <p><b>Got a game idea?</b> The next cabinet could be yours. Pitch it, playtest with us, or help build it in the Discord.</p>
          <a className="btn btn--discord btn--sm" href={discord.url} target="_blank" rel="noopener"><SocialIcon name="discord" size={14} /> Share it on Discord</a>
        </aside>
      )}
    </>
  )
}

/* ---------- on-screen controls: they press the same keys a keyboard would ---------- */
const KEY: Record<TouchButton, string> = { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', jump: ' ', rotate: 'ArrowUp', down: 'ArrowDown', drop: ' ', hold: 'c', tap: ' ', thrust: 'ArrowUp', fire: ' ', shield: 'ArrowDown', stick: '', laser: 'f', tow: ' ' }
const LABEL: Record<TouchButton, string> = { left: '◀', right: '▶', up: '▲', jump: 'JUMP', rotate: '⟳', down: '▼', drop: 'DROP', hold: 'HOLD', tap: 'TAP', thrust: 'THRUST', fire: 'FIRE', shield: 'SHIELD', stick: '', laser: 'FIRE', tow: 'TOW' }
const press = (k: string, down: boolean) => dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key: k, bubbles: true }))
/** Each tug control belongs to the first thumb on it. Losing capture after a normal lift is a no-op. */
function useThumb(active: boolean, start: (e: React.PointerEvent) => void, finish: (cancelled: boolean) => void, move?: (e: React.PointerEvent) => void) {
  const owner = useRef<number | null>(null), resting = useRef<number | null>(null)   // resting: a thumb put down here, whether or not the game was listening
  const end = (e: React.PointerEvent) => {
    if (resting.current === e.pointerId) resting.current = null
    if (owner.current !== e.pointerId) return
    owner.current = null
    finish(e.type !== 'pointerup')
  }
  useEffect(() => {
    if (!active) return
    const reset = () => {
      if (owner.current === null) return
      owner.current = null
      finish(true)
    }
    addEventListener('blur', reset)
    return () => { removeEventListener('blur', reset); reset() }
    // Each control keeps the same action for its lifetime, including when TOW becomes DETACH.
  }, [active])
  return {
    onPointerDown(e: React.PointerEvent) {
      e.preventDefault()
      if (resting.current === null) resting.current = e.pointerId
      if (!active || owner.current !== null) return
      owner.current = e.pointerId
      try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* the edge of the control ends an uncaptured press */ }
      start(e)
    },
    onPointerMove(e: React.PointerEvent) {
      // the stick takes up a thumb that stayed on it through a pause; FIRE and TOW wait for a new press
      if (active && move && owner.current === null && resting.current === e.pointerId) {
        owner.current = e.pointerId
        try { e.currentTarget.setPointerCapture?.(e.pointerId) } catch { /* as above */ }
      }
      if (owner.current === e.pointerId) move?.(e)
    },
    onPointerLeave(e: React.PointerEvent) { if (!e.currentTarget.hasPointerCapture?.(e.pointerId)) end(e) },
    onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end,
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  }
}
/** A round pad for one thumb: the game is told how far it has slid from the middle, so a little tilt is a little turn. */
function Stick({ active }: { active: boolean }) {
  const [at, setAt] = useState<[number, number]>([0, 0])
  const slide = (x: number, y: number) => { dispatchEvent(new CustomEvent(STICK_EVENT, { detail: { x, y } })); setAt([x, y]) }
  const move = (e: React.PointerEvent) => {
    const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1
    const far = Math.max(1, Math.hypot(x, y))   // past the rim still counts as the rim
    slide(x / far, y / far)
  }
  const thumb = useThumb(active, move, () => slide(0, 0), move)
  return (
    <div className="pad__stick" role="group" aria-label="Fly: slide your thumb" {...thumb}>
      <span className="pad__nub" style={{ transform: `translate(${at[0] * 60}%, ${at[1] * 60}%)` }} />
    </div>
  )
}
function TugButton({ action, active, towing }: { action: 'laser' | 'tow'; active: boolean; towing: boolean }) {
  const detach = action === 'tow' && towing
  const thumb = useThumb(active, () => press(KEY[action], true), cancelled => {
    if (action === 'laser' && cancelled) dispatchEvent(new Event(FIRE_CANCEL_EVENT))
    else press(KEY[action], false)
  })
  return (
    <button className={`pad__btn pad__btn--${action}${detach ? ' is-detach' : ''}`} disabled={!active}
      aria-label={detach ? 'Detach load' : LABEL[action]} {...thumb}>
      {detach ? 'DETACH' : LABEL[action]}
    </button>
  )
}
const SWAP_KEY = 'cozmc-pad-swap'
function TouchPad({ buttons, towing, playing, paused }: { buttons: TouchButton[]; towing: boolean; playing: boolean; paused: boolean }) {
  // one thumb flies, the other fires and tows: either way round. The tow button says what a press would do now
  const tug = buttons.includes('stick')
  const active = playing && !paused
  const [swapped, setSwapped] = useState(() => { try { return localStorage.getItem(SWAP_KEY) === '1' } catch { return false } })
  const swap = () => setSwapped(s => { try { localStorage.setItem(SWAP_KEY, s ? '0' : '1') } catch { /* private mode */ } return !s })
  const directional = buttons.length === 4 && buttons.includes('up')
  // a ship's controls: turn under the left thumb, thrust, shield and fire under the right
  const flight = buttons.includes('thrust') && buttons.includes('fire')
  return (
    <div className={`pad${directional ? ' pad--directional' : ''}${flight ? ' pad--flight' : ''}${tug ? ` pad--tug${swapped ? ' pad--swap' : ''}` : ''}`} aria-label="Touch controls" style={{ ['--cols' as string]: buttons.length > 4 ? 3 : buttons.length }}>
      {buttons.map(b => b === 'stick' ? <Stick key={b} active={active} />
        : b === 'laser' || b === 'tow' ? <TugButton key={b} action={b} active={active} towing={towing} /> : (
        <button key={b} className={`pad__btn pad__btn--${b}`} aria-label={b}
          onPointerDown={e => { e.preventDefault(); (e.target as HTMLElement).setPointerCapture?.(e.pointerId); press(KEY[b], true) }}
          onPointerUp={() => press(KEY[b], false)} onPointerCancel={() => press(KEY[b], false)} onContextMenu={e => e.preventDefault()}>
          {LABEL[b]}
        </button>
      ))}
      {tug && <button className="pad__swap" disabled={active} onClick={swap}>Swap sides</button>}
      {/* on its side a phone has no room for the bar the Pause button is on */}
      {tug && <button className="pad__swap pad__pause" disabled={!playing} onClick={() => { press('p', true); press('p', false) }}>{paused ? 'Resume' : 'Pause'}</button>}
    </div>
  )
}

/* ---------- skins, unlocked by holder tier ---------- */
function SkinPicker({ game, current, tierIdx, onPick, disabled }: { game: ArcadeGame; current: string; tierIdx: number; onPick: (id: string) => void; disabled: boolean }) {
  const [hint, setHint] = useState('')
  if (!game.skins?.length) return null
  return (
    <section className="panel skins">
      <header className="panel__head"><h2>Skins</h2><span className="muted small">by holder tier</span></header>
      <div className="skins__grid">
        {game.skins.map(s => {
          const t = TIERS[s.tier], locked = s.tier > tierIdx
          return (
            <button key={s.id} className="skin" aria-pressed={current === s.id} aria-disabled={locked || disabled} disabled={disabled && !locked}
              title={locked ? `Hold ${compact(t.min)}+ COZMC (${t.name}) to unlock` : s.name}
              onClick={() => { if (locked) setHint(`${s.name} unlocks at ${t.name} tier: hold ${compact(t.min)}+ COZMC in a connected wallet.`); else { setHint(''); onPick(s.id) } }}>
              <TierBadge tier={t} size={22} />
              <span>{s.name}</span>
              {locked && <em>{compact(t.min)}+</em>}
            </button>
          )
        })}
      </div>
      {hint && <p className="small muted skins__hint">{hint}</p>}
    </section>
  )
}

/* ---------- a playable cabinet ---------- */

function Cabinet({ game, daily: startDaily, onExit }: { game: ArcadeGame; daily: boolean; onExit: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const cab = useRef<HTMLDivElement>(null)
  const playArea = useRef<HTMLDivElement>(null)
  const handle = useRef<GameHandle | null>(null)
  const lives = game.maxLives ?? 3
  const [hud, setHud] = useState<GameHud>({ score: 0, lives, level: game.initialLevel ?? 1 })
  const [controls, setControls] = useState(game.controls)
  const [pages, setPages] = useState<IntroPage[]>([])   // the game's introduction, for the mode and device
  const [introAt, setIntroAt] = useState<number | null>(() => { try { return localStorage.getItem(`cozmc-intro-${game.id}`) ? null : 0 } catch { return 0 } })
  const [powerSeconds, setPowerSeconds] = useState(0)
  const [gamePaused, setGamePaused] = useState(false)
  const [towing, setTowing] = useState(false)   // Nightshift Salvage has something on its line
  const [powerMessage, setPowerMessage] = useState('Collect a gold infinity orb to turn the chase.')
  const [announced, setAnnounced] = useState('')   // what a game without a message bar of its own last told screen readers
  const relics = game.id === 'reapers-relics'
  const [relicsStatus, setRelicsStatus] = useState(RELICS_RULES)
  const [relicsKit, setRelicsKit] = useState(RELICS_KIT)
  const [relicsPhase, setRelicsPhase] = useState(0)   // 1 in play, 2 between levels, 0 with no run (and in a run's closing moment)
  const [relicsSecret, setRelicsSecret] = useState(false)   // the hidden relic was found: its dedication shows under the board
  const relicsScore = useRef(RELICS_SCORE)
  // a game with more than one shape (Reaper Relics: tall on a phone held upright, wide elsewhere) follows the window
  const [size, setSize] = useState<GameSize>(() => game.sizeFor?.({ width: innerWidth, height: innerHeight }) ?? { width: game.width, height: game.height })
  const overAt = useRef(0)
  const runDay = useRef<number | null>(null)            // set while/after a Daily run
  const [mode, setModeState] = useState<'free' | 'daily'>(startDaily ? 'daily' : 'free')
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready')
  const [result, setResult] = useState<(GameResult & { day: number | null }) | null>(null)
  const [newBest, setNewBest] = useState<'' | 'best' | 'daily'>('')
  const [muted, setMuted] = useState(sfx.muted)
  const [graphics, setGraphics] = useState<ViewState>('classic')   // what a 3D game is drawing with (src/arcade/gfx/stage.ts says)
  const [waiting, setWaiting] = useState(false)                    // Start was pressed while 3D was loading: the run begins in 3D as soon as it is ready
  const [postedFor, setPostedFor] = useState<{ result: GameResult; owner: string; txid: string } | null>(null)
  const [cheer, setCheer] = useState<RunOutcome | null>(null)
  const { scores, reload } = useChain('scores')
  const { activeAddress } = useWallet()
  const { openConnect, holding } = useMe()
  const owner = useRef(activeAddress)
  owner.current = activeAddress
  const profile = useProfile()
  useMinute()

  const today = utcDay()
  const boardDay = result?.day ?? (mode === 'daily' ? today : null)
  const board = gameBoard(game, scores.data ?? [], boardDay ?? undefined)
  const best = mode === 'daily' ? todaysDaily(game.id, profile) ?? 0 : profile.best[game.id] ?? 0

  // skins: the saved choice, if the wallet's tier still unlocks it
  const tierIdx = activeAddress ? TIERS.indexOf(tierOf(holding ?? 0)) : 0
  const skins = game.skins ?? []
  const saved = profile.skins[game.id]
  const skin = skins.find(s => s.id === saved && s.tier <= tierIdx)?.id ?? skins[0]?.id ?? 'classic'

  useEffect(() => {
    let last = 0
    const screen = canvas.current!, onGraphics = (e: Event) => setGraphics((e as CustomEvent<ViewState>).detail)
    screen.addEventListener('cozmc:graphics', onGraphics)           // before create(): it may say at once that 3D can't run here
    const h = game.create(screen, {
      onHud(next) { const now = performance.now(); if (now - last > 80) { last = now; setHud(next) } },
      onEvent(type, v) {
        if (type === 'pause') { setGamePaused(!!v); return }
        if (type === 'towing') { setTowing(!!v); return }
        if (type === 'relics-status') { setRelicsStatus(relicsMessage(v)); return }
        if (type === 'relics-tools') { setRelicsKit(relicsTools(v)); return }
        if (type === 'relics-phase') { setRelicsPhase(v); return }
        if (RELICS_TALLY.includes(type)) { relicsScore.current = { ...relicsScore.current, [type.slice(7)]: v }; return }
        if (type === 'relics-secret') { relicsScore.current = { ...relicsScore.current, secret: !!v }; setRelicsSecret(!!v); return }
        if (type === 'supernova-time') { setPowerSeconds(v); return }
        if (type === 'supernova') { setPowerMessage('Supernova activated! Chase the voidlings for bonus points.'); return }
        if (type === 'supernova-ending') { setPowerMessage('Supernova is fading. Get ready to dodge again.'); return }
        if (type === 'supernova-end') { setPowerMessage('Supernova ended. Dodge the voidlings and find another orb.'); return }
        gameEvent(type, v)
      },
      onStatus(message) { setPowerMessage(message); setAnnounced(message) },
      onOver(r) {
        setGamePaused(false); setPowerSeconds(0); setPowerMessage('Run complete. Your next orbit is waiting.')
        overAt.current = performance.now()
        const day = runDay.current
        const rec = recordRun(game.id, r.score, day)
        runBadges(day != null, rec.streak)
        setNewBest(day != null ? (rec.newDailyBest ? 'daily' : '') : rec.newBest ? 'best' : '')
        if (!COZMLINGS_HIDDEN && r.score > 0 && r.ms >= 5000) cheerCozmling(owner.current, { daily: day != null, best: day != null ? rec.newDailyBest : rec.newBest }).then(setCheer, () => {})
        setResult({ ...r, day }); setPhase('over'); setHud(h => r.finalHud ?? { ...h, score: r.score, lives: 0 })
      },
    }, { skin, size })
    handle.current = h
    document.fonts.load('700 8px Silkscreen').then(() => { if (handle.current === h) h.setSkin?.(skin) }, () => {})   // repaint the idle screen in the pixel font
    return () => { screen.removeEventListener('cozmc:graphics', onGraphics); h.destroy() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game])
  useEffect(() => { handle.current?.setSkin?.(skin) }, [skin])
  useEffect(() => {
    const h = handle.current
    if (phase !== 'ready' || !h?.prepare) return
    const pointer = matchMedia('(pointer: coarse)')
    const prepare = () => { setControls(h.prepare!(mode === 'daily')); setPages(h.intro?.(mode === 'daily') ?? []) }
    prepare()
    pointer.addEventListener('change', prepare)
    return () => pointer.removeEventListener('change', prepare)
  }, [game, mode, phase])
  useEffect(() => {
    if (!game.sizeFor) return
    const fit = () => { const n = game.sizeFor!({ width: innerWidth, height: innerHeight }); setSize(s => s.width === n.width && s.height === n.height ? s : n) }
    addEventListener('resize', fit); return () => removeEventListener('resize', fit)
  }, [game])
  useEffect(() => { handle.current?.setSize?.(size) }, [size])

  // the game fills the screen: open with the cabinet at the top, and bring the whole play area into view on start
  useEffect(() => { cab.current?.scrollIntoView({ block: 'start' }) }, [])
  const showPlayArea = () => {
    const r = playArea.current?.getBoundingClientRect()
    if (r && (r.top < 0 || r.bottom > innerHeight)) playArea.current!.scrollIntoView({ block: 'start' })
  }

  const setMode = (m: 'free' | 'daily') => {
    setHud({ score: 0, lives, level: game.initialLevel ?? 1 })
    setAnnounced(''); setPostedFor(null); setWaiting(false)
    setModeState(m); setResult(null); setPhase('ready')
    history.replaceState(null, '', `#/arcade/${game.id}${m === 'daily' ? '/daily' : ''}`)
  }
  const introducing = phase === 'ready' && introAt !== null && pages.length > 0
  const introAsked = useRef(false), startButton = useRef<HTMLButtonElement>(null)   // opened from "How to play", not by itself
  useEffect(() => { if (introducing) showPlayArea() }, [introducing])
  const skipIntro = () => { endIntro(); requestAnimationFrame(() => startButton.current?.focus({ preventScroll: true })) }
  const endIntro = () => {
    setIntroAt(null); handle.current?.showIntro?.(null, mode === 'daily', 0)
    try { localStorage.setItem(`cozmc-intro-${game.id}`, '1') } catch { /* private mode: it shows again next time */ }
  }
  const start = () => {
    if (game.graphics3d && graphics === 'loading') { sfx.unlock(); setWaiting(true); return }
    begin()
  }
  useEffect(() => { if (waiting && graphics !== 'loading') begin() })  // 3D is on, or it can't be: either way the run begins now
  const begin = () => {
    setWaiting(false)
    if (introducing) endIntro()
    const day = utcDay()
    runDay.current = mode === 'daily' ? day : null
    setPowerSeconds(0); setPowerMessage('Collect a gold infinity orb to turn the chase.')
    setGamePaused(false); setRelicsKit(RELICS_KIT)
    relicsScore.current = RELICS_SCORE; setRelicsSecret(false)
    setPhase('play'); setResult(null); setNewBest(''); canvas.current?.focus({ preventScroll: true }); showPlayArea()
    handle.current?.start(mode === 'daily' ? { seed: seedFor(game.id, day), day } : undefined)
  }
  useEffect(() => {
    // Enter/Space starts a run, but not in the first moment after dying (mashing jump shouldn't restart)
    // …and not when the key is meant for a button, link, field, menu or dialog
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (introducing && !notForTheGame(e)) {   // the introduction turns its pages with the arrows, Enter and Space, and Escape skips it
        if (e.repeat && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return }   // a held key reads no pages
        const button = tag === 'BUTTON' || tag === 'A', on = e.key === 'ArrowRight' || (!button && (e.key === 'Enter' || e.key === ' '))
        if (!on && e.key !== 'ArrowLeft' && e.key !== 'Escape') return
        e.preventDefault()
        if (e.key === 'Escape') skipIntro()
        else if (e.key === 'ArrowLeft') setIntroAt(Math.max(0, introAt - 1))
        else if (introAt < pages.length - 1) setIntroAt(introAt + 1)
        else if (e.key !== 'ArrowRight') start()
        return
      }
      // (a key still held from the run doesn't begin the next one: its result would be gone before it could be posted)
      if ((e.key === 'Enter' || e.key === ' ') && !e.repeat && phase !== 'play' && !waiting && performance.now() - overAt.current > 900 && tag !== 'BUTTON' && tag !== 'A' && !notForTheGame(e)) { e.preventDefault(); start() }
    }
    addEventListener('keydown', k); return () => removeEventListener('keydown', k)
  })

  const projection = result && scores.data ? projectRank(board, result.score, activeAddress) : undefined
  const receipt = postedFor?.result === result && postedFor.owner === activeAddress ? postedFor : null
  const ok = result ? plausible(game, result.score, result.ms, undefined, result.day) : false
  const dayNo = dailyNo(boardDay ?? today)
  const where = result?.day != null ? 'today’s daily board' : 'the board'
  // the daily prizes: is this today's prize game, and does this run count for it?
  const prizeGame = dailyLive() && featuredGame(today).id === game.id
  const prizeRun = prizeGame && result?.day === today
  const prizeLine = DAILY_PRIZES.prizes.map(fmt).join(' / ')
  // said in the posting review: free play, a paid post and today's prize are three different things
  const prizeNote = !dailyLive() ? `It also earns a ticket in this week’s ${compact(prizeFor(Math.max(1, weekOf())))} COZMC giveaway.`
    : !prizeRun ? `Not a prize entry: only today’s Daily run of ${featuredGame(today).title} counts for the daily prizes.`
    : activeAddress && !canWin(activeAddress) ? 'This account can’t win the daily prizes, so the post goes on the board only.'
    : projection?.best ? 'Your earlier run is the one that counts for today’s prize.'
    : `Counts for today’s prize: the top three Daily scores at 00:00 UTC win ${prizeLine} COZMC.`

  return (
    <div className={`cabinet cabinet--${game.id}${phase === 'play' ? ' is-playing' : ''}`} ref={cab}>
      <div className="cabinet__bar">
        <button className="btn btn--sm btn--ghost" onClick={onExit}>← Arcade</button>
        <h1 className="cabinet__title">{game.title}{game.subtitle && <span className="cabinet__subtitle">{game.subtitle}</span>}</h1>
        {game.pauseButton && <button className="btn btn--sm btn--ghost" disabled={phase !== 'play'} aria-pressed={gamePaused}
          onClick={() => { handle.current?.setPaused?.(!gamePaused); if (gamePaused) canvas.current?.focus({ preventScroll: true }) }}>{gamePaused ? 'Resume' : 'Pause'}</button>}
        <button className="btn btn--sm btn--ghost" onClick={() => { setMuted(!muted); handle.current?.setMuted(!muted) }} aria-pressed={!muted}>{muted ? 'Sound off' : 'Sound on'}</button>
        {game.graphics3d && <button className="btn btn--sm btn--ghost" onClick={() => handle.current?.command?.(graphics === '3d' || graphics === 'loading' ? '3d-off' : '3d-on')}>
          {graphics === '3d' ? 'Use original' : graphics === 'classic' ? 'Use 3D' : graphics === 'unavailable' ? '3D not available here' : phase === 'play' ? '3D from the next run' : '3D loading…'}</button>}
      </div>

      <div className="cabinet__mode">
        <div className="seg seg--tight" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === 'free'} disabled={phase === 'play'} onClick={() => setMode('free')}>Free play</button>
          <button role="tab" className="is-daily" aria-selected={mode === 'daily'} disabled={phase === 'play'} onClick={() => setMode('daily')}>Daily #{dailyNo()}</button>
        </div>
        <p className="small muted">{mode === 'daily'
          ? <>Same run for everyone today. Resets in {countdown(msToReset())}.{liveStreak(profile) > 0 && <> Streak <b className="phos">{liveStreak(profile)}</b>.</>}</>
          : 'A fresh random run every time.'}</p>
        {prizeGame && <p className="cabinet__prize"><Icon name="trophy" size={11} /> {mode === 'daily'
          ? <>Today’s prize game: the top three Daily scores at 00:00 UTC win {prizeLine} COZMC. <a href="#/arcade/prizes">Rules</a></>
          : <>This is today’s prize game. Switch to <b>Daily #{dailyNo()}</b> to compete for {prizeLine} COZMC.</>}</p>}
      </div>

      <div className="cabinet__grid">
        <div className={`cabinet__play${relics ? ' cabinet__play--relics' : ''}`} ref={playArea} data-shape={size.width < size.height ? 'tall' : 'wide'} style={{ ['--ar' as string]: size.width / size.height }}>
          <div className="hud" aria-live="off">
            <span>Score <b>{String(hud.score).padStart(6, '0')}</b></span>
            {lives > 0 && <span className="hud__lives" role="img" aria-label={`${hud.lives} of ${lives} lives`}>{Array.from({ length: lives }, (_, i) => <span key={i} className={i < hud.lives ? 'on' : ''}><Icon name="heart" size={12} /></span>)}</span>}
            <span>{game.levelLabel ?? 'Lvl'} <b>{hud.level}</b></span>
            <span className="hide-sm">{mode === 'daily' ? 'Today' : 'Best'} <b>{fmt(best)}</b></span>
          </div>
          {game.id === 'stardust-run' && <div className={`maze-power${powerSeconds > 0 ? ' is-active' : ''}`}>
            <span className="maze-power__symbol" aria-hidden="true">∞</span>
            <div><b>{powerSeconds > 0 ? 'Supernova active' : phase === 'play' ? `Level ${hud.level}` : 'Supernova'}</b><p role="status" aria-live="polite">{powerMessage}</p></div>
            {powerSeconds > 0 && <strong aria-label={`${powerSeconds} seconds remaining`}>{powerSeconds}s</strong>}
          </div>}
          {game.id !== 'stardust-run' && announced && <p className="sr-only" role="status" aria-live="polite">{announced}</p>}
          <div className={`screen crt${pages.length ? ' crt--clear' : ''}`}>
            <canvas ref={canvas} tabIndex={0} aria-label={`${game.title} game screen`} />
            {introducing && <Intro pages={pages} page={introAt} focus={introAsked.current} onPage={setIntroAt} onSkip={skipIntro} onStart={start}
              onShow={(page, covered) => handle.current?.showIntro?.(page, mode === 'daily', covered)} />}
            {waiting && (
              <div className="screen__overlay">
                <p className="screen__big blink-slow" role="status">Loading 3D</p>
                <p className="screen__detail">Your run starts by itself.</p>
                <button className="btn btn--ghost" onClick={begin}>Play in original graphics</button>
              </div>
            )}
            {phase === 'ready' && !introducing && !waiting && (
              <div className={`screen__overlay${game.touch?.includes('laser') ? ' screen__overlay--long' : ''}`}>
                {mode === 'daily' && <p className="screen__tag">Daily #{dailyNo()}</p>}
                <p className="screen__big blink-slow">Press start</p>
                <div className="row row--center">
                  <button className="btn btn--phos" ref={startButton} onClick={start}>Start</button>
                  {pages.length > 0 && <button className="btn btn--ghost" onClick={() => { introAsked.current = true; setIntroAt(0) }}>How to play</button>}
                </div>
                <ul className="screen__controls">{controls.map(c => <li key={c}>{c}</li>)}</ul>
              </div>
            )}
            {phase === 'over' && result && !waiting && (
              <div className={`screen__overlay screen__overlay--over${relics ? ' screen__overlay--relics' : ''}${game.touch?.includes('laser') ? ' screen__overlay--long' : ''}`}
                /* where the mouse fires, a shot meant for the run that just ended must not press what appears under it */
                onClickCapture={e => { if (game.touch?.includes('laser') && e.detail > 0 && performance.now() - overAt.current < 900) { e.preventDefault(); e.stopPropagation() } }}>
                {result.day != null && <p className="screen__tag">Daily #{dailyNo(result.day)}</p>}
                <p className={result.victory ? 'screen__big screen__big--won' : 'screen__big'}>{result.victory ?? (relics ? (relicsScore.current.ending === 2 ? 'No moves left' : 'The tray is full') : 'Game over')}</p>
                <p className="screen__score">{fmt(result.score)}{newBest && <span className="screen__new">{newBest === 'daily' ? 'Today’s best' : 'New best'}</span>}</p>
                {result.detail && <p className="screen__detail">{result.detail}</p>}
                {result.breakdown && <dl className="screen__breakdown">
                  {result.breakdown.map(({ label, points, max }) => <div key={label}><dt>{label}</dt><dd>{points} / {max}</dd></div>)}
                </dl>}
                {relics && <RelicsBreakdown {...relicsScore.current} total={result.score} />}
                {!ok ? (
                  <p className="state state--err">That run is outside this game’s limits, so it can’t be posted.</p>
                ) : !activeAddress ? (
                  <button className="btn btn--phos" onClick={openConnect}>Connect to post score</button>
                ) : (
                  <PostScore game={game} run={result} rank={projection} where={where} prize={prizeNote}
                    fine={dailyLive() ? (prizeRun && !projection?.best ? <> Top three on today’s board at 00:00 UTC win {prizeLine} COZMC.</> : '') : <> It also earns you a ticket in this week’s {compact(prizeFor(Math.max(1, weekOf())))} COZMC giveaway{weekOf() === GIVEAWAY.lastWeek ? ', the last weekly one (drawn Monday 00:00 UTC)' : ''}.</>}
                    reward={dailyLive() ? (prizeRun ? <>, and you’re on <a href="#/arcade/prizes">today’s prize board</a></> : '') : <>, and you have +1 <a href="#/arcade/giveaway">giveaway ticket</a></>}
                    onPosted={(owner, txid) => { setPostedFor({ result, owner, txid }); setTimeout(() => { reload('scores'); reload('burns') }, 2500) }} />
                )}
                <div className="row row--center">
                  <button className="btn btn--ghost" onClick={start}>Play again</button>
                  <ShareBtn label="Share score" className="btn btn--ghost" make={() => {
                    // the share card shows a 4:3 screen: a taller game gives the middle of its frame
                    const shot = document.createElement('canvas'), src = canvas.current!
                    const sh = Math.min(src.height, Math.round(src.width * 3 / 4)), sy = Math.round((src.height - sh) / 2)
                    shot.width = src.width; shot.height = sh; shot.getContext('2d')!.drawImage(src, 0, sy, src.width, sh, 0, 0, src.width, sh)
                    const rank = ok && receipt && projection?.best?.txid === receipt.txid ? projection.rank : undefined
                    return scoreShare({ game, score: result.score, player: activeAddress, mine: true, newBest: !!newBest, rank, verified: !!receipt, shot, daily: result.day != null ? dailyNo(result.day) : undefined })
                  }} />
                </div>
              </div>
            )}
          </div>
          {game.touch && <TouchPad buttons={game.touch} towing={towing} playing={phase === 'play'} paused={gamePaused} />}
          {relics && <div className="relics-bar">
            <p className="relics-bar__status" role="status" aria-live="polite">{phase === 'ready' ? RELICS_RULES : relicsStatus}</p>
            <div className="relics-bar__buttons">
              <button className="btn btn--ghost relics-bar__btn" disabled={relicsPhase !== 1 || phase !== 'play' || gamePaused || relicsKit.shuffles === 0} onClick={() => handle.current?.command?.('shuffle')}>
                Shuffle <span>{relicsKit.shuffles} left · −100</span></button>
              <button className="btn btn--ghost relics-bar__btn" disabled={relicsPhase !== 1 || phase !== 'play' || gamePaused || relicsKit.hints === 0} onClick={() => handle.current?.command?.('hint')}>
                Hint <span>{relicsKit.hints} left · −100</span></button>
              <button className="btn btn--ghost relics-bar__btn" disabled={relicsPhase !== 1 || phase !== 'play' || gamePaused || !relicsKit.canUndo} onClick={() => handle.current?.command?.('undo')}>
                Undo <span>{relicsKit.undos} left · −50</span></button>
              <button className="btn btn--ghost relics-bar__btn" disabled={relicsPhase !== 1 || phase !== 'play'} aria-pressed={gamePaused} onClick={() => handle.current?.setPaused?.(!gamePaused)}>
                {gamePaused ? 'Resume' : 'Pause'} <span>P key</span></button>
              <button className="btn btn--ghost relics-bar__btn" disabled={relicsPhase === 0 || phase !== 'play'} onClick={start}>
                Restart <span>{mode === 'daily' ? 'same board' : 'new deal'}</span></button>
            </div>
            {relicsSecret && phase !== 'ready' && <RelicsDedication />}
          </div>}
        </div>

        <div className="cabinet__side">
          <aside className="panel cabinet__board" aria-label="Top scores">
            <header className="panel__head"><h2>{boardDay != null ? `Daily #${dayNo} top 3` : 'Top 3'}</h2><a className="link" href="#/arcade/boards">Full board</a></header>
            {board.length ? (
              <ol className="mini-board">
                {board.slice(0, 3).map((r, i) => <li key={r.player} className={r.player === activeAddress ? 'me' : ''}><span className="mb__rank">{i + 1}</span><Addr address={r.player} you={r.player === activeAddress} /><span className="mb__score">{fmt(r.score)}</span></li>)}
              </ol>
            ) : !scores.data ? <p className="muted small">{scores.error ? 'Couldn’t load the scores.' : 'Loading the scores…'}</p> : <p className="muted small">{boardDay != null ? 'Nobody’s posted today’s run yet. First on the board wins the morning.' : 'Nobody’s on the board yet.'}</p>}
          </aside>
          {Buddy && <Optional><Suspense fallback={null}><Buddy owner={activeAddress ?? null} last={cheer} /></Suspense></Optional>}
          <SkinPicker game={game} current={skin} tierIdx={tierIdx} disabled={phase === 'play'} onPick={id => saveSkin(game.id, id)} />
        </div>
      </div>
    </div>
  )
}

/* ---------- Reaper Relics: the rules line, how the score was made, and the hidden relic ---------- */
const RELICS_KIT = { shuffles: 2, hints: 3, undos: 3, canUndo: false }
/** How the run's score was made, sent by the game at the end: points by kind, how it ended (1 the tray filled, 2 no
    moves left), the level it reached, the levels it cleared, and whether the hidden relic was found. */
const RELICS_SCORE = { pairs: 0, chain: 0, levels: 0, speed: 0, help: 0, ending: 1, reached: 1, cleared: 0, secret: false }
const RELICS_TALLY = ['pairs', 'chain', 'levels', 'speed', 'help', 'ending', 'reached', 'cleared'].map(k => `relics-${k}`)

function RelicsBreakdown({ pairs, chain, levels, speed, help, reached, cleared, secret, total }: typeof RELICS_SCORE & { total: number }) {
  const found = pairs / 100
  return (
    <>
      <p className="relics-reached">Level {reached} reached · {cleared} {cleared === 1 ? 'level' : 'levels'} cleared</p>
      <dl className="relics-score" aria-label="Score breakdown">
        <div><dt>{fmt(found)} {found === 1 ? 'pair' : 'pairs'}</dt><dd>{fmt(pairs)}</dd></div>
        <div><dt>Chains</dt><dd>{fmt(chain)}</dd></div>
        <div><dt>Level bonuses</dt><dd>{fmt(levels)}</dd></div>
        <div><dt>Speed bonuses</dt><dd>{fmt(speed)}</dd></div>
        <div><dt>Shuffles, hints, undos</dt><dd>{help ? `−${fmt(help)}` : '0'}</dd></div>
        <div className="relics-score__total"><dt>Total</dt><dd>{fmt(total)}</dd></div>
      </dl>
      {secret && <p className="relics-secret"><img src={relicsPortrait} alt="" width={56} height={56} /><span><b>{SECRET.title}</b> {SECRET.line}</span></p>}
    </>
  )
}

/* The hidden relic's dedication, in full, under the game screen. */
function RelicsDedication() {
  return (
    <section className="relics-dedication" aria-labelledby="relics-dedication-h">
      <img src={relicsPortrait} alt="" width={96} height={96} />
      <div>
        <h3 id="relics-dedication-h">{SECRET.heading}</h3>
        {SECRET.paragraphs.map(text => <p key={text}>{text}</p>)}
      </div>
    </section>
  )
}
