import { BufferAttribute, type BufferGeometry, Color, InstancedBufferGeometry, LinearFilter, LinearMipmapLinearFilter, Mesh, NearestFilter, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, ClampToEdgeWrapping, RGFormat, Scene, ShaderMaterial, Vector2, Vector4, WebGLRenderTarget, type WebGLRenderer } from 'three'
import { FULLSCREEN_VERT } from '../../gfx/glsl'
import type { Premade } from '../../gfx/premade'
import { bake, HEIGHTS } from '../moonshot3d/backdrop'
import { DIST, EYE } from './contract'

/* ============================================================
   THE RIDGE behind the trampoline: one low range of old, worn hills,
   drawn once on the graphics card while loading, exactly as Moonshot
   draws its mountains (moonshot3d/backdrop.ts; its country, light and
   panorama are copied here because they are not exported). A height
   map, its low morning light with every shadow, then the whole country
   in perspective on one sheet. Playing only looks that sheet up.
   The classic picture has its crest between rows 117 and 125, so this
   country is seen from low down: its horizon is on row HORIZON.
   ============================================================ */

/** The sheet hangs at z = Z and shows the country from LOW to HIGH (world Y). */
export const HILLS = { z: -1089, tile: 1200, deep: 2400, low: 0, high: 0 }
const HORIZON = 127, SEED = 5, CELL = 120
const K = DIST / (DIST - HILLS.z)
/** World Y on the sheet that lands on screen row `row`. */
const onRow = (row: number) => EYE.y + (72 - row) / K
HILLS.low = onRow(136); HILLS.high = onRow(112)
/** Height on the sheet of the picture's horizon, and of the plain at our feet (18 below it: the eye of this picture stands that high). */
const LEVEL = onRow(HORIZON), FLOOR = LEVEL - 18
/** x, how far away, how wide, how high. Crests come out between rows 116 and 124. */
const PEAKS: readonly (readonly [number, number, number, number])[] = [
  [150, 1250, 260, 78], [395, 1650, 210, 62], [560, 1050, 150, 46], [770, 1500, 290, 84], [960, 1150, 170, 50], [1090, 1800, 200, 66], [300, 900, 120, 34], [660, 1900, 240, 70],
]
const LOW_SUN = 'normalize(vec3(-0.84, 0.36, 0.40))'

const heights = () => { const c = CELL, n = HILLS.tile / c, q = HILLS; return /* glsl */`
uniform vec4 peaks[${PEAKS.length}];
float worn(vec2 p, float much) {
  return pits(p + 0.37, ivec2(${n}, 64), ${SEED + 30}, 0.34).x * ${(c * 0.34).toFixed(1)} * much * 0.9 + pits(p * 3.0, ivec2(${n * 3}, 192), ${SEED + 31}, 0.50).x * ${(c / 3 * 0.30).toFixed(1)} * much
    + pits(p * 8.0, ivec2(${n * 8}, 512), ${SEED + 32}, 0.55).x * ${(c / 8 * 0.44).toFixed(1)} * much + pits(p * 19.0, ivec2(${n * 19}, 1216), ${SEED + 33}, 0.5).x * ${(c / 19 * 0.52).toFixed(1)} * much;
}
float soft(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return max(a, b) + h * h * k * 0.25; }
void main() {
  vec2 at = vUv * vec2(${q.tile}.0, ${q.deep}.0), m = at / ${c}.0;
  vec2 bend = vec2(fbm(m, ivec2(${n}, 64), ${SEED + 40}, 4), fbm(m + 0.5, ivec2(${n}, 64), ${SEED + 41}, 4));
  vec2 bent = at + bend * ${(c * 0.34).toFixed(1)};
  float h = 0.0, rock = 0.0;
  for (int i = 0; i < ${PEAKS.length}; i++) {
    vec4 k = peaks[i]; vec2 d = vec2(mod(bent.x - k.x + ${q.tile / 2}.0, ${q.tile}.0) - ${q.tile / 2}.0, (bent.y - k.y) * 0.80) / k.z;
    float r = sqrt(dot(d, d) + 0.018), t = clamp(1.10 - r, 0.0, 1.0), up = k.w * mix(t, t * t * (3.0 - 2.0 * t), 0.55) * 1.04;
    h = soft(h, up, ${(q.tile / 70).toFixed(1)}); rock = max(rock, smoothstep(0.03, 0.30, t));
  }
  h += rock * fbm(m * 1.0 + 3.1, ivec2(${n}, 64), ${SEED + 5}, 2) * ${(c * 0.20).toFixed(1)} + rock * fbm(m * 3.0, ivec2(${n * 3}, 192), ${SEED + 50}, 3) * ${(c * 0.050).toFixed(1)};
  h += (1.0 - rock) * fbm(m * 1.0, ivec2(${n}, 64), ${SEED + 55}, 3) * ${(c * 0.04).toFixed(1)};
  float flat_ = 0.0, steep = 0.0;
  if (rock < 0.98) flat_ = worn(m * vec2(1.0, 0.55), 1.0);
  if (rock > 0.02) steep = worn(m, 0.75);
  h += mix(flat_, steep, rock);
  h += fbm(m * vec2(24.0, 20.0), ivec2(${n * 24}, 1280), ${SEED + 51}, 3) * ${(c * 0.0040).toFixed(2)};
  gl_FragColor = pack(h);
}` }

