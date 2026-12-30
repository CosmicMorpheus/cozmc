import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { Modal, HoldButton, Addr, Failed } from './ui'
import { Flame } from './Pixel'
import { useMe } from './Wallet'
import { useChain, useChainWhenSettled } from '../lib/data'
import { buildBurnGroup, signSendConfirm } from '../lib/chain'
import { commaReadings, compact, fmt, formatAmount, parseAmount, short, toBase, toWhole } from '../lib/format'
import { sfx } from '../arcade/sfx'
import { ShareBtn } from './Share'
import { burnShare } from '../lib/sharePayloads'
import { GAMES } from '../arcade/games'
import { BONFIRE_ADDRESS, BONFIRE_APP_ID, BURN_GOAL, EXPLORER_ACCOUNT, EXPLORER_TX } from '../config'
import { HaystackLink } from './Community'
import { unlock } from '../lib/profile'
import { lastMilestone, reachedOn, useCelebration } from '../lib/milestones'
import { MilestoneComet } from './MilestoneComet'
import { friendlyError } from '../lib/errors'
import { burnProgress, burnTotalLabel } from '../lib/bonfire'

const WISH_MAX = 280
const REVIEW_MS = 60_000

/** An exact amount. At large text sizes it may wrap after a thousands comma, never inside a group of digits. */
function Exact({ text }: { text: string }) {
  const [first, ...groups] = text.split(',')
  return <span className="exact">{first}{groups.map((g, i) => <Fragment key={i}>,<wbr />{g}</Fragment>)}</span>
}

/** The node refused the signed group, so nothing was submitted and nothing burned.
    "Already in the ledger" is not a refusal: an identical group went through before. */
function refused(e: unknown) {
  const status = (e as { response?: { status?: unknown } })?.response?.status
  const message = String((e as { message?: unknown })?.message ?? '')
  return typeof status === 'number' && status >= 400 && status < 500 && !/already/i.test(message)
}

/* ---------- the community burn goal: a segmented meter ---------- */
export function GoalMeter({ burned, add = 0, full = false, loading = false, history = true }: { burned: number; add?: number; full?: boolean; loading?: boolean; history?: boolean }) {
  const g = BURN_GOAL.amount, SEG = full ? 30 : 14
  // Preview the proposed burn separately. Keep a gap until the final unit is confirmed.
  const segments = (total: number) => total >= g ? SEG : Math.min(total / g * SEG, SEG - 0.5)
  const now = segments(burned), next = segments(burned + add)
  const lit = (x: number, i: number) => Math.max(0, Math.min(1, x - i))
  const fill = (i: number) => (i === 0 && burned > 0 ? Math.max(0.12, lit(now, 0)) : lit(now, i))
  const { done, exact, left, percent } = burnProgress(burned)
  const description = done ? exact + ' COZMC burned. Goal reached.' : exact + ' COZMC burned. ' + left + ' remaining.'
  // a goal with a reward is a "community goal"; one without promises nothing and is just the "next goal"
  const reward = BURN_GOAL.reward, prev = lastMilestone()
  const segs = (
    <span className="goal__segs" aria-hidden="true">
      {Array.from({ length: SEG }, (_, i) => <i key={i} className={fill(i) >= 1 ? 'on' : ''} style={{ ['--f' as string]: fill(i), ['--a' as string]: Math.max(fill(i), lit(next, i)) }} />)}
    </span>
  )
  // while the total loads, the same meter, empty, holds its place: nothing moves when the number arrives
  if (!full && loading) return (
    <div className="goal is-loading" aria-busy="true" aria-label="Community burn goal, loading">
      {segs}<span className="goal__txt"><b>…</b><span className="hide-sm"> / {compact(g)}</span><span className="show-sm"> burned</span></span>
    </div>
  )
  if (!full) return (
    <div className="goal" title={description}
      role="meter" aria-valuemin={0} aria-valuemax={g} aria-valuenow={Math.min(burned, g)} aria-label="Community burn goal" aria-valuetext={description}>
      {segs}<span className="goal__txt"><b>{burnTotalLabel(burned)}</b><span className="hide-sm"> / {compact(g)}</span><span className="show-sm"> burned</span></span>
    </div>
  )
  return (
    <div className={`goal goal--full${done ? ' is-done' : ''}`} role="meter" aria-valuemin={0} aria-valuemax={g} aria-valuenow={Math.min(burned, g)} aria-label="Community burn goal" aria-valuetext={description}>
      <p className="goal__head"><span>{done ? 'Goal reached' : reward ? 'Community goal' : 'Next goal'}</span><span>{percent}</span></p>
      {segs}
      <p className="goal__txt">{done
        ? <><Exact text={exact} /> COZMC burned together.{reward && <> The community {reward.replace(/^unlocks/, 'unlocked')}.</>}</>
        : <><Exact text={exact} /> of {compact(g)} burned. <b><Exact text={left} /> COZMC remaining.</b>{reward
            ? <> At {compact(g)}, the community {reward}.</>
            : history && prev && <> The community passed {compact(prev.amount)} on {reachedOn(prev, 'short')}.</>}
            {add > 0 && <b> Proposed burn of <Exact text={formatAmount(toBase(add))} /> COZMC.</b>}</>}</p>
    </div>
  )
}

