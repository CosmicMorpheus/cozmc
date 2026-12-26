import {
  CircleGeometry, ClampToEdgeWrapping, CustomBlending, DataTexture, DataUtils, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, RedFormat, RingGeometry, ShaderMaterial,
} from 'three'
import { map, type Painter } from './hazards-bake'
import { type Kit, subject, Y } from './contract'

/* ============================================================
   THE BLACK HOLE. Light really bends here: createHole() follows light
   past a black hole (Schwarzschild) once at load and keeps where each
   ray is after every angle. The shader looks up where a ray meets the
   hot disc, first in front and then behind, so the disc's far side
   stands up over the shadow and its underside shows below, as in the
   scientific films.

   The game's three distances are drawn exactly:
     36  the pull begins    torn wisps of dust, no line
     16  slingshot          three streams of green gas with slim arrowheads, running round
      6  the point of no return: the shadow's own edge, a broken white-hot line with barbs pointing in
   Sizes in the shader are game units; the hole itself is measured in
   its own radii (`HOLE` game units each).
   ============================================================ */
const MOST = 16, RAYS = 256, TURNS = 384, FAR = 16, SWEEP = Math.PI * 3.5
/** How close light at sideways distance b (from the middle) is after going round by some angle: 1 / distance, 0 once it is away again, 1.5 inside. */
function bent(): DataTexture {
  const d = new Uint16Array(RAYS * TURNS), b0 = Math.sqrt(27) / 2, fine = 4, step = SWEEP / TURNS / fine
  for (let i = 0; i < RAYS; i++) {
    const k = (i + 0.5) / RAYS * 2 - 1, b = Math.max(0.02, k < 0 ? b0 * (1 - k * k) : b0 + (FAR - b0) * k * k)   // most rays near the edge of the shadow, where they change fastest
    let u = 0, v = 1 / b, gone = 0                                        // u'' = -u + 1.5 u² (one radius = 1)
    for (let j = 0; j < TURNS; j++) {
      d[j * RAYS + i] = DataUtils.toHalfFloat(gone ? (gone > 1 ? 1.5 : 0) : u)
      for (let q = 0; q < fine && !gone; q++) { v += (-u + 1.5 * u * u) * step * 0.5; u += v * step; v += (-u + 1.5 * u * u) * step * 0.5; if (u > 1.5) gone = 2; else if (u < 0) gone = 1 }
    }
  }
  const t = new DataTexture(d, RAYS, TURNS, RedFormat, HalfFloatType)
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true
  return t
}
/** Gas drawn out into threads by its own turning; tiles both ways. r: fine threads, g: broad knots, b: dust, a: sparks */
const GAS = /* glsl */`
vec3 roll(vec2 uv, float k) { float a = uv.x * 6.2831853; return vec3(vec2(cos(a), sin(a)) * k, 0.0); }
float thread(vec2 uv, float along, float across, int s) {                 // round in x, tiles in y by blending with itself
  vec3 p = roll(uv, along); float a = fbm3(p + vec3(0, 0, uv.y * across), 5, s), b = fbm3(p + vec3(0, 0, (uv.y - 1.0) * across), 5, s);
  return mix(a, b, smoothstep(0.8, 1.0, uv.y));
}
vec4 paint(vec2 uv) {
  float warp = thread(uv, 1.3, 4.0, 11) * 0.05;
  return vec4(0.5 + 1.15 * thread(uv + vec2(0, warp), 1.0, 46.0, 3), 0.5 + 1.2 * thread(uv + vec2(0, warp * 2.0), 1.6, 9.0, 21), 0.5 + 1.1 * thread(uv, 5.0, 12.0, 31), smoothstep(0.30, 0.62, thread(uv, 9.0, 90.0, 41) * 1.6));
}`

