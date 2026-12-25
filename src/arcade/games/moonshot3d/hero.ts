import {
  AddEquation, BufferAttribute, BufferGeometry, type Camera, Color, CustomBlending, CylinderGeometry, DoubleSide, DynamicDrawUsage, Euler, Float32BufferAttribute, Group,
  HalfFloatType, LatheGeometry, LinearFilter, LinearMipmapLinearFilter, type Material, Matrix4, Mesh, NoBlending, ObjectSpaceNormalMap, OctahedronGeometry, OneFactor,
  OneMinusSrcAlphaFactor, OrthographicCamera, Plane, PlaneGeometry, Quaternion, RepeatWrapping, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { HELMETS } from '../space'
import { type CreatePart, DIST, subject, Y } from './contract'

/* ============================================================
   THE ASTRONAUT: a round space helmet, radius 6 exactly. Each skin is
   its own helmet: a shell (a true ball; its panels, bolts, craters or ice
   are drawn into maps once, on the GPU), the trim (visor rim, ear pods,
   neck ring, antenna: one mesh, its materials in the vertices) and the
   glass. Helmet space: the visor looks along +Z, Y is up.
   ============================================================ */

const R = 6, TRAIL = 41, FINE = 3                                         // the game keeps 40 trail points, and the astronaut is the last
const GREEN = '#8dff6a'                                                   // the antenna's tip: COZMC green on every helmet

interface Look {
  paint?: string                                                          // the shell's own colour, where the light asks for more than HELMETS has
  kind: number                                                            // which pattern the shell's maps get (SHELL below)
  rough: number; metal: number; coat: number
  rim: string; rimRough: number; rimMetal: number
  deep: string; low: string                                               // the glass at its top and at its foot
  big: number                                                             // visor size
  self: number                                                            // light of its own, a little, so the colour holds in shade
  edge: string; edgeGlow: number                                          // faint light round the dark side, so the ball never sinks into the sky
}
const LOOKS: Record<string, Look> = {
  classic: { paint: '#f7f8fb', kind: 0, rough: 0.3, metal: 0, coat: 0.6, rim: '#b3b4b8', rimRough: 0.34, rimMetal: 0.35, deep: '#0f3f9c', low: '#4a9bf5', big: 1, self: 0.17, edge: '#c4cbdc', edgeGlow: 0.42 },
  comet: { paint: '#c9ecfa', kind: 1, rough: 0.2, metal: 0, coat: 1, rim: '#3f95b0', rimRough: 0.25, rimMetal: 0.2, deep: '#18b4dd', low: '#a6f6ff', big: 1.13, self: 0.14, edge: '#59e6ff', edgeGlow: 0.55 },
  moon: { kind: 2, rough: 0.92, metal: 0, coat: 0, rim: '#62625e', rimRough: 0.8, rimMetal: 0, deep: '#0b121b', low: '#2c4056', big: 0.95, self: 0.12, edge: '#a9afbc', edgeGlow: 0.34 },
  planet: { kind: 3, rough: 0.4, metal: 0, coat: 0.35, rim: '#2c6b1f', rimRough: 0.4, rimMetal: 0.15, deep: '#06243f', low: '#1c6aa8', big: 0.97, self: 0.14, edge: '#8dff6a', edgeGlow: 0.3 },
  star: { paint: '#ffc01c', kind: 4, rough: 0.27, metal: 0.72, coat: 0.3, rim: '#ffb727', rimRough: 0.25, rimMetal: 0.6, deep: '#e03408', low: '#ffa02a', big: 0.92, self: 0.20, edge: '#ffb020', edgeGlow: 0.4 },
  blackhole: { paint: '#ffffff', kind: 5, rough: 0.25, metal: 0.35, coat: 1, rim: '#3a1a66', rimRough: 0.3, rimMetal: 0.6, deep: '#07020f', low: '#24094a', big: 1, self: 0.18, edge: '#b06bff', edgeGlow: 0.5 },
}

/* ---- the opening for the visor: a rounded box in longitude and latitude ---- */
const VA = 0.92, VB = 0.6, ROUND = 2.7
const onEdge = (i: number, n: number, big: number, out: number) => {     // out: radians outside the glass
  const p = (i / n) * Math.PI * 2, c = Math.cos(p), s = Math.sin(p), a = VA * big, b = VB * big
  const x = Math.sign(c) * Math.abs(c) ** (2 / ROUND), y = Math.sign(s) * Math.abs(s) ** (2 / ROUND)
  const nx = Math.sign(c) * Math.abs(x) ** (ROUND - 1) / a, ny = Math.sign(s) * Math.abs(y) ** (ROUND - 1) / b, l = Math.hypot(nx, ny) || 1
  return [x * a + nx / l * out, y * b + ny / l * out]
}
const facing = (lon: number, lat: number, r: number, to = new Vector3()) => to.set(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)).multiplyScalar(r)

/** A sheet of points, `n` round and `m` across; `shut` joins the last column to the first. */
function sheet(n: number, m: number, shut: boolean, at: (i: number, j: number) => Vector3) {
  const pos: number[] = [], index: number[] = [], cols = shut ? n : n + 1
  for (let j = 0; j <= m; j++) for (let i = 0; i < cols; i++) pos.push(...at(i, j).toArray())
  for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
    const a = j * cols + i, b = j * cols + (i + 1) % cols, c = a + cols, d = b + cols
    index.push(a, c, b, b, c, d)
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3))
  g.setIndex(index); g.computeVertexNormals()
  return g
}

