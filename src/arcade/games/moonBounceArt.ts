/* ============================================================
   MOON BOUNCE, the picture. Everything here only draws: it reads the
   run and never changes it, and it never touches Math.random (Free
   Play's spawns share it). moonBounce.ts keeps the original drawing,
   which is what the player gets with the effects switched off.

   In 3D (moonbounce3d/, loaded when wanted) the scene is drawn there,
   and this canvas keeps only the words and the marks, laid over it.

   Light comes from the upper left. Aliens are bright above the line
   you can land on, darker below it, and red-hot underneath.
   ============================================================ */
import { HELMETS, SPRITES, astronaut, type Kind } from './space'
import type { View as Stage } from '../gfx/contract'
import { stage, viewOf } from '../gfx/stage'
import type { BounceFrame, BounceRules } from './moonbounce3d/contract'

const W = 192, H = 144, FLOOR = 128, R = 6, G = 336
const SAFE = '#8dff6a', DANGER = '#ff2d2d', INK = '#05040a'

/* ---------- the effects switch ---------- */
const FX_KEY = 'cozmc-arcade-fx'
/** The choice, when the browser won't store it: lasts until the page closes. */
let unsaved: boolean | null = null
export function fxSaved(): boolean {
  if (unsaved !== null) return unsaved
  try { return localStorage.getItem(FX_KEY) !== 'off' } catch { return true }
}
/** 'fx-on' / 'fx-off': saves the choice and returns it; any other command returns null. */
export function fxCommand(name: string): boolean | null {
  if (name !== 'fx-on' && name !== 'fx-off') return null
  const on = name === 'fx-on'
  try { localStorage.setItem(FX_KEY, on ? 'on' : 'off'); unsaved = null } catch { unsaved = on }
  return on
}

/* ---------- what the picture needs to know ---------- */
export interface FoeView { kind: Kind; x: number; y: number; vx: number; vy: number; w: number; h: number; t: number; base: number; dead: boolean }
export interface Player { x: number; y: number; vx: number; vy: number; look: number; sx: number; sy: number }
export interface View {
  p: Player; foes: FoeView[]
  pops: { x: number; y: number; text: string; t: number; color: string }[]
  /** each also has its speed and the seconds it has left, which only the 3D picture reads */
  bits: { x: number; y: number; color: string; vx?: number; vy?: number; life?: number }[]
  trail: { x: number; y: number }[]
  combo: number; dying: boolean; dipX: number; dip: number; skin: string
  /** the last frame's length in seconds, whether jump is held, the clock, and the shake offset */
  dt: number; jump: boolean; now: number; ox: number; oy: number
  /** the direction held (-1, 0, 1), and the milliseconds a tapped jump still counts for */
  ax: number; tap: number
  /** the run has just ended and this is its last picture (only the 3D picture needs to know) */
  over?: boolean
}

/* ---------- canvases ---------- */
type Ctx = CanvasRenderingContext2D
function sheet(w: number, h: number): [HTMLCanvasElement, Ctx] {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const x = c.getContext('2d')!; x.imageSmoothingEnabled = false
  return [c, x]
}
/** Some browsers add noise to pixels read back from a canvas. Then nothing here may read and redraw them. */
let honest: boolean | null = null
function canRead(): boolean {
  if (honest !== null) return honest
  try {
    const [, x] = sheet(16, 16), want: number[] = []
    for (let i = 0; i < 256; i++) { const c = i % 3 ? [(i * 37) & 255, (i * 91) & 255, (i * 53) & 255] : [255, 209, 58]; want.push(...c, 255); x.fillStyle = `rgb(${c})`; x.fillRect(i % 16, i >> 4, 1, 1) }
    const got = x.getImageData(0, 0, 16, 16).data
    honest = want.every((v, i) => got[i] === v)
  } catch { honest = false }
  return honest
}
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
/** a → b by k */
function mix(a: string, b: string, k: number) {
  const p = rgb(a), q = rgb(b)
  return '#' + p.map((v, i) => Math.round(v + (q[i] - v) * k).toString(16).padStart(2, '0')).join('')
}
const hash = (a: number, b = 0) => { let t = Math.imul(a ^ 0x5bd1, 0x9e3779b1) ^ Math.imul(b + 77, 0x85ebca6b); t = Math.imul(t ^ (t >>> 15), 0xc2b2ae35); return ((t ^ (t >>> 13)) >>> 0) / 4294967296 }

/* ---------- replacement PNGs (art/moon-bounce/README.txt) ---------- */
const urls: Record<string, string> = (() => {
  try { return import.meta.glob('./art/moon-bounce/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string> } catch { return {} }
})()
const SIZES: Record<string, [number, number]> = { ufo: [14, 8], alien: [11, 11], probe: [12, 8], octo: [13, 10], backdrop: [W, H], 'moon-ground': [W, 10] }
const pngs: Record<string, HTMLImageElement> = {}
const loading = new Set<() => void>()
let asked = false
function loadPngs() {
  if (asked || typeof Image === 'undefined') return
  asked = true
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const url = urls[`./art/moon-bounce/${name}.png`]
    if (!url) continue
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth !== w || img.naturalHeight !== h) return   // wrong size: keep the code art
      pngs[name] = img
      for (const k in foeArt) delete foeArt[k as Kind]
      loading.forEach(f => f())
    }
    img.src = url
  }
}

