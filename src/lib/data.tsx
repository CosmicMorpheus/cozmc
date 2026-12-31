import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { fetchAsset, fetchBonfireTotal, fetchBurns, fetchDailyPayouts, fetchFreeTickets, fetchHolders, fetchPactFarms, fetchPetNotes, fetchPrizePayments, fetchRound, fetchScores } from './chain'
import { joinScoresAndBurns } from './boards'
import { useSettled } from './settled'

/* One shared cache of on-chain data for every tab. A component asks for the parts it shows,
   useChain('holders', 'burned'); each part loads the first time something on screen asks for it, is fetched again
   while something still shows it and the tab is visible, and is kept for the next component that asks. So a page
   downloads only what it shows: the gallery never fetches the leaderboards, and Home never fetches the Pact farms. */

interface Slot<T> { data: T | null; error: string | null; loading: boolean }
const empty = <T,>(): Slot<T> => ({ data: null, error: null, loading: true })

const FETCH = {
  asset: fetchAsset, holders: fetchHolders, burns: fetchBurns, burned: fetchBonfireTotal, scores: fetchScores,
  farms: fetchPactFarms, tickets: fetchFreeTickets, prizes: fetchPrizePayments, pets: fetchPetNotes, payouts: fetchDailyPayouts,
}
export type SlotKey = keyof typeof FETCH
export type Slots = { [K in SlotKey]: Slot<Awaited<ReturnType<(typeof FETCH)[K]>>> }
export const SLOT_KEYS = Object.keys(FETCH) as SlotKey[]
export const emptySlots = () => Object.fromEntries(SLOT_KEYS.map(k => [k, empty()])) as Slots

/** How often a part on screen is fetched again while the tab is visible. The token's own details never change. The list of holders costs the free public service most (54 of its units, chain.ts), stands
    on every page (the ticker), and hardly changes: after a visitor's own burn or trade it is fetched at once all the same (reload). */
export const EVERY: Record<SlotKey, number> = {
  asset: Infinity, holders: 600_000, farms: 120_000,
  burns: 45_000, burned: 45_000, scores: 45_000, tickets: 45_000, prizes: 45_000, pets: 45_000, payouts: 45_000,
}
/** A paid score counts only once the burn in its group is found, and a burn shows the score it paid for
    (joinScoresAndBurns), so these two always load together. */
const TOGETHER: Partial<Record<SlotKey, SlotKey[]>> = { scores: ['burns'], burns: ['scores'] }
/** The live block round, while something shows it. (Every 4 seconds, as it was, that was three quarters of an open page's questions.) */
const ROUND_EVERY = 12_000

export type ChainKey = SlotKey | 'round'
type ReloadWhat = 'holders' | 'burns' | 'scores' | 'giveaway' | 'all'
/** After a burn the holders change too; 'all' is everything. */
const RELOADS: Record<ReloadWhat, SlotKey[]> = {
  holders: ['holders'], burns: ['burns', 'burned', 'holders'], scores: ['scores', 'burns'], giveaway: ['tickets', 'prizes', 'pets', 'payouts'], all: SLOT_KEYS,
}

export interface ChainData extends Slots {
  round: number | null
  /** Fetch again now what is on screen; anything not on screen is fetched when it next is. */
  reload: (what: ReloadWhat) => void
}

interface Meta { wanted: number; at: number; busy: boolean; stale: boolean; hasData: boolean; seq: number }

/** The loading side of the cache: which parts are on screen, when each was last fetched, the round's timer. Plain
    functions around React's state setters, made once per provider. Exported for tests, which pass their own fetchers. */
