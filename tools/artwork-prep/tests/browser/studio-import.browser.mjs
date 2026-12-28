/** REAL-BROWSER test: the prepared Studio presets opened in the real, built Holo Studio (docs/SPEC.md, A7).
 *
 *  The built Studio is one self-contained HTML file. It is not part of this package: the test opens it read-only
 *  from where it was supplied (or from COZMC_STUDIO_HTML), checks its SHA-256 against the one in the spec, and
 *  reports NOT TESTED when the file is not there. It is opened from disk with every network address blocked.
 *
 *  For every artwork the prepared Studio preset goes through the Studio's own "Open preset" file input. Checked:
 *  the Studio's notice, the settings its card took, its text boxes and sliders, that its card paints the same art
 *  window as the review page's card, "Save preset" (the download carries the same card, and converts back to the
 *  website preset), and "Export > Interactive HTML" (the exported file opens offline and shows the same card).
 *
 *  Run: node tests/browser/studio-import.browser.mjs
 */
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { studioPresetToWebsitePreset } from '../../web/holo-adapter.mjs'
import { ART, CATALOG, OUT, PUBLIC, newContext, openPreview, runBrowserTest, selectArtwork, tempDir, unexpectedErrors, watch } from './harness.mjs'

const STUDIO = process.env.COZMC_STUDIO_HTML || ''        // the built Holo Studio is not part of this package
const STUDIO_SHA256 = 'cb0416d103b875135f361ee093563bd321967ebf759f3cd31ff924be82751927'
const SLIDERS = ['nebula', 'twinkle', 'energy', 'flow', 'foil', 'stars', 'pulse', 'tilt']
const NAMES = ['character', 'collection', 'artist']
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b)
/** An object with its keys in a fixed order, so two cards can be compared whatever order they were written in. */
const sorted = object => Object.fromEntries(Object.keys(object).sort().map(key => [key, object[key]]))

