import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSecondLayer, cardSettings, CONTROLS, designText, MAX_GLOWS, readDesign, sameDesign, secondLayer, startingDesign, stillAt } from '../src/holo/design.mjs'

const glow = { x: .45321, y: .30339, radius: .055, color: '#149AFF' }
test('a design is stored exactly as it must be, or refused whole', () => {
  const start = startingDesign()
  assert.deepEqual(readDesign(start), { foil: 66, sparkle: 200, pulse: 0, tilt: 6, speed: 2, glows: [], eyes: { color: '#149aff', power: 0, size: 100 } })
  assert.deepEqual(readDesign({ ...start, glows: [glow] })!.glows, [{ x: .4532, y: .3034, radius: .055, color: '#149aff' }])
  for (const [name, { min, max }] of Object.entries(CONTROLS)) {
    for (const ok of [min, max]) assert.ok(readDesign({ ...start, [name]: ok }), `${name} ${ok}`)
    for (const bad of [min - 1, max + 1, 1.5, NaN, Infinity, '50', null, undefined, [50]]) assert.equal(readDesign({ ...start, [name]: bad }), null, `${name} ${bad}`)
  }
  for (const bad of [null, undefined, 'x', [], {}, { ...start, title: 'mine' }, { ...start, art: 'https://x' }, { foil: 1 }]) assert.equal(readDesign(bad), null)
  assert.ok(readDesign({ ...start, glows: Array(MAX_GLOWS).fill(glow) })); assert.equal(readDesign({ ...start, glows: Array(MAX_GLOWS + 1).fill(glow) }), null)
  for (const bad of [{ x: -.1 }, { x: 1.1 }, { y: NaN }, { y: '0.5' }, { radius: .009 }, { radius: .151 }, { color: 'red' }, { color: '#fff' }, { note: 'hi' }])
    assert.equal(readDesign({ ...start, glows: [{ ...glow, ...bad }] }), null, JSON.stringify(bad))
  assert.equal(Object.is(readDesign({ ...start, pulse: -0 })!.pulse, 0), true)
})
test('the same design always gives the same line, and another one another', () => {
  const a = { ...startingDesign(), glows: [glow] }
  assert.equal(designText(a), '[66,200,0,6,[[0.4532,0.3034,0.055,"#149aff"]]]')
  assert.ok(sameDesign(a, { glows: [{ color: '#149aff', radius: .055, y: .30341, x: .45319 }], tilt: 6, pulse: 0, sparkle: 200, foil: 66 }))
  assert.ok(!sameDesign(a, { ...a, foil: 67 })); assert.throws(() => designText({} as never))
})
test('sparkle over 100 is a second layer; the rest goes to the renderer, with nothing of its sky', () => {
  const s = cardSettings({ ...startingDesign(), sparkle: 150 })
  assert.deepEqual([s.stars, s.nebula, s.twinkle, s.energy, s.flow], [100, 0, 0, 0, 0])
  assert.deepEqual([0, 100, 150, 200].map(sparkle => secondLayer({ ...startingDesign(), sparkle })), [0, 0, .5, 1])
  const drawn: unknown[] = [], win = { CozmcGalaxy: (seed: number) => ({ draw: (_c: unknown, o: object) => drawn.push([seed, o]), destroy: () => drawn.push(`end ${seed}`) }) }
  let amount = 0
  addSecondLayer(win, seed => seed === 7 ? { seed: 42, amount: () => amount } : null)
  const g = win.CozmcGalaxy(7); g.draw(null, { foil: .5, stars: 1, time: 2 }); amount = .5; g.draw(null, { foil: .5, stars: 1, time: 2 }); g.destroy(); win.CozmcGalaxy(8).draw(null, { foil: 1 })
  assert.deepEqual(drawn, [[7, { foil: .5, stars: 1, time: 2 }], [7, { foil: .5, stars: 1, time: 2 }], [42, { foil: 0, stars: .5, time: 2 }], 'end 7', 'end 42', [8, { foil: 1 }]])
})
test('a card that stays still is shown when the pulse is brightest, or at the start without one', () => {
  assert.deepEqual([0, 1, 60, 100].map(pulse => stillAt({ ...startingDesign(), pulse })), [0, 2, 2, 2])
})
test('the glow of the eyes: checked like everything else; a look from before it is read as before and keeps its line', () => {
  const start = startingDesign(), eyes = { color: '#FF2010', power: 80, size: 150 }
  assert.deepEqual(readDesign({ ...start, eyes, speed: 8 })!.eyes, { ...eyes, color: '#ff2010' })
  for (const bad of [null, undefined, [], {}, { ...eyes, power: 101 }, { ...eyes, power: -1 }, { ...eyes, power: 1.5 }, { ...eyes, size: 19 }, { ...eyes, size: 201 }, { ...eyes, size: '100' }, { ...eyes, color: 'red' }, { ...eyes, at: [] }, { power: 1, size: 100 }])
    assert.equal(readDesign({ ...start, eyes: bad }), null, JSON.stringify(bad))
  const { eyes: _, speed: __, ...before } = { ...start, foil: 12 }
  assert.deepEqual(readDesign(before), { ...start, foil: 12 }); assert.equal(designText(before as never), '[12,200,0,6,[]]')
  assert.equal(readDesign({ ...before, speed: 2 }), null, 'one of the two alone is no look')
  assert.equal(designText({ ...start, eyes, speed: 3 }), '[66,200,0,6,[],["#ff2010",80,150],3]')
  const at: [number, number, number, number, number][] = [[.5, .3, .02, .01, 0]]
  assert.deepEqual(cardSettings({ ...start, eyes }, at).eyes, { at, ...eyes })
  assert.equal(cardSettings({ ...start, eyes }).eyes, null, 'an artwork whose eyes nobody listed'); assert.equal(cardSettings(start, at).eyes, null, 'and no brightness, no glow')
  assert.deepEqual([1, 2, 5, 8].map(speed => stillAt({ ...start, eyes, speed })), [4, 2, .8, .5])
})