export function createChainLoader(
  setSlots: (update: (s: Slots) => Slots) => void, setRound: (round: number) => void,
  { fetchers = FETCH, roundFetcher = fetchRound }: { fetchers?: { [K in SlotKey]: () => Promise<unknown> }; roundFetcher?: () => Promise<number> } = {},
) {
  const meta = Object.fromEntries(SLOT_KEYS.map(k => [k, { wanted: 0, at: 0, busy: false, stale: false, hasData: false, seq: 0 }])) as Record<SlotKey, Meta>
  const round = { wanted: 0, gen: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined }
  const hidden = () => typeof document !== 'undefined' && document.hidden

  /** quiet = keep showing what we have, no spinner */
  function load(key: SlotKey, quiet: boolean) {
    const m = meta[key], seq = ++m.seq
    m.busy = true; m.stale = false; m.at = Date.now()
    if (!quiet) setSlots(s => (s[key].loading ? s : { ...s, [key]: { ...s[key], loading: true } }))
    fetchers[key]().then(
      // (nothing new: the very same data. Then nothing on the page is worked out or drawn again)
      data => { if (seq !== m.seq) return; m.busy = false; m.hasData = true; setSlots(s => s[key].data === data && !s[key].error && !s[key].loading ? s : { ...s, [key]: { data, error: null, loading: false } }) },
      (e: unknown) => {
        if (seq !== m.seq) return
        m.busy = false
        setSlots(s => ({ ...s, [key]: { data: s[key].data, error: (e as Error | undefined)?.message ?? 'Failed to load', loading: false } }))
      },
    )
  }
  /** Fetch a part someone wants if it was never fetched, is known to be out of date, or is older than its rhythm. */
  function freshen(key: SlotKey, now: number) {
    const m = meta[key]
    if (m.busy) return
    if (m.at === 0 || m.stale) load(key, false)
    else if (now - m.at >= (m.hasData ? EVERY[key] : Math.min(EVERY[key], 45_000))) load(key, m.hasData)
  }

  function startRound() {
    const gen = ++round.gen
    const tick = async () => {
      if (gen !== round.gen) return
      if (!hidden()) { try { const r = await roundFetcher(); if (gen === round.gen) setRound(r) } catch { /* retry next tick */ } }
      if (gen === round.gen) round.timer = setTimeout(tick, ROUND_EVERY)
    }
    void tick()
  }
  function stopRound() { round.gen++; clearTimeout(round.timer) }

  return {
    /** Ask for some parts; returns the function that says they're no longer shown. */
    subscribe(keys: readonly ChainKey[]): () => void {
      const slots = new Set<SlotKey>()
      let wantsRound = false
      for (const k of keys) {
        if (k === 'round') wantsRound = true
        else for (const s of [k, ...(TOGETHER[k] ?? [])]) slots.add(s)
      }
      const now = Date.now()
      for (const k of slots) { meta[k].wanted++; freshen(k, now) }
      if (wantsRound && round.wanted++ === 0) startRound()
      let done = false
      return () => {
        if (done) return
        done = true
        for (const k of slots) meta[k].wanted--
        if (wantsRound && --round.wanted === 0) stopRound()
      }
    },
    reload(what: ReloadWhat) {
      for (const k of RELOADS[what]) {
        if (meta[k].wanted > 0) load(k, false)
        else meta[k].stale = true
      }
    },
    /** Keep what's on screen fresh: run every few seconds. */
    refresh() {
      if (hidden()) return
      const now = Date.now()
      for (const k of SLOT_KEYS) if (meta[k].wanted > 0) freshen(k, now)
    },
    stop() { stopRound() },
  }
}
type ChainLoader = ReturnType<typeof createChainLoader>

const DataCtx = createContext<ChainData | null>(null)
const LoaderCtx = createContext<ChainLoader | null>(null)

export function ChainDataProvider({ children }: { children: ReactNode }) {
  const [slots, setSlots] = useState<Slots>(emptySlots)
  const [round, setRound] = useState<number | null>(null)
  const [loader] = useState(() => createChainLoader(setSlots, setRound))

  useEffect(() => {
    const t = setInterval(loader.refresh, 5000)
    return () => { clearInterval(t); loader.stop() }
  }, [loader])

  // A paid score only counts once the burn in its transaction group is found (see joinScoresAndBurns).
  const { scores: rawScores, burns: rawBurns } = slots
  const [scores, burns] = useMemo((): [Slots['scores'], Slots['burns']] => {
    if (!rawScores.data || !rawBurns.data) return [{ data: null, error: rawScores.error ?? rawBurns.error, loading: rawScores.loading || rawBurns.loading }, rawBurns]
    const j = joinScoresAndBurns(rawScores.data, rawBurns.data)
    return [{ ...rawScores, data: j.scores }, { ...rawBurns, data: j.burns }]
  }, [rawScores, rawBurns])

  const value = useMemo((): ChainData => ({ ...slots, scores, burns, round, reload: loader.reload }), [slots, scores, burns, round, loader])
  return <LoaderCtx.Provider value={loader}><DataCtx.Provider value={value}>{children}</DataCtx.Provider></LoaderCtx.Provider>
}

const NONE: readonly ChainKey[] = []

function useChainKeys(wanted: readonly ChainKey[]): ChainData {
  const data = useContext(DataCtx), loader = useContext(LoaderCtx)
  if (!data || !loader) throw new Error('useChain outside ChainDataProvider')
  const id = wanted.join(',')
  useEffect(() => loader.subscribe(id ? (id.split(',') as ChainKey[]) : NONE), [loader, id])
  return data
}

/** The on-chain parts this component shows (and `reload`). Each loads when first asked for. */
export function useChain<K extends ChainKey>(...keys: K[]): Pick<ChainData, K | 'reload'> {
  return useChainKeys(keys)
}

/** Like useChain, but asks only while `when` is true (a wallet's tier, say, only once one is connected). Until then
    each part reads as loading, unless something else on the page has already loaded it. */
export function useChainIf<K extends ChainKey>(when: boolean, ...keys: K[]): Pick<ChainData, K | 'reload'> {
  return useChainKeys(when ? keys : NONE)
}

/** Like useChain, for what can wait: asks once the page has settled (src/lib/settled.ts), so the first screen loads first. */
export function useChainWhenSettled<K extends ChainKey>(...keys: K[]): Pick<ChainData, K | 'reload'> {
  return useChainIf(useSettled(), ...keys)
}
