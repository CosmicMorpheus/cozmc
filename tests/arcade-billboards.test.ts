/* The "Advertise your token here" signs of the 3D arcade (src/arcade/billboards.ts and the files that stand them in the three games).
   Words on a board and nothing more: these tests keep it so, and keep the signs out of the games' rules and random numbers.
   What a sign looks like in a game is not tested here: that needs a browser that draws 3D. `npm test`. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'
import { ADVERT_COLOURS, ADVERT_FACE, ADVERT_SHAPES, advertFits, BILLBOARDS, createAdvertCanvas, easePower, gapTo, paintAdvert, powerAt, roadsideIndex, roadsideX, sairaReady, whenSaira } from '../src/arcade/billboards'

const read = (p: string) => readFileSync(new URL('../' + p, import.meta.url), 'utf8')
/** The files that draw or place a sign. */
const SIGN_FILES = ['src/arcade/billboards.ts', 'src/arcade/gfx/billboard.ts', 'src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts']
/** The three games' rules: the signs must not be in them. */
const RULES = ['src/arcade/games/moonshot.ts', 'src/arcade/games/moonBounce.ts', 'src/arcade/games/brickByBrick.ts']
const code = (p: string) => ts.transpileModule(read(p), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: true } }).outputText

/** Run `fn` with a page that hands out this canvas (or whatever `createElement` does). */
function withDocument<T>(createElement: () => unknown, fn: () => T, fonts?: unknown): T {
  const g = globalThis as { document?: unknown }, had = Object.getOwnPropertyDescriptor(g, 'document')
  Object.defineProperty(g, 'document', { value: { createElement, fonts }, configurable: true, writable: true })
  try { return fn() } finally { if (had) Object.defineProperty(g, 'document', had); else delete g.document }
}
/** A stand-in 2D canvas that notes what is written on it. */
function fakeCanvas(textWidth = 1000) {
  const text: unknown[][] = [], scale: number[][] = [], fonts: string[] = [], colours: string[] = [], noop = () => {}
  const ctx = { save: noop, restore: noop, scale: (...a: number[]) => { scale.push(a) }, fillRect() { colours.push(this.fillStyle) }, strokeRect() { colours.push(this.strokeStyle) }, beginPath: noop, moveTo: noop, lineTo: noop, stroke() { colours.push(this.strokeStyle) },
    measureText: () => ({ width: textWidth }), fillText(label: string, ...rest: number[]) { text.push([label, ...rest]); fonts.push(this.font); colours.push(this.fillStyle) }, font: '', fillStyle: '', strokeStyle: '' }
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, ctx, text, scale, fonts, colours }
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
    assert.doesNotMatch(js, /new FontFace|@font-face|\.woff|\.ttf|fonts\.add/, `${file} brings a font of its own`)
    if (file !== 'src/arcade/billboards.ts') assert.doesNotMatch(js, /document\.fonts|\.load\(/, `${file} asks for a font itself`)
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
test('Brick by Brick: the sign has a place of its own, and the monitor is the monitor again', () => {
  const rig = read('src/arcade/games/brick3d/rig.ts'), art = read('src/arcade/games/brickByBrickArt.ts')
  assert.doesNotMatch(art, /advert|billboard|monitor\.|veiled/i, 'the 2D words know nothing of the sign: the meter and the messages are drawn as they always were')
  assert.doesNotMatch(rig, /monitor\.advert|brickAdvertVisible|s\.lines|s\.pops/, 'the sign waits for no message and no count of lines')
  // where it hangs (classic pixels), against every place the cabinet draws or writes something: contract.ts PANEL, WELL, WALLS, and the arms' name plates (rows 0 to 13.5)
  const at = /const ADVERT = \{ x: ([\d.]+), y: ([\d.]+), w: ([\d.]+), z: (-?[\d.]+) \}/.exec(rig)!, [x, y, w] = at.slice(1, 4).map(Number), h = w / ADVERT_SHAPES.plate.aspect
  const sign = { x0: x - w / 2 - 0.5, y0: y - h / 2 - 0.5, x1: x + w / 2 + 0.5, y1: y + h / 2 + 0.5 }          // with its backing
  const taken = { hold: [6, 14, 53, 45], lines: [4, 54, 54, 101], crew: [6, 104, 52, 142], well: [54, -4, 138, 144], next: [139, 14, 187, 99], monitor: [138, 104.9, 188, 142], arms: [-2, 0.5, 194, 13.5] }
  for (const [name, [x0, y0, x1, y1]] of Object.entries(taken)) assert.ok(sign.x1 <= x0 || sign.x0 >= x1 || sign.y1 <= y0 || sign.y0 >= y1, `the sign lies over ${name}`)
  assert.ok(sign.x0 > 10.8 && sign.x1 < 47.2, 'between the two rods the lines board hangs on')
})
test('a sign loses its light quickly, gets it back slowly, and never jumps', () => {
  assert.equal(gapTo(100, 50, 100, 50, 40, 20), -10); assert.equal(gapTo(130, 50, 100, 50, 40, 20), 10); assert.equal(gapTo(100, 75, 100, 50, 40, 20), 15)
  assert.equal(powerAt(-5, 8, 26), 0.05); assert.equal(powerAt(8, 8, 26), 0.05); assert.equal(powerAt(26, 8, 26), 1); assert.equal(powerAt(99, 8, 26), 1); assert.ok(Math.abs(powerAt(17, 8, 26, 0.04) - 0.52) < 1e-9)
  let p = 1, frames = 0
  while (p > 0.05) { const next = easePower(p, 0.05, 1000 / 60); assert.ok(p - next <= 1 / 12 + 1e-9, 'a twelfth at most in one picture'); p = next; frames++ }
  assert.ok(frames >= 11 && frames <= 13, `dark in a fifth of a second (${frames} pictures)`)
  frames = 0; while (p < 1) { const next = easePower(p, 1, 1000 / 60); assert.ok(next - p <= 1 / 90 + 1e-9); p = next; frames++ }
  assert.ok(frames >= 85 && frames <= 88, `back in about a second and a half (${frames} pictures)`)
  assert.equal(easePower(0.3, 0.9, 0), 0.9); assert.equal(easePower(0.3, 0.9, -40), 0.9); assert.equal(easePower(0.3, 0.9, 5000), 0.9, 'a cut or a tab that was away: no stale fade')
  assert.equal(easePower(NaN, 0.5, 16), 1); assert.equal(easePower(0.5, 0.5, 16), 0.5)
  for (const file of ['src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts', 'src/arcade/games/brick3d/rig.ts']) assert.match(code(file), /easePower\(/, `${file}: its light changes through easePower only`)
})
test('the signs do not load with the page: what the page loads at once imports neither the words nor the drawing', () => {
  for (const file of ['src/arcade/games/brickByBrickArt.ts', 'src/arcade/games/moonshotArt.ts', 'src/arcade/games/moonBounceArt.ts', ...RULES]) assert.doesNotMatch(read(file), /from '[^']*billboards?'/, file)
})
test('a sign too small to read is not shown', () => {
  assert.equal(advertFits(768, 44), true); assert.equal(advertFits(400, 46), true); assert.equal(advertFits(343, 46), false); assert.equal(advertFits(768, 34.2), true); assert.equal(advertFits(533, 34.2), false); assert.equal(advertFits(343, 64, 100), true); assert.equal(advertFits(299, 64, 100), false)
  assert.equal(advertFits(NaN, 64), false); assert.equal(advertFits(-5, 64), false); assert.equal(advertFits(0, 64), false)
})
test('no page, no 2D canvas, or a canvas that throws: no sign, and nothing breaks', () => {
  assert.equal(createAdvertCanvas(), null)
  assert.equal(withDocument(() => ({ getContext: () => null }), () => createAdvertCanvas()), null)
  assert.equal(withDocument(() => { throw Error('unavailable') }, () => createAdvertCanvas()), null)
})
test('the sign is two lines and nothing else, in the brand’s colours, long lines made to fit', () => {
  for (const shape of ['board', 'plate'] as const) for (const low of [false, true]) {
    const fake = fakeCanvas(2000), art = withDocument(() => fake.canvas, () => createAdvertCanvas(low, shape))!
    const size = ADVERT_SHAPES[shape], wide = low ? size.low : size.full
    assert.equal(art.width, wide); assert.equal(art.height, wide / size.aspect); assert.ok(Number.isInteger(art.height))
    assert.deepEqual(fake.text.map(t => t[0]), ['ADVERTISE YOUR', 'TOKEN HERE'], 'no small line: at a sign’s size it was a smudge')
    assert.deepEqual(fake.scale, [[wide / (shape === 'plate' ? 1152 : 1024), art.height / (shape === 'plate' ? 256 : 512)]])
    // every colour on it is one of the brand guide's: panel #070707, line #2c2c2c, bone, phosphor, phosphor deep
    const guide = new Set<string>(Object.values(ADVERT_COLOURS))
    assert.ok(fake.colours.length >= 8 && fake.colours.every(c => guide.has(c)), fake.colours.join(' '))
    assert.ok(fake.fonts.every(f => /^800 \d+px system-ui, sans-serif$/.test(f)), 'a page without the brand’s type: the system face, and nothing is asked for')
    const sizes = fake.fonts.map(f => +/(\d+)px/.exec(f)![1]), first = shape === 'plate' ? [104, 112] : [178, 212], room = shape === 'plate' ? 1032 : 914
    sizes.forEach((px, n) => { assert.ok(px < first[n]); assert.ok(px * 2000 / first[n] <= room, 'a line measured too wide is set smaller, to fit') })
  }
  assert.deepEqual(ADVERT_COLOURS, { panel: '#070707', line: '#2c2c2c', bone: '#f1efe6', phosphor: '#8dff6a', deep: '#2c6b1f' })
  for (const file of [...SIGN_FILES, 'src/arcade/games/brick3d/rig.ts']) assert.doesNotMatch(read(file), /#080d0b|#536958|#a9b4ac|#343f38|#3b3d42|COZMC ARCADE/i, `${file}: a colour or a line that is not the brand's`)
})
test('the brand’s type: drawn where the page has it, asked for only where the page declares it, and the game is never kept waiting', async () => {
  const fake = fakeCanvas(100); paintAdvert(fake.ctx as unknown as CanvasRenderingContext2D, 384, 192, 'board', true)
  assert.deepEqual(fake.fonts, ["800 condensed 178px 'Saira', system-ui, sans-serif", "800 condensed 212px 'Saira', system-ui, sans-serif"])
  assert.match(ADVERT_FACE, /^800 condensed \d+px 'Saira'$/)
  // no page, a page without document.fonts, a page whose style sheet has no Saira: nothing is asked, nothing is called
  let asked = 0, came = 0
  const set = (faces: { family: string; status: string }[], loaded = faces) => ({ [Symbol.iterator]: () => faces[Symbol.iterator](), check: () => faces.some(f => f.status === 'loaded'), load: (..._: string[]) => { asked++; return Promise.resolve(loaded) } })
  whenSaira(() => came++); assert.equal(sairaReady(), false)
  withDocument(() => null, () => { whenSaira(() => came++); assert.equal(sairaReady(), false) })
  withDocument(() => null, () => { whenSaira(() => came++); assert.equal(sairaReady(), false) }, set([{ family: 'Silkscreen', status: 'loaded' }]))
  await new Promise(resolve => setImmediate(resolve)); assert.equal(asked, 0); assert.equal(came, 0)
  // declared and not yet there: the sign is drawn at once in the system face, and once more when the type has come
  const waiting = set([{ family: '"Saira"', status: 'unloaded' }], [{ family: 'Saira', status: 'loaded' }])
  withDocument(() => null, () => { assert.equal(sairaReady(), false); whenSaira(() => came++) }, waiting)
  assert.equal(came, 0, 'not in the same breath: building goes on'); await new Promise(resolve => setImmediate(resolve)); assert.equal(asked, 1); assert.equal(came, 1)
  // declared but it cannot be had (offline): the system face stays, and nothing breaks
  withDocument(() => null, () => whenSaira(() => came++), { ...set([{ family: 'Saira', status: 'error' }]), [Symbol.iterator]: () => [{ family: 'Saira', status: 'error' }][Symbol.iterator](), load: () => Promise.reject(new Error('offline')) })
  withDocument(() => null, () => whenSaira(() => came++), set([{ family: 'Saira', status: 'unloaded' }], []))
  await new Promise(resolve => setImmediate(resolve)); assert.equal(came, 1)
  withDocument(() => null, () => assert.equal(sairaReady(), true), set([{ family: 'Saira', status: 'loaded' }]))
  const face = code('src/arcade/gfx/billboard.ts')
  assert.match(face, /whenSaira\(\(\) => \{[^]*paintAdvert\([^]*needsUpdate = true/, 'the face draws the picture once more when the type comes')
  assert.doesNotMatch(face, /await /, 'and building never waits for it')
})
test('switched off: no canvas is drawn and no part is built', () => {
  const off = ts.transpileModule(read('src/arcade/billboards.ts').replace('enabled: true,', 'enabled: false,'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
  let made = 0
  const context = vm.createContext({ exports: {}, document: { createElement() { made++; return fakeCanvas().canvas } } })
  new vm.Script(off).runInContext(context)
  const m = context.exports as typeof import('../src/arcade/billboards')
  assert.equal(m.BILLBOARDS.enabled, false); assert.equal(m.createAdvertCanvas(), null); assert.equal(made, 0)
  // and every 3D file asks the one switch: a face that is not made is the only way a sign is ever absent
  assert.match(read('src/arcade/gfx/billboard.ts'), /if \(!BILLBOARDS\.enabled\) return null/)
  for (const file of ['src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts']) assert.match(read(file), /if \(!face\) return \{ update\(\) \{\}, showAll\(\) \{\}, dispose\(\) \{\} \}/, file)
  const rig = read('src/arcade/games/brick3d/rig.ts'), from = rig.indexOf("createAdvertFace(mats, tier, ADVERT.w, 'plate'")
  assert.match(rig.slice(from, from + 900), /if \(advert\) \{[^]*scene\.add\(advertBack\)[^]*scene\.add\(advert\.mesh\)\s*\}/, 'Brick by Brick: the backing and the plate are made only when there is a face')
})
test('a face is the marks’ own kind of plate: no shader of its own, and it gives everything back', () => {
  const face = code('src/arcade/gfx/billboard.ts')
  assert.match(face, /picturePlates\(/); assert.doesNotMatch(face, /ShaderMaterial|MeshBasicMaterial|onBeforeCompile/)
  for (const what of [/mesh\.geometry\.dispose\(\)/, /mesh\.material\.dispose\(\)/, /texture\.dispose\(\)/]) assert.match(face, what)
  for (const file of ['src/arcade/games/moonshot3d/billboards.ts', 'src/arcade/games/moonbounce3d/billboard.ts', 'src/arcade/games/brick3d/rig.ts']) assert.match(code(file), /face\.dispose\(\)|advert\?\.dispose\(\)/, file)
})
