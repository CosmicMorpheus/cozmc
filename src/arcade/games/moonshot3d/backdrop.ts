import {
  BufferAttribute, BufferGeometry, CanvasTexture, ClampToEdgeWrapping, Color, CustomBlending, HalfFloatType, InstancedBufferGeometry, type IUniform, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending,
  OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, Points, RepeatWrapping, RGBAFormat, RGFormat, Scene, ShaderMaterial, type Texture, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type WebGLRenderer, ZeroFactor,
} from 'three'
import { BRAND, glsl } from '../../gfx/brand'
import { LAYER, type Tier } from '../../gfx/contract'
import { constellationMesh, COSMOS_GLSL, type SkyFigure, ZODIAC_ORDER } from '../../gfx/cosmos'
import { NEBULA_GLSL, RIDGE_GLSL, TUBE } from '../../gfx/night'
import type { Premade } from '../../gfx/premade'
import { FULLSCREEN_VERT } from '../../gfx/glsl'
import type { CreatePart } from './contract'

/* ============================================================
   THE SKY AND THE MOUNTAINS. Everything here is drawn once, on the
   graphics card, while loading: a nebula, an Earth map, and a height
   map with its light and shadow for each of two mountain ranges.
   Playing only looks those pictures up.
   ============================================================ */

/** The founder's own pictures go here. Load them BEFORE create() runs (index.ts, at the top of warm()); null draws ours.
    sky:   any size, 5:2, left and right edges must meet. Dark: white in the picture becomes the brightest nebula.
    earth: 2:1 world map, Greenwich in the middle, north up, no clouds and no shading. Ours adds clouds, night and air. */
export const SKY_ART: { sky: Texture | null; earth: Texture | null } = { sky: null, earth: null }

/* ---------- drawing a picture on the graphics card ---------- */

/** Noise whose pattern repeats every `per` cells, from whole numbers only, so every graphics card draws the same. */
export const NOISE = /* glsl */`
uvec2 mix2(ivec2 c, int seed) {
  uvec2 q = uvec2(c + ivec2(seed * 71 + 4096, seed * 113 + 4096)); q = q * 1664525u + 1013904223u;
  q.x += q.y * 1664525u; q.y += q.x * 1664525u; q ^= q >> 16u; q.x += q.y * 1664525u; q.y += q.x * 1664525u; return q ^ (q >> 16u);
}
vec2 rnd(ivec2 c, int seed) { return vec2(mix2(c, seed) & 0xffffu) / 65535.0; }
ivec2 wrap(ivec2 c, ivec2 per) { return ivec2(mod(vec2(c), vec2(per))); }
float noise(vec2 p, ivec2 per, int seed) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float v[4];
  for (int k = 0; k < 4; k++) { ivec2 o = ivec2(k & 1, k >> 1); vec2 g = rnd(wrap(i + o, per), seed); float a = g.x * 6.2831853; v[k] = dot(vec2(cos(a), sin(a)), f - vec2(o)); }
  return 1.5 * mix(mix(v[0], v[1], u.x), mix(v[2], v[3], u.x), u.y);
}
float fbm(vec2 p, ivec2 per, int seed, int n) { float s = 0.0, a = 0.5; for (int i = 0; i < n; i++) { s += a * noise(p, per, seed + i); p *= 2.0; per *= 2; a *= 0.5; } return s; }
float ridges(vec2 p, ivec2 per, int seed, int n) {
  float s = 0.0, a = 0.5, w = 1.0;
  for (int i = 0; i < n; i++) { float r = 1.0 - abs(noise(p, per, seed + i)); r *= r; s += a * r * w; w = clamp(r * 1.4, 0.0, 1.0); p *= 2.0; per *= 2; a *= 0.5; }
  return s;
}
/** Round holes with raised rims, at most one a cell, for ground measured in cells. x: height in cell sizes, y: how fresh it is. */
vec2 pits(vec2 p, ivec2 per, int seed, float chance) {
  ivec2 c = ivec2(floor(p)); vec2 s = vec2(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 q = c + ivec2(x, y), w = wrap(q, per); vec2 a = rnd(w, seed), b = rnd(w, seed + 7); if (b.x > chance) continue;
    float r = mix(0.13, 0.42, b.y * b.y), d = length(p - vec2(q) - 0.25 - a * 0.5) / r;
    float bowl = d < 1.0 ? (d * d - 1.0) * 0.5 + 0.14 : 0.14 * exp(-(d - 1.0) * 4.5), young = fract(a.x * 13.0);
    s += vec2(bowl * r * mix(0.45, 1.0, young) * smoothstep(2.2, 1.6, d), young * exp(-max(0.0, d - 0.9) * 2.2) * step(0.45, young));
  }
  return s;
}`

/** Heights are kept in two parts, a rough one and what is left of it: one half float is too coarse for a smooth slope in low light. */
export const HEIGHTS = /* glsl */`
vec4 pack(float h) { float rough = floor(h * 4.0) / 4.0; return vec4(rough, h - rough, 0.0, 1.0); }
float high(sampler2D map, vec2 p) { vec2 h = textureLod(map, p, 0.0).rg; return h.x + h.y; }`

/** The shader bake() draws `body` with. Made beforehand with the same text, it can be handed to the graphics card early (gfx/compile.ts: handOver);
    as long as that one is kept, bake() costs no shader of its own. */
export const brushOf = (body: string) => new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, vertexShader: FULLSCREEN_VERT, fragmentShader: `precision highp int; varying vec2 vUv;${NOISE}${HEIGHTS}\n${body}` })

/** One picture, drawn by a fragment shader. `kind`: 'height' is one signed number a pixel, 'picture' is ordinary colour. */
/** `name`: what premade.ts knows this picture by. Where it is waiting there it is copied from that, and `body` is never made into a shader. */
export function bake(r: WebGLRenderer, w: number, h: number, kind: 'height' | 'picture', body: string, uniforms: Record<string, IUniform> = {}, repeatY = false, small = true, maps?: Premade, name?: string) {
  const height = kind === 'height'
  const target = new WebGLRenderTarget(w, h, {
    depthBuffer: false, format: height ? RGFormat : RGBAFormat, ...(height && { type: HalfFloatType }), wrapS: RepeatWrapping, wrapT: repeatY ? RepeatWrapping : ClampToEdgeWrapping,
    magFilter: LinearFilter, minFilter: height || !small ? LinearFilter : LinearMipmapLinearFilter, generateMipmaps: !height && small, anisotropy: height || !small ? 1 : 4,
  })
  if (name && maps?.put(r, name, target)) return target
  const brush = brushOf(body); brush.uniforms = uniforms
  const sheet = new Mesh(new PlaneGeometry(2, 2), brush), scene = new Scene(), was = r.getRenderTarget()
  sheet.frustumCulled = false; scene.add(sheet)
  r.setRenderTarget(target); r.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1)); r.setRenderTarget(was)
  brush.dispose(); sheet.geometry.dispose()
  if (name) maps?.drew(r, name, target)
  return target
}

