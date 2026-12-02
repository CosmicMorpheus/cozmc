import { COLS, ROWS, MAZE, POWER_TICKS, RUN_TICKS, actorPosition, walkable, type StardustState } from './stardustRunEngine'

export const W = 768, H = 576, TILE = 24, LEFT = 12, TOP = 56, SIDE = 546
export const GOLD = '#f6ce76', CYAN = '#65e5ff', GREEN = '#8dff6a', VIOLET = '#b87dff', WHITE = '#f4efff'
export const SKINS: Record<string, { hood: string; rim: string; eye: string; wall: string }> = {
  classic: { hood: '#242336', rim: GREEN, eye: CYAN, wall: '#4c2d70' },
  comet: { hood: '#442632', rim: '#ffac69', eye: CYAN, wall: '#703e60' },
  moon: { hood: '#28314d', rim: '#d6e8ff', eye: '#a4d9ff', wall: '#425781' },
  planet: { hood: '#193f43', rim: '#6fffe0', eye: GOLD, wall: '#265267' },
  star: { hood: '#46344c', rim: '#ffe49b', eye: CYAN, wall: '#705279' },
  blackhole: { hood: '#291b46', rim: '#cf91ff', eye: '#7fffe4', wall: '#633b84' },
}
export const screenPos = (x: number, y: number) => ({ x: LEFT + (x + .5) * TILE, y: TOP + (y + .5) * TILE })

export function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, color = WHITE, size = 18, align: CanvasTextAlign = 'left') {
  ctx.font = `700 ${size}px Silkscreen, Consolas, monospace`
  ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = color; ctx.fillText(value, x, y)
}

export function star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color = GOLD) {
  ctx.fillStyle = color; ctx.beginPath()
  ctx.moveTo(x, y - r); ctx.lineTo(x + r * .24, y - r * .24); ctx.lineTo(x + r, y)
  ctx.lineTo(x + r * .24, y + r * .24); ctx.lineTo(x, y + r); ctx.lineTo(x - r * .24, y + r * .24)
  ctx.lineTo(x - r, y); ctx.lineTo(x - r * .24, y - r * .24); ctx.closePath(); ctx.fill()
}

export function infinity(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color = GOLD) {
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.3, size * .12); ctx.lineCap = 'round'
  ctx.beginPath(); ctx.moveTo(x, y)
  ctx.bezierCurveTo(x - size, y - size, x - size, y + size, x, y)
  ctx.bezierCurveTo(x + size, y - size, x + size, y + size, x, y); ctx.stroke(); ctx.restore()
}

