/* The Starprint NFT panel: a verified owner mints a hatched Starprint as a one-of-one Algorand asset and
   receives it in their wallet. The player pays the mint fee from their wallet: 0.01 ALGO on both networks.
   - TestNet (the rehearsal): 0.01 TestNet ALGO, paid to the COZMC issuer. No value.
   - MainNet (when Mark switches it on): 0.01 ALGO that buys COZMC and burns it, like posting a score.
   Then the player opts in to the new asset and the issuer sends it to them.
   One Starprint a week per wallet (the server's rule, netlify/cozmling/mint.mjs): until then the button says when the
   next can be minted. One already paid for always finishes. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import type algosdkType from 'algosdk'
import type { AdventurerCompanion } from '../types'
import { AccountRequestError, deliverStarprint, mintStarprint, starprintMints, type StarprintFee, type StarprintMint } from './accountClient'
import { checkQuantumSignatures, feeParams, feeText, fitQuantumFees } from '../../lib/pq'
import { declined, refusedByNetwork } from '../../lib/errors'
import { asAsked, isNewest, keepSigned, LONGEST_WINDOW, neverArrives, oneTabAtATime, sendAgain, takeTurn } from '../../lib/feePayment'
import { StartAgain } from '../../components/StartAgain'

const TESTNET_ALGOD = 'https://testnet-api.algonode.cloud'
const TESTNET_FAUCET = 'https://bank.testnet.algorand.network/'
type Net = 'testnet' | 'mainnet'
/* A fee payment sent from this device, kept until the server takes it: its id and the last round it can confirm in, so a
   payment that never landed (dropped, or its window closed) is let go instead of being waited on forever, as on the player
   card page (src/cards/CardMint.tsx). An earlier version kept the id alone (lastValid null), and can still read this one:
   the round has a key of its own, named by the payment. */
type Paid = { txid: string; lastValid: number | null }
const paidKey = (id: string) => `cozmc-starprint-fee:${id}`, untilKey = (txid: string) => `cozmc-starprint-fee-until:${txid}`
const remembered = (id: string): Paid | null => {
  try { const txid = localStorage.getItem(paidKey(id)); return txid ? { txid, lastValid: Number(localStorage.getItem(untilKey(txid))) || null } : null } catch { return null }
}
const remember = (id: string, paid: Paid | null) => {
  try {
    const before = localStorage.getItem(paidKey(id))
    if (before && before !== paid?.txid) { localStorage.removeItem(untilKey(before)); keepSigned(before, null) }
    if (paid?.lastValid) localStorage.setItem(untilKey(paid.txid), String(paid.lastValid))
    if (paid) localStorage.setItem(paidKey(id), paid.txid); else localStorage.removeItem(paidKey(id))
  } catch { /* private window */ }
}
/** Lets go of this payment and of no other: another tab may have sent a new one meanwhile (then false). */
const forget = (id: string, txid: string) => { const it = remembered(id)?.txid === txid; if (it) remember(id, null); return it }

