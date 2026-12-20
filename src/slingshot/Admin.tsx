/* The house's controls. Shown on the Slingshot page only to the wallet that is the contract's admin,
   and the contract itself refuses these calls from anyone else. */
import { useCallback, useEffect, useState } from 'react'
import algosdk from 'algosdk'
import { useWallet } from '@txnlab/use-wallet-react'
import { EXPIRY_ROUNDS, admin, flushBurnTxn, listOpenBets, readBeacon, type Fees, type House, type OpenBet, type Tier } from './core'
import { verdict } from './fair'
import { APP_ADDRESS, NET, algod } from './config'
import { checkQuantumSignatures, feeParams, fitQuantumFees } from '../lib/pq'
import { friendlyError } from '../lib/errors'
import { fmt, parseAmount, short, toWhole } from '../lib/format'
import { CopyBtn } from '../components/ui'

const whole = (base: bigint) => fmt(toWhole(base), 2)

export function Admin({ house, refresh }: { house: House; refresh: () => void }) {
  const { activeAddress, signTransactions } = useWallet()
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState('')
  const [take, setTake] = useState('')
  const [limits, setLimits] = useState(() => house.tiers.map(t => `${t.multiplier}: ${toWhole(t.maxStake)}`).join('\n'))
  const [rtpPct, setRtpPct] = useState(() => String(house.rtpBps / 100))
  const [burnPct, setBurnPct] = useState(() => String(house.burnBps / 100))
  const [stuck, setStuck] = useState<(OpenBet & { would: 'win' | 'lose' | 'unknown' })[]>([])

  /** Sign and send one admin transaction, then re-read the house. */
  const run = useCallback(async (label: string, build: (fees: Fees) => algosdk.Transaction) => {
    if (!activeAddress || busy) return
    setBusy(label); setNote('')
    try {
      const raw = await algod.getTransactionParams().do()
      const txn = build(inner => feeParams(raw, activeAddress, inner))
      await fitQuantumFees(algod, [txn], raw)
      const [signed] = await signTransactions([txn])
      if (!signed) throw new Error('The wallet did not sign.')
      checkQuantumSignatures([signed])
      const { txid } = await algod.sendRawTransaction(signed).do()
      await algosdk.waitForConfirmation(algod, txid, 10)
      setNote(`${label}: done.`)
      refresh()
    } catch (e) {
      setNote(friendlyError(e, { cancelled: 'Cancelled. Nothing changed.', lowAlgo: 'Not enough ALGO for the network fee.', prefix: `${label} didn’t go through: `, max: 220 }))
    } finally { setBusy('') }
  }, [activeAddress, busy, refresh, signTransactions])

  // launches past their time to settle (nobody settled them in about 70 minutes): the contract only lets the admin close them
  const findStuck = useCallback(async () => {
    const [bets, beacon, status] = await Promise.all([listOpenBets(algod, NET), readBeacon(algod, NET.beaconAppId), algod.status().do()])
    const now = Number(status.lastRound)
    setStuck(bets.filter(b => now >= b.round + EXPIRY_ROUNDS).map(b => { const v = verdict(beacon, b); return { ...b, would: v ? (v.won ? 'win' : 'lose') : 'unknown' } }))
  }, [])
  useEffect(() => { if (house.openBets > 0) findStuck().catch(() => {}); else setStuck([]) }, [house.openBets, findStuck])

  function parseLimits(): Tier[] | null {
    const tiers: Tier[] = []
    for (const line of limits.split(/[\n,]+/).map(l => l.trim()).filter(Boolean)) {
      const m = /^(\d+)\s*[x×]?\s*[:=]\s*([\d_.,\s]+)$/i.exec(line)
      const max = m ? parseAmount(m[2]) : null
      if (!m || max == null) return null
      if (tiers.some(t => t.multiplier === Number(m[1]))) return null       // one line per multiplier
      tiers.push({ multiplier: Number(m[1]), maxStake: max })
    }
    return tiers.length ? tiers : null
  }
  const takeBase = parseAmount(take)
  // the odds and the burn, as percentages in steps of 0.01% (the contract counts in basis points and checks the same limits)
  const pct = (v: string) => /^\d{1,3}(\.\d{1,2})?$/.test(v.trim()) ? Math.round(Number(v.trim()) * 100) : null
  const rules = (() => {
    const rtpBps = pct(rtpPct), burnBps = pct(burnPct)
    return rtpBps != null && burnBps != null && rtpBps >= 5_000 && rtpBps + burnBps <= 10_000 ? { rtpBps, burnBps } : null
  })()

  return (
    <section className="panel sling__admin" aria-label="House controls">
      <header className="panel__head"><h2>House controls</h2><span className="muted small">only this wallet sees these</span></header>
      <dl className="receipt">
        <div><dt>Free to withdraw</dt><dd>{whole(house.free)} COZMC</dd></div>
        <div><dt>Waiting to burn</dt><dd>{whole(house.burnDue)} COZMC</dd></div>
        <div><dt>Spare ALGO in the house</dt><dd>{(Number(house.algoSpare) / 1e6).toFixed(3)} (it needs none: each launch brings its own storage deposit)</dd></div>
        <div><dt>Status</dt><dd>{house.paused ? 'Paused: no new launches or faucet claims' : 'Open'}</dd></div>
      </dl>
      <p className="small muted">To add to the bankroll, send COZMC to the contract’s address: {short(APP_ADDRESS, 6)} <CopyBtn text={APP_ADDRESS} what="Address" /></p>

      <div className="row">
        <button className="btn btn--ghost btn--sm" disabled={!!busy} onClick={() => run(house.paused ? 'Resume' : 'Pause', f => admin.setPaused(NET, activeAddress!, !house.paused, f))}>{house.paused ? 'Resume launches' : 'Pause launches'}</button>
        <button className="btn btn--fire btn--sm" disabled={!!busy || house.burnDue === 0n} onClick={() => run('Burn', f => flushBurnTxn(NET, { sender: activeAddress!, burnTo: house.burnTo, fees: f }))}>Send {whole(house.burnDue)} to the Bonfire</button>
      </div>

      <label className="field">
        <span className="field__label">Withdraw to this wallet <button type="button" className="link" onClick={() => setTake(String(Math.floor(toWhole(house.free))))}>All {whole(house.free)}</button></span>
        <span className="field__input"><input inputMode="decimal" placeholder="0" value={take} onChange={e => setTake(e.target.value)} /><em>COZMC</em></span>
      </label>
      <button className="btn btn--ghost btn--sm" disabled={!!busy || takeBase == null || takeBase <= 0n || takeBase > house.free} onClick={() => run('Withdraw', f => admin.withdraw(NET, activeAddress!, takeBase!, f))}>Withdraw</button>

      <label className="field">
        <span className="field__label">Largest stake per ring <span className="muted">multiplier: COZMC, one per line</span></span>
        <textarea rows={Math.max(4, house.tiers.length + 1)} value={limits} onChange={e => setLimits(e.target.value)} spellCheck={false} />
      </label>
      <p className="small muted">A win can never be more than {(house.maxPayoutBps / 100).toFixed(0)}% of the free bankroll whatever is set here, so a ring’s real limit can be lower than its line. The smallest stake is {whole(house.minStake)} COZMC.</p>
      <button className="btn btn--ghost btn--sm" disabled={!!busy || !parseLimits()} onClick={() => run('New limits', f => admin.setTiers(NET, activeAddress!, parseLimits()!, f))}>Save limits</button>

      <h3 className="panel__h sling__admin-h">Odds and burn</h3>
      <div className="row">
        <label className="field">
          <span className="field__label">Return to players <span className="muted">now {house.rtpBps / 100}%</span></span>
          <span className="field__input"><input inputMode="decimal" value={rtpPct} onChange={e => setRtpPct(e.target.value)} /><em>%</em></span>
        </label>
        <label className="field">
          <span className="field__label">Burned from every stake <span className="muted">now {house.burnBps / 100}%</span></span>
          <span className="field__input"><input inputMode="decimal" value={burnPct} onChange={e => setBurnPct(e.target.value)} /><em>%</em></span>
        </label>
      </div>
      {rules ? (
        <p className="small muted">
          A ring escapes {rules.rtpBps / 100}% ÷ its multiplier of the time (2×: {fmt(rules.rtpBps / 200, 2)}%, 100×: {fmt(rules.rtpBps / 10_000, 2)}%).
          The burn is taken from every launch, win or lose, out of the house’s side: a losing stake of 100 COZMC sends {fmt(rules.burnBps / 100, 2)} to the Bonfire and {fmt(100 - rules.burnBps / 100, 2)} to the house.
          On average the house keeps {fmt((10_000 - rules.rtpBps - rules.burnBps) / 100, 2)} of every 100 staked. Launches already in flight keep the odds and burn they started with; a player who had the page open is asked to launch again at the new odds.
        </p>
      ) : <p className="small muted">Return to players from 50% to 100%, and the two together at most 100%, in steps of 0.01%.</p>}
      <button className="btn btn--ghost btn--sm" disabled={!!busy || !rules || (rules.rtpBps === house.rtpBps && rules.burnBps === house.burnBps)} onClick={() => run('New odds and burn', f => admin.setRules(NET, activeAddress!, { rtpBps: rules!.rtpBps, burnBps: rules!.burnBps, minStake: house.minStake, maxPayoutBps: house.maxPayoutBps, staleRounds: house.staleRounds, faucetAmount: house.faucetAmount }, f))}>Save odds and burn</button>

      {stuck.length > 0 && (
        <>
          <h3 className="panel__h sling__admin-h">Launches that ran out of time</h3>
          <p className="small muted">Nobody settled these within about 70 minutes, so the contract no longer decides them. <b>Keep the stake unless the beacon never posted the launch’s block</b> (an outage of 45 minutes or more). If stakes came back whenever a launch was left to expire, players would simply abandon the ones that lost. The keeper normally settles everything within a minute or two: if this list isn’t empty, check it is running and has ALGO.</p>
          <ul className="sling__stuck">
            {stuck.map(b => (
              <li key={`${b.player}-${b.nonce}`}>
                <span>{short(b.player, 5)} · {whole(b.stake)} at {b.multiplier}× · {b.would === 'unknown' ? 'result no longer readable' : `would have ${b.would === 'win' ? 'won' : 'lost'}`}</span>
                <span className="row">
                  <button className="btn btn--fire btn--sm" disabled={!!busy} onClick={() => run('Refund', f => admin.resolveExpired(NET, activeAddress!, { player: b.player, nonce: b.nonce, refund: true }, f))}>Return stake</button>
                  <button className="btn btn--fire btn--sm" disabled={!!busy} onClick={() => run('Keep', f => admin.resolveExpired(NET, activeAddress!, { player: b.player, nonce: b.nonce, refund: false }, f))}>Keep it</button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {busy && <p className="state state--load"><span className="blink">▮</span> {busy}: approve in your wallet…</p>}
      {note && !busy && <p className="state">{note}</p>}
      <p className="small muted">The win cap and the faucet amount are changed with the same contract call (<code>set_rules</code>), not on this page: see SLINGSHOT.md.</p>
    </section>
  )
}
