/* The pictures of Holo cards as the server draws them (netlify/cozmling/holo-draw.mjs, docs/holo-mint.md):
   what they are, that every control shows, that the video closes, and that they look as a browser draws the same design
   (that one needs Playwright's Chromium and is skipped without it, like the video's own check without ffmpeg). */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, globSync, readFileSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { CORNERS, drawFrames, drawMoving, drawStill, MOVING, STILL } from '../netlify/cozmling/holo-draw.mjs'
import listed from '../netlify/cozmling/holo-artworks.json' with { type: 'json' }
import { type Design, startingDesign } from '../src/holo/design.mjs'
import { eyesOf } from '../src/holo/looks'

const root = resolve(import.meta.dirname, '..')
const sha = (b: Uint8Array | string) => createHash('sha256').update(b).digest('hex')
const [FIRST, SECOND] = listed as any[]
const look = (over: Partial<Design> = {}): Design => ({ ...startingDesign(), ...over })
/** Nothing but the card itself: no foil, no sparkles, no pulse. */
const PLAIN = look({ foil: 0, sparkle: 0, pulse: 0, tilt: 0 })
const GLOWS = [{ x: .42, y: .33, radius: .05, color: '#149aff' }, { x: .6, y: .7, radius: .15, color: '#ff3b6b' }]

async function pixels(png: Uint8Array | string) {
  const image = await loadImage(png as any), canvas = createCanvas(image.width, image.height), c = canvas.getContext('2d')
  c.drawImage(image, 0, 0)
  return { width: image.width, height: image.height, data: c.getImageData(0, 0, image.width, image.height).data as unknown as Uint8Array }
}
/** The mean difference of two pictures' colours (0 to 255), over the rows from y0 to y1 (0 to 1). */
function difference(a: Uint8Array, b: Uint8Array, width: number, y0 = 0, y1 = 1) {
  assert.equal(a.length, b.length)
  const height = a.length / 4 / width
  let sum = 0, n = 0
  for (let i = Math.floor(y0 * height) * width * 4; i < Math.floor(y1 * height) * width * 4; i += 4) for (let k = 0; k < 3; k++) { sum += Math.abs(a[i + k] - b[i + k]); n++ }
  return sum / n
}
const at = (data: Uint8Array, width: number, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)]

test('the picture: a PNG of 1080 x 1512 with see-through corners, the same bytes for the same card', async () => {
  const one = await drawStill(FIRST, look()), p = await pixels(one)
  assert.ok(Buffer.isBuffer(one)); assert.equal(one.subarray(1, 4).toString(), 'PNG')
  assert.deepEqual([p.width, p.height], [1080, 1512]); assert.deepEqual([STILL.width, STILL.height], [1080, 1512])
  for (const [x, y] of [[0, 0], [1079, 0], [0, 1511], [1079, 1511]]) assert.equal(at(p.data, 1080, x, y)[3], 0)
  assert.equal(at(p.data, 1080, 540, 756)[3], 255)
  assert.equal(sha(await drawStill(FIRST, look())), sha(one))
  assert.notEqual(sha(await drawStill(SECOND, look())), sha(one))
})

test('the still picture of a look with a pulse shows its glows in full light, where and in what colour they are', async () => {
  const plain = await pixels(await drawStill(FIRST, PLAIN)), lit = await pixels(await drawStill(FIRST, { ...PLAIN, pulse: 100, glows: GLOWS })), dark = await pixels(await drawStill(FIRST, { ...PLAIN, glows: GLOWS }))
  assert.equal(difference(dark.data, plain.data, 1080), 0, 'without a pulse they never light, in the moving picture either')
  for (const g of GLOWS) {
    const x = Math.round((59 + g.x * 882) * 1.08), y = Math.round((228 + g.y * 882) * 1.08), was = at(plain.data, 1080, x, y), now = at(lit.data, 1080, x, y), colour = [1, 3, 5].map(i => parseInt(g.color.slice(i, i + 2), 16))
    colour.forEach((v, k) => { const full = 255 - (255 - was[k]) * (255 - v * .94) / 255; assert.ok(Math.abs(now[k] - full) < 14, `glow at ${x}, ${y}: ${now} from ${was} in ${colour}`) })
  }
})

