import { useMemo, type ReactNode } from 'react'
import { GAMES } from '../arcade/games'
import { plausible } from '../arcade/types'
import { useChainWhenSettled } from '../lib/data'
import { dailyNo } from '../lib/daily'
import { tierOf } from '../lib/tiers'
import { ago, fmt } from '../lib/format'
import { burnTotalLabel } from '../lib/bonfire'
import { Addr } from './ui'
import { Flame, Icon } from './Pixel'
import { useCelebration } from '../lib/milestones'
const reduceMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/* The live wire under the header: burns, posted runs and new holders, newest first. */
const BLOCK_S = 2.8      // approx. Algorand block time, to date opt-ins (the indexer only gives their round)

type Item = { key: string; round: number; time: number; node: ReactNode }

export function Ticker() {
  // the ticker is on every page but never the point of it: its data loads once the first screen has
  const { burns, scores, holders, round } = useChainWhenSettled('burns', 'scores', 'holders', 'round')

  const activity = useMemo(() => {
    const out: Item[] = []
    const now = Date.now() / 1000
    for (const b of burns.data ?? []) if (!b.arcade) out.push({   // arcade burns ride along on their score's line
      key: `b${b.txid}`, round: b.round, time: b.time,
      node: <><Flame size={11} /> <Addr address={b.sender} link={false} /> burned <b className="fire">{burnTotalLabel(b.amount)}</b>{b.wish && <q>{b.wish.length > 48 ? `${b.wish.slice(0, 46).trim()}…` : b.wish}</q>}</>,
    })
    for (const s of scores.data ?? []) {
      const g = GAMES.find(x => x.id === s.game)
      if (!g || !plausible(g, s.score, s.ms, s.time, s.day)) continue
      out.push({
        key: `s${s.txid}`, round: s.round, time: s.time,
        node: <><Icon name="arcade" size={11} /> <Addr address={s.player} link={false} /> scored <b className="phos">{fmt(s.score)}</b> in {g.title}{s.day != null && <em> · Daily #{dailyNo(s.day)}</em>}{s.burned ? <> · burned <b className="fire">{burnTotalLabel(s.burned)}</b></> : null}</>,
      })
    }
    if (round) for (const h of holders.data ?? []) {
      if (h.excluded || !h.since) continue
      const t = tierOf(h.amount)
      out.push({
        key: `h${h.address}`, round: h.since, time: now - (round - h.since) * BLOCK_S,
        node: <><Icon name="holders" size={11} /> <Addr address={h.address} link={false} /> joined, now <b style={{ color: t.color }}>{t.name}</b></>,
      })
    }
    return out.sort((a, b) => b.round - a.round).slice(0, 24)
  }, [burns.data, scores.data, holders.data, round != null])   // eslint-disable-line react-hooks/exhaustive-deps
  // a burn goal just reached leads the wire while it's celebrated (BURN_MILESTONES in config.ts)
  const party = useCelebration()
  const items = party ? [{
    key: `m${party.amount}`, round: Infinity, time: Date.parse(party.reached) / 1000,
    node: <span className="ticker__milestone"><Flame size={11} /> <b className="fire">{fmt(party.amount)} COZMC</b> burned together · the community did it</span>,
  }, ...activity] : activity

  // While the first activity loads, the strip keeps its place (empty), so the page doesn't jump down when it arrives.
  // With too little activity once loaded, there's no strip at all.
  const pending = items.length < 3 && (burns.loading || scores.loading) && !burns.error && !scores.error
  if (items.length < 3 && !pending) return null
  const row = (dup: boolean) => items.map(i => (
    <li key={i.key + (dup ? '-2' : '')} aria-hidden={dup || undefined}>{i.node}<time>{ago(i.time)}</time></li>
  ))
  return (
    <div className={`ticker${pending ? ' is-loading' : ''}`} role="region" aria-label="Recent activity on-chain" aria-busy={pending || undefined}>
      <span className="ticker__live"><i />Live</span>
      {/* with reduced motion it stops scrolling by itself and scrolls by hand, so keyboards need to reach it */}
      <div className="ticker__view" tabIndex={reduceMotion() && !pending ? 0 : undefined}>
        {!pending && <ul className="ticker__track" style={{ ['--n' as string]: items.length }}>{row(false)}{row(true)}</ul>}
      </div>
    </div>
  )
}
