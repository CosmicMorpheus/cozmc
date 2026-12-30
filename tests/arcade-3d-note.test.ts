import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import { NOTE_KEY, ON_KEY, TIER_KEY } from '../src/arcade/gfx/choice'
import type { BuildOptions, View } from '../src/arcade/gfx/contract'

/* The stage the 3D games share (src/arcade/gfx/stage.ts), in a browser that can end badly: what does the next visit do? Built as for the site, without the
   test hook, and loaded afresh for every visit; only the browser's storage lives on from one visit to the next. */
const { outputFiles: [stageCode] } = await build({ entryPoints: [new URL('../src/arcade/gfx/stage.ts', import.meta.url).pathname], bundle: true, write: false, format: 'esm', define: { 'import.meta.env.DEV': 'false', 'import.meta.env.VITE_GFX_TEST': '""' } })
const wait = (ms = 30) => new Promise<void>(go => setTimeout(go, ms)), noop = () => {}
const give = (globals: Record<string, unknown>) => { for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { configurable: true, writable: true, value }) }

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>
const storage = () => { const kept = new Map<string, string>(); return { kept, getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) } }
let visits = 0
/** The page is opened and a 3D game with it. To end a visit badly, just open the next. */
async function visit(localStorage: Storage) {
  const asked: string[] = [], cards: { gl: { gone: boolean }; canvas: EventTarget }[] = [], page = new EventTarget(), said: string[] = []
  const document = Object.assign(new EventTarget(), { hidden: false, createElement: () => {
    const gl = { gone: false, getExtension: (n: string) => n === 'WEBGL_debug_renderer_info' ? null : { loseContext: noop }, isContextLost: () => gl.gone }
    const canvas = Object.assign(new EventTarget(), { style: {}, setAttribute: noop, remove: noop, parentElement: null, getContext: () => { cards.push({ gl, canvas }); return gl } }); return canvas
  } })
  give({ document, localStorage, window: page, WebGL2RenderingContext: class {}, addEventListener: page.addEventListener.bind(page), removeEventListener: page.removeEventListener.bind(page), requestAnimationFrame: noop })
  const { stage } = await import(`data:text/javascript;base64,${Buffer.from(stageCode.text).toString('base64')}#${++visits}`) as typeof import('../src/arcade/gfx/stage')
  const canvas = Object.assign(new EventTarget(), { width: 320, height: 200, clientWidth: 640, style: {}, parentElement: {}, before: noop })
  canvas.addEventListener('cozmc:graphics', e => said.push((e as CustomEvent<string>).detail))
  const game = { warm: async () => {}, render: noop, resize: noop, setStep: noop, dispose: noop, stats: { programs: 0, calls: 0, triangles: 0 } }
  const idle = () => { if (view?.frame(true)) view.render({}) }
  let view: View<object> | undefined
  view = stage<object, object>(new Proxy({ canvas }, { get: (o, key) => Reflect.get(o, key) ?? noop }) as unknown as CanvasRenderingContext2D, {}, idle, async () => ({ create: (_: object, o: BuildOptions) => { asked.push(o.tier); return game } }))
  await wait()
  return {
    view, cards, get state() { return view!.state },
    /** the tiers 3D was built at in this visit */
    asked,
    /** a run, from its first picture to the idle one after it */
    run() { view!.begin(); for (let i = 0; i < 5; i++) if (view!.frame(false)) view!.render({}); idle() },
    /** the graphics process has ended: every context is gone */
    fell() { const c = cards.at(-1)!; c.gl.gone = true; c.canvas.dispatchEvent(new Event('webglcontextlost')) },
    hide(hidden: boolean) { document.hidden = hidden; document.dispatchEvent(new Event('visibilitychange')) },
    /** the page is closed or reloaded in good order */
    close() { page.dispatchEvent(new Event('pagehide')) },
  }
}
const DAY = 86_400_000
const at = (t: TestContext, day: number) => { t.mock.method(Date, 'now', () => Date.UTC(2026, 11, 30, 12) + day * DAY) }

