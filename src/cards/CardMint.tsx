/* Mint your player card (the My player card page): the card as it stands right now becomes a one-of-one Algorand asset in
   the player's wallet (netlify/cozmling/card-mint.mjs). A snapshot: the player can mint again later, after a new tier
   or a new best, and collect each edition.

   Shown only where player card minting is switched on (COZMC_CARD_MINT=1, /api/card-mint answers); elsewhere, the page
   is exactly as before. The flow is the Starprint panel's (src/cozmling/account/StarprintMint.tsx): verify the wallet,
   pay the 0.01 ALGO fee (on MainNet it buys and burns COZMC, like posting a score), then accept the asset and receive it.
   One card a week per wallet (the server's rule, card-mint.mjs): until then the button says when the next one can be minted. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import type algosdkType from 'algosdk'
import {
  AccountRequestError, cardMints, deliverCard, mintCard,
  type CardMint, type CardSnapshotInput, type StarprintFee,
} from '../cozmling/account/accountClient'
import { WalletAccess, signingScheme, useWalletVerification, type AccessWords } from '../cozmling/account/walletSession'
import { checkQuantumSignatures, feeParams, feeText, fitQuantumFees } from '../lib/pq'
import { declined, refusedByNetwork } from '../lib/errors'
import { asAsked, isNewest, keepSigned, LONGEST_WINDOW, neverArrives, oneTabAtATime, sendAgain, takeTurn } from '../lib/feePayment'
import { StartAgain } from '../components/StartAgain'

const TESTNET_ALGOD = 'https://testnet-api.algonode.cloud'
const TESTNET_FAUCET = 'https://bank.testnet.algorand.network/'
type Net = 'testnet' | 'mainnet'
type Info = { net: Net; feeMicro: number; paused: boolean }

const WORDS: AccessWords = {
  purpose: 'cards', title: 'Mint your card', connect: 'Connect your Algorand wallet to mint your player card as an NFT.',
  verify: 'Verify your wallet to mint your card. It signs a short message and costs nothing.', signOut: 'Sign out',
  signIn: 'Use Pera or Lute to sign in and mint your card.',
}

/* A fee payment sent from this device, kept until the server takes it: its id and the last round it can confirm in,
   so a payment that never landed (dropped, or its window closed) is let go instead of being waited on forever. */
type Paid = { txid: string; lastValid: number }
const paidKey = (id: string) => `cozmc-card-fee:${id}`
const remember = (id: string, paid: Paid | null) => {
  const before = remembered(id)
  if (before && before.txid !== paid?.txid) keepSigned(before.txid, null)
  try { if (paid) localStorage.setItem(paidKey(id), JSON.stringify(paid)); else localStorage.removeItem(paidKey(id)) } catch { /* private window */ }
}
const remembered = (id: string): Paid | null => {
  try {
    const raw = localStorage.getItem(paidKey(id))
    if (raw && /^[A-Z2-7]{52}$/.test(raw)) return { txid: raw, lastValid: Infinity }   // an earlier version's bare id (letGoIfDead gives it a last round)
    const v = JSON.parse(raw ?? 'null')
    return v && typeof v.txid === 'string' && Number.isFinite(v.lastValid) ? v : null
  } catch { return null }
}
/** Lets go of this payment and of no other: another tab may have sent a new one meanwhile (then false). */
const forget = (id: string, txid: string) => { const it = remembered(id)?.txid === txid; if (it) remember(id, null); return it }

