import { Mesh, PlaneGeometry } from 'three'
import type { CreatePart } from './contract'

/* GREY BOX, to be replaced by builder 2: flat soil at Y = 0 that takes the sun's shadows. DESIGN-mb.md, "The ground". */
export const createTerrain: CreatePart = ({ scene, mats }) => {
  const g = new PlaneGeometry(600, 140); g.rotateX(-Math.PI / 2); g.translate(96, 0, -10)
  const soil = new Mesh(g, mats.surface({ color: '#525459', rough: 0.97, detail: 'soil', normal: 0.55, world: true }))
  soil.receiveShadow = true; scene.add(soil)
  return { update() {}, showAll() {}, dispose() { g.dispose() } }
}