/* ---------- the mountains ---------- */

/** One stretch of country, `tile` across and `deep` away from us, `floor` below the play line. It hangs in the scene at `z` as a picture from `low` to `high`. */
interface Country { z: number; tile: number; deep: number; floor: number; low: number; high: number; seed: number; cell: number; haze: number; peaks: readonly (readonly [x: number, far: number, wide: number, high: number])[] }
const NEAR: Country = {
  z: -1089, tile: 1200, deep: 2400, floor: -150, low: -140, high: 20, seed: 3, cell: 120, haze: 0,
  peaks: [[170, 1450, 270, 116], [330, 1900, 190, 62], [560, 1200, 120, 20], [800, 1700, 300, 122], [930, 1350, 170, 56], [1010, 1000, 90, 12], [470, 1650, 130, 26], [1130, 1900, 150, 30]],
}
const FAR: Country = {
  z: -3323, tile: 2560, deep: 3600, floor: -470, low: -300, high: 24, seed: 11, cell: 320, haze: 0.10,
  peaks: [[380, 2100, 720, 410], [900, 2700, 560, 330], [60, 2800, 520, 300], [1330, 2300, 430, 210], [1800, 2200, 700, 370], [2180, 2600, 520, 390], [1560, 3000, 500, 260], [2480, 1900, 330, 150]],
}
const EYE = 52, away = (q: Country) => 586.41 - q.z
/** Where the light on the mountains comes from: the sun's side, but lower than the real one, for the long shadows of a lunar morning. */
const LOW_SUN = 'normalize(vec3(-0.84, 0.36, 0.40))'

/* What differs between the two countries reaches their shaders as numbers, not as text: one shader each for both, so the graphics card has half
   as many to make. `k` holds the sizes that were worked out from the cell and the tile, rounded as they always were. */
const numbers = (q: Country) => {
  const c = q.cell, f = (v: number, digits = 1) => Number(v.toFixed(digits))
  return {
    land: { value: new Vector3(q.tile, q.deep, c) }, cells: { value: q.tile / c }, seed: { value: q.seed },
    k: { value: [f(c * 0.34), f(c / 3 * 0.30), f(c / 8 * 0.44), f(c / 19 * 0.52), f(q.tile / 70), f(c * 0.24), f(c * 0.045), f(c * 0.07), f(c * 0.0050, 2), f(q.tile / 1200, 2), f(q.tile / 2400, 2)] },
  }
}
const NUMBERS = 'uniform vec3 land; uniform int cells, seed; uniform float k[11];'
const PEAKS = 8

/* The country from above. u runs across, v away from us. */
const COUNTRY = /* glsl */`${NUMBERS}
uniform vec4 peaks[${PEAKS}];
float worn(vec2 p, float much) {
  return pits(p + 0.37, ivec2(cells, 64), seed + 30, 0.34).x * k[0] * much * 0.9 + pits(p * 3.0, ivec2(cells * 3, 192), seed + 31, 0.50).x * k[1] * much
    + pits(p * 8.0, ivec2(cells * 8, 512), seed + 32, 0.55).x * k[2] * much + pits(p * 19.0, ivec2(cells * 19, 1216), seed + 33, 0.5).x * k[3] * much;
}
float soft(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
void main() {
  vec2 at = vUv * land.xy, m = at / land.z;                                // m: in cells, which must fit the tile exactly
  vec2 bend = vec2(fbm(m, ivec2(cells, 64), seed + 40, 4), fbm(m + 0.5, ivec2(cells, 64), seed + 41, 4));
  vec2 bent = at + bend * k[0];
  float h = 0.0, rock = 0.0;
  for (int i = 0; i < ${PEAKS}; i++) {                                           // old, worn massifs: long even slopes, rounded heads, a clear foot
    vec4 p = peaks[i]; vec2 d = vec2(mod(bent.x - p.x + land.x * 0.5, land.x) - land.x * 0.5, (bent.y - p.y) * 0.80) / p.z;
    float r = sqrt(dot(d, d) + 0.018), t = clamp(1.10 - r, 0.0, 1.0), up = p.w * mix(t, t * t * (3.0 - 2.0 * t), 0.55) * 1.04;
    h = soft(h, up, k[4]); rock = max(rock, smoothstep(0.03, 0.30, t));
  }
  // shoulders and hollows down the slopes, broad first
  h += rock * fbm(m * 1.0 + 3.1, ivec2(cells, 64), seed + 5, 2) * k[5] + rock * fbm(m * 3.0, ivec2(cells * 3, 192), seed + 50, 3) * k[6];
  h += (1.0 - rock) * fbm(m * 1.0, ivec2(cells, 64), seed + 55, 3) * k[7];       // the plain rolls a little
  // hit by everything for four billion years: a few wide craters, many small ones, all worn
  // on the plain they are drawn longer than they are, or distance would press them to slivers; on a slope that faces us they are round
  float flat_ = 0.0, steep = 0.0;
  if (rock < 0.98) flat_ = worn(m * vec2(1.0, 0.55), 1.0);
  if (rock > 0.02) steep = worn(m, 0.62);
  h += mix(flat_, steep, rock);
  h += fbm(m * vec2(24.0, 20.0), ivec2(cells * 24, 1280), seed + 51, 3) * k[8];
  gl_FragColor = pack(h);
}`

