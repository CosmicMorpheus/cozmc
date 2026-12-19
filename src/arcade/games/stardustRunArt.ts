/** Infinity Maze's renderer: the board, the cast, the side panel and the cards. Draws a StardustState;
 * changes nothing. The board (walls, floor, frame) is painted once per board and skin into a canvas. */
import {
  BOARDS, COLS, ROWS, FOES, ITEMS, LADDER, CARD_LOCK_TICKS, DYING_TICKS, WARN_TICKS,
  actorPosition, levelSpec, type StardustState, type Tally,
} from './stardustRunEngine'
import { BONUS_SPOT, DOOR, tileAt } from './stardustRunBoards'
import {
  FOE_ANCHOR, FOE_COLORS, ITEM_SIZE, REAPER_ANCHOR, foeSprite, itemSprite, orbSprite, reaperSprite, type FoeLook,
} from './stardustRunSprites'

export const W = 768, H = 576, TILE = 20, LEFT = 8, TOP = 8, MAZE_W = COLS * TILE, MAZE_H = ROWS * TILE
export const SIDE = LEFT + MAZE_W + 10
export const GOLD = '#f6ce76', CYAN = '#65e5ff', GREEN = '#8dff6a', VIOLET = '#b87dff', WHITE = '#f4efff', MUTED = '#a79cc0'

/** Each skin's board: the neon rim, the stone and the floor. */
export const SKINS: Record<string, { rim: string; glow: string; stone: string; stoneDark: string; floor: string }> = {
  classic: { rim: '#9dff4a', glow: '#59e021', stone: '#2a1b46', stoneDark: '#170e2b', floor: '#07060f' },
  comet: { rim: '#ffa04a', glow: '#e0602a', stone: '#3c1a2c', stoneDark: '#200c18', floor: '#0b0609' },
  moon: { rim: '#a8d6ff', glow: '#5a8fe0', stone: '#222c4a', stoneDark: '#121829', floor: '#05070f' },
  planet: { rim: '#5fffd2', glow: '#1fbf9a', stone: '#14323a', stoneDark: '#0a1c21', floor: '#040b0c' },
  star: { rim: '#ffd24a', glow: '#e09a20', stone: '#36203f', stoneDark: '#1e1024', floor: '#09060b' },
  blackhole: { rim: '#c08aff', glow: '#7a3fe0', stone: '#1c1236', stoneDark: '#0e081d', floor: '#040309' },
}

export const screenX = (x: number) => LEFT + (x + .5) * TILE
export const screenY = (y: number) => TOP + (y + .5) * TILE

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, color = WHITE, size = 16, align: CanvasTextAlign = 'left') {
  ctx.font = `700 ${size}px Silkscreen, Consolas, monospace`
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, x, y)
}
/** Splits a line to fit a width, at spaces. */
export function wrap(ctx: CanvasRenderingContext2D, value: string, width: number, size: number): string[] {
  ctx.font = `700 ${size}px Silkscreen, Consolas, monospace`
  const lines: string[] = []
  let line = ''
  for (const word of value.split(' ')) {
    const tryLine = line ? `${line} ${word}` : word
    if (ctx.measureText(tryLine).width > width && line) { lines.push(line); line = word } else line = tryLine
  }
  if (line) lines.push(line)
  return lines
}

export function infinity(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color = GOLD) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, size * .16); ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(x, y)
  ctx.bezierCurveTo(x - size, y - size, x - size, y + size, x, y)
  ctx.bezierCurveTo(x + size, y - size, x + size, y + size, x, y); ctx.stroke(); ctx.restore()
}
function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.fillRect(Math.round(x - r), Math.round(y), Math.round(r * 2 + 1), 1)
  ctx.fillRect(Math.round(x), Math.round(y - r), 1, Math.round(r * 2 + 1))
  if (r >= 2) ctx.fillRect(Math.round(x - 1), Math.round(y - 1), 3, 3)
}

/* ---------- the board ---------- */

const boardCache = new Map<string, HTMLCanvasElement>()
const isWall = (b: number, x: number, y: number) => x < 0 || y < 0 || x >= COLS || y >= ROWS ? true : tileAt(BOARDS[b], x, y) === '#'

