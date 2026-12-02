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

export function prizeGameId(day: number, schedule: PrizeRotationSchedule): string {
  const active = prizeRotationAt(day, schedule)
  const rotation = active.rotation, start = dayOf(active.start)
  return rotation[((day - start) % rotation.length + rotation.length) % rotation.length]
}
