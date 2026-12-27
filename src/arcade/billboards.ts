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
/** The picture's size, in pixels: twice as wide as high. A sign is at most a third of the picture, and the largest 3D picture is 1280 px across (Low: 640),
    so more would hardly be seen and every byte counts: with its smaller copies, 0.39 MB in the graphics card, 0.17 MB on Low. */
export const ADVERT_PIXELS = { full: 384, low: 256 } as const

/** Moonshot: which board the picture is nearest (0, 1, 2 ...). The boards stand further apart than the picture is wide, so one is enough. No random numbers. */
export function roadsideIndex(cameraX: number): number {
  if (!Number.isFinite(cameraX)) return 0
  return Math.max(0, Math.round((cameraX + ACROSS / 2 - BILLBOARDS.firstRoadsideX) / BILLBOARDS.roadsideSpacing))
}
/** Moonshot: the middle of board `index` on the course, in classic pixels. */
export const roadsideX = (index: number) => BILLBOARDS.firstRoadsideX + index * BILLBOARDS.roadsideSpacing

/** Brick by Brick: the monitor shows the sign while the lines cleared are 3 to 5, 12 to 14, 21 to 23 ... It changes with the player's progress, not with
    a clock, so nothing blinks. A message, danger, and reduced motion (`calm`) come first: then the monitor is what it always was. */
export function brickAdvertVisible(lines: number, message: boolean, danger: boolean, calm: boolean): boolean {
  return BILLBOARDS.enabled && !message && !danger && !calm && Number.isFinite(lines) && lines >= 0 && Math.floor(lines / 3) % 3 === 1
}
/** Is a sign `units` wide (of the picture's 192) at least `least` CSS px wide on a canvas `cssWidth` wide? Narrower, the words cannot be read and the sign is not shown. */
export function advertFits(cssWidth: number, units: number, least = 95): boolean {
  return Number.isFinite(cssWidth) && (Math.max(0, cssWidth) * units) / ACROSS >= least
}

/** The sign, drawn once. Laid out on 1024 x 512 and scaled to the canvas. The type is the visitor's own system face: no font is fetched. */
export function paintAdvert(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save()
  ctx.scale(width / 1024, height / 512)
  ctx.fillStyle = '#080d0b'; ctx.fillRect(0, 0, 1024, 512)
  ctx.strokeStyle = '#536958'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, 1008, 496)
  ctx.strokeStyle = '#8dff6a'; ctx.lineWidth = 8
  for (const [x, y, sx, sy] of [[24, 24, 1, 1], [1000, 24, -1, 1], [24, 488, 1, -1], [1000, 488, -1, -1]]) {
    ctx.beginPath(); ctx.moveTo(x, y + sy * 38); ctx.lineTo(x, y); ctx.lineTo(x + sx * 56, y); ctx.stroke()
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  ctx.fillStyle = '#a9b4ac'; ctx.font = '600 32px system-ui, sans-serif'
  ctx.fillText('COZMC ARCADE', 512, 76)
  const line = (text: string, y: number, size: number, color: string) => {
    ctx.font = `800 ${size}px system-ui, sans-serif`
    const measured = ctx.measureText(text).width
    if (measured > 880) ctx.font = `800 ${Math.floor(size * 880 / measured)}px system-ui, sans-serif`
    ctx.fillStyle = color; ctx.fillText(text, 512, y)
  }
  line(BILLBOARDS.lines[0], 210, 106, '#f1efe6')
  line(BILLBOARDS.lines[1], 344, 132, '#8dff6a')
  ctx.restore()
}

/** A canvas with the sign on it, or null where there is no page or no 2D canvas to be had: then there is simply no sign. */
export function createAdvertCanvas(lowQuality = false): HTMLCanvasElement | null {
  if (!BILLBOARDS.enabled || typeof document === 'undefined') return null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = lowQuality ? ADVERT_PIXELS.low : ADVERT_PIXELS.full; canvas.height = canvas.width / 2
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    paintAdvert(ctx, canvas.width, canvas.height)
    return canvas
  } catch { return null }
}
