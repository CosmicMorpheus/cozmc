import { type CreatePart } from './contract'
import { blocks, BOTTOM, brickLook, KIND, LEFT, RIGHT, SKINS, TOP } from './brickShape'

/* ============================================================
   THE STACK AND THE FALLING PIECE: every brick in the well, in exactly
   the game's cells. Settled bricks are unpowered and darker; the falling
   piece is lit, with one rim round the whole of it; finished lines glow
   white-hot and are wiped from the middle outwards as the classic wipes
   them; a topped-out well turns to grey stone from the bottom up.
   Nothing here moves between cells: a piece is where the game says.
   ============================================================ */
// rubble (the gaps the stone fills) is far darker than the stone, so the shape the stack ended with can still be read
const LIT = '#d6ffcf', LIT_FOUR = '#ffe08a', STONE = '#6a6a66', RUBBLE = '#161614'
/** Moon's own bricks are grey stone already: its dead stone is darker, so that the rising wall is seen against them. */
const STONE_MOON = '#3b3a37'

export const createBricks: CreatePart = ({ scene, mats, rules, tier }) => {
  const { COLS, ROWS, HIDDEN, C, BX, BY } = rules
  const look = brickLook(mats), all = blocks(COLS * (ROWS - HIDDEN) + 4, tier.layered, look, scene)
  const px = (c: number) => BX + c * C, py = (r: number) => BY + (r - HIDDEN) * C
  const full = new Uint8Array(COLS * ROWS), mine = new Uint8Array(16)     // what stands where in this picture; the falling piece in its own 4 x 4 box
  const has = (x: number, y: number) => x >= 0 && x < 4 && y >= 0 && y < 4 && mine[y * 4 + x] === 1
  const at = (r: number, c: number) => r < HIDDEN || r >= ROWS || c < 0 || c >= COLS ? 0 : full[r * COLS + c]
  return {
    update(f, w) {
      const s = f.s, half = f.wipe * COLS * C / 2, mid = BX + COLS * C / 2, wiping = s.clearing.length > 0
      look.dress(f.skin)
      for (let r = HIDDEN; r < ROWS; r++) {
        const clearing = wiping && s.clearing.includes(r)
        for (let c = 0; c < COLS; c++) {
          const p = s.board[r][c]
          full[r * COLS + c] = clearing ? (p && Math.abs(px(c) + C / 2 - mid) >= half ? 2 : 0) : r >= f.grey ? (p ? 3 : 4) : p ? 1 : 0
        }
      }
      all.start()
      for (let r = HIDDEN; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
        const k = full[r * COLS + c]; if (!k) continue
        // open: nothing stands against that side. Lit bricks and stone count as bricks; the floor and the walls close a side
        const open = (at(r - 1, c) ? 0 : TOP) | (c + 1 < COLS && !at(r, c + 1) ? RIGHT : 0) | (r + 1 < ROWS && !at(r + 1, c) ? BOTTOM : 0) | (c > 0 && !at(r, c - 1) ? LEFT : 0)
        if (k === 2) all.put(w, px(c), py(r), C, s.clearing.length >= 4 ? LIT_FOUR : LIT, KIND.lit, open)
        else if (k === 1) all.put(w, px(c), py(r), C, f.pal[s.board[r][c]!], KIND.settled, open)
        else all.put(w, px(c), py(r), C, k === 3 ? (f.skin === 'moon' ? STONE_MOON : STONE) : RUBBLE, k === 3 ? KIND.stone : KIND.rubble, open)
      }
      const cur = s.cur
      if (cur && !wiping && !f.samples) {
        const cells = rules.cellsOf(cur.p, cur.r)
        mine.fill(0); for (let i = 0; i < cells.length; i++) mine[cells[i][1] * 4 + cells[i][0]] = 1
        for (let i = 0; i < cells.length; i++) {
          const cx = cells[i][0], cy = cells[i][1]
          if (cur.y + cy < HIDDEN) continue                               // the two hidden rows are never drawn
          const open = (has(cx, cy - 1) ? 0 : TOP) | (has(cx + 1, cy) ? 0 : RIGHT) | (has(cx, cy + 1) ? 0 : BOTTOM) | (has(cx - 1, cy) ? 0 : LEFT)
          all.put(w, px(cur.x + cx), py(cur.y + cy), C, f.pal[cur.p], KIND.falling, open)
        }
      }
      all.finish()
    },
    showAll() { look.dress(SKINS[0]); all.show() },
    dispose() { all.dispose(); look.dispose() },
  }
}
