/* A holo look: the few numbers and glow points someone chooses in the Holo Studio, checked and turned into the renderer's
   settings. The page and its tests use this one file. A look never holds text, a picture or an address: the artwork, its
   title, the collection and the signature are COZMC's. */
import { SKY, hasSky } from './sky.mjs'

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
  /** the sky over the picture (sky.mjs): each starts off, so the starting look is as Mark chose it */
  ...Object.fromEntries(SKY.map(name => [name, Object.freeze({ min: 0, max: 100, start: 0 })])),
})
/** The glow of the artwork's own eyes: how bright it gets and how large it is, in percent, and its color (the painted one to start with). */
export const EYES = Object.freeze({ power: Object.freeze({ min: 0, max: 100, start: 0 }), size: Object.freeze({ min: 20, max: 200, start: 100 }), startColor: '#149aff' })
/** The foil: its finish, the angle of its reflection in degrees, how often the reflection sweeps across by itself in 8 seconds
    (0: only with the tilt), where it lies (auto: soft toward the middle of the picture; frame: not on the picture; full: all
    over; painted: on the frame and where it was painted), and what was painted with the foil brush. A stroke is painted or
    erased, with a size in percent of the picture's side and a path of x, y pairs from 0 to 1 across the picture. */
export const FINISH = Object.freeze({ names: Object.freeze(['galaxy', 'gold', 'prism', 'ice']), places: Object.freeze(['auto', 'frame', 'full', 'painted']),
  angle: Object.freeze({ min: 0, max: 180, start: 30 }), sweep: Object.freeze({ min: 0, max: 2, start: 0 }),
  maxStrokes: 200, maxPoints: 20000, size: Object.freeze({ min: 1, max: 40, start: 8 }) })
const startingFinish = () => ({ name: 'galaxy', angle: FINISH.angle.start, sweep: FINISH.sweep.start, place: 'auto', strokes: [] })
export const MAX_GLOWS = 12
/** A glow: x and y from 0 to 1 across the artwork, its colour, and its radius from 0.01 to 0.15 of the artwork's width. */
export const GLOW = Object.freeze({ minRadius: 0.01, maxRadius: 0.15, startRadius: 0.05, startColor: '#149aff' })

export const startingDesign = () => ({ ...Object.fromEntries(Object.entries(CONTROLS).map(([k, c]) => [k, c.start])), glows: [], eyes: { color: EYES.startColor, power: EYES.power.start, size: EYES.size.start }, finish: startingFinish() })

const KEYS = [...Object.keys(CONTROLS), 'glows', 'eyes'].sort().join()
/** What a look had before there was a glow of the eyes, and what it had before there was a sky: each is read as it was.
    The foil's finish may be missing from any of them: it is then the one every card had before (startingFinish). */
const EARLIER = 'foil,glows,pulse,sparkle,tilt', BEFORE_SKY = 'eyes,foil,glows,pulse,sparkle,speed,tilt'
const NO_SKY = Object.fromEntries(SKY.map(name => [name, 0]))
const COLOR = /^#[0-9a-f]{6}$/i
const round = (n, places) => { const r = Math.round(n * 10 ** places) / 10 ** places; return r === 0 ? 0 : r }

/** A design exactly as it is stored, or null if anything about it isn't as it must be: nothing is guessed or cut to fit. */
export function readDesign(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const { finish = startingFinish(), ...rest } = value
  if ('finish' in value && value.finish === undefined) return null
  value = rest
  const has = Object.keys(value).sort().join()
  if (has === EARLIER) { const { eyes, speed } = startingDesign(); value = { ...value, eyes, speed, ...NO_SKY } }
  else if (has === BEFORE_SKY) value = { ...value, ...NO_SKY }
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
  return (design.finish = readFinish(finish)) && design
}
function readFinish(finish) {
  if (!finish || typeof finish !== 'object' || Array.isArray(finish) || Object.keys(finish).sort().join() !== 'angle,name,place,strokes,sweep') return null
  const { name, angle, sweep, place, strokes } = finish
  if (!FINISH.names.includes(name) || !FINISH.places.includes(place)) return null
  for (const [n, { min, max }] of [[angle, FINISH.angle], [sweep, FINISH.sweep]]) if (!Number.isInteger(n) || n < min || n > max) return null
  if (!Array.isArray(strokes) || strokes.length > FINISH.maxStrokes) return null
  let left = FINISH.maxPoints * 2
  const read = []
  for (const stroke of strokes) {
    if (!stroke || typeof stroke !== 'object' || Array.isArray(stroke) || Object.keys(stroke).sort().join() !== 'erase,path,size') return null
    const { erase, size, path } = stroke
    if (typeof erase !== 'boolean' || typeof size !== 'number' || !Number.isFinite(size) || size < FINISH.size.min || size > FINISH.size.max
      || !Array.isArray(path) || path.length < 2 || path.length % 2 || path.length > left || !path.every(n => typeof n === 'number' && n >= 0 && n <= 1)) return null
    left -= path.length
    read.push({ erase, size: round(size, 1), path: path.map(n => round(n, 4)) })
  }
  return { name, angle: angle === 0 ? 0 : angle, sweep: sweep === 0 ? 0 : sweep, place, strokes: read }
}
const finishText = f => JSON.stringify([f.name, f.angle, f.sweep, f.place, f.strokes.map(s => [s.erase ? 1 : 0, s.size, s.path])])
const plainFinish = finishText(startingFinish())