/** Traces the walls inset by `inset` px: round outer corners, proper inner corners, joined runs. */
function wallPath(ctx: CanvasRenderingContext2D, b: number, inset: number) {
  ctx.beginPath()
  const r = Math.min(inset + 2, TILE / 2 - inset)
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (!isWall(b, x, y)) continue
    const px = LEFT + x * TILE, py = TOP + y * TILE, i = inset, s = TILE - 2 * inset
    const up = isWall(b, x, y - 1), down = isWall(b, x, y + 1), left = isWall(b, x - 1, y), right = isWall(b, x + 1, y)
    ctx.roundRect(px + i, py + i, s, s, [!up && !left ? r : 0, !up && !right ? r : 0, !down && !right ? r : 0, !down && !left ? r : 0])
    if (up) ctx.rect(px + i, py, s, i)
    if (down) ctx.rect(px + i, py + TILE - i, s, i)
    if (left) ctx.rect(px, py + i, i, s)
    if (right) ctx.rect(px + TILE - i, py + i, i, s)
    if (up && left && isWall(b, x - 1, y - 1)) ctx.rect(px, py, i, i)
    if (up && right && isWall(b, x + 1, y - 1)) ctx.rect(px + TILE - i, py, i, i)
    if (down && left && isWall(b, x - 1, y + 1)) ctx.rect(px, py + TILE - i, i, i)
    if (down && right && isWall(b, x + 1, y + 1)) ctx.rect(px + TILE - i, py + TILE - i, i, i)
  }
}

/** The board for a level, in a skin. `lit` paints the walls bright white-gold, for the cleared-level flash. */
export function boardCanvas(b: number, skin: string, lit = false): HTMLCanvasElement {
  const key = `${b}:${skin}:${lit}`
  let c = boardCache.get(key)
  if (c) return c
  c = document.createElement('canvas'); c.width = W; c.height = H
  const ctx = c.getContext('2d')!
  const k = SKINS[skin] ?? SKINS.classic
  // deep space behind everything
  const sky = ctx.createLinearGradient(0, 0, W, H); sky.addColorStop(0, '#07091a'); sky.addColorStop(.6, '#0d0820'); sky.addColorStop(1, '#060b16')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  for (const [x, y, tint] of [[640, 90, '#14462f'], [700, 420, '#2c1050'], [260, 300, '#160c2c']] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 230); glow.addColorStop(0, tint); glow.addColorStop(1, '#00000000')
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H)
  }
  for (let i = 0; i < 90; i++) { ctx.fillStyle = i % 9 === 0 ? '#b8c8e0' : i % 3 === 0 ? '#5a5080' : '#2c2848'; ctx.fillRect((i * 97 + 13) % W, (i * 73 + 7) % H, 1, 1) }
  // the floor: dark flagstones, a faint starfield
  ctx.fillStyle = k.floor; ctx.fillRect(LEFT, TOP, MAZE_W, MAZE_H)
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    if (isWall(b, x, y)) continue
    if ((x + y) & 1) { ctx.fillStyle = '#ffffff05'; ctx.fillRect(LEFT + x * TILE, TOP + y * TILE, TILE, TILE) }
    if ((x * 31 + y * 17 + b * 7) % 23 === 0) { ctx.fillStyle = '#3a3460'; ctx.fillRect(LEFT + x * TILE + (x * 7) % 15 + 2, TOP + y * TILE + (y * 5) % 15 + 2, 1, 1) }
  }
  // the walls: a neon glow, the rim, then the stone
  const rim = lit ? '#fff6d8' : k.rim
  ctx.save()
  ctx.shadowColor = lit ? '#ffe9a6' : k.glow; ctx.shadowBlur = 9
  ctx.fillStyle = rim; wallPath(ctx, b, 3); ctx.fill()
  ctx.restore()
  ctx.fillStyle = rim; wallPath(ctx, b, 3); ctx.fill()
  ctx.fillStyle = lit ? '#b89a5a' : k.stoneDark; wallPath(ctx, b, 5); ctx.fill()
  const stone = ctx.createLinearGradient(0, TOP, 0, TOP + MAZE_H)
  stone.addColorStop(0, lit ? '#e8d4a0' : k.stone); stone.addColorStop(1, lit ? '#c0a060' : k.stoneDark)
  ctx.fillStyle = stone; wallPath(ctx, b, 6); ctx.fill()
  // brick seams and gold star studs inside the thicker walls
  ctx.save(); wallPath(ctx, b, 7); ctx.clip()
  ctx.strokeStyle = lit ? '#a8884a' : '#ffffff0d'; ctx.lineWidth = 1
  for (let y = 0; y < ROWS; y++) {
    ctx.beginPath(); ctx.moveTo(LEFT, TOP + y * TILE + .5); ctx.lineTo(LEFT + MAZE_W, TOP + y * TILE + .5); ctx.stroke()
    for (let x = 0; x < COLS; x++) {
      const bx = LEFT + x * TILE + ((y & 1) ? TILE / 2 : 0) + .5
      ctx.beginPath(); ctx.moveTo(bx, TOP + y * TILE); ctx.lineTo(bx, TOP + (y + 1) * TILE); ctx.stroke()
    }
  }
  ctx.restore()
  for (let y = 1; y < ROWS - 1; y++) for (let x = 1; x < COLS - 1; x++) {
    let solid = true
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!isWall(b, x + dx, y + dy)) solid = false
    // a faint stud in the stone: violet, never gold, so it can't be mistaken for stardust
    if (solid && (x * 7 + y * 11) % 5 === 0) { ctx.globalAlpha = .45; sparkle(ctx, LEFT + x * TILE + 10, TOP + y * TILE + 10, 2, lit ? '#fff6d8' : '#6a4f9a'); ctx.globalAlpha = 1 }
  }
  // the pen's door
  const dx = LEFT + DOOR.x * TILE, dy = TOP + DOOR.y * TILE
  ctx.fillStyle = k.floor; ctx.fillRect(dx - 2, dy + 3, TILE + 4, TILE - 6)
  ctx.fillStyle = '#ff8fd8'; ctx.fillRect(dx - 2, dy + 8, TILE + 4, 4)
  ctx.fillStyle = '#ffd0f0'; ctx.fillRect(dx - 2, dy + 8, TILE + 4, 1)
  // the frame around the board
  const foil = ctx.createLinearGradient(LEFT, TOP, LEFT + MAZE_W, TOP + MAZE_H)
  foil.addColorStop(0, GOLD); foil.addColorStop(.35, GREEN); foil.addColorStop(.65, CYAN); foil.addColorStop(1, VIOLET)
  ctx.strokeStyle = foil; ctx.lineWidth = 2; ctx.strokeRect(LEFT - 3, TOP - 3, MAZE_W + 6, MAZE_H + 6)
  // the side panel's card
  ctx.fillStyle = '#0b0a1ce6'; ctx.fillRect(SIDE, TOP - 3, W - SIDE - 8, MAZE_H + 6)
  ctx.strokeStyle = '#c2a16655'; ctx.lineWidth = 1; ctx.strokeRect(SIDE + .5, TOP - 2.5, W - SIDE - 9, MAZE_H + 5)
  boardCache.set(key, c)
  return c
}

