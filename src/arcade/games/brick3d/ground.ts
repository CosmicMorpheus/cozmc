import { Mesh, PlaneGeometry } from 'three'
import type { CreatePart } from './contract'

/* SKELETON (builder 2 replaces it): flat moon soil from under the rig to the horizon. World layer: it receives the shadow map.
   Updated last: the real one reads w.contacts for the soft shadows under the rig's feet and the astronaut. */
export const createGround: CreatePart = ({ scene, mats }) => {
  const g = new PlaneGeometry(3000, 2600), soil = new Mesh(g, mats.surface({ color: '#8a8780', rough: 1, detail: 'soil', world: true }))
  soil.rotation.x = -Math.PI / 2; soil.position.set(96, 0, -1200); soil.receiveShadow = true; scene.add(soil)
  return { update() {}, showAll() {}, dispose() { g.dispose() } }
}
