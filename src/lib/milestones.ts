/* The community's reached burn goals (BURN_MILESTONES in config.ts) and the one being celebrated right now. */
import { useEffect, useState } from 'react'
import { BURN_MILESTONES } from '../config'

export type BurnMilestone = (typeof BURN_MILESTONES)[number]

/** The newest milestone whose celebration is on at `now` (from the moment it was reached until `celebrateUntil`),
    or null: then the comet banner and the ticker's line are gone, and the usual fire strip is back. */
export function celebrating(now = Date.now(), milestones: readonly BurnMilestone[] = BURN_MILESTONES): BurnMilestone | null {
  for (let i = milestones.length - 1; i >= 0; i--) {
    const m = milestones[i]
    if (m.celebrateUntil && now >= Date.parse(m.reached) && now < Date.parse(m.celebrateUntil)) return m
  }
  return null
}

/** The most recent milestone reached, if any. */
export const lastMilestone = (milestones: readonly BurnMilestone[] = BURN_MILESTONES): BurnMilestone | null => milestones.at(-1) ?? null

/** "December 19, 2026": the day a milestone was reached (UTC, as the chain counts it). */
export const reachedOn = (m: BurnMilestone, month: 'long' | 'short' = 'long') =>
  new Date(m.reached).toLocaleDateString('en-US', { month, day: 'numeric', year: 'numeric', timeZone: 'UTC' })

/** celebrating(), kept current: a page left open stops celebrating when the celebration ends. */
export function useCelebration(): BurnMilestone | null {
  const [now, setNow] = useState(Date.now)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t) }, [])
  return celebrating(now)
}
