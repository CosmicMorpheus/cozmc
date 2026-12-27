/* ============================================================
   BRICK BY BRICK — the drawing. Reads the game's state, never changes it, and never draws a random number.
   Three brick looks, so a tall stack stays readable in every skin, the all-grey Moon included:
     falling  bright face inside an unbroken light outline around the whole piece
     settled  darker and flat, with a mortar joint; never as light as the falling outline
     ghost    a hollow outline in the piece's colour, lightened where the colour is dark
   The bricks and cabinet are the PNGs in art/brick-by-brick, with the code drawings here as the fallback. Either
   way the code adds the falling outline, holds settled bricks darker and lifts dark ghosts. The files stay as made.
   Switch: localStorage 'cozmc-arcade-fx' = 'off', or the commands fx-off / fx-on. Off is the original drawing.
   In 3D (brick3d/, loaded when wanted) the bricks and the cabinet are drawn there and this file draws only the
   words over them. Whenever 3D can't or isn't wanted, everything below draws as before.
   ============================================================ */
import { stage, viewOf } from '../gfx/stage'
import type { BrickFrame, Piece, Rules } from './brick3d/contract'
import { monitor } from './brick3d/monitor'

type Cell = [number, number]
type Ctx = CanvasRenderingContext2D
export interface BrickScene<P extends string> {
  board: (P | null)[][]; clearing: number[]; clearT: number; overT: number
  cur: { p: P; r: number; x: number; y: number } | null; ghostY: number
  hold: P | null; held: boolean; queue: P[]; lines: number; combo: number
  pops: { text: string; t: number; color: string }[]
  /** no run is on: the picture a run ended with. Only 3D asks. */
  idle?: boolean
}

const W = 192, H = 144, COLS = 10, ROWS = 22, HIDDEN = 2, C = 7, BX = 61, BY = 2
const WELL_W = COLS * C, WELL_H = (ROWS - HIDDEN) * C, CLEAR_S = 0.28

/* ---------- the switch and reduced motion ---------- */
const FX_KEY = 'cozmc-arcade-fx'
let fx = true, unsaved = false                      // unsaved: storage refused the player's choice, so this page remembers it
const readFx = () => { if (unsaved) return; try { fx = localStorage.getItem(FX_KEY) !== 'off' } catch { fx = true } }
readFx()
const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null

/* ---------- replacement PNGs ---------- */
const urls: Record<string, string> = (() => {
  try { return import.meta.glob('./art/brick-by-brick/*.png', { eager: true, query: '?url', import: 'default' }) as Record<string, string> } catch { return {} }
})()
const SIZES: Record<string, [number, number]> = { 'brick-active': [C, C], 'brick-locked': [C, C], 'brick-ghost': [C, C], 'brick-mini-5': [5, 5], 'brick-mini-4': [4, 4], cabinet: [W, H] }
const pngs: Record<string, HTMLImageElement> = {}
const waiting = new Set<() => void>()              // idle screens to repaint once a PNG arrives
let asked = false
function loadPngs() {
  if (asked || typeof Image === 'undefined') return
  asked = true
  for (const [name, [w, h]] of Object.entries(SIZES)) {
    const url = urls[`./art/brick-by-brick/${name}.png`]
    if (!url) continue
    const img = new Image()
    img.onload = () => {
      if (img.naturalWidth !== w || img.naturalHeight !== h) return
      pngs[name] = img; tints.clear(); backdrop = null
      waiting.forEach(f => f())
    }
    img.src = url
  }
}

/* ---------- colour ---------- */
type RGB = number[]
const rgb = (hex: string): RGB => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
/** The game's shade(): f above 0 goes towards white, below 0 towards black. */
const mix = (v: number, f: number) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))))
const css = (c: RGB) => `rgb(${c.join(',')})`
const shade = (hex: string, f: number) => css(rgb(hex).map(v => mix(v, f)))
const lum = (hex: string) => { const [r, g, b] = rgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b }

/* ---------- baked bricks: one small sheet per colour ---------- */
const TOP = 1, RIGHT = 2, BOTTOM = 4, LEFT = 8      // which sides of a cell are the edge of its piece
interface Tint { rest: HTMLCanvasElement; piece: HTMLCanvasElement | null }
const tints = new Map<string, Tint>()               // bounded: 35 skin colours, 2 greys, at most 120 Black Hole hues
const sheet = (w: number, h: number): [HTMLCanvasElement, Ctx] => {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  return [c, c.getContext('2d')!]
}

