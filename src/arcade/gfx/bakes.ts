import {
  type DataArrayTexture, ExternalTexture, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial,
  type Texture, UnsignedByteType, Vector2, Vector3, WebGLArrayRenderTarget, WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import type { BakeDetails, Baked, Detail } from './contract'
import { FULLSCREEN_VERT } from './glsl'
import type { Premade } from './premade'

/* ============================================================
   WHAT THINGS ARE MADE OF, drawn on the graphics card once at load.
   Every surface is a tile that repeats. All of them live in two
   texture arrays, one layer each, so one mesh can be suit cloth,
   titanium and rubber at once and still be a single draw call:
     relief: rg slope, b roughness (0.5 = as given), a mask
     tint:   rgb colour variation, a occlusion
   The mask is broken-up noise that wear, dirt and dust follow. On solar
   cells it is the cell inside its grid, on charred wood the cracks.

   >>> YOUR OWN TEXTURES GO HERE <<<
   Put a loaded, seamless picture in SUPPLIED before bakeDetails() runs:
     SUPPLIED.soil = { height: moonHeight, color: moonColour }
     SUPPLIED.suit = { height: nylonHeight }
   Any surface name below works; either picture may be left out. `height`
   is grey, white = high; the relief, occlusion and cavities are worked
   out from it. `color` is an sRGB picture; only its variation is used, so
   the material's own colour still sets how bright the surface is and the
   light stays balanced.
   ============================================================ */
export type SurfaceMap = Detail | 'suit' | 'titanium' | 'gunmetal' | 'rubber' | 'cells' | 'carbon' | 'gold' | 'glass' | 'panel'
export interface Supplied { height?: Texture; color?: Texture; /** relief of `height`; 1 = as strong as the built-in one */ relief?: number }
export const SUPPLIED: Partial<Record<SurfaceMap, Supplied>> = {}

/** What materials.ts also uses. `mean` undoes the tint's average, so a surface keeps the colour it was given. */
export interface Painted extends Baked { tint: Texture; mean: number }
/** Every surface, one layer each. */
export interface Sheets {
  relief: DataArrayTexture; tint: DataArrayTexture; size: number; mean: number[]; dispose(): void
  /** Building is over: the two shaders that draw the maps are given back. A map asked for later still gets drawn; it compiles them again. */
  rest(): void
}

interface Recipe { id: number; relief: number; cavity: number; shade: [number, number, number]; light?: [number, number, number]; mean: number; spread: number }
/** relief: how steep (10 = true to the drawing); cavity: how much the hollows darken; shade: what colour the darkest hollows turn; light: the cleanest parts
    (white if left out); mean: the finished tint's average; spread: how much the slopes vary (both measured). */
export const RECIPES: Record<SurfaceMap, Recipe> = {
  soil:     { id: 0,  relief: 10, cavity: 2.6, shade: [0.40, 0.395, 0.40], light: [1, 0.985, 0.96], mean: 0.841, spread: 0.08 },
  rock:     { id: 1,  relief: 10, cavity: 2.2, shade: [0.30, 0.275, 0.26], mean: 0.705, spread: 0.15 },
  fabric:   { id: 2,  relief: 8,  cavity: 1.4, shade: [0.52, 0.51, 0.50], mean: 0.886, spread: 0.05 },
  metal:    { id: 3,  relief: 8,  cavity: 1.0, shade: [0.50, 0.47, 0.43], mean: 0.85, spread: 0.02 },
  foil:     { id: 4,  relief: 10, cavity: 1.0, shade: [0.60, 0.40, 0.26], mean: 0.948, spread: 0.2 },
  skin:     { id: 5,  relief: 9,  cavity: 1.8, shade: [0.15, 0.07, 0.14], light: [1, 0.90, 0.82], mean: 0.491, spread: 0.08 },
  bark:     { id: 6,  relief: 10, cavity: 2.4, shade: [0.10, 0.09, 0.09], mean: 0.541, spread: 0.2 },
  suit:     { id: 7,  relief: 10, cavity: 2.2, shade: [0.42, 0.40, 0.38], light: [1, 0.99, 0.97], mean: 0.847, spread: 0.1 },
  titanium: { id: 8,  relief: 8,  cavity: 0.8, shade: [0.55, 0.52, 0.50], mean: 0.877, spread: 0.02 },
  gunmetal: { id: 9,  relief: 8,  cavity: 1.0, shade: [0.45, 0.45, 0.47], mean: 0.815, spread: 0.02 },
  rubber:   { id: 10, relief: 8,  cavity: 1.4, shade: [0.45, 0.45, 0.45], mean: 0.883, spread: 0.03 },
  cells:    { id: 11, relief: 8,  cavity: 0.6, shade: [0.45, 0.50, 0.62], mean: 0.795, spread: 0.01 },
  carbon:   { id: 12, relief: 9,  cavity: 1.2, shade: [0.40, 0.40, 0.42], mean: 0.799, spread: 0.04 },
  gold:     { id: 13, relief: 8,  cavity: 1.2, shade: [0.62, 0.42, 0.24], mean: 0.859, spread: 0.02 },
  glass:    { id: 14, relief: 4,  cavity: 0.0, shade: [0.70, 0.68, 0.66], mean: 0.973, spread: 0.0 },
  panel:    { id: 15, relief: 9,  cavity: 1.8, shade: [0.34, 0.32, 0.30], mean: 0.745, spread: 0.02 },
}
const NAMES = Object.keys(RECIPES) as SurfaceMap[], DETAILS: Detail[] = ['soil', 'rock', 'fabric', 'metal', 'foil', 'skin', 'bark']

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
}
/** Thin scratches in every direction, 0 to 1; \`share\` of the cells have one. */
float scratches(vec2 uv, ivec2 n, float share, float wide, int salt) {
  vec2 p = uv * vec2(n), i = floor(p); float s = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec2 c = ivec2(i) + ivec2(x, y); vec3 r = rnd(c, n, salt); if (r.z > share) continue;
    float a = r.x * 6.2831853, len = 0.25 + 0.65 * r.y; vec2 dir = vec2(cos(a), sin(a)), q = p - (vec2(c) + 0.5), across = vec2(-dir.y, dir.x);
    q += across * 0.12 * dot(q, dir) * dot(q, dir) * (r.y - 0.5) * 4.0;       // slightly bent, as a slip of the hand is
    s = max(s, (1.0 - smoothstep(0.0, wide, abs(dot(q, across)))) * smoothstep(len, len * 0.4, abs(dot(q, dir))) * (0.4 + 0.6 * r.y));
  }
  return s;
}
/** Folds: sharp valleys between soft swellings, 0 to 1. */
float folds(vec2 uv, ivec2 n, int salt) { float a = noise(uv, n, salt) * 1.7; a = sqrt(a * a + 0.006) - 0.077; return 1.0 - pow(1.0 - min(a, 1.0), 2.2); }
/** Even odds from noise: about 0 to 1, averaging one half. */
float odds(float n) { return smoothstep(-0.55, 0.55, n); }
/** A small round head that stands proud (a screw or rivet), with its ring. */
float head(vec2 d, float r) { float l = length(d) / r; return (1.0 - smoothstep(0.75, 1.0, l)) - 0.7 * exp(-pow((l - 1.18) / 0.16, 2.0)); }
`

/* Heights are in tile widths, so a slope is a slope whatever the size. rough: 1 = as given, 0 to 2. tint: 1 clean, 0 darkest. mask: see the top. */
const FIELD = /* glsl */`
varying vec2 vUv; uniform int id, page; uniform sampler2D given; uniform vec2 use;   // use.x: a height picture was supplied, use.y: its relief
${NOISE}
void main() {
  vec2 uv = vUv; float h = 0.0, rough = 1.0, tint = 1.0;
  vec2 bend = vec2(fbm(uv, ivec2(3), 3, 71), fbm(uv, ivec2(3), 3, 83));
  float mask = odds(fbm(uv + bend * 0.03, ivec2(13), 4, 91) * 1.35);         // small patches with ragged edges
  if (id == 0) {                                                          // regolith: craters of every size, old ones worn soft, clods and grit
    vec2 w = uv + bend * 0.018;
    float drift = fbm(uv, ivec2(3), 5, 11), clod = domes(w, ivec2(34), 31), grit = noise(uv, ivec2(96), 41);
    float big = pits(w, ivec2(2), 0.75, 5), mid = pits(w, ivec2(5), 0.35, 6), small = pits(w, ivec2(13), 0.28, 7), tiny = pits(w, ivec2(33), 0.33, 8);
    h = big * 0.30 + mid * 0.60 + small * 0.75 + tiny * 0.8 + drift * 0.026 + clod * clod * 0.0026 + grit * 0.0012;
    tint = 0.72 + 0.34 * fbm(uv, ivec2(4), 5, 17) + 0.06 * clod + clamp(big * 0.8 + mid * 4.0 + small * 8.0 + tiny * 12.0, -0.16, 0.22) + 0.10 * grit; rough = 1.0;
  } else if (id == 1) {                                                   // asteroid: worn fractured stone, pitted at every size
    vec2 w = uv + bend * 0.07;
    float plane = facets(w, ivec2(3), 3), mid = facets(w + 0.13, ivec2(8), 4), lump = fbm(w, ivec2(4), 6, 21); vec3 c = cells(w + bend * 0.05, ivec2(3), 9);
    float crack = (1.0 - smoothstep(0.0, 0.035, c.y - c.x)) * smoothstep(-0.05, 0.12, noise(uv, ivec2(3), 29));
    vec2 rag = w + 0.012 * vec2(noise(uv, ivec2(17), 65), noise(uv, ivec2(17), 66));       // no crater here is a clean ring
    float where = smoothstep(-0.15, 0.25, fbm(uv, ivec2(2), 3, 67)), p1 = pits(rag, ivec2(2), 0.55, 61), p2 = pits(rag, ivec2(6), 0.30, 62) * where, p3 = pits(rag, ivec2(17), 0.28, 63), p4 = pits(rag, ivec2(43), 0.35, 64) * where;
    h = plane * 0.110 + mid * 0.034 + facets(w, ivec2(19), 68) * 0.008 + lump * 0.110 + p1 * 0.35 + p2 * 0.70 + p3 * 0.70 + p4 * 0.7 - crack * 0.020 + noise(uv, ivec2(70), 69) * 0.0012;
    tint = 0.60 + 0.80 * fbm(uv, ivec2(4), 5, 19) + 0.16 * (mid - 0.5) + clamp((p1 + p2 * 2.0 + p3 * 5.0) * 2.2, -0.25, 0.25) - 0.35 * crack; rough = 0.94 + 0.1 * mid;
  } else if (id == 2) {                                                   // plain cloth and webbing: a rounded weave, soft pulls, faint dirt
    vec2 p = uv * 24.0 + bend * 0.16, i = floor(p), f = p - i; float even = mod(i.x + i.y, 2.0) * 2.0 - 1.0;
    vec2 round_ = sqrt(max(vec2(0.0), 1.0 - pow(abs(2.0 * f - 1.0), vec2(2.4)))), lift = sin(3.1415927 * f);
    float up = round_.x * (0.62 + 0.38 * even * lift.y), across = round_.y * (0.62 - 0.38 * even * lift.x), thread = max(up, across);
    h = thread * 0.0055 + fbm(uv, ivec2(3), 3, 23) * 0.040 + folds(uv + bend * 0.1, ivec2(2, 4), 24) * 0.020;
    tint = 0.55 + 0.30 * thread + 0.30 * fbm(uv, ivec2(4), 4, 27); rough = 0.95 + 0.10 * (1.0 - thread);
  } else if (id == 3 || id == 15) {                                       // painted metal: slight waves, scuffs, scratches, grime that ran down
    float wave = fbm(uv, ivec2(3), 2, 14), peel = noise(uv, ivec2(80), 15), run = noise(uv + bend * 0.02, ivec2(22, 3), 16), scuff = odds(fbm(uv, ivec2(4, 6), 5, 18));
    float cut = max(scratches(uv, ivec2(4), 0.75, 0.012, 51), 0.8 * scratches(uv + 0.37, ivec2(9), 0.55, 0.022, 52)), haze = scratches(uv + 0.71, ivec2(21), 0.8, 0.05, 50), nick = smoothstep(0.62, 0.80, odds(noise(uv, ivec2(71), 49) * 1.3)) * scuff;
    h = wave * 0.022 + peel * 0.0006 - cut * 0.0022;
    rough = 0.58 + 0.72 * scuff + 0.25 * cut + 0.30 * haze; tint = 0.74 + 0.36 * (scuff - 0.5) + 0.26 * run + 0.22 * fbm(uv, ivec2(3), 5, 19) + 0.12 * haze + 0.08 * peel - 0.22 * nick;
    mask = max(mask, 1.05 * smoothstep(0.45, 0.65, cut));
    if (id == 15) {                                                       // the same on built-up plates: gaps between them, a row of flush screws along each
      vec2 q = uv; float row = floor(q.y * 2.0); q.x = fract(q.x + row * 0.31); vec2 plate = vec2(q.x < 0.62 ? q.x / 0.62 : (q.x - 0.62) / 0.38, fract(q.y * 2.0)), size = vec2(q.x < 0.62 ? 0.62 : 0.38, 0.5);
      vec2 d2 = min(plate, 1.0 - plate) * size; float d = min(d2.x, d2.y), gap = 1.0 - smoothstep(0.004, 0.009, d); vec3 one = rnd(ivec2(int(row) * 2 + (q.x < 0.62 ? 0 : 1), 3), ivec2(64), 77);
      vec2 along = d2.x < d2.y ? vec2(d2.x, mod(plate.y * size.y, 0.0625) - 0.03125) : vec2(mod(plate.x * size.x, 0.0633) - 0.0317, d2.y);
      vec2 off = d2.x < d2.y ? along - vec2(0.030, 0.0) : along - vec2(0.0, 0.030); float screw = head(off, 0.0105);
      h += -gap * 0.010 + smoothstep(0.009, 0.030, d) * 0.0012 + screw * 0.0016 + (one.x - 0.5) * 0.004;
      tint = tint + (one.y - 0.5) * 0.20 - 0.55 * gap - 0.16 * smoothstep(0.05, 0.0, d) * scuff - 0.25 * max(0.0, -screw); rough += (one.z - 0.5) * 0.30 + gap; mask = max(mask, 0.86 * step(0.6, screw));
    }
  } else if (id == 4) {                                                   // multilayer foil: a film crumpled and smoothed out again: sharp creases round flat facets, with soft billows
    vec2 w = uv + bend * 0.09; vec3 c = cells(w, ivec2(4), 23), e = cells(w + bend * 0.05 + 0.31, ivec2(9), 24), g = cells(w + 0.17, ivec2(21), 25);
    vec3 t1 = rnd(ivec2(int(c.z * 4096.0), 1), ivec2(8192), 26), t2 = rnd(ivec2(int(e.z * 4096.0), 2), ivec2(8192), 27);
    float a = facets(w, ivec2(4), 28), b = facets(w + 0.31, ivec2(10), 29), s = facets(w + 0.17, ivec2(25), 30);
    h = a * 0.085 + b * 0.040 + s * 0.011 + 0.020 * smoothstep(0.0, 0.5, c.y - c.x) + 0.007 * smoothstep(0.0, 0.35, e.y - e.x) + 0.0015 * g.x + noise(uv, ivec2(2), 22) * 0.03;
    rough = 0.80 + 0.35 * b + 0.12 * t2.x; tint = 0.70 + 0.22 * a + 0.14 * t1.x + 0.10 * t2.y; mask = smoothstep(0.10, 0.0, c.y - c.x);
  } else if (id == 5) {                                                   // alien hide: pigment spots, papillae, fine wrinkles under a wet film
    vec2 w = uv + bend * 0.05; float wart = domes(w, ivec2(8), 33), bead = domes(w, ivec2(23), 34), line = folds(w, ivec2(9, 13), 35); vec3 c = cells(w + bend * 0.06, ivec2(6), 36), k = cells(w, ivec2(17), 37);
    wart = smoothstep(0.45, 1.05, wart);
    h = wart * 0.010 + bead * 0.0036 + line * 0.0060 + fbm(uv, ivec2(3), 3, 38) * 0.032;
    float spot = 1.0 - smoothstep(0.16 + 0.22 * c.z, 0.34 + 0.24 * c.z, c.x), fleck = 1.0 - smoothstep(0.10, 0.30, k.x);
    tint = 0.66 + 0.75 * fbm(uv, ivec2(3), 5, 39) - 0.60 * spot * odds(noise(uv, ivec2(2), 40) + 0.3) - 0.26 * fleck + 0.12 * wart; rough = 0.62 + 0.55 * odds(fbm(uv, ivec2(5), 4, 42)) + 0.15 * line; mask = spot;
  } else if (id == 6) {                                                   // charred wood: the grain split into scorched blocks, cracks between, ash on top
    vec2 w = uv + vec2(bend.x * 0.05, bend.y * 0.03); vec3 c = cells(w, ivec2(8, 5), 43), e = cells(w + bend * 0.03, ivec2(19, 11), 48); float gap = c.y - c.x, fine = e.y - e.x, block = smoothstep(0.03, 0.30, gap), chip = smoothstep(0.0, 0.22, fine);
    float strand = noise(w, ivec2(44, 3), 44) + 0.6 * noise(w, ivec2(90, 6), 45);
    h = block * (0.032 + 0.022 * c.z) + chip * 0.007 * block + strand * 0.0042 * block;
    tint = 0.20 + 0.32 * block + 0.16 * c.z + 0.14 * strand + 0.55 * smoothstep(0.15, 0.55, fbm(uv, ivec2(4), 5, 46)) * block; rough = 0.75 + 0.35 * c.z; mask = (1.0 - smoothstep(0.02, 0.17, gap)) * odds(noise(uv, ivec2(3), 47) + 0.15);
  } else if (id == 7) {                                                   // pressure suit: woven nylon that bulges between tight creases, a taped double-stitched seam round it
    float seam = abs(uv.y - 0.5), near = exp(-pow(seam / 0.085, 2.0)); vec2 w = uv + bend * vec2(0.10, 0.07);
    float a = folds(w, ivec2(2, 3), 53), b = folds(w + bend * 0.08, ivec2(3, 7), 54), c = folds(w, ivec2(7, 5), 55), pull = noise(uv, ivec2(22, 3), 56);
    vec2 p = uv * 56.0, i = floor(p), f = p - i; float even = mod(i.x + i.y, 2.0), thread = mix(sin(3.1415927 * f.x), sin(3.1415927 * f.y), even);
    float tape = 1.0 - smoothstep(0.036, 0.042, seam), sew = smoothstep(0.0055, 0.003, abs(seam - 0.026)) * smoothstep(0.42, 0.30, abs(fract(uv.x * 26.0) - 0.5));
    float live = smoothstep(-0.30, 0.25, fbm(uv, ivec2(3), 2, 59)), cloth = a * mix(0.012, 0.040, live) + b * 0.014 * smoothstep(0.15, 0.6, a) * (1.0 - 0.6 * live) + c * 0.005 + fbm(uv, ivec2(3), 3, 57) * 0.045;
    h = cloth * (1.0 - 0.72 * near) + near * pull * 0.0085 + tape * 0.0040 + sew * 0.0036 - 0.004 * exp(-pow((seam - 0.042) / 0.004, 2.0)) + thread * 0.0013;
    tint = 0.68 + 0.14 * thread + 0.14 * a + 0.34 * fbm(uv, ivec2(4), 5, 58) - 0.16 * (1.0 - b) - 0.10 * near * odds(pull) - 0.25 * exp(-pow((seam - 0.042) / 0.005, 2.0)) - 0.30 * sew; rough = 0.95 + 0.1 * (1.0 - thread) - 0.08 * tape;
  } else if (id == 8) {                                                   // brushed titanium: a grain along u, handled and heat-stained
    float grain = noise(uv, ivec2(3, 88), 65) + 0.7 * noise(uv, ivec2(5, 127), 66) + 0.5 * noise(uv, ivec2(2, 41), 67), hand = odds(fbm(uv + bend * 0.05, ivec2(4), 5, 68)), cut = scratches(uv, ivec2(6), 0.5, 0.014, 69);
    h = grain * 0.0017 + fbm(uv, ivec2(3), 2, 70) * 0.016 - cut * 0.0018; rough = 0.72 + 0.50 * hand + 0.10 * grain; tint = 0.74 + 0.10 * grain + 0.30 * (hand - 0.5) - 0.1 * cut;
  } else if (id == 9) {                                                   // gunmetal: phosphate grain, oil stains, polished where hands and slings rub
    float grain = noise(uv, ivec2(110), 72) + 0.6 * noise(uv, ivec2(60), 73), oil = odds(fbm(uv + bend * 0.06, ivec2(4), 5, 74)), cut = max(scratches(uv, ivec2(6), 0.55, 0.012, 75), 0.6 * scratches(uv + 0.2, ivec2(14), 0.4, 0.024, 76));
    h = grain * 0.0010 + fbm(uv, ivec2(3), 2, 78) * 0.014 - cut * 0.0020; rough = 0.62 + 0.70 * oil + 0.08 * grain - 0.2 * cut; tint = 0.66 + 0.40 * (oil - 0.5) + 0.10 * grain + 0.35 * cut; mask = max(mask, 0.9 * cut * step(0.6, cut));
  } else if (id == 10) {                                                  // rubber: moulded pebble grain, chalky scuffs
    float grain = domes(uv, ivec2(44), 101), chalk = odds(fbm(uv + bend * 0.08, ivec2(4, 6), 5, 102)), cut = scratches(uv, ivec2(7), 0.5, 0.03, 103);
    h = grain * 0.0030 + fbm(uv, ivec2(3), 3, 104) * 0.022 - cut * 0.003; rough = 0.80 + 0.30 * chalk; tint = 0.52 + 0.42 * chalk + 0.10 * grain + 0.2 * cut;
  } else if (id == 11) {                                                  // solar cells: clipped corners in a silver grid, hair-thin fingers, each cell its own shade
    vec2 p = uv * 4.0, i = floor(p), f = p - i, d2 = min(f, 1.0 - f); vec3 one = rnd(ivec2(i), ivec2(4), 111); float d = min(min(d2.x, d2.y), (d2.x + d2.y - 0.11) * 0.7071), cell = smoothstep(0.020, 0.032, d);
    float bus = smoothstep(0.020, 0.012, abs(abs(f.x - 0.5) - 0.20)), finger = smoothstep(0.12, 0.05, abs(fract(f.y * 14.0) - 0.5) * 2.0 - 0.0);
    h = cell * 0.0020 + (one.x - 0.5) * (f.x - 0.5) * 0.020 * cell + (one.y - 0.5) * (f.y - 0.5) * 0.020 * cell; tint = 0.62 + 0.55 * (one.z - 0.5) + 0.25 * fbm(uv, ivec2(5), 4, 112) + 0.10 * finger;
    rough = 0.8 + 0.5 * odds(fbm(uv, ivec2(4), 4, 113)); mask = cell * (1.0 - 0.75 * bus) * (1.0 - 0.10 * finger);
  } else if (id == 12) {                                                  // carbon: two by two twill under resin; each tow leans its own way, which is what glints
    vec2 p = uv * 16.0, i = floor(p), f = p - i; float over = step(mod(i.x + i.y, 4.0), 1.5), hump = over > 0.5 ? sin(3.1415927 * f.x) : sin(3.1415927 * f.y), run = over > 0.5 ? (mod(i.x + i.y, 4.0) + f.y) : (mod(i.x + i.y, 4.0) - 2.0 + f.x);
    float strand = noise(uv, over > 0.5 ? ivec2(120, 8) : ivec2(8, 120), 121);
    h = hump * 0.0062 + strand * 0.0010 + sin(1.5707963 * run) * 0.004; tint = 0.35 + 0.35 * over + 0.22 * hump + 0.15 * strand + 0.12 * fbm(uv, ivec2(3), 4, 122); rough = 0.80 + 0.40 * odds(fbm(uv, ivec2(4), 4, 123));
  } else if (id == 13) {                                                  // struck gold: slight waves from the die, a haze of hairlines, tarnish in the hollows
    float cut = max(scratches(uv, ivec2(9), 0.7, 0.012, 131), 0.8 * scratches(uv + 0.41, ivec2(17), 0.7, 0.02, 132)), worn = odds(fbm(uv + bend * 0.05, ivec2(4), 5, 133));
    h = fbm(uv, ivec2(5), 3, 134) * 0.017 - cut * 0.0018 + noise(uv, ivec2(70), 135) * 0.0004; rough = 0.62 + 0.80 * worn + 0.45 * cut; tint = 0.74 + 0.46 * (worn - 0.5) - 0.10 * cut;
  } else {                                                                // coated glass: nothing but wiped smudges, dust and hairlines
    float wipe = odds(fbm(uv + bend * 0.1, ivec2(3, 7), 5, 141)), cut = max(scratches(uv, ivec2(5), 0.5, 0.008, 142), 0.6 * scratches(uv + 0.3, ivec2(12), 0.4, 0.014, 143));
    h = -cut * 0.0010; rough = 0.55 + 0.90 * wipe * wipe + 0.8 * cut; tint = 0.95 - 0.25 * wipe * wipe * odds(noise(uv, ivec2(3), 144)); mask = odds(noise(uv, ivec2(60), 145)) * wipe;
  }
  if (use.x > 0.5) { h = texture2D(given, uv).r * 0.12 * use.y; tint = 1.0; }
  if (page == 1) { gl_FragColor = vec4(clamp(mask, 0.0, 1.0)); return; }
  // half floats are too coarse for smooth slopes, so the height is stored as a rough part and what is left of it
  float coarse = floor(h * 256.0) / 256.0;
  gl_FragColor = vec4(coarse, h - coarse, rough, tint);
}`

const FINISH = /* glsl */`
varying vec2 vUv; uniform sampler2D field, second, given; uniform int want; uniform float relief, cavity, texel, less, hasColor; uniform vec3 shade, light;
float at(vec2 d) { vec2 h = textureLod(field, vUv + d * texel, 0.0).xy; return h.x + h.y; }
float hollow() {                                                          // how far below its surroundings, near and wide. less: smaller maps have fewer steps
  vec2 a = textureLod(field, vUv, 1.0 - less).xy, b = textureLod(field, vUv, 3.0 - less).xy, c = textureLod(field, vUv, 4.5 - less).xy, d = textureLod(field, vUv, 6.0 - less).xy; float h = a.x + a.y;
  return (b.x + b.y - h) * 26.0 + (c.x + c.y - h) * 13.0 + (d.x + d.y - h) * 6.0;
}
void main() {
  vec4 f = textureLod(field, vUv, 0.0); float low = hollow() * cavity * 0.1, open = clamp(1.0 - 0.9 * max(0.0, low), 0.25, 1.0);
  if (want == 0 || want == 3) {
    float x = (at(vec2(1, -1)) - at(vec2(-1, -1)) + 2.0 * (at(vec2(1, 0)) - at(vec2(-1, 0))) + at(vec2(1, 1)) - at(vec2(-1, 1))) / (8.0 * texel);
    float y = (at(vec2(-1, 1)) - at(vec2(-1, -1)) + 2.0 * (at(vec2(0, 1)) - at(vec2(0, -1))) + at(vec2(1, 1)) - at(vec2(1, -1))) / (8.0 * texel);
    vec2 s = vec2(x, y) * relief * 0.1; s /= sqrt(1.0 + 0.16 * dot(s, s));   // the steepest parts ease off: they are what sparkles
    vec3 n = normalize(vec3(-s, 1.0)) * 0.5 + 0.5;
    gl_FragColor = want == 0 ? vec4(n, 1.0) : vec4(n.xy, clamp(f.z * 0.5, 0.0, 1.0), textureLod(second, vUv, 0.0).r);
    return;
  }
  if (want == 1) { gl_FragColor = vec4(open, clamp(f.z, 0.0, 1.0), 1.0, 1.0); return; }
  vec3 t = mix(shade, light, clamp(f.w - low * 0.55, 0.0, 1.0));
  if (hasColor > 0.5) {
    vec3 mine = texture2D(given, vUv).rgb, all = max(textureLod(given, vec2(0.5), 20.0).rgb, 0.02);
    t *= clamp(mine / all * 0.7, 0.0, 1.0);
  }
  gl_FragColor = vec4(t, open);
}`

/** Layers are drawn smaller than `size`: at eight units a tile, 256 already gives a phone five times what it can show. */
const LAYER_SIZE = 256
const SHEETS = new WeakMap<object, Sheets>()
/** The texture arrays that belong to what bakeDetails() returned. */
export const sheetsOf = (details: object): Sheets => { const s = SHEETS.get(details); if (!s) throw new Error('these details did not come from bakeDetails()'); return s }

const brush = (fragmentShader: string, uniforms: ShaderMaterial['uniforms'] = {}) => new ShaderMaterial({ uniforms, vertexShader: FULLSCREEN_VERT, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending })
/** The two shaders that draw every map, for handing to the graphics card before bakeDetails() needs them (compile.ts: handOver). Keep them until
    the last map has been drawn (Sheets.rest), then throw them away. */
export const detailShaders = (): ShaderMaterial[] => [brush(FIELD), brush(FINISH)]
/** True where the arrays come from pictures (premade.ts): then nothing needs detailShaders() unless a single old detail's picture is missing. */
export const detailsPremade = (maps: Premade, size: number, layer = LAYER_SIZE) => { const n = Math.min(size, layer); return maps.has('surface/relief', n, n) && maps.has('surface/tint', n, n) }

/** Draws every surface at once into the arrays. The separate textures of the old details are drawn when something first asks for one (while building, never
    in a run), so what no one uses takes no memory. */
/** `layer`: how large a layer of the two arrays is, where a game wants them smaller than LAYER_SIZE (Moonshot below High: 128). Two arrays of sixteen
    layers are 10.7 MB at 256 and 2.7 MB at 128; a tile is eight to sixteen units, which is 27 to 80 px of the picture below High, so 128 still
    gives every pixel more than one texel. */
export const bakeDetails = (r: WebGLRenderer, size: 256 | 512, maps?: Premade, layer = LAYER_SIZE): ReturnType<BakeDetails> => {
  const uniforms = {
    id: { value: 0 }, page: { value: 0 }, given: { value: null as Texture | null }, use: { value: new Vector2() }, second: { value: null as Texture | null }, less: { value: 0 },
    field: { value: null as Texture | null }, want: { value: 0 }, relief: { value: 1 }, cavity: { value: 1 }, texel: { value: 1 / size }, hasColor: { value: 0 }, shade: { value: new Vector3() }, light: { value: new Vector3() },
  }, u = uniforms
  const pass = (fragmentShader: string) => brush(fragmentShader, uniforms)
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const look = (half: boolean) => ({ type: half ? HalfFloatType : UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, anisotropy: half ? 1 : Math.min(4, r.capabilities.getMaxAnisotropy()) } as const)

  /* The two shaders are compiled once and kept while the game is being built: every part that asks for a map of its own starts a new session,
     and compiling them again each time held the start up for seconds. rest() gives them back. */
  let kept: { draw: ShaderMaterial; finish: ShaderMaterial } | null = null, resting = false
  const rest = () => { resting = true; kept?.draw.dispose(); kept?.finish.dispose(); kept = null }

  /** Get everything ready, draw, put everything back. */
  const session = (n: number, fn: (draw: (name: SurfaceMap) => void, out: (want: number, to: WebGLRenderTarget, layer?: number) => void) => void) => {
    const { draw, finish } = kept ??= { draw: pass(FIELD), finish: pass(FINISH) }
    const field = new WebGLRenderTarget(n, n, look(true)), second = new WebGLRenderTarget(n, n, look(true)), quad = new Mesh(new PlaneGeometry(2, 2), draw), scene = new Scene(), was = r.getRenderTarget()
    quad.frustumCulled = false; scene.add(quad); u.texel.value = 1 / n; u.less.value = Math.log2(512 / n)
    const run = (m: ShaderMaterial, to: WebGLRenderTarget, layer = 0) => { quad.material = m; r.setRenderTarget(to, layer); r.render(scene, camera) }
    fn(name => {
      const k = RECIPES[name], mine = SUPPLIED[name]
      u.id.value = k.id; u.given.value = mine?.height ?? null; u.use.value.set(mine?.height ? 1 : 0, mine?.relief ?? 1); u.field.value = u.second.value = null
      u.page.value = 0; run(draw, field); u.page.value = 1; run(draw, second)
      u.field.value = field.texture; u.second.value = second.texture; u.given.value = mine?.color ?? null; u.hasColor.value = mine?.color ? 1 : 0
      u.relief.value = k.relief; u.cavity.value = k.cavity; u.shade.value.set(...k.shade); u.light.value.set(...(k.light ?? [1, 1, 1]))
    }, (want, to, layer) => { u.want.value = want; run(finish, to, layer) })
    r.setRenderTarget(was); field.dispose(); second.dispose(); quad.geometry.dispose()
    u.field.value = u.second.value = u.given.value = null                 // the kept shaders must not hold on to what has just been thrown away
    if (resting) rest()
  }
  const meanOf = (name: SurfaceMap) => (SUPPLIED[name]?.color ? 0.66 : RECIPES[name].mean)

  /* ---- the arrays ---- */
  const n = Math.min(size, layer), relief = new WebGLArrayRenderTarget(n, n, NAMES.length, look(false)), tint = new WebGLArrayRenderTarget(n, n, NAMES.length, look(false))
  relief.texture.mipmapsAutoUpdate = tint.texture.mipmapsAutoUpdate = false   // once, with the last layer, not after every one
  const last = () => { relief.texture.mipmapsAutoUpdate = tint.texture.mipmapsAutoUpdate = true }
  // made beforehand (premade.ts): copied in, and the two shaders are never made
  if (maps?.has('surface/relief', n, n) && maps.has('surface/tint', n, n)) NAMES.forEach((name, i) => {
    if (i === NAMES.length - 1) last()
    maps.put(r, 'surface/relief', relief, RECIPES[name].id); maps.put(r, 'surface/tint', tint, RECIPES[name].id)
  })
  else session(n, (draw, out) => NAMES.forEach((name, i) => {
    if (i === NAMES.length - 1) last()
    draw(name); out(3, relief, RECIPES[name].id); out(2, tint, RECIPES[name].id)
    maps?.drew(r, 'surface/relief', relief, RECIPES[name].id); maps?.drew(r, 'surface/tint', tint, RECIPES[name].id)
  }))

  /* ---- the old details, one by one, on demand ---- */
  /* A render target's own texture can't be cloned. A plain handle on the same memory can, and each clone has a repeat of its own for free (materials.ts). */
  const keep = (t: WebGLRenderTarget) => {
    const h = new ExternalTexture((r.properties.get(t.texture) as { __webglTexture: WebGLTexture }).__webglTexture)
    h.wrapS = h.wrapT = RepeatWrapping; h.addEventListener('dispose', () => t.dispose())
    return h
  }
  const all = {} as Record<Detail, Baked>
  const make = (name: Detail): Painted => {
    let made!: Painted
    const sizes = [size, size / 2, size / 2], called = ['normal', 'orm', 'tint'].map(w => `detail/${name}/${w}`)
    const finish = (sheets: WebGLRenderTarget[]) => {
      const [normal, orm, tinted] = sheets.map(keep)
      normal.addEventListener('dispose', () => tinted.dispose())           // the contract's owner knows two maps; the third goes with the first
      made = { normal, orm, tint: tinted, mean: meanOf(name) }
    }
    if (maps && sizes.every((m, i) => maps.has(called[i], m, m))) finish(sizes.map((m, i) => { const t = new WebGLRenderTarget(m, m, look(false)); maps.put(r, called[i], t); return t }))
    else session(size, (draw, out) => {
      draw(name)
      finish(sizes.map((m, want) => { const t = new WebGLRenderTarget(m, m, look(false)); out(want, t); maps?.drew(r, called[want], t); return t }))
    })
    return made
  }
  // hidden until it exists, so that going through all of them to throw them away does not draw them first
  for (const name of DETAILS) Object.defineProperty(all, name, { configurable: true, enumerable: false, get() { const value = make(name); Object.defineProperty(all, name, { value, enumerable: true }); return value } })
  SHEETS.set(all, { relief: relief.texture as DataArrayTexture, tint: tint.texture as DataArrayTexture, size: n, mean: NAMES.map(meanOf), rest, dispose() { rest(); relief.dispose(); tint.dispose() } })
  return all
}
