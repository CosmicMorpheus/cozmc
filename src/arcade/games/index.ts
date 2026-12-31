import type { ArcadeGame } from '../types'
import { moonBounce } from './moonBounce'
import { brickByBrick } from './brickByBrick'
import { moonshot } from './moonshot'
import { stardustRun } from './stardustRun'
import { reapersRelics } from './reapersRelics'
import { beltBreaker } from './beltBreaker'
import { salvage } from './salvage'
import { cosmicPool } from './cosmicPool'

/** Games still being built. They join the arcade only in local work (`npm run dev`) and in a build made with
 * VITE_GAMES_IN_THE_WORKS=1 for a test site; the live site's builds never take them, whatever is set
 * (vite.config.ts). To release one, move it into RELEASED; it becomes a prize game only with a dated
 * entry in DAILY_PRIZES.rotationUpdates (src/config.ts), on a day the founder picks. */
export const IN_THE_WORKS: ArcadeGame[] = [beltBreaker]
/** vite.config.ts swaps this for true or false in every build. Anywhere else (the tests) it doesn't exist. */
declare const __GAMES_IN_THE_WORKS__: boolean | undefined
const showInTheWorks: boolean = typeof __GAMES_IN_THE_WORKS__ !== 'undefined' && __GAMES_IN_THE_WORKS__ === true

const RELEASED: ArcadeGame[] = [moonBounce, brickByBrick, moonshot, stardustRun, reapersRelics, salvage, cosmicPool]
/** Every cabinet in the arcade, in display order. Add new games here. */
export const GAMES: ArcadeGame[] = showInTheWorks ? [...RELEASED, ...IN_THE_WORKS] : RELEASED

export const gameById = (id: string) => GAMES.find(g => g.id === id)
