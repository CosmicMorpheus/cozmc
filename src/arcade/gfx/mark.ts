/* Shared by the 3D games, and used by stage.ts, which loads with the arcade: this file must never import three. */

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
