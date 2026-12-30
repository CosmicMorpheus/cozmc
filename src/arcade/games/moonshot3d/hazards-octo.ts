import { BufferAttribute, BufferGeometry, DataTexture, FloatType, InstancedBufferAttribute, InstancedMesh, Matrix4, NearestFilter, Object3D, RGBAFormat } from 'three'
import { type Kit, type MoonFrame, pin, subject, Y } from './contract'
import { KEPT_SUN, litBy } from '../../gfx/night'
import { map, type Painter, type Patch, patched, shadowOf } from './hazards-bake'
import { ball } from './hazards-rock'

/* ============================================================
   THE OCTOPUS: one draw call for all of them. The body is modelled as
   a solid in a shader at load (mantle, eye mounds, siphon,
   web) and drawn as a ball of corners pushed out to it. The eight arms
   are tubes along curves: this file moves ten points for each arm, the
   shader bends the tube, and a strip of its own carries the suckers.
   All that moves is in one small picture, `pose`, a row for each octopus.

   Measured from the ground: the game tests a circle of radius 5, 6 up.
   The mantle fills it; arms may reach further.
   ============================================================ */
const ARMS = 8, POINTS = 10, ROW = ARMS * POINTS * 2 + 4, MOST = 16
/* Shared by the pictures and the live shader. C: where the body's directions start. */
const BODY = /* glsl */`
const vec3 C = vec3(0.0, 5.0, -0.4); const float NEAR = 1.6, SPAN = 6.6;
const vec3 EYE = vec3(2.95, 6.15, 2.0); const float ROUND = 1.42;
const vec3 AHEAD = normalize(vec3(0.72, 0.02, 1.0)), ASIDE = normalize(vec3(1.0, 0.0, -0.72)), ABOVE = cross(AHEAD, ASIDE);`
const FORM = BODY + /* glsl */`
float egg(vec3 p, vec3 r) { float a = length(p / r), b = length(p / (r * r)); return a * (a - 1.0) / b; }
float rod(vec3 p, vec3 a, vec3 b, float ra, float rb) { vec3 q = p - a, d = b - a; float h = clamp(dot(q, d) / dot(d, d), 0.0, 1.0); return length(q - d * h) - mix(ra, rb, h); }
vec2 tip(vec2 p, float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)) * p; }
/** Where in the socket: x outward, y up, z ahead, in eye sizes */
vec3 socket(vec3 p) { vec3 e = vec3(abs(p.x), p.yz) - EYE; return vec3(dot(e, ASIDE), dot(e, ABOVE), dot(e, AHEAD)) / ROUND; }
/** Above 0 between the lids. Heavy and level: an animal's eye, half shut, with no mood in it. */
float between(vec2 q, float wide) { float s = max(0.0, 1.0 - q.x * q.x * 1.16); return min((0.30 + 0.05 * q.x + 0.30 * wide) * sqrt(s) - q.y, q.y + 0.50 * s); }
float solid(vec3 p, bool fine) {
  vec3 w = p + 0.22 * vec3(n3(p * 0.42, 1), n3(p * 0.42, 2), n3(p * 0.42, 3));
  vec3 m = w - vec3(0.55, 7.35, -1.7); m.yz = tip(m.yz, 0.62); m.xy = tip(m.xy, -0.30);
  float sag = 1.0 + 0.16 * m.y / 4.0 + 0.05 * sin(m.y * 1.3 + 0.6);
  float d = egg(m / vec3(sag, 1.0, sag), vec3(3.55, 4.75, 3.75));         // the mantle: a heavy sack, tipped back
  vec3 s = vec3(abs(w.x), w.yz);
  d = smin(d, egg(s - vec3(0.0, 4.75, 0.9), vec3(3.0, 2.3, 2.75)), 1.5);    // head
  float web = max(length(w.xz * vec2(1.0, 1.08) - vec2(0.0, -0.1)) - (2.15 + 2.7 * pow(clamp((4.6 - w.y) / 4.3, 0.0, 1.25), 1.6) + 0.55 * cos(atan(w.z, w.x) * 8.0 - 0.9) * smoothstep(3.6, 1.0, w.y)), abs(w.y - 2.6) - 1.9) * 0.72;
  d = smin(d, web, 1.3);
  d = smin(d, length(vec3(abs(p.x), p.yz) - EYE) - ROUND * 1.12, 0.85);      // eye mounds
  d = smin(d, rod(s, vec3(1.9, 7.15, 2.2), vec3(3.5, 7.2, 1.2), 0.42, 0.40), 0.7);      // one loose fold over each mound, level
  d = smin(d, rod(w, vec3(-2.2, 3.7, 1.8), vec3(-3.35, 3.05, 3.05), 0.75, 0.42), 0.5); d = max(d, -(length(p - vec3(-3.75, 2.85, 3.4)) - 0.55));   // siphon
  if (fine) {
    float top = smoothstep(3.5, 8.0, p.y), front = smoothstep(-1.0, 2.0, p.z); vec3 e = socket(p); float gap = between(e.xy, 0.35), eye = step(0.0, e.z) * smoothstep(-0.55, 0.0, gap);
    // folds: down the mantle, across the brow and between the eyes, round the lids
    d += 0.10 * abs(n3(vec3(p.x * 0.9, p.y * 0.35, p.z * 0.9) + 3.0, 6)) * top + 0.09 * abs(n3(p * vec3(0.8, 2.6, 0.8), 7)) * (1.0 - top);
    d += 0.075 * sin(p.y * 7.0 + 2.0 * abs(p.x) + 2.0 * n3(p * 1.3, 8)) * smoothstep(1.5, 0.4, abs(p.x)) * smoothstep(4.2, 5.2, p.y) * smoothstep(7.4, 6.2, p.y) * front;
    d -= step(0.0, e.z) * (0.17 * exp(-sq((gap + 0.10) / 0.085)) - 0.10 * exp(-sq((gap + 0.27) / 0.06)) + 0.06 * exp(-sq((gap + 0.40) / 0.06)));
    // skin: warts of every size, with ring-shaped creases between them
    float rough = 1.0 - eye; vec3 a = cell3(p * 1.25, 11), b = cell3(p * 3.1, 12), c = cell3(p * 6.5, 13);
    float wart = pow(1.0 - smoothstep(0.0, 0.48, a.x), 1.6) * step(0.55, a.z) * top;
    d -= rough * (0.24 * wart + 0.045 * (1.0 - smoothstep(0.0, 0.62, b.x)) * smoothstep(-0.15, 0.25, n3(p * 0.7, 14)) + 0.010 * (1.0 - smoothstep(0.0, 0.7, c.x)));
    d += rough * 0.03 * (1.0 - smoothstep(0.0, 0.10, b.y - b.x));
  }
  return d;
}
float outTo(vec3 d) { float r = NEAR + SPAN; for (int i = 0; i < 34; i++) { float s = solid(C + d * r, false); r -= s * 0.8; if (s < 0.004) break; } return clamp(r, NEAR, NEAR + SPAN); }`
const SKIN = FORM + /* glsl */`
vec4 paint(vec3 d) {
  float r = outTo(d); vec3 p = C + d * r; const vec2 e = vec2(0.022, 0.0);
  vec3 n = normalize(vec3(solid(p + e.xyy, true) - solid(p - e.xyy, true), solid(p + e.yxy, true) - solid(p - e.yxy, true), solid(p + e.yyx, true) - solid(p - e.yyx, true)));
  return vec4(n * 0.5 + 0.5, (r - NEAR) / SPAN);
}`
/** r: colour, dark maroon to pale; g: light that reaches the folds; b: wetness; a: veins */
const MOTTLE = /* glsl */`
float mottle(vec3 p, float pale) {
  float big = fbm3(p * 0.55 + 2.0, 4, 61), net = cell3(p * 1.9 + 0.35 * vec3(n3(p * 2.0, 5), n3(p * 2.0, 6), 0.0), 62).x, dots = cell3(p * 7.5, 63).x, flecks = cell3(p * 3.3 + 4.0, 65).x;
  float v = 0.45 + 1.05 * big + 0.24 * (net - 0.45);
  v -= 0.16 * (1.0 - smoothstep(0.10, 0.34, dots)) * smoothstep(-0.25, 0.25, n3(p * 0.9, 64)); v += 0.22 * (1.0 - smoothstep(0.08, 0.24, flecks)) * smoothstep(0.0, 0.3, big + 0.15);
  return v + pale;
}`
const TONE = FORM + MOTTLE + /* glsl */`
vec4 paint(vec3 d) {
  float r = outTo(d); vec3 p = C + d * r; const vec2 e = vec2(0.05, 0.0);
  vec3 n = normalize(vec3(solid(p + e.xyy, false) - solid(p - e.xyy, false), solid(p + e.yxy, false) - solid(p - e.yxy, false), solid(p + e.yyx, false) - solid(p - e.yyx, false)));
  float open = 1.0; for (int i = 1; i <= 4; i++) { float s = 0.16 * float(i * i); open -= max(0.0, s - solid(p + n * s, true)) * 0.62 / float(i * i) ; }
  vec3 q = socket(p); float gap = between(q.xy, 0.35), near = step(0.0, q.z) * smoothstep(1.0, 0.0, -gap);
  float v = mottle(p, -0.22 * smoothstep(5.0, 9.0, p.y) + 0.40 * smoothstep(5.6, 2.0, p.y));      // dark above, pale below, as sea animals are
  v = mix(v, 0.80, 0.55 * smoothstep(0.12, 0.34, fbm3(p * 0.42 + 21.0, 3, 77)) * smoothstep(0.35, 0.75, cell3(p * 2.2, 78).x + 0.35));                // old chalky patches
  float wart = (1.0 - smoothstep(0.0, 0.45, cell3(p * 1.25, 11).x)) * step(0.55, cell3(p * 1.25, 11).z) * smoothstep(3.5, 8.0, p.y); v += 0.24 * wart;
  float bars = smoothstep(0.15, 0.55, sin(atan(q.y, q.x) * 9.0 + n3(p * 2.0, 9) * 2.0)) * near; v -= 0.24 * bars + 0.10 * near;   // dark rays round the eyes
  v = mix(v, 0.02, step(0.0, q.z) * smoothstep(-0.16, 0.02, gap));
  return vec4(clamp(v, 0.0, 1.0), clamp(open, 0.08, 1.0), clamp(0.5 + fbm3(p * 1.6, 3, 71), 0.0, 1.0), 1.0 - smoothstep(0.0, 0.055, abs(n3(p * 1.1 + 5.0, 72))));
}`
/** An arm, unrolled: along it, and round it (0 and 1 on its back, 0.5 between the two rows of suckers). rg: relief, b: colour, a: light that reaches the folds */
const RADIUS = /* glsl */`float thick(float u) { return 1.62 * pow(1.0 - u, 1.18) + 0.10 + 0.30 * exp(-u * 9.0); }`
const LONG = 18
const STRIP = MOTTLE + RADIUS + /* glsl */`
const float LONG = ${LONG}.0;
float along(float u) { float s = 0.0; for (int i = 0; i < 24; i++) s += 1.0 / thick(u * (float(i) + 0.5) / 24.0); return s * u / 24.0 * LONG; }   // lengths of the arm's own thickness
vec4 cups(vec2 uv, float w) {                                             // height, edge light, cup, and how much this is the soft underside
  float side = abs(uv.y - 0.5) * 6.2831853, under = 1.0 - smoothstep(0.95, 1.30, side), h = 0.0, rim = 0.0, cup = 0.0;
  for (int k = 0; k < 2; k++) {
    float s = k == 0 ? -1.0 : 1.0, q = w / 0.86 + (k == 0 ? 0.0 : 0.5), f = (fract(q) - 0.5) * 0.86, y = (uv.y - 0.5) * 6.2831853 - s * 0.44, d = length(vec2(f, y)) / 0.385;
    float lip = exp(-sq((d - 0.80) / 0.20)); h += 0.20 * lip + 0.10 * (1.0 - smoothstep(0.75, 1.05, d)) - 0.20 * (1.0 - smoothstep(0.30, 0.62, d)); rim = max(rim, lip); cup = max(cup, 1.0 - smoothstep(0.32, 0.60, d));
  }
  return vec4(h, rim, cup, under);
}
float bump(vec2 uv, float w, out vec4 k) {
  k = cups(uv, w); float a = uv.y * 6.2831853; vec3 p = vec3(cos(a), sin(a), 0.0) * 1.5 + vec3(0, 0, w * 1.5);
  float skin = 0.045 * (1.0 - smoothstep(0.0, 0.6, cell3(p * 1.5, 81).x)) + 0.012 * (1.0 - smoothstep(0.0, 0.7, cell3(p * 3.4, 82).x)) + 0.13 * pow(1.0 - smoothstep(0.0, 0.5, cell3(p * 0.7, 83).x), 2.0) - 0.05 * smoothstep(0.75, 1.0, sin(w * 5.0 + 1.5 * n3(p, 84)));
  return mix(skin, k.x + 0.012 * n3(p * 5.0, 85), k.w);
}
vec4 paint(vec2 uv) {
  float r = thick(uv.x), w = along(uv.x); vec4 k, z; const float e = 0.02;
  float x = bump(uv, w + e, z) - bump(uv, w - e, z), y = bump(uv + vec2(0, e / 6.2831853), w, z) - bump(uv - vec2(0, e / 6.2831853), w, z), h = bump(uv, w, k);
  vec3 n = normalize(vec3(-x / (2.0 * e), -y / (2.0 * e), 1.0)); float a = uv.y * 6.2831853; vec3 p = vec3(cos(a), sin(a), 0.0) * 1.35 + vec3(0, 0, w * 1.35);
  float band = 0.10 * sin(w * 1.1 + 2.0 * n3(p * 0.6, 91));
  float v = mix(mottle(p, band - 0.02), 0.80 + 0.12 * n3(p * 1.6, 92), k.w); v = mix(v, 0.97, k.y * k.w * 0.9); v = mix(v, 0.36, k.z * k.w);
  float open = mix(0.82 + h * 1.6, 0.86 + 0.3 * k.y - 0.62 * k.z, k.w) - 0.35 * exp(-sq((abs(uv.y - 0.5) * 6.2831853 - 1.12) / 0.10));
  return vec4(n.xy * 0.5 + 0.5, clamp(v, 0.0, 1.0), clamp(open, 0.1, 1.0));
}`

