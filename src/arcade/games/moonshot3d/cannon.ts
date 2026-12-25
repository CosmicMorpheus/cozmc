import { BoxGeometry, CylinderGeometry, Group, Mesh } from 'three'
import { type CreatePart, pin, subject } from './contract'

/* STUB (Part E replaces this file): a tube on a box with two wheels, turning about the game's pivot. */
export const createCannon: CreatePart = ({ scene, mats, rules }) => {
  const tube = new CylinderGeometry(3.2, 3.2, 17, 24).translate(0, 6.5, 0), box = new BoxGeometry(14, 5, 8), wheel = new CylinderGeometry(3.2, 3.2, 1.5, 20).rotateX(Math.PI / 2)
  const all = new Group(), barrel = new Mesh(tube, mats.surface({ color: '#6fd64f', rough: 0.38, metal: 0.1, detail: 'metal', normal: 0.25 }))
  const iron = mats.surface({ color: '#3a3a41', rough: 0.55, metal: 0.6, detail: 'metal', normal: 0.3 }), steel = mats.surface({ color: '#9aa0ad', rough: 0.35, metal: 0.8, detail: 'metal', normal: 0.2 })
  const base = new Mesh(box, iron), left = new Mesh(wheel, steel), right = new Mesh(wheel, steel)
  base.position.y = -3.5; left.position.set(0, -5, 5); right.position.set(0, -5, -5)
  all.add(barrel, base, left, right); subject(all); scene.add(all)
  return {
    update(f, w) {
      all.visible = f.camX < 60
      if (!all.visible) return
      pin(all, rules.PIVOT_X, rules.PIVOT_Y, -10, f)
      barrel.rotation.z = (f.s.angle * Math.PI) / 180 - Math.PI / 2
      w.contact(rules.PIVOT_X, 2, -10, 7)
    },
    showAll() { all.visible = true },
    dispose() { for (const g of [tube, box, wheel]) g.dispose() },
  }
}
