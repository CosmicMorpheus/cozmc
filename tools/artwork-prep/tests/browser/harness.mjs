/** Shared helpers for the real-browser tests (tests/browser/*.browser.mjs).
 *
 *  These are REAL-BROWSER tests: Chromium through Playwright, the real tools/serve.py started on a free
 *  127.0.0.1 port, the real kit renderer, adapter and review page, and a prepared output's public folder.
 *  Nothing in the prepared folder is edited: a test that needs something to go wrong changes the browser's
 *  requests (Playwright interception), never a file.
 *
 *  Each test file is run on its own (`node tests/browser/<name>.browser.mjs`), prints one line per check and
 *  "N of M checks passed", writes evidence/browser/results/<name>.json, and exits non-zero on a failed check.
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
export const { chromium } = require('playwright')
const PLAYWRIGHT_VERSION = require('playwright/package.json').version

export const TOOL = path.resolve(fileURLToPath(new URL('../../', import.meta.url)))
/** The prepared output under test. COZMC_BROWSER_OUT points the suite at another prepared folder. */
export const OUT = path.resolve(process.env.COZMC_BROWSER_OUT || path.join(TOOL, 'out', 'prepared'))
export const PUBLIC = path.join(OUT, 'public')
/** Where results, logs and screenshots go. COZMC_BROWSER_EVIDENCE moves them (used for a run on another output). */
export const EVIDENCE = path.resolve(process.env.COZMC_BROWSER_EVIDENCE || path.join(TOOL, 'evidence', 'browser'))
export const CATALOG = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'catalog.json'), 'utf8'))

/** The card's fixed geometry in its own 1000 x 1400 units (kit/cozmc-card.js: portrait, and the signature fit). */
export const ART = Object.freeze({ x: 59, y: 228, size: 882 })
export const SIGNATURE_SLOT = Object.freeze({ x: 584, y: 1233, w: 202, h: 106 })
export const KIT_IMAGES = Object.freeze(['/kit/assets/cozmc-holographic-card.png', '/kit/assets/cozmc-logo-seamed.png'])

export const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

// ---- the local server ----

/** Starts tools/serve.py on a free port (it prints the address it bound) and resolves once it is serving. */
export function startServer({ csp = false, publicDir = PUBLIC } = {}) {
  return new Promise((resolve, reject) => {
    const args = ['-B', path.join(TOOL, 'tools', 'serve.py'), '--public', publicDir, '--port', '0']
    if (csp) args.push('--csp')
    const child = spawn('python3', args, { cwd: TOOL, env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } })
    let printed = ''
    const stop = () => new Promise(done => {
      if (child.exitCode !== null || child.signalCode !== null) return done()
      child.once('exit', () => done())
      child.kill()
    })
    child.stdout.on('data', chunk => {
      printed += chunk
      const match = /^Serving on (http:\/\/127\.0\.0\.1:(\d+))\/$/m.exec(printed)
      if (match) resolve({ origin: match[1], port: Number(match[2]), stop })
    })
    child.once('error', reject)
    child.once('exit', code => reject(new Error(`serve.py exited with ${code} before serving`)))
  })
}

// ---- recording ----

/** One test file's checks. Every check records what was expected and what was seen, pass or fail. */
export class Report {
  constructor(name, title) {
    this.name = name
    this.title = title
    this.checks = []
    this.notTested = []
    this.notes = []
    this.environment = null
    this.started = Date.now()
    console.log(`# ${name}: ${title}`)
  }

  check(id, what, expected, actual, pass) {
    this.checks.push({ id, what, expected, actual, pass: pass === true })
    console.log(`${pass === true ? 'ok  ' : 'FAIL'} ${id} ${what}${pass === true ? '' : `\n     expected: ${JSON.stringify(expected)}\n     actual:   ${JSON.stringify(actual)}`}`)
    return pass === true
  }

  /** A check on a value that must equal `expected` exactly (compared as JSON). */
  equal(id, what, expected, actual) {
    return this.check(id, what, expected, actual, JSON.stringify(actual) === JSON.stringify(expected))
  }

