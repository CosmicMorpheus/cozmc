/* The Studio's sky: moving light over a card's picture, in the manner of the renderer's own nebula (public/holo/kit/nebula.js).
   The renderer's nebula lies behind a cut-out portrait, and the gallery's pictures have no cut-out, so it could never show.
   These are drawn over the picture instead, as light (screen), and less where the picture itself is bright: its figure stays
   clear, and the sky seems to lie behind it.

     nebula     two drifting clouds of colour, made for each card from its seed
     currents   the renderer's own blue and green currents (CozmcSky)
     starlight  the renderer's own twinkling stars (CozmcSky)
     aurora     curtains of light that wave across the picture
     stardust   motes that float and glint
     comets     shooting stars

   Everything repeats every 8 seconds, as the renderer's clock does, and is a pure function of the time: a still card
   (poseAt) is always the same picture. The renderer's files stay as supplied: this is drawn through the galaxy it asks its
   window for (addSecondLayer in design.mjs). */

const TAU = Math.PI * 2
/** The names of the levels, each 0 to 100. */
export const SKY = Object.freeze(['nebula', 'currents', 'starlight', 'aurora', 'stardust', 'comets'])
export const hasSky = levels => SKY.some(name => levels[name] > 0)

/** The side of the square everything is drawn in (the renderer's nebula uses the same). */
const SIDE = 870
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const random = seed => { let n = seed >>> 0; return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296) }
const rgb = hex => [1, 3, 5].map(i => Number.parseInt(hex.slice(i, i + 2), 16))

/** A cloud: smooth noise in a few sizes, thin in places and dense in others, coloured from three colours, fading out at its edges. */
function cloud(doc, seed, colors) {
  const size = 176, rand = random(seed), grid = 64, lattice = new Float32Array(grid * grid * 2).map(rand)
  const noise = (x, y, layer) => {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const at = (i, j) => lattice[((j & 63) * grid + (i & 63)) * 2 + layer]
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v
  }
  const fbm = (x, y, layer) => .5 * noise(x, y, layer) + .27 * noise(x * 2.1 + 9, y * 2.1 + 4, layer) + .15 * noise(x * 4.3 + 2, y * 4.3 + 7, layer) + .08 * noise(x * 8.7, y * 8.7, layer)
  const canvas = doc.createElement('canvas'); canvas.width = canvas.height = size
  const c = canvas.getContext('2d'), image = c.createImageData(size, size), [a, b, d] = colors.map(rgb)
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = i / size * 5, y = j / size * 5
    const wx = x + 1.6 * (fbm(x + 3, y + 8, 1) - .5), wy = y + 1.6 * (fbm(x + 6, y + 1, 1) - .5)   // (bent, so that it has wisps)
    const dense = fbm(wx, wy, 0), hue = fbm(x * .6 + 11, y * .6 + 5, 1)
    const edge = smooth(0, .2, Math.min(i, j, size - 1 - i, size - 1 - j) / size)
    const light = smooth(.4, .72, dense), core = smooth(.62, .8, dense) * .55
    const m = smooth(.38, .62, hue), k = (j * size + i) * 4
    for (let n = 0; n < 3; n++) {
      const tint = hue < .5 ? a[n] + (b[n] - a[n]) * smooth(.3, .5, hue) : b[n] + (d[n] - b[n]) * m
      image.data[k + n] = tint + (255 - tint) * core
    }
    image.data[k + 3] = 255 * light * edge
  }
  c.putImageData(image, 0, 0)
  return canvas
}

/** A soft dot, with four rays if it is a star (as the renderer's own). */
function dot(doc, color, star) {
  const canvas = doc.createElement('canvas'); canvas.width = canvas.height = 64
  const c = canvas.getContext('2d'); c.translate(32, 32)
  const g = c.createRadialGradient(0, 0, 0, 0, 0, 32)
  g.addColorStop(0, '#ffffff'); g.addColorStop(.14, color + 'e0'); g.addColorStop(.4, color + '50'); g.addColorStop(1, color + '00')
  c.fillStyle = g; c.fillRect(-32, -32, 64, 64)
  if (star) {
    c.fillStyle = '#ffffff'
    for (let i = 0; i < 4; i++) { c.rotate(TAU / 4); c.beginPath(); c.moveTo(-3, 0); c.quadraticCurveTo(-.8, -3, 0, -30); c.quadraticCurveTo(.8, -3, 3, 0); c.fill() }
  }
  return canvas
}

/** A curtain's light, one pixel wide: brightest just above its lower edge, fading far upward. */
function ray(doc, color) {
  const canvas = doc.createElement('canvas'); canvas.width = 1; canvas.height = 64
  const c = canvas.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 64)
  g.addColorStop(0, color + '00'); g.addColorStop(.55, color + '50'); g.addColorStop(.86, color + 'ff'); g.addColorStop(.93, '#ffffffd0'); g.addColorStop(1, color + '00')
  c.fillStyle = g; c.fillRect(0, 0, 1, 64)
  return canvas
}

