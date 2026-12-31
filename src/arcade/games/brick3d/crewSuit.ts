import { Color, Group, type Material, Matrix4, Mesh, ObjectSpaceNormalMap, Plane, ShaderMaterial, type Skeleton, SkinnedMesh, Vector3, Vector4 } from 'three'
import type { Materials, Tier } from '../../gfx/contract'
import { litBy } from '../../gfx/night'
import { glassShape, LAMP, shellShape, suitShape } from '../moonshot3d/heroBody'
import type { Paint } from '../moonshot3d/heroMaps'
import { createSuitMaps } from './crewMaps'
import { SHELL_SLOPE } from './crewMapsData'
import { CAPSULES } from '../moonshot3d/heroPose'

/* ============================================================
   THE BUILDER'S SUIT: the Moonshot astronaut's own shapes (heroBody.ts)
   and painted maps (heroMaps.ts: painted when the game is built, and
   unpacked here, see crewMaps.ts), unedited, with the six suits' colours
   and the three surfaces (cloth, helmet shell, visor glass) as Moonshot's
   hero.ts makes them. hero.ts keeps these to itself and ties them to a
   flying body, so they are set up again here, the same: if the suits
   change there, change LOOKS and the shader text here to match.
   Left out: the gun's cut, the black hole's pull, the trail and the jets.
   ============================================================ */

interface Look extends Paint { light: string; edge: string; edgeGlow: number; coat: string; coat2: string; film: number; trail: string }
export const LOOKS: Record<string, Look> = {
  classic: { kind: 0, cloth: '#e9e7e1', accent: '#1d4fa3', trim: '#5b5d62', metal: '#b9bcc2', shell: '#e9e6de', dust: 0.26, wear: 0.7, light: '#8dff6a', edge: '#aebfdc', edgeGlow: 0.10, coat: '#ffd592', coat2: '#d08434', film: 0, trail: '#8dff6a' },
  comet: { kind: 1, cloth: '#86a2b0', accent: '#2a9dbb', trim: '#3d5a69', metal: '#a9c3cf', shell: '#a9cfe0', dust: 0.04, wear: 0.3, light: '#59e6ff', edge: '#7fcfe6', edgeGlow: 0.14, coat: '#7fe6ff', coat2: '#1b6d94', film: 0, trail: '#59e6ff' },
  moon: { kind: 2, cloth: '#a5a199', accent: '#2e2e30', trim: '#3a3936', metal: '#807e78', shell: '#bdb9b0', dust: 0.55, wear: 1, light: '#8dff6a', edge: '#c3cad8', edgeGlow: 0.26, coat: '#b9b4a8', coat2: '#4a4740', film: 0, trail: '#8dff6a' },
  planet: { kind: 3, cloth: '#55694a', accent: '#5f9440', trim: '#74664a', metal: '#a9aaa4', shell: '#8fa386', dust: 0.40, wear: 1.2, light: '#8dff6a', edge: '#b4c8a8', edgeGlow: 0.14, coat: '#e0cf9c', coat2: '#6d5a30', film: 0, trail: '#8dff6a' },
  star: { kind: 4, cloth: '#ffc05c', accent: '#c9421c', trim: '#4a3520', metal: '#f0c070', shell: '#f5b54c', dust: 0.05, wear: 0.4, light: '#ffb020', edge: '#ffc861', edgeGlow: 0.32, coat: '#ff9a52', coat2: '#b83a10', film: 0, trail: '#ffb020' },
  blackhole: { kind: 5, cloth: '#35333c', accent: '#5b2f9c', trim: '#17161b', metal: '#6a6872', shell: '#3a3843', dust: 0.10, wear: 0.6, light: '#b06bff', edge: '#8f62f0', edgeGlow: 0.85, coat: '#c9a0ff', coat2: '#3a1470', film: 1, trail: '#b06bff' },
}
/** The suit keeps most of the light it had before the night (gfx/night.ts: KEPT_SUN), a little cooler. As Moonshot's. */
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