  /** Runs one part of a test file. If it throws (a wait timed out, a click found nothing), that is recorded as a
   *  failed check of its own and the parts after it still run. */
  async section(id, body) {
    try {
      await body()
    } catch (error) {
      this.check(`${id}.completed`, 'this part of the test ran to its end', 'no exception', String(error?.message || error).split('\n')[0].slice(0, 300), false)
    }
  }

  skip(id, what, reason) {
    this.notTested.push({ id, what, reason })
    console.log(`NOT TESTED ${id} ${what}: ${reason}`)
  }

  note(text) {
    this.notes.push(text)
    console.log(`note: ${text}`)
  }

  /** Writes the result file, prints the count and sets the exit code. */
  finish() {
    const passed = this.checks.filter(check => check.pass).length
    const result = {
      file: `tests/browser/${this.name}.browser.mjs`, title: this.title, kind: 'real-browser test',
      preparedOutput: path.relative(TOOL, OUT), environment: this.environment,
      seconds: Math.round((Date.now() - this.started) / 100) / 10,
      passed, total: this.checks.length, checks: this.checks, notTested: this.notTested, notes: this.notes,
    }
    fs.mkdirSync(path.join(EVIDENCE, 'results'), { recursive: true })
    fs.writeFileSync(path.join(EVIDENCE, 'results', `${this.name}.json`), `${JSON.stringify(result, null, 2)}\n`)
    console.log(`${passed} of ${this.checks.length} checks passed`)
    // A file that could run nothing must say why (skip); otherwise an empty result is a failure.
    if (passed !== this.checks.length || (this.checks.length === 0 && this.notTested.length === 0)) process.exitCode = 1
  }
}

/** Runs one test file's body with a server and a browser, and always stops both.
 *  A crash in the body is itself recorded as a failed check, so it can never pass silently. */
export async function runBrowserTest(name, title, body, { csp = false } = {}) {
  const report = new Report(name, title)
  let server = null
  let browser = null
  try {
    server = await startServer({ csp })
    browser = await chromium.launch()
    report.environment = {
      chromium: browser.version(), playwright: PLAYWRIGHT_VERSION, node: process.version,
      os: `${os.type()} ${os.release()} ${os.arch()}`, headless: true, serverCsp: csp,
    }
    await body({ report, browser, origin: server.origin })
  } catch (error) {
    report.check('crash', 'the test file ran to its end', 'no exception', String(error?.stack || error).slice(0, 2000), false)
  } finally {
    await browser?.close().catch(() => {})
    await server?.stop()
    report.finish()
  }
}

// ---- pages ----

/** Collects what a page says and asks for. Nothing here changes the page. */
export function watch(page) {
  const log = { errors: [], warnings: [], pageErrors: [], requests: [], failed: [], dialogs: 0 }
  page.on('console', message => {
    const entry = { text: message.text(), url: message.location()?.url || '' }
    if (message.type() === 'error') log.errors.push(entry)
    else if (message.type() === 'warning') log.warnings.push(entry)
  })
  page.on('pageerror', error => log.pageErrors.push(String(error?.message || error)))
  page.on('request', request => log.requests.push({ url: request.url(), type: request.resourceType(), method: request.method(), request }))
  page.on('requestfailed', request => log.failed.push({ url: request.url(), type: request.resourceType(), reason: request.failure()?.errorText || '' }))
  page.on('dialog', dialog => { log.dialogs++; dialog.dismiss().catch(() => {}) })
  return log
}

/** A context whose pages cannot reach anything but the local server: every other http(s) request is stopped
 *  before it leaves, and counted in `context.remoteAttempts`. So is EVERY WebSocket, whatever its address: the
 *  page and the adapter open none, the local server speaks none, and neither page.on('request') nor
 *  context.route() sees one. It is closed before it connects. The helpers in pageHelpers are added to each page.
 *
 *  Still not seen here: WebRTC, and a DNS lookup or connection the browser makes ahead of a request. */
export async function newContext(browser, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1, ...options })
  context.remoteAttempts = []
  await context.route(url => /^https?:$/.test(url.protocol) && url.hostname !== '127.0.0.1', route => {
    context.remoteAttempts.push(route.request().url())
    return route.abort()
  })
  await context.routeWebSocket(/.*/, socket => {
    context.remoteAttempts.push(socket.url())
    return socket.close()
  })
  await context.addInitScript(pageHelpers)
  return context
}

