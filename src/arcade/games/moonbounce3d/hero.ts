import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Group, type Material, Matrix4, Mesh, ObjectSpaceNormalMap, OneFactor, OneMinusSrcAlphaFactor, Plane,
  ShaderMaterial, SkinnedMesh, Vector3, Vector4,
} from 'three'
import { litBy } from '../../gfx/night'
import { glassShape, LAMP, shellShape } from '../moonshot3d/heroBody'
import { createMaps, type Paint } from '../moonshot3d/heroMaps'
import { type BounceFrame, type CreatePart, DIST, EYE, GROUND, HERO_SCALE, NET, R, WRAP, Y, netY, pin, shown, subject } from './contract'
import { CAPSULES, createPose, type Moment } from './heroPose'
import { suitShape } from './heroShape'

/* ============================================================
   THE ASTRONAUT OF MOON BOUNCE: Moonshot's suit, bones, six skins and
   visor (moonshot3d/heroBody.ts, heroMaps.ts), drawn at HERO_SCALE so
   that the WHOLE figure is the game's ball: upright, feet first, the
   soles where the ball's lowest point is, on the net when it lands and
   on an alien's top when it stomps. heroPose.ts moves it. A second
   copy stands one world's width away near the edges, so the figure
   never pops when it leaves on one side and comes back on the other.
   The materials below are Moonshot's own (moonshot3d/hero.ts does not
   export them): copied, with what only that game needs left out.
   ============================================================ */

const S = HERO_SCALE
interface Look extends Paint { light: string; edge: string; edgeGlow: number; coat: string; coat2: string; film: number; trail: string; faint: number }
const LOOKS: Record<string, Look> = {
  classic: { kind: 0, cloth: '#e9e7e1', accent: '#1d4fa3', trim: '#5b5d62', metal: '#b9bcc2', shell: '#e9e6de', dust: 0.26, wear: 0.7, light: '#8dff6a', edge: '#aebfdc', edgeGlow: 0.10, coat: '#ffd592', coat2: '#d08434', film: 0, trail: '#ffffff', faint: 0 },
  comet: { kind: 1, cloth: '#86a2b0', accent: '#2a9dbb', trim: '#3d5a69', metal: '#a9c3cf', shell: '#a9cfe0', dust: 0.04, wear: 0.3, light: '#59e6ff', edge: '#7fcfe6', edgeGlow: 0.14, coat: '#7fe6ff', coat2: '#1b6d94', film: 0, trail: '#59e6ff', faint: 1 },
  moon: { kind: 2, cloth: '#a5a199', accent: '#2e2e30', trim: '#3a3936', metal: '#807e78', shell: '#bdb9b0', dust: 0.55, wear: 1, light: '#8dff6a', edge: '#c3cad8', edgeGlow: 0.26, coat: '#b9b4a8', coat2: '#4a4740', film: 0, trail: '#ffffff', faint: 0 },
  planet: { kind: 3, cloth: '#55694a', accent: '#5f9440', trim: '#74664a', metal: '#a9aaa4', shell: '#8fa386', dust: 0.40, wear: 1.2, light: '#8dff6a', edge: '#b4c8a8', edgeGlow: 0.14, coat: '#e0cf9c', coat2: '#6d5a30', film: 0, trail: '#8dff6a', faint: 1 },
  star: { kind: 4, cloth: '#ffc05c', accent: '#c9421c', trim: '#4a3520', metal: '#f0c070', shell: '#f5b54c', dust: 0.05, wear: 0.4, light: '#ffb020', edge: '#ffc861', edgeGlow: 0.32, coat: '#ff9a52', coat2: '#b83a10', film: 0, trail: '#ffb020', faint: 1 },
  blackhole: { kind: 5, cloth: '#35333c', accent: '#5b2f9c', trim: '#17161b', metal: '#6a6872', shell: '#3a3843', dust: 0.10, wear: 0.6, light: '#b06bff', edge: '#8f62f0', edgeGlow: 0.85, coat: '#c9a0ff', coat2: '#3a1470', film: 1, trail: '#b06bff', faint: 1 },
}

/** The suit's sun over the night's: a little more than it had before (gfx/night.ts: KEPT_SUN), and cooler, because the sky behind it is brighter now. */
const SUIT_SUN = 'vec3(2.00, 1.77, 1.35)'

