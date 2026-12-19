/* Reaper Relics: drawing. Carved relic stones on the eclipse lake, the relic tray, the 24-stone path to the
   Eclipse Gate, and the win frame. Two layouts: wide (4:3, for computers and anything held sideways) with the tray
   beside the board, and tall (3:4, for phones held upright) with the tray above a board of bigger stones. Plain
   canvas code with no image loading here (the cabinet loads the pictures in the browser), so the registry stays
   importable in Node. */
import { SPRITES } from './space'
import { TIERS } from '../../lib/tiers'
import { ARCADE_ROWS, COZMLING_ROWS, FLAME, FLAME_PAL } from '../../lib/pixelIcons'
import { infinity } from './stardustRunArt'
import { PAIRS, SLOTS, TRAY, blockReason, type Slot } from './reapersRelicsEngine'

export const GOLD = '#f6ce76', GREEN = '#8dff6a', CYAN = '#59e6ff', VIOLET = '#b06bff', TEXT = '#f1efe6', MIST = '#a3a199', EMBER = '#ff8a3d', ROSE = '#ffb3d9'
const PIXEL = 'Silkscreen, Consolas, monospace', SANS = 'Saira, system-ui, sans-serif'

/* ---------- the two layouts ---------- */
export interface Box { x: number; y: number; w: number; h: number }
export interface Layout {
  id: 'wide' | 'tall'
  W: number; H: number
  /** board stones: the top face, how far each layer sits up and to the left, and where layer 0's corner is */
  tw: number; th: number; lift: number; bx: number; by: number
  /** tray stones are drawn at k × the board's size: the first one's corner, and the step to the next */
  tray: { x: number; y: number; dx: number; dy: number; k: number }
  /** the stone plinth around the tray's four spaces */
  panel: Box
  /** the dark strip along the top: the relic path, the Eclipse Gate and the clock */
  strip: number
  path: { x0: number; x1: number; y: number; gate: number; clock: number }
  /** the chain meter's centre */
  chain: { x: number; y: number }
  /** the middle of the 4:3 band the share card keeps (the whole frame when the layout is 4:3) */
  mid: number
}
export const LAYOUTS: Readonly<Record<'wide' | 'tall', Layout>> = {
  wide: {
    id: 'wide', W: 960, H: 720, tw: 92, th: 100, lift: 9, bx: 76, by: 96,
    tray: { x: 778, y: 152, dx: 0, dy: 102, k: .8 }, panel: { x: 730, y: 128, w: 170, h: 432 },
    strip: 84, path: { x0: 34, x1: 610, y: 56, gate: 668, clock: 928 }, chain: { x: 815, y: 628 }, mid: 360,
  },
  tall: {
    id: 'tall', W: 720, H: 940, tw: 106, th: 115, lift: 10, bx: 36, by: 230,
    tray: { x: 110, y: 104, dx: 107, dy: 0, k: .84 }, panel: { x: 92, y: 86, w: 446, h: 130 },
    strip: 84, path: { x0: 32, x1: 500, y: 56, gate: 548, clock: 696 }, chain: { x: 624, y: 150 }, mid: 470,
  },
}
/** The layout a canvas of this size uses: tall when it stands upright. */
export const layoutOf = (width: number, height: number): Layout => (width < height ? LAYOUTS.tall : LAYOUTS.wide)

/** The stone's trim follows the player's tier skin. */
export const RIMS: Record<string, string> = { classic: '#c29c58', comet: '#7fb8d0', moon: '#d6e8ff', planet: '#6fffe0', star: '#ffe49b', blackhole: '#cf91ff' }
const rimOf = (skin: string) => RIMS[skin] ?? RIMS.classic

