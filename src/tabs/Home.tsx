import { burnTotalLabel } from '../lib/bonfire'
import { lazy, Suspense } from 'react'
import { HoloCard } from '../components/HoloCard'
import { PuzzleLogo } from '../components/PuzzleLogo'
import { CopyBtn, Optional } from '../components/ui'
import { Flame, Icon } from '../components/Pixel'
import { BonfireStats } from '../components/Burn'
import { useChainWhenSettled } from '../lib/data'
import { GAMES } from '../arcade/games'
import { ASA_ID } from '../config'
import type { TabId } from '../App'
import { GiveawayBanner } from '../components/GiveawayStrip'
import { DailyStrip } from '../components/DailyPrize'
import { NewGameBanner, launchShowing } from '../components/NewGameBanner'
import { dailyLive } from '../lib/dailyPrize'
import { GameThumb } from '../components/GameThumb'
import { CommunityButtons, HaystackLink, HaystackPanel, PactPanel, SocialIcon, socialLinks } from '../components/Community'
import { dailyNo } from '../lib/daily'
import { COZMLINGS_HIDDEN } from '../cozmling/flags'

// the Cozmling art loads with its own chunk, after the page is up (precached for offline: see vite.config.ts); without it, Home goes on.
// Not in the build at all while Cozmlings are hidden.
const Spotlight = COZMLINGS_HIDDEN ? null : lazy(() => import('../companion/Spotlight').then(m => ({ default: m.Spotlight })))

