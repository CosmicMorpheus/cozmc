import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addSecondLayer, cardSettings, CONTROLS, designText, FINISH, firstLayer, leanDesign, MAX_GLOWS, readDesign, sameDesign, secondLayer, skyLevels, startingDesign, stillAt } from '../src/holo/design.mjs'
import { createSky, hasSky, SKY } from '../src/holo/sky.mjs'

const NO_SKY = { nebula: 0, currents: 0, starlight: 0, aurora: 0, stardust: 0, comets: 0 }

const glow = { x: .45321, y: .30339, radius: .055, color: '#149AFF' }
test('a design is stored exactly as it must be, or refused whole', () => {
  const start = startingDesign()
  assert.deepEqual(readDesign(start), { foil: 66, sparkle: 200, pulse: 0, tilt: 6, speed: 2, ...NO_SKY, glows: [], eyes: { color: '#149aff', power: 0, size: 100 }, finish: { name: 'galaxy', angle: 30, sweep: 0, place: 'auto', strokes: [] } })
  assert.deepEqual(readDesign({ ...start, glows: [glow] })!.glows, [{ x: .4532, y: .3034, radius: .055, color: '#149aff' }])
  for (const [name, { min, max }] of Object.entries(CONTROLS)) {
    for (const ok of [min, max]) assert.ok(readDesign({ ...start, [name]: ok }), `${name} ${ok}`)
    for (const bad of [min - 1, max + 1, 1.5, NaN, Infinity, '50', null, undefined, [50]]) assert.equal(readDesign({ ...start, [name]: bad }), null, `${name} ${bad}`)
  }
  for (const bad of [null, undefined, 'x', [], {}, { ...start, title: 'mine' }, { ...start, art: 'https://x' }, { foil: 1 }, { ...start, comets: undefined }, (({ comets, ...rest }) => rest)(start)]) assert.equal(readDesign(bad), null)
  assert.ok(readDesign({ ...start, glows: Array(MAX_GLOWS).fill(glow) })); assert.equal(readDesign({ ...start, glows: Array(MAX_GLOWS + 1).fill(glow) }), null)
  for (const bad of [{ x: -.1 }, { x: 1.1 }, { y: NaN }, { y: '0.5' }, { radius: .009 }, { radius: .151 }, { color: 'red' }, { color: '#fff' }, { note: 'hi' }])
    assert.equal(readDesign({ ...start, glows: [{ ...glow, ...bad }] }), null, JSON.stringify(bad))
  assert.equal(Object.is(readDesign({ ...start, pulse: -0 })!.pulse, 0), true)
})
test('the same design always gives the same line, and another one another', () => {
  const a = { ...startingDesign(), glows: [glow] }
  assert.equal(designText(a), '[66,200,0,6,[[0.4532,0.3034,0.055,"#149aff"]]]')
  assert.ok(sameDesign(a, { glows: [{ color: '#149aff', radius: .055, y: .30341, x: .45319 }], tilt: 6, pulse: 0, sparkle: 200, foil: 66 }))
  assert.ok(!sameDesign(a, { ...a, foil: 67 })); assert.ok(!sameDesign(a, { ...a, aurora: 1 })); assert.equal(designText({ ...startingDesign(), aurora: 1, comets: 40 }), '[66,200,0,6,[],["#149aff",0,100],2,[0,0,0,1,0,40]]'); assert.throws(() => designText({} as never))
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
test('a look kept before the sky was added is read as it was, with no sky', () => {
  const old = { foil: 40, sparkle: 120, pulse: 60, tilt: 9, glows: [glow] }, eyes = { color: '#ff2010', power: 80, size: 150 }
  assert.deepEqual(readDesign(old), { ...readDesign({ ...startingDesign(), ...old })!, ...NO_SKY })
  assert.deepEqual(readDesign({ ...old, eyes, speed: 3 }), { ...readDesign({ ...startingDesign(), ...old })!, eyes, speed: 3, ...NO_SKY }, 'and one with a glow of the eyes')
  assert.equal(readDesign({ ...old, nebula: 50 }), null, 'some of the sky and not the rest'); assert.equal(readDesign({ ...old, ...NO_SKY }), null, 'a sky and no eyes')
})
test('the sky starts off; with one the renderer is told of a sparkle even when there is none, and its own nebula stays off', () => {
  assert.deepEqual(Object.keys(NO_SKY), [...SKY]); assert.deepEqual(skyLevels(startingDesign()), NO_SKY); assert.equal(hasSky(startingDesign()), false)
  const plain = { ...startingDesign(), foil: 0, sparkle: 0 }
  assert.equal(cardSettings(plain).stars, 0)
  for (const name of SKY) {
    const d = { ...plain, [name]: 1 }, s = cardSettings(d)
    assert.ok(hasSky(d), name); assert.deepEqual([s.stars, firstLayer(d), s.nebula, s.twinkle, s.energy, s.flow], [1, 0, 0, 0, 0, 0], name)
  }
  assert.deepEqual([0, 50, 100, 200].map(sparkle => [cardSettings({ ...plain, sparkle, comets: 9 }).stars, firstLayer({ ...plain, sparkle })]), [[1, 0], [50, .5], [100, 1], [100, 1]])
})
test('the galaxy tells its layer before anything is drawn and after the sparkles, and draws the first layer as strongly as the layer says', () => {
  const drawn: unknown[] = [], win = { CozmcGalaxy: (seed: number) => ({ draw: (_c: unknown, o: { stars: number }) => drawn.push(`${seed}: ${o.stars}`), destroy() {} }) }
  addSecondLayer(win, () => ({ seed: 2, amount: () => .5, stars: () => 0, under: () => drawn.push('under'), over: () => drawn.push('over') }))
  win.CozmcGalaxy(1).draw(null as never, { stars: .01 })
  assert.deepEqual(drawn, ['under', '1: 0', '2: 0.5', 'over'])
})
test('a sky with nothing in it draws nothing, and asks for nothing', () => {
  const sky = createSky({ get document(): never { throw Error('asked for the page') } } as never, 1)
  sky.draw(null as never, { time: 0, foil: 0, stars: 0, art: { x: 0, y: 0, size: 1 } }, NO_SKY); sky.destroy()
})
test('a card that stays still is shown when the pulse is brightest, or at the start without one', () => {
  assert.deepEqual([0, 1, 60, 100].map(pulse => stillAt({ ...startingDesign(), pulse })), [0, 2, 2, 2])
})
test('the glow of the eyes: checked like everything else; a look from before it is read as before and keeps its line', () => {
  const start = startingDesign(), eyes = { color: '#FF2010', power: 80, size: 150 }
  assert.deepEqual(readDesign({ ...start, eyes, speed: 8 })!.eyes, { ...eyes, color: '#ff2010' })
  for (const bad of [null, undefined, [], {}, { ...eyes, power: 101 }, { ...eyes, power: -1 }, { ...eyes, power: 1.5 }, { ...eyes, size: 19 }, { ...eyes, size: 201 }, { ...eyes, size: '100' }, { ...eyes, color: 'red' }, { ...eyes, at: [] }, { power: 1, size: 100 }])
    assert.equal(readDesign({ ...start, eyes: bad }), null, JSON.stringify(bad))
  const { eyes: _, speed: __, nebula, currents, starlight, aurora, stardust, comets, ...before } = { ...start, foil: 12 }
  assert.deepEqual(readDesign(before), { ...start, foil: 12 }); assert.equal(designText(before as never), '[12,200,0,6,[]]')
  assert.equal(readDesign({ ...before, speed: 2 }), null, 'one of the two alone is no look')
  assert.equal(designText({ ...start, eyes, speed: 3 }), '[66,200,0,6,[],["#ff2010",80,150],3]')
  const at: [number, number, number, number, number][] = [[.5, .3, .02, .01, 0]]
  assert.deepEqual(cardSettings({ ...start, eyes }, at).eyes, { at, ...eyes })
  assert.equal(cardSettings({ ...start, eyes }).eyes, null, 'an artwork whose eyes nobody listed'); assert.equal(cardSettings(start, at).eyes, null, 'and no brightness, no glow')
  assert.deepEqual([1, 2, 5, 8].map(speed => stillAt({ ...start, eyes, speed })), [4, 2, .8, .5])
})

const PLAIN = { name: 'galaxy', angle: 30, sweep: 0, place: 'auto', strokes: [] } as const
test('the foil\'s finish: checked like everything else; a look without one is read as before, keeps its line and is kept in its old words', () => {
  const start = startingDesign(), stroke = { erase: false, size: 4, path: [.1, .2, .30004, .4] }
  assert.deepEqual(start.finish, PLAIN)
  const { finish: _, ...before } = start
  assert.deepEqual(readDesign(before), start); assert.equal(designText(start), '[66,200,0,6,[]]')
  assert.deepEqual(readDesign({ foil: 1, sparkle: 2, pulse: 0, tilt: 3, glows: [] })!.finish, PLAIN, 'the oldest look')
  const gold = { ...start, finish: { ...PLAIN, name: 'gold' as const, angle: 28, sweep: 2, place: 'painted' as const, strokes: [stroke] } }
  assert.deepEqual(readDesign(gold)!.finish.strokes, [{ erase: false, size: 4, path: [.1, .2, .3, .4] }])
  assert.equal(designText(gold), '[66,200,0,6,[],["#149aff",0,100],2,[0,0,0,0,0,0],["gold",28,2,"painted",[[0,4,[0.1,0.2,0.3,0.4]]]]]')
  assert.ok(!sameDesign(gold, { ...gold, finish: { ...gold.finish, strokes: [{ ...stroke, erase: true }] } }))
  for (const bad of [null, [], {}, { ...PLAIN, name: 'silver' }, { ...PLAIN, place: 'brush' }, { ...PLAIN, angle: 181 }, { ...PLAIN, angle: 1.5 }, { ...PLAIN, sweep: 3 }, { ...PLAIN, sweep: -1 }, { ...PLAIN, art: 'x' },
    { ...PLAIN, strokes: [{ ...stroke, size: 41 }] }, { ...PLAIN, strokes: [{ ...stroke, size: 0 }] }, { ...PLAIN, strokes: [{ ...stroke, path: [.1] }] }, { ...PLAIN, strokes: [{ ...stroke, path: [.1, 1.1] }] },
    { ...PLAIN, strokes: [{ ...stroke, path: [] }] }, { ...PLAIN, strokes: [{ ...stroke, erase: 0 }] }, { ...PLAIN, strokes: [{ ...stroke, note: 'x' }] }, { ...PLAIN, strokes: Array(FINISH.maxStrokes + 1).fill(stroke) },
    { ...PLAIN, strokes: [{ ...stroke, path: Array(FINISH.maxPoints * 2 + 2).fill(.5) }] }])
    assert.equal(readDesign({ ...start, finish: bad as never }), null, JSON.stringify(bad).slice(0, 80))
  assert.equal(readDesign({ ...start, finish: undefined as never }), null)
  assert.ok(readDesign({ ...start, finish: { ...PLAIN, strokes: [{ ...stroke, path: Array(FINISH.maxPoints * 2).fill(.5) }] } }))
  // kept: as before there was a sky or a finish, until the look has one of its own
  assert.deepEqual(Object.keys(leanDesign(start)).sort(), ['eyes', 'foil', 'glows', 'pulse', 'sparkle', 'speed', 'tilt'])
  assert.deepEqual(Object.keys(leanDesign(gold)).sort(), ['eyes', 'finish', 'foil', 'glows', 'pulse', 'sparkle', 'speed', 'tilt'])
  assert.deepEqual(Object.keys(leanDesign({ ...gold, comets: 5 })).length, 14)
  for (const d of [start, gold, { ...gold, comets: 5 }, { ...start, aurora: 9 }]) assert.deepEqual(readDesign(leanDesign(d)), readDesign(d))
  const s = cardSettings(gold)
  assert.deepEqual([s.finish, s.angle, s.sweep, s.coverage, s.strokes], ['gold', 28, 2, 'brush', [stroke].map(x => ({ ...x, path: [.1, .2, .30004, .4] }))])
  assert.deepEqual([cardSettings(start).finish, cardSettings(start).angle, cardSettings(start).sweep, cardSettings(start).coverage], ['galaxy', 30, 0, 'auto'], 'the starting look: as every card was before')
})