/** The colour, lightened if need be to at least this brightness, so it shows on black. */
const lifted = (color: string, least: number) => { const l = lum(color); return rgb(color).map(v => mix(v, l < least ? (least - l) / (255 - l) : 0)) }

/** Some privacy browsers add noise to canvas reads, which would speckle tinted bricks. Known colours are written and
    read back once; if they come back wrong, the bricks are drawn in code instead. */
let honest: boolean | null = null
function readsTrue() {
  if (honest !== null) return honest
  try {
    const g = sheet(16, 16)[1], known = (i: number, k: number) => (i * 37 + k * 85 + 20) % 256
    for (let i = 0; i < 256; i++) { g.fillStyle = css([known(i, 0), known(i, 1), known(i, 2)]); g.fillRect(i % 16, i >> 4, 1, 1) }
    const d = g.getImageData(0, 0, 16, 16).data
    honest = d.every((v, j) => Math.abs(v - (j % 4 === 3 ? 255 : known(j >> 2, j % 4))) <= 4)
  } catch { honest = false }
  return honest
}
/** A grey PNG in a colour: 128 is the colour itself, 0 black, 255 white. */
const greys: Record<string, ImageData> = {}           // each PNG's own pixels, read once
function stamp(g: Ctx, name: string, base: RGB, xs: number[], y: number) {
  const img = pngs[name]
  if (!img || !readsTrue()) return false
  const [w, h] = SIZES[name]
  if (!greys[name]) { const t = sheet(w, h)[1]; t.drawImage(img, 0, 0); greys[name] = t.getImageData(0, 0, w, h) }
  const from = greys[name].data, d = new ImageData(w, h)
  for (let i = 0; i < from.length; i += 4) {
    const f = (from[i] - 128) / 128
    for (let k = 0; k < 3; k++) d.data[i + k] = mix(base[k], f)
    d.data[i + 3] = from[i + 3] < 128 ? 0 : 255
  }
  xs.forEach(x => g.putImageData(d, x, y))
  return true
}

function small(g: Ctx, x: number, color: string, s: number) {
  g.fillStyle = color; g.fillRect(x, 0, s, s)
  g.fillStyle = shade(color, 0.5); g.fillRect(x, 0, s, 1); g.fillRect(x, 0, 1, s)
  g.fillStyle = shade(color, -0.45); g.fillRect(x, s - 1, s, 1); g.fillRect(x + s - 1, 0, 1, s)
}

/** Settled brick at 0, small bricks at 7 and 12. */
function bakeRest(color: string) {
  const [c, g] = sheet(16, C)
  const down = -0.26 * lum(color) / 255, dim = down - 0.06   // light colours come down most, so dark ones don't sink into the board
  if (!stamp(g, 'brick-locked', rgb(color).map(v => mix(v, down)), [0], 0)) {
    g.fillStyle = shade(color, dim); g.fillRect(0, 0, C, C)
    g.fillStyle = shade(color, dim * 0.7); g.fillRect(0, 0, C - 1, 1)
    g.fillStyle = shade(color, -0.72); g.fillRect(0, C - 1, C, 1); g.fillRect(C - 1, 0, 1, C)
    g.fillStyle = shade(color, dim - 0.16); g.fillRect(1, 4, 2, 1); g.fillRect(4, 2, 1, 1)
  }
  if (!stamp(g, 'brick-mini-5', rgb(color), [7], 0)) small(g, 7, color, 5)
  if (!stamp(g, 'brick-mini-4', rgb(color), [12], 0)) small(g, 12, color, 4)
  return c
}

