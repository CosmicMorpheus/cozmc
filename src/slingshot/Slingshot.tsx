/* ============================================================
   SLINGSHOT, the page: pick a ring, stake COZMC, launch.
   One wallet approval per launch. It signs the bet and, in the same request, the transaction
   that collects the result, so the page can settle the launch itself the moment Algorand's
   randomness beacon posts. If the tab closes mid-flight, the keeper (or the next visit) settles it.
   ============================================================ */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import algosdk from 'algosdk'
import { useWallet } from '@txnlab/use-wallet-react'
import {
  BET_BOX_MBR, BPS, EXPIRY_ROUNDS, FAUCET_BOX_MBR, ROLL_RANGE, betTxns, claimTxns, maxStakeNow, newNonce, parseOutcome, readBeacon, readBet, readClaimDay, readHouse,
  returnValue, settleTxn, winChance, type Fees, type House, type OpenBet, type Tier,
} from './core'
import { verdict, type Verdict } from './fair'
import { NET, SLINGSHOT_LIVE, SLINGSHOT_LOCAL, SLINGSHOT_TESTNET, algod, accountLink, txLink, APP_ADDRESS } from './config'
import { createScene, RING_COLORS, type SceneHandle } from './scene'
import ERRORS from './errors.json'
import { checkQuantumSignatures, feeParams, feeText, fitQuantumFees, simulateWithFees } from '../lib/pq'
import { friendlyError } from '../lib/errors'
import { compact, fmt, parseAmount, toWhole } from '../lib/format'
import { countdown, msToReset, utcDay } from '../lib/daily'
import { TIERS, tierOf } from '../lib/tiers'
import { TIER_SKINS } from '../arcade/types'
import { sfx } from '../arcade/sfx'
import { useMe } from '../components/Wallet'
import { Icon } from '../components/Pixel'
import { BONFIRE_APP_ID } from '../config'
import { HaystackLink } from '../components/Community'
import './slingshot.css'

import { Practice } from './Practice'
import { BurnFeed } from './BurnFeed'

const Admin = lazy(() => import('./Admin').then(m => ({ default: m.Admin })))

/* ---------------- what this browser remembers ---------------- */
interface Past { at: number; player: string; multiplier: number; stake: string; won: boolean; payout: string; roll: number; pull: number; round: number; tx?: string; free?: boolean }
interface Pending { player: string; nonce: string; multiplier: number; stake: string; round: number; rtpBps: number; confirmed: number; settle?: string; free?: boolean }
const HISTORY = 'cozmc:slingshot:history', PENDING = 'cozmc:slingshot:pending'
const load = <T,>(key: string, fallback: T): T => { try { return JSON.parse(localStorage.getItem(key) ?? '') as T } catch { return fallback } }
const save = (key: string, value: unknown) => { try { value == null ? localStorage.removeItem(key) : localStorage.setItem(key, JSON.stringify(value)) } catch { /* this visit still works */ } }

/* ---------------- words ---------------- */
const pct = (chance: number) => `${(chance * 100).toFixed(chance < 0.1 ? 2 : 1).replace(/\.?0+$/, '')}%`
const pullText = (pull: number) => (Number.isFinite(pull) ? `${pull >= 100 ? fmt(Math.floor(pull)) : pull.toFixed(2)}×` : 'none at all')
const cozmc = (base: bigint | string) => fmt(toWhole(BigInt(base)), 2)

/** Why the chain refused, for a player. The contract's own checks come first, by program counter. */
function explain(e: unknown, house: House | null): string {
  const message = String((e as { message?: unknown })?.message ?? e)
  const at = /app=(\d+), pc=(\d+)/.exec(message)
  const said = at && Number(at[1]) === NET.appId ? (ERRORS as Record<string, string>)[at[2]] : undefined
  switch (said) {
    case 'paused': return 'Slingshot is paused right now. Nothing was spent.'
    case 'stake too small': return `The smallest launch is ${house ? cozmc(house.minStake) : 1} COZMC.`
    case 'stake above the limit for this multiplier':
    case 'payout above the house limit':
    case 'the house cannot cover this bet': return 'That stake is more than the house takes on this ring right now (the limit moves with the bankroll). Try a smaller one.'
    case 'the randomness beacon is behind': return 'Algorand’s randomness beacon is running behind, so launches are on hold for a moment. Nothing was spent.'
    case 'already claimed today': return 'This wallet has already had today’s free COZMC.'
    case 'the faucet is off': case 'the faucet is dry': return 'The free launch is switched off right now.'
    case 'multiplier not on offer': return 'That ring was just taken off the board. Pick another.'
    case 'the odds have changed': return 'The house changed its odds a moment ago, so the launch was stopped before anything was spent. The page now shows the new odds: launch again if you’re happy with them.'
  }
  if (said) return `The house refused the launch: ${said}.`
  return friendlyError(e, { cancelled: 'Signature cancelled. Nothing was sent or spent.', lowAlgo: `This wallet needs a little more ALGO: a launch sends a ${BET_BOX_MBR / 1e6} ALGO deposit (it comes back when the launch settles) on top of the network fees.`, prefix: 'The launch didn’t go through: ', max: 200 })
}

