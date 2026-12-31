/** Noise for shaders (3D value noise, fbm) and for models (js). */
export const NOISE = /* glsl */`
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p) { return vec3(h31(p), h31(p + 17.3), h31(p + 41.7)); }
float vn(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y), mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 6; i++) { s += a * vn(p); p = p * 2.03 + vec3(7.1, 3.7, 5.3); a *= 0.5; } return s; }
float fbm3(vec3 p) { return vn(p) * 0.55 + vn(p * 2.03 + 7.0) * 0.29 + vn(p * 4.1 + 3.0) * 0.16; }
`
const f = (v: number) => v - Math.floor(v)
const h = (x: number, y: number, z: number) => { let a = f(x * 0.1031), b = f(y * 0.103), c = f(z * 0.0973); const d = a * (b + 33.33) + b * (a + 33.33) + c * (c + 33.33); a += d; b += d; c += d; return f((a + b) * c) }
export const chance = (i: number, k = 0) => h(i * 1.37 + 3.1, k * 7.7 + 1.9, i * 0.71 + k + 0.5)
export function vn(x: number, y: number, z = 0) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), s = (t: number) => t * t * t * (t * (t * 6 - 15) + 10), u = s(x - i), v = s(y - j), w = s(z - k), m = (a: number, b: number, t: number) => a + (b - a) * t
  const q = (dz: number) => m(m(h(i, j, k + dz), h(i + 1, j, k + dz), u), m(h(i, j + 1, k + dz), h(i + 1, j + 1, k + dz), u), v)
  return m(q(0), q(1), w)
}
export function fbm(x: number, y: number, z = 0, n = 5) { let s = 0, a = 0.5; for (let i = 0; i < n; i++) { s += a * vn(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 5.3; a *= 0.5 } return s }
export const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