/** Row 0: falling bricks, row 1: ghost bricks; 16 of each, one per set of outside edges. */
function bakePiece(color: string) {
  const [c, g] = sheet(16 * C, 2 * C), xs = Array.from({ length: 16 }, (_, i) => i * C)
  if (!stamp(g, 'brick-active', rgb(color), xs, 0)) for (const x of xs) {
    g.fillStyle = color; g.fillRect(x, 0, C, C)
    g.fillStyle = shade(color, 0.45); g.fillRect(x, 0, C, 1); g.fillRect(x, 0, 1, C)
    g.fillStyle = shade(color, -0.45); g.fillRect(x, C - 1, C, 1); g.fillRect(x + C - 1, 0, 1, C)
    g.fillStyle = shade(color, 0.7); g.fillRect(x + 1, 1, 2, 1); g.fillRect(x + 1, 2, 1, 1)
  }
  for (let m = 0; m < 16; m++) {                    // the outline goes over either brick
    const x = m * C
    g.fillStyle = shade(color, 0.72)
    if (m & BOTTOM) g.fillRect(x, C - 1, C, 1)
    if (m & RIGHT) g.fillRect(x + C - 1, 0, 1, C)
    g.fillStyle = '#ffffff'
    if (m & TOP) g.fillRect(x, 0, C, 1)
    if (m & LEFT) g.fillRect(x, 0, 1, C)
  }
  if (!stamp(g, 'brick-ghost', lifted(color, 188), xs, C)) {
    const mark = css(lifted(color, 185))
    for (let m = 0; m < 16; m++) {
      const x = m * C
      g.fillStyle = '#000'; g.fillRect(x, C, C, C)
      g.fillStyle = mark
      g.fillRect(x + 3, C + 3, 1, 1)                // one dot a cell, so its bricks can be counted
      for (const i of [0, C - 2]) {                 // two on, three off: the outline can't pass for a solid piece
        if (m & TOP) g.fillRect(x + i, C, 2, 1)
        if (m & BOTTOM) g.fillRect(x + i, 2 * C - 1, 2, 1)
        if (m & LEFT) g.fillRect(x, C + i, 1, 2)
        if (m & RIGHT) g.fillRect(x + C - 1, C + i, 1, 2)
      }
    }
  }
  return c
}
function tint(color: string) {
  let t = tints.get(color)
  if (!t) tints.set(color, (t = { rest: bakeRest(color), piece: null }))
  return t
}
const settled = (ctx: Ctx, x: number, y: number, color: string) => ctx.drawImage(tint(color).rest, 0, 0, C, C, x, y, C, C)
function lively(ctx: Ctx, x: number, y: number, color: string, edges: number, ghost = false) {
  const t = tint(color)
  ctx.drawImage((t.piece ??= bakePiece(color)), edges * C, ghost ? C : 0, C, C, x, y, C, C)
}
function piece(ctx: Ctx, cells: Cell[], cx: number, cy: number, color: string, ghost: boolean) {
  const has = (x: number, y: number) => cells.some(c => c[0] === x && c[1] === y)
  for (const [x, y] of cells) {
    if (cy + y < HIDDEN) continue
    const edges = (has(x, y - 1) ? 0 : TOP) | (has(x + 1, y) ? 0 : RIGHT) | (has(x, y + 1) ? 0 : BOTTOM) | (has(x - 1, y) ? 0 : LEFT)
    lively(ctx, BX + (cx + x) * C, BY + (cy + y - HIDDEN) * C, color, edges, ghost)
  }
}
/** A dark line on the ghost wherever it touches the falling piece, so their two light outlines never merge. */
function seam(ctx: Ctx, cells: Cell[], x: number, y: number, ghostY: number) {
  const drop = ghostY - y, falling = (a: number, b: number) => cells.some(c => c[0] === a && c[1] === b)
  ctx.fillStyle = '#040306'
  for (const [cx, cy] of cells) {
    const row = cy + drop                           // this ghost cell, counted in the falling piece's own rows
    if (y + row < HIDDEN || falling(cx, row)) continue
    const px = BX + (x + cx) * C, py = BY + (y + row - HIDDEN) * C
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (falling(cx + dx, row + dy))
      ctx.fillRect(dx > 0 ? px + C - 1 : px, dy > 0 ? py + C - 1 : py, dx ? 1 : C, dy ? 1 : C)
  }
}
function mini(ctx: Ctx, cells: Cell[], cx: number, cy: number, s: 4 | 5, color: string) {
  let x0 = 9, x1 = 0, y0 = 9, y1 = 0
  for (const [x, y] of cells) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const left = Math.round(cx - ((x1 - x0 + 1) * s) / 2), top = Math.round(cy - ((y1 - y0 + 1) * s) / 2)
  for (const [x, y] of cells) ctx.drawImage(tint(color).rest, s === 5 ? 7 : 12, 0, s, s, left + (x - x0) * s, top + (y - y0) * s, s, s)
}

/* ---------- the cabinet ---------- */
const INFINITY = ['.aa...aa.', 'a..a.a..a', 'a...a...a', 'a..a.a..a', '.aa...aa.']
const VIEW = { x: 139, y: 109, w: 48, h: 31 }       // inside the message screen under NEXT
let backdrop: HTMLCanvasElement | null = null