const REASONS: Record<string, string> = {
  daily_cap_reached: 'Today’s player card mints are used up. Try again tomorrow (UTC).',
  monthly_budget_reached: 'This month’s player card mints are used up. Nothing was charged; try again next month.',
  issuer_unfunded: 'The COZMC issuer needs topping up before it can mint or send. Nothing was charged twice; try again later.',
  issuer_low: 'Card minting is waiting for a top-up. Nothing was charged; try again later.',
  card_invalid: 'Your card couldn’t be read just now. Reload the page and try again.',
  card_pending: 'You already have a card waiting to be paid for. Reload the page to finish it.',
  companion_missing: 'This card isn’t saved to the verified wallet.',
  disabled: 'Card minting is switched off right now.',
  fee_invalid: 'That payment doesn’t match this card’s mint fee, so nothing was minted.',
  not_opted_in: 'Your wallet hasn’t accepted the card yet. Press the button again to approve it.',
  paused: 'Card minting is paused for a moment. Anything already paid for is kept and finishes when it resumes.',
}
const OUT_OF_DATE = 'This page is out of date, so nothing was paid. Reload it and try again.'
const OLDER_REQUEST = 'Your wallet answered an earlier request, so nothing was sent. Try again.'
const code = (error: unknown) => error instanceof AccountRequestError ? (error.payload as { error?: string } | null)?.error : undefined
/** A card_weekly refusal's nextMintAt: when this wallet may mint its next card. */
const nextOf = (error: unknown) => {
  const v = error instanceof AccountRequestError ? (error.payload as { nextMintAt?: unknown } | null)?.nextMintAt : undefined
  return typeof v === 'string' && Number.isFinite(Date.parse(v)) ? v : undefined
}
function reason(error: unknown, net: Net) {
  const c = code(error)
  if (c === 'card_weekly') return weekly(nextOf(error))
  if (c && REASONS[c]) return REASONS[c]
  if (error instanceof AccountRequestError && error.status === 401) return 'Verify this wallet to continue.'
  const text = error instanceof Error ? error.message : ''
  if (text.startsWith('Connect the verified wallet') || text === OUT_OF_DATE || text === OLDER_REQUEST) return text
  if (/overspend|below min|needs about|Not enough ALGO/i.test(text)) return net === 'testnet'
    ? 'Your wallet needs a little TestNet ALGO. It’s free from the TestNet faucet.' : text
  if (declined(text)) return 'Nothing was signed, so nothing happened.'
  return 'That couldn’t be finished just now. Try again: you won’t be charged twice.'
}
/** "Thu 31 Dec, 18:50", in the player's own time. */
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const weekly = (iso?: string | null) => `You can mint one card a week. Your next card can be minted ${iso ? `from ${when(iso)}` : 'in a few days'}.`
const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

/** card: what the card shows right now, or null while it's still loading. onNextMint: told when this wallet may mint
    its next card (one a week) while it has to wait, and null when it needn't (or nothing is known: not verified, off). */
export function CardMintPanel({ card, onNextMint }: { card: CardSnapshotInput | null; onNextMint?: (at: string | null) => void }) {
  const { activeAddress, activeWallet, isReady } = useWallet()
  const [info, setInfo] = useState<Info | null | undefined>(undefined)   // null: minting isn't on here
  const [unread, setUnread] = useState(false)                            // no answer, so that isn't known: the page offers to ask again
  const [asking, setAsking] = useState(0)

  // is card minting switched on here? Until it is, the page shows nothing about it. It is off where the service isn't there
  // (404, or a page instead of an answer); any other failure says nothing about it
  useEffect(() => {
    const task = new AbortController()
    fetch('/api/card-mint', { signal: task.signal, credentials: 'same-origin', cache: 'no-store' })
      .then(r => {
        if (r.status === 404 || (r.ok && !r.headers.get('content-type')?.includes('json'))) return null
        if (!r.ok) throw new Error('No answer.')
        return r.json()
      })
      .then(r => { if (!task.signal.aborted) setInfo(r ? { net: r.network === 'mainnet' ? 'mainnet' : 'testnet', feeMicro: Number.isInteger(r.feeMicro) ? r.feeMicro : 10_000, paused: r.paused === true } : null) })
      .catch(() => { if (!task.signal.aborted) setUnread(true) })
    return () => task.abort()
  }, [asking])

  if (info === undefined && (unread || asking)) return (
    <div className="panel pcard-mint">
      <header className="panel__head"><h2>Mint your card</h2></header>
      {unread ? <p className="small" role="alert">Minting couldn’t be checked just now. Anything already paid for is kept. <button type="button" className="link" onClick={() => { setUnread(false); setAsking(n => n + 1) }}>Try again</button></p>
        : <p className="small muted" role="status">Checking…</p>}
    </div>
  )
  if (!info) return null
  const address = isReady && activeWallet ? activeAddress : null
  // a fresh panel for each wallet, so nothing of one wallet's is ever shown under another
  return <WalletCardMint key={address ? `${activeWallet?.walletKey}:${address}` : 'visitor'} address={address} card={card} info={info} onNextMint={onNextMint} />
}

