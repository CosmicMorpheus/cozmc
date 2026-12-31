/* Draws a Holo card's pictures on the server (docs/holo-mint.md): drawStill gives the PNG, drawMoving the
   MP4, each from an entry of holo-artworks.json, the places of its artwork's eyes (src/holo/eyes.json) and a design
   (src/holo/design.mjs), and nothing else.

   The card is drawn by the site's own renderer, public/holo/kit/, unchanged: its three scripts run here in a context
   of their own, on @napi-rs/canvas, with stand-ins for the few parts of a browser they touch. The lettering is Gelasio
   (netlify/fonts/, with its licence), which has Georgia's measurements: a server has no Georgia. It is the regular weight,
   as in a browser: the renderer asks for a medium Georgia, and there is none.

   The scripts, the frame, the logo and the fonts are read once and kept; one card is drawn at a time, the next waits. */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { createCanvas, GlobalFonts, Image } from '@napi-rs/canvas'
import { createH264MP4Encoder } from 'h264-mp4-encoder'
import eyes from '../../src/holo/eyes.json' with { type: 'json' }
import { addSecondLayer, cardSettings, firstLayer, LOOP_SECONDS, lightAt, readDesign, secondLayer, skyLevels, stillAt } from '../../src/holo/design.mjs'
import { createSky } from '../../src/holo/sky.mjs'

export const STILL = Object.freeze({ width: 1080, height: 1512 })
/** The moving picture: 20 frames a second are smooth for a light this slow, last equally long on every usual screen (60 or
    120 a second), and are a third less work than 30. */
export const MOVING = Object.freeze({ width: 720, height: 1008, fps: 20, seconds: LOOP_SECONDS })
/** An MP4 has no transparency: the corners outside the card's rounded edge are the renderer's own card black. */
export const CORNERS = '#050710'

const KIT = 'public/holo/kit'
const FILES = {
  scripts: ['galaxy.js', 'nebula.js', 'cozmc-card.js'].map(f => `${KIT}/${f}`),
  frame: `${KIT}/assets/cozmc-holographic-card.png`, logo: `${KIT}/assets/cozmc-logo-seamed.png`,
  // Arial is only for "ART BY", on a card whose artist has no signature picture
  fonts: { Georgia: 'netlify/fonts/Gelasio-Regular.ttf', Arial: 'node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf' },
}

/** The folder the site's files are in: where a deployed function starts (netlify.toml's included_files keep their
    paths there), or this file's own repository. */
let root
function siteFolder() {
  if (root) return root
  const here = at => existsSync(join(at, FILES.scripts[0]))
  let at = process.cwd()
  if (!here(at)) for (at = dirname(fileURLToPath(import.meta.url)); !here(at) && at !== dirname(at);) at = dirname(at)
  if (!here(at)) throw Error('The card renderer is not here.')
  return (root = at)
}
const read = path => readFile(join(siteFolder(), path))

/** An artwork's own file, which must be exactly the one the list was made with. */
async function listedFile({ path, sha256 }) {
  if (!/^(\/[a-z0-9][a-z0-9._-]*)+\.(webp|png)$/i.test(path)) throw Error('Not an artwork file.')
  const bytes = await read(`public${path}`)
  if (createHash('sha256').update(bytes).digest('hex') !== sha256) throw Error('An artwork file is not the listed one.')
  return bytes
}