/** The message screen, always there: framed like the supplied NEXT screen, set between the two outer rails and
    bracketed to them. The supplied cabinet's own screen here is 22 px wide, too narrow for any callout. */
function messageScreen(g: Ctx) {
  const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h) }
  for (const y of [113, 133]) for (const x of [134, 185]) {   // brackets, behind the frame
    box(x, y, 6, 1, '#49376b'); box(x, y + 1, 6, 2, '#16152b'); box(x + 1, y + 1, 4, 1, '#080919'); box(x, y + 3, 6, 1, '#04050d')
  }
  box(138, 107, 49, 36, '#16152b'); box(137, 108, 51, 34, '#16152b')
  box(139, 142, 47, 1, '#04050d')
  box(139, 107, 47, 1, '#302850'); box(137, 109, 1, 31, '#302850'); box(187, 109, 1, 31, '#302850'); box(140, 140, 46, 1, '#302850')
  for (const x of [138, 186]) for (const y of [108, 141]) box(x, y, 1, 1, '#302850')
  box(140, 108, 46, 1, '#49376b'); box(138, 110, 1, 29, '#49376b')
  box(141, 108, 2, 1, '#63c570'); box(143, 108, 10, 1, '#15513f'); box(176, 108, 8, 1, '#0b2728')
  box(VIEW.x, VIEW.y, VIEW.w, VIEW.h, '#04050d')
  for (const x of [139, 186]) for (const y of [109, 139]) box(x, y, 1, 1, x === 139 ? '#49376b' : '#302850')
}
/** What the screen shows between messages: a dim, still meter. It fades out under a message and back after it. */
const METER = [2, 3, 3, 5, 4, 3, 6, 4, 2, 3, 1]
let meterSheet: HTMLCanvasElement | null = null
function bakeMeter() {
  const [c, g] = sheet(VIEW.w, VIEW.h)
  for (let y = 3; y < VIEW.h - 2; y += 3) { g.fillStyle = '#080919'; g.fillRect(3, y, VIEW.w - 6, 1) }
  METER.forEach((n, i) => { for (let k = 0; k < n; k++) { g.fillStyle = k > 4 ? '#5c3a2a' : k === n - 1 ? '#1d5f47' : '#134536'; g.fillRect(3 + i * 4, 24 - k * 3, 3, 2) } })
  return c
}
const meter = (ctx: Ctx, alpha: number) => {
  if (alpha <= 0) return
  ctx.globalAlpha = alpha; ctx.drawImage((meterSheet ??= bakeMeter()), VIEW.x, VIEW.y); ctx.globalAlpha = 1
}

function scenery(g: Ctx) {
  const box = (x: number, y: number, w: number, h: number, c: string) => { g.fillStyle = c; g.fillRect(x, y, w, h) }
  // riveted wall plates, lit from the upper left
  for (let y = 0; y < H; y += 24) for (let x = 0; x < W; x += 27) {
    box(x, y, 27, 24, (x / 27 + y / 24) % 2 ? '#0d0a16' : '#100c1b')
    box(x, y, 27, 1, '#1c162c'); box(x, y, 1, 24, '#1c162c'); box(x, y + 23, 27, 1, '#050409'); box(x + 26, y, 1, 24, '#050409')
    box(x + 2, y + 2, 1, 1, '#2b2340'); box(x + 24, y + 21, 1, 1, '#2b2340')
  }
  // a pillar each side of the board
  for (const x of [54, 134]) {
    box(x, 0, 4, H, '#1d172d'); box(x, 0, 1, H, '#352b50'); box(x + 3, 0, 1, H, '#08060d')
    for (let y = 47; y < H; y += 24) { box(x, y, 4, 1, '#08060d'); box(x, y + 1, 4, 1, '#352b50') }
  }
  // recessed screens: shade above and left, light below and right, green corner trim
  const screen = (x: number, y: number, w: number, h: number) => {
    box(x - 1, y - 1, w + 2, h + 2, '#040306'); box(x - 1, y + h, w + 2, 1, '#3b3058'); box(x + w, y - 1, 1, h + 2, '#3b3058')
    box(x, y, w, h, '#060509')
    for (const [cx, sx] of [[x, 1], [x + w - 1, -1]]) for (const [cy, sy] of [[y, 1], [y + h - 1, -1]]) {
      box(sx > 0 ? cx : cx - 3, cy, 4, 1, '#234f1b'); box(cx, sy > 0 ? cy : cy - 3, 1, 4, '#234f1b')
    }
  }
  screen(7, 15, 45, 29); screen(140, 15, 46, 83)
  box(188, 0, 1, H, '#04050d'); box(189, 0, 1, H, '#231f42'); box(190, 0, 1, H, '#16152b'); box(191, 0, 1, H, '#04050d')
  // a porthole with the COZMC infinity
  for (let y = -17; y <= 17; y++) for (let x = -17; x <= 17; x++) {
    const d = x * x + y * y
    if (d <= 290) box(29 + x, 124 + y, 1, 1, d > 240 ? (x + y < 0 ? '#3b3058' : '#171223') : d > 205 ? (x + y < 0 ? '#08060d' : '#2b2340') : (x - 5) ** 2 + (y - 16) ** 2 < 150 ? '#1f1638' : '#030206')
  }
  for (const [x, y] of [[20, 116], [27, 113], [36, 115], [39, 121], [18, 124], [33, 118]]) box(x, y, 1, 1, x % 2 ? '#8a86a8' : '#4a4660')
  INFINITY.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === 'a') box(25 + x, 122 + y, 1, 1, '#4fa53a') }))
}