/** A look as it is kept: with what it had before there was a sky, or a finish, as long as it has none of its own. So a tab
    still open on the site as it was, or the site put back, reads it. */
export function leanDesign(design) {
  const { finish, ...lean } = readDesign(design) ?? {}
  if (!finish) throw Error('Not a card design.')
  if (!hasSky(lean)) for (const name of SKY) delete lean[name]
  return finishText(finish) === plainFinish ? lean : { ...lean, finish }
}

/** One line of text for a design: the same design always gives the same line. (The eyes and the speed stand in it only when they
    were changed, the sky only when there is one, and the finish only when it isn't the plain one, so that every look from before
    keeps its line.) */
export function designText(design) {
  const d = readDesign(design)
  if (!d) throw Error('Not a card design.')
  const { color, power, size } = d.eyes, s = startingDesign(), finish = finishText(d.finish), other = finish !== plainFinish, sky = other || hasSky(d), more = sky || d.speed !== s.speed || color !== s.eyes.color || power !== s.eyes.power || size !== s.eyes.size
  return JSON.stringify([d.foil, d.sparkle, d.pulse, d.tilt, d.glows.map(g => [g.x, g.y, g.radius, g.color]), ...(more ? [[color, power, size], d.speed] : []), ...(sky ? [SKY.map(name => d[name])] : []), ...(other ? [JSON.parse(finish)] : [])])
}
export const sameDesign = (a, b) => designText(a) === designText(b)

/** The renderer's own settings (cozmc-card.js configure) for a design. eyes: where the artwork's eyes are (eyes.json); without
    them they stay as they are painted. Its own nebula stays off: it lies behind the picture, where it can't be seen. The sky
    is drawn with the sparkles, and the renderer draws and moves those only when it has some to draw: so with a sky and no
    sparkle it is told 1, and firstLayer says how much it really is. */
export const cardSettings = (design, eyes) => ({ foil: design.foil, stars: Math.max(hasSky(design) ? 1 : 0, Math.min(100, design.sparkle)), pulse: design.pulse, tilt: design.tilt, speed: design.speed,
  eyes: eyes?.length && design.eyes.power > 0 ? { at: eyes, ...design.eyes } : null,
  finish: design.finish.name, angle: design.finish.angle, sweep: design.finish.sweep, coverage: design.finish.place === 'painted' ? 'brush' : design.finish.place, strokes: design.finish.strokes,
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
      destroy() { first.destroy(); second?.destroy(); extra?.destroy?.() },
    }
  }
}

/** How long the renderer's clock takes until everything is where it began. */
export const LOOP_SECONDS = 8
/** Where the light is at `seconds` in a card's video, as poseAt(seconds, x, y): round an ellipse that starts and ends at rest. */
export function lightAt(design, seconds) {
  const a = 2 * Math.PI * (seconds % LOOP_SECONDS) / LOOP_SECONDS, far = design.tilt / 18
  return [seconds % LOOP_SECONDS, round(.96 * far * Math.sin(a), 6), round(.42 * far * (Math.cos(a) - 1), 6)]
}
/** The moment at which a card that stays still is shown, in seconds: in the middle of the first beat the eyes and
    the glows are at their brightest. */
export const stillAt = design => design.pulse > 0 || design.eyes.power > 0 ? 4 / design.speed : 0
/** Whether something on the card is there only at times: the light of the eyes and the glows, or a comet. A card that stops
    anywhere may not show it: it must stop at stillAt. */
export const comesAndGoes = design => design.pulse > 0 || design.eyes.power > 0 || design.comets > 0