/* ---------------- moving it ---------------- */
const MOVE = RADIUS + BODY + /* glsl */`
uniform highp samplerCube uForm; uniform highp sampler2D uPose; attribute float row, part; varying vec3 vRest, vTurn, vN, vT; varying vec4 vPart; varying vec2 vEyes;
vec4 pose(int i) { return texelFetch(uPose, ivec2(i, int(row + 0.5)), 0); }
vec3 bend(vec3 p, vec3 a) {
  vec3 s = sin(a), c = cos(a); p.yz = vec2(c.x * p.y - s.x * p.z, s.x * p.y + c.x * p.z); p.xz = vec2(c.y * p.x + s.y * p.z, -s.y * p.x + c.y * p.z); p.xy = vec2(c.z * p.x - s.z * p.y, s.z * p.x + c.z * p.y); return p;
}
vec3 octopus() {
  vec4 where = pose(${ROW - 4}), how = pose(${ROW - 3}), eyes = pose(${ROW - 2}), more = pose(${ROW - 1}); vPart = vec4(part, 0.0, 0.0, more.z); vEyes = eyes.xy; vRest = vec3(eyes.zw, 0.0); vTurn = vec3(0.0); vT = vec3(1, 0, 0); vN = vec3(0, 0, 1);
  if (part < 0.0) {
    vec3 d = normalize(position), p = C + d * (NEAR + SPAN * textureLod(uForm, d + vec3(0.011, 0.017, 0.023), 1.5).a); vN = d; vT = vec3(eyes.zw, 0.0);
    float up = smoothstep(1.3, 5.2, p.y), high = smoothstep(2.6, 6.2, p.y); vec3 q = p;
    vec3 m = q - vec3(0.0, 7.4, -1.3); q += m * more.x * smoothstep(5.0, 8.0, p.y) * vec3(1.0, 0.7, 1.0);
    q.xz *= 1.0 + more.y * (1.0 - up); vTurn = how.yzw * high; q = vec3(0.0, 4.2, 0.0) + bend(q - vec3(0.0, 4.2, 0.0), vTurn); q.y += how.x - more.y * 6.5 * (1.0 - up) * (1.0 - up); q *= vec3(1.0 - 0.75 * more.w, 1.0 - more.w, 1.0 - 0.75 * more.w); vPart.y = how.x; vPart.z = q.y;
    return where.xyz + q * where.w;
  }
  float u = position.x, t = min(u * ${(POINTS - 3).toFixed(1)}, ${(POINTS - 3).toFixed(1)} - 0.001), f = fract(t); int i = (int(part + 0.5) * ${POINTS} + int(t)) * 2;
  float g = 1.0 - f; vec4 w = vec4(g * g * g, 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * g * g * g - 6.0 * g * g + 4.0, f * f * f) / 6.0, v = vec4(-g * g, 3.0 * f * f - 4.0 * f, 4.0 * g - 3.0 * g * g, f * f);
  vec4 a = pose(i), b = pose(i + 2), c = pose(i + 4), e = pose(i + 6);
  vec3 o = pose(i + 1).xyz * w.x + pose(i + 3).xyz * w.y + pose(i + 5).xyz * w.z + pose(i + 7).xyz * w.w;
  vec3 along = normalize(a.xyz * v.x + b.xyz * v.y + c.xyz * v.z + e.xyz * v.w); o = normalize(o - along * dot(o, along)); vec3 s = cross(along, o);
  float k = position.y * 6.2831853, r = thick(u) * where.w * (a.w * w.x + b.w * w.y + c.w * w.z + e.w * w.w), flat_ = 1.0 - 0.20 * smoothstep(0.2, 1.0, -cos(k));
  vN = cos(k) * o + sin(k) * s; vT = along; vRest = vec3(u, position.y, 0.0); vec3 at = a.xyz * w.x + b.xyz * w.y + c.xyz * w.z + e.xyz * w.w + vN * r * flat_; vPart.z = at.y;
  return at;
}`
const PLACE: Patch = { common: `@\n${MOVE}`, begin_vertex: '@\ntransformed = octopus();' }

