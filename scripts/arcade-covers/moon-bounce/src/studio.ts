import {
  Color, CustomBlending, CubeCamera, DataTexture, DepthTexture, DirectionalLight, FloatType, HalfFloatType, LinearFilter, Mesh, NoBlending, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, OrthographicCamera, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, RGBAFormat, Scene as Stage, ShaderMaterial, SpotLight, type Texture, UnsignedIntType, Vector2, Vector3, WebGLCubeRenderTarget, WebGLRenderer, WebGLRenderTarget, LinearMipmapLinearFilter, NearestFilter,
} from 'three'
import { bakeDetails } from '@game/gfx/bakes'
import { TIERS } from '@game/gfx/contract'
import { createMaterials } from '@game/gfx/materials'
import { quiet } from '@game/gfx/quiet'
import type { Kit } from '@game/games/moonshot3d/contract'
import { drawTitle, type Title } from './title'

/* ============================================================
   THE COVER STUDIO. One still picture, made slowly and well: the same
   scene is drawn many times, each time with the camera moved by part
   of a pixel (smooth edges) and round its lens (depth of field), each
   lamp moved about its own size (soft shadows), and one more light
   sent from another place of the sky (soft light from all round, with
   real shade in every corner). The average is the picture. Then glow,
   tone curve, grade and the title.
   ============================================================ */
export interface Options { w: number; n: number; title: boolean; crop?: [number, number, number, number]; set: Record<string, number | string> }
export type P3 = readonly [number, number, number]
export interface Lamp { /** where the light comes from, seen from the middle of `shadows` */ from: P3; color: string; light: number; /** its size: 0.02 hard, 0.2 soft */ size?: number; shadow?: boolean }
export interface Spot { at: P3; to: P3; color: string; light: number; /** radians */ angle?: number; size?: number; shadow?: boolean; reach?: number }
export interface Grade { exposure?: number; bloom?: number; /** how bright before it glows */ threshold?: number; /** 0 narrow to 1 wide */ spread?: number; vignette?: number; saturation?: number; contrast?: number }
export interface Scene { title?: Title; build(s: Set): void | Promise<void> }
/** What a scene builds with. */
export interface Set {
  /** geometry that is lit and hides things */ stage: Stage
  /** fire, light, gas, sparks: use fx() materials (they know how deep the scene is) */ air: Stage
  camera: PerspectiveCamera; gl: WebGLRenderer; mats: Kit['mats']; kit: Kit; opt: Record<string, number | string>; num(key: string, or: number): number
  /** camera: where from, what at, and degrees of view up and down; `blur`: how wide the lens is, sharp at `focus` */
  look(o: { from: P3; at: P3; fov: number; roll?: number; blur?: number; focus?: P3 }): void
  /** the box round everything that throws a shadow */ shadows(middle: P3, radius: number): void
  lamp(l: Lamp): DirectionalLight; spot(l: Spot): SpotLight
  /** the light from all round: brightness and colour by direction (y up), as GLSL-free js; it is thrown from one direction a picture, with shadow */
  dome(light: number, sky: (d: Vector3) => Color): void
  /** surroundings that metal and glass mirror: GLSL `vec3 around(vec3 d)`; set before asking mats for anything */
  around(glsl: string): void
  /** the sky: GLSL `vec3 sky(vec3 d)`, drawn once at twice the size */ sky(glsl: string, uniforms?: Record<string, { value: unknown }>): void
  /** a material for `air`: frag sets `vec4 c` (light, cover). It may call deep() (how far the scene is behind this pixel) and use vWorld, vUv, uEye, uSeed (0 to 1, another each picture). */
  fx(o: { frag: string; vert?: string; head?: string; vary?: string; uniforms?: Record<string, { value: unknown }>; attributes?: string }): ShaderMaterial
  /** a cube picture of the scene as seen from a point, without the things given: for a visor */ mirror(at: P3, hide: { visible: boolean }[]): Texture
  /** run before each of the pictures (i of n) */ each(fn: (i: number, n: number) => void): void
  /** what stands in front of the title */ before: { visible: boolean }[]
  grade: Grade; w: number; h: number
}
export type Studio = { frame(i: number): void; finish(): { picture: string; art: string } }

const FULL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
const halton = (i: number, b: number) => { let f = 1, r = 0; i++; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b) } return r }

