import { BoxGeometry, type BufferGeometry, Mesh, type Material } from 'three'
import { type CreatePart, DEEP, FLOOR, PANEL, subject, WALLS, WELL } from './contract'

/* SKELETON (builder 2 replaces it): the building rig as plain boxes. The well's dark back, its two rails and floor beam,
   and a dark board behind every group of 2D words (PANEL). The rails' strip turns red in danger. */
export const createRig: CreatePart = ({ scene, mats }) => {
  const junk: BufferGeometry[] = []
  const box = (x: number, y: number, w: number, h: number, z: number, d: number, m: Material) => {      // x, y, w, h: screen pixels; front at z
    const g = new BoxGeometry(w, h, d); junk.push(g)
    const o = subject(new Mesh(g, m)); o.position.set(x + w / 2, FLOOR - y - h / 2, z - d / 2); scene.add(o); return o
  }
  const dark = mats.surface({ color: '#07080a', rough: 0.95 }), steel = mats.surface({ color: '#5b5d62', rough: 0.5, metal: 1, detail: 'metal' })
  const calmStrip = mats.surface({ color: '#10240c', rough: 0.6, emissive: '#2f6424', glow: 1.2 }), redStrip = mats.surface({ color: '#2a0808', rough: 0.6, emissive: '#ff2d2d', glow: 2.2 })
  box(WELL.x - 1, WELL.y - 1, WELL.w + 2, WELL.h + 1, -DEEP - 0.5, 1, dark)                             // the well's back
  box(WALLS.left - 4, 0, 4, FLOOR, 1, DEEP + 3, steel); box(WALLS.right + 1, 0, 4, FLOOR, 1, DEEP + 3, steel)   // rails
  box(WALLS.left - 4, FLOOR, WALLS.right - WALLS.left + 9, 3, 1, DEEP + 3, steel)                        // floor beam
  const strips = [box(WALLS.left, WELL.y - 1, 1, WELL.h + 1, 0.5, 1, calmStrip), box(WALLS.right, WELL.y - 1, 1, WELL.h + 1, 0.5, 1, calmStrip)]
  for (const p of [PANEL.hold, PANEL.next, PANEL.lines, PANEL.message]) box(p.x - 1, p.y - 1, p.w + 2, p.h + 2, -DEEP - 0.5, 1, dark)
  const hidden = box(0, 0, 1, 1, -900, 1, redStrip); hidden.visible = false                              // so the red one is compiled before a run
  return {
    update(f) { for (const s of strips) s.material = f.danger ? redStrip : calmStrip },
    showAll() { hidden.visible = true },
    dispose() { junk.forEach(g => g.dispose()) },
  }
}
