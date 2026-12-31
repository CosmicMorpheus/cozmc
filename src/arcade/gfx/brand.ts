import { BufferAttribute, BufferGeometry, ClampToEdgeWrapping, Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, Mesh, type MeshStandardMaterial, RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType } from 'three'
import { LAYER, type Materials, type Tier } from './contract'
import { quiet } from './quiet'

/* ============================================================
   COZMC IN THE 3D WORLDS: the brand's colours, its foil, and its two
   marks (the green pixel infinity icon and the COZMC wordmark) as
   things that stand in the world: painted, printed or stitched, lit
   by the sun like everything else.

   The marks are the site's own pictures (brand/, byte-for-byte copies
   of public/ made by scripts/arcade-3d/brand-art.mjs). Nothing here
   redraws, recolours, stretches, turns or outlines them: a plate is an
   upright black field with the picture in its middle, and that is all.
   The brand guide (brand/brand-kit.html) wants the wordmark at least
   120 px wide on screen, with clear space round it: where that cannot
   be had, show the icon instead (wordmarkFits).
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

/** The brand guide's colours, exactly. Blood is for alerts only. */
export const BRAND = {
  phosphor: '#8dff6a', phosphorDeep: '#2c6b1f', fire: '#ff5a1f', ember: '#ffb020', gold: '#f2c45c', cyan: '#59e6ff', violet: '#b06bff',
  blood: '#ff2d2d', black: '#000000', bone: '#f1efe6',
} as const
/** The guide's holographic foil: pink, gold, mint, sky, lilac, and round again. */
export const FOIL_STOPS: readonly string[] = ['#ff8ad8', '#ffd88a', '#8dffb7', '#7fd8ff', '#b79bff']
/** The guide's flame, from its hot foot to its tip. */
export const FLAME_STOPS: readonly string[] = ['#ffd13a', '#ff8a1f', '#ff3d1f']

/** A colour as the shaders want it (light, not screen numbers). */
export const glsl = (hex: string, k = 1) => { const c = new Color(hex); return `vec3(${(c.r * k).toFixed(4)}, ${(c.g * k).toFixed(4)}, ${(c.b * k).toFixed(4)})` }
/** vec3 cozmcFoil(float t): the foil's colours, t wraps at 1. For a thin film: take t from the angle between the surface and the eye (and a little
    from the place), so that the colour runs as the thing turns, as real foil does. Never fill a surface with it flat. */
export const FOIL_GLSL = /* glsl */`
vec3 cozmcFoil(float t) {
  float x = fract(t) * 5.0, f = fract(x); int i = int(x); f = f * f * (3.0 - 2.0 * f);
  vec3 a = i == 0 ? ${glsl(FOIL_STOPS[0])} : i == 1 ? ${glsl(FOIL_STOPS[1])} : i == 2 ? ${glsl(FOIL_STOPS[2])} : i == 3 ? ${glsl(FOIL_STOPS[3])} : ${glsl(FOIL_STOPS[4])};
  vec3 b = i == 0 ? ${glsl(FOIL_STOPS[1])} : i == 1 ? ${glsl(FOIL_STOPS[2])} : i == 2 ? ${glsl(FOIL_STOPS[3])} : i == 3 ? ${glsl(FOIL_STOPS[4])} : ${glsl(FOIL_STOPS[0])};
  return mix(a, b, f);
}`

/* ---------------- the marks ---------------- */
export type MarkName = 'icon' | 'wordmark'
/** width / height of each picture */
export const MARK_ASPECT: Record<MarkName, number> = { icon: 1, wordmark: 408 / 108 }
export interface BrandArt {
  /** Its picture has come and is decoded. */
  has(m: MarkName): boolean
  /** The picture, top row first (no flip), colours as the file has them; a wordmark's see-through parts are already black. Null until it has come. */
  texture(m: MarkName): Texture | null
  /** Resolves when every picture asked for has come or failed. Never rejects. */
  readonly ready: Promise<void>
  dispose(): void
}

/* For the site each picture is a file of its own beside the 3D code, fetched from the site itself; a game packed into one file carries them inside. */
const FILES = import.meta.glob<string>('./brand/*.{png,webp}', { query: '?url', import: 'default', eager: true })
const urlOf = (file: string) => Object.entries(FILES).find(([path]) => path.endsWith('/' + file))?.[1]

