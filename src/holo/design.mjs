/* A holo look: the few numbers and glow points someone chooses in the Holo Studio, checked and turned into the renderer's
   settings. The page and its tests use this one file. A look never holds text, a picture or an address: the artwork, its
   title, the collection and the signature are COZMC's. */

/** The controls: what each may be set to, and where it starts (the look Mark chose on 29 Dec 2026). */
export const CONTROLS = Object.freeze({
  foil: Object.freeze({ min: 0, max: 100, start: 66 }),
  /** up to 100 is the renderer's own sparkle; what is over 100 is a second layer of sparkles on top */
  sparkle: Object.freeze({ min: 0, max: 200, start: 200 }),
  /** how bright the placed glows get */
  pulse: Object.freeze({ min: 0, max: 100, start: 0 }),
  /** how far the card tilts, in degrees */
  tilt: Object.freeze({ min: 0, max: 18, start: 6 }),
  /** how often the eyes and the glows light up in 8 seconds, after which the card's stars are back where they began */
  speed: Object.freeze({ min: 1, max: 8, start: 2 }),
})
/** The glow of the artwork's own eyes: how bright it gets and how large it is, in percent, and its color (the painted one to start with). */
export const EYES = Object.freeze({ power: Object.freeze({ min: 0, max: 100, start: 0 }), size: Object.freeze({ min: 20, max: 200, start: 100 }), startColor: '#149aff' })
export const MAX_GLOWS = 12
/** A glow: x and y from 0 to 1 across the artwork, its colour, and its radius from 0.01 to 0.15 of the artwork's width. */
export const GLOW = Object.freeze({ minRadius: 0.01, maxRadius: 0.15, startRadius: 0.05, startColor: '#149aff' })

export const startingDesign = () => ({ ...Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.start])), glows: [], eyes: { color: EYES.startColor, power: EYES.power.start, size: EYES.size.start } })

const KEYS = [...Object.keys(CONTROLS), 'glows', 'eyes'].sort().join()
/** What a look had before there was a glow of the eyes. */
const EARLIER = 'foil,glows,pulse,sparkle,tilt'
const COLOR = /^#[0-9a-f]{6}$/i
const round = (n, places) => { const r = Math.round(n * 10 ** places) / 10 ** places; return r === 0 ? 0 : r }

/** A design exactly as it is stored, or null if anything about it isn't as it must be: nothing is guessed or cut to fit. */
export function readDesign(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const has = Object.keys(value).sort().join()
  if (has === EARLIER) { const { eyes, speed } = startingDesign(); value = { ...value, eyes, speed } }
  else if (has !== KEYS) return null
  const design = {}
  for (const [name, { min, max }] of Object.entries(CONTROLS)) {
    const n = value[name]
    if (!Number.isInteger(n) || n < min || n > max) return null
    design[name] = n === 0 ? 0 : n
  }
  if (!Array.isArray(value.glows) || value.glows.length > MAX_GLOWS) return null
  design.glows = []
  for (const g of value.glows) {
    if (!g || typeof g !== 'object' || Array.isArray(g) || Object.keys(g).sort().join() !== 'color,radius,x,y') return null
    const { x, y, radius, color } = g
    if (![x, y, radius].every(n => typeof n === 'number' && Number.isFinite(n)) || x < 0 || x > 1 || y < 0 || y > 1
      || radius < GLOW.minRadius || radius > GLOW.maxRadius || typeof color !== 'string' || !COLOR.test(color)) return null
    design.glows.push({ x: round(x, 4), y: round(y, 4), radius: round(radius, 4), color: color.toLowerCase() })
  }
  const { eyes } = value
  if (!eyes || typeof eyes !== 'object' || Array.isArray(eyes) || Object.keys(eyes).sort().join() !== 'color,power,size'
    || typeof eyes.color !== 'string' || !COLOR.test(eyes.color)) return null
  for (const name of ['power', 'size']) if (!Number.isInteger(eyes[name]) || eyes[name] < EYES[name].min || eyes[name] > EYES[name].max) return null
  design.eyes = { color: eyes.color.toLowerCase(), power: eyes.power === 0 ? 0 : eyes.power, size: eyes.size }
  return design
}

/** One line of text for a design: the same design always gives the same line. (The eyes and the speed stand in it only when they
    were changed, so that every look from before keeps its line.) */
export function designText(design) {
  const d = readDesign(design)
  if (!d) throw Error('Not a card design.')
  const { color, power, size } = d.eyes, s = startingDesign(), more = d.speed !== s.speed || color !== s.eyes.color || power !== s.eyes.power || size !== s.eyes.size
  return JSON.stringify([d.foil, d.sparkle, d.pulse, d.tilt, d.glows.map(g => [g.x, g.y, g.radius, g.color]), ...(more ? [[color, power, size], d.speed] : [])])
}
export const sameDesign = (a, b) => designText(a) === designText(b)

/** The renderer's own settings (cozmc-card.js configure) for a design. eyes: where the artwork's eyes are (eyes.json); without
    them they stay as they are painted. */
export const cardSettings = (design, eyes) => ({ foil: design.foil, stars: Math.min(100, design.sparkle), pulse: design.pulse, tilt: design.tilt, speed: design.speed,
  eyes: eyes?.length && design.eyes.power > 0 ? { at: eyes, ...design.eyes } : null,
  nebula: 0, twinkle: 0, energy: 0, flow: 0, points: design.glows.map(g => ({ x: g.x, y: g.y, radius: g.radius, color: g.color })) })
/** How strong the second layer of sparkles is, 0 to 1. */
export const secondLayer = design => Math.max(0, design.sparkle - 100) / 100

/** Lets the renderer draw a second layer of sparkles, without changing it: it asks its window for a galaxy by seed.
    layer(seed) gives { seed, amount() } for the card with that seed, or null for none. Call it once, after galaxy.js. */
export function addSecondLayer(win, layer) {
  const make = win.CozmcGalaxy
  win.CozmcGalaxy = seed => {
    const first = make(seed), extra = layer(seed), second = extra ? make(extra.seed) : null
    return {
      draw(c, o) {
        first.draw(c, o)
        const stars = second ? extra.amount() : 0
        if (stars > 0) second.draw(c, { ...o, foil: 0, stars })
      },
      destroy() { first.destroy(); second?.destroy() },
    }
  }
}

/** The moment at which a card that stays still is shown, in seconds: in the middle of the first beat the eyes and
    the glows are at their brightest. */
export const stillAt = design => design.pulse > 0 || design.eyes.power > 0 ? 4 / design.speed : 0