/** Path of a request URL on the local server, or the whole URL when it is not on it. */
export const localPath = (url, origin) => (url.startsWith(`${origin}/`) ? url.slice(origin.length) : url)

export const artworkById = id => CATALOG.artworks.find(artwork => artwork.id === id)
export const primaryOf = artwork => artwork.variants[artwork.variants.length - 1]

/** Opens the review page and waits for its first settled state ('holo' unless told otherwise). */
export async function openPreview(page, origin, { query = '', state = 'holo' } = {}) {
  await page.goto(`${origin}/web/preview/${query}`)
  await waitForState(page, state)
}

/** Waits until the page's status line reports `state`. Polls on a timer, never on animation frames, so the
 *  waiting itself does not show up in a frame count. */
export function waitForState(page, state, timeout = 15000) {
  return page.waitForFunction(wanted => document.getElementById('status')?.dataset.state === wanted, state, { polling: 50, timeout })
}

/** Waits until the static image in the mount has arrived and decoded. */
export function waitForImage(page, timeout = 15000) {
  return page.waitForFunction(() => {
    const image = document.querySelector('#mount img')
    return Boolean(image && image.complete && image.naturalWidth > 0)
  }, null, { polling: 50, timeout })
}

/** Chooses an artwork in the page's select and waits for the card of that artwork to be shown. */
export async function selectArtwork(page, artworkId, state = 'holo') {
  await page.selectOption('#artwork', artworkId)
  await waitForState(page, state)
}

/** Sets a range input the way a person's drag would: the value, then the input event the page listens for. */
export function setSlider(page, id, value) {
  return page.evaluate(([key, next]) => {
    const input = document.getElementById(key)
    input.value = String(next)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }, [id, value])
}

/** Foil and shimmer off and motion paused: the card is then exactly its cached foreground (frame, text, art, signature). */
export async function plainStill(page) {
  await setSlider(page, 'foil', 0)
  await setSlider(page, 'stars', 0)
  if (await page.getAttribute('#pause', 'aria-pressed') !== 'true') await page.click('#pause')
}

/** Added to every page before its own scripts: measuring helpers under window.__t, a frame counter, and counters
 *  for policy violations and unhandled rejections. It only observes; the page's own code never reads it. */
