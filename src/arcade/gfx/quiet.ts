import type { Quiet } from './contract'

/* three.js draws random numbers for its object IDs, and Free Play shares Math.random with the course.
   Every synchronous call into three runs inside quiet(), which lends it a private stream. Never hold it across an await. */
let seed = 0x2f6e2b1
const own = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

export const quiet: Quiet = fn => {
  const theirs = Math.random
  if (theirs === own) return fn()
  Math.random = own
  try { return fn() } finally { Math.random = theirs }
}
