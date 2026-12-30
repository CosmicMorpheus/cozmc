import {
  BufferAttribute, Color, CustomBlending, DynamicDrawUsage, Euler, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, OneFactor, OneMinusSrcAlphaFactor, Quaternion, ShaderMaterial, Vector2, Vector3,
} from 'three'
import { BRAND, FLAME_STOPS, FOIL_STOPS, glsl } from '../../gfx/brand'
import { TUBE } from '../../gfx/night'
import { DUST } from '../moonshotArt'
import { type CreatePart, DIST, type MoonFrame, subject, type Thing, Y } from './contract'
import { chance, debrisModel, workshop } from './helpers'

/* ============================================================
   FIRE, SMOKE, DUST, SPARKS AND LIGHT: everything without a surface.
   Fire, blasts and dust are small volumes: one flat square each, and the
   shader walks through a cloud of noise behind it, so they have depth,
   shadow and a hot inside. Round them fly sparks, grit and torn metal.
   Nothing is simulated: each hit is a moment and a place, and everything
   follows from its age. All squares are one draw call, in the order they
   are put. Clouds stay behind the astronaut. With reduced motion only the
   bonfires burn, standing still.
   ============================================================ */

const MOST = 360, MOMENTS = 10, BEHIND = -8, FRONT = 8, DEEP = -25, SHARDS = 26
/** What a square shows. From FIRE on they are volumes. */
const GRIT = 0, SPARK = 1, HALO = 2, FLASH = 3, RING = 4, GLINT = 5, GAS = 6, MOTE = 7, SCORCH = 8, FIRE = 10, BLAST = 11, JET = 12, SKIRT = 13, PUFF = 14
type Kind = '' | 'boom' | 'flare' | 'land' | 'crater' | 'chip' | 'puff' | 'coin' | 'boing'
/** How long each lasts, in seconds. */
const LASTS: Record<Kind, number> = { '': 0, boom: 6, flare: 0.9, land: 1, crater: 1.5, chip: 0.35, puff: 0.6, coin: 0.42, boing: 0.4 }
const LAUNCH = 1.6