/* ---------- the cast ---------- */

/** Draws a sprite at an anchor, mirrored or turned to face a direction; drawn twice near a tunnel's mouth. */
function place(ctx: CanvasRenderingContext2D, img: CanvasImageSource, anchor: { x: number; y: number }, tx: number, ty: number, facing: 'up' | 'down' | 'left' | 'right' | null, turn = true) {
  for (const shift of tx < 1 ? [0, COLS] : tx > COLS - 2 ? [0, -COLS] : [0]) {
    const x = Math.round(screenX(tx + shift)), y = Math.round(screenY(ty))
    ctx.save(); ctx.translate(x, y)
    if (facing === 'left') ctx.scale(-1, 1)
    else if (turn && facing === 'up') ctx.rotate(-Math.PI / 2)
    else if (turn && facing === 'down') ctx.rotate(Math.PI / 2)
    ctx.drawImage(img, -anchor.x, -anchor.y)
    ctx.restore()
  }
}

export interface Effects {
  pops: { x: number; y: number; text: string; color: string; life: number }[]
  sparks: { x: number; y: number; vx: number; vy: number; life: number; color: string }[]
  pulses: { x: number; y: number; life: number }[]
}
export interface View { skin: string; time: number; reduced: boolean; paused: boolean; best?: number; fx?: Effects }