export function Home({ go, onBurn }: { go: (t: TabId, sub?: string) => void; onBurn: () => void }) {
  // the numbers sit low on the page: they load once the first screen has
  const { holders, burned, scores } = useChainWhenSettled('holders', 'burned', 'scores')
  const ranked = (holders.data ?? []).filter(h => !h.excluded)
  const players = new Set((scores.data ?? []).map(s => s.player)).size
  const runs = (scores.data ?? []).length
  const discord = socialLinks()[0]
  const live = dailyLive()

  return (
    <>
      {/* who we are comes first, always: two clear ways in, then a quiet line of links */}
      <section className="hero">
        <div className="hero__copy">
          <PuzzleLogo className="hero__logo" />
          {/* the asset ID is in the box below, with Copy: up here, the promise a newcomer needs first */}
          <p className="kicker"><span className="dot" /> Free to play · No wallet needed</p>
          <h1 className="hero__title">Find your people.<br />Build with purpose.</h1>
          <p className="hero__lead">Play free arcade games, help test an indie game or meet the community on Discord. COZMC is a community on Algorand of players, builders and creators, and what it turns into is something we decide together.</p>
          <div className="row hero__actions">
            <button className="btn btn--phos" onClick={() => go('arcade')}><Icon name="play" size={10} /> Play free</button>
            {COZMLINGS_HIDDEN ? <a className="btn btn--ghost" href="#/starprints"><Icon name="starprint" size={11} /> Make your Starprint</a>
              : <a className="btn btn--ghost" href="#/cozmling">Meet the Cozmlings</a>}
          </div>
          <p className="hero__links">
            <a className="hero__lab" href="#/arcade/playtest-lab"><Icon name="lab" size={13} /> Help test a game in the Playtest Lab <span aria-hidden="true">→</span></a>
            {discord && <a href={discord.url} target="_blank" rel="noopener"><SocialIcon name="discord" size={15} /> Join the Discord <span aria-hidden="true">↗</span></a>}
            <HaystackLink>Get COZMC on Haystack <span aria-hidden="true">↗</span></HaystackLink>
          </p>
          <div className="asa"><span>ASA ID</span><code>{ASA_ID}</code><CopyBtn text={String(ASA_ID)} what="ASA ID" /></div>
        </div>
        <div className="hero__card"><HoloCard /><p className="hint">Move to tilt · click to flip</p></div>
      </section>

      {/* launch banners for the newest games, under the welcome; each removes itself after its `until` */}
      <NewGameBanner />

      {/* today in the arcade: the prize game and the game out for testing, as one panel of two rows */}
      <div className="strips" role="group" aria-label="Today in the arcade">
        <DailyStrip />
        {/* Adrift: outside the daily prizes. Left out while its launch banner (above) announces it */}
        {!launchShowing('adrift') && <a className="gw-strip newgame-strip" href="#/arcade/adrift">
          <span className="gw-strip__icon" aria-hidden="true">🎮</span>
          <span className="gw-strip__text"><b>New: Adrift, the word rescue.</b> One shared word a day, or a five-explorer Rescue Run: give it a try and tell us what you think. <span className="muted">Not part of the daily prizes.</span></span>
          <span className="gw-strip__go">Try Adrift →</span>
        </a>}
      </div>
      {!live && <GiveawayBanner />}


      {/* the Bonfire: live total, wallets, the goal, and one click to burn or visit. Right under the hero once the
          weekly giveaway is over; until Nov 9 its final-week banner stays above */}
      <section className="bf bf--home" aria-labelledby="bf-home-h">
        <div className="bf__intro">
          <p className="kicker kicker--fire"><Flame size={12} className="bf__flame" /> The Bonfire</p>
          <h2 id="bf-home-h" className="bf__title">Burn COZMC. Leave a wish.</h2>
          <p className="bf__lead">COZMC sent to the Bonfire is gone for good, so every burn shrinks the supply. Each one can carry a wish written on Algorand, and every score posted in the arcade feeds the fire too.</p>
          <a className="link bf__visit" href="#/community/bonfire">Visit the Bonfire: wishes &amp; top burners →</a>
        </div>
        <div className="bf__panel"><BonfireStats onBurn={onBurn} /></div>
      </section>

      {Spotlight && <Optional><Suspense fallback={<div className="spot spot--wait" aria-hidden="true" />}><Spotlight /></Suspense></Optional>}

      <section className="paths" aria-label="Start here">
        <a className="path path--join" href={discord?.url ?? '#/about'} target={discord ? '_blank' : undefined} rel="noopener">
          <span className="path__n">01</span>
          <h2>Join the community</h2>
          <p>Hang out on Discord{socialLinks().some(l => l.id === 'x') ? ' and X' : ''}, jump into discussions, and help shape where we go next.</p>
          <span className="path__go">{discord ? 'Open Discord ↗' : 'Find us'}</span>
        </a>
        <a className="path path--play" href="#/arcade">
          <span className="path__n">02</span>
          <h2>Explore the arcade</h2>
          <p>{GAMES.length} arcade games plus Adrift, the word rescue. A fresh daily challenge and on-chain leaderboards. No wallet needed to play.</p>
          <span className="path__go">Pick a game →</span>
        </a>
        <a className="path path--why" href="#/about">
          <span className="path__n">03</span>
          <h2>Discover our mission</h2>
          <p>What COZMC is about, why it’s about all of us, and how anyone can pitch in.</p>
          <span className="path__go">Read more →</span>
        </a>
      </section>

      <section className="shelf" aria-labelledby="shelf-h">
        <header className="shelf__head">
          <h2 id="shelf-h" className="sub-h">The COZMC Arcade</h2>
          <a className="link" href="#/arcade">All games &amp; details →</a>
        </header>
        <ul className="shelf__games">
          {GAMES.map(g => (
            <li key={g.id} className="shelf__game">
              <button className="shelf__screen" onClick={() => go('arcade', g.id)} aria-label={`Play ${g.title}`}>
                <GameThumb game={g} />
                <span className="cab__attract" aria-hidden="true">Press start</span>
              </button>
              <h3>{g.title}</h3>
              <p>{g.tagline}</p>
              <div className="row">
                <button className="btn btn--phos btn--sm" onClick={() => go('arcade', g.id)}><Icon name="play" size={9} /> Play</button>
                <button className="btn btn--ghost btn--sm" onClick={() => go('arcade', `${g.id}/daily`)}>Daily #{dailyNo()}</button>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="scoreboard" aria-label="Live numbers">
        <button onClick={() => go('community', 'holders')}><span className="sb__num">{holders.data ? ranked.length : '…'}</span><span className="sb__lbl">Holders</span></button>
        <button onClick={() => go('community', 'bonfire')}><span className="sb__num sb__num--fire">{burned.data != null ? burnTotalLabel(burned.data) : '…'}</span><span className="sb__lbl">COZMC burned</span></button>
        <button onClick={() => go('arcade', 'boards')}><span className="sb__num">{scores.data ? players : '…'}</span><span className="sb__lbl">{players === 1 ? 'Arcade player' : 'Arcade players'}</span></button>
        <button onClick={() => go('arcade', 'boards')}><span className="sb__num">{scores.data ? runs : '…'}</span><span className="sb__lbl">{runs === 1 ? 'Run on-chain' : 'Runs on-chain'}</span></button>
      </section>


      <section className="together" aria-labelledby="together-h">
        <div className="together__copy">
          <p className="kicker"><span className="dot" /> Community</p>
          <h2 id="together-h" className="together__title">COZMC is about all of us.</h2>
          <p>It isn’t about one person or one idea. It’s about people who think we can build something better by working together, getting creative, and talking openly.</p>
          <p>Where we go from here hasn’t been decided yet. We’ll figure that out together, and every voice counts.</p>
          <a className="soon" href="#/community/gallery"><span className="soon__tag">New</span> <span><b>The COZMC Gallery is open:</b> artwork and featured collections from the community. <span className="soon__go" aria-hidden="true">→</span></span></a>
          <div className="row">
            <CommunityButtons />
            <button className="btn btn--ghost" onClick={() => go('about')}>Our mission →</button>
          </div>
        </div>
        <div className="stack"><HaystackPanel /><PactPanel /></div>
      </section>
    </>
  )
}
