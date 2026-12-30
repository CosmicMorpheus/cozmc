import { type Camera, ClampToEdgeWrapping, Mesh, NearestFilter, NoBlending, NoColorSpace, OrthographicCamera, PlaneGeometry, RGBAFormat, ShaderMaterial, Texture, UnsignedByteType, Vector4, type WebGLRenderTarget, type WebGLRenderer } from 'three'
import { quiet } from './quiet'

/* ============================================================
   MAPS MADE BEFOREHAND.
   Every map the 3D games draw on the graphics card at start-up
   (suits, hazards, mountains, soil, surfaces, the light all round)
   comes out the same on every visit. So they are drawn once, when
   the game is built (scripts/arcade-3d/prebake.mjs), and shipped as pictures.
   At start-up a picture is decoded off the page's own thread and
   copied into the very target the drawing would have filled, with
   one tiny shader for all of them: the target, its filtering, its
   smaller copies and everything that reads it stay exactly as they
   were. A map whose picture is missing, or does not decode, is
   drawn as before: has() answers false, and the place that asked
   goes its old way.

   A picture file is a grid: one column for each layer (the six
   sides of a cube, the layers of an array), and for kind 'g' one
   row for each channel kept, as grey: a codec that halves colour
   detail must not be let near slopes and roughness.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

/** One map in the list prebake.mjs writes.
    kind 'g': files[0] holds each kept channel as a grey row; rows[c] is the row of channel c, or -1 where the channel is the same everywhere (lo[c]).
    kind 'c': files[0] is colour; files[1], where there is one, is the fourth channel as grey (rows[3] = 0), else it is lo[3] everywhere.
    kind 'm': light far brighter than white: files[0] is its colour, files[1] the square root of how bright, as a share of hi[0].
    A channel's number is lo + (hi - lo) * what the picture holds (0 to 1). Where sq[c] is 1 the picture holds the signed square root instead (0.5 = nought):
    slopes that are nearly all small, with a few steep ones, keep their fine steps near nought. The number is then hi * s * |s|, s from -1 to 1. */
export interface MapEntry { w: number; h: number; n: number; kind: 'g' | 'c' | 'm'; files: string[]; rows: number[]; lo: number[]; hi: number[]; sq?: number[]; /** the tiers that use it, by first letter (left out: all): only theirs are ever fetched */ for?: string }
export type MapList = Record<string, MapEntry>
/** For the tools (GfxHook.maps). */
export interface MapTest {
  /** maps whose name contains this are treated as missing ('' or left out: none; '*': all of them) */
  skip?: string
  /** maps whose name contains this get a file that is no picture */
  spoil?: string
  /** prebake.mjs: told every map the graphics card has just drawn (the numbers read back from it), and no picture is used */
  capture?: (name: string, layer: number, w: number, h: number, float: boolean, data: Uint8Array | Float32Array) => void
  /** filled in: how many were copied from pictures, how many were drawn, and what failed */
  used?: number; drawn?: number; failed?: string[]
}
export interface Premade {
  /** Fetch and decode the pictures of every listed map whose name `pick` accepts. Never rejects: what fails is simply not there.
      `keep`: do not let them go once copied (the tools change suits and draw at once; this costs memory, so the site never asks for it). */
  load(pick: (name: string) => boolean, keep?: boolean): Promise<void>
  /** Its pictures are decoded and waiting. */
  has(name: string, w: number, h: number): boolean
  /** It is in the list and has not failed: load() may still bring it. */
  listed(name: string, w: number, h: number): boolean
  /** On the site: one of the maps whose name `pick` accepts should be a picture by now, and isn't (still on its way, or broken). The site then doesn't
      draw it itself, as the tools do: Windows takes up to minutes to make those shaders ready, and when 3D is given up meanwhile, Chrome's graphics stand
      still until it has finished, in every tab. Asked before the maps are copied. Always false for the tools (MapTest). */
  late(pick: (name: string) => boolean): boolean
  /** Copy layer `layer` of the map into `to` (for a cube the side, for an array the layer). False: not there, draw it yourself. Once every layer
      has been copied the pictures are let go; to copy again, load() again. Inside quiet(). */
  put(r: WebGLRenderer, name: string, to: WebGLRenderTarget, layer?: number, level?: number): boolean
  /** Tell the tools that `to` has just been drawn the old way. */
  drew(r: WebGLRenderer, name: string, to: WebGLRenderTarget, layer?: number, level?: number): void
  /** The shader put() copies with, for handing to the graphics card early (compile.ts: handOver). Keep it until the last map is in. */
  shaders(): ShaderMaterial[]
  /** prebake.mjs is listening: draw every variant there is, so that it is told all of them. */
  readonly capturing: boolean
  dispose(): void
}

