import { lazy, Suspense, useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { BurnBar, BurnModal } from './components/Burn'
import { WalletButton } from './components/Wallet'
import { Icon, ICONS } from './components/Pixel'
import { CosmicBackground } from './components/CosmicBackground'
import { MusicButton } from './components/Music'
import { Ticker } from './components/Ticker'
import { Unlocks } from './components/Unlocks'
import { InstallButton } from './components/Install'
import { CommunityButtons, HaystackLink, PactButton, Social } from './components/Community'
import { Motto } from './components/Motto'
import { GiveawayChip } from './components/GiveawayStrip'
import { DailyChip } from './components/DailyPrize'
import { dailyLive } from './lib/dailyPrize'
import { previewAsOf, previewLabel } from './lib/previewDate'
import { SiteMenu } from './components/SiteMenu'
import { Home } from './tabs/Home'
import { ASA_ID, EVENT_HORIZON_ANNOUNCED, SOCIAL } from './config'
import { GAMES } from './arcade/games'
import { unlock } from './lib/profile'
import { sfx } from './arcade/sfx'
import { COZMLING_DEV, COZMLING_V2, CozmlingProvider } from './cozmling'
import { COZMLING_WALLET_ACCOUNT, COZMLINGS_HIDDEN } from './cozmling/flags'
import { Recovery } from './components/Recovery'
import { ZODIAC_SALE } from './zodiac/flags'
import './six-paths/six-paths.css'

const KONAMI = ['arrowup', 'arrowup', 'arrowdown', 'arrowdown', 'arrowleft', 'arrowright', 'arrowleft', 'arrowright', 'b', 'a']
const BACKGROUND_MOTION = 'cozmc:background-motion'

// every tab but Home loads on first visit
// (with Cozmlings hidden the Cozmling pages aren't in the build: every #/cozmling address goes on to #/starprints, see parse.
// The Cozmling tab below checks COZMLINGS_HIDDEN too, so no VITE_COZMLING_* switch brings any of it back: the live project
// sets VITE_COZMLING_WALLET_ACCOUNT=1, and its build should match one made without it)
const Companion = COZMLINGS_HIDDEN ? null : lazy(() => import('./tabs/Companion').then(m => ({ default: m.Companion })))
const PlaytestLab = lazy(() => import('./tabs/PlaytestLab'))
const Arcade = lazy(() => import('./tabs/Arcade').then(m => ({ default: m.Arcade })))
const Leaderboard = lazy(() => import('./tabs/Leaderboard').then(m => ({ default: m.Leaderboard })))
const Holders = lazy(() => import('./tabs/Holders').then(m => ({ default: m.Holders })))
const Card = lazy(() => import('./tabs/Card').then(m => ({ default: m.Card })))
const Giveaway = lazy(() => import('./tabs/Giveaway').then(m => ({ default: m.Giveaway })))
const Prizes = lazy(() => import('./tabs/Prizes').then(m => ({ default: m.Prizes })))
const HowToPlay = lazy(() => import('./tabs/HowToPlay').then(m => ({ default: m.HowToPlay })))
const Adrift = lazy(() => import('./tabs/Adrift').then(m => ({ default: m.Adrift })))
const Slingshot = lazy(() => import('./slingshot/Slingshot').then(m => ({ default: m.Slingshot })))
const Philosophy = lazy(() => import('./tabs/Philosophy').then(m => ({ default: m.Philosophy })))
const Bonfire = lazy(() => import('./tabs/Bonfire').then(m => ({ default: m.Bonfire })))
const Gallery = lazy(() => import('./tabs/Gallery').then(m => ({ default: m.Gallery })))
const Token = lazy(() => import('./tabs/Token').then(m => ({ default: m.Token })))
const About = lazy(() => import('./tabs/About').then(m => ({ default: m.About })))
// Starprints: a birth chart of a chosen birthday, kept in a verified wallet and minted as an NFT (src/starprints/)
const Starprints = lazy(() => import('./starprints/StarprintsPage').then(m => ({ default: m.StarprintsPage })))
// the free Holo Studio (#/holo-studio): its own tab beside the Gallery since 31 Dec 2026, in the footer and the menu, and the way on from the gallery's artworks
const HoloStudio = lazy(() => import('./holo/HoloStudio').then(m => ({ default: m.HoloStudio })))
// the sale of the Zodiac editions (#/zodiac/<sign>), reached from the gallery: only in a build made for it, otherwise none of it is in the build
const ZodiacSale = ZODIAC_SALE ? lazy(() => import('./zodiac/ZodiacSale').then(m => ({ default: m.ZodiacSale }))) : null
// the rebuilt Cozmling page: only when it is switched on (otherwise none of it is even in the build)
const CozmlingV2 = COZMLING_V2 && !COZMLINGS_HIDDEN ? lazy(() => import('./cozmling/screens/CozmlingApp').then(m => ({ default: m.CozmlingApp }))) : null
// only in local work and on the preview site, and only when the rebuilt Cozmling is switched on
const CozmlingDev = COZMLING_DEV && !COZMLING_WALLET_ACCOUNT && !COZMLINGS_HIDDEN ? lazy(() => import('./cozmling/dev/DevPanel').then(m => ({ default: m.DevPanel }))) : null

/** The header's tabs, and the Zodiac sale, which TABS and the footer leave out. */
export type TabId = 'home' | 'starprints' | 'cozmling' | 'arcade' | 'event-horizon' | 'community' | 'about' | 'holo-studio' | 'zodiac'
type IconName = keyof typeof ICONS
const TABS: { id: TabId; label: string; icon: IconName }[] = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'starprints', label: 'Starprints', icon: 'starprint' },
  { id: 'cozmling', label: 'Cozmling', icon: 'cozmling' },   // left out of the live site while COZMLINGS_ON_LIVE (src/config.ts) is false
  { id: 'arcade', label: 'Arcade', icon: 'arcade' },
  { id: 'event-horizon', label: 'Event Horizon', icon: 'slingshot' },   // games played for COZMC, kept apart from the free Arcade
  { id: 'community', label: 'Community', icon: 'holders' },
  { id: 'about', label: 'About', icon: 'about' },
  { id: 'holo-studio', label: 'Holo Studio', icon: 'holo' },   // a page of its own (no section pages), placed beside the Gallery in NAV below
]

