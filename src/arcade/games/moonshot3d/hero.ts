import {
  AddEquation, BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, DynamicDrawUsage, Group, type Material, Matrix4, Mesh, ObjectSpaceNormalMap, OneFactor, OneMinusSrcAlphaFactor, Plane,
  ShaderMaterial, SkinnedMesh, Vector2, Vector3, Vector4,
} from 'three'
import { type CreatePart, DIST, pin, subject, type Thing, Y } from './contract'
import { litBy } from '../../gfx/night'
import { glassShape, LAMP, R, shellShape, suitShape } from './heroBody'
import { createMaps, type Paint } from './heroMaps'
import { CAPSULES, createPose, type Moment } from './heroPose'

/* ============================================================
   THE ASTRONAUT: a pressurised suit with a pack, and a helmet that is
   the game's ball: radius 6 exactly, centred on the game's position,
   never squashed. The body hangs behind it and is only a picture: it
   never touches the rules. heroBody.ts holds the shapes, heroMaps.ts
   paints the surface, heroPose.ts moves it.
   ============================================================ */

/** What the game tests for each thing: its radius, and its middle's height if it stands on the ground. */
const SIZES: Partial<Record<Thing['kind'], number>> = { rock: 5, sat: 7, hole: 6, octo: 5, fire: 7, fuel: 5, coin: 3 }, HEIGHTS: Partial<Record<Thing['kind'], number>> = { octo: 6, fuel: 5, fire: 6 }
const RING = 16                                                           // the black hole's slingshot ring, as the game counts it
const MOUTH = 13.9                                                        // along the gun from its pivot: just inside the lip. Whatever of the body is below it is in the barrel, and not drawn
const JET = new Vector2()
const TRAIL = 41, FINE = 3                                                // the game keeps 40 trail points, and the astronaut is the last
interface Look extends Paint { light: string; edge: string; edgeGlow: number; coat: string; coat2: string; film: number; trail: string }
const LOOKS: Record<string, Look> = {
  classic: { kind: 0, cloth: '#e9e7e1', accent: '#1d4fa3', trim: '#5b5d62', metal: '#b9bcc2', shell: '#e9e6de', dust: 0.26, wear: 0.7, light: '#8dff6a', edge: '#aebfdc', edgeGlow: 0.10, coat: '#ffd592', coat2: '#d08434', film: 0, trail: '#8dff6a' },
  comet: { kind: 1, cloth: '#86a2b0', accent: '#2a9dbb', trim: '#3d5a69', metal: '#a9c3cf', shell: '#a9cfe0', dust: 0.04, wear: 0.3, light: '#59e6ff', edge: '#7fcfe6', edgeGlow: 0.14, coat: '#7fe6ff', coat2: '#1b6d94', film: 0, trail: '#59e6ff' },
  moon: { kind: 2, cloth: '#a5a199', accent: '#2e2e30', trim: '#3a3936', metal: '#807e78', shell: '#bdb9b0', dust: 0.55, wear: 1, light: '#8dff6a', edge: '#c3cad8', edgeGlow: 0.26, coat: '#b9b4a8', coat2: '#4a4740', film: 0, trail: '#8dff6a' },
  planet: { kind: 3, cloth: '#55694a', accent: '#5f9440', trim: '#74664a', metal: '#a9aaa4', shell: '#8fa386', dust: 0.40, wear: 1.2, light: '#8dff6a', edge: '#b4c8a8', edgeGlow: 0.14, coat: '#e0cf9c', coat2: '#6d5a30', film: 0, trail: '#8dff6a' },
  star: { kind: 4, cloth: '#ffc05c', accent: '#c9421c', trim: '#4a3520', metal: '#f0c070', shell: '#f5b54c', dust: 0.05, wear: 0.4, light: '#ffb020', edge: '#ffc861', edgeGlow: 0.32, coat: '#ff9a52', coat2: '#b83a10', film: 0, trail: '#ffb020' },
  blackhole: { kind: 5, cloth: '#35333c', accent: '#5b2f9c', trim: '#17161b', metal: '#6a6872', shell: '#3a3843', dust: 0.10, wear: 0.6, light: '#b06bff', edge: '#8f62f0', edgeGlow: 0.85, coat: '#c9a0ff', coat2: '#3a1470', film: 1, trail: '#b06bff' },
}