/* The point of no return: a white-hot broken ring with barbs that point inward, beating slowly. Its form says no as clearly as its colour. */
const BARRIER = /* glsl */`
vec4 barrier(float r, float turn, float t) {
  float in_ = CAUGHT - r, go = turn * 26.0 + t * 0.05, id = floor(go), rnd = fract(sin(mod(id, 26.0) * 12.9898) * 43758.5453), f = fract(go) - 0.5 - (rnd - 0.5) * 0.4 + in_ * 0.10;
  float beat = 0.8 + 0.2 * sin(t * 4.0), len = 0.7 + 1.5 * rnd, wide = 0.30 * max(0.0, 1.0 - in_ / len), soft_ = px * 0.5 + 0.02, ang = px * 1.6 + 0.02;
  float line_ = exp(-pow((in_ + 0.02) / max(0.13, px * 0.6), 2.0)) * (0.55 + 0.45 * sin(turn * 44.0 + 3.0 * sin(turn * 18.85 + t * 0.6)));
  float barb = smoothstep(wide + ang, max(0.0, wide - ang), abs(f)) * smoothstep(-soft_, soft_, in_) * smoothstep(len, len * 0.6, in_);
  float a = clamp(line_ * 1.1 + barb * 0.9, 0.0, 1.0);
  return vec4(mix(vec3(1.15, 0.10, 0.02), vec3(2.2, 1.0, 0.45), clamp(line_ + exp(-max(in_, 0.0) * 2.2) * barb * 0.7, 0.0, 1.0)) * beat, 1.0) * a;
}`
const SHADER = /* glsl */`
uniform highp sampler2D uBent, uGas; varying vec2 at; varying vec3 vNow;
const float TAU = 6.2831853, HOLE = CAUGHT / 2.5980762, INNER = 2.35, OUTER = 5.9;
float px;
void over(inout vec4 c, vec3 rgb, float a) { c = vec4(rgb * a, a) + c * (1.0 - a); }
float line(float d, float half_) { return smoothstep(half_ + px * 0.6, half_ - px * 0.6, abs(d)) * min(1.0, 2.0 * half_ / px + 0.25); }
float sq(float x) { return x * x; }
float rnd(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
/** 1 / distance after going round by \`turn\`, for light at sideways distance b */
float reach(float b, float turn) {
  const float edge = 2.5980762; float k = b < edge ? -sqrt(max(0.0, 1.0 - b / edge)) : sqrt((b - edge) / (${FAR.toFixed(1)} - edge));
  return texture2D(uBent, vec2(k * 0.5 + 0.5, turn / ${SWEEP.toFixed(6)})).r;
}
/** Hotter = whiter, as with real glowing gas; the coolest is a deep red. */
vec3 heat(float t) {
  vec3 c = mix(vec3(0.30, 0.018, 0.004), vec3(0.86, 0.115, 0.012), smoothstep(0.10, 0.42, t));
  c = mix(c, vec3(1.35, 0.52, 0.085), smoothstep(0.38, 0.72, t));
  return mix(c, vec3(1.9, 1.62, 1.12), smoothstep(0.66, 1.12, t));
}
/** The gas where a ray meets the disc: u = 1 / distance, a = angle in the disc, side = which way round the light goes. */
vec4 gas(float u, vec2 q, float t, float side, float eat) {
  float r = 1.0 / max(u, 0.05);
  vec2 way = vec2(-q.y, q.x) / max(dot(q, q), 1e-4) / TAU; float along = max(abs(dot(dFdx(q), way)), abs(dot(dFdy(q), way))), out_ = fwidth(r) * 0.16;
  if (r > OUTER || r < 2.0) return vec4(0.0);
  float a = atan(q.y, q.x) / TAU, x = (r - INNER) / (OUTER - INNER), spin = 1.05 / (r * sqrt(r));
    // the inside runs ahead of the outside: two copies, each wound up from fresh in turn, so it never smears
  vec4 n = vec4(0.0);
  for (int i = 0; i < 2; i++) {
    float f = fract(t / 9.0 + float(i) * 0.5), w = 1.0 - abs(2.0 * f - 1.0);
    n += w * textureGrad(uGas, vec2(a + spin * (f - 0.5) * 9.0 * 0.62 + float(i) * 0.37, r * 0.16 + float(i) * 0.43), vec2(along, 0.0), vec2(0.0, out_));
  }
  float body = smoothstep(-0.02, 0.07, x) * smoothstep(1.0, 0.45, x);
  float threads = 0.30 + 1.25 * smoothstep(0.25, 0.80, n.r), knots = 0.45 + 0.95 * smoothstep(0.2, 0.8, n.g);
  float dens = body * threads * knots;
  float speed = sqrt(0.5 * u * u * u), doppler = sqrt(max(0.05, 1.0 - 1.5 * u)) / (1.0 - speed * side * 0.98) * 1.28;   // light from gas coming towards us is brighter and hotter
  float hot = pow(INNER / r, 1.15) * doppler * (0.82 + 0.3 * (n.r - 0.5)) * (1.0 + 0.4 * eat);
  vec3 c = heat(hot) * min(1.6, doppler * doppler) * (0.42 + 0.78 * threads * knots);
  return vec4(c * (1.0 + 1.1 * smoothstep(0.85, 1.4, hot)), clamp(dens * (1.25 + 0.5 * eat), 0.0, 1.0));
}
${BARRIER}
void main() {
  float t = vNow.x, live = 1.0 - vNow.y, eat = vNow.z < 0.0 ? 0.0 : exp(-vNow.z * 1.7);
  float r = length(at), turn = atan(at.y, at.x) / TAU + 0.5; vec2 dir = at / max(r, 1e-3); px = max(fwidth(at.x), fwidth(at.y));
  if (r > REACH + 1.2) discard;
  vec4 c = vec4(0.0);
  over(c, vec3(0.0025, 0.0022, 0.0055), mix(0.55, 0.92, live) * smoothstep(mix(16.0, 27.0, live), 11.0, r));   // space darkens towards it

  /* stars behind it, pulled round into arcs: each pixel shows the piece of sky its light came from */
  float ring = 10.4, from = r - ring * ring / max(r, 1.0) * (1.0 - 0.22 * r / REACH) + 7.0 * eat * exp(-sq((r - 6.0 - max(vNow.z, 0.0) * 40.0) / 3.0)), far = smoothstep(26.0, 17.0, r) * smoothstep(CAUGHT, CAUGHT + 1.5, r) * mix(0.10, 1.0, live);
  vec2 sky = dir * from; float stretch = max(0.12, abs(from) / r), across = 1.0 + ring * ring / (r * r);
  for (int k = 0; k < 2; k++) {
    float size = k == 0 ? 3.1 : 1.7; vec2 g = sky / size + float(k) * 17.0, id = floor(g), w = (fract(g) - 0.5 - (vec2(rnd(id), rnd(id + 7.7)) - 0.5) * 0.6) * size;
    float on = rnd(id + 3.3), wide = max(px * 0.55, k == 0 ? 0.085 : 0.06);
    vec2 s = vec2(dot(w, dir) / across, dot(w, vec2(-dir.y, dir.x)) / stretch);   // back to how it looks on the screen
    s.y *= 0.40;
    float lit = exp(-dot(s, s) / (wide * wide)) * pow(smoothstep(k == 0 ? 0.62 : 0.72, 1.0, on), 1.7) * min(1.0, 0.11 / wide);
    c.rgb += mix(vec3(0.72, 0.82, 1.0), vec3(1.0, 0.80, 0.62), rnd(id + 9.1)) * lit * (k == 0 ? 1.3 : 0.55) * far;
  }

  if (live > 0.5) {
    /* dust drawn in: long thin streaks that wind tighter and glow warmer */
    float wind = turn + 0.62 * log(r / REACH), fall = r * 0.022 + t * 0.055 * (1.0 + 6.0 / r);
    vec2 uv = vec2(wind * 1.0 - t * 0.012, fall), dx = dFdx(at), dy = dFdy(at); float g = px / (TAU * r);
    vec4 n = textureGrad(uGas, uv.yx * vec2(1.0, 1.0), vec2(px * 0.03, 0.0), vec2(0.0, g)), n2 = textureGrad(uGas, vec2(fall * 0.5 + 0.3, wind * 2.0 + 0.2), vec2(px * 0.02, 0.0), vec2(0.0, g * 2.0));
    float streak = pow(smoothstep(0.52, 0.86, n.r), 1.6) * smoothstep(0.25, 0.75, n.g) + 0.6 * pow(smoothstep(0.56, 0.9, n2.r), 2.0);
    float zone = smoothstep(REACH - 1.0, 21.0, r) * smoothstep(10.0, 17.0, r);
    c.rgb += mix(vec3(0.95, 0.46, 0.22), vec3(0.26, 0.30, 0.62), smoothstep(14.0, 27.0, r)) * streak * zone * 0.62;
    float haze = exp(-max(0.0, r - 9.0) * 0.26); c.rgb += vec3(0.34, 0.085, 0.022) * haze * 0.24 * (0.7 + 0.6 * n.g);

    /* where the pull begins: no line, only torn wisps of dust that start there and nowhere further out */
    c.rgb += vec3(0.34, 0.38, 0.66) * smoothstep(REACH, REACH - 1.2, r) * smoothstep(REACH - 8.0, REACH - 1.2, r) * (0.0 + 0.40 * pow(smoothstep(0.42, 0.85, n.g), 1.5) * smoothstep(0.35, 0.75, n.r));

    /* the good ring: three streams of lit gas that ride round at the exact distance, thin and torn behind, bright at the front, with slim arrowheads in them */
    float go = turn - t * 0.045, third = fract(go * 3.0), gone = abs(r - SLING), arc = smoothstep(0.02, 0.75, third) * smoothstep(0.93, 0.86, third);
    vec4 wisp = textureGrad(uGas, vec2(go * 1.0, r * 0.30), vec2(px / (TAU * r), 0.0), vec2(0.0, px * 0.30));
    float torn = smoothstep(0.30, 0.72, wisp.r), broad = mix(0.30, 1.05, third), body_ = exp(-sq((r - SLING - (wisp.g - 0.5) * 1.2) / broad)) * (0.06 + 1.1 * torn * torn), core_ = exp(-sq((r - SLING - (wisp.g - 0.5) * 0.5) / max(0.11, px * 0.65))) * (0.15 + 0.85 * torn);
    float arrow = (fract(go * 12.0 + 0.5) - 0.5) * TAU * SLING / 12.0, tip = (1.0 - smoothstep(-px * 0.5, px * 0.5 + 0.12, max(abs(arrow + gone * 1.6 - 0.9) - 0.22, gone - 1.05))) * step(0.12, third) * step(third, 0.88);
    c.rgb *= 1.0 - 0.5 * smoothstep(2.2, 0.4, gone) * arc;
    c.rgb += vec3(0.05, 0.80, 0.42) * body_ * arc * 0.85 + vec3(0.30, 1.35, 0.85) * core_ * arc * arc;
    over(c, vec3(0.26, 1.45, 0.88) * (0.8 + 0.4 * third), tip * (0.35 + 0.65 * arc));
  }

  /* the disc: tipped towards us by about 13 degrees and rolled a little */
  const float LEAN = 0.235; const vec2 ALONG = vec2(0.968, 0.250);
  vec2 q = vec2(dot(at, ALONG), dot(at, vec2(-ALONG.y, ALONG.x))) / HOLE; float b = length(q);
  // where the ray's own plane cuts the disc: the angle from us, round the hole
  float up = q.y / max(b, 1e-3), first = atan(LEAN, -up * 0.972); if (first < 0.0) first += TAU * 0.5;
  float u1 = reach(b, first), u2 = reach(b, first + TAU * 0.5), u3 = reach(b, first + TAU);
  float ca = cos(first), sa = sin(first); vec2 dq = q / max(b, 1e-3);
  vec2 h = vec2(sa * dq.x, ca * 0.972 - sa * dq.y * LEAN);                // the place in the disc, as a direction
  float side = -q.x * 0.97;
  vec4 one = gas(u1, h / max(u1, 0.05), t, side, eat), two = gas(u2, -h / max(u2, 0.05), t, side, eat);
  vec4 three_ = gas(u3, h / max(u3, 0.05), t, side, eat);
  if (live < 0.5) { float g1 = dot(one.rgb, vec3(0.3)), g2 = dot(two.rgb, vec3(0.3)); one.rgb = vec3(0.105, 0.095, 0.125) * min(g1, 1.2); two.rgb = vec3(0.105, 0.095, 0.125) * min(g2, 1.0); one.a *= 0.75; two.a *= 0.6; three_ *= 0.0; }
  float open = smoothstep(CAUGHT - px * 0.5, CAUGHT + px * 0.5, r);
  over(c, vec3(0.0), 1.0 - open); float cooler = 1.0 - 0.35 * smoothstep(8.0, 10.5, r); one.rgb *= cooler; two.rgb *= cooler;      // past the edge that counts it is only light, and looks it
  over(c, three_.rgb, three_.a * open); over(c, two.rgb, two.a * open);
  float bright = 0.62 + 0.75 * smoothstep(0.7, -0.9, dq.x);
  if (live > 0.5) {
    c.rgb += vec3(2.7, 1.75, 0.95) * bright * line(r - CAUGHT - 0.40, 0.09) * (0.9 + 2.0 * eat);   // the photon ring
    c.rgb += vec3(0.40, 0.012, 0.004) * exp(-(CAUGHT - r) * 1.5) * step(r, CAUGHT);          // the drop, glowing from its edge
    c.rgb += vec3(0.9, 0.20, 0.05) * 0.30 * exp(-abs(r - CAUGHT) * 1.3);
  } else c.rgb += vec3(0.16, 0.14, 0.20) * line(r - CAUGHT - 0.2, 0.14);
  over(c, one.rgb, one.a);
  if (live > 0.5) {
    vec4 no = barrier(r, turn, t); over(c, no.rgb / max(no.a, 1e-3), no.a);      // no return
  }
  float whole = smoothstep(REACH + 1.2, REACH + 0.6, r); gl_FragColor = c * whole;
}`

