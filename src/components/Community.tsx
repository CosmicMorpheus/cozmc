import type { ReactNode } from 'react'
import { CopyBtn } from './ui'
import { useChainWhenSettled } from '../lib/data'
import type { PactFarm } from '../lib/chain'
import { compact } from '../lib/format'
import { HAYSTACK_INVITE, PACT_LP_ASSET, PACT_POOL_APP, PACT_URL, REWARD_COINS, SOCIAL } from '../config'

/* Community links (Discord, X), shared by the header, Home, Arcade, About and footer. */
const ICON: Record<'discord' | 'x', string> = {
  discord: 'M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.74 19.74 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.042-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.927 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.041.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029ZM8.02 15.331c-1.182 0-2.157-1.086-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.956 2.418-2.157 2.418Zm7.975 0c-1.183 0-2.157-1.086-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.095 2.157 2.42 0 1.332-.946 2.418-2.157 2.418Z',
  x: 'M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z',
}

export function SocialIcon({ name, size = 18 }: { name: 'discord' | 'x'; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d={ICON[name]} /></svg>
}

const META = { discord: { name: 'Discord', verb: 'Join us on Discord' }, x: { name: 'X', verb: 'Follow COZMC on X' } }

/** The community links that are actually set in config, Discord first. */
export const socialLinks = () => (['discord', 'x'] as const).filter(id => SOCIAL[id]).map(id => ({ id, url: SOCIAL[id], ...META[id] }))

/** Small square icon links (header). */
export function Social({ className = '' }: { className?: string }) {
  const links = socialLinks()
  if (!links.length) return null
  return (
    <nav className={`social ${className}`} aria-label="Community">
      {links.map(l => (
        <a key={l.id} className={`social__link social__link--${l.id}`} href={l.url} target="_blank" rel="noopener" aria-label={l.verb} title={l.verb}><SocialIcon name={l.id} /></a>
      ))}
    </nav>
  )
}

/** "Join the Discord" (primary) and "Follow on X" buttons. */
export function CommunityButtons({ size }: { size?: 'sm' }) {
  return (
    <>
      {socialLinks().map((l, i) => (
        <a key={l.id} className={`btn ${i === 0 ? 'btn--discord' : 'btn--ghost'}${size ? ` btn--${size}` : ''}`} href={l.url} target="_blank" rel="noopener">
          <SocialIcon name={l.id} size={size ? 14 : 16} /> {l.id === 'discord' ? 'Join the Discord' : 'Follow on X'}
        </a>
      ))}
    </>
  )
}

/** A link to Haystack. Every one uses COZMC's invite, which earns the community Haystack's referral rewards, so it
    says so right beside the link. (HaystackPanel explains the invite in its own words and doesn't need this.) */
export function HaystackLink({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <span className="ref-link">
      <a className={className} href={HAYSTACK_INVITE} target="_blank" rel="noopener">{children}</a> <span className="ref-note">(referral link)</span>
    </span>
  )
}

export function HaystackPanel() {
  return (
    <div className="haystack">
      <a className="haystack__logo" href={HAYSTACK_INVITE} target="_blank" rel="noopener" aria-label="Open Haystack with the COZMC invite">
        <img src="/assets/haystack-logo.png" alt="Haystack logo" width={180} height={180} loading="lazy" />
      </a>
      <div className="haystack__body">
        <p className="haystack__kicker">Trade on Algorand</p>
        <h3>Explore Haystack</h3>
        <p>Haystack is the easy way to discover, buy, and trade tokens on Algorand, including COZMC. Sign up with our invite and your trades help support the community through Haystack’s referral rewards.</p>
        <div className="row">
          <a className="btn btn--hay" href={HAYSTACK_INVITE} target="_blank" rel="noopener">Join with our invite ↗</a>
          <CopyBtn text={HAYSTACK_INVITE} what="Invite link" label="Copy link" />
        </div>
      </div>
    </div>
  )
}

/** "Feb 7, 2027": a farm's last day, which is a UTC date. */
const lastDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** Farms from the backup list (Pact unreachable) that pay a known reward and haven't passed their last day.
    These are never called live: the row says to check Pact. */
export const backupRewardFarms = (farms: PactFarm[]) => {
  const today = new Date().toISOString().slice(0, 10)
  return farms.filter(f => f.status === 'unknown' && f.rewards.length > 0 && f.ends != null && today <= f.ends)
}

/** The reward tokens' coins, overlapping, for the ones we have a picture of. */
function RewardCoins({ rewards }: { rewards: string[] }) {
  const coins = rewards.map(r => REWARD_COINS[r.toUpperCase()]).filter(Boolean)
  if (!coins.length) return null
  return (
    <span className="farms__coins" aria-hidden="true">
      {coins.map(c => <img key={c.name} src={c.src} srcSet={c.srcSet} sizes="44px" alt="" width={44} height={44} loading="lazy" decoding="async" />)}
    </span>
  )
}

/** Pact farms as rows that open the farm on Pact: the reward coin, what to stake and what it earns.
    Live farms show Pact's APR (when `apr` is on); backup farms (Pact unreachable) say to check Pact instead. */
export function FarmList({ farms, apr = true }: { farms: PactFarm[]; apr?: boolean }) {
  if (!farms.length) return null
  const rate = (n: number) => `${n >= 10 ? compact(Math.round(n * 100)) : Math.round(n * 100)}%`
  return (
    <ul className="farms">
      {farms.map(f => {
        const lp = f.stakes === PACT_LP_ASSET, live = f.status === 'live'
        const earns = f.rewards.length ? f.rewards.join(' + ') : null
        return (
          <li key={f.id}>
            <a className={live ? 'is-live' : 'is-unconfirmed'} href={`${PACT_URL}/farm/${f.id}`} target="_blank" rel="noopener">
              <RewardCoins rewards={f.rewards} />
              <span className="farms__text">
                <span className="farms__name">{lp ? 'Stake ALGO/COZMC LP' : 'Stake COZMC'}{earns && <>, earn <b>{earns}</b></>}</span>
                <span className="farms__meta">
                  {live
                    ? <>{lp ? 'ALGO/COZMC LP farm' : 'COZMC farm'} on Pact{f.tvlUsd != null && `, $${compact(Math.round(f.tvlUsd))} staked`}</>
                    : <>{lp ? 'ALGO/COZMC LP farm' : 'COZMC farm'} on Pact{f.ends && `, until ${lastDay(f.ends)}`}. Couldn’t reach Pact to confirm it’s live.</>}
                </span>
                <span className="farms__go">{live ? 'Stake on Pact' : 'Check it on Pact'} ↗</span>
              </span>
              {live && (
                <span className="farms__side">
                  {apr && f.apr != null ? <span className="farms__apr">{rate(f.apr)} <small>APR now</small></span> : <span className="farms__live">Live</span>}
                </span>
              )}
            </a>
          </li>
        )
      })}
    </ul>
  )
}

/** Pact.fi: add ALGO/COZMC liquidity, or stake in a COZMC farm. Pact is a third party; which farms are live, and
    their APRs, come live from Pact. Only farms Pact reports as live are listed as live, and nothing here claims a farm
    is live when Pact can't be reached: then farms from the backup list that are still within their dates are shown
    with "check Pact". */
export function PactPanel() {
  const { farms } = useChainWhenSettled('farms')   // low on Home and About: after the first screen
  const all = farms.data ?? []
  const known = all.some(f => f.status !== 'unknown')    // false: Pact's API is down and these are the backup list
  const live = all.filter(f => f.status === 'live')
  const backup = known ? [] : backupRewardFarms(all)
  const liveCozmc = live.filter(f => f.stakes !== PACT_LP_ASSET), liveLp = live.filter(f => f.stakes === PACT_LP_ASSET)
  const farmLine = !farms.data ? ''
    : !known ? (backup.length ? ' Pact also runs a COZMC farm, below.' : ' Check Pact for any farms that are live right now.')
    : liveCozmc.length && liveLp.length ? ' Pact also has live farms for COZMC and for LP tokens, below.'
    : liveCozmc.length ? ' Pact also has a live farm for COZMC, below. There’s no live farm for LP tokens right now.'
    : liveLp.length ? ' Pact also has a live farm for LP tokens, below. There’s no live farm for COZMC on its own right now.'
    : ' No COZMC farms are live on Pact right now.'
  return (
    <div className="pactp">
      <a className="pactp__logo" href={PACT_URL} target="_blank" rel="noopener" aria-label="Open Pact.fi">
        <img src="/assets/pact-logo.png" alt="Pact logo" width={200} height={200} loading="lazy" />
      </a>
      <div className="pactp__body">
        <p className="pactp__kicker">Optional · run by Pact</p>
        <h3>COZMC on Pact</h3>
        <p>Pact.fi is a separate Algorand exchange. Adding ALGO/COZMC liquidity earns a share of the pool’s trading fees.{farmLine} Staked COZMC still counts toward your rank on the Holders board.</p>
        <FarmList farms={live.length ? live : backup} />
        <p className="pactp__fine">Rewards vary, aren’t guaranteed and farms end. If prices move, liquidity can be worth less than just holding, and network fees apply. This isn’t financial advice.</p>
        <div className="row">
          <a className="btn btn--pact" href={`${PACT_URL}/pool/${PACT_POOL_APP}?action=add`} target="_blank" rel="noopener">Add liquidity ↗</a>
          <a className="btn btn--ghost" href={`${PACT_URL}/farms`} target="_blank" rel="noopener">All farms ↗</a>
        </div>
      </div>
    </div>
  )
}

/** Small Pact.fi button, next to the Haystack one. */
export function PactButton({ className = 'btn btn--ghost btn--sm' }: { className?: string }) {
  return (
    <a className={className} href={`${PACT_URL}/pool/${PACT_POOL_APP}`} target="_blank" rel="noopener">
      <img src="/assets/pact-logo.png" alt="" width={18} height={18} loading="lazy" /> Pact.fi ↗
    </a>
  )
}
