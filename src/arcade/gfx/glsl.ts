/* Shader text shared by the passes. Plain strings only. */

export const FULLSCREEN_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`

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