/** Change a material's shader, keeping whatever the factory had already done to it. */
function patch<M extends Material>(m: M, from: M, key: string, uniforms: Record<string, { value: unknown }>, edits: { vert?: [string, string][]; frag: [string, string][] }) {
  const was = from.onBeforeCompile, wasKey = from.customProgramCacheKey()
  m.onBeforeCompile = (s, r) => {
    was.call(from, s, r); Object.assign(s.uniforms, uniforms)
    for (const [a, b] of edits.vert ?? []) s.vertexShader = s.vertexShader.replace(a, b)
    for (const [a, b] of edits.frag) s.fragmentShader = s.fragmentShader.replace(a, b)
  }
  m.customProgramCacheKey = () => `${wasKey} ${key}`
  return m
}

/* Light the suit keeps from itself. The body is ten capsules and a ball: each point asks them how much of the sky, and how much of the sun, they hide. */
const SHADE = /* glsl */`
uniform vec4 uA[${CAPSULES}]; uniform vec3 uB[${CAPSULES}]; uniform float uBack;
float capsuleSun(vec3 p, vec3 l, vec3 a, vec3 b, float r) {
  vec3 ba = b - a, oa = p - a; float oad = dot(oa, l), dba = dot(l, ba), baba = dot(ba, ba), oaba = dot(oa, ba);
  vec2 th = vec2(-oad * baba + dba * oaba, oaba - oad * dba) / max(baba - dba * dba, 1e-3); th.x = max(th.x, 1e-2); th.y = clamp(th.y, 0.0, 1.0);
  float d = length(a + ba * th.y - p - l * th.x) - r, s = clamp(7.0 * d / th.x + 0.5, 0.0, 1.0); return s * s * (3.0 - 2.0 * s);
}
float capsuleSky(vec3 p, vec3 n, vec3 a, vec3 b, float r) { vec3 pa = p - a, ba = b - a, d = pa - clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0) * ba; float l = max(length(d), r); return 1.0 - max(0.0, 0.25 + 0.75 * dot(-d, n) / l) * r * r / (l * l); }
void shade(vec3 p, vec3 n, vec3 l, float part, out float sun, out float sky) {
  sun = sky = 1.0; int mine = int(part + 0.5); vec3 q = p + n * 0.25;
  for (int i = 0; i < ${CAPSULES}; i++) { if (i / 2 == mine / 2) continue; vec3 a = uA[i].xyz, b = uB[i]; float r = uA[i].w * 0.92; sun = min(sun, capsuleSun(q, l, a, b, r)); sky *= mix(1.0, capsuleSky(p, n, a, b, r), 0.85); }
  { vec3 h = p + vec3(0.0, 0.0, uBack); float d = length(h), hit = dot(h, l), off = sqrt(max(0.0, d * d - hit * hit)) - 5.9;
    sun = min(sun, hit < 0.0 ? smoothstep(-0.25, 0.35, off) : 1.0); sky *= 1.0 - 0.80 * clamp(0.35 - 0.65 * dot(h, n) / d, 0.0, 1.0) * 36.0 / max(d * d, 36.0); }
}`
/* A thin rim of light on the side away from the sun, only where nothing covers it: the figure is small here, and this is what lifts it off the dark sky. */
const EDGE = /* glsl */`{ float rim_ = pow(1.0 - saturate(dot(EDGE_N, normalize(vViewPosition))), 4.0) * 1.9, away = 0.10 + 0.90 * smoothstep(-0.2, 0.8, dot(EDGE_N.xy, vec2(0.7, 0.45))); totalEmissiveRadiance += uEdge * rim_ * away * OPEN; }`
/** Hit: the whole suit goes a little red and dark. */
const HURT = 'outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.45)) * vec3(1.0, 0.30, 0.22), uHurt);\n#include <opaque_fragment>'