/** Detailed vector fallback also keeps share thumbnails independent of image loading. */
export function reaper(ctx: CanvasRenderingContext2D, x: number, y: number, skin: string, size = 30, time = 0, facing = 1, image?: HTMLImageElement | null, powered = false) {
  const colors = SKINS[skin] ?? SKINS.classic
  ctx.save(); ctx.translate(x, y)
  ctx.fillStyle = '#02020a88'; ctx.beginPath(); ctx.ellipse(0, size * .43, size * .38, size * .11, 0, 0, Math.PI * 2); ctx.fill()
  if (image?.complete && image.naturalWidth) {
    const bob = Math.sin(time * 9) * size * .018
    ctx.shadowColor = powered ? GOLD : colors.rim; ctx.shadowBlur = powered ? size * .22 : size * .08
    ctx.imageSmoothingEnabled = true
    ctx.scale(facing < 0 ? -1 : 1, 1)
    ctx.drawImage(image, -size * .62, -size * .64 + bob, size * 1.24, size * 1.24)
    ctx.restore(); return
  }
  ctx.scale(size / 30, size / 30)
  // Swept cloak, gilded clasp and boots frame a readable skull silhouette.
  const cloth = ctx.createLinearGradient(-12, -10, 10, 15); cloth.addColorStop(0, '#4a3b62'); cloth.addColorStop(.48, colors.hood); cloth.addColorStop(1, '#0c101e')
  ctx.fillStyle = cloth; ctx.strokeStyle = colors.rim; ctx.lineWidth = .85
  ctx.beginPath(); ctx.moveTo(-9, 0); ctx.quadraticCurveTo(-13, 7, -15 - Math.sin(time * 7), 11)
  ctx.lineTo(-6, 9); ctx.lineTo(-9, 14); ctx.lineTo(0, 12); ctx.lineTo(9, 14); ctx.lineTo(7, 8); ctx.lineTo(13, 9)
  ctx.quadraticCurveTo(9, 3, 8, -1); ctx.closePath(); ctx.fill(); ctx.stroke()
  ctx.strokeStyle = '#c29c58'; ctx.beginPath(); ctx.moveTo(-11, 10); ctx.lineTo(-4, 6); ctx.lineTo(4, 7); ctx.lineTo(10, 11); ctx.stroke()
  ctx.fillStyle = '#141321'; ctx.fillRect(-7, 11, 5, 3); ctx.fillRect(3, 11, 5, 3)
  ctx.fillStyle = cloth; ctx.strokeStyle = colors.rim
  ctx.beginPath(); ctx.moveTo(-11, 1); ctx.quadraticCurveTo(-14, -10, -3, -15)
  ctx.quadraticCurveTo(8, -16, 12, -5); ctx.lineTo(11, 3); ctx.quadraticCurveTo(0, 8, -11, 1); ctx.fill(); ctx.stroke()
  ctx.strokeStyle = GOLD; ctx.beginPath(); ctx.moveTo(-9, -3); ctx.quadraticCurveTo(-6, -12, 2, -12); ctx.quadraticCurveTo(8, -10, 10, -3); ctx.stroke()
  const bone = ctx.createLinearGradient(0, -8, 0, 6); bone.addColorStop(0, '#fff0cc'); bone.addColorStop(1, '#bdaa9b')
  ctx.fillStyle = bone; ctx.beginPath(); ctx.moveTo(-7, -5); ctx.quadraticCurveTo(0, -10, 8, -5); ctx.lineTo(7, 1); ctx.lineTo(4, 5); ctx.lineTo(-4, 5); ctx.lineTo(-7, 1); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#10162a'; ctx.beginPath(); ctx.ellipse(-4, -2, 2.9, 3, -.35, 0, Math.PI * 2); ctx.ellipse(4, -2, 2.9, 3, .35, 0, Math.PI * 2); ctx.fill()
  ctx.shadowColor = colors.eye; ctx.shadowBlur = 4; ctx.fillStyle = colors.eye
  ctx.beginPath(); ctx.ellipse(-4, -2, 1.5, 2, 0, 0, Math.PI * 2); ctx.ellipse(4, -2, 1.5, 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0
  ctx.fillStyle = '#242033'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-1.5, 2); ctx.lineTo(1.5, 2); ctx.fill()
  for (const tx of [-3, 0, 3]) ctx.fillRect(tx, 3, .7, 2)
  infinity(ctx, 0, -10, 3.5, colors.rim)
  ctx.fillStyle = GOLD; ctx.beginPath(); ctx.arc(0, 8, 1.9, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = '#19192b'; ctx.beginPath(); ctx.arc(-9, 6, 2.2, 0, Math.PI * 2); ctx.arc(9, 6, 2.2, 0, Math.PI * 2); ctx.fill()
  ctx.restore()
}

export function voidling(ctx: CanvasRenderingContext2D, x: number, y: number, index: number, powered = false, size = 26, time = 0) {
  const tint = powered ? '#7253b6' : ['#aa63ed', '#5b8de7', '#cc63b1'][index % 3]
  ctx.save(); ctx.translate(x, y); ctx.scale(size / 26, size / 26)
  ctx.shadowColor = powered ? GOLD : tint; ctx.shadowBlur = 5
  const body = ctx.createRadialGradient(-4, -4, 1, 0, 0, 13); body.addColorStop(0, tint); body.addColorStop(1, '#281137')
  ctx.fillStyle = body; ctx.strokeStyle = powered ? '#c1a4ff' : '#d4a4ff'; ctx.lineWidth = .8
  ctx.beginPath(); ctx.moveTo(-10, -3); ctx.lineTo(-10, -13); ctx.lineTo(-4, -8); ctx.quadraticCurveTo(0, -11, 5, -8)
  ctx.lineTo(10, -13); ctx.lineTo(10, -3); ctx.quadraticCurveTo(15, 5, 7, 10)
  ctx.lineTo(5, 13); ctx.lineTo(1, 9); ctx.lineTo(-4, 12); ctx.lineTo(-6, 9); ctx.quadraticCurveTo(-15, 5, -10, -3); ctx.fill(); ctx.stroke()
  ctx.shadowBlur = 0; ctx.fillStyle = '#0b0d22'; ctx.beginPath(); ctx.ellipse(0, 1, 8, 6.5, 0, 0, Math.PI * 2); ctx.fill()
  ctx.fillStyle = powered ? GOLD : CYAN; ctx.shadowColor = ctx.fillStyle; ctx.shadowBlur = 4
  ctx.beginPath(); ctx.ellipse(-3.8, 0, 1.7, powered ? 2.6 : 3, -.25, 0, Math.PI * 2); ctx.ellipse(3.8, 0, 1.7, powered ? 2.6 : 3, .25, 0, Math.PI * 2); ctx.fill(); ctx.shadowBlur = 0
  star(ctx, 0, -8, 2.5, GOLD)
  ctx.strokeStyle = powered ? GOLD : '#dc9ff4'; ctx.beginPath(); ctx.moveTo(-2, 5); ctx.lineTo(0, powered ? 3 : 6); ctx.lineTo(2, 5); ctx.stroke()
  ctx.restore()
}

export function paintBackground(ctx: CanvasRenderingContext2D, skin: string) {
  const sky = ctx.createLinearGradient(0, 0, W, H); sky.addColorStop(0, '#080e1c'); sky.addColorStop(.55, '#100a22'); sky.addColorStop(1, '#080d1a')
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H)
  for (const [x, y, tint] of [[90, 130, '#183946'], [420, 460, '#28133f'], [730, 240, '#182a32']] as const) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 210); glow.addColorStop(0, tint); glow.addColorStop(1, '#00000000')
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H)
  }
  for (let i = 0; i < 80; i++) { ctx.fillStyle = i % 7 === 0 ? '#92a9b1' : '#3a3356'; ctx.fillRect((i * 97 + 13) % W, (i * 73 + 7) % H, 1.3, 1.3) }
  ctx.fillStyle = '#0a0f21'; ctx.fillRect(LEFT, TOP, COLS * TILE, ROWS * TILE)
  const stone = ctx.createLinearGradient(0, TOP, 400, H); stone.addColorStop(0, '#302442'); stone.addColorStop(.5, '#1c1932'); stone.addColorStop(1, '#302348')
  const accent = SKINS[skin] ?? SKINS.classic
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const px = LEFT + x * TILE, py = TOP + y * TILE
    if (MAZE[y][x] !== '#') {
      ctx.strokeStyle = '#40527725'; ctx.lineWidth = .7; ctx.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1); continue
    }
    ctx.fillStyle = stone; ctx.fillRect(px, py, TILE, TILE)
    const edge = (x1: number, y1: number, x2: number, y2: number, color: string) => {
      ctx.strokeStyle = '#060713'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke()
      ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke()
    }
    if (walkable(x, y - 1)) { edge(px, py + 1.5, px + TILE, py + 1.5, accent.rim); ctx.fillStyle = '#a5ffad13'; ctx.fillRect(px, py + 3, TILE, 3) }
    if (walkable(x, y + 1)) edge(px, py + TILE - 1.5, px + TILE, py + TILE - 1.5, '#9365c2')
    if (walkable(x - 1, y)) edge(px + 1.5, py, px + 1.5, py + TILE, '#4aa9b9')
    if (walkable(x + 1, y)) edge(px + TILE - 1.5, py, px + TILE - 1.5, py + TILE, '#8d6aa6')
    if ((x * 7 + y * 11) % 19 === 0) {
      ctx.strokeStyle = '#a17b4344'; ctx.lineWidth = 1; ctx.strokeRect(px + 6, py + 6, 12, 12)
      star(ctx, px + 12, py + 12, 3, '#b99459')
    }
  }
  const foil = ctx.createLinearGradient(LEFT, TOP, LEFT + COLS * TILE, H); foil.addColorStop(0, GOLD); foil.addColorStop(.28, GREEN); foil.addColorStop(.58, CYAN); foil.addColorStop(1, VIOLET)
  ctx.strokeStyle = foil; ctx.lineWidth = 2; ctx.strokeRect(LEFT + .5, TOP + .5, COLS * TILE - 1, ROWS * TILE - 1)
  ctx.strokeStyle = '#c2a16644'; ctx.lineWidth = 1; ctx.strokeRect(SIDE - 12, TOP, 218, ROWS * TILE)
  ctx.fillStyle = '#0b0b1cd9'; ctx.fillRect(SIDE - 11, TOP + 1, 216, ROWS * TILE - 2)
}

