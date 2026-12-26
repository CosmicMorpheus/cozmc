import { BoxGeometry, InstancedMesh, Matrix4, type Material, type Scene } from 'three'
import { subject, type World } from './contract'

/* SKELETON (builder 1 replaces it): plain cubes, many at once, each with its own colour. The real brick shape, its
   surfaces for the six skins and the falling piece's outline belong here. */

/** `n` cubes whose front face is the square given to put(); drawn in one call. Bricks cast no shadow (DESIGN-bb.md, section 6). */
export function cubes(n: number, material: Material, scene: Scene) {
  const g = new BoxGeometry(1, 1, 1); g.translate(0.5, -0.5, -0.5)        // origin: the front face's top left
  const mesh = subject(new InstancedMesh(g, material, n), false), m = new Matrix4()
  mesh.frustumCulled = false; mesh.count = 0; scene.add(mesh)
  let used = 0
  return {
    mesh,
    start() { used = 0 },
    /** A cube of side s with its front face's top left at screen pixel (x, y), y down; `gap` is left free all round. */
    put(w: World, x: number, y: number, s: number, color: string, floorRow: number, gap = 0.4, dim = 1) {
      if (used >= n) return
      const k = s - gap * 2
      m.makeScale(k, k, k).setPosition(x + gap, floorRow - y - gap, 0)
      const c = w.tone(color)
      mesh.setMatrixAt(used, m); mesh.setColorAt(used, c); if (dim !== 1) mesh.instanceColor!.setXYZ(used, c.r * dim, c.g * dim, c.b * dim)
      used++
    },
    finish() { mesh.count = used; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true },
    dispose() { g.dispose() },
  }
}
