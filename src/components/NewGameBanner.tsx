/* ============================================================
   THE NEW-GAME BANNER on Home, right under the welcome: Reaper Relics:
   The Eclipse Gate, which joins the daily prizes on Monday 21 Dec 2026.
   (Before it: Infinity Maze, until 14 Dec.) It shows until NEW_GAME.until
   (UTC) and then disappears by itself, with no deploy needed. A visitor
   can close it; that's remembered in their browser only, for this game.
   ============================================================ */
import { useState, type ReactNode } from 'react'
import { DAILY_PRIZES } from '../config'
import { fmt } from '../lib/format'
import { utcDay, DAY_MS } from '../lib/daily'
import { featuredGame } from '../lib/dailyPrize'
import { Icon } from './Pixel'
import { useTick, weekday } from './DailyPrize'

export const NEW_GAME: {
  id: string; title: string; subtitle?: string
  /** its cover, and the file's own size in pixels (tests/new-game-banner.test.ts checks it) */
  art: string; artWidth: number; artHeight: number
  /** the part of the cover to keep when its box is narrower than the cover (tablets) */
  artPosition: string
  /** the banner is gone from this moment on */
  until: string
  lead: ReactNode
} = {
  id: 'reapers-relics',
  title: 'Reaper Relics',
  subtitle: 'The Eclipse Gate',
  art: '/assets/reapers-relics/cover.webp', artWidth: 1024, artHeight: 768,
  artPosition: 'left center',       // the cover's title is on the left; the reaper's cape on the right can go
  until: '2026-12-31T00:00:00Z',    // 10 days after its first prize day (Mon 21 Dec)
  lead: <>Tap free relics into the tray and match them before it fills. Clear the board and the next level is dealt, each one harder, on the climb to the <b>Eclipse Gate</b>.</>,
}
const DISMISS_KEY = `cozmc-banner-${NEW_GAME.id}`
/** The first day this game is a prize game: the dated rotation update that adds it. */
const added = DAILY_PRIZES.rotationUpdates.find(u => u.rotation.includes(NEW_GAME.id))
const FIRST_PRIZE_DAY = added ? Math.floor(Date.parse(`${added.start}T00:00:00Z`) / DAY_MS) : 0

const dismissed = () => { try { return localStorage.getItem(DISMISS_KEY) === '1' } catch { return false } }

/** The next UTC day (today included) on which this game is the prize game, within a week. */
function nextPrizeDay(today: number) {
  for (let d = today; d < today + 8; d++) if (featuredGame(d).id === NEW_GAME.id) return d
  return null
}

export function NewGameBanner() {
  useTick(60_000)
  const [closed, setClosed] = useState(dismissed)
  if (closed || Date.now() >= Date.parse(NEW_GAME.until)) return null

  const today = utcDay(), prizeDay = nextPrizeDay(today)
  const prizes = DAILY_PRIZES.prizes.map(fmt).join(' / ')
  const status = prizeDay === today
    ? <><b>Today’s prize game!</b> Top three on today’s Daily board win {prizes} COZMC.</>
    : prizeDay != null
      ? <>{today < FIRST_PRIZE_DAY ? 'Joins the daily prizes' : 'Next prize day'} <b>{weekday(prizeDay)}</b> at 00:00 UTC: {prizes} COZMC for the top three.</>
      : <>Now in the daily prize rotation: {prizes} COZMC for the top three.</>
  const close = () => { try { localStorage.setItem(DISMISS_KEY, '1') } catch { /* private mode: closes for this visit */ } setClosed(true) }

  return (
    <section className="ngb" aria-labelledby="ngb-h">
      <a className="ngb__art" href={`#/arcade/${NEW_GAME.id}`} tabIndex={-1} aria-hidden="true">
        <img src={NEW_GAME.art} alt="" width={NEW_GAME.artWidth} height={NEW_GAME.artHeight} decoding="async" style={{ objectPosition: NEW_GAME.artPosition }} />
      </a>
      <div className="ngb__copy">
        <p className="ngb__kicker"><span className="ngb__new">New</span> in the Arcade</p>
        <h2 id="ngb-h" className="ngb__title">{NEW_GAME.title}</h2>
        {NEW_GAME.subtitle && <p className="ngb__sub">{NEW_GAME.subtitle}</p>}
        <p className="ngb__lead">{NEW_GAME.lead}</p>
        <p className="ngb__prize"><Icon name="trophy" size={12} /> <span>{status}</span></p>
        <div className="ngb__cta">
          <a className="btn btn--phos" href={`#/arcade/${NEW_GAME.id}`}><Icon name="play" size={10} /> Play free</a>
          <a className="btn btn--gold" href={`#/arcade/${NEW_GAME.id}/daily`}>Daily Challenge</a>
        </div>
      </div>
      <button className="ngb__close" onClick={close} aria-label={`Hide the ${NEW_GAME.title} banner`}>×</button>
    </section>
  )
}