test('glowing eyes: in full light in the still picture, in their colour; in the moving one they rise and fall with the speed, and nothing far from them changes', async () => {
  const eyes = eyesOf(FIRST.id)!, red = { color: '#ff2010', power: 100, size: 100 }, lit = { ...PLAIN, speed: 4, eyes: red }, near = 6 * Math.max(...eyes.map(e => e[2]))
  /** The mean colour of a spot on an eye, and the largest change in the picture away from every eye (and from the infinity sign below it, which beats with them). */
  const spot = (d: Uint8Array, width: number, e: readonly number[]) => { const k = width / 1000, x = Math.round((59 + e[0] * 882) * k), y = Math.round((228 + (e[1] + e[3]) * 882) * k), sum = [0, 0, 0]; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) at(d, width, x + u, y + v).slice(0, 3).forEach((c, i) => { sum[i] += c / 25 }); return sum }
  const elsewhere = (a: Uint8Array, b: Uint8Array, width: number) => { let most = 0; const k = width / 1000; for (let i = 0; i < a.length; i += 4) { const x = (i / 4 % width / k - 59) / 882, y = (Math.floor(i / 4 / width) / k - 228) / 882; if (y < 1.04 && eyes.every(e => Math.hypot(x - e[0], y - e[1]) > near)) for (let c = 0; c < 3; c++) most = Math.max(most, Math.abs(a[i + c] - b[i + c])) } return most }
  const plain = await pixels(await drawStill(FIRST, PLAIN)), still = await pixels(await drawStill(FIRST, lit))
  for (const e of eyes) { const [r, , b] = spot(still.data, 1080, e), [was] = spot(plain.data, 1080, e); assert.ok(r > was + 60 && r > b + 20, `an eye at ${e[0]}, ${e[1]}: red ${was.toFixed(0)}, then ${r.toFixed(0)}`) }
  assert.ok(elsewhere(still.data, plain.data, 1080) <= 3, String(elsewhere(still.data, plain.data, 1080)))
  const [low, half, high, back, again] = await drawFrames(FIRST, lit, [0, .5, 1, 2, 3]), width = MOVING.width, red0 = (f: Buffer) => spot(f, width, eyes[0])[0]
  assert.ok(red0(high) > red0(half) + 15 && red0(half) > red0(low) + 15, [low, half, high].map(f => red0(f).toFixed(0)).join(' ')); assert.equal(sha(back), sha(low), 'dark again after two seconds'); assert.equal(sha(again), sha(high))
  const other = await pixels(await drawStill({ ...FIRST, id: 'somebody-elses' }, lit)); assert.equal(difference(other.data, plain.data, 1080), 0, 'an artwork whose eyes nobody measured')
})

test('cards asked for at the same moment are drawn one after another, none with anything of another', async () => {
  const cards: [any, Design][] = [[FIRST, look()], [SECOND, look({ sparkle: 100, foil: 20 })], [FIRST, look({ sparkle: 150 })]]
  const alone = []
  for (const [entry, design] of cards) alone.push(sha(await drawStill(entry, design)))
  assert.equal(new Set(alone).size, 3)
  assert.deepEqual((await Promise.all(cards.map(([entry, design]) => drawStill(entry, design)))).map(sha), alone)
  const order: string[] = [], watched = (name: string) => ({ ...FIRST, get art() { order.push(`${name} begins`); return FIRST.art } })
  await Promise.all(['a', 'b'].map(name => drawStill(watched(name), PLAIN).then(() => order.push(`${name} is done`))))
  assert.deepEqual([...new Set(order)], ['a begins', 'a is done', 'b begins', 'b is done'])
  // one that fails doesn't hold up the next
  const [bad, good] = await Promise.allSettled([drawStill({ ...FIRST, art: { ...FIRST.art, sha256: 'f'.repeat(64) } }, look()), drawStill(...cards[0])])
  assert.equal(bad.status, 'rejected'); assert.equal(sha((good as any).value), alone[0])
})

