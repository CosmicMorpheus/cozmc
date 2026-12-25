import {
  AddEquation, CustomBlending, DepthTexture, HalfFloatType, type IUniform, LinearFilter, type Material, Matrix4, Mesh, NoBlending, OneFactor,
  OneMinusSrcAlphaFactor, OrthographicCamera, PlaneGeometry, RGBFormat, Scene, ShaderMaterial, UnsignedInt101111Type, Vector2, Vector3, Vector4,
  WebGLRenderTarget, type WebGLRenderer,
} from 'three'
import { type CreatePipeline, LAYER, STEPS, TIERS } from './contract'
import { BLUR, DOWN, FINISH, FULLSCREEN_VERT, LAYERS, TAA, UP } from './glsl'

/* ============================================================
   FROM A SCENE TO THE SCREEN.
   High: the world (jittered) -> TAA -> motion blur; subjects apart
     with 4x MSAA; both over the sky; bloom; tone curve.
   Medium and Low: every layer in ONE render() call into one MSAA
     target (three throws the multisampled picture away after each
     call, so a second call would build on nothing on a real phone),
     then bloom (Medium) and the tone curve.
   Every target, material and shader is made here or in the first two
   pictures. After that nothing is made: a lower step draws into a
   corner of the same targets.
   ============================================================ */

/** Halton (2, 3), centred: where in the pixel each of 8 pictures in turn looks. */
const JITTER = [[0, -1 / 6], [-1 / 4, 1 / 6], [1 / 4, -7 / 18], [-3 / 8, -1 / 18], [1 / 8, 5 / 18], [-1 / 8, -5 / 18], [3 / 8, 1 / 18], [-7 / 16, 7 / 18]] as const
const SHUTTER_MS = 1000 / 240, STRENGTH = 0.35, FALLOFF = 0.7, WIDEST = 24 / 1280

const samplesFor = (r: WebGLRenderer, most: number) => {
  const gl = r.getContext() as WebGL2RenderingContext
  const all = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) as Int32Array | null
  return all ? Math.max(0, ...Array.from(all).filter(n => n <= most)) : 0
}

/** A target at 1/`part` of the picture, and which corner of it is in use. */
interface Sheet { target: WebGLRenderTarget; part: number; fit: Vector4; px: Vector2 }

