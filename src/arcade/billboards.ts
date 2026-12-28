/* ============================================================
   "ADVERTISE YOUR TOKEN HERE": COZMC's own placeholder signs in the
   3D arcade. Words on a board and nothing else: no ad network, no
   link, no price, no payment, no wallet, nothing counted or sent.

   This file is plain numbers, words and a drawing on a 2D canvas. It
   never imports three, so the tests can read it without a browser.
   The 3D face is gfx/billboard.ts; where the signs stand is each
   game's own business (moonshot3d/billboards.ts, moonbounce3d/
   billboard.ts, brick3d/rig.ts). None of them is in the classic
   pixel picture, and none of them is anything the game tests.

   Colours and type are the brand guide's ("Arcade after dark"):
   panel black, the guide's line grey, bone and phosphor green, in
   condensed bold Saira where the page has it (the site's own pages
   declare it; nothing is fetched from anywhere new). No COZMC mark
   is drawn on a sign: at a sign's size the wordmark would be under
   the guide's 120 px.

   To switch every sign off, set `enabled` to false: no canvas is
   drawn, no texture is made, and the pictures are what they were.
   ============================================================ */
export const BILLBOARDS = Object.freeze({
  enabled: true,
  label: 'Advertise your token here',
  lines: ['ADVERTISE YOUR', 'TOKEN HERE'] as readonly string[],
  /** Moonshot: the middle of the first board on the course (classic pixels), and from one board to the next. Distance flags stand every 200 px from
      x = 20, so with these numbers every board stands midway between two flags (250 m, 550 m, 850 m ...) and no flag's number is ever written on one. */
  firstRoadsideX: 520,
  roadsideSpacing: 600,
})
/** The picture is 192 classic pixels across. */
const ACROSS = 192
/** Two shapes of sign. `board`: twice as wide as high, on posts or a mast (Moonshot, Moon Bounce). `plate`: four and a half times as wide as high, for
    the one free gap in Brick by Brick's rig. `full` and `low` are the picture's width in pixels (Low tier: `low`). A sign is at most a quarter of the
    picture, and the largest 3D picture is 1280 px across (Low: 640), so more would hardly be seen and every byte counts: with its smaller copies a
    board is 0.39 MB in the graphics card (0.17 MB on Low), a plate 0.22 MB (0.10 MB). */
export const ADVERT_SHAPES = {
  board: { aspect: 2, full: 384, low: 256 },
  plate: { aspect: 4.5, full: 432, low: 288 },
} as const
export type AdvertShape = keyof typeof ADVERT_SHAPES
/** The brand guide's own numbers: panel black, line grey, bone (text), phosphor (the action colour) and phosphor deep. */
export const ADVERT_COLOURS = { panel: '#070707', line: '#2c2c2c', bone: '#f1efe6', phosphor: '#8dff6a', deep: '#2c6b1f' } as const
/** The brand's voice: Saira, condensed and bold, as the guide sets headlines. Where the page has no Saira the visitor's own system face is drawn. */
export const ADVERT_FACE = "800 condensed 100px 'Saira'", ADVERT_FALLBACK = 'system-ui, sans-serif'

/** Moonshot: which board the picture is nearest (0, 1, 2 ...). The boards stand further apart than the picture is wide, so one is enough. No random numbers. */
export function roadsideIndex(cameraX: number): number {
  if (!Number.isFinite(cameraX)) return 0
  return Math.max(0, Math.round((cameraX + ACROSS / 2 - BILLBOARDS.firstRoadsideX) / BILLBOARDS.roadsideSpacing))
}
/** Moonshot: the middle of board `index` on the course, in classic pixels. */
export const roadsideX = (index: number) => BILLBOARDS.firstRoadsideX + index * BILLBOARDS.roadsideSpacing

/** How much of its own light a sign keeps: `target` is where it should be now (1 clear, less when something of the game is in front of it or near
    it), `was` what it had in the picture before, `ms` the time between the two. It darkens within a fifth of a second and comes back over a second
    and a half, so a sign never blinks, however often something passes. No random numbers. */