/* ---------------- chain state ---------------- */
function useHouse() {
  const [house, setHouse] = useState<House | null>(null)
  const [down, setDown] = useState(false)
  const refresh = useCallback(() => readHouse(algod, NET).then(h => { setHouse(h); setDown(false) }, () => setDown(true)), [])
  useEffect(() => {
    if (!SLINGSHOT_LIVE) return
    refresh()
    const t = setInterval(() => { if (!document.hidden) refresh() }, 8000)
    return () => clearInterval(t)
  }, [refresh])
  return { house, down, refresh }
}

interface Player { cozmc: bigint | null; spareAlgo: bigint; claimDay: number | null; authAddr: string | null }
async function loadPlayer(address: string): Promise<Player> {
  const [account, claimDay] = await Promise.all([algod.accountInformation(address).do(), readClaimDay(algod, NET, address)])
  const holding = account.assets?.find(a => Number(a.assetId) === NET.assetId)
  const amount = BigInt(account.amount), min = BigInt(account.minBalance)
  return { cozmc: holding ? BigInt(holding.amount) : null, spareAlgo: amount > min ? amount - min : 0n, claimDay, authAddr: account.authAddr?.toString() ?? null }
}

type Phase = 'idle' | 'prep' | 'sign' | 'send' | 'fly' | 'reveal' | 'done'
interface Flight { bet: OpenBet; confirmed: number; now: number; free: boolean }
interface Shown extends Verdict { multiplier: number; stake: bigint; round: number; free: boolean; tx?: string; paid: 'sending' | 'paid' | 'collect' }

export function Slingshot() {
  if (!SLINGSHOT_LIVE) return <Practice banner={SLINGSHOT_TESTNET ? <TestnetBanner /> : undefined} />
  return <Game />
}

/** The TestNet trial build only: says plainly that nothing here has value, and which network wallets must be on. */
function TestnetBanner() {
  return (
    <p className="sling__testnet" role="note">
      <b>TestNet trial.</b> This Slingshot runs on Algorand TestNet with a test token that has no value. Its COZMC is test COZMC, and your wallet must be on TestNet.
      TestNet ALGO is free from the <a href="https://bank.testnet.algorand.network/" target="_blank" rel="noopener">TestNet faucet ↗</a>.
    </p>
  )
}

