/** Nightshift Salvage: what things are made of and what lights them. Every surface is a physically based material
 * with its own colour, normal and occlusion/roughness/metalness maps, all worked out here when the cabinet opens, so
 * there is nothing to download. The light is one sun and a high-dynamic-range picture of the sky (stars, nebula and
 * the glow of Earth) that everything reflects. `fit` is how a surface joins the pipeline (salvagePipeline.ts): any
 * model added later goes through it too, so nothing in the scene is lit differently from the rest. */
import {
  AdditiveBlending, BackSide, BufferAttribute, Color, DataTexture, DoubleSide, FrontSide, EquirectangularReflectionMapping, HalfFloatType,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PMREMGenerator, RepeatWrapping, RGBAFormat,
  SRGBColorSpace, ShaderMaterial, SphereGeometry, Texture, Vector2, Vector3, WebGLRenderTarget, type BufferGeometry, type IUniform, type Material, type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { rehearse } from '../gfx/compile'

/** Towards the sun: high, to the right and a little behind the camera, so what is ahead is lit and still has a shaded side. */
export const SUN = new Vector3(0.72, 0.6, 0.35).normalize()
/** How far ahead anything is drawn. The haze has closed by then, so nothing pops in. */
export const VIEW_AHEAD = 520

/* ---------- noise that tiles ---------- */
const hash = (x: number, y: number, s: number) => { let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0; n = Math.imul(n ^ (n >>> 13), 1103515245); return ((n ^ (n >>> 16)) >>> 0) / 4294967296 }
function noise(u: number, v: number, period: number, salt: number) {
  const x = u * period, y = v * period, xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy), w = (n: number) => ((n % period) + period) % period
  const a = hash(w(xi), w(yi), salt), b = hash(w(xi + 1), w(yi), salt), c = hash(w(xi), w(yi + 1), salt), d = hash(w(xi + 1), w(yi + 1), salt)
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy
}
function fbm(u: number, v: number, period: number, octaves: number, salt: number) {
  let sum = 0, amp = 0.5, all = 0
  for (let i = 0; i < octaves; i++) { sum += noise(u, v, period, salt + i) * amp; all += amp; amp *= 0.5; period *= 2 }
  return sum / all
}
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** 1 on a line every 1/n across, `w` wide, falling to 0. */
const groove = (t: number, n: number, w: number) => { const k = t * n, d = Math.abs(k - Math.round(k)) / n; return clamp(1 - d / w) }