/* ---- the shell's maps ---- */
const SHELL = /* glsl */`
varying vec2 vUv;
uniform float kind, big, rough, pass;
uniform vec3 base, rim;
const float PI = 3.14159265;
float h1(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { return vec3(h1(p), h1(p + 17.3), h1(p + 41.7)); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.0) * 0.25 + noise(p * 4.1 + 3.0) * 0.125 + noise(p * 8.3) * 0.0625; }
/** 1 at the glass's edge, more outside it. */
float field(vec3 d) { vec2 q = abs(vec2(atan(d.x, d.z) / ${VA}, asin(clamp(d.y, -1.0, 1.0)) / ${VB})) / big; return pow(pow(q.x, ${ROUND}) + pow(q.y, ${ROUND}), 1.0 / ${ROUND}); }
float groove(float x, float w) { return 1.0 - smoothstep(w * 0.35, w, abs(x)); }
float sdStar(vec2 p, float r) {                                           // five points
  const vec2 k1 = vec2(0.809016994, -0.587785252), k2 = vec2(-0.809016994, -0.587785252);
  p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
  vec2 ba = 0.45 * vec2(-k1.y, k1.x) - vec2(0, 1); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
  return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
}
void bolt(vec3 d, float lon, float lat, float r, inout float h, inout float seam, inout float metal) {
  vec3 c = vec3(sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat)); float s = length(d - c) * 6.0 / r;
  h += 0.22 * sqrt(max(0.0, 1.0 - s * s)); seam = max(seam, (1.0 - smoothstep(0.95, 1.5, s)) * step(0.9, s) * 0.85); metal = max(metal, 1.0 - smoothstep(0.85, 1.0, s));
}
void crater(vec3 d, vec3 c, float r, inout float h, inout float shade) {
  float s = distance(d, normalize(c)) / r + (noise(d * 9.0) - 0.5) * 0.12; if (s > 1.7) return;
  float bowl = 1.0 - smoothstep(0.0, 1.0, s), lip = exp(-pow((s - 1.05) / 0.2, 2.0));
  h += r * 6.0 * (0.17 * lip - 0.42 * smoothstep(0.0, 0.75, bowl)); shade = max(shade, smoothstep(0.05, 0.5, bowl) * 0.5); shade -= lip * 0.16;
}
/** Height in the game's units, colour, roughness, and how closed in the place is. */
void shell(vec3 d, out float h, out vec3 col, out float ro, out float ao) {
  float f = field(d), lon = atan(d.x, d.z), lat = asin(clamp(d.y, -1.0, 1.0)), seam = 0.0, bolts = 0.0, side = abs(d.x);
  h = 0.0; col = base; ro = rough; ao = 1.0;
  float brow = 1.0 - smoothstep(1.36, 1.43, f), strip = 1.0 - smoothstep(0.155, 0.18, side); strip *= 1.0 - brow;
  if (kind < 0.5) {                                                       // CLASSIC: enamel over moulded plates
    h += brow * 0.16; seam = max(seam, groove(f - 1.45, 0.05));
    h += strip * 0.13 * step(0.0, d.y + 0.35); seam = max(seam, groove(side - 0.187, 0.02) * (1.0 - brow) * step(-0.35, d.y));
    float ear = length(vec2(d.z + 0.09, d.y)); float back = step(0.36, ear) * (1.0 - brow);
    seam = max(seam, groove(d.z + 0.09, 0.02) * back * (1.0 - strip));
    seam = max(seam, groove(d.y + 0.60, 0.024) * (1.0 - brow));
    col = mix(col, vec3(0.47, 0.48, 0.5), strip * 0.55 * step(-0.35, d.y)); col = mix(col, base * vec3(0.55, 0.56, 0.6), smoothstep(-0.6, -0.63, d.y));
    for (int i = 0; i < 4; i++) { float s = i < 2 ? 1.0 : -1.0, t = mod(float(i), 2.0) < 0.5 ? 1.0 : -1.0; bolt(d, s * 0.92, t * 0.66, 0.36, h, seam, bolts); }
    bolt(d, 0.0, 1.35, 0.4, h, seam, bolts); bolt(d, -2.0, 0.62, 0.34, h, seam, bolts); bolt(d, 2.0, 0.62, 0.34, h, seam, bolts); bolt(d, -2.0, -0.42, 0.34, h, seam, bolts); bolt(d, 2.0, -0.42, 0.34, h, seam, bolts);
    ro += (fbm(d * 7.0) - 0.45) * 0.12;
  } else if (kind < 1.5) {                                                // COMET: cut ice, a cyan band, frost at the foot
    vec3 q = d * 2.35, i0 = floor(q), c1 = d; float a = 9.0, b = 9.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
      vec3 g = i0 + vec3(x, y, z), c = g + h3(g + 5.0); float l = distance(q, c); if (l < a) { b = a; a = l; c1 = c; } else b = min(b, l);
    }
    float line = 1.0 - smoothstep(0.03, 0.13, b - a), tone = h1(floor(c1 * 91.0));
    float band = 1.0 - smoothstep(0.50, 0.525, side); band *= smoothstep(1.2, 1.26, f) * step(-0.75, d.y);
    vec3 n = normalize(c1); h = 6.0 * (1.0 / max(0.7, dot(n, d)) - 1.0) * 0.95 * (1.0 - band) + band * 0.14 - line * 0.04 * (1.0 - band);
    col = mix(base * vec3(0.16, 0.56, 0.86), base, smoothstep(0.0, 0.9, tone)); col = mix(col, vec3(0.80, 0.97, 1.0), line * 0.65);
    col = mix(col, vec3(0.02, 0.60, 0.90), band); col = mix(col, vec3(0.75, 0.98, 1.0), band * groove(side - 0.42, 0.03));
    float frost = smoothstep(0.46, 0.64, fbm(d * 7.0) + smoothstep(-0.1, -0.8, d.y) * 0.45 - 0.16); col = mix(col, vec3(0.84, 0.97, 1.0), frost * (1.0 - band * 0.6)); ro = mix(ro, 0.7, frost); h += frost * 0.05;
    seam = groove(side - 0.53, 0.022) * step(1.22, f) * step(-0.75, d.y) * 0.6;
  } else if (kind < 2.5) {                                                // MOON: stone and craters
    float shade = 0.0, n = fbm(d * 3.0);
    h += (n - 0.45) * 0.7 + fbm(d * 11.0) * 0.12;
    crater(d, vec3(-0.80, 0.36, 0.40), 0.25, h, shade); crater(d, vec3(-0.92, -0.32, 0.12), 0.20, h, shade); crater(d, vec3(-0.12, 0.95, 0.42), 0.20, h, shade);
    crater(d, vec3(0.80, 0.36, 0.40), 0.25, h, shade); crater(d, vec3(0.92, -0.32, 0.12), 0.20, h, shade); crater(d, vec3(-0.36, -0.86, 0.42), 0.20, h, shade);
    crater(d, vec3(0.42, -0.86, 0.40), 0.17, h, shade); crater(d, vec3(-0.55, 0.80, -0.1), 0.15, h, shade); crater(d, vec3(0.55, 0.80, -0.1), 0.15, h, shade); crater(d, vec3(0.36, 0.72, 0.60), 0.08, h, shade); crater(d, vec3(-0.62, -0.66, 0.42), 0.09, h, shade);
    col = base * mix(0.62, 1.12, smoothstep(0.25, 0.65, n)) * (1.0 - shade * 0.75); ao = 1.0 - max(0.0, shade) * 0.6;
  } else if (kind < 3.5) {                                                // PLANET: bands of cloud and one great storm
    vec3 ax = normalize(vec3(0.30, 0.92, 0.25)); float y = dot(d, ax), wob = (fbm(d * vec3(2.6, 5.0, 2.6)) - 0.45) * 0.30, w = y + wob * 0.5;
    float b = sin(w * 15.0) * 0.5 + 0.5; col = mix(base * vec3(0.42, 0.72, 0.36), base * vec3(1.0, 1.0, 0.95), smoothstep(0.25, 0.75, b));
    col = mix(col, vec3(0.78, 1.0, 0.55), smoothstep(0.75, 1.0, b) * 0.55);
    float dark = smoothstep(0.17, 0.13, abs(w - 0.02)); col = mix(col, rim * 0.95, dark); col = mix(col, vec3(0.75, 1.0, 0.45), smoothstep(0.03, 0.012, abs(abs(w - 0.02) - 0.175)) * 0.8);
    for (int i = 0; i < 2; i++) { vec3 c = normalize(vec3(i == 0 ? -0.74 : 0.74, 0.56, 0.36)); vec2 q = vec2(dot(d - c, normalize(cross(ax, c))), dot(d - c, ax)) * vec2(1.0, 1.7);
      float s = length(q) / 0.2; col = mix(col, mix(vec3(0.95, 1.0, 0.72), vec3(0.10, 0.36, 0.06), smoothstep(-0.2, 0.9, sin(s * 9.0 - atan(q.y, q.x)))), 1.0 - smoothstep(0.85, 1.05, s)); h += 0.1 * (1.0 - smoothstep(0.7, 1.05, s)); }
    h += b * 0.05 - dark * 0.05; ro += (1.0 - b) * 0.15; h += brow * 0.10; seam = groove(f - 1.45, 0.04) * 0.7;
  } else if (kind < 4.5) {                                                // STAR: beaten gold, rays and a star on each cheek
    float w = atan(d.y, d.x), ray = abs(fract(w * 13.0 / (2.0 * PI)) - 0.5) * 2.0; float out1 = smoothstep(1.3, 1.45, f);
    h += (ray * 0.32) * out1 * smoothstep(-1.0, -0.6, d.z) ; seam = groove(1.0 - ray, 0.12) * out1 * 0.35;
    col = mix(base, base * vec3(1.0, 0.72, 0.42), (1.0 - ray) * out1 * 0.8); ro += (fbm(d * 9.0) - 0.45) * 0.10;
    for (int i = 0; i < 3; i++) { vec3 c = normalize(i == 2 ? vec3(0, 0.93, 0.37) : vec3(i == 0 ? -0.83 : 0.83, 0.42, 0.25)); vec3 t = normalize(cross(vec3(0, 1, 0), c)), u = cross(c, t);
      float s = sdStar(vec2(dot(d, t), dot(d, u)), 0.24) + (dot(d, c) < 0.0 ? 9.0 : 0.0); h = mix(h, 0.36 + min(0.24, -s * 3.2), smoothstep(0.02, -0.01, s)); col = mix(mix(col, vec3(0.62, 0.16, 0.02), smoothstep(0.06, 0.02, s)), vec3(1.0, 0.74, 0.20), smoothstep(0.01, -0.01, s)); seam = mix(max(seam, smoothstep(0.045, 0.01, s)), 0.0, smoothstep(0.0, -0.02, s)); }
  } else {                                                                // BLACK HOLE: a whirlpool of ribs, falling into the glass
    float w = atan(d.y, d.x), arm = fract((w + log(max(f, 0.4)) * 1.7) * 9.0 / (2.0 * PI)), out1 = smoothstep(1.3, 1.5, f);
    float rib = smoothstep(0.0, 0.62, arm) * (1.0 - smoothstep(0.86, 1.0, arm)); h += rib * 0.42 * out1; col = vec3(mix(0.42, 1.0, mix(1.0, smoothstep(0.0, 0.5, arm), out1)));
    seam = (1.0 - smoothstep(0.0, 0.10, min(arm, 1.0 - arm))) * out1 * 0.7;
  }
  h -= seam * 0.12; ao *= 1.0 - seam * 0.72; col = mix(col, vec3(0.36, 0.37, 0.4), bolts * 0.8); ro = mix(ro, 0.3, bolts);
  ao *= mix(0.45, 1.0, smoothstep(1.16, 1.42, f));                        // tucked under the rim
  ao *= mix(0.55, 1.0, smoothstep(-0.92, -0.55, d.y));                    // and above the neck ring
  col *= smoothstep(-0.945, -0.925, d.y) * 0.96 + 0.04;                   // the neck itself is dark
}
vec3 way(vec2 uv) { float p = uv.x * 2.0 * PI, t = uv.y * PI; return vec3(sin(t) * cos(p), sin(t) * sin(p), cos(t)); }
void main() {
  vec3 d = way(vUv), col, c2; float h, ro, ao, x, y, q; shell(d, h, col, ro, ao);
  if (pass < 0.5) { gl_FragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), ao); return; }
  vec3 t = normalize(abs(d.y) < 0.9 ? cross(vec3(0, 1, 0), d) : cross(vec3(1, 0, 0), d)), b = cross(d, t); float e = 0.009;
  shell(normalize(d + t * e), x, c2, q, q); shell(normalize(d + b * e), y, c2, q, q);
  gl_FragColor = vec4(normalize(d - (t * (x - h) + b * (y - h)) / (6.0 * e)) * 0.5 + 0.5, clamp(ro, 0.12, 1.0));
}`