test('only a whole design and the listed files are drawn', async () => {
  await assert.rejects(drawStill(FIRST, { ...look(), foil: 101 }), /Not a card design/)
  await assert.rejects(drawStill(FIRST, { ...look(), art: 'x' } as any), /Not a card design/)
  await assert.rejects(drawStill({ ...FIRST, art: { ...FIRST.art, sha256: SECOND.art.sha256 } }, look()), /not the listed one/)
  await assert.rejects(drawStill({ ...FIRST, signature: { ...FIRST.signature, sha256: 'f'.repeat(64) } }, look()), /not the listed one/)
  const outside = '/../package.json'
  await assert.rejects(drawStill({ ...FIRST, art: { path: outside, sha256: sha(readFileSync(join(root, 'package.json'))) } }, look()), /Not an artwork file/)
})

test('every control shows in the moving picture', async () => {
  const { width } = MOVING, frames = async (design: Design, ...times: number[]) => await drawFrames(FIRST, design, times) as Buffer[]
  const [plain] = await frames(PLAIN, 0)
  assert.equal(plain.length, 720 * 1008 * 4)
  // foil and sparkle: more of either changes the card more; sparkle goes on growing past 100, where the second layer begins
  const from = async (over: Partial<Design>) => difference((await frames({ ...PLAIN, ...over }, 1))[0], plain, width)
  const foil = [await from({ foil: 0 }), await from({ foil: 50 }), await from({ foil: 100 })]
  assert.equal(foil[0], 0); assert.ok(foil[1] > 1 && foil[2] > foil[1] * 1.3, String(foil))
  const sparkle = [await from({ sparkle: 50 }), await from({ sparkle: 100 }), await from({ sparkle: 150 }), await from({ sparkle: 200 })]
  sparkle.reduce((before, now) => { assert.ok(now > before + .2, String(sparkle)); return now })
  // tilt: how far the light travels; without it the foil stays as it is
  const [still, moved] = await frames({ ...PLAIN, foil: 100 }, 0, 2)
  assert.equal(difference(still, moved, width), 0)
  const travel = async (tilt: number) => { const [a, b] = await frames({ ...PLAIN, foil: 100, tilt }, 0, 2); return difference(a, b, width) }
  const [little, far] = [await travel(3), await travel(18)]
  assert.ok(little > .5 && far > little * 1.5, `${little} ${far}`)
  // pulse breathes, and lights the glows where the buyer put them, in their colour: dark at 0 s, brightest at 2 s
  const [dark, bright] = await frames({ ...PLAIN, pulse: 100, glows: GLOWS }, 0, 2)
  assert.equal(difference(dark, plain, width), 0)
  for (const g of GLOWS) {
    const x = Math.round((59 + g.x * 882) * .72), y = Math.round((228 + g.y * 882) * .72), was = at(plain, width, x, y), now = at(bright, width, x, y)
    const colour = [1, 3, 5].map(i => parseInt(g.color.slice(i, i + 2), 16))
    colour.forEach((v, k) => { const lit = 255 - (255 - was[k]) * (255 - v * .94) / 255; assert.ok(Math.abs(now[k] - lit) < 14, `glow at ${x}, ${y}: ${now} from ${was} in ${colour}`) })
  }
  const [none] = await frames({ ...PLAIN, pulse: 0, glows: GLOWS }, 2)
  assert.equal(difference(none, plain, width), 0, 'without pulse a glow never lights')
})

