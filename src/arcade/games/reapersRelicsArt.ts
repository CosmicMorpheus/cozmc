/* Reaper Relics: drawing. Carved relic stones on the eclipse lake, the 24-stone path to the Eclipse Gate,
   and the win frame. Plain canvas code with no image loading here (the cabinet loads the pictures in the
   browser), so the registry stays importable in Node. */
import { SPRITES } from './space'
import { TIERS } from '../../lib/tiers'
import { ARCADE_ROWS, COZMLING_ROWS, FLAME, FLAME_PAL } from '../../lib/pixelIcons'
import { infinity } from './stardustRunArt'
import { PAIRS, SLOTS, blockReason, type Slot } from './reapersRelicsEngine'

export const W = 720, H = 720
/** a stone's top face, how far each layer sits up and to the left, and the stone's thickness */
export const TW = 88, TH = 96, LIFT = 8, SIDE = 7
const BX = 96, BY = 104, STRIP = 84
export const GOLD = '#f6ce76', GREEN = '#8dff6a', CYAN = '#59e6ff', VIOLET = '#b06bff', TEXT = '#f1efe6', MIST = '#a3a199', EMBER = '#ff8a3d'
const PIXEL = 'Silkscreen, Consolas, monospace', SANS = 'Saira, system-ui, sans-serif'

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
export function tileBox(s: Slot, lifted = false) {
  return { x: BX + s.x * TW - s.z * LIFT, y: BY + s.y * TH - s.z * LIFT - (lifted ? 5 : 0), w: TW, h: TH }
}
/** The stone a point lands on: the topmost present one, so a tap never reaches through to a stone underneath. */
export function hitTest(present: readonly boolean[], selected: number | null, px: number, py: number): number {
  for (let i = SLOTS.length - 1; i >= 0; i--) {
    const s = SLOTS[i]
    if (!present[s.id]) continue
    const b = tileBox(s, s.id === selected)
    if (px >= b.x && px < b.x + b.w && py >= b.y && py < b.y + b.h) return s.id
  }
  return -1
}

/* ---------- the lake behind the board ---------- */
export function paintBackdrop(ctx: CanvasRenderingContext2D, lake?: HTMLImageElement | null) {
  if (lake?.complete && lake.naturalWidth) {
    ctx.drawImage(lake, 0, 0, W, H)
    ctx.fillStyle = 'rgba(6,4,13,.78)'; ctx.fillRect(0, 0, W, H)
  } else {
    // drawn fallback: night sky, an eclipse and a still lake, so play never waits on a picture
    const sky = ctx.createLinearGradient(0, 0, 0, H); sky.addColorStop(0, '#0d0820'); sky.addColorStop(.55, '#120b26'); sky.addColorStop(1, '#05040b')
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
    let seed = 7
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let i = 0; i < 140; i++) { ctx.fillStyle = r() < .2 ? GOLD : '#d9d4ff'; ctx.globalAlpha = .25 + r() * .6; ctx.fillRect(Math.floor(r() * W), Math.floor(r() * H * .6), 2, 2) }
    ctx.globalAlpha = 1
    ctx.save(); ctx.shadowColor = VIOLET; ctx.shadowBlur = 30; ctx.strokeStyle = '#9b6bff'; ctx.lineWidth = 4
    ctx.beginPath(); ctx.arc(540, 170, 64, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    ctx.fillStyle = '#07050f'; ctx.beginPath(); ctx.arc(540, 170, 62, 0, Math.PI * 2); ctx.fill()
    ctx.fillStyle = '#0b0a1c'; ctx.fillRect(0, 470, W, H - 470)
    ctx.fillStyle = 'rgba(6,4,13,.45)'; ctx.fillRect(0, 0, W, H)
  }
  const strip = ctx.createLinearGradient(0, 0, 0, STRIP + 20); strip.addColorStop(0, 'rgba(4,3,9,.92)'); strip.addColorStop(1, 'rgba(4,3,9,0)')
  ctx.fillStyle = strip; ctx.fillRect(0, 0, W, STRIP + 20)
}