/* ---------- the materials' maps ---------- */
/** What a point of a surface is: its height, roughness, metalness, how shut in it is, and its tint. */
interface Point { h: number; rough: number; metal: number; ao: number; r: number; g: number; b: number }
type Recipe = (u: number, v: number, p: Point) => void
export type Kind = 'paint' | 'metal' | 'foil' | 'solar' | 'rock'
const tint = (p: Point, k: number) => { p.r = p.g = p.b = clamp(k) }
const RECIPES: Record<Kind, { bump: number; size: number; at: Recipe }> = {
  // painted plate: panel seams, rivets, grime in the seams, paint worn to metal at the edges
  paint: { bump: 1.6, size: 256, at(u, v, p) {
    const seam = Math.max(groove(u, 2, 0.008), groove(v, 2, 0.008), groove(v + 0.17, 1, 0.006)), near = Math.max(groove(u, 2, 0.05), groove(v, 2, 0.05))
    const grime = fbm(u, v, 6, 4, 11), wear = fbm(u, v, 24, 3, 23), chip = wear * 0.7 + near * 0.32 > 0.74 ? 1 : 0
    const ru = u * 16 - Math.round(u * 16), rv = v * 2 - Math.round(v * 2), rivet = clamp(1 - Math.hypot(ru / 16, (Math.abs(rv) - 0.05) / 2) / 0.007)
    p.h = 0.6 - seam * 0.5 + rivet * 0.25 - chip * 0.08 + wear * 0.03
    p.rough = clamp(0.36 + grime * 0.3 - chip * 0.08 + seam * 0.3); p.metal = chip * 0.85; p.ao = 1 - seam * 0.7
    tint(p, (0.98 - near * 0.12 - grime * 0.22) * (chip ? 0.62 : 1) * (1 - seam * 0.65))
  } },
  // bare metal, brushed one way
  metal: { bump: 0.7, size: 256, at(u, v, p) {
    const brushed = noise(u, v * 0.999, 64, 5) * 0.5 + noise(u * 0.999, v, 8, 6) * 0.5, stain = fbm(u, v, 5, 4, 31), seam = groove(v, 4, 0.01)
    p.h = 0.5 + brushed * 0.12 - seam * 0.4; p.rough = clamp(0.28 + stain * 0.34 + brushed * 0.08); p.metal = 1; p.ao = 1 - seam * 0.5; tint(p, 0.95 - stain * 0.35 - seam * 0.4)
  } },
  // crinkled insulation foil: flat facets, large and small, each tipped its own way so each catches the light differently
  foil: { bump: 9, size: 256, at(u, v, p) {
    let h = 0, crease = 1
    for (const [n, k, salt] of [[7, 1, 41], [17, 0.35, 47]]) {
      const x = u * n, y = v * n, xi = Math.floor(x), yi = Math.floor(y); let near = 9, next = 9, tip = 0
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const cx = (xi + i + n) % n, cy = (yi + j + n) % n, dx = xi + i + hash(cx, cy, salt) - x, dy = yi + j + hash(cx, cy, salt + 1) - y, d = dx * dx + dy * dy
        if (d < near) { next = near; near = d; tip = (dx * (hash(cx, cy, salt + 2) - 0.5) + dy * (hash(cx, cy, salt + 3) - 0.5)) / n } else if (d < next) next = d
      }
      h += tip * k * 6; crease = Math.min(crease, clamp((Math.sqrt(next) - Math.sqrt(near)) * 6 + (1 - k)))
    }
    p.h = h + crease * 0.02; p.rough = 0.24 + (1 - crease) * 0.2; p.metal = 1; p.ao = 0.7 + crease * 0.3; tint(p, 0.86 + crease * 0.14)
  } },
  // solar cells: smooth dark glass over silicon, in a metal grid
  solar: { bump: 1, size: 256, at(u, v, p) {
    const grid = Math.max(groove(u, 6, 0.007), groove(v, 6, 0.007)), wire = groove(v, 24, 0.003), cell = hash(Math.floor(u * 6), Math.floor(v * 6), 51)
    p.h = 0.5 + grid * 0.3; p.rough = 0.16 + grid * 0.3 + fbm(u, v, 8, 2, 52) * 0.1; p.metal = 0.15 + grid * 0.6; p.ao = 1
    p.r = 0.55 + cell * 0.25 + grid * 0.4; p.g = 0.6 + cell * 0.2 + grid * 0.4 + wire * 0.1; p.b = 0.85 + wire * 0.1
  } },
  // rock: dust over a broken face, with small craters
  rock: { bump: 5, size: 256, at(u, v, p) {
    const big = fbm(u, v, 5, 5, 61), fine = fbm(u, v, 40, 2, 67); let pit = 0
    for (let i = 0; i < 9; i++) { let dx = Math.abs(u - hash(i, 1, 71)), dy = Math.abs(v - hash(i, 2, 71)); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = Math.hypot(dx, dy) / (0.03 + hash(i, 3, 71) * 0.07); pit += d < 1 ? -(1 - d * d) * 0.35 : d < 1.35 ? (1.35 - d) * 0.35 : 0 }
    p.h = big * 0.8 + fine * 0.14 + pit; p.rough = clamp(0.82 + fine * 0.18); p.metal = 0.02; p.ao = clamp(0.6 + big * 0.5 + pit)
    const k = 0.55 + big * 0.5 + fine * 0.15 + pit * 0.3; p.r = clamp(k); p.g = clamp(k * (0.93 + fine * 0.06)); p.b = clamp(k * (0.86 + big * 0.1))
  } },
}
/** A surface's maps. They are there at once, still empty, so that everything can be made that wears them; `fill` works them out, and stops
 * after each row of points: all five take the better part of a second, and the page must not stand still for that. */
