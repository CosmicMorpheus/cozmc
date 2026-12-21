/* ============================================================
   SLINGSHOT, practice mode: what Event Horizon shows until the house contract is open.
   The real scene, rings, odds and limits, with pretend COZMC and no wallet. Each result is rolled
   in the browser the way the contract rolls it from the beacon (1 to 1,000,000; escape if
   roll × ring ≤ 950,000), and the wait is shortened. Nothing here reaches the chain.
   It is built from the real page's parts (slingshot.css), so it looks like the game it stands in for.
   ============================================================ */
import { useEffect, useRef, useState } from 'react'
import { ROLL_RANGE, winChance } from './core'
import { createScene, RING_COLORS, type Result, type SceneHandle } from './scene'
import { sfx } from '../arcade/sfx'
import { compact, fmt } from '../lib/format'
import { countdown, msToReset, utcDay } from '../lib/daily'
import { Icon } from '../components/Pixel'
import './slingshot.css'

const RTP_BPS = 9_500, WINNING = 950_000   // the live house since 20 Dec 2026
/** The opening limits the house is planned to open with (SLINGSHOT.md). */
const TIERS = [{ m: 2, limit: 100_000 }, { m: 5, limit: 40_000 }, { m: 10, limit: 20_000 }, { m: 100, limit: 2_000 }]   // the live 10M house's
const START = 10_000, FAUCET = 1
const WAIT_MS = 6_000                   // the real beacon takes 15 to 35 seconds
const STORE = 'cozmc:slingshot:practice'

interface Past { at: number; m: number; stake: number; won: boolean; pull: number; free: boolean }
interface Saved { balance: number; history: Past[]; freeDay: number | null }
interface Shown { won: boolean; pull: number; m: number; stake: number; free: boolean }
type Phase = 'idle' | 'sign' | 'fly' | 'reveal' | 'done'

const load = (): Saved => { try { const s = JSON.parse(localStorage.getItem(STORE) ?? '') as Saved; if (typeof s.balance === 'number') return s } catch { /* fresh */ } return { balance: START, history: [], freeDay: null } }
const store = (s: Saved) => { try { localStorage.setItem(STORE, JSON.stringify(s)) } catch { /* this visit still works */ } }
const pct = (chance: number) => `${(chance * 100).toFixed(chance < 0.1 ? 2 : 1).replace(/\.?0+$/, '')}%`
const pullText = (pull: number) => `${pull >= 100 ? fmt(Math.floor(pull)) : pull.toFixed(2)}×`

