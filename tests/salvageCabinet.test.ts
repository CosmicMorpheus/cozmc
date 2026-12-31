import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { salvage } from '../src/arcade/games/salvage'
import { LIMIT_TICKS, TICK_MS, WAYLIGHT, createSalvageState, levelTicks, rigFor, tickSalvage, replay, verify, type Recording } from '../src/arcade/games/salvageEngine'
import type { GameHud, GameResult } from '../src/arcade/types'
import { gunner } from './salvageBot'
import { verifyDaily } from '../src/arcade/games/salvageDaily'
import { seedFor } from '../src/lib/daily'
import { FIRE_CANCEL_EVENT } from '../src/arcade/keys'
import { sfx } from '../src/arcade/sfx'

/** Drive the real cabinet synchronously through its fallback canvas, window events and saved runs. */
function cabinet(t: TestContext, coarse: boolean, contracts = 0) {
  let now = 0, frame: FrameRequestCallback
  const events = new EventTarget(), saved = new Map([['cozmc-salvage-contracts', String(contracts)]])
  const noop = () => {}, gradient = () => ({ addColorStop: noop })
  const ctx = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient, measureText: () => ({ width: 10 }), fillText: (w: string) => words.push(w) },
    { get: (obj, key) => Reflect.get(obj, key) ?? noop })
  const canvas = Object.assign(new EventTarget(), { style: {}, getContext: () => ctx }) as unknown as HTMLCanvasElement
  const pads: Gamepad[] = []
  const results: GameResult[] = [], messages: string[] = [], huds: GameHud[] = [], words: string[] = []; let shown = -1e9
  const globals = {
    navigator: { getGamepads: () => pads },
    window: events, document: new EventTarget(), performance: { now: () => now },
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
    localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) },
    matchMedia: (query: string) => ({ matches: coarse && query === '(pointer: coarse)' }),
    ResizeObserver: class { observe() {} disconnect() {} },
    requestAnimationFrame: (fn: FrameRequestCallback) => { frame = fn; return 1 }, cancelAnimationFrame: noop,
  }
  const originals = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const)
  let handle: ReturnType<typeof salvage.create> | undefined
  t.after(() => {
    handle?.destroy()
    for (const [key, old] of originals) old ? Object.defineProperty(globalThis, key, old) : Reflect.deleteProperty(globalThis, key)
  })
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  t.mock.method(sfx, 'start', noop)
  t.mock.method(sfx, 'over', noop)
  t.mock.method(sfx, 'tone', noop)
  t.mock.method(sfx, 'noise', noop)
  t.mock.method(sfx, 'level', noop)
  const game = salvage.create(canvas, { onHud: h => { if (now - shown >= 80) { shown = now; huds.push(h) } }, onOver: r => results.push(r), onStatus: text => messages.push(text) })
  handle = game
  const advance = (ticks: number) => { for (let i = 0; i < ticks; i++) frame(now += TICK_MS) }
  const finish = () => {
    const key = 'cozmc-salvage-last-run'
    for (let i = 0; !saved.has(key) && i < LIMIT_TICKS; i += 3) frame(now += 50)
    assert.ok(saved.has(key), 'the cabinet saved a complete run')
    return JSON.parse(saved.get(key)!) as Recording
  }
  return { game, events, canvas, advance, finish, pads, results, messages, saved, huds, words }
}

for (const touch of [true, false]) test(`${touch ? 'touch' : 'mouse'} interruptions never release a charged shot`, t => {
  const { game, events, canvas, advance, finish } = cabinet(t, touch)
  const mouse = (type: string) => Object.assign(new Event(type), { pointerType: 'mouse', pointerId: 1, button: 0, buttons: type === 'pointerdown' ? 1 : 0 })
  const press = () => touch ? events.dispatchEvent(Object.assign(new Event('keydown'), { key: 'f' })) : canvas.dispatchEvent(mouse('pointerdown'))
  const lift = () => events.dispatchEvent(touch ? Object.assign(new Event('keyup'), { key: 'f' }) : mouse('pointerup'))
  const cancel = () => events.dispatchEvent(touch ? new Event(FIRE_CANCEL_EVENT) : mouse('pointercancel'))
  const day = 20812
  game.start({ seed: seedFor(salvage.id, day), day })
  press(); cancel(); advance(2) // interrupted before the first tick, no queued tap
  press(); advance(12); cancel(); lift(); advance(40) // the partial charge survives a stale release
  press(); advance(2); lift(); advance(130)
  press(); advance(48); cancel(); advance(3) // already fully charged
  press(); advance(1); lift(); advance(130)
  press(); advance(45); game.setPaused!(true); lift(); advance(20)
  game.setPaused!(false); advance(3); press(); advance(1); lift(); advance(130)
  press(); lift() // an intentional tap between frames must still register
  const run = finish()
  const intervals = [[2, 56], [186, 238], [368, 417]]
  assert.deepEqual(run.changes, [...intervals, [547, 548]].flatMap(([start, end]) => [[start, 0, 0, 2], [end, 0, 0, 0]]))
  for (const [, tick] of intervals) assert.equal(replay({ ...run, ticks: tick + 1 }).cool, WAYLIGHT.cool)
  assert.equal(verifyDaily(run, day).ok, true)
})