/* ---------- the twelve faces: COZMC's own arcade art ---------- */
export interface Face { id: string; name: string; rows?: readonly string[]; pal?: Record<string, string> }
const tierFace = (id: string, name: string): Face => {
  const t = TIERS.find(x => x.id === id)!
  return { id, name, rows: t.art, pal: { a: t.palette[0], b: t.palette[1], c: t.palette[2] } }
}
/** Face index → art. The index is what the engine deals; it never depends on colour, skin or images. */
export const FACES: readonly Face[] = [
  { id: 'ufo', name: 'UFO', rows: SPRITES.ufo.rows, pal: SPRITES.ufo.pal },
  { id: 'alien', name: 'Alien', rows: SPRITES.alien.rows, pal: SPRITES.alien.pal },
  { id: 'probe', name: 'Probe', rows: SPRITES.probe.rows, pal: SPRITES.probe.pal },
  { id: 'octo', name: 'Octo', rows: SPRITES.octo.rows, pal: SPRITES.octo.pal },
  tierFace('comet', 'Comet'), tierFace('moon', 'Moon'), tierFace('planet', 'Planet'), tierFace('star', 'Star'),
  { id: 'cozmling', name: 'Cozmling', rows: COZMLING_ROWS, pal: { a: TEXT } },
  { id: 'joystick', name: 'Joystick', rows: ARCADE_ROWS, pal: { a: '#ff8ad8' } },
  { id: 'bonfire', name: 'Bonfire', rows: FLAME, pal: FLAME_PAL },
  { id: 'infinity', name: 'Infinity' },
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

export function drawFace(ctx: CanvasRenderingContext2D, face: number, cx: number, cy: number, maxW: number, maxH: number) {
  const f = FACES[face], rows = trimmed[face]
  if (!rows || !f.pal) {
    ctx.save(); ctx.shadowColor = GREEN; ctx.shadowBlur = 8
    infinity(ctx, cx, cy, Math.min(maxW * .6, maxH * .9), GREEN); ctx.restore(); return
  }
  const w = rows[0].length, h = rows.length, k = Math.max(1, Math.floor(Math.min(maxW / w, maxH / h)))
  const ox = Math.round(cx - w * k / 2), oy = Math.round(cy - h * k / 2)
  rows.forEach((r, j) => [...r].forEach((ch, i) => { const c = f.pal![ch]; if (c) { ctx.fillStyle = c; ctx.fillRect(ox + i * k, oy + j * k, k, k) } }))
}

/* ---------- geometry ---------- */
export const tileBox = (L: Layout, s: Slot): Box => ({ x: L.bx + s.x * L.tw - s.z * L.lift, y: L.by + s.y * L.th - s.z * L.lift, w: L.tw, h: L.th })
/** Where a tray space's stone sits, at the tray's size. */
export const socketBox = (L: Layout, i: number): Box =>
  ({ x: L.tray.x + i * L.tray.dx, y: L.tray.y + i * L.tray.dy, w: Math.round(L.tw * L.tray.k), h: Math.round(L.th * L.tray.k) })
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
const thickness = (w: number) => Math.max(4, Math.round(w * .085))

/* ---------- the lake behind the board and the top strip (the tray is drawn with the stones) ---------- */
export function paintBackdrop(ctx: CanvasRenderingContext2D, L: Layout, lake?: HTMLImageElement | null) {
  const { W, H } = L
  if (lake?.complete && lake.naturalWidth) {
    const k = Math.max(W / lake.naturalWidth, H / lake.naturalHeight), w = lake.naturalWidth * k, h = lake.naturalHeight * k
    ctx.drawImage(lake, (W - w) / 2, (H - h) / 2, w, h)
    ctx.fillStyle = 'rgba(6,4,13,.78)'; ctx.fillRect(0, 0, W, H)
  } else {
    // drawn fallback: night sky, an eclipse and a still lake, so play never waits on a picture
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0d0820'); sky.addColorStop(.55, '#120b26'); sky.addColorStop(1, '#05040b')
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
    let seed = 7
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 160; i++) { ctx.fillStyle = r() < .2 ? GOLD : '#d9d4ff'; ctx.globalAlpha = .25 + r() * .6; ctx.fillRect(Math.floor(r() * W), Math.floor(r() * H * .6), 2, 2) }
    ctx.globalAlpha = 1
    const ex = W * .75, ey = H * .24
    ctx.save(); ctx.shadowColor = VIOLET; ctx.shadowBlur = 30; ctx.strokeStyle = '#9b6bff'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.arc(ex, ey, 64, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    ctx.fillStyle = '#07050f'; ctx.beginPath(); ctx.arc(ex, ey, 62, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#0b0a1c'; ctx.fillRect(0, H * .65, W, H * .35)
    ctx.fillStyle = 'rgba(6,4,13,.45)'; ctx.fillRect(0, 0, W, H)
  }
  const strip = ctx.createLinearGradient(0, 0, 0, L.strip + 20); strip.addColorStop(0, 'rgba(4,3,9,.92)'); strip.addColorStop(1, 'rgba(4,3,9,0)')
  ctx.fillStyle = strip; ctx.fillRect(0, 0, W, L.strip + 20)
}

/** The tray: a dark stone plinth with four carved spaces. Left out of the win frame, where the run is over. */
export function paintTrayPanel(ctx: CanvasRenderingContext2D, L: Layout) {
  const p = L.panel
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.6)'; ctx.shadowBlur = 18
  const g = ctx.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h); g.addColorStop(0, '#231a31'); g.addColorStop(1, '#120d1c')
  ctx.fillStyle = g; ctx.fillRect(p.x, p.y, p.w, p.h); ctx.restore()
  ctx.strokeStyle = '#6d5a3a'; ctx.lineWidth = 2; ctx.strokeRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2)
  ctx.strokeStyle = 'rgba(246,206,118,.25)'; ctx.lineWidth = 1; ctx.strokeRect(p.x + 5.5, p.y + 5.5, p.w - 11, p.h - 11)
  for (let i = 0; i < TRAY; i++) {
    const b = socketBox(L, i), d = thickness(b.w)
    ctx.fillStyle = '#07050c'; ctx.fillRect(b.x - 3, b.y - 3, b.w + d + 6, b.h + d + 6)
    ctx.strokeStyle = 'rgba(176,107,255,.35)'; ctx.lineWidth = 1; ctx.strokeRect(b.x - 2.5, b.y - 2.5, b.w + d + 5, b.h + d + 5)
    ctx.save(); ctx.globalAlpha = .22; infinity(ctx, b.x + (b.w + d) / 2, b.y + (b.h + d) / 2, b.w * .22, GOLD); ctx.restore()
  }
  // the name on the plinth's top edge, like a carved legend
  ctx.font = `700 11px ${PIXEL}`; const label = 'RELIC TRAY', lw = ctx.measureText(label).width + 14
  ctx.fillStyle = '#120d1c'; ctx.fillRect(p.x + p.w / 2 - lw / 2, p.y - 7, lw, 14)
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = GOLD; ctx.fillText(label, p.x + p.w / 2, p.y + 1)
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'
}