/** r: sunlight with every shadow in it. g: how open to the sky, so hollows stay dark. b: patches of lighter and darker dust. */
const LIGHTS = /* glsl */`${NUMBERS} uniform sampler2D map; uniform vec2 texel;
void main() {
  vec2 size = land.xy, e = texel; float o = high(map, vUv);
  vec2 g = vec2(high(map, vUv + vec2(e.x, 0.0)) - high(map, vUv - vec2(e.x, 0.0)), high(map, vUv - vec2(0.0, e.y)) - high(map, vUv + vec2(0.0, e.y))) / (2.0 * e * size);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), sun = ${LOW_SUN};
  float shade = 1.0;
  for (int i = 1; i <= 56; i++) {                                          // towards the sun: is anything in the way?
    float t = k[9] * (1.0 + 420.0 * pow(float(i) / 56.0, 2.2)); vec3 p = sun / length(sun.xz) * t;
    shade = min(shade, 1.0 - smoothstep(-0.02 * t, 0.03 * t + k[10], high(map, vUv + vec2(p.x, -p.z) / size) - o - p.y));
  }
  float round = 0.0;
  for (int i = 0; i < 24; i++) { float a = float(i) * 2.4, r = k[9] * (3.0 + 2.2 * float(i)); round += clamp((high(map, vUv + vec2(cos(a), sin(a)) * r / size) - o) / r, 0.0, 1.0) / 24.0; }
  vec2 m = vUv * size / land.z;
  float dust = fbm(m * 1.5, ivec2(cells * 3 / 2, 96), seed + 60, 5);
  dust += pits(m * vec2(3.0, 1.65), ivec2(cells * 3, 192), seed + 31, 0.50).y * 0.30 + pits(m * vec2(8.0, 4.4), ivec2(cells * 8, 512), seed + 32, 0.55).y * 0.25;
  gl_FragColor = vec4(sqrt(max(0.0, dot(n, sun)) * shade), clamp(1.0 - round * 2.6, 0.0, 1.0), clamp(0.5 + 0.5 * dust, 0.0, 1.0), 1.0);
}`