/* ---------- the Bonfire at a glance: total burned, wallets, the goal, and the two actions ----------
   Shared by Home and Community › Bonfire so both always show the same live numbers.
   A fragment, so it drops into the .bf grid as before; `children` adds more buttons to the row. */
export function BonfireStats({ onBurn, children }: { onBurn: () => void; children?: ReactNode }) {
  const { burned, reload } = useChain('burned')
  const { burns } = useChainWhenSettled('burns')   // only for the wallet count; Home shows this below the first screen
  const wallets = burns.data ? new Set(burns.data.map(b => b.sender)).size : null
  const down = burned.data == null && !!burned.error
  return (
    <>
      <div>
        <p className="bf__num">{burned.data != null ? burnTotalLabel(burned.data) : down ? '–' : '…'}</p>
        <p className="bf__lbl">COZMC burned{wallets != null && <> by <b>{fmt(wallets)}</b> {wallets === 1 ? 'wallet' : 'wallets'}</>}</p>
      </div>
      {burned.data != null ? <GoalMeter burned={burned.data} full /> : down && <Failed what="the Bonfire total" retry={() => reload('burns')} />}
      <div className="row bf__actions">
        <button className="btn btn--fire" onClick={onBurn}><Flame size={14} /> Burn COZMC</button>
        <a className="btn btn--ghost" href={EXPLORER_ACCOUNT(BONFIRE_ADDRESS)} target="_blank" rel="noopener">View on Algorand ↗</a>
        {children}
      </div>
    </>
  )
}

/* ---------- the strip across the top of every page ---------- */
export function BurnBar({ onBurn }: { onBurn: () => void }) {
  const { burned } = useChain('burned')
  const { burns } = useChainWhenSettled('burns')   // only for the wish count (hidden on phones)
  const count = burns.data?.length ?? 0
  const party = useCelebration()       // a goal just reached (BURN_MILESTONES in config.ts): the comet banner, for its week
  if (party) return <MilestoneComet m={party} />
  return (
    <div className="burnbar" role="region" aria-label="Burn COZMC">
      <div className="wrap burnbar__in">
        {/* the whole strip (but the Burn button) is one tap to the Bonfire page, from every page, phones included */}
        <a className="burnbar__link" href="#/community/bonfire">
          <span className="sr-only">Visit the Bonfire: </span>
          <Flame size={16} className="burnbar__flame" />
          <p className="burnbar__msg"><b>Support COZMC: burn some.</b> <span className="hide-sm">Every burn shrinks the supply forever and carries a wish on-chain.</span></p>
          {burned.data != null ? <GoalMeter burned={burned.data} /> : <GoalMeter burned={0} loading />}
          {burns.data == null && burns.loading
            ? <p className="burnbar__total hide-sm" aria-hidden="true"><span className="burnbar__num">…</span> wishes</p>
            : count > 0 && <p className="burnbar__total hide-sm">{count} {count === 1 ? 'wish' : 'wishes'}</p>}
          <span className="burnbar__go" aria-hidden="true">›</span>
        </a>
        <button className="btn btn--sm btn--fire" onClick={onBurn}>Burn</button>
      </div>
    </div>
  )
}

