/* ============================================================
   THE NEW-GAME BANNER on Home, right under the welcome: Infinity Maze's launch.
   It shows until NEW_GAME.until (UTC) and then disappears by itself,
   with no deploy needed. A visitor can close it; that's remembered
   in their browser only.
   ============================================================ */
import { useState } from 'react'
import { DAILY_PRIZES } from '../config'
import { fmt } from '../lib/format'
import { utcDay, DAY_MS } from '../lib/daily'
import { featuredGame } from '../lib/dailyPrize'
import { Icon } from './Pixel'
import { useTick, weekday } from './DailyPrize'

export const NEW_GAME = {
  id: 'stardust-run',
  title: 'Infinity Maze',
  art: '/assets/stardust-run/cover.webp',
  /** the banner is gone from this moment on (10 days after its first prize day) */
  until: '2026-12-14T00:00:00Z',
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
        <img src={NEW_GAME.art} alt="" width={768} height={512} decoding="async" />
      </a>
      <div className="ngb__copy">
        <p className="ngb__kicker"><span className="ngb__new">New</span> in the Arcade</p>
        <h2 id="ngb-h" className="ngb__title">{NEW_GAME.title}</h2>
        <p className="ngb__lead">Gather the stars. Grab a gold orb to go <b>Supernova</b> and turn the chase on the voidlings. Three lives, three minutes.</p>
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