type NextMint = ((at: string | null) => void) | undefined
function WalletCardMint({ address, card, info, onNextMint }: { address: string | null; card: CardSnapshotInput | null; info: Info; onNextMint: NextMint }) {
  const { activeWallet, activeAccount, signData } = useWallet()
  const canSign = !!activeWallet?.canSignData
  const session = useWalletVerification(address, canSign ? signData : undefined, signingScheme(activeAccount?.emptySignature))
  const wallet = session.verified ? address : null
  const fee = (info.feeMicro / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })
  const T = info.net === 'testnet' ? 'TestNet ' : ''

  return (
    <div className="panel pcard-mint">
      <header className="panel__head"><h2>Mint your card</h2><span className="muted small">NFT{info.net === 'testnet' ? ' · TestNet' : ''}</span></header>
      <p className="small">Freeze your card as it stands today, stats, tier and badges, into a one-of-one Algorand NFT in your wallet. It keeps
        this moment for good: mint again after your next tier or best to collect another edition.</p>
      <p className="muted small">{fee} {T}ALGO a card{info.net === 'mainnet' ? ', which buys COZMC and burns it in the Bonfire' : ''}, plus network fees. One card a week per wallet.</p>
      {!wallet ? <WalletAccess address={address} canSign={canSign} state={session} words={WORDS} />
        : <Minting wallet={wallet} card={card} info={info} onSignedOut={session.invalidate} onNextMint={onNextMint} />}
    </div>
  )
}