const DUST = ['#ffe2a8', '#b9f4ff', '#9af9d5', '#d8c2ff'], CURTAINS = ['#3dff8a', '#27e0d0', '#9a6bff']
/** The comets: where each starts, which way it goes (radians), how far, when in the 8 seconds it is halfway, and how large.
    The first is in flight at 0 and the second at 2, where a card that stays still is mostly shown (stillAt in design.mjs). */
const COMETS = [[.86, .1, 2.5, .62, 0, 1], [.2, .08, .8, .58, 2, .85], [.95, .42, 2.75, .5, 4.4, .7], [.4, .04, 1.1, .5, 5.7, .8], [.62, .2, 2.3, .44, 7, .6]]

/** The sky of one card. win: the window with the renderer's CozmcSky; seed: the card's, for its clouds and dust. */
export function createSky(win, seed) {
  let layer, work, mask, made
  const surface = size => { const canvas = win.document.createElement('canvas'); canvas.width = canvas.height = size; return canvas }
  function make() {
    const rand = random(seed ^ 0x51f15e), doc = win.document
    made = {
      clouds: [cloud(doc, seed ^ 0x9e3779b9, ['#1a4dff', '#22c8ff', '#8a4dff']), cloud(doc, seed ^ 0x7f4a7c15, ['#18d6a8', '#62ff3a', '#ff5cc4'])],
      dots: DUST.map(color => dot(doc, color, false)), stars: DUST.map(color => dot(doc, color, true)), rays: CURTAINS.map(color => ray(doc, color)),
      dust: Array.from({ length: 170 }, (_, i) => ({ x: rand() * SIDE, y: rand() * SIDE, size: 9 + rand() ** 3 * 40, color: Math.floor(rand() * DUST.length), star: i % 9 === 0,
        a: 12 + rand() * 46, b: 10 + rand() * 38, m: 1 + Math.floor(rand() * 2), n: 1 + Math.floor(rand() * 2), p: rand() * TAU, q: rand() * TAU, rate: 1 + Math.floor(rand() * 3), depth: .3 + rand() })),
    }
  }

  /** Looks at the picture before any light is on it: where it is bright, the sky will show less. Once for a card. */
  function see(c, { art }) {
    if (mask) return
    mask = surface(48)
    const m = mask.getContext('2d', { willReadFrequently: true }), k = c.canvas.width / 1000
    try {
      m.drawImage(c.canvas, art.x * k, art.y * k, art.size * k, art.size * k, 0, 0, 48, 48)
      const image = m.getImageData(0, 0, 48, 48), d = image.data
      for (let i = 0; i < d.length; i += 4) {
        const bright = (.299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2]) / 255
        d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 255 * (1 - .78 * smooth(.16, .58, bright))
      }
      m.putImageData(image, 0, 0)
    } catch { m.fillStyle = '#fff'; m.fillRect(0, 0, 48, 48) }   // a picture that can't be read: the sky shows evenly
  }

  function nebula(c, level, phase, tilt) {
    made.clouds.forEach((tex, i) => {
      const way = i ? -1 : 1, side = SIDE * (i ? 1.62 : 1.38), depth = i ? 26 : 14
      c.save()
      c.translate(SIDE / 2 + 34 * Math.cos(way * phase + i * 2) - tilt.x * depth, SIDE / 2 + 28 * Math.sin(way * phase + i * 2) - tilt.y * depth)
      c.rotate(way * .09 * Math.sin(phase + i))
      c.globalAlpha = level * (i ? .62 : .8) * (.8 + .2 * Math.cos(phase + i * 2.4))
      c.drawImage(tex, -side / 2, -side / 2, side, side)
      c.restore()
    })
  }
  function aurora(c, level, phase) {
    work ??= surface(160)
    const w = work.getContext('2d')
    w.globalCompositeOperation = 'source-over'; w.clearRect(0, 0, 160, 160); w.globalCompositeOperation = 'lighter'
    made.rays.forEach((strip, i) => {
      const dir = i % 2 ? -1 : 1
      for (let x = 0; x < 160; x += 2) {
        const foot = 50 + 27 * i + 13 * Math.sin(x * .047 + dir * phase + i * 2.1) + 7 * Math.sin(x * .11 - dir * 2 * phase + i)
        const tall = 46 + 20 * Math.sin(x * .033 + dir * phase + i * 4)
        const fold = (.5 + .5 * Math.sin(x * .31 + dir * 3 * phase + i)) * (.72 + .28 * Math.sin(x * .045 - dir * phase + i * 1.7))
        w.globalAlpha = (.3 + .7 * fold) * (.9 - .17 * i) * smooth(0, 14, Math.min(x, 158 - x))
        w.drawImage(strip, x, foot - tall, 2, tall + 5)
      }
    })
    c.globalAlpha = Math.min(1, level * 1.5)
    c.imageSmoothingQuality = 'high'
    c.drawImage(work, 0, 0, SIDE, SIDE)
  }
  function stardust(c, level, phase, tilt) {
    for (const p of made.dust) {
      const glint = (.5 + .5 * Math.cos(p.rate * phase + p.p * 3)) ** 3
      const size = p.size * (.6 + .7 * glint)
      const x = p.x + p.a * Math.sin(p.m * phase + p.p) - tilt.x * 22 * p.depth, y = p.y + p.b * Math.cos(p.n * phase + p.q) - tilt.y * 22 * p.depth
      c.globalAlpha = Math.min(1, level * (.38 + 1.1 * glint))
      c.drawImage((p.star ? made.stars : made.dots)[p.color], x - size / 2, y - size / 2, size, size)
    }
  }
  function comets(c, level, time) {
    const count = Math.max(1, Math.ceil(level * COMETS.length))
    c.lineCap = 'round'
    for (const [x0, y0, way, far, mid, size] of COMETS.slice(0, count)) {
      const since = ((time - mid + 12) % 8) - 4, t = since / 1.5 + .5   // 1.5 s in flight, halfway at `mid`
      if (t <= 0 || t >= 1) continue
      const dx = Math.cos(way), dy = Math.sin(way), run = far * SIDE * (t * t * (3 - 2 * t))
      const x = x0 * SIDE + dx * run, y = y0 * SIDE + dy * run, tail = 340 * size * Math.sin(Math.PI * t), light = Math.sin(Math.PI * t) ** .6 * Math.min(1, .5 + level * .7)
      const g = c.createLinearGradient(x, y, x - dx * tail, y - dy * tail)
      g.addColorStop(0, '#ffffff'); g.addColorStop(.12, '#bfeaffcc'); g.addColorStop(.5, '#58a8ff55'); g.addColorStop(1, '#3d7bff00')
      c.globalAlpha = light; c.strokeStyle = g
      for (const wide of [16, 6]) { c.globalAlpha = light * (wide > 6 ? .35 : 1); c.lineWidth = wide * size; c.beginPath(); c.moveTo(x, y); c.lineTo(x - dx * tail, y - dy * tail); c.stroke() }
      const head = 120 * size
      c.drawImage(made.stars[1], x - head / 2, y - head / 2, head, head)
    }
  }

  /** Draws the sky over the picture. c: the card's canvas, in the renderer's 1000 by 1400; o: what the renderer gives its galaxy. */
  function draw(c, o, levels) {
    if (!hasSky(levels)) return
    if (!made) make()
    const size = Math.min(768, Math.max(256, Math.round(c.canvas.width * o.art.size / 1000 / 16) * 16))
    if (layer?.width !== size) layer = surface(size)
    const l = layer.getContext('2d'), phase = TAU * (o.time % 8) / 8, tilt = { x: o.x || 0, y: o.y || 0 }
    l.setTransform(size / SIDE, 0, 0, size / SIDE, 0, 0)
    l.globalCompositeOperation = 'source-over'; l.globalAlpha = 1
    l.clearRect(0, 0, SIDE, SIDE)
    l.globalCompositeOperation = 'screen'
    if (levels.nebula) nebula(l, levels.nebula / 100, phase, tilt)
    if (levels.aurora) aurora(l, levels.aurora / 100, phase)
    const own = (twinkle, energy, time = o.time, grow = 1) => {   // the renderer's own sky, over the picture
      if (!(twinkle || energy) || !win.CozmcSky) return
      l.save()
      win.CozmcSky(l, { x: SIDE * (1 - grow) / 2, y: SIDE * (1 - grow) / 2, size: SIDE * grow }, { nebula: 100, twinkle, energy, flow: 50 }, time, time)
      l.restore()
      l.globalCompositeOperation = 'screen'
    }
    own(0, levels.currents)
    // clouds, curtains and currents give way to the picture's bright parts; the points of light after this are small and stay whole
    if (mask) { l.globalCompositeOperation = 'destination-in'; l.globalAlpha = 1; l.imageSmoothingQuality = 'high'; l.drawImage(mask, 0, 0, SIDE, SIDE); l.globalCompositeOperation = 'screen' }
    own(levels.starlight, 0)
    own(levels.starlight, 0, (o.time + 3) % 8, 1.5)   // and once more, larger and at another moment: other stars are lit
    if (levels.stardust) stardust(l, levels.stardust / 100, phase, tilt)
    if (levels.comets) comets(l, levels.comets / 100, o.time % 8)
    c.save()
    c.globalCompositeOperation = 'screen'
    c.beginPath(); c.rect(o.art.x, o.art.y, o.art.size, o.art.size); c.clip()
    c.drawImage(layer, o.art.x, o.art.y, o.art.size, o.art.size)
    c.restore()
  }
  return { see, draw, destroy() { if (layer) layer.width = 0; if (work) work.width = 0; layer = work = made = undefined } }
}