const REASONS: Record<string, string> = {
  daily_cap_reached: 'Today’s Starprint mints are used up. Try again tomorrow (UTC).',
  issuer_unfunded: 'The COZMC issuer needs topping up before it can mint or send. Nothing was charged twice; try again later.',
  not_hatched: 'Only a hatched Starprint can be minted.',
  companion_missing: 'This Starprint isn’t saved to the verified wallet.',
  disabled: 'Starprint minting is switched off right now.',
  fee_invalid: 'That payment doesn’t match this Starprint’s mint fee, so nothing was minted.',
  not_opted_in: 'Your wallet hasn’t accepted the Starprint yet. Press the button again to approve it.',
  paused: 'Starprint minting is paused for a moment. Anything already paid for is kept and finishes when it resumes.',
  issuer_low: 'Starprint minting is waiting for a top-up. Nothing was charged; try again later.',
  monthly_budget_reached: 'This month’s Starprint mints are used up. Nothing was charged; try again next month.',
}
const OUT_OF_DATE = 'This page is out of date, so nothing was paid. Reload it and try again.'
const OLDER_REQUEST = 'Your wallet answered an earlier request, so nothing was sent. Try again.'
const code = (error: unknown) => error instanceof AccountRequestError ? (error.payload as { error?: string } | null)?.error : undefined
const reason = (error: unknown, net: Net | null) => {
  const c = code(error)
  if (c === 'starprint_weekly') return weekly(nextOf(error))
  if (c && REASONS[c]) return REASONS[c]
  const text = error instanceof Error ? error.message : ''
  if (text.startsWith('Connect the verified wallet') || text === OUT_OF_DATE || text === OLDER_REQUEST) return text
  if (/overspend|below min|needs about|Not enough ALGO/i.test(text)) return net === 'testnet'
    ? 'Your wallet needs a little TestNet ALGO. It’s free from the TestNet faucet.' : text
  if (declined(text)) return 'Nothing was signed, so nothing happened.'
  return 'That couldn’t be finished just now. Try again: you won’t be charged twice.'
}
/** A starprint_weekly refusal's nextMintAt: when this wallet may mint its next Starprint. */
const nextOf = (error: unknown) => {
  const v = error instanceof AccountRequestError ? (error.payload as { nextMintAt?: unknown } | null)?.nextMintAt : undefined
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : undefined
}
/** "Sun, Dec 27, 08:11 PM", in the player's own time. */
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const weekly = (iso?: string | null) => `You can mint one Starprint a week. Your next one can be minted ${iso ? `from ${when(iso)}` : 'in a few days'}.`
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** companion: a Starprint (src/starprints/: its id and name), or, on the Cozmling page, a hatched Cozmling.
    open: shown open (the Starprints page). onMint: told the mint's state whenever it changes (the weekly chart's key).
    onSignedOut: told when the wallet's sign-in has ended, so the page can ask to verify it again. */