/* ---------- a stone ---------- */
function grain(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, id: number) {
  let q = 1013 + id * 7919
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647
  const n = Math.round(190 * w * h / (88 * 96))
  for (let i = 0; i < n; i++) { ctx.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.14)'; ctx.fillRect(x + Math.floor(r() * w / 2) * 2, y + Math.floor(r() * h / 2) * 2, 2, 2) }
  if (r() < .45) for (let i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(127,155,63,.6)'; ctx.fillRect(x + Math.floor(r() * 9) * 2, y + h - 3 - Math.floor(r() * 5) * 2, 2, 2) }
}

export type Look = 'open' | 'blocked' | 'glow' | 'back'
/** One relic stone, any size, with its top-left corner at x, y. */
export function relicStone(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, id: number, face: number, look: Look, skin = 'classic') {
  const rim = rimOf(skin), dim = look === 'blocked', d = thickness(w)
  // a short shadow on the layer below
  ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fillRect(x + d + 3, y + d + 4, w, h)
  // violet stone sides
  ctx.fillStyle = dim ? '#1f1730' : '#2b1f40'
  ctx.beginPath(); ctx.moveTo(x + w, y); ctx.lineTo(x + w + d, y + d); ctx.lineTo(x + w + d, y + h + d); ctx.lineTo(x + w, y + h); ctx.fill()
  ctx.fillStyle = dim ? '#160f22' : '#1d142c'
  ctx.beginPath(); ctx.moveTo(x, y + h); ctx.lineTo(x + d, y + h + d); ctx.lineTo(x + w + d, y + h + d); ctx.lineTo(x + w, y + h); ctx.fill()
  if (look === 'glow') { ctx.save(); ctx.shadowColor = GREEN; ctx.shadowBlur = 22; ctx.fillStyle = '#000'; ctx.fillRect(x, y, w, h); ctx.restore() }
  // the carved top
  const g = ctx.createLinearGradient(x, y, x + w, y + h)
  if (dim) { g.addColorStop(0, '#3a3240'); g.addColorStop(1, '#221c29') } else { g.addColorStop(0, '#6c5f6b'); g.addColorStop(1, '#3b3141') }
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h)
  grain(ctx, x, y, w, h, id)
  ctx.fillStyle = dim ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.16)'; ctx.fillRect(x + 2, y + 2, w - 4, 2)   // blocked stones look recessed
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + h - 4, w - 4, 2)
  ctx.strokeStyle = dim ? 'rgba(0,0,0,.5)' : rim; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2)
  // the inset face
  const mx = Math.round(w * .1), my = Math.round(h * .094)
  const ix = x + mx, iy = y + my, iw = w - mx * 2, ih = h - Math.round(h * .25)
  ctx.fillStyle = dim ? '#09070e' : '#0c0a13'; ctx.fillRect(ix, iy, iw, ih)
  ctx.strokeStyle = dim ? 'rgba(255,255,255,.06)' : rim + '66'; ctx.lineWidth = 1; ctx.strokeRect(ix + .5, iy + .5, iw - 1, ih - 1)
  if (look === 'back') {
    ctx.save(); ctx.globalAlpha = .55; infinity(ctx, ix + iw / 2, iy + ih / 2, iw * .37, rim); ctx.restore()
  } else {
    ctx.save(); if (dim) ctx.globalAlpha = .4
    drawFace(ctx, face, ix + iw / 2, iy + ih / 2, iw - 8, ih - 10); ctx.restore()
  }
  // a small infinity rune carved under every face
  ctx.save(); ctx.globalAlpha = dim ? .25 : .8; infinity(ctx, x + w / 2, y + h - h * .085, w * .057, rim); ctx.restore()
}