/** Paints one frame of the game. */
export function drawFrame(ctx: CanvasRenderingContext2D, s: StardustState, v: View) {
  ctx.imageSmoothingEnabled = false
  const flashing = s.phase === 'clear' && !v.reduced && Math.floor(s.phaseTicks / 14) % 2 === 0
  ctx.drawImage(boardCanvas(s.board, v.skin, flashing), 0, 0)
  if (v.paused) { drawSide(ctx, s, v); pausedCard(ctx); return }
  const t = v.reduced ? 0 : v.time
  ctx.save(); ctx.beginPath(); ctx.rect(LEFT, TOP, MAZE_W, MAZE_H); ctx.clip()

  // stardust: small four-point stars
  for (const at of s.dust) {
    const x = LEFT + (at % COLS) * TILE + 10, y = TOP + Math.floor(at / COLS) * TILE + 10
    ctx.fillStyle = '#f6ce76'; ctx.fillRect(x - 2, y, 5, 1); ctx.fillRect(x, y - 2, 1, 5)
    ctx.fillStyle = '#fff4d6'; ctx.fillRect(x, y, 1, 1)
  }
  // orbs blink while the level is in play, as they always have in a maze chase
  const orbOn = s.phase !== 'play' || v.reduced || Math.floor(v.time * 3.2) % 2 === 0
  for (const at of s.orbs) {
    const x = LEFT + (at % COLS) * TILE + 10, y = TOP + Math.floor(at / COLS) * TILE + 10
    const halo = ctx.createRadialGradient(x, y, 2, x, y, 15); halo.addColorStop(0, orbOn ? '#f2c45c77' : '#f2c45c22'); halo.addColorStop(1, '#f2c45c00')
    ctx.fillStyle = halo; ctx.fillRect(x - 15, y - 15, 30, 30)
    if (orbOn) ctx.drawImage(orbSprite(), x - 8, y - 8)
  }
  if (s.item) {
    const bob = Math.round(Math.sin(t * 4) * 1.5)
    ctx.drawImage(itemSprite(s.item.kind), Math.round(screenX(BONUS_SPOT.x) - ITEM_SIZE / 2), Math.round(screenY(BONUS_SPOT.y) - ITEM_SIZE / 2) + bob)
  }

  // the voidlings: hidden once the reaper's fall begins
  const dyingLate = s.phase === 'dying' && s.phaseTicks < DYING_TICKS - 30
  if (!dyingLate && s.phase !== 'clear' && s.phase !== 'card' && s.phase !== 'over') {
    const flash = s.frightTicks > 0 && s.frightTicks <= WARN_TICKS && Math.floor(s.frightTicks / 12) % 2 === 0
    const frame = Math.floor(v.time * 6) & 1
    for (const f of s.foes) {
      const look: FoeLook = f.mode === 'eyes' || f.mode === 'entering' ? 'eyes' : f.scared ? (flash ? 'flash' : 'scared') : 'normal'
      const p = actorPosition(f)
      place(ctx, foeSprite(f.id, look, f.dir, frame), FOE_ANCHOR, p.x, p.y, null)
    }
  }

  // the reaper
  if (s.phase !== 'over') {
    const p = actorPosition(s.player)
    if (s.phase === 'dying' && s.phaseTicks < DYING_TICKS - 30) {
      const k = 1 - s.phaseTicks / (DYING_TICKS - 30)
      const x = screenX(p.x), y = screenY(p.y)
      ctx.save(); ctx.translate(Math.round(x), Math.round(y)); ctx.rotate(v.reduced ? 0 : k * Math.PI * 3); ctx.scale(1 - k * .85, 1 - k * .85)
      ctx.globalAlpha = 1 - k * .7
      ctx.drawImage(reaperSprite(v.skin, 2), -REAPER_ANCHOR.x, -REAPER_ANCHOR.y)
      ctx.restore()
      if (!v.reduced) for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4 + k * 2, d = 6 + k * 26
        sparkle(ctx, x + Math.cos(a) * d, y + Math.sin(a) * d, k > .7 ? 1 : 2, i & 1 ? CYAN : GOLD)
      }
    } else {
      const moving = s.phase === 'play' && !!s.player.dir && s.freezeTicks === 0
      const frame = moving && !v.reduced ? Math.floor(s.tick / 4) % 4 : 0
      if (s.frightTicks > 0 && s.phase === 'play') {
        const x = screenX(p.x), y = screenY(p.y)
        const glow = ctx.createRadialGradient(x, y, 4, x, y, 24); glow.addColorStop(0, '#f2c45c55'); glow.addColorStop(1, '#f2c45c00')
        ctx.fillStyle = glow; ctx.fillRect(x - 24, y - 24, 48, 48)
      }
      place(ctx, reaperSprite(v.skin, frame), REAPER_ANCHOR, p.x, p.y, s.player.facing)
    }
  }

  // effects
  if (v.fx) {
    for (const pulse of v.fx.pulses) {
      const k = 1 - pulse.life / .85
      ctx.strokeStyle = `rgba(246,206,118,${(1 - k) * .75})`; ctx.lineWidth = 3 * (1 - k) + 1
      ctx.beginPath(); ctx.arc(pulse.x, pulse.y, 12 + k * 170, 0, Math.PI * 2); ctx.stroke()
    }
    for (const spark of v.fx.sparks) { ctx.globalAlpha = Math.max(0, spark.life / .7); sparkle(ctx, spark.x, spark.y, 2, spark.color) }
    ctx.globalAlpha = 1
    for (const pop of v.fx.pops) {
      ctx.globalAlpha = Math.min(1, pop.life * 2)
      text(ctx, pop.text, pop.x + 1, pop.y + 1, '#05030c', 14, 'center'); text(ctx, pop.text, pop.x, pop.y, pop.color, 14, 'center')
    }
    ctx.globalAlpha = 1
  }
  ctx.restore()

  drawSide(ctx, s, v)
  if (s.phase === 'deal') dealBanner(ctx, s)
  else if (s.phase === 'card' && s.lastTally) levelCard(ctx, s, s.lastTally, v)
  else if (s.phase === 'over') endCard(ctx, s)
}

