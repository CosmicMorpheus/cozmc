import { CanvasTexture, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, SRGBColorSpace } from 'three'
import { ADVERT_SHAPES, type AdvertShape, BILLBOARDS, createAdvertCanvas, paintAdvert, whenSaira } from '../billboards'
import { picturePlates } from './brand'
import type { Materials, Tier } from './contract'
import { quiet } from './quiet'

/* ============================================================
   THE SIGN'S FACE IN 3D: "Advertise your token here" (billboards.ts)
   as one upright plate, twice as wide as high. It is the same kind of
   plate, with the same shader, as the plates that carry COZMC's marks
   (brand.ts): an ordinary surface that the sun lights, with light of
   its own as a lit sign has, and never bright enough to reach the
   glow pass. So a sign costs a game no shader it did not already
   have, 2 triangles and one picture.

   The picture is drawn once, on a 2D canvas, when the game is built,
   in the brand's type if the page has it by then. If the type comes
   later, the picture is drawn once more and handed over again: one
   small upload, no shader, none of the game's random numbers.
   Whoever makes a face disposes of it (geometry, material, picture).
   Null when the signs are switched off or no canvas can be had: the
   caller then shows nothing, and nothing else changes.
   ============================================================ */

/** Light of its own, as the marks' plates have (0.6), and the brightest any part is drawn: well under the glow pass's 0.9 (the letters keep their edges) and under the words the game itself writes. */
const GLOW = 0.6, MOST = 0.68
export interface AdvertFace {
  /** Subject layer, casts no shadow, upright. Add it to the scene, or to a group that is only moved and scaled. */
  readonly mesh: ReturnType<typeof picturePlates>
  /** 1: lit as built. Less: dimmer, down to 0.03, for when something of the game passes in front of it. Changes one number; nothing is compiled. */
  setPower(power: number): void
  dispose(): void
}

/** A face `width` units wide (a board half as high, a plate two ninths), its middle at the mesh's own place. Call while building, never in a run.
    `again`: called when the picture has changed after it was first shown (the brand's type came late), for a page that is showing a still picture. */
export function createAdvertFace(mats: Materials, tier: Tier, width: number, shape: AdvertShape = 'board', again?: () => void): AdvertFace | null {
  if (!BILLBOARDS.enabled) return null
  const canvas = createAdvertCanvas(tier.textures < 512, shape)
  if (!canvas) return null
  return quiet(() => {                                                    // three draws a random number for every texture, geometry and material it makes
    const texture = new CanvasTexture(canvas, undefined, ClampToEdgeWrapping, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter)
    texture.colorSpace = SRGBColorSpace; texture.flipY = false; texture.premultiplyAlpha = false; texture.generateMipmaps = true; texture.anisotropy = 4
    const cap = { value: MOST }
    const mesh = picturePlates(() => texture, mats, ADVERT_SHAPES[shape].aspect, GLOW, cap, [{ x: 0, y: 0, z: 0, w: width, field: 0, glow: GLOW, finish: 'board' }])
    let gone = false
    whenSaira(() => {                                                      // the brand's type has come since the picture was drawn: once more, in it
      const ctx = gone ? null : canvas.getContext('2d')
      if (!ctx) return
      paintAdvert(ctx, canvas.width, canvas.height, shape, true)
      quiet(() => { texture.needsUpdate = true })
      again?.()
    })
    return {
      mesh,
      setPower(power) { cap.value = MOST * Math.max(0.03, Math.min(1, power)) },
      dispose() {
        if (gone) return
        gone = true; mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); texture.dispose()
        canvas.width = canvas.height = 0                                 // gives the canvas's own memory back at once
      },
    }
  })
}
