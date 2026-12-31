import { useEffect, useRef, useState } from 'react'
import { ArrowRightIcon } from '@phosphor-icons/react/ArrowRight'
import { ListIcon } from '@phosphor-icons/react/List'
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass'
import { XIcon } from '@phosphor-icons/react/X'
import { GAMES } from '../arcade/games'
import { EVENT_HORIZON_ANNOUNCED } from '../config'
import { COZMLINGS_HIDDEN } from '../cozmling/flags'
import { ZODIAC_SALE } from '../zodiac/flags'
import { Icon, type ICONS } from './Pixel'

type Destination = {
  path: string
  label: string
  description: string
  icon: keyof typeof ICONS
  group: string
  keywords: string
}

/* Grouped as the header is (App.tsx, NAV): where to start, things to play and build, things to discover and make your own,
   and the community. My player card stays right after the Gallery, as in the header (the founder's call, 24 Dec 2026). */
const PAGES: Destination[] = [
  { path: 'home', label: 'Home', description: 'News from the community', icon: 'home', group: 'Start here', keywords: 'welcome news start' },
  { path: 'about', label: 'About COZMC', description: 'Our story & official links', icon: 'about', group: 'Start here', keywords: 'algorand asa discord socials contact buy pact liquidity token' },
  { path: 'arcade/how-to-play', label: 'How to play', description: 'New here? Start your first free game', icon: 'play', group: 'Start here', keywords: 'guide help beginner new start how to play wallet rewards playtest' },
  { path: 'arcade', label: 'Arcade', description: 'Free games & daily challenges', icon: 'arcade', group: 'Play & build', keywords: 'games play daily challenge' },
  { path: 'arcade/playtest-lab', label: 'Playtest Lab', description: 'Help test indie games · Applications open', icon: 'lab', group: 'Play & build', keywords: 'six paths guardian feedback indie playtest volunteer test lab discord apply application starrunner skywatcher starsmith nebula warden beaconcaller glitchbreaker developer' },
  // the soft launch: listed once Event Horizon is announced (EVENT_HORIZON_ANNOUNCED in src/config.ts)
  ...(EVENT_HORIZON_ANNOUNCED ? [{ path: 'event-horizon/slingshot', label: 'Event Horizon', description: 'Slingshot: skim a black hole for COZMC', icon: 'slingshot', group: 'Play & build', keywords: 'event horizon slingshot black hole stake bet wager house game chance multiplier practice' } satisfies Destination] : []),
  { path: 'arcade/boards', label: 'Leaderboards', description: 'See the scores to beat', icon: 'leaderboard', group: 'Play & build', keywords: 'scores high score rankings boards' },
  { path: 'arcade/prizes', label: 'Daily prizes', description: '9,000 COZMC up for grabs every day', icon: 'trophy', group: 'Play & build', keywords: 'giveaway win prizes rewards daily high score competition contest winners' },
  { path: 'starprints', label: 'Starprints', description: 'A birth chart of your own, minted on Algorand', icon: 'starprint', group: 'Discover & create', keywords: 'starprint star chart birth chart zodiac astrology horoscope sign rising moon nft mint weekly' },
  // left out while Cozmlings are hidden (COZMLINGS_HIDDEN)
  ...(COZMLINGS_HIDDEN ? [] : [{ path: 'cozmling', label: 'Cozmling', description: 'Your cosmic companion', icon: 'cozmling', group: 'Discover & create', keywords: 'pet companion care feed check in check-in' } satisfies Destination]),
  { path: 'holo-studio', label: 'Holo Studio', description: 'Make the gallery’s art your own · Free, no wallet', icon: 'holo', group: 'Discover & create', keywords: 'holo studio holographic foil sparkle glow card look zodiac bex originals og guardians six paths create customize personalize' },
  { path: 'community/gallery', label: 'Gallery', description: 'Featured artwork & collections', icon: 'gallery', group: 'Discover & create', keywords: 'gallery art artwork artists nft nfts collections pictures' },
  { path: 'arcade/card', label: 'My player card', description: 'Your profile & achievements', icon: 'card', group: 'Discover & create', keywords: 'player card my card your card profile badges achievements unlocks' },   // next to the Gallery, as in the header
  { path: 'community/holders', label: 'Community', description: 'Holders, ranks & community', icon: 'holders', group: 'Community', keywords: 'holders rankings tiers people token balance' },
  { path: 'community/bonfire', label: 'The Bonfire', description: 'Burn COZMC and make a wish', icon: 'fire', group: 'Community', keywords: 'bonfire burn fire wishes goal supply' },
  { path: 'community/wisdom', label: 'Wisdom', description: 'The philosophy behind COZMC', icon: 'philosophy', group: 'Community', keywords: 'philosophy ideas principles' },
  { path: 'community/token', label: 'COZMC token', description: 'Supply, official wallets & history', icon: 'lock', group: 'Community', keywords: 'token asa supply tokenomics wallets creator prize wallet burn clawback freeze allocation' },
]