/* ---------- the side panel ---------- */

function drawSide(ctx: CanvasRenderingContext2D, s: StardustState, v: View) {
  const x = SIDE + 12, right = W - 20
  infinity(ctx, x + 12, 30, 11, GREEN)
  text(ctx, 'INFINITY', x + 32, 30, GREEN, 18)
  text(ctx, 'MAZE', x + 32, 52, GOLD, 18)
  text(ctx, 'SCORE', x, 84, MUTED, 11)
  text(ctx, String(s.score).padStart(7, '0'), x, 110, WHITE, 24)
  if (v.best) { text(ctx, 'BEST', right, 84, MUTED, 11, 'right'); text(ctx, v.best.toLocaleString('en-US'), right, 96, GOLD, 11, 'right') }

  ctx.fillStyle = '#ffffff14'; ctx.fillRect(x, 122, right - x, 1)
  text(ctx, `LEVEL ${String(s.level).padStart(2, '0')}`, x, 146, GREEN, 18)
  text(ctx, BOARDS[s.board].name.toUpperCase(), x, 164, GOLD, 11)

  // lives: the reaper's head, one per life
  for (let i = 0; i < Math.min(s.lives, 5); i++) {
    ctx.drawImage(reaperSprite(v.skin, 1), 0, 0, 37, 29, x - 4 + i * 34, 172, 37, 29)
  }
  if (s.lives === 0) text(ctx, 'LAST LIFE LOST', x, 192, '#ff9ea8', 11)

  // Supernova
  const power = s.frightTicks > 0, spec = levelSpec(s.level)
  ctx.fillStyle = power ? '#3a2b1ccc' : '#12192acc'; ctx.fillRect(x - 2, 210, right - x + 4, 46)
  ctx.strokeStyle = power ? GOLD : '#514366'; ctx.strokeRect(x - 1.5, 210.5, right - x + 3, 45)
  infinity(ctx, x + 11, 226, 7, power ? GOLD : VIOLET)
  text(ctx, power ? `SUPERNOVA ${Math.ceil(s.frightTicks / 60)}s` : `SUPERNOVA ${spec.frightSeconds}s`, x + 26, 231, power ? GOLD : '#c4b3d9', 11)
  ctx.fillStyle = '#080d1a'; ctx.fillRect(x + 6, 241, right - x - 12, 6)
  if (power) {
    const bar = ctx.createLinearGradient(x, 0, right, 0); bar.addColorStop(0, GOLD); bar.addColorStop(1, GREEN)
    ctx.fillStyle = bar; ctx.fillRect(x + 6, 241, (right - x - 12) * s.frightTicks / (spec.frightSeconds * 60), 6)
  }

  // the voidlings, who they are and how they hunt
  text(ctx, 'THE VOIDLINGS', x, 278, MUTED, 11)
  const frame = Math.floor(v.time * 3) & 1
  FOES.forEach((foe, i) => {
    const y = 288 + i * 40, playing = i < spec.foes
    ctx.globalAlpha = playing ? 1 : .35
    ctx.drawImage(foeSprite(i, 'normal', 'right', v.reduced ? 0 : frame), x - 4, y)
    text(ctx, foe.name.toUpperCase(), x + 30, y + 13, FOE_COLORS[i], 13)
    for (const [n, line] of wrap(ctx, playing ? foe.hunt : `joins on level ${LADDER.findIndex(l => l.foes > i) + 1}`, right - x - 30, 9).slice(0, 2).entries()) text(ctx, line, x + 30, y + 25 + n * 10, '#cfc6e2', 9)
    ctx.globalAlpha = 1
  })

  // bonus items picked up this run
  text(ctx, 'BONUS', x, 462, MUTED, 11)
  if (!s.items.length) text(ctx, `${ITEMS[spec.item].name.toUpperCase()} ${ITEMS[spec.item].points}`, x, 482, '#8f85a8', 9)
  s.items.forEach((k, i) => ctx.drawImage(itemSprite(k), x + i * 24, 468))

  ctx.fillStyle = '#ffffff14'; ctx.fillRect(x, 500, right - x, 1)
  text(ctx, 'ARROWS / WASD', x, 520, '#cfc6e2', 10)
  text(ctx, 'SPACE PAUSES', x, 534, '#cfc6e2', 10)
  infinity(ctx, x + 8, 553, 6, VIOLET)
  text(ctx, 'COZMC ARCADE', x + 20, 557, '#c0b6ce', 10)
}

