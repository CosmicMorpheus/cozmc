/* What posting a score costs, as the review shows it before the wallet opens. The group and its fees
   come from buildScoreGroup (chain.ts); nothing here changes them. */
import { SCORE_FEE_ALGO } from '../config'
import { fmt } from './format'

/** While a post's temporary COZMC opt-in is open, the network holds this much of the wallet's ALGO.
    The same group closes the opt-in and releases it, so it is never part of the cost. */
export const OPT_IN_HOLD = 0.1

/** ALGO amounts added to the microALGO, without floating-point dust: 0.1 + 0.006 reads "0.106". */
export const algoSum = (...parts: number[]) => fmt(parts.reduce((s, p) => s + Math.round(p * 1e6), 0) / 1e6, 6)

/** A guaranteed minimum is never shown rounded up. */
export const atLeast = (n: number) => fmt(Math.floor(n * 100 + 1e-9) / 100, 2)

/** The network fees, what leaves the wallet for good, and the free ALGO the post needs while it runs. */
export function postCosts(g: { fees: number; optIn: boolean }) {
  return {
    fees: algoSum(g.fees),
    total: algoSum(SCORE_FEE_ALGO, g.fees),
    needed: algoSum(SCORE_FEE_ALGO, g.fees, g.optIn ? OPT_IN_HOLD : 0),
  }
}
