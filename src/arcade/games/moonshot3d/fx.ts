import { BufferAttribute, Color, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from 'three'
import { DUST } from '../moonshotArt'
import { type CreatePart, type MoonFrame, subject, type Thing, Y } from './contract'

/* ============================================================
   WHAT FLIES ABOUT: sparks and grit (the game's own `bits`, stretched
   along their flight), and round them the fire, smoke, dust, flashes and
   glints that a hit deserves. The clouds are not simulated: each is a
   moment and a place, and every puff is worked out from its age.
   Everything is one draw call of flat squares; the shader makes the shapes.
   Clouds stay behind the astronaut. With reduced motion nothing is drawn.
   ============================================================ */

const MOST = 320, MOMENTS = 10, BEHIND = -8, FRONT = 8
/** What a square shows. */
const GRIT = 0, SPARK = 1, CLOUD = 2, FLASH = 3, RING = 4, GLINT = 5, GAS = 6, MOTE = 7
type Kind = '' | 'launch' | 'boom' | 'flare' | 'land' | 'crater' | 'chip' | 'puff' | 'coin' | 'boing'
/** How long each lasts, in seconds. */
const LASTS: Record<Kind, number> = { '': 0, launch: 1.5, boom: 1.7, flare: 0.7, land: 0.8, crater: 1.3, chip: 0.35, puff: 0.6, coin: 0.42, boing: 0.4 }

const VERT = /* glsl */`attribute vec4 spot, axis, tint; attribute vec3 kind;      // spot: place and half width. axis: the long half axis, age 0-1, turn
varying vec2 at; varying vec4 vTint; varying vec3 vKind; varying float vAge, vY; varying vec2 vWay;
void main() {
  float l = max(length(axis.xy), 0.0001); vec2 along = axis.xy / l, p = position.xy;
  vec3 w = vec3(spot.xy + along * p.x * l + vec2(-along.y, along.x) * p.y * spot.w, spot.z);
  at = p; vTint = tint; vKind = kind; vAge = axis.z; vWay = along; vY = w.y;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(w, 1.0);
}`
/* Colours leave multiplied by how solid they are, so smoke covers, fire adds, and one blend does for both. */
const FRAG = /* glsl */`varying vec2 at; varying vec4 vTint; varying vec3 vKind; varying float vAge, vY; varying vec2 vWay;
float hash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float noise(vec3 p) {
  vec3 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec3 fire(float t) { return mix(mix(vec3(0.42, 0.040, 0.004), vec3(1.15, 0.33, 0.015), smoothstep(0.0, 0.45, t)), vec3(1.70, 0.92, 0.12), smoothstep(0.50, 1.05, t)); }
void main() {
  float r = length(at), solid = 0.0; vec3 light = vec3(0.0);
  if (vKind.x < 0.5) {                                                   // grit: a small lit pebble or chip
    float a = atan(at.y, at.x) + vKind.y * 6.2831853, k = floor(a / 1.2566 + 0.5) * 1.2566, cut = r * cos(a - k) / (0.62 + 0.24 * sin(k * 3.0 + vKind.y * 40.0));      // five straight breaks
    solid = (1.0 - smoothstep(0.88, 1.02, cut)) * vTint.a; light = vTint.rgb * (0.35 + 1.0 * smoothstep(-0.5, 0.5, dot(at, vec2(-0.55, 0.7)) + 0.25 * sin(k * 2.0))) * solid;
  } else if (vKind.x < 1.5) {                                            // spark: hot head, tail that fades
    float w = abs(at.y) / (0.25 + 0.75 * smoothstep(-1.0, 0.6, at.x)), tail = smoothstep(-1.0, 0.7, at.x) * (1.0 - smoothstep(0.82, 1.0, at.x));
    float core = (1.0 - smoothstep(0.15, 0.55, w)) * tail, glow = exp(-w * w * 3.5) * tail * (1.0 - smoothstep(0.7, 1.0, abs(at.y)));
    light = (mix(vTint.rgb, vec3(1.0, 0.42, 0.05), 0.65) * core * 2.0 + vTint.rgb * vec3(1.0, 0.8, 0.5) * glow * 0.8) * vTint.a; solid = core * vTint.a * 0.6;
  } else if (vKind.x < 2.5) {                                            // cloud: a ball of rolling billows, lit by the sun, burning while it is hot
    if (r > 1.0) discard;
    float up = sqrt(1.0 - r * r); vec3 q = vec3(at * 1.55, up * 1.1) + vec3(vKind.y * 17.0, vKind.y * 5.0 - vAge * 1.1, vAge * 1.3);
    float n = noise(q * 1.35) * 0.70 + noise(q * 3.0 + 7.0) * 0.24 + noise(q * 6.5 + 3.0) * 0.06;
    float airy = step(vKind.z, -0.5), body = 1.0 - r + (n - 0.5) * mix(1.05, 0.8, airy) - 0.16 - 0.55 * smoothstep(0.45, 1.0, vAge) * (0.5 + n);
    solid = smoothstep(0.0, mix(0.16, 0.50, vAge) + 0.32 * airy, body) * smoothstep(1.0, 0.86, r) * vTint.a * smoothstep(-0.6, 1.6, vY);
    float lump = noise((q + vec3(-0.22, 0.26, 0.12)) * 1.35) * 0.70 + noise((q + vec3(-0.12, 0.14, 0.07)) * 3.0 + 7.0) * 0.24;      // higher towards the sun: that side is in shade
    float sun = clamp(0.40 + dot(vec3(at, up), vec3(-0.50, 0.62, 0.20)) * 0.55 + (n - 0.03 - lump) * mix(1.9, 0.9, airy), 0.0, 1.0);
    light = vTint.rgb * mix(vec3(0.20, 0.19, 0.29), vec3(1.12, 1.03, 0.92), sun);
    float hot = max(vKind.z, 0.0), heat = hot * 1.32 - (1.0 - n) * 1.30 - r * 0.42 * hot + (sun - 0.5) * 0.25 * hot;
    light = mix(light * (1.0 - 0.5 * smoothstep(0.0, 0.4, hot)), fire(clamp(heat * 1.25, 0.0, 1.0)), smoothstep(-0.12, 0.10, heat) * step(0.001, hot)) * solid;
  } else if (vKind.x < 3.5) {                                            // flash: a ball of light with a few long, uneven rays
    float a = atan(at.y, at.x), rays = pow(0.5 + 0.5 * cos(a * 5.0 + vKind.y * 6.0), 5.0) * (0.55 + 0.45 * sin(a * 3.0 + vKind.y * 9.0)), edge = smoothstep(1.0, 0.55, r);
    light = vTint.rgb * (2.6 * exp(-r * r * 26.0) + 0.30 * exp(-r * 4.2) + rays * 0.9 * exp(-r * 4.6)) * edge * vTint.a;
  } else if (vKind.x < 4.5) {                                            // ring: a thin wave running out
    float w = abs(r - 0.86), torn = mix(1.0, smoothstep(0.30, 0.72, noise(vec3(at / max(r, 0.01) * 2.6, vKind.y * 9.0 + vAge * 2.0))), vKind.z);
    light = vTint.rgb * torn * (exp(-w * w * 420.0) * 0.8 + 0.22 * exp(-w * w * 90.0) * step(r, 0.95)) * smoothstep(1.0, 0.95, r) * smoothstep(-0.5, 2.0, vY) * vTint.a;      // gone where it meets the ground
  } else if (vKind.x > 5.5) {                                            // gas: a soft streak of light. mote: a speck going by, drawn out by speed
    float w = abs(at.y), l = vKind.x < 6.5 ? smoothstep(-1.0, 0.5, at.x) * smoothstep(1.0, 0.4, at.x) : smoothstep(1.0, 0.3, abs(at.x));
    light = vTint.rgb * exp(-w * w * 5.0) * smoothstep(1.0, 0.6, w) * l * vTint.a;
  } else {                                                               // glint: a four-pointed star
    vec2 a = abs(at); float star = exp(-a.y * 16.0 * (0.4 + a.x * 2.0)) * pow(max(0.0, 1.0 - a.x), 2.0) + exp(-a.x * 16.0 * (0.4 + a.y * 2.0)) * pow(max(0.0, 1.0 - a.y), 2.0);
    light = (vTint.rgb * star * 1.7 + vec3(1.0, 0.95, 0.8) * 1.6 * exp(-r * r * 60.0)) * smoothstep(1.0, 0.8, r) * vTint.a;
  }
  gl_FragColor = vec4(light, solid);
}`

export const createFx: CreatePart = ({ scene, rules }) => {
  /* ---- one drawer of squares ---- */
  const g = new InstancedBufferGeometry(), make = (n: number) => new InstancedBufferAttribute(new Float32Array(MOST * n), n).setUsage(DynamicDrawUsage)
  const corners = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), spot = make(4), axis = make(4), tint = make(4), kind = make(3)
  g.setAttribute('position', new BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('spot', spot); g.setAttribute('axis', axis); g.setAttribute('tint', tint); g.setAttribute('kind', kind)
  const paint = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor })
  const mesh = subject(new Mesh(g, paint), false); mesh.frustumCulled = false; mesh.renderOrder = 11; scene.add(mesh)

  const colours = new Map<string, Color>(), colour = (c: string) => { let v = colours.get(c); if (!v) colours.set(c, v = new Color(c)); return v }
  for (const c of ['#f1efe6', '#a3a199', '#59e6ff', '#ffd13a', '#ff5a1f', '#ff2d2d', '#ff6a1a', '#6e655c', '#3d3833', '#8c8a82', '#c9ccd6', ...Object.values(DUST)]) colour(c)
  const SMOKE = new Color('#6b6165'), PALE = new Color('#b9b4b4'), EARTHY = new Color('#8f8a88'), AIR = new Color('#7fe4fb'), GOLD = colour('#ffd13a'), WARM = new Color('#ff8a1f'), FAR = new Color('#8f9ad0'), CYAN = colour('#59e6ff')

  let n = 0, base = 0
  const put = (what: number, x: number, y: number, z: number, ax: number, ay: number, half: number, c: Color, alpha: number, age = 0, turn = 0, heat = 0) => {
    if (n >= MOST || alpha <= 0.004) return
    const i = n * 4, j = n * 3, s = spot.array, a = axis.array, t = tint.array, k = kind.array
    s[i] = x - base; s[i + 1] = y; s[i + 2] = z; s[i + 3] = half; a[i] = ax; a[i + 1] = ay; a[i + 2] = age; a[i + 3] = 0
    t[i] = c.r; t[i + 1] = c.g; t[i + 2] = c.b; t[i + 3] = alpha; k[j] = what; k[j + 1] = turn; k[j + 2] = heat; n++
  }
  const cloud = (x: number, y: number, size: number, c: Color, alpha: number, age: number, turn: number, heat = 0, z = BEHIND) => put(CLOUD, x, y, z, size, 0, size, c, alpha, age, turn, heat)
  /** The same "chance" every time for puff i of a moment. */
  const pick = (i: number, k: number) => { const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return v - Math.floor(v) }
  const out = (t: number) => 1 - (1 - t) ** 3, fade = (t: number, from: number) => t < from ? 1 : Math.max(0, 1 - (t - from) / (1 - from))

  /* ---- moments ---- */
  const moments = Array.from({ length: MOMENTS }, () => ({ kind: '' as Kind, x: 0, y: 0, a: 0, at: 0, seed: 0 }))
  let next = 0, seeds = 0
  const mark = (what: Kind, x: number, y: number, now: number, a = 0) => { const m = moments[next++ % MOMENTS]; m.kind = what; m.x = x; m.y = y; m.a = a; m.at = now; m.seed = ++seeds % 97 }
  const before: (MoonFrame['s']['bits'][number] | null)[] = Array.from({ length: MOST }, () => null), unused: (Thing | null)[] = Array.from({ length: 64 }, () => null)
  let had = 0, waiting = 0, sprung: Thing | null = null

  /** What has just happened, read off the picture: new bits are at the end of the list, and their first colour says what threw them. */
  function notice(f: MoonFrame) {
    const { s, now } = f, bits = s.bits
    let i = bits.length - 1
    find: for (; i >= 0; i--) for (let j = had - 1; j >= 0; j--) if (before[j] === bits[i]) break find
    const b = bits[i + 1]
    if (b) {
      const count = bits.length - i - 1, up = Y(b.y), a = (s.angle * Math.PI) / 180
      if (b.color === '#ffd13a') s.phase === 'fly' && s.phaseT < 0.2 && count < 24 ? mark('launch', rules.PIVOT_X + Math.cos(a) * 15.5, Y(rules.PIVOT_Y - Math.sin(a) * 15.5), now, a) : mark('boom', b.x, 5, now)
      else if (b.color === '#ff2d2d') mark('flare', b.x, 6, now)
      else if (b.color === '#f1efe6') mark('puff', b.x, up, now)
      else if (b.color === '#6e655c' && up < 4) mark(count > 9 ? 'crater' : 'land', b.x, 0, now, f.hero ? f.hero.vx : 0)
      else mark('chip', b.x, up, now)
    }
    had = Math.min(bits.length, MOST)
    for (let j = 0; j < had; j++) before[j] = bits[j]
    for (let j = 0; j < waiting; j++) { const o = unused[j]!; if (o.used) mark('coin', o.x, Y(o.y), now) }
  }
  function remember(f: MoonFrame, things: readonly Thing[]) {
    waiting = 0
    let pad: Thing | null = null
    for (const o of things) {
      if (o.kind === 'coin' && !o.used && waiting < unused.length) unused[waiting++] = o
      else if (o.kind === 'pad' && (o.squash ?? 0) > 0.75) { pad = o; if (sprung !== o) mark('boing', o.x, 4, f.now) }
    }
    sprung = pad
  }

  function show(what: Kind, x: number, y: number, a: number, s: number, t: number, k: number) {      // s: seconds since. t: the same, 0 to 1
    const dx = Math.cos(a), dy = Math.sin(a)
    if (what === 'boom') {
      for (let i = 0; i < 11; i++) {                                     // the back row: smoke that climbs and drifts
        const u = Math.min(1, t * (0.85 + 0.3 * pick(i, k))), side = (i / 10) * 2 - 1, far = out(Math.min(1, s * 2.2)), size = (4.5 + 3.5 * pick(i, k + 1)) * (0.45 + 0.75 * out(Math.min(1, s * 1.6)))
        cloud(x + side * 15 * far * (0.6 + 0.5 * pick(i, k + 2)), y + (1 - side * side) * 13 * far * (0.5 + 0.6 * pick(i, k + 3)) + s * 5, size, SMOKE, 0.94 * fade(u, 0.35), u, pick(i, k + 4), Math.max(0, 0.86 - s * (3.4 + 2.2 * pick(i, k + 5))))
      }
      for (let i = 0; i < 6; i++) {                                      // the fireball in front of it
        const q = i * 1.05 + k, far = out(Math.min(1, s * 3)), hot = Math.max(0, 1.02 + 0.12 * pick(i, k + 15) - s * (1.7 + 1.1 * pick(i, k + 6)))
        cloud(x + Math.cos(q) * 6.5 * far, y + 3 + Math.abs(Math.sin(q)) * 7 * far + s * 9, (4 + 2.6 * pick(i, k + 7)) * (0.5 + 0.8 * far), SMOKE, 0.95 * fade(Math.min(1, s / 0.85), 0.35), Math.min(1, s / 0.85), pick(i, k + 8), hot)
      }
      for (let i = 0; i < 8; i++) {                                      // dust thrown along the ground
        const side = i % 2 ? 1 : -1, u = Math.min(1, s / (0.8 + 0.4 * pick(i, k + 9)))
        cloud(x + side * (6 + 22 * out(u) * (0.4 + 0.6 * pick(i, k + 10))), 1.6 + 2 * u, 2 + 3 * out(u), EARTHY, 0.7 * fade(u, 0.2), u, pick(i, k + 11), -1)
      }
      put(RING, x, y, BEHIND - 2, 8 + 34 * out(Math.min(1, s * 2.6)), 0, 8 + 34 * out(Math.min(1, s * 2.6)), WARM, 0.42 * Math.max(0, 1 - s * 4), s * 4, k * 0.37, 1)
      put(FLASH, x, y + 3, BEHIND, 34, 0, 34, WARM, Math.max(0, 1 - s * 13), 0, k * 0.37)
      for (let i = 0; i < 12; i++) {                                     // embers on their own paths, trailing light
        const q = 0.25 + pick(i, k + 12) * 2.65, v = 34 + 40 * pick(i, k + 13), vx = Math.cos(q) * v, vy = Math.sin(q) * v - 60 * s, px = x + vx * s, py = y + Math.sin(q) * v * s - 30 * s * s, l = Math.hypot(vx, vy)
        if (py > 0) put(SPARK, px, py, BEHIND, (vx / l) * 2.6, (vy / l) * 2.6, 0.62, WARM, fade(Math.min(1, s / (0.6 + 0.6 * pick(i, k + 14))), 0.3))
      }
    } else if (what === 'launch') {
      for (let i = 0; i < 12; i++) {                                     // smoke blown out along the barrel, slowing as it swells
        const u = Math.min(1, t * (0.8 + 0.4 * pick(i, k))), far = (4 + 26 * pick(i, k + 1)) * out(Math.min(1, s * 2.4)), wide = (pick(i, k + 2) - 0.5) * (5 + far * 0.5)
        cloud(x + dx * far - dy * wide, y + dy * far + dx * wide + s * 2.5, (2.6 + 3 * pick(i, k + 3)) * (0.45 + 1.1 * out(u)), PALE, 0.72 * fade(u, 0.15), u, pick(i, k + 4), s * (5 + 3 * pick(i, k + 5)) < 1 ? 1 - s * (5 + 3 * pick(i, k + 5)) : -1)
      }
      for (let i = 0; i < 5; i++) { const far = (3 + i * 3.6) * out(Math.min(1, s * 9)); cloud(x + dx * far, y + dy * far, (4.2 - i * 0.5) * (0.7 + s * 3), SMOKE, Math.max(0, 1 - s * 4), s * 2, pick(i, k + 6), 1.12 - i * 0.05 - s * 3.2) }
      put(FLASH, x + dx * 2, y + dy * 2, BEHIND, 24, 0, 24, WARM, Math.max(0, 1 - s * 13), 0, k * 0.37)
      put(RING, x + dx * 14 * s, y + dy * 14 * s, BEHIND, 3 + 60 * s, 0, 3 + 60 * s, WARM, 0.5 * Math.max(0, 1 - s * 5), s * 5, k * 0.37, 1)
      for (let i = 0; i < 10; i++) {
        const q = a + (pick(i, k + 7) - 0.5) * 1.1, v = 60 + 90 * pick(i, k + 8), l = v * (1 - 0.8 * Math.min(1, s * 2)), px = x + Math.cos(q) * (v * s * 0.7), py = y + Math.sin(q) * (v * s * 0.7) - 24 * s * s
        put(SPARK, px, py, BEHIND, Math.cos(q) * (1 + l * 0.03), Math.sin(q) * (1 + l * 0.03), 0.55, WARM, Math.max(0, 1 - s * (1.8 + 1.5 * pick(i, k + 9))))
      }
    } else if (what === 'flare') {
      for (let i = 0; i < 7; i++) { const u = Math.min(1, t * (0.8 + 0.4 * pick(i, k))); cloud(x + (pick(i, k + 1) - 0.5) * 12, y + (4 + 16 * pick(i, k + 2)) * out(u), (2.4 + 2.4 * pick(i, k + 3)) * (0.7 + 0.6 * u), SMOKE, 0.85 * fade(u, 0.3), u, pick(i, k + 4), 1.2 - u * 1.3) }
      put(FLASH, x, y, BEHIND, 20, 0, 20, WARM, 0.8 * Math.max(0, 1 - s * 7), 0, k * 0.37)
    } else if (what === 'land' || what === 'crater') {
      const big = what === 'crater', many = big ? 14 : 8, blown = Math.max(-1, Math.min(1, a / 200))
      for (let i = 0; i < many; i++) {                                   // two low skirts of dust, one each side, leaning the way of travel
        const side = i % 2 ? 1 : -1, u = Math.min(1, t * (0.8 + 0.4 * pick(i, k))), far = (big ? 15 : 9) * out(u) * (0.35 + 0.65 * pick(i, k + 1))
        cloud(x + side * (2 + far) + blown * 5 * out(u), (big ? 1.8 : 1.1) + (big ? 8 : 3) * out(u) * pick(i, k + 2), (big ? 3.2 : 2.2) + (big ? 4.4 : 2.8) * out(u) * (0.5 + 0.5 * pick(i, k + 3)), EARTHY, (big ? 0.95 : 0.8) * fade(u, 0.15), u, pick(i, k + 4), -1)
      }
    } else if (what === 'puff') {
      for (let i = 0; i < 9; i++) { const u = Math.min(1, t * (0.8 + 0.4 * pick(i, k))), down = (i / 8) * 13 * out(u); cloud(x + 2 + (pick(i, k + 3) - 0.5) * (2 + down * 0.7) * (0.4 + u), y + 1 - down, 1.5 + (0.9 + i * 0.3) * out(u) * 1.5, AIR, 0.34 * fade(u, 0.1), u, pick(i, k + 2), -1) }
    } else if (what === 'chip') {
      put(FLASH, x, y, FRONT, 11, 0, 11, WARM, (1 - t) ** 2, 0, k * 0.37)
      for (let i = 0; i < 3; i++) cloud(x + (pick(i, k) - 0.5) * 6 * t, y + (pick(i, k + 1) - 0.5) * 6 * t, 1.5 + 2 * out(t), EARTHY, 0.6 * (1 - t), t, pick(i, k + 2), -1)
    } else if (what === 'coin') {
      put(RING, x, y, FRONT, 2 + 7 * out(t), 0, 2 + 7 * out(t), GOLD, 0.8 * (1 - t) ** 1.5)
      put(GLINT, x, y, FRONT, 8.5 * (0.5 + 0.5 * out(t)), 0, 8.5 * (0.5 + 0.5 * out(t)), GOLD, (1 - t) ** 1.2)
      for (let i = 0; i < 6; i++) { const q = i * 1.047 + k, d = 3 + 8 * out(t), h = (1.4 + 1.3 * pick(i, k)) * (1 - t); put(GLINT, x + Math.cos(q) * d, y + Math.sin(q) * d + 1.5 * t, FRONT, h, 0, h, GOLD, 1) }
    } else if (what === 'boing') {
      put(RING, x, y + 2, BEHIND, 9 + 12 * out(t), 0, 2 + 5 * out(t), CYAN, 0.9 * (1 - t) ** 1.5)
      for (let i = 0; i < 7; i++) { const u = (i / 6) * 2 - 1, h = 3 * (1 - t); put(SPARK, x + u * (8 + 3 * t), y + 2 + 16 * out(t) * (0.5 + 0.5 * pick(i, k)), BEHIND, u * 0.3 * h, h, 0.5, CYAN, 1 - t) }
    }
  }

  /** High up there is nothing to go by, so specks of dust go by: nearer than the course and moving with the camera's own speed, longer the faster it flies. */
  function drift(f: MoonFrame) {
    const up = Math.min(1, Math.max(0, (-f.camY - 10) / 50)), { vx, vy } = f.hero!, v = Math.hypot(vx, vy)
    if (up <= 0 || v < 40) return
    const l = Math.min(11, v * 0.026), ax = (vx / v) * l, ay = (-vy / v) * l, k = Math.min(1, v / 260)
    for (let i = 0; i < 26; i++) {
      const pace = 0.5 + 0.9 * pick(i, 3), x = pick(i, 1) * 230 - f.camX * pace, y = pick(i, 2) * 180 - f.camY * pace, sx = x - Math.floor(x / 230) * 230 - 19, sy = y - Math.floor(y / 180) * 180 - 18
      put(MOTE, f.camX + sx, Y(f.camY + sy), BEHIND - 4, ax * pace, ay * pace, 0.32 + 0.3 * pace, FAR, up * k * (0.16 + 0.22 * pick(i, 4)))
    }
  }

  const done = () => {
    mesh.visible = n > 0; g.instanceCount = n; mesh.position.x = base
    if (n) for (const a of [spot, axis, tint, kind]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true }
  }
  return {
    update(f, w) {
      const s = f.s
      n = 0; base = Math.round(f.camX)
      if (s.calm || s.phase === 'aim' || s.phase === 'power') { for (const m of moments) m.kind = ''; had = waiting = 0; sprung = null; if (s.calm || !s.bits.length) { done(); return } }
      else { notice(f); remember(f, w.visible) }
      let burning = false
      for (const m of moments) if (m.kind) {
        const age = (f.now - m.at) / 1000, last = LASTS[m.kind]
        if (age < 0 || age >= last) { m.kind = ''; continue }
        if (m.x > f.camX - 50 && m.x < f.camX + rules.W + 50) show(m.kind, m.x, m.y, m.a, age, age / last, m.seed)
        // the light it throws on the ground and on whatever stands near
        if (m.kind === 'launch' || m.kind === 'boom') burning = true
        if (m.kind === 'launch') w.light(3, m.x + Math.cos(m.a) * 4, m.y + Math.sin(m.a) * 4, 10, '#ffb84a', 260 * Math.max(0, 1 - age * 5))
        else if (m.kind === 'boom') w.light(2.5, m.x, 10, 10, '#ff8a2a', 620 * Math.max(0, 1 - age * 1.8) ** 2)
        else if (m.kind === 'flare') w.light(2, m.x, 9, 9, '#ff7a22', 700 * (1 - age / last) ** 2)
      }
      for (const b of s.bits) {
        const vx = b.vx ?? 0, vy = -(b.vy ?? 0), v = Math.hypot(vx, vy), cx = v > 1 ? vx / v : 1, cy = v > 1 ? vy / v : 0, left = Math.min(1, (b.life ?? 1) * 4), y = Y(b.y), c = colour(DUST[b.color] ?? b.color)
        if (y < 0) continue
        if (b.color.startsWith('#ff')) put(SPARK, b.x, y, FRONT, cx * Math.min(6, 1.1 + v * 0.04), cy * Math.min(6, 1.1 + v * 0.04), 0.62, c, left)
        else if (b.color === '#f1efe6' && burning) put(SPARK, b.x, y, BEHIND, cx * Math.min(5, 1 + v * 0.03), cy * Math.min(5, 1 + v * 0.03), 0.5, GOLD, left)
        else if (b.color === '#59e6ff' || b.color === '#f1efe6' || (b.color === '#a3a199' && y > 12)) { const l = Math.min(5, 1.4 + v * 0.05); put(GAS, b.x, y, BEHIND, cx * l, cy * l, 0.6, CYAN, 0.38 * left) }
        else { const l = (0.62 + Math.min(0.5, v * 0.006)) * (0.5 + 0.5 * left); put(GRIT, b.x, y, BEHIND, cx * l, cy * l, l * 0.85, c, 1, 0, (b.x * 0.13) % 1) }
      }
      if (f.hero && s.phase === 'fly') drift(f)
      done()
    },
    showAll() { n = 0; base = 0; for (let k = 0; k < 8; k++) put(k, 60 + k * 8, 60, FRONT, 4, 0, 4, GOLD, 1, 0.2, 0.3, 0.5); done() },
    dispose() { g.dispose(); paint.dispose() },
  }
}