function maps(kind: Kind, anisotropy: number) {
  const { bump, size: n, at } = RECIPES[kind], heights = new Float32Array(n * n), color = new Uint8Array(n * n * 4), orm = new Uint8Array(n * n * 4), normal = new Uint8Array(n * n * 4)
  const texture = (data: Uint8Array<ArrayBuffer>, srgb = false) => {
    const t = new DataTexture(data, n, n, RGBAFormat); t.wrapS = t.wrapT = RepeatWrapping; t.magFilter = LinearFilter; t.minFilter = LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = anisotropy
    if (srgb) t.colorSpace = SRGBColorSpace
    return t
  }
  const made = { map: texture(color, true), orm: texture(orm), normalMap: texture(normal) }
  function* fill() {
    const p: Point = { h: 0, rough: 1, metal: 0, ao: 1, r: 1, g: 1, b: 1 }
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        at(x / n, y / n, p); heights[i] = p.h
        color[i * 4] = p.r * 255; color[i * 4 + 1] = p.g * 255; color[i * 4 + 2] = p.b * 255; color[i * 4 + 3] = 255
        orm[i * 4] = p.ao * 255; orm[i * 4 + 1] = p.rough * 255; orm[i * 4 + 2] = p.metal * 255; orm[i * 4 + 3] = 255
      }
      yield
    }
    for (let y = 0, i = 0; y < n; y++) {
      for (let x = 0; x < n; x++, i++) {
        const dx = (heights[y * n + (x + n - 1) % n] - heights[y * n + (x + 1) % n]) * bump, dy = (heights[((y + n - 1) % n) * n + x] - heights[((y + 1) % n) * n + x]) * bump, l = Math.hypot(dx, dy, 1)
        normal[i * 4] = (dx / l * 0.5 + 0.5) * 255; normal[i * 4 + 1] = (dy / l * 0.5 + 0.5) * 255; normal[i * 4 + 2] = (1 / l * 0.5 + 0.5) * 255; normal[i * 4 + 3] = 255
      }
      yield
    }
    made.map.needsUpdate = made.orm.needsUpdate = made.normalMap.needsUpdate = true
  }
  return { ...made, fill }
}

