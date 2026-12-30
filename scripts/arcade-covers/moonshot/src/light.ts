import { Color, type Vector3 } from 'three'
/* THE COVERS' LIGHT, the same recipe for all three: a cool white key from the upper left in front (keeps the suit white), a violet rim from behind on the
   right, fire from where the action is, phosphor green from the ground, and a dim night all round. */
export const KEY_AROUND = /* glsl */`vec3 around(vec3 d) {
  vec3 c = vec3(0.010, 0.012, 0.022);
  c += vec3(0.95, 0.98, 1.1) * 5.0 * smoothstep(0.78, 0.92, dot(d, normalize(vec3(-0.55, 0.70, 0.60))));      // a big soft lamp, upper left in front
  c += vec3(0.44, 0.15, 1.0) * 5.0 * smoothstep(0.55, 0.95, dot(d, normalize(vec3(0.85, 0.25, -0.45))));    // violet, behind on the right
  c += vec3(1.0, 0.26, 0.03) * 5.0 * smoothstep(0.60, 0.95, dot(d, normalize(vec3(-0.80, -0.25, -0.50))));   // fire, behind on the left, low
  c += vec3(0.20, 1.0, 0.13) * 0.55 * smoothstep(-0.02, -0.5, d.y);                                          // the green ground
  return c; }`
const tone = new Color()
export const NIGHT_DOME = (d: Vector3) => { const up = Math.max(0, d.y), down = Math.max(0, -d.y), r = Math.max(0, d.x), l = Math.max(0, -d.x), f = Math.max(0, d.z); return tone.setRGB(0.16 + 0.35 * up + 0.35 * r + 0.25 * l + 0.25 * f, 0.18 + 0.40 * up + 0.10 * r + 0.50 * down + 0.28 * f, 0.30 + 0.60 * up + 0.75 * r + 0.10 * down + 0.36 * f) }