const COPY = /* glsl */`precision highp float; precision highp int;
uniform sampler2D first, second; uniform ivec4 rows; uniform ivec2 cell; uniform int kind; uniform vec4 lo, span, sq;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy) + ivec2(cell.x, 0); vec4 v = vec4(0.0);
  if (kind == 0) {
    if (rows.x >= 0) v.x = texelFetch(first, p + ivec2(0, rows.x * cell.y), 0).g;
    if (rows.y >= 0) v.y = texelFetch(first, p + ivec2(0, rows.y * cell.y), 0).g;
    if (rows.z >= 0) v.z = texelFetch(first, p + ivec2(0, rows.z * cell.y), 0).g;
    if (rows.w >= 0) v.w = texelFetch(first, p + ivec2(0, rows.w * cell.y), 0).g;
  } else if (kind == 1) {
    v.rgb = texelFetch(first, p, 0).rgb;
    if (rows.w >= 0) v.w = texelFetch(second, p, 0).g;
  } else {
    float m = texelFetch(second, p, 0).g; v.rgb = texelFetch(first, p, 0).rgb * m * m;
  }
  vec4 s = v * 2.0 - 1.0;
  gl_FragColor = lo + span * mix(v, s * abs(s), sq);
}`
const brush = () => new ShaderMaterial({ vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: COPY, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false })

const bytes = async (url: string): Promise<Blob> => {
  if (url.startsWith('data:')) {                                          // a page that carries everything in itself: no request, whatever the page's rules for requests are
    const comma = url.indexOf(','), raw = atob(url.slice(comma + 1)), out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return new Blob([out], { type: url.slice(5, url.indexOf(';')) })
  }
  const answer = await fetch(url)
  if (!answer.ok) throw new Error(`${answer.status}`)
  return answer.blob()
}
const decode = async (blob: Blob): Promise<ImageBitmap> => {
  // the numbers in the file, untouched: no colour management, nothing multiplied
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }) } catch { return createImageBitmap(blob) }
}