export function easePower(was: number, target: number, ms: number): number {
  if (!Number.isFinite(was) || !Number.isFinite(target)) return 1
  if (!Number.isFinite(ms) || ms <= 0 || ms > 1000) return target        // the first picture, a cut, a tab that was away: no slow fade from a stale number
  const step = ms / (target < was ? 200 : 1500)
  return target < was ? Math.max(target, was - step) : Math.min(target, was + step)
}
/** How far outside a sign's edge (classic pixels; 0 or less: in front of it) the point (x, y) is, for a sign whose middle is (cx, cy). */
export function gapTo(x: number, y: number, cx: number, cy: number, wide: number, high: number): number {
  return Math.max(Math.abs(x - cx) - wide / 2, Math.abs(y - cy) - high / 2)
}
/** The light a sign may keep with something that far outside its edge: `least` at `near` or nearer, 1 from `clear` on. */
export function powerAt(gap: number, near: number, clear: number, least = 0.05): number {
  return least + (1 - least) * Math.min(1, Math.max(0, (gap - near) / (clear - near)))
}
/** Is a sign `units` wide (of the picture's 192) at least `least` CSS px wide on a canvas `cssWidth` wide? Narrower, the words cannot be read and the sign is not shown. */
export function advertFits(cssWidth: number, units: number, least = 95): boolean {
  return Number.isFinite(cssWidth) && (Math.max(0, cssWidth) * units) / ACROSS >= least
}

/** The sign, drawn once (and once more if the brand's type arrives later). A board is laid out on 1024 x 512, a plate on 1152 x 256, and scaled to the
    canvas. Two lines, nothing else: at the size a sign has in a game, anything smaller than these letters is a smudge. `saira`: the page has the type. */
export function paintAdvert(ctx: CanvasRenderingContext2D, width: number, height: number, shape: AdvertShape = 'board', saira = true): void {
  const C = ADVERT_COLOURS, plate = shape === 'plate', W = plate ? 1152 : 1024, H = plate ? 256 : 512
  // a board's lines are as high as they are wide enough: condensed, as the guide sets headlines. A plate is low and wide, so its letters are set wider to fill it
  const family = saira ? `'Saira', ${ADVERT_FALLBACK}` : ADVERT_FALLBACK, style = saira ? (plate ? '800 semi-expanded' : '800 condensed') : '800'
  ctx.save()
  ctx.scale(width / W, height / H)
  ctx.fillStyle = C.panel; ctx.fillRect(0, 0, W, H)
  ctx.strokeStyle = C.line; ctx.lineWidth = 6; ctx.strokeRect(7, 7, W - 14, H - 14)
  const m = plate ? 20 : 26, arm = plate ? 36 : 56
  ctx.strokeStyle = C.deep; ctx.lineWidth = 8
  for (const [x, y, sx, sy] of [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + sy * arm * 0.7); ctx.lineTo(x, y); ctx.lineTo(x + sx * arm, y); ctx.stroke()
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'
  const room = W - (plate ? 120 : 110)
  const line = (text: string, base: number, size: number, color: string) => {
    ctx.font = `${style} ${size}px ${family}`
    const measured = ctx.measureText(text).width
    if (measured > room) { size = Math.floor(size * room / measured); ctx.font = `${style} ${size}px ${family}` }
    ctx.fillStyle = color; ctx.fillText(text, W / 2, base)
    return size
  }
  if (plate) { line(BILLBOARDS.lines[0], 116, 104, C.bone); line(BILLBOARDS.lines[1], 220, 112, C.phosphor) }
  else { line(BILLBOARDS.lines[0], 232, 178, C.bone); line(BILLBOARDS.lines[1], 418, 212, C.phosphor) }
  ctx.restore()
}

/** Does the page have the brand's type, ready to draw? (False in a tool's bare page, and until the font file has come.) */
export function sairaReady(): boolean {
  try { const f = document.fonts; return !!f && [...f].some(face => /saira/i.test(face.family) && face.status === 'loaded') && f.check(ADVERT_FACE, BILLBOARDS.lines.join(' ')) } catch { return false }
}
/** Ask for the brand's type, where the page declares it, and say when it has come (never, where it does not). Only the address the page's own
    style sheet names is asked; a page without Saira asks nobody. Uses no random numbers and no clock of the game's. */
export function whenSaira(then: () => void): void {
  try {
    const f = document.fonts
    if (!f?.load || ![...f].some(face => /saira/i.test(face.family))) return
    void f.load(ADVERT_FACE, BILLBOARDS.lines.join(' ')).then(faces => { if (faces.length) then() }, () => {})
  } catch { /* the system face stays */ }
}

/** A canvas with the sign on it, or null where there is no page or no 2D canvas to be had: then there is simply no sign. */
export function createAdvertCanvas(lowQuality = false, shape: AdvertShape = 'board'): HTMLCanvasElement | null {
  if (!BILLBOARDS.enabled || typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas'), size = ADVERT_SHAPES[shape]
    canvas.width = lowQuality ? size.low : size.full; canvas.height = Math.round(canvas.width / size.aspect)
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    paintAdvert(ctx, canvas.width, canvas.height, shape, sairaReady())
    return canvas
  } catch { return null }
}
