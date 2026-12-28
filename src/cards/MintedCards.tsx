/* Arcade › Minted cards (#/arcade/minted-cards): every player card minted as an NFT, newest first, with its picture,
   number, name, tier and the day it was taken, and a link to the asset on the Algorand explorer.
   From /api/cards (netlify/functions/cards.mts), public and read-only: no wallet needed, and nothing the NFTs don't
   already show (never the wallet a card was minted for; the explorer shows who holds it now). Where card minting is
   switched off the page says so. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { TIERS } from '../lib/tiers'

export type MintedCard = {
  serial: number; name: string | null; tier: string | null; tierName: string | null
  takenAt: string | null; assetId: number | null; explorer: string | null; image: string
}
type Page = { network: 'mainnet' | 'testnet'; cards: MintedCard[]; next: number | null }
type State =
  | { kind: 'loading' }
  | { kind: 'off' }
  | { kind: 'failed' }
  | { kind: 'ready'; network: Page['network']; cards: MintedCard[]; next: number | null; more: 'idle' | 'loading' | 'failed' }

async function fetchPage(before: number | null, signal?: AbortSignal): Promise<Page | 'off'> {
  const res = await fetch(before ? `/api/cards?before=${before}` : '/api/cards', { signal, credentials: 'omit' })
  if (res.status === 404) return 'off'
  if (!res.ok) throw new Error(`cards ${res.status}`)
  const page = await res.json() as Page
  if (!Array.isArray(page?.cards)) throw new Error('cards shape')
  return page
}

/** "Dec 24, 2026", in the reader's own way of writing dates. */
const day = (iso: string | null) => {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
}

export function MintedCards() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const loads = useRef<AbortController | null>(null)

  const load = useCallback(() => {
    loads.current?.abort()
    const task = loads.current = new AbortController()
    setState({ kind: 'loading' })
    fetchPage(null, task.signal).then(
      page => { if (!task.signal.aborted) setState(page === 'off' ? { kind: 'off' } : { kind: 'ready', ...page, more: 'idle' }) },
      () => { if (!task.signal.aborted) setState({ kind: 'failed' }) },
    )
  }, [])
  useEffect(() => { load(); return () => loads.current?.abort() }, [load])

  const loadMore = () => {
    if (state.kind !== 'ready' || !state.next || state.more === 'loading') return
    const from = state.next
    setState({ ...state, more: 'loading' })
    fetchPage(from).then(
      page => setState(s => s.kind !== 'ready' ? s : page === 'off' ? { kind: 'off' }
        // a card already shown never appears twice, even if a page came back twice
        : { ...s, cards: [...s.cards, ...page.cards.filter(c => !s.cards.some(x => x.serial === c.serial))], next: page.next, more: 'idle' }),
      () => setState(s => s.kind === 'ready' ? { ...s, more: 'failed' } : s),
    )
  }

  return (
    <article className="minted">
      <header className="page-head">
        <h1>Minted player cards</h1>
        <p>Every player card minted as an NFT, newest first. Each is a snapshot of a player’s card on the day it was minted, held in their wallet on Algorand.</p>
      </header>

      {state.kind === 'loading' && <p className="state state--load" role="status"><span className="blink">▮</span> Loading the minted cards…</p>}
      {state.kind === 'failed' && <p className="state state--err" role="alert">The minted cards couldn’t be loaded. <button className="link" onClick={load}>Try again</button></p>}
      {state.kind === 'off' && <div className="empty"><p>Player card minting isn’t switched on here.</p></div>}
      {state.kind === 'ready' && (
        <>
          {state.network === 'testnet' && <p className="minted__note">TestNet rehearsal: these cards have no value.</p>}
          {state.cards.length === 0
            ? <div className="empty"><p>No cards have been minted yet. Yours could be the first.</p><a className="btn btn--gold btn--sm" href="#/arcade/card">Mint my card</a></div>
            : <ul className="minted__grid">{state.cards.map(c => <Tile key={c.serial} card={c} />)}</ul>}
          {state.next != null && (
            <div className="minted__more">
              <button className="btn btn--sm" onClick={loadMore} disabled={state.more === 'loading'}>
                {state.more === 'loading' ? 'Loading…' : 'Show older cards'}
              </button>
              {state.more === 'failed' && <span className="muted small" role="alert"> Couldn’t load more. Try again.</span>}
            </div>
          )}
          {state.cards.length > 0 && <p className="minted__mine"><a className="link" href="#/arcade/card">Mint your own card</a></p>}
        </>
      )}
    </article>
  )
}

function Tile({ card }: { card: MintedCard }) {
  const tier = TIERS.find(t => t.id === card.tier)
  const taken = day(card.takenAt)
  const title = `Player Card #${card.serial}`
  return (
    <li className="minted__card" style={tier ? { ['--tier' as string]: tier.color } : undefined}>
      <img src={card.image} alt={`${title}${card.name ? `, the player card of ${card.name}` : ''}${card.tierName ? `, ${card.tierName} tier` : ''}`}
        loading="lazy" decoding="async" width={1000} height={1400} />
      <div className="minted__info">
        <b>{title}</b>
        {card.name && <span className="minted__name">{card.name}</span>}
        <span className="minted__meta">
          {card.tierName && <span className="minted__tier">{card.tierName}</span>}
          {taken && <span>{taken}</span>}
        </span>
        {card.explorer
          ? <a className="link small" href={card.explorer} target="_blank" rel="noreferrer" title={`Algorand asset ${card.assetId}`} aria-label={`${title} on the Algorand explorer (asset ${card.assetId})`}>View on Algorand</a>
          : <span className="muted small">Minting…</span>}
      </div>
    </li>
  )
}
