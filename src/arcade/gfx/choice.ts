import type { TierName } from './contract'

/* ============================================================
   WHAT THE BROWSER REMEMBERS ABOUT 3D, for the three 3D games.
   The games start in 3D (the founder's call, 30 Dec 2026). They
   start in the original picture only where the player chose it,
   for a week after 3D was too slow on this device even at Low, or
   for the rest of a day on which Low brought the graphics down.
   ============================================================ */

/** The tiers, the lightest first. */
export const ORDER: readonly TierName[] = ['low', 'medium', 'high']
export const ON_KEY = 'cozmc-arcade-3d', TIER_KEY = 'cozmc-arcade-3d-tier'
const START_KEY = 'cozmc-arcade-3d-start', START = '1'
const REST_DAYS = 7, DAY = 86_400_000

type Get = (key: string) => string | null
type Set = (key: string, value: string) => void

/** Once in each browser: forget an "off" or a "too slow" from before the games started in 3D. Choices made after that are kept. Raise START to do it again. */
export function startIn3D(get: Get, set: Set) {
  if (get(START_KEY) === START) return
  if (get(ON_KEY) === 'off') set(ON_KEY, 'on')
  if (get(TIER_KEY)?.startsWith('classic')) set(TIER_KEY, 'low')
  set(START_KEY, START)
}

/** What to save as the tier when 3D was too slow even at Low: the original picture, and since when. */
export const tooSlow = (now: number) => `classic@${Math.floor(now / DAY)}`

/** Is 3D still resting on this device? After a week it is tried again, at Low. */
export function resting(tier: string | null, now: number) {
  if (!tier?.startsWith('classic@')) return false
  const days = Math.floor(now / DAY) - Number(tier.slice(8))
  return days >= 0 && days < REST_DAYS
}

/* ---- A note for the next start ----
   3D can end more than itself. A driver that can't bear it takes all of the browser's graphics down, a phone short of memory ends the whole tab,
   and nothing in the page is asked first. So the tier is noted before the graphics are asked for, and the note is taken away once that tier has
   shown a whole run, or the game is left in good order (stage.ts). A note that is still there at a start was left by a try that ended badly. */
export const NOTE_KEY = 'cozmc-arcade-3d-note'

/** At a start: the note that was found, and the tier 3D would begin with. The answer: the tier to begin with now, one below the one that ended badly
    (null, if that was Low: the original picture until the day is over), and what the note says from now on. */
export function heed(note: string | null, tier: TierName, now: number): { tier: TierName | null; note: string | null } {
  const today = `off@${Math.floor(now / DAY)}`, bad = ORDER.findIndex(t => t === note)
  if (note === today || bad === 0) return { tier: null, note: today }
  return { tier: bad < 0 ? tier : ORDER[Math.min(bad - 1, ORDER.indexOf(tier))], note: null }      // no note, or a day that is over: as it was
}