function corners(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string, len: number, inset: number) {
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.lineCap = 'square'
  for (const [cx, cy, sx, sy] of [[x + inset, y + inset, 1, 1], [x + w - inset, y + inset, -1, 1], [x + inset, y + h - inset, 1, -1], [x + w - inset, y + h - inset, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(cx, cy + sy * len); ctx.lineTo(cx, cy); ctx.lineTo(cx + sx * len, cy); ctx.stroke()
  }
}

export interface BoardView {
  faces: readonly number[]
  present: readonly boolean[]
  /** hinted stones on the board, and the tray space a hint points at (-1 for none) */
  hint: readonly number[] | null
  hintSocket: number
  /** the keyboard cursor's stone, or -1 */
  focus: number
  /** false before a run: stones face down, so nobody studies the Daily board for free */
  showFaces: boolean
  skin: string
}

/** The board's stones. Drawn into a cache whenever the board changes, not every frame. */
export function paintStones(ctx: CanvasRenderingContext2D, L: Layout, v: BoardView) {
  for (const s of SLOTS) {
    if (!v.present[s.id]) continue
    const look: Look = !v.showFaces ? 'back' : blockReason(v.present, s.id) ? 'blocked' : 'open'
    const b = tileBox(L, s)
    relicStone(ctx, b.x, b.y, b.w, b.h, s.id, v.faces[s.id], look, v.skin)
  }
}

/** Marks drawn over the board every frame: hint corners (on the board and the tray) and the keyboard cursor. */
export function paintMarks(ctx: CanvasRenderingContext2D, L: Layout, v: BoardView, time: number, reduced: boolean) {
  if (!v.showFaces) return
  const glow = reduced ? 6 : 6 + 6 * Math.sin(time * 5)
  const marked = [...(v.hint ?? []).filter(id => v.present[id]).map(id => tileBox(L, SLOTS[id])), ...(v.hintSocket >= 0 ? [socketBox(L, v.hintSocket)] : [])]
  for (const b of marked) { ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = glow; corners(ctx, b.x, b.y, b.w, b.h, CYAN, Math.round(b.w * .18), 4); ctx.restore() }
  if (v.focus >= 0 && v.present[v.focus]) {
    const b = tileBox(L, SLOTS[v.focus])
    ctx.save(); ctx.strokeStyle = TEXT; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(b.x - 3.5, b.y - 3.5, b.w + 7, b.h + 7); ctx.restore()
  }
}

/** A blocked tap: an ember outline on the stone, and on what holds it (the stone on top, or both neighbours). */
export function paintBlocked(ctx: CanvasRenderingContext2D, L: Layout, ids: readonly number[], progress: number) {
  ctx.save(); ctx.globalAlpha = 1 - progress; ctx.strokeStyle = EMBER; ctx.lineWidth = 3
  for (const id of ids) { const b = tileBox(L, SLOTS[id]); ctx.strokeRect(b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3) }
  ctx.restore()
}

/** The tray's warning: with one space left its last space glows ember, and pulses when no free stone can clear. */
export function paintTrayWarning(ctx: CanvasRenderingContext2D, L: Layout, used: number, stuck: boolean, time: number, reduced: boolean) {
  if (used < TRAY - 1) return
  const b = socketBox(L, Math.min(used, TRAY - 1)), d = thickness(b.w)
  const pulse = reduced ? 1 : stuck ? .55 + .45 * Math.sin(time * 9) : .75 + .25 * Math.sin(time * 4)
  ctx.save(); ctx.globalAlpha = pulse; ctx.shadowColor = EMBER; ctx.shadowBlur = 16; ctx.strokeStyle = EMBER; ctx.lineWidth = 3
  ctx.strokeRect(b.x - 4.5, b.y - 4.5, b.w + d + 9, b.h + d + 9); ctx.restore()
}

/* ---------- motion: sparks and floating points ---------- */
export interface Spark { x: number; y: number; vx: number; vy: number; t: number; life: number; color: string; size: number }
export function paintSparks(ctx: CanvasRenderingContext2D, sparks: readonly Spark[]) {
  for (const p of sparks) { ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size) }
  ctx.globalAlpha = 1
}
export interface Pop { x: number; y: number; t: number; text: string; color: string; size: number }
/** Points and chain calls that float up from the tray and fade (they stay put with reduced motion). */
export function paintPops(ctx: CanvasRenderingContext2D, pops: readonly Pop[], reduced: boolean) {
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  for (const p of pops) {
    const u = Math.min(1, p.t)
    ctx.globalAlpha = u < .7 ? 1 : Math.max(0, 1 - (u - .7) / .3)
    ctx.font = `700 ${p.size}px ${PIXEL}`; ctx.lineWidth = 4; ctx.strokeStyle = '#07050f'
    const y = p.y - (reduced ? 0 : 38 * Math.sqrt(u))
    ctx.strokeText(p.text, p.x, y); ctx.fillStyle = p.color; ctx.fillText(p.text, p.x, y)
  }
  ctx.globalAlpha = 1; ctx.textAlign = 'left'
}

/** The chain meter: how long the current chain is, and how much time is left to carry it on. */
export function paintChain(ctx: CanvasRenderingContext2D, L: Layout, chain: number, left: number, pulse = 0) {
  if (chain < 2 || left <= 0) return
  const { x, y } = L.chain
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  ctx.font = `700 12px ${PIXEL}`; ctx.fillStyle = MIST; ctx.fillText('CHAIN', x, y - 22)
  ctx.save(); ctx.translate(x, y); ctx.scale(1 + pulse * .45, 1 + pulse * .45)
  ctx.shadowColor = GREEN; ctx.shadowBlur = 12 + pulse * 18; ctx.font = `700 30px ${PIXEL}`; ctx.fillStyle = GREEN; ctx.fillText(`×${chain}`, 0, 10); ctx.restore()
  ctx.fillStyle = '#1b1426'; ctx.fillRect(x - 56, y + 20, 112, 7)
  ctx.fillStyle = left < .3 ? EMBER : GOLD; ctx.fillRect(x - 56, y + 20, Math.round(112 * Math.min(1, left)), 7)
  ctx.textAlign = 'left'
}

/* ---------- the relic path: one stone lights per pair ---------- */
const pathPoint = (L: Layout, i: number) => {
  const u = i / (PAIRS - 1)
  return { x: L.path.x0 + u * (L.path.x1 - L.path.x0), y: L.path.y + Math.sin(u * Math.PI * 2.2) * 7 - u * 12 }
}

export function paintPath(ctx: CanvasRenderingContext2D, L: Layout, lit: number, opts: { time: string; open: boolean; newest?: number; reduced?: boolean }) {
  ctx.font = `700 12px ${PIXEL}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = MIST
  ctx.fillText('RELIC PATH', L.path.x0 - 2, 24)
  ctx.fillStyle = GOLD; ctx.fillText(`${lit} / ${PAIRS}`, L.path.x0 + 106, 24)
  for (let i = 0; i < PAIRS; i++) {
    const { x, y } = pathPoint(L, i), on = i < lit
    ctx.fillStyle = '#0d0a14'; ctx.fillRect(x - 6, y - 1, 15, 8)
    ctx.fillStyle = on ? '#d9a443' : '#2f2737'; ctx.fillRect(x - 8, y - 4, 15, 7)
    if (on) {
      ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = i === opts.newest && !opts.reduced ? 18 : 8
      ctx.fillStyle = '#ffe08a'; ctx.fillRect(x - 8, y - 4, 15, 2); ctx.restore()
    }
  }
  // the Eclipse Gate
  const gx = L.path.gate, gy = 50, open = opts.open
  ctx.save(); ctx.shadowColor = open ? '#ffd13a' : VIOLET; ctx.shadowBlur = open ? 20 : 10
  ctx.strokeStyle = open ? '#ffd13a' : '#9b6bff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(gx, gy - 22, 11, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  ctx.fillStyle = open ? '#fff1c2' : '#05040b'; ctx.beginPath(); ctx.arc(gx, gy - 22, 9.5, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = open ? '#ffd13a' : '#8a7a66'; ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(gx - 12, gy + 14); ctx.lineTo(gx - 12, gy + 2); ctx.arc(gx, gy + 2, 12, Math.PI, 0); ctx.lineTo(gx + 12, gy + 14); ctx.stroke()
  if (open) { ctx.fillStyle = 'rgba(255,224,138,.55)'; ctx.fillRect(gx - 8, gy + 2, 16, 12) }
  // the clock
  ctx.textAlign = 'right'; ctx.font = `600 12px ${SANS}`; ctx.fillStyle = MIST; ctx.fillText('TIME', L.path.clock, 24)
  ctx.font = `700 20px ${PIXEL}`; ctx.fillStyle = CYAN; ctx.fillText(opts.time, L.path.clock, 58)
  ctx.textAlign = 'left'
}

export const clock = (ms: number) => {
  const t = Math.floor(ms / 100), m = Math.floor(t / 600), s = Math.floor(t / 10) % 60
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`
}

function centred(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, color: string, font: string) {
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, x, y); ctx.textAlign = 'left'
}