for (const [what, more] of Object.entries({ 'the plain look': {}, 'a sky and a sweeping foil': { nebula: 80, currents: 60, starlight: 80, aurora: 80, stardust: 60, comets: 100, finish: { name: 'gold', angle: 30, sweep: 1, place: 'full', strokes: [] } } } as Record<string, Partial<Design>>)) test(`the loop closes with ${what}: after 8 seconds everything is where it began, and the last step is as small as any other`, async () => {
  const design = look({ tilt: 18, pulse: 100, glows: GLOWS, ...more }), step = 1 / MOVING.fps, last = 8 - step
  const [first, next, middle, after, before, end] = await drawFrames(FIRST, design, [0, step, 3, 3 + step, last, 8]) as Buffer[]
  assert.equal(sha(end), sha(first))
  const seam = difference(before, first, MOVING.width), steps = [difference(first, next, MOVING.width), difference(middle, after, MOVING.width)]
  assert.ok(seam > 0 && seam < 1.5 * Math.max(...steps), `${seam} against ${steps}`)
  for (const [x, y] of [[0, 0], [719, 0], [0, 1007], [719, 1007]]) assert.deepEqual(at(first, 720, x, y), [5, 7, 16, 255], CORNERS)
})

/** An MP4's boxes, by their path. */
function boxes(b: Buffer, from = 0, to = b.length, path = '', out: [string, Buffer][] = []) {
  for (let i = from; i < to;) {
    let size = b.readUInt32BE(i), head = 8
    if (size === 1) { size = Number(b.readBigUInt64BE(i + 8)); head = 16 }
    const name = `${path}/${b.toString('latin1', i + 4, i + 8)}`
    assert.ok(size >= head && i + size <= to, name)
    out.push([name, b.subarray(i + head, i + size)])
    if (/\/(moov|trak|mdia|minf|stbl)$/.test(name)) boxes(b, i + head, i + size, name, out)
    i += size
  }
  return out
}
const has = (tool: string) => { try { execFileSync(tool, ['-version'], { stdio: 'ignore' }); return true } catch { return false } }
const ffmpeg = has('ffmpeg') && has('ffprobe')

test('the moving picture: an H.264 MP4 of 720 x 1008 and 8 seconds, silent, that starts to play before it is all there', async t => {
  const design = look({ pulse: 100, glows: GLOWS }), mp4: Buffer = await drawMoving(FIRST, design)
  const all = boxes(mp4), get = (name: string) => all.find(([n]) => n === name)![1], top = all.map(([n]) => n).filter(n => n.split('/').length === 2)
  assert.ok(top.indexOf('/moov') < top.indexOf('/mdat'), 'its index comes first')
  assert.equal(all.filter(([n]) => n === '/moov/trak').length, 1, 'one track: no sound')
  const stsd = get('/moov/trak/mdia/minf/stbl/stsd')
  assert.equal(stsd.toString('latin1', 12, 16), 'avc1'); assert.deepEqual([stsd.readUInt16BE(40), stsd.readUInt16BE(42)], [720, 1008])
  const mdhd = get('/moov/trak/mdia/mdhd'), long = mdhd[0] === 1
  assert.equal((long ? Number(mdhd.readBigUInt64BE(24)) : mdhd.readUInt32BE(16)) / mdhd.readUInt32BE(long ? 20 : 12), 8)
  assert.equal(get('/moov/trak/mdia/minf/stbl/stsz').readUInt32BE(8), 8 * MOVING.fps, 'every frame is there')
  assert.ok(mp4.length < 6e6, `${mp4.length} bytes`)
  if (!ffmpeg) return t.diagnostic('ffmpeg is not here: the video itself was not looked at')
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-count_frames', '-show_streams', '-of', 'json', '-i', '-'], { input: mp4 }).toString()).streams
  assert.equal(probe.length, 1)
  const { codec_name, pix_fmt, nb_read_frames, color_space, color_range } = probe[0]
  assert.deepEqual([codec_name, pix_fmt, nb_read_frames, color_space, color_range], ['h264', 'yuv420p', '160', 'bt709', 'tv'])
  // what it shows is what was drawn, from the first frame to the last
  const seconds = [0, 2, 8 - 1 / MOVING.fps], drawn = await drawFrames(FIRST, design, seconds) as Buffer[]
  const shown = execFileSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `select=${seconds.map(s => `eq(n\\,${Math.round(s * MOVING.fps)})`).join('+')},scale=in_color_matrix=bt709:in_range=tv`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { input: mp4, maxBuffer: 1e8 })
  drawn.forEach((frame, i) => { const d = difference(frame, shown.subarray(i * frame.length, (i + 1) * frame.length), 720); assert.ok(d < 6, `${seconds[i]} s: ${d}`) })
})

