import { card } from './sky'
import type { P3, Set } from './studio'
/** The violet ringed planet of Moon Bounce's night (backdrop.ts: its bands, storm and gapped ring), in full detail, with a neon edge on the ring. `size`: the globe's radius. */
export const planet = (set: Set, at: P3, size: number, o: { lean?: number; tilt?: number; light?: number } = {}) => card(set, at, size * 2.35, /* glsl */`
  const float LEAN = ${(o.lean ?? 0.36).toFixed(3)}, TILT = ${(o.tilt ?? 0.26).toFixed(3)};
  vec2 q0 = at * 2.35; float c0 = cos(LEAN), s0 = sin(LEAN); vec2 p = vec2(c0 * q0.x + s0 * q0.y, -s0 * q0.x + c0 * q0.y); vec3 sun = normalize(vec3(-0.66, 0.55, 0.42)); sun.xy = vec2(c0 * sun.x + s0 * sun.y, -s0 * sun.x + c0 * sun.y);
  float sI = sin(TILT), cI = cos(TILT), r = length(p), px = fwidth(r); vec3 pole = vec3(0.0, cI, sI), n = vec3(p, sqrt(max(0.0, 1.0 - r * r)));
  vec3 s = vec3(n.x, dot(n, pole), dot(n, vec3(0.0, -sI, cI))); float lat = s.y, swirl = fbm(vec3(s.x * 2.0, lat * 9.0, s.z * 2.0) + 3.0), fine = fbm(vec3(s.x * 6.0, lat * 22.0, s.z * 6.0) + swirl * 2.5 + 17.0);
  float l = lat + 0.10 * (swirl - 0.5) + 0.05 * (fine - 0.5), zones = 0.5 + 0.5 * sin(l * 19.0 + 1.3 * sin(l * 7.0 + 0.4)), belts = 0.5 + 0.5 * sin(l * 43.0 + 2.0);
  vec3 tone = mix(vec3(0.13, 0.035, 0.42), vec3(0.42, 0.19, 0.86), smoothstep(0.20, 0.85, zones + 0.35 * (fine - 0.3))); tone = mix(tone, vec3(0.075, 0.02, 0.27), 0.6 * smoothstep(0.55, 0.95, belts) * (0.5 + swirl)); tone = mix(tone, vec3(0.70, 0.45, 0.95), 0.35 * smoothstep(0.6, 0.95, abs(lat)));
  float day = dot(n, sun), lit = smoothstep(-0.12, 0.35, day) * (0.10 + 0.95 * max(day, 0.0)), t = -dot(n, pole) / dot(sun, pole); vec3 q = n + sun * t; if (t > 0.0) lit *= 1.0 - 0.78 * rings(length(q));
  vec3 globe = tone * (lit * 1.25 + 0.030) + vec3(0.42, 0.16, 1.0) * pow(1.0 - n.z, 2.4) * (0.16 + 0.85 * smoothstep(-0.3, 0.6, day));
  float inside = smoothstep(1.0 + px, 1.0 - px, r); vec3 P = vec3(p.x, p.y, -p.y * cI / sI); float d = length(P), dust = rings(d), along = dot(P, sun), miss = sqrt(max(0.0, d * d - along * along)), shade = along < 0.0 ? smoothstep(0.96, 1.03, miss) : 1.0;
  vec3 ring = mix(vec3(0.50, 0.16, 1.0), vec3(0.85, 0.55, 1.0), 0.5 + 0.5 * sin(d * 37.0)) * (0.14 + 0.95 * shade); float w = max(0.016, fwidth(d) * 0.7), neon = exp(-pow((d - 1.99) / w, 2.0)) + 0.55 * exp(-pow((d - 1.36) / w, 2.0)); ring += vec3(0.75, 0.35, 1.0) * 1.3 * neon * (0.3 + 0.7 * shade); dust = clamp(dust + neon, 0.0, 1.0);
  float front = step(p.y, 0.0), a = dust * 0.92 * (front > 0.5 ? 1.0 : 1.0 - inside); vec3 air = vec3(0.36, 0.13, 0.95) * 0.24 * exp(-max(0.0, r - 1.0) * 6.0) * smoothstep(1.7, 1.0, r) * (1.0 - inside);
  c = vec4(mix(air, globe, inside), inside); c = vec4(ring * a, a) + c * (1.0 - a); c.rgb *= ${(o.light ?? 1).toFixed(3)};`, {}, /* glsl */`
  float rings(float d) { float a = smoothstep(1.33, 1.38, d) * smoothstep(2.02, 1.97, d); a *= 1.0 - 0.9 * smoothstep(1.62, 1.64, d) * smoothstep(1.71, 1.69, d); a *= 0.62 + 0.38 * sin(d * 61.0) * sin(d * 23.0 + 1.0) + 0.2 * sin(d * 140.0); return clamp(a, 0.0, 1.0); }`)
