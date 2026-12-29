import { BufferAttribute, BufferGeometry, CustomBlending, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, ShaderMaterial, Vector2, ZeroFactor } from 'three'
import { BRAND, FOIL_GLSL, glsl } from '../../gfx/brand'
import { LAYER } from '../../gfx/contract'
import { constellationMesh, COSMOS_GLSL, type SkyFigure } from '../../gfx/cosmos'
import { NEBULA_GLSL, RIDGE_GLSL, VIOLET_LIGHT } from '../../gfx/night'
import { bake } from '../moonshot3d/backdrop'
import { HILLS, ridge } from './backdrop-hills'
import { type CreatePart, DIST, EYE, H, W, WRAP } from './contract'

/* ============================================================
   THE SKY AND THE RIDGE. The site's own nebula on black: emerald
   above, a gold heart, violet below, from the upper left to the lower
   right (dark in the chain counter's corner), a far field of faint stars
   with the game's own 45 as the brightest, a violet gas giant with a
   ring of holographic foil where the classic picture has its planet, and
   one low range of dark violet hills behind the trampoline, its crest a
   violet neon line, with a low fire glow behind it.
   COZMC's sky is in it too (the brand guide: "starfields, faint
   galaxies, zodiac and nebula details"): two far galaxies and three
   thin veils of gas (two along the band, one low on the right), violet
   running to cyan, in the sky's own picture; and three zodiac figures as plain star points
   joined by hair lines (Leo upper left, Scorpius low on the band,
   Gemini under the planet). All of it is fainter than the stars and
   stands still.
   Everything is drawn once while loading; playing only looks the
   pictures up. Nothing here is brighter than what moves.
   ============================================================ */

/** The planet: classic's place and size. Its ring rises to the right and is seen from a little above. */
const PLANET = { x: 163, y: 27, r: 12, half: 2.1, lean: 0.236, tilt: 0.215 }
/** The sky's picture covers a little more than the screen, for the shake. */
const EDGE = 8
/** The most things the cloud gives way to, and how much of it (as the picture stores it: a square root) is left where one is. */
const MOST = 12, THIN = 0.42
/** Classic pixels, y down, to the screen; `shake` is the game's. */
const PLACE = `uniform vec2 shake; vec4 place(vec2 p) { p += shake; return vec4(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 1.0, 1.0); }`
const band = (x: number) => 92 - x * 0.34 + Math.sin(x * 0.045) * 7
/* Places are classic pixels (x, row). The chain counter's corner (x 52 to 140, above row 30) is left plain, and so is the planet's. */
/** x, row, length, which way it points, how round it looks, a number of its own. No ring, no dark middle: a smudge. */
const GALAXIES = [[24, 17, 12, 0.55, 0.42, 1], [121, 92, 9, -0.7, 0.34, 2]] as const
/** x, row, length, thickness, which way it points, a number of its own, 1: violet to cyan, -1: cyan to violet. Two lie along the band, one low on the right. */
const WISPS = [[66, 77, 50, 2.3, -0.42, 1, 1], [114, 58, 58, 2.5, -0.36, 2, -1], [152, 101, 44, 2.1, 0.22, 3, 1]] as const
/** How much of the shared pieces' light this sky takes, for galaxies and for veils (measured in the finished picture: a galaxy's middle stays under 40
    of 255 and a veil under 26). */
const FAINT = { galaxy: 0.95, veil: 0.5 } as const
/** The zodiac here: three figures, each where the sky is quiet. x, row of its middle, and the pixels its larger side takes. */
const FIGURES: readonly SkyFigure[] = [{ sign: 'leo', x: 31, y: 47, size: 30 }, { sign: 'scorpio', x: 38, y: 95, size: 26 }, { sign: 'gemini', x: 166, y: 74, size: 26 }]

