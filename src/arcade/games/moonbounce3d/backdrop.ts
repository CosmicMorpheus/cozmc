import { BufferAttribute, BufferGeometry, CustomBlending, Mesh, NoBlending, OneFactor, OneMinusSrcAlphaFactor, PlaneGeometry, Points, ShaderMaterial, Vector2, ZeroFactor } from 'three'
import { LAYER } from '../../gfx/contract'
import { bake } from '../moonshot3d/backdrop'
import { HILLS, ridge } from './backdrop-hills'
import { type CreatePart, DIST, EYE, H, W } from './contract'

/* ============================================================
   THE SKY AND THE RIDGE. Near-black space with a faint violet band
   from lower left to upper right (kept out of the chain counter's
   corner), a far field of faint stars with the game's own 45 as the
   brightest, a ringed violet gas giant where the classic picture has
   its planet, and one low range of hills behind the trampoline.
   Everything is drawn once while loading; playing only looks the
   pictures up. Nothing here is brighter than what moves.
   ============================================================ */

/** The planet: classic's place and size. Its ring rises to the right and is seen from a little above. */
const PLANET = { x: 163, y: 27, r: 12, half: 2.1, lean: 0.236, tilt: 0.215 }
/** The sky's picture covers a little more than the screen, for the shake. */
const EDGE = 8
/** Classic pixels, y down, to the screen; `shake` is the game's. */
const PLACE = `uniform vec2 shake; vec4 place(vec2 p) { p += shake; return vec4(p.x / ${W}.0 * 2.0 - 1.0, 1.0 - p.y / ${H}.0 * 2.0, 1.0, 1.0); }`
const band = (x: number) => 108 - x * 0.44 + Math.sin(x * 0.06) * 9

/** The band, stored bright (square root of light / 0.05) so a dark sky has no steps in it. */
const SKY_MAP = /* glsl */`
void main() {
  vec2 q = vec2(vUv.x * ${W + 2 * EDGE}.0 - ${EDGE}.0, (1.0 - vUv.y) * ${H + 2 * EDGE}.0 - ${EDGE}.0), m = (q + 40.0) / 34.0;
  vec2 bend = vec2(fbm(m, ivec2(64, 64), 5, 4), fbm(m + 0.5, ivec2(64, 64), 15, 4));
  float mid = 108.0 - q.x * 0.44 + sin(q.x * 0.06) * 9.0 + bend.y * 24.0, off = (q.y - mid) / 19.0;
  float glow = exp(-off * off), cloud = fbm(m * 2.6 + bend * 1.4, ivec2(64, 64), 25, 6);
  float lane = smoothstep(-0.02, 0.30, fbm(m * 1.8 + bend * 1.8 + 0.2, ivec2(64, 64), 45, 6) + 0.16 * exp(-off * off * 9.0)) * exp(-off * off * 1.6);
  float light = glow * (0.50 + 1.4 * cloud) * (1.0 - 0.84 * lane);
  light *= mix(0.10, 1.0, smoothstep(0.0, 16.0, max(max(56.0 - q.x, q.x - 136.0), q.y - 28.0)));          // the chain counter's corner stays plain
  vec3 c = vec3(0.00030, 0.00028, 0.00050) + 0.45 * max(light, 0.0) * mix(vec3(0.0030, 0.0019, 0.0058), vec3(0.0058, 0.0034, 0.0064), smoothstep(0.35, 0.95, glow * (0.6 + cloud)));
  c += vec3(0.00024, 0.00018, 0.00046) * smoothstep(-0.2, 0.5, fbm(m * 0.5 + 0.3, ivec2(64, 64), 35, 4));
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
    uniforms: { map: { value: map.texture } }, transparent: false, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `varying vec2 vAt; void main() { vAt = vec2(0.37 + position.x / ${HILLS.tile}.0, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; varying vec2 vAt;
      void main() {
        vec2 t = texture2D(map, vAt, -0.4).rg; if (t.g < 0.03) discard;
        float l = t.r / t.g; l *= l;
        vec3 c = mix(vec3(0.0016, 0.0018, 0.0038), vec3(0.1010, 0.0990, 0.1010), l);                      // sunlit dust is grey, shade a little violet
        c *= mix(0.50, 1.0, smoothstep(0.10, 0.45, vAt.y));                                                // the plain at our feet lies in the last of the light
        c /= pow(1.0 + pow(c.r / 0.0500, 3.0), 0.33333);                                                   // never bright enough to compete with play
        gl_FragColor = vec4(c, 1.0) * t.g;
      }`,
  })))
  hills.position.set(EYE.x, 0, HILLS.z); hills.renderOrder = -30; hills.frustumCulled = false; scene.add(hills)                // layer 0: world

  /* ---- deep space ---- */
  const nebula = keep(bake(gl, fine ? 768 : 512, fine ? 576 : 384, 'picture', SKY_MAP, {}, false, false, maps, 'backdrop/sky'))
  const deep = new Mesh(keep(new PlaneGeometry(2, 2)), keep(new ShaderMaterial({
    ...plain, uniforms: { shake, map: { value: nebula.texture } }, blending: NoBlending,
    vertexShader: `varying vec2 at, vAt; ${PLACE} void main() { vAt = position.xy * 0.5 + 0.5; at = vec2(vAt.x * ${W + 2 * EDGE}.0 - ${EDGE}.0, (1.0 - vAt.y) * ${H + 2 * EDGE}.0 - ${EDGE}.0); gl_Position = place(at); }`,
    fragmentShader: /* glsl */`uniform sampler2D map; varying vec2 at, vAt;
      void main() {
        vec3 c = texture2D(map, vAt).rgb;
        float near = exp(-max(0.0, 124.0 - at.y) / 22.0);                                                  // a breath of light behind the hills
        gl_FragColor = vec4(c * c * 0.120 + vec3(0.0016, 0.0016, 0.0032) * near, 1.0);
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
    fragmentShader: /* glsl */`uniform sampler2D map; varying vec2 vAt;
      void main() {
        vec4 t = texture2D(map, vAt); vec3 c = t.rgb * t.rgb * 0.1;
        c /= pow(1.0 + pow(dot(c, vec3(0.2126, 0.7152, 0.0722)) / 0.070, 5.0), 0.2);                       // it sits behind play: never bright
        gl_FragColor = vec4(c * t.a, t.a);
      }`,
  })))
  ;[deep, far, stars, planet].forEach((m, i) => { m.frustumCulled = false; m.renderOrder = -103 + i; m.layers.set(LAYER.sky); scene.add(m) })

  const pixels = new Vector2()
  return {
    update(f) {
      shake.value.set(f.jx, f.jy)
      dot.value = Math.max(0.75, gl.getDrawingBufferSize(pixels).x / 1150) * (W / pixels.x)      // a star is about one and a half device pixels
      grain.value = Math.max(0.75, pixels.x / 1150) * 4.4
    },
    showAll() {},
    dispose() { for (const o of junk) o.dispose() },
  }
}