function Minting({ wallet, card, info, onSignedOut, onNextMint }: { wallet: string; card: CardSnapshotInput | null; info: Info; onSignedOut: () => void; onNextMint: NextMint }) {
  const { activeAddress, signTransactions, algodClient } = useWallet()
  // the sign-out callback is a new function on every render: kept in a ref so it doesn't restart the list's loading
  const signedOut = useRef(onSignedOut)
  signedOut.current = onSignedOut
  const [mints, setMints] = useState<CardMint[] | null>(null)
  const [unread, setUnread] = useState(false)   // the list couldn't be read, so nothing is known: the page offers to ask again
  const [step, setStep] = useState<'' | 'start' | 'sign' | 'send' | 'check' | 'optin' | 'deliver'>('')
  const [note, setNote] = useState('')
  const [paused, setPaused] = useState(info.paused)
  const [nextMintAt, setNextMintAt] = useState<string | null>(null)   // one card a week: when the next may be minted
  const live = useRef<AbortController | null>(null)
  const turn = useRef(0)                                // this panel's last press (takeTurn)
  const asking = useRef(false)                          // the wallet has been asked and hasn't answered yet
  const receiving = useRef<CardMint | null>(null)       // the card that press is receiving, or null while it mints one
  const known = useRef(mints)
  known.current = mints
  const net = info.net
  const T = net === 'testnet' ? 'TestNet ' : ''
  const fee = (info.feeMicro / 1e6).toLocaleString('en-US', { maximumFractionDigits: 6 })

  /** stale: what is known here is out of date, so if there's no answer the page says so and offers to ask again. */
  const refresh = useCallback(async (stale = false) => {
    live.current?.abort()
    const task = new AbortController(); live.current = task
    setUnread(false)
    try {
      const r = await cardMints(wallet, task.signal)
      if (r.signedIn === false) { signedOut.current(); return }    // the session has ended: verify again
      setPaused(r.paused === true)
      setNextMintAt(typeof r.nextMintAt === 'string' ? r.nextMintAt : null)
      setMints(r.mints)
    } catch (error) {
      if (task.signal.aborted) return
      if (error instanceof AccountRequestError && error.status === 401) signedOut.current()
      else if (known.current && !stale) setMints([...known.current])   // what is known stays, and is asked after again (below)
      else setUnread(true)
    }
  }, [wallet])
  useEffect(() => { void refresh(); return () => live.current?.abort() }, [refresh])

  const put = (m: CardMint) => setMints(list => [...(list ?? []).filter(x => x.companionId !== m.companionId), m].sort((a, b) => a.serial - b.serial))
  // something on its way (a mint or a delivery): ask again every few seconds until the chain confirms it (after a minute
  // without news, less often)
  const moving = (mints ?? []).filter(m => m.status === 'submitted' || m.status === 'queued' || m.delivery?.status === 'sending')
  const looks = useRef(0)
  useEffect(() => { looks.current = 0 }, [moving.map(m => m.companionId + m.status).join()])
  useEffect(() => {
    if (!moving.length || step) return
    const timer = setTimeout(() => { looks.current++; void carryOn() }, looks.current < 15 ? 4000 : 20_000)
    return () => clearTimeout(timer)
  }, [mints, step, paused, refresh])

  /** A card still queued, or a transfer still on its way, was held up (the network didn't answer): looking at it never moves
      it on, asking for it again does. That is safe any number of times: the server never makes or sends a second one. */
  async function carryOn() {
    const held = paused ? [] : moving.filter(m => m.status !== 'submitted')
    let look = held.length < moving.length
    if (held.length) {
      live.current?.abort()
      const task = new AbortController(); live.current = task
      for (const m of held) {
        try { put(await (m.status === 'queued' ? mintCard(wallet, m.companionId, {}, task.signal) : deliverCard(wallet, m.companionId, task.signal))) }
        catch (error) {
          if (task.signal.aborted) return
          // the wallet has given the asset up meanwhile: it can accept it again
          if (code(error) === 'not_opted_in') put({ ...m, delivery: { status: 'awaiting_optin', txid: null } })
          else look = true
        }
      }
    }
    if (look) await refresh()
  }

  async function chain() {
    const algosdk = (await import('algosdk')).default
    return { algosdk, algod: net === 'mainnet' ? algodClient : new algosdk.Algodv2('', TESTNET_ALGOD, '') }
  }
  function mustBeVerifiedWallet() { if (activeAddress !== wallet) throw new Error('Connect the verified wallet to continue.') }

  /** Sign and send transactions on this panel's network; resolves once they are confirmed, with the id of the first one or of
      the fee payment among them (paid). That one is remembered before it is sent: if the answer is lost, it may have arrived. */
  async function signAndSend(algosdk: typeof algosdkType, algod: algosdkType.Algodv2, txns: algosdkType.Transaction[], paid?: Paid & { id: string }) {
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
      const { id, txid, lastValid } = paid
      const other = await oneTabAtATime(id, async () => {
        // paid for from another tab or device while the wallet was open? Then this payment isn't sent, and the other one counts
        const now = remembered(id) ? null : await mintCard(wallet, id, {}, new AbortController().signal)
        const before = remembered(id)?.txid ?? (now?.status === 'awaiting_fee' ? null : now?.feeTxid ?? txid)
        if (before) return before
        remember(id, { txid, lastValid })
        keepSigned(txid, signed)
        try { await algod.sendRawTransaction(signed).do() } catch (error) {
          if (refusedByNetwork(error)) forget(id, txid)           // turned down: nothing is on its way, and nothing was paid
          throw error
        }
        return null
      })
      if (other) return other
    }
    await algosdk.waitForConfirmation(algod, txns[txns.length - 1].txID(), 8)
    return paid?.txid ?? txns[0].txID()
  }

  async function payFee(id: string, f: StarprintFee) {
    mustBeVerifiedWallet()
    if (f.network !== net) throw new Error(OUT_OF_DATE)         // never on another network than the page speaks of
    const { algosdk, algod } = await chain()
    if (f.network === 'mainnet') {
      // the same buy-and-burn group as posting a score, with this card's note on the 0.01 ALGO payment
      const { buildCardFeeGroup } = await import('../lib/chain')
      const g = await buildCardFeeGroup(algod, wallet, f.note)
      return signAndSend(algosdk, algod, g.txns, { id, txid: g.payTxId, lastValid: Number(g.txns[0].lastValid) })
    }
    const sp = feeParams(await algod.getTransactionParams().do(), wallet)
    const txns = await fitQuantumFees(algod, [algosdk.makePaymentTxnWithSuggestedParamsFromObject({
      sender: wallet, receiver: f.receiver, amount: f.amountMicro, note: new TextEncoder().encode(f.note), suggestedParams: sp,
    })], sp)
    return signAndSend(algosdk, algod, txns, { id, txid: txns[0].txID(), lastValid: Number(txns[0].lastValid) })
  }

  /** A payment sent from this device that the server still can't find. It's forgotten (and the player may pay again) only
      when it can never confirm (neverArrives). Anything less keeps waiting: never charge twice. */
  async function letGoIfDead(id: string, paid: Paid) {
    const { algod } = await chain()
    if (paid.lastValid === Infinity) {
      // an earlier version kept it without its last round: nothing sent before now can confirm after the longest window
      const lastValid = Number((await algod.status().do()).lastRound) + LONGEST_WINDOW
      if (remembered(id)?.txid === paid.txid) remember(id, { ...paid, lastValid })
      return false
    }
    return await neverArrives(algod, net, paid) && oneTabAtATime(id, async () => forget(id, paid.txid))
  }

  /** Hand the server a confirmed fee payment; it may take the network a few seconds to show it. */
  async function claim(id: string, feeTxid: string) {
    setStep('check')
    for (let tries = 0; ; tries++) {
      try {
        const done = await mintCard(wallet, id, { feeTxid }, new AbortController().signal)
        remember(id, null); put(done); return done
      } catch (error) {
        if (code(error) === 'fee_invalid') forget(id, feeTxid)
        if (code(error) !== 'fee_pending' || tries >= 10) throw error
        if (!tries) await sendAgain((await chain()).algod, feeTxid)
        await sleep(3000)
      }
    }
  }

  async function receive(m: CardMint) {
    receiving.current = m
    mustBeVerifiedWallet()
    const { algosdk, algod } = await chain()
    let optedIn = false
    try { await algod.accountAssetInformation(wallet, m.assetId!).do(); optedIn = true } catch { /* not yet */ }
    if (!optedIn) {
      setStep('optin')
      const sp = feeParams(await algod.getTransactionParams().do(), wallet)
      await signAndSend(algosdk, algod, await fitQuantumFees(algod, [algosdk.makeAssetTransferTxnWithSuggestedParamsFromObject({ sender: wallet, receiver: wallet, assetIndex: m.assetId!, amount: 0, suggestedParams: sp })], sp))
    }
    setStep('deliver')
    for (let tries = 0; ; tries++) {
      try { put(await deliverCard(wallet, m.companionId, new AbortController().signal)); return } catch (error) {
        // the wallet has accepted it, as the page has just seen: the server's node may be a block or two behind
        if (code(error) !== 'not_opted_in' || tries >= 4) throw error
        await sleep(3000)
      }
    }
  }

  async function run(task: () => Promise<unknown>) {
    const mine = turn.current = takeTurn()
    asking.current = false
    receiving.current = null
    setNote('')
    try { await task() }
    catch (error) {
      if (turn.current !== mine) return                          // started again meanwhile: the later press says how it went
      if (code(error) === 'card_weekly') {
        // a card was minted since this page last looked (in another tab, say): it is shown too, as it may be waiting to be received
        await refresh(true)
        const next = nextOf(error)
        if (next) setNextMintAt(next)
      }
      if (error instanceof AccountRequestError && error.status === 401) { signedOut.current(); return }   // verify again
      setNote(reason(error, net))
    } finally { if (turn.current === mine) setStep('') }
  }

  const waiting = mints?.find(m => m.status === 'awaiting_fee')
  const mintNow = () => {
    // a card already waiting for its fee carries on, re-taken with today's stats; otherwise a new snapshot
    const id = waiting?.companionId ?? crypto.randomUUID()
    return run(async () => {
      if (!card) throw new Error('Your card is still loading.')
      setStep('start')
      const take = () => mintCard(wallet, id, { card }, new AbortController().signal)
      // paid for from this device: that is handed in below, also while the server offers nothing (the week isn't over, or it
      // can't look for a payment just now)
      let current = await take().catch(error => { if (waiting && remembered(id) && /^(card_weekly|fee_pending)$/.test(code(error) ?? '')) return waiting; throw error })
      put(current)
      // already paid: found on chain by the server (perhaps from another device), or sent from this one
      const mine = current.status === 'awaiting_fee' ? remembered(id) : null
      if (current.status === 'awaiting_fee' && current.feeFound) current = await claim(id, current.feeFound)
      else if (mine) {
        try { current = await claim(id, mine.txid) } catch (error) {
          // never landed and can't any more: pay again below; still in its window: wait for it, don't pay twice
          if (code(error) !== 'fee_pending' || !(await letGoIfDead(id, mine))) throw error
          current = await take(); put(current)
        }
      }
      if (current.status === 'awaiting_fee' && current.fee) current = await claim(id, await payFee(id, current.fee))
      if (current.status === 'confirmed' && current.assetId) await receive(current)
    })
  }

  /** The wallet has left a request unanswered for a minute: this starts over as after a reload, asking the server and the
      network first whether anything was paid. From here on the earlier request counts no more (takeTurn, in run). */
  const startAgain = () => {
    if (!asking.current) return                                  // it has just answered
    const m = receiving.current
    void (m ? run(() => receive(m)) : mintNow())
  }

  // a card whose fee is already paid (found by the server, or sent from here) always finishes; otherwise, after a paid mint,
  // wait out the week
  const [, tick] = useState(0)
  const resting = !!nextMintAt && new Date(nextMintAt).getTime() > Date.now() && !waiting?.feeFound && !(waiting && remembered(waiting.companionId))
  useEffect(() => {
    if (!resting || !nextMintAt) return
    const timer = setTimeout(() => tick(n => n + 1), Math.min(new Date(nextMintAt).getTime() - Date.now() + 1000, 2 ** 31 - 1))
    return () => clearTimeout(timer)
  }, [resting, nextMintAt])
  // the card itself shows the date too (src/tabs/Card.tsx); nothing once this wallet's panel is gone
  const tell = useRef(onNextMint)
  tell.current = onNextMint
  const shown = resting ? nextMintAt : null
  useEffect(() => { tell.current?.(shown) }, [shown])
  useEffect(() => () => tell.current?.(null), [])
  const busy = step !== '' || paused
  const labels = { start: 'Taking your card…', sign: 'Approve in your wallet…', send: 'Sending…', check: 'Minting…', optin: 'Approve receiving it in your wallet…', deliver: 'Sending it to your wallet…' }
  const minted = (mints ?? []).filter(m => m.status !== 'awaiting_fee')

  return (
    <>
      {mints === null && !unread && <p className="small muted" role="status">Checking your cards…</p>}
      {unread && <p className="small" role="alert">Your cards couldn’t be checked just now. Anything already paid for is kept. <button type="button" className="link" onClick={() => void refresh(true)}>Try again</button></p>}
      {minted.length > 0 && (
        <ul className="pcard-mint__list">
          {minted.map(m => {
            const delivered = m.delivery?.status === 'delivered'
            const asset = m.assetId ? (m.explorer ? <a className="link" href={m.explorer} target="_blank" rel="noreferrer">asset {m.assetId}</a> : `asset ${m.assetId}`) : null
            return (
              <li key={m.companionId}>
                <span><b>Player Card #{m.serial}</b> {asset}</span>
                {m.status !== 'confirmed' ? <em role="status">Minting…</em>
                  : delivered ? <em>In your wallet</em>
                  : m.delivery?.status === 'sending' ? <em role="status">On its way…</em>
                  : <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => void run(() => receive(m))}>Receive in my wallet</button>}
              </li>
            )
          })}
        </ul>
      )}
      {minted.some(m => m.status === 'confirmed' && m.delivery?.status !== 'delivered' && m.delivery?.status !== 'sending') && (
        <p className="muted small">Your wallet asks you to accept each card first. That holds back 0.1 {T}ALGO of your balance while you keep it, plus a {feeText(wallet)} network fee.</p>
      )}
      {net === 'testnet' && <p className="muted small">A TestNet rehearsal: TestNet assets have no value. Set your wallet to TestNet; TestNet ALGO is free from the <a className="link" href={TESTNET_FAUCET} target="_blank" rel="noreferrer">TestNet faucet</a>.</p>}
      {waiting?.feeFound && <p className="small" role="status">Your mint fee is already paid, so you won’t be charged again.</p>}
      <p className="small muted">On the NFT: everything this card shows. Tier, rank and burns come from the chain; badges, your streak and “this browser” bests from this browser.</p>
      <div className="row">
        <button type="button" className="btn btn--phos" disabled={busy || resting || !card || mints === null} onClick={() => void mintNow()}>
          {step ? labels[step as keyof typeof labels]
            : waiting?.feeFound ? 'Finish minting (already paid)'
            : resting ? `Next card from ${when(nextMintAt!)}`
            : `${minted.length ? 'Mint today’s card' : 'Mint my card'} for ${fee} ${T}ALGO`}
        </button>
      </div>
      <StartAgain className="small" waiting={step === 'sign'} again={startAgain}>Look for the request there, or start over: only the newest request counts, so you won’t be charged twice.</StartAgain>
      {resting && !note && <p className="small muted" role="status">{weekly(nextMintAt)}</p>}
      {!card && mints !== null && <p className="small muted" role="status">Reading your card from the chain…</p>}
      {paused && <p className="small" role="status">{REASONS.paused}</p>}
      {note && <p className="small" role="alert">{note}</p>}
    </>
  )
}
