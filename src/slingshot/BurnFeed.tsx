/* The live history on the Slingshot page: every recent launch, who played it, how it ended and what it
   burned, with the transfers to the Bonfire in between. Read from the chain every 20 seconds. */
import { Fragment, useCallback, useEffect, useState } from 'react'
import { loadFeed, type FeedItem } from './feed'
import { APP_ADDRESS, INDEXER_URL, NET, accountLink, txLink } from './config'
import type { House } from './core'
import { useNfd } from '../lib/nfd'
import { ago, compact, fmt, short, toWhole } from '../lib/format'

const cozmc = (base: bigint) => fmt(toWhole(base), 2)

/** HumbleShaman's pixel flame (public/assets/slingshot/flame.png). Decorative: the amount beside it is the text. */
const Flame = ({ total }: { total?: boolean }) => <span className={total ? 'burn-flame burn-flame--total' : 'burn-flame'} aria-hidden="true" />

/** A long total. At large text sizes it may wrap after a thousands comma, never inside a group of digits (as in the Bonfire). */
function Digits({ text }: { text: string }) {
  const [first, ...groups] = text.split(',')
  return <span className="exact">{first}{groups.map((g, i) => <Fragment key={i}>,<wbr />{g}</Fragment>)}</span>
}

function Wallet({ address }: { address: string }) {
  const name = useNfd(address)
  const label = name ?? short(address, 4)
  const href = accountLink(address)
  return href ? <a href={href} target="_blank" rel="noopener" title={address}>{label}</a> : <span title={address}>{label}</span>
}

function Row({ item }: { item: FeedItem }) {
  const link = txLink(item.txid)
  const when = <a className="muted" href={link} target="_blank" rel="noopener" title={new Date(item.at * 1000).toLocaleString()}>{ago(item.at)}</a>
  if (item.kind === 'bonfire') return (
    <li className="sling__feed-fire">
      <span className="sling__feed-burn"><Flame /> {cozmc(item.amount)}</span>
      <span>sent to the <a href="#/community/bonfire">Bonfire</a> and burned for good</span>
      {when}
    </li>
  )
  if (item.kind === 'expired') return (
    <li><span className="sling__feed-burn muted">–</span><span><Wallet address={item.player} />’s launch ran out of time and was closed{item.refund ? ', stake refunded' : ''}</span>{when}</li>
  )
  const flying = item.kind === 'flight'
  return (
    <li className={item.kind === 'launch' && item.won ? 'won' : ''}>
      <span className="sling__feed-burn" title="Set aside for the Bonfire from this launch"><Flame /> {cozmc(item.burn)}</span>
      <span>
        <Wallet address={item.player} /> <span className="muted">{item.free ? 'free launch' : `${compact(toWhole(item.stake))} COZMC`} at</span> <b className="sling__feed-x">{item.multiplier}×</b>
        {' '}{flying ? <span className="muted blink">in flight</span>
          : item.won ? <span className="sling__feed-won">escaped +{compact(toWhole(item.payout))}</span>
          : <span className="sling__feed-lost">swallowed</span>}
        {item.kind === 'launch' && item.byKeeper && <span className="muted small" title="The player closed the page mid-flight; the house’s keeper settled it and paid the player"> · settled by the keeper</span>}
      </span>
      {when}
    </li>
  )
}

export function BurnFeed({ house }: { house: House }) {
  const [items, setItems] = useState<FeedItem[] | null>(null)
  const [down, setDown] = useState(false)
  const [more, setMore] = useState(false)
  const load = useCallback(() => {
    if (!INDEXER_URL) return
    loadFeed(INDEXER_URL, { appId: NET.appId, assetId: NET.assetId, address: APP_ADDRESS, admin: house.admin })
      .then(f => { setItems(f); setDown(false) }, () => setDown(true))
  }, [house.admin])
  useEffect(() => {
    load()
    const t = setInterval(() => { if (!document.hidden) load() }, 20_000)
    return () => clearInterval(t)
  }, [load])
  // read again as soon as the house's own numbers say something new happened
  useEffect(() => { load() }, [house.bets, house.burned, load])
  if (!INDEXER_URL) return null

  const shown = items ? items.slice(0, more ? items.length : 12) : []
  const total = house.burned + house.burnDue
  return (
    <section className="panel sling__feed" aria-label="Live burns">
      <header className="panel__head"><h2>Live burns</h2><span className="muted small">every launch, read from the chain</span></header>
      {/* the total on the burn banner; the flame stays with the first digits (no-break space) */}
      <dl className="sling__burned">
        <div><dt>Burned by Slingshot</dt><dd className="sling__feed-total"><Flame total />{'\u00a0'}<Digits text={cozmc(total)} /> <small>COZMC</small></dd></div>
      </dl>
      <dl className="sling__feed-stats">
        <div><dt>Launches</dt><dd>{fmt(house.bets)}</dd></div>
        <div><dt>Staked</dt><dd>{compact(toWhole(house.wagered))}</dd></div>
        <div><dt>Burn per launch</dt><dd>{house.burnBps / 100}%</dd></div>
      </dl>
      {house.burnDue > 0n && <p className="small muted">{cozmc(house.burnDue)} COZMC of that is set aside and goes to the Bonfire in one transfer once 1,000 or more is waiting.</p>}
      {items == null ? (down ? <p className="small muted">Couldn’t read the history just now. <button className="link" onClick={load}>Try again</button></p> : <p className="small muted">Reading the chain…</p>)
        : items.length === 0 ? <p className="small muted">No launches yet. The first one shows up here within seconds.</p>
        : (
          <>
            <ol className="sling__feed-list" aria-live="polite">{shown.map(i => <Row key={`${i.kind}-${i.txid}`} item={i} />)}</ol>
            {items.length > 12 && <button className="link small" onClick={() => setMore(m => !m)}>{more ? 'Show fewer' : `Show the last ${items.length}`}</button>}
          </>
        )}
    </section>
  )
}