test('a tab that ends while 3D is on: one tier lower next time, and after Low the original picture for that day', async t => {
  const kept = storage(); at(t, 0)
  let v = await visit(kept); assert.deepEqual([v.asked, v.state], [['medium'], '3d'])
  assert.equal(kept.getItem(NOTE_KEY), 'medium', 'noted, and not yet proven')
  v = await visit(kept); assert.deepEqual([v.asked, v.state, kept.getItem(TIER_KEY)], [['low'], '3d', 'low'])
  v = await visit(kept); assert.deepEqual([v.asked, v.state, v.cards.length], [[], 'unavailable', 0], 'the graphics are not even asked for')
  v.view.destroy(); v = await visit(kept); assert.deepEqual([v.asked, v.state], [[], 'unavailable'], 'however often the game is opened that day')
  // the player can still ask for it
  v.view.command('3d-on'); await wait(); assert.deepEqual([v.asked, v.state], [['low'], '3d']); v.view.destroy()
  v = await visit(kept); assert.deepEqual([v.asked, v.state], [['low'], '3d'], 'it went well')
  await visit(kept); at(t, 1); v = await visit(kept); assert.deepEqual([v.asked, v.state], [['low'], '3d'], 'and the next day it is tried again by itself')
})

test('3D that takes the graphics down twice in a visit is not built the same way in the next, though the game was left in good order', async t => {
  const kept = storage(); at(t, 0)
  const v = await visit(kept); v.fell(); await wait(600); assert.deepEqual(v.asked, ['medium', 'medium'])
  v.fell(); await wait(); assert.equal(v.state, 'classic'); v.view.destroy(); v.close()
  assert.deepEqual((await visit(kept)).asked, ['low'])
})

test('nothing is held against 3D when the game is left, the page closed or put away, or a whole run was shown', async t => {
  at(t, 0)
  const ends: Record<string, (v: Awaited<ReturnType<typeof visit>>) => unknown> = {
    'the game is left': v => v.view.destroy(), 'the page is closed': v => v.close(), 'a phone ends the page in the background': v => v.hide(true),
    'a phone takes the graphics away in the background': async v => { v.hide(true); v.fell(); v.hide(false); await wait(600); v.close() },
    'a run was shown, and the tab ended later': v => v.run(),
    'the graphics were taken away once, and a run was shown after that': async v => { v.fell(); await wait(600); v.run() },
  }
  for (const [what, end] of Object.entries(ends)) {
    const kept = storage(), v = await visit(kept); assert.deepEqual([v.asked, v.state], [['medium'], '3d']); await end(v)
    assert.equal(kept.getItem(NOTE_KEY), null, what); assert.deepEqual((await visit(kept)).asked, ['medium'], what)
  }
  // back from the background, the note is there again
  const kept = storage(), v = await visit(kept); v.hide(true); v.hide(false); await wait(1050); assert.equal(kept.getItem(NOTE_KEY), 'medium')
})

test('where the browser keeps nothing, because its storage is blocked or full, all is as it was', async t => {
  at(t, 0)
  const blocked: Storage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
  const full: Storage = { getItem: () => null, setItem() { throw new Error('full') }, removeItem: noop }
  for (const kept of [blocked, full]) for (let i = 0; i < 3; i++) { const v = await visit(kept); assert.deepEqual([v.asked, v.state], [['medium'], '3d']); v.run(); v.view.destroy(); assert.equal(v.state, 'classic') }
})

test('a better tier that is being tried and ends badly is not tried again, and the usual one stays', async t => {
  const kept = storage(); at(t, 0); kept.setItem(TIER_KEY, 'medium'); kept.setItem('cozmc-arcade-3d-try', 'high'); kept.setItem('cozmc-arcade-3d-start', '1'); kept.setItem(ON_KEY, 'on')
  assert.deepEqual((await visit(kept)).asked, ['high'])
  assert.deepEqual((await visit(kept)).asked, ['medium']); assert.equal(kept.getItem('cozmc-arcade-3d-try'), 'no')
})
