/* Shader text shared by the passes. Plain strings only. */

/** `vUv` runs 0 to 1 over the part of the target in use; `at()` turns it into the source's own coordinates. */
export const FULLSCREEN_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

/** A lower quality step uses only a corner of each target. xy = share in use, zw = centre of the last texel in use: never read past it. */
export const FIT = /* glsl */`
vec2 at(vec2 uv, vec4 fit) { return min(uv * fit.xy, fit.zw); }`

/** Khronos Neutral's shoulder without its black offset, which would crush the dark hills. Below 0.76 colours pass unchanged. */
export const NEUTRAL = /* glsl */`
vec3 neutral(vec3 c) {
  float s = 0.76, d = 0.15, p = max(c.r, max(c.g, c.b));
  if (p < s) return c;
  float k = 1.0 - s, q = 1.0 - k * k / (p + k - s);
  c *= q / p;
  return mix(c, vec3(q), 1.0 - 1.0 / (d * (p - q) + 1.0));
}`

export const SRGB = /* glsl */`
vec3 toSrgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }`

export const DITHER = /* glsl */`
float dither(vec2 p) { return fract(52.9829189 * fract(dot(floor(p), vec2(0.06711056, 0.00583715)))) - 0.5; }`

/** Where a point on the screen was in the picture before (both 0 to 1). `warp` = previous view-projection × inverse(current). */
const WARP = /* glsl */`
uniform mat4 warp;
vec2 before(vec2 uv, float depth) { vec4 p = warp * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0); return p.xy / p.w * 0.5 + 0.5; }`

/** Temporal anti-aliasing of the world layer: colour (alpha already multiplied in) and alpha together. */
export const TAA = /* glsl */`
uniform sampler2D now, old; uniform highp sampler2D depth;
uniform vec4 fit; uniform vec2 px; uniform vec3 kx, ky; uniform float most; uniform bool still;
varying vec2 vUv;
${FIT}${WARP}
vec4 clean(vec4 c) { return all(lessThan(abs(c), vec4(6e4))) ? max(c, 0.0) : vec4(0.0); }      // one bad pixel would live on in the history
vec4 toY(vec4 c) { return vec4(dot(c.rgb, vec3(0.25, 0.5, 0.25)), 0.5 * (c.r - c.b), dot(c.rgb, vec3(-0.25, 0.5, -0.25)), c.a); }
vec4 toRgb(vec4 c) { float t = c.x - c.z; return vec4(t + c.y, c.x + c.z, t - c.y, c.a); }
/** Catmull-Rom in 5 reads: keeps a scrolling picture sharp where plain filtering would soften it a little every frame. */
vec4 sharp(vec2 uv) {
  vec2 size = 1.0 / px, p = uv * fit.xy * size, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f), w = w1 + w2;
  vec2 a = min((c - 1.0) * px, fit.zw), b = min((c + w2 / w) * px, fit.zw), d = min((c + 2.0) * px, fit.zw);
  vec4 s = vec4(0.0); float sum = 0.0, k;
  k = w.x * w0.y; s += k * texture2D(old, vec2(b.x, a.y)); sum += k;
  k = w0.x * w.y; s += k * texture2D(old, vec2(a.x, b.y)); sum += k;
  k = w.x * w.y; s += k * texture2D(old, b); sum += k;
  k = w3.x * w.y; s += k * texture2D(old, vec2(d.x, b.y)); sum += k;
  k = w.x * w3.y; s += k * texture2D(old, vec2(b.x, d.y)); sum += k;
  return max(s / sum, 0.0);
}
void main() {
  vec2 p = at(vUv, fit);
  if (still) { gl_FragColor = mix(clean(texture2D(now, p)), texture2D(old, p), most); return; }  // nothing moves: a plain average
  vec4 sum = vec4(0.0), mean = vec4(0.0), square = vec4(0.0); float weight = 0.0, near = 2.0; vec2 from = vec2(0.0);
  for (int y = 0; y < 3; y++) for (int x = 0; x < 3; x++) {
    vec2 o = vec2(x - 1, y - 1), q = clamp(p + o * px, 0.5 * px, fit.zw);
    vec4 c = toY(clean(texture2D(now, q))); float k = kx[x] * ky[y], d = texture2D(depth, q).r;
    sum += c * k; weight += k; mean += c; square += c * c;
    if (d < near) { near = d; from = o; }
  }
  vec4 c = sum / weight;
  mean /= 9.0; vec4 spread = sqrt(max(square / 9.0 - mean * mean, 0.0)) + 1e-4;
  vec2 spot = vUv + from * px / fit.xy, was = vUv + before(spot, near) - spot;
  if (was != clamp(was, 0.0, 1.0)) { gl_FragColor = toRgb(c); return; }
  vec4 h = toY(sharp(was)), off = h - mean, t = abs(off) / spread;
  h = mean + off / max(1.0, max(max(t.x, t.y), max(t.z, t.w)));
  float keep = min(most, mix(0.9, 0.8, min(1.0, length((was - vUv) * fit.xy / px) / 40.0)));
  float a = (1.0 - keep) / (1.0 + c.x), b = keep / (1.0 + h.x);                                   // bright specks count for less
  gl_FragColor = max(toRgb((c * a + h * b) / (a + b)), 0.0);
}`

