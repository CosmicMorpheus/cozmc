import { BURN_GOAL } from '../config'
import { compact, formatAmount, toBase } from './format'

const target = toBase(BURN_GOAL.amount)

/** Only confirmed units count. Floor to tenths so a single missing unit keeps the goal open. */
export function burnProgress(burned: number) {
  const total = toBase(burned)
  const done = total >= target
  const remaining = done ? 0n : target - total
  const tenths = done ? 1000n : total * 1000n / target
  const percent = total > 0n && tenths === 0n ? '<0.1%' : (Number(tenths) / 10) + '%'
  const exact = formatAmount(total)
  const left = formatAmount(remaining)
  return { done, percent, exact, left }
}

/** Keep short labels in the header and stats, but never round up to the goal. */
export function burnTotalLabel(burned: number) {
  const label = compact(burned)
  const goal = compact(BURN_GOAL.amount)
  if (burned < BURN_GOAL.amount && label === goal) return '<' + goal
  return burned > 0 && label === '0' ? formatAmount(toBase(burned)) : label
}
