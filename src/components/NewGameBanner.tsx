/* ============================================================
   THE NEW-GAME BANNERS on Home, right under the welcome, one per launch:
     Nightshift Salvage: The Scrap Belt, live since 25 Dec 2026 (outside the prizes for now);
     Reaper Relics: The Eclipse Gate, which joins the daily prizes on Monday 21 Dec 2026
       (before it: Infinity Maze, until 14 Dec);
     Adrift, the word rescue, rebuilt on 20 Dec 2026 with Rescue Run (free, outside the prizes).
   Each shows until its `until` (UTC) and then disappears by itself, with no deploy needed.
   A visitor can close one; that's remembered in their browser only, for that game.
   ============================================================ */
import { useState, type ReactNode } from 'react'
import { DAILY_PRIZES } from '../config'
import { fmt } from '../lib/format'
import { utcDay, DAY_MS } from '../lib/daily'
import { featuredGame } from '../lib/dailyPrize'
import { Icon } from './Pixel'
import { useTick, weekday } from './DailyPrize'

export interface Launch {
  id: string; title: string; subtitle?: string
  /** its cover, and the file's own size in pixels (tests/new-game-banner.test.ts checks it) */
  art: string; artWidth: number; artHeight: number
  /** the part of the cover to keep when its box is narrower than the cover (tablets) */
  artPosition: string
  /** the banner is gone from this moment on */
  until: string
  lead: ReactNode
  /** where the picture and the first button go */
  href: string
  /** a prize game: the banner says when it's next the prize game. Otherwise `note` says what it is instead. */
  prize: boolean
  note?: ReactNode
  /** the second button */
  second: { label: string; href: string }
  /** art on the right (for a second banner under the first) */
  flip?: boolean
}

export const NEW_GAMES: Launch[] = [
  {
    id: 'nightshift-salvage',
    title: 'Nightshift Salvage',
    subtitle: 'The Scrap Belt',
    art: '/assets/nightshift-salvage/cover.webp', artWidth: 1280, artHeight: 960,
    artPosition: 'left center',       // the title and the tug are on the left; the satellite's far panel can go
    until: '2027-01-15T00:00:00Z',    // three weeks after it went live (25 Dec)
    lead: <>Fly a salvage tug through a belt of wreckage. Latch three dead satellites, tow each one through its recycler ring, and clear the lane before the <b>last ferry</b> leaves.</>,
    href: '#/arcade/nightshift-salvage', prize: false,
    note: <><b>Free to play, no wallet needed.</b> Climb 20 levels in Free Play, or fly the same route as everyone else in the Daily Challenge. It isn’t a prize game yet.</>,
    second: { label: 'Daily Challenge', href: '#/arcade/nightshift-salvage/daily' },
  },
  {
    id: 'adrift',
    title: 'Adrift',
    subtitle: 'The word rescue',
    art: '/assets/adrift/cover.webp', artWidth: 1280, artHeight: 960,
    artPosition: 'right center',      // the explorer is on the right; the ship on the left can go
    until: '2027-01-11T00:00:00Z',    // three weeks after the rebuild went live (20 Dec)
    lead: <>A COZMC explorer is adrift in sector 07. Find the word before the tether snaps: one shared word a day, or a <b>Rescue Run</b> of five explorers against the clock.</>,
    href: '#/arcade/adrift', prize: false,
    note: <><b>Free and just for fun.</b> No wallet, no prizes: beat your own best and keep your daily streak going.</>,
    second: { label: 'Rescue Run', href: '#/arcade/adrift/run' },
    flip: true,
  },
  {
    id: 'reapers-relics',
    title: 'Reaper Relics',
    subtitle: 'The Eclipse Gate',
    art: '/assets/reapers-relics/cover.webp', artWidth: 1024, artHeight: 768,
    artPosition: 'left center',       // the cover's title is on the left; the reaper's cape on the right can go
    until: '2026-12-31T00:00:00Z',    // 10 days after its first prize day (Mon 21 Dec)
    lead: <>Tap free relics into the tray and match them before it fills. Clear the board and the next level is dealt, each one harder, on the climb to the <b>Eclipse Gate</b>.</>,
    href: '#/arcade/reapers-relics', prize: true,
    second: { label: 'Daily Challenge', href: '#/arcade/reapers-relics/daily' },
  },
]
/** The first launch (kept for code that names one). */
export const NEW_GAME = NEW_GAMES[0]