const bytes = async (url: string): Promise<Blob> => {
  if (url.startsWith('data:')) {                                          // carried inside the page: no request
    const comma = url.indexOf(','), raw = atob(url.slice(comma + 1)), out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return new Blob([out], { type: url.slice(5, url.indexOf(';')) })
  }
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${answer.status}`)
  return answer.blob()
}

/** Fetches and decodes off the page's thread. Never rejects: a picture that does not come is simply not there, and its plates stay plain black.
    `again` is called when a picture has come (the picture on screen would now look different). Low gets the smaller wordmark. */
export function loadBrandArt(tier: Tier, want: readonly MarkName[], again?: () => void): BrandArt {
  const file: Record<MarkName, string> = { icon: 'icon-192.png', wordmark: tier.textures < 512 ? 'wordmark-272.webp' : 'wordmark-408.webp' }
  const got = new Map<MarkName, Texture>()
  let gone = false
  const one = async (m: MarkName) => {
    try {
      const url = urlOf(file[m]); if (!url) return
      // a see-through picture is multiplied by how solid it is: it only ever stands on black, and its soft edge then filters cleanly
      const picture = await createImageBitmap(await bytes(url), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'none' })
      if (gone) { picture.close(); return }
      quiet(() => {                                                       // three draws a random number for every texture it makes
        const t = new Texture(picture as unknown as HTMLImageElement, undefined, ClampToEdgeWrapping, ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType)
        t.colorSpace = SRGBColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true
        got.set(m, t)
      })
      again?.()
    } catch { /* not there: a plain black plate */ }
  }
  const ready = Promise.all([...new Set(want)].map(one)).then(() => undefined)
  return {
    has: m => got.has(m), texture: m => got.get(m) ?? null, ready,
    dispose() { gone = true; for (const t of got.values()) { t.dispose(); (t.image as ImageBitmap | null)?.close?.() } got.clear() },
  }
}

/** The picture's own numbers (red, green, blue, how solid: 0 to 255, top row first), for whoever shapes something after a mark. Null until it has come. */
export function markPixels(art: BrandArt, m: MarkName): { data: Uint8ClampedArray; w: number; h: number } | null {
  const picture = art.texture(m)?.image as ImageBitmap | undefined
  if (!picture || typeof document === 'undefined') return null
  try {
    const c = document.createElement('canvas'); c.width = picture.width; c.height = picture.height
    const x = c.getContext('2d', { willReadFrequently: true }); if (!x) return null
    x.drawImage(picture, 0, 0)
    return { data: x.getImageData(0, 0, c.width, c.height).data, w: c.width, h: c.height }
  } catch { return null }
}

/** One small black texture, for a shader that wants a mark's picture before it has come. The caller disposes it. Inside quiet(). */
export function noMark(): DataTexture { const t = new DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); t.colorSpace = SRGBColorSpace; t.needsUpdate = true; return t }

export interface PlateSpec {
  /** the middle of the mark, world units */
  x: number; y: number; z: number
  /** width of the mark itself; its height follows MARK_ASPECT */
  w: number
  /** the black field round it, as a share of the mark's height (default 0.25; for the wordmark at least 0.85, the guide's clear space) */
  field?: number
  /** 0: paint, print or thread, lit by the sun only (default). More: light of its own, as a back-lit sign has. Icon up to 0.9, wordmark up to 0.6. */
  glow?: number
  /** how it takes the light: enamel 0.35, cloth 0.85, board 0.7 (roughness) */
  finish?: 'enamel' | 'cloth' | 'board'
  /** more black field to the sides and above and below, in world units, on top of `field`: for a plate that is the whole face of a board */
  around?: readonly [number, number]
  /** show only the middle share of the picture's height (the icon: 0.5 leaves out the empty black above and below the infinity, so a mark 26 units wide
      needs 13 rows and not 26). The mark itself is not scaled or changed; the band's first and last sixteenth fade to the black field, so the
      picture's faint wisps do not end in a line. Left out: all of it. */
  band?: number
}
/** Where the middle of a band is in the icon's picture (0 top, 1 bottom): the infinity's own middle, a little above the picture's. */
const BAND_MIDDLE = 0.482
const ROUGH = { enamel: 0.35, cloth: 0.85, board: 0.7 } as const
/** Never brighter than this, so that no part of a wordmark reaches the glow pass (which keeps what is brighter than 0.9): glow would smear its edge. */
const WORDMARK_MOST = 0.86

/** ONE mesh and ONE draw call for all plates of one mark, 2 triangles a plate: a black field with the mark in its middle. Upright and square to the
    eye, always: add it to the scene, or to a group that is only ever moved and scaled, never turned. Subject layer, casts no shadow. An ordinary lit
    surface (the sun lights it); `glow` adds light of its own. Until the picture has come a plate is plain black; nothing waits for it.
    The mesh owns its geometry and its material: dispose of both. Call only while building. */
export function brandPlates(art: BrandArt, mats: Materials, mark: MarkName, specs: readonly PlateSpec[]): Mesh<BufferGeometry, MeshStandardMaterial> {
  return picturePlates(() => art.texture(mark), mats, MARK_ASPECT[mark], mark === 'wordmark' ? 0.6 : 0.9, { value: mark === 'wordmark' ? WORDMARK_MOST : 0 }, specs)
}
/** The plates themselves, for any picture that stands on black (brandPlates for COZMC's marks; gfx/billboard.ts for a sign): the same mesh, the same
    shader. `picture` is asked before every drawing and may say null (plain black). `aspect` is the picture's width / height, `most` the most light
    of its own a spec may ask for, and `cap` the brightest any part may be drawn (0: no cap): the caller keeps it and may change its value. */
export function picturePlates(picture: () => Texture | null, mats: Materials, aspect: number, most: number, cap: { value: number }, specs: readonly PlateSpec[]): Mesh<BufferGeometry, MeshStandardMaterial> {
  const n = specs.length, at = new Float32Array(n * 12), normal = new Float32Array(n * 12), uv = new Float32Array(n * 8), plate = new Float32Array(n * 12), index: number[] = []
  specs.forEach((s, i) => {
    const band = Math.max(0.05, Math.min(1, s.band ?? 1)), mid = band < 1 ? BAND_MIDDLE : 0.5, h = (s.w / aspect) * band, f = Math.max(0, s.field ?? 0.25) * h, fx = f + Math.max(0, s.around?.[0] ?? 0), fy = f + Math.max(0, s.around?.[1] ?? 0), hx = s.w / 2 + fx, hy = h / 2 + fy, ux = fx / s.w, uy = (0.5 + fy / h) * band
    // top left, top right, bottom right, bottom left; the picture's first row is its top
    ;[[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([a, b], k) => {
      const o = i * 4 + k
      at.set([s.x + a * hx, s.y + b * hy, s.z], o * 3); normal.set([0, 0, 1], o * 3)
      uv.set([a < 0 ? -ux : 1 + ux, b > 0 ? mid - uy : mid + uy], o * 2); plate.set([ROUGH[s.finish ?? 'enamel'], Math.max(0, Math.min(most, s.glow ?? 0)), band], o * 3)
    })
    index.push(i * 4, i * 4 + 3, i * 4 + 1, i * 4 + 1, i * 4 + 3, i * 4 + 2)
  })
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(at, 3)); g.setAttribute('normal', new BufferAttribute(normal, 3)); g.setAttribute('markUv', new BufferAttribute(uv, 2)); g.setAttribute('plate', new BufferAttribute(plate, 3)); g.setIndex(index)
  const base = mats.surface({ color: '#ffffff', rough: 1 }), m = base.clone(), key = base.customProgramCacheKey(), none = noMark(), uMark = { value: picture() ?? none as Texture }, uMost = cap
  m.envMapIntensity = 0.15                                                // a black field must stay black: little of the bright ground mirrored in it
  m.onBeforeCompile = (s, r) => {
    base.onBeforeCompile.call(base, s, r)
    s.uniforms.uMark = uMark; s.uniforms.uMost = uMost
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 markUv; attribute vec3 plate; varying vec2 vMarkUv; varying vec3 vPlate;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMarkUv = markUv; vPlate = plate;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uMark; uniform float uMost; varying vec2 vMarkUv; varying vec3 vPlate; vec3 ink;')
      // the field is black; the mark is the picture's own colours, laid on it and nothing else
      .replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
        { vec2 e = max(fwidth(vMarkUv), 1e-5), in_ = clamp((0.5 - abs(vMarkUv - 0.5)) / e + 0.5, 0.0, 1.0); ink = texture2D(uMark, vMarkUv).rgb * in_.x * in_.y;
          if (vPlate.z < 0.999) ink *= smoothstep(0.0, 0.06 * vPlate.z, 0.5 * vPlate.z - abs(vMarkUv.y - ${BAND_MIDDLE})); diffuseColor.rgb = ink; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vPlate.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += ink * vPlate.y;')
      .replace('#include <opaque_fragment>', 'if (uMost > 0.0) { float most = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)); outgoingLight *= min(1.0, uMost / max(most, 1e-4)); }\n#include <opaque_fragment>')
  }
  m.customProgramCacheKey = () => key + '|plate'
  m.addEventListener('dispose', () => none.dispose())
  const mesh = new Mesh(g, m)
  mesh.layers.set(LAYER.subject); mesh.castShadow = false; mesh.receiveShadow = false
  mesh.onBeforeRender = () => { uMark.value = picture() ?? none }   // the picture may come later
  return mesh
}

/** True when a mark `units` wide is at least 120 CSS px wide on this canvas (the guide's least size for the wordmark). `pictureUnits`: how many units the
    picture is across (192). Call from resize() only, never each picture: it asks the page for the canvas's size. */
export function wordmarkFits(canvas: HTMLCanvasElement, units: number, pictureUnits = 192): boolean {
  const css = canvas.clientWidth || canvas.width / (typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1)
  return (css * units) / pictureUnits >= 120
}