/* ---------- a stone ---------- */
function grain(ctx: CanvasRenderingContext2D, x: number, y: number, id: number) {
  let q = 1013 + id * 7919
  const r = () => (q = (q * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 190; i++) { ctx.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.14)'; ctx.fillRect(x + Math.floor(r() * TW / 2) * 2, y + Math.floor(r() * TH / 2) * 2, 2, 2) }
  if (r() < .45) for (let i = 0; i < 8; i++) { ctx.fillStyle = 'rgba(127,155,63,.6)'; ctx.fillRect(x + Math.floor(r() * 9) * 2, y + TH - 3 - Math.floor(r() * 5) * 2, 2, 2) }
}

export type Look = 'open' | 'blocked' | 'selected' | 'back'
function stone(ctx: CanvasRenderingContext2D, s: Slot, face: number, look: Look, skin: string) {
  const { x, y } = tileBox(s, look === 'selected')
  relicStone(ctx, x, y, s.id, face, look, skin)
}
/** One relic stone with its top-left corner at x, y. */
export function relicStone(ctx: CanvasRenderingContext2D, x: number, y: number, id: number, face: number, look: Look, skin = 'classic') {
  const rim = rimOf(skin), dim = look === 'blocked'
  // a short shadow on the layer below
  ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fillRect(x + SIDE + 3, y + SIDE + 4 + (look === 'selected' ? 5 : 0), TW, TH)
  // violet stone sides
  ctx.fillStyle = dim ? '#1f1730' : '#2b1f40'
  ctx.beginPath(); ctx.moveTo(x + TW, y); ctx.lineTo(x + TW + SIDE, y + SIDE); ctx.lineTo(x + TW + SIDE, y + TH + SIDE); ctx.lineTo(x + TW, y + TH); ctx.fill()
  ctx.fillStyle = dim ? '#160f22' : '#1d142c'
  ctx.beginPath(); ctx.moveTo(x, y + TH); ctx.lineTo(x + SIDE, y + TH + SIDE); ctx.lineTo(x + TW + SIDE, y + TH + SIDE); ctx.lineTo(x + TW, y + TH); ctx.fill()
  if (look === 'selected') { ctx.save(); ctx.shadowColor = GREEN; ctx.shadowBlur = 22; ctx.fillStyle = '#000'; ctx.fillRect(x, y, TW, TH); ctx.restore() }
  // the carved top
  const g = ctx.createLinearGradient(x, y, x + TW, y + TH)
  if (dim) { g.addColorStop(0, '#3a3240'); g.addColorStop(1, '#221c29') } else { g.addColorStop(0, '#6c5f6b'); g.addColorStop(1, '#3b3141') }
  ctx.fillStyle = g; ctx.fillRect(x, y, TW, TH)
  grain(ctx, x, y, id)
  ctx.fillStyle = dim ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.16)'; ctx.fillRect(x + 2, y + 2, TW - 4, 2)   // blocked stones look recessed
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + TH - 4, TW - 4, 2)
  ctx.strokeStyle = dim ? 'rgba(0,0,0,.5)' : rim; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, TW - 2, TH - 2)
  // the inset face
  const ix = x + 9, iy = y + 9, iw = TW - 18, ih = TH - 24
  ctx.fillStyle = dim ? '#09070e' : '#0c0a13'; ctx.fillRect(ix, iy, iw, ih)
  ctx.strokeStyle = dim ? 'rgba(255,255,255,.06)' : rim + '66'; ctx.lineWidth = 1; ctx.strokeRect(ix + .5, iy + .5, iw - 1, ih - 1)
  if (look === 'back') {
    ctx.save(); ctx.globalAlpha = .55; infinity(ctx, ix + iw / 2, iy + ih / 2, 26, rim); ctx.restore()
  } else {
    ctx.save(); if (dim) ctx.globalAlpha = .4
    drawFace(ctx, face, ix + iw / 2, iy + ih / 2, iw - 8, ih - 10); ctx.restore()
  }
  // a small infinity rune carved under every face
  ctx.save(); ctx.globalAlpha = dim ? .25 : .8; infinity(ctx, x + TW / 2, y + TH - 8, 5, rim); ctx.restore()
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
  selected: number | null
  hint: readonly number[] | null
  /** the keyboard cursor's stone, or -1 */
  focus: number
  /** false before a run: stones face down, so nobody studies the Daily board for free */
  showFaces: boolean
  skin: string
}