/* ---------- aliens ---------- */
/** One alien, drawn once: [direction 0 left / 1 right][blink 0 / 1], each with its squashed copy. */
interface Baked { full: HTMLCanvasElement; flat: HTMLCanvasElement }
const foeArt: Partial<Record<Kind, Baked[][]>> = {}
const PAD = 1   // room for the dark outline

/** A tone for each pixel: a lit cap above the landing line, a darker body below it, a red-hot underside. */
function tone(rows: string[], pal: Record<string, string>, r: number, c: number): string {
  const ch = rows[r][c], base = pal[ch], open = (y: number, x: number) => (rows[y]?.[x] ?? '.') === '.'
  if (ch === 'w' || ch === 'p' || ch === 'l' || ch === 'e' || ch === 'r' || ch === 'd') return base   // eyes, lights, mouth
  if (r < 4) {
    if (open(r - 1, c)) return mix(base, '#ffffff', 0.7)
    if (open(r, c - 1)) return mix(base, '#ffffff', 0.4)
    return open(r, c + 1) ? mix(base, INK, 0.15) : mix(base, '#ffffff', 0.12)
  }
  if (r >= rows.length - 2) return c < rows[0].length / 2 ? '#ff4a30' : '#d92a26'   // hot underside
  if (open(r, c - 1)) return mix(base, INK, 0.3)
  if (open(r, c + 1) || open(r + 1, c)) return mix(base, INK, 0.5)
  return mix(base, INK, 0.16 + (r - 4) * 0.05 + (c / rows[0].length) * 0.1)
}