export function pageHelpers() {
  const t = { frames: 0, frameRequests: 0, cspViolations: [], unhandled: 0 }
  // Count animation frames the page asks for and gets.
  const nativeRaf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = callback => {
    t.frameRequests++
    return nativeRaf(time => { t.frames++; callback(time) })
  }
  document.addEventListener('securitypolicyviolation', event => {
    t.cspViolations.push({ directive: event.violatedDirective, blocked: String(event.blockedURI).slice(0, 120) })
  })
  window.addEventListener('unhandledrejection', () => { t.unhandled++ })

  const surface = (width, height) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    return canvas.getContext('2d', { willReadFrequently: true })
  }
  /** Pixels of anything drawable, at its own size or scaled to width x height (high-quality smoothing, as the card uses). */
  t.pixels = (source, width = source.width, height = source.height) => {
    if (source instanceof ImageData) {
      const own = surface(source.width, source.height)
      own.putImageData(source, 0, 0)
      source = own.canvas
    }
    const ctx = surface(width, height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(source, 0, 0, width, height)
    return ctx.getImageData(0, 0, width, height)
  }
  t.decode = async blob => t.pixels(await createImageBitmap(blob))
  t.fetchBitmap = async url => createImageBitmap(await (await fetch(url, { credentials: 'omit' })).blob())
  t.crop = (image, x, y, w, h) => {
    const ctx = surface(image.width, image.height)
    ctx.putImageData(image, 0, 0)
    return ctx.getImageData(x, y, w, h)
  }
  /** Mean absolute difference of the red, green and blue values of two images of one size (0..255). */
  t.mad = (a, b) => {
    if (a.width !== b.width || a.height !== b.height) throw new Error('size differs')
    let sum = 0
    for (let i = 0; i < a.data.length; i += 4) {
      sum += Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])
    }
    return sum / (a.width * a.height * 3)
  }
  /** Largest difference of any one value, alpha included. 0 means the two images are pixel-identical. */
  t.maxDiff = (a, b) => {
    if (a.width !== b.width || a.height !== b.height) throw new Error('size differs')
    let max = 0
    for (let i = 0; i < a.data.length; i++) max = Math.max(max, Math.abs(a.data[i] - b.data[i]))
    return max
  }
  /** How many different colours an image holds, and how far its values spread. */
  t.variety = image => {
    const seen = new Set()
    let low = 255
    let high = 0
    for (let i = 0; i < image.data.length; i += 4) {
      seen.add((image.data[i] << 16) | (image.data[i + 1] << 8) | image.data[i + 2])
      for (let k = 0; k < 3; k++) {
        low = Math.min(low, image.data[i + k])
        high = Math.max(high, image.data[i + k])
      }
    }
    return { colours: seen.size, spread: high - low }
  }
  t.hash = image => {
    let h = 2166136261
    for (let i = 0; i < image.data.length; i++) h = Math.imul(h ^ image.data[i], 16777619)
    return (h >>> 0).toString(16).padStart(8, '0')
  }
  t.card = () => document.querySelector('#mount cozmc-card')
  t.cardCanvas = (card = t.card()) => card.shadowRoot.querySelector('canvas')
  /** The card as it is on screen now: a copy of its canvas (the canvas itself is never read back). */
  t.shown = (card = t.card()) => t.pixels(t.cardCanvas(card))
  /** The art window of an image of the whole card, whatever its size. */
  t.artWindow = image => {
    const k = image.width / 1000
    return t.crop(image, Math.round(59 * k), Math.round(228 * k), Math.round(882 * k), Math.round(882 * k))
  }
  t.tilt = (card = t.card()) => {
    const value = t.cardCanvas(card).style.transform
    const read = name => { const m = new RegExp(`${name}\\((-?[0-9.e-]+)deg\\)`).exec(value); return m ? Number(m[1]) : 0 }
    return { transform: value, rotateX: read('rotateX'), rotateY: read('rotateY') }
  }
  /** Runs `work` while the page keeps producing frames. Chromium encodes canvas.toBlob (which toPNG ends in) in
      idle time between frames; a page that is drawing nothing waits for a timeout of one to several seconds
      instead. These frames are not counted in t.frames. */
  t.withFrames = async work => {
    let on = true
    const loop = () => { if (on) nativeRaf(loop) }
    loop()
    try {
      return await work()
    } finally {
      on = false
    }
  }
  /** A flat still of the card at `width`, decoded. */
  t.still = (card, width, time = 0) => t.withFrames(async () => t.decode(await card.toPNG(width, time)))
  /** The element and the elements round it, outwards (through a shadow root to its host). */
  const selfAndAncestors = function* (node) {
    for (let item = node; item; item = item.parentElement || item.getRootNode().host) yield item
  }
  t.visible = node => {
    if (!node || !node.isConnected) return false
    const style = getComputedStyle(node)
    const box = node.getBoundingClientRect()
    if (style.display === 'none' || style.visibility === 'hidden' || !(box.width > 0 && box.height > 0)) return false
    // A box that is laid out but fully transparent, itself or through an element round it, is not seen.
    for (const item of selfAndAncestors(node)) if (Number(getComputedStyle(item).opacity) === 0) return false
    return true
  }
  /** Every style reason found why a person might not see `node` as it is: itself or an element round it not
      displayed, not fully opaque or clipped, or an element round it cutting its box off. [] when none is found.
      Styles only: what is really painted is compared separately (compositedCard). */
  t.hiddenBy = node => {
    if (!node || !node.isConnected) return ['not in the page']
    const reasons = []
    const name = item => (item.id ? `#${item.id}` : item.tagName.toLowerCase())
    const box = node.getBoundingClientRect()
    if (!(box.width > 0 && box.height > 0)) reasons.push(`${name(node)} has no box`)
    if (getComputedStyle(node).visibility !== 'visible') reasons.push(`${name(node)} visibility ${getComputedStyle(node).visibility}`)
    for (const item of selfAndAncestors(node)) {
      const style = getComputedStyle(item)
      if (style.display === 'none') reasons.push(`${name(item)} display none`)
      if (Number(style.opacity) < 1) reasons.push(`${name(item)} opacity ${style.opacity}`)
      if (style.clipPath !== 'none') reasons.push(`${name(item)} clip-path ${style.clipPath}`)
      if (style.clip !== 'auto') reasons.push(`${name(item)} clip ${style.clip}`)
      if (item !== node && (style.overflowX !== 'visible' || style.overflowY !== 'visible' || /paint|strict|content/.test(style.contain))) {
        const outer = item.getBoundingClientRect()
        if (box.left < outer.left - 0.5 || box.right > outer.right + 0.5 || box.top < outer.top - 0.5 || box.bottom > outer.bottom + 0.5) {
          reasons.push(`${name(item)} cuts it off (overflow ${style.overflowX} ${style.overflowY})`)
        }
      }
    }
    return reasons
  }
  Object.defineProperty(window, '__t', { value: t })
}