/* Pages with their own tab in the header as well as their place in a section: one click from every page. Where each
   sits is set by NAV below. While on one, its own tab is lit, not the section's. */
const SHORTCUTS: { tab: TabId; sub: string; label: string; icon?: IconName; emoji?: string; className: string }[] = [
  { tab: 'arcade', sub: 'playtest-lab', label: 'Playtest Lab', icon: 'lab', className: 'tabs__tab--lab' },
  { tab: 'community', sub: 'bonfire', label: 'The Bonfire', emoji: '🔥', className: 'tabs__tab--fire' },
  { tab: 'community', sub: 'gallery', label: 'Gallery', icon: 'gallery', className: 'tabs__tab--gallery' },
  // the player's own card, next to the Gallery (the founder's call, 24 Dec 2026); its page stays in the Arcade
  { tab: 'arcade', sub: 'card', label: 'My player card', icon: 'card', className: 'tabs__tab--card' },
]
/** The header's row of destinations, in groups of related places (approved by the founder, 31 Dec 2026): Home; things to play
    and build; things to discover and make your own; the community; About. Each entry is a tab (TABS) or a shortcut (SHORTCUTS).
    Every group keeps its order from before: the Holo Studio comes right before the Gallery, and My player card right after it
    (the founder's call, 24 Dec 2026). The row has its own line under the wordmark, so its words stay one size however many
    places there are, and it scrolls sideways where the screen is too narrow (from 768px; phones use the menu). */
const NAV: string[][] = [
  ['home'],
  ['arcade', 'playtest-lab', 'event-horizon'],
  ['starprints', 'cozmling', 'holo-studio', 'gallery', 'card'],
  ['community', 'bonfire'],
  ['about'],
]
const TAB_CLASS: Partial<Record<TabId, string>> = { arcade: 'tabs__tab--arcade', cozmling: 'tabs__tab--cz', starprints: 'tabs__tab--sp', community: 'tabs__tab--community', 'holo-studio': 'tabs__tab--holo' }
const shown = (t: typeof TABS[number]) => (t.id !== 'event-horizon' || EVENT_HORIZON_ANNOUNCED) && !(t.id === 'cozmling' && COZMLINGS_HIDDEN)

