import { seedFor } from '../../lib/daily'
import { DAILY_RIG, FERRY_TICKS, LIMIT_TICKS, MAX_SCORE, RULES, STEPS, verify, type Recording } from './salvageEngine'

export const SALVAGE_ID = 'nightshift-salvage'

const invalid = (why: string) => ({ ok: false, score: 0, ticks: 0, why })
const integer = (n: number, low: number, high: number) => Number.isInteger(n) && n >= low && n <= high

/** Check a parsed local recording against the day the pilot started, then replay it.
 * The last delivery can start the ferry on the final tick of the shift. */
export function verifyDaily(recording: unknown, expectedDay: number): ReturnType<typeof verify> {
  if (!recording || typeof recording !== 'object' || Array.isArray(recording)) return invalid('missing recording')
  const rec = recording as Recording
  if (!Number.isSafeInteger(expectedDay) || expectedDay < 0 || rec.day !== expectedDay) return invalid('wrong Daily day')
  if (rec.seed !== seedFor(SALVAGE_ID, expectedDay)) return invalid('wrong Daily seed')
  if (rec.rules !== RULES) return invalid('wrong rules')
  if (rec.chain) return invalid('a Free Play run')
  if (rec.tier !== DAILY_RIG.tier || rec.fast !== DAILY_RIG.fast) return invalid('wrong Daily rig')
  if (!integer(rec.ticks, 1, LIMIT_TICKS + FERRY_TICKS - 1) || !integer(rec.score, 0, MAX_SCORE)) return invalid('invalid result')
  if (!Array.isArray(rec.changes) || rec.changes.length > rec.ticks) return invalid('invalid input list')

  // recorder.note stores at most one change per tick, before advancing the simulation.
  let previous = -1
  for (const change of rec.changes) {
    if (!Array.isArray(change) || change.length !== 4) return invalid('invalid input change')
    const [tick, x, y, buttons] = change
    if (!integer(tick, previous + 1, rec.ticks - 1) || !integer(x, -STEPS, STEPS) ||
        !integer(y, -STEPS, STEPS) || !integer(buttons, 0, 3)) return invalid('invalid input change')
    previous = tick
  }
  return verify(rec)
}