function walls(g: Ctx, color: string) {
  g.fillStyle = color
  g.fillRect(BX - 2, BY - 1, 1, WELL_H + 2); g.fillRect(BX + WELL_W + 1, BY - 1, 1, WELL_H + 2); g.fillRect(BX - 2, BY + WELL_H, WELL_W + 4, 1)
}
function bakeBackdrop() {
  const [c, g] = sheet(W, H)
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
  if (pngs.cabinet) g.drawImage(pngs.cabinet, 0, 0); else scenery(g)
  messageScreen(g)
  g.fillStyle = '#000'; g.fillRect(BX - 3, 0, WELL_W + 6, H)
  g.fillStyle = '#050605'; g.fillRect(BX, BY, WELL_W, WELL_H)
  g.fillStyle = '#111411'
  for (let r = 0; r < ROWS - HIDDEN; r++) for (let k = 0; k < COLS; k++) g.fillRect(BX + k * C + 3, BY + r * C + 3, 1, 1)
  walls(g, '#2f6424')
  return c
}

const TEXT = '#c4c0d4'
function label(ctx: Ctx, t: string, x: number, y: number, color = TEXT) {
  ctx.font = '700 8px Silkscreen'; ctx.textAlign = 'left'; ctx.fillStyle = color; ctx.fillText(t, x, y)
}
/** Two words with a narrower gap than the font's own space. */
const GAP = 3
const wide = (ctx: Ctx, w: string) => { ctx.font = '700 8px Silkscreen'; return Math.round(ctx.measureText(w).width) - 1 }
function words(ctx: Ctx, list: string[], x: number, y: number, color: string) {
  for (const w of list) { said(ctx, w, x, y, color); x += wide(ctx, w) + GAP }
}

/* Numbers: Silkscreen Bold's own digits at 16 px, except the 4, which the font closes into a solid block at every size. */
const DIGITS = [
  '.###.|##.##|##.##|##.##|.###.', '###..|.##..|.##..|.##..|####.', '####.|...##|.###.|##...|#####', '####.|...##|.###.|...##|####.',
  '##.##|##.##|#####|...##|...##', '#####|##...|####.|...##|####.', '.###.|##...|####.|##.##|.###.', '#####|...##|..##.|.##..|.##..',
  '.###.|##.##|.###.|##.##|.###.', '.###.|##.##|.####|...##|.###.']
/** A small label; numbers with a 4 in them are drawn with the digits above, pixel for pixel where the font puts them. */
function said(ctx: Ctx, t: string, x: number, y: number, color: string) {
  if (!t.includes('4')) { label(ctx, t, x, y, color); return }
  ctx.fillStyle = color
  for (const ch of t) {
    DIGITS[+ch].split('|').forEach((row, j) => { for (let i = 0; i < 5; i++) if (row[i] === '#') ctx.fillRect(x + 1 + i, y - 5 + j, 1, 1) })
    x += ch === '1' ? 6 : 7
  }
}
let digitSheet: HTMLCanvasElement | null = null
function bakeDigits() {
  const [c, g] = sheet(100, 10)
  g.fillStyle = '#8dff6a'
  DIGITS.forEach((d, i) => d.split('|').forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '#') g.fillRect(i * 10 + x * 2, y * 2, 2, 2) })))
  return c
}
function bigNumber(ctx: Ctx, n: number, x: number, y: number) {
  for (const ch of String(n)) { ctx.drawImage((digitSheet ??= bakeDigits()), +ch * 10, 0, 10, 10, x + 2, y - 10, 10, 10); x += ch === '1' ? 12 : 14 }
}
/** Red walls and arrows beside the top rows. The pulse is slow and shallow; reduced motion holds it steady. */
function danger(ctx: Ctx, now: number) {
  walls(ctx, calm?.matches || Math.sin(now / 240) > 0 ? '#ff2d2d' : '#c22424')
  ctx.fillStyle = '#ff5a1f'
  for (let r = 0; r < 5; r++) for (let i = 0; i < 4; i++) {
    ctx.fillRect(54 + i, BY + r * C + i, 1, 7 - 2 * i); ctx.fillRect(137 - i, BY + r * C + i, 1, 7 - 2 * i)
  }
}

