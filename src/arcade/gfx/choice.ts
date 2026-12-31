/* ============================================================
   WHAT THE BROWSER REMEMBERS ABOUT 3D, for the three 3D games.
   The games start in 3D (the founder's call, 30 Dec 2026). They
   start in the original picture only where the player chose it, or
   for a week after 3D was too slow on this device even at Low.
   ============================================================ */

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