const dismissKey = (id: string) => `cozmc-banner-${id}`
const dismissed = (id: string) => { try { return localStorage.getItem(dismissKey(id)) === '1' } catch { return false } }
/** Is this launch's banner showing (not past its date, and not closed in this browser)? */
export const launchShowing = (id: string, now = Date.now()) => {
  const l = NEW_GAMES.find(x => x.id === id)
  return !!l && now < Date.parse(l.until) && !dismissed(id)
}

/** The next UTC day (today included) on which this game is the prize game, within a week. */
function nextPrizeDay(id: string, today: number) {
  for (let d = today; d < today + 8; d++) if (featuredGame(d).id === id) return d
  return null
}

function PrizeStatus({ id }: { id: string }) {
  /** The first day this game is a prize game: the dated rotation update that adds it. */
  const added = DAILY_PRIZES.rotationUpdates.find(u => u.rotation.includes(id))
  const firstPrizeDay = added ? Math.floor(Date.parse(`${added.start}T00:00:00Z`) / DAY_MS) : 0
  const today = utcDay(), prizeDay = nextPrizeDay(id, today)
  const prizes = DAILY_PRIZES.prizes.map(fmt).join(' / ')
  return prizeDay === today
    ? <><b>Today’s prize game!</b> Top three on today’s Daily board win {prizes} COZMC.</>
    : prizeDay != null
      ? <>{today < firstPrizeDay ? 'Joins the daily prizes' : 'Next prize day'} <b>{weekday(prizeDay)}</b> at 00:00 UTC: {prizes} COZMC for the top three.</>
      : <>Now in the daily prize rotation: {prizes} COZMC for the top three.</>
}

function Banner({ game: g }: { game: Launch }) {
  const [closed, setClosed] = useState(() => dismissed(g.id))
  if (closed || Date.now() >= Date.parse(g.until)) return null
  const close = () => { try { localStorage.setItem(dismissKey(g.id), '1') } catch { /* private mode: closes for this visit */ } setClosed(true) }
  const h = `ngb-h-${g.id}`
  return (
    <section className={`ngb${g.flip ? ' ngb--flip' : ''}${g.prize ? '' : ' ngb--free'}`} aria-labelledby={h}>
      <a className="ngb__art" href={g.href} tabIndex={-1} aria-hidden="true">
        <img src={g.art} alt="" width={g.artWidth} height={g.artHeight} decoding="async" style={{ objectPosition: g.artPosition }} />
      </a>
      <div className="ngb__copy">
        <p className="ngb__kicker"><span className="ngb__new">New</span> in the Arcade</p>
        <h2 id={h} className="ngb__title">{g.title}</h2>
        {g.subtitle && <p className="ngb__sub">{g.subtitle}</p>}
        <p className="ngb__lead">{g.lead}</p>
        <p className="ngb__prize"><Icon name={g.prize ? 'trophy' : 'play'} size={12} /> <span>{g.prize ? <PrizeStatus id={g.id} /> : g.note}</span></p>
        <div className="ngb__cta">
          <a className="btn btn--phos" href={g.href}><Icon name="play" size={10} /> Play free</a>
          <a className={`btn ${g.prize ? 'btn--gold' : 'btn--ghost'}`} href={g.second.href}>{g.second.label}</a>
        </div>
      </div>
      <button className="ngb__close" onClick={close} aria-label={`Hide the ${g.title} banner`}>×</button>
    </section>
  )
}

export function NewGameBanner() {
  useTick(60_000)
  return <>{NEW_GAMES.map(g => <Banner key={g.id} game={g} />)}</>
}