/* The visor is a mirror with a film of metal on it: it shows the Moon as the astronaut would see it. World axes. */
const VISOR_FRAG = /* glsl */`
varying vec2 vAt; varying vec3 vN, vP; uniform vec3 uCoat, uCoat2; uniform float uFilm, uHigh, uSeed, uHurt; uniform vec3 uTint;
#include <clipping_planes_pars_fragment>
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float f2(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 5.0) * 0.27 + n2(p * 4.3 + 9.0) * 0.15 + n2(p * 8.7) * 0.08; }
const vec3 SUN = vec3(-0.590, 0.735, 0.334);
vec3 world(vec3 d, float blur) {
  float a = atan(d.x, d.z), hills = 0.05 + 0.10 * n2(vec2(a * 2.4 + 3.0, 1.0)) + 0.05 * n2(vec2(a * 7.0, 4.0)) - uHigh * 0.16, e = d.y + uHigh * 0.22 + 0.10 * d.x * d.x - 0.02; vec3 c = vec3(0.004, 0.005, 0.008);
  float ridge = smoothstep(-0.008 - blur, 0.008 + blur, hills - e); vec3 slope = vec3(0.36, 0.35, 0.335) * (0.35 + 0.9 * f2(vec2(a * 9.0, d.y * 22.0))) * (0.55 - 0.45 * sin(a)); c = mix(c, slope, ridge);
  float t = 1.0 / max(-e, 0.004); vec2 q = d.xz * t; float far = smoothstep(0.0, 0.5, -e);          // the plain, sunlit
  float keep_ = smoothstep(0.02, 0.16, -e), soil = mix(0.52, f2(q * 1.4 + uSeed), keep_), pit = smoothstep(0.62, 0.78, n2(q * 0.9 + 11.0)) * keep_;
  vec3 ground = vec3(0.60, 0.59, 0.575) * (0.10 + 1.15 * soil * soil) * (1.0 - 0.60 * pit) * mix(1.15, 0.26, far);
  ground *= vec3(0.40, 0.39, 0.64); c = mix(c, ground, smoothstep(0.004 + blur, -0.012 - blur, e));                      // the plain at night, and a violet line where it ends
  float crest = (e - hills) / (0.012 + blur); return c + vec3(0.434, 0.147, 1.0) * 0.55 * exp(-crest * crest);
}
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN), v = normalize(vP), r = reflect(-v, n); float facing_ = clamp(dot(n, v), 0.0, 1.0), edge = pow(pow(abs(vAt.x), 2.5) + pow(abs(vAt.y), 2.5), 0.4);
  float smear = f2(vAt * vec2(3.0, 5.0) + 2.0), fres = pow(1.0 - facing_, 4.0);
  vec3 film = mix(uCoat, uCoat2, smoothstep(0.95, 0.30, facing_)); film = mix(film, vec3(0.95, 0.92, 0.88), fres * 0.7);
  if (uFilm > 0.5) { float k = facing_ * 1.5 + 0.35 * vAt.y + 0.25 * vAt.x + 0.10 * smear; film = mix(film, (0.52 + 0.48 * cos(6.28318 * (k + vec3(0.0, 0.36, 0.68)))) * vec3(0.95, 0.62, 1.15), 0.72); }
  vec3 c = world(r, 0.02 + 0.02 * smear) * film * 1.55;
  c += uTint * (0.030 + 0.05 * smoothstep(0.2, -0.6, vAt.y)) * (0.5 + 0.5 * smear);                    // the dark behind the film
  float s = distance(r, SUN); c += mix(vec3(1.0, 0.95, 0.85), film, 0.35) * (7.0 * smoothstep(0.11, 0.05, s) + 0.55 * exp(-s * s * 26.0) + (0.16 + 0.10 * smear) * exp(-s * 3.2));
  float line = smoothstep(0.86, 0.90, edge) * smoothstep(0.955, 0.92, edge); c = mix(c, c * 0.35 + film * 0.16 * max(0.0, dot(n, vec3(-0.45, 0.75, 0.45))), line); c *= mix(1.0, 0.22, smoothstep(0.92, 1.0, edge));
  c = mix(c, dot(c, vec3(0.45)) * vec3(1.0, 0.30, 0.22), uHurt);
  gl_FragColor = vec4(c, 1.0);
}`

const soft = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const TRAIL = 7, FINE = 4, POINTS = (TRAIL - 1) * FINE + 1               // the game keeps 6 trail points, and the astronaut is the seventh
type Dot = { x: number; y: number }