/** Draws a country's heights in real perspective. lie: how deep the country is, its floor, how far away, and how many rows the sheet has. span: the picture's lowest line and its height. */
const perspective = () => new ShaderMaterial({
  side: 2, blending: NoBlending,
  vertexShader: /* glsl */`uniform sampler2D map; uniform vec4 lie; uniform vec2 span; varying vec2 vAt; ${HEIGHTS}
    void main() {
      vAt = vec2(position.x, pow((float(gl_InstanceID) + position.y) / lie.w, 1.35));
      float far = vAt.y * lie.x, y = lie.y + high(map, vAt), k = lie.z / (lie.z + far);
      gl_Position = vec4(vAt.x * 2.0 - 1.0, (${EYE}.0 + (y - ${EYE}.0) * k - span.x) / span.y * 2.0 - 1.0, vAt.y * 2.0 - 1.0, 1.0);
    }`,
  fragmentShader: /* glsl */`uniform sampler2D light; varying vec2 vAt;
    void main() {
      vec4 l = texture2D(light, vAt); float sun = l.r * l.r;
      float c = (0.006 + 1.10 * pow(sun, 1.5)) * mix(0.30, 1.0, l.g) * mix(0.80, 1.20, l.b);
      gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0, 0.0, 1.0);
    }`,
})
const copier = () => new ShaderMaterial({ depthTest: false, depthWrite: false, blending: NoBlending, vertexShader: FULLSCREEN_VERT, fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }' })

/** The country drawn once in real perspective, from the far ridge to our feet. r: brightness (square root), g: how much of the pixel it fills.
    Playing shows this picture; no slope is ever stretched over a few triangles. */
function panorama(r: WebGLRenderer, q: Country, w: number, h: number, small: boolean, maps: Premade, name: string, coarse = 1) {
  const target = new WebGLRenderTarget(w, h, { depthBuffer: false, format: RGFormat, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true })
  if (maps.put(r, name, target)) return target                             // made beforehand: no heights, no lights, no drawing in perspective, and none of their shaders
  const mw = 2048 / coarse, mh = (small ? 1024 : 1536) / coarse,      // as fine up a slope as across it, or a steep face is smeared downwards
     texel = { value: new Vector2(1 / mw, 1 / mh) }
  const map = bake(r, mw, mh, 'height', COUNTRY, { ...numbers(q), peaks: { value: q.peaks.map(p => new Vector4(...p)) } }), light = bake(r, mw, mh, 'picture', LIGHTS, { ...numbers(q), map: { value: map.texture }, texel })
  // drawn into a multisampled sheet, then copied: the samples and the depth would otherwise stay in memory for good
  const canvas = new WebGLRenderTarget(w, h, { samples: 4, format: RGFormat, magFilter: NearestFilter, minFilter: NearestFilter })
  const columns = 768 / coarse, rows = 420 / coarse, strip = new InstancedBufferGeometry(), at: number[] = [], index: number[] = []
  for (let i = 0; i <= columns; i++) at.push(i / columns, 0, 0, i / columns, 1, 0)
  for (let i = 0; i < columns; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  strip.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); strip.setIndex(index); strip.instanceCount = rows
  const brush = perspective()
  brush.uniforms = { map: { value: map.texture }, light: { value: light.texture }, lie: { value: new Vector4(q.deep, q.floor, away(q), rows) }, span: { value: new Vector2(q.low, q.high - q.low) } }
  const sheet: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(strip, brush), scene = new Scene(), was = r.getRenderTarget(), auto = r.autoClear, colour = r.getClearColor(new Color()), alpha = r.getClearAlpha()
  sheet.frustumCulled = false; scene.add(sheet)
  r.setRenderTarget(canvas); r.setClearColor(0, 0); r.autoClear = true; r.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
  const copy = copier(); copy.uniforms = { map: { value: canvas.texture } }
  const page = new PlaneGeometry(2, 2); sheet.geometry = page; sheet.material = copy
  r.setRenderTarget(target); r.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
  r.autoClear = auto; r.setClearColor(colour, alpha); r.setRenderTarget(was)
  strip.dispose(); page.dispose(); brush.dispose(); copy.dispose(); map.dispose(); light.dispose(); canvas.dispose()
  maps.drew(r, name, target)
  return target
}

/* ---------- the Earth ---------- */
/** Coastlines, longitude and latitude, in rough. The shader frays their edges. */
const LAND = [
  '-17,15 -16,21 -10,29 -6,35 3,37 10,37 11,33 20,31 25,32 32,31 34,27 37,21 43,12 51,12 48,5 41,-2 39,-7 40,-15 35,-20 35,-25 32,-29 26,-34 19,-35 17,-29 12,-17 13,-8 9,-1 9,4 4,6 -4,5 -8,4 -13,8',
  '49,-12 50,-16 47,-25 44,-24 44,-17',
  '-9,37 -9,43 -2,44 -1,47 -5,48 2,51 5,53 8,54 8,57 11,56 10,54 14,54 20,55 22,59 30,60 22,61 25,65 22,66 17,62 18,60 14,56 11,59 5,59 5,62 14,68 25,71 40,67 44,66 45,68 60,69 68,73 80,73 100,77 113,74 140,73 160,70 180,69 178,63 163,60 160,52 156,58 142,59 136,54 141,52 135,43 129,41 129,35 126,37 125,40 118,39 122,37 120,33 122,30 117,23 110,21 106,19 109,12 105,9 100,13 104,1 98,8 98,16 94,17 90,22 82,16 80,10 77,8 73,18 70,21 66,25 57,26 51,29 50,27 56,25 59,22 52,16 44,12 40,20 35,28 35,33 36,36 28,36 27,40 40,41 40,44 33,46 28,42 26,40 23,37 20,40 14,45 13,43 18,40 16,38 10,44 3,43 -1,37',
  '-5,50 1,51 0,54 -3,58 -6,57 -3,54', '-10,52 -6,52 -6,55 -9,54', '131,32 140,36 142,40 145,44 140,42 136,36', '109,1 117,7 118,1 115,-4 110,-2', '95,5 104,-2 106,-6 100,0', '131,-1 141,-3 150,-10 143,-8 138,-7',
  '114,-22 122,-18 130,-12 136,-12 140,-17 142,-11 146,-19 153,-26 150,-37 144,-38 138,-34 131,-31 124,-33 115,-34', '173,-35 178,-38 174,-41 167,-46 171,-42',
  '-168,66 -156,71 -128,70 -110,68 -95,69 -85,69 -82,67 -94,60 -92,57 -82,55 -79,51 -78,58 -77,62 -70,61 -64,58 -56,52 -66,50 -60,46 -70,43 -75,38 -76,35 -81,31 -80,25 -83,29 -90,30 -97,27 -97,22 -94,18 -90,21 -87,21 -88,16 -83,15 -83,10 -78,9 -80,7 -86,11 -94,16 -105,20 -112,29 -115,31 -110,23 -117,33 -124,40 -124,48 -133,56 -150,60 -160,55 -165,61',
  '-45,60 -52,66 -55,70 -68,76 -60,82 -30,83 -20,78 -22,70 -38,65',
  '-78,8 -72,12 -60,10 -50,1 -35,-6 -39,-15 -41,-22 -48,-27 -53,-34 -58,-38 -65,-42 -66,-48 -69,-53 -74,-52 -73,-40 -71,-30 -70,-18 -77,-12 -81,-5 -78,1',
  '-180,-72 -60,-74 -58,-64 -50,-76 0,-70 60,-67 120,-66 170,-72 180,-78 180,-90 -180,-90',
]
function coastlines() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512
  const x = c.getContext('2d')!; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#fff'; x.filter = 'none'
  for (const land of LAND) { x.beginPath(); for (const p of land.split(' ')) { const [lon, lat] = p.split(',').map(Number); x.lineTo(((lon + 180) / 360) * 1024, ((90 - lat) / 180) * 512) } x.fill() }
  const t = new CanvasTexture(c); t.wrapS = RepeatWrapping; return t
}
/** rgb: the surface without clouds, brightness as its square root. a: clouds. */
const EARTH_MAP = /* glsl */`uniform sampler2D land, art; uniform float given;
void main() {
  vec2 p = vUv; float lat = (p.y - 0.5) * 180.0, lines = abs(lat);
  vec2 fray = vec2(fbm(p * vec2(40.0, 20.0), ivec2(40, 64), 3, 4), fbm(p * vec2(40.0, 20.0), ivec2(40, 64), 13, 4)) * 0.012;
  float inland = 0.0; for (int i = 0; i < 16; i++) { float a = float(i) * 2.4, r = sqrt(float(i) / 16.0) * 0.018; inland += texture2D(land, p + fray + vec2(cos(a) * 0.5, sin(a)) * r).r / 16.0; }
  float isLand = smoothstep(0.42, 0.56, inland), n = fbm(p * vec2(24.0, 12.0), ivec2(24, 64), 31, 5);
  vec3 sea = mix(vec3(0.0050, 0.0200, 0.0720), vec3(0.0140, 0.0680, 0.1150), smoothstep(0.16, 0.5, inland) * 0.8 + 0.10 * n);
  float dry = smoothstep(12.0, 19.0, lines + n * 14.0) * smoothstep(37.0, 28.0, lines + n * 14.0);
  vec3 soil = mix(vec3(0.040, 0.062, 0.022), vec3(0.235, 0.172, 0.108), dry); soil = mix(soil, vec3(0.078, 0.092, 0.046), smoothstep(36.0, 50.0, lines));
  soil = mix(soil, vec3(0.160, 0.150, 0.115), smoothstep(54.0, 68.0, lines)) * (1.0 + 1.1 * n);
  vec3 c = mix(sea, soil, isLand); float ice = smoothstep(66.0, 74.0, lines + n * 9.0 + (lat < 0.0 ? 4.0 : -3.0) + 4.0 * isLand); c = mix(c, vec3(0.70, 0.76, 0.82), ice);
  if (given > 0.5) c = pow(texture2D(art, p).rgb, vec3(2.2));
  // clouds: weather systems first, wound up by a dozen storms, then broken into cells and streaks
  vec2 q = p;
  for (int i = 0; i < 14; i++) {
    vec2 k = rnd(ivec2(i, 3), 91); float north = i % 2 == 0 ? 1.0 : -1.0; vec2 eye = vec2((float(i) + k.x) / 14.0, 0.5 + north * (0.17 + 0.13 * k.y)), d = vec2(mod(q.x - eye.x + 0.5, 1.0) - 0.5, (q.y - eye.y) * 0.5) * vec2(cos((eye.y - 0.5) * 3.1415927), 1.0);
    float a = north * (0.9 + 0.9 * k.x) * exp(-dot(d, d) / 0.0022), s = sin(a), t = cos(a); d = mat2(t, s, -s, t) * d; q = mix(q, eye + d / vec2(cos((eye.y - 0.5) * 3.1415927), 0.5), exp(-dot(d, d) / 0.0040));
  }
  vec2 bend = vec2(fbm(q * vec2(8.0, 6.0), ivec2(8, 64), 61, 4), fbm(q * vec2(8.0, 6.0), ivec2(8, 64), 71, 4)), w = q + bend * vec2(0.055, 0.022);
  float system = fbm(w * vec2(6.0, 9.0), ivec2(6, 64), 81, 4), cell = fbm(w * vec2(26.0, 20.0), ivec2(26, 64), 86, 5), wisp = ridges(w * vec2(12.0, 16.0), ivec2(12, 64), 96, 5);
  float belt = 0.16 * exp(-pow((lat - 6.0) / 7.0, 2.0)) + 0.20 * smoothstep(34.0, 58.0, lines) - 0.16 * exp(-pow((lines - 24.0) / 9.0, 2.0));
  float mass = system * 1.3 + belt + 0.17, cloud = smoothstep(0.02, 0.66, mass + cell * 0.95 + (wisp - 0.5) * 0.50 + fbm(w * vec2(110.0, 70.0), ivec2(110, 128), 98, 3) * 0.65);
  cloud = clamp(cloud * (0.72 + 0.9 * cell + 0.4 * wisp) + 0.10 * smoothstep(-0.25, 0.2, mass), 0.0, 1.0);
  gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), cloud);
}`

