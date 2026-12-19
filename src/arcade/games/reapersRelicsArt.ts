/* Reaper Relics: drawing. Carved relic stones on the eclipse lake, the relic tray, each level's path to the
   Eclipse Gate, and the screens between levels. Two layouts: wide (4:3, for computers and anything held sideways)
   with the tray beside the board, and tall (3:4, for phones held upright) with the tray above a board of bigger
   stones.
   Everything is laid out in layout units. The cabinet scales its canvas to the screen's own pixels, and each stone
   and face is drawn once per size at that resolution and then reused, so the board stays sharp on any screen.
   Plain canvas code with no image loading here (the cabinet loads the pictures in the browser), so the registry
   stays importable in Node. */
import { SPRITES } from './space'
import { TIERS } from '../../lib/tiers'
import { ARCADE_ROWS, COZMLING_ROWS, FLAME, FLAME_PAL } from '../../lib/pixelIcons'
import { ART as MOONSHOT } from './moonshot'
import { infinity, reaper as reaperFigure, voidling } from './stardustRunArt'
import { SLOTS, TRAY, blockReason, type Slot } from './reapersRelicsEngine'

export const GOLD = '#f6ce76', GREEN = '#8dff6a', CYAN = '#59e6ff', VIOLET = '#b06bff', TEXT = '#f1efe6', MIST = '#a3a199', EMBER = '#ff8a3d', ROSE = '#ffb3d9'
const LILAC = '#c9a2ff'
const PIXEL = 'Silkscreen, Consolas, monospace', SANS = 'Saira, system-ui, sans-serif'
const TAU = Math.PI * 2

/* ---------- the two layouts ---------- */
export interface Box { x: number; y: number; w: number; h: number }
export interface Layout {
  id: 'wide' | 'tall'
  W: number; H: number
  /** board stones: each one's place, how far each layer sits up and to the left, and where layer 0's corner is */
  tw: number; th: number; lift: number; bx: number; by: number
  /** tray stones are drawn at k × the board's size: the first one's corner, and the step to the next */
  tray: { x: number; y: number; dx: number; dy: number; k: number }
  /** the stone plinth around the tray's four spaces */
  panel: Box
  /** the dark bar along the top: the level, its relic path, the Eclipse Gate and the clock */
  strip: number
  path: { x0: number; x1: number; y: number; gate: number; clock: number }
  /** the chain meter's centre */
  chain: { x: number; y: number }
  /** the middle of the 4:3 band the share card keeps (the whole frame when the layout is 4:3) */
  mid: number
  /** words and cards are drawn this much bigger, so they read on a phone */
  ui: number
}
export const LAYOUTS: Readonly<Record<'wide' | 'tall', Layout>> = {
  wide: {
    id: 'wide', W: 960, H: 720, tw: 92, th: 100, lift: 9, bx: 76, by: 96,
    tray: { x: 778, y: 152, dx: 0, dy: 102, k: .8 }, panel: { x: 730, y: 128, w: 170, h: 432 },
    strip: 84, path: { x0: 34, x1: 610, y: 58, gate: 668, clock: 928 }, chain: { x: 815, y: 628 }, mid: 360, ui: 1,
  },
  tall: {
    id: 'tall', W: 720, H: 940, tw: 106, th: 115, lift: 10, bx: 36, by: 230,
    tray: { x: 110, y: 104, dx: 107, dy: 0, k: .84 }, panel: { x: 92, y: 88, w: 446, h: 130 },
    strip: 84, path: { x0: 32, x1: 500, y: 60, gate: 548, clock: 696 }, chain: { x: 628, y: 152 }, mid: 470, ui: 1.3,
  },
}
/** The layout a canvas of this size uses: tall when it stands upright. */
export const layoutOf = (width: number, height: number): Layout => (width < height ? LAYOUTS.tall : LAYOUTS.wide)

/** The stone's trim follows the player's tier skin. */
export const RIMS: Record<string, string> = { classic: '#d1a861', comet: '#7fc6e0', moon: '#dbe9ff', planet: '#6fffe0', star: '#ffe49b', blackhole: '#cf91ff' }
const rimOf = (skin: string) => RIMS[skin] ?? RIMS.classic

/* ---------- the nineteen faces: COZMC's own arcade art ---------- */
export interface Face { id: string; name: string; rows?: readonly string[]; pal?: Record<string, string>; draw?: 'infinity' | 'voidling' | 'reaper' }
const tierFace = (id: string, name: string): Face => {
  const t = TIERS.find(x => x.id === id)!
  return { id, name, rows: t.art, pal: { a: t.palette[0], b: t.palette[1], c: t.palette[2] } }
}
/** Face index → art. The index is what the engine deals; it never depends on colour, skin or images. The first
    twelve are the first level's; the rest join the deal on later levels. */
export const FACES: readonly Face[] = [
  { id: 'ufo', name: 'UFO', rows: SPRITES.ufo.rows, pal: SPRITES.ufo.pal },
  { id: 'alien', name: 'Alien', rows: SPRITES.alien.rows, pal: SPRITES.alien.pal },
  { id: 'probe', name: 'Probe', rows: SPRITES.probe.rows, pal: SPRITES.probe.pal },
  { id: 'octo', name: 'Octo', rows: SPRITES.octo.rows, pal: SPRITES.octo.pal },
  tierFace('comet', 'Comet'), tierFace('moon', 'Moon'), tierFace('planet', 'Planet'), tierFace('star', 'Star'),
  { id: 'cozmling', name: 'Cozmling', rows: COZMLING_ROWS, pal: { a: TEXT } },
  { id: 'joystick', name: 'Joystick', rows: ARCADE_ROWS, pal: { a: '#ff8ad8' } },
  { id: 'bonfire', name: 'Bonfire', rows: FLAME, pal: FLAME_PAL },
  { id: 'infinity', name: 'Infinity', draw: 'infinity' },
  tierFace('stardust', 'Stardust'), tierFace('blackhole', 'Black Hole'),
  { id: 'fuel', name: 'Fuel Can', rows: MOONSHOT.fuel.rows, pal: MOONSHOT.fuel.pal },
  // Moonshot's rock, in warmer browns so it reads on the dark stone
  { id: 'asteroid', name: 'Asteroid', rows: MOONSHOT.rock.rows, pal: { a: '#6f5440', b: '#b08a5e', c: '#86664a' } },
  { id: 'satellite', name: 'Satellite', rows: MOONSHOT.sat.rows, pal: MOONSHOT.sat.pal },
  { id: 'voidling', name: 'Voidling', draw: 'voidling' },
  { id: 'reaper', name: 'Reaper', draw: 'reaper' },
]
export const INFINITY = FACES.findIndex(f => f.id === 'infinity')

/** Each bitmap trimmed to its drawn pixels, so every face sits centred on its stone. */
const trimmed = FACES.map(f => {
  if (!f.rows) return null
  const rows = f.rows.filter(r => /[^.]/.test(r))
  const cols = [...Array(Math.max(...rows.map(r => r.length))).keys()].filter(i => rows.some(r => r[i] && r[i] !== '.'))
  const from = cols[0], to = cols[cols.length - 1]
  return rows.map(r => r.slice(from, to + 1).padEnd(to - from + 1, '.'))
})

/* ---------- the screen's own pixels ---------- */
/** Device pixels per layout unit: the cabinet scales its context to the screen; the cover draws at 1. */
const unitOf = (ctx: CanvasRenderingContext2D) => ctx.getTransform?.().a ?? 1
/** Canvas shadows ignore the transform, so a blur is given in layout units and scaled here. */
function shade(ctx: CanvasRenderingContext2D, color: string, blur: number) { ctx.shadowColor = color; ctx.shadowBlur = blur * unitOf(ctx) }

