import { BufferAttribute, BufferGeometry, CustomBlending, type IUniform, Mesh, OneFactor, ShaderMaterial, ZeroFactor } from 'three'
import { LAYER } from './contract'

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
export type ZodiacName = 'aries' | 'taurus' | 'gemini' | 'cancer' | 'leo' | 'virgo' | 'libra' | 'scorpio' | 'sagittarius' | 'capricorn' | 'aquarius' | 'pisces'

/* Each figure's main stars: right ascension (hours), declination (degrees), both J2000, and how bright (magnitude: smaller is brighter).
   Positions and magnitudes are published ones (the Extended Hipparcos Compilation, XHIP, as given in the star list of d3-celestial 0.7.35), entered
   here to a hundredth of a degree; the lines are the customary stick figures. `tests/arcade-sky.test.ts` keeps the list whole. */
type Raw = { stars: readonly (readonly [name: string, ra: number, dec: number, mag: number])[]; lines: readonly (readonly [string, string])[] }
const CHART: Record<ZodiacName, Raw> = {
  aries: {
    stars: [['α', 2.120, 23.46, 2.01], ['β', 1.911, 20.81, 2.64], ['γ', 1.892, 19.29, 3.88], ['41', 2.833, 27.26, 3.61]],
    lines: [['γ', 'β'], ['β', 'α'], ['α', '41']],
  },
  taurus: {
    stars: [['α', 4.599, 16.51, 0.87], ['β', 5.438, 28.61, 1.65], ['ζ', 5.627, 21.14, 2.97], ['ε', 4.477, 19.18, 3.53], ['δ', 4.382, 17.54, 3.77], ['γ', 4.330, 15.63, 3.65], ['θ', 4.478, 15.87, 3.40], ['λ', 4.011, 12.49, 3.41], ['ο', 3.414, 9.03, 3.61]],
    lines: [['β', 'ε'], ['ε', 'δ'], ['δ', 'γ'], ['γ', 'θ'], ['θ', 'α'], ['α', 'ζ'], ['γ', 'λ'], ['λ', 'ο']],
  },
  gemini: {
    stars: [['α', 7.577, 31.89, 1.58], ['β', 7.755, 28.03, 1.16], ['γ', 6.629, 16.40, 1.93], ['δ', 7.335, 21.98, 3.50], ['ε', 6.732, 25.13, 3.06], ['ζ', 7.068, 20.57, 4.01], ['η', 6.248, 22.51, 3.31], ['μ', 6.383, 22.51, 2.87]],
    lines: [['α', 'β'], ['α', 'ε'], ['ε', 'μ'], ['μ', 'η'], ['β', 'δ'], ['δ', 'ζ'], ['ζ', 'γ']],
  },
  cancer: {
    stars: [['α', 8.975, 11.86, 4.26], ['β', 8.275, 9.19, 3.53], ['γ', 8.721, 21.47, 4.66], ['δ', 8.745, 18.15, 3.94], ['ι', 8.778, 28.76, 4.03]],
    lines: [['ι', 'γ'], ['γ', 'δ'], ['δ', 'α'], ['δ', 'β']],
  },
  leo: {
    stars: [['α', 10.140, 11.97, 1.36], ['η', 10.122, 16.76, 3.48], ['γ', 10.333, 19.84, 2.01], ['ζ', 10.278, 23.42, 3.43], ['μ', 9.879, 26.01, 3.88], ['ε', 9.764, 23.77, 2.97], ['δ', 11.235, 20.52, 2.56], ['β', 11.818, 14.57, 2.14], ['θ', 11.237, 15.43, 3.33]],
    lines: [['α', 'η'], ['η', 'γ'], ['γ', 'ζ'], ['ζ', 'μ'], ['μ', 'ε'], ['γ', 'δ'], ['δ', 'β'], ['β', 'θ'], ['θ', 'α'], ['δ', 'θ']],
  },
  virgo: {
    stars: [['α', 13.420, -11.16, 0.98], ['β', 11.845, 1.76, 3.59], ['γ', 12.694, -1.45, 2.74], ['δ', 12.927, 3.40, 3.39], ['ε', 13.036, 10.96, 2.85], ['ζ', 13.578, -0.60, 3.38], ['η', 12.332, -0.67, 3.89], ['θ', 13.166, -5.54, 4.38], ['τ', 14.027, 1.54, 4.23]],
    lines: [['β', 'η'], ['η', 'γ'], ['γ', 'δ'], ['δ', 'ε'], ['γ', 'θ'], ['θ', 'α'], ['δ', 'ζ'], ['α', 'ζ'], ['ζ', 'τ']],
  },
  libra: {
    stars: [['α', 14.848, -16.04, 2.75], ['β', 15.283, -9.38, 2.61], ['γ', 15.592, -14.79, 3.91], ['σ', 15.068, -25.28, 3.25], ['υ', 15.617, -28.14, 3.60]],
    lines: [['α', 'β'], ['β', 'γ'], ['γ', 'α'], ['α', 'σ'], ['γ', 'υ']],
  },
  scorpio: {
    stars: [['β', 16.091, -19.81, 2.56], ['δ', 16.006, -22.62, 2.29], ['π', 15.981, -26.11, 2.89], ['σ', 16.353, -25.59, 2.90], ['α', 16.490, -26.43, 1.06], ['τ', 16.598, -28.22, 2.82], ['ε', 16.836, -34.29, 2.29], ['μ', 16.865, -38.05, 3.00],
      ['ζ', 16.910, -42.36, 3.62], ['η', 17.203, -43.24, 3.32], ['θ', 17.622, -43.00, 1.86], ['ι', 17.793, -40.13, 2.99], ['κ', 17.708, -39.03, 2.39], ['λ', 17.560, -37.10, 1.62]],
    lines: [['β', 'δ'], ['δ', 'π'], ['δ', 'σ'], ['σ', 'α'], ['α', 'τ'], ['τ', 'ε'], ['ε', 'μ'], ['μ', 'ζ'], ['ζ', 'η'], ['η', 'θ'], ['θ', 'ι'], ['ι', 'κ'], ['κ', 'λ']],
  },
  sagittarius: {
    stars: [['γ', 18.097, -30.42, 2.98], ['δ', 18.350, -29.83, 2.72], ['ε', 18.403, -34.38, 1.79], ['λ', 18.466, -25.42, 2.82], ['φ', 18.761, -26.99, 3.17], ['σ', 18.921, -26.30, 2.05], ['τ', 19.116, -27.67, 3.32], ['ζ', 19.044, -29.88, 2.60]],
    lines: [['γ', 'δ'], ['γ', 'ε'], ['δ', 'ε'], ['δ', 'λ'], ['λ', 'φ'], ['φ', 'δ'], ['φ', 'ζ'], ['ζ', 'ε'], ['φ', 'σ'], ['σ', 'τ'], ['τ', 'ζ']],
  },
  capricorn: {
    stars: [['α', 20.301, -12.54, 3.58], ['β', 20.350, -14.78, 3.05], ['ψ', 20.768, -25.27, 4.13], ['ω', 20.864, -26.92, 4.12], ['ζ', 21.444, -22.41, 3.77], ['δ', 21.784, -16.13, 2.85], ['γ', 21.668, -16.66, 3.69], ['ι', 21.371, -16.83, 4.28], ['θ', 21.099, -17.23, 4.08]],
    lines: [['α', 'β'], ['β', 'ψ'], ['ψ', 'ω'], ['ω', 'ζ'], ['ζ', 'δ'], ['δ', 'γ'], ['γ', 'ι'], ['ι', 'θ'], ['θ', 'α']],
  },
  aquarius: {
    stars: [['α', 22.096, -0.32, 2.95], ['β', 21.526, -5.57, 2.90], ['γ', 22.361, -1.39, 3.86], ['δ', 22.911, -15.82, 3.27], ['ε', 20.795, -9.50, 3.78], ['ζ', 22.481, -0.02, 3.65], ['η', 22.589, -0.12, 4.04], ['θ', 22.281, -7.78, 4.17], ['λ', 22.877, -7.58, 3.73], ['π', 22.421, 1.38, 4.80]],
    lines: [['ε', 'β'], ['β', 'α'], ['α', 'γ'], ['γ', 'ζ'], ['ζ', 'η'], ['ζ', 'π'], ['π', 'α'], ['α', 'θ'], ['θ', 'λ'], ['λ', 'δ']],
  },
  pisces: {
    stars: [['γ', 23.286, 3.28, 3.70], ['θ', 23.466, 6.38, 4.27], ['ι', 23.666, 5.63, 4.13], ['λ', 23.701, 1.78, 4.49], ['κ', 23.449, 1.26, 4.95], ['ω', 23.989, 6.86, 4.03], ['δ', 0.811, 7.59, 4.44], ['ε', 1.049, 7.89, 4.27],
      ['ν', 1.691, 5.49, 4.45], ['α', 2.034, 2.76, 3.82], ['ο', 1.757, 9.16, 4.26], ['η', 1.525, 15.35, 3.62], ['φ', 1.229, 24.58, 4.67], ['τ', 1.194, 30.09, 4.51], ['υ', 1.324, 27.26, 4.74]],
    lines: [['γ', 'θ'], ['θ', 'ι'], ['ι', 'λ'], ['λ', 'κ'], ['κ', 'γ'], ['ι', 'ω'], ['ω', 'δ'], ['δ', 'ε'], ['ε', 'ν'], ['ν', 'α'], ['α', 'ο'], ['ο', 'η'], ['η', 'φ'], ['φ', 'υ'], ['υ', 'τ'], ['τ', 'φ']],
  },
}
export const ZODIAC_ORDER = Object.keys(CHART) as ZodiacName[]

