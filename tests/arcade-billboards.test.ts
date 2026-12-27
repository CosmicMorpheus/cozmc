/* The "Advertise your token here" signs of the 3D arcade (src/arcade/billboards.ts and the files that stand them in the three games).
   Words on a board and nothing more: these tests keep it so, and keep the signs out of the games' rules and random numbers.
   What a sign looks like in a game is not tested here: that needs a browser that draws 3D. `npm test`. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { ADVERT_PIXELS, advertFits, BILLBOARDS, brickAdvertVisible, createAdvertCanvas, roadsideIndex, roadsideX } from '../src/arcade/billboards'
import { monitor } from '../src/arcade/games/brick3d/monitor'

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
/** The files that draw or place a sign. */
const SIGN_FILES = ['src/arcade/billboards.ts', 'src/arcade/gfx/billboard.ts', 'src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts']
/** The three games' rules: the signs must not be in them. */
const RULES = ['src/arcade/games/moonshot.ts', 'src/arcade/games/moonBounce.ts', 'src/arcade/games/brickByBrick.ts']
const code = (p: string) => ts.transpileModule(read(p), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: true } }).outputText

/** Run `fn` with a page that hands out this canvas (or whatever `createElement` does). */
function withDocument<T>(createElement: () => unknown, fn: () => T): T {
  const g = globalThis as { document?: unknown }, had = Object.getOwnPropertyDescriptor(g, 'document')
  Object.defineProperty(g, 'document', { value: { createElement }, configurable: true, writable: true })
  try { return fn() } finally { if (had) Object.defineProperty(g, 'document', had); else delete g.document }
}
/** A stand-in 2D canvas that notes what is written on it. */
function fakeCanvas(textWidth = 1000) {
  const text: unknown[][] = [], scale: number[][] = [], fonts: string[] = [], noop = () => {}
  const ctx = { save: noop, restore: noop, scale: (...a: number[]) => { scale.push(a) }, fillRect: noop, strokeRect: noop, beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
    measureText: () => ({ width: textWidth }), fillText(label: string, ...rest: number[]) { text.push([label, ...rest]); fonts.push(this.font) }, font: '' }
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, text, scale, fonts }
}