const sprites = new Map<string, HTMLCanvasElement>()
/** A picture drawn once at the screen's resolution and reused; the key holds everything that changes it. */
function cached(key: string, w: number, h: number, paint: (g: CanvasRenderingContext2D) => void) {
  let c = sprites.get(key)
  if (!c) {
    if (sprites.size >= 320) sprites.clear()
    c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h))
    paint(c.getContext('2d')!); sprites.set(key, c)
  }
  return c
}
/** Draws a sprite with its anchor (ox, oy, in its own pixels) on the layout point x, y: on a whole device pixel at
    full size, so it stays sharp; smoothly scaled by k for a stone in flight. */
function blit(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, ox: number, oy: number, k = 1) {
  const m = ctx.getTransform(), X = m.a * x + m.e, Y = m.d * y + m.f
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0)
  if (k === 1) ctx.drawImage(img, Math.round(X) - ox, Math.round(Y) - oy)
  else { ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(img, X - ox * k, Y - oy * k, img.width * k, img.height * k) }
  ctx.restore()
}

/* ---------- small helpers ---------- */
function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2))
  ctx.beginPath(); ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
const rgb = (c: string) => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16))
const mix = (a: string, b: string, t: number) => { const p = rgb(a), q = rgb(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(',')})` }
const alpha = (c: string, a: number) => c + Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))
const easeOut = (t: number) => 1 - (1 - clamp01(t)) ** 3
const fmt = (n: number) => Math.round(n).toLocaleString('en-US')
const px = (n: number) => Math.round(n)

function centred(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, color: string, font: string) {
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, x, y); ctx.textAlign = 'left'
}
/** A font that fits the words in maxW: the size given, or smaller. */
function fit(ctx: CanvasRenderingContext2D, value: string, maxW: number, weight: number, size: number, family: string) {
  ctx.font = `${weight} ${px(size)}px ${family}`
  const w = ctx.measureText(value).width
  return w > maxW ? `${weight} ${Math.max(8, Math.floor(size * maxW / w))}px ${family}` : ctx.font
}
const ready = (img?: HTMLImageElement | null): img is HTMLImageElement => !!img?.complete && !!img.naturalWidth

/* ---------- geometry ---------- */
/** A stone's place on the board (what a tap hits). */
export const tileBox = (L: Layout, s: Slot): Box => ({ x: L.bx + s.x * L.tw - s.z * L.lift, y: L.by + s.y * L.th - s.z * L.lift, w: L.tw, h: L.th })
/** Where a tray space's stone sits. */
export const socketBox = (L: Layout, i: number): Box =>
  ({ x: L.tray.x + i * L.tray.dx, y: L.tray.y + i * L.tray.dy, w: Math.round(L.tw * L.tray.k), h: Math.round(L.th * L.tray.k) })
/** A stone's drawn size, at k × the board's: a hair smaller than its place, so neighbours show a seam. */
export const stoneSize = (L: Layout, k = 1) => ({ w: Math.round(L.tw * k) - 3, h: Math.round(L.th * k) - 3 })
/** The stone a point lands on: the topmost present one, so a tap never reaches through to a stone underneath. */
export function hitTest(L: Layout, present: readonly boolean[], px: number, py: number): number {
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const s = SLOTS[i]
    if (!present[s.id]) continue
    const b = tileBox(L, s)
    if (px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h) return s.id
  }
  return -1
}
const depth = (w: number) => Math.max(4, Math.round(w * .085))
const radius = (w: number) => Math.max(4, Math.round(w * .11))
/** The carved panel a face sits in, inside a stone of this size. */
function facePanel(w: number, h: number): Box {
  const mx = Math.round(w * .12), my = Math.round(h * .1), mb = Math.round(h * .21)
  return { x: mx, y: my, w: w - 2 * mx, h: h - my - mb }
}
/** The board's part of the frame: below the top bar, and clear of the tray. */
const boardArea = (L: Layout): Box => L.id === 'wide'
  ? { x: 0, y: L.strip, w: L.panel.x - 14, h: L.H - L.strip }
  : { x: 0, y: L.panel.y + L.panel.h + 6, w: L.W, h: L.H - L.panel.y - L.panel.h - 6 }
/** Where the between-level card goes: the board's part, or everything under the bar on a phone. */
const cardArea = (L: Layout): Box => L.id === 'wide' ? boardArea(L) : { x: 0, y: L.strip, w: L.W, h: L.H - L.strip }
const boardCentre = (L: Layout) => ({ x: L.bx + 3 * L.tw, y: L.by + 3 * L.th })

/* ---------- the lake behind the board, and the top bar ---------- */
export function paintBackdrop(ctx: CanvasRenderingContext2D, L: Layout, lake?: HTMLImageElement | null) {
  const { W, H } = L
  if (ready(lake)) {
    const k = Math.max(W / lake.naturalWidth, H / lake.naturalHeight), w = lake.naturalWidth * k, h = lake.naturalHeight * k
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(lake, (W - w) / 2, (H - h) / 2, w, h)
    ctx.fillStyle = 'rgba(6,4,13,.74)'; ctx.fillRect(0, 0, W, H)
  } else {
    // drawn fallback: night sky, an eclipse and a still lake, so play never waits on a picture
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0d0820'); sky.addColorStop(.55, '#120b26'); sky.addColorStop(1, '#05040b')
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
    let seed = 7
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 160; i++) { ctx.fillStyle = r() < .2 ? GOLD : '#d9d4ff'; ctx.globalAlpha = .25 + r() * .6; ctx.fillRect(r() * W, r() * H * .6, 1.6, 1.6) }
    ctx.globalAlpha = 1
    const ex = W * .75, ey = H * .24
    ctx.save(); shade(ctx, VIOLET, 30); ctx.strokeStyle = '#9b6bff'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.arc(ex, ey, 64, 0, TAU); ctx.stroke(); ctx.restore()
    ctx.fillStyle = '#07050f'; ctx.beginPath(); ctx.arc(ex, ey, 62, 0, TAU); ctx.fill()
    ctx.fillStyle = '#0b0a1c'; ctx.fillRect(0, H * .65, W, H * .35)
    ctx.fillStyle = 'rgba(6,4,13,.45)'; ctx.fillRect(0, 0, W, H)
  }
  // a pool of violet light under the board, and the corners fall into shadow
  const c = boardCentre(L)
  const pool = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, L.tw * 4.4); pool.addColorStop(0, 'rgba(126,82,214,.17)'); pool.addColorStop(1, 'rgba(126,82,214,0)')
  ctx.fillStyle = pool; ctx.fillRect(0, 0, W, H)
  const vignette = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .38, W / 2, H / 2, Math.hypot(W, H) * .62)
  vignette.addColorStop(0, 'rgba(0,0,0,0)'); vignette.addColorStop(1, 'rgba(0,0,0,.55)')
  ctx.fillStyle = vignette; ctx.fillRect(0, 0, W, H)
  // the top bar, with a gold hairline under it
  const bar = ctx.createLinearGradient(0, 0, 0, L.strip); bar.addColorStop(0, 'rgba(4,3,9,.97)'); bar.addColorStop(1, 'rgba(11,8,20,.92)')
  ctx.fillStyle = bar; ctx.fillRect(0, 0, W, L.strip)
  const under = ctx.createLinearGradient(0, L.strip, 0, L.strip + 18); under.addColorStop(0, 'rgba(0,0,0,.45)'); under.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = under; ctx.fillRect(0, L.strip, W, 18)
  const hair = ctx.createLinearGradient(0, 0, W, 0); hair.addColorStop(0, 'rgba(246,206,118,0)'); hair.addColorStop(.5, 'rgba(246,206,118,.5)'); hair.addColorStop(1, 'rgba(246,206,118,0)')
  ctx.fillStyle = hair; ctx.fillRect(0, L.strip - 1, W, 1)
}

/* ---------- the relic tray ---------- */
/** A tray space's carved well, around the stone that sits in it. */
function well(L: Layout, i: number): Box {
  const b = socketBox(L, i), t = stoneSize(L, L.tray.k), d = depth(t.w)
  return { x: b.x - 6, y: b.y - 6, w: t.w + d + 12, h: t.h + d + 12 }
}
/** The tray: a dark stone plinth with four carved spaces. On the hardest levels the eclipse seals some of them. */
export function paintTrayPanel(ctx: CanvasRenderingContext2D, L: Layout, open = TRAY) {
  const p = L.panel
  ctx.save(); shade(ctx, 'rgba(0,0,0,.7)', 22)
  rr(ctx, p.x, p.y, p.w, p.h, 14)
  const g = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h); g.addColorStop(0, '#2b2039'); g.addColorStop(1, '#100b19')
  ctx.fillStyle = g; ctx.fill(); ctx.restore()
  // carved edges: light above, shade below, and a gold inlay
  rr(ctx, p.x + 1, p.y + 1, p.w - 2, p.h - 2, 13)
  const bevel = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h)
  bevel.addColorStop(0, 'rgba(255,255,255,.24)'); bevel.addColorStop(.5, 'rgba(255,255,255,0)'); bevel.addColorStop(1, 'rgba(0,0,0,.55)')
  ctx.strokeStyle = bevel; ctx.lineWidth = 2; ctx.stroke()
  rr(ctx, p.x + 6.5, p.y + 6.5, p.w - 13, p.h - 13, 9); ctx.strokeStyle = 'rgba(246,206,118,.3)'; ctx.lineWidth = 1; ctx.stroke()
  for (let i = 0; i < TRAY; i++) {
    const b = well(L, i)
    rr(ctx, b.x, b.y, b.w, b.h, 10)
    const wg = ctx.createLinearGradient(0, b.y, 0, b.y + b.h); wg.addColorStop(0, '#030207'); wg.addColorStop(1, '#0e0a16')
    ctx.fillStyle = wg; ctx.fill()
    ctx.strokeStyle = i < open ? 'rgba(176,107,255,.4)' : 'rgba(176,107,255,.16)'; ctx.lineWidth = 1; ctx.stroke()
    ctx.strokeStyle = 'rgba(255,240,210,.13)'; ctx.beginPath(); ctx.moveTo(b.x + 10, b.y + b.h + .5); ctx.lineTo(b.x + b.w - 10, b.y + b.h + .5); ctx.stroke()
    if (i < open) { ctx.save(); ctx.globalAlpha = .2; infinity(ctx, b.x + b.w / 2, b.y + b.h / 2, b.w * .2, GOLD); ctx.restore() }
    else seal(ctx, b, L.ui)
  }
  if (L.id === 'tall') return
  // the name on the plinth's top edge, like a carved legend
  const font = `700 11px ${PIXEL}`, label = 'RELIC TRAY'
  ctx.font = font; const lw = ctx.measureText(label).width + 20
  rr(ctx, p.x + p.w / 2 - lw / 2, p.y - 8, lw, 16, 8); ctx.fillStyle = '#150f20'; ctx.fill(); ctx.strokeStyle = 'rgba(246,206,118,.45)'; ctx.stroke()
  centred(ctx, label, p.x + p.w / 2, p.y + 4, GOLD, font)
}
/** A space the eclipse has sealed: a dark moon in a violet corona over a shut, hatched well. */
function seal(ctx: CanvasRenderingContext2D, b: Box, u: number) {
  const cx = b.x + b.w / 2, cy = b.y + b.h / 2 - 5 * u, R = Math.min(b.w, b.h) * .25
  ctx.save(); rr(ctx, b.x, b.y, b.w, b.h, 10); ctx.clip()
  ctx.strokeStyle = 'rgba(176,107,255,.11)'; ctx.lineWidth = 2
  for (let x = b.x - b.h; x < b.x + b.w; x += 9) { ctx.beginPath(); ctx.moveTo(x, b.y + b.h); ctx.lineTo(x + b.h, b.y); ctx.stroke() }
  ctx.restore()
  ctx.save(); shade(ctx, VIOLET, 14); ctx.strokeStyle = '#a77bff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke(); ctx.restore()
  ctx.fillStyle = '#040208'; ctx.beginPath(); ctx.arc(cx, cy, R - 1.4, 0, TAU); ctx.fill()
  ctx.strokeStyle = 'rgba(255,224,170,.55)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, R + 4, -2.3, -1.2); ctx.stroke()
  centred(ctx, 'SEALED', cx, b.y + b.h - 8 * u, '#9d83c9', `700 ${px(9 * u)}px ${PIXEL}`)
}

/** The tray's warning: with one space left its last open space glows ember, and pulses when no free stone can clear. */
export function paintTrayWarning(ctx: CanvasRenderingContext2D, L: Layout, used: number, size: number, stuck: boolean, time: number, reduced: boolean) {
  if (used < size - 1) return
  const b = well(L, Math.min(used, size - 1))
  const pulse = reduced ? 1 : stuck ? .55 + .45 * Math.sin(time * 9) : .75 + .25 * Math.sin(time * 4)
  ctx.save(); ctx.globalAlpha = pulse; shade(ctx, EMBER, 16); ctx.strokeStyle = EMBER; ctx.lineWidth = 3
  rr(ctx, b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3, 11); ctx.stroke(); ctx.restore()
}

/* ---------- a stone ---------- */
export type Look = 'open' | 'blocked' | 'veiled' | 'back' | 'glow'

/** Fine grain on the carved top: pits and flecks, and two hairline cracks. The same on every stone, so a stone's
    body is drawn once. */
function grain(g: CanvasRenderingContext2D, w: number, h: number, dim: boolean) {
  let q = 1013
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647
  for (let i = Math.round(w * h / 26); i > 0; i--) {
    g.fillStyle = r() < .45 ? `rgba(255,250,235,${dim ? .04 : .09})` : `rgba(0,0,0,${dim ? .12 : .17})`
    const z = r() < .2 ? 1.6 : 1
    g.fillRect(r() * w, r() * h, z, z)
  }
  g.strokeStyle = `rgba(0,0,0,${dim ? .16 : .22})`; g.lineWidth = .8
  for (let i = 0; i < 2; i++) {
    let x = r() * w, y = r() * h * .5
    g.beginPath(); g.moveTo(x, y)
    for (let k = 0; k < 4; k++) { x += (r() - .5) * 14; y += r() * 9; g.lineTo(x, y) }
    g.stroke()
  }
}

/** A veiled relic's panel: violet mist and the eclipse rune, until the stone comes free. */
function veil(g: CanvasRenderingContext2D, p: Box) {
  const cx = p.x + p.w / 2, cy = p.y + p.h / 2, R = Math.min(p.w, p.h) * .26
  const mist = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(p.w, p.h) * .75)
  mist.addColorStop(0, 'rgba(140,84,240,.5)'); mist.addColorStop(1, 'rgba(40,18,80,.06)')
  g.fillStyle = mist; g.fillRect(p.x, p.y, p.w, p.h)
  g.strokeStyle = 'rgba(208,180,255,.2)'; g.lineWidth = 1.2
  for (const k of [-1, 1]) {
    g.beginPath(); g.moveTo(p.x + 3, cy + k * R * 1.55)
    g.bezierCurveTo(p.x + p.w * .35, cy + k * R * .95, p.x + p.w * .65, cy + k * R * 2.1, p.x + p.w - 3, cy + k * R * 1.45); g.stroke()
  }
  g.save(); shade(g, VIOLET, 9); g.strokeStyle = '#d6bbff'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, R, 0, TAU); g.stroke(); g.restore()
  g.fillStyle = '#0a0612'; g.beginPath(); g.arc(cx + R * .24, cy - R * .12, R * .92, 0, TAU); g.fill()
}

/** One stone's body, in layout units with its top-left corner at 0, 0: its shadow, its sides, the carved top with
    the player's trim, the panel for its face, and the infinity rune. */
function paintStone(g: CanvasRenderingContext2D, w: number, h: number, look: Look, rim: string) {
  const d = depth(w), r = radius(w), dim = look === 'blocked' || look === 'veiled'
  // the shadow it casts on what lies below (a green halo for the cover's glowing pair)
  g.save()
  if (look === 'glow') { shade(g, GREEN, 24); g.fillStyle = '#123a0f' } else { shade(g, 'rgba(0,0,0,.75)', 8); g.fillStyle = 'rgba(0,0,0,.5)' }
  rr(g, d * .6 + 2, d * .6 + 4, w, h, r); g.fill(); g.restore()
  // its thickness: the sides, darker away from the light
  const steps = Math.max(3, Math.ceil(d * unitOf(g)))
  for (let i = steps; i >= 1; i--) {
    const t = i / steps
    g.fillStyle = mix(dim ? '#2c2138' : '#433158', dim ? '#0c0812' : '#140e20', t)
    rr(g, d * t, d * t, w, h, r); g.fill()
  }
  // the carved top, lit from the upper left
  rr(g, 0, 0, w, h, r)
  const top = g.createLinearGradient(0, 0, w * .55, h)
  top.addColorStop(0, dim ? '#4f4656' : '#9a8b95'); top.addColorStop(1, dim ? '#272029' : '#4c4054')
  g.fillStyle = top; g.fill()
  const light = g.createRadialGradient(w * .2, h * .12, 0, w * .2, h * .12, Math.max(w, h))
  light.addColorStop(0, `rgba(255,246,226,${dim ? .06 : .24})`); light.addColorStop(1, 'rgba(255,246,226,0)')
  g.fillStyle = light; g.fill()
  g.save(); g.clip(); grain(g, w, h, dim); g.restore()
  rr(g, 1, 1, w - 2, h - 2, r - 1)
  const bevel = g.createLinearGradient(0, 0, w, h)
  bevel.addColorStop(0, `rgba(255,255,255,${dim ? .16 : .55})`); bevel.addColorStop(.45, 'rgba(255,255,255,0)'); bevel.addColorStop(1, 'rgba(0,0,0,.5)')
  g.strokeStyle = bevel; g.lineWidth = 2; g.stroke()
  // the trim, in the player's tier colour
  rr(g, 4.5, 4.5, w - 9, h - 9, Math.max(2, r - 4)); g.strokeStyle = alpha(rim, dim ? .3 : .95); g.lineWidth = 1.5; g.stroke()
  // the panel the face is carved into
  const p = facePanel(w, h)
  rr(g, p.x, p.y, p.w, p.h, 6)
  const recess = g.createLinearGradient(0, p.y, 0, p.y + p.h); recess.addColorStop(0, dim ? '#060409' : '#07050c'); recess.addColorStop(1, dim ? '#100c16' : '#1b1426')
  g.fillStyle = recess; g.fill()
  g.save(); g.clip()
  const lip = g.createLinearGradient(0, p.y, 0, p.y + 7); lip.addColorStop(0, 'rgba(0,0,0,.7)'); lip.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = lip; g.fillRect(p.x, p.y, p.w, 7)
  if (look === 'veiled') veil(g, p)
  g.restore()
  rr(g, p.x + .5, p.y + .5, p.w - 1, p.h - 1, 5.5); g.strokeStyle = dim ? 'rgba(255,255,255,.07)' : alpha(rim, .45); g.lineWidth = 1; g.stroke()
  g.strokeStyle = `rgba(255,240,210,${dim ? .05 : .2})`; g.beginPath(); g.moveTo(p.x + 6, p.y + p.h + 1); g.lineTo(p.x + p.w - 6, p.y + p.h + 1); g.stroke()
  if (look === 'back') { g.save(); g.globalAlpha = .6; infinity(g, p.x + p.w / 2, p.y + p.h / 2, p.w * .36, rim); g.restore() }
  // the infinity rune under the panel
  g.save(); g.globalAlpha = dim ? .3 : .9; infinity(g, w / 2, (p.y + p.h + h) / 2 + .5, w * .065, rim); g.restore()
}

const unitKey = (ctx: CanvasRenderingContext2D) => Math.round(unitOf(ctx) * 1000) / 1000
function stoneBody(s: number, w: number, h: number, look: Look, rim: string) {
  const pad = depth(w) + 16, o = Math.round(pad * s)
  const img = cached(`body|${look}|${w}|${h}|${rim}|${s}`, (w + pad * 2) * s, (h + pad * 2) * s, g => { g.setTransform(s, 0, 0, s, o, o); paintStone(g, w, h, look, rim) })
  return { img, o }
}
/** A face, as big as fits in maxW × maxH: pixel art at a whole number of screen pixels per art pixel. */
function faceSprite(s: number, face: number, maxW: number, maxH: number) {
  const W = Math.round(maxW * s), H = Math.round(maxH * s)
  const img = cached(`face|${face}|${W}|${H}|${s}`, W, H, g => {
    const f = FACES[face] ?? FACES[0], rows = trimmed[face]
    if (rows && f.pal) {
      const fw = rows[0].length, fh = rows.length, k = Math.max(1, Math.floor(Math.min(W / fw, H / fh)))
      const ox = Math.round((W - fw * k) / 2), oy = Math.round((H - fh * k) / 2)
      rows.forEach((row, j) => [...row].forEach((ch, i) => { const c = f.pal![ch]; if (c) { g.fillStyle = c; g.fillRect(ox + i * k, oy + j * k, k, k) } }))
      return
    }
    g.setTransform(s, 0, 0, s, W / 2, H / 2)
    const w = W / s, h = H / s
    if (f.draw === 'voidling') voidling(g, 0, 1, 1, false, Math.min(w, h) * .82)
    else if (f.draw === 'reaper') reaperFigure(g, 0, -1, 'classic', Math.min(w, h) * .9)
    else { shade(g, GREEN, 8); infinity(g, 0, 0, Math.min(w * .58, h * .85), GREEN) }
  })
  return { img, ox: Math.round(W / 2), oy: Math.round(H / 2) }
}

/** One relic stone with its top-left corner at x, y. k scales it from w × h (a stone flying to the tray). */
export function relicStone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, face: number, look: Look, skin = 'classic', k = 1) {
  const s = unitKey(ctx), b = stoneBody(s, w, h, look, rimOf(skin))
  blit(ctx, b.img, x, y, b.o, b.o, k)
  if (look === 'veiled' || look === 'back' || face < 0) return
  const p = facePanel(w, h), f = faceSprite(s, face, p.w - 8, p.h - 8)
  ctx.save(); if (look === 'blocked') ctx.globalAlpha *= .42
  blit(ctx, f.img, x + (p.x + p.w / 2) * k, y + (p.y + p.h / 2) * k, f.ox, f.oy, k)
  ctx.restore()
}

function corners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, len: number) {
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'
  for (const [cx, cy, sx, sy] of [[x, y, 1, 1], [x + w, y, -1, 1], [x, y + h, 1, -1], [x + w, y + h, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(cx, cy + sy * len); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * len, cy); ctx.stroke()
  }
}

/* ---------- the board ---------- */
export interface BoardView {
  faces: readonly number[]
  present: readonly boolean[]
  /** stones that hide their faces until they come free */
  veiled: readonly boolean[]
  /** hinted stones on the board, and the tray space a hint points at (-1 for none) */
  hint: readonly number[] | null
  hintSocket: number
  /** the keyboard cursor's stone, or -1 */
  focus: number
  /** false before a run and while a level is dealt: stones lie face down */
  showFaces: boolean
  skin: string
}
const lookOf = (v: BoardView, id: number): Look => !v.showFaces ? 'back' : v.veiled[id] ? 'veiled' : blockReason(v.present, id) ? 'blocked' : 'open'

/** The board's stones. Drawn into a cache whenever the board changes, not every frame. */
export function paintStones(ctx: CanvasRenderingContext2D, L: Layout, v: BoardView) {
  const { w, h } = stoneSize(L)
  for (const s of SLOTS) if (v.present[s.id]) { const b = tileBox(L, s); relicStone(ctx, b.x, b.y, w, h, v.faces[s.id], lookOf(v, s.id), v.skin) }
}

/* ---------- a level being dealt: the stones drop in, base layer first, in a sweep from the top left ---------- */
const dealDelay = (s: Slot) => s.z * .15 + (s.x + s.y) * .045
const DEAL_FALL = .34
/** How long a board takes to deal, in seconds. */
export const dealDuration = (present: readonly boolean[]) => Math.max(0, ...SLOTS.filter(s => present[s.id]).map(dealDelay)) + DEAL_FALL
export function paintDealing(ctx: CanvasRenderingContext2D, L: Layout, v: BoardView, t: number) {
  const { w, h } = stoneSize(L)
  for (const s of SLOTS) {
    if (!v.present[s.id]) continue
    const p = Math.min(1, (t - dealDelay(s)) / DEAL_FALL)
    if (p <= 0) continue
    const b = tileBox(L, s)
    ctx.save(); ctx.globalAlpha = Math.min(1, p * 2.5)
    relicStone(ctx, b.x, b.y - (1 - easeOut(p)) * 46, w, h, v.faces[s.id], 'back', v.skin)
    ctx.restore()
  }
}

/** A brief light over every stone: the faces turning up at a level's start, or a shuffle. */
export function paintShimmer(ctx: CanvasRenderingContext2D, L: Layout, present: readonly boolean[], t: number) {
  const { w, h } = stoneSize(L), r = radius(w)
  ctx.save(); ctx.fillStyle = `rgba(255,246,220,${.5 * (1 - t)})`
  for (const s of SLOTS) if (present[s.id]) { const b = tileBox(L, s); rr(ctx, b.x, b.y, w, h, r); ctx.fill() }
  ctx.restore()
}

/** Veiled relics that just came free: their faces flash up through a ring of violet light. */
export function paintReveal(ctx: CanvasRenderingContext2D, L: Layout, items: readonly { id: number; t: number }[]) {
  const { w, h } = stoneSize(L), p = facePanel(w, h)
  for (const { id, t } of items) {
    const b = tileBox(L, SLOTS[id]), a = 1 - t, cx = b.x + p.x + p.w / 2, cy = b.y + p.y + p.h / 2
    ctx.save(); ctx.globalAlpha = a; shade(ctx, VIOLET, 18); ctx.fillStyle = 'rgba(214,188,255,.6)'; rr(ctx, b.x + p.x, b.y + p.y, p.w, p.h, 6); ctx.fill(); ctx.restore()
    ctx.save(); ctx.globalAlpha = a * .85; ctx.strokeStyle = '#eadcff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(cx, cy, 8 + easeOut(t) * 44, 0, TAU); ctx.stroke(); ctx.restore()
  }
}

/** Marks drawn over the board every frame: hint corners (on the board and the tray) and the keyboard cursor. */
export function paintMarks(ctx: CanvasRenderingContext2D, L: Layout, v: BoardView, time: number, reduced: boolean) {
  if (!v.showFaces) return
  const B = stoneSize(L), T = stoneSize(L, L.tray.k), pulse = reduced ? .7 : .55 + .45 * Math.sin(time * 5)
  const marked = [
    ...(v.hint ?? []).filter(id => v.present[id]).map(id => ({ ...tileBox(L, SLOTS[id]), w: B.w, h: B.h })),
    ...(v.hintSocket >= 0 ? [{ ...socketBox(L, v.hintSocket), w: T.w, h: T.h }] : []),
  ]
  for (const b of marked) { ctx.save(); shade(ctx, CYAN, 6 + 10 * pulse); corners(ctx, b.x - 4, b.y - 4, b.w + 8, b.h + 8, CYAN, Math.round(b.w * .22)); ctx.restore() }
  if (v.focus >= 0 && v.present[v.focus]) {
    const b = tileBox(L, SLOTS[v.focus])
    ctx.save(); shade(ctx, 'rgba(255,255,255,.7)', 8); ctx.strokeStyle = TEXT; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5])
    rr(ctx, b.x - 4, b.y - 4, B.w + 8, B.h + 8, radius(B.w) + 3); ctx.stroke(); ctx.restore()
  }
}

/** The free stone under the mouse: a soft gold glow, so a click lands where you think. */
export function paintHover(ctx: CanvasRenderingContext2D, L: Layout, id: number) {
  const b = tileBox(L, SLOTS[id]), { w, h } = stoneSize(L), r = radius(w)
  ctx.save(); ctx.fillStyle = 'rgba(255,240,205,.08)'; rr(ctx, b.x, b.y, w, h, r); ctx.fill()
  shade(ctx, GOLD, 14); ctx.strokeStyle = alpha(GOLD, .9); ctx.lineWidth = 2; rr(ctx, b.x - 1.5, b.y - 1.5, w + 3, h + 3, r + 1.5); ctx.stroke(); ctx.restore()
}

/** A blocked tap: an ember outline on the stone, and on what holds it (the stone on top, or both neighbours). */
export function paintBlocked(ctx: CanvasRenderingContext2D, L: Layout, ids: readonly number[], progress: number) {
  const { w, h } = stoneSize(L), r = radius(w)
  ctx.save(); ctx.globalAlpha = 1 - progress; shade(ctx, EMBER, 10); ctx.strokeStyle = EMBER; ctx.lineWidth = 3
  for (const id of ids) { const b = tileBox(L, SLOTS[id]); rr(ctx, b.x - 1.5, b.y - 1.5, w + 3, h + 3, r + 1); ctx.stroke() }
  ctx.restore()
}

/* ---------- motion: sparks and floating points ---------- */
export interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; color: string; size: number }
export function paintSparks(ctx: CanvasRenderingContext2D, sparks: readonly Spark[]) {
  if (!sparks.length) return
  ctx.save(); ctx.globalCompositeOperation = 'lighter'
  for (const p of sparks) { ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size) }
  ctx.restore()
}
export interface Pop { x: number; y: number; t: number; text: string; color: string; size: number }
/** Points and chain calls that float up from the tray and fade (they stay put with reduced motion). */
export function paintPops(ctx: CanvasRenderingContext2D, L: Layout, pops: readonly Pop[], reduced: boolean) {
  for (const p of pops) {
    const u = Math.min(1, p.t), y = p.y - (reduced ? 0 : 40 * Math.sqrt(u))
    ctx.save(); ctx.globalAlpha = u < .7 ? 1 : Math.max(0, 1 - (u - .7) / .3)
    ctx.font = `700 ${px(p.size * L.ui)}px ${PIXEL}`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'
    ctx.lineWidth = 5; ctx.strokeStyle = '#07050f'; ctx.strokeText(p.text, p.x, y)
    shade(ctx, p.color, 10); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, y)
    ctx.restore()
  }
}

/** The chain meter: how long the current chain is, and how much time is left to carry it on. */
export function paintChain(ctx: CanvasRenderingContext2D, L: Layout, chain: number, left: number, pulse = 0) {
  if (chain < 2 || left <= 0) return
  const { x, y } = L.chain, u = L.ui, w = 122 * u, h = 78 * u, top = y - h / 2
  rr(ctx, x - w / 2, top, w, h, 12 * u); ctx.fillStyle = 'rgba(9,6,16,.86)'; ctx.fill(); ctx.strokeStyle = alpha(GREEN, .32); ctx.lineWidth = 1; ctx.stroke()
  centred(ctx, 'CHAIN', x, top + 18 * u, MIST, `700 ${px(11 * u)}px ${PIXEL}`)
  ctx.save(); ctx.translate(x, top + 44 * u); ctx.scale(1 + pulse * .4, 1 + pulse * .4); shade(ctx, GREEN, 10 + pulse * 18)
  centred(ctx, `×${chain}`, 0, 11 * u, GREEN, `700 ${px(28 * u)}px ${PIXEL}`); ctx.restore()
  const bx = x - w / 2 + 14 * u, bw = w - 28 * u, by = top + h - 15 * u
  rr(ctx, bx, by, bw, 6 * u, 3 * u); ctx.fillStyle = '#1d1529'; ctx.fill()
  rr(ctx, bx, by, Math.max(6 * u, bw * Math.min(1, left)), 6 * u, 3 * u); ctx.fillStyle = left < .3 ? EMBER : GOLD; ctx.fill()
}

/* ---------- the top bar: the level, its relic path (one stone lights per pair), the gate and the clock ---------- */
export interface PathView {
  level: number; shape: string
  /** pairs found on this level, and the level's pairs */
  lit: number; total: number
  /** the level's clock */
  time: string
  /** the board is clear: the gate stands open */
  open: boolean
  /** the bead that just lit, which glows for a moment (-1 for none) */
  newest: number
  reduced: boolean
}
export function paintPath(ctx: CanvasRenderingContext2D, L: Layout, v: PathView) {
  const u = L.ui, { x0, x1, y } = L.path, row = 26 + 2 * u
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
  ctx.font = `700 ${px(15 * u)}px ${PIXEL}`; ctx.fillStyle = GOLD
  const lvl = `LEVEL ${v.level}`; ctx.fillText(lvl, x0, row)
  const lw = ctx.measureText(lvl).width
  ctx.font = `600 ${px(13 * u)}px ${SANS}`; ctx.fillStyle = MIST; ctx.fillText(v.shape.toUpperCase(), x0 + lw + 10 * u, row)
  ctx.textAlign = 'right'; ctx.font = `700 ${px(13 * u)}px ${PIXEL}`; ctx.fillStyle = TEXT; ctx.fillText(`${v.lit} / ${v.total}`, x1 + 6, row)
  // the beads, on a gentle wave up to the gate
  const n = Math.max(2, v.total), step = (x1 - x0) / (n - 1), bw = Math.max(5, Math.min(15, step - 3.5))
  for (let i = 0; i < v.total; i++) {
    const t = i / (n - 1), bx = x0 + i * step - bw / 2, by = y + Math.sin(t * Math.PI * 2.2) * 6 - t * 10, on = i < v.lit
    rr(ctx, bx + 1.5, by - 2, bw, 8, 2); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fill()
    if (on) {
      rr(ctx, bx - 3, by - 7, bw + 6, 13, 5); ctx.fillStyle = 'rgba(255,209,58,.14)'; ctx.fill()
      ctx.save(); if (i === v.newest && !v.reduced) shade(ctx, '#ffd13a', 18)
      rr(ctx, bx, by - 4, bw, 7, 2); ctx.fillStyle = '#d9a443'; ctx.fill(); ctx.restore()
      ctx.fillStyle = '#ffe9a6'; ctx.fillRect(bx + 1.5, by - 3.5, bw - 3, 2)
    } else { rr(ctx, bx, by - 4, bw, 7, 2); ctx.fillStyle = '#2c2436'; ctx.fill() }
  }
  // the Eclipse Gate: open once the board is clear
  const gx = L.path.gate, gy = 52, open = v.open
  ctx.save(); shade(ctx, open ? '#ffd13a' : VIOLET, open ? 20 : 10)
  ctx.strokeStyle = open ? '#ffd13a' : '#9b6bff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(gx, gy - 22, 11, 0, TAU); ctx.stroke(); ctx.restore()
  ctx.fillStyle = open ? '#fff1c2' : '#05040b'; ctx.beginPath(); ctx.arc(gx, gy - 22, 9.5, 0, TAU); ctx.fill()
  ctx.strokeStyle = open ? '#ffd13a' : '#8a7a66'; ctx.lineWidth = 4; ctx.lineCap = 'butt'
  ctx.beginPath(); ctx.moveTo(gx - 12, gy + 14); ctx.lineTo(gx - 12, gy + 2); ctx.arc(gx, gy + 2, 12, Math.PI, 0); ctx.lineTo(gx + 12, gy + 14); ctx.stroke()
  if (open) { ctx.fillStyle = 'rgba(255,224,138,.6)'; ctx.fillRect(gx - 8, gy + 2, 16, 12) }
  // the clock: this level's time
  ctx.textAlign = 'right'; ctx.font = `600 ${px(12 * u)}px ${SANS}`; ctx.fillStyle = MIST; ctx.fillText('TIME', L.path.clock, 22 + 2 * u)
  ctx.font = `700 ${px(20 * u)}px ${PIXEL}`; ctx.fillStyle = CYAN; ctx.fillText(v.time, L.path.clock, 58 + 4 * u)
  ctx.textAlign = 'left'
}

export const clock = (ms: number) => {
  const t = Math.floor(ms / 100), m = Math.floor(t / 600), s = Math.floor(t / 10) % 60
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`
}