/** The board's stones. Drawn into a cache whenever the board changes, not every frame. */
export function paintStones(ctx: CanvasRenderingContext2D, v: BoardView) {
  for (const s of SLOTS) {
    if (!v.present[s.id]) continue
    const look: Look = !v.showFaces ? 'back' : s.id === v.selected ? 'selected' : blockReason(v.present, s.id) ? 'blocked' : 'open'
    stone(ctx, s, v.faces[s.id], look, v.skin)
  }
}

/** Marks drawn over the board every frame: hint corners, the selection bracket and the keyboard cursor. */
export function paintMarks(ctx: CanvasRenderingContext2D, v: BoardView, time: number, reduced: boolean) {
  if (!v.showFaces) return
  for (const id of v.hint ?? []) {
    if (!v.present[id]) continue
    const b = tileBox(SLOTS[id], id === v.selected)
    ctx.save(); ctx.shadowColor = CYAN; ctx.shadowBlur = reduced ? 6 : 6 + 6 * Math.sin(time * 5); corners(ctx, b.x, b.y, b.w, b.h, CYAN, 16, 4); ctx.restore()
  }
  if (v.selected !== null && v.present[v.selected]) {
    const b = tileBox(SLOTS[v.selected], true)
    ctx.save(); ctx.shadowColor = GREEN; ctx.shadowBlur = 10; corners(ctx, b.x - 5, b.y - 5, b.w + 10, b.h + 10, GREEN, 16, 0); ctx.restore()
  }
  if (v.focus >= 0 && v.present[v.focus]) {
    const b = tileBox(SLOTS[v.focus], v.focus === v.selected)
    ctx.save(); ctx.strokeStyle = TEXT; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.strokeRect(b.x - 3.5, b.y - 3.5, b.w + 7, b.h + 7); ctx.restore()
  }
}

/** A pair that has just been found: it rises and fades (skipped with reduced motion). */
export function paintRising(ctx: CanvasRenderingContext2D, s: Slot, face: number, progress: number, skin: string) {
  ctx.save(); ctx.globalAlpha = Math.max(0, 1 - progress); ctx.translate(0, -18 * progress)
  stone(ctx, s, face, 'open', skin)
  ctx.restore()
}

/** A blocked tap: an ember outline on the stone, and on what holds it (the stone on top, or both neighbours). */
export function paintBlocked(ctx: CanvasRenderingContext2D, ids: readonly number[], progress: number) {
  ctx.save(); ctx.globalAlpha = 1 - progress; ctx.strokeStyle = EMBER; ctx.lineWidth = 3
  for (const id of ids) { const b = tileBox(SLOTS[id]); ctx.strokeRect(b.x - 1.5, b.y - 1.5, b.w + 3, b.h + 3) }
  ctx.restore()
}

/* ---------- the relic path: one stone lights per pair ---------- */
const pathPoint = (i: number) => { const u = i / (PAIRS - 1); return { x: 34 + u * 462, y: 56 + Math.sin(u * Math.PI * 2.2) * 7 - u * 12 } }