export const createPipeline: CreatePipeline = (r, tier, { halfFloatOnly }) => {
  const t = TIERS[tier], samples = samplesFor(r, t.msaa), sheets: Sheet[] = [], materials: ShaderMaterial[] = []
  r.autoClear = false

  const sheet = (part: number, options: ConstructorParameters<typeof WebGLRenderTarget>[2]): Sheet => {
    const s = { target: new WebGLRenderTarget(4, 4, { type: HalfFloatType, minFilter: LinearFilter, magFilter: LinearFilter, ...options }), part, fit: new Vector4(1, 1, 1, 1), px: new Vector2(1, 1) }
    sheets.push(s)
    return s
  }
  const pass = <U extends Record<string, IUniform>>(fragmentShader: string, uniforms: U, more?: ConstructorParameters<typeof ShaderMaterial>[0]) => {
    const m = new ShaderMaterial({ vertexShader: FULLSCREEN_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, ...more })
    materials.push(m)
    return m as ShaderMaterial & { uniforms: U }
  }
  const multisampled = { samples, resolveDepthBuffer: false, storeMultisampledDepthBuffer: false }

  /* ---- targets ---- */
  /** Holds the finished picture before bloom. On High it holds the world first: that is used up by the time the sky is drawn. */
  const picture = t.layered ? sheet(1, { depthTexture: new DepthTexture(4, 4) }) : sheet(1, multisampled)
  const layered = t.layered ? (() => {
    const flat = { depthBuffer: false }, subjects = sheet(1, multisampled), past = [sheet(1, flat), sheet(1, flat)] as const, blurred = sheet(1, flat)
    const fit = picture.fit, px = picture.px, depth = picture.target.depthTexture, warp = new Matrix4()
    return {
      subjects, past, blurred, warp,
      taa: pass(TAA, {
        now: { value: picture.target.texture }, depth: { value: depth }, old: { value: past[0].target.texture }, fit: { value: fit }, px: { value: px }, warp: { value: warp },
        kx: { value: new Vector3() }, ky: { value: new Vector3() }, most: { value: 0 }, still: { value: false },
      }),
      blur: pass(BLUR, {
        map: { value: past[0].target.texture }, depth: { value: depth }, fit: { value: fit }, px: { value: px }, warp: { value: warp },
        range: { value: new Vector2() }, shutter: { value: 0 }, longest: { value: 0 },
      }, { defines: { TAPS: t.blurTaps } }),
      stack: pass(LAYERS, { world: { value: past[0].target.texture }, subject: { value: subjects.target.texture }, fit: { value: fit } },
        { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor, transparent: true }),
    }
  })() : null

  // bloom: High halves four times from 1/2, Medium twice from 1/4
  const small = halfFloatOnly ? { depthBuffer: false } : { depthBuffer: false, type: UnsignedInt101111Type, format: RGBFormat }
  const levels = Array.from({ length: t.bloomLevels }, (_, i) => sheet((t.layered ? 2 : 4) << i, small))
  const down = pass(DOWN, { map: { value: picture.target.texture }, fit: { value: picture.fit }, px: { value: picture.px }, first: { value: true } })
  const up = pass(UP, { map: { value: picture.target.texture }, fit: { value: picture.fit }, px: { value: picture.px }, falloff: { value: FALLOFF } },
    { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true })
  /** Medium's two levels spread less light than High's four (measured): this makes both tiers glow alike. */
  const strength = t.layered ? STRENGTH : STRENGTH * 1.8
  const halfPx = new Vector2()                                            // the first step on Medium goes down four times at once
  const finish = pass(FINISH, {
    map: { value: picture.target.texture }, fit: { value: picture.fit }, strength: { value: 0 },
    glow: { value: (levels[0] ?? picture).target.texture }, glowFit: { value: (levels[0] ?? picture).fit }, glowPx: { value: (levels[0] ?? picture).px },
  })

  const quad = new Mesh(new PlaneGeometry(2, 2), finish as Material), screen = new Scene(), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  quad.frustumCulled = false; screen.add(quad); screen.matrixWorldAutoUpdate = false
  const draw = (m: ShaderMaterial, to: Sheet | null) => { quad.material = m; r.setRenderTarget(to && to.target); r.render(screen, flat) }

  let w = 4, h = 4, sw = 4, sh = 4, scale = 1, step: (typeof STEPS)[number] = STEPS[0]
  let seen = 0, newest = 0, turn = 0, drawn = 0                           // pictures in the history, which half holds it, place in JITTER, pictures so far
  const view = new Matrix4(), last = new Matrix4(), back = new Matrix4()

  const fit = () => {
    sw = Math.max(1, Math.round(w * scale)); sh = Math.max(1, Math.round(h * scale)); seen = 0
    for (const s of sheets) {
      const { width, height } = s.target, a = Math.min(width, Math.ceil(sw / s.part)), b = Math.min(height, Math.ceil(sh / s.part))
      s.target.viewport.set(0, 0, a, b); s.px.set(1 / width, 1 / height); s.fit.set(a / width, b / height, (a - 0.5) / width, (b - 0.5) / height)
    }
    halfPx.copy(picture.px).multiplyScalar(2)
  }

  type Scenery = Parameters<ReturnType<CreatePipeline>['render']>
  /** One look at the world from a slightly different place in the pixel, added to what was seen before. */
  function look(scene: Scenery[0], camera: Scenery[1], still: boolean) {
    const L = layered!, u = L.taa.uniforms, e = camera.projectionMatrix.elements, x = e[8], y = e[9], j = JITTER[turn]
    turn = (turn + 1) % JITTER.length
    e[8] = x + (2 * j[0]) / sw; e[9] = y + (2 * j[1]) / sh
    camera.layers.set(LAYER.world); r.setRenderTarget(picture.target); r.setClearColor(0x000000, 0); r.clear()
    r.render(scene, camera)
    e[8] = x; e[9] = y
    const g = (d: number) => Math.exp(-5 * d * d)
    u.kx.value.set(g(j[0] - 1), g(j[0]), g(j[0] + 1)); u.ky.value.set(g(j[1] - 1), g(j[1]), g(j[1] + 1))
    u.most.value = seen / (seen + 1); u.still.value = still
    u.old.value = L.past[newest].target.texture; newest = 1 - newest
    draw(L.taa, L.past[newest]); seen++
  }

  return {
    targets: sheets.map(s => s.target),
    resize(nw, nh) {
      w = Math.max(1, nw); h = Math.max(1, nh)
      for (const s of sheets) s.target.setSize(Math.ceil(w / s.part), Math.ceil(h / s.part))
      fit()
    },
    setStep(n) { step = STEPS[n]; scale = step.scale; fit() },
    render(scene, camera, _sun, { calm, still, cut, gapMs }) {
      const first = drawn < 2                                             // the two warm-up pictures go through every pass, so every shader exists before a run
      if (first) drawn++
      if (layered) {
        const L = layered, auto = r.shadowMap.autoUpdate
        camera.updateMatrixWorld(); view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        if (cut || still) seen = 0
        if (!seen) last.copy(view)
        L.warp.multiplyMatrices(last, back.copy(view).invert()); last.copy(view)
        if (still) { turn = 0; for (let i = 0; i < JITTER.length; i++) { look(scene, camera, true); r.shadowMap.autoUpdate = false } } else look(scene, camera, false)
        r.shadowMap.autoUpdate = false                                    // one shadow map serves the whole picture

        let world = L.past[newest]
        if (first || (step.blur && !calm && !still && gapMs <= 25)) {
          const u = L.blur.uniforms
          u.map.value = world.target.texture; u.range.value.set(camera.near, camera.far); u.longest.value = WIDEST * sw
          u.shutter.value = Math.min(1, SHUTTER_MS / Math.max(gapMs, 1))
          draw(L.blur, L.blurred); world = L.blurred
        }

        camera.layers.set(LAYER.subject); r.setRenderTarget(L.subjects.target); r.setClearColor(0x000000, 0); r.clear(); r.render(scene, camera)
        camera.layers.set(LAYER.sky); r.setRenderTarget(picture.target); r.setClearColor(0x000000, 1); r.clear(); r.render(scene, camera)
        L.stack.uniforms.world.value = world.target.texture; draw(L.stack, picture)
        camera.layers.enableAll(); r.shadowMap.autoUpdate = auto
      } else {
        camera.layers.enableAll()
        r.setRenderTarget(picture.target); r.setClearColor(0x000000, 1); r.clear(); r.render(scene, camera)
      }

      const bloom = levels.length > 0 && step.bloom
      if (bloom) {
        const d = down.uniforms, a = up.uniforms
        for (let i = 0; i < levels.length; i++) {
          const from = i ? levels[i - 1] : picture
          d.map.value = from.target.texture; d.fit.value = from.fit; d.first.value = !i
          d.px.value = i || t.layered ? from.px : halfPx
          draw(down, levels[i])
        }
        for (let i = levels.length - 1; i > 0; i--) {
          a.map.value = levels[i].target.texture; a.fit.value = levels[i].fit; a.px.value = levels[i].px
          draw(up, levels[i - 1])
        }
      }
      finish.uniforms.strength.value = bloom ? strength : 0
      draw(finish, null)
    },
    dispose() {
      picture.target.depthTexture?.dispose()
      for (const s of sheets) s.target.dispose()
      for (const m of materials) m.dispose()
      quad.geometry.dispose()
    },
  }
}
