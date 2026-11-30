/* Crisp stars drawn over the After Dark galaxy. The galaxy clip is 1600x900 and soft, so on big or high-density
   screens it gets stretched and blurry; a layer of pin-sharp stars at the screen's real resolution in front of it
   makes the galaxy read as a soft-focus backdrop instead of a low-res picture. Drawn once per size: no animation. */

// Above this many device pixels across, the 1600-wide clip is visibly stretched and the stars switch on.
export const SHARP_STARS_MIN_DEVICE_WIDTH = 1920
const PALE = '#eef0ed'
const FOIL = ['#f2c45c', '#6ce7ff', '#bf91fc', '#ed8ec8', '#a5efab']

function seededRandom(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function needsSharpStars(cssWidth: number, cssHeight: number, deviceScale: number) {
  return cssWidth >= cssHeight && cssWidth * deviceScale > SHARP_STARS_MIN_DEVICE_WIDTH
}

/* Paints the stars into the canvas at full device resolution (capped at 2x so a huge 4K canvas stays cheap).
   Returns false and clears the canvas when the screen is small enough that the clip already looks fine. */
export function paintSharpStars(canvas: HTMLCanvasElement, cssWidth: number, cssHeight: number, deviceScale: number) {
  const context = canvas.getContext('2d')
  if (!context) return false
  if (!needsSharpStars(cssWidth, cssHeight, deviceScale)) {
    canvas.width = canvas.height = 1
    return false
  }
  const scale = Math.min(deviceScale, 2)
  canvas.width = Math.round(cssWidth * scale)
  canvas.height = Math.round(cssHeight * scale)
  context.setTransform(scale, 0, 0, scale, 0, 0)
  context.clearRect(0, 0, cssWidth, cssHeight)

  const random = seededRandom(0x24c02)
  const count = Math.min(1500, Math.round(cssWidth * cssHeight / 1700))
  for (let i = 0; i < count; i++) {
    const x = random() * cssWidth
    const y = random() * cssHeight
    const roll = random()
    // mostly tiny points, a few brighter ones; sizes snap to whole device pixels so they stay sharp
    const pixels = (roll < .05 ? 3 : roll < .3 ? 2 : 1) * Math.max(1, Math.round(scale * .75))
    const size = pixels / scale
    const left = Math.round(x * scale) / scale
    const top = Math.round(y * scale) / scale
    context.globalAlpha = .45 + .55 * random() ** 1.6
    context.fillStyle = random() < .78 ? PALE : FOIL[Math.floor(random() * FOIL.length)]
    context.fillRect(left, top, size, size)
    if (roll < .05) {
      // a faint cross glint on the brightest stars
      const line = 1 / scale
      const middle = Math.floor(pixels / 2) / scale
      context.globalAlpha *= .35
      context.fillRect(left - size * 1.5, top + middle, size * 4, line)
      context.fillRect(left + middle, top - size * 1.5, line, size * 4)
    }
  }
  context.globalAlpha = 1
  return true
}