/** What the mount holds right now, as plain values. */
export function mountState(page) {
  return page.evaluate(() => {
    const t = window.__t
    const mount = document.getElementById('mount')
    const figure = mount.querySelector('figure')
    const image = mount.querySelector('img')
    const card = mount.querySelector('cozmc-card')
    return {
      figures: mount.querySelectorAll('figure').length,
      cards: mount.querySelectorAll('cozmc-card').length,
      children: mount.children.length,
      holoStatus: figure?.getAttribute('data-holo-status') ?? null,
      title: mount.querySelector('.holo-preview-title')?.textContent ?? null,
      titleVisible: t.visible(mount.querySelector('.holo-preview-title')),
      credit: mount.querySelector('.holo-preview-credit')?.textContent ?? null,
      creditVisible: t.visible(mount.querySelector('.holo-preview-credit')),
      imageVisible: t.visible(image),
      imageLoaded: Boolean(image && image.complete && image.naturalWidth > 0),
      imageAlt: image?.getAttribute('alt') ?? null,
      imageCurrentSrc: image ? new URL(image.currentSrc || 'about:blank', location.href).pathname : null,
      cardVisible: t.visible(card),
      cardError: card ? card.hasAttribute('data-error') : null,
      cardLabel: card?.getAttribute('aria-label') ?? null,
      cardArt: card?.settings.art ?? null,
      statusState: document.getElementById('status').dataset.state,
      statusText: document.getElementById('status').textContent,
      retryVisible: t.visible(document.getElementById('retry')),
      selected: document.getElementById('artwork').value,
    }
  })
}

/** How a piece of text is really painted: a screenshot of the element, read back in the page. `text` is its
 *  brightest pixel (the core of a light glyph on this dark page), `ground` the commonest colour, `contrast` their
 *  WCAG contrast ratio, `styled` the colour the style sheet asks for. */
export async function paintedText(page, selector) {
  const shot = await page.locator(selector).screenshot()
  return page.evaluate(async ([base64, target]) => {
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    const image = await window.__t.decode(new Blob([bytes], { type: 'image/png' }))
    const channel = value => { const v = value / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
    const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
    const counts = new Map()
    let text = [0, 0, 0]
    for (let i = 0; i < image.data.length; i += 4) {
      const colour = [image.data[i], image.data[i + 1], image.data[i + 2]]
      const key = colour.join(',')
      counts.set(key, (counts.get(key) || 0) + 1)
      if (luminance(colour) > luminance(text)) text = colour
    }
    const ground = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0].split(',').map(Number)
    const styled = getComputedStyle(document.querySelector(target)).color.match(/[0-9.]+/g).slice(0, 3).map(Number)
    return { text, ground, styled, contrast: Math.round((luminance(text) + 0.05) / (luminance(ground) + 0.05) * 100) / 100 }
  }, [shot.toString('base64'), selector])
}