/** The cloud, stored bright (square root of light / 0.05) so a dark sky has no steps in it. */
const SKY_MAP = /* glsl */`${COSMOS_GLSL}${NEBULA_GLSL}
void main() {
  vec2 q = vec2(vUv.x * ${W + 2 * EDGE}.0 - ${EDGE}.0, (1.0 - vUv.y) * ${H + 2 * EDGE}.0 - ${EDGE}.0), m = (q + 40.0) / 34.0;
  vec2 bend = vec2(fbm(m, ivec2(64, 64), 5, 4), fbm(m + 0.5, ivec2(64, 64), 15, 4));
  // the site's own nebula, corner to corner: emerald above and to the left, a gold heart at about x 62, row 72, violet smoke below and to the right
  float mid = 92.0 - q.x * 0.34 + sin(q.x * 0.045) * 7.0 + bend.y * 16.0, off = (mid - q.y) / 27.0;
  float wool = fbm(m * 2.6 + bend * 1.4, ivec2(64, 64), 25, 6), smoke = fbm(m * 1.2 + bend * 2.0 + 0.7, ivec2(64, 64), 65, 5), thread = ridges(m * vec2(1.3, 2.6) + bend * 1.6, ivec2(64, 64), 75, 5);
  float lane = smoothstep(-0.02, 0.30, fbm(m * 1.8 + bend * 1.8 + 0.2, ivec2(64, 64), 45, 6) + 0.10 * exp(-off * off * 9.0));
  float along = exp(-pow((q.x - 62.0) / 44.0, 2.0)), thick = 0.45 + 0.55 * exp(-pow((q.x - 80.0) / 90.0, 2.0));
  float plain = mix(0.35, 1.0, smoothstep(0.0, 16.0, max(max(56.0 - q.x, q.x - 136.0), q.y - 28.0)));      // the chain counter's corner stays dark
  vec3 c = vec3(0.00020, 0.00022, 0.00045) + plain * nebula(off, (0.42 + 1.35 * thread * thread + 0.95 * wool) * thick, 0.50 + 2.25 * smoke, along * (0.62 + 0.68 * wool), lane);
  // far galaxies and thin veils of gas
  const vec3 violet = ${glsl(BRAND.violet)}, cyan = ${glsl(BRAND.cyan)}; vec3 galaxies = vec3(0.0), veils = vec3(0.0);
${GALAXIES.map(g => `  galaxies += cosmosGalaxy(q, vec2(${g[0]}.0, ${g[1]}.0), ${g[2].toFixed(1)}, ${g[3].toFixed(2)}, ${g[4].toFixed(2)}, ${g[5].toFixed(1)});`).join('\n')}
${WISPS.map(w => `  veils += cosmosWisp(q, vec2(${w[0]}.0, ${w[1]}.0), vec2(${w[2].toFixed(1)}, ${w[3].toFixed(1)}), ${w[4].toFixed(2)}, ${w[5].toFixed(1)}, ${w[6] > 0 ? 'violet, cyan' : 'cyan, violet'});`).join('\n')}
  c += galaxies * ${FAINT.galaxy.toFixed(2)} + veils * ${FAINT.veil.toFixed(2)};
  gl_FragColor = vec4(sqrt(clamp(c / 0.05, 0.0, 1.0)), 1.0);
}`