/** Paused or hidden: the board and the tray are covered, so a pause never buys thinking time. */
export function paintPaused(ctx: CanvasRenderingContext2D, L: Layout) {
  ctx.fillStyle = '#07050f'; ctx.fillRect(0, L.strip, L.W, L.H - L.strip)
  ctx.save(); ctx.globalAlpha = .35; infinity(ctx, L.W / 2, L.mid - 30, 70, GOLD); ctx.restore()
  centred(ctx, 'PAUSED', L.W / 2, L.mid + 80, GOLD, `700 32px ${PIXEL}`)
  centred(ctx, 'The relics wait for you. Press P or Resume.', L.W / 2, L.mid + 120, TEXT, `500 17px ${SANS}`)
}

/** One space left and no free twin for the tray: only undo or a shuffle can save the run. */
export function paintStuck(ctx: CanvasRenderingContext2D, L: Layout, escape: boolean) {
  const w = Math.min(560, L.W - 60), x = (L.id === 'wide' ? L.bx + 282 : L.W / 2) - w / 2, y = L.id === 'wide' ? L.H - 70 : L.panel.y + L.panel.h + 2
  ctx.fillStyle = 'rgba(7,5,15,.88)'; ctx.fillRect(x, y, w, 56)
  ctx.strokeStyle = EMBER; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, 54)
  centred(ctx, escape ? 'No free twin for the tray. Undo or shuffle.' : 'No free twin for the tray. The next relic fills it.', x + w / 2, y + 35, TEXT, `600 18px ${SANS}`)
}

