import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CLIPS, demoAt, introPages } from '../src/arcade/games/salvageIntro'
import { DAILY_RIG, createSalvageState, fingerprint, lockable, played, replay, rigFor, tickSalvage, type SalvageEvent } from '../src/arcade/games/salvageEngine'
import { DEMO } from '../src/arcade/games/salvageDemo'
import { CAM, drawHud, sized } from '../src/arcade/games/salvageArt'

/** What happens in the recorded contract during a clip. */
function acted(clip: { from: number; to: number }) {
  const at = demoAt(clip.from), seen: SalvageEvent['type'][] = []
  assert.equal(at.state.tick, clip.from)
  while (at.state.tick < clip.to) {   // as the game flies it on
    while (at.next < DEMO.changes.length && DEMO.changes[at.next][0] <= at.state.tick) at.input = played(DEMO.changes[at.next++])
    seen.push(...tickSalvage(at.state, at.input).map(e => e.type))
  }
  return seen
}

test('each page of the introduction is acted out by the recorded contract', () => {
  const near = (clip: { from: number; to: number }, tick: number) => ({ from: Math.max(clip.from, tick - 3), to: Math.min(clip.to, tick + 3) })
  assert.ok(acted(near(CLIPS.latch, 410)).includes('latch'))
  assert.ok(acted(near(CLIPS.ring, 1209)).includes('deliver'))
  assert.ok(acted(near(CLIPS.burst, 55)).includes('burst'))
  assert.ok(acted(near(CLIPS.split, 1910)).includes('split'))
  assert.ok(acted(near(CLIPS.score, 2487)).includes('deliver'))
  assert.ok(demoAt(CLIPS.ferry.from).state.ferry > 0 && !demoAt(CLIPS.ferry.to).state.over)
  for (const c of Object.values(CLIPS)) assert.ok(c.from <= c.still && c.still < c.to && c.to < DEMO.ticks)
  assert.equal(fingerprint(demoAt(1e9).state), fingerprint(replay(DEMO)))
})

test('the page about catching a satellite stops on the moment the green brackets show', () => {
  const hold = CLIPS.latch.hold!
  assert.ok(lockable(demoAt(hold).state)); assert.equal(CLIPS.latch.still, hold); assert.ok(CLIPS.latch.from < hold && hold < CLIPS.latch.to)
})

test('the introduction explains the controls in hand, and the laser this pilot has', () => {
  for (const touch of [true, false]) for (const rig of [rigFor(0), rigFor(1), DAILY_RIG]) {
    const pages = introPages(rig, touch), words = pages.map(p => p.text).join(' ')
    assert.equal(pages.length, 6); assert.ok(pages.every(p => p.title.length <= 24 && p.text.length <= 145), 'short enough for three lines on a phone')
    assert.equal(/TOW|FIRE|thumb/.test(words), touch); assert.equal(/arrow keys|Space|mouse|click/.test(words), !touch)
    assert.equal(/let go/.test(words), rig.tier === 3); assert.doesNotMatch(words, /hold fire/i)
  }
})

test('words on the picture are at least 11 pixels tall on an upright phone, and never outgrow a computer', () => {
  const s = createSalvageState(5), fonts: number[] = []
  const at = (reading: number) => {
    fonts.length = 0
    const ctx = new Proxy({ set font(f: string) { fonts.push(parseFloat(f.split(' ')[1])) }, measureText: () => ({ width: 90 }) } as any, { get: (o, k) => k in o ? o[k] : () => {} })
    drawHud(ctx, s, { eye: { x: 0, y: CAM.up }, time: 0, reduced: false, running: true, paused: false, prompt: 'TOW', reading, hint: 'STEER TO THE BLUE CIRCLE', radio: { speaker: 'Mara', text: 'Hello.', life: 1 }, message: { text: 'LATCHED', color: '#fff', life: 1 } })
    return Math.min(...fonts) * reading
  }
  assert.ok(at(360 / 640) >= 11, `${at(360 / 640)}`); assert.ok(at(419 / 640) >= 11); assert.ok(at(1.4) >= 16)
  assert.equal(sized(28), 32, 'the pixel face stays on its grid')
})