/** `list`: what prebake.mjs wrote. `urls`: where each of its files is (left out or empty: that map is drawn as before). `tier`: 'high', 'medium' or 'low'. */
export function createPremade(list: MapList, urls: Record<string, string | undefined>, tier: string, test?: MapTest): Premade {
  type Ready = { e: MapEntry; pictures: Texture[]; left: number; keep: boolean }
  const ready = new Map<string, Ready>(), failed = new Set<string>(), asked = new Map<string, Promise<void>>()
  const key = (name: string, w: number, h: number) => `${name}@${w}x${h}`
  const usable = (k: string) => {
    const e = list[k]
    if (!e || !(e.for ?? 'hml').includes(tier[0]) || failed.has(k) || test?.capture) return false
    if (test?.skip !== undefined && test.skip !== '' && (test.skip === '*' || k.includes(test.skip))) return false
    return e.files.every(f => !!urls[f])
  }
  const uniforms = { first: { value: null as Texture | null }, second: { value: null as Texture | null }, rows: { value: new Vector4() }, cell: { value: [0, 0] }, kind: { value: 0 }, lo: { value: new Vector4() }, span: { value: new Vector4() }, sq: { value: new Vector4() } }
  let copier: ShaderMaterial | null = null, page: Mesh | null = null, gone = false
  const eye: Camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const free = (x: Ready) => { for (const t of x.pictures) { t.dispose(); (t.image as ImageBitmap | null)?.close?.() } }
  if (test) { test.used = 0; test.drawn = 0; test.failed = [] }

  const fetchOne = (k: string, keep: boolean): Promise<void> => {
    const e = list[k]
    return Promise.all(e.files.map(async f => {
      const blob = test?.spoil && k.includes(test.spoil) ? new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], { type: 'image/webp' }) : await bytes(urls[f]!)
      const picture = await decode(blob), tiles = e.kind === 'g' ? Math.max(0, ...e.rows) + 1 : 1
      if (picture.width !== e.w * e.n || picture.height !== e.h * tiles) { picture.close(); throw new Error('size') }
      return picture
    })).then(pictures => {
      if (gone) { for (const p of pictures) p.close(); return }
      // inside quiet(): the pictures may arrive in the middle of a run, and three draws random numbers for every texture it makes
      quiet(() => ready.set(k, { e, left: e.n, keep, pictures: pictures.map(p => {
        const t = new Texture(p as unknown as HTMLImageElement, undefined, ClampToEdgeWrapping, ClampToEdgeWrapping, NearestFilter, NearestFilter, RGBAFormat, UnsignedByteType)
        t.colorSpace = NoColorSpace; t.flipY = false; t.premultiplyAlpha = false; t.generateMipmaps = false; t.needsUpdate = true
        return t
      }) }))
    }, error => { failed.add(k); test?.failed?.push(`${k}: ${String(error)}`) })
  }

  return {
    load(pick, keep = false) {
      const all: Promise<void>[] = []
      for (const k of Object.keys(list)) {
        if (!pick(k.slice(0, k.lastIndexOf('@'))) || !usable(k) || ready.has(k)) continue
        let p = asked.get(k)
        if (!p) { p = fetchOne(k, keep).finally(() => asked.delete(k)); asked.set(k, p) }
        all.push(p)
      }
      return Promise.all(all).then(() => undefined)
    },
    has: (name, w, h) => ready.has(key(name, w, h)),
    listed: (name, w, h) => usable(key(name, w, h)),
    late: pick => !test && Object.keys(list).some(k => pick(k.slice(0, k.lastIndexOf('@'))) && (list[k].for ?? 'hml').includes(tier[0]) && list[k].files.every(f => !!urls[f]) && !ready.has(k)),
    put(r, name, to, layer = 0, level = 0) {
      const k = key(name, to.width >> level, to.height >> level), x = ready.get(k)
      if (!x || gone) return false
      const e = x.e, u = uniforms
      if (!copier) { copier = brush(); copier.uniforms = uniforms }
      if (!page) { page = new Mesh(new PlaneGeometry(2, 2), copier); page.frustumCulled = false }
      u.first.value = x.pictures[0]; u.second.value = x.pictures[1] ?? x.pictures[0]; u.kind.value = e.kind === 'g' ? 0 : e.kind === 'c' ? 1 : 2
      u.rows.value.set(e.rows[0] ?? -1, e.rows[1] ?? -1, e.rows[2] ?? -1, e.rows[3] ?? -1); u.cell.value = [layer * e.w, e.h]
      u.lo.value.set(e.lo[0], e.lo[1], e.lo[2], e.lo[3]); u.span.value.set(e.hi[0] - e.lo[0], e.hi[1] - e.lo[1], e.hi[2] - e.lo[2], e.hi[3] - e.lo[3])
      u.sq.value.set(e.sq?.[0] ?? 0, e.sq?.[1] ?? 0, e.sq?.[2] ?? 0, e.sq?.[3] ?? 0)
      const was = r.getRenderTarget(), side = r.getActiveCubeFace(), before = r.getActiveMipmapLevel()
      to.viewport.set(0, 0, e.w, e.h)                                      // a smaller copy of a map (`level`) is drawn into its own corner
      r.setRenderTarget(to, layer, level); r.render(page, eye); r.setRenderTarget(was, side, before)
      to.viewport.set(0, 0, to.width, to.height)
      if (test) test.used = (test.used ?? 0) + 1
      if (--x.left <= 0 && !x.keep) { ready.delete(k); u.first.value = u.second.value = null; free(x) }
      return true
    },
    drew(r, name, to, layer = 0, level = 0) {
      if (!test) return
      test.drawn = (test.drawn ?? 0) + 1
      if (!test.capture) return
      const gl = r.getContext() as WebGL2RenderingContext, was = r.getRenderTarget(), side = r.getActiveCubeFace(), before = r.getActiveMipmapLevel(), float = to.texture.type !== UnsignedByteType
      const w = to.width >> level, h = to.height >> level, data = float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4)
      r.setRenderTarget(to, layer, level); gl.readPixels(0, 0, w, h, gl.RGBA, float ? gl.FLOAT : gl.UNSIGNED_BYTE, data); r.setRenderTarget(was, side, before)
      test.capture(name, layer, w, h, float, data)
    },
    shaders: () => (ready.size || asked.size ? [brush()] : []),
    capturing: !!test?.capture,
    dispose() { gone = true; for (const x of ready.values()) free(x); ready.clear(); copier?.dispose(); page?.geometry.dispose() },
  }
}
/** No pictures at all: every map is drawn. */
export const noPremade = (test?: MapTest): Premade => createPremade({}, {}, '', test)
