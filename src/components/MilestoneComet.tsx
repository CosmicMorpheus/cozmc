/* ============================================================
   THE MILESTONE BANNER: the fire strip at the top of every page while the community celebrates a burn goal it
   reached (BURN_MILESTONES in config.ts: 10M COZMC on Dec 19, 2026, for seven days).
   Once per visit it plays a five-second scene inside the strip, never bigger than it: the amount burned, a comet
   that smashes it, the pieces coming back together as the next goal (BURN_GOAL). Then it holds the banner: the
   celebration on the left, the next goal in the middle (a link to the Bonfire), the Discord invite on the right.
   With reduced motion, and after the first time in a visit, the banner shows at once; a click or keyboard focus
   on it skips the scene. Its layers (the numbers, the labels, the comet, the Discord button) all come from
   config, so the next milestone plays the same scene: add it to BURN_MILESTONES and move BURN_GOAL on.
   ============================================================ */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { BURN_GOAL, SOCIAL } from '../config'
import { compact, fmt } from '../lib/format'
import type { BurnMilestone } from '../lib/milestones'
import { SocialIcon } from './Community'

/** the scene's length; styles.css times each layer within it */
const SCENE_MS = 5400
/** where the comet first shows, from the strip's top left (the same as the start of mc-fly in styles.css) */
const FROM = { x: 14, y: 12 }
/** hairline cracks from the point of impact (the middle of the number) out across the digits */
const CRACKS = ['50,20 45,15 41,17 35,9 29,11 22,4', '50,20 56,14 60,16 66,7 73,10 80,3', '50,20 44,25 39,23 32,31 25,29 17,36',
  '50,20 55,26 61,24 68,32 75,30 84,37', '50,20 47,12 49,6', '50,20 52,29 50,35']

const playedKey = (amount: number) => `cozmc-milestone-scene-${amount}`
const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches
const played = (amount: number) => { try { return sessionStorage.getItem(playedKey(amount)) === '1' } catch { return false } }

/** which way each half of a shattered character flies: along the strip, a little up (the top half) or down, turning */
const shard = (i: number, half: number) => ({
  ['--dx' as string]: `${(((i * 37 + half * 23) % 13) - 6) * 8}px`,
  ['--dy' as string]: `${(half ? 1 : -1) * (5 + ((i * 29 + half * 11) % 4) * 2)}px`,
  ['--rot' as string]: `${(((i * 53 + half * 31) % 11) - 5) * 13}deg`,
}) as CSSProperties

/** the middle of an element inside `root`, where the layout puts it (the scene's transforms don't count) */
function middle(el: HTMLElement, root: HTMLElement) {
  let x = el.offsetWidth / 2, y = el.offsetHeight / 2
  for (let e: HTMLElement | null = el; e && e !== root; e = e.offsetParent as HTMLElement | null) { x += e.offsetLeft; y += e.offsetTop }
  return { x, y }
}

/** the new goal's figure, a character at a time; an ember traces the last one */
const figure = (s: string) => [...s].map((c, i) => (
  <span key={i} className="mc__g" style={{ ['--i' as string]: i }}>{c}{i === s.length - 1 && <i className="mc__orbit"><i /></i>}</span>
))

function Rock() {
  return (
    <svg className="mc__rock" viewBox="-12 -12 24 24" width="30" height="30">
      <defs>
        <radialGradient id="mc-rock-fill" cx="65%" cy="35%" r="75%">
          <stop offset="0" stopColor="#ecd8bb" /><stop offset=".35" stopColor="#9c8267" /><stop offset=".75" stopColor="#4a3a2c" /><stop offset="1" stopColor="#1f1812" />
        </radialGradient>
      </defs>
      <path d="M1-10.5 6.5-8.5 10-4 10.5 1.5 8 7 3 10-2.5 10.5-7.5 7.5-10.5 2-9.5-4-6-8.5z" fill="url(#mc-rock-fill)" />
      <circle cx="-3" cy="2.5" r="2.2" fill="#3a2d22" /><circle cx="3.5" cy="-3" r="1.4" fill="#5a4635" /><circle cx="2" cy="5.5" r="1.1" fill="#3a2d22" />
    </svg>
  )
}

