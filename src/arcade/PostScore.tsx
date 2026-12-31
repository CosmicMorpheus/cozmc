/* Posting a finished run to the public, on-chain board: optional, and the only paid step in the Arcade.
   "Post score" builds the group and gets a Pact quote. A review then shows the account and network, what
   becomes public and every cost, before the wallet is asked anything. A quote is good for a minute; an old
   one, or a different account, needs a fresh review. One approval asks the wallet once. The group itself,
   its fees and the signing rules are buildScoreGroup's and signSendConfirm's (src/lib/chain.ts), unchanged. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import type { ArcadeGame } from './types'
import type { RankProjection } from '../lib/boards'
import { sfx } from './sfx'
import { buildScoreGroup, signSendConfirm } from '../lib/chain'
import { friendlyError, refusedByNetwork } from '../lib/errors'
import { fmt, short } from '../lib/format'
import { dailyNo } from '../lib/daily'
import { unlock } from '../lib/profile'
import { Modal } from '../components/ui'
import { EXPLORER_TX, SCORE_FEE_ALGO } from '../config'
import { atLeast, OPT_IN_HOLD, postCosts } from '../lib/postCost'

/** How long a quote stays good before it has to be fetched again. */
export const REVIEW_MS = 60_000

export interface Run { score: number; ms: number; day: number | null }
type Group = Awaited<ReturnType<typeof buildScoreGroup>>
interface Review { group: Group; owner: string; expires: number }
type Flow =
  | { step: 'idle'; error?: string }
  | { step: 'prep' }
  | { step: 'review'; review: Review; expired?: boolean }
  | { step: 'sign' | 'send' | 'unknown'; review: Review }
  | { step: 'done'; review: Review }

