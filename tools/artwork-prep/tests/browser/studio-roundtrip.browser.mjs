/** REAL-BROWSER test: the Studio preset the review page saves, and the way back (check 9 of the browser plan).
 *
 *  For every artwork: "Save Studio preset" is clicked and the downloaded file is read; its shape, embedded images
 *  and size are checked against the catalog and the Studio's limits; it is compared with the Studio preset the
 *  preparation tool wrote; studioPresetToWebsitePreset turns it back into the website preset in the page; and a
 *  new <cozmc-card> configured with the file's card (embedded images) must paint what the page's own card paints.
 *
 *  This is NOT an import into the real Holo Studio. The card here is the kit's <cozmc-card>, configured the way
 *  the Studio's importer configures its own (configure({...card, paused: false})). Opening the files in the
 *  built Studio is a separate test (studio-import.browser.mjs).
 *
 *  Run: node tests/browser/studio-roundtrip.browser.mjs
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  ART, CATALOG, OUT, PUBLIC, mountState, newContext, openPreview, primaryOf, runBrowserTest, selectArtwork, setSlider, tempDir,
  unexpectedErrors, watch,
} from './harness.mjs'

const CARD_KEYS = ['character', 'collection', 'artist', 'art', 'signature', 'foil', 'stars', 'tilt', 'nebula', 'twinkle', 'energy', 'flow', 'pulse', 'seed', 'paused', 'points']
/** The built Studio's own import rules (docs/SPEC.md, A7). */
const STUDIO = Object.freeze({ embeddedChars: 24_000_000, uploadBytes: 17_825_792, presetBytes: 50_000_000, maxPixels: 48_000_000 })
const SAVED_NOTE = 'Studio preset saved. It is a review file for Holo Studio, not a mint record.'
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex')
const embedded = uri => Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64')
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)

