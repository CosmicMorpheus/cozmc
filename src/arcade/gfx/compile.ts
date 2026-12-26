import { BufferAttribute, BufferGeometry, type Material, Mesh, OrthographicCamera, PlaneGeometry, WebGLRenderTarget, type WebGLRenderer } from 'three'

/* ============================================================
   WAITING FOR SHADERS WITHOUT STANDING STILL.
   A computer's browser turns every shader into the graphics card's
   own language (on Windows through Direct3D), which can take from a
   tenth of a second to seconds for each. It does so in the
   background (KHR_parallel_shader_compile), unless the page asks
   about a shader or draws with it before it is finished: then the
   page stands still until it is. So: hand shaders over as early as
   possible, ask only "finished?" (which never waits), and draw with
   them once they are. Where the browser cannot tell (no such
   extension), every shader counts as finished and the first use
   waits, as it always did.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

type Program = { isReady?: () => boolean }

/** How many of the shaders handed over so far are still being made. Asked without waiting. */
export const pending = (r: WebGLRenderer): number => {
  let n = 0
  for (const p of (r.info.programs ?? []) as unknown as Program[]) if (p.isReady && !p.isReady()) n++
  return n
}
/** True once every shader handed over so far can be used without waiting. */
export const settled = (r: WebGLRenderer): boolean => pending(r) === 0

/** Resolves once every shader handed over so far is finished, or after `most` ms (the next use then waits, as it would have). `pause` is the builder's:
    it lets the page draw. `each` is told how many are left, for a page that shows progress. Never call three after this without quiet(). */
export async function whenSettled(r: WebGLRenderer, pause: () => Promise<void>, most = 30_000, each?: (left: number, of: number) => void): Promise<void> {
  const from = performance.now(), of = pending(r)
  for (let left = of; left > 0 && performance.now() - from < most; left = pending(r)) {
    each?.(left, of)
    await new Promise<void>(go => setTimeout(go, 8))
    await pause()
    if (r.getContext().isContextLost()) return
  }
}

/** Hand shaders that draw a whole sheet (maps, screen passes) to the graphics card now, without waiting for them and without drawing. The maker
    keeps each material until the one that really draws has been used: the same text and settings are the same shader to three, so the second
    costs nothing. A target is bound because three prepares a different shader for the screen. `bare`: those that will draw a shape with corners
    only, no normals: to three that is another shader again. Inside quiet(). */
export function handOver(r: WebGLRenderer, materials: readonly Material[], bare: readonly Material[] = []) {
  if (r.getContext().isContextLost()) return
  const to = new WebGLRenderTarget(1, 1, { depthBuffer: false }), page = new Mesh<BufferGeometry>(new PlaneGeometry(2, 2)), eye = new OrthographicCamera(-1, 1, 1, -1, 0, 1), was = r.getRenderTarget()
  page.frustumCulled = false; r.setRenderTarget(to)
  for (const m of materials) { page.material = m; r.compile(page, eye) }
  const plain = new BufferGeometry(); plain.setAttribute('position', new BufferAttribute(new Float32Array(9), 3))
  page.geometry.dispose(); page.geometry = plain
  for (const m of bare) { page.material = m; r.compile(page, eye) }
  r.setRenderTarget(was); to.dispose(); plain.dispose()
}

/** A mark behind everything the graphics card has been asked for so far. The answer says, without waiting, whether it has got that far (true
    for good after `most` ms: a card that never says so must not hold building up). A browser only learns it between two tasks. */
export function mark(gl: WebGL2RenderingContext, most = 2000): () => boolean {
  let sync = gl.isContextLost() ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  const from = performance.now()
  if (sync) gl.flush()
  return () => {
    if (!sync) return true
    if (!gl.isContextLost() && performance.now() - from < most && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) return false
    if (!gl.isContextLost()) gl.deleteSync(sync)
    sync = null
    return true
  }
}