/* Arcade and Community each hold a few pages under one tab. '' is the section's front page. */
type Section = { id: string; label: string; icon: IconName }
const SECTIONS: Partial<Record<TabId, Section[]>> = {
  arcade: [
    { id: '', label: 'Games', icon: 'arcade' },
    { id: 'playtest-lab', label: 'Playtest Lab', icon: 'lab' },
    { id: 'boards', label: 'Leaderboards', icon: 'leaderboard' },
    { id: 'prizes', label: 'Daily prizes', icon: 'trophy' },
    { id: 'giveaway', label: 'Giveaway', icon: 'gift' },     // the weekly giveaway: hidden from the menu once the daily prizes start
    { id: 'card', label: 'My player card', icon: 'card' },
    { id: 'how-to-play', label: 'How to play', icon: 'play' },
  ],
  // Event Horizon: games played for COZMC. Slingshot is in practice mode (pretend COZMC) until its house contract opens (SLINGSHOT_APP_ID).
  'event-horizon': [
    { id: 'slingshot', label: 'Slingshot', icon: 'slingshot' },
  ],
  community: [
    { id: 'holders', label: 'Holders', icon: 'holders' },
    { id: 'bonfire', label: 'The Bonfire', icon: 'fire' },
    { id: 'wisdom', label: 'Wisdom', icon: 'philosophy' },
    { id: 'gallery', label: 'Gallery', icon: 'gallery' },
    { id: 'token', label: 'Token', icon: 'lock' },
  ],
}
/* links from before the restructure still land in the right place */
const MOVED: Record<string, string> = {
  leaderboard: 'arcade/boards', giveaway: 'arcade/giveaway', prizes: 'arcade/prizes', card: 'arcade/card', holders: 'community/holders', philosophy: 'community/wisdom',
  // and pages by their own names, as people type them. netlify.toml sends cozmc.live/gallery to #/gallery, and so on: a name here needs its line there
  'playtest-lab': 'arcade/playtest-lab', gallery: 'community/gallery', bonfire: 'community/bonfire', wisdom: 'community/wisdom', token: 'community/token', slingshot: 'event-horizon/slingshot',
}

