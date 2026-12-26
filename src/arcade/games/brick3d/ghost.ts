import { type CreatePart, FLOOR } from './contract'
import { cubes } from './brickShape'

/* SKELETON (builder 1 replaces it): where the falling piece will land, as four small dim cubes. */
export const createGhost: CreatePart = ({ scene, mats, rules }) => {
  const { HIDDEN, C, BX, BY } = rules
  const look = mats.surface({ color: '#ffffff', rough: 0.9 }).clone()
  const all = cubes(4, look, scene)
  return {
    update(f, w) {
      const cur = f.s.cur
      all.start()
      if (cur && !f.s.clearing.length && !f.samples && f.s.ghostY !== cur.y) for (const [cx, cy] of rules.cellsOf(cur.p, cur.r)) {
        const r = f.s.ghostY + cy, covered = rules.cellsOf(cur.p, cur.r).some(([ax, ay]) => ax === cx && cur.y + ay === r)
        if (r >= HIDDEN && !covered) all.put(w, BX + (cur.x + cx) * C, BY + (r - HIDDEN) * C, C, f.pal[cur.p], FLOOR, 2.4, 0.5)
      }
      all.finish()
    },
    showAll() { all.mesh.count = 1 },
    dispose() { all.dispose(); look.dispose() },
  }
}
