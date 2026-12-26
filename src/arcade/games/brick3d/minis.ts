import { type BrickFrame, type CreatePart, HOLD, HOLD_USED, miniAt, NEXT, SAMPLE, type Slot, type Piece, type World } from './contract'
import { blocks, BOTTOM, brickLook, KIND, LEFT, RIGHT, SKINS, TOP } from './brickShape'

/* ============================================================
   THE SMALL PIECES: the one held, the next three, and the seven samples
   in the well before a run. The same block at 5/7 and 4/7 of its size,
   laid out by miniAt() exactly as the classic lays them out. A held
   piece that has been used is dimmed to 45 %, as in the classic.
   ============================================================ */
export const createMinis: CreatePart = ({ scene, mats, rules, tier }) => {
  const look = brickLook(mats), all = blocks(28, tier.layered, look, scene), at = { x: 0, y: 0 }
  let pal: BrickFrame['pal'], world: World
  const small = (p: Piece, slot: Slot, dim = 1) => {
    const cells = rules.cellsOf(p, 0)
    for (let i = 0; i < cells.length; i++) {
      const x = cells[i][0], y = cells[i][1]; let shut = 0
      for (let j = 0; j < cells.length; j++) { const ax = cells[j][0], ay = cells[j][1]; shut |= ax === x && ay === y - 1 ? TOP : ax === x + 1 && ay === y ? RIGHT : ax === x && ay === y + 1 ? BOTTOM : ax === x - 1 && ay === y ? LEFT : 0 }
      miniAt(cells, slot, i, at); all.put(world, at.x, at.y, slot.s, pal[p], KIND.sample, 15 - shut, dim)
    }
  }
  return {
    update(f, w) {
      pal = f.pal; world = w
      look.dress(f.skin)
      all.start()
      if (f.samples) for (let i = 0; i < rules.ORDER.length; i++) small(rules.ORDER[i], SAMPLE(i))
      if (f.s.hold) small(f.s.hold, f.s.held ? HOLD_USED : HOLD, f.s.held ? 0.45 : 1)
      for (let i = 0; i < 3 && i < f.s.queue.length; i++) small(f.s.queue[i], NEXT[i])
      all.finish()
    },
    showAll() { look.dress(SKINS[0]); all.show() },
    dispose() { all.dispose(); look.dispose() },
  }
}