type Review = {
  owner: string
  base: bigint
  wish: string
  group: Awaited<ReturnType<typeof buildBurnGroup>>
  expires: number
}
type Flow =
  | { step: 'form'; error?: string }
  | { step: 'prepare' }
  | { step: 'review' | 'sign' | 'send' | 'unknown'; review: Review }
  | { step: 'done'; base: bigint; wish: string; txid: string }

/* ---------- the burn dialog ---------- */
export function BurnModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { activeAddress, algodClient, signTransactions } = useWallet()
  const { balance, loading, balanceError, refresh, openConnect } = useMe()
  const { reload, burned } = useChain('burned')
  const [amount, setAmount] = useState('')
  const [wish, setWish] = useState('')
  const [flow, setFlow] = useState<Flow>({ step: 'form' })
  const phase = useRef<HTMLHeadingElement>(null)
  const request = useRef(0)
  const busy = useRef(false)
  const [submitted, setSubmitted] = useState<string | null>(null)
  const refreshWallet = useRef(refresh)
  useLayoutEffect(() => { refreshWallet.current = refresh }, [refresh])

  // COZMC bought or received since the page opened counts too: look again each time the dialog opens or the visitor comes back to it
  useEffect(() => {
    if (!open) return
    const look = () => { if (!document.hidden) refreshWallet.current() }
    look()
    document.addEventListener('visibilitychange', look)
    return () => document.removeEventListener('visibilitychange', look)
  }, [open])

  // Abandon an unsigned request on close or account change, including a late wallet reply.
  // A group already submitted cannot be cancelled. Keep its ID until confirmation settles.
  useLayoutEffect(() => {
    busy.current = false
    if (!open) { setAmount(''); setWish('') }
    if (open && import.meta.env.DEV && location.search.includes('legend')) {
      setFlow({ step: 'done', base: toBase(250000), wish: 'For the first game night. May the arcade never go dark.', txid: 'DEVPREVIEW' })
    } else setFlow({ step: 'form' })
    return () => { request.current++ }
  }, [open, activeAddress])

  const base = parseAmount(amount)
  const readings = base == null ? commaReadings(amount) : []
  const available = balance == null ? null : toBase(balance)
  const problem =
    amount && base == null ? (/^\s*-/.test(amount) ? 'Enter an amount above zero.' : 'Use a period for decimals, up to 6 places. Enter 10.50 or 1000, for example.') :
    base != null && base <= 0n ? 'Enter more than zero.' :
    !activeAddress ? null :
    loading ? 'Checking your COZMC balance…' :
    available == null ? (balanceError ? "Couldn't check your COZMC balance just now." : "This wallet doesn't hold COZMC yet.") :
    base != null && base > available ? `You only hold ${formatAmount(available)} COZMC.` : null
  const ready = !!activeAddress && base != null && base > 0n && !problem && !submitted
  const review = 'review' in flow ? flow.review : null
  const exact = review && formatAmount(review.base)
  const amountError = !!amount && (base == null || base <= 0n || (available != null && base > available))
  const inputField = useRef<HTMLInputElement>(null)
  const focusInput = useRef(false)

  function edit(error?: string) {
    request.current++
    busy.current = false
    focusInput.current = true
    setFlow({ step: 'form', error })
  }

  useEffect(() => {
    if (flow.step !== 'review') return
    const id = request.current
    const timer = setTimeout(() => {
      if (!busy.current && id === request.current) edit('This review expired. Check the fees again.')
    }, Math.max(0, flow.review.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [flow])

  useLayoutEffect(() => {
    if (open && flow.step === 'form' && focusInput.current) inputField.current?.focus()
    focusInput.current = false
    if (open && (flow.step === 'review' || flow.step === 'unknown')) phase.current?.focus()
  }, [open, flow.step])

  async function prepare() {
    if (busy.current || flow.step !== 'form' || !ready || !activeAddress || !base) return
    busy.current = true
    const id = ++request.current
    const note = wish.trim()
    setFlow({ step: 'prepare' })
    try {
      const group = await buildBurnGroup(algodClient, activeAddress, base, note)
      if (id !== request.current) return
      busy.current = false
      setFlow({ step: 'review', review: { group, base, owner: activeAddress, wish: note, expires: Date.now() + REVIEW_MS } })
    } catch (e) {
      if (id === request.current) edit(friendlyError(e, {
        cancelled: 'Burn cancelled.', lowAlgo: 'Not enough ALGO to cover this burn.', prefix: 'Could not prepare the burn. ',
      }))
    }
  }

  async function burn(r: Review) {
    if (busy.current || flow.step !== 'review' || flow.review !== r) return
    if (!ready || r.owner !== activeAddress || r.base !== base || r.wish !== wish.trim() || Date.now() >= r.expires) {
      edit('Your review changed or expired. Check the details again.')
      return
    }
    busy.current = true
    const id = ++request.current
    const g = r.group
    let sent = false
    setFlow({ step: 'sign', review: r })
    try {
      const { txid } = await signSendConfirm(algodClient, async txns => {
        const signed = await signTransactions(txns)
        if (id !== request.current) throw new Error('Burn review closed.')
        if (signed.length !== txns.length || signed.some(s => !s)) throw new Error('Signature cancelled.')
        return signed
      }, g.txns, () => {
        // every signature is there and the quantum fee check passed: from here the group goes to the network
        sent = true
        setSubmitted(g.burnTxId)
        setFlow({ step: 'send', review: r })
      })
      refreshWallet.current()
      setTimeout(() => reload('burns'), 2500)
      unlock('burner')   // earned by the confirmed burn, even if the dialog was closed while it confirmed
      if (id !== request.current) return
      setFlow({ step: 'done', base: r.base, wish: r.wish, txid: g.txns.length > 1 ? g.burnTxId : txid })
    } catch (e) {
      if (id !== request.current) return
      if (sent && !refused(e)) setFlow({ step: 'unknown', review: r })
      else edit(friendlyError(e, sent
        ? { cancelled: 'The network refused the burn. Nothing was burned.', lowAlgo: 'Not enough ALGO to cover this burn. Nothing was burned.', prefix: 'The network refused the burn. Nothing was burned. ' }
        : { cancelled: 'You cancelled the signature. Nothing was burned.', lowAlgo: 'Not enough ALGO to cover this burn.', prefix: 'Could not sign the burn. ' }))
      return
    } finally {
      if (sent) setSubmitted(null)
      if (id === request.current) busy.current = false
    }
    ;[392, 523, 659, 784, 1046].forEach((f, i) => setTimeout(() => sfx.tone(f, 0.14, 'square', 0.05), i * 90))
  }

  return (
    <Modal open={open} onClose={onClose} labelledBy="burn-title" className={`modal__box--burn${flow.step === 'done' ? ' is-legend' : ''}`}>
      {flow.step === 'done' ? (
        <Legendary base={flow.base} wish={flow.wish} txid={flow.txid} onClose={onClose} />
      ) : (
        <>
          <div className="burn__head"><Flame size={28} /><h2 ref={phase} tabIndex={-1} id="burn-title" className="modal__title">{review ? 'Review burn' : 'The Bonfire'}</h2></div>
          <p className="modal__lede">Burned COZMC is gone for good. Any wish you add will be public and permanent on Algorand.</p>
          {review ? (
            <>
              <dl className="receipt">
                <div><dt>Burn amount</dt><dd className="burn__exact"><Exact text={exact!} /> COZMC</dd></div>
                <div><dt>From</dt><dd>Algorand MainNet · <span title={review.owner}>{short(review.owner, 6)}</span></dd></div>
                <div><dt>Sends to</dt><dd><a href={EXPLORER_ACCOUNT(BONFIRE_ADDRESS)} target="_blank" rel="noopener">Bonfire (ARC-54 app {BONFIRE_APP_ID}) · {short(BONFIRE_ADDRESS, 6)} ↗</a></dd></div>
                <div><dt>Network fee</dt><dd>{fmt(review.group.fees, 6)} ALGO</dd></div>
                {review.group.needsOptIn && <div><dt>First burn setup</dt><dd>{fmt(review.group.extraAlgo, 6)} ALGO</dd></div>}
                <div><dt>Total ALGO cost</dt><dd>{fmt(review.group.fees + review.group.extraAlgo, 6)} ALGO</dd></div>
                {review.wish && <div><dt>Public wish</dt><dd>{review.wish}</dd></div>}
              </dl>
              {flow.step === 'review' ? (
                <>
                  <button type="button" className="btn btn--ghost btn--block" onClick={() => edit()}>Edit burn</button>
                  <HoldButton disabled={!ready} onDone={() => burn(review)}>Hold to burn <Exact text={exact!} /> COZMC</HoldButton>
                  {problem && <p className="state state--err" role="status">{problem}</p>}
                </>
              ) : flow.step === 'unknown' ? (
                <p className="state state--err" role="alert">Confirmation unavailable. Check the <a href={EXPLORER_TX(review.group.burnTxId)} target="_blank" rel="noopener">transaction on Algorand</a> before trying again.</p>
              ) : <p role="status" className="state state--load">{flow.step === 'sign' ? 'Approve the burn in your wallet.' : 'Waiting for confirmation…'}</p>}
            </>
          ) : submitted ? (
            <p role="status" className="state">Waiting for <a href={EXPLORER_TX(submitted)} target="_blank" rel="noopener">the previous transaction</a> to confirm.</p>
          ) : (
            <>
              {burned.data != null && <GoalMeter burned={burned.data} add={ready && base ? toWhole(base) : 0} full />}
              <fieldset className="burn__fields" disabled={flow.step === 'prepare'}>
                <legend className="sr-only">Burn details</legend>
                <div className="field">
                  <div className="field__label"><label htmlFor="burn-amount">Amount</label>
                    {activeAddress && available != null && !loading && <button type="button" className="link" onClick={() => setAmount(String(balance))}>Max <Exact text={formatAmount(available)} /></button>}
                  </div>
                  <span className="field__input"><input ref={inputField} id="burn-amount" data-autofocus inputMode="decimal" value={amount} placeholder="0" aria-describedby="burn-help" aria-invalid={amountError} onChange={e => setAmount(e.target.value)} /><em>COZMC</em></span>
                </div>
                <div id="burn-help" role="status">
                  {problem && <p className="state state--err">{problem}{available == null && activeAddress && (balanceError ? <> <button type="button" className="link" onClick={refresh}>Try again</button></> : !loading && <> <HaystackLink>Get COZMC on Haystack ↗</HaystackLink></>)}</p>}
                  {readings.length > 0 && (
                    <p className="burn__readings">Did you mean:
                      {readings.map((r, i) => <Fragment key={r}>{i > 0 && ' or '}<button type="button" className="chip" onClick={() => { setAmount(r); inputField.current?.focus() }}><Exact text={formatAmount(parseAmount(r)!)} /> COZMC</button></Fragment>)}
                    </p>
                  )}
                  {flow.step === 'form' && flow.error && <p className="state state--err">{flow.error}</p>}
                </div>
                <div className="chips">{[1_000, 10_000, 100_000, 1_000_000].map(v => <button key={v} type="button" className="chip" onClick={() => setAmount(String(v))}>{compact(v)}</button>)}</div>
                <label className="field">
                  <span className="field__label">Your burn wish <span className="muted">{wish.length}/{WISH_MAX}</span></span>
                  <textarea rows={3} maxLength={WISH_MAX} placeholder="What are you burning it for?" value={wish} onChange={e => setWish(e.target.value)} />
                </label>
              </fieldset>
              {!activeAddress ? (
                <button className="btn btn--phos btn--block" onClick={openConnect}>Connect a wallet to burn</button>
              ) : (
                <button type="button" className="btn btn--fire btn--block" disabled={!ready || flow.step === 'prepare'} onClick={prepare}>
                  {flow.step === 'prepare' ? 'Checking fees…' : 'Review burn'}
                </button>
              )}
            </>
          )}
        </>
      )}
    </Modal>
  )
}


/* ---------- the reward ---------- */
function Legendary({ base, wish, txid, onClose }: { base: bigint; wish: string; txid: string; onClose: () => void }) {
  const title = useRef<HTMLHeadingElement>(null)
  useLayoutEffect(() => { title.current?.focus() }, [])
  return (
    <div className="legend">
      <div className="legend__embers" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</div>
      <Flame size={64} className="legend__flame" />
      <p className="legend__kicker">Thank you</p>
      <h2 ref={title} tabIndex={-1} id="burn-title" className="legend__title">You’re legendary</h2>
      <p className="legend__amt"><b><Exact text={formatAmount(base)} /></b> COZMC went into the fire. Gone for good.</p>
      {wish && <blockquote className="legend__wish">“{wish}”</blockquote>}
      <div className="legend__actions">
        <a className="btn btn--ghost" href={EXPLORER_TX(txid)} target="_blank" rel="noopener">View transaction ↗</a>
        <ShareBtn label="Share on X" className="btn btn--ghost" make={() => burnShare({ amount: toWhole(base), wish, mine: true })} />
        <button data-autofocus className="btn btn--fire" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

/* ---------- wishes feed (used on Home) ---------- */
export function WishFeed({ limit = 6, onBurn }: { limit?: number; onBurn: () => void }) {
  const { burns, reload } = useChain('burns')
  const { activeAddress } = useWallet()
  const list = (burns.data ?? []).slice(0, limit)
  if (burns.loading && !burns.data) return <p className="state state--load"><span className="blink">▮</span> Reading the Bonfire…</p>
  if (burns.error && !burns.data) return <Failed what="the wishes" retry={() => reload('burns')} />
  if (!list.length) return (
    <div className="empty">
      <p>The Bonfire is waiting. Burn some COZMC and leave the first wish on-chain.</p>
      <button className="btn btn--fire btn--sm" onClick={onBurn}>Light it</button>
    </div>
  )
  return (
    <ul className="wishes">
      {list.map(b => (
        <li key={b.txid}>
          <p className="wishes__who"><Addr address={b.sender} you={b.sender === activeAddress} /> burned <b>{burnTotalLabel(b.amount)}</b></p>
          {b.wish ? <p className="wishes__wish">“{b.wish}”</p>
            : b.arcade ? <p className="wishes__wish muted">Posted {fmt(b.arcade.score)} in {GAMES.find(x => x.id === b.arcade!.game)?.title ?? 'the arcade'}</p>
            : <p className="wishes__wish muted">No wish, just fire.</p>}
          <a className="wishes__time" href={EXPLORER_TX(b.txid)} target="_blank" rel="noopener">{new Date(b.time * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} ↗</a>
        </li>
      ))}
    </ul>
  )
}