/* Bodies hang up to 18 units behind the play plane, so fire and gas stand at DEEP, behind them, and are moved there without moving on screen. */
const VERT = /* glsl */`attribute vec4 spot, axis, tint; attribute vec3 kind; uniform vec2 uEye;      // spot: place and half width. axis: the long half axis, age, lean
varying vec2 at; varying vec2 vSize; varying vec4 vTint; varying vec3 vKind; varying float vAge, vY, vLean; varying vec2 vWay;
void main() {
  float l = max(length(axis.xy), 0.0001); vec2 along = axis.xy / l, p = position.xy;
  vec3 w = kind.x > 7.5 && kind.x < 8.5 ? vec3(spot.x + p.x * l, spot.y, spot.z + p.y * spot.w) : vec3(spot.xy + along * p.x * l + vec2(-along.y, along.x) * p.y * spot.w, spot.z);
  at = p; vSize = vec2(l, spot.w); vTint = tint; vKind = kind; vAge = axis.z; vLean = axis.w; vWay = along; vY = w.y; if (w.z < -12.0) w.xy = uEye + (w.xy - uEye) * (1.0 - w.z / ${DIST.toFixed(2)});
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`
/* Colours leave multiplied by how solid they are, so smoke covers, fire adds, and one blend does for both. */
const FRAG = /* glsl */`precision highp sampler3D;
uniform sampler3D uGrain;
varying vec2 at; varying vec2 vSize; varying vec4 vTint; varying vec3 vKind; varying float vAge, vY, vLean; varying vec2 vWay;
float cloud(vec3 p) { return texture(uGrain, p).r; }
/** The colour of something glowing, from 0 (dull red) to 1 (white hot). */
vec3 heat(float t) { t = clamp(t, 0.0, 1.3); vec3 c = mix(vec3(0.0), vec3(0.36, 0.018, 0.0008), smoothstep(0.0, 0.22, t)); c = mix(c, vec3(0.90, 0.17, 0.004), smoothstep(0.18, 0.48, t)); c = mix(c, vec3(1.18, 0.56, 0.035), smoothstep(0.45, 0.78, t)); c = mix(c, vec3(1.60, 1.25, 0.42), smoothstep(0.76, 1.0, t)); return mix(c, vec3(2.8, 2.7, 2.3), smoothstep(1.0, 1.3, t)); }
/** The same for a wood fire, through the brand's flame: red at its cool edge, orange, yellow where it is hottest. */
vec3 flame(float t) { t = clamp(t, 0.0, 1.3); vec3 c = mix(vec3(0.0), ${glsl(FLAME_STOPS[2], 0.36)}, smoothstep(0.0, 0.22, t)); c = mix(c, ${glsl(FLAME_STOPS[2], 0.95)}, smoothstep(0.18, 0.46, t)); c = mix(c, ${glsl(FLAME_STOPS[1], 1.2)}, smoothstep(0.42, 0.74, t)); c = mix(c, ${glsl(FLAME_STOPS[0], 1.65)}, smoothstep(0.72, 1.0, t)); return mix(c, vec3(2.8, 2.6, 1.9), smoothstep(1.0, 1.3, t)); }
vec3 seed;
/** How thick (x) and how hot (y) it is at p, in the game's units from the middle of the square; s seconds old. */
vec2 field(vec3 p, float s) {
  if (vKind.x < 10.5) {                                                  // a wood fire: tongues that lick up, tear and let go; y 0 is its foot
    float y = p.y / 17.0, up = max(y, 0.0);
    float big = cloud(vec3(p.x * 0.045, p.y * 0.020 - s * 0.50, p.z * 0.045) + seed); p.x += (big - 0.5) * 11.0 * up + sin(s * 2.1 + seed.x * 40.0) * 1.0 * up;
    float mid = cloud(vec3(p.x * 0.125, p.y * 0.036 - s * 1.05, p.z * 0.105) + seed.yzx), fine = cloud(vec3(p.x * 0.29, p.y * 0.085 - s * 2.1, p.z * 0.24) + seed.zxy);
    float wide = 5.0 * (1.0 - 0.72 * smoothstep(0.05, 1.05, y)) * smoothstep(-0.14, 0.10, y), r = length(vec2(p.x, p.z * 1.15)) / max(wide, 0.05);
    float body = 0.86 - r + (mid - 0.5) * (2.3 + 1.6 * up) + (fine - 0.5) * (0.9 + 1.0 * up) + (big - 0.5) * 1.1 * up - 0.62 * up * up - 0.10;
    return vec2(smoothstep(0.0, 0.22, body) * (0.40 - 0.10 * up) * smoothstep(1.2, 0.9, y), 0.10 + body * 1.02 + (fine - 0.5) * 0.35 - 0.22 * up);
  }
  if (vKind.x < 11.5) {                                                  // a blast: it opens at once, rolls, climbs, and goes to smoke from the outside
    float k = vKind.z, open = 1.0 - exp(-s * 7.0), size = (3.0 + 12.5 * open + 3.0 * s) * k; p.y -= (1.5 + 7.5 * open + 5.0 * s) * k;
    vec3 q = p / size; float under = smoothstep(0.1, -0.9, q.y);
    q.x *= 1.0 + 0.45 * under; float r = length(q * vec3(0.92, 1.0, 1.0));
    vec3 roll = q * (0.27 + 0.03 * s) + seed + vec3(0.0, -s * 0.10, s * 0.05);
    float big = cloud(roll), mid = cloud(roll * 2.7 + 0.3 - vec3(0.0, s * 0.16, 0.0)), fine = cloud(roll * 6.7 + big * 0.12);
    float body = 1.0 - r + (big - 0.52) * 1.45 + (mid - 0.5) * 0.85 + (fine - 0.5) * 0.42 - 0.12 - 0.52 * smoothstep(0.7, 2.5, s) - 0.25 * smoothstep(0.1, 0.5, s) * (1.0 - r) * 0.5;
    float cool = smoothstep(0.02, 0.16, s), hot = 1.62 * exp(-s * 2.7) - 0.30 * s + body * 0.65 * exp(-s * 0.8) + ((mid - 0.5) * 1.75 + (fine - 0.5) * 1.1) * cool - 0.42 * cool * r;
    return vec2(smoothstep(0.0, 0.32 + 0.3 * s, body) * mix(0.40, 0.24, smoothstep(0.3, 1.8, s)), hot);
  }
  if (vKind.x < 12.5) {                                                  // a shot's gas along x from the muzzle: a hard bright core that starts inside the barrel, then a pale cloud that thins at once, as gas does with no air round it
    float x = p.x + vSize.x, long_ = 27.0 * (1.0 - exp(-s * 16.0)) + 9.0 * s, u = x / long_, wide = 3.6 + 1.6 * smoothstep(0.0, 6.0, x) + 4.6 * u + 9.0 * s * (0.4 + u), torn = 0.25 + 0.75 * smoothstep(0.03, 0.15, s), r = length(p.yz) / (wide * (0.45 + 0.55 * torn));
    float big = cloud(vec3(x * 0.026 - s * 0.9, p.y * 0.045, p.z * 0.045) + seed), fine = cloud(vec3(x * 0.07 - s * 1.8, p.y * 0.12, p.z * 0.12) + seed.zxy);
    float body = 1.0 - r + ((big - 0.5) * 1.3 + (fine - 0.5) * 0.8 * (0.4 + u)) * torn - 0.9 * u * u - 0.12, thin = exp(-s * 3.6);
    return vec2(smoothstep(0.0, 0.35, body) * smoothstep(-0.6, 0.4, x) * 0.46 * thin, 1.95 - s * 10.5 + body * 0.45 + (fine - 0.5) * 0.6 - u * 0.75);
  }
  if (vKind.x < 13.5) {                                                  // dust thrown off the ground: two low fans that run outward and fall back; y 0 is the ground
    float k = vKind.z, side = abs(p.x - vLean * s * 14.0), out_ = 1.0 - exp(-(s + 0.03) * 4.6), front = (3.5 + 19.0 * out_) * k, tall = (1.6 + 7.0 * out_ * (1.0 - 0.75 * smoothstep(0.35, 1.4, s))) * k;
    float u = side / front, big = cloud(vec3(p.x * 0.030 - sign(p.x) * out_ * 0.35, p.y * 0.05 - out_ * 0.15, p.z * 0.03) + seed), fine = cloud(vec3(p.x * 0.085 - sign(p.x) * out_ * 0.6, p.y * 0.12, p.z * 0.1) + seed.zxy);
    float top = tall * (0.30 + 0.95 * smoothstep(0.1, 0.85, u)) * (1.0 - smoothstep(0.80, 1.18, u)), body = 1.0 - p.y / max(top, 0.05) + (big - 0.5) * 2.2 + (fine - 0.5) * 1.6 - pow(abs(p.z) / (6.0 * k), 2.0) * 0.6;
    return vec2(smoothstep(-0.1, 1.3, body) * step(0.0, p.y) * 0.19 * exp(-s * 2.0) * (1.0 - smoothstep(0.9, 1.25, u)), 0.0);
  }
  float u = (vSize.x - p.x) / (2.0 * vSize.x), wide = 0.8 + 5.0 * u, r = length(p.yz) / wide, fine = cloud(vec3(p.x * 0.08 + s * 2.2, p.y * 0.11, p.z * 0.11) + seed);      // cold gas from the pack, along -x
  return vec2(smoothstep(0.0, 0.8, 1.0 - r + (fine - 0.5) * 1.5 - u * 0.5) * 0.10 * exp(-s * 6.0) * smoothstep(0.0, 0.05, 1.0 - u), 0.0);
}
void main() {
  float r = length(at), solid = 0.0; vec3 light = vec3(0.0);
  if (vKind.x > 9.5) {
    seed = fract(vec3(0.618, 0.377, 0.853) * vKind.y); float s = vAge, deep = min(vSize.y, vKind.x < 10.5 ? 6.0 : vKind.x < 12.5 ? 17.0 * max(vKind.z, 0.6) : 7.0), pace = 2.0 * deep / float(STEPS), clear_ = 1.0;
    vec3 p = vec3(at * vSize, deep - 0.25 * pace * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
    vec2 toSun = vec2(-0.607, 0.794); toSun = vec2(dot(toSun, vWay), dot(toSun, vec2(-vWay.y, vWay.x)));
    if (vKind.x < 10.5) p.y += vSize.y - 1.0; else if (vKind.x > 12.5 && vKind.x < 13.5) p.y += vSize.y; else if (vKind.x < 11.5) p.y += vSize.y - 6.0;
    float edge = smoothstep(1.0, 0.86, abs(at.x)) * smoothstep(1.0, 0.86, abs(at.y));
    if (vKind.x > 12.5 && vKind.x < 13.5 || vKind.x < 11.5) edge = smoothstep(1.0, 0.86, abs(at.x)) * smoothstep(1.0, 0.86, at.y);
    for (int i = 0; i < STEPS; i++) {
      vec2 f = field(p, s);
      if (f.x > 0.004) {
        float a = 1.0 - exp(-f.x * pace);
        vec3 glow = vKind.x < 10.5 ? flame(f.y) * 1.1 : vKind.x < 12.5 ? heat(f.y) * 1.1 : vec3(0.0); if (vKind.x > 11.5) glow *= smoothstep(0.22, 0.55, f.y);      // a shot's gas is white hot, then grey: it never smoulders
        if (vKind.x > 10.5) {                                            // lit by the sun, through what lies between
          float shade = field(p + vec3(toSun * 3.0, 1.6), s).x; vec3 sun = mix(vec3(0.055, 0.060, 0.075), vec3(1.25, 1.17, 1.05), exp(-shade * 9.0));
          glow = glow * step(0.02, f.y) + vTint.rgb * sun * (1.0 - 0.85 * smoothstep(0.0, 0.3, f.y));      // what burns is soot, not smoke
        }
        light += clear_ * a * glow; clear_ *= 1.0 - a * (vKind.x < 10.5 ? 0.75 : 1.0);
        if (clear_ < 0.03) break;
      }
      p.z -= pace;
    }
    float k = edge * vTint.a * smoothstep(0.0, 1.0, vY); light *= k; solid = (1.0 - clear_) * k;
    if (vKind.x < 10.5) solid *= 0.8;
  } else if (vKind.x < 0.5) {                                            // grit: a small chip, lit from the sun's side
    float a = atan(at.y, at.x) + vKind.y * 6.2831853, k = floor(a / 1.2566 + 0.5) * 1.2566, cut = r * cos(a - k) / (0.62 + 0.24 * sin(k * 3.0 + vKind.y * 40.0));
    solid = (1.0 - smoothstep(0.88, 1.02, cut)) * vTint.a; light = vTint.rgb * (0.12 + 1.0 * smoothstep(-0.2, 0.6, dot(at, vec2(-0.55, 0.7)) + 0.25 * sin(k * 2.0))) * solid;
  } else if (vKind.x < 1.5) {                                            // spark: a thin streak, white at its head, cooling to red down its tail
    float w = abs(at.y), t = smoothstep(-1.0, 0.85, at.x), tail = t * (1.0 - smoothstep(0.90, 1.0, at.x)), core = exp(-w * w * 18.0 / (0.15 + t));
    light = (heat(0.20 + 0.85 * t * vTint.a) * core * 1.25 + vTint.rgb * exp(-w * w * 5.0) * 0.12) * tail * smoothstep(1.0, 0.7, w) * vTint.a; solid = core * tail * vTint.a * 0.4;
    if (vKind.z > 0.5) light = vTint.rgb * light.g * 1.4;
  } else if (vKind.x < 2.5) {                                            // halo: light spilling round something bright
    float k = max(0.0, 1.0 - r); light = vTint.rgb * k * k * (1.0 + 2.0 * exp(-r * 6.0)) * vTint.a;
  } else if (vKind.x < 3.5) {                                            // flash: one white moment that bursts out in uneven rays, never a clean disc
    float a = atan(at.y, at.x), q = r * (0.7 + 1.1 * smoothstep(0.25, 0.75, cloud(vec3(cos(a) * 0.9, sin(a) * 0.9, vKind.y + 0.3))));
    light = (vec3(1.0, 0.86, 0.60) * 4.0 * exp(-q * q * 95.0) + vTint.rgb * 0.40 * exp(-r * 4.6)) * smoothstep(1.0, 0.55, r) * vTint.a;
  } else if (vKind.x < 4.5) {                                            // ring: a thin hoop of light with a soft halo, growing once and gone
    float d = abs(r - 0.80); light = (vTint.rgb * (exp(-d * d * 900.0) * 0.9 + 0.16 * exp(-d * 9.0)) + vec3(0.25) * exp(-d * d * 3600.0)) * smoothstep(1.0, 0.9, r) * vTint.a;
  } else if (vKind.x > 7.5) {                                            // scorch: burnt ground, streaked outward
    float a = atan(at.y, at.x), n = cloud(vec3(cos(a) * 0.5, sin(a) * 0.5, r * 0.12 + vKind.y)), m = cloud(vec3(at * 0.6, vKind.y + 0.4));
    solid = smoothstep(1.0, 0.30, r + (n - 0.5) * 0.95 + (m - 0.5) * 0.4) * vTint.a; light = vTint.rgb * solid;
  } else if (vKind.x > 5.5) {                                            // gas: a soft streak of light. mote: a speck going by, drawn out by speed
    float w = abs(at.y), l = vKind.x < 6.5 ? smoothstep(-1.0, 0.5, at.x) * smoothstep(1.0, 0.4, at.x) : smoothstep(1.0, 0.3, abs(at.x));
    light = vTint.rgb * exp(-w * w * 5.0) * smoothstep(1.0, 0.6, w) * l * vTint.a;
  } else {                                                               // glint: a thin star of light off metal
    vec2 a = abs(at); float star = exp(-a.y * 30.0 * (0.4 + a.x * 2.0)) * pow(max(0.0, 1.0 - a.x), 2.5) + exp(-a.x * 30.0 * (0.4 + a.y * 2.0)) * pow(max(0.0, 1.0 - a.y), 2.5);
    light = (vTint.rgb * star * 1.3 + vec3(1.0, 0.95, 0.8) * 2.0 * exp(-r * r * 160.0)) * smoothstep(1.0, 0.8, r) * vTint.a;
  }
  gl_FragColor = vec4(light, solid);
}`

