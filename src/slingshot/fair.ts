/* Working out a launch's result without asking the contract: the same sums it does, from the same
   public beacon value. The page uses this to show a result the moment the beacon posts (and so
   anyone can see the house isn't choosing), the keeper to know what a settlement will pay. */
import { sha3_256 } from './sha3'
import { betKey, pullOf, randomnessInput, rollOf, wins, type Beacon, type OpenBet } from './core'

export interface Verdict {
  /** the return to player the launch was placed at, which decides it */
  rtpBps: number
  roll: number
  won: boolean
  payout: bigint
  /** how hard the hole pulled, as a multiplier: anything up to it escaped */
  pull: number
  /** the beacon's raw output for the round, and the randomness made from it for this bet (hex) */
  beaconOutput: string
  randomness: string
}

const hex = (b: Uint8Array) => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')

/** The result of a bet, or null while the beacon has not posted its round (or no longer keeps it). */
export function verdict(beacon: Beacon, bet: Pick<OpenBet, 'player' | 'nonce' | 'round' | 'multiplier' | 'rtpBps' | 'stake'>): Verdict | null {
  const output = beacon.output(bet.round)
  if (!output) return null
  const randomness = sha3_256(randomnessInput(output, bet.round, betKey(bet.player, bet.nonce)))
  const roll = rollOf(randomness), won = wins(roll, bet.multiplier, bet.rtpBps)
  return { roll, won, payout: won ? bet.stake * BigInt(bet.multiplier) : 0n, pull: pullOf(roll, bet.rtpBps), rtpBps: bet.rtpBps, beaconOutput: hex(output), randomness: hex(randomness) }
}