export async function createStudio(scene: Scene, o: Options): Promise<Studio> {
  const W = o.w, H = Math.round(W * 0.75), gl = new WebGLRenderer({ antialias: false, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  gl.setSize(W, H, false); gl.setPixelRatio(1); gl.autoClear = false; gl.toneMapping = NoToneMapping; gl.shadowMap.enabled = true; gl.shadowMap.type = PCFShadowMap; gl.localClippingEnabled = false
  if (!gl.getContext().getExtension('EXT_color_buffer_float')) throw new Error('no float targets')
  gl.debug.onShaderError = (c, prog, vs, fs) => { const log = c.getShaderInfoLog(fs) || c.getShaderInfoLog(vs) || c.getProgramInfoLog(prog) || '', src = (c.getShaderSource(c.getShaderInfoLog(fs) ? fs : vs) ?? '').split('\n'), at = /ERROR: 0:(\d+)/.exec(log); console.error('SHADER', log.slice(0, 700), at ? src.slice(+at[1] - 3, +at[1] + 2).join('\n') : '') }

  const stage = new Stage(), air = new Stage(), camera = new PerspectiveCamera(40, W / H, 1, 6000), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1), page = new Mesh(new PlaneGeometry(2, 2)), paper = new Stage(); page.frustumCulled = false; paper.add(page); camera.layers.enableAll()
  const pass = (m: ShaderMaterial, to: WebGLRenderTarget | null) => { page.material = m; gl.setRenderTarget(to); gl.render(paper, flat) }
  const brush = (frag: string, uniforms: Record<string, { value: unknown }> = {}) => new ShaderMaterial({ uniforms, vertexShader: FULL, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + frag, depthTest: false, depthWrite: false, blending: NoBlending })
  const sheet = (w: number, h: number, type: typeof HalfFloatType | typeof FloatType = HalfFloatType, depth = false) => { const t = new WebGLRenderTarget(w, h, { type, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: depth }); if (depth) { t.depthTexture = new DepthTexture(w, h, UnsignedIntType); t.depthTexture.minFilter = t.depthTexture.magFilter = NearestFilter } return t }

  const solid = sheet(W, H, HalfFloatType, true), gas = sheet(W, H), front = sheet(W, H, HalfFloatType, true); let sum = sheet(W, H, FloatType), other = sheet(W, H, FloatType), matte = sheet(W, H, FloatType), matte2 = sheet(W, H, FloatType)
  const uDeep = { value: solid.depthTexture }, uRange = { value: new Vector2() }, uSize = { value: new Vector2(W, H) }, uSeed = { value: 0 }, uEye = { value: new Vector3() }, uAhead = { value: new Vector3() }
  let details: ReturnType<typeof bakeDetails> | null = null, mats: Kit['mats'] | null = null, env: Texture | null = null, aroundGlsl = 'vec3 around(vec3 d) { return vec3(0.02) + vec3(0.6) * smoothstep(0.6, 0.9, d.y); }', back: ShaderMaterial | null = null, skyDome: Mesh | null = null
  const painter = new PMREMGenerator(gl)
  const makeMats = () => quiet(() => {
    const s = new Stage(), m = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ depthTest: false, depthWrite: false, side: 2, vertexShader: 'varying vec3 vD; uniform mat4 inv; void main() { vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vD = inverse(mat3(viewMatrix)) * (p.xyz / p.w); gl_Position = vec4(position.xy, 1.0, 1.0); }', fragmentShader: `precision highp float; varying vec3 vD; ${aroundGlsl}\nvoid main() { gl_FragColor = vec4(around(normalize(vD)), 1.0); }` }))
    m.frustumCulled = false; s.add(m); env = painter.fromScene(s, 0.01, 0.1, 100, { size: 512 } as never).texture; details = bakeDetails(gl, 512, undefined, 512); mats = createMaterials(env, details); stage.environment = env
  })
  let blur = 0, focus = 100, box = { middle: new Vector3(), radius: 100 }, domeOn = 0, domeSky: ((d: Vector3) => Color) | null = null
  const base = new Vector3(), right = new Vector3(), up = new Vector3(), ahead = new Vector3(), lamps: { l: DirectionalLight | SpotLight; at: Vector3; size: number; dir: boolean }[] = [], each: ((i: number, n: number) => void)[] = []
  const shade = (l: DirectionalLight | SpotLight, size: number) => { l.castShadow = true; l.shadow.mapSize.set(size, size); l.shadow.bias = -0.0006; l.shadow.normalBias = 0.05; l.shadow.radius = 1.5 }
  const domeLamp = new DirectionalLight('#ffffff', 0)
  const HEAD = `precision highp float; precision highp int; varying vec2 vUv; varying vec3 vWorld; uniform sampler2D uDeepMap; uniform vec2 uRange, uSize; uniform vec3 uEye, uAhead; uniform float uSeed;
    float deep() { float d = texture2D(uDeepMap, gl_FragCoord.xy / uSize).r; float z = uRange.x * uRange.y / (uRange.y - d * (uRange.y - uRange.x)); return z / max(0.05, dot(normalize(vWorld - uEye), uAhead)); }
    float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))) + uSeed); }\n`
  const set: Set = {
    stage, air, camera, gl, opt: o.set, num: (k, or) => (k in o.set ? Number(o.set[k]) : or), w: W, h: H, before: [], grade: {},
    get mats() { if (!mats) makeMats(); return mats! },
    get kit() { return { scene: new Stage(), mats: set.mats, tier: { ...TIERS.high, textures: 512 }, gl, rules: { W: 192, H: 144, GROUND: 124, PIVOT_X: 0, PIVOT_Y: 0, HOLE_REACH: 36, HOLE_SLING: 16, HOLE_CATCH: 6, hash: (n: number) => { const s = Math.sin(n * 127.1) * 43758.5453; return s - Math.floor(s) } }, maps: { has: () => false, listed: () => false, put: () => false, drew() {}, shaders: () => [], capturing: false, load: async () => {}, dispose() {} }, brand: { ready: Promise.resolve(), texture: () => null, on: () => {}, dispose() {} } } as unknown as Kit },
    look(q) {
      camera.fov = q.fov; camera.position.set(...q.from); camera.up.set(0, 1, 0); camera.lookAt(...q.at); if (q.roll) camera.rotateZ(q.roll); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); base.copy(camera.position); camera.matrixWorld.extractBasis(right, up, ahead); ahead.negate()
      blur = q.blur ?? 0; focus = q.focus ? new Vector3(...q.focus).sub(base).dot(ahead) : 100
    },
    shadows(m, r) { box = { middle: new Vector3(...m), radius: r } },
    lamp(l) { const d = new DirectionalLight(l.color, l.light); stage.add(d, d.target); d.layers.enableAll(); if (l.shadow !== false) shade(d, Math.min(4096, W * 3)); lamps.push({ l: d, at: new Vector3(...l.from).normalize(), size: l.size ?? 0.04, dir: true }); return d },
    spot(l) { const d = new SpotLight(l.color, l.light, l.reach ?? 0, l.angle ?? 0.6, 0.8, 2); stage.add(d, d.target); d.target.position.set(...l.to); d.layers.enableAll(); if (l.shadow !== false) shade(d, 1024); lamps.push({ l: d, at: new Vector3(...l.at), size: l.size ?? 1, dir: false }); return d },
    dome(light, sky) { domeOn = light; domeSky = sky; shade(domeLamp, Math.min(2048, W * 2)); domeLamp.shadow.normalBias = 0.12; stage.add(domeLamp, domeLamp.target); domeLamp.layers.enableAll() },
    around(g) { if (mats) throw new Error('around() comes before mats'); aroundGlsl = g },
    sky(glsl, uniforms = {}) {
      const w2 = Math.min(4096, W * 2), t = new WebGLRenderTarget(w2, w2 * 0.75, { type: HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter })
      const m = brush(`uniform mat4 inv; ${glsl}\nvoid main() { vec4 p = inv * vec4(vUv * 2.0 - 1.0, 1.0, 1.0); gl_FragColor = vec4(sky(normalize(p.xyz)), 1.0); }`, { ...uniforms, inv: { value: camera.matrixWorld.clone().setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse) } })
      pass(m, t); gl.setRenderTarget(null)
      back = brush('uniform sampler2D map; uniform vec4 view; void main() { gl_FragColor = vec4(texture2D(map, view.xy + vUv * view.zw).rgb, 0.0); }', { map: { value: t.texture }, view: { value: null } })
      skyDome = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms, depthTest: true, depthWrite: false, side: 2, vertexShader: 'varying vec3 vD; void main() { vec4 p = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0); vD = inverse(mat3(viewMatrix)) * (p.xyz / p.w); gl_Position = vec4(position.xy, 0.99999, 1.0); }', fragmentShader: `precision highp float; varying vec3 vD; ${glsl}\nvoid main() { gl_FragColor = vec4(sky(normalize(vD)), 1.0); }` })); skyDome.frustumCulled = false
    },
    fx(q) {
      return new ShaderMaterial({ uniforms: { uDeepMap: uDeep, uRange, uSize, uSeed, uEye, uAhead, ...q.uniforms }, transparent: true, depthTest: false, depthWrite: false, side: 2, blending: CustomBlending, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, blendSrcAlpha: OneFactor, blendDstAlpha: OneMinusSrcAlphaFactor,
        vertexShader: `${q.attributes ?? ''}\n${q.vary ?? ''}\nvarying vec2 vUv; varying vec3 vWorld; uniform float uSeed; uniform vec3 uEye; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); ${q.vert ?? ''}; vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `${HEAD}${q.vary ?? ''}\n${q.head ?? ''}\nvoid main() { vec4 c = vec4(0.0); ${q.frag}\n gl_FragColor = c; }` })
    },
    mirror(at, hide) {
      const t = new WebGLCubeRenderTarget(1024, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter }), c = new CubeCamera(0.5, 5000, t), was = hide.map(h => h.visible); c.position.set(...at); c.layers.enableAll(); c.children.forEach(k => k.layers.enableAll()); hide.forEach(h => { h.visible = false }); if (skyDome) stage.add(skyDome)
      place(0); gl.autoClear = true; c.update(gl, stage); gl.autoClear = false; hide.forEach((h, i) => { h.visible = was[i] }); if (skyDome) stage.remove(skyDome); return t.texture
    },
    each(fn) { each.push(fn) },
  }
  const tmp = new Vector3(), a = new Vector3(), b = new Vector3()
  function place(i: number) {
    lamps.forEach(({ l, at, size, dir }, k) => {
      const u = (halton(i, 2) + k * 0.37) % 1, v = (halton(i, 3) + k * 0.61) % 1, r = Math.sqrt(u) * size, t = v * Math.PI * 2; tmp.copy(at); a.set(0.31, 0.92, -0.2).cross(dir ? at : tmp.clone().sub((l.target as Mesh).position)).normalize(); b.crossVectors(a, dir ? at : tmp.clone().sub(l.target.position)).normalize()
      tmp.addScaledVector(a, Math.cos(t) * r).addScaledVector(b, Math.sin(t) * r)
      if (dir) { tmp.normalize(); aim(l as DirectionalLight, tmp) } else { l.position.copy(tmp); if (l.castShadow) { const c = l.shadow.camera as PerspectiveCamera; c.near = 2; c.far = 600; c.updateProjectionMatrix() } }
      l.target.updateMatrixWorld()
    })
    if (domeSky) { const y = 1 - 2 * ((halton(i, 5) + 0.13) % 1), t = halton(i, 7) * Math.PI * 2, r = Math.sqrt(1 - y * y); tmp.set(Math.cos(t) * r, y, Math.sin(t) * r); aim(domeLamp, tmp); const c = domeSky(tmp); domeLamp.color.copy(c); domeLamp.intensity = domeOn * 4 }      // the mean over a ball of directions, times 4: as if the whole ball shone
  }
  function aim(l: DirectionalLight, d: Vector3) { const r = box.radius; l.position.copy(box.middle).addScaledVector(d, r * 3); l.target.position.copy(box.middle); l.target.updateMatrixWorld(); if (!l.castShadow) return; const c = l.shadow.camera; c.left = c.bottom = -r; c.right = c.top = r; c.near = r; c.far = r * 5; c.updateProjectionMatrix() }

  await scene.build(set)
  if (!mats) makeMats()
  const crop = o.crop ?? [0, 0, 1, 1]
  const add = brush('uniform sampler2D was, now, over; uniform float k; void main() { vec4 n = texture2D(now, vUv), g = texture2D(over, vUv); vec3 c = max(n.rgb, 0.0); c = c * (1.0 - g.a) + max(g.rgb, 0.0); c = min(c, vec3(24.0)); c = c / (1.0 + max(c.r, max(c.g, c.b)) * 0.12); gl_FragColor = mix(texture2D(was, vUv), vec4(c, 1.0), k); }', { was: { value: null }, now: { value: solid.texture }, over: { value: gas.texture }, k: { value: 1 } })      // very bright spots count for less, so edges of tubes stay smooth
  const cover = brush('uniform sampler2D was, now, front, all; uniform float k; void main() { float f = texture2D(front, vUv).r, a = texture2D(all, vUv).r; gl_FragColor = mix(texture2D(was, vUv), vec4(f < 1.0 && f <= a + 1e-6 ? 1.0 : 0.0), k); }', { was: { value: null }, front: { value: front.depthTexture }, all: { value: solid.depthTexture }, k: { value: 1 } })
  const clear = new Color(0, 0, 0)
  const later: { visible: boolean }[] = set.before

  return {
    frame: i => quiet(() => {
      const jx = halton(i, 2) - 0.5, jy = halton(i, 3) - 0.5, r = Math.sqrt(halton(i, 5)) * blur, t = halton(i, 7) * Math.PI * 2, ox = Math.cos(t) * r, oy = Math.sin(t) * r
      camera.position.copy(base).addScaledVector(right, ox).addScaledVector(up, oy); camera.setViewOffset(W, H, crop[0] * W + jx * crop[2], crop[1] * H + jy * crop[3], crop[2] * W, crop[3] * H); camera.updateProjectionMatrix()
      const e = camera.projectionMatrix.elements, top = Math.tan(camera.fov * Math.PI / 360), full = [1 / (top * W / H), 1 / top]                // sharp at `focus`: the frustum is slanted back by as much as the lens moved
      e[8] -= ox / focus * full[0] / crop[2]; e[9] -= oy / focus * full[1] / crop[3]; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert(); camera.updateMatrixWorld()
      uSeed.value = (i * 0.61803399) % 1; uEye.value.copy(camera.position); uAhead.value.copy(ahead); uRange.value.set(camera.near, camera.far); place(i); each.forEach(f => f(i, o.n))
      gl.setRenderTarget(solid); gl.setClearColor(clear, 0); gl.clear(); if (back) { (back.uniforms.view as { value: unknown }).value = new Float32Array([crop[0] + jx / W * crop[2], 1 - crop[1] - crop[3] - jy / H * crop[3], crop[2], crop[3]]); pass(back, solid) }
      gl.render(stage, camera); gl.setRenderTarget(gas); gl.clear(); gl.render(air, camera)
      if (later.length) {
        const seen: { visible: boolean }[] = []; for (const c of stage.children) if (!later.includes(c) && c.visible && !(c as unknown as { isLight?: boolean }).isLight) { c.visible = false; seen.push(c) }
        const s = gl.shadowMap.autoUpdate; gl.shadowMap.autoUpdate = false; gl.setRenderTarget(front); gl.clear(); gl.render(stage, camera); gl.shadowMap.autoUpdate = s; seen.forEach(c => { c.visible = true })
        cover.uniforms.was.value = matte.texture; cover.uniforms.k.value = 1 / (i + 1); pass(cover, matte2); [matte, matte2] = [matte2, matte]
      }
      add.uniforms.was.value = sum.texture; add.uniforms.k.value = 1 / (i + 1); pass(add, other); [sum, other] = [other, sum]; gl.getContext().finish()
    }),
    finish: () => quiet(() => {
      const g = { exposure: 1, bloom: 0.5, threshold: 0.9, spread: 0.6, vignette: 0.3, saturation: 1.08, contrast: 1.06, ...set.grade }, levels: WebGLRenderTarget[] = [], k = W / 1280 / 1
      const undo = 'vec3 full(vec3 c) { return c / max(1e-3, 1.0 - max(c.r, max(c.g, c.b)) * 0.12); }'
      const down = brush(`uniform sampler2D map; uniform vec2 px; uniform float first, limit; ${undo} void main() { vec3 s = vec3(0.0); float n = 0.0; for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) { float w = float((3 - abs(x)) * (3 - abs(y))); vec3 c = max(texture2D(map, vUv + vec2(x, y) * px).rgb, 0.0); if (first > 0.5) { c = full(c); float m = max(c.r, max(c.g, c.b)); c *= smoothstep(limit * 0.6, limit * 1.8, m); c = min(c, vec3(10.0)); } s += c * w; n += w; } gl_FragColor = vec4(s / n, 1.0); }`, { map: { value: null }, px: { value: new Vector2() }, first: { value: 1 }, limit: { value: g.threshold } })
      const upm = brush('uniform sampler2D map, more; uniform vec2 px; uniform float k; void main() { vec3 s = vec3(0.0); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(more, vUv + vec2(x, y) * px).rgb * float((2 - abs(x)) * (2 - abs(y))); gl_FragColor = vec4(texture2D(map, vUv).rgb + s / 16.0 * k, 1.0); }', { map: { value: null }, more: { value: null }, px: { value: new Vector2() }, k: { value: g.spread } })
      let from = sum, w = W, h = H; const count = Math.max(4, Math.round(7 + Math.log2(k)))
      for (let i = 0; i < count; i++) { w = Math.max(2, w >> 1); h = Math.max(2, h >> 1); const t = sheet(w, h); down.uniforms.map.value = from.texture; (down.uniforms.px.value as Vector2).set(1 / from.width, 1 / from.height); down.uniforms.first.value = i ? 0 : 1; pass(down, t); levels.push(t); from = t }
      let glow = levels[count - 1]; for (let i = count - 2; i >= 0; i--) { const t = sheet(levels[i].width, levels[i].height); upm.uniforms.map.value = levels[i].texture; upm.uniforms.more.value = glow.texture; (upm.uniforms.px.value as Vector2).set(1 / glow.width, 1 / glow.height); pass(upm, t); glow = t }
      const last = brush(`uniform sampler2D map, glow; uniform float exposure, bloom, vignette, saturation, contrast; uniform vec4 crop; ${undo}
        vec3 curve(vec3 x) { x *= 0.62; return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
        void main() { vec3 c = full(texture2D(map, vUv).rgb) + texture2D(glow, vUv).rgb * bloom; c *= exposure; vec2 q = crop.xy + vUv * crop.zw - 0.5; c *= 1.0 - vignette * smoothstep(0.35, 0.85, length(q * vec2(1.05, 1.0)));
          float m = max(c.r, max(c.g, c.b)); vec3 one = curve(c), kept = c / max(m, 1e-4) * curve(vec3(m)); c = mix(one, kept, 0.45);                  // half by channel, half keeping the hue: neon stays its own colour and still burns white in its middle
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, saturation), 0.0); c = pow(c, vec3(contrast));
          c = mix(c * 12.92, 1.055 * pow(max(c, 1e-6), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); float d = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); gl_FragColor = vec4(c + (d - 0.5) / 255.0, 1.0); }`,
        { map: { value: sum.texture }, glow: { value: glow.texture }, exposure: { value: g.exposure }, bloom: { value: g.bloom }, vignette: { value: g.vignette }, saturation: { value: g.saturation }, contrast: { value: g.contrast }, crop: { value: new Float32Array([crop[0], 1 - crop[1] - crop[3], crop[2], crop[3]]) } })
      gl.setRenderTarget(null); pass(last, null)
      const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { alpha: false })!; x.drawImage(gl.domElement, 0, 0); const art = c.toDataURL('image/png')
      if (scene.title && o.title && !o.crop) {
        let mask: HTMLCanvasElement | null = null
        if (later.length) { pass(brush('uniform sampler2D map; void main() { float a = texture2D(map, vUv).r; gl_FragColor = vec4(vec3(a), 1.0); }', { map: { value: matte.texture } }), null); mask = document.createElement('canvas'); mask.width = W; mask.height = H; const y = mask.getContext('2d')!; y.drawImage(gl.domElement, 0, 0); const d = y.getImageData(0, 0, W, H); for (let i = 0; i < d.data.length; i += 4) d.data[i + 3] = d.data[i]; y.putImageData(d, 0, 0) }
        drawTitle(x, W, H, scene.title, mask, set.opt)
      }
      return { picture: c.toDataURL('image/png'), art }
    }),
  }
}
export { DataTexture }