export function PostScore({ game, run, rank, where, fine, prize, reward, onPosted }: {
  game: Pick<ArcadeGame, 'id' | 'title'>
  run: Run
  rank: RankProjection | undefined
  /** "the board" or "today’s daily board" */
  where: string
  /** Said under the Post button: what the post enters. */
  fine: ReactNode
  /** Said in the review: whether this post counts for today's prize. */
  prize: string
  /** Added to the confirmation: the prize board or giveaway ticket. */
  reward: ReactNode
  onPosted: (owner: string, txid: string) => void
}) {
  const { activeAddress, algodClient, signTransactions } = useWallet()
  const [flow, setFlow] = useState<Flow>({ step: 'idle' })
  const request = useRef(0)
  const busy = useRef(false)
  const postButton = useRef<HTMLButtonElement>(null)
  const result = useRef<HTMLParagraphElement>(null)
  const focusPost = useRef(false)
  const posted = useRef(onPosted)
  posted.current = onPosted
  const current = useRef(flow)
  current.current = flow
  const [hidden, setHidden] = useState(false)

  const back = useCallback((error?: string) => {
    request.current++
    busy.current = false
    focusPost.current = true
    setFlow({ step: 'idle', error })
  }, [])

  // a quote is only good for a minute
  useEffect(() => {
    if (flow.step !== 'review' || flow.expired) return
    const { review } = flow
    const timer = setTimeout(() => setFlow(f => f.step === 'review' && f.review === review ? { ...f, expired: true } : f),
      Math.max(0, review.expires - Date.now()))
    return () => clearTimeout(timer)
  }, [flow])

  // a review belongs to the account it was built for
  useEffect(() => {
    if ((flow.step === 'review' || flow.step === 'sign') && flow.review.owner !== activeAddress)
      back('Your wallet switched accounts. Post again to review it for this account.')
  }, [activeAddress, flow, back])

  // closing the page or starting a new run drops a review that hasn't been signed
  useEffect(() => () => { request.current++ }, [])

  // after the dialog has handed focus back (its cleanup runs first), put it where the next step is
  useEffect(() => {
    if (flow.step === 'idle' && focusPost.current) postButton.current?.focus()
    if (flow.step === 'done' || flow.step === 'unknown') result.current?.focus()
    focusPost.current = false
    if (flow.step !== 'send') setHidden(false)
  }, [flow.step])

  async function prepare() {
    if (busy.current || !activeAddress) return
    busy.current = true
    const id = ++request.current
    setFlow({ step: 'prep' })
    try {
      const group = await buildScoreGroup(algodClient, activeAddress, game.id, run.score, run.ms, run.day ?? undefined)
      if (id !== request.current) return
      busy.current = false
      setFlow({ step: 'review', review: { group, owner: activeAddress, expires: Date.now() + REVIEW_MS } })
    } catch (e) {
      if (id === request.current) back(friendlyError(e, {
        cancelled: 'Couldn’t get a price from Pact. Nothing was posted or spent.',
        lowAlgo: `This wallet needs more ALGO free to post: ${SCORE_FEE_ALGO} plus network fees.`, max: 220,
      }))
    }
  }

  async function approve() {
    if (busy.current || flow.step !== 'review') return
    const { review } = flow
    if (flow.expired || Date.now() >= review.expires) { setFlow({ ...flow, expired: true }); return }
    if (review.owner !== activeAddress) { back('Your wallet switched accounts. Post again to review it for this account.'); return }
    busy.current = true
    const id = ++request.current
    const g = review.group
    const costs = postCosts(g)
    let sent = false
    setFlow({ step: 'sign', review })
    try {
      await signSendConfirm(algodClient, async txns => {
        const signed = await signTransactions(txns)
        if (id !== request.current) throw new Error('Score review closed.')   // closed or replaced while the wallet was open: send nothing
        return signed
      }, g.txns, () => {
        // every signature is there and the quantum fee check passed: from here the group goes to the network
        sent = true
        setFlow({ step: 'send', review })
      })
      // The transaction is confirmed. The board may take longer to update.
      unlock('posted'); unlock('burner')
      posted.current(review.owner, g.scoreTxId)
      if (id !== request.current) return
      sfx.level()
      setFlow({ step: 'done', review })
    } catch (e) {
      if (id !== request.current) return
      if (sent && !refusedByNetwork(e)) { busy.current = false; setFlow({ step: 'unknown', review }); return }
      back(friendlyError(e, sent
        ? { cancelled: 'The network refused the post. Nothing was posted or spent.',
            lowAlgo: `The network refused the post: this wallet needs ${costs.needed} ALGO free. Nothing was posted or spent.`,
            prefix: 'The network refused the post. Nothing was posted or spent. ', max: 220 }
        : { cancelled: 'You cancelled in your wallet. Nothing was posted or spent.',
            lowAlgo: `This wallet needs ${costs.needed} ALGO free to post. Nothing was posted or spent.`, max: 220 }))
    }
  }

  // Closing the review before the wallet has signed cancels it. After that the post is on its way:
  // closing only hides the dialog, and the result shows on the game screen.
  const close = useCallback(() => {
    const step = current.current.step
    if (step === 'review' || step === 'sign') back()
    else if (step === 'send') setHidden(true)
  }, [back])

  const review = 'review' in flow ? flow.review : null
  const open = flow.step === 'review' || flow.step === 'sign' || (flow.step === 'send' && !hidden)
  const costs = review ? postCosts(review.group) : null
  const runName = `${game.title} · ${fmt(run.score)} · ${run.day != null ? `Daily #${dailyNo(run.day)}` : 'Free play'}`

  const preview = !rank ? 'Rank unavailable.' : rank.best
    ? `Your best, ${fmt(rank.best.score)}, stays #${rank.rank} on ${where}.`
    : `Projected #${rank.rank} on ${where}.`
  // A rank belongs to the posting wallet's best row, which could be an older run.
  const standing = rank?.best && rank.best.player === review?.owner
    ? rank.best.txid === review.group.scoreTxId
      ? `You’re #${rank.rank} on ${where}.`
      : `Your best of ${fmt(rank.best.score)} is #${rank.rank} on ${where}.`
    : 'Check the board for your rank.'

  return <>
    {flow.step === 'done' ? (
      <p className="state state--ok" ref={result} tabIndex={-1} role="status">Posted. {standing} Your post burned {flow.review.group.optIn ? 'at least ' : ''}{atLeast(flow.review.group.burn)} COZMC{reward}. <a href={EXPLORER_TX(flow.review.group.scoreTxId)} target="_blank" rel="noopener">View ↗</a></p>
    ) : flow.step === 'unknown' ? (
      <>
        <p className="state state--err" ref={result} tabIndex={-1} role="alert">Confirmation unavailable. Check <a href={EXPLORER_TX(flow.review.group.scoreTxId)} target="_blank" rel="noopener">the post on Algorand ↗</a> before you post this run again.</p>
        <button type="button" className="btn btn--sm btn--ghost" onClick={prepare}>Post again</button>
      </>
    ) : flow.step === 'prep' ? <p className="state state--load" role="status"><span className="blink">▮</span> Getting a price from Pact…</p>
      : flow.step === 'review' ? <p className="state state--load" role="status">Check the review to post.</p>
      : flow.step === 'sign' ? <p className="state state--load" role="status"><span className="blink">▮</span> Approve in your wallet…</p>
      : flow.step === 'send' ? <p className="state state--load" role="status"><span className="blink">▮</span> Buying, burning and posting…</p>
      : (
        <>
          <button ref={postButton} className="btn btn--fire" onClick={prepare}>Post score · {SCORE_FEE_ALGO} ALGO</button>
          <p className="screen__fine">{preview} Your {SCORE_FEE_ALGO} ALGO buys COZMC on Pact and burns it in the Bonfire, in one signature you review first.{fine}</p>
          {flow.step === 'idle' && flow.error && <p className="state state--err" role="alert">{flow.error}</p>}
        </>
      )}
    <Modal open={open} onClose={close} labelledBy="post-review-title" className="modal__box--post">
      {review && costs && <>
        <h2 id="post-review-title" className="modal__title" tabIndex={-1} data-autofocus>Review score post</h2>
        <p className="modal__lede">Playing stays free, and your best is already saved in this browser. Posting puts this run on the public board: your {SCORE_FEE_ALGO} ALGO buys COZMC on Pact and burns it in the Bonfire, in one signature.</p>
        <dl className="receipt post-receipt">
          <div><dt>Account</dt><dd>Algorand MainNet · <span title={review.owner}>{short(review.owner, 6)}</span></dd></div>
          <div><dt>Run</dt><dd>{runName}</dd></div>
          <div><dt>Post payment</dt><dd>{SCORE_FEE_ALGO} ALGO, not refundable</dd></div>
          <div><dt>Pact quote now</dt><dd>≈ {fmt(review.group.quoted)} COZMC</dd></div>
          <div><dt>{review.group.optIn ? 'Burns all it buys, at least' : 'Burns'}</dt><dd>{atLeast(review.group.burn)} COZMC</dd></div>
          <div><dt>Network fees</dt><dd>{costs.fees} ALGO</dd></div>
          {review.group.optIn && <div><dt>Held while it runs</dt><dd>{OPT_IN_HOLD} ALGO, released in the same step</dd></div>}
          <div className="post-receipt__total"><dt>Total cost</dt><dd>{costs.total} ALGO</dd></div>
          <div><dt>Free ALGO needed</dt><dd>{costs.needed} ALGO</dd></div>
        </dl>
        <p className="small muted">{review.group.optIn
          ? 'This wallet doesn’t hold COZMC, so the post adds it, burns everything it buys and removes it again.'
          : `The swap is guaranteed to buy at least ${atLeast(review.group.burn)} COZMC, and exactly that is burned. If it buys more, the rest stays in your wallet.`}</p>
        <p className="small">Public on Algorand for good: this account, the game, the score, the run time{run.day != null ? ', the daily number' : ''} and the burn.</p>
        <p className="small">{preview} {rank && !rank.best && 'Earlier posts win ties. '}{prize}</p>
        {flow.step === 'review' && flow.expired && <p className="state state--err" role="alert">This quote is more than a minute old. Get a new one before you approve.</p>}
        <div className="row post-review__actions">
          <button type="button" className="btn btn--ghost" onClick={close} disabled={flow.step === 'send'}>Cancel</button>
          {flow.step === 'review' && flow.expired
            ? <button type="button" className="btn btn--phos" onClick={prepare}>Get a new quote</button>
            : <button type="button" className="btn btn--fire" onClick={approve} disabled={flow.step !== 'review'}>
                {flow.step === 'sign' ? 'Approve in your wallet…' : flow.step === 'send' ? 'Posting…' : `Approve in wallet · ${costs.total} ALGO`}</button>}
        </div>
        {flow.step === 'sign' && <p className="small muted" role="status">Your wallet shows the whole transaction. Nothing is sent until you approve it there.</p>}
        {flow.step === 'send' && <p className="small muted" role="status">Sent. Waiting for Algorand to confirm. You can close this; the result shows on the game screen.</p>}
      </>}
    </Modal>
  </>
}
