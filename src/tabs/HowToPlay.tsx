/* How to Play the COZMC Arcade: a beginner's guide for gamers who have never used Algorand.
   Every number here comes from src/config.ts or live data, so the guide can't drift from the rules:
   the score fee (SCORE_FEE_ALGO), the daily prizes (DAILY_PRIZES), today's prize game (featuredGame)
   and Pact's farms (fetched live from Pact; no APR is ever shown or promised here). */
import type { MouseEvent } from 'react'
import { useChain } from '../lib/data'
import { fmt } from '../lib/format'
import { dailyLive, featuredGame } from '../lib/dailyPrize'
import { gameById } from '../arcade/games'
import { Icon } from '../components/Pixel'
import { FarmList, SocialIcon } from '../components/Community'
import { DAILY_PRIZES, PACT_URL, PACT_POOL_APP, PACT_LP_ASSET, SCORE_FEE_ALGO, SOCIAL } from '../config'

const STARTER = gameById('moon-bounce')!

function Ctas({ where }: { where: string }) {
  return (
    <div className="htp__ctas">
      <a className="btn btn--phos" href="#/arcade"><Icon name="play" size={11} /> Play the Arcade</a>
      {SOCIAL.discord && <a className="btn btn--ghost" href={SOCIAL.discord} target="_blank" rel="noopener" data-cta={where}><SocialIcon name="discord" size={16} /> Join the Discord</a>}
    </div>
  )
}

