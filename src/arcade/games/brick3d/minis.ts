import { type CreatePart, FLOOR, HOLD, HOLD_USED, miniAt, NEXT, SAMPLE, type Slot, type Piece } from './contract'
import { cubes } from './brickShape'

/* SKELETON (builder 1 replaces it): the held piece, the next three, and the seven samples of the picture before a run. */
export const createMinis: CreatePart = ({ scene, mats, rules }) => {
  const look = mats.surface({ color: '#ffffff', rough: 0.55, detail: 'metal' }).clone()
  const all = cubes(28, look, scene), at = { x: 0, y: 0 }
  return {
    update(f, w) {
      const small = (p: Piece, slot: Slot, dim = 1) => {
        const cells = rules.cellsOf(p, 0)
        for (let i = 0; i < cells.length; i++) { miniAt(cells, slot, i, at); all.put(w, at.x, at.y, slot.s, f.pal[p], FLOOR, 0.3, dim) }
      }
      all.start()
      if (f.samples) rules.ORDER.forEach((p, i) => small(p, SAMPLE(i)))
      if (f.s.hold) small(f.s.hold, f.s.held ? HOLD_USED : HOLD, f.s.held ? 0.45 : 1)
      for (let i = 0; i < 3 && i < f.s.queue.length; i++) small(f.s.queue[i], NEXT[i])
      all.finish()
    },
    showAll() { all.mesh.count = 1 },
    dispose() { all.dispose(); look.dispose() },
  }
}
