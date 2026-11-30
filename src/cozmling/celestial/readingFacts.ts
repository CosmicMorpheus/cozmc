/* The facts a written star reading may use, and the plain reading shown when no written one is available.

   Only sky symbols go into a reading: signs, the Moon's phase, and how today's sky meets the birth chart.
   Never the birthplace, coordinates, birth date or time, time zone or wallet: those stay on the server. */
import { signInfo } from '../domain/starprint'
import type { ZodiacSign } from '../types'
import type { DailyCelestialReport } from './daily'
import { aspectTitle, bigThree, moonPhaseReading, skyNotes, todayHeadline, transitTitle } from './interpret'
import type { CelestialBirthRecord } from './types'
import { POINTS } from './zodiac'

export type ReadingKind = 'birth' | 'daily'
export interface ReadingFacts {
  kind: ReadingKind
  name: string
  sun: string
  moon: string
  rising: string | null
  /** birth: the Moon's phase it was born under; daily: today's */
  moonPhase: string
  /** birth: its chart's strongest aspects and shapes; daily: today's sky against its chart, and the sky's own news */
  notes: string[]
}
export interface WrittenReading { title: string; paragraphs: string[] }

const sign = (s: ZodiacSign) => signInfo(s).name

export function birthFacts(sky: CelestialBirthRecord, name: string): ReadingFacts {
  return {
    kind: 'birth', name,
    sun: sign(sky.bodies.sun.sign), moon: sign(sky.bodies.moon.sign), rising: sky.angles ? sign(sky.angles.ascendant.sign) : null,
    moonPhase: sky.moonPhase.name,
    notes: [
      ...sky.aspects.slice(0, 4).map(a => aspectTitle(a)),
      ...sky.patterns.slice(0, 2).map(p => `${p.kind.replace('-', ' ')} of ${p.points.map(b => POINTS[b].name).join(', ')}${p.sign ? ` in ${sign(p.sign)}` : ''}`),
    ],
  }
}

export function dailyFacts(sky: CelestialBirthRecord, report: DailyCelestialReport, name: string): ReadingFacts {
  return {
    kind: 'daily', name,
    sun: sign(sky.bodies.sun.sign), moon: sign(sky.bodies.moon.sign), rising: sky.angles ? sign(sky.angles.ascendant.sign) : null,
    moonPhase: `${report.moonPhase.name}, the Moon in ${sign(report.sky.moon.sign)}`,
    notes: [
      ...report.transits.slice(0, 3).map(t => transitTitle(t, name)),
      ...report.ingresses.slice(0, 2).map(i => `${POINTS[i.body].name} moves from ${sign(i.from)} into ${sign(i.to)}`),
      ...report.stations.slice(0, 2).map(s => `${POINTS[s.body].name} turns ${s.turns}`),
    ],
  }
}

/** Shown when a written reading isn't available (switched off, over budget, offline, or not a wallet Cozmling). */
export function plainBirthReading(sky: CelestialBirthRecord, name: string): WrittenReading {
  return { title: `${name}’s birth sky`, paragraphs: [`${name} was born under ${bigThree(sky)}.`, ...moonPhaseReading(sky, name).lines.slice(0, 1)] }
}
export function plainDailyReading(report: DailyCelestialReport, name: string): WrittenReading {
  return { title: `Today for ${name}`, paragraphs: [`${todayHeadline(report, name)}.`, ...skyNotes(report, name).slice(0, 2)] }
}

/* ---------------- the rules a written reading must pass ---------------- */

/** Words a reading may not use: predictions, certainty about personality, and anything about money or tokens. */
const FORBIDDEN = /\b(guarantee[sd]?|destined|fated|fate|prophec\w*|predict\w*|will happen|you will|you are|token|tokens|crypto\w*|coin|coins|buy|sell|invest\w*|burn\w*|hodl|price|cozmc|algo|algorand|wallet|nft)\b/i

/** Is this a reading we can show? It must be short, about the Cozmling by name, and keep every rule. */
export function readingProblem(r: unknown, name: string): string | null {
  const x = r as WrittenReading | null
  if (!x || typeof x.title !== 'string' || !Array.isArray(x.paragraphs)) return 'shape'
  const title = x.title.trim(), paragraphs = x.paragraphs.map(p => (typeof p === 'string' ? p.trim() : '')).filter(Boolean)
  if (!title || title.length > 80) return 'title'
  if (paragraphs.length < 1 || paragraphs.length > 4) return 'paragraphs'
  if (paragraphs.some(p => p.length > 600)) return 'length'
  const all = [title, ...paragraphs].join(' ')
  if (!all.includes(name)) return 'name'
  if (FORBIDDEN.test(all)) return 'rules'
  return null
}
