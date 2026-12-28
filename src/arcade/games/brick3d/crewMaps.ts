import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three'
import { SUIT_SHEETS, SUIT_SIZE } from './crewMapsData'

/* ============================================================
   THE BUILDER'S SUIT MAPS, READY MADE. Moonshot paints its astronaut's
   suit on the graphics card when the game starts. On a computer whose
   browser has to translate that painter's shader first (or has no
   graphics card to run it on) this alone took ten seconds and more, for
   a figure forty pixels tall. So here the six suits were painted once,
   by the same painter, when the game was built (scripts/arcade-3d/crew-suits.mjs),
   and are only unpacked: six small pictures, one per suit.
   A sheet is 4 x SUIT_SIZE wide and 2.5 x SUIT_SIZE tall. Numbers that
   are not colours are stored as grey:
     row 0: suit colour | suit closed-in | suit slope x | suit slope y
     row 1: suit roughness | suit metal | shell colour over shell closed-in | shell slope x over shell slope y
     row 2 (half height): shell roughness | shell metal
   The four maps hold what Moonshot's four hold (heroMaps.ts), except that
   the shell's slopes are bytes here: see SHELL_SLOPE.
   ============================================================ */

const S = SUIT_SIZE, H = S / 2

/** One suit, unpacked into the bytes of its four maps: suit colour, suit slopes, shell colour, shell slopes. */
async function unpack(sheet: string): Promise<Uint8Array[]> {
  const raw = atob(sheet), bytes = new Uint8Array(raw.length)
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  const picture = await createImageBitmap(new Blob([bytes], { type: 'image/webp' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })
  const canvas = document.createElement('canvas'); canvas.width = 4 * S; canvas.height = 2.5 * S
  const x = canvas.getContext('2d', { willReadFrequently: true })
  if (!x) throw new Error('no 2D canvas for the suit maps')
  x.drawImage(picture, 0, 0); picture.close()
  const px = x.getImageData(0, 0, canvas.width, canvas.height).data, W = canvas.width
  canvas.width = canvas.height = 0
  /** A map from four places on the sheet: the first gives red, green and blue when `colour`, else red only. */
  const map = (h: number, colour: boolean, at: readonly (readonly [number, number])[]) => {
    const out = new Uint8Array(S * h * 4)
    for (let y = 0; y < h; y++) for (let u = 0; u < S; u++) {
      const o = (y * S + u) * 4
      if (colour) { const i = ((at[0][1] + y) * W + at[0][0] + u) * 4; out[o] = px[i]; out[o + 1] = px[i + 1]; out[o + 2] = px[i + 2]; out[o + 3] = px[((at[1][1] + y) * W + at[1][0] + u) * 4] }
      else for (let n = 0; n < 4; n++) out[o + n] = px[((at[n][1] + y) * W + at[n][0] + u) * 4]
    }
    return out
  }
  return [
    map(S, true, [[0, 0], [S, 0]]), map(S, false, [[2 * S, 0], [3 * S, 0], [0, S], [S, S]]),
    map(H, true, [[2 * S, S], [2 * S, S + H]]), map(H, false, [[3 * S, S], [3 * S, S + H], [0, 2 * S], [S, 2 * S]]),
  ]
}

export function createSuitMaps() {
  const blank = (h: number) => new Uint8Array(S * h * 4)
  const texture = (h: number, round: boolean) => {
    const t = new DataTexture(blank(h), S, h, RGBAFormat, UnsignedByteType)
    t.generateMipmaps = true; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = 4
    if (round) t.wrapS = RepeatWrapping
    t.needsUpdate = true
    return t
  }
  const suit = [texture(S, false), texture(S, false)], shell = [texture(H, true), texture(H, true)], all = [...suit, ...shell]
  const suits: Record<string, Uint8Array[]> = {}
  let wanted = '', shown = ''
  const show = () => {
    const maps = suits[wanted]
    if (!maps || shown === wanted) return
    shown = wanted
    all.forEach((t, i) => { (t.image as { data: Uint8Array }).data = maps[i]; t.needsUpdate = true })
  }
  /** Every suit unpacked: a few hundredths of a second each. Wait for this before the first picture. */
  const ready = Promise.all(Object.entries(SUIT_SHEETS).map(async ([name, sheet]) => { suits[name] = await unpack(sheet) })).then(show)
  return {
    suit, shell, ready,
    /** Which suit the maps show from now on. Changes bytes only; makes nothing. */
    paint(name: string) { wanted = name; show() },
    dispose() { all.forEach(t => t.dispose()) },
  }
}
