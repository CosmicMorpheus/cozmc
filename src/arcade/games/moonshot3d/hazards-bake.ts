import {
  type Camera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, type Material, Mesh, MeshDepthMaterial, type MeshStandardMaterial, NoBlending, OrthographicCamera, PlaneGeometry, RepeatWrapping, Scene, ShaderMaterial,
  type Texture, UnsignedByteType, WebGLCubeRenderTarget, WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import type { Premade } from '../../gfx/premade'

/* ============================================================
   What the hazards' files share: pictures drawn once on the graphics
   card at load, and the way they get into the game's lit materials.

   A solid like a rock or the octopus's body is a plain ball of
   triangles plus one cube picture: rgb = the true surface direction,
   a = how far out the surface is. The corners read the distance, the
   pixels read the direction, so a few hundred triangles carry the
   light of half a million, and nothing has a seam.
   ============================================================ */

/** Steady 3D noise from whole numbers: the same on every graphics card. */
export const NOISE3 = /* glsl */`
vec3 h3(ivec3 c, int s) {
  uvec3 v = uvec3(c + ivec3(s * 17, s * 31, s * 7) + 8192) * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return vec3(v >> 8u) / 16777215.0;
}
float g3(ivec3 c, vec3 f, int s) { return dot(f, h3(c, s) * 2.0 - 1.0); }
/** Smooth noise, about -0.7 to 0.7. */
float n3(vec3 p, int s) {
  vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); ivec3 c = ivec3(i); const ivec2 o = ivec2(0, 1);
  return mix(mix(mix(g3(c, f, s), g3(c + o.yxx, f - vec3(o.yxx), s), u.x), mix(g3(c + o.xyx, f - vec3(o.xyx), s), g3(c + o.yyx, f - vec3(o.yyx), s), u.x), u.y),
             mix(mix(g3(c + o.xxy, f - vec3(o.xxy), s), g3(c + o.yxy, f - vec3(o.yxy), s), u.x), mix(g3(c + o.xyy, f - vec3(o.xyy), s), g3(c + o.yyy, f - vec3(o.yyy), s), u.x), u.y), u.z);
}
float fbm3(vec3 p, int octaves, int s) { float a = 0.5, v = 0.0; for (int i = 0; i < octaves; i++) { v += a * n3(p, s + i); p = p * 2.03 + 11.7; a *= 0.5; } return v; }
/** Nearest and second nearest of scattered points, and a random number of the nearest. */
vec3 cell3(vec3 p, int s) {
  ivec3 c = ivec3(floor(p)); vec3 best = vec3(9.0, 9.0, 0.0);
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    ivec3 k = c + ivec3(x, y, z); vec3 r = h3(k, s); float d = distance(vec3(k) + 0.1 + 0.8 * r, p);
    if (d < best.x) best = vec3(d, best.x, r.z); else if (d < best.y) best.y = d;
  }
  return best;
}
float sq(float x) { return x * x; }                                       // pow() of anything below 0 has no meaning in a shader
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }`

const FULL = 'varying vec2 vAt; void main() { vAt = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }'
type Uniforms = Record<string, { value: unknown }>
/** Draws pictures, all of them in steps(): asked for first, their shaders compile side by side. `body` is shader text with `vec4 paint(vec3 d)` for a cube (d = the direction looked in) or `vec4 paint(vec2 uv)` for a flat one. */
/** `name` is what premade.ts knows the picture by: where it is waiting there, it is copied from that, and its shader is never made. */
export function painter(gl: WebGLRenderer, maps?: Premade) {
  const scene = new Scene(), camera: Camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1), quad = new Mesh(new PlaneGeometry(2, 2)), used: Material[] = [], jobs: (() => void)[] = []
  quad.frustumCulled = false; scene.add(quad)
  const load = (to: WebGLRenderTarget, body: string, main: string, uniforms: Uniforms) => {
    const was = gl.getRenderTarget()
    const m = new ShaderMaterial({ uniforms, vertexShader: FULL, fragmentShader: `varying vec2 vAt; ${NOISE3}\n${body}\n${main}`, depthTest: false, depthWrite: false, blending: NoBlending })
    used.push(m); quad.material = m; gl.setRenderTarget(to); gl.compile(scene, camera); gl.setRenderTarget(was)      // with its own target bound: the variant depends on it
    return m
  }
  const kind = (half: boolean) => ({ type: half ? HalfFloatType : UnsignedByteType, depthBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter } as const)
  return {
    cube(name: string, size: number, body: string, uniforms: Uniforms = {}): WebGLCubeRenderTarget {
      const t = new WebGLCubeRenderTarget(size, kind(false)), face = { value: 0 }
      if (maps?.has(name, size, size)) {
        for (let i = 0; i < 6; i++) jobs.push(() => { t.texture.generateMipmaps = i === 5; maps.put(gl, name, t, i) })
        return t
      }
      const m = load(t, body, `uniform int face; void main() {
        vec2 q = vAt * 2.0 - 1.0;
        vec3 d = face == 0 ? vec3(1.0, -q.y, -q.x) : face == 1 ? vec3(-1.0, -q.y, q.x) : face == 2 ? vec3(q.x, 1.0, q.y) : face == 3 ? vec3(q.x, -1.0, -q.y) : face == 4 ? vec3(q.x, -q.y, 1.0) : vec3(-q.x, -q.y, -1.0);
        gl_FragColor = paint(normalize(d)); }`, { ...uniforms, face })
      for (let i = 0; i < 6; i++) jobs.push(() => { quad.material = m; face.value = i; t.texture.generateMipmaps = i === 5; gl.setRenderTarget(t, i); gl.render(scene, camera); maps?.drew(gl, name, t, i) })
      return t
    },
    flat(name: string, w: number, h: number, body: string, uniforms: Uniforms = {}, wrap = true): WebGLRenderTarget {
      const t = new WebGLRenderTarget(w, h, kind(false))
      if (wrap) t.texture.wrapS = t.texture.wrapT = RepeatWrapping
      t.texture.anisotropy = Math.min(4, gl.capabilities.getMaxAnisotropy())
      if (maps?.has(name, w, h)) { jobs.push(() => { maps.put(gl, name, t) }); return t }
      const m = load(t, body, 'void main() { gl_FragColor = paint(vAt); }', uniforms)
      jobs.push(() => { quad.material = m; gl.setRenderTarget(t); gl.render(scene, camera); maps?.drew(gl, name, t) })
      return t
    },
    /** The drawing itself, a picture (or one side of a cube) at a time, then the tidying up: for Part.build. */
    steps(): (() => void)[] {
      const each = jobs.map(f => () => { const was = gl.getRenderTarget(), log = gl.info.autoReset; f(); gl.setRenderTarget(was); gl.info.autoReset = log })
      return [...each, () => { used.forEach(m => m.dispose()); quad.geometry.dispose() }]
    },
  }
}
export type Painter = ReturnType<typeof painter>