/** Finished lines, all lit, then wiped once from the middle outwards. Nothing blinks. */
function clearLines<P extends string>(ctx: Ctx, s: BrickScene<P>, pal: Record<P, string>) {
  const k = Math.max(0, Math.min(1, 1 - s.clearT / CLEAR_S)), half = Math.round(k * (WELL_W / 2))
  for (const r of s.clearing) {
    if (r < HIDDEN) continue
    const y = BY + (r - HIDDEN) * C
    for (let c = 0; c < COLS; c++) { const p = s.board[r][c]; if (p) lively(ctx, BX + c * C, y, pal[p], TOP | BOTTOM) }
    if (calm?.matches) continue
    const mid = BX + WELL_W / 2, edge = Math.min(3, WELL_W / 2 - half)
    ctx.fillStyle = '#050605'; ctx.fillRect(mid - half, y, half * 2, C)
    ctx.fillStyle = s.clearing.length === 4 ? '#ffe27a' : '#d4ffc4'
    ctx.fillRect(mid - half - edge, y, edge, C); ctx.fillRect(mid + half, y, edge, C)
  }
}

/** Callouts sit on the message screen, so they never cover the falling piece, the ghost or the stack.
    Each takes its lines when it is first seen, before it shows, and keeps them: nothing moves when another ends. */
const SLOTS = 5
type Pop = { text: string; t: number; color: string }
const spots = new WeakMap<Pop, { rows: string[][]; at: number }>()
function wrap(ctx: Ctx, text: string) {
  const rows: string[][] = []
  for (const w of text.replace(' x', ' ').split(' ')) {
    const last = rows[rows.length - 1]
    if (last?.length === 1 && wide(ctx, last[0]) + GAP + wide(ctx, w) <= VIEW.w - 4) last.push(w); else rows.push([w])
  }
  return rows
}
function settle(ctx: Ctx, pops: Pop[]) {
  const fresh = pops.filter(q => !spots.has(q))
  if (!fresh.length) return
  for (const q of fresh) spots.set(q, { rows: wrap(ctx, q.text), at: -1 })
  const shown = pops.filter(q => spots.get(q)!.at >= 0)
  let need = 0
  for (const q of fresh) need += spots.get(q)!.rows.length
  let at = Math.max(0, Math.floor((SLOTS - need) / 2))   // an empty screen: centre the new ones; else below what is there
  if (shown.length) at = Math.max(...shown.map(q => spots.get(q)!.at + spots.get(q)!.rows.length))
  for (const q of fresh) {
    const mine = spots.get(q)!, n = mine.rows.length
    const free = (from: number) => from + n <= SLOTS && shown.every(o => { const s = spots.get(o)!; return from >= s.at + s.rows.length || from + n <= s.at })
    for (;;) {
      let to = at
      while (to + n <= SLOTS && !free(to)) to++
      if (free(to)) { mine.at = to; break }
      if (at) { at = 0; continue }
      spots.get(shown.shift()!)!.at = -1            // full: the oldest gives up its lines
    }
    shown.push(q)
  }
}
let veiled = false
/** `advert`: in 3D, the monitor is showing its sign (billboards.ts) in this picture. The meter then stays away, and stays away through the message that
    ends the sign, so that it never flashes up between the two. */
