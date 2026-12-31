/** Infinity Maze's boards. Original COZMC layouts: each is drawn as its left half (columns 0-13, column 13
 * is the centre) and mirrored. Pure data and helpers, no DOM, so the engine and the tests share them.
 *
 *   #  wall            .  stardust (10)     o  gold infinity orb (Supernova)
 *   ,  open floor      t  tunnel (wraps to the far side; voidlings slow down in it)
 *   =  the pen's door  _  inside the pen    S  the reaper's start
 *
 * Every board shares the same pen in the middle, its ring of open floor, the bonus spot under the pen,
 * and a wrapping tunnel on row 14. tests/stardust-run.test.ts checks each board: same size, no dead ends
 * (voidlings can never turn back, so a dead end would trap them), no open 2x2 blocks, every floor
 * tile reachable, and four orbs. */
export const COLS = 27, ROWS = 28

export interface BoardSource { id: string; name: string; blurb: string; half: readonly string[] }

export const BOARD_SOURCES: readonly BoardSource[] = [
  {
    id: 'orbit-gate', name: 'Orbit Gate', blurb: 'Long lanes ring the gate. The gentlest board.',
    half: [
      '##############',
      '#.............',
      '#.###.########',
      '#o###.########',
      '#.....###.....',
      '#.###.###.####',
      '#.###.###.####',
      '#.###.........',
      '#.###.###.###.',
      '#.###.###.###.',
      '#.###.###.###.',
      '#........,,,,,',
      '#########,###=',
      '#########,#___',
      'ttttt,,,,,#___',
      '#########,#___',
      '#########,####',
      '#........,,,,,',
      '#.###.###.###.',
      '#.###.###.###.',
      '#............S',
      '#####.###.####',
      '#####.###.####',
      '#.....###.....',
      '#o###.###.####',
      '#.###.###.####',
      '#.........####',
      '##############',
    ],
  },
  {
    id: 'brickwork', name: 'Brickwork', blurb: 'Staggered bricks: brick by brick, the turns come quicker.',
    half: [
      '##############',
      '#.............',
      '#o#####.#####.',
      '#.#####.#####.',
      '#.............',
      '#.##.#####.###',
      '#.##.#####.###',
      '#.............',
      '#.#####.#####.',
      '#.#####.#####.',
      '#.#####.#####.',
      '#........,,,,,',
      '####.####,###=',
      '####.####,#___',
      'tttt,,,,,,#___',
      '#######.#,#___',
      '#######.#,####',
      '#........,,,,,',
      '#.##.#####.###',
      '#.##.#####.###',
      '#............S',
      '#.#####.#####.',
      '#.#####.#####.',
      '#.............',
      '#o##.#####.###',
      '#.##.#####.###',
      '#.............',
      '##############',
    ],
  },
  {
    id: 'infinity-loop', name: 'Infinity Loop', blurb: 'Two wide loops cross over the gate.',
    half: [
      '##############',
      '#.......######',
      '#o#####.######',
      '#.#####.######',
      '#...###.......',
      '#.#.#####.####',
      '#.#.#####.####',
      '#...###.......',
      '#.#.###.#.###.',
      '#.#.###.#.###.',
      '#.#.###.#.###.',
      '#........,,,,,',
      '#######.#,###=',
      '#######.#,#___',
      'ttt,,,,,,,#___',
      '#######.#,#___',
      '#######.#,####',
      '#........,,,,,',
      '#.#.###.#.###.',
      '#.#.###.#.###.',
      '#...###......S',
      '#.#.#####.####',
      '#.#.#####.####',
      '#...###.......',
      '#.#####.######',
      '#o#####.######',
      '#.......######',
      '##############',
    ],
  },
  {
    id: 'eclipse-stairs', name: 'Eclipse Stairs', blurb: 'Narrow pillars step down to the gate.',
    half: [
      '##############',
      '#.........####',
      '#o###.#.#.####',
      '#.#.....#...##',
      '#.#.###.#.#.##',
      '#.#.......#...',
      '#.#.#.###.###.',
      '#.#.#.###.###.',
      '#...#.......#.',
      '#.#.#.#.###.#.',
      '#.#.#.#.###.#.',
      '#...#....,,,,,',
      '#########,###=',
      '#########,#___',
      'ttt,,,,,,,#___',
      '#########,#___',
      '#########,####',
      '#...#....,,,,,',
      '#.#.#.#.###.#.',
      '#.#.#.#.###.#.',
      '#...#.....#..S',
      '#.#.#.###.####',
      '#.#.....#.....',
      '#.#.###.#.#.##',
      '#.#.......#...',
      '#o###.#.#.####',
      '#.............',
      '##############',
    ],
  },
]

