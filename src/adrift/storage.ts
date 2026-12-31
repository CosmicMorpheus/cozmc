/* Where Adrift keeps its progress: this browser's storage. Every key starts with 'cozmc', so a move to a new
   site address carries it along (src/move/move.ts). */
import { dayAt, valid, type Session } from './engine'
import { validRun, scoreRun, RUN, type Run } from './run'

// v2: missions became 10 minutes long (a saved mission's deadline must match the current length)
export const ADRIFT_KEY = 'cozmc:adrift:v2'
/** The Rescue Run in progress (or the last one played). */
export const RUN_KEY = 'cozmc:adrift:run:v1'
/** Results kept for streaks and personal bests. */
export const STATS_KEY = 'cozmc:adrift:stats:v1'

export function readSaved(): Session | null {
  const raw = localStorage.getItem(ADRIFT_KEY)
  if (!raw) return null
  const s = JSON.parse(raw)
  if (!valid(s)) throw new Error('Invalid saved mission')
  return s
}

/** Today's result in this browser, for the arcade cabinet ('none' if not played today). */
export function adriftToday(): 'none' | 'playing' | 'won' | 'lost' {
  try { const s = readSaved(); return s && s.day === dayAt() ? s.status : 'none' } catch { return 'none' }
}

export function readRun(): Run | null {
  try { const r = JSON.parse(localStorage.getItem(RUN_KEY) ?? 'null'); return validRun(r) ? r : null } catch { return null }
}

/* ---- stats ---- */
export interface Stats {
  version: 1
  /** Daily Rescue results by UTC day number. */
  daily: Record<string, 'won' | 'lost'>
  /** Rescue Run: best score, when it was set, runs finished, and the words of recent runs (so new runs pick others). */
  best: number; bestAt: number | null; runs: number; recent: string[]
  /** The start time of the last run counted, so a run is never counted twice. */
  lastRun?: number
}
const EMPTY: Stats = { version: 1, daily: {}, best: 0, bestAt: null, runs: 0, recent: [] }

export function readStats(): Stats {
  try {
    const s = JSON.parse(localStorage.getItem(STATS_KEY) ?? 'null')
    if (s?.version !== 1 || typeof s.daily !== 'object' || !Number.isFinite(s.best) || !Number.isFinite(s.runs) || !Array.isArray(s.recent)) return structuredClone(EMPTY)
    return s
  } catch { return structuredClone(EMPTY) }
}
const writeStats = (s: Stats) => { try { localStorage.setItem(STATS_KEY, JSON.stringify(s)) } catch { /* stats are a nicety */ } }

/** Note a finished Daily Rescue (once per day). */
export function recordDaily(s: Session) {
  if (s.status === 'playing') return
  const st = readStats()
  if (st.daily[s.day]) return
  st.daily[s.day] = s.status
  writeStats(st)
}

/** Note a finished run: count it, keep its words as recent, and keep the best score. Returns true for a new best. */
export function recordRun(r: Run): boolean {
  if (r.status !== 'over') return false
  const st = readStats(), total = scoreRun(r).total
  if (st.lastRun === r.started) return false
  st.lastRun = r.started
  st.runs += 1
  st.recent = [...r.rescues.map(x => x.word), ...st.recent].slice(0, RUN.explorers * 6)
  const best = total > st.best
  if (best) { st.best = total; st.bestAt = r.ended }
  writeStats(st)
  return best
}

/** Daily Rescue streaks: rescues on days in a row. The current streak still counts until today's mission is lost or missed. */
export function streaks(daily: Stats['daily'], today = dayAt()): { current: number; best: number; rescued: number; played: number } {
  const days = Object.keys(daily).map(Number).filter(Number.isInteger).sort((a, b) => a - b)
  let best = 0, run = 0, prev = NaN
  for (const d of days) {
    run = daily[d] === 'won' ? (d === prev + 1 ? run + 1 : 1) : 0
    best = Math.max(best, run); prev = d
  }
  let current = 0
  for (let d = daily[today] ? today : today - 1; daily[d] === 'won'; d--) current++
  return { current, best, rescued: days.filter(d => daily[d] === 'won').length, played: days.length }
}