/** A gas giant and its ring, lit from the upper left. rgb: light as its square root, never brighter than 1 = 0.1; a: how solid. */
const planetMap = (size: number) => /* glsl */`
const float LEAN = ${PLANET.lean}, TILT = ${PLANET.tilt};
float rings(float d) {                                                      // how much dust there is at d planet radii from the middle
  float a = smoothstep(1.27, 1.33, d) * smoothstep(1.86, 1.78, d);
  a *= 1.0 - 0.92 * smoothstep(1.50, 1.52, d) * smoothstep(1.585, 1.565, d);                                // the gap
  a *= 0.55 + 0.45 * sin(d * 61.0) * sin(d * 23.0 + 1.0) + 0.25 * sin(d * 140.0);
  return clamp(a * mix(0.55, 1.0, smoothstep(1.34, 1.48, d)) * mix(1.0, 0.6, smoothstep(1.60, 1.75, d)), 0.0, 1.0);
}
void main() {
  vec2 at = (vUv * 2.0 - 1.0) * ${PLANET.half.toFixed(2)}; float c0 = cos(LEAN), s0 = sin(LEAN); vec2 p = vec2(c0 * at.x + s0 * at.y, -s0 * at.x + c0 * at.y);     // p: with the ring lying level
  vec3 sun = normalize(vec3(-0.66, 0.60, 0.45)); sun.xy = vec2(c0 * sun.x + s0 * sun.y, -s0 * sun.x + c0 * sun.y);
  float sI = sin(TILT), cI = cos(TILT); vec3 pole = vec3(0.0, cI, sI);
  float r = length(p), px = ${(2 * PLANET.half / size).toFixed(5)};
  // the globe
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r * r))); float lat = dot(n, pole), lon = atan(dot(n, vec3(1.0, 0.0, 0.0)), dot(n, vec3(0.0, -sI, cI)));
  vec2 flow = vec2(lon * 2.2, lat * 9.0); float swirl = fbm(flow + 3.0, ivec2(64, 64), 7, 4), fine = fbm(flow * vec2(3.0, 2.2) + swirl * 1.5, ivec2(64, 64), 17, 4);
  float l = lat + 0.075 * (swirl - 0.5) + 0.030 * (fine - 0.5), zones = 0.5 + 0.5 * sin(l * 21.0 + 1.3 * sin(l * 7.0 + 0.4)), belts = 0.5 + 0.5 * sin(l * 47.0 + 2.0);
  vec3 tone = mix(vec3(0.150, 0.085, 0.420), vec3(0.300, 0.215, 0.560), smoothstep(0.25, 0.85, zones + 0.35 * fine));
  tone = mix(tone, vec3(0.090, 0.050, 0.300), 0.55 * smoothstep(0.55, 0.95, belts) * (0.6 + 0.8 * swirl)); tone = mix(tone, vec3(0.42, 0.33, 0.60), 0.35 * smoothstep(0.80, 0.97, abs(lat)));
  vec2 storm = vec2((lon - 0.5) * 0.9, (lat + 0.30) * 5.0); tone = mix(tone, vec3(0.46, 0.30, 0.52), 0.8 * smoothstep(1.0, 0.55, length(storm)) * (0.7 + 0.6 * fine));
  float day = dot(n, sun), lit = smoothstep(-0.10, 0.30, day) * (0.10 + 0.90 * pow(max(day, 0.0), 0.8)) * (0.22 + 0.78 * pow(max(n.z, 0.0), 0.7));
  // the ring's shadow lies across it
  float t = -dot(n, pole) / dot(sun, pole); vec3 q = n + sun * t; if (t > 0.0) lit *= 1.0 - 0.75 * rings(length(q));
  vec3 globe = tone * (lit * 0.36 + 0.004) + vec3(0.016, 0.012, 0.045) * pow(1.0 - n.z, 3.0) * smoothstep(-0.2, 0.5, day);
  float inside = smoothstep(1.0 + px, 1.0 - px, r);
  // the ring: P is the spot of the ring's plane this pixel looks at
  vec3 P = vec3(p.x, p.y, -p.y * cI / sI); float d = length(P), dust = rings(d), along = dot(P, sun), miss = sqrt(max(0.0, d * d - along * along));
  float shade = along < 0.0 ? smoothstep(0.96, 1.03, miss) : 1.0;
  vec3 ring = mix(vec3(0.36, 0.27, 0.17), vec3(0.50, 0.42, 0.30), 0.5 + 0.5 * sin(d * 37.0)) * (0.42 * (0.12 + 0.88 * shade) * (0.8 + 0.5 * abs(sun.y)) + 0.002);
  float front = step(p.y, 0.0), ringA = dust * 0.88 * (1.0 - inside * (1.0 - front));
  vec3 c = mix(globe, ring, front * dust * 0.88 * inside); float a = max(inside, ringA);
  if (inside < 1.0) c = mix(ring, c, inside / max(a, 0.0001));               // at the globe's edge: only as much ring as there is ring (no outline round the night side)
  gl_FragColor = vec4(sqrt(clamp(c / 0.1, 0.0, 1.0)), a);
}`