/** The sky is a loop 512 sky pixels round and 204 tall; its row 0 is the screen's top row while the camera is on the ground. */
const SKY_WIDE = 512, SKY_TALL = 204, SKY_PACE = 0.03
/* COZMC's sky (the brand guide: "starfields, faint galaxies, zodiac and nebula details"). Places are sky pixels: x, row. All of it is fainter than the
   stars; no galaxy has a ring or a dark middle or is longer than 14, so none can be taken for the black hole. */
/** x, row, length, which way it points, how round it looks, a number of its own */
const GALAXIES = [[84, 24, 12, -0.5, 0.42, 1], [330, 42, 9, 0.7, 0.3, 2]] as const
/** x, row, length, thickness, which way it points, a number of its own, 1: violet to cyan, -1: cyan to violet (the two arcs of the icon's own artwork) */
const WISPS = [[44, 66, 72, 2.4, -0.30, 1, 1], [176, 28, 56, 2.2, 0.42, 2, -1], [262, 46, 84, 2.6, -0.16, 3, 1], [372, 20, 60, 2.2, 0.5, 4, -1], [452, 58, 74, 2.5, -0.4, 5, 1]] as const
/** The nebula, stored bright (square root of light / 0.05) so a dark sky has no steps in it. */
const SKY_MAP = /* glsl */`${COSMOS_GLSL}${NEBULA_GLSL}
uniform sampler2D art; uniform float given;
// p, as near to the place given as the loop allows
vec2 round_(vec2 p, vec2 at) { return vec2(at.x + mod(p.x - at.x + ${SKY_WIDE / 2}.0, ${SKY_WIDE}.0) - ${SKY_WIDE / 2}.0, p.y); }
void main() {
  vec2 p = vUv, q = p * vec2(5.0, 2.0);
  vec2 bend = vec2(fbm(q * 2.0, ivec2(10, 64), 5, 4), fbm(q * 2.0 + 0.5, ivec2(10, 64), 15, 4));
  // the site's own nebula: emerald cloud above, a gold heart, violet smoke below, on black. The loop's first view (the camera at the start) has the
  // gold heart at about x 105, row 31; round the rest of the loop the band thins and its gold is gone, so the sky is not the same all the way
  float mid = 0.500 + 0.085 * sin(p.x * 6.2831853 - 0.9) + bend.y * 0.05, off = (p.y - mid) / 0.15, along = 0.5 + 0.5 * cos((p.x - 0.205) * 6.2831853);
  float wool = fbm(q * 6.0 + bend * 1.4, ivec2(30, 64), 25, 6), smoke = fbm(q * 3.0 + bend * 2.2 + 0.7, ivec2(15, 64), 65, 5), thread = ridges(q * 5.0 + bend * 1.8, ivec2(25, 64), 75, 5);
  float lane = smoothstep(-0.02, 0.30, fbm(q * 4.0 + bend * 1.8 + 0.2, ivec2(20, 64), 45, 6) + 0.10 * exp(-off * off * 9.0));
  vec3 c = vec3(0.00020, 0.00022, 0.00045) + nebula(off, (0.35 + 1.1 * thread * thread + 0.8 * wool) * (0.45 + 0.55 * along), (0.42 + 1.9 * smoke) * (0.6 + 0.4 * along), pow(along, 14.0) * (0.75 + 0.8 * wool), lane);
  // far galaxies and thin veils of gas, in sky pixels (row 0 is the top of the screen on the ground)
  vec2 sky = vec2(p.x * ${SKY_WIDE}.0, (1.0 - p.y) * ${SKY_TALL}.0 - 52.0); const vec3 violet = ${glsl(BRAND.violet)}, cyan = ${glsl(BRAND.cyan)};
${GALAXIES.map(g => `  c += cosmosGalaxy(round_(sky, vec2(${g[0]}.0, ${g[1]}.0)), vec2(${g[0]}.0, ${g[1]}.0), ${g[2].toFixed(1)}, ${g[3].toFixed(2)}, ${g[4].toFixed(2)}, ${g[5].toFixed(1)});`).join('\n')}
${WISPS.map(w => `  c += cosmosWisp(round_(sky, vec2(${w[0]}.0, ${w[1]}.0)), vec2(${w[0]}.0, ${w[1]}.0), vec2(${w[2].toFixed(1)}, ${w[3].toFixed(1)}), ${w[4].toFixed(2)}, ${w[5].toFixed(1)}, ${w[6] > 0 ? 'violet, cyan' : 'cyan, violet'});`).join('\n')}
  if (given > 0.5) c = pow(texture2D(art, p).rgb, vec3(2.2)) * 0.05;
  gl_FragColor = vec4(sqrt(clamp(c / 0.05, 0.0, 1.0)), 1.0);
}`

/** The twelve signs in their order round the loop, one every 42.7 sky pixels, each as large as it is in the real sky beside the others (16 to 30).
    The fourth stands low: the Earth hangs above it when a run begins. */
const SIGN_SIZE = [16, 28, 18, 17, 25, 28, 16, 20, 16, 18, 26, 30], SIGN_ROW = [34, 50, 30, 54, 36, 50, 30, 46, 34, 50, 32, 46]
const FIGURES: readonly SkyFigure[] = ZODIAC_ORDER.map((sign, i) => ({ sign, x: 22 + i * (SKY_WIDE / 12), y: SIGN_ROW[i], size: SIGN_SIZE[i] }))

/* ---------- on screen ---------- */
/** Where the game writes "TAP TO SET ANGLE" and "TAP TO FIRE!" (moonshotArt.ts), in classic pixels: its middle, half its size, and how far round it the
    cloud comes back. The gold heart of the cloud stands right behind it at the start, and the words' dim beat was hard to read on it. */
const WORDS = { x: 110, row: 45, wide: 50, high: 4, soft: [24, 11] } as const
/** How much of the cloud's light is left behind those words, and how far the camera travels until all of it is back. */
const HUSH = 0.19, HUSH_GONE = 70

