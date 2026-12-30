/** Nightshift Salvage: how a frame is made. In order:
 *  1. motion and depth: how far each point moved on screen since the last frame, and how far away it is
 *  2. shade: short rays through that depth towards the sun (contact shadows) and around each point (occlusion)
 *  3. the picture itself in linear, high dynamic range light: sun with a shadow map, sky reflections, haze
 *  4. temporal anti-aliasing: each frame is drawn a fraction of a pixel over and gathered into the last ones
 *  5. bloom, from what is brighter than the screen can show
 *  6. motion blur along each point's own path, exposure, the ACES film curve, a faint vignette and grain
 * A load drawn see-through in front of the tug goes to layer 1 for as long as it is: the tug's motion shows through it.
 * Objects on layer 0 go through every step. Layer 1 is for the sky, Earth and stars, which keep still around the camera. */
import {
  Color, DataTexture, DoubleSide, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
  type IUniform, type PerspectiveCamera, type Scene, type Texture, type WebGLRenderer,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { rehearse } from '../gfx/compile'
import { earlyShadows } from '../gfx/shadow'
import { SUN, type Shared } from './salvageLook'

const QUAD = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`
const FAR = 1000   // depth is kept as a fraction of this; 1 is the sky
const MOTION_V = /* glsl */`
uniform mat4 uBefore, uNow, uThen; uniform float uDeform; attribute vec3 was;
varying vec4 vNow, vThen; varying float vDepth;
void main() {
  vec4 p = vec4( position, 1.0 ), q = vec4( mix( position, was, uDeform ), 1.0 );
  #ifdef USE_INSTANCING
    p = instanceMatrix * p; q = instanceMatrix * q;
  #endif
  vec4 w = modelMatrix * p, seen = viewMatrix * w; vNow = uNow * w; vThen = uThen * uBefore * q; vDepth = - seen.z; gl_Position = projectionMatrix * seen;
}`
const MOTION_F = /* glsl */`varying vec4 vNow, vThen; varying float vDepth;
void main() { gl_FragColor = vec4( ( vNow.xy / vNow.w - vThen.xy / max( vThen.w, 0.01 ) ) * 0.5, vDepth / ${FAR}.0, 1.0 ); }`
const SHADE = /* glsl */`varying vec2 vUv; uniform sampler2D uMotion; uniform vec2 uLens, uStep; uniform vec3 uSunView; uniform float uFrame;
float deep( vec2 p ) { return texture2D( uMotion, p ).z * ${FAR}.0; }
vec3 at( vec2 p, float d ) { return vec3( ( p * 2.0 - 1.0 ) * uLens * d, - d ); }
vec2 onto( vec3 p ) { return p.xy / ( - p.z * uLens ) * 0.5 + 0.5; }
void main() {
  float d = deep( vUv ); if ( d > 260.0 ) { gl_FragColor = vec4( 1.0 ); return; }
  float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy + 5.588238 * uFrame, vec2( 0.06711056, 0.00583715 ) ) ) );
  vec3 p = at( vUv, d );
  // the way the surface faces, from the nearer neighbour on each side
  vec2 ex = vec2( uStep.x, 0.0 ), ey = vec2( 0.0, uStep.y );
  float l = deep( vUv - ex ), r = deep( vUv + ex ), b = deep( vUv - ey ), t = deep( vUv + ey );
  vec3 dx = abs( l - d ) < abs( r - d ) ? p - at( vUv - ex, l ) : at( vUv + ex, r ) - p, dy = abs( b - d ) < abs( t - d ) ? p - at( vUv - ey, b ) : at( vUv + ey, t ) - p;
  vec3 up = normalize( cross( dx, dy ) );
  // contact: a short walk towards the sun; anything just in front of a step is in the way
  float lit = 1.0, bias = 0.03 + d * 0.0016;
  if ( dot( up, uSunView ) > 0.0 ) for ( int i = 0; i < 10; i++ ) {
    float k = ( float( i ) + n ) / 10.0; vec3 q = p + up * bias + uSunView * k * k * 2.6; vec2 s = onto( q );
    float gap = - q.z - deep( s ); if ( gap > bias && gap < 1.1 ) { lit = mix( 0.12, 1.0, smoothstep( 0.6, 1.0, k ) ); break; }
  }
  // occlusion: eight looks around, each counting by how far it rises above the surface
  float shut = 0.0, reach = 1.9 / ( d * uLens.y ) * 0.5; reach = min( reach, 0.12 );
  for ( int i = 0; i < 8; i++ ) {
    float a = ( float( i ) + n ) * 2.3999632, k = sqrt( ( float( i ) + 0.5 ) / 8.0 ) * reach; vec2 s = vUv + vec2( cos( a ) * uLens.y / uLens.x, sin( a ) ) * k;
    vec3 v = at( s, deep( s ) ) - p; float m = length( v ); shut += max( dot( v / max( m, 0.001 ), up ) - 0.12, 0.0 ) * smoothstep( 3.4, 0.6, m );
  }
  gl_FragColor = vec4( lit, clamp( 1.0 - shut / 8.0 * 2.1, 0.15, 1.0 ), 1.0, 1.0 );
}`
const GATHER = /* glsl */`varying vec2 vUv; uniform sampler2D uNew, uOld, uMotion; uniform vec2 uStep; uniform float uKeep;
vec3 y( vec3 c ) { return vec3( dot( c, vec3( 0.25, 0.5, 0.25 ) ), dot( c, vec3( 0.5, 0.0, -0.5 ) ), dot( c, vec3( -0.25, 0.5, -0.25 ) ) ); }
vec3 rgb( vec3 c ) { float t = c.x - c.z; return vec3( t + c.y, c.x + c.z, t - c.y ); }
vec3 look( vec2 p ) { vec3 c = max( texture2D( uNew, p ).rgb, 0.0 ); return y( c / ( 1.0 + max( c.r, max( c.g, c.b ) ) ) ); }
void main() {
  vec3 near = vec3( 0.0, 0.0, 9.0 ), sum = vec3( 0.0 ), sq = vec3( 0.0 ), now = vec3( 0.0 );
  for ( int i = -1; i <= 1; i++ ) for ( int j = -1; j <= 1; j++ ) {
    vec2 p = vUv + vec2( i, j ) * uStep; vec3 c = look( p ), m = texture2D( uMotion, p ).xyz;
    if ( m.z < near.z ) near = m; if ( i == 0 && j == 0 ) now = c; sum += c; sq += c * c;
  }
  vec3 mid = sum / 9.0, spread = sqrt( max( sq / 9.0 - mid * mid, 0.0 ) ) * 1.25 + 0.0008; vec2 from = vUv - near.xy;
  vec3 o = max( texture2D( uOld, from ).rgb, 0.0 ), old = y( o / ( 1.0 + max( o.r, max( o.g, o.b ) ) ) ), off = old - mid, by = abs( off / spread );
  old = mid + off / max( 1.0, max( by.x, max( by.y, by.z ) ) );   // what this neighbourhood could not contain is let go: no trails
  float keep = uKeep * ( from.x < 0.0 || from.y < 0.0 || from.x > 1.0 || from.y > 1.0 ? 0.0 : 1.0 ) * mix( 1.0, 0.86, clamp( length( near.xy / uStep ) / 24.0, 0.0, 1.0 ) );
  vec3 c = max( rgb( mix( now, old, keep ) ), 0.0 ); gl_FragColor = vec4( c / max( 1.0 - max( c.r, max( c.g, c.b ) ), 0.004 ), 1.0 );
}`
const SHRINK = /* glsl */`varying vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep; uniform float uFirst;
vec3 take( vec2 o ) { vec3 c = texture2D( uFrom, vUv + o * uStep ).rgb; if ( uFirst > 0.5 ) { float m = max( c.r, max( c.g, c.b ) ); c *= smoothstep( 0.75, 1.9, m ); c = min( c, vec3( 12.0 ) ) / ( 1.0 + m * 0.15 ); } return c; }
void main() { gl_FragColor = vec4( ( take( vec2( -1.0, -1.0 ) ) + take( vec2( 1.0, -1.0 ) ) + take( vec2( -1.0, 1.0 ) ) + take( vec2( 1.0, 1.0 ) ) ) * 0.25, 1.0 ); }`
const GROW = /* glsl */`varying vec2 vUv; uniform sampler2D uFrom, uAlso; uniform vec2 uStep;
void main() { vec3 c = texture2D( uFrom, vUv ).rgb * 4.0;
  c += ( texture2D( uFrom, vUv + vec2( uStep.x, 0.0 ) ).rgb + texture2D( uFrom, vUv - vec2( uStep.x, 0.0 ) ).rgb + texture2D( uFrom, vUv + vec2( 0.0, uStep.y ) ).rgb + texture2D( uFrom, vUv - vec2( 0.0, uStep.y ) ).rgb ) * 2.0;
  c += texture2D( uFrom, vUv + uStep ).rgb + texture2D( uFrom, vUv - uStep ).rgb + texture2D( uFrom, vUv + vec2( uStep.x, - uStep.y ) ).rgb + texture2D( uFrom, vUv + vec2( - uStep.x, uStep.y ) ).rgb;
  gl_FragColor = vec4( texture2D( uAlso, vUv ).rgb + c / 16.0 * 0.85, 1.0 ); }`
const FINISH = /* glsl */`varying vec2 vUv; uniform sampler2D uFrom, uBloom, uMotion; uniform vec2 uStep; uniform float uBlur, uTime, uExposure;
vec3 film( vec3 c ) {   // the ACES film curve (Stephen Hill's fit)
  c = mat3( 0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777 ) * c;
  c = ( c * ( c + 0.0245786 ) - 0.000090537 ) / ( c * ( 0.983729 * c + 0.4329510 ) + 0.238081 );
  return clamp( mat3( 1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602 ) * c, 0.0, 1.0 );
}
void main() {
  vec3 c = texture2D( uFrom, vUv ).rgb;
  if ( uBlur > 0.0 ) {
    vec3 m = texture2D( uMotion, vUv ).xyz; vec2 v = m.xy * uBlur; float px = length( v / uStep ); v *= min( 1.0, 18.0 / max( px, 0.001 ) );
    if ( px > 0.75 ) {
      float n = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5, w = 1.0;
      for ( int i = 0; i < 8; i++ ) {   // nothing nearer and stiller, such as the tug, is smeared into what passes behind it
        vec2 p = vUv + v * ( ( float( i ) + n + 0.5 ) / 8.0 - 0.5 ); vec3 q = texture2D( uMotion, p ).xyz;
        float k = q.z < m.z * 0.92 && length( q.xy ) < length( m.xy ) * 0.5 ? 0.0 : 1.0; c += texture2D( uFrom, p ).rgb * k; w += k;
      }
      c /= w;
    } else {   // still: give back the edge that gathering frames softens
      vec3 a = texture2D( uFrom, vUv + vec2( uStep.x, 0.0 ) ).rgb + texture2D( uFrom, vUv - vec2( uStep.x, 0.0 ) ).rgb + texture2D( uFrom, vUv + vec2( 0.0, uStep.y ) ).rgb + texture2D( uFrom, vUv - vec2( 0.0, uStep.y ) ).rgb;
      c = max( c + clamp( ( c - a * 0.25 ) * 0.35, - c * 0.25, c * 0.25 ), 0.0 );
    }
  }
  c += texture2D( uBloom, vUv ).rgb * 0.16;
  vec2 e = vUv - 0.5; c = film( c * uExposure * ( 1.0 - dot( e, e ) * 0.42 ) );
  c = mix( c * 12.92, 1.055 * pow( c, vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );
  float g = fract( sin( dot( gl_FragCoord.xy + fract( uTime ) * 61.0, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); gl_FragColor = vec4( c + ( g - 0.5 ) * 0.014, 1.0 );
}`

const halton = (i: number, base: number) => { let f = 1, r = 0; while (i > 0) { f /= base; r += f * (i % base); i = Math.floor(i / base) } return r }
const JITTER = Array.from({ length: 8 }, (_, i) => [halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5])

export interface Pipeline {
  /** the size of the 3D picture, and whether it has contact shadows, occlusion and motion blur */
  setSize(width: number, height: number, rich: boolean): void
  /** forget the last frames: the next is a new shot */
  cut(): void
  render(o: { still: boolean; time: number }): void
  /** the scene drawn straight to the screen, for the classic picture */
  plain(): void
  /** Every shader that the full or the classic picture of this scene needs, handed to the graphics card in one go, with nothing drawn. The answer is
   * to be called once a picture has been drawn: until then it keeps the shadows' shaders, which three asks for only then. */
  handOver(full: boolean): () => void
  dispose(): void
}
export const EXPOSURE = 1.2
/** True where the device can draw into high dynamic range pictures, which every step needs. */
export const able = (r: WebGLRenderer) => r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float')

export function createPipeline(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, shared: Shared): Pipeline {
  const pass = (fragmentShader: string, uniforms: Record<string, IUniform>) => new ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })
  const u = <T>(value: T) => ({ value }), none = null as Texture | null
  const target = (depthBuffer = false, sharp = false) => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer, minFilter: sharp ? NearestFilter : LinearFilter, magFilter: sharp ? NearestFilter : LinearFilter })
  const white = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true
  const motionT = target(true, true), shadeT = target(), lightT = target(true)
  let old = target(), next = target()
  const down = [0, 1, 2, 3].map(() => target()), up = [0, 1, 2].map(() => target())
  const then = new Matrix4(), now = new Matrix4(), projection = new Matrix4()
  const motion = new ShaderMaterial({ vertexShader: MOTION_V, fragmentShader: MOTION_F, side: DoubleSide, uniforms: { uBefore: u(new Matrix4()), uNow: u(now), uThen: u(then), uDeform: u(0) } })
  const shade = pass(SHADE, { uMotion: u(motionT.texture), uLens: u(new Vector2()), uStep: u(new Vector2()), uSunView: shared.uSunView, uFrame: u(0) })
  const gather = pass(GATHER, { uNew: u(lightT.texture), uOld: u(none), uMotion: u(motionT.texture), uStep: u(new Vector2()), uKeep: u(0) })
  const shrink = pass(SHRINK, { uFrom: u(none), uStep: u(new Vector2()), uFirst: u(0) }), grow = pass(GROW, { uFrom: u(none), uAlso: u(none), uStep: u(new Vector2()) })
  const finish = pass(FINISH, { uFrom: u(none), uBloom: u(none), uMotion: u(motionT.texture), uStep: u(new Vector2()), uBlur: u(0), uTime: u(0), uExposure: u(EXPOSURE) })
  const quad = new FullScreenQuad(), sky = new Color(0, 0, 1), black = new Color(0, 0, 0)
  const run = (m: ShaderMaterial, to: WebGLRenderTarget | null) => { renderer.setRenderTarget(to); quad.material = m; quad.render(renderer) }
  let w = 1, h = 1, rich = true, frame = 0, fresh = true
  shared.uShade.value = white

  /** Each object remembers where it was, and tells the motion pass. */
  const ready = (o: Mesh) => {
    const before = o.userData.before = o.matrixWorld.clone()
    o.onBeforeRender = (_r, _s, _c, _g, material) => {
      if (material !== motion) return
      motion.uniforms.uBefore.value.copy(before); motion.uniforms.uDeform.value = o.geometry.getAttribute('was') ? 1 : 0; motion.uniformsNeedUpdate = true
    }
  }
  const objects = (each: (o: Mesh) => void) => scene.traverse(o => { if ((o as Mesh).isMesh && o.layers.isEnabled(0)) each(o as Mesh) })

  const pipeline: Pipeline = {
    setSize(width, height, r) {
      w = width; h = height; rich = r; fresh = true
      renderer.setSize(w, h, false)
      for (const t of [motionT, lightT, old, next]) t.setSize(w, h)
      shadeT.setSize(rich ? w >> 1 : 1, rich ? h >> 1 : 1)
      down.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2)))); up.forEach((t, i) => t.setSize(Math.max(1, w >> (i + 2)), Math.max(1, h >> (i + 2))))
      gather.uniforms.uStep.value.set(1 / w, 1 / h); finish.uniforms.uStep.value.set(1 / w, 1 / h); shade.uniforms.uStep.value.set(1 / w, 1 / h)
    },
    cut() { fresh = true },
    render({ still, time }) {
      camera.updateMatrixWorld(); camera.updateProjectionMatrix(); scene.updateMatrixWorld()
      projection.copy(camera.projectionMatrix); now.multiplyMatrices(projection, camera.matrixWorldInverse)
      objects(o => { if (!o.userData.before) ready(o); if (fresh) (o.userData.before as Matrix4).copy(o.matrixWorld) })
      if (fresh) then.copy(now)
      const [jx, jy] = JITTER[frame++ % JITTER.length]
      camera.projectionMatrix.elements[8] += jx * 2 / w; camera.projectionMatrix.elements[9] += jy * 2 / h
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      shared.uSunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse); shared.uPicture.value.set(w, h)

      renderer.shadowMap.autoUpdate = false
      camera.layers.set(0); scene.overrideMaterial = motion; renderer.setClearColor(sky, 1); renderer.setRenderTarget(motionT); renderer.render(scene, camera)
      scene.overrideMaterial = null
      if (rich) { shade.uniforms.uLens.value.set(1 / projection.elements[0], 1 / projection.elements[5]); shade.uniforms.uFrame.value = frame % 8; run(shade, shadeT) }
      shared.uShade.value = rich ? shadeT.texture : white

      camera.layers.enable(1); renderer.shadowMap.needsUpdate = true; renderer.setClearColor(black, 1); renderer.setRenderTarget(lightT); renderer.render(scene, camera)
      camera.projectionMatrix.copy(projection); camera.projectionMatrixInverse.copy(projection).invert()

      gather.uniforms.uOld.value = old.texture; gather.uniforms.uKeep.value = fresh ? 0 : 0.92; run(gather, next);
      [old, next] = [next, old]
      down.forEach((t, i) => { const from = i ? down[i - 1] : old; shrink.uniforms.uFrom.value = from.texture; shrink.uniforms.uStep.value.set((i ? 0.5 : 1) / from.width, (i ? 0.5 : 1) / from.height); shrink.uniforms.uFirst.value = i ? 0 : 1; run(shrink, t) })
      for (let i = 2; i >= 0; i--) { const from = i === 2 ? down[3] : up[i + 1]; grow.uniforms.uFrom.value = from.texture; grow.uniforms.uAlso.value = down[i].texture; grow.uniforms.uStep.value.set(1 / from.width, 1 / from.height); run(grow, up[i]) }
      finish.uniforms.uFrom.value = old.texture; finish.uniforms.uBloom.value = up[0].texture; finish.uniforms.uBlur.value = rich && !still ? 0.5 : 0; finish.uniforms.uTime.value = still ? 0 : time
      run(finish, null)

      // (every object, even one that is see-through just now and so not in the motion pass: it may be back next frame)
      scene.traverse(o => (o.userData.before as Matrix4 | undefined)?.copy(o.matrixWorld)); then.copy(now); fresh = false
    },
    plain() {
      fresh = true; shared.uShade.value = white; shared.uPicture.value.set(w, h); camera.updateMatrixWorld(); camera.updateProjectionMatrix()
      shared.uSunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse)
      camera.layers.set(0); camera.layers.enable(1); renderer.shadowMap.autoUpdate = true; renderer.setClearColor(black, 1); renderer.setRenderTarget(null); renderer.render(scene, camera)
    },
    handOver(full) {
      rehearse(renderer, () => { if (full) pipeline.render({ still: false, time: 0 }); else pipeline.plain() }); fresh = true
      renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(lightT)
      if (full) {   // the motion pass draws every object with a shader of its own: let them wear it for a moment
        const worn: [Mesh, Mesh['material']][] = []; objects(o => { worn.push([o, o.material]); o.material = motion })
        try { renderer.compile(scene, camera) } finally { for (const [o, m] of worn) o.material = m }
      }
      const casters: Mesh[] = []; scene.traverse(o => { if ((o as Mesh).isMesh && o.castShadow) casters.push(o as Mesh) })
      const shadowsDrawn = earlyShadows(renderer, scene, camera, casters); renderer.setRenderTarget(null)
      return shadowsDrawn
    },
    dispose() { for (const x of [motionT, shadeT, lightT, old, next, ...down, ...up, motion, shade, gather, shrink, grow, finish, quad, white]) x.dispose() },
  }
  return pipeline
}