export function HowToPlay() {
  const live = dailyLive()
  const prizeGame = live ? featuredGame() : null
  const prizes = DAILY_PRIZES.prizes.map(n => fmt(n)).join(' / ')

  return (
    <article className="htp">
      <header className="page-head">
        <p className="kicker">Beginner’s guide</p>
        <h1>How to play the COZMC Arcade</h1>
        <p>Free retro games, no sign-up and no wallet. Start a game in under a minute, chase a score if you feel like it, and help decide what COZMC builds next.</p>
        <Ctas where="top" />
      </header>

      <nav className="htp__toc" aria-label="On this page">
        <a href="#/arcade/how-to-play" onClick={jump('htp-start')}><b>1</b> Start playing</a>
        <a href="#/arcade/how-to-play" onClick={jump('htp-score')}><b>2</b> Go for a score</a>
        <a href="#/arcade/how-to-play" onClick={jump('htp-rewards')}><b>3</b> Optional rewards</a>
        <a href="#/arcade/how-to-play" onClick={jump('htp-build')}><b>4</b> Help build what’s next</a>
      </nav>

      {/* 1 ─────────────────────────────────────────────────────────────── */}
      <section className="htp__sec" aria-labelledby="htp-start">
        <h2 id="htp-start"><span className="htp__num">1</span> Start playing</h2>
        <ol className="htp__steps">
          <li><b>Open the Arcade.</b> On cozmc.live, tap <b>Arcade</b> in the tabs at the top.</li>
          <li><b>Pick a cabinet.</b> Tap the <b>{STARTER.title}</b> screen (it says <b>Press start</b>) or its <b>Free play</b> button.</li>
          <li><b>Tap Start.</b> That’s it. No wallet, no account, no download.</li>
        </ol>

        <div className="panel htp__game">
          <header className="panel__head"><h3>{STARTER.title}</h3><span className="htp__pill htp__pill--ok">Free · no wallet</span></header>
          <p className="htp__lead">{STARTER.tagline}</p>
          <dl className="htp__dl">
            <div><dt>Goal</dt><dd>Bounce on the moon trampoline and land on aliens from above. Chain stomps for combos. Touch an alien’s side and the run is over.</dd></div>
            <div><dt>Phone</dt><dd>Use the on-screen <b>◀</b> and <b>▶</b> buttons to move and <b>JUMP</b> to jump. Hold JUMP to go higher.</dd></div>
            <div><dt>Keyboard</dt><dd><kbd>←</kbd> <kbd>→</kbd> or <kbd>A</kbd> <kbd>D</kbd> to move, <kbd>Space</kbd> or <kbd>↑</kbd> to jump (hold for height).</dd></div>
          </dl>
          <a className="btn btn--phos btn--block" href={`#/arcade/${STARTER.id}`}><Icon name="play" size={11} /> Play {STARTER.title} free</a>
        </div>
        <p className="htp__more">Also in the Arcade: <b>Brick by Brick</b> (stack and clear lines), <b>Moonshot</b> (launch an astronaut as far as it’ll go), <b>Infinity Maze</b> (a maze chase that climbs a level at a time until your last life), <b>Reaper Relics</b> (match relic stones in a tray), <b>Nightshift Salvage</b> (tow dead satellites out of a debris lane) and <b>Adrift</b>, the word rescue (one shared word a day, or a Rescue Run of five explorers against the clock). All free.</p>
        <p className="htp__more"><b>Reaper Relics: The Eclipse Gate.</b> Tap a relic with nothing on top and a free left or right side, and it flies to the tray. Two of a kind in the tray clear. Clear the board to finish the level, and the next one is dealt: Level 1, Level 2 and on, each harder than the last, with bigger boards, new relics, veiled relics that show their faces only once they come free, and from Level 6 a tray space sealed by the eclipse. The run ends when a relic fills the tray without its twin, or when no move is left. Each pair scores 100, and quick pairs in a row add a chain bonus of up to 50 each. Each level you clear adds 1,000 and a speed bonus of up to 1,800 (it runs out at three minutes on that level). You start with 2 shuffles and 3 hints at 100 each and 3 undos at 50 each, and each new level gives back a hint and an undo. Pausing covers the board, so it never buys thinking time.</p>
        <p className="htp__more"><b>Nightshift Salvage: The Scrap Belt.</b> Fly a salvage tug through the wreckage. Get close to a dead satellite in green brackets, latch it, and tow it through its recycler ring. Red brackets mark rocks: shoot the small ones and steer around the rest. Recycle all three satellites before time runs out and the ferry crosses. In Free Play each ferry opens a harder level, up to Level 20; the Daily Challenge is one level, the same for everyone. On a phone, turn it sideways and use the stick, <b>FIRE</b> and <b>TOW</b>.</p>
        <p className="htp__more"><b>COZMC Billiards.</b> In Free Play, five set shots for up to 5,000 points, or a casual game of eight-ball against the computer. From 2 January the Daily Challenge is one scored game of eight-ball against the computer’s Regular: you break, pot your seven solids or stripes, then the 8 in any pocket. Potting the 8 early, or with a foul, loses. Each of your balls scores 200. A win adds 1,600, 100 for each ball the computer has left, and up to 1,300 for control, less 50 for every stroke past eight and 100 for every foul. Everyone gets the same rack and the same opponent that day.</p>
      </section>

      {/* 2 ─────────────────────────────────────────────────────────────── */}
      <section className="htp__sec" aria-labelledby="htp-score">
        <h2 id="htp-score"><span className="htp__num">2</span> Go for a score</h2>
        <p>Three separate choices. Do one, two or all three.</p>
        <div className="htp__cards">
          <div className="panel htp__card">
            <span className="htp__pill htp__pill--ok">No wallet</span>
            <h3>Free play</h3>
            <p>Play as much as you like. Your best scores, streaks and badges are saved in this browser.</p>
          </div>
          <div className="panel htp__card">
            <span className="htp__pill htp__pill--ok">No wallet to play</span>
            <h3>Daily Challenge</h3>
            <p>Tap <b>Daily #</b> on any cabinet. Everyone gets the exact same run that day, so it’s pure skill. Replay it as often as you like; your best counts. It resets at 00:00 UTC.</p>
          </div>
          <div className="panel htp__card htp__card--fire">
            <span className="htp__pill htp__pill--fire">Wallet needed</span>
            <h3>Post to the leaderboard</h3>
            <p>After a run, tap <b>Post score · {SCORE_FEE_ALGO} ALGO</b> to put it on the public, on-chain board.</p>
          </div>
        </div>

        <div className="panel htp__fees" aria-labelledby="htp-fees">
          <h3 id="htp-fees">Before you sign: what posting costs</h3>
          <ul>
            <li><b>{SCORE_FEE_ALGO} ALGO per post.</b> It buys COZMC on Pact and burns it in the Bonfire in the same step. Burned tokens are gone for good, so this isn’t refundable.</li>
            <li><b>Network fees,</b> shown before you sign: usually 0.006 ALGO (0.007 if your wallet doesn’t hold COZMC yet), or 0.012 to 0.015 ALGO from a quantum (Falcon) account. They can be higher when the network is busy.</li>
            <li><b>First time?</b> If your wallet doesn’t hold COZMC yet, the same signature adds it to your wallet and removes it again, and the small 0.1 ALGO deposit that takes comes back to you.</li>
            <li><b>Review, then one signature.</b> The site shows your account, what becomes public and every cost first; then your wallet shows the whole transaction. Cancel at either step and nothing is posted or spent.</li>
          </ul>
          <p className="htp__note"><Icon name="trophy" size={11} /> Posting puts your run on the board. It doesn’t win anything by itself; see <a href="#/arcade/prizes">Daily prizes</a> for how prizes work.</p>
        </div>

        <details className="htp__glossary">
          <summary>New to Algorand? Five words to know<span className="pm" aria-hidden="true" /></summary>
          <dl className="htp__dl">
            <div><dt>Wallet</dt><dd>An app that holds your tokens and signs for you, like a login and a purse in one. The site works with Pera, Defly, Lute and Exodus. Tap <b>Connect</b> at the top.</dd></div>
            <div><dt>ALGO</dt><dd>Algorand’s own coin. It pays for posts and network fees.</dd></div>
            <div><dt>COZMC</dt><dd>The community token behind this site.</dd></div>
            <div><dt>Burn</dt><dd>Sending tokens to the Bonfire, an address that can never send them out again.</dd></div>
            <div><dt>Opt in</dt><dd>On Algorand, a wallet has to accept a token once before it can receive it.</dd></div>
          </dl>
        </details>
      </section>

      {/* 3 ─────────────────────────────────────────────────────────────── */}
      <section className="htp__sec" aria-labelledby="htp-rewards">
        <h2 id="htp-rewards"><span className="htp__num">3</span> Optional rewards</h2>
        <p>You never need any of this to have fun. There are two different kinds, run by different people.</p>

        <div className="panel htp__reward">
          <header className="panel__head"><h3>Arcade prizes</h3><span className="htp__pill">Run by COZMC</span></header>
          <p><b>Daily prizes.</b> Each UTC day has one prize game, and the games take turns.{prizeGame && <> Today it’s <b>{prizeGame.title}</b>; <a className="link" href="#/arcade/prizes">which game is on which date</a>.</>} The top three <b>posted Daily Challenge</b> scores on that game when the board closes at 00:00 UTC win <b>{prizes} COZMC</b>.</p>
          <ul>
            <li><b>Doesn’t count:</b> free play, other games, and runs you didn’t post.</li>
            <li><b>Payout:</b> after a one-day review, prizes go to winners’ wallets automatically. Your wallet must be opted in to COZMC to receive them.</li>
            <li><b>Giveaways:</b> the weekly giveaway has ended. When a new one runs, it’s announced on the site and in the Discord.</li>
          </ul>
          <a className="htp__link" href="#/arcade/prizes">Full rules and today’s board →</a>
        </div>

        <PactRewards />

        <div className="panel htp__honest">
          <h3>What doesn’t earn anything</h3>
          <p>Playing, posting scores, or simply holding COZMC <b>doesn’t pay passive rewards</b>. Holding COZMC unlocks cosmetic game skins and a holder tier, and that’s it.</p>
        </div>
      </section>

      {/* 4 ─────────────────────────────────────────────────────────────── */}
      <section className="htp__sec" aria-labelledby="htp-build">
        <h2 id="htp-build"><span className="htp__num">4</span> Help build what’s next</h2>
        <p>COZMC is built with its players. The fastest way to shape it is to talk to us.</p>
        <ol className="htp__steps">
          <li><b>Join the Discord.</b> Say hi; no wallet needed.</li>
          <li><b>Tell us what’s fun and what feels off.</b> A game that’s too hard, a button you couldn’t find, an idea for the next cabinet: all of it helps.</li>
          <li><b><a className="link" href="#/arcade/playtest-lab">Explore the Playtest Lab.</a></b> Help test indie games for free. Apply on the site or say hi in Discord. No wallet needed.</li>
        </ol>
      </section>

      <footer className="htp__end">
        <Ctas where="bottom" />
        <p className="htp__motto">Brick by brick, WE build.</p>
      </footer>
    </article>
  )
}

