import { Group, type Mesh, type MeshStandardMaterial, type Object3D } from 'three'
import { createCannon } from '@game/games/moonshot3d/cannon'
import { ring, tube, TUBE } from './neon'
import type { P3, Set } from './studio'

/** The game's launch gun, all its parts; its flat tubes are glass ones here. `aim`: how high it points (radians); `yaw`: turned round its own upright line. 1 unit of it is `size` units of the scene. */
export function createGun(set: Set, o: { at: P3; yaw: number; aim: number; size?: number; charge?: number; light?: number; /** how much its metal mirrors the lamps around */ shine?: number }) {
  const kit = set.kit; createCannon(kit); const all = kit.scene.children[0] as Group, aim = all.children[0] as Group, carriage = all.children[1], barrel = aim.children[0], light = o.light ?? 1
  const out: Object3D[] = []; all.traverse(m => { if ((m as Mesh).renderOrder === 6) out.push(m) }); out.forEach(m => m.removeFromParent())
  all.traverse(m => { m.layers.set(0); if ((m as Mesh).isMesh) { m.castShadow = m.receiveShadow = true; (((m as Mesh).material) as MeshStandardMaterial).envMapIntensity = o.shine ?? 0.4 } })
  for (const a of [0.94, -0.94, 2.55, -2.55]) { const s = Math.sin(a), c = Math.cos(a); barrel.add(tube([[s * 6.75, -3.4, c * 6.75], [s * 6.75, 11.2, c * 6.75]], TUBE.green, 0.21, 2.6 * light)) }
  const lip = ring(6.72, 0.24, TUBE.fire, 1.7 * light, TUBE.fireCore), hoop = ring(7.25, 0.24, TUBE.fire, 1.5 * light, TUBE.fireCore); lip.position.y = 15.2; hoop.position.y = 12.2; barrel.add(lip, hoop)
  for (const y of [12.6, 13.9]) { const g = ring(6.2, 0.16, TUBE.green, 3.2 * light); g.position.y = y; barrel.add(g) }                      // inside the mouth
  for (const z of [8.75, -8.75]) carriage.add(tube([[-7.2, 3.4, z], [6.6, 3.4, z]], TUBE.green, 0.2, 2.4 * light))
  all.position.set(...o.at); all.rotation.y = o.yaw; all.scale.setScalar(o.size ?? 1); aim.rotation.z = o.aim - Math.PI / 2; aim.position.y = 9; carriage.position.y = 0; set.stage.add(all); all.updateMatrixWorld(true)
  const mouth = barrel.localToWorld(barrel.position.clone().set(0, 15.2, 0)), deep = barrel.localToWorld(barrel.position.clone().set(0, 11, 0)), way = mouth.clone().sub(deep).normalize()
  return { all, barrel, mouth, way, back(k: number) { barrel.position.y = -k; all.updateMatrixWorld(true) } }
}
