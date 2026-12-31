/* ============================================================
   ADRIFT: RESCUE RUN (rules engine).
   Five explorers, each with their own word, and ten minutes for the whole
   run. Each explorer has six signal bars: a wrong letter (or a hint) costs
   one, and the sixth snaps their tether. Win or lose, the next explorer's
   signal comes in straight away, until all five are done or time runs out.
   Just for fun: no wallet, no prizes; the best score lives in this browser.

   Score: rescues first, then accuracy, then speed.
     each explorer rescued          +100,000
     each signal bar left on them     +1,000
     all five home: each second left      +1
   So five rescues always beat four, whatever the bars or the clock.
   ============================================================ */
import { canHint, hintLetter, missesOf, type Status } from './engine'
import { RUN_WORDS } from './words'

export const RUN = { explorers: 5, seconds: 600, misses: 6 }
export const POINTS = { rescue: 100_000, bar: 1_000, second: 1 }
/** The highest score a run can reach (every explorer home, no misses, no time used). */
export const MAX_SCORE = RUN.explorers * (POINTS.rescue + RUN.misses * POINTS.bar) + RUN.seconds * POINTS.second

/** One explorer. `waiting` until the one before is done. */
export interface Rescue { word: string; guesses: string[]; hint: string | null; status: Status | 'waiting'; ended: number | null }
export interface Run { version: 1; started: number; deadline: number; rescues: Rescue[]; status: 'playing' | 'over'; ended: number | null }

/** Pick `n` different words, preferring ones not in `recent` (words seen in the last few runs). */
export function pickWords(n: number, recent: readonly string[] = [], random = Math.random): string[] {
  const fresh = RUN_WORDS.filter(w => !recent.includes(w)), pool = fresh.length >= n ? fresh : [...RUN_WORDS]
  const out: string[] = []
  while (out.length < n) {
    const w = pool.splice(Math.floor(random() * pool.length), 1)[0]
    out.push(w)
  }
  return out
}

export function createRun(now: number, recent: readonly string[] = [], random = Math.random): Run {
  const words = pickWords(RUN.explorers, recent, random)
  return {
    version: 1, started: now, deadline: now + RUN.seconds * 1000, status: 'playing', ended: null,
    rescues: words.map((word, i) => ({ word, guesses: [], hint: null, status: i === 0 ? 'playing' : 'waiting', ended: null })),
  }
}

/** The explorer being rescued now (null once the run is over). */
export const currentIndex = (r: Run) => r.rescues.findIndex(x => x.status === 'playing')

const ok = (x: any) => !!x && typeof x.word === 'string' && /^[A-Z]{4,7}$/.test(x.word) && Array.isArray(x.guesses) &&
  x.guesses.every((c: unknown) => typeof c === 'string' && /^[A-Z]$/.test(c)) && new Set(x.guesses).size === x.guesses.length &&
  (x.hint === null || (typeof x.hint === 'string' && x.guesses.includes(x.hint) && x.word.includes(x.hint))) &&
  ['playing', 'won', 'lost', 'waiting'].includes(x.status)

/** Is this a well-formed saved run? */
export function validRun(r: any): r is Run {
  return !!r && r.version === 1 && Number.isFinite(r.started) && r.deadline === r.started + RUN.seconds * 1000 &&
    Array.isArray(r.rescues) && r.rescues.length === RUN.explorers && r.rescues.every(ok) &&
    ['playing', 'over'].includes(r.status) && r.rescues.filter((x: Rescue) => x.status === 'playing').length === (r.status === 'playing' ? 1 : 0)
}

/** Finish the current explorer if their word is found or their bars are gone, and bring in the next. */
function settle(r: Run, now: number) {
  const i = currentIndex(r)
  if (i < 0) return
  const x = r.rescues[i]
  if ([...x.word].every(c => x.guesses.includes(c))) x.status = 'won'
  else if (missesOf(x, x.word) >= RUN.misses) x.status = 'lost'
  if (x.status === 'playing') return
  x.ended = now
  const next = r.rescues[i + 1]
  if (next) next.status = 'playing'
  else { r.status = 'over'; r.ended = now }
}

/** Move a run on to `now`: when time is up, the explorer on the line is lost and the run ends. */
export function tickRun(r0: Run, now: number): Run {
  const r: Run = structuredClone(r0)
  if (r.status === 'over' || now < r.deadline) return r
  const i = currentIndex(r)
  if (i >= 0) { r.rescues[i].status = 'lost'; r.rescues[i].ended = r.deadline }
  r.status = 'over'; r.ended = r.deadline
  return r
}

/** Guess a letter for the explorer on the line. Repeats and finished runs change nothing. */
export function guessRun(r0: Run, now: number, letter: string): Run {
  const r = tickRun(r0, now), i = currentIndex(r)
  if (i < 0 || !/^[A-Z]$/.test(letter) || r.rescues[i].guesses.includes(letter)) return r
  r.rescues[i].guesses.push(letter)
  settle(r, now)
  return r
}

export const canHintRun = (r: Run) => { const i = currentIndex(r); return i >= 0 && canHint(r.rescues[i], r.rescues[i].word, RUN.misses) }
/** Use the current explorer's hint: one hidden letter for one signal bar. */
export function hintRun(r0: Run, now: number): Run {
  const r = tickRun(r0, now)
  if (!canHintRun(r)) return r
  const x = r.rescues[currentIndex(r)], letter = hintLetter(x.word, x.guesses)
  x.guesses.push(letter); x.hint = letter
  settle(r, now)
  return r
}

export interface RunScore { rescued: number; bars: number; seconds: number; total: number }
/** A run's score so far (time counts only once all five are home). */
export function scoreRun(r: Run): RunScore {
  const won = r.rescues.filter(x => x.status === 'won')
  const bars = won.reduce((n, x) => n + RUN.misses - missesOf(x, x.word), 0)
  const seconds = r.status === 'over' && won.length === RUN.explorers ? Math.max(0, Math.floor((r.deadline - r.ended!) / 1000)) : 0
  return { rescued: won.length, bars, seconds, total: won.length * POINTS.rescue + bars * POINTS.bar + seconds * POINTS.second }
}
