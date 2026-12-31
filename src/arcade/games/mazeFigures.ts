/** The first Infinity Maze's vector figures (the little reaper, the voidlings and the infinity sign). Reaper
 * Relics draws them on its relic stones; the maze itself now uses pixel sprites (stardustRunSprites.ts). */
export const GOLD = '#f6ce76', CYAN = '#65e5ff', GREEN = '#8dff6a'
const SKINS: Record<string, { hood: string; rim: string; eye: string }> = {
  classic: { hood: '#242336', rim: GREEN, eye: CYAN },
  comet: { hood: '#442632', rim: '#ffac69', eye: CYAN },
  moon: { hood: '#28314d', rim: '#d6e8ff', eye: '#a4d9ff' },
  planet: { hood: '#193f43', rim: '#6fffe0', eye: GOLD },
  star: { hood: '#46344c', rim: '#ffe49b', eye: CYAN },
  blackhole: { hood: '#291b46', rim: '#cf91ff', eye: '#7fffe4' },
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