/** Change a material's shader, keeping whatever the factory had already done to it. */
function patch<M extends Material>(m: M, from: M, key: string, uniforms: Record<string, { value: unknown }>, edits: { vert?: [string, string][]; frag: [string, string][] }) {
  const was = from.onBeforeCompile, wasKey = from.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => {
    was.call(from, s, r); Object.assign(s.uniforms, uniforms)
    for (const [a, b] of edits.vert ?? []) s.vertexShader = s.vertexShader.replace(a, b)
    for (const [a, b] of edits.frag) s.fragmentShader = s.fragmentShader.replace(a, b)
  }
  m.customProgramCacheKey = () => `${wasKey} ${key}`
  return m
}
const EDGE = /* glsl */`{ float facingUs = saturate(dot(normal, normalize(vViewPosition))), away = 0.35 + 0.65 * smoothstep(-0.5, 0.8, dot(normal.xy, vec2(0.6, -0.55)));
  totalEmissiveRadiance += uEdge * pow(1.0 - facingUs, 2.6) * away; }`

const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v))

export const createHero: CreatePart = ({ scene, mats, tier, gl }) => {
  const fine = tier.layered, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const ROUND_N = fine ? 40 : 30, RIM_N = fine ? 52 : 39, RAYS = 13      // four or three points to a ray of the star's rim

  /* ---- shapes ---- */
  const parts = (id: string, k: Look) => {
    const list: BufferGeometry[] = [], tint = new Color()
    /** Add a shape to the trim, with its material written into its points. */
    const add = (g: BufferGeometry, color: string, rough: number, metal: number, glow = 0, put?: Matrix4) => {
      if (put) g.applyMatrix4(put)
      const n = g.getAttribute('position').count, c = new Float32Array(n * 3), s = new Float32Array(n * 3); tint.set(color)
      for (let i = 0; i < n; i++) { tint.toArray(c, i * 3); s[i * 3] = rough; s[i * 3 + 1] = metal; s[i * 3 + 2] = glow }
      g.deleteAttribute('uv'); g.setAttribute('color', new BufferAttribute(c, 3)); g.setAttribute('surf', new BufferAttribute(s, 3))
      if (!g.index) g.setIndex(Array.from({ length: n }, (_, i) => i))
      list.push(g)
    }
    const place = (x: number, y: number, z: number, look: Vector3, size = 1) => new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), look.clone().normalize()), new Vector3(size, size, size))
    const lathe = (pts: [number, number][], n: number) => new LatheGeometry(pts.map(p => new Vector2(p[0], p[1])), n)

    // the rim: thick, rounded, standing proud of the ball
    const flare = id === 'star' ? 0.13 : 0, prof: [number, number][] = fine ? [[-0.035, 5.45], [-0.02, 5.98], [0.02, 6.28], [0.085, 6.36], [0.14, 6.24], [0.165, 5.85]] : [[-0.035, 5.45], [-0.01, 6.08], [0.045, 6.34], [0.125, 6.29], [0.165, 5.85]]
    add(sheet(RIM_N, prof.length - 1, true, (i, j) => {
      const n = RIM_N, ray = flare * (0.5 - 0.5 * Math.cos((i / n) * Math.PI * 2 * RAYS)) * Math.max(0, (j / (prof.length - 1) - 0.4) / 0.6)
      const [a, b] = onEdge(i, n, k.big, prof[j][0] + ray); return facing(a, b, prof[j][1])
    }), k.rim, k.rimRough, k.rimMetal)
    // a gasket between rim and glass; round the black hole it glows
    if (fine || id === 'blackhole') add(sheet(fine ? 32 : 18, fine ? 2 : 1, true, (i, q) => { const j = fine ? q : q * 2, [a, b] = onEdge(i, fine ? 32 : 18, k.big, [-0.085, -0.05, -0.01][j]); return facing(a, b, [5.6, 5.86, 5.8][j]) }),
      id === 'blackhole' ? '#ff5ac8' : '#15161b', 0.5, 0, id === 'blackhole' ? 1.6 : 0)

    // the neck ring, flat side down: this is also where the jetpack's puff comes out
    const neck = id === 'moon' ? '#55554f' : id === 'star' ? '#a9803c' : id === 'planet' ? '#2c6b1f' : id === 'blackhole' ? '#2a1050' : id === 'comet' ? '#3f95b0' : '#5b5c63'
    add(lathe([[1.7, -5.88], [2.4, -5.93], [2.78, -5.7], [2.84, -5.2], [2.5, -5.0]], fine ? 20 : 14), neck, 0.45, id === 'moon' ? 0 : 0.5)

    // the ears
    for (const s of [-1, 1]) {
      const lon = s * 1.68, out = facing(lon, 0, 1), at = (r: number, size = 1) => place(out.x * r, out.y * r, out.z * r, out, size), n = fine ? 16 : 10
      if (id === 'comet') {                                               // a fan of ice crystals, close to the shell
        const back = new Vector3(0, 1, 0).cross(out).multiplyScalar(-s)
        for (const [turn, len, w, r] of [[-0.75, 2.5, 0.62, 5.85], [0, 3.2, 0.85, 5.95], [0.8, 2.6, 0.66, 5.85], [2.5, 2.3, 0.6, 5.8]]) {
          const dir = new Vector3(0, 1, 0).multiplyScalar(Math.cos(turn)).addScaledVector(back, Math.sin(turn)), g = new OctahedronGeometry(1, 0); g.scale(w, len / 2, w * 0.75)
          const m = new Matrix4().makeBasis(new Vector3().crossVectors(dir, out), dir, out).setPosition(out.clone().multiplyScalar(r).addScaledVector(dir, len * 0.36))
          add(g, turn ? '#2fc4ee' : '#8deaff', 0.13, 0, 0.14, m)
        }
      } else if (id === 'planet' || id === 'moon') continue
      else {
        const body = id === 'classic' ? '#d9d7ce' : id === 'star' ? '#ffb727' : id === 'planet' ? '#4fae3a' : '#4a2290', dark = id === 'star' ? '#7a3f12' : id === 'classic' ? '#33353d' : k.rim
        const m = id === 'star' ? 0.8 : id === 'blackhole' ? 0.6 : 0.1
        add(lathe([[1.98, -0.7], [2.0, 0.12], [1.82, 0.4], [1.45, 0.42], [1.32, 0.3]] as [number, number][], n), body, 0.32, m, 0, at(5.76))
        add(lathe([[1.36, 0.3], [0.7, 0.3]] as [number, number][], n), dark, 0.6, 0.2, 0, at(5.76))
        add(lathe([[0.8, 0.28], [0.78, 0.5], [0.6, 0.62], [0, 0.66]] as [number, number][], fine ? 12 : 7), id === 'star' ? '#ff5a1f' : id === 'blackhole' ? '#ff8ad8' : id === 'planet' ? '#c8ff9a' : '#8f939d', 0.3, id === 'classic' ? 0.7 : 0, id === 'blackhole' ? 0.9 : id === 'star' ? 0.3 : 0, at(5.76))
      }
    }

    // the ring that hugs the planet: under the chin, over the back
    if (id === 'planet') {
      const tilt = new Matrix4().makeRotationFromEuler(new Euler(0.62, 0, 0.1)), n = fine ? 48 : 28
      add(lathe([[6.12, -0.09], [6.82, -0.07], [6.9, 0], [6.82, 0.07], [6.12, 0.09]], n), '#d6ffb0', 0.35, 0.1, 0.08, tilt)
      add(lathe([[6.42, 0.102], [6.6, 0.098]].reverse() as [number, number][], n), '#2c6b1f', 0.5, 0, 0, tilt.clone())
    }

    // the antenna, at the back of the crown and leaning away from the visor
    const lean = new Vector3(0, 1, -0.42), foot = facing(Math.PI, 1.02, 5.8), rod = (len: number) => place(foot.x, foot.y, foot.z, lean).multiply(new Matrix4().makeTranslation(0, len, 0))
    add(new CylinderGeometry(0.62, 0.95, 0.7, fine ? 14 : 9, 1), id === 'moon' ? '#6b6b66' : k.rim, 0.4, 0.4, 0, rod(0.25))
    add(new CylinderGeometry(0.2, 0.28, 2, fine ? 8 : 6, 1, true), '#b9bcc6', 0.35, 0.7, 0, rod(1.4))
    add(new SphereGeometry(0.82, fine ? 14 : 9, fine ? 9 : 5), GREEN, 0.28, 0, 0.3, rod(2.75))
    const g = keep(mergeGeometries(list)); list.forEach(x => x.dispose())
    return g
  }

  const lens = (k: Look) => {
    const n = fine ? 40 : 26, m = fine ? 5 : 3
    const g = keep(sheet(n, m, true, (i, j) => { const t = 1 - (j / m) * 0.997, [a, b] = onEdge(i, n, k.big, 0); return facing(a * t, b * t, 5.98 - 0.36 * t ** 4) }))
    const uv = new Float32Array(n * (m + 1) * 2)
    for (let j = 0; j <= m; j++) for (let i = 0; i < n; i++) { const t = 1 - (j / m) * 0.997, [a, b] = onEdge(i, n, k.big, 0); uv.set([a * t / (VA * k.big), b * t / (VB * k.big)], (j * n + i) * 2) }
    g.setAttribute('uv', new BufferAttribute(uv, 2)); g.index!.array.reverse()
    const at = g.getAttribute('position'), nor = g.getAttribute('normal'), v = new Vector3()   // as smooth as a true ball, whatever the points
    for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).normalize(); nor.setXYZ(i, v.x, v.y, v.z) }
    return g
  }
  const lenses = new Map<number, BufferGeometry>(), balls = new Map<number, BufferGeometry>()

  const ball = (big: number) => keep((() => {                             // from just under the rim to the back
    const n = ROUND_N, m = fine ? 12 : 8, uv: number[] = []
    const g = sheet(n, m, false, (i, j) => {
      const [a, b] = onEdge(i % n, n, big, 0.04), p = facing(a, b, 1), t = (j / m) ** 0.92, th = Math.acos(p.z) * (1 - t) + Math.PI * t
      let ps = Math.atan2(p.y, p.x); if (ps < -1e-6) ps += Math.PI * 2; if (i === n) ps = Math.PI * 2
      uv.push(ps / (Math.PI * 2), th / Math.PI)
      return new Vector3(Math.sin(th) * Math.cos(ps), Math.sin(th) * Math.sin(ps), Math.cos(th)).multiplyScalar(R)
    })
    const at = g.getAttribute('position'), v = new Vector3(), nor = g.getAttribute('normal')
    for (let i = 0; i < at.count; i++) { v.fromBufferAttribute(at, i).normalize(); nor.setXYZ(i, v.x, v.y, v.z) }
    return g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  })())

  /* ---- maps, drawn once ---- */
  const size = tier.textures, brush = new ShaderMaterial({
    uniforms: { kind: { value: 0 }, big: { value: 1 }, rough: { value: 0.3 }, pass: { value: 0 }, base: { value: new Color() }, rim: { value: new Color() } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: SHELL, depthTest: false, depthWrite: false, blending: NoBlending,
  })
  const page = new Mesh(new PlaneGeometry(2, 2), brush), eye: Camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  page.frustumCulled = false
  const map = (pass: number) => {
    const t = keep(new WebGLRenderTarget(size, size / 2, { type: pass ? HalfFloatType : UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, anisotropy: 4 }))
    const was = gl.getRenderTarget(); brush.uniforms.pass.value = pass
    gl.setRenderTarget(t); gl.render(page, eye); gl.setRenderTarget(was)
    return t.texture
  }

  /* ---- the six helmets ---- */
  const bend = { value: new Vector2() }, hue = { value: 0 }, sweep = { value: -9 }, clock = { value: 0 }
  const skins = Object.entries(LOOKS).map(([id, k]) => {
    const h = HELMETS[id], edge = { value: new Color(k.edge).multiplyScalar(k.edgeGlow) }
    Object.assign(brush.uniforms.kind, { value: k.kind }); brush.uniforms.big.value = k.big; brush.uniforms.rough.value = k.rough
    brush.uniforms.base.value.set(k.paint ?? h.shell); brush.uniforms.rim.value.set(h.rim)

    const plain = mats.surface({ color: '#ffffff', rough: 1, metal: k.metal, clearcoat: k.coat || 0.001 }), shell = keep(plain.clone())
    shell.map = map(0); shell.normalMap = map(1); shell.normalMapType = ObjectSpaceNormalMap
    patch(shell, plain, 'moonshot shell', { uEdge: edge, uHue: hue, uSelf: { value: k.self }, uRainbow: { value: id === 'blackhole' ? 1 : 0 } }, {
      vert: [['#include <common>', '#include <common>\nvarying vec3 vBall;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;']],
      frag: [
        ['#include <common>', '#include <common>\nuniform vec3 uEdge; uniform float uHue, uRainbow, uSelf; varying vec3 vBall; float cavity;'],
        ['#include <map_fragment>', `vec4 paint = texture2D(map, vMapUv); cavity = paint.a; vec3 tone = paint.rgb * paint.rgb;
          if (uRainbow > 0.5) { vec3 bow = 0.5 + 0.5 * cos(6.28318 * (uHue + dot(vBall, vec3(0.052, -0.06, 0.03)) + vec3(0.0, 0.67, 0.33))); tone *= mix(vec3(dot(bow, vec3(0.333))), bow, 0.92) * 1.05; }
          diffuseColor.rgb *= tone;`],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * texture2D(normalMap, vNormalMapUv).a;'],
        ['#include <emissivemap_fragment>', EDGE + '\ntotalEmissiveRadiance += diffuseColor.rgb * uSelf;'],
        ['#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= cavity; reflectedLight.indirectSpecular *= cavity; reflectedLight.directDiffuse *= mix(1.0, cavity, 0.6); reflectedLight.directSpecular *= cavity;'],
      ],
    })

    const bare = mats.surface({ color: '#ffffff', rough: 1, metal: 1, vertexColors: true }), trim = keep(bare.clone())
    patch(trim, bare, 'moonshot trim', { uEdge: edge, uBend: bend }, {
      vert: [['#include <common>', '#include <common>\nattribute vec3 surf; varying vec3 vSurf; uniform vec2 uBend;'],
        ['#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf; { float up = max(0.0, position.y - 5.6); transformed.xz += uBend * up * up; }']],
      frag: [['#include <common>', '#include <common>\nuniform vec3 uEdge; varying vec3 vSurf;'],
        ['#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;'],
        ['#include <emissivemap_fragment>', EDGE + '\ntotalEmissiveRadiance += diffuseColor.rgb * vSurf.z;']],
    })

    const clear = mats.surface({ color: '#ffffff', rough: 0.12, clearcoat: 1 }), glass = keep(clear.clone())
    glass.defines = { ...glass.defines, USE_UV: '' }
    patch(glass, clear, 'moonshot visor', {
      uDeep: { value: new Color(k.deep) }, uMid: { value: new Color(h.visor) }, uLow: { value: new Color(k.low) }, uGlint: { value: new Color(h.glint) }, uSweep: sweep, uClock: clock, uHole: { value: id === 'blackhole' ? 1 : 0 },
    }, {
      frag: [['#include <common>', `#include <common>
        uniform vec3 uDeep, uMid, uLow, uGlint; uniform float uSweep, uHole, uClock;
        float soft(float d) { float w = fwidth(d) + 0.02; return smoothstep(w, -w, d); }
        `],
      ['#include <map_fragment>', `vec2 p = vUv; float edge = pow(pow(abs(p.x), 2.7) + pow(abs(p.y), 2.7), 1.0 / 2.7);
        float land = -0.42 + 0.16 * p.x * p.x;                            // the ground, curved, low in the glass
        vec3 tone = mix(uMid, uDeep, smoothstep(-0.1, 1.0, p.y)); tone = mix(tone, uLow, smoothstep(0.45, 0.0, abs(p.y - land)) * step(land, p.y) * 0.85);
        tone = mix(tone, mix(uMid, uDeep, 0.55), soft(p.y - land)); tone *= mix(1.0, 0.35, smoothstep(0.72, 1.02, edge));
        diffuseColor.rgb = tone;`],
      ['#include <emissivemap_fragment>', `{ vec2 q = p;
        float e2 = pow(pow(abs(q.x), 2.7) + pow(abs(q.y), 2.7), 1.0 / 2.7);
        float band = max(max(e2 - 0.80, 0.52 - e2), max(q.x + 0.02, -q.y + 0.06));   // a window's light, following the rim, upper left
        float spot = length((q - vec2(0.22, 0.655)) * vec2(1.5, 1.0)) - 0.085;
        float back = max(max(e2 - 0.84, 0.76 - e2), max(-q.x + 0.35, q.y + 0.1));
        float streak = max(abs(q.x + q.y * 0.45 - uSweep) - 0.16, e2 - 0.9);
        totalEmissiveRadiance += diffuseColor.rgb * 0.34 + uGlint * (soft(band) * 0.95 + soft(spot) * 0.95 + soft(back) * 0.28 + soft(streak) * 0.55);
        if (uHole > 0.5) { vec2 r = mat2(0.94, -0.34, 0.34, 0.94) * (p - vec2(0.05, -0.08)) * vec2(1.0, 0.72); float l = length(r * vec2(1.0, 2.3)), ring = exp(-pow((l - 0.55) / 0.10, 2.0)), a = atan(r.y * 2.3, r.x);
          float halo = exp(-pow((length(r) - 0.24) / 0.035, 2.0));
          float hide = smoothstep(-0.02, 0.06, r.y) * smoothstep(0.27, 0.21, length(r));
          totalEmissiveRadiance += (mix(vec3(1.0, 0.25, 0.65), vec3(1.0, 0.72, 0.35), ring) * ring * (0.9 + 0.35 * sin(a * 3.0 + uClock * 4.0)) * (1.0 - hide) + vec3(1.0, 0.55, 0.85) * halo * 0.8); } }`]],
    })

    if (!lenses.has(k.big)) { lenses.set(k.big, lens(k)); balls.set(k.big, ball(k.big)) }
    const g = new Group(), pose = new Group()
    pose.rotation.order = 'ZYX'; pose.add(new Mesh(balls.get(k.big)!, shell), new Mesh(parts(id, k), trim), new Mesh(lenses.get(k.big)!, glass)); g.add(pose)
    subject(g); pose.children[2].castShadow = false; g.visible = false; scene.add(g)
    return { id, g, pose }
  })
  brush.dispose(); page.geometry.dispose()

  /* ---- light that streams: the trail, and the puff from the neck ring ---- */
  const stream = (color: string) => keep(new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uDust: { value: 1 }, uFade: { value: 1.7 } }, transparent: true, depthWrite: false, side: DoubleSide, clipping: true, clippingPlanes: [new Plane(new Vector3(0, 1, 0), 0)],
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // colours come multiplied: light over what is behind
    vertexShader: `attribute vec2 run; varying vec2 vRun; varying vec2 vAt;
      #include <clipping_planes_pars_vertex>
      void main() { vRun = run; vAt = (modelMatrix * vec4(position, 1.0)).xy; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uDust, uFade; varying vec2 vRun; varying vec2 vAt;
      #include <clipping_planes_pars_fragment>
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main() {
        #include <clipping_planes_fragment>
        float s = abs(vRun.x), f = pow(vRun.y, uFade), halo = pow(1.0 - s, 2.2) * f * f, core = smoothstep(0.36, 0.06, s) * f;
        vec2 cell = floor(vAt / 1.9), at = fract(vAt / 1.9) - 0.5 - (vec2(h(cell), h(cell + 9.0)) - 0.5) * 0.6;
        float dust = step(0.72, h(cell + 31.0)) * smoothstep(0.20, 0.05, length(at)) * smoothstep(1.0, 0.5, s) * sqrt(f) * uDust;
        vec3 c = uColor * (halo * 0.5 + core * (0.45 + 0.4 * f)) + mix(uColor, vec3(1.0), 0.75) * core * f * f * f * 0.55 * smoothstep(0.28, 0.0, s) + mix(uColor, vec3(1.0), 0.3) * dust * 0.7;
        gl_FragColor = vec4(c, clamp(halo * 0.35 + core * (0.25 + 0.5 * f) + dust * 0.5, 0.0, 1.0));
      }`,
  }))
  const POINTS = (TRAIL - 1) * FINE + 1
  const ribbon = (n: number) => {
    const g = keep(new BufferGeometry()), at = new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage), run = new BufferAttribute(new Float32Array(n * 4), 2).setUsage(DynamicDrawUsage)
    g.setAttribute('position', at).setAttribute('run', run).setIndex(Array.from({ length: n - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat())
    return { g, at, run }
  }
  const tail = ribbon(POINTS), paint = stream(GREEN), trail = subject(new Mesh(tail.g, paint), false)
  trail.frustumCulled = false; trail.renderOrder = -5; scene.add(trail)
  const jet = ribbon(9), flame = stream('#59e6ff'), puff = subject(new Mesh(jet.g, flame), false)
  flame.uniforms.uDust.value = 0; flame.uniforms.uFade.value = 1
  for (let i = 0; i < 9; i++) {                                           // wide at the neck, long and pointed
    const f = 1 - i / 8, w = 3.4 * (0.35 + 0.65 * f); jet.run.setXY(i * 2, -1, f); jet.run.setXY(i * 2 + 1, 1, f)
    jet.at.setXYZ(i * 2, -w, -(1 - f), 0); jet.at.setXYZ(i * 2 + 1, w, -(1 - f), 0)
  }
  puff.frustumCulled = false; puff.renderOrder = -4; puff.visible = false; scene.add(puff)
  const colors = Object.fromEntries(Object.entries(HELMETS).map(([id, h]) => [id, new Color(h.trail ?? GREEN)]))

  /* ---- what is remembered from picture to picture: looks only, never the game ---- */
  let yaw = 0.55, pitch = 0, roll = 0, was = 0, puffs = 0, puffAt = -9, vx0 = 0, vy0 = 0, bx = 0, bv = 0, lastT = 0
  const knot = (i: number, n: number, s: MoonTrail, h: { x: number; y: number } | null) => s[Math.max(0, Math.min(n - 1, i))] ?? h!

  return {
    update(f, w) {
      const h = f.hero, s = f.s, calm = s.calm, t = s.phaseT, fly = s.phase === 'fly'
      const dt = (f.now - was) / 1000, snap = f.still || calm || dt <= 0 || dt > 0.12, fast = snap ? 1 : 1 - Math.exp(-dt * 14), slow = snap ? 1 : 1 - Math.exp(-dt * 10), quick = snap ? 1 : 1 - Math.exp(-dt * 40); was = f.now
      // where the visor points
      let toYaw = (h?.look ?? 1) * 0.55, toPitch = 0, toRoll = 0
      if (h) {
        if (fly) { toPitch = clamp(h.vy / 1100, 0.26); toRoll = clamp(-h.vx / 1500, 0.24) }
        else if (s.phase === 'stopped') {                                 // settles, then a small happy tilt of the head towards us
          const u = Math.max(0, t - 0.3), k = u === 0 ? 0 : calm ? 1 : 1 - Math.exp(-6 * u) * Math.cos(15 * u)
          toYaw *= 1 - 0.45 * Math.min(1, u * 5); toRoll = h.look * 0.24 * k; toPitch = -0.12 * k
        } else if (s.phase === 'grabbed') { toRoll = calm ? 0.12 : Math.sin(t * 30) * 0.16; toPitch = -0.14; toYaw *= calm ? 0.6 : 0.6 + 0.3 * Math.sin(t * 17) }
        else if (s.phase === 'captured' && !calm) toRoll = -h.look * Math.min(1.2, t * 2.2)
      }
      yaw += (toYaw - yaw) * fast; pitch += (toPitch - pitch) * slow; roll += (toRoll - roll) * (fly ? slow : quick)
      sweep.value = s.phase === 'stopped' && t > 0.35 && !calm && t < 1.05 ? -1.6 + (t - 0.35) * 4.6 : -9
      // the antenna: a weight on a spring, thrown about by changes of speed
      if (h && !snap) {
        const step = Math.min(dt, 1 / 30), kick = clamp((h.vx - vx0) * 0.0012, 0.35) * (h.look) + clamp((h.vy - vy0) * 0.0012, 0.35)
        bv += kick * 14; bv += (-bx * 420 - bv * 9) * step; bx = clamp(bx + bv * step, 0.16)
      } else { bx = bv = 0 }
      if (h) { vx0 = h.vx; vy0 = h.vy }
      bend.value.set(bx * 0.25, s.phase === 'grabbed' ? 0.5 : -bx)      // held, it is bent aside, off the octo's face
      hue.value = (f.now / 1000 * 140 / 360) % 1; clock.value = (f.now / 1000) % 6.28318

      for (const k of skins) {
        const on = k.g.visible = !!h && (k.id === s.skin || (k.id === 'classic' && !LOOKS[s.skin]))
        if (!on || !h) continue
        k.g.position.set(h.x, Y(h.y), 0); k.g.scale.set(h.sx, h.sy, (h.sx + h.sy) / 2); k.pose.rotation.set(pitch, yaw, roll)
      }
      if (h) w.contact(h.x, Y(h.y), 0, R * h.sx)

      // the puff
      if (t < lastT || !fly) puffAt = -9
      if (fly && s.puffs < puffs && t >= lastT) puffAt = t
      puffs = s.puffs; lastT = t
      const age = (t - puffAt) / 0.25
      puff.visible = !!h && fly && age >= 0 && age < 1
      if (h && puff.visible) {
        const grow = Math.sqrt(Math.min(1, 0.3 + age * 2.4)), out = 1 - age * age, shake = calm ? 1 : 0.9 + 0.1 * Math.sin(t * 190)
        puff.position.set(h.x - h.sx * roll * 3, Y(h.y) - 3 * h.sy, -3); puff.rotation.z = clamp(-h.vx / 900, 0.4); puff.scale.set(0.6 + 0.5 * out, 19 * grow * out * shake + 0.1, 1)
        w.light(1, h.x, Y(h.y) - 9, 5, '#59e6ff', 160 * out)
      }

      // the trail: a curve through the game's points, narrower and fainter towards its end
      const pts = s.trail, n = h && fly ? pts.length + 1 : pts.length, m = n > 1 ? (n - 1) * FINE + 1 : 0
      trail.visible = n > 1; if (n < 2) return
      paint.uniforms.uColor.value.copy(colors[s.skin] ?? colors.classic)
      const ex = f.camX + 96 - f.jx, ey = 52 - f.camY + f.jy, Z = -7, deep = 1 - Z / DIST
      let px = 0, py = 0, nx = 0, ny = 1
      for (let i = 0; i < m; i++) {
        const j = Math.min(n - 2, Math.floor(i / FINE)), u = i / FINE - j, a = knot(j - 1, n, pts, h), b = knot(j, n, pts, h), c = knot(j + 1, n, pts, h), d = knot(j + 2, n, pts, h), u2 = u * u, u3 = u2 * u
        const k0 = -0.5 * u3 + u2 - 0.5 * u, k1 = 1.5 * u3 - 2.5 * u2 + 1, k2 = -1.5 * u3 + 2 * u2 + 0.5 * u, k3 = 0.5 * u3 - 0.5 * u2
        const x = a.x * k0 + b.x * k1 + c.x * k2 + d.x * k3, y = Y(a.y * k0 + b.y * k1 + c.y * k2 + d.y * k3)
        const dx = i ? x - px : c.x - b.x, dy = i ? y - py : b.y - c.y, l = Math.hypot(dx, dy)
        if (l > 1e-4) { nx = -dy / l; ny = dx / l }
        px = x; py = y
        const back = n - 1 - i / FINE, fresh = Math.max(0, 1 - back / (TRAIL - 1)) * (fly ? 1 : Math.min(1, back / 5)), wide = 0.25 + 3.75 * fresh * Math.min(1, 0.45 + fresh * 0.55), sx = ex + (x - ex) * deep, sy = ey + (y - ey) * deep
        tail.at.setXYZ(i * 2, sx + nx * wide, sy + ny * wide, Z); tail.at.setXYZ(i * 2 + 1, sx - nx * wide, sy - ny * wide, Z)
        tail.run.setXY(i * 2, 1, fresh); tail.run.setXY(i * 2 + 1, -1, fresh)
      }
      tail.at.needsUpdate = tail.run.needsUpdate = true; tail.g.setDrawRange(0, (m - 1) * 6)
    },
    showAll() {
      skins.forEach((k, i) => { k.g.visible = true; k.g.position.set(40 + i * 15, 60, 0) })
      for (let i = 0; i < POINTS; i++) { tail.at.setXYZ(i * 2, 30 + i, 40, 0); tail.at.setXYZ(i * 2 + 1, 30 + i, 44, 0) }
      tail.at.needsUpdate = true; tail.g.setDrawRange(0, 60); trail.visible = puff.visible = true; puff.position.set(60, 40, 0); puff.scale.set(1, 10, 1)
    },
    dispose() { junk.forEach(o => o.dispose()) },
  }
}
type MoonTrail = readonly { x: number; y: number }[]