/** Motion blur of the world layer from the camera's own movement. `shutter` = how much of the last step the shutter was open for. */
export const BLUR = /* glsl */`
uniform sampler2D map; uniform highp sampler2D depth;
uniform vec4 fit; uniform vec2 px, range; uniform float shutter, longest;
varying vec2 vUv;
${FIT}${WARP}
float away(float d) { return range.x * range.y / (range.y - d * (range.y - range.x)); }
void main() {
  vec2 p = at(vUv, fit); vec4 own = texture2D(map, p); float d = texture2D(depth, p).r;
  vec2 v = (vUv - before(vUv, d)) * fit.xy * shutter; float len = length(v / px);
  if (len < 0.5) { gl_FragColor = own; return; }
  v *= min(1.0, longest / len);
  float z = away(d) * 0.97, n = 0.0; vec4 sum = vec4(0.0);
  for (int i = 0; i < TAPS; i++) {
    vec2 q = p + v * ((float(i) + 0.5) / float(TAPS) - 0.5);
    float k = q == clamp(q, 0.5 * px, fit.zw) && away(texture2D(depth, q).r) >= z ? 1.0 : 0.0;    // nothing nearer may smear over what is behind it
    sum += k * texture2D(map, q); n += k;
  }
  gl_FragColor = n > 0.0 ? sum / n : own;
}`

/** The layers over the sky, by \`One, OneMinusSrcAlpha\`: the world, then the subjects untouched on top. */
export const LAYERS = /* glsl */`
uniform sampler2D world, subject; uniform vec4 fit; varying vec2 vUv;
${FIT}
void main() { vec2 p = at(vUv, fit); vec4 s = texture2D(subject, p); gl_FragColor = s + texture2D(world, p) * (1.0 - s.a); }`

/** Bloom, going down: 13 reads (Jimenez). The first step also keeps only what is brighter than the screen can show, and calms sparkles. */
export const DOWN = /* glsl */`
uniform sampler2D map; uniform vec4 fit; uniform vec2 px; uniform bool first; varying vec2 vUv;
${FIT}
vec3 get(vec2 o) { return min(texture2D(map, clamp(vUv * fit.xy + o * px, vec2(0.0), fit.zw)).rgb, 16.0); }
vec4 part(vec3 c) {
  if (!first) return vec4(c, 1.0);
  float m = max(c.r, max(c.g, c.b)), soft = clamp(m - 0.9, 0.0, 0.6);
  c *= max(soft * soft / 1.2, m - 1.2) / max(m, 1e-4);
  return vec4(c, 1.0) / (1.0 + max(c.r, max(c.g, c.b)));
}
void main() {
  vec3 a = get(vec2(-2, 2)), b = get(vec2(0, 2)), c = get(vec2(2, 2)), d = get(vec2(-2, 0)), e = get(vec2(0)), f = get(vec2(2, 0)),
    g = get(vec2(-2, -2)), h = get(vec2(0, -2)), i = get(vec2(2, -2)), j = get(vec2(-1, 1)), k = get(vec2(1, 1)), l = get(vec2(-1, -1)), m = get(vec2(1, -1));
  vec4 s = 0.5 * part((j + k + l + m) * 0.25) + 0.125 * (part((a + b + d + e) * 0.25) + part((b + c + e + f) * 0.25) + part((d + e + g + h) * 0.25) + part((e + f + h + i) * 0.25));
  gl_FragColor = vec4(s.rgb / s.a, 1.0);
}`

/** A 3x3 tent, used going up and for the last read. */
const TENT = /* glsl */`
vec3 tent(sampler2D map, vec2 uv, vec4 fit, vec2 px) {
  vec2 p = uv * fit.xy; vec3 s = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
    s += texture2D(map, clamp(p + vec2(x, y) * px, 0.5 * px, fit.zw)).rgb * float((2 - abs(x)) * (2 - abs(y)));
  return s / 16.0;
}`
export const UP = /* glsl */`
uniform sampler2D map; uniform vec4 fit; uniform vec2 px; uniform float falloff; varying vec2 vUv;
${TENT}
void main() { gl_FragColor = vec4(tent(map, vUv, fit, px) * falloff, 1.0); }`

/** The last pass: bloom, tone curve, grade, sRGB, dither. */
export const FINISH = /* glsl */`
uniform sampler2D map, glow; uniform vec4 fit, glowFit; uniform vec2 glowPx; uniform float strength; varying vec2 vUv;
${FIT}${NEUTRAL}${SRGB}${DITHER}${TENT}
void main() {
  vec3 c = max(texture2D(map, at(vUv, fit)).rgb, 0.0);
  if (strength > 0.0) c += tent(glow, vUv, glowFit, glowPx) * strength;
  c = pow(neutral(c), vec3(1.06)) * 1.04;
  gl_FragColor = vec4(toSrgb(c) + dither(gl_FragCoord.xy) / 255.0, 1.0);
}`