const MENU_GROUPS = ['Start here', 'Play & build', 'Discover & create', 'Community']

const DESTINATIONS: Destination[] = [
  ...PAGES,
  ...GAMES.map(game => ({ path: `arcade/${game.id}`, label: game.title, description: game.tagline, icon: 'arcade' as const, group: 'Games', keywords: `play game ${game.id.replaceAll('-', ' ')}` })),
  // found by searching only: the way there is the gallery
  ...(ZODIAC_SALE ? [{ path: 'zodiac', label: 'Zodiac editions', description: 'Buy a numbered copy of a Zodiac artwork', icon: 'gallery' as const, group: 'Discover & create', keywords: 'zodiac nft buy mint copy edition starprints bex aries taurus gemini cancer leo virgo libra scorpio sagittarius capricorn aquarius pisces' }] : []),
  { path: 'community/gallery/zodiac-starprints', label: 'Zodiac artworks', description: 'BEX’s twelve pictures, one for each sign', icon: 'gallery', group: 'Discover & create', keywords: 'zodiac starprints reapers bex gallery art aries taurus gemini cancer leo virgo libra scorpio sagittarius capricorn aquarius pisces' },
  { path: 'arcade/adrift', label: 'Adrift', description: 'Word rescue: the daily word, or a five-explorer Rescue Run', icon: 'arcade', group: 'Games', keywords: 'play game word puzzle daily rescue run astronaut letters guess hangman' },
]

