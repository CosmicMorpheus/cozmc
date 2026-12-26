import { BoxGeometry, Mesh } from 'three'
import type { Kind } from '../space'
import { type CreatePart, DEAD_Z, SIZE, Y, pin, pool, subject } from './contract'

/* GREY BOXES, to be replaced by builder 1: each alien as the box the game tests. DESIGN-mb.md, "The aliens". */
const TONE: Record<Kind, string> = { ufo: '#c9ccd6', alien: '#8dff6a', probe: '#b06bff', octo: '#ff6a8a' }
const KINDS = Object.keys(SIZE) as Kind[]
export const createFoes: CreatePart = ({ scene, mats }) => {
  const shapes = KINDS.map(k => new BoxGeometry(SIZE[k][0], SIZE[k][1], 6))
  const pools = KINDS.map((k, i) => pool(16, () => subject(new Mesh(shapes[i], mats.surface({ color: TONE[k], rough: 0.6 }))), scene))
  return {
    update(f, w) {
      pools.forEach(p => p.start())
      for (const o of f.v.foes) {
        const m = pools[KINDS.indexOf(o.kind)].take(); if (!m) continue
        pin(m, o.x, o.y, o.dead ? DEAD_Z : 0, f); m.scale.y *= o.dead ? 0.4 : 1
        if (!o.dead) w.contact(o.x, Y(o.y), 0, o.w / 2)
      }
      pools.forEach(p => p.finish())
    },
    showAll() { pools.forEach((p, i) => { const m = p.all[0]; m.visible = true; m.position.set(40 + i * 30, 80, 0); m.scale.setScalar(1) }) },
    dispose() { shapes.forEach(s => s.dispose()) },
  }
}
