/** Nightshift Salvage: keeping the picture smooth. The full picture has five settings; if a device can't keep up it
 * moves down one at a time, and past the last the cabinet goes to the classic low-resolution picture. A phone saving
 * its battery holds every page to 30 frames a second, however little it draws: if going all the way down made no
 * difference, that is what is happening, so the picture goes back to where it began and stays there. */
export interface Rung { /** lines of 3D picture */ lines: number; /** contact shadows, occlusion and motion blur */ rich: boolean; /** the sun's shadow map, across */ shadow: number }
export const RUNGS: readonly Rung[] = [
  { lines: 1080, rich: true, shadow: 2048 }, { lines: 810, rich: true, shadow: 1024 }, { lines: 600, rich: true, shadow: 1024 },
  { lines: 540, rich: false, shadow: 512 }, { lines: 400, rich: false, shadow: 512 },
]
/** Frames to ignore after a change, frames in a sample, and the average that counts as too slow (a 60 Hz frame is 16.7 ms). */
export const SETTLE = 45, SAMPLE = 60, SLOW_MS = 21, HELD_MS = 36
export function createPace(from: number) {
  let rung = from, wait = SETTLE, count = 0, sum = 0, slow = 0, first = 0, held = false
  return {
    get rung() { return rung },
    /** Give it the time each drawn frame took. 'down' when it has moved down a setting, 'back' when that was no use and it has returned, 'out' when there is none left. */
    frame(ms: number): '' | 'down' | 'back' | 'out' {
      if (held || ms > 250) return ''              // the page was away, not slow
      if (wait > 0) { wait--; return '' }
      sum += ms; if (++count < SAMPLE) return ''
      const mean = sum / count; slow = mean > SLOW_MS ? slow + 1 : 0; sum = count = 0
      if (slow < 2) return ''              // one bad second is a hiccup; two in a row is the device
      slow = 0; wait = SETTLE; first ||= mean
      if (rung === RUNGS.length - 1) { if (mean > HELD_MS || mean < first * 0.9 || rung === from) return 'out'; held = true; rung = from; return 'back' }
      rung++; return 'down'
    },
  }
}
