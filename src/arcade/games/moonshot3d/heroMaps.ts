import {
  type Camera, Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, ShaderMaterial, type Texture, UnsignedByteType, WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import { type BrandArt, noMark } from '../../gfx/brand'
import type { Premade } from '../../gfx/premade'
import { ISLAND, type Rect, ROUND, SPAN, VISOR } from './heroBody'

/* ============================================================
   THE SUIT'S SURFACE, painted on the graphics card: cloth with folds,
   seams and stitches, webbing, dust, wear, the pack's panels, and the
   helmet's shell. One suit is kept at a time and painted again when the
   player picks another, which only happens between runs.
   Each picture: colour (square root) + how closed in, and slope x, y +
   roughness + metal.
   The shoulder patch carries COZMC's pixel infinity, taken from the
   icon's own picture (gfx/brand.ts): black cloth, the mark stitched on
   it in its own green on every suit. Give createMaps() the game's
   BrandArt, with the icon already there, or the patch stays plain black.
   ============================================================ */

export interface Paint { kind: number; cloth: string; accent: string; trim: string; metal: string; shell: string; dust: number; wear: number }

const rect = (r: Rect) => `vec4(${r.map(v => v.toFixed(4)).join(', ')})`
const COMMON = /* glsl */`
varying vec2 vUv;
uniform float kind, pass, dust, wear, markLod;
uniform vec3 cloth, accent, trim, metalic, shellc;
uniform sampler2D mark;
const float PI = 3.14159265;
float h1(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h3(vec3 p) { return vec3(h1(p), h1(p + 17.3), h1(p + 41.7)); }
float noise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h1(i), h1(i + vec3(1,0,0)), f.x), mix(h1(i + vec3(0,1,0)), h1(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h1(i + vec3(0,0,1)), h1(i + vec3(1,0,1)), f.x), mix(h1(i + vec3(0,1,1)), h1(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return noise(p) * 0.5 + noise(p * 2.03 + 7.0) * 0.26 + noise(p * 4.1 + 3.0) * 0.14 + noise(p * 8.3) * 0.08; }
float groove(float x, float w) { return 1.0 - smoothstep(w * 0.3, w, abs(x)); }
float band(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1.0 - smoothstep(b - soft, b + soft, x)); }
float plate(vec2 p, vec2 half_, float r) { vec2 q = abs(p) - half_ + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
/** Nearest, second nearest, and a number of the nearest: creased foil, cracked ice. */
vec3 cells(vec3 p) {
  vec3 i = floor(p), best = vec3(9.0, 9.0, 0.0);
  for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = i + vec3(x, y, z), r = h3(g); float d = distance(g + 0.1 + 0.8 * r, p); if (d < best.x) best = vec3(d, best.x, h1(g + 5.0)); else if (d < best.y) best.y = d; }
  return best;
}
/** COZMC's infinity mark: distance to its line. */
float loop(vec2 p, float size) { p /= size; float best = 9.0; for (int i = 0; i < 40; i++) { float t = float(i) / 40.0 * 2.0 * PI, k = 1.0 / (1.0 + sin(t) * sin(t)); best = min(best, distance(p, vec2(cos(t), sin(t) * cos(t) * 1.15) * k)); } return best * size; }
struct Skin { float h, rough, metal, ao; vec3 col; };
`

/* What the cloth does. p: a point on the limb in game units, y along it, round: -PI to PI, 0 = front; strain: 0 flat to 1 at a joint. */
const CLOTH = /* glsl */`
float folds(vec3 p, float round, float strain) {
  float warp = noise(p * 0.55 + 3.0) * 2.6 + sin(round * 1.0 + p.y * 0.5) * 0.35;
  float a = noise(vec3(p.x * 0.42, p.y * 1.15 + warp, p.z * 0.42)), b = noise(vec3(p.x * 0.8, p.y * 2.3 + warp * 1.6 + 9.0, p.z * 0.8));
  float big = pow(1.0 - abs(2.0 * a - 1.0), 2.4), small = pow(1.0 - abs(2.0 * b - 1.0), 2.8);
  float slack = 0.25 + 0.75 * noise(p * 0.5 + 21.0);
  return big * (0.17 + 0.20 * strain) * slack + small * (0.055 + 0.09 * strain) * slack + (noise(p * 0.9) - 0.5) * 0.12;
}
/** A line of stitches either side of a seam at x = 0, running along y. */
void seam(float x, float y, inout Skin s) {
  float line = groove(x, 0.07), st = (1.0 - smoothstep(0.018, 0.045, abs(abs(x) - 0.16))) * smoothstep(0.25, 0.4, abs(fract(y * 2.6) - 0.5));
  s.h += 0.05 * smoothstep(0.34, 0.12, abs(x)) - line * 0.10 + st * 0.03; s.ao *= 1.0 - line * 0.55; s.col *= 1.0 - st * 0.22;
}
void webbing(float d, float along, inout Skin s) {                       // d < 0 inside
  float in_ = smoothstep(0.03, -0.03, d); s.h = mix(s.h, s.h * 0.3 + 0.16 + 0.012 * sin(along * 40.0), in_); s.ao *= 1.0 - 0.5 * smoothstep(0.22, 0.0, d) * (1.0 - in_);
  s.col = mix(s.col, trim * (0.85 + 0.15 * sin(along * 40.0)), in_); s.rough = mix(s.rough, 0.85, in_); s.metal *= 1.0 - in_;
}
/** Rime: lumpy, streaked, clear in places and white in others, with a few long cracks. */
void ice(vec3 p, float grown, inout Skin s) {
  vec3 w = p + 1.4 * vec3(noise(p * 0.8), noise(p * 0.8 + 9.0), noise(p * 0.8 + 19.0)); float lump = fbm(w * 1.5), frost = smoothstep(0.40, 0.62, fbm(w * vec3(2.6, 1.1, 2.6) + 3.0)), needle = noise(w * vec3(9.0, 2.2, 9.0));
  vec3 c = cells(w * 0.55 + 7.0); float crack = (1.0 - smoothstep(0.008, 0.035, c.y - c.x)) * smoothstep(0.35, 0.55, noise(p * 0.7 + 40.0));
  s.h += grown * (0.10 + 0.20 * lump + 0.02 * needle * frost) - crack * grown * 0.06; s.col = mix(s.col, mix(vec3(0.34, 0.55, 0.67), vec3(0.80, 0.90, 0.96), frost * (0.8 + 0.2 * needle)), grown * 0.92); s.col = mix(s.col, vec3(0.85, 0.95, 1.0), crack * grown * 0.5);
  s.rough = mix(s.rough, mix(0.24, 0.72, frost), grown); s.metal *= 1.0 - grown; s.ao *= 1.0 - 0.3 * grown * smoothstep(0.45, 0.25, lump);
}
Skin fabric(vec3 p, float round, float strain) {
  Skin s; s.metal = 0.0; s.ao = 1.0; s.rough = 0.86; s.col = cloth;
  float f = folds(p, round, strain); s.h = f;
  float n = fbm(p * 0.9 + 4.0);
  if (kind > 3.5 && kind < 4.5) {                                         // STAR: gold film over quilting, all small creases
    vec3 a = cells(p * 1.15 + 3.0), b = cells(p * 2.7); s.h = f * 0.75 + (a.y - a.x) * 0.10 * (a.z + 0.3) + (b.y - b.x) * 0.045;
    s.metal = 1.0; s.rough = 0.24 + 0.20 * b.z + 0.10 * n; s.col = cloth * mix(vec3(0.80, 0.66, 0.52), vec3(1.08), a.z * 0.6 + b.z * 0.4); s.ao = mix(0.62, 1.0, smoothstep(0.0, 0.16, a.y - a.x));
    return s;
  }
  s.col *= 0.84 + 0.30 * n; s.col *= mix(0.80, 1.06, smoothstep(0.02, 0.30, f)); s.ao = mix(0.72, 1.0, smoothstep(0.0, 0.16, f)); s.rough += (n - 0.5) * 0.16;
  s.h += (noise(p * vec3(9.0)) - 0.5) * 0.010;
  if (kind > 0.5 && kind < 1.5) {                                         // COMET: ice that has grown over the cloth and cracked
    float grown = smoothstep(0.42, 0.58, fbm(p * 0.55 + 11.0) + 0.10 * strain); ice(p, grown, s);
  } else if (kind > 1.5 && kind < 2.5) { float scuff = smoothstep(0.55, 0.75, noise(p * 2.4)); s.col *= 1.0 - scuff * 0.28; s.h -= scuff * 0.015; }
  return s;
}
/** Grey dust: more towards the feet, in the folds and in patches. */
void dusty(vec3 p, float low, inout Skin s) {
  float d = clamp(dust * (0.35 + 1.1 * low) * smoothstep(0.30, 0.62, fbm(p * 1.3 + 31.0) + low * 0.22) + dust * 0.35 * low, 0.0, 0.92);
  s.col = mix(s.col, vec3(0.225, 0.222, 0.220) * (0.8 + 0.4 * noise(p * 6.0)), d); s.rough = mix(s.rough, 0.96, d); s.metal *= 1.0 - d; s.h += d * 0.012 * noise(p * 11.0);
}
`

/** The part of the icon's picture (192 square) that holds the mark: left, top, right, bottom. Its faint wisps lie outside, in the corners. */
const CROP = [22, 56, 170, 132] as const
/** How wide and tall the mark is on the patch, in the suit's units (the patch is 1.7 by 1.4). */
const PATCH = [1.40, 1.40 * (132 - 56) / (170 - 22)] as const
const SUIT = /* glsl */`${COMMON}${CLOTH}
bool on(vec2 uv, vec4 r, out vec2 at) { at = (uv - r.xy) / (r.zw - r.xy); vec2 pad = vec2(0.0035) / (r.zw - r.xy); return all(greaterThan(at, -pad)) && all(lessThan(at, 1.0 + pad)); }
void stripe(float y, float a, float b, inout Skin s) { float k = band(y, a, b, 0.03), e = groove(y - a, 0.06) + groove(y - b, 0.06); s.col = mix(s.col, accent * (0.82 + 0.3 * s.ao * s.ao), k * 0.95); s.metal *= 1.0 - k; s.rough = mix(s.rough, 0.7, k); s.h += k * 0.02 - e * 0.02; }
Skin suit(vec2 uv) {
  Skin s; vec2 at; vec3 p; s.h = 0.0; s.rough = 0.8; s.metal = 0.0; s.ao = 1.0; s.col = vec3(0.2);
  if (on(uv, ${rect(ISLAND.torso)}, at)) {
    float round = at.x * 2.0 * PI, y = mix(${SPAN.torso[1].toFixed(2)}, ${SPAN.torso[0].toFixed(2)}, at.y); p = vec3(sin(round) * 3.9, y, cos(round) * 3.0); if (round > PI) round -= 2.0 * PI;
    s = fabric(p, round, 0.25 + 0.75 * smoothstep(-10.8, -12.0, y));
    seam(abs(p.x) - 3.2 - 0.25 * sin(y * 0.6), y, s);                     // side panels
    if (y > -10.9) { webbing(abs(abs(p.x) - 2.55 + 0.10 * (y + 7.0)) - 0.42, y, s); if (abs(y + 10.3) < 0.6) webbing(abs(y + 10.3) - 0.26, p.x, s); }
    else { webbing(abs(y + 12.35 + 0.12 * cos(round)) - 0.28, p.x * 1.0, s); seam(abs(p.x) - 0.02, y, s);
      float b = length(vec2(abs(p.x) - 1.1, y + 12.4)) * step(0.0, p.z) + 9.0 * step(p.z, 0.0), k = smoothstep(0.36, 0.30, b); s.col = mix(s.col, metalic, k); s.metal = mix(s.metal, 1.0, k); s.rough = mix(s.rough, 0.35, k); s.h += k * 0.06; }
    dusty(p, smoothstep(-10.0, -15.5, y) * 0.6, s);
  } else if (on(uv, ${rect(ISLAND.arm)}, at)) {
    float round = at.x * 2.0 * PI, y = mix(${SPAN.arm[1].toFixed(2)}, ${SPAN.arm[0].toFixed(2)}, at.y); p = vec3(sin(round) * 1.6 + 20.0, y, cos(round) * 1.6); if (round > PI) round -= 2.0 * PI;
    float bend = exp(-pow((y + 5.2) / 1.5, 2.0)); s = fabric(p, round, 0.2 + 0.8 * bend);
    float pleat = abs(sin(y * 4.6 + 0.5 * sin(round * 2.0) + 1.2 * noise(p * 0.8))); s.h += bend * 0.20 * pleat; s.ao *= 1.0 - bend * 0.42 * (1.0 - smoothstep(0.0, 0.5, pleat));
    seam(abs(abs(round) - 1.9) * 1.6 - 0.02, y, s);
    stripe(y, -1.55, -0.85, s);
    vec2 q = vec2(round * 1.9 - 2.6, y - 0.15); float d = plate(q, vec2(0.85, 0.7), 0.16);   // a patch on the shoulder: black cloth, COZMC's pixel infinity stitched on it
    float k = smoothstep(0.03, -0.03, d); s.h += k * 0.04; s.ao *= 1.0 - 0.4 * groove(d, 0.08); s.metal *= 1.0 - k; s.rough = mix(s.rough, 0.82, k);
    // the middle of the icon's picture, where the mark is (${CROP.join(', ')} of 192), upright and as wide as the patch allows; its black field becomes the patch's own margin
    vec2 m = vec2(q.x / ${PATCH[0].toFixed(2)}, q.y / ${PATCH[1].toFixed(2)}); float in_ = step(abs(m.x), 0.5) * step(abs(m.y), 0.5);
    vec3 thread = textureLod(mark, (vec2(${CROP[0]}.0, ${CROP[1]}.0) + vec2(m.x + 0.5, 0.5 - m.y) * vec2(${CROP[2] - CROP[0]}.0, ${CROP[3] - CROP[1]}.0)) / 192.0, markLod).rgb * in_;
    s.col = mix(s.col, vec3(0.012, 0.012, 0.014) * (1.0 - in_ * step(0.02, thread.g)) + thread, k); s.h += k * 0.03 * smoothstep(0.05, 0.4, thread.g) + k * 0.02 * smoothstep(0.10, 0.04, abs(d + 0.07));      // the thread stands a little proud; a rolled edge
    if (y < -7.9) webbing(abs(y + 8.35) - 0.22, round * 1.4, s);
    dusty(p, 0.35 + 0.45 * smoothstep(-6.0, -9.0, y), s);
  } else if (on(uv, ${rect(ISLAND.leg)}, at)) {
    float round = at.x * 2.0 * PI, y = mix(${SPAN.leg[1].toFixed(2)}, ${SPAN.leg[0].toFixed(2)}, at.y); p = vec3(sin(round) * 2.0 + 40.0, y, cos(round) * 2.0); if (round > PI) round -= 2.0 * PI;
    float bend = exp(-pow((y + 5.7) / 1.7, 2.0)); s = fabric(p, round, 0.25 + 0.75 * bend);
    float back = smoothstep(0.2, -0.6, cos(round)), pleat = abs(sin(y * 4.0 + 1.3 * noise(p * 0.8) + 0.4 * sin(round * 2.0))); s.h += bend * 0.22 * pleat * (0.35 + 0.65 * back); s.ao *= 1.0 - bend * 0.42 * (1.0 - smoothstep(0.0, 0.5, pleat)) * (0.3 + 0.7 * back);
    seam(abs(abs(round) - 1.75) * 2.0 - 0.02, y, s);
    float knee = plate(vec2(round * 2.0, y + 5.6), vec2(1.55, 1.75), 0.5), k = smoothstep(0.03, -0.03, knee);          // a pad on the knee, quilted
    s.h += k * (0.12 + 0.03 * abs(sin(y * 3.4))); s.ao *= 1.0 - 0.5 * groove(knee, 0.14); s.col = mix(s.col, trim * 1.5 * (0.8 + 0.4 * noise(p * 3.0)), k); s.metal *= 1.0 - k; s.rough = mix(s.rough, 0.88, k);
    float pocket = plate(vec2(round * 2.4 - 3.0, y + 2.3), vec2(1.05, 1.15), 0.18); k = smoothstep(0.03, -0.03, pocket); s.h += k * 0.12; s.ao *= 1.0 - 0.55 * groove(pocket, 0.12); if (k > 0.5) { s.h += 0.07 * step(-1.85, y); s.ao *= 1.0 - 0.45 * groove(y + 1.87, 0.10); }
    stripe(y, -0.75, -0.10, s); if (y < -9.2) webbing(abs(y + 9.75) - 0.24, round * 1.8, s);
    dusty(p, 0.45 + 0.55 * smoothstep(-4.5, -10.0, y), s);
  } else if (on(uv, ${rect(ISLAND.pack)}, at)) {                          // THE PACK: hard panels under a cloth cover
    const float per = 23.912; float d = at.x * per - 3.7, y = mix(-13.1, -3.75, at.y), x = d - per * 0.5; bool rear = abs(x) < 4.45; vec2 q = vec2(rear ? x : mod(d, per * 0.5) - 5.978, y + 8.6); p = vec3(d + 60.0, y, rear ? 0.0 : 7.0);
    s.col = shellc * (0.86 + 0.24 * fbm(p * 0.8)); s.rough = 0.42 + 0.3 * fbm(p * 2.0); s.ao = 1.0; s.h = (noise(p * 0.7) - 0.5) * 0.05; s.metal = 0.0;
    if (kind > 3.5 && kind < 4.5) { s.metal = 1.0; s.rough = 0.36 + 0.2 * noise(p * 3.0); }
    float cut = 9.0;
    if (rear) {
      cut = min(cut, abs(plate(q - vec2(0.0, 2.05), vec2(3.0, 1.35), 0.35))); cut = min(cut, abs(plate(q - vec2(-1.75, -1.6), vec2(1.45, 1.75), 0.25))); cut = min(cut, abs(plate(q - vec2(1.75, -1.6), vec2(1.45, 1.75), 0.25)));
      float up = plate(q - vec2(0.0, 2.05), vec2(3.0, 1.35), 0.35); s.h += 0.10 * smoothstep(0.02, -0.10, up);
      float mark_ = smoothstep(0.17, 0.11, loop(q - vec2(0.0, 2.05), 1.5)); s.col = mix(s.col, accent, mark_ * (0.8 + 0.2 * noise(p * 6.0)));                      // the infinity mark
      vec2 v = q - vec2(1.75, -1.6); if (abs(v.x) < 1.1 && abs(v.y) < 1.3) { float f = fract(v.y * 2.3); s.h -= 0.16 * smoothstep(0.2, 0.5, f) * smoothstep(0.98, 0.9, f); s.ao *= 1.0 - 0.75 * smoothstep(0.25, 0.6, f) * smoothstep(0.98, 0.9, f); }   // a radiator's slats
      vec2 l = q - vec2(-1.75, -0.45); float w = plate(l, vec2(0.95, 0.24), 0.08); s.col = mix(s.col, accent, smoothstep(0.02, -0.02, w)); 
      for (int i = 0; i < 4; i++) { float r = plate(q - vec2(-1.9, -1.35 - float(i) * 0.34), vec2(0.8 - 0.22 * mod(float(i) * 1.7, 2.0) * 0.5, 0.055), 0.02); s.col = mix(s.col, vec3(0.05), smoothstep(0.02, -0.01, r) * 0.7); }          // lines too small to read
      float haz = step(-4.15, q.y) * step(q.y, -3.65) * step(abs(q.x), 3.3); s.col = mix(s.col, mix(vec3(0.03), accent, step(0.5, fract((q.x + q.y) * 0.9))), haz * 0.9); cut = min(cut, abs(abs(q.y + 3.9) - 0.27) + 9.0 * step(3.4, abs(q.x)));
    } else { cut = min(cut, abs(abs(q.x) - 0.75)); cut = min(cut, abs(q.y - 0.4)); }
    vec2 b = abs(q) - vec2(3.55, 4.0); float bolt = length(rear ? b : vec2(9.0)); bolt = min(bolt, length(abs(q - vec2(0.0, 2.05)) - vec2(2.65, 1.0)) + (rear ? 0.0 : 9.0)); float m = smoothstep(0.17, 0.13, bolt); s.metal = mix(s.metal, 1.0, m); s.col = mix(s.col, metalic * 0.8, m); s.h += m * 0.06; s.ao *= 1.0 - 0.6 * groove(bolt - 0.19, 0.06);
    float line = groove(cut, 0.075); s.h -= line * 0.12; s.ao *= 1.0 - line * 0.75;
    float worn = smoothstep(0.24, 0.06, cut) * smoothstep(0.52, 0.72, fbm(p * 2.6)) * wear; s.col = mix(s.col, metalic * 0.75, worn); s.metal = mix(s.metal, 0.9, worn); s.rough = mix(s.rough, 0.4, worn);
    s.col *= 1.0 - 0.35 * smoothstep(0.5, 0.0, cut) * smoothstep(0.35, 0.65, fbm(p * vec3(1.6, 0.6, 1.0))); dusty(p, 0.25 + 0.5 * smoothstep(-9.0, -13.0, y), s);
  } else if (on(uv, ${rect(ISLAND.boot)}, at)) {
    float round = at.x * 2.0 * PI, z = at.y * 5.75 - 2.15; p = vec3(sin(round) * 1.4 + 80.0, cos(round) * 1.2, z); s = fabric(p.xzy, round, 0.4); s.col = mix(s.col, trim * 1.3, kind > 3.5 && kind < 4.5 ? 0.15 : 0.55);
    float toe = smoothstep(2.15, 2.25, z), low = smoothstep(0.05, -0.05, cos(round) + 0.25); s.col = mix(s.col, vec3(0.045), max(toe, low)); s.metal *= 1.0 - max(toe, low); s.rough = mix(s.rough, 0.6, max(toe, low)); s.h = mix(s.h, 0.05, max(toe, low)); s.ao *= 1.0 - 0.5 * groove(z - 2.2, 0.12);
    webbing(abs(z - 0.95) - 0.27, round, s); webbing(abs(z + 0.75) - 0.22, round, s); dusty(p, 1.0, s);
  } else if (on(uv, ${rect(ISLAND.glove)}, at)) {
    float round = at.x * 2.0 * PI, y = at.y * 3.2 - 2.3; p = vec3(sin(round) + 90.0, y, cos(round) * 1.2); s = fabric(p, round, 0.6); s.col = mix(s.col, trim * 1.9, 0.5);
    float grip = smoothstep(-0.35, -0.55, sin(round)); s.col = mix(s.col, trim * 0.8, grip); s.metal *= 1.0 - grip; s.rough = mix(s.rough, 0.75, grip); s.h += grip * 0.03 * step(0.5, fract(y * 3.0)); webbing(abs(y - 0.1) - 0.2, round, s); dusty(p, 0.6, s);
  } else if (uv.x > 0.5 && uv.y < 0.2) {                                   // plain patches for the hardware
    float i = floor((uv.x - 0.5) / 0.05); vec2 q = vec2(fract((uv.x - 0.5) / 0.05), uv.y / 0.2); p = vec3(q.x * 4.0, q.y * 9.0, i * 5.0 + 100.0); float n = fbm(p * 1.4), g = noise(p * vec3(2.0, 14.0, 1.0)); s.h = (n - 0.5) * 0.03;
    if (i < 0.5) { s.col = metalic * (0.72 + 0.4 * n); s.metal = 1.0; s.rough = 0.26 + 0.28 * n + 0.08 * g; }
    else if (i < 1.5) { s.col = vec3(0.038) * (0.7 + 0.7 * n); s.rough = 0.72; s.h += 0.05 * step(0.5, fract(q.x * 11.0)); }
    else if (i < 2.5) { s.col = accent * (0.8 + 0.3 * n); s.rough = 0.45 + 0.2 * n; float w = smoothstep(0.66, 0.74, n) * wear; s.col = mix(s.col, metalic * 0.6, w); s.metal = w; }
    else if (i < 3.5) { s.col = shellc * (0.82 + 0.26 * n); s.rough = 0.4 + 0.25 * n; }
    else if (i < 4.5) { vec3 c = cells(p * 1.6); s.col = (kind > 3.5 && kind < 4.5 ? metalic : vec3(0.86, 0.50, 0.17)) * (0.75 + 0.35 * c.z); if (kind > 4.5) s.col = vec3(0.05, 0.045, 0.06); s.metal = 1.0; s.rough = 0.24 + 0.2 * c.z; s.h += (c.y - c.x) * 0.06; }
    else if (i < 5.5) { s.col = vec3(0.012); s.rough = 0.16; }
    else if (i < 6.5) { float r = abs(sin(q.x * PI * 26.0)); s.col = trim * (0.5 + 0.8 * r); s.rough = 0.6; s.h = 0.13 * r; s.ao = 0.45 + 0.55 * r; }
    else if (i < 7.5) { s.col = kind > 0.5 && kind < 1.5 ? vec3(0.70, 0.92, 1.0) : accent; s.rough = 0.2; }
    else if (i < 8.5) { s = fabric(p, q.x * 6.0, 0.5); s.col = mix(s.col, trim * 1.9, 0.5); s.metal *= 0.4; float tip = smoothstep(0.36, 0.30, q.y); s.col = mix(s.col, trim * 0.75, tip); s.rough = mix(s.rough, 0.7, tip); s.h = s.h * 0.4; float crease = groove(q.y - 0.52, 0.05) + groove(q.y - 0.74, 0.05); s.h -= 0.03 * crease; s.ao *= 1.0 - 0.35 * crease; }
    else { s.col = metalic * 0.16 * (0.8 + 0.5 * n); s.metal = 0.8; s.rough = 0.42 + 0.2 * n; }
    dusty(p, i > 5.5 && i < 7.5 || i > 4.5 && i < 5.5 ? 0.0 : 0.3, s);
  }
  return s;
}
void main() {
  Skin s = suit(vUv);
  if (pass < 0.5) { gl_FragColor = vec4(sqrt(clamp(s.col, 0.0, 1.0)), clamp(s.ao, 0.0, 1.0)); return; }
  float e = 1.0 / 1024.0; vec2 per_; vec4 r = vec4(0.0); vec2 at, size = vec2(1.0);   // how many units one step is, so a slope is a slope everywhere
  if (on(vUv, ${rect(ISLAND.torso)}, at)) size = vec2(21.0, 11.25) / 0.492; else if (on(vUv, ${rect(ISLAND.arm)}, at)) size = vec2(10.5, 11.35) / vec2(0.492, 0.322); else if (on(vUv, ${rect(ISLAND.leg)}, at)) size = vec2(13.0, 13.1) / 0.492;
  else if (on(vUv, ${rect(ISLAND.pack)}, at)) size = vec2(23.9, 9.35) / vec2(0.492, 0.292); else if (on(vUv, ${rect(ISLAND.boot)}, at)) size = vec2(9.0, 5.75) / vec2(0.242, 0.162); else if (on(vUv, ${rect(ISLAND.glove)}, at)) size = vec2(7.0, 3.2) / vec2(0.242, 0.162); else size = vec2(60.0, 40.0);
  vec2 d = vec2(suit(vUv + vec2(e, 0)).h - suit(vUv - vec2(e, 0)).h, suit(vUv + vec2(0, e)).h - suit(vUv - vec2(0, e)).h) / (2.0 * e * size);
  gl_FragColor = vec4(clamp(-d / sqrt(1.0 + dot(d, d)), -1.0, 1.0) * 0.5 + 0.5, clamp(s.rough, 0.05, 1.0), clamp(s.metal, 0.0, 1.0));
}`

/* The helmet's shell: a true ball, so its map holds how far the normal leans east and up from the ball's own. */
const SHELL = /* glsl */`${COMMON}${CLOTH}
float field(vec3 d) { vec2 q = abs(vec2(atan(d.x, d.z), asin(clamp(d.y, -1.0, 1.0)) + 0.03) / vec2(${VISOR[0].toFixed(2)}, ${VISOR[1].toFixed(2)})); return pow(pow(q.x, ${ROUND.toFixed(1)}) + pow(q.y, ${ROUND.toFixed(1)}), 1.0 / ${ROUND.toFixed(1)}); }
void bolt(vec3 d, float lon, float lat, float r, inout Skin s) { vec3 c = vec3(sin(lon) * cos(lat), sin(lat), cos(lon) * cos(lat)); float l = length(d - c) * 6.0 / r, m = 1.0 - smoothstep(0.85, 1.0, l); s.h += m * 0.05; s.ao *= 1.0 - 0.6 * groove(l - 1.12, 0.28); s.metal = mix(s.metal, 1.0, m); s.col = mix(s.col, metalic * 0.8, m); s.rough = mix(s.rough, 0.35, m); }
Skin shell(vec3 d) {
  Skin s; vec3 p = d * 6.0; float f = field(d), side = abs(d.x), lat = asin(clamp(d.y, -1.0, 1.0)), n = fbm(p * 0.55), cut = 9.0;
  s.h = (noise(p * 0.5) - 0.5) * 0.05; s.ao = 1.0; s.metal = 0.0; s.rough = 0.36 + 0.30 * n; s.col = shellc * (0.80 + 0.28 * n) * (0.95 + 0.10 * noise(p * 9.0)); s.h += (noise(p * 14.0) - 0.5) * 0.008;
  float back = step(1.5, f);
  float shade = smoothstep(0.02, -0.02, max(abs(atan(d.x, d.z)) - 1.02, abs(lat - 0.90) - 0.135));   // the brow's sunshade, folded up
  if (kind > 3.5 && kind < 4.5) { vec3 a = cells(p * 0.85), b = cells(p * 2.1); s.metal = 1.0; s.rough = 0.20 + 0.18 * b.z; s.h += (a.y - a.x) * 0.06 + (b.y - b.x) * 0.02; s.col = shellc * mix(vec3(0.82, 0.70, 0.58), vec3(1.05), a.z); }
  if (kind > 0.5 && kind < 1.5) {
    float grown = smoothstep(0.44, 0.60, fbm(p * 0.5 + 5.0) + 0.16 * smoothstep(0.2, -0.8, d.y) + 0.10 * smoothstep(0.5, 1.0, d.y)); ice(p, grown, s);
  }
  if (kind > 1.5 && kind < 2.5) { for (int i = 0; i < 3; i++) { float z = i == 0 ? 0.75 : i == 1 ? 1.9 : 4.2; vec3 c = cells(p * z + float(i) * 9.0); float r = 0.16 + 0.30 * c.z, l = c.x / r, on_ = step(c.z, 0.5); s.h += on_ * (smoothstep(1.0, 0.2, l) * -0.10 + 0.035 * exp(-pow((l - 1.05) / 0.18, 2.0))) / z; s.ao *= 1.0 - on_ * 0.40 * smoothstep(1.0, 0.5, l); s.col *= 1.0 + on_ * 0.25 * exp(-pow((l - 1.1) / 0.2, 2.0)); } s.rough = 0.80; s.col *= 0.72 + 0.6 * fbm(p * 1.1 + 50.0); }
  if (kind > 4.5) { s.rough = 0.34 + 0.2 * n; float w = cells(p * 0.8).y - cells(p * 0.8).x; s.h += 0.0 * w; }
  cut = min(cut, abs(f - 1.36) * 3.4); cut = min(cut, abs(side - 0.17) * 6.0 + 9.0 * step(f, 1.36)); cut = min(cut, abs(d.z + 0.28) * 6.0 + 9.0 * step(side, 0.17)); cut = min(cut, abs(d.y + 0.62) * 6.0 + 9.0 * step(f, 1.36));
  float ridge = smoothstep(0.17, 0.15, side) * step(1.36, f) * smoothstep(-0.62, -0.58, d.y); s.h += ridge * 0.07; if (kind < 3.5 || kind > 4.5) { float mid = smoothstep(0.075, 0.065, side) * ridge; s.col = mix(s.col, accent, mid * 0.95); }
  s.h += smoothstep(1.36, 1.30, f) * 0.06;
  float line = groove(cut, 0.060); s.h -= line * 0.06; s.ao *= 1.0 - 0.50 * line;
  for (int i = 0; i < 6; i++) { float a = -1.35 + float(i) * 0.54; bolt(d, a, 1.0 - 0.10 * abs(a), 0.13, s); }
  bolt(d, 2.05, 0.75, 0.16, s); bolt(d, -2.05, 0.75, 0.16, s); bolt(d, 2.05, -0.4, 0.16, s); bolt(d, -2.05, -0.4, 0.16, s); bolt(d, 2.7, 0.2, 0.16, s); bolt(d, -2.7, 0.2, 0.16, s);
  vec2 q = vec2(atan(d.x, -d.z) * 6.0, lat * 6.0); vec2 v = vec2(abs(q.x) - 3.0, q.y - 1.6); if (abs(v.x) < 0.9 && abs(v.y) < 0.55 && d.z < 0.0) { float g = fract(v.y * 3.6); s.h -= 0.08 * smoothstep(0.2, 0.5, g) * smoothstep(1.0, 0.9, g); s.ao *= 1.0 - 0.7 * smoothstep(0.2, 0.6, g) * smoothstep(1.0, 0.9, g); }
  float lb = plate(vec2(abs(q.x) - 2.6, q.y + 0.4), vec2(0.8, 0.22), 0.06); if (d.z < 0.0) s.col = mix(s.col, accent, smoothstep(0.03, -0.03, lb) * 0.9);
  float worn = smoothstep(0.30, 0.05, min(cut, abs(f - 1.16) * 3.0)) * smoothstep(0.50, 0.70, fbm(p * 1.9)) * wear; s.col = mix(s.col, metalic * 0.55, worn * 0.8); s.metal = mix(s.metal, 0.8, worn * 0.8); s.h -= worn * 0.012;
  float scratch = smoothstep(0.80, 0.86, noise(vec3(dot(p, vec3(0.6, 0.7, 0.3)) * 9.0, dot(p, vec3(-0.7, 0.5, 0.5)) * 0.7, 3.0))) * smoothstep(0.45, 0.6, n); s.col *= 1.0 - 0.18 * scratch * wear; s.rough += 0.2 * scratch;
  s.col *= 1.0 - 0.28 * smoothstep(0.5, 0.0, cut) * smoothstep(0.38, 0.62, fbm(p * vec3(1.4, 0.5, 1.4)));
  dusty(p, 0.55 * smoothstep(0.1, -0.9, d.y), s);
  s.ao *= mix(0.4, 1.0, smoothstep(1.07, 1.17, f)); s.ao *= mix(0.35, 1.0, smoothstep(-0.92, -0.6, d.y));
  return s;
}
void main() {
  float a = vUv.x * 2.0 * PI, t = vUv.y * PI; vec3 d = vec3(sin(t) * cos(a), sin(t) * sin(a), cos(t)); Skin s = shell(d);
  if (pass < 0.5) { gl_FragColor = vec4(sqrt(clamp(s.col, 0.0, 1.0)), clamp(s.ao, 0.0, 1.0)); return; }
  vec3 u = normalize(vec3(d.z, 0.0, -d.x) + vec3(1e-5, 0, 0)), v = cross(d, u); float e = 0.005;
  float x = shell(normalize(d + u * e)).h - s.h, y = shell(normalize(d + v * e)).h - s.h;   gl_FragColor = vec4(vec2(x, y) / (6.0 * e), clamp(s.rough, 0.1, 1.0), clamp(s.metal, 0.0, 1.0));
}`

const brushOf = (fragmentShader: string) => new ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending })
/** The two shaders the suit's maps are drawn with: the largest of all, so they are handed to the graphics card first of all. Keep them until createMaps() has run. */
export const mapShaders = () => [brushOf(SUIT), brushOf(SHELL)]