const LOOK: Patch = {
  common: `@\n${BODY}
uniform highp samplerCube uForm, uTone; uniform highp sampler2D uArm; varying vec3 vRest, vTurn, vN, vT; varying vec4 vPart; varying vec2 vEyes;
vec3 bend(vec3 p, vec3 a) {
  vec3 s = sin(a), c = cos(a); p.yz = vec2(c.x * p.y - s.x * p.z, s.x * p.y + c.x * p.z); p.xz = vec2(c.y * p.x + s.y * p.z, -s.y * p.x + c.y * p.z); p.xy = vec2(c.z * p.x - s.z * p.y, s.z * p.x + c.z * p.y); return p;
}
vec3 flesh(float v) {
  vec3 c = mix(vec3(0.030, 0.003, 0.008), vec3(0.150, 0.009, 0.020), smoothstep(0.0, 0.28, v)); c = mix(c, vec3(0.34, 0.034, 0.050), smoothstep(0.22, 0.48, v));
  c = mix(c, vec3(0.58, 0.20, 0.19), smoothstep(0.46, 0.72, v)); return mix(c, vec3(0.78, 0.56, 0.52), smoothstep(0.70, 1.0, v));
}`,
  map_fragment: /* glsl */`
    float tone, open, wet = 0.5, vein = 0.0, eye = 0.0, amber = 0.0; vec3 bent, ball_ = vec3(0, 0, 1), iris = vec3(0.0);
    if (vPart.x < -0.5) {
      vec3 d = normalize(vN); vec4 f = textureCube(uForm, d), s = textureCube(uTone, d); tone = s.r; open = s.g; wet = s.b; vein = s.a; bent = f.xyz * 2.0 - 1.0;
      vec3 e = C + d * (NEAR + SPAN * f.a); float side = sign(e.x); e = vec3(abs(e.x), e.yz) - EYE;
      vec2 q = vec2(dot(e, ASIDE), dot(e, ABOVE)) / ROUND; float wide = vT.x, l = max(0.0, 1.0 - q.x * q.x * 1.16);
      float gap = min((0.30 + 0.05 * q.x + 0.30 * wide) * sqrt(l) - q.y, q.y + 0.50 * l), soft = fwidth(gap) + 0.012;
      eye = dot(e, AHEAD) > 0.0 ? smoothstep(-soft, soft, gap) : 0.0;
      vec3 n = vec3(q, sqrt(max(0.05, 1.0 - dot(q, q)))); vec2 look = q - vec2(vEyes.x * side, vEyes.y); float r = length(look), a = atan(look.y, look.x);
      float fibre = 0.72 + 0.28 * sin(a * 31.0 + 5.0 * sin(a * 7.0)) * smoothstep(0.1, 0.4, r) + 0.18 * sin(r * 34.0 + 3.0 * sin(a * 5.0));
      float across = min(1.0, abs(look.x) / 0.56), slit = max(abs(look.y + 0.07 * cos(look.x * 7.5) - 0.03) - (0.035 + 0.115 * sqrt(1.0 - across * across)), (abs(look.x) - 0.56) * 0.9), s1 = fwidth(slit) + 0.015;
      amber = smoothstep(0.0, s1, slit) * (1.0 - smoothstep(0.74, 0.90, r)) * smoothstep(0.0, 0.20, gap) * mix(0.35, 1.0, smoothstep(0.02, 0.42, (0.30 + 0.05 * q.x + 0.30 * wide) * sqrt(l) - q.y));
      iris = mix(vec3(1.0, 0.56, 0.06), vec3(0.70, 0.085, 0.006), smoothstep(0.15, 0.72, r)) * fibre; iris += vec3(0.9, 0.55, 0.12) * exp(-max(slit, 0.0) * 16.0) * 0.8;
      ball_ = normalize(ASIDE * n.x + ABOVE * n.y + AHEAD * n.z); ball_.x *= side; open *= smoothstep(0.3, 2.6, C.y + d.y * (NEAR + SPAN * f.a)); bent = normalize(mix(bent, ball_, eye));
      open *= mix(0.34, 1.0, smoothstep(0.6, 4.6, vPart.z - vPart.y)); bent = bend(normalize(bent), vTurn);
    } else {
      vec4 s = texture2D(uArm, vRest.xy); vec2 k = s.rg * 2.0 - 1.0; tone = s.b; open = s.a * mix(0.34, 1.0, smoothstep(0.08, 0.30, vRest.x)) * mix(0.55, 1.0, smoothstep(0.0, 2.6, vPart.z));
      vec3 n = normalize(vN), t = normalize(vT), b = cross(t, n); bent = normalize(n * sqrt(max(0.06, 1.0 - dot(k, k))) + t * k.x + b * k.y);
      tone = mix(tone, tone * 0.55, smoothstep(0.55, 1.0, vRest.x) * 0.5);
    }
    tone = clamp(tone + 0.05 * vPart.w, 0.0, 1.0);
    diffuseColor.rgb = flesh(tone) * mix(vec3(1.0), vec3(0.62, 0.40, 0.55), vein * 0.35); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.004, 0.002, 0.002) + iris * 0.16 * amber, eye);
    float dusty = (1.0 - eye) * 0.62 * smoothstep(3.4, 0.2, vPart.z) * smoothstep(0.30, 0.62, tone * 0.3 + open * 0.5); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.185, 0.17), dusty);      // moon dust on what touches the ground
    diffuseColor.rgb *= mix(vec3(0.42, 0.24, 0.30), vec3(1.0), smoothstep(0.1, 0.85, open));`,
  roughnessmap_fragment: 'float roughnessFactor = mix(mix(mix(0.46, 0.27, wet), 0.9, dusty), 0.10, eye);',
  normal_fragment_maps: 'normal = normalize((viewMatrix * vec4(bent, 0.0)).xyz);',
  aomap_fragment: /* glsl */`
    float shut = smoothstep(0.05, 0.75, open); reflectedLight.indirectDiffuse *= open * 0.6; reflectedLight.indirectSpecular *= open * open; reflectedLight.directDiffuse *= mix(0.30, 1.0, shut); reflectedLight.directSpecular *= shut;
    #if NUM_DIR_LIGHTS > 0
      // light soaks into flesh and comes out red just past the edge of the shade
      float sunny = dot(normal, directionalLights[0].direction); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.0, 0.16, 0.12) * directionalLights[0].color * ${KEPT_SUN} * 0.11 * smoothstep(-0.55, 0.05, sunny) * smoothstep(0.55, 0.0, sunny) * open * (1.0 - eye);
    #endif`,
  emissivemap_fragment: `totalEmissiveRadiance += iris * eye * amber * vT.y * 1.35;
    { float rim = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.2); totalEmissiveRadiance += vec3(1.0, 0.34, 0.36) * rim * open * smoothstep(-0.5, 0.5, normal.y + 0.3 * normal.x) * 0.95; }      // a wet edge in the red of what ends a run, light enough to stand out by brightness too
  `,
  lights_fragment_begin: litBy(),
}