/** The suit keeps most of the light it had before the night (gfx/night.ts: KEPT_SUN), a little cooler: it is white, and the brightest thing in play. */
const SUIT_SUN = 'vec3(1.5, 1.3, 1.0)'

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
  if (mine != ${CAPSULES - 1} || true) { vec3 h = p + vec3(0.0, 0.0, uBack); float d = length(h), hit = dot(h, l), off = sqrt(max(0.0, d * d - hit * hit)) - 5.9;
    sun = min(sun, hit < 0.0 ? smoothstep(-0.25, 0.35, off) : 1.0); sky *= 1.0 - 0.80 * clamp(0.35 - 0.65 * dot(h, n) / d, 0.0, 1.0) * 36.0 / max(d * d, 36.0); }
}`
/* A thin rim of Earthlight on the side away from the sun, only where nothing covers it; and the glare of a black hole's disc on the side towards it. */
const EDGE = /* glsl */`{ float rim_ = pow(1.0 - saturate(dot(EDGE_N, normalize(vViewPosition))), 6.0) * 1.9, away = 0.06 + 0.94 * smoothstep(-0.2, 0.8, dot(EDGE_N.xy, vec2(0.7, 0.45))); totalEmissiveRadiance += uEdge * rim_ * away * OPEN;
  totalEmissiveRadiance += (diffuseColor.rgb + 0.06) * vec3(1.0, 0.34, 0.08) * uPull.z * pow(saturate(dot(EDGE_N, normalize(vec3(uPull.xy, 0.35)))), 1.3) * OPEN; }`
/** Falling in: what is nearest the end goes red and dark first. */
const FALL = 'outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.45)) * vec3(1.0, 0.16, 0.03), uPull.w) * (1.0 - 0.7 * uPull.w * uPull.w);\n#include <opaque_fragment>'

/* The visor is a mirror with a film of metal on it: it shows the Moon as the astronaut would see it. World axes. */
const VISOR_FRAG = /* glsl */`
varying vec2 vAt; varying vec3 vN, vP; uniform vec3 uCoat, uCoat2; uniform float uFilm, uHigh, uSeed; uniform vec3 uTint; uniform vec4 uPull;
#include <clipping_planes_pars_fragment>
float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float n2(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float f2(vec2 p) { return n2(p) * 0.5 + n2(p * 2.1 + 5.0) * 0.27 + n2(p * 4.3 + 9.0) * 0.15 + n2(p * 8.7) * 0.08; }
const vec3 SUN = vec3(-0.590, 0.735, 0.334);
vec3 world(vec3 d, float blur) {
  float a = atan(d.x, d.z), hills = 0.05 + 0.10 * n2(vec2(a * 2.4 + 3.0, 1.0)) + 0.05 * n2(vec2(a * 7.0, 4.0)) - uHigh * 0.16, e = d.y + uHigh * 0.22 + 0.10 * d.x * d.x - 0.02; vec3 c = vec3(0.004, 0.005, 0.008);
  vec3 earth = normalize(vec3(0.66, 0.60, 0.45)); float disc = distance(d, earth); vec2 g = d.xy - earth.xy; c += mix(vec3(0.10, 0.28, 0.75), vec3(0.85, 0.92, 1.0), smoothstep(0.40, 0.7, f2(g * 26.0))) * 0.7 * smoothstep(0.062 + blur, 0.056 - blur, disc) * smoothstep(0.03, -0.03, dot(g, vec2(0.8, -0.5)));
  float ridge = smoothstep(-0.008 - blur, 0.008 + blur, hills - e); vec3 slope = vec3(0.36, 0.35, 0.335) * (0.35 + 0.9 * f2(vec2(a * 9.0, d.y * 22.0))) * (0.55 - 0.45 * sin(a)); c = mix(c, slope, ridge);
  float t = 1.0 / max(-e, 0.004); vec2 q = d.xz * t; float far = smoothstep(0.0, 0.5, -e);          // the plain, sunlit, with craters and stones
  float keep_ = smoothstep(0.02, 0.16, -e), soil = mix(0.52, f2(q * 1.4 + uSeed), keep_), pit = smoothstep(0.62, 0.78, n2(q * 0.9 + 11.0)) * keep_; float near_ = smoothstep(0.05, 0.30, -e) * (1.0 - smoothstep(0.018, 0.060, length(fwidth(d))) * 0.85), grit = mix(0.5, n2(q * 9.0 + 3.0) * 0.55 + n2(q * 21.0) * 0.45, near_), rock = smoothstep(0.76, 0.80, n2(q * 3.4 + 7.0)) * near_, lee = smoothstep(0.73, 0.80, n2(q * 3.4 + vec2(6.78, 7.10))) * near_;
  vec3 ground = vec3(0.60, 0.59, 0.575) * (0.10 + 1.15 * soil * soil + 0.55 * grit * soil) * (1.0 - 0.60 * pit) * (1.0 - 0.80 * lee * (1.0 - rock)) * (1.0 + 0.7 * rock) * mix(1.15, 0.26, far);
  ground *= 1.0 - 0.75 * smoothstep(0.55, 0.15, length((q - vec2(0.55, -0.42) * 0.9) * mat2(0.6, 0.8, -0.8, 0.6) * vec2(2.4, 0.8)));                                                              // their own shadow
  ground *= vec3(0.40, 0.39, 0.64); c = mix(c, ground, smoothstep(0.004 + blur, -0.012 - blur, e));                      // the plain at night, and a violet line where it ends
  float crest = (e - hills) / (0.012 + blur); return c + vec3(0.434, 0.147, 1.0) * 0.55 * exp(-crest * crest);
}
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN), v = normalize(vP), r = reflect(-v, n); float facing_ = clamp(dot(n, v), 0.0, 1.0), edge = pow(pow(abs(vAt.x), 2.5) + pow(abs(vAt.y), 2.5), 0.4);
  float smear = f2(vAt * vec2(3.0, 5.0) + 2.0), fres = pow(1.0 - facing_, 4.0);
  vec3 film = mix(uCoat, uCoat2, smoothstep(0.95, 0.30, facing_)); film = mix(film, vec3(0.95, 0.92, 0.88), fres * 0.7);
  if (uFilm > 0.5) { float k = facing_ * 1.5 + 0.35 * vAt.y + 0.25 * vAt.x + 0.10 * smear; film = mix(film, (0.52 + 0.48 * cos(6.28318 * (k + vec3(0.0, 0.36, 0.68)))) * vec3(0.95, 0.62, 1.15), 0.72); }
  vec3 c = world(r, 0.004 + 0.02 * smear) * film * 1.55;
  c += uTint * (0.030 + 0.05 * smoothstep(0.2, -0.6, vAt.y)) * (0.5 + 0.5 * smear);                    // the dark behind the film
  float s = distance(r, SUN), arc = atan(r.y - SUN.y, r.x - SUN.x); c += mix(vec3(1.0, 0.95, 0.85), film, 0.35) * (9.0 * smoothstep(0.065, 0.035, s) + 0.55 * exp(-s * s * 26.0) + (0.16 + 0.10 * smear) * exp(-s * 3.2) + 1.1 * pow(abs(cos(arc * 3.0 + 0.4)), 60.0) * exp(-s * 6.5));
  c += vec3(0.05) * smear * smoothstep(0.5, 0.75, f2(vAt * 7.0)) * max(0.0, dot(n, SUN));              // dust on the glass catches the sun
  float line = smoothstep(0.86, 0.90, edge) * smoothstep(0.955, 0.92, edge); c = mix(c, c * 0.35 + film * 0.16 * max(0.0, dot(n, vec3(-0.45, 0.75, 0.45))), line); c *= mix(1.0, 0.22, smoothstep(0.92, 1.0, edge));
  { float ring = distance(r, normalize(vec3(uPull.xy, 0.55))); c += film * vec3(2.2, 0.75, 0.18) * uPull.z * (exp(-pow((ring - 0.30) / 0.07, 2.0)) + 0.25 * exp(-ring * 3.0)); c = mix(c, dot(c, vec3(0.4)) * vec3(1.0, 0.16, 0.03), uPull.w); }      // the disc, in the glass
  gl_FragColor = vec4(c, 1.0);
}`

const soft = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

export const createHero: CreatePart = ({ scene, mats, tier, rules, gl, maps: premade, brand, look, again }) => {
  const fine = tier.layered, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  const first = look && LOOKS[look] ? look : 'classic'                      // the suit the game says the first picture wears
  const maps = keep(createMaps(gl, fine ? 1024 : 512, premade, first, brand)), pose = keep(createPose())
  let painted = '', awaited = ''

  /* ---- materials: one set, dressed anew for each suit ---- */
  const edge = { value: new Color() }, pulled = { value: new Vector4(1, 0, 0, 0) }, kind = { value: 0 }, light = { value: new Color() }, cut = { value: new Vector4(0, 0, -1e5, 0) }, back = { value: 0 }, weave = mats.surface({ color: '#ffffff', rough: 1, detail: 'fabric' }).normalMap
  const blink = { value: 1 }
  const plain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 }), cloth = keep(plain.clone())
  cloth.map = maps.suit[0].texture; cloth.normalMap = maps.suit[1].texture; cloth.envMapIntensity = 0.42
  const lights = litBy(`suitSun * ${SUIT_SUN}`)
  patch(cloth, plain, 'moonshot suit', { uA: { value: pose.capsA }, uB: { value: pose.capsB }, uBack: back, uEdge: edge, uPull: pulled, uKind: kind, uLight: light, uCut: cut, uWeave: { value: weave }, uBlink: blink }, {
    vert: [['#include <common>', '#include <common>\nattribute vec3 more; varying vec3 vMore, vHere; uniform float uKind;'],
      ['#include <begin_vertex>', '#include <begin_vertex>\nvMore = more; if (more.z > 0.5 && abs(more.z - uKind) > 0.5) transformed = vec3(0.0);'],
      ['#include <skinning_vertex>', '#include <skinning_vertex>\nvHere = transformed;']],
    frag: [['#include <common>', `#include <common>\nvarying vec3 vMore, vHere; uniform vec3 uEdge, uLight; uniform vec4 uCut, uPull; uniform sampler2D uWeave; uniform float uKind, uBlink; ${SHADE}`],
      ['#include <map_fragment>', `if (dot(vHere.xy, uCut.xy) < uCut.z && (vMore.x < 1.5 || vMore.x > 5.5 || uCut.w > 0.5)) discard;
        vec4 paint = texture2D(map, vMapUv), slope = texture2D(normalMap, vNormalMapUv); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a, suitSun, suitSky;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = max(slope.b, 0.12);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = slope.a;'],
      ['#include <normal_fragment_maps>', `vec2 lean = slope.xy * 2.0 - 1.0; if (slope.a < 0.5 && vNormalMapUv.y > 0.17) lean += (texture2D(uWeave, vNormalMapUv * 9.0).xy * 2.0 - 1.0) * 0.16;
        vec3 smoothN = normal; normal = normalize(tbn * vec3(lean, sqrt(max(0.05, 1.0 - dot(lean, lean)))));`],
      ['#include <emissivemap_fragment>', `totalEmissiveRadiance += uLight * vMore.y * (vMore.y < ${LAMP.toFixed(1)} ? 1.0 : uBlink);`],
      ['#include <lights_fragment_begin>', `shade(vHere, smoothN, directionalLights[0].direction, vMore.x, suitSun, suitSky); suitSun *= mix(0.55, 1.0, closed);\n${EDGE.replaceAll('EDGE_N', 'smoothN').replaceAll('OPEN', '(suitSky * suitSky * closed)')}\n${lights}`],
      ['#include <opaque_fragment>', FALL],
      ['#include <aomap_fragment>', `{ float o = closed * suitSky; reflectedLight.indirectDiffuse *= o; reflectedLight.indirectSpecular *= mix(o, 1.0, 0.15) ; }`]],
  })

  const ballPlain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 }), ball = keep(ballPlain.clone())
  ball.map = maps.shell[0].texture; ball.normalMap = maps.shell[1].texture; ball.envMapIntensity = 0.6; ball.normalMapType = ObjectSpaceNormalMap   // only for its matrix: what is stored is how far the ball's own normal leans
  patch(ball, ballPlain, 'moonshot helmet', { uEdge: edge, uPull: pulled }, {
    vert: [['#include <common>', '#include <common>\nvarying vec3 vBall;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;']],
    frag: [['#include <common>', '#include <common>\nuniform vec3 uEdge; uniform vec4 uPull; varying vec3 vBall;'],
      ['#include <map_fragment>', 'vec4 paint = texture2D(map, vMapUv); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a; vec4 slope = texture2D(normalMap, vNormalMapUv);'],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.12, slope.z);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = slope.w;'],
      ['#include <normal_fragment_maps>', '{ vec3 d_ = normalize(vBall), u_ = normalize(vec3(d_.z, 0.0, -d_.x)), v_ = cross(d_, u_); normal = normalize(normalMatrix * (d_ - u_ * slope.x - v_ * slope.y)); }'],
      ['#include <lights_fragment_begin>', litBy(SUIT_SUN)],
      ['#include <emissivemap_fragment>', EDGE.replaceAll('EDGE_N', 'nonPerturbedNormal').replaceAll('OPEN', 'closed')], ['#include <opaque_fragment>', FALL],
      ['#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= closed; reflectedLight.indirectSpecular *= closed; reflectedLight.directDiffuse *= mix(1.0, closed, 0.5); reflectedLight.directSpecular *= closed;']],
  })
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]
  const glass = keep(new ShaderMaterial({
    uniforms: { uCoat: { value: new Color() }, uCoat2: { value: new Color() }, uFilm: { value: 0 }, uHigh: { value: 0 }, uSeed: { value: 0 }, uTint: { value: new Color() }, uPull: pulled }, clipping: true, clippingPlanes: ground,
    vertexShader: `varying vec2 vAt; varying vec3 vN, vP;\n#include <clipping_planes_pars_vertex>\nvoid main() { vAt = uv; vN = mat3(modelMatrix) * normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vP = cameraPosition - w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}`,
    fragmentShader: VISOR_FRAG,
  }))

  /* ---- meshes ---- */
  const body = new SkinnedMesh(keep(suitShape(fine ? 2 : tier.textures === 512 ? 1 : 0)), cloth), helmet = new Group(), all = new Group()
  body.bindMode = 'detached'; body.bind(pose.skeleton, new Matrix4()); body.frustumCulled = false
  body.geometry.userData.shadowCoarser = 1.5                               // the suit is half as big again as it was: its shadow needs no more triangles than before
  const every = body.geometry.index!.count, noLegs = body.geometry.userData.legs as number; let inGun = false
  body.onBeforeRender = () => body.geometry.setDrawRange(0, inGun ? noLegs : every)
  helmet.add(new Mesh(keep(shellShape(fine ? 44 : 28, fine ? 14 : 9)), ball), new Mesh(keep(glassShape(fine ? 44 : 28, fine ? 6 : 4)), glass)); all.add(body, helmet)
  subject(all); helmet.children[1].castShadow = false; all.visible = false; scene.add(all)

  function dress(skin: string, drawn = false) {                            // drawn: its maps are painted already
    const id = LOOKS[skin] ? skin : 'classic'; if (id === painted) return
    /* Another suit: its maps are pictures that must be fetched and decoded first (a moment; the player is choosing a suit, not flying). The old suit
       is worn until they are here, and on the site for good where one does not come (Premade.late); the tools draw that map as it always was. */
    if (!drawn && painted && !maps.ready(id) && (maps.listed(id) || premade.late(n => n.startsWith(`hero/${id}/`)))) {
      if (awaited !== id) { awaited = id; void premade.load(n => n.startsWith(`hero/${id}/`)).then(() => again?.()) }
      return
    }
    awaited = ''
    painted = id; const k = LOOKS[id]; if (!drawn) maps.paint(id, k)
    edge.value.set(k.edge).multiplyScalar(k.edgeGlow); kind.value = k.kind; light.value.set(k.light); paint.uniforms.uColor.value.set(k.trail)
    glass.uniforms.uCoat.value.set(k.coat); glass.uniforms.uCoat2.value.set(k.coat2); glass.uniforms.uFilm.value = k.film; glass.uniforms.uTint.value.set(k.coat2).multiplyScalar(0.6)
  }

  /* ---- light that streams: the trail behind the boots, and the jets ---- */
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
  const paint = stream('#8dff6a', `float s = abs(vRun.x), f = vRun.y, wisp = n2(vAt * vec2(0.35, 0.8)) * 0.6 + n2(vAt * 1.9) * 0.4;
    float halo = pow(1.0 - s, 2.4) * f * f * (0.35 + 0.9 * wisp), core = smoothstep(0.30, 0.02, s) * f * (0.6 + 0.5 * wisp);
    vec3 c = uColor * (halo * 0.40 + core * 0.75) + vec3(1.0) * smoothstep(0.16, 0.0, s) * f * f * f * 0.55; gl_FragColor = vec4(c, clamp(halo * 0.25 + core * 0.34, 0.0, 1.0));`)
  const flame = stream('#bfeeff', `float s = vRun.x, u = vRun.y, wide = 0.16 + 0.84 * pow(u, 0.75), w = s / wide, puffy = n2(vec2(s * 5.0, u * 7.0 - uTime * 26.0)) * 0.6 + n2(vec2(s * 11.0, u * 15.0 - uTime * 48.0)) * 0.4;
    float gas = exp(-w * w * 2.6) * pow(1.0 - u, 1.5) * (0.45 + 0.9 * puffy) * smoothstep(1.0, 0.8, abs(s)), hot = exp(-pow(s / (0.05 + 0.10 * u), 2.0)) * exp(-u * 5.5), shock = hot * (0.6 + 0.6 * cos(u * 46.0)) ;
    vec3 c = uColor * gas * 0.75 + vec3(0.92, 0.98, 1.0) * (hot * 1.5 + max(0.0, shock) * 0.8); gl_FragColor = vec4(c, clamp(gas * 0.55 + hot * 0.7, 0.0, 1.0)) * uForce * mix(1.0, smoothstep(-0.25, 0.75, puffy + 0.55 - u), 0.8) * smoothstep(1.0, 0.7, u) * smoothstep(0.98, 0.7, abs(s));`)
  const POINTS = (TRAIL - 1) * FINE + 1
  const ribbon = (n: number) => {
    const g = keep(new BufferGeometry()), at = new BufferAttribute(new Float32Array(n * 6), 3).setUsage(DynamicDrawUsage), run = new BufferAttribute(new Float32Array(n * 4), 2).setUsage(DynamicDrawUsage)
    g.setAttribute('position', at).setAttribute('run', run).setIndex(Array.from({ length: n - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3]).flat())
    return { g, at, run }
  }
  const tail = ribbon(POINTS), trail = subject(new Mesh(tail.g, paint), false)
  trail.frustumCulled = false; trail.renderOrder = -5; scene.add(trail)
  const jetG = keep(new BufferGeometry()), jetAt = new BufferAttribute(new Float32Array(24), 3).setUsage(DynamicDrawUsage), jets = subject(new Mesh(jetG, flame), false)
  jetG.setAttribute('position', jetAt).setAttribute('run', new BufferAttribute(new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1, -1, 0, 1, 0, -1, 1, 1, 1]), 2)).setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7])
  jets.frustumCulled = false; jets.renderOrder = 9; jets.visible = false; scene.add(jets)

  /* ---- what is remembered from picture to picture: looks only, never the game ---- */
  let lastT = 0, lastPhase = '', puffs = 0, puffAt = -9, lastX = 0, lastY = 0, seen = false, wasLoaded = false, shown = 0
  const moment: Moment = { dt: 0, snap: true, now: 0, calm: false, phase: '', t: 0, high: 0, vx: 0, vy: 0, look: 1, fold: 0, puff: 9, toHole: 0, aim: -1, charge: 0, tries: 0, block: [] }
  /** What they pass close to. Three are enough: nothing in the course stands closer together. */
  const blocks = [0, 1, 2].map(() => ({ x: 0, y: 0, r: 0, w: 0, gap: 0 })); moment.block = blocks
  function passing(things: readonly Thing[], h: { x: number; y: number; vx: number; vy: number }) {
    for (const b of blocks) { b.w = 0; b.gap = 1e9 }
    for (const o of things) {
      let r = SIZES[o.kind]; const dx = o.x - h.x; if (!r || o.used || Math.abs(dx) > 66) continue
      const oy = HEIGHTS[o.kind], dy = oy ? h.y - Y(oy) : h.y - o.y
      /* A black hole counts the helmet's middle: inside 16 is the slingshot, inside 7 the end. While the middle is outside the green ring, the
         whole ring is what they are missing, so the body keeps out of all of it; once inside, only the shadow is left to keep out of. */
      if (o.kind === 'hole') r += (RING + 1 - r) * soft(RING - 2.5, RING + 0.5, Math.hypot(dx, dy))
      const gap = Math.hypot(dx, dy) - r - R; if (gap > 46) continue
      let hit = false                                                     // will the helmet itself touch it? Then nobody need get out of its way
      if (o.kind !== 'hole') for (let i = 1; i < 15 && !hit; i++) { const s = i * 0.028; hit = Math.hypot(dx - h.vx * s, dy + h.vy * s + 35 * s * s) < r + R }
      if (hit) continue
      let worst = blocks[0]; for (const b of blocks) if (b.gap > worst.gap) worst = b
      if (gap < worst.gap) { worst.gap = gap; worst.x = dx; worst.y = dy; worst.r = r; worst.w = soft(46, 20, gap) }
    }
  }
  const knot = (i: number, n: number, s: Path, h: { x: number; y: number } | null) => s[Math.max(0, Math.min(n - 1, i))] ?? h!

  return {
    // the first suit's four maps, one to a slice: their two shaders are the slowest thing here to make
    build: [
      // prebake.mjs wants every suit there is; the first one last, so that it is the one worn
      ...(premade.capturing ? Object.keys(LOOKS).filter(id => id !== first).map(id => () => maps.paint(id, LOOKS[id])) : []),
      ...[0, 1, 2, 3].map(i => () => maps.paint(first, LOOKS[first], i)), () => dress(first, true),
    ],
    update(f, w) {
      const h = f.hero, s = f.s, t = s.phaseT, fly = s.phase === 'fly', loaded = !h && (s.phase === 'aim' || s.phase === 'power') && !(s.phase === 'aim' && t === 0)
      all.visible = !!h || loaded; jets.visible = false; inGun = loaded; body.castShadow = !loaded
      if (t < lastT || !fly) puffAt = -9
      if (fly && s.puffs < puffs && t >= lastT) puffAt = t
      puffs = s.puffs

      if (h || loaded) {
        dress(s.skin)
        const o = moment, a = (s.angle * Math.PI) / 180; let x = 0, y = 0, size = 1; o.aim = -1; cut.value.set(0, 0, -1e5, 0)
        if (h) { x = h.x; y = Y(h.y); if (s.phase === 'captured') size = Math.min(1, (h.sx + h.sy) / 2)
          if (fly && t < 0.35) cut.value.set(Math.cos(a), Math.sin(a), MOUTH - (x - rules.PIVOT_X) * Math.cos(a) - (y - Y(rules.PIVOT_Y)) * Math.sin(a), 1) } else {
          // in the gun's mouth: head and shoulders out while the angle swings, ducking lower as the charge builds
          const far = 22.4 - (s.phase === 'power' ? (3.4 + 1.6 * s.power) * soft(0, 0.25, t) : 0)
          x = rules.PIVOT_X + Math.cos(a) * far; y = Y(rules.PIVOT_Y - Math.sin(a) * far); o.aim = a; o.charge = 22.4 - far
          cut.value.set(Math.cos(a), Math.sin(a), MOUTH - far, 0)
        }
        const gone = lastPhase !== s.phase && (s.phase === 'aim' || (s.phase === 'fly' && t > 0.2)), dt = lastPhase === s.phase ? t - lastT : lastPhase === 'aim' && s.phase === 'power' ? t : Math.min(t, 0.04)
        o.dt = Math.max(0, Math.min(0.1, dt)); o.snap = (f.still && !(shown > 5 && lastPhase === s.phase && !!h && s.phase !== 'aim')) || !seen || loaded !== wasLoaded && !fly || gone || dt < 0 || dt > 0.25 || (fly && lastPhase === 'power') || (Math.hypot(x - lastX, y - lastY) > 60)
        o.now = f.now; o.calm = s.calm; o.phase = s.phase; o.t = t; o.high = y; o.vx = h ? h.vx : 0; o.vy = h ? -h.vy : 0; o.look = h ? h.look : 1
        o.fold = h && s.phase !== 'captured' ? (h.sx - h.sy) / 0.75 : 0; o.puff = t - puffAt; o.toHole = h && s.hold ? Math.atan2(Y(s.hold.y) - y, s.hold.x - x) : 0
        o.tries = rules.PUFFS - s.puffs
        if (h && fly) passing(w.visible, h); else for (const b of blocks) b.w = 0
        pulled.value.set(1, 0, 0, 0)
        if (s.phase === 'captured' && h) pulled.value.set(Math.cos(o.toHole), Math.sin(o.toHole), 2.6, 0.85 * soft(0.30, 0.85, t))
        else if (fly && h) for (const v of w.visible) if (v.kind === 'hole' && !v.used) { const dx = v.x - h.x, dy = h.y - v.y, d = Math.hypot(dx, dy); if (d < 40) pulled.value.set(dx / d, dy / d, 1.5 * soft(40, 9, d), 0) }
        lastX = x; lastY = y; seen = true; wasLoaded = loaded
        shown = o.snap ? 0 : shown + 1; pose.update(o)
        if (loaded) pin(all, x, Y(y), -10, f); else if (s.phase === 'captured') { pin(all, x, Y(y), 14, f); all.scale.multiplyScalar(size) } else pin(all, x, Y(y), s.phase === 'fly' ? 14 * soft(18, 44, y) * soft(0.35, 0.8, t) : 0, f, size)   // high up, nearer the eye (never moved on screen), so a black hole's disc is behind the whole body
        helmet.quaternion.copy(pose.head); back.value = pose.values[46]
        blink.value = s.calm ? 1 : 0.75 + 0.25 * Math.sin(f.now * 0.006)
        glass.uniforms.uHigh.value = soft(10, 220, y); glass.uniforms.uSeed.value = x * 0.004
        w.contact(x, y, 0, R * size)
        if (h && y < 40) { w.contact(x + pose.hips.x * size, y + pose.hips.y * size, -2, 4.8 * size); w.contact(x + pose.feet.x * size, y + pose.feet.y * size, -2, 3.0 * size) }

        const age = (t - puffAt) / 0.46
        if (h && fly && age >= 0 && age < 1) {                            // two jets of cold gas out of the pack
          const force = Math.min(1, age * 9) * (1 - age) ** 1.3, reach = 6 + 16 * Math.min(1, age * 3), wide = 3.0 + 4.5 * age, d = JET.set(-0.27 * h.look, -0.96), l = Math.hypot(d.x, d.y) || 1, nx = -d.y / l, ny = d.x / l      // the gas goes against the push the game gives, whichever way they lie
          for (let i = 0; i < 2; i++) { const p = pose.nozzle[i], k = i * 4, z = p.z - 3.5; jetAt.setXYZ(k, p.x - nx * wide, p.y - ny * wide, z); jetAt.setXYZ(k + 1, p.x + nx * wide, p.y + ny * wide, z); jetAt.setXYZ(k + 2, p.x - nx * wide + d.x * reach, p.y - ny * wide + d.y * reach, z); jetAt.setXYZ(k + 3, p.x + nx * wide + d.x * reach, p.y + ny * wide + d.y * reach, z) }
          jetAt.needsUpdate = true; jets.visible = true; jets.position.set(x, y, 0); flame.uniforms.uForce.value = force; flame.uniforms.uTime.value = t % 10
          w.light(1, x + pose.nozzle[0].x + d.x * 4, Math.max(2, y + pose.nozzle[0].y + d.y * 4), 5, '#bfe6ff', 80 * force)
        }
      } else seen = false
      lastT = t; lastPhase = s.phase

      // the trail: a curve through the game's points, thinner and fainter towards its end, and beginning behind the boots
      const pts = s.trail, n = h && fly ? pts.length + 1 : pts.length, m = n > 1 ? (n - 1) * FINE + 1 : 0
      trail.visible = n > 1; if (n < 2) return
      const ex = f.camX + 96 - f.jx, ey = 52 - f.camY + f.jy, Z = -14, deep = 1 - Z / DIST, hx = h ? h.x : lastX, hy = h ? Y(h.y) : lastY
      const read = (sx: number, sy: number) => sx > 74 ? 1 : 1 - 0.65 * soft(74, 66, sx) * Math.max(s.p.y < -10 ? soft(10, 4, Math.abs(sy - 21)) : 0, fly && t < 1.5 ? soft(16, 9, Math.abs(sy - 52)) : 0)      // dim behind the words at the left
      let px = 0, py = 0, nx = 0, ny = 1
      for (let i = 0; i < m; i++) {
        const j = Math.min(n - 2, Math.floor(i / FINE)), u = i / FINE - j, a = knot(j - 1, n, pts, h), b = knot(j, n, pts, h), c = knot(j + 1, n, pts, h), d = knot(j + 2, n, pts, h), u2 = u * u, u3 = u2 * u
        const k0 = -0.5 * u3 + u2 - 0.5 * u, k1 = 1.5 * u3 - 2.5 * u2 + 1, k2 = -1.5 * u3 + 2 * u2 + 0.5 * u, k3 = 0.5 * u3 - 0.5 * u2
        const x = a.x * k0 + b.x * k1 + c.x * k2 + d.x * k3, y = Y(a.y * k0 + b.y * k1 + c.y * k2 + d.y * k3)
        const dx = i ? x - px : c.x - b.x, dy = i ? y - py : b.y - c.y, l = Math.hypot(dx, dy)
        if (l > 1e-4) { nx = -dy / l; ny = dx / l }
        px = x; py = y
        const behind = n - 1 - i / FINE, clear = soft(17, 34, Math.hypot(x - hx, y - hy)), fresh = Math.max(0, 1 - behind / (TRAIL - 1)) * (fly ? 1 : Math.min(1, behind / 5)) * clear * read(x - f.camX, 124 - y - f.camY), wide = 0.3 + 2.5 * clear * (1.15 - 0.5 * fresh), sx = ex + (x - ex) * deep, sy = ey + (y - ey) * deep
        tail.at.setXYZ(i * 2, sx + nx * wide, sy + ny * wide, Z); tail.at.setXYZ(i * 2 + 1, sx - nx * wide, sy - ny * wide, Z)
        tail.run.setXY(i * 2, 1, fresh); tail.run.setXY(i * 2 + 1, -1, fresh)
      }
      tail.at.needsUpdate = tail.run.needsUpdate = true; tail.g.setDrawRange(0, (m - 1) * 6)
    },
    showAll() {
      moment.snap = true; moment.phase = 'fly'; moment.high = 60; moment.vx = 100; moment.vy = 0; pose.update(moment); seen = false
      all.visible = true; all.position.set(80, 60, 0); all.scale.setScalar(1)
      for (let i = 0; i < POINTS; i++) { tail.at.setXYZ(i * 2, 30 + i, 40, 0); tail.at.setXYZ(i * 2 + 1, 30 + i, 44, 0) }
      for (let i = 0; i < 8; i++) jetAt.setXYZ(i, 60 + (i % 2) * 6, 40 + (i >> 1) * 6, 0)
      tail.at.needsUpdate = jetAt.needsUpdate = true; tail.g.setDrawRange(0, 60); trail.visible = jets.visible = true; jets.position.set(0, 0, 0)
    },
    dispose() { junk.forEach(o => o.dispose()) },
  }
}
type Path = readonly { x: number; y: number }[]
