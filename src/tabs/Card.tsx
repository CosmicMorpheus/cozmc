import { useRef, useState } from 'react'
import { useWallet } from '@txnlab/use-wallet-react'
import { GAMES } from '../arcade/games'
import { useChain } from '../lib/data'
import { gameBoard } from '../lib/boards'
import { TIERS, nextTier, tierOf } from '../lib/tiers'
import { compact, fmt, short } from '../lib/format'
import { burnTotalLabel } from '../lib/bonfire'
import { useNfd } from '../lib/nfd'
import { ACHIEVEMENTS, liveStreak, unlock, useProfile } from '../lib/profile'
import { playerShare } from '../lib/sharePayloads'
import { useHoloTilt } from '../components/HoloCard'
import { Medal, PixelArt } from '../components/Pixel'
import { useMe } from '../components/Wallet'
import { ShareBtn } from '../components/Share'
import { ASA_ID } from '../config'
import { HaystackLink } from '../components/Community'
import { CardMintPanel } from '../cards/CardMint'
import type { CardSnapshotInput } from '../cozmling/account/accountClient'
import type { TabId } from '../App'

/** How loud the foil is, Stardust → Black Hole. */
const FOIL = [0.14, 0.26, 0.4, 0.58, 0.8, 1]

/** When the next card may be minted, short enough for the card's footer: "Dec 27", or the time if it's today. */
function nextMintLabel(iso: string, now = new Date()) {
  const at = new Date(iso)
  return at.toDateString() === now.toDateString()
    ? at.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : at.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function Card({ go }: { go: (t: TabId, sub?: string) => void }) {
  const { activeAddress } = useWallet()
  const { holding: balance, openConnect } = useMe()   // wallet + LP + farms
  const { holders, burns, scores } = useChain('holders', 'burns', 'scores')
  const profile = useProfile()
  const nfd = useNfd(activeAddress)
  const ref = useRef<HTMLDivElement>(null)
  const [flipped, setFlipped] = useState(false)
  const [nextMintAt, setNextMintAt] = useState<string | null>(null)   // one card a week: told by the mint panel
  useHoloTilt(ref)

  const tier = tierOf(activeAddress ? balance ?? 0 : 0)
  const tierNo = TIERS.indexOf(tier)
  const nt = activeAddress && balance != null ? nextTier(tier) : null
  const ranked = (holders.data ?? []).filter(h => !h.excluded)
  const rank = activeAddress ? ranked.findIndex(h => h.address === activeAddress) + 1 : 0
  const burned = activeAddress ? (burns.data ?? []).filter(b => b.sender === activeAddress).reduce((s, b) => s + b.amount, 0) : 0
  const bests = GAMES.map(g => {
    const chain = activeAddress ? gameBoard(g, scores.data ?? []).find(r => r.player === activeAddress)?.score ?? 0 : 0
    return { game: g, best: Math.max(chain, profile.best[g.id] ?? 0), onChain: chain > 0 && chain >= (profile.best[g.id] ?? 0) }
  })
  const streak = liveStreak(profile)
  const earned = ACHIEVEMENTS.filter(a => profile.achievements[a.id])
  const name = activeAddress ? nfd ?? short(activeAddress, 5) : 'Guest player'

  // the card as it shows now, for minting it (src/cards/CardMint.tsx): only once everything on it has loaded from the
  // chain (the holding counts LP and farms only once the holders list is in; rank, burns and on-chain bests need theirs)
  const loaded = [holders, burns, scores].every(s => s.data != null)   // loaded at least once (a later refresh's hiccup keeps it)
  const snapshot: CardSnapshotInput | null = activeAddress && balance != null && loaded ? {
    name, tier: tier.id, holding: balance, rank, holders: ranked.length, burned, streak, bestStreak: profile.streak.best,
    games: bests.map(b => ({ id: b.game.id, title: b.game.title, best: b.best, onChain: b.onChain })),
    badges: { earned: earned.length, total: ACHIEVEMENTS.length },
  } : null

  const stats: [string, string][] = [
    ['Holding', activeAddress && balance != null ? compact(balance) : '—'],
    ['Rank', rank ? `#${rank}` : '—'],
    ['Burned', burnTotalLabel(burned)],
    ['Streak', streak ? `${streak} day${streak === 1 ? '' : 's'}` : '0'],
    ...bests.map(b => [b.game.shortTitle ?? b.game.title, b.best ? compact(b.best) : '—'] as [string, string]),
  ]

  return (
    <>
      <header className="page-head">
        <h1>My player card</h1>
        <p>Your tier, your runs, your fire, on one card. It levels up as you hold, play and burn. Badges live in this browser; tier, rank and burns come from the chain.</p>
      </header>

      <section className="pcard-wrap">
        <div className="pcard-stage">
          {/* the card is read as what it shows; clicking it flips it, and the button below does the same for everyone */}
          <div ref={ref} id="pcard" className={`holo pcard${flipped ? ' is-flipped' : ''}${tier.id === 'blackhole' ? ' pcard--bh' : ''}`}
            style={{ ['--tc' as string]: tier.color, ['--fk' as string]: FOIL[tierNo] }}
            onClick={() => setFlipped(f => !f)}>
            <span className="holo__tilt"><span className="holo__flip">
              <span className="holo__face holo__front pcard__face">
                <span className="pcard__top"><span>COZMC</span><span>Player card</span></span>
                <span className="pcard__window">
                  <PixelArt rows={tier.art} palette={{ a: tier.palette[0], b: tier.palette[1], c: tier.palette[2] }} size={160} className="pcard__art" />
                </span>
                <span className="pcard__name">{name}</span>
                <span className="pcard__tier">{tier.name}{rank > 0 && <em> · #{rank} of {ranked.length}</em>}</span>
                <span className="pcard__stats">
                  {stats.map(([k, v]) => <span key={k}><b>{k}</b><span>{v}</span></span>)}
                </span>
                <span className="pcard__foot"><span>{earned.length}/{ACHIEVEMENTS.length} badges</span>
                  {nextMintAt
                    ? <span className="pcard__next" title={`Your next card can be minted from ${new Date(nextMintAt).toLocaleString()}`}>Next mint {nextMintLabel(nextMintAt)}</span>
                    : <span>ASA {ASA_ID}</span>}</span>
                <span className="holo__shine" /><span className="holo__glitter" /><span className="holo__glare" />
              </span>
              <span className="holo__face holo__back pcard__face pcard__back">
                <span className="pcard__top"><span>Badges</span><span>{earned.length}/{ACHIEVEMENTS.length}</span></span>
                <span className="pcard__medals">
                  {ACHIEVEMENTS.map(a => <span key={a.id}><Medal kind={a.kind} locked={!profile.achievements[a.id]} size={40} /></span>)}
                </span>
                <span className="pcard__foot"><span>{name}</span><span>{tier.name}</span></span>
                <span className="holo__shine" /><span className="holo__glare" />
              </span>
            </span></span>
          </div>
          <button type="button" className="btn btn--ghost btn--sm" aria-controls="pcard" aria-pressed={flipped} onClick={() => setFlipped(f => !f)}>Show badges</button>
          <p className="hint">Move to tilt · click the card to flip</p>
        </div>

        <div className="pcard-side">
          {!activeAddress ? (
            <div className="panel pcard-cta">
              <p>You’re playing as a guest. Your bests and badges are saved in this browser.</p>
              <p className="muted small">Connect a wallet to put your tier, holder rank and burns on the card, and to unlock tier skins in the arcade.</p>
              <button className="btn btn--phos" onClick={openConnect}>Connect wallet</button>
            </div>
          ) : (
            <div className="panel">
              <header className="panel__head"><h2>{tier.name}</h2><span className="muted small">{balance != null ? `${fmt(balance)} COZMC` : '…'}</span></header>
              {nt && balance != null ? (
                <div className="xp" aria-label={`Progress to ${nt.name}`}>
                  <div className="xp__bar"><i style={{ width: `${Math.min(100, ((balance - tier.min) / (nt.min - tier.min)) * 100)}%`, background: nt.color }} /></div>
                  <p className="xp__txt">{fmt(nt.min - balance)} more to <b style={{ color: nt.color }}>{nt.name}</b>: brighter foil and the {nt.name} skin in every game.</p>
                </div>
              ) : <p className="small">Top of the ladder. The whole cosmos is yours.</p>}
              {balance === 0 && <p className="small"><HaystackLink>Get COZMC on Haystack ↗</HaystackLink></p>}
            </div>
          )}

          <div className="panel">
            <header className="panel__head"><h2>Personal bests</h2><button className="link" onClick={() => go('arcade')}>Arcade</button></header>
            <ul className="pb-list">
              {bests.map(b => (
                <li key={b.game.id}><span>{b.game.title}</span><b>{b.best ? fmt(b.best) : '—'}</b><em>{b.onChain ? 'on-chain' : b.best ? 'this browser' : ''}</em></li>
              ))}
              <li><span>Daily streak</span><b>{streak}</b><em>best {profile.streak.best}</em></li>
            </ul>
          </div>

          <div className="row">
            <ShareBtn label="Share my card" className="btn btn--phos" make={() => {
              unlock('show-off')
              return playerShare({ name, tier, tierNo, stats, badges: earned.length, total: ACHIEVEMENTS.length, kinds: earned.map(a => a.kind), streak })
            }} />
          </div>

          <CardMintPanel card={snapshot} onNextMint={setNextMintAt} />
          <p className="muted small pcard__minted-link"><a className="link" href="#/arcade/minted-cards">See every minted card</a></p>
        </div>
      </section>

      <section className="badges" aria-labelledby="badges-title">
        <header className="section-head"><h2 id="badges-title">Badges</h2><p className="muted">{earned.length} of {ACHIEVEMENTS.length} earned</p></header>
        <ul className="badges__grid">
          {ACHIEVEMENTS.map(a => {
            const at = profile.achievements[a.id]
            return (
              <li key={a.id} className={at ? 'is-on' : ''}>
                <Medal kind={a.kind} locked={!at} size={40} />
                <div>
                  <p className="badge__name">{a.secret && !at ? '???' : a.name}</p>
                  <p className="badge__desc">{a.secret && !at ? 'A secret. Old-school gamers will find it.' : a.desc}</p>
                  {at && <p className="badge__when">{new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</p>}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </>
  )
}
