/* THE TITLE, the same on every cover: heavy Saira italic, phosphor green at the top through gold to ember at the foot, a cut (bevelled) face, a thick black
   block behind it that falls to the lower left with a line of fire along its edge, and a soft glow. Everything is measured in shares of the letters' height. */
export interface Title {
  /** words; a line break starts another line */ text: string
  /** where its box begins and how wide it may be, in shares of the picture's width; `top`: the highest ink, share of the height (never under 0.20) */ left?: number; width?: number; top?: number
  /** degrees it climbs */ climb?: number; /** the first letter of each word larger by this */ lead?: number; /** letters larger towards the end by this (as if coming at us) */ swell?: number; /** the most a line may be high, share of the picture's height */ most?: number; gap?: number; align?: 'left' | 'middle'; /** the space between words, 24 usual */ space?: number
}
const FACE = [[0, '#b8ff7a'], [0.22, '#8dff6a'], [0.45, '#e6f25a'], [0.60, '#ffc83a'], [0.80, '#ff8f1f'], [1, '#ff5a1f']] as const
export const STYLE = { font: "italic 900 100px Saira", stretch: 'semi-condensed', outline: 0.085, block: 0.15, blockWay: [-0.55, 0.84], spacing: 0.012 }
export function drawTitle(to: CanvasRenderingContext2D, W: number, H: number, t: Title, mask: HTMLCanvasElement | null, opt: Record<string, number | string>) {
  const K = 2, w = W * K, h = H * K, sheet = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const }, pixel = opt.font === 'silkscreen'
  const setFont = (x: CanvasRenderingContext2D) => { x.font = pixel ? '700 100px Silkscreen' : STYLE.font; (x as unknown as { fontStretch: string }).fontStretch = STYLE.stretch; x.textBaseline = 'alphabetic' }
  /* letters: each with its own place, size and line */
  const [, probe] = sheet(); setFont(probe); const cap = probe.measureText('M').actualBoundingBoxAscent, climb = (t.climb ?? 6) * Math.PI / 180, lines = t.text.split('\n').map(line => {
    let x = 0; const out: { c: string; x: number; s: number }[] = [], n = line.length; let first = true
    for (let i = 0; i < n; i++) { const c = line[i]; if (c === ' ') { x += t.space ?? 24; first = true; continue } const s = (first ? 1 + (t.lead ?? 0.22) : 1) * (1 + (t.swell ?? 0.12) * (i / Math.max(1, n - 1))); out.push({ c, x, s }); x += probe.measureText(c).width * s + STYLE.spacing * 100 * s; first = false } return { out, wide: x } })
  const widest = Math.max(...lines.map(l => l.wide)), size = Math.min((t.width ?? 0.62) * w / widest, (t.most ?? 0.19) * h / (cap * 1.22)), tall = cap * size
  const mark = (x: CanvasRenderingContext2D, how: 'fill' | 'stroke', dx = 0, dy = 0, spread = 0) => {
    lines.forEach((l, j) => { x.save(); x.translate((t.left ?? 0.065) * w + dx + (t.align === 'middle' ? (widest - l.wide) * size / 2 : 0), base + j * tall * (1 + (t.gap ?? 0.32)) + dy); x.rotate(-climb)
      for (const q of l.out) { x.save(); x.translate(q.x * size, 0); x.scale(size * q.s, size * q.s); if (how === 'fill') x.fillText(q.c, 0, 0); else { x.lineWidth = spread / (size * q.s); x.strokeText(q.c, 0, 0) } x.restore() } x.restore() })
  }
  let base = 0; const ready = (x: CanvasRenderingContext2D) => { setFont(x); x.lineJoin = pixel ? 'miter' : 'round'; x.fillStyle = x.strokeStyle = '#fff' }
  const O = STYLE.outline * tall, B = STYLE.block * tall, [bx, by] = STYLE.blockWay
  /* find the highest ink, and set the title so that it lies on `top` */
  base = h * 0.6; { const [, x] = sheet(); ready(x); mark(x, 'stroke', 0, 0, O * 2); const d = x.getImageData(0, 0, w, h).data; let y = 0; scan: for (; y < h; y++) for (let i = 0; i < w; i += 2) if (d[(y * w + i) * 4 + 3] > 60) break scan; base += Math.max(0.2, t.top ?? 0.205) * h - y }
  const [face, f] = sheet(); ready(f); mark(f, 'fill'); const box = f.getImageData(0, 0, w, h).data; let y0 = h, y1 = 0; for (let y = 0; y < h; y += 2) for (let i = 0; i < w; i += 4) if (box[(y * w + i) * 4 + 3] > 60) { y0 = Math.min(y0, y); y1 = Math.max(y1, y) } void y0; void y1
  const ink = (paint: (x: CanvasRenderingContext2D) => void, inside: HTMLCanvasElement) => { const [c, x] = sheet(); x.drawImage(inside, 0, 0); x.globalCompositeOperation = 'source-in'; paint(x); return c }
  const less = (a: HTMLCanvasElement, dx: number, dy: number, blur = 0) => { const [c, x] = sheet(); x.drawImage(a, 0, 0); x.globalCompositeOperation = 'destination-out'; if (blur) x.filter = `blur(${blur}px)`; x.drawImage(a, dx, dy); return c }
  /* colour runs down each letter: painted along the title's own slope, line by line */
  const [colour, q] = sheet(); lines.forEach((l, j) => { q.save(); q.translate((t.left ?? 0.065) * w, base + j * tall * (1 + (t.gap ?? 0.32))); q.rotate(-climb); const up = tall * (1 + (t.lead ?? 0.22) * 0.6 + (t.swell ?? 0.12) * 0.5), g = q.createLinearGradient(0, -up, 0, 0); FACE.forEach(([a, c]) => g.addColorStop(a, c)); q.fillStyle = g; q.fillRect(-w, -up * 1.12, 3 * w, up * 1.30); q.restore() })
  const lit = ink(x => x.drawImage(colour, 0, 0), face)

  const [all, a] = sheet(); ready(a); const [solid, s] = sheet(); ready(s); mark(s, 'fill'); mark(s, 'stroke', 0, 0, O * 2)
  const steps = Math.ceil(B / 1.5), block = (grow: HTMLCanvasElement, tint: string) => { const [c, x] = sheet(); for (let i = steps; i >= 0; i--) x.drawImage(grow, bx * B * i / steps, by * B * i / steps); x.globalCompositeOperation = 'source-in'; x.fillStyle = tint; x.fillRect(0, 0, w, h); return c }
  const dark = block(solid, '#07040c'), edge = (() => { const [c, x] = sheet(); const r = Math.max(1.5, tall * 0.018); for (let i = 0; i < 16; i++) x.drawImage(dark, Math.cos(i / 16 * 6.283) * r, Math.sin(i / 16 * 6.283) * r); x.globalCompositeOperation = 'source-in'; const g = x.createLinearGradient(0, h * 0.2, 0, h * 0.2 + tall * 1.9); g.addColorStop(0, '#3f9a2c'); g.addColorStop(0.55, '#c8761a'); g.addColorStop(1, '#ff5a1f'); x.fillStyle = g; x.fillRect(0, 0, w, h); return c })()
  a.save(); a.filter = `blur(${tall * 0.16}px)`; a.globalAlpha = 0.62; a.drawImage(edge, 0, 0); a.filter = `blur(${tall * 0.05}px)`; a.globalAlpha = 0.5; a.drawImage(edge, 0, 0); a.restore()
  a.drawImage(edge, 0, 0); a.drawImage(dark, 0, 0)
  const e = tall * 0.028, [cut, c] = sheet(); c.drawImage(lit, 0, 0)
  c.globalCompositeOperation = 'source-atop'; c.globalAlpha = 0.85; c.drawImage(ink(x => { x.fillStyle = '#ffffe6'; x.fillRect(0, 0, w, h) }, less(face, e * 0.9, e)), 0, 0)      // light on the upper left cut
  c.globalAlpha = 0.55; c.drawImage(ink(x => { x.fillStyle = '#7a1c00'; x.fillRect(0, 0, w, h) }, less(face, -e * 0.9, -e)), 0, 0)      // shade on the lower right one
  a.drawImage(cut, 0, 0)
  if (mask) { a.globalCompositeOperation = 'destination-out'; a.drawImage(mask, 0, 0, w, h) }
  to.imageSmoothingQuality = 'high'; to.drawImage(all, 0, 0, W, H)
}
