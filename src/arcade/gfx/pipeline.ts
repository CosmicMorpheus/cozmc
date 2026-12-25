import {
  HalfFloatType, Mesh, NoBlending, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderTarget, WebGLRenderer,
} from 'three'
import { type CreatePipeline, STEPS, TIERS } from './contract'
import { DITHER, FULLSCREEN_VERT, NEUTRAL, SRGB } from './glsl'

/* STUB (Part B replaces this file): the Medium path without bloom, on every tier.
   One render() call into one MSAA target, then one pass to the screen. */

const samplesFor = (r: WebGLRenderer, most: number) => {
  const gl = r.getContext() as WebGL2RenderingContext
  const all = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null
  return all ? Math.max(0, ...Array.from(all).filter(n => n <= most)) : 0
}

export const createPipeline: CreatePipeline = (r, tier) => {
  const t = TIERS[tier]
  const target = new WebGLRenderTarget(4, 4, { type: HalfFloatType, samples: samplesFor(r, t.msaa), resolveDepthBuffer: false, storeMultisampledDepthBuffer: false })
  const post = new ShaderMaterial({
    uniforms: { map: { value: target.texture }, used: { value: 1 } }, depthTest: false, depthWrite: false, blending: NoBlending,
    vertexShader: FULLSCREEN_VERT,
    fragmentShader: `uniform sampler2D map; uniform float used; varying vec2 vUv;${NEUTRAL}${SRGB}${DITHER}
      void main() {
        vec3 c = neutral(texture2D(map, vUv * used).rgb);
        c = pow(max(c, 0.0), vec3(1.06)) * 1.04;
        gl_FragColor = vec4(toSrgb(c) + dither(gl_FragCoord.xy) / 255.0, 1.0);
      }`,
  })
  const quad = new Mesh(new PlaneGeometry(2, 2), post), screen = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false; screen.add(quad)
  let w = 4, h = 4, scale = 1
  /** A lower step draws into a corner of the same target: nothing is made anew during a run. */
  const fit = () => {
    const sw = Math.max(1, Math.round(w * scale)), sh = Math.max(1, Math.round(h * scale))
    target.viewport.set(0, 0, sw, sh); post.uniforms.used.value = sw / w
  }
  return {
    targets: [target],
    resize(nw, nh) { w = nw; h = nh; target.setSize(w, h); fit() },
    setStep(step) { scale = STEPS[step].scale; fit() },
    render(scene, camera) {
      camera.layers.enableAll()
      r.setRenderTarget(target); r.setClearColor(0x000000, 1); r.clear()
      r.render(scene, camera)
      r.setRenderTarget(null); r.render(screen, flat)
    },
    dispose() { target.dispose(); post.dispose(); quad.geometry.dispose() },
  }
}