export function MilestoneComet({ m }: { m: BurnMilestone }) {
  const next = BURN_GOAL.amount
  const [scene, setScene] = useState<'off' | 'wait' | 'on'>(() =>
    reduceMotion() || played(m.amount) ? 'off' : typeof document !== 'undefined' && document.hidden ? 'wait' : 'on')
  const strip = useRef<HTMLDivElement>(null)

  // a page opened in the background plays it once it's on screen
  useEffect(() => {
    if (scene !== 'wait') return
    const show = () => { if (!document.hidden) setScene('on') }
    document.addEventListener('visibilitychange', show)
    return () => document.removeEventListener('visibilitychange', show)
  }, [scene])
  // once per visit; the banner stays when the scene ends
  useEffect(() => {
    if (scene !== 'on') return
    try { sessionStorage.setItem(playedKey(m.amount), '1') } catch { /* storage off: it may play again on the next page load */ }
    const t = setTimeout(() => setScene('off'), SCENE_MS)
    return () => clearTimeout(t)
  }, [scene, m.amount])
  // aim before the first frame (and again once the font is in): the old number sits where the new goal will be, the
  // comet flies from the strip's left end into its middle, the pieces sweep back there and the new figure comes out
  useLayoutEffect(() => {
    if (scene !== 'on') return
    const aim = () => {
      const root = strip.current, goal = root?.querySelector<HTMLElement>('.mc__goal'), old = root?.querySelector<HTMLElement>('.mc__old-num')
      if (!root || !goal || !old) return
      root.style.setProperty('--ix', `${middle(goal, root).x}px`)
      const hit = middle(old, root)
      root.style.setProperty('--iy', `${hit.y}px`)
      root.style.setProperty('--ang', `${Math.atan2(hit.y - FROM.y, hit.x - FROM.x)}rad`)
      for (const el of root.querySelectorAll<HTMLElement>('.mc__ch, .mc__g')) {
        if (!el.offsetWidth) continue      // the long or short figure this screen doesn't show
        const p = middle(el, root)
        el.style.setProperty('--cx', `${hit.x - p.x}px`)
        el.style.setProperty('--cy', `${hit.y - p.y}px`)
      }
    }
    aim()
    document.fonts?.ready.then(aim)
  }, [scene])

  const skip = () => { if (scene !== 'off') setScene('off') }
  return (
    <div ref={strip} className={`burnbar burnbar--comet${scene === 'on' ? ' is-playing' : ''}`} role="region" aria-label="COZMC burn milestone"
      onClickCapture={skip} onFocusCapture={skip}>
      {scene === 'on' && (
        <div className="mc__scene" aria-hidden="true">
          <div className="mc__old">
            <span className="mc__old-num">
              {[...fmt(m.amount)].map((c, i) => (
                <span key={i} className="mc__ch" style={{ ['--i' as string]: i }}>
                  <span className="mc__whole">{c}</span>
                  <span className="mc__shard" style={shard(i, 0)}>{c}</span>
                  <span className="mc__shard mc__shard--b" style={shard(i, 1)}>{c}</span>
                </span>
              ))}
              <svg className="mc__cracks" viewBox="0 0 100 40" preserveAspectRatio="none">{CRACKS.map(p => <polyline key={p} points={p} pathLength={100} />)}</svg>
            </span>
            <span className="mc__old-cap">COZMC burned</span>
          </div>
          <span className="mc__flash" />
          <span className="mc__comet"><span className="mc__trail" /><span className="mc__spark" /><Rock /></span>
        </div>
      )}
      <div className="wrap mc">
        <p className="mc__left"><b>Community goal reached!</b> <span className="mc__we">Together we burned {compact(m.amount)}<span className="mc__we-unit"> COZMC</span>.</span></p>
        <a className="mc__goal" href="#/community/bonfire">
          <span className="mc__label">Next goal</span>
          <span className="mc__new" aria-hidden="true">
            <span className="mc__num mc__num--full">{figure(fmt(next))}</span>
            <span className="mc__num mc__num--short">{figure(compact(next))}</span>
            <span className="mc__unit">COZMC</span>
          </span>
          <span className="sr-only">: {fmt(next)} COZMC. Visit the Bonfire</span>
        </a>
        <a className="btn btn--sm mc__discord" href={SOCIAL.discord} target="_blank" rel="noopener">
          <SocialIcon name="discord" size={16} />
          <span className="mc__d-long">See what’s next on Discord</span><span className="mc__d-mid" aria-hidden="true">What’s next</span>
          <span aria-hidden="true">→</span>
        </a>
      </div>
    </div>
  )
}
