/** REAL-BROWSER test: the ordinary path of the review page for every artwork of the prepared catalog, and what the
 *  card actually paints (checks 1, 2, 3 and 8 of the browser plan).
 *
 *  1  each artwork: Holo card shown, no errors, canvas painted with that artwork, caption and label, requests;
 *     and once, the card as the page really shows it (a screenshot) against the card's own canvas.
 *  2  full frame: the art window of a flat still equals the whole primary web image scaled to it, corner for corner.
 *  3  signature: drawn in its slot under the art, nowhere else.
 *  8  toPNG: a PNG of the asked size, and the same pixels for the same time.
 *
 *  Run: node tests/browser/render.browser.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  ART, CATALOG, EVIDENCE, KIT_IMAGES, ON_SCREEN_EXPECTED, SIGNATURE_SLOT, compositedCard, isOnScreen, localPath, mountState,
  newContext, openPreview, plainStill, primaryOf, runBrowserTest, selectArtwork, unexpectedErrors, watch,
} from './harness.mjs'

/** Thresholds, on a 0..255 scale (mean absolute difference of red, green and blue). */
const LIMITS = Object.freeze({
  sameDecoder: 0.5, // against the image decoded and scaled the way the card does it: expected 0
  otherDecoder: 3, // against the same file through createImageBitmap, which resamples a little differently
  corner: 4, // a 40 x 40 corner block against its own source corner
  minColours: 64, // "not blank": distinct colours inside the art window
  minSpread: 64, // and the range of their values
  differentArt: 10, // two different artworks' art windows must differ by more than this
})

