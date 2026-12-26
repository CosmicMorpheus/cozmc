import { type CreatePart, FLOOR } from './contract'
import { cubes } from './brickShape'

/* SKELETON (builder 1 replaces it): the stack, the lines being cleared, the grey stone of a top out and the falling piece,
   as plain cubes in the right cells. What is where is already exact; how it looks is not begun. */
export const createBricks: CreatePart = ({ scene, mats, rules }) => {
  const { COLS, ROWS, HIDDEN, C, BX, BY } = rules
  const look = mats.surface({ color: '#ffffff', rough: 0.55, detail: 'metal' }).clone()
  const all = cubes(COLS * (ROWS - HIDDEN) + 4, look, scene)
  const px = (c: number) => BX + c * C, py = (r: number) => BY + (r - HIDDEN) * C
  return {
    update(f, w) {
      const s = f.s, half = f.wipe * COLS * C / 2, mid = BX + COLS * C / 2
      all.start()
      for (let r = HIDDEN; r < ROWS; r++) {
        const clearing = s.clearing.includes(r)
        for (let c = 0; c < COLS; c++) {
          const p = s.board[r][c]
          if (clearing) { if (p && Math.abs(px(c) + C / 2 - mid) >= half) all.put(w, px(c), py(r), C, '#ffffff', FLOOR) }
          else if (p || r >= f.grey) all.put(w, px(c), py(r), C, r < f.grey ? f.pal[p!] : p ? '#6a6a66' : '#2f2f2c', FLOOR, 0.4, r < f.grey ? 0.7 : 1)
        }
      }
      if (s.cur && !s.clearing.length && !f.samples) for (const [cx, cy] of rules.cellsOf(s.cur.p, s.cur.r)) {
        if (s.cur.y + cy >= HIDDEN) all.put(w, px(s.cur.x + cx), py(s.cur.y + cy), C, f.pal[s.cur.p], FLOOR, 0.15)
      }
      all.finish()
    },
    showAll() { all.mesh.count = 1 },
    dispose() { all.dispose(); look.dispose() },
  }
}