/* ---------- cards ---------- */

function panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, edge = GOLD) {
  ctx.fillStyle = '#0a0c1ef2'; ctx.fillRect(x, y, w, h)
  ctx.strokeStyle = edge; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2)
  ctx.strokeStyle = '#ffffff18'; ctx.lineWidth = 1; ctx.strokeRect(x + 4.5, y + 4.5, w - 9, h - 9)
}

function dealBanner(ctx: CanvasRenderingContext2D, s: StardustState) {
  const respawn = s.levelTicks > 0
  const x = LEFT + 40, w = MAZE_W - 80, y = TOP + 9 * TILE + 4, cx = LEFT + MAZE_W / 2
  if (respawn) {
    panel(ctx, x + 60, y + 30, w - 120, 64, GREEN)
    text(ctx, 'GET READY', cx, y + 62, GREEN, 20, 'center')
    text(ctx, s.lives === 1 ? 'LAST LIFE' : `${s.lives} LIVES LEFT`, cx, y + 82, WHITE, 11, 'center')
    return
  }
  const note = wrap(ctx, levelSpec(s.level).note, w - 40, 11)
  const h = 92 + note.length * 15
  panel(ctx, x, y, w, h)
  text(ctx, `LEVEL ${s.level}`, cx, y + 36, GOLD, 26, 'center')
  text(ctx, BOARDS[s.board].name.toUpperCase(), cx, y + 58, GREEN, 14, 'center')
  note.forEach((line, i) => text(ctx, line, cx, y + 80 + i * 15, WHITE, 11, 'center'))
  text(ctx, 'GET READY', cx, y + h - 10, '#cfc6e2', 10, 'center')
}

function row(ctx: CanvasRenderingContext2D, label: string, value: string, x: number, y: number, w: number, color = WHITE) {
  text(ctx, label, x, y, '#cfc6e2', 12); text(ctx, value, x + w, y, color, 12, 'right')
}