export function StarprintMintPanel({ companion, wallet, open = false, onMint, onSignedOut }: {
  companion: Pick<AdventurerCompanion, 'companionId' | 'name'>; wallet: string; open?: boolean; onMint?: (mint: StarprintMint | null, network: Net) => void
  onSignedOut?: () => void
}) {
  const { activeAddress, signTransactions, algodClient } = useWallet()
  const [mint, setMint] = useState<StarprintMint | null | undefined>(undefined)
  const [net, setNet] = useState<Net | null>(null)   // the network the server mints on: nothing is said of one until it has named it
  // why the last look brought nothing: minting is switched off, the sign-in has ended, or there was no answer (then the
  // page offers to ask again)
  const [missed, setMissed] = useState<'' | 'off' | 'signed-out' | 'unread'>('')
  const signedOut = useRef(onSignedOut)
  signedOut.current = onSignedOut
  const [feeMicro, setFeeMicro] = useState(10_000)
  const [paused, setPaused] = useState(false)
  const [nextMintAt, setNextMintAt] = useState<string | null>(null)   // one a week: when this wallet may mint its next
  const [includeName, setIncludeName] = useState(false)
  const [step, setStep] = useState<'' | 'start' | 'sign' | 'send' | 'check' | 'optin' | 'deliver'>('')
  const [note, setNote] = useState('')
  const live = useRef<AbortController | null>(null)
  const turn = useRef(0)                    // this panel's last press (takeTurn)
  const asking = useRef(false)              // the wallet has been asked and hasn't answered yet
  const known = useRef(mint)
  known.current = mint
  const id = companion.companionId
  const T = net === 'testnet' ? 'TestNet ' : ''

  const refresh = useCallback(async () => {
    live.current?.abort()
    const task = new AbortController(); live.current = task
    setMissed(was => was === 'unread' ? '' : was)
    try {
      const info = await starprintMints(wallet, task.signal)
      // the sign-in has ended: its list is empty then, which says nothing of what this wallet has minted
      if (info.signedIn === false) { setMissed('signed-out'); signedOut.current?.(); return }
      setMissed('')
      setNet(info.network === 'mainnet' ? 'mainnet' : 'testnet')
      if (Number.isInteger(info.feeMicro)) setFeeMicro(info.feeMicro!)
      setPaused(info.paused === true)
      setNextMintAt(typeof info.nextMintAt === 'string' ? info.nextMintAt : null)
      setMint(info.mints.find(m => m.companionId === id) ?? null)
    } catch (error) {
      if (task.signal.aborted) return
      // only a 404 says that minting is off; what is known stays either way, and is asked after again (below)
      const off = error instanceof AccountRequestError && error.status === 404
      setMissed(off ? 'off' : known.current === undefined ? 'unread' : '')
      if (off || known.current !== undefined) setMint(known.current ? { ...known.current } : null)
    }
  }, [wallet, id])

  useEffect(() => { void refresh(); return () => live.current?.abort() }, [refresh])
  useEffect(() => { if (mint !== undefined) onMint?.(mint, net ?? 'testnet') }, [mint, net, onMint])
  // something on its way (a mint or a delivery): ask again every few seconds until the chain confirms it (after a minute
  // without news, less often)
  const looks = useRef(0)
  useEffect(() => { looks.current = 0 }, [mint?.status, mint?.delivery?.status])
  useEffect(() => {
    if (step || (mint?.status !== 'submitted' && mint?.status !== 'queued' && mint?.delivery?.status !== 'sending')) return
    const timer = setTimeout(() => { looks.current++; void (paused || mint.status === 'submitted' ? refresh() : carryOn(mint)) }, looks.current < 15 ? 4000 : 20_000)
    return () => clearTimeout(timer)
  }, [mint, step, paused, refresh])

  /** A mint still queued, or a transfer still on its way, was held up (the network didn't answer): looking at it never moves
      it on, asking for it again does. That is safe any number of times: the server never makes or sends a second one. */
  async function carryOn(m: StarprintMint) {
    live.current?.abort()
    const task = new AbortController(); live.current = task
    try { setMint(await (m.status === 'queued' ? mintStarprint(wallet, id, {}, task.signal) : deliverStarprint(wallet, id, task.signal))) }
    catch (error) {
      if (task.signal.aborted) return
      // the wallet has given the asset up meanwhile: it can accept it again
      if (code(error) === 'not_opted_in') setMint({ ...m, delivery: { status: 'awaiting_optin', txid: null } })
      else await refresh()
    }
  }

  async function chain() {
    const algosdk = (await import('algosdk')).default
    return { algosdk, algod: net === 'mainnet' ? algodClient : new algosdk.Algodv2('', TESTNET_ALGOD, '') }
  }
  function mustBeVerifiedWallet() { if (activeAddress !== wallet) throw new Error('Connect the verified wallet to continue.') }

  /** Sign and send transactions on this panel's network; resolves once they are confirmed, with the id of the first one or of
      the fee payment among them (paid). That one is remembered before it is sent: if the answer is lost, it may have arrived. */
  async function signAndSend(algosdk: typeof algosdkType, algod: algosdkType.Algodv2, txns: algosdkType.Transaction[], paid?: Paid) {
    const mine = turn.current
    if (!isNewest(mine)) throw new Error(OLDER_REQUEST)
    setStep('sign')
    asking.current = true
    const answer = await signTransactions(txns).finally(() => { if (isNewest(mine)) asking.current = false })
    if (!isNewest(mine)) throw new Error(OLDER_REQUEST)         // started again meanwhile: what is approved now is never sent
    const signed = answer.filter((x): x is Uint8Array => !!x)
    if (signed.length !== txns.length) throw new Error('The wallet didn’t sign everything (rejected).')
    if (!asAsked(algosdk, signed, txns)) throw new Error(OLDER_REQUEST)
    checkQuantumSignatures(signed)
    setStep('send')
    if (!paid) await algod.sendRawTransaction(signed).do()
    else {
      const other = await oneTabAtATime(id, async () => {
        // paid for from another tab or device while the wallet was open? Then this payment isn't sent, and the other one counts
        const now = remembered(id) ? null : await mintStarprint(wallet, id, {}, new AbortController().signal)
        const before = remembered(id)?.txid ?? (now?.status === 'awaiting_fee' ? null : now?.feeTxid ?? paid.txid)
        if (before) return before
        remember(id, paid)
        keepSigned(paid.txid, signed)
        try { await algod.sendRawTransaction(signed).do() } catch (error) {
          if (refusedByNetwork(error)) forget(id, paid.txid)      // turned down: nothing is on its way, and nothing was paid
          throw error
        }
        return null
      })
      if (other) return other
    }
    await algosdk.waitForConfirmation(algod, txns[txns.length - 1].txID(), 8)
    return paid?.txid ?? txns[0].txID()
  }

  async function payFee(fee: StarprintFee) {
    mustBeVerifiedWallet()
    if (fee.network !== net) throw new Error(OUT_OF_DATE)       // never on another network than the page speaks of
    const { algosdk, algod } = await chain()
    if (fee.network === 'mainnet') {
      // the same buy-and-burn group as posting a score, with this mint's note on the 0.01 ALGO payment
      const { buildStarprintFeeGroup } = await import('../../lib/chain')
      const g = await buildStarprintFeeGroup(algod, wallet, fee.note)
      return signAndSend(algosdk, algod, g.txns, { txid: g.payTxId, lastValid: Number(g.txns[0].lastValid) })
    }
    const sp = feeParams(await algod.getTransactionParams().do(), wallet)
    const txns = await fitQuantumFees(algod, [algosdk.makePaymentTxnWithSuggestedParamsFromObject({
      sender: wallet, receiver: fee.receiver, amount: fee.amountMicro, note: new TextEncoder().encode(fee.note), suggestedParams: sp,
    })], sp)
    return signAndSend(algosdk, algod, txns, { txid: txns[0].txID(), lastValid: Number(txns[0].lastValid) })
  }

  /** A payment sent from this device that the server still can't find. It's forgotten (and the player may pay again) only
      when it can never confirm (neverArrives). Anything less keeps waiting: never charge twice. */
  async function letGoIfDead(paid: Paid) {
    const { algod } = await chain()
    if (!paid.lastValid) {
      // an earlier version kept it without its last round: nothing sent before now can confirm after the longest window
      const lastValid = Number((await algod.status().do()).lastRound) + LONGEST_WINDOW
      if (remembered(id)?.txid === paid.txid) remember(id, { ...paid, lastValid })
      return false
    }
    return !!net && await neverArrives(algod, net, { txid: paid.txid, lastValid: paid.lastValid }) && oneTabAtATime(id, async () => forget(id, paid.txid))
  }

  /** Hand the server a confirmed fee payment; it may take the network a few seconds to show it. */
  async function claim(feeTxid: string) {
    setStep('check')
    for (let tries = 0; ; tries++) {
      try {
        const done = await mintStarprint(wallet, id, { feeTxid }, new AbortController().signal)
        remember(id, null); setMint(done); return done
      } catch (error) {
        if (code(error) === 'fee_invalid') forget(id, feeTxid)
        if (code(error) !== 'fee_pending' || tries >= 10) throw error
        if (!tries) await sendAgain((await chain()).algod, feeTxid)
        await sleep(3000)
      }
    }
  }

  async function receive(assetId: number) {
    mustBeVerifiedWallet()
    const { algosdk, algod } = await chain()
    let optedIn = false
    try { await algod.accountAssetInformation(wallet, assetId).do(); optedIn = true } catch { /* not yet */ }
    if (!optedIn) {
      setStep('optin')
      const sp = feeParams(await algod.getTransactionParams().do(), wallet)
      await signAndSend(algosdk, algod, await fitQuantumFees(algod, [algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: wallet, assetIndex: assetId, amount: 0, suggestedParams: sp })], sp))
    }
    setStep('deliver')
    for (let tries = 0; ; tries++) {
      try { setMint(await deliverStarprint(wallet, id, new AbortController().signal)); return } catch (error) {
        // the wallet has accepted it, as the page has just seen: the server's node may be a block or two behind
        if (code(error) !== 'not_opted_in' || tries >= 4) throw error
        await sleep(3000)
      }
    }
  }

  async function run(task: () => Promise<unknown>) {
    const mine = turn.current = takeTurn()
    asking.current = false
    setNote('')
    try { await task() }
    catch (error) {
      if (turn.current !== mine) return                          // started again meanwhile: the later press says how it went
      if (error instanceof AccountRequestError && error.status === 401) { setMissed('signed-out'); signedOut.current?.(); return }   // verify again
      const next = code(error) === 'starprint_weekly' ? nextOf(error) : undefined
      if (next) setNextMintAt(next)
      setNote(reason(error, net))
    } finally { if (turn.current === mine) setStep('') }
  }

  const startMint = () => run(async () => {
    setStep('start')
    let current = mint ?? await mintStarprint(wallet, id, { publicName: includeName ? companion.name : null }, new AbortController().signal)
    setMint(current)
    // already paid: the server found the payment on chain (perhaps from another device), or it was sent from this one
    const mine = current.status === 'awaiting_fee' ? remembered(id) : null
    if (current.status === 'awaiting_fee' && current.feeFound) current = await claim(current.feeFound)
    else if (mine) {
      try { current = await claim(mine.txid) } catch (error) {
        // never landed and can't any more: pay again below; still in its window: wait for it, don't pay twice
        if (code(error) !== 'fee_pending' || !(await letGoIfDead(mine))) throw error
      }
    }
    // no payment known here (any more): ask the server once more, which looks for one from another device, before paying
    if ((mint || mine) && current.status === 'awaiting_fee') { current = await mintStarprint(wallet, id, {}, new AbortController().signal); setMint(current) }
    if (current.status === 'awaiting_fee' && current.fee) current = await claim(await payFee(current.fee))
    if (current.status === 'confirmed' && current.assetId) await receive(current.assetId)
  })

  /** The wallet has left a request unanswered for a minute: this starts over as after a reload, asking the server and the
      network first whether anything was paid. From here on the earlier request counts no more (takeTurn, in run). */
  const startAgain = () => {
    if (!asking.current) return                                  // it has just answered
    void (mint?.status === 'confirmed' ? run(() => receive(mint.assetId!)) : startMint())
  }

  // after a paid mint, wait out the week: unless this one's fee is already paid (found by the server, or sent from here)
  const [, tick] = useState(0)
  const resting = !!nextMintAt && new Date(nextMintAt).getTime() > Date.now() && (mint === null || (mint?.status === 'awaiting_fee' && !mint.feeFound && !remembered(id)))
  useEffect(() => {
    if (!resting || !nextMintAt) return
    const timer = setTimeout(() => tick(n => n + 1), Math.min(new Date(nextMintAt).getTime() - Date.now() + 1000, 2 ** 31 - 1))
    return () => clearTimeout(timer)
  }, [resting, nextMintAt])
  const busy = step !== '' || paused
  const fee = (feeMicro / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })
  const labels = { start: 'Starting…', sign: 'Approve in your wallet…', send: 'Sending…', check: 'Minting…', optin: 'Approve receiving it in your wallet…', deliver: 'Sending it to your wallet…' }
  const delivered = mint?.delivery?.status === 'delivered'
  const assetLink = mint?.assetId ? (mint.explorer ? <a className="link" href={mint.explorer} target="_blank" rel="noreferrer">{mint.assetId}</a> : mint.assetId) : null

  return (
    <details className="panel sl-share sl-mint" open={open || undefined}>
      <summary>Starprint NFT{net === 'testnet' ? ' (TestNet)' : ''}</summary>
      {/* (once the server has said which network it mints on: no flash of this before a MainNet answer) */}
      {mint !== undefined && net === 'testnet' && <p className="sl-fine"><strong>Live minting on Algorand MainNet is in the works and coming shortly.</strong> For now Starprints are minted on TestNet only.</p>}
      {mint === undefined && !missed && <p className="sl-fine" role="status">Checking…</p>}
      {missed === 'signed-out' && <p className="sl-fine" role="alert">Verify this wallet to continue.</p>}
      {missed === 'unread' && <p className="sl-fine" role="alert">Minting couldn’t be checked just now. Anything already paid for is kept. <button type="button" className="link" onClick={() => void refresh()}>Try again</button></p>}

      {mint?.status === 'confirmed' && (
        <>
          <p className="sl-fine" role="status">
            {companion.name} is Starprint #{mint.serial} on Algorand {net === 'testnet' ? 'TestNet' : 'MainNet'}, asset {assetLink}.{' '}
            {delivered ? 'It’s in your wallet.' : mint.delivery?.status === 'sending' ? 'It’s on its way to your wallet…' : 'It’s ready to send to your wallet.'}
          </p>
          {!delivered && mint.delivery?.status !== 'sending' && (
            <>
              <p className="sl-fine">Your wallet will ask you to accept the asset first. That holds back 0.1 {T}ALGO of your balance while you keep it, plus a {feeText(wallet)} network fee.</p>
              <p><button type="button" className="btn btn--phos" disabled={busy} onClick={() => void run(() => receive(mint.assetId!))}>{step ? labels[step as keyof typeof labels] : 'Receive in my wallet'}</button></p>
            </>
          )}
        </>
      )}
      {(mint?.status === 'submitted' || mint?.status === 'queued') && (
        <p className="sl-fine" role="status">Starprint #{mint.serial} is being minted. This takes a few seconds…</p>
      )}

      {net && (mint === null || mint?.status === 'awaiting_fee') && (
        <>
          {net === 'testnet'
            ? <p className="sl-fine">A rehearsal for the MainNet launch: mint {companion.name} as a one-of-one Algorand <strong>TestNet</strong> asset. TestNet assets have no value.</p>
            : <p className="sl-fine">Mint {companion.name} as a one-of-one Algorand asset that you hold in your wallet.</p>}
          {mint?.feeFound && <p className="sl-fine" role="status">Your mint fee is already paid, so you won’t be charged again.</p>}
          {!mint?.feeFound && (net === 'testnet'
            ? <p className="sl-fine">Mint fee: <strong>{fee} TestNet ALGO</strong> plus a {feeText(wallet)} network fee, the same {fee} as on MainNet. Set your wallet to TestNet first; TestNet ALGO is free from the <a className="link" href={TESTNET_FAUCET} target="_blank" rel="noreferrer">TestNet faucet</a>.</p>
            : <p className="sl-fine">Mint fee: <strong>{fee} ALGO</strong>, which buys COZMC and burns it, plus about {feeText(wallet, 3, 3)} ALGO in network fees.</p>)}
          <p className="sl-fine">Public on the asset: a serial number, its Sun, Moon and Rising signs, element and archetype, and a picture of its birth chart. Never its birthplace or anything about you.</p>
          {mint === null && (
            <div className="sl-share__opts">
              <label><input type="checkbox" checked={includeName} onChange={event => setIncludeName(event.target.checked)} /> Include the name “{companion.name}”</label>
            </div>
          )}
          <p><button type="button" className="btn btn--phos" disabled={busy || resting} onClick={() => void startMint()}>
            {step ? labels[step as keyof typeof labels] : resting ? `Next Starprint from ${when(nextMintAt!)}` : mint?.feeFound ? 'Finish minting (already paid)' : mint?.status === 'awaiting_fee' ? `Pay ${fee} ${T}ALGO and mint` : `Mint for ${fee} ${T}ALGO`}
          </button></p>
        </>
      )}
      <StartAgain className="sl-fine" waiting={step === 'sign'} again={startAgain}>Look for the request there, or start over: only the newest request counts, so you won’t be charged twice.</StartAgain>
      {resting && !note && <p className="sl-fine" role="status">{weekly(nextMintAt)}</p>}
      {paused && <p className="sl-fine" role="status">{REASONS.paused}</p>}
      {missed === 'off' && !note && <p className="sl-fine" role="status">{REASONS.disabled}</p>}
      {note && <p className="sl-fine" role="alert">{note}</p>}
    </details>
  )
}