/** A card: dark glass with a gold edge and a soft shadow. */
function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, edge = GOLD) {
  ctx.save(); shade(ctx, 'rgba(0,0,0,.8)', 30)
  rr(ctx, x, y, w, h, r)
  const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, 'rgba(30,21,44,.97)'); g.addColorStop(1, 'rgba(10,7,17,.97)')
  ctx.fillStyle = g; ctx.fill(); ctx.restore()
  rr(ctx, x + 1, y + 1, w - 2, h - 2, r - 1); ctx.strokeStyle = alpha(edge, .85); ctx.lineWidth = 2; ctx.stroke()
  rr(ctx, x + 6.5, y + 6.5, w - 13, h - 13, Math.max(2, r - 6)); ctx.strokeStyle = alpha(edge, .2); ctx.lineWidth = 1; ctx.stroke()
}
function divider(ctx: CanvasRenderingContext2D, cx: number, y: number, w: number) {
  const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0)
  g.addColorStop(0, 'rgba(246,206,118,0)'); g.addColorStop(.5, 'rgba(246,206,118,.45)'); g.addColorStop(1, 'rgba(246,206,118,0)')
  ctx.fillStyle = g; ctx.fillRect(cx - w / 2, y, w, 1)
}

/** Paused or hidden: the board and the tray are covered, so a pause never buys thinking time. */
export function paintPaused(ctx: CanvasRenderingContext2D, L: Layout) {
  const u = L.ui, cy = L.id === 'wide' ? L.mid : L.H * .5
  ctx.fillStyle = 'rgba(5,3,10,.97)'; ctx.fillRect(0, L.strip, L.W, L.H - L.strip)
  ctx.save(); ctx.globalAlpha = .5; shade(ctx, GOLD, 16); infinity(ctx, L.W / 2, cy - 36 * u, 62 * u, GOLD); ctx.restore()
  centred(ctx, 'PAUSED', L.W / 2, cy + 54 * u, GOLD, `700 ${px(34 * u)}px ${PIXEL}`)
  centred(ctx, 'The relics wait for you. Press P or Resume.', L.W / 2, cy + 94 * u, TEXT, fit(ctx, 'The relics wait for you. Press P or Resume.', L.W - 40, 500, 17 * u, SANS))
}