/** The astronaut on `skeleton`, inside one group whose origin is the helmet's centre. `capsA`, `capsB`: the body as capsules, for the light it keeps from itself. */
export function createSuit(mats: Materials, tier: Tier, skeleton: Skeleton, capsA: Vector4[], capsB: Vector3[]) {
  const fine = tier.layered, junk: { dispose(): void }[] = [], keep = <T extends { dispose(): void }>(o: T) => { junk.push(o); return o }
  /* Ready made (crewMaps.ts): Moonshot paints these on the graphics card at start-up, which for this small figure was most of the wait on a computer. */
  const maps = keep(createSuitMaps())
  let painted = ''

  /* ---- materials: one set, dressed anew for each suit ---- */
  const edge = { value: new Color() }, pulled = { value: new Vector4(1, 0, 0, 0) }, kind = { value: 0 }, light = { value: new Color() }, cut = { value: new Vector4(0, 0, -1e5, 0) }, back = { value: 0 }, weave = mats.surface({ color: '#ffffff', rough: 1, detail: 'fabric' }).normalMap
  const blink = { value: 1 }
  const plain = mats.surface({ color: '#ffffff', rough: 1, metal: 1 }), cloth = keep(plain.clone())
  cloth.map = maps.suit[0]; cloth.normalMap = maps.suit[1]; cloth.envMapIntensity = 0.42
  const lights = litBy(`suitSun * ${SUIT_SUN}`)
  patch(cloth, plain, 'moonshot suit', { uA: { value: capsA }, uB: { value: capsB }, uBack: back, uEdge: edge, uPull: pulled, uKind: kind, uLight: light, uCut: cut, uWeave: { value: weave }, uBlink: blink }, {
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
  ball.map = maps.shell[0]; ball.normalMap = maps.shell[1]; ball.envMapIntensity = 0.6; ball.normalMapType = ObjectSpaceNormalMap   // only for its matrix: what is stored is how far the ball's own normal leans
  patch(ball, ballPlain, 'moonshot helmet', { uEdge: edge, uPull: pulled }, {
    vert: [['#include <common>', '#include <common>\nvarying vec3 vBall;'], ['#include <begin_vertex>', '#include <begin_vertex>\nvBall = position;']],
    frag: [['#include <common>', '#include <common>\nuniform vec3 uEdge; uniform vec4 uPull; varying vec3 vBall;'],
      ['#include <map_fragment>', `vec4 paint = texture2D(map, vMapUv); diffuseColor.rgb = paint.rgb * paint.rgb; float closed = paint.a; vec4 slope = texture2D(normalMap, vNormalMapUv); slope.xy = (slope.xy * 2.0 - 1.0) * ${SHELL_SLOPE.toFixed(2)};`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = max(0.12, slope.z);'], ['#include <metalnessmap_fragment>', 'float metalnessFactor = slope.w;'],
      ['#include <normal_fragment_maps>', '{ vec3 d_ = normalize(vBall), u_ = normalize(vec3(d_.z, 0.0, -d_.x)), v_ = cross(d_, u_); normal = normalize(normalMatrix * (d_ - u_ * slope.x - v_ * slope.y)); }'],
      ['#include <lights_fragment_begin>', litBy(SUIT_SUN)],
      ['#include <emissivemap_fragment>', EDGE.replaceAll('EDGE_N', 'nonPerturbedNormal').replaceAll('OPEN', 'closed')], ['#include <opaque_fragment>', FALL],
      ['#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= closed; reflectedLight.indirectSpecular *= closed; reflectedLight.directDiffuse *= mix(1.0, closed, 0.5); reflectedLight.directSpecular *= closed;']],
  })
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]
  const glass = keep(new ShaderMaterial({
    uniforms: { uCoat: { value: new Color() }, uCoat2: { value: new Color() }, uFilm: { value: 0 }, uHigh: { value: 0.05 }, uSeed: { value: 0.11 }, uTint: { value: new Color() }, uPull: pulled }, clipping: true, clippingPlanes: ground,
    vertexShader: `varying vec2 vAt; varying vec3 vN, vP;\n#include <clipping_planes_pars_vertex>\nvoid main() { vAt = uv; vN = mat3(modelMatrix) * normalize(position); vec4 w = modelMatrix * vec4(position, 1.0); vP = cameraPosition - w.xyz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;\n#include <clipping_planes_vertex>\n}`,
    fragmentShader: VISOR_FRAG,
  }))

  /* ---- meshes ---- */
  const body = new SkinnedMesh(keep(suitShape(fine ? 2 : tier.textures === 512 ? 1 : 0)), cloth), helmet = new Group(), all = new Group()
  body.bindMode = 'detached'; body.bind(skeleton, new Matrix4()); body.frustumCulled = false
  body.geometry.userData.shadowCoarser = 2.4                               // they stand small and far from the well: the shadow needs few triangles
  helmet.add(new Mesh(keep(shellShape(fine ? 44 : 28, fine ? 14 : 9)), ball), new Mesh(keep(glassShape(fine ? 44 : 28, fine ? 6 : 4)), glass)); all.add(body, helmet)

  return {
    all, body, helmet, glass: helmet.children[1] as Mesh, blink,
    /** The six suits' maps are unpacked: before this the figure is black. */
    ready: maps.ready,
    /** Which of the six suits. Paints the maps anew when it changes (between runs). */
    dress(skin: string) {
      const id = LOOKS[skin] ? skin : 'classic'; if (id === painted) return
      painted = id; const k = LOOKS[id]; maps.paint(id)
      edge.value.set(k.edge).multiplyScalar(k.edgeGlow); kind.value = k.kind; light.value.set(k.light)
      glass.uniforms.uCoat.value.set(k.coat); glass.uniforms.uCoat2.value.set(k.coat2); glass.uniforms.uFilm.value = k.film; glass.uniforms.uTint.value.set(k.coat2).multiplyScalar(0.6)
    },
    dispose() { junk.forEach(o => o.dispose()) },
  }
}