/** The board's part of the frame: everything but the strip and the tray. */
const boardArea = (L: Layout): Box => L.id === 'wide'
  ? { x: 0, y: L.strip, w: L.panel.x - 14, h: L.H - L.strip }
  : { x: 0, y: L.panel.y + L.panel.h + 8, w: L.W, h: L.H - L.panel.y - L.panel.h - 8 }

/** The run ends: the tray is full. The board dims under a card; the tray stays lit (drawn after this). */
export function paintLost(ctx: CanvasRenderingContext2D, L: Layout, pairs: number, total: number) {
  const a = boardArea(L)
  ctx.fillStyle = 'rgba(7,5,15,.8)'; ctx.fillRect(a.x, a.y, a.w, a.h)
  const cx = a.x + a.w / 2, cy = L.id === 'wide' ? L.mid : Math.max(L.mid, a.y + 150)
  ctx.fillStyle = 'rgba(12,8,20,.94)'; ctx.fillRect(cx - 230, cy - 76, 460, 186)
  ctx.strokeStyle = EMBER; ctx.lineWidth = 2; ctx.strokeRect(cx - 229, cy - 75, 458, 184)
  centred(ctx, 'THE TRAY IS FULL', cx, cy - 20, EMBER, `700 30px ${PIXEL}`)
  centred(ctx, `${pairs} OF ${PAIRS} PAIRS FOUND`, cx, cy + 18, GOLD, `700 15px ${PIXEL}`)
  centred(ctx, total.toLocaleString('en-US'), cx, cy + 84, TEXT, `700 44px ${PIXEL}`)
}