/** One space left and no free twin for the tray: only undo or a shuffle can save the run. Shown beside the tray. */
export function paintStuck(ctx: CanvasRenderingContext2D, L: Layout, escape: boolean, time: number, reduced: boolean) {
  const u = L.ui, w = L.id === 'wide' ? 196 : 164, h = 84 * u, { x, y } = L.chain, top = y - h / 2
  ctx.save(); ctx.globalAlpha = reduced ? 1 : .85 + .15 * Math.sin(time * 6)
  rr(ctx, x - w / 2, top, w, h, 12 * u); ctx.fillStyle = 'rgba(20,8,6,.92)'; ctx.fill()
  shade(ctx, EMBER, 12); ctx.strokeStyle = EMBER; ctx.lineWidth = 2; ctx.stroke(); ctx.restore()
  centred(ctx, 'NO FREE TWIN', x, top + 24 * u, EMBER, fit(ctx, 'NO FREE TWIN', w - 16, 700, 13 * u, PIXEL))
  const [a, b] = escape ? ['Undo or shuffle', 'to get out.'] : ['The next relic', 'fills the tray.']
  centred(ctx, a, x, top + 50 * u, TEXT, fit(ctx, a, w - 16, 600, 15 * u, SANS))
  centred(ctx, b, x, top + 70 * u, TEXT, fit(ctx, b, w - 16, 600, 15 * u, SANS))
}