export const createHero: CreatePart = ({ scene, mats, tier, gl, maps: premade, look, again }) => {
  const fine = tier.layered, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const first = look && LOOKS[look] ? look : 'classic'                      // the suit the game says the first picture wears
  const maps = keep(createMaps(gl, fine ? 512 : 256, premade, first)), pose = keep(createPose())      // the figure is a few dozen pixels tall: a quarter of the picture Moonshot's needs
  let painted = '', awaited = ''

  /* ---- materials: one set, dressed anew for each suit ---- */
  const edge = { value: new Color() }, kind = { value: 0 }, light = { value: new Color() }, back = { value: 0 }, weave = mats.surface({ color: '#ffffff', rough: 1, detail: 'fabric' }).normalMap
  const blink = { value: 1 }, hurt = { value: 0 }, lamp = new Color(), RED = new Color('#ff2a12')
  const plain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 }), cloth = keep(plain.clone())
  cloth.map = maps.suit[0].texture; cloth.normalMap = maps.suit[1].texture; cloth.envMapIntensity = 0.42
  const lights = litBy(`suitSun * ${SUIT_SUN}`)
  patch(cloth, plain, 'bounce suit', { uA: { value: pose.capsA }, uB: { value: pose.capsB }, uBack: back, uEdge: edge, uKind: kind, uLight: light, uWeave: { value: weave }, uBlink: blink, uHurt: hurt }, {
    vert: [['#include <common>', '#include <common>\nattribute vec3 more; varying vec3 vMore, vHere; uniform float uKind;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvMore = more; if (more.z > 0.5 && abs(more.z - uKind) > 0.5) transformed = vec3(0.0);'],
      ['#include <skinning_vertex>', '#include <skinning_vertex>\nvHere = transformed;']],
    frag: [['#include <common>', `#include <common>\nvarying vec3 vMore, vHere; uniform vec3 uEdge, uLight; uniform sampler2D uWeave; uniform float uKind, uBlink, uHurt; ${SHADE}`],
      ['#include <map_fragment>', `vec4 paint = texture2D(map, vMapUv), slope = texture2D(normalMap, vNormalMapUv); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a, suitSun, suitSky;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = max(slope.b, 0.12);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = slope.a;'],
      ['#include <normal_fragment_maps>', `vec2 lean = slope.xy * 2.0 - 1.0; if (slope.a < 0.5 && vNormalMapUv.y > 0.17) lean += (texture2D(uWeave, vNormalMapUv * 9.0).xy * 2.0 - 1.0) * 0.16;
        vec3 smoothN = normal; normal = normalize(tbn * vec3(lean, sqrt(max(0.05, 1.0 - dot(lean, lean)))));`],
      ['#include <emissivemap_fragment>', `totalEmissiveRadiance += uLight * vMore.y * (vMore.y < ${LAMP.toFixed(1)} ? 1.0 : uBlink);`],
      ['#include <lights_fragment_begin>', `shade(vHere, smoothN, directionalLights[0].direction, vMore.x, suitSun, suitSky); suitSun *= mix(0.55, 1.0, closed);\n${EDGE.replaceAll('EDGE_N', 'smoothN').replaceAll('OPEN', '(suitSky * suitSky * closed)')}\n${lights}`],
      ['#include <opaque_fragment>', HURT],
      ['#include <aomap_fragment>', `{ float o = closed * suitSky; reflectedLight.indirectDiffuse *= o; reflectedLight.indirectSpecular *= mix(o, 1.0, 0.15) ; }`]],
  })

  const ballPlain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 }), ball = keep(ballPlain.clone())
  ball.map = maps.shell[0].texture; ball.normalMap = maps.shell[1].texture; ball.envMapIntensity = 0.6; ball.normalMapType = ObjectSpaceNormalMap   // only for its matrix: what is stored is how far the ball's own normal leans
  patch(ball, ballPlain, 'bounce helmet', { uEdge: edge, uHurt: hurt }, {
    vert: [['#include <common>', '#include <common>\nvarying vec3 vBall;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;']],
    frag: [['#include <common>', '#include <common>\nuniform vec3 uEdge; uniform float uHurt; varying vec3 vBall;'],
      ['#include <map_fragment>', 'vec4 paint = texture2D(map, vMapUv); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a; vec4 slope = texture2D(normalMap, vNormalMapUv);'],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.12, slope.z);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = slope.w;'],
      ['#include <normal_fragment_maps>', '{ vec3 d_ = normalize(vBall), u_ = normalize(vec3(d_.z, 0.0, -d_.x)), v_ = cross(d_, u_); normal = normalize(normalMatrix * (d_ - u_ * slope.x - v_ * slope.y)); }'],
      ['#include <lights_fragment_begin>', litBy(SUIT_SUN)],
      ['#include <emissivemap_fragment>', EDGE.replaceAll('EDGE_N', 'nonPerturbedNormal').replaceAll('OPEN', 'closed')], ['#include <opaque_fragment>', HURT],
      ['#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= closed; reflectedLight.indirectSpecular *= closed; reflectedLight.directDiffuse *= mix(1.0, closed, 0.5); reflectedLight.directSpecular *= closed;']],
  })
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]
  const glass = keep(new ShaderMaterial({
    uniforms: { uCoat: { value: new Color() }, uCoat2: { value: new Color() }, uFilm: { value: 0 }, uHigh: { value: 0 }, uSeed: { value: 0 }, uTint: { value: new Color() }, uHurt: hurt }, clipping: true, clippingPlanes: ground,
    vertexShader: `varying vec2 vAt; varying vec3 vN, vP;\n#include <clipping_planes_pars_vertex>\nvoid main() { vAt = uv; vN = mat3(modelMatrix) * normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vP = cameraPosition - w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}`,
    fragmentShader: VISOR_FRAG,
  }))

  /* ---- two figures on one skeleton: the second, with fewer triangles, is only ever seen at an edge ---- */
  const level = fine ? 2 : tier.textures === 512 ? 1 : 0, DETAIL = [[0.26, 0.26], [0.36, 0.26], [0.8, 0.36]][level]
  const shapes = [keep(suitShape(DETAIL[0])), keep(suitShape(DETAIL[1]))], shells = [keep(shellShape([16, 22, 32][level], [5, 7, 10][level])), keep(shellShape(16, 5))], panes = [keep(glassShape([16, 22, 32][level], [2, 3, 5][level])), keep(glassShape(16, 2))]
  const make = (i: number) => {
    const body = new SkinnedMesh(shapes[i], cloth), helmet = new Group(), all = new Group()
    body.bindMode = 'detached'; body.bind(pose.skeleton, new Matrix4()); body.frustumCulled = false
    shapes[i].userData.shadowCoarser = 1.5 / S                             // cheapShadows() measures in the shape's own lengths, and it is drawn small
    helmet.add(new Mesh(shells[i], ball), new Mesh(panes[i], glass)); all.add(body, helmet)
    subject(all); helmet.children[1].castShadow = false; all.visible = false; scene.add(all)
    return { all, helmet }
  }
  const one = make(0), two = make(1)

  function dress(skin: string) {
    const id = LOOKS[skin] ? skin : 'classic'; if (id === painted) return
    /* Another suit: its maps are pictures that must be fetched and decoded first (a moment). The old suit is worn until they are here, and on
       the site for good where one does not come (Premade.late); the tools draw that map as it always was. */
    if (painted && !maps.ready(id) && (maps.listed(id) || premade.late(n => n.startsWith(`hero/${id}/`)))) {
      if (awaited !== id) { awaited = id; void premade.load(n => n.startsWith(`hero/${id}/`)).then(() => again?.()) }
      return
    }
    awaited = ''
    painted = id; const k = LOOKS[id]; maps.paint(id, k)
    edge.value.set(k.edge).multiplyScalar(k.edgeGlow + 0.10); kind.value = k.kind; lamp.set(k.light); paint.uniforms.uColor.value.set(k.trail).multiplyScalar(k.faint)
    glass.uniforms.uCoat.value.set(k.coat); glass.uniforms.uCoat2.value.set(k.coat2); glass.uniforms.uFilm.value = k.film; glass.uniforms.uTint.value.set(k.coat2).multiplyScalar(0.6)
  }

  /* ---- light that streams: the trail behind the boots, and the steering jets ---- */
  const stream = (color: string, fragmentShader: string) => keep(new ShaderMaterial({
    uniforms: { uColor: { value: new Color(color) }, uTime: { value: 0 }, uForce: { value: 1 } }, transparent: true, depthWrite: false, side: DoubleSide, clipping: true, clippingPlanes: ground,
    blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,   // colours come multiplied: light over what is behind
    vertexShader: `attribute vec2 run; varying vec2 vRun; varying vec2 vAt;
      #include <clipping_planes_pars_vertex>
      void main() { vRun = run; vAt = (modelMatrix * vec4(position, 1.0)).xy; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <clipping_planes_vertex>
      }`,
    fragmentShader: `uniform vec3 uColor; uniform float uTime, uForce; varying vec2 vRun; varying vec2 vAt;
      #include <clipping_planes_pars_fragment>
      float h(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() {
        #include <clipping_planes_fragment>
        ${fragmentShader}
      }`,
  }))
  const paint = stream('#8dff6a', `float s = abs(vRun.x), f = vRun.y, wisp = n2(vAt * vec2(0.8, 0.8)) * 0.6 + n2(vAt * 2.9) * 0.4;
    float halo = pow(1.0 - s, 2.2) * f * (0.45 + 0.8 * wisp), core = smoothstep(0.45, 0.05, s) * f * (0.7 + 0.4 * wisp);
    vec3 c = uColor * (halo * 0.30 + core * 0.55) + vec3(1.0) * core * f * f * 0.06; gl_FragColor = vec4(c, clamp(halo * 0.22 + core * 0.40, 0.0, 1.0));`)
  const flame = stream('#bfeeff', `float s = vRun.x, u = vRun.y, wide = 0.16 + 0.84 * pow(u, 0.75), w = s / wide, puffy = n2(vec2(s * 5.0, u * 7.0 - uTime * 26.0)) * 0.6 + n2(vec2(s * 11.0, u * 15.0 - uTime * 48.0)) * 0.4;
    float gas = exp(-w * w * 2.6) * pow(1.0 - u, 1.5) * (0.45 + 0.9 * puffy) * smoothstep(1.0, 0.8, abs(s)), hot = exp(-pow(s / (0.05 + 0.10 * u), 2.0)) * exp(-u * 5.5);
    vec3 c = uColor * gas * 0.75 + vec3(0.92, 0.98, 1.0) * hot * 1.5; gl_FragColor = vec4(c, clamp(gas * 0.55 + hot * 0.7, 0.0, 1.0)) * uForce * mix(1.0, smoothstep(-0.25, 0.75, puffy + 0.55 - u), 0.8) * smoothstep(1.0, 0.7, u) * smoothstep(0.98, 0.7, abs(s));`)
  const ribbon = (n: number) => {
    const g = keep(new BufferGeometry()), at = new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage), run = new BufferAttribute(new Float32Array(n * 4), 2).setUsage(DynamicDrawUsage)
    g.setAttribute('position', at).setAttribute('run', run).setIndex(Array.from({ length: n - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat())
    return { g, at, run }
  }
  const tail = ribbon(POINTS), trail = subject(new Mesh(tail.g, paint), false)
  trail.frustumCulled = false; trail.renderOrder = -5; trail.visible = false; scene.add(trail)
  const jetG = keep(new BufferGeometry()), jetAt = new BufferAttribute(new Float32Array(24), 3).setUsage(DynamicDrawUsage), jets = subject(new Mesh(jetG, flame), false)
  jetG.setAttribute('position', jetAt).setAttribute('run', new BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1, -1, 0, 1, 0, -1, 1, 1, 1]), 2)).setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7])
  jets.frustumCulled = false; jets.renderOrder = 9; jets.visible = false; scene.add(jets)

  /* ---- what is remembered from picture to picture: looks only, never the game ---- */
  let seen = false, lastX = 0, lastY = 0, lastSx = 1, fold = 0, kindOf: 'land' | 'stomp' = 'land', big = false, drop = 0, pinned = 1, push = 0, hitX = 0, hitY = 0, away = 1, wasDead = false, lastSkin = ''
  const moment: Moment = { dt: 0, snap: true, now: 0, calm: false, vx: 0, vy: 0, look: 1, idle: false, high: 0, reach: 0, fold: 0, kind: 'land', big: false, ax: 0, dead: -1, away: 1 }
  const knot = (i: number, n: number, s: readonly Dot[], h: Dot) => i >= n - 1 ? h : s[Math.max(0, i)], here = { x: 0, y: 0 }
  const place = (g: typeof one, on: boolean, x: number, y: number, z: number, f: BounceFrame) => { g.all.visible = on; if (on) { pin(g.all, x, GROUND - y, z, f, S); g.helmet.quaternion.copy(pose.head) } }

  // prebake.mjs wants every suit there is; the first one last, so that it is the one worn
  if (premade.capturing) for (const id of Object.keys(LOOKS)) if (id !== first) maps.paint(id, LOOKS[id])
  dress(first)

  return {
    update(f, w) {
      const p = f.hero, v = f.v, x = p.x, cy = Y(p.y), dead = f.dead >= 0, dt = Math.max(0, Math.min(0.05, v.dt))
      dress(v.skin)
      const net = netY(x, v.dipX, shown(v.dip)), bottom = cy - R, high = bottom - net, up = -p.vy
      const idle = !dead && high < 0.6 && Math.abs(p.vy) < 1
      const jumped = Math.abs(cy - lastY) > 40 || (Math.abs(x - lastX) > 40 && Math.abs(Math.abs(x - lastX) - WRAP) > 40)
      const snap = !seen || jumped || v.skin !== lastSkin || (f.still && !wasDead && dead)
      // a landing or a stomp: the game's squash jumps up. Its own fades within a frame when the jump is a big one, so the crouch keeps its own time
      if (p.sx > lastSx + 0.15 && !dead) { fold = 1; kindOf = high < 3.5 ? 'land' : 'stomp'; big = up > 150 } else fold = Math.max(0, fold - dt / (kindOf === 'land' ? 0.20 : 0.16))
      if (snap) fold = Math.max(0, Math.min(1, (p.sx - 1) / 0.35)), kindOf = high < 3.5 ? 'land' : 'stomp', big = up > 150 || v.dip > 4

      // what is just below the soles: the net, or the top of an alien
      let reach = soft(15, 4, high)
      if (!dead && p.vy > 0) for (const o of v.foes) { if (o.dead) continue; const gap = bottom - Y(o.y - o.h / 2); if (Math.abs(o.x - x) < o.w / 2 + 6 && gap > -3 && gap < 14) reach = Math.max(reach, soft(14, 3, gap)) }

      const o = moment
      o.dt = dt; o.snap = snap; o.now = f.now / 1000; o.calm = f.calm; o.vx = p.vx; o.vy = up; o.look = p.look; o.idle = idle; o.high = high; o.reach = reach
      o.fold = fold * fold * (3 - 2 * fold); o.kind = kindOf; o.big = big; o.ax = dead ? 0 : v.ax; o.dead = f.dead
      if (dead && !wasDead) { hitX = x; hitY = cy; away = f.killer ? (f.killerFace === 'left' ? -1 : f.killerFace === 'right' ? 1 : x < f.killer.x ? -1 : 1) : p.look < 0 ? 1 : -1 }
      o.away = away
      pose.update(o)

      // where the figure stands. Soles: on the net when the ball is; under the ball when it falls or is about to touch; else the figure floats about the ball's middle
      const sole = pose.out.sole * S, want = dead ? 0 : Math.max(soft(-60, 30, -up), soft(16, 5, high), o.fold, idle ? 1 : 0)
      pinned = snap ? want : pinned + (want - pinned) * Math.min(1, dt * 9)
      const sunk = (NET - net) * soft(11, 1.5, bottom - NET)                 // into the net's hollow with the net itself, and out of it as the ball rises
      drop = snap ? sunk : drop + (sunk - drop) * Math.min(1, dt * 45)
      const onSoles = Math.max(net, bottom - drop) - sole, about = cy - (6 * S + sole) / 2
      let hy = about + (onSoles - about) * pinned
      if (!idle) hy = Math.min(hy, cy + R - 6 * S + 5 * o.fold)               // in the air the helmet's top is never above the ball's: only on the net or on an alien does the figure stand up
      hy = Math.max(hy, net - pose.out.low * S)                              // nothing below the net as drawn
      let hx = x, hz = 0
      if (dead) {
        const t = f.calm ? 0 : f.dead, far = 1 - Math.exp(-t * 3.2)
        hx = hitX + away * 15 * far; hy = Math.max(hitY + 7 * far - 9 * t * t + 2, NET + 6 - pose.out.low * S * 0.4); hz = 20 * soft(0, 0.3, t)
      }
      place(one, true, hx, hy, hz, f); place(two, !dead && (x < 14 || x > 178), x < 96 ? hx + WRAP : hx - WRAP, hy, hz, f)
      back.value = pose.values[47]
      hurt.value = dead ? 0.32 : 0; light.value.copy(dead ? RED : lamp); blink.value = f.calm ? 1 : dead ? (Math.floor(f.dead * 9) % 2 ? 0.15 : 1.6) : 0.75 + 0.25 * Math.sin(f.now * 0.006)
      glass.uniforms.uHigh.value = soft(10, 160, hy); glass.uniforms.uSeed.value = x * 0.004
      if (!dead) { w.contact(x, hy + sole + 3 * S, 0, 3.4); if (x < 14 || x > 178) w.contact(x < 96 ? x + WRAP : x - WRAP, hy + sole + 3 * S, 0, 3.4) }

      // steering: two short jets of cold gas from the pack, against the push
      push = snap ? 0 : push + ((dead || idle || !v.ax ? 0 : 1) - push) * Math.min(1, dt * 16)
      jets.visible = push > 0.03 && !dead
      if (jets.visible) {
        const dx = -(v.ax || (p.vx > 0 ? 1 : -1)) * 0.94, dy = -0.34, nx = -dy, ny = dx, reachOut = (5.5 + 1.2 * Math.sin(f.now * 0.05)) * push, wide = 1.5
        for (let i = 0; i < 2; i++) { const q = pose.nozzle[i], k = i * 4, ax = q.x * S, ay = q.y * S, z = q.z * S - 0.6; jetAt.setXYZ(k, ax - nx * wide * 0.4, ay - ny * wide * 0.4, z); jetAt.setXYZ(k + 1, ax + nx * wide * 0.4, ay + ny * wide * 0.4, z); jetAt.setXYZ(k + 2, ax - nx * wide + dx * reachOut, ay - ny * wide + dy * reachOut, z); jetAt.setXYZ(k + 3, ax + nx * wide + dx * reachOut, ay + ny * wide + dy * reachOut, z) }
        jetAt.needsUpdate = true; jets.position.set(hx, hy, 0); flame.uniforms.uForce.value = push * 0.9; flame.uniforms.uTime.value = (f.now / 1000) % 10
        w.light(1, hx + dx * 3, hy - 4, 4, '#bfe6ff', 26 * push)
      }

      // the trail: a curve through the game's last places and on to the boots, thinner and fainter towards its end, behind everything
      const pts = v.trail, n = dead ? 0 : pts.length + 1; here.x = x; here.y = GROUND - (hy + sole * 0.5)
      trail.visible = n > 2 && LOOKS[painted].faint > 0                    // Classic and Moon leave none, as in the classic picture
      if (trail.visible) {
        const ex = EYE.x - f.jx, ey = EYE.y + f.jy, Z = -14, deep = 1 - Z / DIST, m = (n - 1) * FINE + 1
        let px = 0, py = 0, nx = 0, ny = 1
        for (let i = 0; i < m; i++) {
          const j = Math.min(n - 2, Math.floor(i / FINE)), u = i / FINE - j, a = knot(j - 1, n, pts, here), b = knot(j, n, pts, here), c = knot(j + 1, n, pts, here), d = knot(j + 2, n, pts, here), u2 = u * u, u3 = u2 * u
          const cut = Math.abs(c.x - b.x) > 60 || Math.abs(b.x - a.x) > 60 || Math.abs(d.x - c.x) > 60                 // gone round the edge of the world: no ribbon across the picture
          const k0 = -0.5 * u3 + u2 - 0.5 * u, k1 = 1.5 * u3 - 2.5 * u2 + 1, k2 = -1.5 * u3 + 2 * u2 + 0.5 * u, k3 = 0.5 * u3 - 0.5 * u2
          const tx = cut ? b.x + (c.x - b.x) * u : a.x * k0 + b.x * k1 + c.x * k2 + d.x * k3, ty = Y(cut ? b.y + (c.y - b.y) * u : a.y * k0 + b.y * k1 + c.y * k2 + d.y * k3)
          const dx = i ? tx - px : c.x - b.x, dy = i ? ty - py : b.y - c.y, l = Math.hypot(dx, dy)
          if (l > 1e-4) { nx = -dy / l; ny = dx / l }
          px = tx; py = ty
          const age = i / (m - 1), fresh = Math.abs(c.x - b.x) > 60 ? 0 : age * age * age * (0.25 + 0.75 * age), wide = 0.9 + 1.9 * age, sx = ex + (tx - ex) * deep, sy = ey + (ty - ey) * deep
          tail.at.setXYZ(i * 2, sx + nx * wide, sy + ny * wide, Z); tail.at.setXYZ(i * 2 + 1, sx - nx * wide, sy - ny * wide, Z)
          tail.run.setXY(i * 2, 1, fresh); tail.run.setXY(i * 2 + 1, -1, fresh)
        }
        tail.at.needsUpdate = tail.run.needsUpdate = true; tail.g.setDrawRange(0, (m - 1) * 6)
      }
      seen = true; lastX = x; lastY = cy; lastSx = p.sx; wasDead = dead; lastSkin = v.skin
    },
    showAll() {
      seen = false
      one.all.visible = two.all.visible = true; one.all.position.set(80, 60, 0); two.all.position.set(110, 60, 0); one.all.scale.setScalar(S); two.all.scale.setScalar(S)
      for (let i = 0; i < POINTS; i++) { tail.at.setXYZ(i * 2, 30 + i, 40, 0); tail.at.setXYZ(i * 2 + 1, 30 + i, 44, 0) }
      for (let i = 0; i < 8; i++) jetAt.setXYZ(i, 60 + (i % 2) * 6, 40 + (i >> 1) * 6, 0)
      tail.at.needsUpdate = jetAt.needsUpdate = true; tail.g.setDrawRange(0, 60); trail.visible = jets.visible = true; jets.position.set(0, 0, 0)
    },
    dispose() { junk.forEach(o => o.dispose()) },
  }
}
