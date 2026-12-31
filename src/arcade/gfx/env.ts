import { BackSide, HalfFloatType, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, WebGLCubeRenderTarget, type WebGLRenderer } from 'three'
import type { Premade } from './premade'
import type { BakeEnvironment } from './contract'

/* The light that comes from everywhere, and what metal and visors mirror: an open plain on the Moon, painted in a shader and blurred once for every
   roughness (PMREM). Black sky, a sharp bright horizon with sunlit hills, the blue Earth. Nothing is downloaded. Numbers are radiance, so they may be
   above 1. The sun's own disc is left out: it is a real light, and would be counted twice; only its glare is here.
   To use a photographed sky instead: new PMREMGenerator(r).fromEquirectangular(hdrTexture).texture. */
const PAINT = /* glsl */`
varying vec3 vDir;
const vec3 SUN = vec3(-0.590, 0.735, 0.334);
float h2(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vDir), c; float way = dot(normalize(d.xz + 1e-5), normalize(SUN.xz));   // 1 toward the sun, -1 away from it
  // the ground: grey dust in hard light, patchy with craters, brighter toward the horizon and most of all with the sun behind you
  vec2 g = d.xz / max(0.03, -d.y); float patch_ = fbm(g * 0.9) * 0.6 + fbm(g * 3.1 + 9.0) * 0.4;
  float near = smoothstep(0.0, -0.9, d.y);
  vec3 ground = vec3(0.300, 0.290, 0.276) * mix(1.25, 0.55, near) * (1.0 - 0.18 * way) * mix(1.0, 0.45 + 1.1 * patch_, 0.75 * smoothstep(-0.02, -0.25, d.y));
  ground *= 1.0 - 0.75 * smoothstep(0.62, 0.95, -d.y);                    // the thing's own shadow, straight below
  // hills along the horizon: their sunlit sides face the sun, so they shine on the far side from it and are dark under it
  float a = atan(d.z, d.x), ridge = 0.035 + 0.13 * pow(fbm(vec2(cos(a), sin(a)) * 2.3 + 3.0), 1.6) + 0.02 * fbm(vec2(cos(a), sin(a)) * 11.0);
  float slope = fbm(vec2(cos(a), sin(a)) * 9.0 + d.y * 7.0);
  vec3 hill = vec3(0.59, 0.57, 0.545) * mix(0.06, 1.15, smoothstep(0.5, -0.7, way)) * (0.35 + 1.1 * slope);
  // the sky: black. Wide, weak glare round the sun gives rough metal its sheen; the faintest cold fill keeps shade from being a hole
  float s = max(0.0, dot(d, SUN));
  vec3 sky = vec3(0.0035, 0.0045, 0.0075) + vec3(1.0, 0.93, 0.83) * (0.10 * pow(s, 5.0) + 0.75 * pow(s, 40.0) + 2.6 * pow(s, 400.0));
  // a soft bounce card behind the camera, as a film crew would hang: flat metal that faces us gets a gentle fall-off, never a window
  sky += vec3(0.95, 0.96, 1.0) * 0.17 * smoothstep(0.35, 1.0, d.z) * smoothstep(0.75, 0.05, d.y);
  c = d.y < 0.0 ? ground : d.y < ridge ? hill : sky;
  // a cold rim from behind, low and wide: seen only at glancing edges
  c += vec3(0.42, 0.60, 1.0) * 0.42 * pow(max(0.0, dot(d, normalize(vec3(0.72, 0.38, -0.58)))), 9.0);
  // the Earth, 15 degrees across, upper right: blue sea, white cloud, lit from the left
  vec3 e = normalize(vec3(0.50, 0.52, 0.69)), ex = normalize(cross(vec3(0.0, 1.0, 0.0), e)), ey = cross(e, ex); vec2 q = vec2(dot(d, ex), dot(d, ey)) / 0.130; float r2 = dot(q, q);
  if (dot(d, e) > 0.0 && r2 < 1.0) {
    vec3 n = vec3(q, sqrt(1.0 - r2)); float day = smoothstep(-0.1, 0.6, dot(n, normalize(vec3(-0.75, 0.35, 0.55)))), cloud = smoothstep(0.48, 0.70, fbm(q * vec2(2.2, 3.6) + 5.0));
    c = mix(vec3(0.05, 0.20, 0.62), vec3(1.0), cloud) * 2.6 * day + vec3(0.15, 0.4, 1.0) * 0.8 * pow(1.0 - n.z, 3.0) * day;
  }
  gl_FragColor = vec4(c, 1.0);
}`

/** In two halves, so that the page need not stand still for the shaders: the first hands all four (the painting and three's three blurs) to the
    graphics card, the answer draws with them. Wait in between (compile.ts). */
const SIZE = 256, LEVELS = 6                                              // three's own: a cube of 256, and five smaller copies down to 8, each blurred for a rougher surface
const levelName = (level: number) => `env/${level}`
/** True where the blurred light all round comes from pictures (premade.ts). */
export const environmentPremade = (maps: Premade) => Array.from({ length: LEVELS }, (_, i) => i).every(i => maps.has(levelName(i), SIZE >> i, SIZE >> i))
/** The same texture three's PMREMGenerator makes, filled from pictures: no painting, no blurring, none of their four shaders. */
const fromPictures = (r: WebGLRenderer, maps: Premade): Texture => {
  const target = new WebGLCubeRenderTarget(SIZE, { minFilter: LinearMipmapLinearFilter, generateMipmaps: false, type: HalfFloatType, colorSpace: LinearSRGBColorSpace, depthBuffer: false })
  for (let i = 0; i < LEVELS; i++) target.texture.mipmaps.push({ width: SIZE >> i, height: SIZE >> i } as never)
  target.texture.name = 'PMREM'; (target.texture as unknown as { isPMREMTexture: boolean }).isPMREMTexture = true
  for (let i = 0; i < LEVELS; i++) for (let side = 0; side < 6; side++) maps.put(r, levelName(i), target, side, i)
  target.texture.addEventListener('dispose', () => target.dispose())
  return target.texture
}

export const prepareEnvironment = (r: WebGLRenderer, maps?: Premade): (() => Texture) => {
  if (maps && environmentPremade(maps)) return () => fromPictures(r, maps)
  const scene = new Scene(), dome = new Mesh(new SphereGeometry(50, 48, 24), new ShaderMaterial({
    side: BackSide, depthWrite: false, fragmentShader: PAINT,
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  }))
  scene.add(dome)
  const maker = new PMREMGenerator(r), make = () => maker.fromScene(scene, 0.004, 0.1, 100, { size: SIZE })
  /* three makes its blur shaders the moment it first draws with them. So go through the very same steps once with drawing replaced by preparing:
     every shader is then handed over, with the right target bound, and nothing has been drawn. */
  const draw = r.render, was = r.getRenderTarget()
  r.render = (s, c) => { r.compile(s, c) }
  try { make().dispose() } finally { r.render = draw; r.setRenderTarget(was) }
  return () => {
    const target = make()
    if (maps && target.texture.mipmaps.length === LEVELS) for (let i = 0; i < LEVELS; i++) for (let side = 0; side < 6; side++) maps.drew(r, levelName(i), target, side, i)
    maker.dispose(); dome.geometry.dispose(); dome.material.dispose()
    target.texture.addEventListener('dispose', () => target.dispose())    // the caller only sees the texture; the memory belongs to its target
    return target.texture
  }
}
export const bakeEnvironment: BakeEnvironment = r => prepareEnvironment(r)()