function foeSheets(kind: Kind): Baked[][] {
  const { rows, pal } = SPRITES[kind], w = rows[0].length, h = rows.length, png = pngs[kind]
  return [0, 1].map(right => [0, 1].map(blink => {
    const [body, x] = sheet(w, h)
    if (png) {                                       // drawn looking left
      if (right) { x.translate(w, 0); x.scale(-1, 1) }
      x.drawImage(png, 0, 0)
      if (blink && kind === 'ufo' && canRead()) {      // without it the lamps stay gold
        const d = x.getImageData(0, 0, w, h), a = d.data
        for (let i = 0; i < a.length; i += 4) if (a[i] === 0xff && a[i + 1] === 0xd1 && a[i + 2] === 0x3a && a[i + 3]) { a[i + 1] = 0x5a; a[i + 2] = 0x1f }
        x.putImageData(d, 0, 0)
      }
    } else {                                         // the rows look right; mirrored before shading, so the light stays put
      const face = right ? rows : rows.map(s => [...s].reverse().join(''))
      const p = blink && kind === 'ufo' ? { ...pal, l: '#ff5a1f' } : pal
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) if (face[r][c] !== '.') { x.fillStyle = tone(face, p, r, c); x.fillRect(c, r, 1, 1) }
    }
    const [flat, fx] = sheet(w, Math.ceil(h * 0.4) + 1)
    for (let r = 0; r < h; r++) fx.drawImage(body, 0, r, w, 1, 0, Math.round(r * 0.4), w, 1)
    return { full: outlined(body), flat: pad(flat) }
  }))
}
function pad(src: HTMLCanvasElement) { const [c, x] = sheet(src.width + PAD * 2, src.height + PAD * 2); x.drawImage(src, PAD, PAD); return c }
/** The same picture with a one-pixel near-black edge, so overlapping things separate. It can't be seen against space. */
function outlined(src: HTMLCanvasElement) {
  const [dark, d] = sheet(src.width, src.height)
  d.drawImage(src, 0, 0); d.globalCompositeOperation = 'source-in'; d.fillStyle = INK; d.fillRect(0, 0, src.width, src.height)
  const [c, x] = sheet(src.width + PAD * 2, src.height + PAD * 2)
  for (const [ox, oy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) x.drawImage(dark, PAD + ox, PAD + oy)
  x.drawImage(src, PAD, PAD)
  return c
}
function drawFoe(ctx: Ctx, kind: Kind, x: number, y: number, right: boolean, blink: boolean, dead: boolean) {
  const b = (foeArt[kind] ??= foeSheets(kind))[right ? 1 : 0][blink ? 1 : 0], rows = SPRITES[kind].rows
  ctx.drawImage(dead ? b.flat : b.full, Math.round(x - rows[0].length / 2) - PAD, Math.round(y - (rows.length * (dead ? 0.4 : 1)) / 2) - PAD)
}

/* ---------- safe or fatal ----------
   The game's rule is: p.vy > 0 && prevY + R <= top + 4 is a stomp, any other contact ends the run.
   A mark has to be up before the contact, so each frame plays the run ahead by LOOK seconds, in the
   game's own order and with the keys as they are now, and marks what that course really leads to.
   What it cannot know: a key you have yet to press, how high a hopper will bounce next, new arrivals. */
export type Cue = 'safe' | 'fatal'
export type Face = 'left' | 'right' | 'under'
/** What the keys are doing: jump held, left or right (-1, 0, 1), and the milliseconds a tapped jump still counts for. */
export interface Hands { jump: boolean; ax: number; tap: number }
export interface Forecast { cue: Cue | null; face: Face; eta: number }
const LOOK = 0.4, MOST = 100, ACC = 570, MAXV = 81, WRAP = W + 2 * R
const CLOSE = 4        // this near, closing in, and fatal right now: red even if this exact course would just miss
const CAUGHT = 0.1     // a stomp that gets you killed this soon after is no landing to promise

/** The side of an alien that the astronaut meets. Its top is never the answer: teeth there would say "land here and die". */
function faceOf(dx: number, dy: number, vx: number, f: FoeView): Face {
  if (dy > 0 && dy - f.h / 2 > Math.abs(dx) - f.w / 2) return 'under'
  return (dx || -vx) < 0 ? 'left' : 'right'
}

// the run ahead, kept between frames so nothing is allocated
const fx: number[] = [], fy: number[] = [], fvy: number[] = [], hopped: boolean[] = [], gone: boolean[] = []
/** For each alien, what this course leads to within LOOK seconds. The first step is the game's next frame exactly. */
export function forecast(p: Player, foes: FoeView[], hands: Hands, dt: number, out: Forecast[] = []): Forecast[] {
  const n = foes.length
  for (let i = 0; i < n; i++) {
    const f = foes[i], o = (out[i] ??= { cue: null, face: 'under', eta: 0 })
    o.cue = null; o.eta = Infinity
    fx[i] = f.x; fy[i] = f.y; fvy[i] = f.vy; hopped[i] = false; gone[i] = f.dead
  }
  let x = p.x, y = p.y, vx = p.vx, vy = p.vy, t = 0, landed = -1, landedAt = 0
  const rest = Math.max(dt, LOOK / MOST)
  ahead: for (let step = 0; t < LOOK; step++) {
    const h = step ? rest : dt
    t += h
    if (hands.ax) vx += hands.ax * ACC * h; else vx *= Math.pow(0.03, h)
    vx = Math.max(-MAXV, Math.min(MAXV, vx))
    vy += G * (hands.jump && vy < 0 ? 0.62 : 1) * h
    const feet = y + R
    x += vx * h; y += vy * h
    if (x < -R) x += WRAP
    if (x > W + R) x -= WRAP
    if (y + R >= FLOOR && vy > 0) { y = FLOOR - R; vy = hands.jump || hands.tap > t * 1000 ? -204 : -105 }
    for (let i = 0; i < n; i++) {
      if (gone[i]) continue
      const f = foes[i]
      fx[i] += f.vx * h
      if (f.kind === 'ufo') fy[i] = f.base + Math.sin((f.t + t) * 3) * 3
      else if (f.kind === 'octo') fy[i] = f.base + Math.sin((f.t + t) * 1.7) * 29
      else if (f.kind === 'alien') {
        fvy[i] += 252 * h; fy[i] += fvy[i] * h
        if (fy[i] + f.h / 2 >= FLOOR) { fy[i] = FLOOR - f.h / 2; fvy[i] = -117; hopped[i] = true }   // the middle of what the game may pick
      } else {
        fy[i] += fvy[i] * h
        if (fy[i] + f.h / 2 >= FLOOR) fvy[i] = -Math.abs(fvy[i])
        if (fy[i] < 14 && fvy[i] < 0) fvy[i] = Math.abs(fvy[i])
      }
    }
    for (let i = 0; i < n; i++) {
      if (gone[i]) continue
      const f = foes[i], dx = x - fx[i], dy = y - fy[i]
      if (Math.abs(dx) >= f.w / 2 + R - 2 || Math.abs(dy) >= f.h / 2 + R - 2) continue
      const o = out[i], stomp = vy > 0 && feet <= fy[i] - f.h / 2 + 4
      if (hopped[i] && step) break ahead                 // it hopped on the way: anyone's guess
      o.eta = t
      if (!stomp) {
        o.cue = 'fatal'; o.face = faceOf(dx, dy, f.vx - vx, f)
        if (landed >= 0 && t - landedAt < CAUGHT) out[landed].cue = null
        break ahead
      }
      if (landed < 0) { o.cue = 'safe'; landed = i; landedAt = t }   // only the first landing: the next one is yours to steer
      gone[i] = true; vy = hands.jump ? -240 : -180
    }
  }
  // right beside one, closing in, and touching it now would be fatal
  const soon = p.vy + G * (hands.jump && p.vy < 0 ? 0.62 : 1) * dt
  for (let i = 0; i < n; i++) {
    const f = foes[i], o = out[i], dx = p.x - f.x, dy = p.y - f.y
    if (o.cue || f.dead) continue
    const gx = Math.abs(dx) - (f.w / 2 + R - 2), gy = Math.abs(dy) - (f.h / 2 + R - 2)
    if (gx >= CLOSE || gy >= CLOSE || (soon > 0 && p.y + R <= f.y - f.h / 2 + 4)) continue
    const fall = f.kind === 'ufo' ? Math.cos(f.t * 3) * 9 : f.kind === 'octo' ? Math.cos(f.t * 1.7) * 49.3 : f.vy
    if ((gx > 0 && dx * (p.vx - f.vx) >= 0) || (gy > 0 && dy * (soon - fall) >= 0)) continue
    o.cue = 'fatal'; o.face = faceOf(dx, dy, f.vx - p.vx, f)
  }
  return out
}

/* A mark must not flicker. Red shows at once and outlasts a doubt; green has to hold before it shows, longer if it replaces
   red, and outlasts a two-frame wobble but never a red. */
interface Held { shown: Cue | null; face: Face; want: Cue | null; since: number; turn: Face; turned: number }
const FIRST_GREEN = 32, AFTER_RED = 65, LINGER = 65, TURN = 48, WAVER = 34, NEXT = 0.034
function settle(m: Held, o: Forecast, now: number, dt: number): Cue | null {
  if (o.cue !== m.want) { m.want = o.cue; m.since = now }
  const held = now - m.since
  if (o.cue === 'fatal') {
    if (o.face !== m.turn) { m.turn = o.face; m.turned = now }
    if (m.shown !== 'fatal' || now - m.turned >= TURN || o.eta <= NEXT) m.face = o.face
    m.shown = 'fatal'
  } else if (m.shown === 'fatal') {
    if (o.cue === 'safe' && o.eta <= dt * 1.001) m.shown = null      // about to be a stomp after all: red would be a lie
    else if (held >= (o.cue ? AFTER_RED : LINGER)) m.shown = o.cue
  } else if (o.cue === 'safe') { if (held >= FIRST_GREEN || o.eta <= NEXT) m.shown = 'safe' }
  else if (held >= WAVER) m.shown = null
  return m.shown
}

/* the marks: a smooth green landing bar over the top, red teeth on the side that would get you.
   Both are rooted on the alien and sit behind the astronaut. The bar's end hooks and a short row of notches
   along the teeth's root are drawn again in front, so at the moment of contact neither hides the other. */
const marks: Record<string, HTMLCanvasElement> = {}
function mark(id: string, w: number, h: number, paint: (x: Ctx) => void) {
  if (marks[id]) return marks[id]
  const [c, x] = sheet(w, h); paint(x)
  return (marks[id] = outlined(c))
}
const HOT = '#ff7a4a'
function drawSafe(ctx: Ctx, f: FoeView, front: boolean) {
  const l = Math.round(f.x - f.w / 2), t = Math.round(f.y - f.h / 2)
  if (front) { ctx.fillStyle = SAFE; ctx.fillRect(l, t - 3, 2, 2); ctx.fillRect(l + f.w - 2, t - 3, 2, 2); return }
  ctx.drawImage(mark(`safe${f.w}`, f.w, 2, x => { x.fillStyle = SAFE; x.fillRect(0, 0, f.w, 1); x.fillRect(0, 1, 2, 1); x.fillRect(f.w - 2, 1, 2, 1) }), l - PAD, t - 3 - PAD)
}
/** Teeth `len` along and `deep` out, pointing right, left or down. */
function teeth(face: Face, len: number, deep: number) {
  const flat = face === 'under'
  return mark(`${face}${len}x${deep}`, flat ? len : deep, flat ? deep : len, x => {
    for (let i = 0; i < len; i++) {
      const k = i % 3 === 1 ? deep : 1
      x.fillStyle = k > 1 ? HOT : DANGER
      if (flat) x.fillRect(i, 0, 1, k); else x.fillRect(face === 'right' ? 0 : deep - k, i, k, 1)
    }
  })
}
function drawFatal(ctx: Ctx, f: FoeView, face: Face, front: boolean) {
  const l = Math.round(f.x - f.w / 2), t = Math.round(f.y - f.h / 2)
  const nx = face === 'left' ? l : l + f.w - 1, ny = t + f.h - 1
  if (l + f.w <= 0 || l >= W) {                        // off the screen, and the wrap will bring you to it: teeth at that edge
    const right = l >= W, m = teeth(right ? 'left' : 'right', 7, 3)
    ctx.drawImage(m, (right ? W - 3 : 0) - PAD, Math.max(0, Math.min(H - 7, Math.round(f.y) - 3)) - PAD); return
  }
  if (front) {
    for (let i = 0; i < (face === 'under' ? f.w : f.h) - 1; i++) {
      const k = i % 3 === 1 ? 2 : 1
      ctx.fillStyle = k > 1 ? HOT : DANGER
      if (face === 'under') ctx.fillRect(l + i, ny, 1, k); else ctx.fillRect(face === 'right' ? nx : nx - k + 1, t + i, k, 1)
    }
    return
  }
  if (face === 'under') ctx.drawImage(teeth(face, f.w - 1, 3), l - PAD, ny - PAD)
  else ctx.drawImage(teeth(face, f.h - 1, 3), (face === 'right' ? nx : nx - 2) - PAD, t - PAD)
}

/* ---------- words ----------
   Silkscreen's bold 4 is closed at the top and reads as a 9, so this draws its own. Words sit on whole pixels. */
const FOUR = ['##.##', '##.##', '#####', '...##', '...##']
const widths: Record<string, number> = {}
function wide(ctx: Ctx, s: string, size: number) { ctx.font = `700 ${size}px Silkscreen`; return (widths[size + s] ??= Math.round(ctx.measureText(s).width)) }
/** `x` is the left edge, `y` the baseline. */
function words(ctx: Ctx, s: string, x: number, y: number, size: number) {
  ctx.textAlign = 'left'
  const parts = s.split('4'), px = size / 8
  for (let i = 0; i < parts.length; i++) {
    if (i) {
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (FOUR[r][c] === '#') ctx.fillRect(x + (1 + c) * px, y + (r - 5) * px, px, px)
      x += 7 * px
    }
    if (parts[i]) { ctx.font = `700 ${size}px Silkscreen`; ctx.fillText(parts[i], x, y); x += wide(ctx, parts[i], size) }
  }
}
const long = (ctx: Ctx, s: string, size: number) => { const p = s.split('4'); let w = (p.length - 1) * 7 * size / 8; for (const q of p) if (q) w += wide(ctx, q, size); return w }

/* ---------- backdrop and ground ---------- */
function hillTop(x: number) { return Math.round(121 + Math.sin(x * 0.045 + 1) * 3 + Math.sin(x * 0.11) * 1.6) }
function backdrop(stars: { x: number; y: number; z: number }[]): HTMLCanvasElement {
  const [c, x] = sheet(W, H)
  if (pngs.backdrop) { x.drawImage(pngs.backdrop, 0, 0); return c }
  x.fillStyle = '#020106'; x.fillRect(0, 0, W, H)
  // violet haze along a band from lower left to upper right, in flat steps with ragged edges
  const steps = ['#07040f', '#0c0718', '#120a22']
  for (let yy = 0; yy < FLOOR; yy++) for (let xx = 0; xx < W; xx++) {
    const mid = 108 - xx * 0.44 + Math.sin(xx * 0.06) * 9, wave = Math.sin(xx * 0.09 + yy * 0.05) * 5 + Math.sin(xx * 0.031 - yy * 0.12) * 7
    const d = Math.abs(yy - mid) + wave + ((xx + yy) % 2) * 2.5
    if (xx > 56 && xx < 136 && yy < 28) continue     // the combo counter's corner stays plain
    const s = d < 8 ? 2 : d < 18 ? 1 : d < 29 ? 0 : -1
    if (s >= 0) { x.fillStyle = steps[s]; x.fillRect(xx, yy, 1, 1) }
  }
  for (const s of stars) { x.fillStyle = s.z === 2 ? '#c9c4dc' : '#46425a'; x.fillRect(Math.round(s.x), Math.round(s.y), 1, 1) }
  // the ringed planet: lit from the upper left, darker than anything that moves
  const cx = 163, cy = 27, r = 12, ring = (back: boolean) => {
    for (let xx = -21; xx <= 21; xx++) for (let yy = -9; yy <= 9; yy++) {
      const v = yy + xx * 0.24, q = (xx * xx) / 441 + (v * v) / 17
      if (q > 1 || q < 0.6 || (v < 0) !== back) continue
      x.fillStyle = q > 0.74 && q < 0.82 ? '#1c1420' : xx < 0 ? '#4a3826' : '#382a22'; x.fillRect(cx + xx, cy + yy, 1, 1)
    }
  }
  ring(true)
  for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
    if (xx * xx + yy * yy > r * r + 2) continue
    const lit = (xx + 5) ** 2 + (yy + 5) ** 2, band = (yy + Math.round(xx * 0.24) + 24) % 6 < 2 ? 1 : 0
    const k = lit < 34 ? 0 : lit < 120 ? 1 : lit < 205 ? 2 : 3
    x.fillStyle = [['#46317f', '#3d2b70'], ['#372568', '#2f1f59'], ['#241847', '#1f143d'], ['#140c2b', '#110a24']][k][band]; x.fillRect(cx + xx, cy + yy, 1, 1)
  }
  ring(false)
  // far hills behind the trampoline
  for (let xx = 0; xx < W; xx++) {
    const y = hillTop(xx)
    x.fillStyle = '#0f0d17'; x.fillRect(xx, y, 1, H - y)
    x.fillStyle = hillTop(xx + 1) < y || hillTop(xx - 1) > y ? '#2b2838' : '#1b1825'; x.fillRect(xx, y, 1, 1)
  }
  return c
}