export function Practice({ banner }: { banner?: React.ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<SceneHandle | null>(null)
  const run = useRef(0)                                   // the current launch's number: stale timers from an abandoned one do nothing
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())
  const [saved, setSaved] = useState(load)
  const [choice, setChoice] = useState(2)
  const [amount, setAmount] = useState('100')
  const [phase, setPhase] = useState<Phase>('idle')
  const [blocksLeft, setBlocksLeft] = useState(8)
  const [shown, setShown] = useState<Shown | null>(null)
  const [muted, setMuted] = useState(sfx.muted)
  const busy = phase !== 'idle' && phase !== 'done'

  useEffect(() => {
    const s = createScene(canvas.current!)
    s.setTiers(TIERS.map(t => t.m)); scene.current = s
    const pending = timers.current
    return () => { run.current++; for (const t of pending) clearTimeout(t); s.destroy(); scene.current = null }
  }, [])
  useEffect(() => { if (!busy) scene.current?.setChoice(choice) }, [choice, busy])
  useEffect(() => store(saved), [saved])

  const later = (ms: number) => new Promise<void>(r => { const t = setTimeout(() => { timers.current.delete(t); r() }, ms); timers.current.add(t) })
  const tier = TIERS.find(t => t.m === choice)!
  const stake = /^\d+(\.\d*)?$/.test(amount.replace(/,/g, '').trim()) ? Number(amount.replace(/,/g, '')) : null
  const problem = stake == null ? null
    : stake < 1 ? 'The smallest launch is 1 COZMC.'
    : stake > tier.limit ? `The most the house takes on ${choice}× is ${fmt(tier.limit)} COZMC.`
    : stake > saved.balance ? `You hold ${fmt(saved.balance, 2)} pretend COZMC.` : null
  const freeUsed = saved.freeDay === utcDay()

  async function launch(free: boolean) {
    const s = free ? FAUCET : stake
    if (busy || s == null || (!free && problem)) return
    const me = ++run.current, live = () => me === run.current
    const m = choice
    setShown(null); setPhase('sign'); scene.current?.arm()
    await later(900)
    if (!live()) return
    setSaved(v => ({ ...v, balance: free ? v.balance : v.balance - s, freeDay: free ? utcDay() : v.freeDay }))
    setPhase('fly'); setBlocksLeft(8); scene.current?.launch()
    // timers, not animation frames, so the wait goes on while the page isn't being drawn
    const t0 = Date.now()
    for (let p = 0; p < 1;) {
      await later(100)
      if (!live()) return
      p = Math.min(1, (Date.now() - t0) / WAIT_MS)
      scene.current?.progress(p); setBlocksLeft(Math.ceil((1 - p) * 8))
    }
    setPhase('reveal')
    const r = new Uint32Array(1); crypto.getRandomValues(r)
    const roll = (r[0] % ROLL_RANGE) + 1
    const result: Result = { won: roll * m <= WINNING, pull: WINNING / roll }
    let settled = false
    const settle = () => {
      if (settled || !live()) return
      settled = true
      setSaved(v => ({ ...v, balance: v.balance + (result.won ? s * m : 0), history: [{ at: Date.now(), m, stake: s, won: result.won, pull: result.pull, free }, ...v.history].slice(0, 8) }))
      setShown({ ...result, m, stake: s, free }); setPhase('done')
    }
    scene.current?.resolve(result, settle)
    // the flight takes about 5 seconds; if the animation stalls, show the result anyway
    await later(9_000)
    if (live() && !settled) { scene.current?.show(result); settle() }
  }
  function again() { setShown(null); setPhase('idle'); scene.current?.reset() }
  function startOver() {
    run.current++
    for (const t of timers.current) clearTimeout(t)
    timers.current.clear()
    setSaved({ balance: START, history: [], freeDay: null }); setShown(null); setPhase('idle'); scene.current?.reset()
  }

  const ringColor = RING_COLORS[TIERS.findIndex(t => t.m === choice)]
  return (
    <div className="sling" style={{ ['--ring' as string]: ringColor }}>
      <div className="cabinet__bar">
        <span />
        <h1 className="cabinet__title">Slingshot</h1>
        <button className="btn btn--sm btn--ghost" onClick={() => { sfx.setMuted(!muted); setMuted(!muted) }} aria-pressed={!muted}>{muted ? 'Sound off' : 'Sound on'}</button>
      </div>
      {banner}
      <p className="sling__practice" role="note">
        <b>Practice mode.</b> Pretend COZMC, no wallet. The rings, odds and limits are the real game’s, but each result is rolled in your browser rather than by Algorand’s randomness beacon, and the wait is shorter.
        The real Slingshot, played with COZMC, opens here once its house contract is live.
      </p>
      <p className="sling__lede">Skim the black hole. The closer the pass, the bigger the slingshot, and the more often it swallows you.</p>

      <div className="sling__grid">
        <div className="sling__play">
          <div className="hud" aria-live="off">
            <span>House <b>10M</b></span>
            <span>You <b>{compact(Math.floor(saved.balance))}</b> <span className="muted">pretend</span></span>
          </div>
          <div className="screen crt sling__screen">
            <canvas ref={canvas} role="img" aria-label={shown ? (shown.won ? `Escaped at ${shown.m} times` : 'Swallowed by the black hole') : busy ? 'The astronaut is in flight around the black hole' : 'A black hole with four rings. The astronaut waits on the launch pad.'} />
            <div className="sling__status" role="status" aria-live="polite">
              {phase === 'sign' && <p><span className="blink">▮</span> Approving… (the real game asks your wallet once)</p>}
              {phase === 'fly' && <p><span className="blink">▮</span> {blocksLeft > 0 ? <>About {blocksLeft} {blocksLeft === 1 ? 'block' : 'blocks'} to go.</> : <>Waiting for the beacon…</>}</p>}
              {phase === 'reveal' && <p><span className="blink">▮</span> The beacon has spoken…</p>}
            </div>
            {phase === 'done' && shown && (
              <div className={`sling__result${shown.won ? ' is-won' : ''}`} role="status" aria-live="polite">
                <img className="sling__result-art" src={shown.won ? '/assets/slingshot/escaped.webp' : '/assets/slingshot/swallowed.webp'} alt="" width={480} height={480} decoding="async" onError={e => { e.currentTarget.hidden = true }} />
                <p className="sling__verdict">{shown.won ? 'Escaped' : 'Swallowed'}</p>
                <p className="sling__sum">{shown.won
                  ? <><b>+{fmt(shown.stake * shown.m, 2)}</b> pretend COZMC at {shown.m}×</>
                  : <>{shown.free ? 'The free COZMC' : <><b>{fmt(shown.stake, 2)}</b> pretend COZMC</>} fed the hole</>}</p>
                <p className="sling__why">The hole’s pull reached {pullText(shown.pull)}. Your {shown.m}× ring was {shown.won ? 'outside' : 'inside'} it.</p>
                <button className="btn btn--ghost" data-autofocus onClick={again}>Launch again</button>
              </div>
            )}
          </div>
        </div>

        <div className="sling__side">
          <section className="panel sling__controls" aria-label="Your launch">
            <h2 className="panel__h">How close?</h2>
            <div className="sling__rings" role="radiogroup" aria-label="Ring">
              {TIERS.map((t, i) => (
                <button key={t.m} role="radio" aria-checked={t.m === choice} disabled={busy} className="sling__ring" style={{ ['--c' as string]: RING_COLORS[i] }} onClick={() => { setChoice(t.m); if (phase === 'done') again() }}>
                  <b>{t.m}×</b><span>{pct(winChance(t.m, RTP_BPS))}</span><em>max {compact(t.limit)}</em>
                </button>
              ))}
            </div>
            <label className="field">
              <span className="field__label">Stake <span className="muted">You hold {fmt(saved.balance, 2)}</span></span>
              <span className="field__input"><input inputMode="decimal" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} aria-describedby="sling-odds" /><em>COZMC</em></span>
            </label>
            <div className="chips">
              {[10, 100, 1_000].map(v => <button key={v} type="button" className="chip" disabled={busy} onClick={() => setAmount(String(v))}>{compact(v)}</button>)}
              <button type="button" className="chip" disabled={busy} onClick={() => setAmount(String(Math.floor(Math.min(tier.limit, saved.balance))))}>Max</button>
            </div>
            <dl className="receipt" id="sling-odds">
              <div><dt>Escapes</dt><dd>{pct(winChance(choice, RTP_BPS))} of the time</dd></div>
              <div><dt>If it does, you get</dt><dd>{stake != null && !problem ? `${fmt(stake * choice, 2)} COZMC` : '–'}</dd></div>
            </dl>
            {problem && <p className="state state--err">{problem}{saved.balance < 1 && <> <button className="link" onClick={startOver}>Start over with {fmt(START)}</button></>}</p>}
            <button className="btn btn--fire btn--block sling__go" disabled={busy || stake == null || !!problem} onClick={() => launch(false)}>{busy ? 'In flight…' : stake != null && !problem ? `Launch ${compact(stake)} at ${choice}×` : 'Launch'}</button>
            <div className="sling__free">
              <p><b>Today’s free launch.</b> The faucet gives every wallet {FAUCET} COZMC a day. This sends it straight round the hole on the ring you’ve picked.</p>
              {freeUsed ? <p className="muted small">Used today. Back in {countdown(msToReset())}.</p>
                : <button className="btn btn--ghost btn--sm" disabled={busy} onClick={() => launch(true)}>Free launch at {choice}×</button>}
            </div>
          </section>
        </div>

        <section className="panel sling__launches" aria-label="Your practice launches">
          <header className="panel__head"><h2>Your practice launches</h2><button className="link" onClick={startOver}>Start over</button></header>
          {saved.history.length ? (
            <ol className="sling__past">
              {saved.history.map(p => (
                <li key={p.at} className={p.won ? 'won' : ''}>
                  <span className="sling__past-x">{p.m}×</span>
                  <span>{p.free ? 'free' : compact(p.stake)}</span>
                  <span className="sling__past-r">{p.won ? `+${compact(p.stake * p.m)}` : 'swallowed'}</span>
                  <span className="muted">pull {pullText(p.pull)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="muted small">Nothing yet. Your launches show up here with how hard the hole pulled on each.</p>}
        </section>
      </div>

      <div className="sling__below">
        <section className="panel">
          <h2 className="panel__h">How the real game decides</h2>
          <ol className="sling__steps">
            <li>You pick a ring and a stake and approve once in your wallet. The stake goes to the house contract, which ties your launch to a beacon block a few blocks ahead: one that doesn’t exist yet, so nobody can know its result.</li>
            <li>Algorand’s randomness beacon posts that block’s value. Mixed with your launch’s own key, it gives a roll from 1 to {fmt(ROLL_RANGE)}.</li>
            <li>You escape if roll × your ring is {fmt(WINNING)} or less. The pull on screen is {fmt(WINNING)} ÷ roll: a ring no higher than the pull escapes.</li>
            <li>The contract pays a win in the same transaction that reads the roll. Nobody, the house included, chooses or can change it. 2% of every stake is burned in the <a href="#/community/bonfire">Bonfire</a>.</li>
          </ol>
        </section>
      </div>

      <p className="sling__fine"><Icon name="lock" size={11} /><span>Slingshot is a game of chance played with COZMC, a community token. When it opens, only stake what you’re happy to lose, and check it’s allowed where you live.</span></p>
    </div>
  )
}
