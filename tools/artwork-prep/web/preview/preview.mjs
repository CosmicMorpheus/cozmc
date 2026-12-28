/** The local review page: pick an artwork of the prepared catalog, look at it as a Holo card, save a Studio preset.
 *  Everything shown comes from /catalog.json through the adapter's checks. The page itself reads one thing from
 *  its address: ?holo=off, which keeps the static image.
 */
import { createPreviewPreset, createStudioPreset, mountHoloPreview, validateCatalog } from '../holo-adapter.mjs'

const $ = id => document.getElementById(id)
const EFFECTS = ['foil', 'stars', 'tilt']
/** How wide the image shows (preview.css), so the browser can pick one of the catalog's smaller copies. */
const IMAGE_SIZES = '(max-width: 700px) 100vw, 440px'
const holoWanted = new URLSearchParams(location.search).get('holo') !== 'off'

const STATUS_TEXT = {
  loading: 'Loading the Holo preview…',
  holo: 'Holo preview shown.',
  static: holoWanted
    ? 'Static image shown. The Holo renderer is not loaded.'
    : 'Static image shown. The Holo effect is switched off (?holo=off).',
}
/** After a failed card the page says what the visitor has in its place: the plain image if it arrived, the
    title and credit alone if it did not, and neither claim while the image is still on its way. */
function failedText(image) {
  const about = !image.complete ? '' : image.naturalWidth > 0 ? ' The plain artwork is shown instead.' : ' The artwork could not be loaded either.'
  return `The Holo preview could not load.${about} Check the local files, then retry.`
}

let catalog = null
let handle = null
let paused = false

/** The adapter's short error code, or a fixed word for anything else: never an error's own text. */
const codeOf = error => (/^[a-z][a-z0-9_]{2,63}$/.test(error?.message) ? error.message : 'unexpected_error')

function say(state, text) {
  $('status').dataset.state = state
  $('status').textContent = text
}

const effects = () => Object.fromEntries(EFFECTS.map(key => [key, Number($(key).value)]))

function setPaused(next) {
  paused = next
  $('pause').textContent = paused ? 'Resume motion' : 'Pause motion'
  $('pause').setAttribute('aria-pressed', String(paused))
}

/** Sends the sliders and the pause button to the card, through the adapter's bounds check. */
function applyToCard() {
  const { foil, stars, tilt } = createPreviewPreset(catalog, $('artwork').value, effects()).card
  handle.element?.configure({ foil, stars, tilt, paused })
}

/** Brings the controls and the status line in step with the preview. */
function render() {
  const state = handle.status()
  $('retry').hidden = state !== 'failed'
  $('pause').disabled = state !== 'holo'
  if (state === 'holo') applyToCard()
  say(state, state === 'failed' ? failedText(handle.image) : STATUS_TEXT[state])
}

function showArtwork() {
  handle?.destroy()
  handle = null
  setPaused(false)
  $('retry').hidden = true
  $('pause').disabled = true
  try {
    // Every later change of status renders again: loaded, failed, failed after it was shown, retrying. The
    // adapter calls back only after this call has returned and never for destroy(), so `handle` is this mount.
    handle = mountHoloPreview($('mount'), catalog, $('artwork').value, effects(), { holo: holoWanted, sizes: IMAGE_SIZES, onStatus: render })
  } catch (error) {
    say('error', `This artwork could not be shown (${codeOf(error)}).`)
    return
  }
  // The failure text depends on whether the plain image arrived, which can be settled after the card has failed.
  const current = handle
  const imageSettled = () => { if (handle === current && current.status() === 'failed') render() }
  current.image.addEventListener('load', imageSettled)
  current.image.addEventListener('error', imageSettled)
  render()
}

async function saveStudioPreset() {
  const artworkId = $('artwork').value
  $('save').disabled = true
  $('saveNote').textContent = 'Building the Studio preset…'
  try {
    const preset = await createStudioPreset(catalog, artworkId, effects())
    const address = URL.createObjectURL(new Blob([`${JSON.stringify(preset, null, 2)}\n`], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = address
    link.download = `${artworkId}-studio-preset.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(address), 1000)
    $('saveNote').textContent = 'Studio preset saved. It is a review file for Holo Studio, not a mint record.'
  } catch (error) {
    $('saveNote').textContent = `The Studio preset could not be built (${codeOf(error)}).`
  } finally {
    $('save').disabled = false
  }
}

function fillControls() {
  const { collection, holo, artworks } = catalog
  $('heading').textContent = `${collection.name} · ${collection.artist}`
  document.title = `${collection.name} · artwork review`
  for (const artwork of artworks) {
    const option = document.createElement('option')
    option.value = artwork.id
    option.textContent = artwork.sign ? `${artwork.sign[0].toUpperCase()}${artwork.sign.slice(1)} — ${artwork.title}` : artwork.title
    $('artwork').append(option)
  }
  for (const key of EFFECTS) {
    $(key).value = String(holo.effects[key])
    $(`${key}Value`).value = $(key).value
    $(key).disabled = false
    $(key).addEventListener('input', () => {
      $(`${key}Value`).value = $(key).value
      if (handle?.status() === 'holo') applyToCard()
    })
  }
  $('artwork').disabled = false
  $('save').disabled = false
  $('artwork').addEventListener('change', showArtwork)
  $('pause').addEventListener('click', () => {
    setPaused(!paused)
    if (handle?.status() === 'holo') applyToCard()
  })
  $('retry').addEventListener('click', () => { handle?.retry() })
  $('save').addEventListener('click', saveStudioPreset)
}

async function start() {
  try {
    const response = await fetch('/catalog.json', { credentials: 'omit', redirect: 'error', cache: 'no-store' })
    if (!response.ok) throw new Error('catalog_not_found')
    catalog = validateCatalog(await response.json())
  } catch (error) {
    say('error', `The catalog could not be loaded or did not pass its checks (${codeOf(error)}). Serve a prepared public folder with tools/serve.py.`)
    return
  }
  fillControls()
  showArtwork()
}

start()
