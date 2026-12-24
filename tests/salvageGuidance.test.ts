import { test } from 'node:test'
import assert from 'node:assert/strict'
import { advice, CAM, drawHud, lateSplit, lesson } from '../src/arcade/games/salvageArt'
import { createSalvageState, sighted, tickSalvage, WAYLIGHT, type SalvageState } from '../src/arcade/games/salvageEngine'

/** Isolate a charged shot at the second satellite's rock. Fly the real projectile from release to impact. */
function approach(distance: number, side = 1) {
  const s = createSalvageState(7), h = s.hazards.find(h => h.kind === 'marked')!
  s.hazards = [h]
  Object.assign(s.tug, { x: h.x, y: h.y, z: h.z - distance })
  s.towing = 1
  Object.assign(s.modules[1], { state: 'towed', x: h.x + side, y: h.y, z: s.tug.z - 11 })
  s.fireHeld = true
  s.charge = WAYLIGHT.charge
  return { s, h, word: (fire = 'F') => advice(s, h, fire, sighted(s)?.at === h) }
}

test('a charged hit keeps its own aim in flight even as the pilot turns away', () => {
  for (const distance of [110, 70, 40, 24]) {
    const { s, h, word } = approach(distance), late = distance === 24
    assert.equal(word(), late ? 'GO WIDE' : 'LET GO OF F')
    tickSalvage(s)
    assert.equal(s.cool, WAYLIGHT.cool)
    assert.ok(s.shots.length)
    while (s.shots.length) {
      assert.equal(word(), late ? 'LATE SHOT' : 'ON TARGET')
      tickSalvage(s, { x: 1, y: -1 })
    }
    assert.ok(h.gone)
    assert.equal(lateSplit(s, h.z), late)
  }
})

test('the final release prompt still allows time for the tug to move on the firing tick', () => {
  const edge = approach(38.5)
  assert.equal(edge.word(), 'LET GO OF F')
  tickSalvage(edge.s)
  assert.equal(edge.word(), 'ON TARGET')
  const late = approach(38)
  assert.equal(late.word(), 'GO WIDE')
  tickSalvage(late.s)
  assert.equal(late.word(), 'LATE SHOT')
})

test('an interrupted charge asks for a new press before calling for release', () => {
  const { s, h } = approach(70)
  assert.equal(advice(s, h, 'FIRE', true, true), 'PRESS FIRE AGAIN')
  assert.equal(advice(s, h, 'LEFT MOUSE', true, true), 'HOLD MOUSE AGAIN')
  assert.equal(advice(s, h, 'RT', true, true), 'HOLD RT AGAIN')
})

test('a miss, obstruction, short range or tap cannot promise a split', () => {
  for (const why of ['off-axis', 'obstacle', 'short', 'tap']) {
    const { s, h, word } = approach(70)
    if (why === 'off-axis') s.tug.x += 10
    if (why === 'obstacle') s.hazards.push({ ...h, kind: 'truss', z: h.z - 30 })
    if (why === 'tap') s.charge = 2
    tickSalvage(s)
    if (why === 'short') s.shots[0].left = 10
    s.tug.x = h.x
    while (s.shots.length) {
      assert.equal(word(), 'GO WIDE', why)
      tickSalvage(s)
    }
    assert.ok(!h.gone, why)
  }
})

test('the charge prompt names the active control and tells an aligned pilot to keep holding out of range', () => {
  const { s, h, word } = approach(100)
  assert.equal(word('FIRE'), 'LIFT OFF FIRE')
  assert.equal(word('LEFT MOUSE'), 'RELEASE MOUSE')
  assert.equal(word('R2'), 'LET GO OF R2')
  assert.equal(word('RT'), 'LET GO OF RT')
  s.tug.z = h.z - 125
  assert.equal(word(), 'KEEP HOLDING')
  s.tug.x += 10
  assert.equal(word(), 'AIM AT ROCK')
  s.charge = 15
  assert.equal(word(), 'KEEP HOLDING')
  s.charge = 0
  assert.equal(word('FIRE'), 'HOLD DOWN FIRE')
  assert.equal(word('LEFT MOUSE'), 'HOLD LEFT MOUSE')
  s.tier = 2
  assert.equal(word(), 'GO WIDE')
  const first = createSalvageState(7)
  assert.match(lesson(first, 'TOW', 'FIRE'), /OPTIONAL/)
})

/** Read the HUD's text and stroke paths without a browser canvas. */
function hud(s: SalvageState, direction: -1 | 1, life: number) {
  const words: string[] = [], lines: number[][] = []
  let x0 = 0, y0 = 0
  const ctx = new Proxy({
    fillText(word: string) { words.push(word) },
    measureText() { return { width: 100 } },
    moveTo(x: number, y: number) { x0 = x; y0 = y },
    lineTo(x: number, y: number) { lines.push([x - x0, y - y0]); x0 = x; y0 = y },
  } as any, { get: (obj, key) => key in obj ? obj[key] : () => {} })
  drawHud(ctx, s, { eye: { x: 0, y: CAM.up }, time: 0, reduced: true, running: true, paused: false, prompt: 'SPACE', recoil: { direction, life } })
  return { words, lines }
}

test('the HUD shows the actual recoil direction even on a miss and removes it when the cue expires', () => {
  for (const side of [-1, 1] as const) {
    const { s } = approach(70, side)
    s.hazards = []
    const shot = tickSalvage(s).find(e => e.type === 'fire')
    assert.equal(shot?.recoil, side)
    const before = structuredClone(s)
    const { words, lines } = hud(s, side, 1)
    assert.ok(words.includes('RECOIL'))
    assert.ok(lines.some(([dx, dy]) => dx === side * 18 && dy === 0))
    assert.ok(!hud(s, side, 0).words.includes('RECOIL'))
    assert.deepEqual(s, before)
  }
})