export function paintPath(ctx: CanvasRenderingContext2D, lit: number, opts: { time: string; open: boolean; newest?: number; reduced?: boolean }) {
  ctx.font = `700 12px ${PIXEL}`; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = MIST
  ctx.fillText('RELIC PATH', 32, 24)
  ctx.fillStyle = GOLD; ctx.fillText(`${lit} / ${PAIRS}`, 140, 24)
  for (let i = 0; i < PAIRS; i++) {
    const { x, y } = pathPoint(i), on = i < lit
    ctx.fillStyle = '#0d0a14'; ctx.fillRect(x - 6, y - 1, 15, 8)
    ctx.fillStyle = on ? '#d9a443' : '#2f2737'; ctx.fillRect(x - 8, y - 4, 15, 7)
    if (on) {
      ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = i === opts.newest && !opts.reduced ? 18 : 8
      ctx.fillStyle = '#ffe08a'; ctx.fillRect(x - 8, y - 4, 15, 2); ctx.restore()
    }
  }
  // the Eclipse Gate
  const gx = 538, gy = 50, open = opts.open
  ctx.save(); ctx.shadowColor = open ? '#ffd13a' : VIOLET; ctx.shadowBlur = open ? 20 : 10
  ctx.strokeStyle = open ? '#ffd13a' : '#9b6bff'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(gx, gy - 22, 11, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  ctx.fillStyle = open ? '#fff1c2' : '#05040b'; ctx.beginPath(); ctx.arc(gx, gy - 22, 9.5, 0, Math.PI * 2); ctx.fill()
  ctx.strokeStyle = open ? '#ffd13a' : '#8a7a66'; ctx.lineWidth = 4
  ctx.beginPath(); ctx.moveTo(gx - 12, gy + 14); ctx.lineTo(gx - 12, gy + 2); ctx.arc(gx, gy + 2, 12, Math.PI, 0); ctx.lineTo(gx + 12, gy + 14); ctx.stroke()
  if (open) { ctx.fillStyle = 'rgba(255,224,138,.55)'; ctx.fillRect(gx - 8, gy + 2, 16, 12) }
  // the clock
  ctx.textAlign = 'right'; ctx.font = `600 12px ${SANS}`; ctx.fillStyle = MIST; ctx.fillText('TIME', 694, 24)
  ctx.font = `700 20px ${PIXEL}`; ctx.fillStyle = CYAN; ctx.fillText(opts.time, 694, 58)
  ctx.textAlign = 'left'
}

export const clock = (ms: number) => {
  const t = Math.floor(ms / 100), m = Math.floor(t / 600), s = Math.floor(t / 10) % 60
  return `${m}:${String(s).padStart(2, '0')}.${t % 10}`
}

function centred(ctx: CanvasRenderingContext2D, value: string, y: number, color: string, font: string) {
  ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, W / 2, y); ctx.textAlign = 'left'
}

/** Paused or hidden: the board is covered, so a pause never buys thinking time. */
export function paintPaused(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = '#07050f'; ctx.fillRect(0, STRIP, W, H - STRIP)
  ctx.save(); ctx.globalAlpha = .35; infinity(ctx, W / 2, 330, 70, GOLD); ctx.restore()
  centred(ctx, 'PAUSED', 440, GOLD, `700 32px ${PIXEL}`)
  centred(ctx, 'The relics wait for you. Press P or Resume.', 480, TEXT, `500 17px ${SANS}`)
}

/** A run that can't go on: no two open stones match. */
export function paintStuck(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = 'rgba(7,5,15,.82)'; ctx.fillRect(110, 640, 500, 56)
  ctx.strokeStyle = EMBER; ctx.lineWidth = 2; ctx.strokeRect(111, 641, 498, 54)
  centred(ctx, 'No open pairs. Undo a match.', 676, TEXT, `600 18px ${SANS}`)
}