/* The browser parts the renderer touches. Nothing moves, listens or loads here by itself: a card is posed and read back. */
const nothing = () => {}
class Watcher { observe() {} disconnect() {} }
class Happening { constructor(type) { this.type = type } }
class El {
  style = { setProperty: nothing }
  clientWidth = 0
  isConnected = false
  #attributes = new Map()
  setAttribute(name, value) { this.#attributes.set(name, String(value)) }
  getAttribute(name) { return this.#attributes.get(name) ?? null }
  hasAttribute(name) { return this.#attributes.has(name) }
  removeAttribute(name) { this.#attributes.delete(name) }
  addEventListener() {}
  dispatchEvent() { return true }
  attachShadow() {
    const canvas = makeCanvas()
    this.shadowRoot = { set innerHTML(_html) {}, querySelector: what => what === 'canvas' ? canvas : null }
    return this.shadowRoot
  }
}
function makeCanvas() {
  const canvas = createCanvas(300, 150)
  canvas.style = {}
  canvas.toBlob = done => { canvas.encode('png').then(done, () => done(null)) }
  return canvas
}

/** The renderer, loaded once: `pictures` is what its cards' addresses stand for, `layer` the card being drawn. */
let loading
const renderer = () => (loading ??= (async () => {
  const [scripts, frame, logo] = await Promise.all([Promise.all(FILES.scripts.map(read)), read(FILES.frame), read(FILES.logo)])
  for (const [name, path] of Object.entries(FILES.fonts)) {
    if (!GlobalFonts.register(await read(path), name)) throw Error(`The font for ${name} could not be read.`)
  }
  const at = 'file:///holo/', pictures = new Map([[`${at}frame`, frame], [`${at}logo`, logo]]), defined = new Map()
  const win = {
    console, URL, setTimeout, clearTimeout, AbortController, HTMLElement: El, Event: Happening, CustomEvent: Happening,
    ResizeObserver: Watcher, IntersectionObserver: Watcher, devicePixelRatio: 1, requestAnimationFrame: () => 1, cancelAnimationFrame: nothing,
    matchMedia: () => ({ matches: true, addEventListener: nothing }),
    customElements: { get: name => defined.get(name), define: (name, element) => { defined.set(name, element) } },
    document: { baseURI: at, currentScript: { src: `${at}kit.js` }, hidden: false, addEventListener: nothing,
      createElement: name => name === 'canvas' ? makeCanvas() : new El() },
    COZMC_ASSETS: { 'cozmc-holographic-card.png': `${at}frame`, 'cozmc-logo-seamed.png': `${at}logo` },
    Image: class extends Image { set src(address) { super.src = pictures.get(address) } },
  }
  win.window = win
  vm.createContext(win)
  const now = { layer: null }
  FILES.scripts.forEach((path, i) => {
    vm.runInContext(scripts[i].toString('utf8'), win, { filename: path })
    if (i === 0) addSecondLayer(win, () => now.layer)
  })
  return { Card: defined.get('cozmc-card'), pictures, now, at, win }
})().catch(error => { loading = undefined; throw error }))

/** Runs one drawing after another: two at once would need twice the memory, and share the renderer's own surfaces. */
let last = Promise.resolve()
function oneAtATime(run) {
  const result = last.then(run)
  last = result.catch(nothing)
  return result
}

/** The card itself, ready to be posed, for as long as `use` runs. */
async function withCard(entry, given, use) {
  const design = readDesign(given)
  if (!design) throw Error('Not a card design.')
  const { Card, pictures, now, at, win } = await renderer()
  const art = await listedFile(entry.art), signature = entry.signature ? await listedFile(entry.signature) : null
  pictures.set(`${at}art`, art)
  if (signature) pictures.set(`${at}signature`, signature)
  // what the Studio's page gives the renderer (HoloStudio.tsx, maker), the soft light always exact: nothing here is hurried
  const sky = createSky(win, entry.seed2), levels = skyLevels(design)
  now.layer = { seed: entry.seed2, amount: () => secondLayer(design), stars: () => firstLayer(design),
    under: (c, o) => sky.see(c, o, levels), over: (c, o) => sky.draw(c, o, levels, stillAt(design), false), destroy: () => sky.destroy() }
  const card = new Card()
  try {
    card.configure({ character: entry.title, collection: entry.cardLine, artist: entry.artist, art: `${at}art`,
      signature: signature ? `${at}signature` : '', seed: entry.seed, ...cardSettings(design, eyes[entry.id]), paused: true })
    card.connectedCallback()
    await card.ready
    return await use(card, design)
  } finally {
    card.disconnectedCallback()
    pictures.delete(`${at}art`); pictures.delete(`${at}signature`)
    now.layer = null
  }
}

/** The card's picture: a PNG with see-through corners, the card at rest; if its eyes or its glows light up, at their brightest (stillAt). */
export const drawStill = (entry, given) => oneAtATime(() => withCard(entry, given, async (card, design) => Buffer.from(await card.toPNG(STILL.width, stillAt(design)))))

/** The moving picture's frames of a card: frame(seconds) gives the pixels (RGBA), which the next frame overwrites. */
function frames(card, design) {
  const { width, height } = MOVING
  card.clientWidth = width / 1.5                      // the renderer draws 1.5 pixels for each of the page's
  card._resize(true)
  if (card._canvas.width !== width || card._canvas.height !== height) throw Error('The card has another size.')
  const flat = createCanvas(width, height), c = flat.getContext('2d', { willReadFrequently: true })
  return seconds => {
    card.poseAt(...lightAt(design, seconds))
    c.fillStyle = CORNERS
    c.fillRect(0, 0, width, height)
    c.drawImage(card._canvas, 0, 0)
    return flat.data()
  }
}
/** The pixels of the moving picture at some moments, before the video makes them smaller (for the tests). */
export const drawFrames = (entry, given, times) => oneAtATime(() => withCard(entry, given, (card, design) => {
  const frame = frames(card, design)
  return times.map(seconds => Buffer.from(frame(seconds)))
}))

/** The card in the light, 8 seconds that end where they began: an H.264 MP4 without sound. */
export const drawMoving = (entry, given) => oneAtATime(() => withCard(entry, given, async (card, design) => {
  const { width, height, fps, seconds } = MOVING, frame = frames(card, design)
  const video = await createH264MP4Encoder()
  try {
    Object.assign(video, { width, height, frameRate: fps, quantizationParameter: 24, speed: 4, groupOfPictures: fps * 2 })
    video.initialize()
    for (let i = 0; i < fps * seconds; i++) {
      video.addFrameRgba(frame(i / fps))
      if (i % 8 === 7) await new Promise(setImmediate)  // let the function's other work (its database connection) have a turn
    }
    return Buffer.from(video.finalize())
  } finally {
    video.delete()
    video.FS.unlink(video.outputFilename)
  }
}))