test('an artwork of any other collection: no sign, no signature picture, another line and artist', async () => {
  const { sign: _sign, series: _series, ...rest } = FIRST, other = { ...rest, title: 'Second Dawn', artist: 'Somebody', cardLine: 'Guardians', signature: null, collection: { id: 'guardians', name: 'Guardians' } }
  const p = await pixels(await drawStill(other, PLAIN)), none = await pixels(await drawStill({ ...other, artist: '' }, PLAIN))
  /** How much is written in a part of the card, in its own units (1000 x 1400). */
  const ink = (a: Uint8Array, b: Uint8Array, x0: number, x1: number, y0: number, y1: number) => { let n = 0; for (let y = y0 * 1.08 | 0; y < y1 * 1.08; y++) for (let x = x0 * 1.08 | 0; x < x1 * 1.08; x++) if (Math.abs(a[(y * 1080 + x) * 4] - b[(y * 1080 + x) * 4]) > 60) n++; return n }
  assert.ok(ink(p.data, none.data, 590, 780, 1258, 1282) > 300, '"ART BY", in the stand-in for Arial')
  assert.ok(ink(p.data, none.data, 590, 780, 1288, 1325) > 600, 'the artist’s name')
  assert.ok(GlobalFonts.has('Georgia') && GlobalFonts.has('Arial'), 'a deployed function has no fonts but these')
})

/** The letters a font has (its cmap table, format 4). */
function letters(font: Buffer) {
  const table = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + 16 * i).find(o => font.toString('latin1', o, o + 4) === 'cmap')!
  const cmap = font.readUInt32BE(table + 8), sub = cmap + font.readUInt32BE(cmap + 8), n = font.readUInt16BE(sub + 6) / 2, have = new Set<number>()
  assert.equal(font.readUInt16BE(sub), 4)
  for (let i = 0; i < n; i++) {
    const end = font.readUInt16BE(sub + 14 + 2 * i), start = font.readUInt16BE(sub + 16 + 2 * n + 2 * i)
    for (let c = start; c <= end && c < 0xffff; c++) have.add(c)
  }
  return have
}
test('the lettering: the shipped Gelasio, with its licence, has every letter of every card on sale', () => {
  const have = letters(readFileSync(join(root, 'netlify/fonts/Gelasio-Regular.ttf')))
  assert.ok(have.has(65) && !have.has(0x4e00))
  for (const a of listed as any[]) for (const text of [a.title.toUpperCase(), a.cardLine.toUpperCase(), a.artist]) {
    assert.deepEqual([...text].filter(c => !have.has(c.codePointAt(0)!)), [], `${a.id}: letters the font doesn’t have`)
  }
  assert.match(readFileSync(join(root, 'netlify/fonts/Gelasio-LICENSE.txt'), 'utf8'), /Gelasio Project Authors[\s\S]*SIL OPEN FONT LICENSE Version 1\.1/)
})