/* ---------- the win frame (also the share card's picture: it fits the middle 4:3 band) ---------- */
export interface VictoryArt { reaper?: HTMLImageElement | null; secret?: HTMLImageElement | null }
const ready = (img?: HTMLImageElement | null): img is HTMLImageElement => !!img?.complete && !!img.naturalWidth
export function paintVictory(ctx: CanvasRenderingContext2D, total: number, art: VictoryArt, opts: { secret: boolean; time: number; reduced: boolean }) {
  const glow = opts.reduced ? 1 : .85 + .15 * Math.sin(opts.time * 2.4)
  if (opts.secret) { paintSecret(ctx, art, glow) } else {
    // the gate stands open: a gold eclipse with light through it, and the little reaper in front
    ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 50 * glow; ctx.strokeStyle = '#ffd13a'; ctx.lineWidth = 6
    ctx.beginPath(); ctx.arc(W / 2, 250, 112, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
    const light = ctx.createRadialGradient(W / 2, 250, 10, W / 2, 250, 110); light.addColorStop(0, 'rgba(255,241,194,.9)'); light.addColorStop(1, 'rgba(120,70,200,.25)')
    ctx.fillStyle = light; ctx.beginPath(); ctx.arc(W / 2, 250, 108, 0, Math.PI * 2); ctx.fill()
    if (ready(art.reaper)) { ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 24; ctx.drawImage(art.reaper, W / 2 - 100, 150, 200, 200); ctx.restore() }
    else infinity(ctx, W / 2, 250, 60, GREEN)
  }
  centred(ctx, 'ALL RELICS FOUND!', 440, GREEN, `700 34px ${PIXEL}`)
  centred(ctx, opts.secret ? 'THE HIDDEN RELIC' : 'THE ECLIPSE GATE OPENS', 476, opts.secret ? '#ffb3d9' : GOLD, `700 17px ${PIXEL}`)
  centred(ctx, total.toLocaleString('en-US'), 548, TEXT, `700 48px ${PIXEL}`)
  // one line, above y 630: the bottom of the 4:3 band the share card keeps
  if (opts.secret) centred(ctx, SECRET.line, 603, '#ffd6ec', `600 25px ${SANS}`)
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
function paintSecret(ctx: CanvasRenderingContext2D, art: VictoryArt, glow: number) {
  // the open gate, wider, with soft rose-gold light
  const light = ctx.createRadialGradient(W / 2, 236, 20, W / 2, 236, 190); light.addColorStop(0, 'rgba(255,214,236,.55)'); light.addColorStop(1, 'rgba(120,70,200,0)')
  ctx.fillStyle = light; ctx.fillRect(0, 40, W, 400)
  ctx.save(); ctx.shadowColor = '#ffb3d9'; ctx.shadowBlur = 40 * glow; ctx.strokeStyle = '#ffd13a'; ctx.lineWidth = 5
  ctx.beginPath(); ctx.arc(W / 2, 236, 150, 0, Math.PI * 2); ctx.stroke(); ctx.restore()
  if (ready(art.secret)) {
    ctx.save(); ctx.shadowColor = '#8dff6a'; ctx.shadowBlur = 22 * glow; ctx.drawImage(art.secret, W / 2 - 165, 66, 330, 330); ctx.restore()
  } else {
    // drawn stand-in while the portrait loads: a heart with the infinity mark
    const heart = ['.aa.aa.', 'aaaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...']
    heart.forEach((r, j) => [...r].forEach((ch, i) => { if (ch === 'a') { ctx.fillStyle = '#ff6aa8'; ctx.fillRect(W / 2 - 49 + i * 14, 180 + j * 14, 14, 14) } }))
    infinity(ctx, W / 2, 300, 22, GOLD)
  }
  // the little reaper keeps watch at the foot of the gate
  if (ready(art.reaper)) { ctx.save(); ctx.shadowColor = '#ffd13a'; ctx.shadowBlur = 16; ctx.drawImage(art.reaper, 92, 268, 128, 128); ctx.restore() }
}

/* ---------- the cabinet cover, drawn (the illustrated cover image sits on top when it loads) ---------- */
export function paintCover(ctx: CanvasRenderingContext2D) {
  paintBackdrop(ctx, null)
  centred(ctx, 'REAPER RELICS', 168, GOLD, `700 52px ${PIXEL}`)
  centred(ctx, 'THE ECLIPSE GATE', 206, VIOLET, `700 22px ${PIXEL}`)
  // a short row of stones under the pair
  const row: [number, number][] = [[1, 7], [2, 5], [3, 10], [4, 6]]
  for (const [x, face] of row) stone(ctx, { id: 100 + x, x, y: 4, z: 0 }, face, 'open', 'classic')
  // the two Infinity stones meeting over a dotted figure-eight of stardust
  ctx.save(); ctx.fillStyle = GOLD
  for (let i = 0; i < 64; i++) { const t = i / 64 * Math.PI * 2, d = 1 + Math.sin(t) ** 2; ctx.globalAlpha = .4 + .6 * (i % 2); ctx.fillRect(W / 2 + 120 * Math.cos(t) / d - 1.5, 330 + 60 * Math.sin(t) * Math.cos(t) / d - 1.5, 3, 3) }
  ctx.restore()
  stone(ctx, { id: 200, x: 1.55, y: 2.3, z: 0 }, INFINITY, 'selected', 'classic')
  stone(ctx, { id: 201, x: 3.35, y: 2.3, z: 0 }, INFINITY, 'selected', 'classic')
  centred(ctx, 'COZMC ARCADE', 650, MIST, `700 18px ${PIXEL}`)
}
