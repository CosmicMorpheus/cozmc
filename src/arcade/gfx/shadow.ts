import { BackSide, BufferAttribute, type BufferGeometry, type Camera, DoubleSide, FrontSide, type Material, Mesh, MeshDepthMaterial, type MeshStandardMaterial, type Object3D, type Scene, type WebGLRenderer } from 'three'

/* ============================================================
   CHEAP SHADOWS. A shadow map has a few texels for each unit, so the shape
   that casts a shadow needs far fewer triangles than the one we look at.
   Every shape that casts gets a second, coarse list of triangles behind
   its own in the same index: corners closer together than `cell` become
   one. The shadow pass draws that list, everything else the full one.
   Same corners, so bones, morphs, instances and shader bends still work.
   Shared by the 3D games: nothing in this file knows which one.
   ============================================================ */

const FEW = 300                                                           // triangles: below this it isn't worth it

function coarse(g: BufferGeometry, cell: number): { full: number; low: number } | null {
  const at = g.getAttribute('position'), n = at.count, was = g.index, full = was ? was.count : n
  if (full / 3 < FEW || g.groups.length || Number.isFinite(g.drawRange.count)) return null
  const first = new Map<string, number>(), near = new Uint32Array(n), k = (v: number) => Math.round(v / cell)
  for (let i = 0; i < n; i++) { const key = `${k(at.getX(i))},${k(at.getY(i))},${k(at.getZ(i))}`, f = first.get(key); if (f === undefined) first.set(key, near[i] = i); else near[i] = f }
  const all: number[] = [], low: number[] = [], done = new Set<string>()
  for (let i = 0; i < full; i++) all.push(was ? was.getX(i) : i)
  for (let i = 0; i < full; i += 3) {
    const a = near[all[i]], b = near[all[i + 1]], c = near[all[i + 2]]; if (a === b || b === c || a === c) continue
    const m = Math.min(a, b, c), key = m === a ? `${a},${b},${c}` : m === b ? `${b},${c},${a}` : `${c},${a},${b}`
    if (!done.has(key)) { done.add(key); low.push(a, b, c) }
  }
  if (low.length > full * 0.8) return null
  g.setIndex(new BufferAttribute(n > 65_535 ? new Uint32Array([...all, ...low]) : new Uint16Array([...all, ...low]), 1)); g.setDrawRange(0, full)
  return { full, low: low.length }
}

/** Once, while building and before anything is drawn, when every shape is on some mesh. `cell`: in the shape's own units, a few texels of the shadow
    map. A shape whose corners stand elsewhere than they are drawn (its shader bends it) sets userData.wholeShadow.
    A shape much larger than its neighbours may ask for larger cells: userData.shadowCoarser, a factor. */
const known = new WeakMap<BufferGeometry, { full: number; low: number } | null>()   // for every call: parts built later share shapes with earlier ones
export function cheapShadows(root: Pick<Object3D, 'traverse'>, cell: number) {
  root.traverse(o => {
    if (!(o instanceof Mesh) || !o.castShadow || Array.isArray(o.material)) return
    const g = o.geometry as BufferGeometry
    if (!known.has(g)) known.set(g, g.userData.wholeShadow ? null : coarse(g, cell * (g.userData.shadowCoarser ?? 1)))
    // by the shape it wears at that moment: a pooled mesh may change it
    o.onBeforeShadow = (_r, _o, _c, _s, now) => { const r = known.get(now); if (r) now.setDrawRange(r.full, r.low) }
    o.onAfterShadow = (_r, _o, _c, _s, now) => { const r = known.get(now); if (r) now.setDrawRange(0, r.full) }
  })
}

/** The shadow pass has shaders of its own, which three makes the moment it first draws a shadow: the page would stand still for each. This hands
    them to the graphics card beforehand, without waiting: every mesh that casts wears, for the length of one compile(), the material three will
    draw its shadow with (WebGLShadowMap.getDepthMaterial, PCF). `roots`: only these and what hangs on them (all of the scene if left out); they
    must be in `scene`, whose lights decide the shader. Call with the scene's target bound; keep the answer until the first shadow has been drawn,
    then call it. Inside quiet(). */
export function earlyShadows(r: WebGLRenderer, scene: Scene, camera: Camera, roots: readonly Object3D[] = [scene]): () => void {
  const SIDE = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as Record<number, Material['side']>
  const made = new Map<Material, MeshDepthMaterial>(), worn: [Mesh, Material][] = [], back: (() => void)[] = []
  for (const root of roots) root.traverse(o => {
    if (!(o instanceof Mesh) || !o.castShadow || Array.isArray(o.material)) return
    const m = o.material as MeshStandardMaterial
    let d = o.customDepthMaterial as MeshDepthMaterial | undefined
    if (!d) {
      d = made.get(m)
      if (!d) made.set(m, d = new MeshDepthMaterial())
    }
    // as three will set it; but no cutting planes: it draws shadows without them unless a material asks for them, which none of ours does
    const planes = d.clippingPlanes
    d.side = m.shadowSide ?? SIDE[m.side]; d.alphaMap = m.alphaMap ?? null; d.alphaTest = m.alphaToCoverage ? 0.5 : m.alphaTest; d.map = m.map ?? null
    d.displacementMap = m.displacementMap ?? null; d.displacementScale = m.displacementScale ?? 1; d.displacementBias = m.displacementBias ?? 0
    d.clippingPlanes = null
    back.push(() => { d.clippingPlanes = planes })
    worn.push([o, m]); o.material = d
  })
  try { for (const root of roots) r.compile(root, camera, scene) } finally {
    for (const [o, m] of worn) o.material = m
    for (const f of back) f()
  }
  return () => made.forEach(d => d.dispose())
}