/** The four maps of suit `id`, as premade.ts knows them: cloth colour, cloth relief, helmet colour, helmet relief. */
export const suitMaps = (id: string) => ['suit0', 'suit1', 'shell0', 'shell1'].map(n => `hero/${id}/${n}`)
const sizes = (size: number) => [[size, size], [size, size], [size, size / 2], [size, size / 2]]
/** True where all four maps of suit `id` are waiting as pictures: then mapShaders() is not needed for it. */
export const suitPremade = (maps: Premade, size: number, id: string) => suitMaps(id).every((n, i) => maps.has(n, sizes(size)[i][0], sizes(size)[i][1]))

/** `first`: the suit painted first. Where its maps are not waiting as pictures (premade.ts), the two shaders are handed to the graphics card at once.
    `brand`: the game's marks, for the shoulder patch. Whatever paints a suit must have the icon by then (await brand.ready first): the tools that
    make the pictures beforehand do, and so does a game that finds a picture missing. Left out, or not there yet: a plain black patch. */
export function createMaps(gl: WebGLRenderer, size: number, maps?: Premade, first = 'classic', brand?: BrandArt) {
  const target = (w: number, h: number, half: boolean) => new WebGLRenderTarget(w, h, { type: half ? HalfFloatType : UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: half ? RepeatWrapping : undefined, anisotropy: 4 })
  const suit = [target(size, size, false), target(size, size, false)], shell = [target(size, size / 2, false), target(size, size / 2, true)]
  shell[0].texture.wrapS = RepeatWrapping
  let none: Texture | null = null
  // how many of the icon's pixels fall on one of the map's, as a level of its smaller copies (a little finer: the loops must stay open on a small map)
  const uniforms = { kind: { value: 0 }, pass: { value: 0 }, dust: { value: 0 }, wear: { value: 0 }, cloth: { value: new Color() }, accent: { value: new Color() }, trim: { value: new Color() }, metalic: { value: new Color() }, shellc: { value: new Color() },
    mark: { value: null as Texture | null }, markLod: { value: Math.max(0, Math.log2((CROP[2] - CROP[0]) / (PATCH[0] * size * 0.492 / 10.5)) - 0.7) } }
  const brush = (fragmentShader: string) => new ShaderMaterial({ uniforms, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending })
  const page = new Mesh(new PlaneGeometry(2, 2)), eye: Camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1), all = [...suit, ...shell]
  page.frustumCulled = false
  /* The two shaders, made when a map must be drawn after all: with every suit's maps waiting as pictures they never are. */
  let made: ShaderMaterial[] | null = null
  const brushes = () => {
    if (made) return made
    made = [brush(SUIT), brush(SHELL)]
    const was = gl.getRenderTarget(); gl.setRenderTarget(suit[0]); for (const m of made) { page.material = m; gl.compile(page, eye) } gl.setRenderTarget(was)
    return made
  }
  const ready = (id: string) => !!maps && suitPremade(maps, size, id)
  if (!ready(first)) brushes()                                            // started now, needed only for the first suit: other parts are made meanwhile
  return {
    suit, shell, ready,
    /** Its pictures are on their way or could be fetched (premade.ts): ask load() and wait rather than draw. */
    listed: (id: string) => !!maps && suitMaps(id).every((n, i) => maps.listed(n, all[i].width, all[i].height)),
    /** `id`: which suit this is, for its pictures. `only`: one of the four maps alone (0 to 3), for building in slices. */
    paint(id: string, p: Paint, only = -1) {
      const names = suitMaps(id)
      uniforms.kind.value = p.kind; uniforms.dust.value = p.dust; uniforms.wear.value = p.wear; uniforms.cloth.value.set(p.cloth); uniforms.accent.value.set(p.accent); uniforms.trim.value.set(p.trim); uniforms.metalic.value.set(p.metal); uniforms.shellc.value.set(p.shell)
      uniforms.mark.value = brand?.texture('icon') ?? (none ??= noMark())
      const was = gl.getRenderTarget(), log = gl.info.autoReset
      for (let n = 0; n < 4; n++) {
        if (only >= 0 && only !== n) continue
        if (maps?.put(gl, names[n], all[n])) continue
        page.material = brushes()[n >> 1]; uniforms.pass.value = n & 1; gl.setRenderTarget(all[n]); gl.render(page, eye)
        maps?.drew(gl, names[n], all[n])
      }
      gl.setRenderTarget(was); gl.info.autoReset = log
    },
    dispose() { for (const t of all) t.dispose(); for (const m of made ?? []) m.dispose(); page.geometry.dispose(); none?.dispose() },
  }
}
