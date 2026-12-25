import {
  ExternalTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial,
  type Texture, UnsignedByteType, Vector2, Vector3, WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import type { BakeDetails, Baked, Detail } from './contract'
import { FULLSCREEN_VERT } from './glsl'

/* ============================================================
   DETAIL MAPS, drawn on the graphics card once at load. Every map tiles.
   For each detail: a normal map, a packed map (r occlusion, g roughness,
   b metalness) and a tint (cavities darker and a little toward `shade`).

   >>> YOUR OWN TEXTURES GO HERE <<<
   Put a loaded, seamless picture in SUPPLIED before bakeDetails() runs:
     SUPPLIED.soil = { height: moonHeight, color: moonColour }
   Either may be left out. `height` is grey, white = high; the relief,
   occlusion and cavities are worked out from it. `color` is an sRGB picture;
   only its variation is used, so the material's own colour still sets how
   bright the surface is and the light stays balanced.
   ============================================================ */
export interface Supplied { height?: Texture; color?: Texture; /** relief of `height`; 1 = as strong as the built-in one */ relief?: number }
export const SUPPLIED: Partial<Record<Detail, Supplied>> = {}

/** What materials.ts also uses. `mean` undoes the tint's average, so a surface keeps the colour it was given. */
export interface Painted extends Baked { tint: Texture; mean: number }

interface Recipe { id: number; relief: number; cavity: number; shade: [number, number, number]; light?: [number, number, number]; mean: number }
/** relief: how steep; cavity: how much the hollows darken; shade: what colour the darkest hollows turn; light: the cleanest parts (white if left out). */
const RECIPES: Record<Detail, Recipe> = {
  soil:   { id: 0, relief: 11, cavity: 2.6, shade: [0.36, 0.37, 0.46], light: [0.93, 0.955, 1], mean: 0.91 },
  rock:   { id: 1, relief: 13, cavity: 2.4, shade: [0.34, 0.30, 0.34], mean: 0.82 },
  fabric: { id: 2, relief: 7,  cavity: 1.6, shade: [0.45, 0.47, 0.56], mean: 0.85 },
  metal:  { id: 3, relief: 7,  cavity: 1.2, shade: [0.62, 0.60, 0.60], mean: 0.93 },
  foil:   { id: 4, relief: 13, cavity: 1.2, shade: [0.70, 0.42, 0.22], mean: 0.88 },
  skin:   { id: 5, relief: 9,  cavity: 1.6, shade: [0.62, 0.24, 0.40], mean: 0.86 },
  bark:   { id: 6, relief: 12, cavity: 2.2, shade: [0.22, 0.16, 0.15], mean: 0.72 },
}

/* Whole-number hashing: the same picture on every graphics card. `n` is how many cells fit in the tile, so every pattern wraps. */
const NOISE = /* glsl */`
vec3 rnd(ivec2 c, ivec2 n, int salt) {
  c = ivec2(c.x % n.x, c.y % n.y); c += n * ivec2(lessThan(c, ivec2(0)));
  uvec3 v = uvec3(c, salt) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777215.0;
}
float grad(ivec2 c, vec2 f, ivec2 n, int salt) { float a = rnd(c, n, salt).x * 6.2831853; return dot(f, vec2(cos(a), sin(a))); }
/** Smooth noise, about -0.7 to 0.7. */
float noise(vec2 uv, ivec2 n, int salt) {
  vec2 p = uv * vec2(n), i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec2 c = ivec2(i);
  return 1.4 * mix(mix(grad(c, f, n, salt), grad(c + ivec2(1, 0), f - vec2(1, 0), n, salt), u.x), mix(grad(c + ivec2(0, 1), f - vec2(0, 1), n, salt), grad(c + ivec2(1), f - 1.0, n, salt), u.x), u.y);
}
float fbm(vec2 uv, ivec2 n, int octaves, int salt) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) { s += a * noise(uv, n, salt + i); n *= 2; a *= 0.5; }
  return s;
}
/** Flat triangles between random heights, 0 to 1: chipped stone, creased foil. */
float facets(vec2 uv, ivec2 n, int salt) {
  vec2 p = uv * vec2(n), i = floor(p), f = p - i; ivec2 c = ivec2(i);
  float a = rnd(c, n, salt).x, b = rnd(c + ivec2(1, 0), n, salt).x, d = rnd(c + ivec2(0, 1), n, salt).x, e = rnd(c + ivec2(1), n, salt).x;
  if (rnd(c, n, salt).y > 0.5) return f.x > f.y ? a + (b - a) * f.x + (e - b) * f.y : a + (e - d) * f.x + (d - a) * f.y;
  return f.x + f.y < 1.0 ? a + (b - a) * f.x + (d - a) * f.y : e + (d - e) * (1.0 - f.x) + (b - e) * (1.0 - f.y);
}
/** Nearest and second nearest of scattered points, and a random number of the nearest. */
vec3 cells(vec2 uv, ivec2 n, int salt) {
  vec2 p = uv * vec2(n), i = floor(p); vec3 best = vec3(9.0, 9.0, 0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y); vec3 r = rnd(c, n, salt); float d = length(vec2(c) + 0.1 + 0.8 * r.xy - p);
    if (d < best.x) best = vec3(d, best.x, r.z); else if (d < best.y) best.y = d;
  }
  return best;
}
/** Round pits with raised rims; \`share\` of the cells have one. */
float pits(vec2 uv, ivec2 n, float share, int salt) {
  vec2 p = uv * vec2(n), i = floor(p); float h = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y); vec3 r = rnd(c, n, salt); if (r.z > share) continue;
    float size = mix(0.20, 0.46, r.z / share), d = length(vec2(c) + 0.25 + 0.5 * r.xy - p) / size;
    h += size * (d < 1.0 ? -0.75 * (1.0 - d * d) : 0.0) + size * 0.34 * exp(-pow((d - 1.05) / (d < 1.05 ? 0.20 : 0.34), 2.0));
  }
  return h / float(n.x);
}
/** Domes of different sizes that melt into each other, 0 to 1. */
float domes(vec2 uv, ivec2 n, int salt) {
  vec2 p = uv * vec2(n), i = floor(p); float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y); vec3 r = rnd(c, n, salt); float size = mix(0.42, 0.80, r.z), d = length(vec2(c) + 0.2 + 0.6 * r.xy - p) / size;
    float k = max(0.0, 1.0 - d * d); s = max(s, k) + 0.25 * min(s, k);
  }
  return s;
}`

/* Heights are in tile widths, so a slope is a slope whatever the size. rough multiplies the material's own (1 = as given). tint: 1 clean, 0 darkest. */
const FIELD = /* glsl */`
varying vec2 vUv; uniform int id; uniform sampler2D given; uniform vec2 use;     // use.x: a height picture was supplied, use.y: its relief
${NOISE}
void main() {
  vec2 uv = vUv; float h = 0.0, rough = 1.0, tint = 1.0;
  vec2 bend = vec2(fbm(uv, ivec2(3), 3, 71), fbm(uv, ivec2(3), 3, 83));
  if (id == 0) {                                                          // soil: craters in three sizes, drifts, clods
    vec2 w = uv + bend * 0.020;
    float drift = fbm(uv, ivec2(3), 4, 11), clod = domes(w, ivec2(26), 31), grit = noise(uv, ivec2(64), 41);
    float big = pits(w, ivec2(3), 0.62, 5), mid = pits(w, ivec2(7), 0.60, 6), small = pits(w, ivec2(15), 0.55, 7);
    h = big * 0.62 + mid * 0.72 + small * 0.8 + drift * 0.030 + clod * clod * 0.0032 + grit * 0.0011;
    tint = 0.74 + 0.40 * fbm(uv, ivec2(4), 4, 17) + 0.08 * clod + clamp(big * 1.2 + mid * 5.0 + small * 9.0, -0.12, 0.20);   // fresh rims are paler rough = 0.95 + 0.05 * clod;
  } else if (id == 1) {                                                   // rock: chipped planes, big then small, with a few cracks
    vec2 w = uv + bend * 0.055;
    float big = facets(w, ivec2(4), 3), mid = facets(w + 0.13, ivec2(9), 4), small = facets(w, ivec2(21), 5); vec3 c = cells(w, ivec2(4), 9);
    float crack = (1.0 - smoothstep(0.0, 0.05, c.y - c.x)) * smoothstep(0.02, 0.16, noise(uv, ivec2(3), 29));
    h = big * 0.150 + mid * 0.050 + small * 0.012 - crack * 0.010 + fbm(uv, ivec2(32), 2, 21) * 0.0028;
    tint = 0.50 + 0.34 * mid + 0.24 * big + 0.24 * fbm(uv, ivec2(5), 4, 19) - 0.35 * crack; rough = 0.88 + 0.12 * small;
  } else if (id == 2) {                                                   // fabric: a rounded weave with soft pulls across it
    vec2 p = uv * 12.0 + bend * 0.10, i = floor(p), f = p - i; float even = mod(i.x + i.y, 2.0) * 2.0 - 1.0;
    vec2 round_ = sqrt(max(vec2(0.0), 1.0 - pow(abs(2.0 * f - 1.0), vec2(2.4)))), lift = sin(3.1415927 * f);
    float up = round_.x * (0.62 + 0.38 * even * lift.y), across = round_.y * (0.62 - 0.38 * even * lift.x), thread = max(up, across);
    h = thread * 0.030 + fbm(uv, ivec2(3), 3, 23) * 0.040;
    tint = 0.25 + 0.72 * thread + 0.15 * noise(uv, ivec2(7), 27); rough = 0.90 + 0.10 * (1.0 - thread);
  } else if (id == 3) {                                                   // metal and paint: broad beaten dents, a brushed grain, handled patches
    float dent = facets(uv + bend * 0.05, ivec2(5), 13), soft = fbm(uv, ivec2(4), 2, 14), grain = noise(uv, ivec2(4, 72), 15) + 0.6 * noise(uv, ivec2(7, 128), 16);
    float hand = smoothstep(-0.25, 0.30, fbm(uv, ivec2(5), 4, 18));
    h = soft * 0.046 + smoothstep(0.0, 1.0, dent) * 0.026 + grain * 0.0009;
    rough = 0.74 + 0.26 * hand; tint = 0.86 + 0.14 * hand + 0.05 * grain;
  } else if (id == 4) {                                                   // foil: sharp creases, large and small
    vec2 w = uv + bend * 0.030;
    float a = facets(w, ivec2(5), 23), b = facets(w + 0.31, ivec2(11), 24), c = facets(w + 0.17, ivec2(23), 25);
    h = a * 0.075 + b * 0.034 + c * 0.0085; rough = 0.80 + 0.20 * b; tint = 0.80 + 0.22 * a;
  } else if (id == 5) {                                                   // skin: soft warts of many sizes over a wet surface
    vec2 w = uv + bend * 0.03; float big = domes(w, ivec2(7), 33), small = domes(w, ivec2(17), 34);
    big = smoothstep(0.15, 1.0, big);
    h = big * 0.026 + small * 0.0045 * (1.0 - big) + fbm(uv, ivec2(4), 2, 35) * 0.045;
    tint = 0.62 + 0.40 * big + 0.24 * fbm(uv, ivec2(5), 3, 36); rough = 0.78 + 0.22 * big;
  } else {                                                                // bark: long plates that run up the log, split by deep cracks
    vec2 w = uv + vec2(bend.x * 0.085, bend.y * 0.05); vec3 c = cells(w, ivec2(8, 3), 43); float gap = c.y - c.x, plate = smoothstep(0.02, 0.42, gap);
    float strand = noise(w, ivec2(26, 4), 44) + 0.6 * noise(w, ivec2(52, 7), 45);
    h = plate * (0.040 + 0.020 * c.z) + strand * 0.0075 * plate; tint = 0.18 + 0.62 * plate + 0.20 * c.z + 0.16 * strand; rough = 0.90 + 0.10 * plate;
  }
  if (use.x > 0.5) { h = texture2D(given, uv).r * 0.12 * use.y; tint = 1.0; }
  // half floats are too coarse for smooth slopes, so the height is stored as a rough part and what is left of it
  float coarse = floor(h * 256.0) / 256.0;
  gl_FragColor = vec4(coarse, h - coarse, rough, tint);
}`

const FINISH = /* glsl */`
varying vec2 vUv; uniform sampler2D field, given; uniform int want; uniform float relief, cavity, texel, hasColor; uniform vec3 shade, light;
float at(vec2 d) { vec2 h = texture2D(field, vUv + d * texel).xy; return h.x + h.y; }
float hollow() {                                                          // how far below its surroundings, near and wide
  vec2 a = textureLod(field, vUv, 1.0).xy, b = textureLod(field, vUv, 3.0).xy, c = textureLod(field, vUv, 4.5).xy, d = textureLod(field, vUv, 6.0).xy; float h = a.x + a.y;
  return (b.x + b.y - h) * 26.0 + (c.x + c.y - h) * 13.0 + (d.x + d.y - h) * 6.0;
}
void main() {
  if (want == 0) {
    float x = (at(vec2(1, -1)) - at(vec2(-1, -1)) + 2.0 * (at(vec2(1, 0)) - at(vec2(-1, 0))) + at(vec2(1, 1)) - at(vec2(-1, 1))) / (8.0 * texel);
    float y = (at(vec2(-1, 1)) - at(vec2(-1, -1)) + 2.0 * (at(vec2(0, 1)) - at(vec2(0, -1))) + at(vec2(1, 1)) - at(vec2(1, -1))) / (8.0 * texel);
    vec2 s = vec2(x, y) * relief * 0.1; s /= sqrt(1.0 + 0.16 * dot(s, s));   // the steepest parts ease off: they are what sparkles
    gl_FragColor = vec4(normalize(vec3(-s, 1.0)) * 0.5 + 0.5, 1.0);
    return;
  }
  vec4 f = textureLod(field, vUv, 1.0); float low = hollow() * cavity * 0.1;
  if (want == 1) { gl_FragColor = vec4(clamp(1.0 - 0.9 * max(0.0, low), 0.25, 1.0), clamp(f.z, 0.0, 1.0), 1.0, 1.0); return; }
  vec3 t = mix(shade, light, clamp(f.w - low * 0.55, 0.0, 1.0));
  if (hasColor > 0.5) {
    vec3 mine = texture2D(given, vUv).rgb, all = max(textureLod(given, vec2(0.5), 20.0).rgb, 0.02);
    t *= clamp(mine / all * 0.7, 0.0, 1.0);
  }
  gl_FragColor = vec4(t, 1.0);
}`

export const bakeDetails: BakeDetails = (r, size) => {
  const uniforms = {
    id: { value: 0 }, given: { value: null as Texture | null }, use: { value: new Vector2() },
    field: { value: null as Texture | null }, want: { value: 0 }, relief: { value: 1 }, cavity: { value: 1 }, texel: { value: 1 / size }, hasColor: { value: 0 }, shade: { value: new Vector3() }, light: { value: new Vector3() },
  }
  const pass = (fragmentShader: string) => new ShaderMaterial({ uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending })
  const draw = pass(FIELD), finish = pass(FINISH), quad = new Mesh(new PlaneGeometry(2, 2), draw), scene = new Scene(), camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false; scene.add(quad)
  const target = (n: number, half: boolean) => {
    const t = new WebGLRenderTarget(n, n, { type: half ? HalfFloatType : UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping })
    t.texture.anisotropy = half ? 1 : Math.min(4, r.capabilities.getMaxAnisotropy())
    return t
  }
  const run = (m: ShaderMaterial, to: WebGLRenderTarget) => { quad.material = m; r.setRenderTarget(to); r.render(scene, camera) }
  /* A render target's own texture can't be cloned. A plain handle on the same memory can, and each clone has a repeat of its own for free (materials.ts). */
  const keep = (t: WebGLRenderTarget) => {
    const h = new ExternalTexture((r.properties.get(t.texture) as { __webglTexture: WebGLTexture }).__webglTexture)
    h.wrapS = h.wrapT = RepeatWrapping; h.addEventListener('dispose', () => t.dispose())
    return h
  }
  const was = r.getRenderTarget(), field = target(size, true), all = {} as Record<Detail, Baked>
  for (const [name, k] of Object.entries(RECIPES) as [Detail, Recipe][]) {
    const mine = SUPPLIED[name], u = uniforms
    u.id.value = k.id; u.given.value = mine?.height ?? null; u.use.value.set(mine?.height ? 1 : 0, mine?.relief ?? 1); u.field.value = null
    run(draw, field)
    u.field.value = field.texture; u.given.value = mine?.color ?? null; u.hasColor.value = mine?.color ? 1 : 0
    u.relief.value = k.relief; u.cavity.value = k.cavity; u.shade.value.set(...k.shade); u.light.value.set(...(k.light ?? [1, 1, 1]))
    const [normal, orm, tint] = [size, size / 2, size / 2].map((n, want) => { const t = target(n, false); u.want.value = want; run(finish, t); return keep(t) })
    normal.addEventListener('dispose', () => tint.dispose())              // the contract's owner knows two maps; the third goes with the first
    const painted: Painted = { normal, orm, tint, mean: mine?.color ? 0.66 : k.mean }
    all[name] = painted
  }
  r.setRenderTarget(was); field.dispose(); draw.dispose(); finish.dispose(); quad.geometry.dispose()
  return all
}