/** One body and eight tubes. Arm corners: x = along it, y = round it. */
function shape(body: number, steps: number, sides: number): BufferGeometry {
  const b = ball(body, 0.28), at = [...b.attributes.position.array], part = Array(at.length / 3).fill(-1), index = [...b.index!.array]
  for (let a = 0; a < ARMS; a++) for (let i = 0; i <= steps; i++) for (let j = 0; j <= sides; j++) {
    const o = at.length / 3, n = sides + 1; at.push(i / steps, j / sides, 0); part.push(a)
    if (i < steps && j < sides) index.push(o, o + 1, o + n, o + 1, o + n + 1, o + n)
  }
  const g = new BufferGeometry(), p = new BufferAttribute(new Float32Array(at), 3)
  g.setAttribute('position', p); g.setAttribute('normal', p); g.setAttribute('part', new BufferAttribute(new Float32Array(part), 1)); g.setIndex(index); b.dispose()
  return g
}

const RAD = Math.PI / 180, clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v)), step = (a: number, b: number, v: number) => { const u = clamp((v - a) / (b - a)); return u * u * (3 - 2 * u) }
/** How each arm stands when nothing is held. at: compass angle (0 right, 90 towards us), up: how steeply it rises, hook: how far its end curls over (minus = curls up), turn: how far its suckers turn to us, long: length. */
const STAND = [
  { at: 14,  up: 104, hook: 262, turn: -78,  long: 17.5, side: 14 },  { at: 166, up: 99,  hook: 285, turn: 78, long: 16.5, side: -10 },
  { at: -42, up: 96,  hook: 205, turn: -70,  long: 19.5, side: 10 },  { at: 222, up: 100, hook: 228, turn: 70, long: 18.5, side: -16 },
  { at: 58,  up: 0,   hook: -330, turn: 24, long: 15,   side: -66 }, { at: 122, up: 0,   hook: -300, turn: -20, long: 16, side: 74 },
  { at: -14, up: 0,   hook: -290, turn: 40, long: 15.5, side: 34 },  { at: 196, up: 0,   hook: -320, turn: -40, long: 15, side: -40 },
] as const
/** How each arm holds. The first four coil round the astronaut, `far` units from the helmet's middle towards the feet, `wide` from the body's axis; mirrored when the body lies to the right. */
const HOLD = [
  { far: 9.2, wide: 5.6, way: 1, from: 200, slope: 1.6 }, { far: 12.8, wide: 7.0, way: -1, from: 170, slope: 2.6 },
  { far: 17.0, wide: 6.0, way: 1, from: 175, slope: 2.4 }, { far: 21.4, wide: 5.0, way: -1, from: 190, slope: 2.0 },
] as const
/** How much bigger than the game's circle it is drawn (the astronaut is a whole figure now, and it has to look able to hold one). When the helmet
    comes close its body sinks back to the circle's own size, so a near miss still shows a gap; the arms always reached further than the circle. */
