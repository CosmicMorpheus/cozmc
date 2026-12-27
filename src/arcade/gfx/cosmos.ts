import { BufferAttribute, BufferGeometry, CustomBlending, type IUniform, Mesh, OneFactor, ShaderMaterial, ZeroFactor } from 'three'
import { LAYER } from './contract'
import { ZODIAC, ZODIAC_ORDER, type ZodiacName } from './zodiac'

/* ============================================================
   COSMIC SKY DETAILS, for every 3D game that shows sky: faint
   galaxies and nebula wisps (drawn into the game's own sky map, so
   they cost nothing while playing), and the twelve zodiac
   constellations (star points and hair lines: geometry, so they are
   sharp at every size and need no map).

   All of it is dimmer than the stars that were there before, has no
   glow, and moves only as the sky it lies in moves.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

/** For a sky map's shader. Needs fbm() from moonshot3d/backdrop.ts NOISE before it. Both give light to ADD, in the sky maps' own scale (the `c`
    that is stored as sqrt(c / 0.05)); p, at and the sizes are in one unit of the caller's choosing that is the same across and up (sky pixels).

    cosmosGalaxy: a small tilted oval smudge with a slightly brighter middle: no ring, no dark centre. `size`: its length; `turn`: which way its
      long axis points (radians); `lean`: how round it looks, 1 face on to 0.2 nearly edge on; `seed`: any number, so that two are not alike.
    cosmosWisp: a thin curved veil, sharp on its outer side and soft on its inner. `size`: length and thickness; `from`, `to`: its colour at either end. */
export const COSMOS_GLSL = /* glsl */`
vec3 cosmosGalaxy(vec2 p, vec2 at, float size, float turn, float lean, float seed) {
  vec2 d = p - at; float c = cos(turn), s = sin(turn); d = vec2(c * d.x + s * d.y, -s * d.x + c * d.y) / (0.5 * size); d.y /= clamp(lean, 0.2, 1.0);
  float r = length(d); if (r > 1.5) return vec3(0.0);
  float n = fbm(d * 2.3 + seed * 7.3 + 16.0, ivec2(64, 64), 71, 3), arm = 0.5 + 0.5 * sin(atan(d.y, d.x) * 2.0 - r * 5.0 + seed);      // mottled, with a hint of two arms too faint to trace
  float disc = exp(-r * r * 3.4) * (0.75 + 0.8 * n) * (0.78 + 0.22 * arm), core = exp(-r * r * 30.0);
  return (vec3(0.0026, 0.0029, 0.0042) * max(disc, 0.0) + vec3(0.0046, 0.0041, 0.0033) * core) * smoothstep(1.5, 0.9, r);
}
vec3 cosmosWisp(vec2 p, vec2 at, vec2 size, float turn, float seed, vec3 from, vec3 to) {
  vec2 d = p - at; float c = cos(turn), s = sin(turn); d = vec2(c * d.x + s * d.y, -s * d.x + c * d.y);
  float u = d.x / size.x; if (abs(u) > 0.5 || abs(d.y) > 0.25 * size.x) return vec3(0.0);
  float open = 1.0 - 4.0 * u * u, line = 0.085 * size.x * open, wide = size.y * (0.2 + 0.8 * sqrt(max(open, 0.0)));      // a long shallow bow, thickest in its middle
  float v = (d.y - line) / wide, n = fbm(vec2(u * 7.0 + seed * 3.1, v * 0.7 + seed), ivec2(64, 64), 83, 4);
  float veil = (v > 0.0 ? exp(-v * v * 6.0) : exp(-v * v * 1.3)) * (0.55 + 1.1 * n);
  return mix(from, to, smoothstep(-0.38, 0.38, u + 0.2 * n)) * max(veil, 0.0) * open * smoothstep(0.0, 0.25, open) * 0.0042;
}`

/* ---------------- the zodiac ---------------- */
export { ZODIAC, ZODIAC_ORDER, type ZodiacName }

/** One figure in a sky: its middle, in sky-picture pixels (y down, as the screen), how many pixels its larger side takes, and how far it is turned (radians). */
export interface SkyFigure { sign: ZodiacName; x: number; y: number; size: number; turn?: number }

/** The brightest a figure's star is (the light added in its middle, before the screen's tone curve): under the game's own bright stars. */
const STAR_MOST = 0.40
const LINE: readonly [number, number, number] = [0.0064, 0.0057, 0.0092]      // dim violet-grey: a hair line stays under 30 of 255 on a black sky