export const DOOR = Object.freeze({ x: 13, y: 12 })
/** The tile above the door: where a voidling steps out of the pen, and where eyes head home to. */
export const EXIT = Object.freeze({ x: 13, y: 11 })
/** The middle of the pen, where returning eyes recover. */
export const PEN = Object.freeze({ x: 13, y: 14 })
/** Where bonus items appear, under the pen. */
export const BONUS_SPOT = Object.freeze({ x: 13, y: 17 })
/** Where each voidling starts a level or a life: Nova outside, the others in the pen. */
export const STARTS = Object.freeze([EXIT, PEN, { x: 11, y: 14 }, { x: 15, y: 14 }])

export const cell = (x: number, y: number) => y * COLS + x

export interface Board {
  id: string; name: string; blurb: string
  rows: readonly string[]
  /** stardust and orb tiles, as cell indexes */
  dust: readonly number[]; orbs: readonly number[]
  spawn: { x: number; y: number }
  /** rows whose two edge tiles are open: walking off one side comes in on the other */
  wraps: ReadonlySet<number>
  /** for returning eyes: steps from each floor tile to EXIT (-1: not floor) */
  homeward: Int16Array
}

const FLOOR = new Set(['.', 'o', ',', 't', 'S'])

export function parseBoard(src: BoardSource): Board {
  const rows = src.half.map(h => h + [...h.slice(0, 13)].reverse().join(''))
  const dust: number[] = [], orbs: number[] = []
  const wraps = new Set<number>()
  let spawn = { x: 13, y: 20 }
  rows.forEach((row, y) => {
    for (let x = 0; x < COLS; x++) {
      if (row[x] === '.') dust.push(cell(x, y))
      if (row[x] === 'o') orbs.push(cell(x, y))
      if (row[x] === 'S') spawn = { x, y }
    }
    if (FLOOR.has(row[0]) && FLOOR.has(row[COLS - 1])) wraps.add(y)
  })
  const board: Board = { id: src.id, name: src.name, blurb: src.blurb, rows, dust, orbs, spawn, wraps, homeward: new Int16Array(COLS * ROWS).fill(-1) }
  // Breadth-first from the exit, so eyes always take a shortest way home.
  const queue = [cell(EXIT.x, EXIT.y)]; board.homeward[queue[0]] = 0
  for (let head = 0; head < queue.length; head++) {
    const at = queue[head], x = at % COLS, y = Math.floor(at / COLS)
    for (const [dx, dy] of [[0, -1], [-1, 0], [0, 1], [1, 0]]) {
      const n = step(board, x, y, dx, dy)
      if (n && isFloor(board, n.x, n.y) && board.homeward[cell(n.x, n.y)] === -1) { board.homeward[cell(n.x, n.y)] = board.homeward[at] + 1; queue.push(cell(n.x, n.y)) }
    }
  }
  return board
}

/** The tile one step away, wrapping through a tunnel row; null off the board. */
export function step(b: Board, x: number, y: number, dx: number, dy: number): { x: number; y: number } | null {
  let nx = x + dx
  const ny = y + dy
  if (ny < 0 || ny >= ROWS) return null
  if (nx < 0 || nx >= COLS) {
    if (dy !== 0 || !b.wraps.has(y)) return null
    nx = (nx + COLS) % COLS
  }
  return { x: nx, y: ny }
}

export const tileAt = (b: Board, x: number, y: number) => b.rows[y]?.[x] ?? '#'
/** Floor the reaper may walk on (and voidlings outside the pen). */
export const isFloor = (b: Board, x: number, y: number) => FLOOR.has(tileAt(b, x, y))
/** The pen and its door, open only to voidlings coming and going. */
export const isPen = (b: Board, x: number, y: number) => tileAt(b, x, y) === '_' || tileAt(b, x, y) === '='
export const isTunnel = (b: Board, x: number, y: number) => tileAt(b, x, y) === 't'

export const BOARDS: readonly Board[] = BOARD_SOURCES.map(parseBoard)
