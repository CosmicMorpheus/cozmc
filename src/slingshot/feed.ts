/* The live history: every recent launch on the house and what it burned, read from the chain.

   Each launch is two calls to the contract: `bet` (the stake goes in, 1 of it in every 100, or
   whatever the burn share was then, is set aside for the Bonfire) and `settle` (the result, paid at
   once if it escaped). `settle` returns the launch's stake, ring, roll and payout, so the page needs
   nothing but the indexer. The burn share of a launch is the one in force when its bet went in: the
   admin's `set_rules` calls say when it changed. `flush_burn` is the moment the set-aside COZMC
   actually goes to the Bonfire. */
import algosdk from 'algosdk'
import { METHODS, parseOutcome } from './core'

export const START_BURN_BPS = 100      // what the contract sets at creation
const BPS = 10_000n

export type FeedItem =
  | { kind: 'launch'; at: number; round: number; txid: string; player: string; stake: bigint; multiplier: number; won: boolean; payout: bigint; burn: bigint; free: boolean; byKeeper: boolean }
  | { kind: 'flight'; at: number; round: number; txid: string; player: string; stake: bigint; multiplier: number; burn: bigint; free: boolean }
  | { kind: 'bonfire'; at: number; round: number; txid: string; amount: bigint }
  | { kind: 'expired'; at: number; round: number; txid: string; player: string; refund: boolean }

const sel = (m: algosdk.ABIMethod) => btoa(String.fromCharCode(...m.getSelector()))
const SEL = { bet: sel(METHODS.bet), settle: sel(METHODS.settle), claim: sel(METHODS.claim), flush: sel(METHODS.flushBurn), rules: sel(METHODS.setRules), expired: sel(METHODS.resolveExpired) }
const bytes = (b64: string) => Uint8Array.from(atob(b64), c => c.charCodeAt(0))
const u64 = (b64: string) => algosdk.decodeUint64(bytes(b64), 'bigint')
const addr = (b64: string) => algosdk.encodeAddress(bytes(b64))
/** Order within the chain: round, then position in the round. */
const pos = (t: any) => Number(t['confirmed-round']) * 100_000 + Number(t['intra-round-offset'] ?? 0)

/** The burn share in force at each point, from the admin's `set_rules` calls (any order). */
export function burnTimeline(adminTxns: any[]): { at: number; bps: bigint }[] {
  return adminTxns
    .filter(t => t['tx-type'] === 'appl' && t['application-transaction']?.['application-args']?.[0] === SEL.rules)
    .map(t => ({ at: pos(t), bps: u64(t['application-transaction']['application-args'][2]) }))
    .sort((a, b) => a.at - b.at)
}
const bpsAt = (timeline: { at: number; bps: bigint }[], at: number) => timeline.reduce((bps, r) => (r.at < at ? r.bps : bps), BigInt(START_BURN_BPS))

/** Turn the house's recent transactions (newest first, as the indexer gives them) into the history, newest
    first. `stakes` maps a transaction group to the COZMC staked in it, for launches still in flight. */
export function buildFeed(appTxns: any[], timeline: { at: number; bps: bigint }[], stakes = new Map<string, bigint>()): FeedItem[] {
  const txns = appTxns.filter(t => t['tx-type'] === 'appl' && t['confirmed-round'])
  const args = (t: any): string[] => t['application-transaction']?.['application-args'] ?? []
  const freeGroups = new Set(txns.filter(t => args(t)[0] === SEL.claim && t.group).map(t => t.group))
  // the bets in view, by player and nonce (a nonce can be used again once its bet is closed)
  const bets = new Map<string, any[]>()
  for (const t of txns) if (args(t)[0] === SEL.bet) { const key = `${t.sender}:${u64(args(t)[2])}`; bets.set(key, [...(bets.get(key) ?? []), t]) }
  const settled = new Set<string>()
  const out: (FeedItem & { pos: number })[] = []
  for (const t of txns) {
    const a = args(t)
    const base = { at: Number(t['round-time']), round: Number(t['confirmed-round']), txid: String(t.id), pos: pos(t) }
    if (a[0] === SEL.settle) {
      const outcome = parseOutcome((t.logs ?? []).map(bytes))
      if (!outcome) continue
      const player = addr(a[1])
      const bet = (bets.get(`${player}:${u64(a[2])}`) ?? []).filter(b => pos(b) < pos(t)).sort((x, y) => pos(y) - pos(x))[0]
      if (bet) settled.add(bet.id)
      out.push({ kind: 'launch', ...base, player, stake: outcome.stake, multiplier: outcome.multiplier, won: outcome.won, payout: outcome.payout,
        burn: (outcome.stake * bpsAt(timeline, bet ? pos(bet) : pos(t))) / BPS, free: !!bet?.group && freeGroups.has(bet.group), byKeeper: t.sender !== player })
    } else if (a[0] === SEL.flush) {
      const sent = (t['inner-txns'] ?? []).find((i: any) => i['asset-transfer-transaction'])
      if (sent) out.push({ kind: 'bonfire', ...base, amount: BigInt(sent['asset-transfer-transaction'].amount) })
    } else if (a[0] === SEL.expired) {
      out.push({ kind: 'expired', ...base, player: addr(a[1]), refund: bytes(a[3])[0] !== 0 })
    }
  }
  for (const t of txns) {
    if (args(t)[0] !== SEL.bet || settled.has(t.id)) continue
    const stake = (t.group && stakes.get(t.group)) || 0n
    out.push({ kind: 'flight', at: Number(t['round-time']), round: Number(t['confirmed-round']), txid: String(t.id), pos: pos(t), player: t.sender, stake,
      multiplier: Number(u64(args(t)[1])), burn: (stake * bpsAt(timeline, pos(t))) / BPS, free: !!t.group && freeGroups.has(t.group) })
  }
  return out.sort((x, y) => y.pos - x.pos).map(({ pos: _, ...item }) => item as FeedItem)
}

async function getJSON(url: string) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`indexer ${r.status}`)
  return r.json()
}

/** Read the history: the house's latest calls, the COZMC sent to it (for stakes still in flight), and the
    admin's rule changes (to price each launch's burn). Three requests. */
export async function loadFeed(indexer: string, house: { appId: number; assetId: number; address: string; admin: string }, limit = 80): Promise<FeedItem[]> {
  const [recent, adminCalls, transfers] = await Promise.all([
    getJSON(`${indexer}/v2/transactions?application-id=${house.appId}&limit=${limit}`),
    getJSON(`${indexer}/v2/transactions?application-id=${house.appId}&address=${house.admin}&address-role=sender&tx-type=appl&limit=200`),
    getJSON(`${indexer}/v2/transactions?asset-id=${house.assetId}&address=${house.address}&address-role=receiver&tx-type=axfer&limit=${limit}`),
  ])
  const stakes = new Map<string, bigint>()
  for (const t of transfers.transactions ?? []) if (t.group) stakes.set(t.group, BigInt(t['asset-transfer-transaction']?.amount ?? 0))
  return buildFeed(recent.transactions ?? [], burnTimeline(adminCalls.transactions ?? []), stakes)
}