/* ---------- the win frame (also the share card's picture: it fits the middle 4:3 band) ---------- */
export interface VictoryArt { reaper?: HTMLImageElement | null; secret?: HTMLImageElement | null }
const ready = (img?: HTMLImageElement | null): img is HTMLImageElement => !!img?.complete && !!img.naturalWidth
export function paintVictory(ctx: CanvasRenderingContext2D, L: Layout, total: number, art: VictoryArt, opts: { secret: boolean; time: number; reduced: boolean }) {
  const glow = opts.reduced ? 1 : .85 + .15 * Math.sin(opts.time * 2.4)
  const cx = L.W / 2, cy = L.mid
  if (opts.secret) paintSecret(ctx, cx, cy, art, glow)
  else {
    // the gate stands open: a gold eclipse with light through it, and the little reaper in front
    ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 50 * glow; ctx.strokeStyle = '#ffd13a'; ctx.lineWidth = 6
    ctx.beginPath(); ctx.arc(cx, cy - 110, 112, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    const light = ctx.createRadialGradient(cx, cy - 110, 10, cx, cy - 110, 110); light.addColorStop(0, 'rgba(255,241,194,.9)'); light.addColorStop(1, 'rgba(120,70,200,.25)')
    ctx.fillStyle = light; ctx.beginPath(); ctx.arc(cx, cy - 110, 108, 0, Math.PI * 2); ctx.fill()
    if (ready(art.reaper)) { ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 24; ctx.drawImage(art.reaper, cx - 100, cy - 210, 200, 200); ctx.restore() }
    else infinity(ctx, cx, cy - 110, 60, GREEN)
  }
  centred(ctx, 'ALL RELICS FOUND!', cx, cy + 80, GREEN, `700 34px ${PIXEL}`)
  centred(ctx, opts.secret ? 'THE HIDDEN RELIC' : 'THE ECLIPSE GATE OPENS', cx, cy + 116, opts.secret ? ROSE : GOLD, `700 17px ${PIXEL}`)
  centred(ctx, total.toLocaleString('en-US'), cx, cy + 188, TEXT, `700 48px ${PIXEL}`)
  // one line, inside the 4:3 band the share card keeps
  if (opts.secret) centred(ctx, SECRET.line, cx, cy + 243, '#ffd6ec', `600 25px ${SANS}`)
}

/** The hidden relic. It shows only when the last pair of a clear is the two Infinity stones: the gate opens on
    a portrait in the sky behind it. The founder's dedication to their mother, word for word: the win picture has
    room for one line of it, and the Arcade page shows all of it under the game screen. */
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
  /** the line the win picture and the results card show */
  line: 'I love you, Mom. This one’s for you.',
}
function paintSecret(ctx: CanvasRenderingContext2D, cx: number, cy: number, art: VictoryArt, glow: number) {
  // the open gate, wider, with soft rose-gold light
  const py = cy - 124
  const light = ctx.createRadialGradient(cx, py, 20, cx, py, 190); light.addColorStop(0, 'rgba(255,214,236,.55)'); light.addColorStop(1, 'rgba(120,70,200,0)')
  ctx.fillStyle = light; ctx.fillRect(cx - 360, py - 196, 720, 400)
  ctx.save(); ctx.shadowColor = ROSE; ctx.shadowBlur = 40 * glow; ctx.strokeStyle = '#ffd13a'; ctx.lineWidth = 5
  ctx.beginPath(); ctx.arc(cx, py, 150, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  if (ready(art.secret)) {
    ctx.save(); ctx.shadowColor = GREEN; ctx.shadowBlur = 22 * glow; ctx.drawImage(art.secret, cx - 165, py - 165, 330, 330); ctx.restore()
  } else {
    // drawn stand-in while the portrait loads: a heart with the infinity mark
    const heart = ['.aa.aa.', 'aaaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...']
    heart.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === 'a') { ctx.fillStyle = '#ff6aa8'; ctx.fillRect(cx - 49 + i * 14, py - 51 + j * 14, 14, 14) } }))
    infinity(ctx, cx, py + 69, 22, GOLD)
  }
  // the little reaper keeps watch at the foot of the gate
  if (ready(art.reaper)) { ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 16; ctx.drawImage(art.reaper, cx - 268, cy - 92, 128, 128); ctx.restore() }
}