for (const distance of [70, 24]) test(`Daily #69 at ${distance} units reports the right split, breakdown and final hull`, t => {
  const { game, pads, results, messages, advance, saved } = cabinet(t, false)
  const day = 20811, seed = seedFor(salvage.id, day), fly = gunner(distance), state = createSalvageState(seed)
  const buttons = Array.from({ length: 10 }, () => ({ pressed: false })), axes = [0, 0]
  pads.push({ id: 'Test Pad', connected: true, buttons, axes } as unknown as Gamepad)
  // Invert the stick dead zone to feed the test pilot through the actual cabinet.
  const axis = (v = 0) => Math.sign(v) * (0.12 + 0.56 * Math.abs(v) ** (1 / 1.35))
  const dailyKey = 'cozmc-salvage-daily-run'
  saved.set(dailyKey, JSON.stringify({ day, seed, score: 1850 })) // incomplete cache can't hide a real win
  game.start({ day, seed })
  const totals = [0, 0, 0]
  while (!state.over) {
    const input = fly(state)
    axes[0] = axis(input.x); axes[1] = axis(-(input.y ?? 0))
    buttons[0].pressed = !!input.tow; buttons[7].pressed = !!input.fire
    for (const e of tickSalvage(state, input)) if (e.type === 'deliver') {
      totals[0] += e.condition; totals[1] += e.steady; totals[2] += e.docking
    }
    advance(1)
  }
  assert.equal(results.length, 1)
  assert.equal(results[0].victory, 'Ferry crossed')
  assert.deepEqual(results[0].finalHud, { score: state.score, lives: state.hull, level: 1 })
  assert.deepEqual(results[0].breakdown?.map(x => x.points), totals)
  assert.deepEqual(results[0].breakdown?.map(x => x.max), [180, 135, 135])
  assert.ok(messages.some(m => m.startsWith('Charged shot swung')))
  assert.equal(messages.filter(m => m.includes('Aim for the gap')).length, distance === 70 ? 2 : 0)
  assert.equal(messages.filter(m => m.startsWith('Late split')).length, distance === 24 ? 2 : 0)
  const best = saved.get(dailyKey)!
  assert.equal(verifyDaily(JSON.parse(best), day).score, state.score)

  pads.length = 0
  game.prepare!(true)
  game.start({ day, seed })
  advance(LIMIT_TICKS)
  assert.equal(results.length, 2)
  assert.equal(results[1].victory, undefined)
  assert.equal(results[1].breakdown, undefined)
  assert.match(results[1].detail!, /0 of 3 satellites/)
  assert.equal(saved.get(dailyKey), best)
})

for (const [contracts, name] of ['Rivet Spark', 'Riverfork', 'Farbank Bell'].entries()) {
  test(`touch briefing switches from ${name} to Daily and back`, t => {
    const { game } = cabinet(t, true, contracts)
    for (const daily of [false, true, false]) {
      const words = game.prepare!(daily).join(' ')
      assert.match(words, new RegExp(daily ? 'Farbank Bell' : name, 'i'))
      assert.match(words, /\bTOW\b/i)
      assert.match(words, /\bDETACH\b/i)
      assert.match(words, /\bFIRE\b/i)
      assert.equal(/hold down/i.test(words), daily || contracts === 2)
      assert.doesNotMatch(words, /\b(SPACE|MOUSE|WASD)\b/i)
    }
  })
}