/** A figure laid flat: the sky as it is seen from the ground (north up, east to the left), about the figure's own middle, scaled so that its larger
    side is 1 (so x and y lie between -0.5 and 0.5, y up). bright: 1 for the brightest stars of the sky (magnitude 1 and under) down to 0.2. */
function flatten(raw: Raw) {
  const rad = Math.PI / 180, dirs = raw.stars.map(([, ra, dec]) => { const a = ra * 15 * rad, d = dec * rad; return [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)] })
  const mid = [0, 1, 2].map(k => dirs.reduce((s, v) => s + v[k], 0)), l = Math.hypot(mid[0], mid[1], mid[2]), c = mid.map(v => v / l)
  const east = [-c[1], c[0], 0], el = Math.hypot(east[0], east[1]), e = east.map(v => v / el), north = [c[1] * e[2] - c[2] * e[1], c[2] * e[0] - c[0] * e[2], c[0] * e[1] - c[1] * e[0]]
  const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const flat = dirs.map(v => { const k = dot(v, c); return [-dot(v, e) / k, dot(v, north) / k] })      // looked at from inside the sphere: east is to the left
  const xs = flat.map(p => p[0]), ys = flat.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), size = Math.max(x1 - x0, y1 - y0)
  const names = raw.stars.map(s => s[0])
  return {
    stars: flat.map(([x, y], i) => [(x - (x0 + x1) / 2) / size, (y - (y0 + y1) / 2) / size, Math.max(0.2, Math.min(1, 1 - (raw.stars[i][3] - 1) * 0.21))] as const),
    lines: raw.lines.map(([a, b]) => [names.indexOf(a), names.indexOf(b)] as const),
  }
}
export const ZODIAC = Object.fromEntries(ZODIAC_ORDER.map(k => [k, flatten(CHART[k])])) as unknown as Record<ZodiacName, { stars: readonly (readonly [x: number, y: number, bright: number])[]; lines: readonly (readonly [number, number])[] }>

/** One figure in a sky: its middle, in sky-picture pixels (y down, as the screen), how many pixels its larger side takes, and how far it is turned (radians). */
export interface SkyFigure { sign: ZodiacName; x: number; y: number; size: number; turn?: number }

/** The brightest a figure's star is (the light added in its middle, before the screen's tone curve): under the game's own bright stars. */
const STAR_MOST = 0.40
const LINE: readonly [number, number, number] = [0.0084, 0.0074, 0.0120]      // dim violet-grey: a hair line stays under 30 of 255 on a black sky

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