/** Third-party rewards on Pact, checked live. Shows only farms Pact itself reports as live; never an APR. */
function PactRewards() {
  const { farms } = useChain('farms')
  // farms.data comes from Pact's API, or from a backup list (status 'unknown') when Pact can't be reached: only trust the API
  const fromPact = farms.data?.some(f => f.status !== 'unknown') ?? false
  const live = fromPact ? (farms.data ?? []).filter(f => f.status === 'live') : []

  return (
    <div className="panel htp__reward htp__reward--pact">
      <header className="panel__head"><h3>Rewards on Pact</h3><span className="htp__pill htp__pill--warn">Third party · optional</span></header>
      <p>Pact is a separate Algorand exchange that COZMC doesn’t run. It sometimes offers <b>farms</b>: you stake (lock) tokens with Pact and earn its reward token while they’re staked.</p>

      <div className="htp__status" aria-live="polite">
        <p className="htp__status-h">Live right now, checked with Pact</p>
        {!farms.data && !farms.error ? <p className="muted">Checking Pact…</p>
          : !fromPact ? <p className="muted">Couldn’t reach Pact just now. Check <a href={`${PACT_URL}/farms`} target="_blank" rel="noopener">pact.fi/farms</a> directly.</p>
          : live.length === 0 ? <p>No COZMC farms are live on Pact right now.</p>
          : <FarmList farms={live} apr={false} />}
        {fromPact && live.length > 0 && !live.some(f => f.stakes === PACT_LP_ASSET) && <p className="small muted">No live farm for ALGO/COZMC LP tokens at the moment.</p>}
      </div>

      <ul>
        <li><b>You have to act.</b> Rewards only come from staking in a live farm on Pact. They’re never automatic.</li>
        <li><b>Rewards vary.</b> The rate changes as more or fewer people stake, and every farm has an end date. Pact shows the current rate; we don’t promise one.</li>
        <li><b>Providing liquidity</b> means adding ALGO and COZMC to the <a href={`${PACT_URL}/pool/${PACT_POOL_APP}`} target="_blank" rel="noopener">ALGO/COZMC pool</a> so others can trade. You get a share of trading fees, but if prices move you can end up with less value than if you’d just held, and network fees apply.</li>
        <li><b>Your call.</b> Staking and liquidity carry risk, including smart-contract risk. This isn’t financial advice.</li>
      </ul>
    </div>
  )
}

/** In-page jumps that don't fight the hash router (#/arcade/how-to-play stays the URL). */
function jump(id: string) {
  return (e: MouseEvent) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
}
