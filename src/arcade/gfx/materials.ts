import {
  Color, CustomBlending, type Material, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, Plane, SrcAlphaFactor, type Texture, Vector2, Vector3, ZeroFactor,
} from 'three'
import type { Painted } from './bakes'
import type { CreateMaterials, Detail, Surface } from './contract'

const DEEPER = new Color(1, 0.5, 0.4)

/* The one place a surface becomes a material. Every lit thing in the game goes through surface(), so they all share the same light. */
export const createMaterials: CreateMaterials = (env, details) => {
  const made = new Map<string, Material>(), tiled = new Map<string, Texture>()
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]                     // nothing but the ground itself shows below it
  const once = <M extends Material>(key: string, make: () => M) => {
    let m = made.get(key) as M | undefined
    if (!m) made.set(key, m = make())
    return m
  }
  /** `repeat` belongs to a texture, not a material. A copy is only a new view of the same memory, so each repeat costs nothing. */
  const tile = (d: Detail, which: 'normal' | 'orm' | 'tint', n: number) => {
    const t = (details[d] as Painted)[which]
    if (!t || n === 1) return t ?? null
    const key = `${d} ${which} ${n}`
    let c = tiled.get(key)
    if (!c) { c = t.clone(); c.repeat.set(n, n); tiled.set(key, c) }
    return c
  }
  const build = (s: Surface) => {
    const metal = s.metal ?? 0, n = s.normal ?? 0.5, k = s.repeat ?? 1, color = new Color(s.color), glow = new Color(s.emissive ?? '#000000')
    const orm = s.detail ? tile(s.detail, 'orm', k) : null, tint = s.detail ? tile(s.detail, 'tint', k) : null
    if (s.detail && tint) color.multiplyScalar(1 / (details[s.detail] as Painted).mean)   // the tint only ever darkens: put its average back
    // gold that glows its own yellow turns olive in the shade; a deeper, oranger glow keeps it gold
    if (metal >= 0.5 && s.emissive === s.color) glow.multiply(DEEPER)
    const base = {
      color, roughness: Math.max(s.rough, metal > 0.3 ? 0.25 : 0.12), metalness: metal, emissive: glow, emissiveIntensity: Math.min(3, s.glow ?? 0),
      vertexColors: !!s.vertexColors, envMap: env, envMapIntensity: s.world ? 0.25 : 1, clippingPlanes: s.world ? null : ground,
      ...(s.side != null && { side: s.side }),
      ...(s.detail && { map: tint, normalMap: tile(s.detail, 'normal', k), normalScale: new Vector2(n, n), aoMap: orm, roughnessMap: orm, metalnessMap: orm }),
      ...(tint && s.glow && { emissiveMap: tint }),                         // so a glowing cloth still shows its weave
    }
    if (s.clearcoat == null && s.iridescence == null) return new MeshStandardMaterial(base)
    return new MeshPhysicalMaterial({
      ...base, clearcoat: s.clearcoat ?? 0, clearcoatRoughness: 0.08,
      iridescence: s.iridescence ?? 0, iridescenceIOR: 1.35, iridescenceThicknessMinimum: 520, iridescenceThicknessMaximum: 520,
    })
  }
  return {
    surface: s => once(JSON.stringify(s, Object.keys(s).sort()), () => build(s)),
    // added light that leaves alpha alone: plain additive blending would darken the world on High
    glow: (color, strength) => once(`glow ${color} ${strength}`, () => new MeshBasicMaterial({
      color: new Color(color).multiplyScalar(Math.min(3, strength)), depthWrite: false, clippingPlanes: ground, transparent: true,
      blending: CustomBlending, blendSrc: SrcAlphaFactor, blendDst: OneFactor, blendSrcAlpha: ZeroFactor, blendDstAlpha: OneFactor,
    })),
    // `order` belongs on the mesh (renderOrder); it is part of the key so two orders never share a material by accident
    flat: (color, order) => once(`flat ${color} ${order}`, () => {
      const m = new MeshBasicMaterial({ color, depthTest: false, depthWrite: false }); m.userData.order = order
      return m
    }),
    dispose() { made.forEach(m => m.dispose()); made.clear(); tiled.forEach(t => t.dispose()); tiled.clear() },
  }
}