/** Classic pixels, y down, to the screen; `cam` is camX, camY and the shake. */
const PLACE = 'uniform vec4 cam; uniform vec2 size; vec4 place(vec2 p) { p += cam.zw; return vec4(p.x / size.x * 2.0 - 1.0, 1.0 - p.y / size.y * 2.0, 1.0, 1.0); }'

/** Every shader this file draws its maps with, for handing to the graphics card before createBackdrop() needs them (`bare`: see handOver). Keep
    them until it has run. */
/** `maps`: what is waiting there as a picture needs no shader (premade.ts). */
export const backdropShaders = (maps: Premade, tier: Tier) => {
  const [far, near, wide, tall] = sheetSizes(tier), country = !maps.has('backdrop/far', far[0], far[1]) || !maps.has('backdrop/near', near[0], near[1])
  return {
    sheets: [...(country ? [COUNTRY, LIGHTS].map(brushOf) : []), ...(maps.has('backdrop/sky', wide, tall) ? [] : [brushOf(SKY_MAP)]), ...(maps.has('backdrop/earth', EARTH_SIZE[0], EARTH_SIZE[1]) ? [] : [brushOf(EARTH_MAP)]), ...(country ? [copier()] : [])],
    bare: country ? [perspective()] : [],
  }
}
/** The Earth's map, on every tier. The globe is 19 units across (127 px of the largest picture) and shows half the map, so 512 across still gives every
    pixel two texels; 1024 by 512, as High and Medium had, was 1.5 MB more for nothing that can be seen. */
const EARTH_SIZE = [512, 256] as const
/** How big the far and the near country's pictures are (High has Medium's: the hills are nearly black now, and their finer pictures showed nothing more), and the sky's (a soft nebula with no stars in it: the stars are points of their own. Below High it is
    512 by 256, which on Medium is 1.5 MB less than the 1024 by 512 it had). */
const sheetSizes = (tier: Tier) => {
  const fine = tier.layered, small = tier.textures < 512
  return [[small ? 1280 : 2048, small ? 162 : 256], [small ? 1536 : 2048, small ? 205 : 276], fine ? 1024 : 512, fine ? 512 : 256] as const
}

/** `coarse` (a whole number, Moonshot leaves it out): the hills worked out that many times coarser each way, for a game that shows them small and far off
    (Brick by Brick: 23 rows of them, behind its rig). Their making is most of the sky's cost on a computer without a graphics card. The pictures made
    beforehand are that game's own (premade.ts), drawn with the same number. */
