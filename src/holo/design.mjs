/* A holo look: the few numbers and glow points someone chooses in the Holo Studio, checked and turned into the renderer's
   settings. The page and its tests use this one file. A look never holds text, a picture or an address: the artwork, its
   title, the collection and the signature are COZMC's. */
import { SKY, hasSky } from './sky.mjs'

/** The controls: what each may be set to, and where it starts (the look Mark chose on 29 Dec 2026). */
export const CONTROLS = Object.freeze({
  foil: Object.freeze({ min: 0, max: 100, start: 66 }),
  /** up to 100 is the renderer's own sparkle; what is over 100 is a second layer of sparkles on top */
  sparkle: Object.freeze({ min: 0, max: 200, start: 200 }),
  pulse: Object.freeze({ min: 0, max: 100, start: 0 }),
  /** how far the card tilts, in degrees */
  tilt: Object.freeze({ min: 0, max: 18, start: 6 }),
  /** the sky over the picture (sky.mjs): each starts off, so the starting look is as Mark chose it */
  ...Object.fromEntries(SKY.map(name => [name, Object.freeze({ min: 0, max: 100, start: 0 })])),
})
export const MAX_GLOWS = 12
/** A glow: x and y from 0 to 1 across the artwork, its colour, and its radius from 0.01 to 0.15 of the artwork's width. */
export const GLOW = Object.freeze({ minRadius: 0.01, maxRadius: 0.15, startRadius: 0.05, startColor: '#149aff' })

export const startingDesign = () => ({ ...Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.start])), glows: [] })

const KNOWN = new Set([...Object.keys(CONTROLS), 'glows'])
/** What a design kept before the sky was added holds: it is read as it was, with no sky. */
const BEFORE_SKY = ['foil', 'glows', 'pulse', 'sparkle', 'tilt'].join()
const round = (n, places) => { const r = Math.round(n * 10 ** places) / 10 ** places; return r === 0 ? 0 : r }

/** A design exactly as it is stored, or null if anything about it isn't as it must be: nothing is guessed or cut to fit.
    It holds every control, or (kept before the sky was added) every one but the sky's. */
export function readDesign(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const keys = Object.keys(value).sort().join(), old = keys === BEFORE_SKY
  if (!old && (keys !== [...KNOWN].sort().join())) return null
  const design = {}
  for (const [name, { min, max }] of Object.entries(CONTROLS)) {
    const n = old && SKY.includes(name) ? 0 : value[name]
    if (!Number.isInteger(n) || n < min || n > max) return null
    design[name] = n === 0 ? 0 : n
  }
  if (!Array.isArray(value.glows) || value.glows.length > MAX_GLOWS) return null
  design.glows = []
  for (const g of value.glows) {
    if (!g || typeof g !== 'object' || Array.isArray(g) || Object.keys(g).sort().join() !== 'color,radius,x,y') return null
    const { x, y, radius, color } = g
    if (![x, y, radius].every(n => typeof n === 'number' && Number.isFinite(n)) || x < 0 || x > 1 || y < 0 || y > 1
      || radius < GLOW.minRadius || radius > GLOW.maxRadius || typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color)) return null
    design.glows.push({ x: round(x, 4), y: round(y, 4), radius: round(radius, 4), color: color.toLowerCase() })
  }
  return design
}

/** One line of text for a design: the same design always gives the same line. */
export function designText(design) {
  const d = readDesign(design)
  if (!d) throw Error('Not a card design.')
  return JSON.stringify([d.foil, d.sparkle, d.pulse, d.tilt, d.glows.map(g => [g.x, g.y, g.radius, g.color]), SKY.map(name => d[name])])
}
export const sameDesign = (a, b) => designText(a) === designText(b)

/** The renderer's own settings (cozmc-card.js configure) for a design. Its own nebula stays off: it lies behind the picture,
    where it can't be seen. The sky is drawn with the sparkles, and the renderer draws and moves those only when it has some to
    draw: so with a sky and no sparkle it is told 1, and firstLayer says how much it really is. */
export const cardSettings = design => ({ foil: design.foil, stars: Math.max(hasSky(design) ? 1 : 0, Math.min(100, design.sparkle)), pulse: design.pulse, tilt: design.tilt,
  nebula: 0, twinkle: 0, energy: 0, flow: 0, points: design.glows.map(g => ({ x: g.x, y: g.y, radius: g.radius, color: g.color })) })
/** How strong the renderer's own sparkles are, 0 to 1. */
export const firstLayer = design => Math.min(100, design.sparkle) / 100
/** How strong the second layer of sparkles is, 0 to 1. */
export const secondLayer = design => Math.max(0, design.sparkle - 100) / 100
/** The sky's levels of a design (sky.mjs). */
export const skyLevels = design => Object.fromEntries(SKY.map(name => [name, design[name]]))

/** Lets the renderer draw a second layer of sparkles, and more, without changing it: it asks its window for a galaxy by seed.
    layer(seed) gives { seed, amount() } for the card with that seed, or null for none. Call it once, after galaxy.js.
    It may also give stars(), how strong the first layer really is (0 to 1), under(c, o), called before anything is drawn on
    the picture, and over(c, o), called after the sparkles. */
export function addSecondLayer(win, layer) {
  const make = win.CozmcGalaxy
  win.CozmcGalaxy = seed => {
    const first = make(seed), extra = layer(seed), second = extra ? make(extra.seed) : null
    return {
      draw(c, o) {
        extra?.under?.(c, o)
        first.draw(c, extra?.stars ? { ...o, stars: extra.stars() } : o)
        const stars = second ? extra.amount() : 0
        if (stars > 0) second.draw(c, { ...o, foil: 0, stars })
        extra?.over?.(c, o)
      },
      destroy() { first.destroy(); second?.destroy() },
    }
  }
}

/** The moment at which a card that stays still is shown, in seconds: glows light only with the pulse, which is brightest at 2. */
export const stillAt = design => design.pulse > 0 ? 2 : 0