export interface Appearance { image?: HTMLImageElement | null; background?: CanvasImageSource; reduced?: boolean; notice?: number; ending?: boolean }
export function world(ctx: CanvasRenderingContext2D, state: StardustState, skin: string, time: number, art: Appearance = {}) {
  if (art.background) ctx.drawImage(art.background, 0, 0); else paintBackground(ctx, skin)
  const motion = art.reduced ? 0 : time
  const powered = state.powerTicks > 0, remaining = Math.ceil(state.powerTicks / 60)
  if (powered) {
    ctx.fillStyle = '#f2c45c0b'; ctx.fillRect(LEFT + 2, TOP + 2, COLS * TILE - 4, ROWS * TILE - 4)
    ctx.strokeStyle = art.ending ? '#f3a85d' : GOLD; ctx.lineWidth = 3; ctx.strokeRect(LEFT + 1, TOP + 1, COLS * TILE - 2, ROWS * TILE - 2)
  }
  // Reserved top band leaves every corridor visible during the pickup alert.
  if (powered) {
    const band = ctx.createLinearGradient(LEFT, 0, W, 0); band.addColorStop(0, '#463216'); band.addColorStop(.65, '#241c3c'); band.addColorStop(1, '#143d39')
    ctx.fillStyle = band; ctx.fillRect(LEFT, 7, W - 24, 42)
    infinity(ctx, LEFT + 25, 27, 15, GOLD)
    text(ctx, art.ending ? 'SUPERNOVA FADING' : art.notice ? 'SUPERNOVA ACTIVATED' : 'SUPERNOVA MODE', LEFT + 52, 35, GOLD, 22)
    text(ctx, `${remaining}s · CHASE THE VOIDLINGS`, W - 22, 34, WHITE, 16, 'right')
  } else {
    infinity(ctx, LEFT + 16, 28, 12, GREEN)
    text(ctx, 'INFINITY MAZE', LEFT + 39, 35, WHITE, 24)
    text(ctx, 'COZMC ARCADE', W - 22, 33, GOLD, 17, 'right')
  }
  ctx.save(); ctx.beginPath(); ctx.rect(LEFT + 2, TOP + 2, COLS * TILE - 4, ROWS * TILE - 4); ctx.clip()
  for (const at of state.dust) {
    const p = screenPos(at % COLS, Math.floor(at / COLS))
    star(ctx, p.x, p.y, 3.2, GOLD); ctx.fillStyle = '#fff1ca'; ctx.fillRect(p.x - .7, p.y - .7, 1.4, 1.4)
  }
  for (const at of state.orbs) {
    const p = screenPos(at % COLS, Math.floor(at / COLS)), r = 9 + Math.sin(motion * 3) * .8
    const halo = ctx.createRadialGradient(p.x, p.y, 2, p.x, p.y, 16); halo.addColorStop(0, '#f2c45c66'); halo.addColorStop(1, '#f2c45c00')
    ctx.fillStyle = halo; ctx.fillRect(p.x - 16, p.y - 16, 32, 32)
    ctx.fillStyle = '#2f2442'; ctx.strokeStyle = GOLD; ctx.lineWidth = 1.3; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    infinity(ctx, p.x, p.y, 8, '#ffe7a0')
  }
  for (const foe of state.enemies) {
    const p = actorPosition(foe), q = screenPos(p.x, p.y)
    ctx.globalAlpha = foe.cooldown ? .25 : 1
    voidling(ctx, q.x, q.y + Math.sin(motion * 4 + foe.home) * .8, foe.home, powered, 23, motion)
  }
  ctx.globalAlpha = 1
  const p = actorPosition(state.player), q = screenPos(p.x, p.y)
  if (!state.respawnTicks) {
    if (powered) {
      const glow = ctx.createRadialGradient(q.x, q.y, 3, q.x, q.y, 25); glow.addColorStop(0, '#f2c45c99'); glow.addColorStop(.6, '#68eaff38'); glow.addColorStop(1, '#68eaff00')
      ctx.fillStyle = glow; ctx.fillRect(q.x - 25, q.y - 25, 50, 50)
      ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(q.x, q.y, 17.5 + Math.sin(motion * 4), 0, Math.PI * 2); ctx.stroke()
      for (let i = 0; i < 3; i++) { const a = motion * 2 + i * Math.PI * 2 / 3; star(ctx, q.x + Math.cos(a) * 20, q.y + Math.sin(a) * 20, 2, i === 1 ? CYAN : GOLD) }
    }
    if (state.invulnerableTicks && !art.reduced) ctx.globalAlpha = .68 + Math.sin(time * 5) * .22
    reaper(ctx, q.x, q.y, skin, 27, motion, state.player.dir === 'left' ? -1 : 1, art.image, powered)
    ctx.globalAlpha = 1
  }
  ctx.restore()
  // A larger portrait makes the character's identity readable even on phones.
  ctx.fillStyle = '#16162c'; ctx.fillRect(SIDE + 20, 72, 160, 142)
  const portraitGlow = ctx.createRadialGradient(SIDE + 100, 133, 10, SIDE + 100, 133, 85)
  portraitGlow.addColorStop(0, powered ? '#5a433e' : '#2c2554'); portraitGlow.addColorStop(1, '#15152a00')
  ctx.fillStyle = portraitGlow; ctx.fillRect(SIDE + 20, 72, 160, 142)
  ctx.strokeStyle = powered ? GOLD : '#8657b0'; ctx.lineWidth = 1; ctx.strokeRect(SIDE + 20.5, 72.5, 159, 141)
  reaper(ctx, SIDE + 100, 145, skin, 112, motion * .4, 1, art.image, powered)
  text(ctx, 'COSMIC REAPER', SIDE + 100, 240, GOLD, 16, 'center')
  ctx.strokeStyle = '#67517a77'; ctx.beginPath(); ctx.moveTo(SIDE + 16, 257); ctx.lineTo(SIDE + 184, 257); ctx.stroke()
  text(ctx, 'TIME LEFT', SIDE + 14, 286, '#bcb2d2', 17)
  const seconds = Math.max(0, Math.ceil((RUN_TICKS - state.tick) / 60))
  text(ctx, `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`, SIDE + 13, 333, seconds <= 30 ? '#ffa678' : WHITE, 44)
  text(ctx, `ORBIT ${String(state.wave).padStart(2, '0')}`, SIDE + 14, 367, GREEN, 18)
  text(ctx, `${String(state.dust.size).padStart(3, '0')} STARS LEFT`, SIDE + 14, 400, GOLD, 17)
  const cardY = 424
  ctx.fillStyle = powered ? '#342839' : '#12192a'; ctx.fillRect(SIDE + 10, cardY, 184, 92)
  ctx.strokeStyle = powered ? GOLD : '#514366'; ctx.strokeRect(SIDE + 10.5, cardY + .5, 183, 91)
  text(ctx, powered ? `SUPERNOVA ${remaining}s` : 'SUPERNOVA', SIDE + 22, cardY + 27, powered ? GOLD : '#c4b3d9', 17)
  ctx.fillStyle = '#080d1a'; ctx.fillRect(SIDE + 22, cardY + 39, 158, 9)
  if (powered) { const energy = ctx.createLinearGradient(SIDE, 0, SIDE + 170, 0); energy.addColorStop(0, GOLD); energy.addColorStop(1, GREEN); ctx.fillStyle = energy; ctx.fillRect(SIDE + 22, cardY + 39, 158 * state.powerTicks / POWER_TICKS, 9) }
  text(ctx, powered ? 'TURN THE CHASE' : 'FIND THE GOLD ORB', SIDE + 22, cardY + 73, powered ? WHITE : '#aaa0c0', 14)
  infinity(ctx, SIDE + 24, 541, 10, powered ? GOLD : VIOLET)
  text(ctx, 'STAY COZMC', SIDE + 47, 546, '#c0b6ce', 15)
}

export function overlay(ctx: CanvasRenderingContext2D, heading: string, detail: string, color = GREEN) {
  const x = LEFT + 34, y = TOP + 190, width = COLS * TILE - 68
  ctx.fillStyle = '#0c1023ed'; ctx.fillRect(x, y, width, 118)
  ctx.strokeStyle = GOLD; ctx.lineWidth = 1.5; ctx.strokeRect(x + .5, y + .5, width - 1, 117)
  text(ctx, heading, x + width / 2, y + 46, color, 25, 'center')
  text(ctx, detail, x + width / 2, y + 81, WHITE, 15, 'center')
}