function callouts(ctx: Ctx, pops: Pop[], advert?: boolean) {
  settle(ctx, pops)
  veiled = advert !== undefined && (advert || (veiled && pops.length > 0))   // the classic picture (no `advert`) is never veiled
  let lit = 0
  for (const q of pops) if (q.t >= 0 && spots.get(q)!.at >= 0) lit = Math.max(lit, Math.min(1, q.t / 0.12, (1.1 - q.t) / 0.3))
  if (!veiled) meter(ctx, 1 - lit)
  for (const q of pops) {
    const { rows, at } = spots.get(q)!
    if (q.t < 0 || at < 0) continue
    ctx.globalAlpha = Math.max(0, Math.min(1, 0.4 + q.t / 0.12, (1.1 - q.t) / 0.3))
    rows.forEach((row, i) => {
      const w = row.reduce((n, t) => n + wide(ctx, t), 0) + GAP * (row.length - 1)
      words(ctx, row, VIEW.x + Math.floor((VIEW.w - w) / 2), VIEW.y + 6 + (at + i) * 6, q.color)
    })
  }
  ctx.globalAlpha = 1
}

/** The game hands over its own piece shapes and palettes, so there is one copy of each. */
export function brickArt<P extends string>(cellsOf: (p: P, r: number) => Cell[], palette: (skin: string, t: number) => Record<P, string>, order: readonly P[] = []) {
  /** Black Hole's drifting rainbow in 60 steps, so its bricks can be baked; reduced motion holds it still. */
  const colours = (skin: string, now: number) => palette(skin, calm?.matches ? 0 : (Math.floor(now / 150) % 60) * 0.15)
  const base = (ctx: Ctx) => {
    ctx.drawImage((backdrop ??= bakeBackdrop()), 0, 0)
    label(ctx, 'HOLD', 7, 10); label(ctx, 'NEXT', 140, 10)
  }

  /* ---- in 3D ---- */
  /** The game's pieces are the seven the 3D code names; this file keeps them as P so there is one copy of each shape. */
  const rules = { W, H, COLS, ROWS, HIDDEN, C, BX, BY, CLEAR_S, ORDER: order, cellsOf } as unknown as Rules
  const none: BrickScene<P> = { board: Array.from({ length: ROWS }, () => Array<P | null>(COLS).fill(null)), clearing: [], clearT: 0, overT: 0, cur: null, ghostY: 0, hold: null, held: false, queue: [], lines: 0, combo: -1, pops: [] }
  function frameOf(s: BrickScene<P>, skin: string, now: number, samples: boolean): BrickFrame {
    const still = !!calm?.matches, highest = s.board.findIndex(row => row.some(Boolean))
    return {
      s: s as unknown as BrickFrame['s'], skin, pal: colours(skin, now) as unknown as Record<Piece, string>, now: still ? 0 : now, calm: still, still: samples || !!s.idle, samples,
      danger: highest >= 0 && highest < HIDDEN + 5,
      grey: !s.overT ? ROWS : still ? HIDDEN : Math.max(HIDDEN, ROWS - Math.floor(s.overT * 18)),
      wipe: still || !s.clearing.length ? 0 : Math.max(0, Math.min(1, 1 - s.clearT / CLEAR_S)),
    }
  }
  /** Everything the 2D canvas still draws over a 3D picture: the words and numbers, where they have always been. */
  function overlay(ctx: Ctx, s: BrickScene<P>, f: BrickFrame) {
    label(ctx, 'HOLD', 7, 10); label(ctx, 'NEXT', 140, 10)
    if (s.hold && s.held) label(ctx, 'USED', 16, 41, '#ffb020')
    label(ctx, 'LINES', 7, 62); bigNumber(ctx, s.lines, 7, 80)
    if (s.combo > 8) { label(ctx, 'COMBO', 7, 91, '#ff8ad8'); said(ctx, String(s.combo + 1), 7, 98, '#ff8ad8') }
    else if (s.combo > 0) words(ctx, ['COMBO', String(s.combo + 1)], 7, 98, '#ff8ad8')
    if (f.samples) meter(ctx, 1); else callouts(ctx, s.pops, monitor.advert)
  }
  /** The same picture in 3D, where it can. False: draw it as before (the canvas is the game's own again). */
  function in3d(ctx: Ctx, s: BrickScene<P>, skin: string, now: number, samples: boolean) {
    const v = viewOf<BrickFrame>(ctx)
    if (!v?.frame(samples || !!s.idle)) return false
    const f = frameOf(s, skin, now, samples)
    if (!v.render(f)) return false
    overlay(ctx, s, f); if (f.still) v.flatten()
    return true
  }
  return {
    on: () => fx,
    /** The game's 3D picture, under the 2D canvas. Its code (with three.js) loads only when a cabinet opens and wants it. */
    view: (ctx: Ctx, still: () => void) => stage<BrickFrame, Rules>(ctx, rules, still, () => import('./brick3d')),
    /** Read the switch and fetch any replacement PNGs; `repaint` runs when one arrives. Returns a clean-up. */
    open(repaint: () => void) {
      readFx(); loadPngs(); waiting.add(repaint)
      return () => { waiting.delete(repaint) }
    },
    command(name: string) {
      if (name !== 'fx-off' && name !== 'fx-on') return false
      fx = name === 'fx-on'
      try { localStorage.setItem(FX_KEY, fx ? 'on' : 'off'); unsaved = false } catch { unsaved = true }
      return true
    },
    draw(ctx: Ctx, s: BrickScene<P>, skin: string, now: number) {
      if (in3d(ctx, s, skin, now, false)) return
      const pal = colours(skin, now), highest = s.board.findIndex(row => row.some(Boolean))
      base(ctx)
      if (highest >= 0 && highest < HIDDEN + 5) danger(ctx, now)
      // top out: the well turns to grey stone from the bottom up
      const grey = !s.overT ? ROWS : calm?.matches ? HIDDEN : Math.max(HIDDEN, ROWS - Math.floor(s.overT * 18))
      for (let r = HIDDEN; r < ROWS; r++) {
        if (s.clearing.includes(r)) continue
        for (let c = 0; c < COLS; c++) {
          const p = s.board[r][c]
          if (p || r >= grey) settled(ctx, BX + c * C, BY + (r - HIDDEN) * C, r < grey ? pal[p!] : p ? '#6a6a66' : '#2f2f2c')
        }
      }
      if (s.clearing.length) clearLines(ctx, s, pal)
      else if (s.cur) {
        const { p, r, x, y } = s.cur, cells = cellsOf(p, r)
        piece(ctx, cells, x, s.ghostY, pal[p], true)
        seam(ctx, cells, x, y, s.ghostY)
        piece(ctx, cells, x, y, pal[p], false)
      }
      if (s.hold) {
        ctx.globalAlpha = s.held ? 0.45 : 1
        mini(ctx, cellsOf(s.hold, 0), 29, s.held ? 25 : 29, 5, pal[s.hold])
        ctx.globalAlpha = 1
        if (s.held) label(ctx, 'USED', 16, 41, '#ffb020')
      }
      for (let i = 0; i < 3 && i < s.queue.length; i++) mini(ctx, cellsOf(s.queue[i], 0), 163, i === 0 ? 30 : i === 1 ? 56 : 80, i === 0 ? 5 : 4, pal[s.queue[i]])
      label(ctx, 'LINES', 7, 62); bigNumber(ctx, s.lines, 7, 80)
      if (s.combo > 8) { label(ctx, 'COMBO', 7, 91, '#ff8ad8'); said(ctx, String(s.combo + 1), 7, 98, '#ff8ad8') }   // two lines: 'COMBO 10' is wider than the panel
      else if (s.combo > 0) words(ctx, ['COMBO', String(s.combo + 1)], 7, 98, '#ff8ad8')
      callouts(ctx, s.pops)
    },
    /** Before a run: the empty well with one sample of every brick, for the skin picker. */
    idle(ctx: Ctx, order: P[], skin: string) {
      if (in3d(ctx, none, skin, 0, true)) return
      const pal = palette(skin, 0)
      base(ctx); meter(ctx, 1)
      order.forEach((q, i) => mini(ctx, cellsOf(q, 0), BX + 8 + (i % 4) * 18, 40 + Math.floor(i / 4) * 22, 5, pal[q]))
    },
    /** The thumbnail: `rows` is the picture, `falling` how many of its rows hold the falling piece. */
    cover(ctx: Ctx, rows: string[], falling: number, first: number, minis: [P, number, number, 4 | 5][]) {
      const pal = palette('classic', 0), air: Cell[] = []
      base(ctx); meter(ctx, 1)
      rows.forEach((row, r) => [...row].forEach((ch, c) => {
        if (ch === '.') return
        if (r < falling) air.push([c, first + r + HIDDEN]); else settled(ctx, BX + c * C, BY + (first + r) * C, pal[ch as P])
      }))
      if (air.length) piece(ctx, air, 0, 0, pal[rows[air[0][1] - first - HIDDEN][air[0][0]] as P], false)
      for (const [p, x, y, s] of minis) mini(ctx, cellsOf(p, 0), x, y, s, pal[p])
      label(ctx, 'LINES', 7, 62); bigNumber(ctx, 42, 7, 80)
    },
  }
}
