/* ============================================================
   THE MILESTONE ANNOUNCEMENT, on Home (under the welcome) and on the Bonfire page: the community reached a burn goal
   (BURN_MILESTONES in config.ts; 10M COZMC on Dec 19, 2026). It shows while the milestone is celebrated
   (`celebrateUntil`) and then goes away by itself, with no deploy needed. A visitor can close it; that's remembered
   in their browser only. The fire strip across every page and the ticker celebrate it for the same time.
   ============================================================ */
import { useState } from 'react'
import { BURN_GOAL } from '../config'
import { useChain } from '../lib/data'
import { fmt } from '../lib/format'
import { reachedOn, useCelebration } from '../lib/milestones'
import { milestoneShare } from '../lib/sharePayloads'
import { GoalMeter } from './Burn'
import { Flame, Icon } from './Pixel'
import { ShareBtn } from './Share'

const closedKey = (amount: number) => `cozmc-milestone-${amount}`
const wasClosed = (amount: number) => { try { return localStorage.getItem(closedKey(amount)) === '1' } catch { return false } }
/** 10000000 → "10 million" */
const inWords = (n: number) => (n % 1_000_000 === 0 ? `${fmt(n / 1_000_000)} million` : fmt(n))

export function BurnMilestoneBanner({ onBurn, where }: { onBurn: () => void; where: 'home' | 'bonfire' }) {
  const m = useCelebration()
  const { burned } = useChain()
  const [closed, setClosed] = useState<number | null>(() => (m && wasClosed(m.amount) ? m.amount : null))
  if (!m || closed === m.amount) return null
  const close = () => { try { localStorage.setItem(closedKey(m.amount), '1') } catch { /* private mode: closes for this visit */ } setClosed(m.amount) }
  const id = `ms-${where}-h`

  return (
    <section className={`ms${m.art ? ' ms--art' : ''}`} aria-labelledby={id}>
      <span className="ms__embers" aria-hidden="true">{Array.from({ length: 22 }, (_, i) => <i key={i} style={{ ['--i' as string]: i }} />)}</span>
      {m.art && <div className="ms__art"><img src={m.art.src} alt={m.art.alt} width={m.art.width} height={m.art.height} decoding="async" /></div>}
      {/* no graphic: a big flickering Bonfire flame fills the space beside the copy on wide screens */}
      {!m.art && <span className="ms__fire" aria-hidden="true"><Flame size={216} /></span>}
      <div className="ms__copy">
        <p className="ms__kicker"><span className="ms__badge"><Flame size={12} /> Milestone</span> {reachedOn(m)}</p>
        <h2 id={id} className="ms__title"><span className="ms__num">{fmt(m.amount)}</span> <span className="ms__unit">COZMC burned together</span></h2>
        <p className="ms__lead">The community has burned {inWords(m.amount)} COZMC in the Bonfire, and every one of them is gone for good. Thank you to everyone who burned, posted a score or left a wish.</p>
        {m.unlocked && <p className="ms__unlock"><Icon name="arcade" size={12} /> <span><b>The community unlocked {m.unlocked}.</b>{m.note && <> {m.note}</>}</span></p>}
        {/* the next goal: the Bonfire's live total (never less than the milestone, which it already passed) */}
        <div className="ms__next"><GoalMeter burned={Math.max(m.amount, burned.data ?? 0)} full history={false} /></div>
        <div className="ms__cta">
          <button className="btn btn--fire" onClick={onBurn}><Flame size={14} /> Burn COZMC</button>
          {where === 'home' && <a className="btn btn--ghost" href="#/community/bonfire">See the Bonfire</a>}
          <ShareBtn make={() => milestoneShare({ amount: m.amount, next: BURN_GOAL.amount })} label="Share the news" className="btn btn--ghost" />
        </div>
      </div>
      <button className="ms__close" onClick={close} aria-label={`Hide the ${inWords(m.amount)} COZMC announcement`}>×</button>
    </section>
  )
}