test('Free Play holds between levels until the pilot is ready, then plays on with the score so far', t => {
  const { game, events, pads, results, messages, advance, saved, huds } = cabinet(t, false)
  const fly = gunner(60), state = createSalvageState(77, rigFor(0), true)
  const buttons = Array.from({ length: 10 }, () => ({ pressed: false })), axes = [0, 0]
  pads.push({ id: 'Test Pad', connected: true, buttons, axes } as unknown as Gamepad)
  const axis = (v = 0) => Math.sign(v) * (0.12 + 0.56 * Math.abs(v) ** (1 / 1.35))
  const step = (idle = false) => {
    const input = idle ? {} : fly(state)
    axes[0] = axis(input.x); axes[1] = axis(-(input.y ?? 0)); buttons[0].pressed = !!input.tow; buttons[7].pressed = !!input.fire
    tickSalvage(state, input); advance(1)
  }
  const rest = () => { axes[0] = axes[1] = 0; for (const b of buttons) b.pressed = false }
  const press = (key: string) => { events.dispatchEvent(Object.assign(new Event('keydown'), { key })); events.dispatchEvent(Object.assign(new Event('keyup'), { key })) }
  game.start({ seed: 77 })
  while (state.level === 1) step()
  rest(); assert.equal(saved.get('cozmc-salvage-contracts'), '1', 'the upgrade is kept as the ferry lands')
  assert.ok(messages.some(m => /Level 2 is next.*riverfork/i.test(m)))
  press(' '); advance(10)   // too soon: a press meant for the last level doesn't skip the card
  advance(60); game.setPaused!(true); advance(900); game.setPaused!(false); advance(5)   // paused, the card waits too
  assert.ok(!messages.includes('Level 2. Playing.'))
  press(' '); assert.ok(messages.includes('Level 2. Playing.'))
  assert.deepEqual(huds.at(-1), { score: state.score, lives: state.hull, level: 2 }, 'the bar shows what the level paid')
  while (state.level === 2) step()
  rest(); advance(700); assert.ok(messages.includes('Level 3. Playing.'), 'and by itself after ten seconds')
  // from here the pilot does nothing: the lane beats it, and the run is the levels' scores added up
  pads.length = 0; advance(levelTicks(3) + 5)
  assert.equal(results.length, 1); assert.equal(results[0].victory, 'Level 3 reached'); assert.equal(results[0].finalHud?.level, 3)
  assert.match(results[0].detail!, /2 ferries across · Your next run starts with Farbank Bell/)
  assert.equal(results[0].breakdown?.[0].max, 6 * 60); assert.ok(results[0].score >= state.banked)
  const run = JSON.parse(saved.get('cozmc-salvage-last-run')!) as Recording
  assert.equal(run.chain, true); assert.equal(run.tier, 1); assert.equal(verify(run).ok, true); assert.equal(run.score, results[0].score)
})

test('a turn held on the card between levels is flown as the level begins, and a held shot is not', t => {
  const { game, events, advance, messages, saved, finish } = cabinet(t, false, 3)
  const key = (type: string, k: string) => events.dispatchEvent(Object.assign(new Event(type), { key: k }))
  const fly = gunner(60), state = createSalvageState(5, rigFor(3), true)
  const buttons = Array.from({ length: 10 }, () => ({ pressed: false })), axes = [0, 0]
  Object.assign(navigator, { getGamepads: () => [{ id: 'Test Pad', connected: true, buttons, axes }] })
  const axis = (v = 0) => Math.sign(v) * (0.12 + 0.56 * Math.abs(v) ** (1 / 1.35))
  game.start({ seed: 5 })
  while (state.level === 1) { const i = fly(state); axes[0] = axis(i.x); axes[1] = axis(-(i.y ?? 0)); buttons[0].pressed = !!i.tow; buttons[7].pressed = !!i.fire; tickSalvage(state, i); advance(1) }
  axes[0] = axes[1] = 0; for (const b of buttons) b.pressed = false
  const began = state.tick
  key('keydown', 'ArrowLeft'); key('keydown', 'f'); advance(60); key('keydown', ' '); key('keyup', ' ')
  assert.ok(messages.includes('Level 2. Playing.')); advance(30); key('keyup', 'ArrowLeft')
  const run = finish(), after = run.changes.filter(c => c[0] >= began)
  assert.ok(after[0][0] === began && after[0][1] < 0, 'turning left from the first tick'); assert.ok(after.slice(0, 8).every(c => c[3] === 0), 'with nothing fired or latched')
  assert.ok(saved.size)
})

test('nothing is left over the last frame of a won run: the share card is made from it', t => {
  const { game, pads, results, words, advance } = cabinet(t, false), day = 20812, seed = seedFor(salvage.id, day)
  const fly = gunner(60), state = createSalvageState(seed), buttons = Array.from({ length: 10 }, () => ({ pressed: false })), axes = [0, 0]
  pads.push({ id: 'Test Pad', connected: true, buttons, axes } as unknown as Gamepad)
  const axis = (v = 0) => Math.sign(v) * (0.12 + 0.56 * Math.abs(v) ** (1 / 1.35))
  game.start({ seed, day })
  while (!state.over) { const i = fly(state); axes[0] = axis(i.x); axes[1] = axis(-(i.y ?? 0)); buttons[0].pressed = !!i.tow; buttons[7].pressed = !!i.fire; tickSalvage(state, i); advance(1) }
  assert.equal(results[0].victory, 'Ferry crossed'); assert.ok(words.includes('LANE CLEAR. THE FERRY IS CROSSING'))
  words.length = 0; advance(5); assert.ok(words.length); assert.ok(!words.some(w => /CROSSING/.test(w)), words.join(' | '))
})