await runBrowserTest('studio-roundtrip', 'saved Studio presets: file, way back to the website preset, and rendering from embedded images', async ({ report, browser, origin }) => {
  report.note('NOT an import into the real Holo Studio: the saved file is checked, converted back and fed to the kit\'s <cozmc-card> as the Studio\'s importer would feed its own.')
  const temp = tempDir('cozmc-browser-studio-')
  try {
    const context = await newContext(browser)
    const page = await context.newPage()
    const log = watch(page)
    await openPreview(page, origin)

    /** Clicks Save and returns the downloaded file. */
    const save = async name => {
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.click('#save')])
      const file = path.join(temp, name)
      await download.saveAs(file)
      return { suggested: download.suggestedFilename(), bytes: fs.readFileSync(file) }
    }

    for (const artwork of CATALOG.artworks) {
      const id = artwork.id
      if (id !== CATALOG.artworks[0].id) await selectArtwork(page, id)
      const saved = await save(`${id}.json`)
      const note = await page.textContent('#saveNote')
      let preset = null
      try {
        preset = JSON.parse(saved.bytes.toString('utf8'))
      } catch {
        report.check(`9.${id}.file`, 'the saved file is JSON', 'JSON', 'not JSON', false)
        continue
      }
      const card = preset.card ?? {}
      const art = typeof card.art === 'string' ? embedded(card.art) : Buffer.alloc(0)
      const signature = typeof card.signature === 'string' ? embedded(card.signature) : Buffer.alloc(0)
      const primary = primaryOf(artwork)
      const file = {
        suggestedName: saved.suggested, note, topKeys: Object.keys(preset), cardKeys: Object.keys(card), format: preset.format,
        artPrefix: String(card.art).slice(0, 23), signaturePrefix: String(card.signature).slice(0, 23),
        artIsCatalogPrimary: art.length === primary.bytes && sha256(art) === primary.sha256,
        signatureIsCatalogSignature: signature.length === CATALOG.signature.bytes && sha256(signature) === CATALOG.signature.sha256,
        text: [card.character, card.collection, card.artist], numbers: [card.foil, card.stars, card.tilt, card.nebula, card.twinkle, card.energy, card.flow, card.pulse],
        seed: card.seed, paused: card.paused, points: card.points,
      }
      report.equal(`9.${id}.file`, 'the saved file has exactly the preset keys, the catalog\'s text and effect levels, and embeds the catalog\'s primary image and signature',
        { suggestedName: `${id}-studio-preset.json`, note: SAVED_NOTE, topKeys: ['format', 'card'], cardKeys: CARD_KEYS, format: 'cozmc-galaxy-v1',
          artPrefix: 'data:image/webp;base64,', signaturePrefix: 'data:image/webp;base64,', artIsCatalogPrimary: true, signatureIsCatalogSignature: true,
          text: [artwork.cardLabel ?? artwork.title, CATALOG.collection.name, CATALOG.collection.artist],
          numbers: [CATALOG.holo.effects.foil, CATALOG.holo.effects.stars, CATALOG.holo.effects.tilt, 0, 0, 0, 0, 0],
          seed: Number.parseInt(artwork.masterSha256.slice(0, 8), 16), paused: false, points: [] },
        file)
      const sizes = { fileBytes: saved.bytes.length, artChars: String(card.art).length, signatureChars: String(card.signature).length, artBytes: art.length,
        artPixels: primary.width * primary.height, signaturePixels: CATALOG.signature.width * CATALOG.signature.height }
      report.check(`9.${id}.limits`, 'the saved file and its embedded images are inside the Studio\'s limits',
        { fileBytesAtMost: STUDIO.presetBytes, embeddedCharsAtMost: STUDIO.embeddedChars, imageBytesAtMost: STUDIO.uploadBytes, pixelsAtMost: STUDIO.maxPixels }, sizes,
        sizes.fileBytes <= STUDIO.presetBytes && sizes.artChars <= STUDIO.embeddedChars && sizes.signatureChars <= STUDIO.embeddedChars
          && sizes.artBytes <= STUDIO.uploadBytes && sizes.artPixels <= STUDIO.maxPixels && sizes.signaturePixels <= STUDIO.maxPixels)

      const preparedBytes = fs.readFileSync(path.join(OUT, 'studio', 'presets', `${id}.json`))
      const prepared = JSON.parse(preparedBytes.toString('utf8'))
      report.check(`9.${id}.equals-prepared`, 'the saved file equals the Studio preset the preparation tool wrote (same JSON, same key order)',
        { sameJson: true }, { sameJson: sameJson(preset, prepared), sameBytes: saved.bytes.equals(preparedBytes) }, sameJson(preset, prepared))

      const websiteOnDisk = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'presets', `${id}.json`), 'utf8'))
      const back = await page.evaluate(async ([studioPreset, artworkId]) => {
        const adapter = await import('/web/holo-adapter.mjs')
        const catalog = await (await fetch('/catalog.json')).json()
        try {
          return { converted: await adapter.studioPresetToWebsitePreset(studioPreset, catalog), direct: adapter.createPreviewPreset(catalog, artworkId) }
        } catch (error) {
          return { error: String(error?.message) }
        }
      }, [preset, id])
      report.check(`9.${id}.way-back`, 'studioPresetToWebsitePreset turns the saved file back into exactly the website preset (createPreviewPreset, and the prepared public preset)',
        { error: undefined, equalsCreatePreviewPreset: true, equalsPreparedPublicPreset: true },
        { error: back.error, equalsCreatePreviewPreset: sameJson(back.converted, back.direct), equalsPreparedPublicPreset: sameJson(back.converted, websiteOnDisk), art: back.converted?.card.art },
        !back.error && sameJson(back.converted, back.direct) && sameJson(back.converted, websiteOnDisk))

      // A new card element given the file's card, as the Studio's importer would: it must paint what the page's
      // own card (same artwork, images by address) paints. Both are flat stills at the same moment.
      const painted = await page.evaluate(async ([studioCard, ART]) => {
        const t = window.__t
        const host = document.createElement('div')
        host.style.width = '300px'
        document.body.append(host)
        const card = document.createElement('cozmc-card')
        const outcome = new Promise(resolve => {
          card.addEventListener('cardready', () => resolve('cardready'), { once: true })
          card.addEventListener('carderror', () => resolve('carderror'), { once: true })
        })
        card.configure({ ...studioCard, paused: false })
        host.append(card)
        const event = await outcome
        const result = { event, error: card.hasAttribute('data-error') }
        if (event === 'cardready') {
          // Both cards rest while the stills are taken (a still is drawn for a given moment, paused or not):
          // with two cards animating, the browser takes a second or more to encode each PNG.
          card.configure({ paused: true })
          t.card().configure({ paused: true })
          const fromFile = await t.still(card, 1000, 1.5)
          const fromAddress = await t.still(t.card(), 1000, 1.5)
          t.card().configure({ paused: false })
          const window_ = image => t.crop(image, ART.x, ART.y, ART.size, ART.size)
          Object.assign(result, {
            artWindowMean: t.mad(window_(fromFile), window_(fromAddress)), wholeCardMean: t.mad(fromFile, fromAddress), wholeCardMax: t.maxDiff(fromFile, fromAddress),
            artColours: t.variety(window_(fromFile)).colours, label: card.getAttribute('aria-label'),
          })
        }
        host.remove()
        return result
      }, [card, ART])
      report.check(`9.${id}.renders`, 'a new <cozmc-card> configured with the saved card reaches cardready and paints the same picture as the page\'s card',
        { event: 'cardready', error: false, artWindowMeanAtMost: 0.5, wholeCardMeanAtMost: 0.5 }, painted,
        painted.event === 'cardready' && painted.error === false && painted.artWindowMean <= 0.5 && painted.wholeCardMean <= 0.5 && painted.artColours >= 64)
    }

    // Changed sliders travel in the file and come back.
    const last = CATALOG.artworks[CATALOG.artworks.length - 1]
    await setSlider(page, 'foil', 40)
    await setSlider(page, 'stars', 10)
    await setSlider(page, 'tilt', 5)
    const changed = JSON.parse((await save('changed.json')).bytes.toString('utf8'))
    const changedBack = await page.evaluate(async ([studioPreset, artworkId]) => {
      const adapter = await import('/web/holo-adapter.mjs')
      const catalog = await (await fetch('/catalog.json')).json()
      const converted = await adapter.studioPresetToWebsitePreset(studioPreset, catalog)
      return { converted, direct: adapter.createPreviewPreset(catalog, artworkId, { foil: 40, stars: 10, tilt: 5 }) }
    }, [changed, last.id])
    report.check('9.sliders', 'slider changes are saved in the file and survive the way back',
      { saved: [40, 10, 5], back: [40, 10, 5], equalsCreatePreviewPreset: true },
      { saved: [changed.card.foil, changed.card.stars, changed.card.tilt], back: [changedBack.converted.card.foil, changedBack.converted.card.stars, changedBack.converted.card.tilt],
        equalsCreatePreviewPreset: sameJson(changedBack.converted, changedBack.direct) },
      sameJson([changed.card.foil, changed.card.stars, changed.card.tilt], [40, 10, 5]) && sameJson(changedBack.converted, changedBack.direct))
    report.equal('9.errors', 'saving twelve presets: no console error, uncaught error, unhandled rejection or request off the local server',
      { console: [], page: [], unhandled: 0, remote: [] },
      { console: unexpectedErrors(log), page: log.pageErrors, unhandled: await page.evaluate(() => window.__t.unhandled), remote: context.remoteAttempts })
    await context.close()

    // Save must refuse, with a short reason and no download, when a file it fetches is not the catalog's file.
    const first = CATALOG.artworks[0]
    const refusals = [
      ['9.refuse.missing', 'the artwork image cannot be fetched', 'image_fetch_failed', route => route.abort('failed')],
      ['9.refuse.changed', 'the artwork image has the right length but one changed byte', 'image_hash_mismatch', async route => {
        const response = await route.fetch()
        const body = Buffer.from(await response.body())
        body[body.length - 1] ^= 1
        await route.fulfill({ response, body })
      }],
      ['9.refuse.longer', 'the artwork image is longer than the catalog says', 'image_hash_mismatch', async route => {
        const response = await route.fetch()
        await route.fulfill({ response, body: Buffer.concat([await response.body(), Buffer.from([0])]) })
      }],
      ['9.refuse.redirect', 'the artwork image address redirects to another file', 'image_fetch_failed',
        route => route.fulfill({ status: 302, headers: { location: CATALOG.artworks[1].variants.at(-1).src } })],
      ['9.refuse.type', 'the artwork image is served as another type', 'invalid_image_type', async route => {
        const response = await route.fetch()
        await route.fulfill({ response, headers: { ...response.headers(), 'content-type': 'text/html' } })
      }],
    ]
    for (const [id, what, code, handler] of refusals) {
      const refusing = await newContext(browser)
      const other = await refusing.newPage()
      const otherLog = watch(other)
      let downloads = 0
      other.on('download', () => { downloads++ })
      await openPreview(other, origin)
      // Only the Save button's own fetch is changed; the card on the page has already loaded its images.
      await other.route(url => url.pathname === primaryOf(first).src, (route, request) => (request.resourceType() === 'fetch' ? handler(route) : route.continue()))
      await other.click('#save')
      await other.waitForFunction(() => /could not be built|saved/.test(document.getElementById('saveNote').textContent), null, { polling: 50 })
      const state = await mountState(other)
      report.equal(id, `Save refuses when ${what}: a short reason, no download, the card stays`,
        { note: `The Studio preset could not be built (${code}).`, downloads: 0, statusState: 'holo', saveEnabledAgain: true, pageErrors: [] },
        { note: await other.textContent('#saveNote'), downloads, statusState: state.statusState, saveEnabledAgain: !(await other.isDisabled('#save')), pageErrors: otherLog.pageErrors })
      await refusing.close()
    }
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
})