function levelCard(ctx: CanvasRenderingContext2D, s: StardustState, t: Tally, v: View) {
  const x = LEFT + 50, w = MAZE_W - 100, y = TOP + 56, cx = LEFT + MAZE_W / 2, inner = w - 60
  panel(ctx, x, y, w, 430)
  text(ctx, `LEVEL ${t.level} CLEARED`, cx, y + 40, GOLD, 22, 'center')
  text(ctx, `${BOARDS[t.board].name.toUpperCase()} · ${t.seconds.toFixed(1)} s`, cx, y + 62, GREEN, 11, 'center')
  let ry = y + 96
  const line = (label: string, n: number, color = WHITE) => { row(ctx, label, n ? `${n < 0 ? '' : '+'}${n.toLocaleString('en-US')}` : '0', x + 30, ry, inner, color); ry += 22 }
  line('STARDUST', t.stars); line('ORBS', t.orbs); line('VOIDLINGS', t.captures); line('BONUS ITEMS', t.items)
  line('LEVEL BONUS', t.levelBonus, GOLD); line('SPEED BONUS', t.speedBonus, GOLD)
  ctx.fillStyle = '#ffffff22'; ctx.fillRect(x + 30, ry - 12, inner, 1); ry += 6
  const total = t.stars + t.orbs + t.captures + t.items + t.levelBonus + t.speedBonus
  row(ctx, 'THIS LEVEL', `+${total.toLocaleString('en-US')}`, x + 30, ry, inner, GREEN); ry += 22
  row(ctx, 'RUN SO FAR', s.score.toLocaleString('en-US'), x + 30, ry, inner, GOLD); ry += 26
  if (t.lifeBack) { text(ctx, 'A LIFE COMES BACK', cx, ry, '#ff9ea8', 12, 'center'); ry += 20 }
  const next = levelSpec(t.level + 1)
  text(ctx, `NEXT: LEVEL ${t.level + 1} · ${BOARDS[next.board].name.toUpperCase()}`, cx, ry + 6, WHITE, 12, 'center')
  wrap(ctx, next.note, inner, 10).slice(0, 2).forEach((l, i) => text(ctx, l, cx, ry + 24 + i * 13, '#cfc6e2', 10, 'center'))
  if (s.phaseTicks >= CARD_LOCK_TICKS && (v.reduced || Math.floor(v.time * 2) % 2 === 0)) text(ctx, 'TAP OR ENTER TO CONTINUE', cx, y + 412, GREEN, 12, 'center')
}

function endCard(ctx: CanvasRenderingContext2D, s: StardustState) {
  const x = LEFT + 50, w = MAZE_W - 100, y = TOP + 130, cx = LEFT + MAZE_W / 2
  panel(ctx, x, y, w, 220, '#ff9ea8')
  text(ctx, 'GAME OVER', cx, y + 48, '#ff9ea8', 28, 'center')
  text(ctx, `LEVEL ${s.level} REACHED · ${s.levelsCleared} CLEARED`, cx, y + 80, GREEN, 12, 'center')
  text(ctx, s.score.toLocaleString('en-US'), cx, y + 128, GOLD, 30, 'center')
  text(ctx, `${s.collected.toLocaleString('en-US')} STARDUST · ${s.caught} VOIDLINGS`, cx, y + 160, WHITE, 11, 'center')
  infinity(ctx, cx, y + 190, 9, VIOLET)
}

function pausedCard(ctx: CanvasRenderingContext2D) {
  // pausing covers the board, so a pause can't be used to plan
  ctx.fillStyle = '#07060ff7'; ctx.fillRect(LEFT, TOP, MAZE_W, MAZE_H)
  const cx = LEFT + MAZE_W / 2
  infinity(ctx, cx, TOP + 230, 22, GREEN)
  text(ctx, 'PAUSED', cx, TOP + 290, GREEN, 28, 'center')
  text(ctx, 'SPACE OR TAP TO PLAY ON', cx, TOP + 320, WHITE, 12, 'center')
}

/** The arcade thumbnail: Level 1's board, mid-chase. */
export function drawCover(ctx: CanvasRenderingContext2D, s: StardustState) {
  s.phase = 'play'
  s.player.x = 13; s.player.y = 20; s.player.facing = 'left'; s.player.dir = 'left'; s.player.progress = .3
  const places = [[16, 20, 'right'], [9, 17, 'left'], [21, 7, 'down']] as const
  s.foes.forEach((f, i) => { if (places[i]) { f.mode = 'out'; f.x = places[i][0]; f.y = places[i][1]; f.dir = places[i][2]; f.progress = 0 } })
  drawFrame(ctx, s, { skin: 'classic', time: 0, reduced: true, paused: false })
}
