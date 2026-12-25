/* ============================================================
   STARPRINTS: a birth chart for a chosen birthday, kept in a verified wallet and minted as a
   one-of-one Algorand NFT.

   A Starprint is its own thing, separate from the Cozmlings (since Dec 2026). The player chooses:
   - a birthday (any real date from 1900 to 2200; not necessarily their own),
   - a time of birth, or "unknown" (then the chart is read at midday, and the Rising sign, Midheaven
     and houses are left out, because they change every few minutes),
   - a birthplace (the COZMC default, the Origin Observatory on Mauna Kea, or a real place),
   - a name.
   The server casts the chart once, at creation, from real astronomy, and it never changes.

   This file has no astronomy in it: the shapes, the checks and the words. Casting is in cast.ts.
   ============================================================ */
import { placeShapeProblem } from '../cozmling/celestial/birthplace'
import type { Birthplace, CelestialBirthRecord } from '../cozmling/celestial/types'
import { parseBirthday } from '../cozmling/domain/starprint'
import type { Element, ZodiacSign } from '../cozmling/types'

/** Each wallet may keep up to this many Starprints (Mark's cap; the server enforces it, COZMC_STARPRINTS_PER_WALLET). */
export { STARPRINTS_PER_WALLET } from '../config'
export const NAME_MAX = 24

/** What the player chooses. The id is made by the page, so a repeated request makes the same Starprint once. */
export interface StarprintInput {
  starprintId: string
  name: string
  /** YYYY-MM-DD, on the birthplace's calendar */
  birthday: string
  /** HH:MM on the birthplace's clock, or null when the time of birth isn't known */
  birthTime: string | null
  birthplace: Birthplace
}

export interface StarprintRecord extends StarprintInput {
  chart: CelestialBirthRecord
  sun: ZodiacSign
  moon: ZodiacSign
  /** null when the time of birth isn't known */
  rising: ZodiacSign | null
  element: Element
  archetype: string
  createdAt: number
}

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
export const validId = (id: unknown): id is string => typeof id === 'string' && UUID.test(id)

/** Letters (any alphabet), digits, spaces, apostrophes and hyphens, single-spaced, at most NAME_MAX characters. */
export const cleanName = (name: string) => name.replace(/[^\p{L}\p{N} '\-]/gu, '').replace(/\s+/g, ' ').slice(0, NAME_MAX)

/** "14:05" → { hh: 14, mm: 5 }; anything else → null. */
export function parseBirthTime(s: unknown): { hh: number; mm: number } | null {
  const hit = typeof s === 'string' ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s) : null
  return hit ? { hh: +hit[1], mm: +hit[2] } : null
}

/** Why this can't become a Starprint, or null. Checked by the page before sending and by the server on arrival. */
export function inputProblem(i: unknown): string | null {
  const x = i as Partial<StarprintInput> | null
  if (!x || typeof x !== 'object') return 'invalid_starprint'
  if (!validId(x.starprintId)) return 'invalid_id'
  if (typeof x.name !== 'string' || !x.name.trim() || cleanName(x.name).trim() !== x.name) return 'invalid_name'
  if (typeof x.birthday !== 'string' || !parseBirthday(x.birthday)) return 'invalid_birthday'
  if (x.birthTime !== null && !parseBirthTime(x.birthTime)) return 'invalid_time'
  if (placeShapeProblem(x.birthplace)) return 'invalid_birthplace'
  return null
}

/** "2:05 pm" from "14:05". */
export function timeText(t: string | null): string {
  const p = parseBirthTime(t)
  if (!p) return 'time unknown'
  return `${p.hh % 12 || 12}:${String(p.mm).padStart(2, '0')} ${p.hh < 12 ? 'am' : 'pm'}`
}

/** "November 5, 1994" (the whole date: a chart belongs to one moment). */
export function dateText(birthday: string): string {
  const b = parseBirthday(birthday)
  if (!b) return birthday
  return new Date(Date.UTC(b.y, b.m - 1, b.d)).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' })
}