/** r: sunlight with every shadow in it. g: how open to the sky. b: patches of lighter and darker dust. */
const lights = () => { const q = HILLS; return /* glsl */`uniform sampler2D map; uniform vec2 texel;
void main() {
  vec2 size = vec2(${q.tile}.0, ${q.deep}.0), e = texel; float o = high(map, vUv);
  vec2 g = vec2(high(map, vUv + vec2(e.x, 0.0)) - high(map, vUv - vec2(e.x, 0.0)), high(map, vUv - vec2(0.0, e.y)) - high(map, vUv + vec2(0.0, e.y))) / (2.0 * e * size);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y)), sun = ${LOW_SUN};
  float shade = 1.0;
  for (int i = 1; i <= 56; i++) {
    float t = 1.0 + 420.0 * pow(float(i) / 56.0, 2.2); vec3 p = sun / length(sun.xz) * t;
    shade = min(shade, 1.0 - smoothstep(-0.02 * t, 0.03 * t + 0.5, high(map, vUv + vec2(p.x, -p.z) / size) - o - p.y));
  }
  float round = 0.0;
  for (int i = 0; i < 24; i++) { float a = float(i) * 2.4, r = 3.0 + 2.2 * float(i); round += clamp((high(map, vUv + vec2(cos(a), sin(a)) * r / size) - o) / r, 0.0, 1.0) / 24.0; }
  vec2 m = vUv * size / ${CELL}.0;
  float dust = fbm(m * 1.5, ivec2(${q.tile / CELL * 1.5}, 96), ${SEED + 60}, 5);
  dust += pits(m * vec2(3.0, 1.65), ivec2(${q.tile / CELL * 3}, 192), ${SEED + 31}, 0.50).y * 0.30 + pits(m * vec2(8.0, 4.4), ivec2(${q.tile / CELL * 8}, 512), ${SEED + 32}, 0.55).y * 0.25;
  gl_FragColor = vec4(sqrt(max(0.0, dot(n, sun)) * shade), clamp(1.0 - round * 2.6, 0.0, 1.0), clamp(0.5 + 0.5 * dust, 0.0, 1.0), 1.0);
}` }