test('everything the drawing reads is shipped with both functions, for every artwork on sale', () => {
  const toml = readFileSync(join(root, 'netlify.toml'), 'utf8')
  for (const name of ['holo-image', 'holo-video']) {
    const block = toml.split(`[functions.${name}]`)[1].split('\n[')[0]
    assert.deepEqual(JSON.parse(block.match(/external_node_modules = (\[.*\])/)![1]), ['@napi-rs/canvas'])
    const globs: string[] = JSON.parse(block.match(/included_files = (\[.*\])/)![1]), of = (list: string[]) => new Set(list.flatMap(g => globSync(g, { cwd: root })))
    const out = of(globs.filter(g => g[0] === '!').map(g => g.slice(1))), shipped = new Set([...of(globs.filter(g => g[0] !== '!'))].filter(f => !out.has(f)))
    const needed = ['public/holo/kit/galaxy.js', 'public/holo/kit/nebula.js', 'public/holo/kit/cozmc-card.js', 'public/holo/kit/assets/cozmc-holographic-card.png', 'public/holo/kit/assets/cozmc-logo-seamed.png',
      'netlify/fonts/Gelasio-Regular.ttf', 'netlify/fonts/Gelasio-LICENSE.txt', 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf', 'node_modules/@napi-rs/canvas/index.js',
      ...(listed as any[]).flatMap(a => [a.art, a.signature]).filter(Boolean).map(f => `public${f.path}`)]
    assert.deepEqual(needed.filter(f => !shipped.has(f)), [], `${name} is missing files`)
    if (process.platform === 'linux' && process.arch === 'x64') assert.ok(shipped.has('node_modules/@napi-rs/canvas-linux-x64-gnu/skia.linux-x64-gnu.node'))
    const MB = [...shipped].reduce((sum, f) => sum + statSync(join(root, f)).size, 0) / 1e6
    assert.ok(MB < 150, `${MB} MB: a function may hold 250 with its code`)
  }
})

