import { ASTRO_R as R, HELMETS, astronaut } from './space'
import { stage, viewOf } from '../gfx/stage'
import type { MoonFrame } from './moonshot3d/contract'

/* ============================================================
   MOONSHOT'S ART: everything the game shows when effects are on.
   It only reads the game's state, and never draws a random number.
   Lit from the upper left. Pictures are baked once to small canvases.
   Helpers (fuel, bonfire, pad) wear a green chevron pointing up;
   the octo has a red warning mark instead.
   Effects off: moonshot.ts draws the original picture instead.
   In 3D (moonshot3d/, loaded when wanted) the scene is drawn there and
   only the words, marks and readings are drawn here, over the top.
   ============================================================ */

type Ctx = CanvasRenderingContext2D
type Pal = Record<string, string>
interface Thing { kind: string; x: number; y: number; used: boolean; t: number; squash?: number }

/** What the scene needs to know about this frame. */
export interface Scene {
  phase: string; phaseT: number; angle: number; power: number
  p: { x: number; y: number; vx: number; vy: number; sx: number; sy: number }
  camX: number; camY: number; jx: number; jy: number; flash: number
  objs: readonly Thing[]; hold: Thing | null
  bits: readonly { x: number; y: number; color: string; vx?: number; vy?: number; life?: number }[]
  pops: readonly { x: number; y: number; text: string; t: number; color: string }[]
  trail: readonly { x: number; y: number }[]
  skin: string; metres: number; bonus: number; puffs: number; calm: boolean
}

/** The game's own numbers and original drawings, handed over so they live in one place. */
export interface Rules {
  W: number; H: number; GROUND: number; PIVOT_X: number; PIVOT_Y: number; START_X: number; PX_PER_M: number; PUFFS: number
  ANG_MIN: number; ANG_MAX: number; MAX_POWER: number
  HOLE_REACH: number; HOLE_SLING: number; HOLE_CATCH: number
  hash(n: number): number
  text(ctx: Ctx, s: string, x: number, y: number, color: string, size?: number, align?: CanvasTextAlign): void
  cannon(ctx: Ctx, x: number, y: number, deg: number, flash?: number): void
  earth(ctx: Ctx, cx: number, cy: number): void
}

/* ---------------- the effects switch ---------------- */
const FX_KEY = 'cozmc-arcade-fx'
let fxHere: boolean | null = null                                        // the choice, while the browser refuses to save it
const fxSaved = () => { if (fxHere !== null) return fxHere; try { return localStorage.getItem(FX_KEY) !== 'off' } catch { return true } }

/** Effects on or off (saved), and whether the player asked for less motion. */
export function effects(changed: () => void) {
  const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  return {
    on: fxSaved(),
    get calm() { return calm?.matches ?? false },
    command(name: string) {
      if (name !== 'fx-on' && name !== 'fx-off') return
      this.on = name === 'fx-on'
      try { localStorage.setItem(FX_KEY, this.on ? 'on' : 'off'); fxHere = null } catch { fxHere = this.on }
      changed()
    },
  }
}

/* ---------------- replacement PNGs ---------------- */
const urls: Record<string, string> = (() => {
  try { return import.meta.glob('./art/moonshot/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string> } catch { return {} }
})()
const SIZES: Record<string, [number, number]> = {
  'fuel-can': [8, 10], fire: [9, 10], octo: [13, 10], rock: [9, 8], satellite: [13, 5], hills: [384, 28], earth: [19, 19],
}
/** The colours that change on the blink, as in the code art. */
const BLINK: Record<string, Pal> = { fire: { '#ff6a1a': '#ff8a1f', '#ffd13a': '#fff0a0' }, satellite: { '#ff2d2d': '#5a1010' } }
const swapped: Record<string, HTMLCanvasElement[]> = {}
const waiting = new Set<() => void>()
let asked = false

/** Fetch any replacement art once; `ready` runs as each picture arrives. Returns a function that stops the calls. */
export function loadArt(ready?: () => void) {
  if (ready) waiting.add(ready)
  if (!asked && typeof Image !== 'undefined') {
    asked = true
    for (const [name, [w, h]] of Object.entries(SIZES)) {
      const url = urls[`./art/moonshot/${name}.png`]
      if (!url) continue
      const img = new Image()
      img.onload = () => {
        if (img.naturalWidth !== w || img.naturalHeight !== h) return      // wrong size: keep the code art
        const plain = bake(w, h, c => c.drawImage(img, 0, 0))
        const frames = BLINK[name] ? [plain, recolour(plain, BLINK[name])] : [plain]
        swapped[name] = DRESS[name] ? frames.flatMap(DRESS[name]) : frames
        waiting.forEach(f => f())
      }
      img.src = url
    }
  }
  return () => { if (ready) waiting.delete(ready) }
}

/* ---------------- baking ---------------- */
function bake(w: number, h: number, draw: (c: Ctx) => void) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h
  const c = cv.getContext('2d', { willReadFrequently: true })!
  c.imageSmoothingEnabled = false; draw(c)
  return cv
}
/** Some privacy settings answer canvas reads with noise. Write known colours once, read them back, and if they
    come back wrong leave out every step that reads: sprites are then drawn plain, without their edges and light. */
let honest: boolean | undefined
function readable() {
  if (honest === undefined) {
    const at = (i: number) => [(i * 37) % 256, (i * 91 + 40) % 256, (i * 53 + 90) % 256]
    try {
      bake(8, 8, c => {
        for (let i = 0; i < 64; i++) { c.fillStyle = `rgb(${at(i).join()})`; c.fillRect(i % 8, i >> 3, 1, 1) }
        const d = c.getImageData(0, 0, 8, 8).data
        honest = d.every((v, k) => Math.abs(v - (k % 4 === 3 ? 255 : at(k >> 2)[k % 4])) <= 4)
      })
    } catch { honest = false }
  }
  return honest!
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))

function recolour(from: HTMLCanvasElement, map: Pal) {
  if (!readable()) return from
  const pairs = Object.entries(map).map(([a, b]) => [rgb(a), rgb(b)])
  return bake(from.width, from.height, c => {
    c.drawImage(from, 0, 0)
    const im = c.getImageData(0, 0, from.width, from.height), d = im.data
    for (let i = 0; i < d.length; i += 4) for (const [a, b] of pairs) if (d[i] === a[0] && d[i + 1] === a[1] && d[i + 2] === a[2]) { d[i] = b[0]; d[i + 1] = b[1]; d[i + 2] = b[2]; break }
    c.putImageData(im, 0, 0)
  })
}