/* ---------- between levels ---------- */
export interface LevelBanner { level: number; shape: string; note: string }
/** A level begins: its number, its board's name and what is new, across the board while it is dealt. */
export function paintLevelBanner(ctx: CanvasRenderingContext2D, L: Layout, b: LevelBanner, fade: number) {
  if (fade <= 0) return
  const u = L.ui, a = boardArea(L), cx = a.x + a.w / 2, cy = a.y + a.h * .46, h = 158 * u
  ctx.save(); ctx.globalAlpha = clamp01(fade)
  const band = ctx.createLinearGradient(a.x, 0, a.x + a.w, 0)
  band.addColorStop(0, 'rgba(6,4,12,0)'); band.addColorStop(.16, 'rgba(6,4,12,.94)'); band.addColorStop(.84, 'rgba(6,4,12,.94)'); band.addColorStop(1, 'rgba(6,4,12,0)')
  ctx.fillStyle = band; ctx.fillRect(a.x, cy - h / 2, a.w, h)
  divider(ctx, cx, cy - h / 2, a.w * .9); divider(ctx, cx, cy + h / 2 - 1, a.w * .9)
  ctx.save(); shade(ctx, 'rgba(255,209,58,.65)', 20); centred(ctx, `LEVEL ${b.level}`, cx, cy - 10 * u, GOLD, `700 ${px(46 * u)}px ${PIXEL}`); ctx.restore()
  centred(ctx, b.shape.toUpperCase(), cx, cy + 22 * u, LILAC, `700 ${px(15 * u)}px ${PIXEL}`)
  centred(ctx, b.note, cx, cy + 54 * u, TEXT, fit(ctx, b.note, a.w - 48, 500, 17 * u, SANS))
  ctx.restore()
}