test('the words are a placeholder and nothing else: no address, no price, no wallet', () => {
  assert.equal(BILLBOARDS.label, 'Advertise your token here')
  assert.equal(BILLBOARDS.lines.join(' '), 'ADVERTISE YOUR TOKEN HERE')
  assert.doesNotMatch(JSON.stringify(BILLBOARDS), /https?:|www\.|burn|wallet|buy|connect|guarantee|\$|price/i)
  assert.ok(Object.isFrozen(BILLBOARDS))
})
test('no sign file fetches, links, listens, stores or draws a random number', () => {
  for (const file of [...SIGN_FILES, 'src/arcade/games/brick3d/rig.ts']) {
    const js = code(file)
    assert.doesNotMatch(js, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon|https?:\/\/|href|window\.open|localStorage|sessionStorage|cookie|addEventListener|navigator\./, `${file} reaches outside the picture`)
    assert.doesNotMatch(js, /Math\.random|rand\(|rng\(/, `${file} draws a random number`)
    assert.doesNotMatch(js, /FontFace|@font-face|\.woff|fonts\.load/, `${file} loads a font`)
  }
})
test('the games’ rules know nothing of the signs', () => {
  for (const file of RULES) assert.doesNotMatch(read(file), /billboard|advert/i, file)
})
test('Moonshot: one board at a time, each midway between two distance flags, from the camera alone', () => {
  assert.equal(roadsideIndex(NaN), 0); assert.equal(roadsideIndex(-1e4), 0); assert.equal(roadsideIndex(0), 0)
  assert.equal(roadsideX(0), 520); assert.equal(roadsideX(1), 1120)
  assert.equal(roadsideIndex(520 - 96), 0); assert.equal(roadsideIndex(1120 - 96), 1); assert.equal(roadsideIndex(1720 - 96 + 250), 2)
  for (let cam = 0; cam < 20000; cam += 7) {
    const i = roadsideIndex(cam), x = roadsideX(i)
    assert.ok(Number.isInteger(i) && i >= 0); assert.equal(i, roadsideIndex(cam), 'the same camera, the same board')
    // any other board is out of the picture (192 wide, the board 68 with its frame, and drawn a little smaller for standing behind)
    for (const other of [i - 1, i + 1]) if (other >= 0) assert.ok(Math.abs(roadsideX(other) - (cam + 96)) > 96 + 34 + 10, `camera ${cam}: board ${other} would show beside board ${i}`)
    // distance flags stand at x = 20 + 200 n (every 100 m): the nearest is 100 px from the board's middle, 66 px clear of its edge
    assert.equal((((x - 20) % 200) + 200) % 200, 100)
  }
  assert.ok(BILLBOARDS.roadsideSpacing > 192 + 68 + 80, 'further apart than the picture is wide')
  assert.ok(BILLBOARDS.firstRoadsideX - 34 > 122 + 192, 'never in the picture together with the launch site’s COZMC sign (its right edge is x 122)')
})
test('Brick by Brick: the monitor shows the sign by progress, and a message, danger and reduced motion come first', () => {
  const show = brickAdvertVisible
  assert.equal(show(0, false, false, false), false); assert.equal(show(2, false, false, false), false)
  for (const lines of [3, 4, 5, 12, 13, 14, 21]) assert.equal(show(lines, false, false, false), true, `${lines} lines`)
  for (const lines of [6, 8, 9, 11, 15, 20]) assert.equal(show(lines, false, false, false), false, `${lines} lines`)
  assert.equal(show(3, true, false, false), false, 'a message')
  assert.equal(show(3, false, true, false), false, 'danger')
  assert.equal(show(3, false, false, true), false, 'reduced motion')
  assert.equal(show(NaN, false, false, false), false); assert.equal(show(-3, false, false, false), false)
  assert.equal(monitor.advert, false, 'nothing shows until the 3D rig says so')
})
test('the signs do not load with the page: what the page loads at once imports neither the words nor the drawing', () => {
  for (const file of ['src/arcade/games/brickByBrickArt.ts', 'src/arcade/games/brick3d/monitor.ts', ...RULES]) assert.doesNotMatch(read(file), /from '[^']*billboards?'/, file)
})
test('a sign too small to read is not shown', () => {
  assert.equal(advertFits(768, 52), true); assert.equal(advertFits(343, 52), false); assert.equal(advertFits(343, 64, 100), true); assert.equal(advertFits(299, 64, 100), false)
  assert.equal(advertFits(NaN, 64), false); assert.equal(advertFits(-5, 64), false); assert.equal(advertFits(0, 64), false)
})
test('no page, no 2D canvas, or a canvas that throws: no sign, and nothing breaks', () => {
  assert.equal(createAdvertCanvas(), null)
  assert.equal(withDocument(() => ({ getContext: () => null }), () => createAdvertCanvas()), null)
  assert.equal(withDocument(() => { throw Error('unavailable') }, () => createAdvertCanvas()), null)
})
test('the sign is drawn once, 384 by 192 (256 by 128 on Low), three lines, long lines made to fit, in the system’s own type', () => {
  for (const low of [false, true]) {
    const fake = fakeCanvas(), art = withDocument(() => fake.canvas, () => createAdvertCanvas(low))!
    const wide = low ? ADVERT_PIXELS.low : ADVERT_PIXELS.full
    assert.equal(art.width, wide); assert.equal(art.height, wide / 2)
    assert.deepEqual(fake.text.map(t => t[0]), ['COZMC ARCADE', 'ADVERTISE YOUR', 'TOKEN HERE'])
    assert.deepEqual(fake.scale, [[wide / 1024, wide / 1024]])
    assert.ok(fake.fonts.every(f => /system-ui, sans-serif$/.test(f)), 'no fetched font')
    assert.deepEqual(fake.fonts.slice(1), ['800 93px system-ui, sans-serif', '800 116px system-ui, sans-serif'], 'a line measured 1000 wide is set smaller, to 880')
  }
  assert.deepEqual(ADVERT_PIXELS, { full: 384, low: 256 })
})
test('switched off: no canvas is drawn, nothing shows on the monitor', () => {
  const off = ts.transpileModule(read('src/arcade/billboards.ts').replace('enabled: true,', 'enabled: false,'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
  let made = 0
  const context = vm.createContext({ exports: {}, document: { createElement() { made++; return fakeCanvas().canvas } } })
  new vm.Script(off).runInContext(context)
  const m = context.exports as typeof import('../src/arcade/billboards')
  assert.equal(m.BILLBOARDS.enabled, false); assert.equal(m.createAdvertCanvas(), null); assert.equal(made, 0)
  assert.equal(m.brickAdvertVisible(3, false, false, false), false)
  // and every 3D file asks the one switch: a face that is not made is the only way a sign is ever absent
  assert.match(read('src/arcade/gfx/billboard.ts'), /if \(!BILLBOARDS\.enabled\) return null/)
  for (const file of ['src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts']) assert.match(read(file), /if \(!face\) return \{ update\(\) \{\}, showAll\(\) \{\}, dispose\(\) \{\} \}/, file)
})
test('a face is the marks’ own kind of plate: no shader of its own, and it gives everything back', () => {
  const face = code('src/arcade/gfx/billboard.ts')
  assert.match(face, /picturePlates\(/); assert.doesNotMatch(face, /ShaderMaterial|MeshBasicMaterial|onBeforeCompile/)
  for (const what of [/mesh\.geometry\.dispose\(\)/, /mesh\.material\.dispose\(\)/, /texture\.dispose\(\)/]) assert.match(face, what)
  for (const file of ['src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts', 'src/arcade/games/brick3d/rig.ts']) assert.match(code(file), /face\.dispose\(\)|advert\?\.dispose\(\)/, file)
})
