/** A rotation begins with its first game at 00:00 UTC on `start`. */
export interface PrizeRotation {
  start: string
  rotation: readonly string[]
}

export interface PrizeRotationSchedule extends PrizeRotation {
  rotationUpdates?: readonly PrizeRotation[]
}

const dayOf = (date: string) => Math.floor(Date.parse(`${date}T00:00:00Z`) / 86_400_000)

/**
 * Keep old prize days on their original rotation. The website and payout job
 * both reach this helper through featuredGame(), including for past winners.
 */
export function prizeRotationAt(day: number, schedule: PrizeRotationSchedule): PrizeRotation {
  let active: PrizeRotation = schedule
  for (const update of schedule.rotationUpdates ?? []) {
    const nextStart = dayOf(update.start)
    if (nextStart <= day && nextStart > dayOf(active.start)) active = update
  }
  return active
}

/** The UTC day number on which a rotation starts. */
export const rotationStartDay = (rotation: PrizeRotation) => dayOf(rotation.start)

/**
 * The next dated change to the rotation after `day`, if one is scheduled. The
 * Prizes page announces it until it starts, as the rules promise.
 */
export function nextRotationUpdate(day: number, schedule: PrizeRotationSchedule): PrizeRotation | undefined {
  let next: PrizeRotation | undefined
  for (const update of schedule.rotationUpdates ?? []) {
    const start = dayOf(update.start)
    if (start > day && (!next || start < dayOf(next.start))) next = update
  }
  return next
}

/** Is the prize game of this day one that wasn't a prize game before, on the first day of the rotation that adds it? */
export function firstPrizeDay(day: number, schedule: PrizeRotationSchedule): boolean {
  return (schedule.rotationUpdates ?? []).some(update => dayOf(update.start) === day) && !prizeRotationAt(day - 1, schedule).rotation.includes(prizeGameId(day, schedule))
}

export function prizeGameId(day: number, schedule: PrizeRotationSchedule): string {
  const active = prizeRotationAt(day, schedule)
  const rotation = active.rotation, start = dayOf(active.start)
  return rotation[((day - start) % rotation.length + rotation.length) % rotation.length]
}