export interface CardArt { reaper?: HTMLImageElement | null; portrait?: HTMLImageElement | null }
export interface LevelCard {
  level: number
  /** the level's points: pairs, chains, level bonus, speed bonus, and help (as a negative number) */
  rows: readonly { label: string; value: number }[]
  total: number
  /** the run's score so far */
  run: number
  next: LevelBanner
  /** the level ended on the two Infinity stones: the hidden relic */
  secret: boolean
}
/** How long the level card shows before a tap moves on, in seconds. */
export const CARD_READY = .9

/** The art at the top of a card: the founder's mother's portrait for the hidden relic, else the little reaper. */
function cardArt(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, art: CardArt, secret: boolean, glow: number) {
  ctx.save(); shade(ctx, secret ? ROSE : '#ffd13a', 26 * glow)
  ctx.beginPath(); ctx.arc(cx, cy, r + 5, 0, TAU); ctx.fillStyle = '#0b0812'; ctx.fill()
  ctx.strokeStyle = secret ? '#ffd13a' : alpha(GOLD, .9); ctx.lineWidth = 3; ctx.stroke(); ctx.restore()
  const img = secret ? art.portrait : art.reaper
  if (ready(img)) {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.clip()
    if (!secret) { const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r); g.addColorStop(0, 'rgba(255,241,194,.55)'); g.addColorStop(1, 'rgba(120,70,200,.25)'); ctx.fillStyle = g; ctx.fill() }
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
    const k = secret ? 1.02 : .92
    ctx.drawImage(img, cx - r * k, cy - r * k, 2 * r * k, 2 * r * k); ctx.restore()
  } else if (secret) {
    // drawn stand-in while the portrait loads: a heart with the infinity mark
    const heart = ['.aa.aa.', 'aaaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'], k = r / 4.6
    heart.forEach((row, j) => [...row].forEach((ch, i) => { if (ch === 'a') { ctx.fillStyle = '#ff6aa8'; ctx.fillRect(cx - 3.5 * k + i * k, cy - 3.6 * k + j * k, k, k) } }))
  } else { ctx.save(); shade(ctx, GREEN, 10); infinity(ctx, cx, cy, r * .55, GREEN); ctx.restore() }
}