/* ---------- joining the pipeline ---------- */
export interface Shared { [name: string]: IUniform; uShade: IUniform<Texture | null>; uPicture: IUniform<Vector2>; uSunView: IUniform<Vector3>; uHaze: IUniform<Color>; uHazeSun: IUniform<Color> }
export const createShared = (): Shared => ({ uShade: { value: null }, uPicture: { value: new Vector2(1, 1) }, uSunView: { value: new Vector3() }, uHaze: { value: new Color(0.010, 0.014, 0.030) }, uHazeSun: { value: new Color(0.075, 0.062, 0.050) } })
const HAZE = /* glsl */`
uniform vec3 uHaze, uHazeSun, uSunView; varying vec3 vSeen;
vec3 haze( vec3 light, float keep ) {
  float d = -vSeen.z, thick = ( 1.0 - exp( - pow( d * 0.0030, 2.0 ) ) ) * ( 1.0 - keep );
  thick = max( thick, smoothstep( ${(VIEW_AHEAD * 0.8).toFixed(1)}, ${(VIEW_AHEAD * 0.99).toFixed(1)}, d ) );
  float toSun = max( dot( normalize( vSeen ), uSunView ), 0.0 );
  return mix( light, uHaze + uHazeSun * pow( toSun, 4.0 ), thick );
}
`
/** Joins a surface to the pipeline: contact shadows on the sun's light, ambient occlusion on the sky's, and the haze. */
export function fit<M extends Material>(m: M, shared: Shared, lit = true): M {
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, shared)
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeen;').replace('#include <project_vertex>', '#include <project_vertex>\nvSeen = mvPosition.xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${HAZE}\nuniform sampler2D uShade; uniform vec2 uPicture;`)
      .replace('#include <aomap_fragment>', lit ? `#include <aomap_fragment>
        vec2 shade = texture2D( uShade, gl_FragCoord.xy / uPicture ).rg;
        reflectedLight.directDiffuse *= shade.r; reflectedLight.directSpecular *= shade.r;
        reflectedLight.indirectDiffuse *= shade.g; reflectedLight.indirectSpecular *= mix( 1.0, shade.g, 0.7 );` : '#include <aomap_fragment>')
      .replace('#include <opaque_fragment>', `outgoingLight = haze( outgoingLight, ${lit ? '0.0' : '0.75'} );\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => (lit ? 'salvage-lit' : 'salvage-glow')
  return m
}

/** Box mapping by size, so a panel is the same size on every part whatever its shape. */
export function mapBySize(g: BufferGeometry, tile: number) {
  const at = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(at.count * 2)
  for (let i = 0; i < at.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i)), x = at.getX(i), y = at.getY(i), z = at.getZ(i)
    if (nx >= ny && nx >= nz) uv.set([z / tile, y / tile], i * 2); else if (ny >= nz) uv.set([x / tile, z / tile], i * 2); else uv.set([x / tile, y / tile], i * 2)
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  return g
}

/* ---------- the sky and Earth, painted once on the graphics chip ---------- */
const NOISE3 = /* glsl */`
float h3( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float n3( vec3 x ) { vec3 i = floor( x ), f = fract( x ); f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( mix( h3( i ), h3( i + vec3( 1, 0, 0 ) ), f.x ), mix( h3( i + vec3( 0, 1, 0 ) ), h3( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
              mix( mix( h3( i + vec3( 0, 0, 1 ) ), h3( i + vec3( 1, 0, 1 ) ), f.x ), mix( h3( i + vec3( 0, 1, 1 ) ), h3( i + vec3( 1 ) ), f.x ), f.y ), f.z ); }
float f3( vec3 p ) { float a = 0.5, s = 0.0; for ( int i = 0; i < 6; i++ ) { s += a * n3( p ); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
`
const QUAD = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`
const ROUND = /* glsl */`varying vec2 vUv; vec3 round3() { float a = ( vUv.x - 0.5 ) * 6.2831853, b = ( vUv.y - 0.5 ) * 3.1415927; return vec3( cos( a ) * cos( b ), sin( b ), sin( a ) * cos( b ) ); }`
const SKY = /* glsl */`${NOISE3}${ROUND}
uniform float uLight; uniform vec3 uSun;
void main() {
  vec3 d = round3();
  float cloud = f3( d * 2.2 + f3( d * 3.1 ) * 1.4 ), dust = f3( d * 5.0 + 9.0 ), band = exp( - pow( dot( d, normalize( vec3( 0.35, 0.8, -0.5 ) ) ) * 2.6, 2.0 ) );
  vec3 c = vec3( 0.0022, 0.0026, 0.0062 );
  c += pow( cloud, 3.0 ) * vec3( 0.075, 0.028, 0.120 ) * ( 0.35 + band ) + pow( max( cloud * 1.25 - dust * 0.55, 0.0 ), 3.0 ) * vec3( 0.010, 0.085, 0.080 );
  c += band * pow( 1.0 - dust, 2.0 ) * vec3( 0.030, 0.026, 0.030 );
  if ( uLight > 0.5 ) {
    // the version that lights things: Earth fills the sky below, its lit limb brightest, and the sun's glare without its disc (the sun is its own light)
    float below = - dot( d, normalize( vec3( 0.18, 0.94, 0.28 ) ) );
    c += smoothstep( 0.62, 0.80, below ) * vec3( 0.16, 0.36, 0.78 ) * 1.5 + exp( - pow( ( below - 0.70 ) * 9.0, 2.0 ) ) * vec3( 0.32, 0.62, 1.0 ) * 1.6;
    float s = max( dot( d, uSun ), 0.0 ); c += vec3( 1.0, 0.86, 0.66 ) * ( pow( s, 20.0 ) * 3.2 + pow( s, 3.0 ) * 0.55 );
    // the broad soft light a photographer would add, so bare metal has something to reflect besides black space
    c += vec3( 0.60, 0.66, 0.85 ) * smoothstep( 0.15, 0.95, dot( d, normalize( vec3( -0.75, 0.45, 0.55 ) ) ) ) * 0.55 + vec3( 0.055, 0.060, 0.085 );
  }
  gl_FragColor = vec4( c, 1.0 );
}`
const LANDS = /* glsl */`${NOISE3}${ROUND}
void main() {
  vec3 d = round3(); float land = f3( d * 4.2 + 3.0 ), up = f3( d * 14.0 ), shore = smoothstep( 0.515, 0.535, land + ( up - 0.5 ) * 0.12 );
  vec3 sea = mix( vec3( 0.004, 0.022, 0.070 ), vec3( 0.012, 0.085, 0.130 ), smoothstep( 0.42, 0.52, land ) );
  vec3 ground = mix( vec3( 0.040, 0.075, 0.030 ), vec3( 0.200, 0.140, 0.080 ), smoothstep( 0.35, 0.62, up ) );
  float c = f3( d * 6.0 + vec3( f3( d * 9.0 ) * 1.8, f3( d * 8.0 + 4.0 ) * 1.2, 0.0 ) + 21.0 ), cloud = smoothstep( 0.44, 0.66, c ) * ( 0.55 + 0.45 * f3( d * 30.0 ) );
  gl_FragColor = vec4( mix( sea, ground, shore ) , cloud ); if ( shore < 0.5 ) gl_FragColor.b += 0.02;
}`
const BALL = /* glsl */`varying vec2 vUv; varying vec3 vAt, vOut; void main() { vUv = uv; vec4 w = modelMatrix * vec4( position, 1.0 ); vAt = w.xyz; vOut = normalize( mat3( modelMatrix ) * normal ); gl_Position = projectionMatrix * viewMatrix * w; }`
const EARTH = /* glsl */`varying vec2 vUv; varying vec3 vAt, vOut; uniform sampler2D uLands; uniform vec3 uSun;
void main() {
  vec3 n = normalize( vOut ), v = normalize( cameraPosition - vAt ), h = normalize( v + uSun ); vec4 t = texture2D( uLands, vUv );
  float s = dot( n, uSun ), day = smoothstep( -0.12, 0.35, s ), nv = max( dot( n, v ), 0.0 ), sea = smoothstep( 0.0, 0.05, t.b - t.r );
  vec3 c = t.rgb * day * 1.7; c += sea * ( 1.0 - t.a ) * pow( max( dot( n, h ), 0.0 ), 90.0 ) * vec3( 1.0, 0.85, 0.6 ) * 1.6;
  c = mix( c, vec3( 0.56, 0.60, 0.66 ) * day * 1.05, t.a * 0.85 );
  float air = pow( 1.0 - nv, 3.2 ); c = mix( c, vec3( 0.13, 0.33, 0.80 ) * day * 1.15, clamp( air * 0.95 + 0.05, 0.0, 1.0 ) );
  gl_FragColor = vec4( c, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
const AIR = /* glsl */`varying vec2 vUv; varying vec3 vAt, vOut; uniform vec3 uCentre, uSun; uniform float uIn, uOut;
void main() {
  vec3 d = normalize( vAt - cameraPosition ), o = uCentre - cameraPosition; float along = dot( o, d ), miss = sqrt( max( dot( o, o ) - along * along, 0.0 ) );
  float k = clamp( 1.0 - ( miss - uIn ) / ( uOut - uIn ), 0.0, 1.0 ), day = smoothstep( -0.2, 0.4, dot( normalize( cameraPosition + d * along - uCentre ), uSun ) );
  gl_FragColor = vec4( vec3( 0.12, 0.36, 1.0 ) * pow( k, 3.2 ) * day * 0.9, 1.0 );
}`

export interface Look {
  /** Two jobs to be done before anything is drawn with this look, a little at a time: they stop wherever the page may draw. First the surfaces' maps,
   * which need no graphics card, so they can be worked out while it makes the shaders. */
  work(): Generator<void, void>
  /** Then the sky, Earth and the light. createLook has handed over the shaders for this; begin once they are finished, or the page waits for them. */
  paint(): Generator<void, void>
  shared: Shared
  /** lights every surface: the sky, filtered for each roughness */
  environment: Texture
  /** the sky behind everything, and Earth with its air: to be kept around the camera */
  far: Mesh[]
  /** a surface: what it is made of, and its colour */
  surface(kind: Kind, color: number, o?: { rough?: number; open?: boolean }): MeshStandardMaterial
  /** something that gives off light: `power` above 1 is brighter than the screen can show, and blooms */
  glow(color: number, power: number): MeshBasicMaterial
  /** a see-through copy of a surface, for a load in front of the tug: every copy is as solid as `solid` was last told */
  ghost(m: Material): Material
  solid(k: number): void
  dispose(): void
}
export function createLook(renderer: WebGLRenderer): Look {
  const shared = createShared(), made = new Map<Kind, ReturnType<typeof maps>>(), owned: { dispose(): void }[] = [], known = new Map<string, Material>(), ghosts = new Map<Material, Material>()
  const keep = <T extends { dispose(): void }>(x: T) => { owned.push(x); return x }
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy())
  for (const kind of Object.keys(RECIPES) as Kind[]) { const t = maps(kind, anisotropy); made.set(kind, t); keep(t.map); keep(t.orm); keep(t.normalMap) }
  /* What is painted on the graphics chip, in this order. Each stroke is gone through twice: here only to hand its shaders over, and by paint() to draw. */
  const strokes: (() => void)[] = [], brushes: { dispose(): void }[] = []
  const paint = (fragmentShader: string, w: number, h: number, uniforms: Record<string, IUniform> = {}) => {
    const t = keep(new WebGLRenderTarget(w, h, { type: HalfFloatType, depthBuffer: false, wrapS: RepeatWrapping, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter }))
    t.texture.anisotropy = anisotropy
    const look = new ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false }), quad = new FullScreenQuad(look)
    strokes.push(() => { renderer.setRenderTarget(t); quad.render(renderer); renderer.setRenderTarget(null) }); brushes.push(look, quad)
    return t
  }
  /* the light: the sky as a half-float panorama, filtered once for every roughness */
  const light = paint(SKY, 512, 256, { uLight: { value: 1 }, uSun: { value: SUN } }); light.texture.mapping = EquirectangularReflectionMapping
  const pm = new PMREMGenerator(renderer); let filtered: ReturnType<typeof pm.fromEquirectangular> | null = null; brushes.push(pm)
  strokes.push(() => { filtered = pm.fromEquirectangular(light.texture, filtered) })
  const night = paint(SKY, 1024, 512, { uLight: { value: 0 }, uSun: { value: SUN } })
  const sky = new Mesh(keep(new SphereGeometry(3200, 32, 16)), keep(new MeshBasicMaterial({ map: night.texture, side: BackSide, depthWrite: false }))); sky.renderOrder = -10
  const lands = paint(LANDS, 2048, 1024), centre = new Vector3(-420, -2030, -640), uCentre = { value: new Vector3() }
  const earth = new Mesh(keep(new SphereGeometry(1500, 96, 64)), keep(new ShaderMaterial({ vertexShader: BALL, fragmentShader: EARTH, uniforms: { uLands: { value: lands.texture }, uSun: { value: SUN } } })))
  earth.position.copy(centre); earth.rotation.set(0.5, 0.9, 1.25); earth.renderOrder = -9   // tipped, so no pole shows
  const air = new Mesh(keep(new SphereGeometry(1560, 96, 64)), keep(new ShaderMaterial({ vertexShader: BALL, fragmentShader: AIR, uniforms: { uCentre, uSun: { value: SUN }, uIn: { value: 1500 }, uOut: { value: 1560 } }, side: BackSide, blending: AdditiveBlending, depthWrite: false, transparent: true })))
  air.position.copy(centre); air.renderOrder = -8; air.onBeforeRender = () => { uCentre.value.setFromMatrixPosition(air.matrixWorld) }
  rehearse(renderer, () => strokes.forEach(stroke => stroke()))
  const environment = keep(filtered!).texture, clean = () => brushes.splice(0).forEach(b => b.dispose())

  return {
    shared, environment, far: [sky, earth, air],
    *work() { for (const t of made.values()) yield* t.fill() },
    *paint() { for (const stroke of strokes) { stroke(); yield } clean() },
    surface(kind, color, o = {}) {
      const id = `${kind} ${color} ${o.rough ?? 1} ${o.open ? 1 : 0}`; let m = known.get(id) as MeshStandardMaterial | undefined
      if (!m) {
        const t = made.get(kind)!
        m = keep(fit(new MeshStandardMaterial({ color, map: t.map, normalMap: t.normalMap, roughnessMap: t.orm, metalnessMap: t.orm, aoMap: t.orm, roughness: o.rough ?? 1, metalness: 1, side: o.open ? DoubleSide : FrontSide }), shared))
        known.set(id, m)
      }
      return m
    },
    glow(color, power) {
      const id = `glow ${color} ${power}`; let m = known.get(id) as MeshBasicMaterial | undefined
      if (!m) { m = keep(fit(new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power) }), shared, false)); known.set(id, m) }
      return m
    },
    ghost(m) {
      let g = ghosts.get(m)
      if (!g) { g = keep(fit(m.clone(), shared, !(m as MeshBasicMaterial).isMeshBasicMaterial)); g.transparent = true; g.depthWrite = true; ghosts.set(m, g) }
      return g
    },
    solid(k) { ghosts.forEach(g => { g.opacity = k }) },
    dispose() { clean(); owned.splice(0).forEach(o => o.dispose()) },
  }
}