const chromium = [process.env.PW_CHROMIUM, '/opt/pw-browsers/chromium'].find(p => p && existsSync(p))
test('a card looks as the page shows it: the same renderer in a browser, over glows, pulse, glowing eyes, sparkle, tilt, the sky, the foils and the brush', { skip: !chromium && 'no Chromium here' }, async () => {
  const { chromium: launcher } = await import('playwright')
  const types: Record<string, string> = { js: 'text/javascript', mjs: 'text/javascript', webp: 'image/webp', png: 'image/png', ttf: 'font/ttf' }
  // Georgia is given as the same Gelasio, so that this compares the drawing and not the machine's fonts
  const page = `<!doctype html><style>@font-face{font-family:Georgia;src:url(/netlify/fonts/Gelasio-Regular.ttf)}body{margin:0}cozmc-card{width:480px}</style>
    ${['galaxy', 'nebula', 'cozmc-card'].map(f => `<script src="/public/holo/kit/${f}.js"></script>`).join('')}`
  const server = createServer((request, reply) => {
    if (request.url === '/') return reply.setHeader('Content-Type', 'text/html').end(page)
    try { reply.setHeader('Content-Type', types[request.url!.split('.').pop()!] ?? 'text/plain').end(readFileSync(join(root, request.url!))) } catch { reply.writeHead(404).end() }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const browser = await launcher.launch({ executablePath: chromium, args: ['--disable-gpu', '--force-color-profile=srgb', '--proxy-server=direct://'] })
  try {
    const cases: [any, Design, number][] = [
      [FIRST, look(), 1.5],
      [SECOND, look({ foil: 100, sparkle: 100, pulse: 100, tilt: 18, glows: GLOWS }), 2],
      [FIRST, look({ foil: 0, sparkle: 0, pulse: 40, tilt: 0, glows: GLOWS }), 6],
      [SECOND, look({ foil: 30, sparkle: 150, tilt: 18 }), 3],
      [FIRST, look({ foil: 0, sparkle: 0, tilt: 0, speed: 3, eyes: { color: '#ff2010', power: 90, size: 140 } }), 1.2],
      // the Cosmos tab, all of it at once, and on its own without a sparkle
      [SECOND, look({ nebula: 80, currents: 70, starlight: 90, aurora: 80, stardust: 70, comets: 100, tilt: 18 }), 2.5],
      [FIRST, look({ foil: 0, sparkle: 0, nebula: 100, comets: 100 }), 4],
      // the foils, their places and the brush
      [FIRST, look({ foil: 100, tilt: 12, finish: { name: 'gold', angle: 120, sweep: 1, place: 'full', strokes: [] } }), 3],
      [SECOND, look({ foil: 90, finish: { name: 'prism', angle: 30, sweep: 2, place: 'frame', strokes: [] } }), 5],
      [FIRST, look({ foil: 100, finish: { name: 'ice', angle: 60, sweep: 1, place: 'painted', strokes: [{ erase: false, size: 25, path: [.2, .2, .5, .5, .8, .3] }, { erase: true, size: 8, path: [.5, .5] }] } }), 1],
    ]
    for (const [i, [entry, design, seconds]] of cases.entries()) {
      const tab = await browser.newPage({ viewport: { width: 800, height: 1000 }, deviceScaleFactor: 1 })
      await tab.addInitScript('globalThis.__name = f => f')         // tsx names the functions of the code below with it
      await tab.goto(`http://127.0.0.1:${(server.address() as any).port}/`)
      const shown = await tab.evaluate(async ({ entry, design, seconds, eyes }) => {
        await document.fonts.load('500 92px Georgia')
        const { addSecondLayer, cardSettings, firstLayer, lightAt, secondLayer, skyLevels, stillAt } = await import('/src/holo/design.mjs' as string)
        const { createSky } = await import('/src/holo/sky.mjs' as string), sky = createSky(window, entry.seed2), levels = skyLevels(design)
        addSecondLayer(window, () => ({ seed: entry.seed2, amount: () => secondLayer(design), stars: () => firstLayer(design), under: (c: any, o: any) => sky.see(c, o, levels), over: (c: any, o: any) => sky.draw(c, o, levels, stillAt(design), false) }))
        const card = document.createElement('cozmc-card') as any
        card.configure({ character: entry.title, collection: entry.cardLine, artist: entry.artist, art: `/public${entry.art.path}`, signature: `/public${entry.signature.path}`, seed: entry.seed, ...cardSettings(design, eyes), paused: true })
        document.body.append(card)
        await card.ready
        await new Promise(done => setTimeout(done, 200))   // the card's own watchers of its size and place have their say
        const text = async (blob: Blob) => { const bytes = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768)); return btoa(s) }
        const still = await text(await card.toPNG(1080, stillAt(design))), flat = new OffscreenCanvas(720, 1008), c = flat.getContext('2d')!
        card.poseAt(...lightAt(design, seconds))
        c.fillStyle = '#050710'; c.fillRect(0, 0, 720, 1008); c.drawImage(card.shadowRoot.querySelector('canvas'), 0, 0)
        return { still, frame: await text(await flat.convertToBlob()) }
      }, { entry, design, seconds, eyes: eyesOf(entry.id)! })
      await tab.close()
      const mine = await pixels(await drawStill(entry, design)), theirs = await pixels(Buffer.from(shown.still, 'base64'))
      const [frame] = await drawFrames(entry, design, [seconds]), framed = await pixels(Buffer.from(shown.frame, 'base64'))
      const d = [difference(mine.data, theirs.data, 1080), difference(mine.data, theirs.data, 1080, .8, .96), difference(frame, framed.data, 720)]
      // (the sky's soft light is stretched from a smaller layer, and the two canvases stretch a little differently)
      const soft = design.nebula + design.currents + design.aurora > 0
      assert.ok(d[0] < (soft ? 1 : .5) && d[1] < 1.2 && d[2] < .5, `case ${i}: the picture ${d[0].toFixed(2)}, its lettering ${d[1].toFixed(2)}, the moving one ${d[2].toFixed(2)}`)
    }
  } finally { await browser.close(); server.close() }
})