await runBrowserTest('render', 'ordinary rendering, full frame, signature slot and toPNG', async ({ report, browser, origin }) => {
  const context = await newContext(browser)
  const page = await context.newPage()
  const log = watch(page)
  fs.mkdirSync(path.join(EVIDENCE, 'cards'), { recursive: true })
  // Sizes of what the page fetches, as the server declares them (for the note on download weight below).
  const fetched = []
  page.on('response', response => fetched.push({ path: localPath(response.url(), origin), bytes: Number(response.headers()['content-length'] ?? 0) }))
  const artist = CATALOG.collection.artist
  report.equal('1.artist', 'the catalog credits BEX', 'BEX', artist)

  // ---- 1: every artwork, as a visitor of the review page gets it ----
  const weight = []
  for (const [index, artwork] of CATALOG.artworks.entries()) await report.section(`1.${artwork.id}`, async () => {
    const id = artwork.id
    const mark = { requests: log.requests.length, errors: log.errors.length, pageErrors: log.pageErrors.length }
    if (index === 0) await openPreview(page, origin)
    else await selectArtwork(page, id)
    if (index < 2) weight.push({ files: fetched.length, bytes: fetched.reduce((sum, item) => sum + item.bytes, 0) })
    const state = await mountState(page)
    report.equal(`1.${id}.holo`, 'the Holo card is shown for the selected artwork',
      { selected: id, statusState: 'holo', holoStatus: 'holo', figures: 1, cards: 1, cardVisible: true, cardError: false, imageVisible: false, retryVisible: false },
      { selected: state.selected, statusState: state.statusState, holoStatus: state.holoStatus, figures: state.figures, cards: state.cards,
        cardVisible: state.cardVisible, cardError: state.cardError, imageVisible: state.imageVisible, retryVisible: state.retryVisible })

    const painted = await page.evaluate(() => {
      const t = window.__t
      const shown = t.shown()
      const art = t.artWindow(shown)
      // Kept in the page for the comparison between artworks after the loop.
      t.thumbs ??= {}
      t.thumbs[document.getElementById('artwork').value] = t.pixels(art, 88, 88)
      return { width: shown.width, height: shown.height, ...t.variety(art) }
    })
    report.check(`1.${id}.canvas`, 'the canvas is painted: the art window holds many colours',
      { ratio: '5:7', minColours: LIMITS.minColours, minSpread: LIMITS.minSpread }, painted,
      painted.height * 5 === painted.width * 7 && painted.colours >= LIMITS.minColours && painted.spread >= LIMITS.minSpread)

    report.equal(`1.${id}.caption`, 'the visible caption is the full catalog title and "Art by BEX"',
      { title: artwork.title, titleVisible: true, credit: 'Art by BEX', creditVisible: true },
      { title: state.title, titleVisible: state.titleVisible, credit: state.credit, creditVisible: state.creditVisible })
    const described = await page.evaluate(() => {
      const card = window.__t.card()
      const target = document.getElementById(card.getAttribute('aria-describedby') || '')
      return { role: card.getAttribute('role'), describedByAlt: target?.getAttribute('alt') ?? null, focusable: card.tabIndex === 0 }
    })
    report.check(`1.${id}.label`, 'the card is named with the title and described by the image alt text',
      { labelContainsTitle: true, labelContainsArtist: true, role: 'img', describedByAlt: artwork.image.alt, focusable: true },
      { label: state.cardLabel, ...described },
      state.cardLabel.includes(artwork.title) && state.cardLabel.includes(`art by ${artist}`) && described.role === 'img'
        && described.describedByAlt === artwork.image.alt && described.focusable)

    const requests = log.requests.slice(mark.requests)
    const images = requests.filter(request => request.type === 'image').map(request => localPath(request.url, origin))
    const allowed = new Set([...KIT_IMAGES, ...artwork.variants.map(variant => variant.src), CATALOG.signature.src])
    const others = requests.filter(request => request.type !== 'image').map(request => `${request.type} ${localPath(request.url, origin)}`)
    // The kit's frame and logo and the signature are fetched once: the renderer keeps the first two, and the
    // browser reuses an image it has already loaded in this page for the third.
    const mustInclude = index === 0 ? [...KIT_IMAGES, primaryOf(artwork).src, CATALOG.signature.src] : [primaryOf(artwork).src]
    const expectedOthers = index === 0
      ? ['document /web/preview/', 'fetch /catalog.json', 'script /kit/cozmc-card.js', 'script /kit/galaxy.js', 'script /kit/nebula.js',
        'script /web/holo-adapter.mjs', 'script /web/preview/preview.mjs', 'stylesheet /web/preview/preview.css']
      : []
    report.check(`1.${id}.requests`, 'requests stay on 127.0.0.1; images are only kit assets, this artwork\'s variants and the signature',
      { offOrigin: [], imagesOutsideTheList: [], mustInclude, otherRequests: expectedOthers },
      { offOrigin: requests.filter(request => !request.url.startsWith(`${origin}/`)).length, images, otherRequests: [...others].sort() },
      requests.every(request => request.url.startsWith(`${origin}/`)) && images.every(src => allowed.has(src))
        && mustInclude.every(src => images.includes(src))
        && JSON.stringify([...others].sort()) === JSON.stringify(expectedOthers))

    const errors = { console: unexpectedErrors({ errors: log.errors.slice(mark.errors) }), page: log.pageErrors.slice(mark.pageErrors) }
    report.equal(`1.${id}.errors`, 'no console error and no uncaught error', { console: [], page: [] }, errors)
    await page.locator('#mount cozmc-card').screenshot({ path: path.join(EVIDENCE, 'cards', `${id}.png`) })
  })
  report.equal('1.remote', 'nothing was asked of any address but the local server', [], context.remoteAttempts)
  const sizeOf = ending => fetched.find(item => item.path.endsWith(ending))?.bytes ?? 0
  report.note(`Download weight, not a pass/fail check (pixel ratio 1, nothing cached): the first Holo card took ${weight[0].files} files and `
    + `${weight[0].bytes.toLocaleString('en-US')} bytes, of which the kit frame is ${sizeOf('cozmc-holographic-card.png').toLocaleString('en-US')} and the kit logo `
    + `${sizeOf('cozmc-logo-seamed.png').toLocaleString('en-US')}. The second artwork added ${weight[1].files - weight[0].files} files and `
    + `${(weight[1].bytes - weight[0].bytes).toLocaleString('en-US')} bytes (its 1600 px image for the card and a smaller copy for the static image).`)

  // Is each card's picture its own artwork's, and not another's? Small copies of every shown card's art window
  // against small copies of every artwork's smallest web image.
  const matrix = await page.evaluate(async sources => {
    const t = window.__t
    const refs = {}
    for (const [id, src] of Object.entries(sources)) refs[id] = t.pixels(await t.fetchBitmap(src), 88, 88)
    const windows = t.thumbs
    const out = {}
    for (const id of Object.keys(sources)) {
      const toSource = Object.fromEntries(Object.keys(sources).map(other => [other, t.mad(windows[id], refs[other])]))
      const toShown = Object.keys(sources).filter(other => other !== id).map(other => t.mad(windows[id], windows[other]))
      const nearest = Object.entries(toSource).sort((a, b) => a[1] - b[1])[0][0]
      const nextBest = Math.min(...Object.entries(toSource).filter(([other]) => other !== id).map(([, value]) => value))
      out[id] = { nearest, own: toSource[id], nextBest, nearestOtherShown: Math.min(...toShown) }
    }
    return out
  }, Object.fromEntries(CATALOG.artworks.map(artwork => [artwork.id, artwork.variants[0].src])))
  for (const artwork of CATALOG.artworks) {
    const row = matrix[artwork.id]
    const round = value => Math.round(value * 100) / 100
    report.check(`1.${artwork.id}.own-art`, 'the shown art window is this artwork\'s image and differs from every other card\'s',
      { nearestSource: artwork.id, differsFromOtherCardsByMoreThan: LIMITS.differentArt },
      { nearestSource: row.nearest, own: round(row.own), nextBestSource: round(row.nextBest), nearestOtherCard: round(row.nearestOtherShown) },
      row.nearest === artwork.id && row.nearestOtherShown > LIMITS.differentArt)
  }

  // ---- 2: full frame, measured on a flat still with foil and shimmer off ----
  const measureArt = () => page.evaluate(async ({ ART }) => {
    const t = window.__t
    const card = t.card()
    const still = await t.still(card, 1000, 0)
    const art = t.crop(still, ART.x, ART.y, ART.size, ART.size)
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = card.settings.art
    await image.decode()
    const same = t.pixels(image, ART.size, ART.size)
    const other = t.pixels(await t.fetchBitmap(card.settings.art), ART.size, ART.size)
    // What a 2% crop on each side (a "cover" style fit) would measure: shows the limits can tell.
    const croppedSource = t.pixels(image)
    const inset = Math.round(image.naturalWidth * 0.02)
    const cropped = t.pixels(await createImageBitmap(croppedSource, inset, inset, image.naturalWidth - 2 * inset, image.naturalHeight - 2 * inset), ART.size, ART.size)
    const b = 40
    const far = ART.size - b
    const at = { topLeft: [0, 0], topRight: [far, 0], bottomLeft: [0, far], bottomRight: [far, far] }
    const opposite = { topLeft: 'bottomRight', topRight: 'bottomLeft', bottomLeft: 'topRight', bottomRight: 'topLeft' }
    const corners = {}
    for (const [name, [x, y]] of Object.entries(at)) {
      const [ox, oy] = at[opposite[name]]
      corners[name] = { own: t.mad(t.crop(art, x, y, b, b), t.crop(other, x, y, b, b)), opposite: t.mad(t.crop(art, x, y, b, b), t.crop(other, ox, oy, b, b)) }
    }
    const half = ART.size / 2
    const left = t.crop(art, 0, 0, half, ART.size)
    const right = t.crop(art, half, 0, half, ART.size)
    const sourceLeft = t.crop(other, 0, 0, half, ART.size)
    const sourceRight = t.crop(other, half, 0, half, ART.size)
    const pixel = (x, y) => Array.from(t.crop(still, x, y, 1, 1).data.slice(0, 3))
    return {
      still: [still.width, still.height], source: [image.naturalWidth, image.naturalHeight],
      sameDecoder: t.mad(art, same), sameDecoderMax: t.maxDiff(art, same), otherDecoder: t.mad(art, other),
      croppedControl: t.mad(art, cropped), corners,
      halves: { leftOwn: t.mad(left, sourceLeft), leftOther: t.mad(left, sourceRight), rightOwn: t.mad(right, sourceRight), rightOther: t.mad(right, sourceLeft) },
      // The gold rule the renderer draws round the art: one pixel outside each side of the window.
      ruleOutside: [pixel(ART.x - 1, 669), pixel(ART.x + ART.size, 669), pixel(500, ART.y - 1), pixel(500, ART.y + ART.size)],
    }
  }, { ART })
  const round3 = value => Math.round(value * 1000) / 1000
  await plainStill(page)
  for (const artwork of CATALOG.artworks) await report.section(`2.${artwork.id}`, async () => {
    const id = artwork.id
    await selectArtwork(page, id)
    await plainStill(page) // a new selection resumes motion; the sliders keep their zeros
    const m = await measureArt()
    const corners = Object.fromEntries(Object.entries(m.corners).map(([name, value]) => [name, { own: round3(value.own), opposite: round3(value.opposite) }]))
    report.check(`2.${id}.full-frame`, 'the art window equals the whole primary image scaled to 882 x 882 (contain fit, uncropped)',
      { still: [1000, 1400], sameDecoderAtMost: LIMITS.sameDecoder, otherDecoderAtMost: LIMITS.otherDecoder, croppedControlAbove: LIMITS.otherDecoder },
      { still: m.still, source: m.source, sameDecoder: round3(m.sameDecoder), sameDecoderMaxValueDifference: m.sameDecoderMax,
        otherDecoder: round3(m.otherDecoder), croppedControl: round3(m.croppedControl) },
      m.still[0] === 1000 && m.still[1] === 1400 && m.sameDecoder <= LIMITS.sameDecoder && m.otherDecoder <= LIMITS.otherDecoder
        && m.croppedControl > LIMITS.otherDecoder)
    report.check(`2.${id}.corners`, 'each 40 x 40 corner of the art window matches its own source corner, not the opposite one',
      { ownAtMost: LIMITS.corner, ownBelowOpposite: true }, corners,
      Object.values(m.corners).every(value => value.own <= LIMITS.corner && value.own < value.opposite))
    const gold = m.ruleOutside.every(([r, g, b]) => r > 200 && g > 180 && b > 120 && r > b + 40)
    report.check(`2.${id}.window`, 'the gold rule sits just outside the art window on all four sides (the art fills exactly x 59..941, y 228..1110)',
      'four gold pixels', m.ruleOutside, gold)
    if (artwork.faces > 1) {
      const halves = Object.fromEntries(Object.entries(m.halves).map(([name, value]) => [name, round3(value)]))
      report.check(`2.${id}.faces`, `both halves of the ${artwork.faces}-face artwork are present: each half matches its own source half`,
        { ownAtMost: LIMITS.otherDecoder, ownBelowOther: true }, halves,
        m.halves.leftOwn <= LIMITS.otherDecoder && m.halves.rightOwn <= LIMITS.otherDecoder
          && m.halves.leftOwn < m.halves.leftOther && m.halves.rightOwn < m.halves.rightOther)
    }
  })

  // Contain fit can only be seen on an image that is not square, and every BEX image is square. A generated
  // 900 x 700 pattern (and 700 x 900) goes straight into a card: it must be scaled to fit whole, centred, with
  // the window's dark ground above and below (or left and right), and all four corner marks present.
  const contain = await page.evaluate(async ({ ART }) => {
    const t = window.__t
    const marks = { topLeft: [255, 0, 0], topRight: [0, 255, 0], bottomLeft: [0, 0, 255], bottomRight: [255, 255, 0] }
    const pattern = (w, h) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const c = canvas.getContext('2d')
      c.fillStyle = '#808080'
      c.fillRect(0, 0, w, h)
      const put = (name, x, y) => { c.fillStyle = `rgb(${marks[name].join(',')})`; c.fillRect(x, y, 100, 100) }
      put('topLeft', 0, 0); put('topRight', w - 100, 0); put('bottomLeft', 0, h - 100); put('bottomRight', w - 100, h - 100)
      return canvas.toDataURL('image/png')
    }
    const host = document.createElement('div')
    document.body.append(host)
    const out = {}
    for (const [name, w, h] of [['landscape', 900, 700], ['portrait', 700, 900]]) {
      const card = document.createElement('cozmc-card')
      card.configure({ art: pattern(w, h), signature: '', foil: 0, stars: 0, pulse: 0, nebula: 0, paused: true })
      host.append(card)
      await card.ready
      const still = await t.still(card, 1000, 0)
      card.remove()
      const scale = ART.size / Math.max(w, h)
      const box = { x: ART.x + (ART.size - w * scale) / 2, y: ART.y + (ART.size - h * scale) / 2, w: w * scale, h: h * scale }
      const pixel = (x, y) => Array.from(t.crop(still, Math.round(x), Math.round(y), 1, 1).data.slice(0, 3))
      const near = (a, b) => a.every((value, i) => Math.abs(value - b[i]) <= 6)
      const m = 49 * scale // the middle of a 100-pixel corner mark, scaled
      const found = {
        topLeft: pixel(box.x + m, box.y + m), topRight: pixel(box.x + box.w - m, box.y + m),
        bottomLeft: pixel(box.x + m, box.y + box.h - m), bottomRight: pixel(box.x + box.w - m, box.y + box.h - m),
      }
      // The ground of the window where the image does not reach: two points in each empty band.
      const ground = name === 'landscape'
        ? [pixel(500, ART.y + 20), pixel(500, box.y - 6), pixel(500, box.y + box.h + 6), pixel(500, ART.y + ART.size - 20)]
        : [pixel(ART.x + 20, 669), pixel(box.x - 6, 669), pixel(box.x + box.w + 6, 669), pixel(ART.x + ART.size - 20, 669)]
      out[name] = {
        box: { x: box.x, y: box.y, w: box.w, h: box.h }, found, ground, centre: pixel(500, 669),
        marksPresent: Object.entries(marks).every(([key, colour]) => near(found[key], colour)),
        groundDark: ground.every(colour => near(colour, [5, 7, 13])),
        centreGrey: near(pixel(500, 669), [128, 128, 128]),
      }
    }
    host.remove()
    return out
  }, { ART })
  for (const [name, m] of Object.entries(contain)) {
    report.check(`2.contain.${name}`, `a generated ${name} image is fitted whole and centred: four corner marks present, dark ground in the empty bands`,
      { marksPresent: true, groundDark: true, centreGrey: true }, m, m.marksPresent && m.groundDark && m.centreGrey)
  }

  // ---- 3: the signature, on the page's own card (foil and shimmer still 0, paused) ----
  await selectArtwork(page, CATALOG.artworks[0].id)
  await plainStill(page)
  // Every picture check in this file reads the canvas or toPNG. This one reads the page as it is composited:
  // "the Holo card is shown" (1.<id>.holo) must mean a person can see it.
  await report.section('1.on-screen', async () => {
    const seen = await compositedCard(page)
    report.check('1.on-screen', 'the card a person sees on the page is the card\'s own canvas: a screenshot of its box matches the canvas pixels, and no style hides it',
      ON_SCREEN_EXPECTED, seen, isOnScreen(seen))
  })
  const signed = await page.evaluate(async ({ ART, SLOT, signatureSrc }) => {
    const t = window.__t
    const card = t.card()
    const withSignature = await t.still(card, 1000, 0)
    const host = document.createElement('div')
    document.body.append(host)
    const variant = async signature => {
      const other = document.createElement('cozmc-card')
      other.configure({ ...card.settings, signature, paused: true })
      host.append(other)
      await other.ready
      const still = await t.still(other, 1000, 0)
      other.remove()
      return still
    }
    // A fully transparent signature leaves the bare plaque; no signature makes the renderer write "ART BY" text.
    const clear = document.createElement('canvas')
    clear.width = clear.height = 1
    const bare = await variant(clear.toDataURL('image/png'))
    const unsigned = await variant('')
    host.remove()

    // Where does the signed card differ from the bare plaque at all?
    let minX = 1000, minY = 1400, maxX = -1, maxY = -1, changed = 0
    for (let y = 0; y < 1400; y++) {
      for (let x = 0; x < 1000; x++) {
        const i = (y * 1000 + x) * 4
        const d = Math.abs(withSignature.data[i] - bare.data[i]) + Math.abs(withSignature.data[i + 1] - bare.data[i + 1]) + Math.abs(withSignature.data[i + 2] - bare.data[i + 2])
        if (d > 0) { changed++; minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
      }
    }
    // The expected picture: the bare plaque with the signature file drawn where the renderer's fit puts it.
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.src = signatureSrc
    await image.decode()
    const scale = Math.min(202 / image.naturalWidth, 106 / image.naturalHeight)
    const w = image.naturalWidth * scale
    const h = image.naturalHeight * scale
    const canvas = document.createElement('canvas')
    canvas.width = 1000
    canvas.height = 1400
    const c = canvas.getContext('2d', { willReadFrequently: true })
    c.putImageData(bare, 0, 0)
    c.imageSmoothingQuality = 'high'
    c.drawImage(image, 685 - w / 2, Math.min(1293 - h / 2, 1339 - h), w, h)
    const expected = c.getImageData(0, 0, 1000, 1400)
    const slotOf = still => t.crop(still, SLOT.x, SLOT.y, SLOT.w, SLOT.h)
    const artOf = still => t.crop(still, ART.x, ART.y, ART.size, ART.size)
    return {
      slot: t.variety(slotOf(withSignature)), bareSlot: t.variety(slotOf(bare)),
      slotAgainstBare: t.mad(slotOf(withSignature), slotOf(bare)),
      changedPixels: changed, changedBox: { minX, minY, maxX, maxY },
      slotAgainstExpected: t.mad(slotOf(withSignature), slotOf(expected)), wholeAgainstExpectedMax: t.maxDiff(withSignature, expected),
      artAgainstBareMax: t.maxDiff(artOf(withSignature), artOf(bare)), artAgainstUnsignedMax: t.maxDiff(artOf(withSignature), artOf(unsigned)),
      unsignedSlotAgainstSigned: t.mad(slotOf(unsigned), slotOf(withSignature)),
      signature: [image.naturalWidth, image.naturalHeight], drawn: [w, h],
    }
  }, { ART, SLOT: SIGNATURE_SLOT, signatureSrc: CATALOG.signature.src })
  report.check('3.drawn', 'the signature slot is not uniform: the raven is drawn there',
    { slotColoursAtLeast: LIMITS.minColours, differsFromBarePlaqueByAtLeast: 3 },
    { slot: signed.slot, barePlaqueSlot: signed.bareSlot, slotAgainstBarePlaque: round3(signed.slotAgainstBare) },
    signed.slot.colours >= LIMITS.minColours && signed.slotAgainstBare >= 3)
  const box = signed.changedBox
  const slot = SIGNATURE_SLOT
  report.check('3.slot', 'every pixel the signature changes lies inside its slot, which is wholly below the art window',
    { insideSlot: slot, slotTopBelowArtBottom: `${slot.y} >= ${ART.y + ART.size}` },
    { changedPixels: signed.changedPixels, changedBox: box },
    signed.changedPixels > 500 && box.minX >= slot.x - 1 && box.maxX <= slot.x + slot.w && box.minY >= slot.y - 1 && box.maxY <= slot.y + slot.h
      && box.minY >= ART.y + ART.size)
  report.check('3.art-untouched', 'no signature pixel is drawn inside the art window: it is identical with, without and with a transparent signature',
    { artAgainstBareMax: 0, artAgainstUnsignedMax: 0 },
    { artAgainstBareMax: signed.artAgainstBareMax, artAgainstUnsignedMax: signed.artAgainstUnsignedMax },
    signed.artAgainstBareMax === 0 && signed.artAgainstUnsignedMax === 0)
  report.check('3.placement', 'the signature is the catalog file, drawn whole and unstretched where the renderer\'s fit puts it',
    { slotAgainstExpectedAtMost: 1, wholeCardMaxValueDifferenceAtMost: 8 },
    { slotAgainstExpected: round3(signed.slotAgainstExpected), wholeCardMaxValueDifference: signed.wholeAgainstExpectedMax,
      signatureFile: signed.signature, drawnSize: signed.drawn.map(round3), withoutSignatureTheSlotDiffersBy: round3(signed.unsignedSlotAgainstSigned) },
    signed.slotAgainstExpected <= 1 && signed.wholeAgainstExpectedMax <= 8)

  // ---- 8: toPNG, with the catalog's foil and shimmer back on and motion running ----
  await openPreview(page, origin) // a fresh page: the sliders are back at the catalog's levels
  const png = await page.evaluate(async () => {
    const t = window.__t
    const card = t.card()
    const describe = async blob => {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      const view = new DataView(bytes.buffer)
      return { type: blob.type, magic: Array.from(bytes.slice(0, 8)), width: view.getUint32(16), height: view.getUint32(20), bytes: bytes.length }
    }
    const sizes = {}
    for (const width of [100, 600, 1000, 2160]) sizes[width] = await describe(await card.toPNG(width, 1.5))
    const first = await card.toPNG(600, 1.5)
    const second = await card.toPNG(600, 1.5)
    const later = await card.toPNG(600, 3.25)
    const [a, b, c] = [await t.decode(first), await t.decode(second), await t.decode(later)]
    const [bytesA, bytesB] = [new Uint8Array(await first.arrayBuffer()), new Uint8Array(await second.arrayBuffer())]
    const noTime = await t.decode(await card.toPNG(600))
    // How long one export takes: while the card animates, on a paused card (the page draws no frames then), and
    // on a paused card while something else keeps frames coming.
    const timed = async () => { const from = performance.now(); await card.toPNG(1000, 0); return Math.round(performance.now() - from) }
    const timing = { animating: await timed() }
    const extra = document.createElement('cozmc-card')
    extra.configure({ ...card.settings })
    extra.style.width = '300px'
    document.body.append(extra)
    await extra.ready
    await new Promise(resolve => setTimeout(resolve, 300))
    timing.twoCardsAnimating = await timed()
    extra.remove()
    card.configure({ paused: true })
    await new Promise(resolve => setTimeout(resolve, 600)) // let the last frame of the animation pass
    timing.pausedNoFrames = await timed()
    timing.pausedWithFrames = await t.withFrames(timed)
    card.configure({ paused: false })
    return {
      timing,
      sizes, decoded: [a.width, a.height], whole: t.variety(a), art: t.variety(t.artWindow(a)),
      sameTimeMax: t.maxDiff(a, b), sameTimeBytesEqual: bytesA.length === bytesB.length && bytesA.every((value, i) => value === bytesB[i]),
      otherTimeMad: t.mad(a, c), cornerAlpha: a.data[3], centreAlpha: a.data[(420 * 600 + 300) * 4 + 3],
      withoutTime: [noTime.width, noTime.height], settings: { foil: card.settings.foil, stars: card.settings.stars, paused: card.settings.paused },
    }
  })
  const pngMagic = [137, 80, 78, 71, 13, 10, 26, 10]
  report.check('8.size', 'toPNG returns a PNG Blob of the requested width and 1.4 times that height',
    Object.fromEntries([100, 600, 1000, 2160].map(width => [width, { type: 'image/png', width, height: Math.round(width * 1.4) }])),
    Object.fromEntries(Object.entries(png.sizes).map(([width, value]) => [width, { type: value.type, width: value.width, height: value.height, bytes: value.bytes }])),
    Object.entries(png.sizes).every(([width, value]) => value.type === 'image/png' && JSON.stringify(value.magic) === JSON.stringify(pngMagic)
      && value.width === Number(width) && value.height === Math.round(Number(width) * 1.4)))
  report.check('8.not-blank', 'the PNG is painted (many colours in the art window) with transparent corners',
    { decoded: [600, 840], minColours: LIMITS.minColours, cornerAlpha: 0, centreAlpha: 255 },
    { decoded: png.decoded, whole: png.whole, artWindow: png.art, cornerAlpha: png.cornerAlpha, centreAlpha: png.centreAlpha, settings: png.settings },
    png.decoded[0] === 600 && png.decoded[1] === 840 && png.art.colours >= LIMITS.minColours && png.art.spread >= LIMITS.minSpread
      && png.cornerAlpha === 0 && png.centreAlpha === 255)
  report.check('8.deterministic', 'two toPNG calls with the same time are pixel-identical; another time gives another picture',
    { sameTimeMaxValueDifference: 0, otherTimeDiffers: true },
    { sameTimeMaxValueDifference: png.sameTimeMax, sameTimeBytesEqual: png.sameTimeBytesEqual, otherTimeMeanDifference: round3(png.otherTimeMad) },
    png.sameTimeMax === 0 && png.otherTimeMad > 0)

  report.note(`Timing, not a pass/fail check: toPNG(1000) took ${png.timing.animating} ms while the card animated, `
    + `${png.timing.twoCardsAnimating} ms while two cards animated on the page, ${png.timing.pausedNoFrames} ms on a paused card and `
    + `${png.timing.pausedWithFrames} ms on a paused card while the test kept frames coming. While this suite was written single `
    + 'exports took up to 6.8 s on a busy page. The cause was not established; Chromium encodes canvas.toBlob in idle tasks with '
    + 'a timeout, which would fit. An export from a page that animates several cards can be slow.')

  report.equal('errors', 'the whole file ran without a console error, an uncaught error or an unhandled rejection',
    { console: [], page: [], unhandled: 0 },
    { console: unexpectedErrors(log), page: log.pageErrors, unhandled: await page.evaluate(() => window.__t.unhandled) })
  report.equal('remote', 'nothing was asked of any address but the local server, in the whole file', [], context.remoteAttempts)
  await context.close()

  // Control for the two "remote" checks above: they read context.remoteAttempts, which must be able to see a
  // WebSocket (no request event and no route ever shows one). A page of a second context opens one on purpose,
  // to the local server's own address, so nothing leaves this machine even if the trap were gone.
  await report.section('remote.control', async () => {
    const control = await newContext(browser)
    const probe = await control.newPage()
    await openPreview(probe, origin, { query: '?holo=off', state: 'static' })
    const before = [...control.remoteAttempts]
    const outcome = await probe.evaluate(() => new Promise(resolve => {
      const socket = new WebSocket(`ws://${location.host}/control`)
      socket.addEventListener('open', () => resolve('opened'))
      socket.addEventListener('close', () => resolve('closed'))
      setTimeout(() => resolve('no answer'), 5000)
    }))
    report.equal('remote.control', 'control: a WebSocket opened on purpose is stopped before it connects and is counted (so "remote" can tell)',
      { before: [], outcome: 'closed', counted: [`${origin.replace(/^http/, 'ws')}/control`] }, { before, outcome, counted: control.remoteAttempts })
    await control.close()
  })
})