/* ---------- the cabinet cover, drawn in the wide layout (the illustrated cover image sits on top when it loads) ---------- */
export function paintCover(ctx: CanvasRenderingContext2D) {
  const L = LAYOUTS.wide, cx = L.W / 2
  paintBackdrop(ctx, L, null)
  centred(ctx, 'REAPER RELICS', cx, 168, GOLD, `700 52px ${PIXEL}`)
  centred(ctx, 'THE ECLIPSE GATE', cx, 206, VIOLET, `700 22px ${PIXEL}`)
  // a short row of stones under the pair
  for (const [i, face] of [[0, 7], [1, 5], [2, 10], [3, 6]] as const) relicStone(ctx, cx - 202 + i * 100, 470, 92, 100, 100 + i, face, 'open')
  // the two Infinity stones meeting over a dotted figure-eight of stardust
  ctx.save(); ctx.fillStyle = GOLD
  for (let i = 0; i < 64; i++) { const t = i / 64 * Math.PI * 2, d = 1 + Math.sin(t) ** 2; ctx.globalAlpha = .4 + .6 * (i % 2); ctx.fillRect(cx + 150 * Math.cos(t) / d - 1.5, 330 + 70 * Math.sin(t) * Math.cos(t) / d - 1.5, 3, 3) }
  ctx.restore()
  relicStone(ctx, cx - 130, 280, 92, 100, 200, INFINITY, 'glow')
  relicStone(ctx, cx + 38, 280, 92, 100, 201, INFINITY, 'glow')
  centred(ctx, 'COZMC ARCADE', cx, 650, MIST, `700 18px ${PIXEL}`)
}