/* #/arcade/moon-bounce/daily → { tab: 'arcade', sub: 'moon-bounce', extra: 'daily' } */
function parse(): { tab: TabId; sub: string | null; extra: string | null } {
  const [name, ...rest] = location.hash.replace(/^#\/?/, '').split('/'), moved = Object.hasOwn(MOVED, name) ? [MOVED[name], ...rest].join('/') : null
  if (moved) history.replaceState(null, '', `#/${moved}`)
  let [t, sub, extra] = moved?.split('/') ?? [name, ...rest]
  t = t.replace(/^holo-studio\?.*/, 'holo-studio')   // #/holo-studio?artwork=<id>: the Studio reads which one itself
  // while the Zodiac editions aren't for sale, their address opens the same artworks in the gallery
  if (t === 'zodiac' && !ZODIAC_SALE) { history.replaceState(null, '', '#/community/gallery/zodiac-starprints'); return { tab: 'community', sub: 'gallery', extra: 'zodiac-starprints' } }
  const tab = (TABS.some(x => x.id === t) || t === 'zodiac' ? t : 'home') as TabId
  // the Minted cards page was taken off the site (the founder's call, 28 Dec 2026): its link opens My player card
  if (tab === 'arcade' && sub === 'minted-cards') { history.replaceState(null, '', '#/arcade/card'); return { tab, sub: 'card', extra: null } }
  if (tab === 'arcade' && sub === 'slingshot') { history.replaceState(null, '', '#/event-horizon/slingshot'); return { tab: 'event-horizon', sub, extra: null } }   // its address before Event Horizon
  // with Cozmlings hidden (the live site), an old Cozmling link goes on to Starprints (the founder's call, 24 Dec 2026);
  // and making a Starprint moved from #/starprints/new onto the Starprints page itself
  if ((tab === 'cozmling' && COZMLINGS_HIDDEN) || (tab === 'starprints' && sub === 'new')) { history.replaceState(null, '', '#/starprints'); return { tab: 'starprints', sub: null, extra: null } }
  return { tab, sub: sub || (tab === 'community' ? 'holders' : tab === 'event-horizon' ? 'slingshot' : null), extra: extra || null }
}
/** The section page a route is on ('' for the Arcade floor and the games themselves). */
const pageOf = (tab: TabId, sub: string | null) => SECTIONS[tab]?.find(s => s.id && s.id === sub)?.id ?? ''

function SubNav({ tab, active }: { tab: TabId; active: string }) {
  const items = SECTIONS[tab]
  if (!items) return null
  return (
    <nav className="subnav" aria-label={`${TABS.find(t => t.id === tab)?.label} pages`}>
      <div className="subnav__links">
        {items.filter(s => s.id !== 'bonfire' && !(s.id === 'giveaway' && dailyLive())).map(s => (
          <a key={s.id} href={`#/${tab}${s.id ? `/${s.id}` : ''}`} className={s.id === 'giveaway' || s.id === 'prizes' ? 'is-gold' : undefined} aria-current={active === s.id ? 'page' : undefined}>
            <Icon name={s.icon} size={11} /><span>{s.label}</span>
          </a>
        ))}
      </div>
      {tab === 'community' && <div className="subnav__extra"><CommunityButtons size="sm" /></div>}
    </nav>
  )
}

const SITEMAP: [string, string][] = [
  ['starprints', 'Starprints'], ...(COZMLINGS_HIDDEN ? [] : [['cozmling', 'Cozmling'] as [string, string]]), ['holo-studio', 'Holo Studio'], ['arcade', 'Arcade'], ['arcade/how-to-play', 'How to play'], ['arcade/playtest-lab', 'Playtest Lab'], ['arcade/boards', 'Leaderboards'], ['arcade/prizes', 'Daily prizes'], ['arcade/card', 'My player card'],
  ...(EVENT_HORIZON_ANNOUNCED ? [['event-horizon/slingshot', 'Slingshot'] as [string, string]] : []),
  ['community/holders', 'Holders'], ['community/bonfire', 'The Bonfire'], ['community/wisdom', 'Wisdom'], ['community/gallery', 'Gallery'], ['community/token', 'Token'], ['about', 'About'],
]

/** Where the row of tabs is wider than the screen: an arrow at each end behind which there are more. For the pointer only: the keyboard reaches every tab by itself, and the
    row then moves along. */
function TabArrows({ row }: { row: RefObject<HTMLElement | null> }) {
  const [more, setMore] = useState({ back: false, on: false })
  useEffect(() => {
    const nav = row.current
    if (!nav) return
    const look = () => { const back = nav.scrollLeft > 4, on = nav.scrollLeft + nav.clientWidth < nav.scrollWidth - 4; setMore(m => m.back === back && m.on === on ? m : { back, on }) }
    look(); nav.addEventListener('scroll', look, { passive: true })
    const size = new ResizeObserver(look); size.observe(nav); for (const group of nav.children) size.observe(group)
    return () => { nav.removeEventListener('scroll', look); size.disconnect() }
  }, [row])
  const go = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * .6, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
  return <>
    {more.back && <button type="button" className="tabs__more tabs__more--back" tabIndex={-1} aria-hidden="true" title="More pages" onClick={() => go(-1)}>‹</button>}
    {more.on && <button type="button" className="tabs__more" tabIndex={-1} aria-hidden="true" title="More pages" onClick={() => go(1)}>›</button>}
  </>
}

/** Focus the page's main heading, or the main area if it has none (the skip link uses this directly). */
function focusPage(main: HTMLElement | null, scroll = false) {
  if (!main) return
  const heading = main.querySelector<HTMLElement>('h1')
  if (heading && !heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1')
  ;(heading ?? main).focus({ preventScroll: !scroll })
}

/** After moving to another page: pages load on demand, so wait for the new page's heading, then focus it.
    A screen that puts focus into the new page itself keeps it; after two seconds the main area is used. */
function focusNewPage(main: HTMLElement | null) {
  if (!main) return
  const before = document.activeElement
  const old = main.querySelector('h1'), oldText = old?.textContent
  const started = performance.now()
  let done = false
  const watch = new MutationObserver(() => settle())
  const finish = () => { done = true; watch.disconnect() }
  function settle() {
    if (done) return
    const active = document.activeElement
    // (a dialog the new page opened, such as the gallery's enlarged view, counts as the page's own)
    if (active && active !== before && active !== document.body && (main!.contains(active) || active.closest('[role="dialog"]'))) return finish()
    const heading = main!.querySelector('h1')
    if ((heading && (heading !== old || heading.textContent !== oldText)) || performance.now() - started > 2000) { finish(); focusPage(main) }
  }
  watch.observe(main, { childList: true, subtree: true, characterData: true })
  requestAnimationFrame(() => requestAnimationFrame(settle))
  setTimeout(settle, 2050)
}

export function App() {
  const [route, setRoute] = useState(parse)
  const [burnOpen, setBurnOpen] = useState(false)
  const [backgroundPaused, setBackgroundPaused] = useState(() => {
    try { return localStorage.getItem(BACKGROUND_MOTION) === 'paused' } catch { return false }
  })
  const playingGame = route.tab === 'event-horizon' || (route.tab === 'arcade' && (route.sub === 'adrift' || GAMES.some(game => game.id === route.sub)))
  // pages with a background of their own (the Star Chart's nebula) follow the same Pause background choice
  useEffect(() => { document.documentElement.toggleAttribute('data-background-paused', backgroundPaused) }, [backgroundPaused])
  const main = useRef<HTMLElement>(null)
  useEffect(() => {
    const on = () => {
      // the site menu hands focus back to its own button; everywhere else focus lands on the new page,
      // so keyboard and screen-reader visitors start where the content does (screens that place focus
      // themselves keep it)
      const fromMenu = Boolean((document.activeElement as HTMLElement | null)?.closest?.('.site-menu'))
      setRoute(parse()); window.scrollTo({ top: 0 })
      if (!fromMenu) focusNewPage(main.current)
    }
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  const go = useCallback((t: TabId, sub?: string) => { location.hash = `#/${t}${sub ? `/${sub}` : ''}` }, [])
  const openBurn = useCallback(() => setBurnOpen(true), [])
  const shortcut = SHORTCUTS.find(x => x.tab === route.tab && x.sub === route.sub)
  const onBonfire = shortcut?.sub === 'bonfire'
  useEffect(() => { if (import.meta.env.DEV && location.search.includes('legend')) setBurnOpen(true) }, [])

  // the browser tab says where you are
  useEffect(() => {
    if (route.tab === 'community' && route.sub === 'gallery') return   // the gallery names its own collections
    const game = route.tab === 'arcade' && route.sub ? GAMES.find(g => g.id === route.sub) : null
    if (route.tab === 'holo-studio' || route.tab === 'zodiac') return   // named by the page
    const page = SECTIONS[route.tab]?.find(s => s.id && s.id === route.sub)
    const label = page?.label ?? TABS.find(t => t.id === route.tab)?.label
    document.title = game ? `${game.title} | COZMC Arcade` : route.tab === 'arcade' && route.sub === 'adrift' ? 'Adrift | COZMC Arcade' : route.tab === 'home' ? 'COZMC: community & philosophy on Algorand' : `${label} | COZMC`
  }, [route.tab, route.sub])

  // on phones the tab strip scrolls: keep the current tab in view
  const tabsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = tabsRef.current, el = nav?.querySelector<HTMLElement>('[aria-current="page"]')
    if (nav && el && nav.scrollWidth > nav.clientWidth) nav.scrollTo({ left: el.offsetLeft - (nav.clientWidth - el.clientWidth) / 2, behavior: 'smooth' })
  }, [route.tab])

  // ↑↑↓↓←→←→BA
  useEffect(() => {
    let i = 0
    const on = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, textarea')) return
      const k = e.key.toLowerCase()
      i = k === KONAMI[i] ? i + 1 : k === KONAMI[0] ? 1 : 0
      if (i < KONAMI.length) return
      i = 0
      document.body.classList.remove('konami'); void document.body.offsetWidth; document.body.classList.add('konami')
      setTimeout(() => document.body.classList.remove('konami'), 2600)
      ;[392, 523, 659, 784, 1046, 1318].forEach((f, n) => setTimeout(() => sfx.tone(f, 0.08, 'square', 0.04), n * 70))
      unlock('konami')
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  }, [])

  return (
    <CozmlingProvider>
      <CosmicBackground paused={backgroundPaused || playingGame} />
      {/* moves focus to the page without changing the address: the address is the page itself */}
      <a className="skip" href="#main" onClick={event => { event.preventDefault(); focusPage(main.current, true) }}>Skip to content</a>
      {previewAsOf != null && (
        <p className="preview-date" role="status">Preview: showing the site as of <b>{previewLabel()}</b>. Wallet transactions are off. <a href={location.pathname + location.hash}>Back to today</a></p>
      )}
      <BurnBar onBurn={openBurn} />
      <header className="top">
        <div className="wrap top__in">
          <SiteMenu currentPath={`${route.tab}${route.sub ? `/${route.sub}` : ''}`} />
          {/* index.html preloads this picture: keep its srcSet and sizes the same there (tests/speed.test.ts checks) */}
          <a className="logo" href="#/home" aria-label="COZMC home"><img src="/assets/cozmc-wordmark-v2-272.webp" srcSet="/assets/cozmc-wordmark-v2-136.webp 136w, /assets/cozmc-wordmark-v2-272.webp 272w, /assets/cozmc-wordmark-v2-408.webp 408w, /assets/cozmc-wordmark-v2-912.webp 912w" sizes="(max-width: 380px) 99px, (max-width: 600px) 114px, 129px" alt="COZMC" width={912} height={241} /></a>
          {dailyLive() ? <DailyChip /> : <GiveawayChip />}
          <Social className="top__social" />
          <WalletButton />
        </div>
        <div className="top__nav">
          <TabArrows row={tabsRef} />
          <nav className="wrap tabs" aria-label="Sections" ref={tabsRef}>
            {NAV.map(group => {
              const items = group.map(key => {
                const sc = SHORTCUTS.find(x => x.sub === key), t = TABS.find(x => x.id === key)
                if (sc) return (
                  <a key={sc.sub} href={`#/${sc.tab}/${sc.sub}`} className={`tabs__tab ${sc.className}`} aria-current={shortcut === sc ? 'page' : undefined}>
                    {sc.emoji ? <span className="tabs__emoji" aria-hidden="true">{sc.emoji}</span> : sc.icon && <Icon name={sc.icon} size={13} />}<span>{sc.label}</span>
                  </a>
                )
                if (!t || !shown(t)) return null
                return (
                  <a key={t.id} href={`#/${t.id}`} className={`tabs__tab ${TAB_CLASS[t.id] ?? ''}`} aria-current={route.tab === t.id && !shortcut ? 'page' : undefined}>
                    <Icon name={t.icon} size={13} /><span>{t.label}</span>
                  </a>
                )
              }).filter(Boolean)
              return items.length ? <span className="tabs__group" key={group[0]}>{items}</span> : null
            })}
          </nav>
        </div>
      </header>

      <Ticker />
      <div className="chan" key={`${route.tab}/${pageOf(route.tab, route.sub)}`} aria-hidden="true" />

      <main id="main" className="wrap main" ref={main} tabIndex={-1}>
        <Suspense fallback={<p className="state state--load tab-loading"><span className="blink">▮</span> Loading…</p>}>
        {/* the Bonfire is a section of its own in the header, so it has no Community sub-tabs */}
        {!onBonfire && <SubNav tab={route.tab} active={pageOf(route.tab, route.sub)} />}
        <div className="page" key={`${route.tab}/${pageOf(route.tab, route.sub)}`}>
        <Recovery area={`${route.tab}/${pageOf(route.tab, route.sub)}`}>
        {route.tab === 'home' && <Home go={go} onBurn={openBurn} />}
        {route.tab === 'starprints' && <Starprints sub={route.sub} extra={route.extra} />}
        {route.tab === 'cozmling' && !COZMLINGS_HIDDEN && (CozmlingDev && route.sub === 'dev' ? <CozmlingDev />
          : CozmlingV2 ? <CozmlingV2 sub={route.sub} extra={route.extra} />
            : COZMLING_WALLET_ACCOUNT ? <p role="status">The Cozmling wallet-account preview needs the rebuilt Star Loft.</p>
              : Companion && <Companion />)}
        {route.tab === 'arcade' && (
          route.sub === 'boards' ? <Leaderboard go={go} onBurn={openBurn} />
          : route.sub === 'giveaway' ? <Giveaway go={go} />
          : route.sub === 'prizes' ? <Prizes />
          : route.sub === 'playtest-lab' ? <PlaytestLab hash={location.hash} discord={SOCIAL.discord} />
          : route.sub === 'how-to-play' ? <HowToPlay />
          : route.sub === 'adrift' ? <Adrift mode={route.extra === 'run' ? 'run' : 'daily'} />
          : route.sub === 'card' ? <Card go={go} />
          : <Arcade playing={route.sub} daily={route.extra === 'daily'} setPlaying={(id, daily) => go('arcade', id ? `${id}${daily ? '/daily' : ''}` : undefined)} />
        )}
        {route.tab === 'event-horizon' && <Slingshot />}
        {route.tab === 'community' && (
          route.sub === 'bonfire' ? <Bonfire onBurn={openBurn} />
          : route.sub === 'token' ? <Token />
          : route.sub === 'wisdom' ? <Philosophy />
          : route.sub === 'gallery' ? <Gallery collection={route.extra} />
          : <Holders />
        )}
        {route.tab === 'about' && <About />}
        {route.tab === 'holo-studio' && <HoloStudio />}
        {ZodiacSale && route.tab === 'zodiac' && <ZodiacSale sign={route.sub} />}
        </Recovery>
        </div>
        </Suspense>
      </main>

      {/* the motto at the foot of every page, except the Star Chart (its nebula is the page) */}
      {!(route.tab === 'cozmling' && route.sub === 'sky' && !COZMLINGS_HIDDEN) && <Motto />}

      <footer className="foot">
        <div className="wrap foot__in">
          <img src="/assets/cozmc-wordmark-v2-408.webp" srcSet="/assets/cozmc-wordmark-v2-136.webp 136w, /assets/cozmc-wordmark-v2-272.webp 272w, /assets/cozmc-wordmark-v2-408.webp 408w, /assets/cozmc-wordmark-v2-912.webp 912w" sizes="167px" alt="COZMC" width={912} height={241} className="foot__mark" loading="lazy" />
          <p className="foot__join">Built with the community, not just for it. Come say hi.</p>
          {SOCIAL.x && <p className="foot__markus"><a className="link" href={SOCIAL.x} target="_blank" rel="noopener">Connect with Markus on X ↗</a></p>}
          <div className="row row--center">
            <CommunityButtons size="sm" />
            <HaystackLink className="btn btn--ghost btn--sm"><img src="/assets/haystack-logo.png" alt="" width={18} height={18} loading="lazy" /> Haystack ↗</HaystackLink>
            <PactButton />
          </div>
          <nav className="foot__nav" aria-label="Footer">
            {SITEMAP.map(([href, label]) => <a key={href} href={`#/${href}`}>{label}</a>)}
          </nav>
          <p className="foot__meta">Community &amp; philosophy on Algorand · ASA {ASA_ID}</p>
          <div className="row row--center">
            <InstallButton />
            {!playingGame && <button className="btn btn--ghost btn--sm background-motion" type="button" onClick={() => {
              const next = !backgroundPaused
              setBackgroundPaused(next)
              try { localStorage.setItem(BACKGROUND_MOTION, next ? 'paused' : 'playing') } catch { /* preference still works for this visit */ }
            }}>{backgroundPaused ? 'Resume background' : 'Pause background'}</button>}
          </div>
          <p className="foot__legal">COZMC is a community token. Nothing on this site is financial or investment advice, and no return of any kind is promised. Crypto assets are volatile and you may lose everything you put in. Always verify ASA ID {ASA_ID} before transacting and do your own research.</p>
        </div>
      </footer>

      <BurnModal open={burnOpen} onClose={() => setBurnOpen(false)} />
      <MusicButton />
      <Unlocks />
    </CozmlingProvider>
  )
}