/** One mesh, one draw call, sky layer: the figures' stars as ordinary star points (white to blue-white) joined by hair lines. Two triangles a star and
    two a line. `head` is GLSL that declares `vec4 placeSky(vec2 p, vec2 home)`: where sky pixel p of the figure whose middle is `home` lands on screen
    (a sky that slides round must move a whole figure at a time, so it takes `home` to decide by); it may declare uniforms, given in `uniforms`, and
    may set `skyLight` (1: as bright as made, 0: gone) where the game's own stars fade, towards the ground for one.
    `o.dot`: how many sky pixels one and a half device pixels are (the size of the game's own stars); `o.lines` false leaves the lines out.
    Light is added, the picture's alpha is left alone, nothing is tested against depth. Set renderOrder to draw it after the sky map and before
    whatever stands in front of the stars. The mesh owns its geometry and its material: dispose of both. */
export function constellationMesh(figures: readonly SkyFigure[], head: string, uniforms: Record<string, IUniform>, o: { lines: boolean; dot: IUniform }): Mesh<BufferGeometry, ShaderMaterial> {
  const corner: number[] = [], spot: number[] = [], look: number[] = [], way: number[] = [], index: number[] = []
  for (const f of figures) {
    const z = ZODIAC[f.sign], c = Math.cos(f.turn ?? 0), s = Math.sin(f.turn ?? 0)
    const at = z.stars.map(([x, y]) => [f.x + (c * x - s * y) * f.size, f.y - (s * x + c * y) * f.size] as const)      // the sky's y runs down; a turn is anticlockwise
    if (o.lines) for (const [a, b] of z.lines) {
      const dx = at[b][0] - at[a][0], dy = at[b][1] - at[a][1], l = Math.hypot(dx, dy), gap = Math.min(1.5, l * 0.22); if (l < 0.5) continue
      const ux = dx / l, uy = dy / l, x0 = at[a][0] + ux * gap, y0 = at[a][1] + uy * gap, x1 = at[b][0] - ux * gap, y1 = at[b][1] - uy * gap, v = corner.length / 3
      // a line stops short of its stars, as on a star chart
      for (const [x, y, side, end] of [[x0, y0, -1, -1], [x1, y1, -1, 1], [x1, y1, 1, 1], [x0, y0, 1, -1]]) { corner.push(end, side, 1.1); spot.push(x, y, f.x, f.y); look.push(LINE[0], LINE[1], LINE[2], 1); way.push(-uy, ux) }
      index.push(v, v + 2, v + 1, v, v + 3, v + 2)
    }
    z.stars.forEach(([, , bright], i) => {
      const b = STAR_MOST * bright ** 1.5, blue = 0.25 + 0.75 * ((i * 7 + f.sign.length) % 5) / 4
      const size = 0.95 + 0.85 * bright, v = corner.length / 3
      for (const [a, c2] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corner.push(a, c2, size); spot.push(at[i][0], at[i][1], f.x, f.y); look.push(b * (1 - 0.14 * blue), b * (1 - 0.05 * blue), b * (1 + 0.06 * blue), 0); way.push(0, 0) }
      index.push(v, v + 2, v + 1, v, v + 3, v + 2)
    })
  }
  const g = new BufferGeometry(), put = (name: string, list: number[], n: number) => g.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
  put('position', corner, 3); put('spot', spot, 4); put('look', look, 4); put('way', way, 2); g.setIndex(index)
  const m = new ShaderMaterial({
    uniforms: { ...uniforms, dot: o.dot }, depthTest: false, depthWrite: false, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: /* glsl */`attribute vec4 spot, look; attribute vec2 way; uniform float dot; varying vec2 vAt; varying vec4 vLook;
      float skyLight = 1.0;
      ${head}
      void main() {
        bool line = look.a > 0.5;
        vec2 p = spot.xy + (line ? way * position.y * position.z * dot : position.xy * position.z * dot * 3.0);
        vAt = line ? vec2(0.0, position.y) : position.xy * 3.0;
        gl_Position = placeSky(p, spot.zw); vLook = vec4(look.rgb * skyLight, look.a);
      }`,
    fragmentShader: /* glsl */`varying vec2 vAt; varying vec4 vLook;
      void main() {
        float d = dot(vAt, vAt), k = vLook.a > 0.5 ? smoothstep(1.0, 0.25, abs(vAt.y)) : exp(-d * 1.1) + 0.05 * exp(-d * 0.35) * step(d, 9.0);
        gl_FragColor = vec4(vLook.rgb * k, 0.0);
      }`,
  })
  const mesh = new Mesh(g, m)
  mesh.frustumCulled = false; mesh.layers.set(LAYER.sky)
  return mesh
}