let groundArt: HTMLCanvasElement | null = null, groundFrom: HTMLImageElement | undefined
/** The moon's surface and the trampoline's posts: a strip that starts at FLOOR. */
function groundSheet(): HTMLCanvasElement {
  if (groundArt && groundFrom === pngs['moon-ground']) return groundArt
  const [c, x] = sheet(W, H - FLOOR); groundFrom = pngs['moon-ground']
  if (groundFrom) x.drawImage(groundFrom, 0, 6)
  else {
    x.fillStyle = '#2a2a31'; x.fillRect(0, 6, W, 10)
    x.fillStyle = '#4c4c56'; x.fillRect(0, 6, W, 1)
    x.fillStyle = '#222228'; x.fillRect(0, 13, W, 3)
    for (let i = 0; i < 70; i++) { x.fillStyle = hash(i, 3) < 0.4 ? '#3a3a43' : '#1d1d22'; x.fillRect(Math.floor(hash(i, 1) * W), 8 + Math.floor(hash(i, 2) * 8), 1 + Math.floor(hash(i, 4) * 2), 1) }
    // craters: a dark bowl, shadowed on the lit side, with a bright far rim
    for (const [cx, cy, w] of [[8, 9, 12], [41, 12, 8], [75, 9, 15], [112, 12, 9], [143, 9, 11], [176, 12, 8]]) {
      x.fillStyle = '#141419'; x.fillRect(cx + 1, cy, w - 2, 1); x.fillRect(cx, cy + 1, w, 1)
      x.fillStyle = '#1f1f25'; x.fillRect(cx + 3, cy + 1, w - 4, 1)
      x.fillStyle = '#5a5a66'; x.fillRect(cx + 2, cy + 2, w - 3, 1); x.fillRect(cx + w, cy + 1, 1, 1)
    }
  }
  for (let xx = 6; xx < W; xx += 16) {                // posts, with a shadow falling to the right
    x.fillStyle = '#8a8a98'; x.fillRect(xx, 2, 1, 5)
    x.fillStyle = '#4a4a55'; x.fillRect(xx + 1, 2, 1, 5)
    x.fillStyle = '#121216'; x.fillRect(xx + 1, 7, 4, 1)
  }
  return (groundArt = c)
}
let netArt: HTMLCanvasElement | null = null
function netSheet() {
  if (netArt) return netArt
  const [c, x] = sheet(W, 2)
  for (let xx = 0; xx < W; xx++) { x.fillStyle = xx % 4 === 0 ? '#9af0ff' : '#3fb4cc'; x.fillRect(xx, 0, 1, 1); x.fillStyle = xx % 4 === 0 ? '#2f8ea4' : '#1a5868'; x.fillRect(xx, 1, 1, 1) }
  return (netArt = c)
}
function drawGround(ctx: Ctx, dipX: number, dip: number, p: Player | null) {
  ctx.drawImage(groundSheet(), 0, FLOOR)
  const net = netSheet(), sag = (x: number) => { const d = Math.max(0, 1 - Math.abs(x - dipX) / 26); return Math.round(dip * d * d) }
  if (dip < 0.5) ctx.drawImage(net, 0, FLOOR)
  else for (let x = 0; x < W;) { const s = sag(x); let e = x + 1; while (e < W && sag(e) === s) e++; ctx.drawImage(net, x, 0, e - x, 2, x, FLOOR + s, e - x, 2); x = e }
  if (!p) return
  // where you would come down: a white bar on the net that widens as you near it, over a dark shadow
  const x = Math.round(p.x), near = Math.max(0, Math.min(1, 1 - (FLOOR - R - p.y) / 120)), half = 2 + Math.round(near * 4)
  for (let xx = x - half - 1; xx <= x + half + 1; xx++) {
    const y = FLOOR + (dip < 0.5 ? 0 : sag(xx)), end = Math.abs(xx - x) > half
    ctx.fillStyle = end ? INK : '#ffffff'; ctx.fillRect(xx, y, 1, 1)
    ctx.fillStyle = end ? INK : '#b9b5c8'; ctx.fillRect(xx, y + 1, 1, 1)
    ctx.fillStyle = INK; ctx.fillRect(xx, y + 2, 1, 1)
  }
}

