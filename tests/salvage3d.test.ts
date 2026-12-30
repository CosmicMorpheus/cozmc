import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { salvage } from '../src/arcade/games/salvage'
import { DEMO } from '../src/arcade/games/salvageDemo'
import { TICK_MS, createSalvageState } from '../src/arcade/games/salvageEngine'
import { CAM } from '../src/arcade/games/salvageArt'
import { createScene } from '../src/arcade/games/salvageScene'
import { drawnByProcessor } from '../src/arcade/gfx/stage'
import { sfx } from '../src/arcade/sfx'

/* Nightshift Salvage's 3D view, made with the real three.js on a graphics card that draws nothing and keeps a diary: the shaders it is handed, and what
   it is asked to draw. Its shaders are finished when the test says so. */
const FINISHED = 0x91b1                                                     // COMPLETION_STATUS_KHR: "is it finished?", asked without waiting
class Card {
  gl: WebGL2RenderingContext; shaders = 0; draws = 0; asked = 0; lost = false; canvas = new EventTarget() as HTMLCanvasElement
  /** a shader was used, or asked about in a way that waits, before it was finished: here a real page stands still */
  waited = 0
  constructor(readonly name: string, private ready: () => boolean) {
    const numbers = new Map<string, number>(), number = (key: string) => numbers.get(key) ?? (numbers.set(key, 0x10000 + numbers.size * 64), numbers.get(key)!)
    const wait = () => { if (!this.ready()) this.waited++ }
    const calls: Record<string, (...a: any[]) => unknown> = {
      isContextLost: () => this.lost, getContextAttributes: () => ({}), getSupportedExtensions: () => [], getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }),
      getExtension: (n: string) => n === 'WEBGL_lose_context' ? { loseContext: () => this.take(), restoreContext() {} } : n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 'its name' } : n === 'KHR_parallel_shader_compile' ? { COMPLETION_STATUS_KHR: FINISHED } : {},
      getParameter: (p: unknown) => p === 'its name' ? this.name : p === number('VERSION') ? 'WebGL 2.0' : p === number('SCISSOR_BOX') || p === number('VIEWPORT') ? [0, 0, 1, 1] : 16,
      getProgramParameter: (_: unknown, p: number) => { this.asked++; if (p === FINISHED) return this.ready(); wait(); return p === number('LINK_STATUS') ? true : 0 },
      linkProgram: () => { this.shaders++ }, clientWaitSync: () => number('ALREADY_SIGNALED'), getProgramInfoLog: () => (wait(), ''), getShaderInfoLog: () => '', getError: () => 0,
    }
    for (const draw of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) calls[draw] = () => { wait(); this.draws++ }
    this.gl = new Proxy(calls, { get: (_, key: string) => { const call = calls[key]; return call ?? (/^[A-Z][A-Z0-9_]*$/.test(key) ? number(key) : /^create|^fenceSync/.test(key) ? () => ({}) : () => null) } }) as unknown as WebGL2RenderingContext
    Object.assign(this.canvas, { width: 1, height: 1, style: {}, setAttribute() {}, getContext: () => this.gl })
  }
  /** The graphics are taken away, and given back empty: as phones do in the background, and browsers after a driver has given up. */
  take() { if (this.lost) return; this.lost = true; this.canvas.dispatchEvent(new Event('webglcontextlost')) }
  give() { this.lost = false; this.canvas.dispatchEvent(new Event('webglcontextrestored')) }
}
const NVIDIA = 'ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)', PROCESSOR = 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)'

/** A page whose browser makes such a card for every canvas that asks for WebGL. */
function page(name = NVIDIA) {
  const cards: Card[] = [], works = { ready: true }
  const document = Object.assign(new EventTarget(), { createElementNS: () => { const card = new Card(name, () => works.ready); cards.push(card); return card.canvas } })
  Object.defineProperty(globalThis, 'document', { configurable: true, value: document })
  return { cards, works }
}
const wait = (ms: number) => new Promise<void>(go => setTimeout(go, ms))
const until = async (what: string, done: () => boolean) => { for (let i = 0; !done(); i++) { assert.ok(i < 5000, `in vain: ${what}`); await wait(1) } }

test('every shader goes to the graphics card first, and nothing is drawn, and the page waits for nothing, before all of them are finished', async () => {
  const { cards, works } = page(); works.ready = false
  let pauses = 0
  const making = createScene(false, 'full', createSalvageState(DEMO.seed), async () => { pauses++; await wait(0) }), [card] = cards
  await until('the shaders are asked after', () => card.asked > 200 || card.draws > 0)   // the card takes its time over them
  const handed = card.shaders
  assert.ok(handed > 15, `${handed} shaders handed over`)
  assert.equal(card.draws, 0, 'nothing is drawn yet'); assert.equal(card.waited, 0, 'the page waits for none of them'); assert.ok(pauses > 20, 'the page could draw all the while')
  works.ready = true
  const scene = await making
  assert.ok(card.draws > 0, 'the sky and a first picture out of sight')
  // the pictures of the game then need no shader that was not handed over: not the plain ones, and not those of a load that is see-through in front of the tug
  const s = createSalvageState(DEMO.seed), view = { eye: { x: 0, y: CAM.up as number, back: CAM.back as number }, time: 1, reduced: false, running: true, paused: false, prompt: 'SPACE' }
  scene.setPicture('full', 480); scene.render(s, view)
  s.towing = 0; Object.assign(s.modules[0], { state: 'towed', x: 0, y: 1, z: s.tug.z + 2 }); s.shots.push({ x: 0, y: 0, z: s.tug.z + 20, big: true } as (typeof s.shots)[0])
  for (let i = 0; i < 3; i++) scene.render(s, view)
  assert.equal(card.shaders, handed, 'no shader was made later')
  scene.dispose()
})