export function createHole({ scene, rules, tier }: Kit, p: Painter) {
  const n = tier.textures < 512 ? 128 : 256, table = bent(), threads = p.flat('hazard/hole/gas', n, n, GAS), round = new CircleGeometry(rules.HOLE_REACH + 1.4, 40), now = new InstancedBufferAttribute(new Float32Array(MOST * 3), 3), m = new Matrix4()
  round.setAttribute('now', now)
  const look = new ShaderMaterial({
    transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // colours are already times alpha
    defines: { REACH: rules.HOLE_REACH.toFixed(2), SLING: rules.HOLE_SLING.toFixed(2), CAUGHT: rules.HOLE_CATCH.toFixed(2) }, uniforms: { uBent: { value: table }, uGas: map(threads) },
    vertexShader: 'attribute vec3 now; varying vec2 at; varying vec3 vNow; void main() { at = position.xy; vNow = now; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: SHADER,
  })
  /* the same edge once more, thin, over the astronaut while they pass: they must never hide what they have to miss */
  const warn = new ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, uniforms: { much: { value: 0 }, time: { value: 0 } }, defines: { CAUGHT: rules.HOLE_CATCH.toFixed(2) },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float much, time; varying vec2 at; float px;\n${BARRIER}\nvoid main() { px = max(fwidth(at.x), fwidth(at.y)); gl_FragColor = barrier(length(at), atan(at.y, at.x) / 6.2831853 + 0.5, time) * much; }` }), band = new RingGeometry(4, 6.6, 36), over = subject(new Mesh(band, warn), false)
  over.renderOrder = 12; over.visible = false; scene.add(over)
  const holes = subject(new InstancedMesh(round, look, MOST), false); let used = 0
  holes.renderOrder = -4; holes.frustumCulled = false; holes.instanceMatrix.setUsage(DynamicDrawUsage); now.setUsage(DynamicDrawUsage); scene.add(holes)
  return {
    start() { used = 0; over.visible = false },
    /** The astronaut is this near to a hole's middle: draw its edge over them. */
    guard(x: number, y: number, t: number, near: number) { if (near > 17) return; over.visible = true; over.position.set(x, Y(y), 0); warn.uniforms.much.value = 0.6 * Math.min(1, (17 - near) / 3); warn.uniforms.time.value = t },
    /** t: seconds, spent: already used up, since: seconds since it swallowed the astronaut, or -1 */
    add(x: number, y: number, t: number, spent: boolean, since: number) { if (used < MOST) { now.setXYZ(used, t, spent ? 1 : 0, since); holes.setMatrixAt(used++, m.makeTranslation(x, Y(y), 0)) } },
    finish() { holes.count = used; if (used) holes.instanceMatrix.needsUpdate = now.needsUpdate = true },
    dispose() { for (const o of [table, threads, round, look, holes, warn, band]) o.dispose() },
  }
}