await runBrowserTest('studio-import', 'the prepared Studio presets in the real built Holo Studio', async ({ report, browser, origin }) => {
  if (!fs.existsSync(STUDIO)) {
    report.skip('A7.studio', 'opening the prepared presets in the built Holo Studio', 'the Studio HTML file is not at the supplied path; set COZMC_STUDIO_HTML to it')
    return
  }
  const studioHash = crypto.createHash('sha256').update(fs.readFileSync(STUDIO)).digest('hex')
  report.equal('A7.studio-file', 'the Studio file is the build named in the spec (SHA-256)', STUDIO_SHA256, studioHash)

  const temp = tempDir('cozmc-browser-studio-import-')
  try {
    const context = await newContext(browser)
    const studio = await context.newPage()
    const log = watch(studio)
    await studio.goto(pathToFileURL(STUDIO).href)
    await studio.waitForFunction(() => Boolean(customElements.get('cozmc-card') && document.getElementById('preview')?.settings), null, { polling: 50 })
    await studio.evaluate(() => document.getElementById('preview').ready)
    const review = await context.newPage()
    await openPreview(review, origin)

    /** Gives the Studio's "Open preset" input a file and returns the notice it answers with. The notice is
     *  emptied first: two loads in a row answer with the same words. */
    const openPreset = async file => {
      await studio.evaluate(() => { document.getElementById('notice').textContent = '' })
      await studio.setInputFiles('#load', file)
      await studio.waitForFunction(() => document.getElementById('notice').textContent !== '', null, { polling: 50, timeout: 30000 })
      return studio.evaluate(() => ({ text: document.getElementById('notice').textContent, shown: !document.getElementById('notice').hidden }))
    }
    const download = async (page, click, name) => {
      const [file] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), click()])
      const target = path.join(temp, name)
      await file.saveAs(target)
      return { suggested: file.suggestedFilename(), path: target }
    }
    /** What a card paints at one fixed moment: hashes of the whole flat still and of its art window. */
    const paintedBy = (page, selector) => page.evaluate(async ([target, ART]) => {
      const t = window.__t
      const still = await t.still(document.querySelector(target), 1000, 1.5)
      return { whole: t.hash(still), art: t.hash(t.crop(still, ART.x, ART.y, ART.size, ART.size)), colours: t.variety(t.crop(still, ART.x, ART.y, ART.size, ART.size)).colours }
    }, [selector, ART])

    for (const artwork of CATALOG.artworks) {
      const id = artwork.id
      const presetFile = path.join(OUT, 'studio', 'presets', `${id}.json`)
      const input = JSON.parse(fs.readFileSync(presetFile, 'utf8'))

      // Open preset
      const notice = await openPreset(presetFile)
      const taken = await studio.evaluate(([sliders, names]) => {
        const card = document.getElementById('preview')
        return {
          settings: card.settings, error: card.hasAttribute('data-error'), label: card.getAttribute('aria-label'),
          boxes: Object.fromEntries(names.map(key => [key, document.getElementById(key).value])),
          sliders: Object.fromEntries(sliders.map(key => [key, Number(document.getElementById(key).value)])),
          thumb: document.getElementById('thumb').src === card.settings.art,
        }
      }, [SLIDERS, NAMES])
      report.equal(`A7.${id}.open`, 'the Studio opens the prepared preset: "Preset loaded", and its card holds exactly the preset\'s card',
        { notice: { text: 'Preset loaded', shown: true }, cardEqualsPreset: true, cardError: false },
        { notice, cardEqualsPreset: sameJson(sorted(taken.settings), sorted(input.card)), cardError: taken.error })
      report.equal(`A7.${id}.controls`, 'the Studio\'s text boxes and sliders show the preset\'s text and levels, and its thumbnail the preset\'s image',
        { boxes: Object.fromEntries(NAMES.map(key => [key, input.card[key]])), sliders: Object.fromEntries(SLIDERS.map(key => [key, input.card[key]])), thumb: true },
        { boxes: taken.boxes, sliders: taken.sliders, thumb: taken.thumb })

      // The Studio's card against the review page's card for the same artwork, at the same moment.
      if (id !== CATALOG.artworks[0].id) await selectArtwork(review, id)
      await review.click('#pause') // a still is drawn for a given moment, paused or not; a resting page leaves the browser free to encode
      const inStudio = await paintedBy(studio, '#preview')
      const onPage = await paintedBy(review, '#mount cozmc-card')
      report.check(`A7.${id}.painted`, 'the Studio\'s card paints the same art window as the review page\'s card (same image, foil and shimmer)',
        { artWindowEqual: true, coloursAtLeast: 64 },
        { artWindowEqual: inStudio.art === onPage.art, wholeCardEqual: inStudio.whole === onPage.whole, colours: inStudio.colours },
        inStudio.art === onPage.art && inStudio.colours >= 64)

      // Save preset
      const saved = await download(studio, () => studio.click('#savePreset'), `${id}-saved.json`)
      const savedDoc = JSON.parse(fs.readFileSync(saved.path, 'utf8'))
      let back = null
      let backError = null
      try {
        back = await studioPresetToWebsitePreset(savedDoc, CATALOG)
      } catch (error) {
        backError = String(error?.message)
      }
      const website = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'presets', `${id}.json`), 'utf8'))
      report.equal(`A7.${id}.save`, 'the Studio\'s "Save preset" download carries the same card, and the adapter turns it back into the prepared website preset',
        { name: `${input.card.collection} ${input.card.character}.json`, format: 'cozmc-galaxy-v1', cardEqualsPreset: true, wayBackError: null, wayBackEqualsWebsitePreset: true },
        { name: saved.suggested, format: savedDoc.format, cardEqualsPreset: sameJson(sorted(savedDoc.card ?? {}), sorted(input.card)), wayBackError: backError,
          wayBackEqualsWebsitePreset: sameJson(back, website) })

      // Export > Interactive HTML, then the exported file on its own
      const exported = await download(studio, async () => { await studio.click('#export summary'); await studio.click('#live') }, `${id}-export.html`)
      const viewer = await context.newPage()
      const viewerLog = watch(viewer)
      await viewer.goto(pathToFileURL(exported.path).href)
      await viewer.waitForFunction(() => Boolean(document.querySelector('cozmc-card')?.settings), null, { polling: 50 })
      const shown = await viewer.evaluate(async () => {
        const card = document.querySelector('cozmc-card')
        const outcome = await card.ready.then(() => 'ready', () => 'failed')
        return { outcome, error: card.hasAttribute('data-error'), settings: card.settings, title: document.title, cards: document.querySelectorAll('cozmc-card').length }
      })
      const inViewer = shown.outcome === 'ready' ? await paintedBy(viewer, 'cozmc-card') : { art: null, whole: null }
      const viewerRequests = viewerLog.requests.filter(request => !/^(file|data|blob):/.test(request.url)).map(request => request.url)
      report.equal(`A7.${id}.export`, 'the exported Interactive HTML opens offline, holds the same card and paints the same picture as the Studio',
        { name: `${input.card.collection} ${input.card.character}.html`, outcome: 'ready', cardError: false, cards: 1, cardEqualsPreset: true,
          title: `${input.card.collection} · ${input.card.character}`, sameWholeCardAsStudio: true, requestsOffTheFile: [], pageErrors: [] },
        { name: exported.suggested, outcome: shown.outcome, cardError: shown.error, cards: shown.cards, cardEqualsPreset: sameJson(sorted(shown.settings), sorted(input.card)),
          title: shown.title, sameWholeCardAsStudio: inViewer.whole === inStudio.whole, requestsOffTheFile: viewerRequests, pageErrors: viewerLog.pageErrors })
      await viewer.close()
      fs.rmSync(saved.path)
      fs.rmSync(exported.path)
    }

    // What the Studio refuses, to show the checks above can tell a load from a refusal.
    const first = CATALOG.artworks[0]
    const good = JSON.parse(fs.readFileSync(path.join(OUT, 'studio', 'presets', `${first.id}.json`), 'utf8'))
    await openPreset(path.join(OUT, 'studio', 'presets', `${first.id}.json`))
    const before = await studio.evaluate(() => document.getElementById('preview').settings.character)
    const withoutPulse = structuredClone(good)
    delete withoutPulse.card.pulse
    fs.writeFileSync(path.join(temp, 'without-pulse.json'), JSON.stringify(withoutPulse))
    const refusedPulse = await openPreset(path.join(temp, 'without-pulse.json'))
    // A website preset names its images by address; the Studio takes embedded images only.
    const last = CATALOG.artworks.at(-1)
    const refusedAddress = await openPreset(path.join(PUBLIC, 'presets', `${last.id}.json`))
    const after = await studio.evaluate(() => document.getElementById('preview').settings.character)
    report.equal('A7.refusals', 'the Studio refuses a preset without "pulse" and a website preset (image addresses), and keeps the card it had',
      { withoutPulse: 'Choose a COZMC Galaxy v1 preset.', websitePreset: 'Use an embedded PNG, WebP or portrait JPEG under 17 MB.', cardKept: true },
      { withoutPulse: refusedPulse.text, websitePreset: refusedAddress.text, cardKept: before === after && after === good.card.character })

    const offFile = log.requests.filter(request => !/^(file|data|blob):/.test(request.url)).map(request => request.url)
    report.equal('A7.offline', 'the Studio asked for nothing but its own file, and ran without a console error or an uncaught error',
      { requestsOffTheFile: [], remoteAttempts: [], console: [], page: [] },
      { requestsOffTheFile: offFile, remoteAttempts: context.remoteAttempts, console: unexpectedErrors(log), page: log.pageErrors })
    await context.close()
  } finally {
    fs.rmSync(temp, { recursive: true, force: true })
  }
  report.skip('A7.older-studio', 'the older Galaxy v1.2 Studio build (SHA-256 8a15484c…fafb)', 'only the BEX-signed build named first in the spec was opened')
  report.skip('A7.png', 'the Studio\'s "High-resolution PNG" export', 'not asked for in the spec; the kit\'s toPNG is covered in render.browser.mjs')
  report.note('The Studio was driven through its file input, buttons and downloads in headless Chromium, opened from disk. A person has not used it by hand in this test.')
})
