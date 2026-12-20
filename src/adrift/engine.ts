/* ============================================================
   ADRIFT: the daily word rescue (rules engine).
   One shared word per UTC day; ten minutes and six missed letters to
   find it. A session is saved in this browser and tied to the day it
   started, so a mission that crosses midnight finishes on its word.
   No wallet, rewards or on-chain scores: it's just for fun. The daily
   limit lives in browser storage, so clearing it or switching browsers
   gets around it; don't attach rewards without a server-side check.
   ============================================================ */
import { rng } from '../lib/daily'

export const CONFIG = { seconds: 600, misses: 6 }
/** How long a mission lasts, in words: "10 minutes" (or "90 seconds"). */
export const durationText = (sec = CONFIG.seconds) => sec % 60 === 0 && sec >= 120 ? `${sec / 60} minutes` : `${sec} seconds`
/** "4m 12s" / "37s": how long a finished mission took. */
export const tookText = (ms: number) => { const s = Math.ceil(ms / 1000); return s >= 60 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s` : `${s}s` }
export const DAY = 86_400_000
export const dayAt = (now = Date.now()) => Math.floor(now / DAY)

export const WORDS = [...new Set(
  'APPLE BEACH BREAD BRAVE BRIDGE BRIGHT CANDLE CHAIR CHERRY CLOUD COFFEE COOKIE DANCE DREAM EARTH FAMILY FIELD FLOWER FOREST FRIEND FROZEN GARDEN GENTLE GRAPE GREEN HAPPY HEART HONEY HOUSE ISLAND JACKET JUICE KITTEN LEMON LIGHT LITTLE MAGIC MARKET MEADOW MELON MONKEY MORNING MOTHER ORANGE OCEAN PANDA PAPER PEACH PENCIL PEOPLE PICNIC PILLOW PIZZA PLANET POCKET PURPLE RABBIT RAINBOW RIVER ROCKET SCHOOL SHADOW SHELL SILVER SMILE SNOW SPARK SPRING STAR STONE STREET SUMMER SUNNY SWEET TABLE TIGER TOAST TRAVEL TURTLE VALLEY VIOLET WATER WINDOW WINTER WONDER YELLOW'
    .split(' ').filter(w => w.length >= 4 && w.length <= 7),
)]

/* The word rotation: the list is shuffled into a fresh order every cycle (one cycle =
   one day per word), so no word comes back until every word has been used, and a cycle
   never starts with the word the previous one ended on, so two days in a row always differ.
   Counted from EPOCH, the first public day. Don't change WORDS or EPOCH once players
   have seen it: that would change the word of days already played. */
const EPOCH = Math.floor(Date.UTC(2026, 10, 9) / DAY)
const orders = new Map<number, string[]>()
function shuffled(cycle: number): string[] {
  const r = rng((0xad1f7 ^ Math.imul(cycle, 0x9e3779b1)) >>> 0), a = [...WORDS]
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] }
  return a
}
function order(cycle: number): string[] {
  let o = orders.get(cycle)
  if (!o) {
    o = shuffled(cycle)
    if (o[0] === shuffled(cycle - 1).at(-1)) [o[0], o[1]] = [o[1], o[0]]      // only swaps the first two, so the last word is unchanged
    orders.set(cycle, o)
  }
  return o
}
export function wordFor(day: number): string {
  const n = WORDS.length, i = day - EPOCH, cycle = Math.floor(i / n)
  return order(cycle)[i - cycle * n]
}

export type Status = 'playing' | 'won' | 'lost'
/** `hint`: the letter a hint revealed (it's also in `guesses`, and costs one miss). Saves from before hints have none. */
export interface Session { version: 1; day: number; started: number; deadline: number; guesses: string[]; status: Status; ended: number | null; hint?: string | null }

export const createSession = (now: number): Session =>
  ({ version: 1, day: dayAt(now), started: now, deadline: now + CONFIG.seconds * 1000, guesses: [], status: 'playing', ended: null })

/** Is this a well-formed saved session (and not tampered into a longer deadline or repeated guesses)? */
export function valid(s: any): s is Session {
  return !!s && s.version === 1 && Number.isInteger(s.day) && Number.isFinite(s.started) && dayAt(s.started) === s.day &&
    s.deadline === s.started + CONFIG.seconds * 1000 && Array.isArray(s.guesses) && s.guesses.every((x: unknown) => typeof x === 'string' && /^[A-Z]$/.test(x)) &&
    new Set(s.guesses).size === s.guesses.length && ['playing', 'won', 'lost'].includes(s.status) &&
    (s.hint == null || (typeof s.hint === 'string' && s.guesses.includes(s.hint) && wordFor(s.day).includes(s.hint)))
}

/** Move a session on to `now`, optionally guessing a letter. Finished sessions never change. */
export function advance(s0: Session, now: number, letter?: string): Session {
  const s: Session = structuredClone(s0)
  if (s.status !== 'playing') return s
  const word = wordFor(s.day)
  if (now >= s.deadline) { s.status = 'lost'; s.ended = s.deadline; return s }
  if (letter && /^[A-Z]$/.test(letter) && !s.guesses.includes(letter)) s.guesses.push(letter)
  settle(s, word, CONFIG.misses)
  if (s.status !== 'playing') s.ended = now
  return s
}

/** Misses so far: wrong letters, plus one for a hint. */
export const missesOf = (s: { guesses: string[]; hint?: string | null } | null, word: string) =>
  (s?.guesses ?? []).filter(c => !word.includes(c)).length + (s?.hint ? 1 : 0)

/** Won once every letter is found; lost at the miss limit. */
function settle(s: { guesses: string[]; hint?: string | null; status: Status }, word: string, limit: number) {
  if ([...word].every(c => s.guesses.includes(c))) s.status = 'won'
  else if (missesOf(s, word) >= limit) s.status = 'lost'
}

/* ---- the hint: reveals one hidden letter for the price of one miss, once a word ----
   Not on the last miss (it would end the rescue) and not with one letter left (it would win it). */
const hidden = (word: string, guesses: string[]) => [...new Set(word)].filter(c => !guesses.includes(c))
export function canHint(s: { guesses: string[]; hint?: string | null; status: string }, word: string, limit = CONFIG.misses) {
  return s.status === 'playing' && !s.hint && limit - missesOf(s, word) > 1 && hidden(word, s.guesses).length > 1
}
/** The letter a hint gives: the hidden letter that fills the most spaces (ties: the earliest in the word). */
export const hintLetter = (word: string, guesses: string[]) =>
  hidden(word, guesses).sort((a, b) => word.split(b).length - word.split(a).length || word.indexOf(a) - word.indexOf(b))[0]
/** Use the daily mission's hint (if allowed and the clock hasn't run out). */
export function hint(s0: Session, now: number): Session {
  const s = advance(s0, now), word = wordFor(s.day)
  if (!canHint(s, word)) return s
  const letter = hintLetter(word, s.guesses)
  s.guesses.push(letter); s.hint = letter
  return s
}

/* ---- what each miss does to the rescue (the scene and the readout follow it) ---- */
/** `tether` and `oxygen`: the scene's gauges, in percent. */
export interface Stage { misses: number; title: string; readout: string; tether: number; oxygen: number }
export const STAGES: readonly Stage[] = [
  { misses: 0, title: 'Tether secure', readout: 'TETHER SECURE · EXPLORER IN RANGE', tether: 100, oxygen: 98 },
  { misses: 1, title: 'Signal flickering', readout: 'SIGNAL FLICKERING', tether: 96, oxygen: 94 },
  { misses: 2, title: 'Tether fraying', readout: 'WARNING · TETHER FRAYING', tether: 68, oxygen: 89 },
  { misses: 3, title: 'Oxygen low', readout: 'WARNING · OXYGEN LOW', tether: 61, oxygen: 42 },
  { misses: 4, title: 'Drifting out of range', readout: 'ALERT · DRIFTING OUT OF RANGE', tether: 44, oxygen: 33 },
  { misses: 5, title: 'Emergency: last chance', readout: 'EMERGENCY · ONE MISS LEFT', tether: 18, oxygen: 21 },
  { misses: 6, title: 'Tether snapped', readout: 'TETHER SNAPPED · SIGNAL LOST', tether: 0, oxygen: 12 },
]
export const RESCUED: Stage = { misses: -1, title: 'Explorer rescued', readout: 'WINCH ENGAGED · CREW SAFE', tether: 100, oxygen: 100 }
/** The stage a rescue is at. */
export const stageOf = (misses: number, status: Status | 'ready' = 'playing'): Stage =>
  status === 'won' ? RESCUED : status === 'lost' ? STAGES[6] : STAGES[Math.max(0, Math.min(5, misses))]
