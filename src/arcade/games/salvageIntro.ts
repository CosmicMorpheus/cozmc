import type { IntroPage } from '../types'
import { DEMO } from './salvageDemo'
import { HANDLING, HULL, LIMIT_TICKS, MAX_SCORE, MODULES, POINTS, createSalvageState, played, tickSalvage, type Input, type Rig, type SalvageState } from './salvageEngine'

/* The introduction: a page for each thing a new pilot needs, with the recorded contract (salvageDemo.ts) acting it out behind the words. */

/** Ticks of the recorded contract: where a page's clip starts and ends, and the moment shown to someone who asked for less motion. */
export interface Clip { from: number; to: number; still: number; /** a tick to freeze on for a second and a bit: a sight the recorded pilot is too quick to show */ hold?: number }
export const CLIPS = {
  ferry: { from: 3775, to: 4050, still: 3900 },
  fly: { from: 90, to: 330, still: 200 },
  latch: { from: 330, to: 560, still: 410, hold: 410 },
  ring: { from: 1000, to: 1215, still: 1130 },
  burst: { from: 0, to: 110, still: 40 },
  split: { from: 1745, to: 2030, still: 1880 },
  score: { from: 2330, to: 2495, still: 2440 },
} satisfies Record<string, Clip>

export function introPages(rig: Rig, touch: boolean, daily = false): (IntroPage & { clip: Clip })[] {
  return [
    { title: 'Clear the lane', text: `${['No', 'One', 'Two', 'Three'][MODULES]} dead satellites block the last ferry home. Tow each one to a recycler ring within ${LIMIT_TICKS / 3600} minutes.`, clip: CLIPS.ferry },
    { title: 'Fly the tug', text: `It moves forward by itself. ${touch ? 'Slide your thumb on the stick' : 'Use the arrow keys or WASD'} to steer around wreckage. Hit it ${HULL} times and the run ends.`, clip: CLIPS.fly },
    { title: 'Catch a satellite', text: `Steer for the blue circle. When it gets green brackets, press ${touch ? 'TOW' : 'Space'} to latch on.`, clip: CLIPS.latch },
    { title: 'Tow it through the ring', text: 'The load swings wide behind you. Make small, early turns and bring it through the blue ring.', clip: CLIPS.ring },
    rig.tier === 3
      ? { title: 'Split the big rocks', text: `Red brackets mark rocks to shoot, not tow. ${touch ? 'Hold down FIRE' : 'Hold F or the mouse button'}, then let go when told. The shot swings your load.`, clip: CLIPS.split }
      : { title: 'Use your laser', text: `Red brackets mark rocks to shoot, not tow. ${touch ? 'Tap FIRE' : 'Tap F or click'}. Steer around the big cracked ones. Each ferry across upgrades your laser.`, clip: CLIPS.burst },
    daily ? { title: 'Score big', text: `Each satellite is worth up to ${POINTS.module + HANDLING} points: tow it smoothly and don’t let it hit anything. The top score is ${MAX_SCORE.toLocaleString('en-US')}.`, clip: CLIPS.score }
      : { title: 'Reach the next level', text: `Each ferry you get across opens a harder level, worth up to ${MAX_SCORE.toLocaleString('en-US')} more points. Fly on until your hull or time runs out.`, clip: CLIPS.ferry },
  ]
}

/** The recorded contract as it stood at a tick, ready to fly on. */
export function demoAt(tick: number): { state: SalvageState; next: number; input: Input } {
  const state = createSalvageState(DEMO.seed); let next = 0, input: Input = {}
  while (state.tick < tick && !state.over) {
    while (next < DEMO.changes.length && DEMO.changes[next][0] <= state.tick) input = played(DEMO.changes[next++])
    tickSalvage(state, input)
  }
  return { state, next, input }
}