export const createBackdrop: CreatePart = ({ scene, rules, tier, gl, maps }) => {
  const fine = tier.layered, small = tier.textures < 512
  const junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const shake = { value: new Vector2() }, plain = { depthTest: false, depthWrite: false }

  /* ---- the ridge: one picture on one upright sheet ---- */
  const seen = W * (1 - HILLS.z / DIST) * 1.08, map = keep(ridge(gl, fine ? 2560 : small ? 1280 : 2048, fine ? 192 : small ? 96 : 128, fine, small, maps, 'backdrop/hills'))
  const sheet = keep(new PlaneGeometry(seen, HILLS.high - HILLS.low)); sheet.translate(0, (HILLS.high + HILLS.low) / 2, 0)
  const hills = new Mesh(sheet, keep(new ShaderMaterial({
    uniforms: { map: { value: map.texture }, edge: { value: 1.7 / (HILLS.high - HILLS.low) } }, transparent: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vAt; void main() { vAt = vec2(0.37 + position.x / ${HILLS.tile}.0, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform float edge; varying vec2 vAt; ${RIDGE_GLSL}
      void main() {
        vec2 t = texture2D(map, vAt, -0.4).rg; if (t.g < 0.03) discard;
        float l = t.r / t.g; l *= l;
        vec3 c = mix(vec3(0.0010, 0.0008, 0.0026), vec3(0.0300, 0.0220, 0.0560), l);                      // dark violet dust: the light is on the crest
        c *= mix(0.50, 1.0, smoothstep(0.10, 0.45, vAt.y));                                                // the plain at our feet lies in the last of the light
        c /= pow(1.0 + pow(c.r / 0.0500, 3.0), 0.33333);                                                   // never bright enough to compete with play
        c += ridgeLine(map, vAt, edge, ${VIOLET_LIGHT} * 0.55);
        gl_FragColor = vec4(c, 1.0) * t.g;
      }`,
  })))
  hills.position.set(EYE.x, 0, HILLS.z); hills.renderOrder = -30; hills.frustumCulled = false; scene.add(hills)                // layer 0: world

  /* ---- deep space ---- */
  const nebula = keep(bake(gl, fine ? 768 : 512, fine ? 576 : 384, 'picture', SKY_MAP, {}, false, false, maps, 'backdrop/sky'))
  const live = { value: Array.from({ length: MOST }, () => new Vector2()) }, liveCount = { value: 0 }      // where the astronaut and the live aliens are
  const deep = new Mesh(keep(new PlaneGeometry(2, 2)), keep(new ShaderMaterial({
    ...plain, uniforms: { shake, map: { value: nebula.texture }, live, liveCount }, blending: NoBlending,
    vertexShader: `varying vec2 at, vAt; ${PLACE} void main() { vAt = position.xy * 0.5 + 0.5; at = vec2(vAt.x * ${W + 2 * EDGE}.0 - ${EDGE}.0, (1.0 - vAt.y) * ${H + 2 * EDGE}.0 - ${EDGE}.0); gl_Position = place(at); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; uniform vec2 live[${MOST}]; uniform int liveCount; varying vec2 at, vAt;
      void main() {
        vec3 c = texture2D(map, vAt).rgb;
        // the cloud thins round whatever is in play, so that everything in the air stands on black as it did before there was a nebula: most near its middle, not at all from 31 units on
        float left = 1.0; for (int i = 0; i < ${MOST}; i++) { if (i >= liveCount) break; vec2 to = at - live[i]; left = min(left, smoothstep(20.0, 1000.0, dot(to, to))); }
        c *= mix(${THIN}, 1.0, left);
        float near = exp(-max(0.0, 124.0 - at.y) / 22.0);                                                  // a low fire glow behind the hills
        gl_FragColor = vec4(c * c * 0.120 + vec3(0.0600, 0.0120, 0.0030) * near * near * smoothstep(127.0, 123.0, at.y) * mix(0.55, 1.0, left), 1.0);
      }`,
  })))

  /* ---- stars: a far field of faint ones that gathers along the band, and the game's own, where the game has them ---- */
  const tints = [[1, 0.98, 0.94], [0.82, 0.91, 1.10], [1.08, 0.92, 0.78], [0.92, 0.93, 1.06], [0.96, 1, 1.04]]
  let seed = 7
  const chance = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const specks: number[] = [], glints: number[] = []
  const counter = (x: number, y: number) => x > 52 && x < 140 && y < 30
  for (let i = 0, n = fine ? 1500 : small ? 600 : 900; i < n; i++) {
    const x = -EDGE + chance() * (W + 2 * EDGE), y = i % 7 < 4 ? band(x) + (chance() + chance() + chance() - 1.5) * 34 : -EDGE + chance() * 136, b = (0.020 + 0.26 * chance() ** 7) * (counter(x, y) ? 0.35 : 1), t = tints[Math.floor(chance() * 5)]
    specks.push(x, y, 0); glints.push(b * t[0], b * t[1], b * t[2])
  }
  const dust = keep(new BufferGeometry()); dust.setAttribute('position', new BufferAttribute(new Float32Array(specks), 3)); dust.setAttribute('color', new BufferAttribute(new Float32Array(glints), 3))
  const light = { blending: CustomBlending, blendSrc: OneFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor } as const
  const fade = `(1.0 - 0.85 * smoothstep(92.0, 122.0, p.y))`              // thinner towards the ground
  const grain = { value: 5 }
  const far = new Points(dust, keep(new ShaderMaterial({
    ...plain, ...light, uniforms: { shake, grain },
    vertexShader: `attribute vec3 color; uniform float grain; varying vec3 vLight; ${PLACE} void main() { vec2 p = position.xy; vLight = color * ${fade}; gl_PointSize = grain; gl_Position = place(p); }`,
    fragmentShader: 'varying vec3 vLight; void main() { vec2 p = (gl_PointCoord - 0.5) * 5.0; gl_FragColor = vec4(vLight * exp(-dot(p, p) * 1.1), 0.0); }',
  })))
  const corner: number[] = [], star: number[] = [], look: number[] = [], index: number[] = []
  rules.stars.forEach((s, i) => {
    const bright = s.z === 2, t = tints[i % 5], b = (bright ? 0.42 : 0.13) * (0.75 + 0.5 * (((i * 7919) % 13) / 12)), v = corner.length / 3
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { corner.push(a, c, bright ? (i % 3 === 0 ? 1.9 : 1.45) : 1.05); star.push(s.x + 0.5, s.y + 0.5); look.push(b * t[0], b * t[1], b * t[2]) }
    index.push(v, v + 2, v + 1, v, v + 3, v + 2)
  })
  const dots = keep(new BufferGeometry()), put = (name: string, list: number[], n: number) => dots.setAttribute(name, new BufferAttribute(new Float32Array(list), n))
  put('position', corner, 3); put('star', star, 2); put('look', look, 3); dots.setIndex(index)
  const dot = { value: 0.2 }
  const stars = new Mesh(dots, keep(new ShaderMaterial({
    ...plain, ...light, uniforms: { shake, dot }, side: 2,
    vertexShader: `attribute vec2 star; attribute vec3 look; uniform float dot; varying vec2 vAt; varying vec3 vLight; ${PLACE}
      void main() { vec2 p = star; vAt = position.xy * 3.0; vLight = look * ${fade}; gl_Position = place(p + position.xy * position.z * dot * 3.0); }`,
    fragmentShader: 'varying vec2 vAt; varying vec3 vLight; void main() { float d = dot(vAt, vAt); gl_FragColor = vec4(vLight * (exp(-d * 1.1) + 0.05 * exp(-d * 0.35) * step(d, 9.0)), 0.0); }',
  })))

  /* ---- the ringed planet ---- */
  const size = fine ? 512 : small ? 256 : 384, globe = keep(bake(gl, size, size, 'picture', planetMap(size), {}, false, true, maps, 'backdrop/planet'))
  const planet = new Mesh(keep(new PlaneGeometry(2, 2)), keep(new ShaderMaterial({
    ...plain, uniforms: { shake, map: { value: globe.texture } }, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vAt; ${PLACE} void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = place(vec2(${PLANET.x}.0, ${PLANET.y}.0) + vec2(position.x, -position.y) * ${(PLANET.r * PLANET.half).toFixed(2)}); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; varying vec2 vAt; ${FOIL_GLSL}
      void main() {
        vec4 t = texture2D(map, vAt); vec3 c = t.rgb * t.rgb * 0.1;
        c /= pow(1.0 + pow(dot(c, vec3(0.2126, 0.7152, 0.0722)) / 0.070, 5.0), 0.2);                       // it sits behind play: never bright
        // its ring is holographic foil, found from the ring's own ellipse (planetMap: p lies level with it, d planet radii from the middle): the light and shade
        // of its dust stay, only the colour is the foil's, once along the ring and a little across it
        vec2 at = (vAt * 2.0 - 1.0) * ${PLANET.half.toFixed(2)}, p = vec2(${Math.cos(PLANET.lean).toFixed(4)} * at.x + ${Math.sin(PLANET.lean).toFixed(4)} * at.y, ${(-Math.sin(PLANET.lean)).toFixed(4)} * at.x + ${Math.cos(PLANET.lean).toFixed(4)} * at.y);
        float d = length(vec2(p.x, p.y / ${Math.sin(PLANET.tilt).toFixed(4)})), ring = smoothstep(1.25, 1.31, d) * smoothstep(1.88, 1.82, d) * max(step(1.0, length(p)), step(p.y, 0.0));
        vec3 foil = cozmcFoil(0.5 + p.x * 0.27 + d * 0.5) * min(dot(c, vec3(0.4)) * 7.0, 0.30);
        c = mix(c * vec3(1.10, 0.90, 1.50), foil, ring);
        gl_FragColor = vec4(c * t.a, t.a);
      }`,
  })))
  ;[deep, far, stars, planet].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = -103 + i; m.layers.set(LAYER.sky); scene.add(m) })
  /* The zodiac: each figure's real stars as ordinary star points, joined by hair lines. They stand still, shake with the sky, and thin towards the
     ground as the stars do. After the stars, behind the planet. */
  const zodiac = constellationMesh(FIGURES, `${PLACE} vec4 placeSky(vec2 p, vec2 home) { skyLight = ${fade}; return place(p); }`, { shake }, { lines: true, dot })
  keep(zodiac.geometry); keep(zodiac.material); zodiac.renderOrder = -100.5; scene.add(zodiac)

  const pixels = new Vector2()
  return {
    update(f) {
      shake.value.set(f.jx, f.jy)
      let n = 0
      const p = f.hero, mark = (x: number, y: number) => { if (n < MOST) live.value[n++].set(x, y) }
      mark(p.x, p.y); if (p.x < 14 || p.x > 178) mark(p.x < 96 ? p.x + WRAP : p.x - WRAP, p.y)      // and its second copy at the picture's edge
      for (const o of f.v.foes) if (!o.dead) mark(o.x, o.y)
      liveCount.value = n
      dot.value = Math.max(0.75, gl.getDrawingBufferSize(pixels).x / 1150) * (W / pixels.x)      // a star is about one and a half device pixels
      grain.value = Math.max(0.75, pixels.x / 1150) * 4.4
    },
    showAll() {},
    dispose() { for (const o of junk) o.dispose() },
  }
}