/** Text put in place of (or before, with a trailing include) one of three's own shader pieces. */
export type Patch = Record<string, string>
const apply = (text: string, patch: Patch) => { for (const [at, put] of Object.entries(patch)) text = text.replace(`#include <${at}>`, put.replace('@', `#include <${at}>`)); return text }
/** A copy of one of the game's lit materials with parts of its shader replaced. '@' in a patch stands for the piece it replaces. */
export function patched(base: MeshStandardMaterial, name: string, uniforms: Record<string, { value: unknown }>, vertex: Patch, fragment: Patch): MeshStandardMaterial {
  const m = base.clone(), key = base.customProgramCacheKey(); m.envMapIntensity = base.envMapIntensity
  m.onBeforeCompile = (s, r) => {
    base.onBeforeCompile.call(base, s, r); Object.assign(s.uniforms, uniforms)
    s.vertexShader = apply(s.vertexShader, vertex); s.fragmentShader = apply(s.fragmentShader, fragment)
  }
  m.customProgramCacheKey = () => key + name
  return m
}
/** Its shadow, with the same corners moved the same way. */
export function shadowOf(name: string, uniforms: Record<string, { value: unknown }>, vertex: Patch): MeshDepthMaterial {
  const m = new MeshDepthMaterial()
  m.onBeforeCompile = s => { Object.assign(s.uniforms, uniforms); s.vertexShader = apply(s.vertexShader, vertex) }
  m.customProgramCacheKey = () => 'shadow' + name
  return m
}
export const map = (t: { texture: Texture }) => ({ value: t.texture })
