import {
  Color, CustomBlending, type Material, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, OneFactor, Plane, SrcAlphaFactor, Vector2, Vector3, ZeroFactor,
} from 'three'
import type { CreateMaterials } from './contract'

/* STUB (Part C replaces this file). `repeat` is not honoured here: the stub's maps are one pixel. */
export const createMaterials: CreateMaterials = (env, details) => {
  const made = new Map<string, Material>()
  const ground = [new Plane(new Vector3(0, 1, 0), 0)]                     // nothing but the ground itself shows below it
  const once = <M extends Material>(key: string, make: () => M) => {
    let m = made.get(key) as M | undefined
    if (!m) made.set(key, m = make())
    return m
  }
  return {
    surface: s => once(JSON.stringify(s, Object.keys(s).sort()), () => {
      const physical = s.clearcoat != null || s.iridescence != null, map = s.detail && details[s.detail], n = s.normal ?? 0.5
      const base = {
        color: s.color, roughness: s.rough, metalness: s.metal ?? 0, emissive: s.emissive ?? '#000000', emissiveIntensity: Math.min(3, s.glow ?? 0),
        vertexColors: !!s.vertexColors, envMap: env, envMapIntensity: s.world ? 0.25 : 1, clippingPlanes: s.world ? null : ground,
        ...(s.side != null && { side: s.side }),
        ...(map && { normalMap: map.normal, normalScale: new Vector2(n, n), aoMap: map.orm, roughnessMap: map.orm, metalnessMap: map.orm }),
      }
      return physical ? new MeshPhysicalMaterial({ ...base, clearcoat: s.clearcoat ?? 0, clearcoatRoughness: 0.1, iridescence: s.iridescence ?? 0 }) : new MeshStandardMaterial(base)
    }),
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
    dispose() { made.forEach(m => m.dispose()); made.clear() },
  }
}