/** A level is clear: its points add up row by row, then the next level waits for a tap. */
export function paintLevelCard(ctx: CanvasRenderingContext2D, L: Layout, c: LevelCard, t: number, art: CardArt, opts: { reduced: boolean; time: number }) {
  const area = cardArea(L), reduced = opts.reduced
  const artR = c.secret ? 74 : 54
  // the card's height in units of u: art half, title, the hidden relic's lines, rows, totals, next level, button
  const need = artR + 42 + (c.secret ? 60 : 0) + 20 + c.rows.length * 28 + 18 + 2 * 32 + 38 + 26 + 88
  const u = Math.min(L.ui, (area.h - 28) / (need + artR + 6))
  const cw = Math.min(area.w - 28, 500 * u), ch = need * u, cx = area.x + area.w / 2
  const top = area.y + (area.h - ch - (artR + 6) * u) / 2 + (artR + 6) * u
  const appear = reduced ? 1 : easeOut(t / .3)
  // the lake dims behind the card
  ctx.fillStyle = `rgba(5,3,10,${.55 * appear})`; ctx.fillRect(area.x, area.y, area.w, area.h)
  ctx.save(); ctx.globalAlpha = appear
  if (!reduced) { const z = .95 + .05 * appear; ctx.translate(cx, top + ch / 2); ctx.scale(z, z); ctx.translate(-cx, -(top + ch / 2)) }
  card(ctx, cx - cw / 2, top, cw, ch, 18 * u, c.secret ? ROSE : GOLD)
  cardArt(ctx, cx, top, artR * u, art, c.secret, reduced ? 1 : .8 + .2 * Math.sin(opts.time * 2.4))
  let y = top + (artR + 42) * u
  ctx.save(); shade(ctx, 'rgba(141,255,106,.6)', 16)
  centred(ctx, `LEVEL ${c.level} COMPLETE`, cx, y, GREEN, fit(ctx, `LEVEL ${c.level} COMPLETE`, cw - 40 * u, 700, 26 * u, PIXEL)); ctx.restore()
  if (c.secret) {
    y += 27 * u; centred(ctx, 'THE HIDDEN RELIC', cx, y, ROSE, `700 ${px(14 * u)}px ${PIXEL}`)
    y += 31 * u; centred(ctx, SECRET.line, cx, y, '#ffd6ec', fit(ctx, SECRET.line, cw - 40 * u, 600, 19 * u, SANS))
  }
  y += 20 * u; divider(ctx, cx, y, cw - 48 * u)
  const left = cx - cw / 2 + 34 * u, right = cx + cw / 2 - 34 * u
  const line = (label: string, value: string, y: number, color: string, labelColor: string, size: number) => {
    ctx.textAlign = 'left'; ctx.font = `600 ${px(size * u)}px ${SANS}`; ctx.fillStyle = labelColor; ctx.fillText(label, left, y)
    ctx.textAlign = 'right'; ctx.font = `700 ${px((size - 1) * u)}px ${PIXEL}`; ctx.fillStyle = color; ctx.fillText(value, right, y); ctx.textAlign = 'left'
  }
  const at = (i: number) => .3 + i * .12, count = (i: number) => reduced ? 1 : easeOut((t - at(i)) / .45)
  c.rows.forEach((r, i) => {
    y += 28 * u
    ctx.save(); ctx.globalAlpha *= reduced ? 1 : clamp01((t - at(i)) / .18)
    const v = Math.round(Math.abs(r.value) * count(i))
    line(r.label, r.value < 0 && v > 0 ? `−${fmt(v)}` : fmt(v), y, r.value < 0 && v > 0 ? EMBER : TEXT, MIST, 16)
    ctx.restore()
  })
  y += 18 * u; divider(ctx, cx, y, cw - 48 * u)
  const k = c.rows.length
  ctx.save(); ctx.globalAlpha *= reduced ? 1 : clamp01((t - at(k)) / .18)
  y += 32 * u; line('Level total', fmt(c.total * count(k)), y, GREEN, GREEN, 18)
  y += 32 * u; line('Run score', fmt(c.run - c.total + c.total * count(k)), y, GOLD, GOLD, 18)
  ctx.restore()
  // the next level
  y += 38 * u; centred(ctx, `NEXT · LEVEL ${c.next.level} · ${c.next.shape.toUpperCase()}`, cx, y, LILAC, fit(ctx, `NEXT · LEVEL ${c.next.level} · ${c.next.shape.toUpperCase()}`, cw - 40 * u, 700, 13 * u, PIXEL))
  y += 26 * u; centred(ctx, c.next.note, cx, y, MIST, fit(ctx, c.next.note, cw - 40 * u, 500, 15 * u, SANS))
  // the way on
  const go = clamp01((t - CARD_READY) / .25), bw = 210 * u, bh = 44 * u, by = y + 18 * u
  if (go > 0) {
    ctx.save(); ctx.globalAlpha *= go
    const pulse = reduced ? 1 : .7 + .3 * Math.sin(opts.time * 4)
    rr(ctx, cx - bw / 2, by, bw, bh, bh / 2)
    const fill = ctx.createLinearGradient(0, by, 0, by + bh); fill.addColorStop(0, '#2e6e1f'); fill.addColorStop(1, '#173d10')
    ctx.fillStyle = fill; ctx.fill()
    shade(ctx, GREEN, 14 * pulse); ctx.strokeStyle = GREEN; ctx.lineWidth = 2; ctx.stroke(); ctx.shadowBlur = 0
    centred(ctx, 'CONTINUE', cx, by + bh / 2 + 6 * u, '#eaffdf', `700 ${px(17 * u)}px ${PIXEL}`)
    ctx.restore()
  }
  ctx.restore()
}