export const createFx: CreatePart = ({ scene, rules, mats, tier, brand }) => {
  /* ---- one drawer of squares ---- */
  const shop = workshop(mats, brand), g = new InstancedBufferGeometry(), make = (n: number) => new InstancedBufferAttribute(new Float32Array(MOST * n), n).setUsage(DynamicDrawUsage)
  const corners = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), spot = make(4), axis = make(4), tint = make(4), kind = make(3), all4 = [spot, axis, tint, kind] as const
  g.setAttribute('position', new BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spot); g.setAttribute('axis', axis); g.setAttribute('tint', tint); g.setAttribute('kind', kind)
  const eye = new Vector2(), paint = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uGrain: { value: shop.grain }, uEye: { value: eye } }, defines: { STEPS: tier.layered ? 20 : tier.bloomLevels ? 15 : 11 }, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  const mesh = subject(new Mesh(g, paint), false); mesh.frustumCulled = false; mesh.renderOrder = 11; scene.add(mesh)
  /* ---- and one of torn metal ---- */
  const scrap = debrisModel(), shards = subject(new InstancedMesh(scrap, shop.many, SHARDS)); shards.frustumCulled = false; shards.instanceMatrix.setUsage(DynamicDrawUsage); shards.visible = false; scene.add(shards)
  const m4 = new Matrix4(), turn = new Quaternion(), spinAt = new Euler(), place = new Vector3(), size = new Vector3()

  const colours = new Map<string, Color>(), colour = (c: string) => { let v = colours.get(c); if (!v) colours.set(c, v = new Color(c)); return v }
  for (const c of ['#f1efe6', '#a3a199', '#59e6ff', '#ffd13a', '#ff5a1f', '#ff2d2d', '#ff6a1a', '#6e655c', '#3d3833', '#8c8a82', '#c9ccd6', ...Object.values(DUST)]) colour(c)
  /* The brand's own colours for what is COZMC's: gold for coins, cyan for the pad, ember and fire for the bonfire and the can's lamp, the foil for a coin taken and a wish going up. */
  const SOOT = new Color(0.135, 0.125, 0.12), PALE = new Color(0.26, 0.255, 0.25), EARTHY = new Color(0.30, 0.285, 0.27), GOLD = colour(BRAND.gold), WARM = new Color(1, 0.46, 0.13), EMBER = new Color('#ff5a14'), FAR = new Color('#8f9ad0'), CYAN = colour(BRAND.cyan), BURN = new Color(0.006, 0.0055, 0.005)
  const FIRE_ = colour(BRAND.fire), TUBE_FIRE = new Color(TUBE.fire), EMBER_ = colour(BRAND.ember), FIRELIGHT = new Color(BRAND.fire).lerp(new Color(BRAND.ember), 0.3), FOIL = FOIL_STOPS.map(c => new Color(c)), HEARTH = '#' + FIRELIGHT.getHexString()

  let n = 0, base = 0, chips = 0
  const put = (what: number, x: number, y: number, z: number, ax: number, ay: number, half: number, c: Color, alpha: number, age = 0, turn_ = 0, heat = 0, lean = 0) => {
    if (n >= MOST || alpha <= 0.004) return
    const i = n * 4, j = n * 3, s = spot.array, a = axis.array, t = tint.array, k = kind.array
    s[i] = x - base; s[i + 1] = y; s[i + 2] = z; s[i + 3] = half; a[i] = ax; a[i + 1] = ay; a[i + 2] = age; a[i + 3] = lean
    t[i] = c.r; t[i + 1] = c.g; t[i + 2] = c.b; t[i + 3] = alpha; k[j] = what; k[j + 1] = turn_; k[j + 2] = heat; n++
  }
  const halo = (x: number, y: number, z: number, rx: number, ry: number, c: Color, k: number) => put(HALO, x, y, z, rx, 0, ry, c, k)
  /** The same "chance" every time for piece i of a moment. */
  const pick = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }
  const out = (t: number) => 1 - (1 - t) ** 3, fade = (t: number, from: number) => t < from ? 1 : Math.max(0, 1 - (t - from) / (1 - from))
  /** A spark on its own path under the Moon's weak pull, drawn along its way; it skips once off the ground and dies where it lands. */
  const fly = (x: number, y: number, q: number, v: number, s: number, life: number, z = BEHIND, pull = 40) => {
    if (s >= life) return
    const drag = Math.exp(-s * 1.2), px = x + Math.cos(q) * v * (1 - drag) / 1.2; let vy = Math.sin(q) * v * drag - pull * s, py = y + Math.sin(q) * v * (1 - drag) / 1.2 - pull / 2 * s * s
    if (py < 0) { py = -py * 0.25; vy = -vy * 0.25; if (py > 6) return }
    const vx = Math.cos(q) * v * drag, l = Math.hypot(vx, vy) || 1, long_ = Math.min(4.2, 0.5 + l * 0.030)
    put(SPARK, px, py, z, (vx / l) * long_, (vy / l) * long_, 0.30, EMBER, fade(s / life, 0.3))
  }

  /* ---- moments ---- */
  const moments = Array.from({ length: MOMENTS }, () => ({ kind: '' as Kind, x: 0, y: 0, a: 0, at: 0, seed: 0 }))
  let next = 0, seeds = 0, firedAt = -1e9, firedAngle = 0
  const mark = (what: Kind, x: number, y: number, now: number, a = 0) => { const m = moments[next++ % MOMENTS]; m.kind = what; m.x = x; m.y = y; m.a = a; m.at = now; m.seed = ++seeds % 97 }
  const before: (MoonFrame['s']['bits'][number] | null)[] = Array.from({ length: MOST }, () => null), unused: (Thing | null)[] = Array.from({ length: 64 }, () => null)
  let puffed = -1e9, had = 0, waiting = 0, sprung: Thing | null = null

  /** What has just happened, read off the picture: new bits are at the end of the list, and their first colour says what threw them. The shot needs none of this: it follows the flight's own clock. */
  function notice(f: MoonFrame) {
    const { s, now } = f, bits = s.bits
    let i = bits.length - 1
    find: for (; i >= 0; i--) for (let j = had - 1; j >= 0; j--) if (before[j] === bits[i]) break find
    const b = bits[i + 1]
    if (b) {
      const count = bits.length - i - 1, up = Y(b.y), a = (s.angle * Math.PI) / 180
      if (b.color === '#ffd13a') { if (Math.hypot(b.x - rules.PIVOT_X - Math.cos(a) * 15, up - 9 - Math.sin(a) * 15) > 12 || s.phaseT > 0.3) mark('boom', near(s.objs, 'fuel', b.x), 5, now) }
      else if (b.color === '#ff2d2d') mark('flare', near(s.objs, 'fire', b.x), 6, now)
      else if (b.color === '#f1efe6') { puffed = now; mark('puff', b.x, up, now, f.hero ? Math.atan2(-f.hero.vy, f.hero.vx) : 0) }
      else if (b.color === '#6e655c' && up < 4) mark(count > 9 ? 'crater' : 'land', b.x, 0, now, f.hero ? f.hero.vx : 0)
      else mark('chip', b.x, up, now)
    }
    had = Math.min(bits.length, MOST)
    for (let j = 0; j < had; j++) before[j] = bits[j]
    for (let j = 0; j < waiting; j++) { const o = unused[j]!; if (o.used) mark('coin', o.x, Y(o.y), now) }
  }
  /** Where the thing that was hit stands: its sparks have already moved a little. */
  function near(things: readonly Thing[], what: Thing['kind'], x: number) { let best = x, d = 12; for (const o of things) if (o.kind === what && Math.abs(o.x - x) < d) { d = Math.abs(o.x - x); best = o.x } return best }
  function remember(f: MoonFrame, things: readonly Thing[]) {
    waiting = 0
    let pad: Thing | null = null
    for (const o of things) {
      if (o.kind === 'coin' && !o.used && waiting < unused.length) unused[waiting++] = o
      else if (o.kind === 'pad' && (o.squash ?? 0) > 0.75) { pad = o; if (sprung !== o) mark('boing', o.x, 4, f.now) }
    }
    sprung = pad
  }

  /** A piece of the can: thrown up, turning over, one bounce, then it lies there. */
  function throwShard(x: number, i: number, k: number, s: number) {
    if (chips >= SHARDS) return
    const q = 0.5 + pick(i, k) * 2.15, v = 26 + 34 * pick(i, k + 1), pull = 55, vx = Math.cos(q) * v, vy = Math.sin(q) * v, far = pick(i, k + 2), t1 = (2 * vy) / pull, t2 = t1 * 0.35, big = 0.45 + 0.85 * pick(i, k + 3) ** 2
    let y = 0.25, t = s, px = x + vx * Math.min(s, t1)
    if (s < t1) y += vy * s - (pull / 2) * s * s; else { t = Math.min(s, t1 + t2); const u = t - t1; y += (vy * 0.35) * u - (pull / 2) * u * u; px += vx * 0.35 * u }
    const lie = s > t1 + t2 ? 1 : 0, w = 5 + 9 * pick(i, k + 4)
    spinAt.set(lie ? -1.35 + 0.3 * far : 1 + w * t, lie ? far * 6 : far * 6 + 0.4 * w * t, 0.7 * w * t * (1 - lie))
    shards.setMatrixAt(chips++, m4.compose(place.set(px, Math.max(y, 0.3), BEHIND + (far - 0.6) * 9), turn.setFromEuler(spinAt), size.setScalar(big)))
  }

  /** The gun fires: a white moment in the mouth, a short hard jet along the barrel, a pressure front, sparks, and dust shaken off the ground. `x`, `y`: the mouth. */
  function shot(x: number, y: number, a: number, s: number) {
    const dx = Math.cos(a), dy = Math.sin(a), k = 7
    put(SKIRT, rules.PIVOT_X, 9, BEHIND - 8, 34, 0, 9, EARTHY, 0.95 * Math.min(1, s * 14), s, 3.3, 0.95)
    put(JET, x + dx * 17.6, y + dy * 17.6, DEEP, dx * 22, dy * 22, 12, PALE, Math.max(0, 1 - s / 1.3), s, 5.1, 1)
    put(FLASH, x + dx * 2.5, y + dy * 2.5, DEEP, 40, 0, 40, WARM, 1.6 * Math.max(0, 1 - s * 7) ** 1.3)
    put(FLASH, x - dx * 1.5, y - dy * 1.5, FRONT, 13, 0, 13, WARM, 0.45 * Math.max(0, 1 - s * 11) ** 1.2)      // a little of it in front: the flash lights the suit, it doesn't hide it
    put(HALO, x + dx, y + dy, DEEP, 13, 0, 13, FIRELIGHT, 0.45 * Math.max(0, 1 - s * 2.6) ** 2)      // the mouth stays hot a moment
    if (s < 0.55) { const u = s / 0.55, q = 6 + 26 * out(u); put(RING, x + dx * 2, y + dy * 2, DEEP, q, 0, q, TUBE_FIRE, 1.1 * (1 - u) ** 1.6) }      // a ring of fire opens from the mouth, once
    for (let i = 0; i < 22; i++) fly(x + dx, y + dy, a + (pick(i, k) - 0.5) * (0.35 + 0.8 * pick(i, k + 1)), 60 + 130 * pick(i, k + 2), s, 0.25 + 0.75 * pick(i, k + 3), i % 4 ? DEEP : FRONT)
  }

  function show(what: Kind, x: number, y: number, a: number, s: number, t: number, k: number) {      // s: seconds since. t: the same, 0 to 1
    if (what === 'boom') {
      if (s < 1.6) put(SKIRT, x, 11, BEHIND - 3, 40, 0, 11, EARTHY, Math.min(1, s * 12), s, k * 0.61, 1.35)
      if (s < 2.6) put(BLAST, x, 25, DEEP, 34, 0, 31, SOOT, fade(s / 2.6, 0.55), s, k * 0.37, 1)
      put(FLASH, x, y + 3, DEEP, 46, 0, 46, WARM, Math.max(0, 1 - s * 9) ** 1.5)
      if (s < 0.9) halo(x, 9, DEEP, 46, 34, FIRELIGHT, 0.32 * (1 - s / 0.9) ** 2)
      for (let i = 0; i < 26; i++) fly(x, y, 0.15 + pick(i, k + 12) * 2.85, 45 + 100 * pick(i, k + 13) ** 1.5, s, 0.4 + 1.3 * pick(i, k + 14))
      for (let i = 0; i < 13; i++) throwShard(x, i, k, s)
    } else if (what === 'flare') {
      put(BLAST, x, 17, DEEP, 20, 0, 19, SOOT, fade(t, 0.5), 0.10 + s, k * 0.37, 0.58)
      put(FLASH, x, y, DEEP, 24, 0, 24, WARM, 0.7 * Math.max(0, 1 - s * 8))
      for (let i = 0; i < 20; i++) fly(x, 4, 0.5 + pick(i, k) * 2.15, 25 + 60 * pick(i, k + 1), s, 0.4 + 0.5 * pick(i, k + 2), BEHIND, 10)
      for (let i = 0; i < 14; i++) {                                      // a wish going up: a short column of sparks in the foil's colours, each a little later than the last
        const u = t * 1.25 - i * 0.025; if (u <= 0 || u >= 1) continue
        const px = x + (pick(i, k + 5) - 0.5) * 5 + Math.sin(i * 2.4 + u * 5) * 1.2 * u, l = 0.5 + 0.9 * (1 - u)
        put(SPARK, px, 9 + (11 + 13 * pick(i, k + 6)) * out(u), FRONT, 0, l, 0.26, FOIL[i % 5], (1 - u) ** 0.8, 0, 0, 1)
      }
    } else if (what === 'land' || what === 'crater') {
      const big = what === 'crater'
      put(SKIRT, x, big ? 9 : 6, BEHIND, big ? 32 : 22, 0, big ? 9 : 6, EARTHY, Math.min(1, s * 20) * fade(t, 0.4), s, k * 0.61, big ? 1.05 : 0.66, Math.max(-1, Math.min(1, a / 200)))
      for (let i = 0; i < (big ? 26 : 14); i++) {                         // grains on clean arcs, as they fly where there is no air
        const q = (i % 2 ? 0.55 : 2.6) + (pick(i, k) - 0.5) * 0.8, v = (big ? 34 : 22) * (0.4 + pick(i, k + 1)), px = x + Math.cos(q) * v * s + a * 0.05 * s, py = Math.sin(q) * v * s - 27 * s * s, l = 0.16 + 0.34 * pick(i, k + 2) ** 3
        if (py > 0) put(GRIT, px, py, BEHIND + 1, l, 0, l * 0.85, EARTHY, 1, 0, pick(i, k + 3))
      }
    } else if (what === 'puff') {
      // the gas comes out of the pack: hero.ts draws it
    } else if (what === 'chip') {
      put(FLASH, x, y, FRONT, 9, 0, 9, WARM, 0.35 * Math.max(0, 1 - s * 9) ** 2)
      for (let i = 0; i < 6; i++) fly(x, y, pick(i, k) * 6.28, 20 + 50 * pick(i, k + 1), s, 0.12 + 0.23 * pick(i, k + 2), FRONT)
    } else if (what === 'coin') {
      halo(x, y, FRONT, 4 + 5 * out(t), 4 + 5 * out(t), GOLD, 0.30 * (1 - t) ** 2)
      put(GLINT, x, y, FRONT, 7, 0, 7, GOLD, (1 - t) ** 2.5)
      for (let i = 0; i < 14; i++) {                                      // a spray of foil dust, slowing as it goes
        const q = i * 0.449 + pick(i, k), v = 9 + 9 * pick(i, k + 1), d = 1.5 + 1.3 * v * out(t), l = 0.25 + 1.3 * (1 - t) ** 2
        put(SPARK, x + Math.cos(q) * d, y + Math.sin(q) * d - 5 * t * t, FRONT, Math.cos(q) * l, Math.sin(q) * l, 0.26, FOIL[i % 5], (1 - t) ** 0.8, 0, 0, 1)
      }
    } else if (what === 'boing') {
      halo(x, y - 1, BEHIND, 20, 7 + 6 * out(t), CYAN, 0.45 * (1 - t) ** 2)
      for (const late of [0, 0.22]) { const u = (t - late) / (1 - late); if (u > 0) put(RING, x, y + 1 + 5 * u, BEHIND, 9 + 15 * out(u), 0, 2.4 + 3.6 * out(u), CYAN, 0.9 * (1 - u) ** 1.5) }      // two rings, one after the other
      for (let i = 0; i < 9; i++) { const u = (i / 8) * 2 - 1, h = 1 + 2 * (1 - t); put(SPARK, x + u * (8 + 3 * t), y + 1 + 15 * out(t) * (0.35 + 0.65 * pick(i, k)), BEHIND, u * 0.3 * h, h, 0.28, CYAN, 1 - t, 0, 0, 1) }
    }
  }

  /** Bonfires, the light round the good things, and the marks of what has burnt. */
  function lights(f: MoonFrame, w: Parameters<ReturnType<CreatePart>['update']>[1]) {
    const calm = f.s.calm
    for (const o of w.visible) {
      const t = calm ? 0 : o.t, seed = chance(o.x)
      if (o.kind === 'fuel') { if (o.used) put(SCORCH, o.x, 0.06, 1, 15, 0, 6, BURN, 0.93, 0, seed); else { halo(o.x - 4.1, 7.75, 5, 2.4, 2.4, EMBER_, 0.32); halo(o.x, 5, -5, 14, 13, EMBER_, 0.13) } }
      else if (o.kind === 'fire') {
        put(SCORCH, o.x, 0.06, 0, 10, 0, 6, BURN, 0.9, 0, seed)
        if (o.used) { halo(o.x, 1.5, -6, 8, 5, FIRE_, 0.10); continue }
        const beat = calm ? 1 : 0.92 + 0.05 * Math.sin(o.t * 11) + 0.04 * Math.sin(o.t * 23)
        halo(o.x, 8, -6, 24 * beat, 22 * beat, FIRELIGHT, 0.22)
        put(FIRE, o.x, 11.4, 2.5, 9.5, 0, 11.4, WARM, 1, t + 3 + seed * 9, seed * 50)
        if (!calm) for (let i = 0; i < 9; i++) {                          // embers, carried up and going out
          const u = (o.t * (0.34 + 0.22 * chance(i + 3)) + chance(i)) % 1, sway = Math.sin(i * 2.4 + u * 7), px = o.x + sway * (1.5 + u * 4) + (chance(i + 9) - 0.5) * 5, l = 0.32 + 0.4 * (1 - u)
          put(SPARK, px, 5 + u * (14 + 9 * chance(i + 5)), 3, Math.cos(i + u * 7) * 0.4 * l, l, 0.2, i % 2 ? EMBER_ : FIRE_, (1 - u) ** 0.7, 0, 0, 1)      // the brand's ember and fire, turn about
        }
        w.light(1, o.x, 9, 7, HEARTH, 420 * beat)
      } else if (o.kind === 'pad') { const down = Math.max(0, Math.min(1, o.squash ?? 0)); halo(o.x, 3.4 - 2 * down, -5, 17, 9, CYAN, 0.20 + 0.12 * down) }
      else if (o.kind === 'coin' && !o.used) {
        halo(o.x, Y(o.y), -3, 8, 8, GOLD, 0.24)
        const turnNow = calm ? 1 : Math.abs(((o.t * 5 + o.x * 0.7) % 6.28) - 0.4)      // now and then its edge catches the sun
        if (turnNow < 0.35) put(GLINT, o.x - 1.7, Y(o.y) + 2.1, 2, 3.4, 0, 3.4, GOLD, 0.8 * (1 - turnNow / 0.35))
      }
    }
  }

  /** High up there is nothing to go by, so specks of dust go by: nearer than the course and moving with the camera's own speed, longer the faster it flies. */
  function drift(f: MoonFrame) {
    const up = Math.min(1, Math.max(0, (-f.camY - 10) / 50)), { vx, vy } = f.hero!, v = Math.hypot(vx, vy)
    if (up <= 0 || v < 40) return
    const l = Math.min(11, v * 0.026), ax = (vx / v) * l, ay = (-vy / v) * l, k = Math.min(1, v / 260)
    for (let i = 0; i < 26; i++) {
      const pace = 0.5 + 0.9 * pick(i, 3), x = pick(i, 1) * 230 - f.camX * pace, y = pick(i, 2) * 180 - f.camY * pace, sx = x - Math.floor(x / 230) * 230 - 19, sy = y - Math.floor(y / 180) * 180 - 18
      put(MOTE, f.camX + sx, Y(f.camY + sy), BEHIND - 4, ax * pace, ay * pace, 0.24 + 0.24 * pace, FAR, up * k * (0.12 + 0.18 * pick(i, 4)))
    }
  }

  const done = () => {
    mesh.visible = n > 0; g.instanceCount = n; mesh.position.x = base
    if (n) for (const a of all4) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
    shards.visible = chips > 0; shards.count = chips; if (chips) shards.instanceMatrix.needsUpdate = true
  }
  return {
    update(f, w) {
      const s = f.s
      n = chips = 0; base = Math.round(f.camX); eye.set(f.camX + rules.W / 2 - f.jx - base, 52 - f.camY + f.jy)
      lights(f, w)
      if (s.calm || s.phase === 'aim' || s.phase === 'power') { for (const m of moments) m.kind = ''; had = waiting = 0; sprung = null; firedAt = puffed = -1e9; if (s.calm || !s.bits.length) { done(); return } }
      else { notice(f); remember(f, w.visible) }
      // the shot: its age is the flight's own clock, its place the mouth of the gun
      if (s.phase === 'fly') { firedAt = f.now - s.phaseT * 1000; firedAngle = (s.angle * Math.PI) / 180 }
      const since = (f.now - firedAt) / 1000, fired = since >= 0 && since < LAUNCH && f.camX < 90, mx = rules.PIVOT_X + Math.cos(firedAngle) * 15.2, my = Y(rules.PIVOT_Y) + Math.sin(firedAngle) * 15.2
      if (fired) { shot(mx, my, firedAngle, since); w.light(3, mx + Math.cos(firedAngle) * 5, my + Math.sin(firedAngle) * 5, 10, '#ffc890', 2600 * Math.max(0, 1 - since * 4.5) ** 2) }
      let burning = fired && since < 1
      for (const m of moments) if (m.kind) {
        const age = (f.now - m.at) / 1000, last = LASTS[m.kind]
        if (age < 0 || age >= last) { m.kind = ''; continue }
        if (m.x > f.camX - 50 && m.x < f.camX + rules.W + 50) show(m.kind, m.x, m.y, m.a, age, age / last, m.seed)
        // the light it throws on the ground and on whatever stands near
        if (m.kind === 'boom' && age < 1) { burning = true; w.light(2.5, m.x, 12, 8, '#ff9a4a', 1500 * Math.exp(-age * 5)) }
        else if (m.kind === 'flare') w.light(2, m.x, 9, 9, '#ff7a22', 700 * (1 - age / last) ** 2)
      }
      for (const b of s.bits) {
        const vx = b.vx ?? 0, vy = -(b.vy ?? 0), v = Math.hypot(vx, vy), cx = v > 1 ? vx / v : 1, cy = v > 1 ? vy / v : 0, left = Math.min(1, (b.life ?? 1) * 4), y = Y(b.y), c = colour(DUST[b.color] ?? b.color)
        if (y < 0) continue
        if (b.color.startsWith('#ff') || (b.color === '#f1efe6' && burning)) { const l = Math.min(4, 0.7 + v * 0.032); put(SPARK, b.x, y, burning ? BEHIND : FRONT, cx * l, cy * l, 0.34, EMBER, left) }
        else if (b.color === '#f1efe6' || (b.color === '#a3a199' && y > 12)) continue      // the jets are drawn by hero.ts
        else if (b.color === '#59e6ff') { if (f.now - puffed > 900) { const l = 0.55 * (0.4 + 0.6 * left), spin = Math.abs(Math.sin(f.now * 0.013 + b.vx!)); put(GRIT, b.x, y, FRONT, cx * l, cy * l, l * (0.25 + 0.75 * spin), GOLD, 1, 0, 0.7); if (spin > 0.93) put(GLINT, b.x, y, FRONT, 2.2, 0, 2.2, GOLD, 0.7 * left) } }      // foil, turning over in the sun
        else { const l = (0.42 + Math.min(0.4, v * 0.005)) * (0.5 + 0.5 * left); put(GRIT, b.x, y, BEHIND, cx * l, cy * l, l * 0.85, c, 1, 0, (b.x * 0.13) % 1) }
      }
      if (f.hero && s.phase === 'fly') drift(f)
      done()
    },
    showAll() {
      n = 0; base = 0; for (const k of [GRIT, SPARK, HALO, FLASH, RING, GLINT, GAS, MOTE, SCORCH, FIRE, BLAST, JET, SKIRT, PUFF]) put(k, 60 + k * 5, 60, FRONT, 5, 0, 5, GOLD, 1, 0.2, 0.3, 0.5)
      chips = 1; shards.setMatrixAt(0, m4.makeTranslation(150, 60, 0)); done()
    },
    dispose() { g.dispose(); paint.dispose(); scrap.dispose(); shards.dispose(); shop.dispose() },
  }
}