const BIG = 1.3

export function createOctopuses({ scene, mats, tier }: Kit, p: Painter) {
  const hi = tier.triangles > 30_000, low = tier.textures < 512
  const g = hi ? shape(12, 30, 10) : low ? shape(6, 12, 5) : shape(7, 15, 5)
  const form = p.cube('hazard/octo/form', hi ? 256 : low ? 96 : 160, SKIN), tone = p.cube('hazard/octo/tone', hi ? 192 : low ? 64 : 96, TONE), arm = p.flat('hazard/octo/arm', hi ? 1024 : 512, hi ? 256 : 128, STRIP)
  const data = new Float32Array(ROW * MOST * 4), pose = new DataTexture(data, ROW, MOST, RGBAFormat, FloatType), row = new InstancedBufferAttribute(new Float32Array(MOST).map((_, i) => i), 1), u = { uForm: map(form), uTone: map(tone), uArm: map(arm), uPose: { value: pose } }
  pose.minFilter = pose.magFilter = NearestFilter; pose.needsUpdate = true; g.setAttribute('row', row); g.userData.wholeShadow = true
  const look = patched(mats.surface({ color: '#ffffff', rough: 0.4 }), 'octopus', u, PLACE, LOOK), shade = shadowOf('octopus', u, PLACE)
  const all = subject(new InstancedMesh(g, look, MOST)), m = new Matrix4(), dummy = new Object3D()
  all.customDepthMaterial = shade; all.frustumCulled = false; for (let i = 0; i < MOST; i++) all.setMatrixAt(i, m); all.count = 0; scene.add(all)
  let used = 0

  const put = (i: number, x: number, y: number, z: number, w: number) => { data[i] = x; data[i + 1] = y; data[i + 2] = z; data[i + 3] = w }
  const mix = (i: number, x: number, y: number, z: number, k: number) => { data[i] += (x - data[i]) * k; data[i + 1] += (y - data[i + 1]) * k; data[i + 2] += (z - data[i + 2]) * k }

  /** Everything about one octopus for this picture. held: seconds since it caught them (-1 = it holds no one). Allocates nothing. */
  function add(f: MoonFrame, x: number, t: number, calm: boolean, held: number) {
    if (used >= MOST) return
    const o = used * ROW * 4, hero = held >= 0 ? f.hero : null, grip = hero ? 1 - (1 - clamp(held / 0.26)) ** 3 : 0, wild = 1 + grip * 0.9, s = (w: number, a = 0) => (calm ? 0.3 * Math.sin(a) : Math.sin(t * w + a))
    pin(dummy, x, 124, -10, f)
    const near = f.hero && held < 0 && f.s.phase === 'fly' ? step(31, 16, Math.hypot(f.hero.x - x, f.hero.y - 118)) : 0, duck = (1 - 1 / BIG) * near * (1 - grip)
    const k = dummy.scale.x * BIG * (1 + 0.10 * grip), bx = dummy.position.x, by = dummy.position.y, bz = dummy.position.z, rise = grip * 11.4 + 0.22 * s(2.1), flare = grip * -0.42
    const tx = hero ? clamp((hero.x - x) / 12, -1, 1) : f.hero ? clamp((f.hero.x - x) / 60, -1, 1) : -0.5, ty = hero ? -1 : f.hero ? clamp((Y(f.hero.y) - 8) / 70, -0.3, 1) : 0.1
    const b = o + (ROW - 4) * 4
    put(b, bx, by, bz, k); put(b + 4, rise, grip * 0.42 - 0.05 + 0.03 * s(1.7), tx * 0.22, 0.04 * s(1.3, 1) + grip * 0.05 * s(9))
    put(b + 8, tx * 0.17, ty * 0.16, 0.30 + 0.45 * grip + 0.08 * s(1.9, 2), 2.3 + 0.6 * grip + 0.25 * s(3.1)); put(b + 12, 0.022 * s(2.6), flare, grip, duck)

    for (let a = 0; a < ARMS; a++) {
      const w = STAND[a], root = o + a * POINTS * 8, brace = a === 4 || a === 5 ? grip : 0, over = a > 5 ? grip : 0, tall = w.up || over * 98, hook = w.hook * (1 - over) + over * 225, az0 = (w.at + brace * (a === 4 ? -38 : a === 5 ? 38 : 0)) * RAD, up = 2.0 + rise, long = (w.long + 1.1) * (1 + 0.42 * brace) / (POINTS - 3), beat = a * 1.7, spread = 1 + flare * 0.8
      // from the web outwards, turning a little at every step: a curve with a wave running down it
      let px = Math.cos(az0) * 0.5 * spread, py = up, pz = Math.sin(az0) * 0.5 * spread - 0.3
      for (let i = 0; i < POINTS; i++) {
        const q = (i - 1) / (POINTS - 3), l = clamp(q), wave = (6 + 26 * l) * (1 - 0.7 * brace) * s(1.9 * wild, beat - q * 4.2), swing = (4 + 24 * l * l) * s(1.3 * wild, beat * 2.1 - q * 3)
        const lift = tall * step(-0.05, 0.42, q), curl = clamp((q - (w.up ? 0.46 : 0.34 + 0.36 * brace + 0.12 * over)) / (w.up ? 0.54 : 0.66 - 0.36 * brace - 0.12 * over)) ** 1.35 * hook * (1 - 0.35 * brace) * (1 + 0.10 * s(1.1, beat)), drop = w.up ? 0 : -(1 - over) * (20 * step(0.42, 0.2, q) + 72 * grip * step(0.80, 0.62, q)) * step(0.0, 0.14, q)
        const e = ((w.up ? 6 : 8) + lift + drop - curl + wave) * RAD, az = az0 + (w.side * l * l * (1 - brace) + swing * (1 - 0.7 * brace)) * RAD, ce = Math.cos(e), se = Math.sin(e), ca = Math.cos(az), sa = Math.sin(az)
        const j = root + i * 8, r = 1.5 * (1 - l) ** 1.2 + 0.1
        const y = Math.max(py, (r + 0.05) - by)
        put(j, bx + px * k, by + y * k, bz + pz * k, 1)
        // which way its back faces: turned about the arm so that the suckers show
        const tw = w.turn * RAD * step(0.1, 0.5, q), c = Math.cos(tw), v = Math.sin(tw), nx = -se * ca, ny = ce, nz = -se * sa
        const lx = se * nz - ce * sa * ny, ly = ce * sa * nx - ce * ca * nz, lz = ce * ca * ny - se * nx
        put(j + 4, nx * c + lx * v, ny * c + ly * v, nz * c + lz * v, 0)
        px += ce * ca * long; py = y + se * long; pz += ce * sa * long
      }
    }
    if (hero) {
      const side = -hero.look, hy = Y(hero.y), behind = -(4 + 8 * step(0.45, 0.1, held)), n = Math.hypot(1, 0.22, 0.1), ax = side / n, ay = -0.22 / n, az = 0.1 / n   // the line from helmet to feet
      // two directions across it: towards us, and up
      let ex = -ax * az, ey = -ay * az, ez = 1 - az * az; const el = Math.hypot(ex, ey, ez); ex /= el; ey /= el; ez /= el
      const fx = ay * ez - az * ey, fy = az * ex - ax * ez, fz = ax * ey - ay * ex
      for (let h = 0; h < 4; h++) {
        const a = side > 0 ? h : h ^ 1, w = HOLD[h], root = o + a * POINTS * 8, late = 0.035 * h, z = clamp((held - late) / 0.22), go = calm ? 1 : 1 - (1 - z) ** 2 * (1 - 1.6 * z), squeeze = calm ? 0 : 0.12 * s(7, h * 2)
        for (let i = 3; i < POINTS; i++) {
          const q = (i - 3) / (POINTS - 4), th = (w.from + w.way * (i - 3) * 60) * RAD, wide = (w.wide + squeeze + (i === POINTS - 1 ? 1.1 : 0)) / 0.84, far = w.far + (q - 0.5) * w.slope, c = Math.cos(th), v = Math.sin(th), j = root + i * 8
          const rx = ex * c + fx * v, ry = ey * c + fy * v, rz = ez * c + fz * v
          mix(j, hero.x + ax * far + rx * wide, Math.max(0.9, hy + ay * far + ry * wide), behind + az * far + rz * wide, go); mix(j + 4, rx, ry, rz, go); data[j + 3] = 1 + go * (0.35 + 0.75 * q)
        }
        for (let i = 2; i < 3; i++) { const j = root + i * 8, e = root + 3 * 8, d = root + 8; mix(j, (data[d] + data[e]) / 2, (data[d + 1] + data[e + 1]) / 2 + 1.5, (data[d + 2] + data[e + 2]) / 2 - 1, go); mix(j + 4, (data[d + 4] + data[e + 4]) / 2, (data[d + 5] + data[e + 5]) / 2, (data[d + 6] + data[e + 6]) / 2, go) }
      }
    }
    used++
  }
  return {
    start() { used = 0 }, add,
    finish() { all.count = used; if (used) pose.needsUpdate = true },
    dispose() { for (const o of [g, form, tone, arm, pose, look, shade, all]) o.dispose() },
  }
}
