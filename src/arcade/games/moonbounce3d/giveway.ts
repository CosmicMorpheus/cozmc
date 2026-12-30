import { gapTo, powerAt } from '../../billboards'
import type { BounceFrame } from './contract'

/* ============================================================
   WHAT STANDS BEHIND THE COURT GIVES WAY TO THE GAME. The board and
   the COZMC sign are lit, and lit things behind play would make it
   harder to see: so each loses its light as the astronaut, a live alien
   or a word the game writes comes near it. This says how much of its
   light it may keep now; the caller moves there with easePower()
   (billboards.ts), which never blinks.
   ============================================================ */

/** How near (classic pixels outside the edge) the astronaut or an alien takes all of it that can be taken, and from where on nothing is lost. */
const NEAR = 8, CLEAR = 26
/** The same for a word, whose box is known exactly. */
const WORD_NEAR = 4, WORD_CLEAR = 14
/** `x`, `row`: its middle as it is seen (classic pixels), `wide`, `high`: its size. `least` (something is in front of it) to 1 (nothing is near). */
export function mayKeep(f: BounceFrame, x: number, row: number, wide: number, high: number, least: number): number {
  let gap = gapTo(f.hero.x, f.hero.y, x, row, wide, high), word = WORD_CLEAR
  for (const o of f.v.foes) if (!o.dead) gap = Math.min(gap, gapTo(o.x, o.y, x, row, wide, high))
  for (const q of f.v.pops) {                                             // drawn by moonBounceArt.ts: about 6 a letter, 8 high, kept whole on the screen
    const half = 3 * q.text.length + 3, beside = q.text[0] === '+' ? 12 : 0      // a score that would lie on the astronaut stands beside them
    word = Math.min(word, gapTo(Math.max(half, Math.min(192 - half, q.x)), q.y - 3, x, row, wide + 2 * (half + beside), high + 8))
  }
  return Math.min(powerAt(gap, NEAR, CLEAR, least), powerAt(word, WORD_NEAR, WORD_CLEAR, least))
}
