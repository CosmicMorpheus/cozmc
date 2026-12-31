/* Casting a Starprint's birth chart: the chosen birthday, at the chosen time (or midday when it isn't known), on
   the birthplace's own clock, from real astronomy. Used by the server when a Starprint is made (that copy is the one
   kept) and by the page to show a preview while the player chooses. The same inputs always give the same chart. */
import { castChart } from '../cozmling/celestial/chart'
import { zoneSupported } from '../cozmling/celestial/birthplace'
import { wallClockToUtc } from '../cozmling/celestial/observatory'
import type { CelestialBirthRecord } from '../cozmling/celestial/types'
import { parseBirthday, signInfo } from '../cozmling/domain/starprint'
import { inputProblem, parseBirthTime, type StarprintInput, type StarprintRecord } from './model'

/** The moment of birth in UTC, or null for a date or time zone that can't be read. */
export function birthMs(i: Pick<StarprintInput, 'birthday' | 'birthTime' | 'birthplace'>): number | null {
  const b = parseBirthday(i.birthday)
  if (!b || !zoneSupported(i.birthplace.timeZone)) return null
  const t = i.birthTime === null ? { hh: 12, mm: 0 } : parseBirthTime(i.birthTime)
  if (!t) return null
  return wallClockToUtc({ y: b.y, m: b.m, d: b.d, hh: t.hh, mm: t.mm, ss: 0 }, i.birthplace.timeZone)
}

/** The chart alone (for a preview while choosing). */
export function castStarprintChart(i: StarprintInput, now: number): CelestialBirthRecord | null {
  const ms = birthMs(i)
  if (ms == null) return null
  const known = i.birthTime !== null
  return castChart({
    companionId: i.starprintId, kind: 'birth', rule: known ? 'chosen-day-chosen-time' : 'chosen-day-midday', ms,
    birthday: i.birthday, hatchedAt: null, displayTimeZone: i.birthplace.timeZone, calculatedAt: now, timeKnown: known, place: i.birthplace,
  })
}

/** The whole Starprint, or null if the input isn't valid or its time zone can't be read here. */
export function castStarprint(i: StarprintInput, now: number): StarprintRecord | null {
  if (inputProblem(i)) return null
  const chart = castStarprintChart(i, now)
  if (!chart) return null
  const sun = signInfo(chart.bodies.sun.sign)
  return {
    starprintId: i.starprintId, name: i.name, birthday: i.birthday, birthTime: i.birthTime, birthplace: { ...i.birthplace },
    chart, sun: sun.sign, moon: chart.bodies.moon.sign, rising: chart.angles?.ascendant.sign ?? null,
    element: sun.element, archetype: sun.archetype, createdAt: now,
  }
}