/** The country in real perspective on one sheet, w by h. r: brightness (square root), g: how much of the pixel it fills. */
export function ridge(r: WebGLRenderer, w: number, h: number, fine: boolean, small: boolean, maps: Premade, name: string) {
  const target = new WebGLRenderTarget(w, h, { depthBuffer: false, format: RGFormat, wrapS: RepeatWrapping, wrapT: ClampToEdgeWrapping, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true })
  if (maps.put(r, name, target)) return target                             // made beforehand: no heights, no lights, no drawing in perspective, and none of their shaders
  const q = HILLS, mw = fine ? 2048 : small ? 1024 : 1536, mh = fine ? 2048 : small ? 768 : 1024, texel = { value: new Vector2(1 / mw, 1 / mh) }, away = DIST - q.z
  const map = bake(r, mw, mh, 'height', heights(), { peaks: { value: PEAKS.map(p => new Vector4(...p)) } }), light = bake(r, mw, mh, 'picture', lights(), { map: { value: map.texture }, texel })
  const canvas = new WebGLRenderTarget(w, h, { samples: 4, format: RGFormat, magFilter: NearestFilter, minFilter: NearestFilter })
  const columns = fine ? 768 : 512, rows = fine ? 420 : 300, strip = new InstancedBufferGeometry(), at: number[] = [], index: number[] = []
  for (let i = 0; i <= columns; i++) at.push(i / columns, 0, 0, i / columns, 1, 0)
  for (let i = 0; i < columns; i++) index.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3)
  strip.setAttribute('position', new BufferAttribute(new Float32Array(at), 3)); strip.setIndex(index); strip.instanceCount = rows
  const brush = new ShaderMaterial({
    side: 2, blending: NoBlending, uniforms: { map: { value: map.texture }, light: { value: light.texture } },
    vertexShader: /* glsl */`uniform sampler2D map; varying vec2 vAt; ${HEIGHTS}
      void main() {
        vAt = vec2(position.x, pow((float(gl_InstanceID) + position.y) / ${rows}.0, 1.35));
        float far = vAt.y * ${q.deep}.0, y = ${FLOOR.toFixed(2)} + high(map, vAt), k = ${away.toFixed(1)} / (${away.toFixed(1)} + far);
        gl_Position = vec4(vAt.x * 2.0 - 1.0, (${LEVEL.toFixed(2)} + (y - ${LEVEL.toFixed(2)}) * k - ${q.low.toFixed(2)}) / ${(q.high - q.low).toFixed(2)} * 2.0 - 1.0, vAt.y * 2.0 - 1.0, 1.0);
      }`,
    fragmentShader: /* glsl */`uniform sampler2D light; varying vec2 vAt;
      void main() {
        vec4 l = texture2D(light, vAt); float sun = l.r * l.r;
        float c = (0.006 + 1.10 * pow(sun, 1.5)) * mix(0.30, 1.0, l.g) * mix(0.80, 1.20, l.b);
        gl_FragColor = vec4(sqrt(clamp(c, 0.0, 1.0)), 1.0, 0.0, 1.0);
      }`,
  })
  const sheet: Mesh<BufferGeometry, ShaderMaterial> = new Mesh(strip, brush), scene = new Scene(), was = r.getRenderTarget(), auto = r.autoClear, colour = r.getClearColor(new Color()), alpha = r.getClearAlpha()
  sheet.frustumCulled = false; scene.add(sheet)
  r.setRenderTarget(canvas); r.setClearColor(0, 0); r.autoClear = true; r.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
  const copy = new ShaderMaterial({ uniforms: { map: { value: canvas.texture } }, depthTest: false, depthWrite: false, blending: NoBlending, vertexShader: FULLSCREEN_VERT, fragmentShader: 'uniform sampler2D map; varying vec2 vUv; void main() { gl_FragColor = texture2D(map, vUv); }' })
  const page = new PlaneGeometry(2, 2); sheet.geometry = page; sheet.material = copy
  r.setRenderTarget(target); r.render(scene, new OrthographicCamera(-1, 1, 1, -1, 0, 1))
  r.autoClear = auto; r.setClearColor(colour, alpha); r.setRenderTarget(was)
  strip.dispose(); page.dispose(); brush.dispose(); copy.dispose(); map.dispose(); light.dispose(); canvas.dispose()
  maps.drew(r, name, target)
  return target
}