/** The largest mean difference (0..255) compositedCard accepts between the card as the page shows it and the
 *  card's own canvas, both scaled to 100 x 140. Measured while this check was written, on the BEX Aries card:
 *  0.16 to 1.16 on the four screens of responsive.browser.mjs and at 1280 px; with the card made invisible by
 *  the page's style sheet (`#mount cozmc-card { opacity: 0 }`) 38.4 to 39.3. A dark artwork on this dark page
 *  cannot measure much more than that, so every run measures the invisible case again as `emptyPage` and
 *  requires it to be at least five times the limit. */
export const ON_SCREEN_LIMIT = 4

/** Is the Holo card really painted on the page? Everything else in this suite reads the card's canvas or toPNG,
 *  which are the same whether or not a person can see the card. This takes a screenshot of the card's box as the
 *  browser composited it and compares it with the canvas's own pixels, drawn where layout puts them over the
 *  page's ground colour. Call it with motion paused (plainStill), so the canvas does not change between the two.
 *    difference  mean absolute difference, screenshot against canvas (0 = the same picture)
 *    emptyPage   the bare ground colour against the same canvas: what an invisible card measures
 *    hiddenBy    style reasons found on the card and the elements round it (t.hiddenBy) */
export async function compositedCard(page) {
  const styles = await page.evaluate(() => {
    const card = window.__t.card()
    const style = getComputedStyle(card)
    return { opacity: style.opacity, visibility: style.visibility, hiddenBy: window.__t.hiddenBy(card), paused: card.settings.paused, transform: window.__t.cardCanvas(card).style.transform }
  })
  const shot = await page.locator('#mount cozmc-card').screenshot()
  const measured = await page.evaluate(async base64 => {
    const t = window.__t
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    const painted = await t.decode(new Blob([bytes], { type: 'image/png' }))
    const canvas = t.cardCanvas()
    // The screenshot is the smallest whole-pixel rectangle of the document round the card's box, and the browser
    // paints the canvas with each edge on the nearest whole CSS pixel. Both in document coordinates: the
    // screenshot may have scrolled the page.
    const box = t.card().getBoundingClientRect()
    const [left, top] = [box.left + window.scrollX, box.top + window.scrollY]
    const ratio = window.devicePixelRatio
    const at = value => Math.round(value) * ratio
    const flat = document.createElement('canvas')
    flat.width = painted.width
    flat.height = painted.height
    const ctx = flat.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = getComputedStyle(document.body).backgroundColor
    ctx.fillRect(0, 0, flat.width, flat.height)
    const ground = ctx.getImageData(0, 0, flat.width, flat.height)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(canvas, at(left) - Math.floor(left) * ratio, at(top) - Math.floor(top) * ratio, at(left + box.width) - at(left), at(top + box.height) - at(top))
    const own = ctx.getImageData(0, 0, flat.width, flat.height)
    const small = image => t.pixels(image, 100, 140)
    const round = value => Math.round(value * 100) / 100
    return { difference: round(t.mad(small(painted), small(own))), emptyPage: round(t.mad(small(ground), small(own))),
      screenshot: [painted.width, painted.height], canvas: [canvas.width, canvas.height], pixelRatio: ratio }
  }, shot.toString('base64'))
  return { ...measured, ...styles }
}
/** What compositedCard must read for a card a person can see, and the verdict, for a report.check call. */
export const ON_SCREEN_EXPECTED = Object.freeze({ differenceAtMost: ON_SCREEN_LIMIT, emptyPageAtLeast: ON_SCREEN_LIMIT * 5, opacity: '1', visibility: 'visible',
  hiddenBy: [], paused: true, transform: 'none' })
export const isOnScreen = seen => seen.difference <= ON_SCREEN_LIMIT && seen.emptyPage >= ON_SCREEN_LIMIT * 5 && seen.opacity === '1'
  && seen.visibility === 'visible' && seen.hiddenBy.length === 0 && seen.paused === true && seen.transform === 'none'

/** Console errors a test did not cause. The browser's own "Failed to load resource" line for an address the
 *  test stopped on purpose (`stopped`: path endings) is expected; anything else on the error level is not. */
export const unexpectedErrors = (log, stopped = []) =>
  log.errors.filter(entry => !(entry.text.startsWith('Failed to load resource') && stopped.some(ending => entry.url.endsWith(ending))))

export function tempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix))
}