/** Hold a picture back behind the flight: nothing brighter than 58, light and dark parts still apart. */
const dim = (c: Ctx, w: number, h: number) => {
  if (!readable()) { c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(0,0,8,.7)'; c.fillRect(0, 0, w, h); return }
  const im = c.getImageData(0, 0, w, h), d = im.data
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2] + 1, k = Math.min(1, (58 / l) * (l / 256) ** 0.4)
    for (let j = 0; j < 3; j++) d[i + j] *= k
  }
  c.putImageData(im, 0, 0)
}

/** Only the line round a drawing, for finished art: its own pixels stay as they are. `sun` lights the line's upper left. */
function outline(c: Ctx, w: number, h: number, sun?: string) {
  if (!readable()) return
  const d = c.getImageData(0, 0, w, h).data, solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && d[(y * w + x) * 4 + 3] > 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (solid(x, y)) continue
    const right = solid(x + 1, y), below = solid(x, y + 1)
    if (!right && !below && !solid(x - 1, y) && !solid(x, y - 1)) continue
    c.fillStyle = sun && (right || below) && x + y < (w + h) / 2 - 3 ? sun : '#050509'; c.fillRect(x, y, 1, 1)
  }
}
const framed = (im: HTMLCanvasElement, sun?: string) => bake(im.width + 2, im.height + 2, c => { c.drawImage(im, 1, 1); outline(c, im.width + 2, im.height + 2, sun) })
const rows = (c: Ctx, art: string[], pal: Pal) => art.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) { c.fillStyle = pal[ch]; c.fillRect(x + 1, y + 1, 1, 1) } }))