function Game() {
  const { activeAddress, signTransactions } = useWallet()
  const { openConnect, holding } = useMe()
  const { house, down, refresh } = useHouse()
  const canvas = useRef<HTMLCanvasElement>(null)
  const scene = useRef<SceneHandle | null>(null)
  const alive = useRef(true)
  const [player, setPlayer] = useState<Player | null>(null)
  const [choice, setChoice] = useState(2)
  const [amount, setAmount] = useState('1000')
  const [phase, setPhase] = useState<Phase>('idle')
  const [flight, setFlight] = useState<Flight | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [err, setErr] = useState('')
  const [muted, setMuted] = useState(sfx.muted)
  const [past, setPast] = useState<Past[]>(() => load<Past[]>(HISTORY, []))
  const [, setTick] = useState(0)
  const busy = phase !== 'idle' && phase !== 'done'

  const refreshPlayer = useCallback(() => {
    if (!activeAddress) { setPlayer(null); return Promise.resolve(null) }
    return loadPlayer(activeAddress).then(p => { if (alive.current) setPlayer(p); return p }, () => null)
  }, [activeAddress])
  useEffect(() => { refreshPlayer() }, [refreshPlayer])
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 30_000); return () => clearInterval(t) }, [])

  // the scene
  const tierIdx = activeAddress ? TIERS.indexOf(tierOf(holding ?? 0)) : 0
  const skin = TIER_SKINS[Math.max(0, tierIdx)]?.id ?? 'classic'
  useEffect(() => { const s = createScene(canvas.current!, { skin }); scene.current = s; return () => { s.destroy(); scene.current = null } }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  // fetch the result pictures ahead, so they are there the moment a launch lands
  useEffect(() => { for (const f of ['escaped.webp', 'swallowed.webp']) { const i = new Image(); i.src = `/assets/slingshot/${f}` } }, [])
  useEffect(() => { scene.current?.setSkin(skin) }, [skin])
  const tiers = house?.tiers ?? []
  const multipliers = tiers.map(t => t.multiplier).join(',')
  useEffect(() => { if (multipliers) scene.current?.setTiers(multipliers.split(',').map(Number)) }, [multipliers])
  useEffect(() => { if (tiers.length && !tiers.some(t => t.multiplier === choice)) setChoice(tiers[0].multiplier) }, [multipliers])   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!busy) scene.current?.setChoice(choice) }, [choice, busy])

  /* ---- numbers for the form ---- */
  const tier: Tier | undefined = tiers.find(t => t.multiplier === choice)
  const limit = house && tier ? maxStakeNow(house, tier) : 0n
  const stake = useMemo(() => parseAmount(amount), [amount])
  const balance = player?.cozmc ?? null
  const chance = house ? winChance(choice, house.rtpBps) : 0
  const today = utcDay()
  const claimed = player?.claimDay != null && player.claimDay >= today
  const faucetOn = !!house && house.faucetAmount > 0n && !house.paused && house.free >= house.faucetAmount * BigInt(choice)
  const problem =
    !house ? null :
    house.paused ? 'Slingshot is paused right now.' :
    !tier ? null :
    limit === 0n ? 'The house can’t cover a launch on this ring right now. Try a ring further out.' :
    amount && stake == null ? 'Enter a number, up to 6 decimal places.' :
    stake != null && stake < house.minStake ? `The smallest launch is ${cozmc(house.minStake)} COZMC.` :
    stake != null && stake > limit ? `The most the house takes on ${choice}× right now is ${cozmc(limit)} COZMC.` :
    activeAddress && player && balance == null ? 'This wallet doesn’t hold COZMC yet.' :
    stake != null && balance != null && stake > balance ? `You hold ${cozmc(balance)} COZMC.` : null
  const ready = !!activeAddress && !!house && !!tier && stake != null && !problem && !busy

  /* ---- a flight: wait for the beacon, show the result, settle ---- */
  const record = useCallback((bet: OpenBet, v: Verdict, free: boolean, tx?: string) => {
    setPast(list => {
      const next = [{ at: Date.now(), player: bet.player, multiplier: bet.multiplier, stake: bet.stake.toString(), won: v.won, payout: v.payout.toString(), roll: v.roll, pull: v.pull, round: bet.round, tx, free }, ...list.filter(p => !(p.round === bet.round && p.player === bet.player && p.stake === bet.stake.toString() && p.multiplier === bet.multiplier && !p.tx))].slice(0, 30)
      save(HISTORY, next)
      return next
    })
  }, [])

  const fly = useCallback(async (bet: OpenBet, confirmed: number, signedSettle: Uint8Array | null, free: boolean) => {
    setPhase('fly'); setShown(null)
    let v: Verdict | null = null
    for (;;) {
      const now = Number((await algod.status().do()).lastRound)
      if (!alive.current) return
      setFlight({ bet, confirmed, now, free })
      scene.current?.progress((now - confirmed) / Math.max(1, bet.round + 2 - confirmed))
      if (now >= bet.round) {
        // past its time to settle (the contract refuses from the next round on), whatever the beacon still holds
        if (now >= bet.round + EXPIRY_ROUNDS) throw new Error('expired')
        const beacon = await readBeacon(algod, NET.beaconAppId)
        v = verdict(beacon, bet)
        if (v) break
        if (beacon.first > bet.round) throw new Error('expired')
      }
      await algod.statusAfterBlock(now).do().catch(() => new Promise(r => setTimeout(r, 2500)))
      if (!alive.current) return
    }
    // the result is public now: show it while the payout is on its way
    const result = v
    setPhase('reveal')
    const view: Shown = { ...result, multiplier: bet.multiplier, stake: bet.stake, round: bet.round, free, paid: 'sending' }
    scene.current?.resolve({ won: result.won, pull: result.pull }, () => { if (alive.current) { setShown(s => s ?? view); setPhase('done') } })
    let tx: string | undefined, paid: Shown['paid'] = 'collect'
    try {
      if (signedSettle) {
        const sent = await algod.sendRawTransaction(signedSettle).do()
        const done = await algosdk.waitForConfirmation(algod, sent.txid, 10)
        const onChain = parseOutcome(done.logs)
        if (onChain && onChain.won !== result.won) console.warn('Slingshot: the chain’s result differs from the one worked out here', onChain, result)
        tx = sent.txid; paid = 'paid'
      }
    } catch { /* someone else may have settled it first: checked just below */ }
    if (paid !== 'paid' && !(await readBet(algod, NET, bet.player, bet.nonce).catch(() => bet))) paid = 'paid'   // the keeper got there first
    if (paid === 'paid') save(PENDING, null)
    record(bet, result, free, tx)
    if (!alive.current) return
    setShown(s => ({ ...(s ?? view), tx, paid }))
    refresh(); refreshPlayer()
  }, [record, refresh, refreshPlayer])

  const fail = useCallback((e: unknown, h: House | null) => {
    if (!alive.current) return
    scene.current?.reset()
    setFlight(null); setPhase('idle'); refresh()
    setErr(String((e as Error)?.message) === 'expired'
      ? 'Nobody collected this launch in time (about 70 minutes), so it can no longer be decided. The house closes launches like this by hand.'
      : explain(e, h))
  }, [refresh])

  async function launch(free: boolean) {
    if (!activeAddress || !house || busy) return
    setErr(''); setShown(null); setPhase('prep'); scene.current?.arm()
    let h: House | null = house
    try {
      const [raw, fresh, me] = await Promise.all([algod.getTransactionParams().do(), readHouse(algod, NET), loadPlayer(activeAddress)])
      h = fresh
      const fees: Fees = inner => feeParams(raw, activeAddress, inner)
      const nonce = newNonce(), amountBase = free ? fresh.faucetAmount : stake!
      const txns: algosdk.Transaction[] = []
      if (me.cozmc == null) txns.push(algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: activeAddress, receiver: activeAddress, assetIndex: NET.assetId, amount: 0, suggestedParams: fees() }))
      if (free) txns.push(...claimTxns(NET, { player: activeAddress, first: me.claimDay == null, fees }))
      txns.push(...betTxns(NET, { player: activeAddress, stake: amountBase, multiplier: choice, nonce, rtpBps: house.rtpBps, fees }))   // the odds this page has been showing
      algosdk.assignGroupID(txns)
      const settle = settleTxn(NET, { sender: activeAddress, player: activeAddress, nonce, fees })
      // dry run first, so a launch the house would refuse never reaches the wallet (this also sets a quantum account's fees)
      const check = await simulateWithFees(algod, txns, raw, me.authAddr)
      if (check.failureMessage) throw new Error(check.failureMessage)
      await fitQuantumFees(algod, [settle], raw)

      setPhase('sign')
      const signed = await signTransactions([txns, [settle]])
      if (signed.length !== txns.length + 1 || signed.slice(0, txns.length).some(s => !s)) throw new Error('The wallet did not sign every transaction.')
      const bytes = signed.filter((s): s is Uint8Array => !!s)
      checkQuantumSignatures(bytes)
      const signedSettle = signed[txns.length]

      setPhase('send'); scene.current?.launch()
      // remembered before it is sent, so closing the tab in the seconds before it confirms doesn't lose track of it
      const remember = (round: number, confirmed: number) => save(PENDING, { player: activeAddress, nonce: nonce.toString(), multiplier: choice, stake: amountBase.toString(), round, rtpBps: fresh.rtpBps, confirmed, settle: signedSettle ? algosdk.bytesToBase64(signedSettle) : undefined, free } satisfies Pending)
      remember(0, 0)
      const call = txns[txns.length - 1]
      let done
      try {
        await algod.sendRawTransaction(bytes.slice(0, txns.length)).do()
        done = await algosdk.waitForConfirmation(algod, call.txID(), 10)
      } catch (e) { save(PENDING, null); throw e }       // it never took off: nothing to come back to
      const confirmed = Number(done.confirmedRound), round = Number(algosdk.decodeUint64(returnValue(done.logs)!, 'safe'))
      const bet: OpenBet = { player: activeAddress, nonce, stake: amountBase, multiplier: choice, round, rtpBps: fresh.rtpBps, burn: (amountBase * BigInt(fresh.burnBps)) / BigInt(BPS) }
      remember(round, confirmed)
      refresh(); refreshPlayer()
      await fly(bet, confirmed, signedSettle, free)
    } catch (e) { fail(e, h) }
  }

  /** The launch's result is known but its settlement wasn't sent (the tab was closed, or the wallet signed only the bet). */
  async function collect() {
    const p = load<Pending | null>(PENDING, null)
    if (!activeAddress || !p || !shown) return
    setErr('')
    try {
      const raw = await algod.getTransactionParams().do()
      const txn = settleTxn(NET, { sender: activeAddress, player: p.player, nonce: BigInt(p.nonce), fees: inner => feeParams(raw, activeAddress, inner), won: shown.won })
      const [signed] = await signTransactions([txn])
      if (!signed) throw new Error('The wallet did not sign.')
      const sent = await algod.sendRawTransaction(signed).do()
      await algosdk.waitForConfirmation(algod, sent.txid, 10)
      save(PENDING, null)
      setShown(s => s && { ...s, tx: sent.txid, paid: 'paid' })
      refresh(); refreshPlayer()
    } catch (e) { setErr(explain(e, house)) }
  }

  // a launch this browser left in the air (the tab was closed mid-flight)
  useEffect(() => {
    const p = load<Pending | null>(PENDING, null)
    if (!p || !activeAddress || p.player !== activeAddress || busy) return
    let stop = false
    ;(async () => {
      const nonce = BigInt(p.nonce)
      const open = await readBet(algod, NET, p.player, nonce).catch(() => undefined)
      if (stop || open === undefined) return
      const bet: OpenBet = open ?? { player: p.player, nonce, stake: BigInt(p.stake), multiplier: p.multiplier, round: p.round, rtpBps: p.rtpBps, burn: 0n }
      if (open) {
        setChoice(bet.multiplier); scene.current?.setChoice(bet.multiplier); scene.current?.launch()
        fly(bet, p.confirmed, p.settle ? algosdk.base64ToBytes(p.settle) : null, !!p.free).catch(e => fail(e, null))
        return
      }
      // settled while away: work the result out again from the beacon, if it still holds that round
      save(PENDING, null)
      const v = verdict(await readBeacon(algod, NET.beaconAppId), bet)
      if (stop || !v) return
      record(bet, v, !!p.free)
      setChoice(bet.multiplier); scene.current?.setChoice(bet.multiplier); scene.current?.show({ won: v.won, pull: v.pull })
      setShown({ ...v, multiplier: bet.multiplier, stake: bet.stake, round: bet.round, free: !!p.free, paid: 'paid' }); setPhase('done')
    })()
    return () => { stop = true }
  }, [activeAddress])   // eslint-disable-line react-hooks/exhaustive-deps

  const again = () => { scene.current?.reset(); setShown(null); setFlight(null); setPhase('idle') }
  const blocksLeft = flight ? Math.max(0, flight.bet.round + 2 - flight.now) : 0
  const mine = past.filter(p => !activeAddress || p.player === activeAddress).slice(0, 8)
  const ringColor = RING_COLORS[Math.max(0, tiers.findIndex(t => t.multiplier === choice)) % RING_COLORS.length]

  return (
    <div className="sling" style={{ ['--ring' as string]: ringColor }}>
      <div className="cabinet__bar">
        <span />
        <h1 className="cabinet__title">Slingshot</h1>
        <button className="btn btn--sm btn--ghost" onClick={() => { sfx.setMuted(!muted); setMuted(!muted) }} aria-pressed={!muted}>{muted ? 'Sound off' : 'Sound on'}</button>
      </div>
      {SLINGSHOT_TESTNET && <TestnetBanner />}
      <p className="sling__lede">Skim the black hole. The closer the pass, the bigger the slingshot, and the more often it swallows you. Algorand’s randomness beacon decides every launch, and the house is a contract anyone can read.</p>

      <div className="sling__grid">
        <div className="sling__play">
          <div className="hud" aria-live="off">
            <span>House <b>{house ? compact(toWhole(house.free)) : '…'}</b></span>
            <span className="hide-sm">In flight <b>{house ? house.openBets : '…'}</b></span>
            <span title="COZMC this house has sent to the Bonfire">Burned <b>{house ? compact(toWhole(house.burned)) : '…'}</b></span>
            <span>You <b>{activeAddress ? (balance != null ? compact(toWhole(balance)) : player ? '0' : '…') : '–'}</b></span>
          </div>
          <div className="screen crt sling__screen">
            <canvas ref={canvas} role="img" aria-label={shown ? (shown.won ? `Escaped at ${shown.multiplier} times` : 'Swallowed by the black hole') : busy ? 'The astronaut is in flight around the black hole' : `A black hole with ${tiers.length || 'several'} rings. The astronaut waits on the launch pad.`} />
            <div className="sling__status" role="status" aria-live="polite">
              {phase === 'prep' && <p><span className="blink">▮</span> Checking with the house…</p>}
              {phase === 'sign' && <p><span className="blink">▮</span> Approve the launch in your wallet…</p>}
              {phase === 'send' && <p><span className="blink">▮</span> Lifting off…</p>}
              {phase === 'fly' && flight && (
                <p><span className="blink">▮</span> {blocksLeft > 0
                  ? <>Block {fmt(flight.bet.round)} decides it. About {blocksLeft} {blocksLeft === 1 ? 'block' : 'blocks'} to go.</>
                  : <>Waiting for the beacon to post block {fmt(flight.bet.round)}…</>}</p>
              )}
              {phase === 'reveal' && <p><span className="blink">▮</span> The beacon has spoken…</p>}
            </div>
            {phase === 'done' && shown && (
              <div className={`sling__result${shown.won ? ' is-won' : ''}`} role="status" aria-live="polite">
                <img className="sling__result-art" src={shown.won ? '/assets/slingshot/escaped.webp' : '/assets/slingshot/swallowed.webp'} alt="" width={480} height={480} decoding="async" onError={e => { e.currentTarget.hidden = true }} />
                <p className="sling__verdict">{shown.won ? 'Escaped' : 'Swallowed'}</p>
                <p className="sling__sum">{shown.won
                  ? <><b>+{cozmc(shown.payout)}</b> COZMC at {shown.multiplier}×</>
                  : <>{shown.free ? 'The free COZMC' : <><b>{cozmc(shown.stake)}</b> COZMC</>} fed the hole</>}</p>
                <p className="sling__why">The hole’s pull reached {pullText(shown.pull)}. {shown.won ? `Your ${shown.multiplier}× ring was outside it.` : `Your ${shown.multiplier}× ring was inside it.`}</p>
                {shown.paid === 'sending' && shown.won && <p className="state state--load"><span className="blink">▮</span> Paying out…</p>}
                {shown.paid === 'paid' && shown.won && <p className="state state--ok">Paid to your wallet.{shown.tx && txLink(shown.tx) && <> <a href={txLink(shown.tx)} target="_blank" rel="noopener">View ↗</a></>}</p>}
                {shown.paid === 'collect' && (shown.won
                  ? <button className="btn btn--phos" onClick={collect}>Collect {cozmc(shown.payout)} COZMC</button>
                  : <p className="state muted">Nothing to collect. The house will close this launch.</p>)}
                <button className="btn btn--ghost" data-autofocus onClick={again}>Launch again</button>
              </div>
            )}
          </div>
          {err && <p className="state state--err sling__err" role="alert">{err}</p>}
          {down && !house && <p className="state state--err">Couldn’t reach the Algorand network for the house’s numbers. <button className="link" onClick={refresh}>Try again</button></p>}
        </div>

        <div className="sling__side">
          <section className="panel sling__controls" aria-label="Your launch">
            <h2 className="panel__h">How close?</h2>
            <div className="sling__rings" role="radiogroup" aria-label="Ring">
              {tiers.map((t, i) => {
                const max = house ? maxStakeNow(house, t) : 0n
                return (
                  <button key={t.multiplier} role="radio" aria-checked={t.multiplier === choice} disabled={busy} className="sling__ring" style={{ ['--c' as string]: RING_COLORS[i % RING_COLORS.length] }} onClick={() => { setChoice(t.multiplier); if (phase === 'done') again() }}>
                    <b>{t.multiplier}×</b>
                    <span>{house ? pct(winChance(t.multiplier, house.rtpBps)) : ''}</span>
                    <em>{max > 0n ? `max ${compact(toWhole(max))}` : 'closed'}</em>
                  </button>
                )
              })}
              {!tiers.length && <p className="muted small">Reading the rings…</p>}
            </div>

            <label className="field">
              <span className="field__label">Stake
                {activeAddress && balance != null && <span className="muted">You hold {cozmc(balance)}</span>}
              </span>
              <span className="field__input"><input inputMode="decimal" placeholder="0" value={amount} onChange={e => setAmount(e.target.value)} disabled={busy} aria-describedby="sling-odds" /><em>COZMC</em></span>
            </label>
            <div className="chips">
              {[100, 1_000, 10_000].map(v => <button key={v} type="button" className="chip" disabled={busy || BigInt(v) * 1_000_000n > limit} onClick={() => setAmount(String(v))}>{compact(v)}</button>)}
              <button type="button" className="chip" disabled={busy || limit === 0n} onClick={() => { const top = balance != null && balance < limit ? balance : limit; setAmount(String(Math.floor(toWhole(top)))) }}>Max</button>
            </div>

            <dl className="receipt" id="sling-odds">
              <div><dt>Escapes</dt><dd>{house ? `${pct(chance)} of the time` : '…'}</dd></div>
              <div><dt>If it does, you get</dt><dd>{stake != null ? `${cozmc(stake * BigInt(choice))} COZMC` : '–'}</dd></div>
              <div><dt>Network fees</dt><dd>about {feeText(activeAddress, player && player.cozmc == null ? 5 : 4, 3)} ALGO</dd></div>
              <div><dt>Deposit, back when it settles</dt><dd>{BET_BOX_MBR / 1e6} ALGO</dd></div>
            </dl>

            {problem && <p className="state state--err">{problem}{activeAddress && player && balance == null && <> {SLINGSHOT_TESTNET ? 'Ask the trial’s organiser for test COZMC,' : <HaystackLink>Get COZMC on Haystack ↗</HaystackLink>} or take the free launch below.</>}</p>}
            {!activeAddress
              ? <button className="btn btn--phos btn--block" onClick={openConnect}>Connect a wallet to launch</button>
              : <button className="btn btn--fire btn--block sling__go" disabled={!ready} onClick={() => launch(false)}>{busy ? 'In flight…' : stake != null && !problem ? `Launch ${compact(toWhole(stake))} at ${choice}×` : 'Launch'}</button>}

            <div className="sling__free">
              <p><b>Today’s free launch.</b> The faucet gives every wallet {house ? cozmc(house.faucetAmount) : 1} COZMC a day. This sends it straight round the hole on the ring you’ve picked.{player && player.claimDay == null && activeAddress && <> The first one also pays a one-time {FAUCET_BOX_MBR / 1e6} ALGO storage deposit to the network.</>}</p>
              {!activeAddress ? <button className="btn btn--ghost btn--sm" onClick={openConnect}>Connect for the free launch</button>
                : claimed ? <p className="muted small">Used today. Back in {countdown(msToReset())}.</p>
                  : <button className="btn btn--ghost btn--sm" disabled={busy || !faucetOn || limit === 0n} onClick={() => launch(true)}>Free launch at {choice}×</button>}
            </div>
          </section>

        </div>

        <section className="panel sling__launches" aria-label="Your launches">
          <header className="panel__head"><h2>Your launches</h2><span className="muted small">kept in this browser</span></header>
          {mine.length ? (
            <ol className="sling__past">
              {mine.map(p => (
                <li key={`${p.at}-${p.round}`} className={p.won ? 'won' : ''}>
                  <span className="sling__past-x">{p.multiplier}×</span>
                  <span>{p.free ? 'free' : compact(toWhole(BigInt(p.stake)))}</span>
                  <span className="sling__past-r">{p.won ? `+${compact(toWhole(BigInt(p.payout)))}` : 'swallowed'}</span>
                  <span className="muted" title={`Roll ${fmt(p.roll)} of ${fmt(ROLL_RANGE)}, decided by block ${fmt(p.round)}`}>pull {pullText(p.pull)}</span>
                </li>
              ))}
            </ol>
          ) : <p className="muted small">Nothing yet. Your launches show up here with how hard the hole pulled on each.</p>}
        </section>
      </div>

      <div className="sling__below">
        {house && <BurnFeed house={house} />}
        <section className="panel">
          <h2 className="panel__h">How a launch is decided</h2>
          <ol className="sling__steps">
            <li>You pick a ring and a stake and approve once. The stake goes to the house contract, which records your launch against a beacon block a few blocks ahead: a block that doesn’t exist yet, so nobody can know its result.</li>
            <li>A few seconds later Algorand’s randomness beacon posts that block’s value. Mixed with your launch’s own key, it gives a roll from 1 to {fmt(ROLL_RANGE)}.</li>
            <li>You escape if roll × your multiplier is {house ? fmt(house.rtpBps * (ROLL_RANGE / BPS)) : '970,000'} or less. The page shows the same thing as the hole’s pull: {house ? fmt(house.rtpBps * (ROLL_RANGE / BPS)) : '970,000'} ÷ roll. A ring no higher than the pull escapes.</li>
            <li>The contract pays a win in the same transaction that reads the roll. Nobody, the house included, chooses or can change it.</li>
          </ol>
          {shown && (
            <dl className="receipt sling__proof">
              <div><dt>Last launch</dt><dd>block {fmt(shown.round)}</dd></div>
              <div><dt>Roll</dt><dd>{fmt(shown.roll)} of {fmt(ROLL_RANGE)}</dd></div>
              <div><dt>Roll × {shown.multiplier}</dt><dd>{fmt(shown.roll * shown.multiplier)} {shown.won ? '≤' : '>'} {fmt(shown.rtpBps * (ROLL_RANGE / BPS))}</dd></div>
              <div><dt>Beacon value</dt><dd title={shown.beaconOutput}>{shown.beaconOutput.slice(0, 16)}…</dd></div>
            </dl>
          )}
        </section>

        <section className="panel">
          <h2 className="panel__h">The house</h2>
          {house ? (
            <>
              <dl className="receipt sling__house">
                <div><dt>Bankroll</dt><dd>{cozmc(house.balance)} COZMC</dd></div>
                <div><dt>Held for launches in flight</dt><dd>{cozmc(house.locked)} COZMC</dd></div>
                <div><dt>Launches so far</dt><dd>{fmt(house.bets)}</dd></div>
                <div><dt>Staked in all</dt><dd>{cozmc(house.wagered)} COZMC</dd></div>
                <div><dt>Paid to winners</dt><dd>{cozmc(house.paid)} COZMC</dd></div>
                <div><dt>Burned in the Bonfire</dt><dd>{cozmc(house.burned)} COZMC</dd></div>
                {house.burnDue > 0n && <div><dt>Waiting to burn (sent to the Bonfire in one go at 1,000 COZMC)</dt><dd>{cozmc(house.burnDue)} COZMC</dd></div>}
                <div><dt>Given by the faucet</dt><dd>{cozmc(house.faucetPaid)} COZMC</dd></div>
              </dl>
              <p className="small muted">The house keeps {((BPS - house.rtpBps) / 100).toFixed(2).replace(/\.?0+$/, '')}% on average. {(house.burnBps / 100).toFixed(2).replace(/\.?0+$/, '')}% of every stake is burned in the <a href="#/community/bonfire">Bonfire</a> (app {BONFIRE_APP_ID}), out of the house’s share, never out of a payout. No win can be more than {(house.maxPayoutBps / 100).toFixed(0)}% of the bankroll, so the limits shrink by themselves if the house has a bad night.{accountLink(APP_ADDRESS) && <> <a href={accountLink(APP_ADDRESS)} target="_blank" rel="noopener">The contract (app {NET.appId}) ↗</a></>}</p>
            </>
          ) : <p className="state state--load"><span className="blink">▮</span> Reading the house…</p>}
        </section>
      </div>

      <p className="sling__fine"><Icon name="lock" size={11} /><span>Slingshot is a game of chance played with COZMC, a community token. Only stake what you’re happy to lose, and check it’s allowed where you live.{SLINGSHOT_LOCAL && <b> Local test network: nothing here is real.</b>}{SLINGSHOT_TESTNET && <b> Algorand TestNet: nothing here is real.</b>}</span></p>

      {house && activeAddress === house.admin && <Suspense fallback={null}><Admin house={house} refresh={refresh} /></Suspense>}
    </div>
  )
}