/** `signs`: the zodiac's figures among the stars (Moonshot). The galaxies and veils are in the sky's picture, so they are there either way. */
export const createBackdrop = ({ scene, rules, tier, gl, maps }: Parameters<CreatePart>[0], coarse = 1, signs = false): ReturnType<CreatePart> => {
  const { W, H, hash } = rules, fine = tier.layered, small = tier.textures < 512
  const junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }

  /* ---- mountains: each country is one picture on one upright sheet that follows the camera; the picture slides past ---- */
  const mountains = (q: Country, w: number, h: number, order: number) => {
    const map = keep(panorama(gl, q, w, h, small, maps, q === FAR ? 'backdrop/far' : 'backdrop/near', coarse)), seen = W * (1 - q.z / 586.41) * 1.06
    const g = keep(new PlaneGeometry(seen, q.high - q.low)); g.translate(0, (q.high + q.low) / 2, 0)
    const m = keep(new ShaderMaterial({
      uniforms: { map: { value: map.texture }, from: { value: 0 }, dim: { value: 1 }, tile: { value: q.tile }, haze: { value: q.haze },
        edge: { value: (q === FAR ? 4.2 : 1.7) / (q.high - q.low) }, line: { value: new Color(TUBE.violet).multiplyScalar(q === FAR ? 0.50 : 0.13) } }, transparent: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: `uniform float from, tile; varying vec2 vAt; void main() { vAt = vec2(from + position.x / tile, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */`uniform sampler2D map; uniform float dim, haze, edge; uniform vec3 line; varying vec2 vAt; ${RIDGE_GLSL}
        void main() {
          vec2 t = texture2D(map, vAt, -0.4).rg; if (t.g < 0.03) discard;
          float l = t.r / t.g; l *= l;
          vec3 c = mix(vec3(0.0010, 0.0008, 0.0026), vec3(0.0330, 0.0250, 0.0620), l);                    // dark violet dust: the light is on the crest
          c = mix(c, vec3(0.0050, 0.0056, 0.0085), haze) * mix(0.42, 1.0, smoothstep(0.24, 0.62, vAt.y));      // the plain at our feet lies in the last of the light
          c /= pow(1.0 + pow(c.r / 0.0535, 3.0), 0.33333);                                                   // never bright enough to compete with play
          c += ridgeLine(map, vAt, edge, line);                                                              // both ridges' lines are violet: a green one looks like the flight's trail
          gl_FragColor = vec4(c * dim, 1.0) * t.g;
        }`,
    }))
    const mesh = new Mesh(g, m); mesh.position.z = q.z; mesh.renderOrder = order; mesh.frustumCulled = false; scene.add(mesh)      // layer 0: world
    return { mesh, tile: q.tile, from: m.uniforms.from, dim: m.uniforms.dim }
  }
  const [farSize, nearSize] = sheetSizes(tier), ranges = [mountains(FAR, farSize[0], farSize[1], -31), mountains(NEAR, nearSize[0], nearSize[1], -30)]      // far first: near is laid over it

  /* ---- sky ---- */
  const view = { cam: { value: new Vector4() }, size: { value: new Vector2(W, H) } }, plain = { depthTest: false, depthWrite: false }
  const none = keep(new CanvasTexture(document.createElement('canvas')))
  const given = (t: Texture | null) => ({ art: { value: t ?? none }, given: { value: t ? 1 : 0 } })
  const nebula = keep(bake(gl, fine ? 1024 : 512, fine ? 512 : 256, 'picture', SKY_MAP, given(SKY_ART.sky), false, false, SKY_ART.sky ? undefined : maps, 'backdrop/sky'))
  const holes = [new Vector3(), new Vector3(), new Vector3()], holeCount = { value: 0 }      // the black holes in the picture
  const hush = { value: 0 }                                                  // 1: the cloud is dark behind the words of the aiming picture
  const deep = new Mesh(keep(new PlaneGeometry(2, 2)), keep(new ShaderMaterial({
    ...plain, uniforms: { ...view, map: { value: nebula.texture }, holes: { value: holes }, holeCount, hush }, blending: NoBlending,
    vertexShader: `uniform vec4 cam; varying vec2 at; void main() { at = vec2(position.x * 0.5 + 0.5, 0.5 - position.y * 0.5) * vec2(${W}.0, ${H}.0) - cam.zw; gl_Position = vec4(position.xy, 1.0, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform vec4 cam; uniform vec3 holes[3]; uniform int holeCount; uniform float hush; varying vec2 at;
      void main() {
        vec2 p = at + vec2(mod(cam.x * ${SKY_PACE}, ${SKY_WIDE}.0), max(cam.y * ${SKY_PACE}, -50.0));
        vec3 c = texture2D(map, vec2(p.x / ${SKY_WIDE}.0, 1.0 - (p.y + 52.0) / ${SKY_TALL}.0)).rgb;
        float near = exp(-max(0.0, 112.0 - at.y - cam.y * 0.15) / 32.0);                                // a low fire glow behind the mountains
        // a black hole swallows the cloud round it: it stands on black, as it did before there was a nebula
        float left = 1.0; for (int i = 0; i < 3; i++) { if (i >= holeCount) break; left = min(left, mix(0.02, 1.0, smoothstep(24.0, 62.0, distance(at, holes[i].xy)))); }
        c *= sqrt(left);
        vec2 off = max(abs(at - vec2(${WORDS.x}.0, ${WORDS.row}.0)) - vec2(${WORDS.wide}.0, ${WORDS.high}.0), 0.0) / vec2(${WORDS.soft[0]}.0, ${WORDS.soft[1]}.0);
        c *= sqrt(mix(1.0, ${HUSH}, hush * exp(-2.5 * dot(off, off))));                                // softly darker behind the words, no edge to be seen
        gl_FragColor = vec4(c * c * 0.120 + vec3(0.0600, 0.0120, 0.0030) * near * near, 1.0);
      }`,
  })))

  // the classic stars at their classic places and speeds, over a far field of faint ones that gathers along the nebula
  const star: number[] = [], look: number[] = [], specks: number[] = [], glints: number[] = [], corner: number[] = [], index: number[] = []
  const add = (x: number, y: number, pace: number, wide: number, tall: number, size: number, r: number, g: number, b: number) => {
    const v = corner.length / 3
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corner.push(a, c, size); star.push(x, y, pace, wide); look.push(r, g, b, tall) }
    index.push(v, v + 2, v + 1, v, v + 3, v + 2)
  }
  const tints = [[1, 0.98, 0.94], [0.82, 0.91, 1.10], [1.08, 0.92, 0.78], [0.92, 0.93, 1.06], [0.96, 1, 1.04]]
  let seed = 7
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  for (let i = 0, n = fine ? 2600 : 1300; i < n; i++) {
    const x = chance() * SKY_WIDE, u = (x / SKY_WIDE) * Math.PI * 2, middle = (0.40 - 0.17 * Math.sin(u + 0.6) - 0.05 * Math.sin(u * 2 + 2)) * SKY_TALL - 52
    const y = i % 7 < 4 ? middle + (chance() + chance() + chance() - 1.5) * 40 : chance() * SKY_TALL - 52, b = 0.022 + 0.30 * chance() ** 7, t = tints[Math.floor(chance() * 5)]
    specks.push(x, y, 0); glints.push(b * t[0], b * t[1], b * t[2])
  }
  for (const [f, n, bright] of [[0.08, 30, 0.13], [0.2, 16, 0.5]]) for (let i = 0; i < n; i++) {
    const t = tints[i % 5], b = bright * (0.65 + 0.7 * hash(i * 3 + f * 10))
    add(hash(i * 7 + f * 100) * W, hash(i * 13 + f * 50) * (H - 20), f, W + 8, H + 8, f > 0.1 ? (i % 4 === 0 ? 1.9 : 1.35) : 1.05, b * t[0], b * t[1], b * t[2])
  }
  const dots = keep(new BufferGeometry()), put = (name: string, list: number[], n: number) => dots.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
  put('position', corner, 3); put('star', star, 4); put('look', look, 4); dots.setIndex(index)
  const dust = keep(new BufferGeometry()); dust.setAttribute('position', new BufferAttribute(new Float32Array(specks), 3)); dust.setAttribute('color', new BufferAttribute(new Float32Array(glints), 3))
  const dot = { value: 0.2 }
  const stars = new Mesh(dots, keep(new ShaderMaterial({
    ...plain, uniforms: { ...view, holes: { value: holes }, holeCount, dot }, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: /* glsl */`attribute vec4 star, look; uniform vec3 holes[3]; uniform int holeCount; uniform float dot; varying vec2 vAt; varying vec3 vLight; ${PLACE}
      void main() {
        vec2 to = position.xy * position.z * dot * 3.0, p = star.xy - cam.xy * star.z * vec2(1.0, 0.6);
        p = mod(p + 4.0, vec2(star.w, look.w)) - 4.0;
        vAt = position.xy * 3.0; vLight = look.rgb;
        for (int i = 0; i < 3; i++) {                                   // a black hole bends the light of the stars behind it
          if (i >= holeCount) break;
          vec2 d = p - holes[i].xy; float r = max(length(d), 0.6), on = holes[i].z * smoothstep(17.0, 9.0, r); vec2 out1 = d / r, along = vec2(-out1.y, out1.x);
          p += out1 * (0.5 * (r + sqrt(r * r + 420.0)) - r) * on;
          to += along * dot * 1.0 * position.x * 5.0 * on; vLight *= 1.0 + 1.5 * on;
        }
        vLight *= 1.0 - 0.8 * smoothstep(62.0, 96.0, p.y);                // thinner towards the ground
        gl_Position = place(p + to);
      }`,
    fragmentShader: 'varying vec2 vAt; varying vec3 vLight; void main() { float d = dot(vAt, vAt); gl_FragColor = vec4(vLight * (exp(-d * 1.1) + 0.05 * exp(-d * 0.35) * step(d, 9.0)), 0.0); }',
  })))

  const grain = { value: 5 }
  const far = new Points(dust, keep(new ShaderMaterial({
    ...plain, uniforms: { ...view, grain }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    vertexShader: `attribute vec3 color; uniform float grain; varying vec3 vLight; ${PLACE}
      void main() {
        vec2 p = vec2(mod(position.x - cam.x * ${SKY_PACE} + 2.0, ${SKY_WIDE}.0) - 2.0, position.y - max(cam.y * ${SKY_PACE}, -50.0));
        vLight = color * (1.0 - 0.8 * smoothstep(62.0, 96.0, p.y)); gl_PointSize = grain; gl_Position = place(p);
      }`,
    fragmentShader: 'varying vec3 vLight; void main() { vec2 p = (gl_PointCoord - 0.5) * 5.0; gl_FragColor = vec4(vLight * exp(-dot(p, p) * 1.1), 0.0); }',
  })))

  const land = coastlines(), globe = keep(bake(gl, EARTH_SIZE[0], EARTH_SIZE[1], 'picture', EARTH_MAP, { land: { value: land }, ...given(SKY_ART.earth) }, false, true, SKY_ART.earth ? undefined : maps, 'backdrop/earth')); land.dispose()
  const turn = { value: 0 }
  const earth = new Mesh(keep(new PlaneGeometry(2, 2)), keep(new ShaderMaterial({
    ...plain, uniforms: { ...view, map: { value: globe.texture }, turn }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 at; ${PLACE} void main() { at = position.xy * 1.7; gl_Position = place(vec2(160.0, 22.0 - cam.y * 0.04) + vec2(at.x, -at.y) * 9.5); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform float turn; varying vec2 at;
      void main() {
        const vec3 sun = vec3(-0.792, 0.392, 0.468);
        float r = length(at), side = dot(at / max(r, 0.001), normalize(sun.xy)), over = max(0.0, r - 1.0);
        vec3 air = vec3(0.020, 0.065, 0.175) * smoothstep(-0.10, 0.9, side) * (0.85 * exp(-over * 42.0) + 0.05 * exp(-over * 9.0)) * smoothstep(1.7, 1.2, r);
        vec3 n = vec3(at, sqrt(max(0.0, 1.0 - r * r)));
        const float a = 0.33; vec3 s = vec3(cos(a) * n.x + sin(a) * n.y, -sin(a) * n.x + cos(a) * n.y, n.z); s.yz = mat2(0.951, 0.309, -0.309, 0.951) * s.yz;    // leaning, seen from a little north
        vec2 uv = vec2(atan(s.x, s.z) / 6.2831853 + turn, asin(clamp(s.y, -1.0, 1.0)) / 3.1415927 + 0.5), dx = vec2(dFdx(at.x) * 0.13, 0.0), dy = vec2(0.0, dFdx(at.x) * 0.26);
        vec4 t = textureGrad(map, uv, dx, dy); vec3 c = t.rgb * t.rgb;
        float day = dot(n, sun), lit = max(0.0, day), soft = smoothstep(-0.12, 0.30, day) * (0.12 + 0.88 * pow(lit, 0.85)), wet = step(c.r * 2.0, c.b);
        float cloud = t.a, thick = cloud - textureGrad(map, uv + vec2(-0.006, 0.004), dx, dy).a;                                 // which side of a cloud the sun is on
        vec3 cover = vec3(0.108, 0.110, 0.114) * (1.0 + 0.55 * clamp(thick, -0.6, 0.6));
        c = mix(c * 0.40, cover, smoothstep(0.0, 0.95, cloud)) * soft * mix(vec3(1.25, 0.72, 0.45), vec3(1.0), smoothstep(0.0, 0.30, day));
        c += vec3(0.050, 0.046, 0.038) * pow(max(0.0, dot(n, normalize(sun + vec3(0.0, 0.0, 1.0)))), 60.0) * wet * (1.0 - cloud);              // sun on the sea
        float edge = 1.0 - n.z; c += vec3(0.0070, 0.0190, 0.0480) * soft * (0.18 + 1.5 * edge * edge);                            // the air in between: thickest at the edge
        c += vec3(0.0022, 0.0029, 0.0058) * (0.75 + 0.5 * edge) + t.rgb * t.rgb * vec3(0.004, 0.005, 0.009);      // its night: the full Moon shines on it, so it is a globe and no hole in the sky
        c /= pow(1.0 + pow(dot(c, vec3(0.2126, 0.7152, 0.0722)) / 0.086, 5.0), 0.2);                                             // it sits behind the flight: never bright
        float inside = smoothstep(1.0 + fwidth(r) * 0.5, 1.0 - fwidth(r), r);
        gl_FragColor = vec4(mix(air, c, inside), inside);
      }`,
  })))
  ;[deep, far, stars, earth].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = -103 + i; m.layers.set(LAYER.sky); scene.add(m) })
  if (signs) {
    /* The zodiac: each figure's real stars as ordinary star points, joined by hair lines. They slide with the far stars (3% of the camera), a whole
       figure at a time round the loop, and thin towards the ground as the stars do. Low shows every second sign. */
    const zodiac = constellationMesh(small ? FIGURES.filter((_, i) => i % 2 === 0) : FIGURES, /* glsl */`${PLACE}
      vec4 placeSky(vec2 p, vec2 home) {
        vec2 at = vec2(mod(home.x - cam.x * ${SKY_PACE} + 24.0, ${SKY_WIDE}.0) - 24.0 + p.x - home.x, p.y - max(cam.y * ${SKY_PACE}, -50.0));
        skyLight = 1.0 - 0.8 * smoothstep(62.0, 96.0, at.y); return place(at);
      }`, view, { lines: true, dot })
    keep(zodiac.geometry); keep(zodiac.material); zodiac.renderOrder = -100.5; scene.add(zodiac)      // after the stars, behind the Earth
  }

  const pixels = new Vector2()
  return {
    update(f, w) {
      const up = Math.max(0, Math.min(1, (-f.camY - 60) / 160)), middle = f.camX + W / 2       // from high up the hills fade, or they'd look like somewhere to land
      for (const r of ranges) {
        r.mesh.position.x = middle; r.from.value = (((middle % r.tile) + r.tile) % r.tile) / r.tile; r.dim.value = 1 - 0.75 * up
      }
      view.cam.value.set(f.camX, f.camY, f.jx, f.jy)
      // by how far the camera has gone, not by time: it cannot jump, and is the same with reduced motion
      if (signs) { const t = Math.max(0, 1 - Math.max(Math.abs(f.camX), Math.abs(f.camY)) / HUSH_GONE); hush.value = t * t * (3 - 2 * t) }
      dot.value = Math.max(0.75, gl.getDrawingBufferSize(pixels).x / 1150) * (W / pixels.x)      // a star is about one and a half device pixels
      grain.value = Math.max(0.75, pixels.x / 1150) * 4.4
      turn.value = 25 / 360 + 0.5 - (f.now % 900_000) / 900_000
      let n = 0
      for (const o of w.visible) if (n < 3 && o.kind === 'hole' && (!o.used || f.s.hold === o)) holes[n++].set(o.x - f.camX, o.y - f.camY, 1)
      holeCount.value = n
    },
    showAll() {},
    dispose() { for (const o of junk) o.dispose() },
  }
}