export interface EndCard { ending: 'full' | 'stuck'; level: number; cleared: number; total: number; secret: boolean }
/** The run ends: the board dims under a card with how far the climb went. It sits in the 4:3 band the share card keeps. */
export function paintEnd(ctx: CanvasRenderingContext2D, L: Layout, e: EndCard, art: CardArt, t: number, opts: { reduced: boolean; time: number }) {
  const a = boardArea(L), appear = opts.reduced ? 1 : easeOut(t / .35)
  ctx.fillStyle = `rgba(6,4,12,${.8 * appear})`; ctx.fillRect(a.x, a.y, a.w, a.h)
  const u = L.ui, pr = e.secret ? 46 : 0
  const need = (e.secret ? 2 * pr + 48 : 0) + 58 + 32 + 78 + 30
  const cw = Math.min(a.w - 36, 500 * u), ch = need * u, cx = a.x + a.w / 2, top = L.mid - ch / 2
  ctx.save(); ctx.globalAlpha = appear
  if (!opts.reduced) { const z = .94 + .06 * appear; ctx.translate(cx, L.mid); ctx.scale(z, z); ctx.translate(-cx, -L.mid) }
  const tone = e.ending === 'full' ? EMBER : LILAC
  card(ctx, cx - cw / 2, top, cw, ch, 18 * u, tone)
  let y = top
  if (e.secret) {
    cardArt(ctx, cx, top + (pr + 26) * u, pr * u, art, true, 1)
    y += (2 * pr + 48) * u; centred(ctx, 'THE HIDDEN RELIC WAS FOUND', cx, y - 4 * u, ROSE, fit(ctx, 'THE HIDDEN RELIC WAS FOUND', cw - 40 * u, 700, 13 * u, PIXEL))
  }
  const title = e.ending === 'full' ? 'THE TRAY IS FULL' : 'NO MOVES LEFT'
  y += 58 * u
  ctx.save(); shade(ctx, tone, 14); centred(ctx, title, cx, y, tone, fit(ctx, title, cw - 40 * u, 700, 30 * u, PIXEL)); ctx.restore()
  const sub = `LEVEL ${e.level} REACHED · ${e.cleared} CLEARED`
  y += 32 * u; centred(ctx, sub, cx, y, GOLD, fit(ctx, sub, cw - 40 * u, 700, 14 * u, PIXEL))
  y += 66 * u
  ctx.save(); shade(ctx, 'rgba(255,255,255,.35)', 12); centred(ctx, fmt(e.total), cx, y, TEXT, `700 ${px(46 * u)}px ${PIXEL}`); ctx.restore()
  ctx.restore()
}

/** The hidden relic. It shows when a level's last pair is the two Infinity stones: the level card opens on a
    portrait. The founder's dedication to their mother, word for word: the card has room for one line of it, and
    the Arcade page shows all of it under the game screen. */
export const SECRET = {
  title: 'The hidden relic',
  heading: '💚 Dedicated to My Mother',
  paragraphs: [
    'Before I ever built a world of my own, you helped shape mine.',
    'Thank you for believing in me, encouraging my imagination, and being part of this journey. A piece of your creativity will forever live within the COZMC universe.',
    'Every time someone plays this game, a little piece of you shines among the stars.',
    'I love you, Mom. This one’s for you.',
    'Across every universe, in every lifetime. ♾️',
  ],
  /** the line the level card and the results card show */
  line: 'I love you, Mom. This one’s for you.',
}

/* ---------- the cabinet cover, drawn in the wide layout (the illustrated cover image sits on top when it loads) ---------- */
export function paintCover(ctx: CanvasRenderingContext2D) {
  const L = LAYOUTS.wide, cx = L.W / 2, { w, h } = stoneSize(L)
  paintBackdrop(ctx, L, null)
  ctx.save(); shade(ctx, 'rgba(255,209,58,.5)', 18); centred(ctx, 'REAPER RELICS', cx, 168, GOLD, `700 52px ${PIXEL}`); ctx.restore()
  centred(ctx, 'THE ECLIPSE GATE', cx, 206, VIOLET, `700 22px ${PIXEL}`)
  // a short row of stones under the pair
  for (const [i, face] of [[0, 7], [1, 5], [2, 10], [3, 6]] as const) relicStone(ctx, cx - 200 + i * 100, 470, w, h, face, 'open')
  // the two Infinity stones meeting over a dotted figure-eight of stardust
  ctx.save(); ctx.fillStyle = GOLD
  for (let i = 0; i < 64; i++) { const t = i / 64 * TAU, d = 1 + Math.sin(t) ** 2; ctx.globalAlpha = .4 + .6 * (i % 2); ctx.fillRect(cx + 150 * Math.cos(t) / d - 1.5, 330 + 70 * Math.sin(t) * Math.cos(t) / d - 1.5, 3, 3) }
  ctx.restore()
  relicStone(ctx, cx - 128, 280, w, h, INFINITY, 'glow')
  relicStone(ctx, cx + 39, 280, w, h, INFINITY, 'glow')
  centred(ctx, 'COZMC ARCADE', cx, 650, MIST, `700 18px ${PIXEL}`)
}