/* ---------- the astronaut ---------- */
const AS = 32, AC = 16
/** One picture, redrawn only when the pose changes: the shared astronaut, its rim lit from the upper left, a dark edge. */
function astro() {
  const [out, o] = sheet(AS, AS), [body, b] = sheet(AS, AS), [dark, d] = sheet(AS, AS)
  let key = ''
  return (ctx: Ctx, p: Player, skin: string, now: number) => {
    const q = (v: number) => Math.round(v * 20) / 20, sx = q(p.sx), sy = q(p.sy), hue = skin === 'blackhole' ? Math.floor(now / 60) : 0
    const k = `${skin}|${p.look}|${sx}|${sy}|${hue}`
    if (k !== key) {
      key = k
      b.clearRect(0, 0, AS, AS); astronaut(b, AC, AC, sx, sy, p.look, skin, hue * 0.06)
      const rx = R * sx, ry = R * sy, h = HELMETS[skin] ?? HELMETS.classic, lit = mix(h.shell || h.trail || '#ffffff', '#ffffff', 0.55)
      for (let yy = -Math.ceil(ry); yy <= Math.ceil(ry); yy++) for (let xx = -Math.ceil(rx); xx <= Math.ceil(rx); xx++) {
        const e = (xx * xx) / (rx * rx) + (yy * yy) / (ry * ry)
        if (e > 0.72 && e <= 1 && xx / rx + yy / ry < 0.1) { b.fillStyle = lit; b.fillRect(AC + xx, AC + yy, 1, 1) }
      }
      d.globalCompositeOperation = 'copy'; d.drawImage(body, 0, 0); d.globalCompositeOperation = 'source-in'; d.fillStyle = INK; d.fillRect(0, 0, AS, AS)
      o.clearRect(0, 0, AS, AS)
      for (let yy = -1; yy <= 1; yy++) for (let xx = -1; xx <= 1; xx++) if (xx || yy) o.drawImage(dark, xx, yy)
      o.drawImage(body, 0, 0)
    }
    ctx.drawImage(out, Math.round(p.x) - AC, Math.round(p.y) - AC)
  }
}
/** Off the top: an arrow at the edge in the helmet's colour. It points up while you climb and down once you fall. */
function topMarker(ctx: Ctx, p: Player, skin: string) {
  const x = Math.max(5, Math.min(W - 6, Math.round(p.x))), h = HELMETS[skin] ?? HELMETS.classic, down = p.vy > 0
  ctx.fillStyle = INK; ctx.fillRect(x - 5, 0, 11, 9)
  ctx.fillStyle = h.shell || h.trail || '#f1efe6'; ctx.fillRect(x - 4, down ? 0 : 7, 9, 1)
  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < 5; i++) ctx.fillRect(x - i, down ? 6 - i : 1 + i, i * 2 + 1, 1)
}