test('WebGL that the processor draws is not used at all: the game would crawl', async () => {
  const names: [string, boolean][] = [[NVIDIA, false], ['Apple GPU', false], ['Mali-G57 MC2', false], [PROCESSOR, true], ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)', true], ['llvmpipe (LLVM 15.0.7, 256 bits)', true]]
  for (const [name, weak] of names) assert.equal(drawnByProcessor(new Card(name, () => true).gl), weak, name)
  const { cards } = page(PROCESSOR)
  await assert.rejects(async () => createScene(false, 'full', createSalvageState(DEMO.seed), () => wait(0)))
  assert.deepEqual([cards.length, cards[0].shaders, cards[0].draws], [1, 0, 0])
})

/** The real cabinet on that page. `pictures`: how often it showed the 3D view so far. */
function cabinet(t: TestContext, cards: Card[]) {
  let now = 0, frame: FrameRequestCallback, pictures = 0
  const noop = () => {}, events = new EventTarget(), gradient = () => ({ addColorStop: noop }), words: string[] = []
  const ctx = new Proxy({ createLinearGradient: gradient, createRadialGradient: gradient, measureText: () => ({ width: 10 }), fillText: (w: string) => words.push(w), drawImage: (from: unknown) => { if (cards.some(c => c.canvas === from)) pictures++ } }, { get: (o, key) => Reflect.get(o, key) ?? noop })
  const globals = {
    navigator: { getGamepads: () => [] }, window: events, performance: { now: () => now }, localStorage: { getItem: () => null, setItem: noop },
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events),
    matchMedia: () => ({ matches: false }), ResizeObserver: class { observe() {} disconnect() {} }, requestAnimationFrame: (fn: FrameRequestCallback) => { frame = fn; return 1 }, cancelAnimationFrame: noop,
  }
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, value })
  for (const sound of ['start', 'over', 'tone', 'noise', 'level'] as const) t.mock.method(sfx, sound, noop)
  const game = salvage.create(Object.assign(new EventTarget(), { style: {}, getContext: () => ctx }) as unknown as HTMLCanvasElement, { onHud: noop, onOver: noop })
  t.after(() => game.destroy())
  const advance = (ticks: number) => { for (let i = 0; i < ticks; i++) frame(now += TICK_MS) }
  /** plays on for half a second of real time, in which the 3D view could come */
  const playOn = async () => { for (let i = 0; i < 50; i++) { advance(1); await wait(10) } }
  return { game, advance, playOn, words, get pictures() { return pictures }, comesIn: async () => { const n = pictures; await until('the 3D view', () => { advance(1); return pictures > n }) } }
}

test('the flat view plays until the 3D one is ready, and a run that is being flown is never disturbed for it', async t => {
  const { cards, works } = page(); works.ready = false
  const cab = cabinet(t, cards)
  await until('the shaders are asked after', () => { cab.advance(1); return cards[0]?.asked > 200 || cab.pictures > 0 })
  assert.equal(cab.pictures, 0); assert.ok(cab.words.some(w => /2D VIEW/.test(w)))
  cab.game.start({ seed: 5 }); works.ready = true                           // ready a moment after the run began: too late for it
  await cab.playOn(); assert.equal(cab.pictures, 0); assert.equal(cards[0].draws, 0, 'nor is anything drawn out of sight meanwhile')
  cab.game.setPaused!(true); await cab.comesIn()                            // paused, there is time for it
  cab.game.setPaused!(false); const n = cab.pictures; await cab.playOn(); assert.ok(cab.pictures > n + 40, 'and it stays')
  assert.equal(cards[0].waited, 0)
})

test('graphics taken away in a run come back after it, and the second time in a visit the flat view stays', async t => {
  const { cards } = page(), cab = cabinet(t, cards)
  await cab.comesIn(); cab.game.start({ seed: 5 }); cab.advance(10)
  cards[0].take(); cab.advance(5); cards[0].give(); let n = cab.pictures
  await cab.playOn(); assert.deepEqual([cab.pictures, cards.length], [n, 1], 'nothing is built while the run is on')
  cab.game.setPaused!(true); await cab.comesIn(); assert.equal(cards.length, 2)
  cards[1].take(); cab.advance(5); cards[1].give(); n = cab.pictures
  await cab.playOn(); assert.deepEqual([cab.pictures, cards.length], [n, 2], 'a card that cannot bear it is not asked a third time')
  cab.game.destroy()
  const again = cabinet(t, cards); await again.playOn(); assert.deepEqual([again.pictures, cards.length], [0, 2], 'nor when the game is opened again')
})