/** What the finished PNGs wear in play. The files themselves are never changed. */
const DRESS: Record<string, (im: HTMLCanvasElement) => HTMLCanvasElement[]> = {
  'fuel-can': im => [framed(im)],
  octo: im => [framed(im)],
  rock: im => [framed(im, '#e6dccb')],
  earth: im => [bake(19, 19, c => { c.drawImage(im, 0, 0); dim(c, 19, 19) })],
  hills: im => [bake(384, 28, c => { c.drawImage(im, 0, 0); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(0,0,0,.2)'; c.fillRect(0, 0, 384, 28) })],
  // mast above and dish below, so the picture is as tall as the circle that knocks you away
  satellite: im => [bake(15, 15, c => { rows(c, SAT.map((r, y) => (y > 3 && y < 9 ? '' : r)), { ...SAT_PAL, l: '#ffffff' }); c.drawImage(im, 1, 5); outline(c, 15, 15) })],
  // outer flames and logs behind the fire, as wide as its heat; then the same facing the other way
  fire: im => [false, true].map(flip => bake(15, 14, c => {
    if (flip) { c.translate(15, 0); c.scale(-1, 1) }
    rows(c, FIRE, { a: '#a81c14', b: '#d8431a', c: '#d8431a', w: '#d8431a', l: '#5a3a1a', m: '#8a5a2a' }); c.drawImage(im, 3, 3)
    c.setTransform(1, 0, 0, 1, 0, 0); outline(c, 15, 14)
  })),
}

/** Light a drawing from the upper left and put a dark line round it. The drawing needs one clear pixel on every side. */
function ink(c: Ctx, w: number, h: number, lit = 0.5, shade = 0.35, edge = 0) {
  if (!readable()) return
  const im = c.getImageData(0, 0, w, h), d = im.data, was = d.slice()
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && was[(y * w + x) * 4 + 3] > 0
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, bright = !solid(x - 1, y) || !solid(x, y - 1), dark = !solid(x + 1, y) || !solid(x, y + 1)
    if (solid(x, y)) {
      const k = bright && !dark ? lit : dark && !bright ? edge - shade : bright ? edge : 0
      if (k) for (let j = 0; j < 3; j++) d[i + j] = k > 0 ? was[i + j] + (255 - was[i + j]) * k : was[i + j] * (1 + k)
    } else if (solid(x - 1, y) || solid(x + 1, y) || solid(x, y - 1) || solid(x, y + 1)) { d[i] = 5; d[i + 1] = 5; d[i + 2] = 9; d[i + 3] = 255 }
  }
  c.putImageData(im, 0, 0)
}

/** A picture from rows of letters, lit and outlined (so it is two pixels larger each way). */
const picture = (rows: string[], pal: Pal, lit?: number, shade?: number) => bake(rows[0].length + 2, rows.length + 2, c => {
  rows.forEach((row, y) => [...row].forEach((ch, x) => { if (pal[ch]) { c.fillStyle = pal[ch]; c.fillRect(x + 1, y + 1, 1, 1) } }))
  ink(c, rows[0].length + 2, rows.length + 2, lit, shade)
})

/* ---------------- pictures ---------------- */
const FUEL = ['.hhhhh.ss.', '.h...h.ss.', 'gggggggggg', 'gggggyyggg', 'ggggyygggg', 'gggyyyyygg', 'gggggyyggg', 'ggggyygggg', 'gggggggggg', 'gggggggggg']
const FIRE = ['......a......', '.....aa......', '.....aba..a..', '..a.abba.aa..', '..aaabbbaaba.', '.aabbbbbbbba.', '.abbbccbbbba.', '.abbcccccbba.', '.abbccwccbba.', '..abcwwwcba..', '.llmcwwwcmll.', 'llmmllllmmmll']
const OCTO = ['r.........r', 'rr.ooooo.rr', '.rooooooor.', '.okkoookko.', '.owkkokkwo.', '.owwpopwwo.', '.ooooooooo.', '..otdtdto..', '.oodddddoo.', 'oo.o.o.o.oo', 'c..c...c..c']
const ROCK = ['..aabbb..', '.aabbbbb.', 'abbbbcbbd', 'abcbbbbbd', 'bbbbbbbcd', 'bbbbcbbbd', 'bbbbbbbdd', '.bcbbbdd.', '..ddddd..']
const SAT = ['......l......', '......e......', '......e......', '......e......', 'pppp.eee.pppp', 'pqqpebbbepqqp', 'ppppebbbepppp', 'pqqpebbbepqqp', 'pppp.bbb.pppp', '.....wbw.....', '....wwwww....', '.....www.....', '......e......']
const FIRE_PAL = { a: '#ff2d2d', b: '#ff6a1a', c: '#ffd13a', w: '#fff4c2', l: '#5a3a1a', m: '#8a5a2a' }
const SAT_PAL = { p: '#3f6bff', q: '#9feaff', e: '#c9ccd6', b: '#9aa0ad', w: '#e8e8ee', l: '#ff2d2d' }
const made: Record<string, HTMLCanvasElement> = {}
const once = (key: string, make: () => HTMLCanvasElement) => made[key] ??= make()
const PICTURES: Record<string, () => HTMLCanvasElement> = {
  fuel: () => picture(FUEL, { h: '#8c8a82', s: '#c9ccd6', g: '#3f9a2c', y: '#ffd13a' }),
  fire: () => picture(FIRE, FIRE_PAL, 0.25, 0.15),
  fire2: () => picture(FIRE.map((r, i) => i < 10 ? [...r].reverse().join('') : r), { ...FIRE_PAL, b: '#ff8a1f', c: '#fff0a0' }, 0.25, 0.15),
  octo: () => picture(OCTO, { r: '#ff2d2d', o: '#ff5a7a', c: '#c02848', k: '#2a0010', w: '#ffffff', p: '#2a0010', d: '#5a0a1c', t: '#ffffff' }, 0.4, 0.2),
  rock: () => picture(ROCK, { a: '#e6dccb', b: '#a89a88', c: '#6a5d50', d: '#6a5d50' }, 0.35, 0.15),
  sat: () => picture(SAT, SAT_PAL),
  sat2: () => picture(SAT, { ...SAT_PAL, l: '#5a1010' }, 0.5, 0.35),
  alert: () => bake(4, 9, c => {                                         // a red ! on a pale edge that holds without colour
    c.fillStyle = '#ffe0e0'; c.fillRect(0, 1, 4, 7); c.fillRect(1, 0, 2, 9)
    c.fillStyle = '#ff2d2d'; c.fillRect(1, 1, 2, 4); c.fillRect(1, 6, 2, 2)
  }),
  up: () => picture(['...g...', '..ggg..', '.gg.gg.', 'gg...gg'], { g: '#8dff6a' }, 0, 0),
}
const get = (key: string) => once(key, PICTURES[key])
/** Draw a picture centred on a point, to whole pixels. */
const put = (ctx: Ctx, im: HTMLCanvasElement, x: number, y: number) => ctx.drawImage(im, Math.round(x - im.width / 2), Math.round(y - im.height / 2))

/** The astronaut, baked per skin, direction and squash. The rainbow helmet has 24 steps of its cycle. */
const faces = new Map<string, HTMLCanvasElement>()
function hero(ctx: Ctx, x: number, y: number, sx: number, sy: number, look: number, skin: string, t: number) {
  const a = Math.round(sx * 20) || 1, b = Math.round(sy * 20) || 1, hue = HELMETS[skin]?.shell === '' ? Math.floor((t * 140) / 15) % 24 : 0
  const key = `${skin} ${look} ${a} ${b} ${hue}`
  let im = faces.get(key)
  if (!im) {
    if (faces.size > 500) faces.clear()
    im = bake(26, 30, c => { astronaut(c, 13, 16, a / 20, b / 20, look, skin, (hue * 15) / 140); ink(c, 26, 30, 0.65, 0, 0.22) })
    faces.set(key, im)
  }
  ctx.drawImage(im, Math.round(x) - 13, Math.round(y) - 16)
}

const MARKED = new Set(['fuel', 'fire', 'pad', 'octo'])                    // what wears a chevron or a warning
export const DUST: Pal = { '#3d3833': '#8f8576', '#6e655c': '#b5a996' }      // dust that would vanish against the ground

export function moonshotArt(g: Rules) {
  const { W, H, GROUND, PIVOT_X, PIVOT_Y, hash } = g
  const width = (ctx: Ctx, s: string, size = 8) => { ctx.font = `700 ${size}px Silkscreen`; return Math.round(ctx.measureText(s).width) }
  /** Words on whole pixels. The font's 4 reads as a 9, so 4s are drawn here: open at the top, same size, shadow and colour. */
  function text(ctx: Ctx, s: string, x: number, y: number, color: string, size = 8, align: CanvasTextAlign = 'center') {
    const w = width(ctx, s, size), u = size / 8
    x = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x); y = Math.round(y)
    for (const run of s.split(/(4)/)) {
      if (!run) continue
      if (run !== '4') g.text(ctx, run, x, y, color, size, 'left')
      else for (const [d, c] of [[1, '#000'], [0, color]] as [number, string][]) {
        const l = x + u + d, t = y - 5 * u + d
        ctx.fillStyle = c; ctx.fillRect(l, t, 2 * u, 3 * u); ctx.fillRect(l + 3 * u, t, 2 * u, 5 * u); ctx.fillRect(l, t + 2 * u, 5 * u, u)
      }
      x += width(ctx, run, size)
    }
  }
  const dot = (ctx: Ctx, x: number, y: number, s = 1) => ctx.fillRect(Math.round(x), Math.round(y), s, s)
  const stars = [[0.08, 30, '#4a4a46'], [0.2, 16, '#c9c9c2']].map(([f, n, color]) => ({
    f: f as number, color: color as string,
    at: Array.from({ length: n as number }, (_, i) => [hash(i * 7 + (f as number) * 100) * W, hash(i * 13 + (f as number) * 50) * (H - 20)]),
  }))

  /* ---- scenery ---- */
  const loop = (x: number, cells: number) => {                          // noise that repeats every 384 pixels
    const u = (x / 384) * cells, i = Math.floor(u), f = u - i, s = f * f * (3 - 2 * f)
    return hash(cells * 31 + (i % cells)) * (1 - s) + hash(cells * 31 + ((i + 1) % cells)) * s
  }
  const range = (h: number, a: number, b: number, low: number, tall: number, body: string, sun: string, dim: string, holes: string) => bake(384, h, c => {
    const top = (x: number) => h - Math.round(low + loop((x + 384) % 384, a) * tall + loop((x + 384) % 384, b) * 4)
    for (let x = 0; x < 384; x++) {
      const y = top(x), rising = top(x + 2) < top(x - 2)               // slopes that face left catch the light
      c.fillStyle = body; c.fillRect(x, y, 1, h - y)
      c.fillStyle = rising ? sun : dim; c.fillRect(x, y, 1, rising ? 2 : 1)
    }
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = holes
    for (let i = 0; i < 14; i++) { const x = Math.floor(hash(i + 60) * 370), y = h - 3 - Math.floor(hash(i + 90) * low); c.fillRect(x, y, 5 + (i % 4), 1); c.fillRect(x + 1, y + 1, 3 + (i % 4), 1) }
  })
  const near = () => once('near', () => range(28, 10, 35, 8, 15, '#1c1c23', '#393945', '#292932', '#131318'))
  const far = () => once('far', () => range(42, 7, 26, 18, 19, '#110f18', '#262138', '#1a1726', '#0c0a12'))
  const strip = (ctx: Ctx, im: HTMLCanvasElement, scroll: number, bottom: number) => {
    const y = bottom - im.height, w = im.width
    if (y < H) for (let x = -(((Math.round(scroll) % w) + w) % w); x < W; x += w) ctx.drawImage(im, x, y)
  }
  const soil = () => once('soil', () => bake(512, 21, c => {
    c.fillStyle = '#2a2a30'; c.fillRect(0, 0, 512, 21)
    c.fillStyle = '#85858f'; c.fillRect(0, 0, 512, 1)
    c.fillStyle = '#44444c'; c.fillRect(0, 1, 512, 1)
    for (let i = 0; i < 64; i++) {
      const h = hash(i), x = i * 8
      if (h < 0.35) { const y = 4 + Math.floor(hash(i + 3) * 12), w = 3 + Math.floor(h * 10); c.fillStyle = '#18181d'; c.fillRect(x, y, w, 1); c.fillStyle = '#393942'; c.fillRect(x, y + 1, w, 1) }
      else if (h > 0.8) { c.fillStyle = '#3a3a43'; c.fillRect(x + 2, 3 + Math.floor(hash(i + 7) * 13), 2, 1) }
    }
  }))
  const earth = () => swapped.earth?.[0] ?? once('earth', () => bake(19, 19, c => {
    g.earth(c, 9, 9)
    dim(c, 19, 19)                                                       // it sits behind the flight
  }))
  function backdrop(ctx: Ctx, camX: number, camY: number) {
    for (const s of stars) {
      ctx.fillStyle = s.color
      for (const [x, y] of s.at) dot(ctx, (((x - camX * s.f) % W) + W) % W, (((y - camY * s.f * 0.6) % H) + H) % H)
    }
    ctx.drawImage(earth(), 151, Math.round(22 - camY * 0.04) - 9)
    const ground = GROUND - Math.round(camY)
    strip(ctx, far(), camX * 0.15, ground); strip(ctx, swapped.hills?.[0] ?? near(), camX * 0.35, ground)
    strip(ctx, soil(), camX, ground + 21)
  }

  /* ---- the course ---- */
  const ring = (c: Ctx, m: number, r: number, on: (a: number) => boolean) => {      // a true circle, one pixel wide
    for (let y = -r - 1; y <= r + 1; y++) for (let x = -r - 1; x <= r + 1; x++) {
      if (Math.round(Math.hypot(x, y)) === r && on((Math.atan2(y, x) / (Math.PI * 2) + 1) % 1)) c.fillRect(m + x, m + y, 1, 1)
    }
  }
  /** Outside in: the pull starts at the dotted ring, a pass inside the gold ring slingshots, the red heart keeps you.
      Only the astronaut's middle counts, so the edge of the heart is faint: a helmet may brush it. */
  function hole(ctx: Ctx, x: number, y: number, t: number, spent: boolean) {
    const size = g.HOLE_REACH * 2 + 5, m = (size - 1) / 2, i = spent ? 0 : Math.floor(t * 8) % 8
    ctx.drawImage(once(`hole ${spent} ${i}`, () => bake(size, size, c => {
      if (!spent) {
        c.fillStyle = '#7a4fc4'; ring(c, m, g.HOLE_REACH, a => (a * 32 + i / 8) % 1 < 0.5)
        for (let k = 0; k < 8; k++) for (let n = 0; n < 5; n++) {        // darts falling inwards
          const a = (k / 8) * Math.PI * 2 + 0.2, r = g.HOLE_REACH - 5 - ((n + i * 1.5) % 12)
          c.fillStyle = '#5a3a96'; dot(c, m + Math.cos(a) * r, m + Math.sin(a) * r)
        }
        c.fillStyle = '#ffb020'; ring(c, m, g.HOLE_SLING, a => (a * 16) % 1 < 0.6)
      }
      for (let k = 0; k < 44; k++) {                                     // the swirl
        const arm = k % 2, u = Math.floor(k / 2) / 22, a = u * 3.6 + arm * Math.PI + (i / 8) * Math.PI, r = 7 + u * 6
        c.fillStyle = spent ? '#3a2a5a' : u < 0.35 ? '#ff8ad8' : u < 0.7 ? '#b06bff' : '#6a3dc0'
        dot(c, m + Math.cos(a) * r, m + Math.sin(a) * r)
      }
      c.fillStyle = '#000'
      for (let yy = -6; yy <= 6; yy++) for (let xx = -6; xx <= 6; xx++) if (Math.hypot(xx, yy) < 6.5) c.fillRect(m + xx, m + yy, 1, 1)
      c.fillStyle = spent ? '#5a4a7a' : '#7a2436'; ring(c, m, g.HOLE_CATCH, a => spent || (a * 8) % 1 < 0.5)
      if (!spent) { c.fillStyle = '#ff2d2d'; c.fillRect(m - 1, m - 2, 3, 5); c.fillRect(m - 2, m - 1, 5, 3) }
    })), Math.round(x) - m, Math.round(y) - m)
  }
  const coin = (ctx: Ctx, x: number, y: number, t: number) => {
    const n = Math.max(1, Math.round(Math.abs(Math.cos(t * 5)) * 3))
    put(ctx, once(`coin ${n}`, () => picture(Array.from({ length: 7 }, (_, r) => Array.from({ length: 7 }, (_, q) => {
      const d = ((q - 3) / (n + 0.2)) ** 2 + ((r - 3) / 3.2) ** 2
      return d > 1 ? '.' : n > 1 && q === 3 && r > 1 && r < 5 ? 'w' : d > 0.6 ? 'a' : 'b'
    }).join('')), { a: '#ffb020', b: '#ffd13a', w: '#fff4c2' }, 0.5, 0.3)), x, y)
  }
  /** The shape every helper carries: a green chevron, pointing up because helpers throw you up. */
  const chevron = (ctx: Ctx, x: number, y: number, t: number, calm: boolean) => put(ctx, get('up'), x, y - (calm ? 0 : Math.floor(t * 3) % 2))

  /** What an object wears above it: a helper its chevron, the octo a red warning. In 3D these are drawn over the picture. */
  const markAt = (o: Thing) => o.kind === 'fuel' ? GROUND - 16 : o.kind === 'pad' ? Math.round(GROUND - 6 + (o.squash ?? 0) * 3) - 8 : GROUND - 18
  function mark(ctx: Ctx, o: Thing, s: Scene, up = 0) {                   // up: 3D only, where the octopus is drawn taller
    if (o.kind === 'octo') { if (s.hold !== o) put(ctx, get('alert'), o.x, markAt(o) - up) }
    else if (!o.used || o.kind === 'pad') chevron(ctx, o.x, markAt(o), o.t, s.calm)
  }

  function thing(ctx: Ctx, o: Thing, s: Scene) {
    const x = Math.round(o.x), t = s.calm ? 0 : o.t, bob = (rate: number, by: number) => o.y + Math.sin(t * rate) * by
    switch (o.kind) {
      case 'crater':
        for (let i = -14; i <= 14; i++) {
          const deep = Math.max(1, Math.round((1 - (i * i) / 196) * 6))
          ctx.fillStyle = '#0a0a0e'; ctx.fillRect(x + i, GROUND, 1, deep)
          ctx.fillStyle = i > 3 ? '#66666f' : '#1c1c22'; ctx.fillRect(x + i, GROUND + deep, 1, 1)      // the far wall catches the light
          if (Math.abs(i) > 11) { ctx.fillStyle = i < 0 ? '#c4c4cc' : '#85858f'; ctx.fillRect(x + i, GROUND - 1, 1, 2) }
        }
        break
      case 'fuel':
        if (o.used) { ctx.fillStyle = '#101013'; ctx.fillRect(x - 5, GROUND, 10, 2); ctx.fillStyle = '#5a4a3a'; ctx.fillRect(x - 3, GROUND - 1, 2, 1); ctx.fillRect(x + 1, GROUND - 1, 3, 1); break }
        put(ctx, swapped['fuel-can']?.[0] ?? get('fuel'), o.x, GROUND - 5); mark(ctx, o, s)
        break
      case 'fire': {
        if (o.used) ctx.globalAlpha = 0.4                                // its heat is spent
        const blink = s.calm || Math.floor(t * 8) % 2 ? 0 : 2, flip = Math.floor(t * 5) % 2      // a PNG has four frames: two colours, two ways round
        put(ctx, swapped.fire?.[blink + flip] ?? get(Math.floor(t * 6) % 2 ? 'fire2' : 'fire'), o.x, GROUND - 6)
        ctx.globalAlpha = 1
        mark(ctx, o, s)
        break
      }
      case 'pad': {                                                      // as wide as it really bounces: ten pixels each side
        const y = Math.round(GROUND - 6 + (o.squash ?? 0) * 3)
        ctx.fillStyle = '#050509'; ctx.fillRect(x - 11, y - 1, 22, GROUND - y + 1)
        ctx.fillStyle = '#a3a199'; for (const i of [-8, -1, 6]) for (let yy = y + 3; yy < GROUND; yy++) ctx.fillRect(x + i + (yy % 2), yy, 2, 1)
        ctx.fillStyle = '#59e6ff'; ctx.fillRect(x - 10, y, 20, 3)
        ctx.fillStyle = '#d8fbff'; ctx.fillRect(x - 10, y, 19, 1)
        ctx.fillStyle = '#2a8fa6'; ctx.fillRect(x - 9, y + 2, 19, 1)
        mark(ctx, o, s)
        break
      }
      case 'rock': put(ctx, swapped.rock?.[0] ?? get('rock'), o.x, bob(1.5, 1)); break
      case 'sat': {
        const lamp = s.calm || Math.floor(t * 3) % 2 ? 0 : 1
        put(ctx, swapped.satellite?.[lamp] ?? get(lamp ? 'sat2' : 'sat'), o.x, bob(1, 1.5))
        break
      }
      case 'coin': if (!o.used) coin(ctx, o.x, bob(3, 1), t); break
      case 'hole': hole(ctx, o.x, o.y, t, o.used && s.hold !== o); break
      case 'octo': {
        const im = swapped.octo?.[0] ?? get('octo'), y = GROUND - 6 + (Math.floor(t * 4) % 2), h = s.hold === o ? im.height - 2 : im.height
        ctx.drawImage(im, Math.round(o.x - im.width / 2), Math.round(y - im.height / 2) + im.height - h, im.width, h)
        mark(ctx, o, s)
      }
    }
  }

  /* ---- cannon, aim and power ---- */
  function cannon(ctx: Ctx, deg: number, flash = 0) {
    if (flash) g.cannon(ctx, PIVOT_X, PIVOT_Y, deg, flash)
    const a = Math.round(deg)
    ctx.drawImage(once(`cannon ${a}`, () => bake(36, 34, c => { g.cannon(c, 12, 22, a); ink(c, 36, 34, 0.45, 0.2) })), PIVOT_X - 12, PIVOT_Y - 22)
  }
  const ARC = 46, METER = 44
  const arc = () => once('arc', () => bake(70, 70, c => {                // the whole swing, with marks at both ends and 30, 45 and 60 degrees
    const at = (deg: number, r: number, color: string) => { const a = (deg * Math.PI) / 180; c.fillStyle = color; dot(c, Math.cos(a) * r, 69 - Math.sin(a) * r) }
    for (let d = g.ANG_MIN; d <= g.ANG_MAX; d++) at(d, ARC, '#3f9a2c')
    for (const d of [30, 45, 60]) for (let r = ARC + 1; r < ARC + 5; r++) at(d, r, '#8dff6a')
    for (const d of [g.ANG_MIN, g.ANG_MAX]) for (let r = ARC - 2; r < ARC + 5; r++) at(d, r, '#d9ffcf')
  }))
  function aim(ctx: Ctx, s: Scene) {
    const locked = s.phase === 'power', a = (s.angle * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), now = performance.now()
    ctx.drawImage(arc(), PIVOT_X, PIVOT_Y - 69)
    // the pointer: a dashed line that turns solid gold once it is locked
    ctx.fillStyle = locked ? '#ffd13a' : '#8dff6a'
    for (let r = 20; r < ARC; r += locked ? 1 : 3) dot(ctx, PIVOT_X + ca * r, PIVOT_Y - sa * r, 1)
    const tx = Math.round(PIVOT_X + ca * (ARC - 2)), ty = Math.round(PIVOT_Y - sa * (ARC - 2))
    for (let yy = -8; yy <= 8; yy++) for (let xx = -8; xx <= 8; xx++) {  // a solid arrowhead, turned pixel by pixel like the barrel
      const back = -(xx * ca - yy * sa), across = Math.abs(xx * sa + yy * ca)
      if (back >= -0.5 && back <= 7.5 && across <= back * 0.45 + 0.4) ctx.fillRect(tx + xx, ty + yy, 1, 1)
    }
    // the meter: 44 pixels of power, the top four of them MAX POWER
    const x = 3, foot = GROUND - 13, max = s.power > g.MAX_POWER, h = Math.round((locked ? s.power : 0) * METER), zone = Math.round((1 - g.MAX_POWER) * METER)
    ctx.fillStyle = locked ? '#f1efe6' : '#6b6b72'; ctx.fillRect(x, foot - METER - 2, 11, METER + 4)
    ctx.fillStyle = '#0a0a0e'; ctx.fillRect(x + 1, foot - METER - 1, 9, METER + 2)
    ctx.fillStyle = locked ? '#7a5510' : '#4a3a18'; ctx.fillRect(x + 2, foot - METER, 7, zone)
    if (h) {
      ctx.fillStyle = max ? '#ffd13a' : '#8dff6a'; ctx.fillRect(x + 2, foot - h, 7, h)
      ctx.fillStyle = '#ffffff'; ctx.fillRect(x + 2, foot - h, 7, 1)
    }
    ctx.fillStyle = locked ? '#ffd13a' : '#8a6a20'; ctx.fillRect(x + 1, foot - METER + zone, 9, 1); ctx.fillRect(x + 11, foot - METER + zone, 2, 1)
    text(ctx, 'MAX', x, foot - METER - 5, locked ? '#ffd13a' : '#8a6a20', 8, 'left')
    // both readings, always in the same place
    text(ctx, locked ? 'LOCKED' : 'ANGLE', 76, 74, locked ? '#ffd13a' : '#f1efe6', 8, 'left')
    text(ctx, `${Math.round(s.angle)}`, 76, 88, locked ? '#ffd13a' : '#8dff6a', 16, 'left')
    ctx.fillRect(105, 77, 5, 5); ctx.fillStyle = '#050509'; ctx.fillRect(107, 79, 1, 1)      // the font's own degree sign looks like a plus
    if (locked) {
      text(ctx, 'POWER', 128, 74, '#f1efe6', 8, 'left')
      text(ctx, `${Math.round(s.power * 100)}`, 128, 88, max ? '#ffd13a' : '#8dff6a', 16, 'left')
    }
    const beat = s.calm || Math.floor(now / 300) % 2
    text(ctx, locked ? 'TAP TO FIRE!' : 'TAP TO SET ANGLE', W / 2 + 14, 48, beat ? (locked ? '#ffb020' : '#f1efe6') : '#8c8a82')
  }

  /* ---- the flight ---- */
  function trail(ctx: Ctx, s: Scene) {
    const n = s.trail.length
    ctx.fillStyle = HELMETS[s.skin]?.trail ?? '#8dff6a'
    for (let i = 0; i < n; i++) {
      const a = s.trail[i], fresh = 1 - (n - 1 - i) / 40                 // 1 at the astronaut, 0 at the far end
      ctx.globalAlpha = 0.2 + fresh * fresh * 0.6
      dot(ctx, a.x, a.y)
      if (i < n - 7) continue
      const b = i < n - 1 ? s.trail[i + 1] : s.phase === 'fly' ? s.p : a, wide = i >= n - 3 ? 2 : 1
      const steps = Math.min(12, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 3))
      for (let k = 0; k < steps; k++) dot(ctx, a.x + ((b.x - a.x) * k) / steps, a.y + ((b.y - a.y) * k) / steps, wide)
    }
    ctx.globalAlpha = 1
  }
  /** An arrow at the edge of the glass, with how far away they are, if the astronaut is out of the picture. */
  function finder(ctx: Ctx, s: Scene) {
    const x = s.p.x - s.camX, y = s.p.y - s.camY
    if (x > -4 && x < W + 4 && y > -4 && y < H + 4) return
    const side = x <= -4 || x >= W + 4, dir = side ? Math.sign(x) : Math.sign(y), ex = side ? (dir < 0 ? 4 : W - 5) : Math.max(14, Math.min(W - 14, x)), ey = side ? Math.max(38, Math.min(H - 28, y)) : dir < 0 ? 28 : H - 5
    for (const [grow, color] of [[1, '#050509'], [0, '#ffffff']] as [number, string][]) {
      ctx.fillStyle = color
      for (let i = -grow; i < 6 + grow; i++) { const w = Math.max(0, i) + grow, q = dir * -i; if (side) ctx.fillRect(Math.round(ex + q), Math.round(ey - w), 1, w * 2 + 1); else ctx.fillRect(Math.round(ex - w), Math.round(ey + q), w * 2 + 1, 1) }
    }
    const away = Math.round(Math.max(-x, x - W, -y, y - H) / g.PX_PER_M)
    text(ctx, `${away} M`, side ? ex - dir * 9 : Math.max(20, Math.min(W - 20, ex)), side ? ey + 3 : dir < 0 ? ey + 13 : ey - 9, '#ffffff', 8, side ? (dir < 0 ? 'left' : 'right') : 'center')
  }

  /** Height, and for a moment the angle and power just fired: at the left, where the course has already gone by. */
  function readings(ctx: Ctx, s: Scene) {
    if (high(s)) height(ctx, s)
    if (fired(s)) shot(ctx, s)
  }
  const height = (ctx: Ctx, s: Scene) => text(ctx, `ALT ${Math.round((GROUND - s.p.y) / g.PX_PER_M)} M`, 4, 24, '#c9ccd6', 8, 'left')
  function shot(ctx: Ctx, s: Scene) {
    text(ctx, `ANGLE ${Math.round(s.angle)}`, 4, 50, '#f1efe6', 8, 'left')
    text(ctx, `POWER ${Math.round(s.power * 100)}`, 4, 60, '#f1efe6', 8, 'left')
  }
  const high = (s: Scene) => s.p.y < -10, fired = (s: Scene) => s.phase === 'fly' && s.phaseT < 1.5

  /** A pop-up word. It stays in the picture and off the readings, and gives way to the left when the helmet needs the room. */
  function wordAt(ctx: Ctx, q: Scene['pops'][number], s: Scene, cx: number, cy: number) {
    const half = Math.ceil(width(ctx, q.text) / 2) + 3, near = Math.max(0, Math.min(1, (30 - Math.abs(q.y - 8 - s.p.y)) / 12))
    const edge = cx + half, clear = Math.min(edge, s.p.x - 10 - half)
    const x = Math.max(q.x, edge + (clear - edge) * near) - Math.max(0, q.x - (cx + W - half)), left = x - half - cx, gone = s.p.y - s.camY <= -4
    let y = Math.max(28, q.y - 6 - cy)
    if (gone && y < 50 && Math.abs(x - s.p.x) < half + 22) y = 50        // below the arrow and its number
    if (left < 70 && high(s) && y < 33) y = 33
    if (left < 70 && fired(s) && y > 43 && y < 68) y = 68
    return { x, y: y + cy }
  }
  const fade = (q: Scene['pops'][number]) => Math.max(0, Math.min(1, (1.1 - q.t) * 2))
  /** Distance flags every 100 m: a number steps up out of the way when an object's mark would touch it. */
  function flags(ctx: Ctx, s: Scene, camX: number, each: (x: number, big: boolean, m: number, y: number) => void) {
    const m0 = Math.floor((camX - g.START_X) / g.PX_PER_M / 100) * 100
    for (let m = Math.max(100, m0); m <= m0 + 300; m += 100) {
      const x = g.START_X + m * g.PX_PER_M, half = width(ctx, `${m}`) / 2 + 7
      each(x, m % 1000 === 0, m, GROUND - (s.objs.some(o => MARKED.has(o.kind) && Math.abs(o.x - x - 1) < half) ? 25 : 15))
    }
  }
  const number = (ctx: Ctx, x: number, big: boolean, m: number, y: number) => text(ctx, `${m}`, x + 1, y, big ? '#ffb020' : '#5fbf3c', 8)
  /** Less motion: no struggling in the octo's arms, and no view trembling with it. */
  function steady(s: Scene) {
    let camX = s.camX, px = s.p.x
    if (s.calm && s.phase === 'grabbed' && s.hold) {
      px = s.hold.x
      const rest = Math.max(0, px - 64)
      if (Math.abs(rest - camX) < 1.5) camX = rest
    }
    return { camX, px }
  }
  const flying = (s: Scene) => s.phase !== 'aim' && s.phase !== 'power'

  /* ---- in 3D ---- */
  /** No run on: the picture before a start, and the one a run ends with. */
  const idle = (s: Scene) => (s.phase === 'aim' && s.phaseT === 0) || (flying(s) && s.phase !== 'fly' && s.phaseT > 1.1)
  function frameOf(s: Scene): MoonFrame {
    const { camX, px } = steady(s), { p } = s
    return {
      s, camX, camY: s.camY, jx: s.calm ? 0 : s.jx, jy: s.calm ? 0 : s.jy, now: s.calm ? 0 : performance.now(), still: idle(s),
      hero: flying(s) ? { x: px, y: p.y, sx: p.sx, sy: p.sy, vx: p.vx, vy: p.vy, look: p.vx >= 0 ? 1 : -1 } : null,
    }
  }
  type Body = NonNullable<MoonFrame['hero']>
  /* The 3D astronaut is a whole figure in a pressure suit: 26 from the helmet's middle to the boots, and the shoulders are 8 out from the line
     down the middle, 10 with the arms' own thickness (moonshot3d/heroBody.ts). */
  const LONG = 26, WIDE = 10, OCTO_UP = 4                                // OCTO_UP: the octopus is drawn 1.3 times the game's circle, so its warning stands higher
  const tail = { x: 0, y: 0 }                                            // from the feet to the helmet, LONG units along the way they fly
  /** How far a box is from the line down the middle of the astronaut, helmet to boots. They reach WIDE to either side of it. */
  function apart(h: Body, x0: number, x1: number, y0: number, y1: number) {
    const v = Math.hypot(h.vx, h.vy), slow = v < 30; tail.x = slow ? LONG * h.look : (h.vx / v) * LONG; tail.y = slow ? 0 : (h.vy / v) * LONG
    let d = 1e9
    for (let i = 0; i <= 5; i++) { const x = h.x - (tail.x * i) / 5, y = Math.min(118, h.y - (tail.y * i) / 5); d = Math.min(d, Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, y0 - y, y - y1))) }
    return d
  }
  /** Everything the 2D canvas still draws over a 3D picture, at k device pixels to one of the game's. */
  function overlay(ctx: Ctx, s: Scene, f: MoonFrame, k: number) {
    const snap = (v: number) => Math.round(v * k) / k, cx = snap(f.camX), cy = snap(f.camY), h = f.hero
    /** Never over the astronaut, all of them: 0.15 where a box would touch, 1 once it is four units clear. */
    const near = (x: number, y: number, half = 5, up = 5) => h ? 0.15 + 0.85 * Math.max(0, Math.min(1, (apart(h, x - half, x + half, y - up, y + up) - WIDE) / 4)) : 1
    /** The same for a box on the glass, where words go out altogether. */
    const clear = (x0: number, x1: number, y0: number, y1: number) => h ? Math.max(0, Math.min(1, (apart(h, x0 + f.camX, x1 + f.camX, y0 + f.camY, y1 + f.camY) - WIDE) / 5)) : 1
    ctx.save(); ctx.translate(f.jx - cx, f.jy - cy)
    flags(ctx, s, f.camX, (x, big, m, y) => { ctx.globalAlpha = near(x, y - 4, width(ctx, `${m}`) / 2, 4); number(ctx, x, big, m, y) })
    for (const o of s.objs) if (MARKED.has(o.kind) && o.x > f.camX - 40 && o.x < f.camX + W + 40 && !(o.squash! > 0)) { const up = o.kind === 'octo' ? OCTO_UP : 0; ctx.globalAlpha = near(o.x, markAt(o) - up); mark(ctx, o, s, up) }
    for (const q of s.pops) {                                            // words move, so they step by device pixels, not by the game's
      const at = h ? beside(ctx, q, wordAt(ctx, q, s, f.camX, f.camY), h, f.camX, f.camY) : wordAt(ctx, q, s, f.camX, f.camY)
      ctx.save(); ctx.translate(snap(at.x), snap(at.y)); ctx.globalAlpha = fade(q); text(ctx, q.text, 0, 0, q.color); ctx.restore()
    }
    ctx.restore()
    if (flying(s)) {
      if (high(s)) { ctx.globalAlpha = clear(4, 62, 17, 25); height(ctx, s) }
      if (fired(s)) { ctx.globalAlpha = clear(4, 66, 43, 61); shot(ctx, s) }
      ctx.globalAlpha = 1
    }
    const half = flying(s) ? width(ctx, `${s.metres.toLocaleString('en-US')} M`, 16) / 2 : 0
    glass(ctx, s, 0.3 + 0.7 * clear(W / 2 - half, W / 2 + half, 4, 18))
  }
  /** A word never lies over the helmet: once the two would touch it stands wholly to one side, for as long as the word lasts. */
  const sides = new WeakMap<object, number>()
  function beside(ctx: Ctx, q: Scene['pops'][number], at: { x: number; y: number }, h: Body, camX: number, camY: number) {
    const half = Math.ceil(width(ctx, q.text) / 2) + 2
    let side = sides.get(q) ?? 0
    if (!side && at.y > h.y - 13 && at.y - 7 < h.y + 8 && Math.abs(at.x - h.x) < half + 9) sides.set(q, side = h.x - camX - 10 - half * 2 >= 1 ? -1 : 1)
    const x = side && Math.abs(at.y - 3 - h.y) < 20 ? (side < 0 ? Math.min(at.x, h.x - 10 - half) : Math.max(at.x, h.x + 10 + half)) : at.x
    let y = at.y
    if (apart(h, x - half, x + half, y - 7, y) < WIDE) {                 // the body streams out behind the helmet: over it, or under it, whichever is nearer
      const over = Math.min(h.y, h.y - tail.y) - WIDE - 2, below = Math.max(h.y, h.y - tail.y) + WIDE + 9
      y = (y < h.y - tail.y / 2 || below > GROUND - 4) && over - camY > 28 ? Math.min(y, over) : Math.max(y, below)
    }
    return { x, y }
  }
  let last: Scene | null = null
  function in3d(ctx: Ctx, s: Scene) {
    const v = viewOf<MoonFrame>(ctx)
    if (!v?.frame(idle(s))) return false
    const f = frameOf(s)
    if (!v.render(f)) return false
    overlay(ctx, s, f, v.k); if (f.still) v.flatten()
    last = s
    return true
  }
  /** The astronaut waiting by the cannon, drawn right after scene(). In 3D the same picture is taken again with them in it. */
  function waiting(ctx: Ctx, x: number, y: number, sx: number, sy: number, look: number, skin: string, t: number) {
    const v = viewOf<MoonFrame>(ctx), s = last
    if (s && v?.state === '3d') {
      const f: MoonFrame = { ...frameOf(s), hero: { x, y, sx, sy, vx: 0, vy: 0, look: look < 0 ? -1 : 1 } }
      if (v.render(f)) { overlay(ctx, s, f, v.k); v.flatten(); return }
      scene(ctx, s)                                                      // 3D has just failed: the classic picture, then the astronaut
    }
    hero(ctx, x, y, sx, sy, look, skin, t)
  }

  function scene(ctx: Ctx, s: Scene) {
    if (in3d(ctx, s)) return
    const { camY, p } = s, away = flying(s), { camX, px } = steady(s)
    const cx = Math.round(camX), cy = Math.round(camY)
    ctx.save()
    if (!s.calm && (s.jx || s.jy)) ctx.translate(s.jx, s.jy)
    backdrop(ctx, camX, camY)
    ctx.translate(-cx, -cy)

    flags(ctx, s, camX, (x, big, m, y) => {
      ctx.fillStyle = '#85858f'; ctx.fillRect(x, GROUND - 12, 1, 12)
      ctx.fillStyle = big ? '#ffb020' : '#4aa83a'; ctx.fillRect(x + 1, GROUND - 12, 5, 3)
      number(ctx, x, big, m, y)
    })
    if (away && p.y < GROUND) {                                          // their shadow: small when high, wide when about to land
      const w = Math.max(1, Math.round(6 - (GROUND - p.y) / 22))
      ctx.fillStyle = '#0a0a0e'; ctx.fillRect(Math.round(px) - w, GROUND + 1, w * 2 + 1, 2)
    }
    for (const o of s.objs) if (o.x > camX - 40 && o.x < camX + W + 40) thing(ctx, o, s)
    if (camX < 60) cannon(ctx, s.angle, s.calm ? 0 : s.flash)
    trail(ctx, s)
    if (!s.calm) for (const b of s.bits) { ctx.fillStyle = DUST[b.color] ?? b.color; dot(ctx, b.x, b.y) }
    if (away) { ctx.translate(cx, cy); readings(ctx, s); ctx.translate(-cx, -cy) }
    for (const q of s.pops) { const at = wordAt(ctx, q, s, cx, cy); ctx.globalAlpha = fade(q); text(ctx, q.text, at.x, at.y, q.color) }
    ctx.globalAlpha = 1
    if (away) hero(ctx, px, p.y, p.sx, p.sy, p.vx >= 0 ? 1 : -1, s.skin, s.calm ? 0 : performance.now() / 1000)
    if (s.phase === 'grabbed' && s.hold) for (const side of [-1, 1]) {   // the octo's arms close over them
      const x = Math.round(s.hold.x) + side * 8
      ctx.fillStyle = '#ff5a7a'; ctx.fillRect(x, GROUND - 11, 1, 10); ctx.fillRect(x - side, GROUND - 5, 1, 4); ctx.fillRect(x - side, GROUND - 13, 1, 3)
      ctx.fillStyle = '#ff2d2d'; ctx.fillRect(x - side * 2 - (side > 0 ? 1 : 0), GROUND - 14, 2, 2)
    }
    ctx.restore()
    glass(ctx, s)
  }

  /** The readings that stay put on the glass, drawn the same over either picture. */
  function glass(ctx: Ctx, s: Scene, dim = 1) {
    if (!flying(s)) { aim(ctx, s); return }
    if (dim < 1) ctx.globalAlpha = dim                                   // only ever in 3D: the helmet is passing behind the number
    text(ctx, `${s.metres.toLocaleString('en-US')} M`, W / 2, 17, '#8dff6a', 16)
    if (dim < 1) ctx.globalAlpha = 1
    for (let i = 0; i < g.PUFFS; i++) {                                  // jetpack puffs: full tanks, then empty outlines
      const x = 4 + i * 8, full = i < s.puffs
      ctx.fillStyle = full ? '#59e6ff' : '#6b6b72'; ctx.fillRect(x, 5, 6, 8); ctx.fillRect(x + 2, 3, 2, 2)
      ctx.fillStyle = full ? '#bff3ff' : '#0a0a0e'; ctx.fillRect(x + 1, 6, full ? 1 : 4, 6)
    }
    if (s.bonus) text(ctx, `+${s.bonus}`, W - 4, H - 6, '#ffd13a', 8, 'right')
    finder(ctx, s)
  }

  /** The cabinet's still picture. Returns false (draw the original) with effects off or outside a browser. */
  function cover(ctx: Ctx) {
    if (typeof document === 'undefined' || !fxSaved()) return false
    loadArt()
    const o = (kind: string, x: number, y = GROUND, t = 0): Thing => ({ kind, x, y, used: false, t })
    const s = { calm: true, hold: null } as unknown as Scene
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H)
    backdrop(ctx, 0, 0)
    for (let i = 0; i < 26; i++) { ctx.fillStyle = i % 2 ? '#6fd64f' : '#3f9a2c'; dot(ctx, PIVOT_X + 12 + i * 5.4, PIVOT_Y - 10 - Math.sin((i / 26) * Math.PI * 0.95) * 70) }
    cannon(ctx, 42)
    for (const q of [o('hole', 112, 62), o('fuel', 168), o('octo', 70), o('coin', 58, 34), o('coin', 67, 31), o('coin', 76, 34)]) thing(ctx, q, s)
    hero(ctx, 158, 74, 1.1, 0.9, 1, 'classic', 0)
    text(ctx, '1,240 M', W / 2, 17, '#8dff6a', 16)
    return true
  }

  /** The game's 3D picture, under the 2D canvas. Its code (with three.js) loads only when a cabinet opens and wants it. */
  const view = (ctx: Ctx, still: () => void, look?: () => string) => stage<MoonFrame, Rules>(ctx, g, still, () => import('./moonshot3d'), look)

  return { scene, cover, hero: waiting, view }
}