/* ---------- a frame ---------- */
export interface MoonBounceArt {
  frame(ctx: Ctx, v: View): void; idle(ctx: Ctx, skin: string): void; destroy(): void
  /** The same picture in 3D, where it can be had. `still` repaints whatever is showing while no run is on. Call once, from create(). */
  view(ctx: Ctx, still: () => void, look?: () => string): Stage<BounceFrame>
}
const START: Player = { x: W / 2, y: FLOOR - R, vx: 0, vy: 0, look: 1, sx: 1, sy: 1 }

/** `ready` is called when a replacement PNG has arrived, so a still screen can be drawn again. */
export function createArt(stars: { x: number; y: number; z: number }[], ready: () => void): MoonBounceArt {
  const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null
  const man = astro(), coming: Forecast[] = [], showing: (Cue | null)[] = []
  const held = new WeakMap<FoeView, Held>(), places = new WeakMap<object, { dx: number; w: number }>()
  let back: HTMLCanvasElement | null = null
  const refresh = () => { back = null; ready() }
  loading.add(refresh); loadPngs()
  const space = (ctx: Ctx) => ctx.drawImage(back ??= backdrop(stars), 0, 0)

  /** The chain so far, large at the top: fainter while something is in front of it. In 3D it cannot go behind the astronaut and the aliens, so it is fainter still there. */
  function counter(ctx: Ctx, v: View, faint = 0.55, hide = false) {
    const { p } = v
    if (v.combo >= 2 && !v.dying) {
      const s = `x${v.combo}`, w = long(ctx, s, 16), left = Math.round((W - w) / 2)
      let busy = false
      const over = (x: number, y: number, rx: number, ry: number) => { if (x + rx > left && x - rx < left + w && y + ry > 7 && y - ry < 21) busy = true }
      over(p.x, p.y, R + 1, R + 3)
      if (busy && hide) return                       // in 3D the astronaut is in front of everything: no words across the figure
      for (const f of v.foes) over(f.x, f.y, f.w / 2, f.h / 2)
      ctx.globalAlpha = busy ? faint : 1
      ctx.fillStyle = v.combo >= 10 ? '#ff8ad8' : v.combo >= 5 ? '#ffb020' : SAFE
      words(ctx, s, left, 20, 16)
      ctx.globalAlpha = 1
    }
  }
  /** The words that rise and fade. */
  function said(ctx: Ctx, v: View) {
    const { p } = v
    for (const q of v.pops) {
      let at = places.get(q)
      if (!at) {                                     // placed once: whole on the screen, and a score beside the astronaut, not under
        const w = long(ctx, q.text, 8), beside = q.text[0] === '+' && Math.abs(q.x - p.x) < w / 2 + R + 2 && Math.abs(q.y - 3 - p.y) < 12
        let l = Math.round(q.x - w / 2)
        if (beside) l = Math.round(p.x) + (p.x + R + 4 + w <= W ? R + 4 : -R - 3 - w)
        places.set(q, at = { dx: Math.max(1, Math.min(W - w - 1, l)) - Math.round(q.x), w })
      }
      const x = Math.round(q.x) + at.dx, y = Math.round(q.y)
      ctx.globalAlpha = Math.max(0, 1 - q.t / 0.9)
      ctx.fillStyle = '#000'; words(ctx, q.text, x + 1, y + 1, 8)
      ctx.fillStyle = q.color; words(ctx, q.text, x, y, 8)
    }
    ctx.globalAlpha = 1
  }
  const touching = (p: Player, f: FoeView) => !f.dead && Math.abs(p.x - f.x) < f.w / 2 + R - 2 && Math.abs(p.y - f.y) < f.h / 2 + R - 2

  /* ---- in 3D ---- */
  const rules: BounceRules = { W, H, FLOOR, GROUND: 134, R, stars }
  const faces: Face[] = []
  let diedAt = -1
  /** What the 3D picture is told. The marks are worked out here, once, exactly as the classic picture works them out. */
  function frameOf(v: View, idle: boolean): BounceFrame {
    const still = !!calm?.matches, { p } = v
    let dead = -1, killer: FoeView | null = null, killerFace: Face = 'under'
    if (v.dying) {
      if (diedAt < 0) diedAt = v.now
      dead = still ? 0.9 : Math.max(0, Math.min(0.9, (v.now - diedAt) / 1000))
      killer = v.foes.find(f => touching(p, f)) ?? null
      if (killer) killerFace = held.get(killer)?.face ?? faceOf(p.x - killer.x, p.y - killer.y, killer.vx - p.vx, killer)
      for (let i = 0; i < v.foes.length; i++) showing[i] = null
    } else {
      diedAt = -1
      forecast(p, v.foes, v, v.dt, coming)
      for (let i = 0; i < v.foes.length; i++) {
        const f = v.foes[i]
        let m = held.get(f)
        if (!m) held.set(f, m = { shown: null, face: 'under', want: null, since: v.now, turn: 'under', turned: v.now })
        showing[i] = f.dead ? null : settle(m, coming[i], v.now, v.dt); faces[i] = m.face
      }
    }
    return { v, hero: p, dead, killer, killerFace, cues: showing, faces, jx: still ? 0 : v.ox, jy: still ? 0 : v.oy, now: still ? 0 : v.now, calm: still, still: idle }
  }
  /** Everything the 2D canvas still draws over a 3D picture. The stage has set it to k device pixels for each of the game's, so the same drawing serves. */
  function overlay(ctx: Ctx, v: View, f: BounceFrame) {
    ctx.save(); ctx.translate(f.jx, f.jy)
    counter(ctx, v, 0.3, true); said(ctx, v)
    if (f.dead >= 0) { if (f.killer) drawFatal(ctx, f.killer, f.killerFace, true) }       // the teeth alone: their dark backing would cover the helmet it has just met
    else {
      for (let i = 0; i < v.foes.length; i++) {
        const c = f.cues[i]
        if (c === 'safe') { drawSafe(ctx, v.foes[i], false); drawSafe(ctx, v.foes[i], true) }
        else if (c) { drawFatal(ctx, v.foes[i], f.faces[i], false); drawFatal(ctx, v.foes[i], f.faces[i], true) }
      }
      if (v.p.y < -R) topMarker(ctx, v.p, v.skin)
    }
    ctx.textAlign = 'left'
    ctx.restore()
  }
  /** Draws the picture in 3D if that is on. False: draw the classic one now (the canvas is as the game made it, and black). */
  function in3d(ctx: Ctx, v: View, idle: boolean) {
    const g = viewOf<BounceFrame>(ctx)
    if (!g?.frame(idle)) return false
    const f = frameOf(v, idle)
    if (!g.render(f)) return false
    overlay(ctx, v, f); if (f.still) g.flatten()
    return true
  }
  const waiting = (skin: string): View => ({ p: START, foes: [], pops: [], bits: [], trail: [], combo: 0, dying: false, dipX: W / 2, dip: 0, skin, dt: 1 / 60, jump: false, now: 0, ox: 0, oy: 0, ax: 0, tap: 0 })

  return {
    idle(ctx, skin) { if (in3d(ctx, waiting(skin), true)) return; space(ctx); drawGround(ctx, W / 2, 0, null); man(ctx, START, skin, 0) },
    destroy() { loading.delete(refresh) },
    view: (ctx, still, look) => stage<BounceFrame, BounceRules>(ctx, rules, still, () => import('./moonbounce3d'), look),
    frame(ctx, v) {
      if (in3d(ctx, v, !!v.over)) return
      const still = !!calm?.matches, { p } = v
      ctx.save()
      ctx.fillStyle = '#020106'; ctx.fillRect(0, 0, W, H)
      if (!still) ctx.translate(v.ox, v.oy)
      space(ctx)

      const blink = !still && Math.floor(v.now / 160) % 2 === 1
      const foe = (f: FoeView) => {
        const bob = !still && !f.dead && (f.kind === 'probe' || f.kind === 'octo') && Math.floor(f.t * 8) % 2 ? 1 : 0
        drawFoe(ctx, f.kind, f.x, f.y + bob, f.vx > 0, blink, f.dead)
      }

      counter(ctx, v)                                 // words go behind everything that can kill you or save you
      drawGround(ctx, v.dipX, v.dip, v.dying ? null : p)
      for (const f of v.foes) if (f.dead) foe(f)
      said(ctx, v)
      for (const f of v.foes) if (!f.dead) foe(f)
      if (!still) for (const b of v.bits) { ctx.fillStyle = b.color; ctx.fillRect(Math.round(b.x), Math.round(b.y), 1, 1) }

      if (v.dying) {                                  // keep the teeth on whatever ended the run
        const k = v.foes.find(f => touching(p, f))
        if (k) { const face = held.get(k)?.face ?? faceOf(p.x - k.x, p.y - k.y, k.vx - p.vx, k); drawFatal(ctx, k, face, false) }
      } else {
        const tr = HELMETS[v.skin]?.trail
        if (tr) for (let i = 0; i < v.trail.length; i++) { const q = v.trail[i]; ctx.globalAlpha = (i + 1) / (v.trail.length + 2) * 0.6; ctx.fillStyle = tr; ctx.fillRect(Math.round(q.x) - 1, Math.round(q.y) - 1, 2, 2) }
        ctx.globalAlpha = 1
        forecast(p, v.foes, v, v.dt, coming)
        for (let i = 0; i < v.foes.length; i++) {
          const f = v.foes[i]
          let m = held.get(f)
          if (!m) held.set(f, m = { shown: null, face: 'under', want: null, since: v.now, turn: 'under', turned: v.now })
          showing[i] = f.dead ? null : settle(m, coming[i], v.now, v.dt)
          if (showing[i] === 'safe') drawSafe(ctx, f, false); else if (showing[i]) drawFatal(ctx, f, m.face, false)
        }
        man(ctx, p, v.skin, still ? 0 : v.now)
        for (let i = 0; i < v.foes.length; i++) if (showing[i] === 'safe') drawSafe(ctx, v.foes[i], true); else if (showing[i]) drawFatal(ctx, v.foes[i], held.get(v.foes[i])!.face, true)
        if (p.y < -R) topMarker(ctx, p, v.skin)
      }
      ctx.textAlign = 'left'
      ctx.restore()
    },
  }
}

/** The cabinet's cover: the same scene as the original cover, in the new art. */
export function drawCoverArt(ctx: Ctx, stars: { x: number; y: number; z: number }[]) {
  ctx.drawImage(backdrop(stars), 0, 0)
  drawGround(ctx, 72, 3, null)
  drawFoe(ctx, 'ufo', 92, 76, true, false, false)
  drawFoe(ctx, 'probe', 150, 58, false, false, false)
  drawFoe(ctx, 'alien', 40, 122, true, false, false)
  drawFoe(ctx, 'octo', 46, 40, true, false, false)
  ctx.fillStyle = 'rgba(241,239,230,.3)'; [0, 1, 2].forEach(i => ctx.fillRect(91 - i, 64 + i * 4, 1, 3))
  astro()(ctx, { x: 92, y: 62, vx: 0, vy: 0, look: 1, sx: 0.9, sy: 1.15 }, 'classic', 0)
  ctx.font = '700 16px Silkscreen'; ctx.fillStyle = '#ffb020'; ctx.fillText('x7', 104, 58)
}