/** Searches the site's pages and registered games without loading other tabs or using a service. */
export function SiteMenu({ currentPath }: { currentPath: string }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const rootRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const searching = terms.length > 0
  const results = searching ? DESTINATIONS.filter(item => {
    const text = `${item.label} ${item.description} ${item.group} ${item.keywords}`.toLowerCase()
    return terms.every(term => text.includes(term))
  }).sort((a, b) => Number(b.label.toLowerCase().includes(query.trim().toLowerCase())) - Number(a.label.toLowerCase().includes(query.trim().toLowerCase()))) : PAGES

  const close = (restoreFocus = false) => {
    setOpen(false)
    setQuery('')
    if (restoreFocus) toggleRef.current?.focus()
  }

  // "/" opens the search from anywhere, as on most sites, unless the visitor is typing or playing
  useEffect(() => {
    const onSlash = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || open) return
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable]') || document.querySelector('.cabinet')) return
      event.preventDefault(); setOpen(true)
    }
    document.addEventListener('keydown', onSlash)
    return () => document.removeEventListener('keydown', onSlash)
  }, [open])

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus({ preventScroll: true })
    const onPointer = (event: PointerEvent) => {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); close(true) }
    }
    const onRoute = () => close()
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    window.addEventListener('hashchange', onRoute)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('hashchange', onRoute)
    }
  }, [open])

  function destination(item: Destination) {
    const active = currentPath === item.path || (item.path === 'holo-studio' && currentPath.startsWith('holo-studio'))
    return (
      <a key={item.path} className={`site-menu__link${item.path === 'cozmling' ? ' site-menu__link--cz' : ''}${item.path === 'community/holders' ? ' site-menu__link--community' : ''}${item.path === 'community/bonfire' ? ' site-menu__link--fire' : ''}`} href={`#/${item.path}`} aria-current={active ? 'page' : undefined} onClick={() => close(true)}>
        <span className="site-menu__icon">{item.path === 'community/bonfire' ? <span className="site-menu__emoji" aria-hidden="true">🔥</span> : <Icon name={item.icon} size={18} />}</span>
        <span className="site-menu__copy"><span className="site-menu__label">{item.label}</span><span className="site-menu__description">{item.description}</span></span>
        <ArrowRightIcon className="site-menu__arrow" size={16} aria-hidden="true" />
      </a>
    )
  }

  return (
    <div className="site-menu" ref={rootRef} onBlur={event => {
      // A disclosure stays in the normal tab order; leaving it dismisses it.
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) close()
    }}>
      <button ref={toggleRef} className="site-menu__toggle" type="button" aria-label={open ? 'Close menu and site search' : 'Open menu and site search'} aria-expanded={open} aria-controls="site-menu-panel" title="Search COZMC (press /)" onClick={() => open ? close() : setOpen(true)}>
        {open ? <XIcon size={22} aria-hidden="true" /> : <>
          <ListIcon className="site-menu__ico-list" size={22} aria-hidden="true" />
          <MagnifyingGlassIcon className="site-menu__ico-find" size={20} aria-hidden="true" />
        </>}
        <span>Menu</span>
      </button>
      {open && (
        <section id="site-menu-panel" className="site-menu__panel" aria-labelledby="site-menu-title">
          <div className="site-menu__heading"><h2 id="site-menu-title">Explore COZMC</h2><button type="button" className="site-menu__close" aria-label="Close navigation" onClick={() => close(true)}><XIcon size={20} aria-hidden="true" /></button></div>
          <form role="search" aria-label="Site search" className="site-menu__search" onSubmit={event => event.preventDefault()}>
            <label htmlFor="site-search">Find a page or game</label>
            <div className="site-menu__field">
              <MagnifyingGlassIcon size={20} aria-hidden="true" />
              <input ref={inputRef} id="site-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search COZMC…" autoComplete="off" spellCheck={false} aria-describedby="site-search-status" />
              {query && <button type="button" className="site-menu__clear" aria-label="Clear search" onClick={() => { setQuery(''); inputRef.current?.focus() }}><XIcon size={18} aria-hidden="true" /></button>}
            </div>
          </form>
          <p id="site-search-status" className="site-menu__status" role="status">{searching ? `${results.length} ${results.length === 1 ? 'result' : 'results'} for “${query.trim()}”` : 'Your next stop is one click away.'}</p>
          <nav aria-label={searching ? 'Site search results' : 'All site pages'} className={`site-menu__destinations${searching ? ' site-menu__destinations--results' : ''}`}>
            {searching ? results.map(destination) : MENU_GROUPS.map(group => (
              <div className="site-menu__group" key={group}><h3>{group}</h3>{results.filter(item => item.group === group).map(destination)}</div>
            ))}
          </nav>
          {searching && results.length === 0 && <div className="site-menu__empty"><p>No matches yet.</p><span>Try “arcade”, “Holo Studio”, “Starprints” or “holders”.</span><button type="button" onClick={() => { setQuery(''); inputRef.current?.focus() }}>Browse all pages <ArrowRightIcon size={16} aria-hidden="true" /></button></div>}
          <div className="site-menu__foot"><span>Community. Philosophy. Play.</span><span><kbd>Esc</kbd> to close</span></div>
        </section>
      )}
    </div>
  )
}
