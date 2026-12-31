/* The Weekly Star Chart: the coming seven days against a Starprint's own chart, for the wallet that holds its NFT.
   Each day is the Living Sky's daily report (celestial/transits.ts readDaily), read for midday in the viewer's
   time zone: the day's strongest transits (that day's planets against the birth chart, with the moment each is
   exact if it falls that day), the Moon's sign and phase, and any planet changing sign or turning. Nothing here is
   random: the same chart, week and time zone always give the same week. Needs the astronomy (loaded with it). */
import { readDaily } from '../cozmling/celestial/transits'
import type { DailyCelestialReport } from '../cozmling/celestial/daily'
import { localDay } from '../cozmling/celestial/observatory'
import type { CelestialBirthRecord } from '../cozmling/celestial/types'

export const WEEK_DAYS = 7

/** The day after a YYYY-MM-DD day (calendar arithmetic only). */
export function nextDay(day: string): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10)
}

/** Today and the six days after it, in this time zone. */
export function weekDays(now: number, timeZone: string): string[] {
  const days = [localDay(now, timeZone)]
  while (days.length < WEEK_DAYS) days.push(nextDay(days[days.length - 1]))
  return days
}

export function readWeek(natal: CelestialBirthRecord, o: { timeZone: string; now: number }): DailyCelestialReport[] {
  return weekDays(o.now, o.timeZone).map(day => readDaily(natal, { timeZone: o.timeZone, now: o.now, day }))
}
